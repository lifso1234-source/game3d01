import "reflect-metadata";
import express from "express";
import http from "http";
import cors from "cors";
import { Server } from "socket.io";
import { AppDataSource } from "./data-source";
import { PlayerRecord } from "./entities/PlayerRecord";
import { SavedProp } from "./entities/SavedProp";
import { Weapon } from "./entities/Weapon";

import "reflect-metadata";
import dotenv from "dotenv";
dotenv.config();

interface LivePlayer {
  socketId: string;
  dbRecord: PlayerRecord;
  position: [number, number, number];
  rotationY: number;
  hp: number;
  weaponId: number;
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

const MAX_MESHES_PER_PLAYER = 5;
const MESH_TTL_MS = 5000;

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

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", players: livePlayers.size });
  });

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
  });

  const livePlayers = new Map<string, LivePlayer>();
  const activePropsByPlayer = new Map<string, Set<string>>();

  io.on("connection", (socket) => {
    socket.on("player:join", async (rawUsername: string) => {
      const username =
        typeof rawUsername === "string" && rawUsername.trim().length > 0
          ? rawUsername.trim().slice(0, 32)
          : `Player_${Math.floor(Math.random() * 900 + 100)}`;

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
      }: {
        targetSocketId: string;
        weaponId: number;
      }) => {
        if (targetSocketId === socket.id) return;

        const attacker = livePlayers.get(socket.id);
        const victim = livePlayers.get(targetSocketId);
        if (!attacker || !victim) return;

        const weapon = weaponMap.get(weaponId);
        const damage = weapon ? weapon.damage : 20;

        victim.hp = Math.max(0, victim.hp - damage);

        if (victim.hp === 0) {
          attacker.dbRecord.kills += 1;
          victim.dbRecord.deaths += 1;
          victim.hp = 100;

          await playerRepo.save(attacker.dbRecord);
          await playerRepo.save(victim.dbRecord);

          io.emit("player:killed", {
            killerId: socket.id,
            killerKills: attacker.dbRecord.kills,
            victimId: targetSocketId,
            victimDeaths: victim.dbRecord.deaths,
          });
        } else {
          io.emit("player:hp", {
            socketId: targetSocketId,
            hp: victim.hp,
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
