import type { PlayerRecord } from "../entities/PlayerRecord";
import type { Weapon } from "../entities/Weapon";

export interface SocketJwtPayload {
  userId: number;
  username: string;
}

export type PotionId =
  | "shield"
  | "low_gravity"
  | "trap"
  | "heal"
  | "jump"
  | "damage"
  | "speed"
  | "invisibility";

export type CategoryId =
  | "tank"
  | "mage"
  | "trapper"
  | "support"
  | "grappler"
  | "berserker";

export interface PotionConfig {
  id: PotionId;
  name: string;
  effectType: string;
  durationMs: number;
  cooldownMs: number;
  multiplier: number;
  color: string;
  summary: string;
}

export interface CategoryConfig {
  id: CategoryId;
  name: string;
  roleSummary: string;
  color: string;
  accentColor: string;
  appearanceStyle: CategoryId;
  maxHp: number;
  moveSpeed: number;
  jumpForce: number;
  weaponIds: number[];
  potionIds: PotionId[];
  defaultPotionId: PotionId;
}

export const POTION_COOLDOWN_MS = 45_000;

export const POTION_CONFIGS: Record<PotionId, PotionConfig> = {
  shield: {
    id: "shield",
    name: "Shield Slam",
    effectType: "shield",
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 0.5,
    color: "#38bdf8",
    summary: "-50% damage taken · 7s",
  },
  low_gravity: {
    id: "low_gravity",
    name: "Low Gravity",
    effectType: "low_gravity",
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.35,
    color: "#818cf8",
    summary: "Float jump & airtime · 8s",
  },
  trap: {
    id: "trap",
    name: "Trap Surge",
    effectType: "trap",
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.25,
    color: "#22c55e",
    summary: "+25% dmg & lockdown · 7s",
  },
  heal: {
    id: "heal",
    name: "Heal Pulse",
    effectType: "heal",
    durationMs: 3_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 45,
    color: "#10b981",
    summary: "Restore +45 HP · instant",
  },
  jump: {
    id: "jump",
    name: "Jump Boost",
    effectType: "jump",
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.45,
    color: "#0ea5e9",
    summary: "+45% jump height · 8s",
  },
  damage: {
    id: "damage",
    name: "Berserk Rage",
    effectType: "damage",
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.35,
    color: "#ef4444",
    summary: "+35% weapon damage · 7s",
  },
  speed: {
    id: "speed",
    name: "Speed Rush",
    effectType: "speed",
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.4,
    color: "#facc15",
    summary: "+40% move speed · 8s",
  },
  invisibility: {
    id: "invisibility",
    name: "Invisibility",
    effectType: "invisibility",
    durationMs: 6_000,
    cooldownMs: POTION_COOLDOWN_MS,
    multiplier: 1.0,
    color: "#a855f7",
    summary: "Hidden · 6s (breaks on hit/shot)",
  },
};

export const CATEGORY_CONFIGS: Record<CategoryId, CategoryConfig> = {
  tank: {
    id: "tank",
    name: "Tank",
    roleSummary: "Tower holder, shield & knockback slam",
    color: "#64748b",
    accentColor: "#38bdf8",
    appearanceStyle: "tank",
    maxHp: 135,
    moveSpeed: 8.4,
    jumpForce: 9.2,
    weaponIds: [2, 3, 1],
    potionIds: ["shield", "jump"],
    defaultPotionId: "shield",
  },
  mage: {
    id: "mage",
    name: "Mage",
    roleSummary: "Physics control, low-gravity & knockback",
    color: "#6366f1",
    accentColor: "#c084fc",
    appearanceStyle: "mage",
    maxHp: 90,
    moveSpeed: 9.6,
    jumpForce: 10.4,
    weaponIds: [6, 3, 5],
    potionIds: ["low_gravity", "invisibility"],
    defaultPotionId: "low_gravity",
  },
  trapper: {
    id: "trapper",
    name: "Trapper",
    roleSummary: "Chokepoint lockdown & tactical traps",
    color: "#16a34a",
    accentColor: "#facc15",
    appearanceStyle: "trapper",
    maxHp: 100,
    moveSpeed: 9.4,
    jumpForce: 9.6,
    weaponIds: [4, 2, 5],
    potionIds: ["trap", "invisibility"],
    defaultPotionId: "trap",
  },
  support: {
    id: "support",
    name: "Support / Medic",
    roleSummary: "Healing, shields & team buffs",
    color: "#10b981",
    accentColor: "#f8fafc",
    appearanceStyle: "support",
    maxHp: 105,
    moveSpeed: 9.8,
    jumpForce: 9.8,
    weaponIds: [1, 4, 6],
    potionIds: ["heal", "speed"],
    defaultPotionId: "heal",
  },
  grappler: {
    id: "grappler",
    name: "Grappler",
    roleSummary: "Hook pulls, vertical mobility & prop yanking",
    color: "#f97316",
    accentColor: "#38bdf8",
    appearanceStyle: "grappler",
    maxHp: 95,
    moveSpeed: 10.4,
    jumpForce: 11.2,
    weaponIds: [2, 4, 1],
    potionIds: ["jump", "speed"],
    defaultPotionId: "jump",
  },
  berserker: {
    id: "berserker",
    name: "Berserker",
    roleSummary: "Close-range rush, low-HP rage & speed boost",
    color: "#dc2626",
    accentColor: "#fbbf24",
    appearanceStyle: "berserker",
    maxHp: 110,
    moveSpeed: 10.2,
    jumpForce: 9.8,
    weaponIds: [2, 4, 3],
    potionIds: ["damage", "speed"],
    defaultPotionId: "damage",
  },
};

export const VALID_POTIONS = new Set<string>(Object.keys(POTION_CONFIGS));
export const VALID_CATEGORIES = new Set<string>(Object.keys(CATEGORY_CONFIGS));

export function parseValidCategoryId(raw: unknown): CategoryId {
  const candidate =
    typeof raw === "string"
      ? raw.trim().toLowerCase()
      : typeof raw === "object" &&
          raw !== null &&
          "id" in raw &&
          typeof (raw as { id: unknown }).id === "string"
        ? (raw as { id: string }).id.trim().toLowerCase()
        : "";

  if (VALID_CATEGORIES.has(candidate)) {
    return candidate as CategoryId;
  }
  return "tank";
}

export function parseValidPotionId(
  raw: unknown,
  categoryId?: CategoryId,
): PotionId {
  const allowed = categoryId
    ? CATEGORY_CONFIGS[categoryId].potionIds
    : (Object.keys(POTION_CONFIGS) as PotionId[]);
  if (typeof raw === "string" && allowed.includes(raw as PotionId)) {
    return raw as PotionId;
  }
  return categoryId ? CATEGORY_CONFIGS[categoryId].defaultPotionId : "speed";
}

export interface LivePlayer {
  socketId: string;
  dbRecord: PlayerRecord;
  categoryId: CategoryId;
  maxHp: number;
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
  {
    id: 1,
    name: "Pistol",
    ammo: 12,
    damage: 20,
    cooldown: 350,
    design: "compact-cyan",
    maxRange: 38,
    maxYawOffset: 0.55,
    maxPitchOffset: 0.35,
    spreadAngle: 0.04,
  },
  {
    id: 2,
    name: "Shotgun",
    ammo: 6,
    damage: 15,
    cooldown: 850,
    design: "spread-orange",
    maxRange: 18,
    maxYawOffset: 0.85,
    maxPitchOffset: 0.45,
    spreadAngle: 0.16,
  },
  {
    id: 3,
    name: "Bazooka",
    ammo: 3,
    damage: 75,
    cooldown: 1600,
    design: "heavy-red",
    maxRange: 42,
    maxYawOffset: 0.42,
    maxPitchOffset: 0.28,
    spreadAngle: 0.03,
  },
  {
    id: 4,
    name: "SMG",
    ammo: 30,
    damage: 12,
    cooldown: 130,
    design: "rapid-yellow",
    maxRange: 26,
    maxYawOffset: 0.7,
    maxPitchOffset: 0.4,
    spreadAngle: 0.08,
  },
  {
    id: 5,
    name: "Sniper",
    ammo: 4,
    damage: 90,
    cooldown: 1400,
    design: "long-teal",
    maxRange: 75,
    maxYawOffset: 0.22,
    maxPitchOffset: 0.16,
    spreadAngle: 0.01,
  },
  {
    id: 6,
    name: "Laser",
    ammo: 10,
    damage: 35,
    cooldown: 450,
    design: "beam-magenta",
    maxRange: 55,
    maxYawOffset: 0.35,
    maxPitchOffset: 0.25,
    spreadAngle: 0.02,
  },
];

export const SPAWN_POINTS: Array<[number, number, number]> = [
  [0, 2, 0],
  [18, 2, 18],
  [-18, 2, 18],
  [18, 2, -18],
  [-18, 2, -18],
];

export const VALID_SHAPES = new Set([
  "cube",
  "wall",
  "bridge",
  "ramp",
  "tetrapod",
]);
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
