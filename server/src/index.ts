import "reflect-metadata";
import dotenv from "dotenv";
dotenv.config();

import express from "express";
import http from "http";
import cors from "cors";
import jwt from "jsonwebtoken";
import { Server } from "socket.io";
import { AppDataSource } from "./data-source";
import { PlayerRecord } from "./entities/PlayerRecord";
import { SavedProp } from "./entities/SavedProp";
import { Weapon } from "./entities/Weapon";

const JWT_SECRET = process.env.JWT_SECRET || "13447ca7767876ef89fff1c2fc13a49d";

interface SocketJwtPayload {
  userId: number;
  username: string;
}

interface LivePlayer {
  socketId: string;
  dbRecord: PlayerRecord;
  position: [number, number, number];
  rotationY: number;
  hp: number;
  weaponId: number;
  respawnLockUntil?: number;
}

interface SyncedTransform {
  id: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

const PLAYER_COLORS = [
  "#38bdf8",
  "#f97316",
  "#22c55e",
  "#a855f7",
  "#ec4899",
  "#facc15",
  "#14b8a6",
];

const DEFAULT_WEAPONS: Array<{
  id: number;
  name: string;
  damage: number;
  cooldown: number;
  ammo: number;
}> = [
  { id: 1, name: "Pistol", damage: 20, cooldown: 350, ammo: 12 },
  { id: 2, name: "Shotgun", damage: 15, cooldown: 850, ammo: 6 },
  { id: 3, name: "Bazooka", damage: 75, cooldown: 1600, ammo: 3 },
];

const SPAWN_POINTS: Array<[number, number, number]> = [
  [0, 2, 0],
  [18, 2, 18],
  [-18, 2, 18],
  [18, 2, -18],
  [-18, 2, -18],
];

const MAX_MESHES_PER_PLAYER = 5;
const MESH_TTL_MS = 5000;

function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 20);
}

async function bootstrap(): Promise<void> {
  await AppDataSource.initialize();

  const playerRepo = AppDataSource.getRepository(PlayerRecord);
  const propRepo = AppDataSource.getRepository(SavedProp);
  const weaponRepo = AppDataSource.getRepository(Weapon);

  // Seed default weapons if the table is empty
  const existingWeapons = await weaponRepo.find({ order: { id: "ASC" } });
  let weapons = existingWeapons;
  if (weapons.length === 0) {
    weapons = await weaponRepo.save(
      DEFAULT_WEAPONS.map((w) => weaponRepo.create(w)),
    );
  }
  const weaponMap = new Map<number, Weapon>(weapons.map((w) => [w.id, w]));

  const app = express();
  app.use(cors());
  app.use(express.json());

  const livePlayers = new Map<string, LivePlayer>();
  const activePropsByPlayer = new Map<string, Set<string>>();

  // Name-only entry: auto-creates new player in DB or loads existing K/D stats
  app.post("/auth/enter", async (req, res) => {
    try {
      const username = sanitizeUsername(req.body?.username);

      if (username.length < 2) {
        return res.status(400).json({
          error: "Name must be 2–20 characters (letters, numbers, _ or -).",
        });
      }

      // Prevent duplicate active sessions with the same name
      for (const active of livePlayers.values()) {
        if (active.dbRecord.username.toLowerCase() === username.toLowerCase()) {
          return res
            .status(409)
            .json({ error: "That name is currently online." });
        }
      }

      const randomColor =
        PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];

      await playerRepo
        .createQueryBuilder()
        .insert()
        .into(PlayerRecord)
        .values({ username, color: randomColor, kills: 0, deaths: 0 })
        .orIgnore()
        .execute();

      const record = await playerRepo.findOneByOrFail({ username });

      const token = jwt.sign(
        {
          userId: Number(record.id),
          username: record.username,
        } satisfies SocketJwtPayload,
        JWT_SECRET,
        { expiresIn: "24h" },
      );

      return res.json({
        token,
        user: {
          id: record.id,
          username: record.username,
          kills: record.kills,
          deaths: record.deaths,
        },
      });
    } catch (err) {
      console.error("Auth enter error:", err);
      return res.status(500).json({ error: "Failed to join arena." });
    }
  });

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", players: livePlayers.size });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    transports: ["websocket"],
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  // Verify JWT once at WebSocket handshake (zero overhead during 25Hz gameplay)
  io.use((socket, next) => {
    const token = socket.handshake.auth?.token;
    if (typeof token !== "string" || !token) {
      return next(new Error("Unauthorized: missing token"));
    }

    try {
      const decoded = jwt.verify(token, JWT_SECRET) as SocketJwtPayload;
      socket.data.userId = decoded.userId;
      socket.data.username = decoded.username;
      next();
    } catch {
      next(new Error("Unauthorized: invalid or expired token"));
    }
  });

  io.on("connection", (socket) => {
    socket.on("player:join", async () => {
      try {
        const username: string = socket.data.username;

        let dbRecord = await playerRepo.findOne({ where: { username } });
        if (!dbRecord) {
          const randomColor =
            PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)];
          dbRecord = playerRepo.create({
            username,
            color: randomColor,
            kills: 0,
            deaths: 0,
          });
          dbRecord = await playerRepo.save(dbRecord);
        }

        const livePlayer: LivePlayer = {
          socketId: socket.id,
          dbRecord,
          position: [0, 2, 0],
          rotationY: 0,
          hp: 100,
          weaponId: 1,
        };

        livePlayers.set(socket.id, livePlayer);

        const savedProps = await propRepo.find();
        const allWeapons = await weaponRepo.find({ order: { id: "ASC" } });

        socket.emit("world:init", {
          self: {
            socketId: socket.id,
            username: dbRecord.username,
            color: dbRecord.color,
            hp: livePlayer.hp,
            kills: dbRecord.kills,
            deaths: dbRecord.deaths,
          },
          players: Array.from(livePlayers.values()).map((p) => ({
            socketId: p.socketId,
            username: p.dbRecord.username,
            color: p.dbRecord.color,
            position: p.position,
            rotationY: p.rotationY,
            weaponId: p.weaponId,
          })),
          props: savedProps,
          weapons: allWeapons,
        });

        socket.broadcast.emit("player:joined", {
          socketId: socket.id,
          username: dbRecord.username,
          color: dbRecord.color,
          position: livePlayer.position,
          rotationY: livePlayer.rotationY,
          weaponId: livePlayer.weaponId,
        });
      } catch (err) {
        console.error("player:join error:", err);
      }
    });

    socket.on(
      "player:move",
      ({
        position,
        velocity,
        rotationY,
      }: {
        position: [number, number, number];
        velocity?: [number, number, number];
        rotationY: number;
      }) => {
        const player = livePlayers.get(socket.id);
        if (!player) return;

        // Ignore in-flight pre-death movement packets right after a respawn
        if (player.respawnLockUntil && Date.now() < player.respawnLockUntil) {
          return;
        }

        player.position = position;
        player.rotationY = rotationY;

        socket.broadcast.emit("player:moved", {
          socketId: socket.id,
          position,
          velocity: velocity ?? [0, 0, 0],
          rotationY,
        });
      },
    );

    socket.on("player:weapon", (weaponId: number) => {
      const player = livePlayers.get(socket.id);
      if (!player) return;

      player.weaponId = weaponId;
      socket.broadcast.emit("player:weaponChanged", {
        socketId: socket.id,
        weaponId,
      });
    });

    socket.on(
      "player:shoot",
      ({
        weaponId,
        projectiles,
      }: {
        weaponId: number;
        projectiles: Array<{
          position: [number, number, number];
          velocity: [number, number, number];
        }>;
      }) => {
        if (!Array.isArray(projectiles) || projectiles.length === 0) return;

        socket.broadcast.emit("player:shot", {
          ownerId: socket.id,
          weaponId,
          projectiles,
        });
      },
    );

    socket.on(
      "player:hit",
      async ({
        targetSocketId,
        weaponId,
        knockbackDir,
      }: {
        targetSocketId: string;
        weaponId: number;
        knockbackDir?: [number, number];
      }) => {
        if (targetSocketId === socket.id) return;

        const attacker = livePlayers.get(socket.id);
        const victim = livePlayers.get(targetSocketId);
        if (!attacker || !victim) return;

        const weapon = weaponMap.get(weaponId);
        const damage = weapon ? weapon.damage : 20;

        // Knockback force per weapon: Pistol = 9, Shotgun = 16, Bazooka = 24
        const knockbackStrength = weaponId === 3 ? 24 : weaponId === 2 ? 16 : 9;
        const dirX = Array.isArray(knockbackDir) ? knockbackDir[0] : 0;
        const dirZ = Array.isArray(knockbackDir) ? knockbackDir[1] : 0;
        const knockback: [number, number, number] = [
          dirX * knockbackStrength,
          weaponId === 3 ? 7.5 : 4.0,
          dirZ * knockbackStrength,
        ];

        victim.hp = Math.max(0, victim.hp - damage);

        if (victim.hp === 0) {
          attacker.dbRecord.kills += 1;
          victim.dbRecord.deaths += 1;
          victim.hp = 100;

          const spawnPosition =
            SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
          victim.position = spawnPosition;

          if (victim.hp === 0) {
          attacker.dbRecord.kills += 1;
          victim.dbRecord.deaths += 1;
          victim.hp = 100;

          const spawnPosition =
            SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
          victim.position = spawnPosition;
          victim.respawnLockUntil = Date.now() + 250;

          // Broadcast kill & respawn immediately (0ms DB wait)
          io.emit("player:killed", {
            killerId: socket.id,
            killerKills: attacker.dbRecord.kills,
            victimId: targetSocketId,
            victimDeaths: victim.dbRecord.deaths,
            spawnPosition,
          });

          // Persist K/D to Supabase asynchronously in the background
          Promise.all([
            playerRepo.save(attacker.dbRecord),
            playerRepo.save(victim.dbRecord),
          ]).catch((err) => console.error("Failed to save K/D stats:", err));
        }

          io.emit("player:killed", {
            killerId: socket.id,
            killerKills: attacker.dbRecord.kills,
            victimId: targetSocketId,
            victimDeaths: victim.dbRecord.deaths,
            spawnPosition,
          });
        } else {
          io.emit("player:hp", {
            socketId: targetSocketId,
            hp: victim.hp,
            knockback,
          });
        }
      },
    );

    // Ephemeral tactical builds: max 5 active per player, auto-despawn after 5s
    socket.on("prop:add", (prop: SavedProp & { ownerId?: string }) => {
      let playerProps = activePropsByPlayer.get(socket.id);
      if (!playerProps) {
        playerProps = new Set<string>();
        activePropsByPlayer.set(socket.id, playerProps);
      }

      if (playerProps.size >= MAX_MESHES_PER_PLAYER) return;

      playerProps.add(prop.id);
      const payload = { ...prop, ownerId: socket.id };
      io.emit("prop:added", payload);

      setTimeout(() => {
        const currentSet = activePropsByPlayer.get(socket.id);
        if (currentSet?.delete(prop.id)) {
          io.emit("prop:removed", prop.id);
        }
      }, MESH_TTL_MS);
    });

    socket.on("prop:clear", async () => {
      activePropsByPlayer.clear();
      await propRepo.clear();
      io.emit("prop:cleared");
    });

    // Relay moved doors & dynamic props to all other players
    socket.on("world:syncObjects", (updates: SyncedTransform[]) => {
      if (!Array.isArray(updates) || updates.length === 0) return;
      socket.broadcast.emit("world:objectsSynced", updates);
    });

    socket.on("disconnect", () => {
      livePlayers.delete(socket.id);

      const owned = activePropsByPlayer.get(socket.id);
      if (owned) {
        owned.forEach((propId) => io.emit("prop:removed", propId));
        activePropsByPlayer.delete(socket.id);
      }

      io.emit("player:left", socket.id);
    });
  });

  const PORT = Number(process.env.PORT) || 3001;
  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
