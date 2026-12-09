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
import {
  DEFAULT_WEAPONS,
  type LivePlayer,
  type SocketJwtPayload,
} from "./config/arenaConfig";
import { createAuthRouter } from "./routes/authRoutes";
import { registerArenaHandlers } from "./socket/arenaHandlers";

const RAW_JWT_SECRET = process.env.JWT_SECRET;
if (!RAW_JWT_SECRET) {
  throw new Error("Fatal: JWT_SECRET environment variable is required.");
}
const JWT_SECRET: string = RAW_JWT_SECRET;

if (process.env.NODE_ENV === "production" && !process.env.DATABASE_URL) {
  throw new Error(
    "Fatal: DATABASE_URL environment variable is required in production.",
  );
}

const ALLOWED_ORIGINS: string[] = process.env.FRONTEND_URL
  ? process.env.FRONTEND_URL.split(",").map((url) => url.trim())
  : ["http://localhost:5173", "http://localhost:3000"];

async function bootstrap(): Promise<void> {
  await AppDataSource.initialize();

  const playerRepo = AppDataSource.getRepository(PlayerRecord);
  const propRepo = AppDataSource.getRepository(SavedProp);
  const weaponRepo = AppDataSource.getRepository(Weapon);

  await weaponRepo.save(DEFAULT_WEAPONS.map((w) => weaponRepo.create(w)));
  const weapons = await weaponRepo.find({ order: { id: "ASC" } });
  const weaponMap = new Map<number, Weapon>(weapons.map((w) => [w.id, w]));

  const livePlayers = new Map<string, LivePlayer>();
  const pendingLoadouts = new Map<string, number[]>();
  const activePropsByPlayer = new Map<string, Set<string>>();

  const app = express();
  app.set("trust proxy", 1);
  app.use(cors({ origin: ALLOWED_ORIGINS, credentials: true }));
  app.use(express.json({ limit: "32kb" }));
  app.use(createAuthRouter(playerRepo, livePlayers, JWT_SECRET));

  const server = http.createServer(app);
  const io = new Server(server, {
    transports: ["websocket"],
    cors: {
      origin: ALLOWED_ORIGINS,
      methods: ["GET", "POST"],
      credentials: true,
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
    registerArenaHandlers(socket, {
      io,
      playerRepo,
      propRepo,
      weaponRepo,
      weaponMap,
      livePlayers,
      pendingLoadouts,
      activePropsByPlayer,
    });
  });

  const PORT = Number(process.env.PORT) || 3001;
  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });

  const shutdown = async (signal: string): Promise<void> => {
    console.log(`Received ${signal}, shutting down gracefully...`);
    io.close();
    server.close(async () => {
      if (AppDataSource.isInitialized) {
        await AppDataSource.destroy();
      }
      process.exit(0);
    });
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

bootstrap().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});