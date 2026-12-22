import type { Server, Socket } from "socket.io";
import type { Repository } from "typeorm";
import { PlayerRecord } from "../entities/PlayerRecord";
import { SavedProp } from "../entities/SavedProp";
import { Weapon } from "../entities/Weapon";
import {
  HEX_COLOR_REGEX,
  MAX_MESHES_PER_PLAYER,
  MESH_TTL_MS,
  PLAYER_COLORS,
  POTION_CONFIGS,
  SPAWN_POINTS,
  VALID_SHAPES,
  isFiniteVec3,
  parseValidCategoryId,
  parseValidLoadout,
  parseValidPotionId,
  type LivePlayer,
  type SyncedTransform,
} from "../config/arenaConfig";

const HEALTH_PACK_RESPAWN_MS = 60_000;
const HEALTH_PACK_HEAL_AMOUNT = 50;
const MAX_PLAYER_HP = 100;
const VALID_PACK_IDS = new Set([
  "hp-plaza-north",
  "hp-east-ledge",
  "hp-west-shrine",
  "hp-south-plaza",
]);

// Shared across all connected sockets so one player's pickup locks that pack for 60s for everyone.
const healthPackRespawnAt = new Map<string, number>();

interface ArenaHandlerDeps {
  io: Server;
  playerRepo: Repository<PlayerRecord>;
  propRepo: Repository<SavedProp>;
  weaponRepo: Repository<Weapon>;
  weaponMap: Map<number, Weapon>;
  livePlayers: Map<string, LivePlayer>;
  pendingLoadouts: Map<string, number[]>;
  activePropsByPlayer: Map<string, Set<string>>;
}

export function registerArenaHandlers(
  socket: Socket,
  deps: ArenaHandlerDeps,
): void {
  const {
    io,
    playerRepo,
    propRepo,
    weaponRepo,
    weaponMap,
    livePlayers,
    pendingLoadouts,
    activePropsByPlayer,
  } = deps;

  function getHealthPackCooldownsPayload(): Record<string, number> {
    const now = Date.now();
    const payload: Record<string, number> = {};
    for (const [packId, respawnAt] of healthPackRespawnAt.entries()) {
      if (respawnAt > now) {
        payload[packId] = respawnAt - now;
      } else {
        healthPackRespawnAt.delete(packId);
      }
    }
    return payload;
  }

  socket.emit("healthPack:sync", getHealthPackCooldownsPayload());

  socket.on(
    "healthPack:claim",
    (
      payload: { packId?: unknown },
      ack?: (res: { ok: boolean; hp?: number; remainingMs?: number }) => void,
    ) => {
      const packId = typeof payload?.packId === "string" ? payload.packId : "";
      if (!VALID_PACK_IDS.has(packId)) {
        ack?.({ ok: false });
        return;
      }

      const now = Date.now();
      const currentRespawnAt = healthPackRespawnAt.get(packId) ?? 0;
      if (currentRespawnAt > now) {
        ack?.({ ok: false, remainingMs: currentRespawnAt - now });
        return;
      }

      const player = livePlayers.get(socket.id);
      if (!player) {
        ack?.({ ok: false });
        return;
      }

      if (player.hp >= MAX_PLAYER_HP) {
        ack?.({ ok: false, hp: player.hp });
        return;
      }

      const nextHp = Math.min(
        MAX_PLAYER_HP,
        player.hp + HEALTH_PACK_HEAL_AMOUNT,
      );
      player.hp = nextHp;

      healthPackRespawnAt.set(packId, now + HEALTH_PACK_RESPAWN_MS);

      io.emit("healthPack:consumed", {
        packId,
        cooldownMs: HEALTH_PACK_RESPAWN_MS,
      });

      io.emit("player:hp", {
        socketId: socket.id,
        hp: nextHp,
        knockback: [0, 0, 0],
      });

      ack?.({ ok: true, hp: nextHp });
    },
  );

  const breakInvisibilityIfActive = (player: LivePlayer): void => {
    if (
      player.potionId === "invisibility" &&
      player.potionActiveUntil &&
      Date.now() < player.potionActiveUntil
    ) {
      player.potionActiveUntil = 0;
      io.emit("player:potionEnded", {
        socketId: player.socketId,
        potionId: "invisibility",
      });
    }
  };

  const respawnPlayer = (victim: LivePlayer, killer?: LivePlayer): void => {
    if (killer) {
      killer.dbRecord.kills += 1;
    }
    victim.dbRecord.deaths += 1;
    victim.hp = 100;
    victim.potionActiveUntil = 0;

    const spawnPosition =
      SPAWN_POINTS[Math.floor(Math.random() * SPAWN_POINTS.length)];
    victim.position = spawnPosition;
    victim.respawnLockUntil = Date.now() + 600;

    io.emit("player:killed", {
      killerId: killer ? killer.socketId : null,
      killerKills: killer ? killer.dbRecord.kills : 0,
      victimId: victim.socketId,
      victimDeaths: victim.dbRecord.deaths,
      spawnPosition,
    });

    const saves = [playerRepo.save(victim.dbRecord)];
    if (killer) saves.push(playerRepo.save(killer.dbRecord));
    Promise.all(saves).catch((err) =>
      console.error("Failed to save K/D stats:", err),
    );
  };

  socket.on(
    "player:join",
    async (payload?: { loadoutIds?: unknown; potionId?: unknown, categoryId: unknown }) => {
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

        const rawLoadout = payload?.loadoutIds ??
          pendingLoadouts.get(socket.id) ?? [1, 2, 3];
        pendingLoadouts.delete(socket.id);
        const loadoutIds = parseValidLoadout(rawLoadout, weaponMap);
        const potionId = parseValidPotionId(payload?.potionId);
        const categoryId = parseValidCategoryId(payload?.categoryId);

        const livePlayer: LivePlayer = {
          socketId: socket.id,
          dbRecord,
          position: [0, 2, 0],
          rotationY: 0,
          hp: 100,
          weaponId: loadoutIds[0],
          loadoutIds,
          potionId,
          categoryId: categoryId,
          maxHp: 0,
        };

        livePlayers.set(socket.id, livePlayer);

        const [savedProps, allWeapons] = await Promise.all([
          propRepo.find(),
          weaponRepo.find({ order: { id: "ASC" } }),
        ]);

        const now = Date.now();
        socket.emit("world:init", {
          self: {
            socketId: socket.id,
            username: dbRecord.username,
            color: dbRecord.color,
            hp: livePlayer.hp,
            kills: dbRecord.kills,
            deaths: dbRecord.deaths,
            potionId: livePlayer.potionId,
          },
          players: Array.from(livePlayers.values()).map((p) => ({
            socketId: p.socketId,
            username: p.dbRecord.username,
            color: p.dbRecord.color,
            position: p.position,
            rotationY: p.rotationY,
            hp: p.hp,
            weaponId: p.weaponId,
            potionId: p.potionId,
            potionRemainingMs: p.potionActiveUntil
              ? Math.max(0, p.potionActiveUntil - now)
              : 0,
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
          hp: livePlayer.hp,
          weaponId: livePlayer.weaponId,
          potionId: livePlayer.potionId,
          potionRemainingMs: 0,
        });
      } catch (err) {
        console.error("player:join error:", err);
      }
    },
  );

  socket.on("player:loadout", (ids: unknown) => {
    const validLoadout = parseValidLoadout(ids, weaponMap);
    const player = livePlayers.get(socket.id);

    if (!player) {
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

  socket.on("player:move", (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const { position, velocity, rotationY } = payload as {
      position?: unknown;
      velocity?: unknown;
      rotationY?: unknown;
    };

    if (!isFiniteVec3(position)) return;
    if (typeof rotationY !== "number" || !Number.isFinite(rotationY)) return;

    const player = livePlayers.get(socket.id);
    if (!player) return;

    if (player.respawnLockUntil && Date.now() < player.respawnLockUntil) {
      return;
    }

    if (position[1] < -15) {
      respawnPlayer(player);
      return;
    }

    const safeVel: [number, number, number] = isFiniteVec3(velocity)
      ? velocity
      : [0, 0, 0];

    player.position = position;
    player.rotationY = rotationY;

    socket.broadcast.emit("player:moved", {
      socketId: socket.id,
      position,
      velocity: safeVel,
      rotationY,
    });
  });

  socket.on("player:weapon", (weaponId: unknown) => {
    if (typeof weaponId !== "number") return;
    const player = livePlayers.get(socket.id);
    if (!player || !player.loadoutIds.includes(weaponId)) return;

    player.weaponId = weaponId;
    socket.broadcast.emit("player:weaponChanged", {
      socketId: socket.id,
      weaponId,
    });
  });

  socket.on("player:potion", (rawPotionId: unknown) => {
    const player = livePlayers.get(socket.id);
    if (!player) return;
    const now = Date.now();
    // Only allow swapping potion while not active and not on cooldown.
    if (
      (player.potionActiveUntil && now < player.potionActiveUntil) ||
      (player.potionCooldownUntil && now < player.potionCooldownUntil)
    ) {
      return;
    }
    player.potionId = parseValidPotionId(rawPotionId);
  });

  socket.on("player:usePotion", () => {
    const player = livePlayers.get(socket.id);
    if (!player) return;

    const now = Date.now();
    if (player.potionCooldownUntil && now < player.potionCooldownUntil) {
      socket.emit("player:potionDenied", {
        remainingCooldownMs: player.potionCooldownUntil - now,
      });
      return;
    }

    const cfg = POTION_CONFIGS[player.potionId];
    player.potionActiveUntil = now + cfg.durationMs;
    player.potionCooldownUntil = now + cfg.cooldownMs;

    io.emit("player:potionActivated", {
      socketId: socket.id,
      potionId: player.potionId,
      durationMs: cfg.durationMs,
      cooldownMs: cfg.cooldownMs,
    });
  });

  socket.on("player:shoot", (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const { weaponId, projectiles } = payload as {
      weaponId?: unknown;
      projectiles?: unknown;
    };

    const player = livePlayers.get(socket.id);
    if (!player || typeof weaponId !== "number") return;
    if (!player.loadoutIds.includes(weaponId)) return;
    if (
      !Array.isArray(projectiles) ||
      projectiles.length === 0 ||
      projectiles.length > 8
    ) {
      return;
    }

    const validProjectiles = projectiles.filter(
      (
        p,
      ): p is {
        position: [number, number, number];
        velocity: [number, number, number];
      } =>
        Boolean(p) &&
        typeof p === "object" &&
        isFiniteVec3((p as { position?: unknown }).position) &&
        isFiniteVec3((p as { velocity?: unknown }).velocity),
    );

    if (validProjectiles.length === 0) return;

    breakInvisibilityIfActive(player);

    socket.broadcast.emit("player:shot", {
      ownerId: socket.id,
      weaponId,
      projectiles: validProjectiles,
    });
  });

  socket.on("player:laser", (beam: unknown) => {
    if (!beam || typeof beam !== "object") return;
    const { start, end } = beam as { start?: unknown; end?: unknown };
    if (!isFiniteVec3(start) || !isFiniteVec3(end)) return;

    const player = livePlayers.get(socket.id);
    if (!player || !player.loadoutIds.includes(6)) return;

    breakInvisibilityIfActive(player);

    socket.broadcast.emit("player:laser", { start, end });
  });

  socket.on("player:hit", (payload: unknown) => {
    if (!payload || typeof payload !== "object") return;
    const { targetSocketId, weaponId, knockbackDir } = payload as {
      targetSocketId?: unknown;
      weaponId?: unknown;
      knockbackDir?: unknown;
    };

    if (typeof targetSocketId !== "string" || targetSocketId === socket.id)
      return;
    if (typeof weaponId !== "number") return;

    const attacker = livePlayers.get(socket.id);
    const victim = livePlayers.get(targetSocketId);
    if (!attacker || !victim) return;
    if (!attacker.loadoutIds.includes(weaponId)) return;

    if (victim.respawnLockUntil && Date.now() < victim.respawnLockUntil) {
      return;
    }

    const weapon = weaponMap.get(weaponId);
    const baseDamage = weapon ? weapon.damage : 20;
    const hasDamageBoost =
      attacker.potionId === "damage" &&
      Boolean(
        attacker.potionActiveUntil && Date.now() < attacker.potionActiveUntil,
      );
    const damage = hasDamageBoost
      ? Math.round(baseDamage * (POTION_CONFIGS.damage.multiplier ?? 1.35))
      : baseDamage;

    breakInvisibilityIfActive(victim);

    const knockbackByWeapon: Record<number, number> = {
      1: 9,
      2: 16,
      3: 24,
      4: 5,
      5: 18,
      6: 11,
    };
    const knockbackStrength = knockbackByWeapon[weaponId] ?? 9;
    const validDir =
      Array.isArray(knockbackDir) &&
      knockbackDir.length === 2 &&
      typeof knockbackDir[0] === "number" &&
      Number.isFinite(knockbackDir[0]) &&
      typeof knockbackDir[1] === "number" &&
      Number.isFinite(knockbackDir[1]);

    const dirX = validDir ? knockbackDir[0] : 0;
    const dirZ = validDir ? knockbackDir[1] : 0;
    const knockback: [number, number, number] = [
      dirX * knockbackStrength,
      weaponId === 3 ? 7.5 : 4.0,
      dirZ * knockbackStrength,
    ];

    victim.hp = Math.max(0, victim.hp - damage);

    if (victim.hp === 0) {
      respawnPlayer(victim, attacker);
    } else {
      io.emit("player:hp", {
        socketId: targetSocketId,
        hp: victim.hp,
        knockback,
      });
    }
  });

  socket.on("prop:add", (rawProp: unknown) => {
    if (!rawProp || typeof rawProp !== "object") return;
    const p = rawProp as Record<string, unknown>;

    if (typeof p.id !== "string" || p.id.length === 0 || p.id.length > 64)
      return;
    if (typeof p.shape !== "string" || !VALID_SHAPES.has(p.shape)) return;
    if (
      typeof p.posX !== "number" ||
      !Number.isFinite(p.posX) ||
      typeof p.posY !== "number" ||
      !Number.isFinite(p.posY) ||
      typeof p.posZ !== "number" ||
      !Number.isFinite(p.posZ)
    ) {
      return;
    }

    const size =
      typeof p.size === "number" && Number.isFinite(p.size)
        ? Math.max(0.5, Math.min(6, p.size))
        : 2;
    const rotationY =
      typeof p.rotationY === "number" && Number.isFinite(p.rotationY)
        ? p.rotationY
        : 0;
    const density =
      typeof p.density === "number" && Number.isFinite(p.density)
        ? Math.max(0.1, Math.min(10, p.density))
        : 1;
    const color =
      typeof p.color === "string" && HEX_COLOR_REGEX.test(p.color)
        ? p.color
        : "#38bdf8";

    let playerProps = activePropsByPlayer.get(socket.id);
    if (!playerProps) {
      playerProps = new Set<string>();
      activePropsByPlayer.set(socket.id, playerProps);
    }

    if (playerProps.size >= MAX_MESHES_PER_PLAYER) return;

    const safeId = `${socket.id.slice(0, 8)}_${p.id.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    playerProps.add(safeId);

    const payload = {
      id: safeId,
      ownerId: socket.id,
      shape: p.shape,
      posX: p.posX,
      posY: p.posY,
      posZ: p.posZ,
      rotationY,
      size,
      color,
      density,
      isMovable: Boolean(p.isMovable),
    };

    io.emit("prop:added", payload);

    setTimeout(() => {
      const currentSet = activePropsByPlayer.get(socket.id);
      if (currentSet?.delete(safeId)) {
        io.emit("prop:removed", safeId);
      }
    }, MESH_TTL_MS);
  });

  socket.on("prop:clear", () => {
    const owned = activePropsByPlayer.get(socket.id);
    if (!owned || owned.size === 0) return;

    owned.forEach((propId) => io.emit("prop:removed", propId));
    owned.clear();
  });

  socket.on("world:syncObjects", (updates: unknown) => {
    if (!Array.isArray(updates) || updates.length === 0 || updates.length > 50)
      return;
    const validUpdates = updates.filter(
      (u): u is SyncedTransform =>
        Boolean(u) &&
        typeof u === "object" &&
        typeof (u as { id?: unknown }).id === "string" &&
        isFiniteVec3((u as { position?: unknown }).position) &&
        Array.isArray((u as { quaternion?: unknown }).quaternion) &&
        (u as { quaternion: unknown[] }).quaternion.length === 4,
    );

    if (validUpdates.length > 0) {
      socket.broadcast.emit("world:objectsSynced", validUpdates);
    }
  });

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
}
