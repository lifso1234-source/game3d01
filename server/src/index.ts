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
  loadoutIds: number[];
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
  design: string;
}> = [
  {
    id: 1,
    name: "Pistol",
    ammo: 12,
    damage: 20,
    cooldown: 350,
    design: "compact-cyan",
  },
  {
    id: 2,
    name: "Shotgun",
    ammo: 6,
    damage: 15,
    cooldown: 850,
    design: "spread-orange",
  },
  {
    id: 3,
    name: "Bazooka",
    ammo: 3,
    damage: 75,
    cooldown: 1600,
    design: "heavy-red",
  },
  {
    id: 4,
    name: "SMG",
    ammo: 30,
    damage: 12,
    cooldown: 130,
    design: "rapid-yellow",
  },
  {
    id: 5,
    name: "Sniper",
    ammo: 4,
    damage: 90,
    cooldown: 1400,
    design: "long-teal",
  },
  {
    id: 6,
    name: "Laser",
    ammo: 10,
    damage: 35,
    cooldown: 450,
    design: "beam-magenta",
  },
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

function parseValidLoadout(
  ids: unknown,
  weaponMap: Map<number, Weapon>,
): number[] {
  if (!Array.isArray(ids)) return [1, 2, 3];
  const validUnique = Array.from(
    new Set(
      ids.filter(
        (id): id is number => typeof id === "number" && weaponMap.has(id),
      ),
    ),
  ).slice(0, 3);
  return validUnique.length === 3 ? validUnique : [1, 2, 3];
}

async function bootstrap(): Promise<void> {
  await AppDataSource.initialize();

  const playerRepo = AppDataSource.getRepository(PlayerRecord);
  const propRepo = AppDataSource.getRepository(SavedProp);
  const weaponRepo = AppDataSource.getRepository(Weapon);

  // Upsert all 6 weapons so existing rows also receive updated stats/designs
  await weaponRepo.save(DEFAULT_WEAPONS.map((w) => weaponRepo.create(w)));
  const weapons = await weaponRepo.find({ order: { id: "ASC" } });
  const weaponMap = new Map<number, Weapon>(weapons.map((w) => [w.id, w]));

  const app = express();
  app.use(cors());
  app.use(express.json());

  const livePlayers = new Map<string, LivePlayer>();
  const pendingLoadouts = new Map<string, number[]>();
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
    socket.on("player:join", async (payload?: { loadoutIds?: unknown }) => {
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

        // Resolve loadout from payload, pendingLoadouts (if player:loadout arrived during DB await), or default
        const rawLoadout = payload?.loadoutIds ??
          pendingLoadouts.get(socket.id) ?? [1, 2, 3];
        pendingLoadouts.delete(socket.id);
        const loadoutIds = parseValidLoadout(rawLoadout, weaponMap);

        const livePlayer: LivePlayer = {
          socketId: socket.id,
          dbRecord,
          position: [0, 2, 0],
          rotationY: 0,
          hp: 100,
          weaponId: loadoutIds[0],
          loadoutIds,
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

    socket.on("player:loadout", (ids: unknown) => {
      const validLoadout = parseValidLoadout(ids, weaponMap);
      const player = livePlayers.get(socket.id);

      if (!player) {
        // Store if player:join is still awaiting Supabase DB lookup
        pendingLoadouts.set(socket.id, validLoadout);
        return;
      }

      player.loadoutIds = validLoadout;
      if (!validLoadout.includes(player.weaponId)) {
        player.weaponId = validLoadout[0];
        socket.broadcast.emit("player:weaponChanged", {
          socketId: socket.id,
          weaponId: player.weaponId,
        });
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
      if (!player.loadoutIds.includes(weaponId)) return;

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
      ({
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
        if (!attacker.loadoutIds.includes(weaponId)) return;

        const weapon = weaponMap.get(weaponId);
        const damage = weapon ? weapon.damage : 20;

        const knockbackByWeapon: Record<number, number> = {
          1: 9,
          2: 16,
          3: 24,
          4: 5,
          5: 18,
          6: 11,
        };
        const knockbackStrength = knockbackByWeapon[weaponId] ?? 9;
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
          victim.respawnLockUntil = Date.now() + 250;

          io.emit("player:killed", {
            killerId: socket.id,
            killerKills: attacker.dbRecord.kills,
            victimId: targetSocketId,
            victimDeaths: victim.dbRecord.deaths,
            spawnPosition,
          });

          Promise.all([
            playerRepo.save(attacker.dbRecord),
            playerRepo.save(victim.dbRecord),
          ]).catch((err) => console.error("Failed to save K/D stats:", err));
        } else {
          io.emit("player:hp", {
            socketId: targetSocketId,
            hp: victim.hp,
            knockback,
          });
        }
      },
    );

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

    socket.on("world:syncObjects", (updates: SyncedTransform[]) => {
      if (!Array.isArray(updates) || updates.length === 0) return;
      socket.broadcast.emit("world:objectsSynced", updates);
    });

    socket.on(
      "player:laser",
      (beam: {
        start: [number, number, number];
        end: [number, number, number];
      }) => {
        if (!beam?.start || !beam?.end) return;
        socket.broadcast.emit("player:laser", beam);
      },
    );

    socket.on("disconnect", () => {
      livePlayers.delete(socket.id);
      pendingLoadouts.delete(socket.id);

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
