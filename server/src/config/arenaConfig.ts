// import type { PlayerRecord } from "../entities/PlayerRecord";
// import type { Weapon } from "../entities/Weapon";

// export interface SocketJwtPayload {
//   userId: number;
//   username: string;
// }

// export interface LivePlayer {
//   socketId: string;
//   dbRecord: PlayerRecord;
//   position: [number, number, number];
//   rotationY: number;
//   hp: number;
//   weaponId: number;
//   loadoutIds: number[];
//   respawnLockUntil?: number;
// }

// export interface SyncedTransform {
//   id: string;
//   position: [number, number, number];
//   quaternion: [number, number, number, number];
// }

// export const PLAYER_COLORS = [
//   "#38bdf8",
//   "#f97316",
//   "#22c55e",
//   "#a855f7",
//   "#ec4899",
//   "#facc15",
//   "#14b8a6",
// ];

// export const DEFAULT_WEAPONS: Array<{
//   id: number;
//   name: string;
//   damage: number;
//   cooldown: number;
//   ammo: number;
//   design: string;
// }> = [
//   { id: 1, name: "Pistol", ammo: 12, damage: 20, cooldown: 350, design: "compact-cyan" },
//   { id: 2, name: "Shotgun", ammo: 6, damage: 15, cooldown: 850, design: "spread-orange" },
//   { id: 3, name: "Bazooka", ammo: 3, damage: 75, cooldown: 1600, design: "heavy-red" },
//   { id: 4, name: "SMG", ammo: 30, damage: 12, cooldown: 130, design: "rapid-yellow" },
//   { id: 5, name: "Sniper", ammo: 4, damage: 90, cooldown: 1400, design: "long-teal" },
//   { id: 6, name: "Laser", ammo: 10, damage: 35, cooldown: 450, design: "beam-magenta" },
// ];

// export const SPAWN_POINTS: Array<[number, number, number]> = [
//   [0, 2, 0],
//   [18, 2, 18],
//   [-18, 2, 18],
//   [18, 2, -18],
//   [-18, 2, -18],
// ];

// export const VALID_SHAPES = new Set(["cube", "wall", "bridge", "ramp", "tetrapod"]);
// export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
// export const MAX_MESHES_PER_PLAYER = 5;
// export const MESH_TTL_MS = 5000;

// export function isFiniteVec3(val: unknown): val is [number, number, number] {
//   return (
//     Array.isArray(val) &&
//     val.length === 3 &&
//     typeof val[0] === "number" &&
//     Number.isFinite(val[0]) &&
//     typeof val[1] === "number" &&
//     Number.isFinite(val[1]) &&
//     typeof val[2] === "number" &&
//     Number.isFinite(val[2])
//   );
// }

// export function sanitizeUsername(raw: unknown): string {
//   if (typeof raw !== "string") return "";
//   return raw
//     .trim()
//     .replace(/[^a-zA-Z0-9_-]/g, "")
//     .slice(0, 20);
// }

// export function parseValidLoadout(
//   ids: unknown,
//   weaponMap: Map<number, Weapon>,
// ): number[] {
//   if (!Array.isArray(ids)) return [1, 2, 3];
//   const validUnique = Array.from(
//     new Set(
//       ids.filter(
//         (id): id is number => typeof id === "number" && weaponMap.has(id),
//       ),
//     ),
//   ).slice(0, 3);
//   return validUnique.length === 3 ? validUnique : [1, 2, 3];
// }












import type { PlayerRecord } from "../entities/PlayerRecord";
import type { Weapon } from "../entities/Weapon";

export interface SocketJwtPayload {
  userId: number;
  username: string;
}

export type PotionId = "jump" | "damage" | "speed" | "invisibility";

export interface PotionConfig {
  id: PotionId;
  name: string;
  durationMs: number;
  cooldownMs: number;
  multiplier?: number;
}

export const POTION_COOLDOWN_MS = 45_000;

export const POTION_CONFIGS: Record<PotionId, PotionConfig> = {
  jump: {
    id: "jump",
    name: "Jump Boost",
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.45,
  },
  damage: {
    id: "damage",
    name: "Damage",
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.35,
  },
  speed: {
    id: "speed",
    name: "Speed",
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.4,
  },
  invisibility: {
    id: "invisibility",
    name: "Invisibility",
    durationMs: 6_000,
    cooldownMs: POTION_COOLDOWN_MS,
  },
};

export const VALID_POTIONS = new Set<string>(Object.keys(POTION_CONFIGS));

export function parseValidPotionId(raw: unknown): PotionId {
  if (typeof raw === "string" && VALID_POTIONS.has(raw)) {
    return raw as PotionId;
  }
  return "speed";
}

export interface LivePlayer {
  socketId: string;
  dbRecord: PlayerRecord;
  position: [number, number, number];
  rotationY: number;
  hp: number;
  weaponId: number;
  loadoutIds: number[];
  potionId: PotionId;
  potionActiveUntil?: number;
  potionCooldownUntil?: number;
  respawnLockUntil?: number;
}

export interface SyncedTransform {
  id: string;
  position: [number, number, number];
  quaternion: [number, number, number, number];
}

export interface WeaponSeedConfig {
  id: number;
  name: string;
  ammo: number;
  damage: number;
  cooldown: number;
  design: string;
  maxRange: number;
  maxYawOffset: number;
  maxPitchOffset: number;
  spreadAngle: number;
}

export const PLAYER_COLORS = [
  "#38bdf8",
  "#f97316",
  "#22c55e",
  "#a855f7",
  "#ec4899",
  "#facc15",
  "#14b8a6",
];

export const DEFAULT_WEAPONS: WeaponSeedConfig[] = [
  { id: 1, name: "Pistol", ammo: 12, damage: 20, cooldown: 350, design: "compact-cyan", maxRange: 38, maxYawOffset: 0.55, maxPitchOffset: 0.35, spreadAngle: 0.04 },
  { id: 2, name: "Shotgun", ammo: 6, damage: 15, cooldown: 850, design: "spread-orange", maxRange: 18, maxYawOffset: 0.85, maxPitchOffset: 0.45, spreadAngle: 0.16 },
  { id: 3, name: "Bazooka", ammo: 3, damage: 75, cooldown: 1600, design: "heavy-red", maxRange: 42, maxYawOffset: 0.42, maxPitchOffset: 0.28, spreadAngle: 0.03 },
  { id: 4, name: "SMG", ammo: 30, damage: 12, cooldown: 130, design: "rapid-yellow", maxRange: 26, maxYawOffset: 0.70, maxPitchOffset: 0.40, spreadAngle: 0.08 },
  { id: 5, name: "Sniper", ammo: 4, damage: 90, cooldown: 1400, design: "long-teal", maxRange: 75, maxYawOffset: 0.22, maxPitchOffset: 0.16, spreadAngle: 0.01 },
  { id: 6, name: "Laser", ammo: 10, damage: 35, cooldown: 450, design: "beam-magenta", maxRange: 55, maxYawOffset: 0.35, maxPitchOffset: 0.25, spreadAngle: 0.02 },
];

export const SPAWN_POINTS: Array<[number, number, number]> = [
  [0, 2, 0],
  [18, 2, 18],
  [-18, 2, 18],
  [18, 2, -18],
  [-18, 2, -18],
];

export const VALID_SHAPES = new Set(["cube", "wall", "bridge", "ramp", "tetrapod"]);
export const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;
export const MAX_MESHES_PER_PLAYER = 5;
export const MESH_TTL_MS = 5000;

export function isFiniteVec3(val: unknown): val is [number, number, number] {
  return (
    Array.isArray(val) &&
    val.length === 3 &&
    typeof val[0] === "number" &&
    Number.isFinite(val[0]) &&
    typeof val[1] === "number" &&
    Number.isFinite(val[1]) &&
    typeof val[2] === "number" &&
    Number.isFinite(val[2])
  );
}

export function sanitizeUsername(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 20);
}

export function parseValidLoadout(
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