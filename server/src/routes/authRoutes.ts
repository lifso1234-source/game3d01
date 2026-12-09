import { Router } from "express";
import jwt from "jsonwebtoken";
import type { Repository } from "typeorm";
import { AppDataSource } from "../data-source";
import { PlayerRecord } from "../entities/PlayerRecord";
import {
  PLAYER_COLORS,
  sanitizeUsername,
  type LivePlayer,
  type SocketJwtPayload,
} from "../config/arenaConfig";

export function createAuthRouter(
  playerRepo: Repository<PlayerRecord>,
  livePlayers: Map<string, LivePlayer>,
  jwtSecret: string,
): Router {
  const router = Router();

  router.post("/auth/enter", async (req, res) => {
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
        jwtSecret,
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

  router.get("/health", (_req, res) => {
    if (!AppDataSource.isInitialized) {
      return res.status(503).json({ status: "uninitialized" });
    }
    return res.json({ status: "ok", players: livePlayers.size });
  });

  return router;
}