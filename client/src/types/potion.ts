export type PotionId =
  | 'shield'
  | 'low_gravity'
  | 'trap'
  | 'heal'
  | 'jump'
  | 'damage'
  | 'speed'
  | 'invisibility';

export interface PotionConfig {
  id: PotionId;
  name: string;
  shortLabel: string;
  color: string;
  durationMs: number;
  cooldownMs: number;
  summary: string;
}

export const POTION_COOLDOWN_MS = 45_000;

export const POTIONS: PotionConfig[] = [
  {
    id: 'shield',
    name: 'Shield Slam',
    shortLabel: 'SHLD',
    color: '#38bdf8',
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '-50% damage taken · 7s',
  },
  {
    id: 'low_gravity',
    name: 'Low Gravity',
    shortLabel: 'GRAV',
    color: '#818cf8',
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: 'Float jump & airtime · 8s',
  },
  {
    id: 'trap',
    name: 'Trap Surge',
    shortLabel: 'TRAP',
    color: '#22c55e',
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+25% dmg & lockdown · 7s',
  },
  {
    id: 'heal',
    name: 'Heal Pulse',
    shortLabel: 'HEAL',
    color: '#10b981',
    durationMs: 3_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: 'Restore +45 HP · instant',
  },
  {
    id: 'jump',
    name: 'Jump Boost',
    shortLabel: 'JUMP',
    color: '#0ea5e9',
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+45% jump · 8s',
  },
  {
    id: 'damage',
    name: 'Berserk Rage',
    shortLabel: 'RAGE',
    color: '#ef4444',
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+35% damage · 7s',
  },
  {
    id: 'speed',
    name: 'Speed Rush',
    shortLabel: 'SPD',
    color: '#facc15',
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+40% speed · 8s',
  },
  {
    id: 'invisibility',
    name: 'Invisibility',
    shortLabel: 'INV',
    color: '#a855f7',
    durationMs: 6_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: 'Hidden · 6s (breaks on hit/shot)',
  },
];

export const POTION_MAP: Record<PotionId, PotionConfig> = POTIONS.reduce(
  (acc, p) => {
    acc[p.id] = p;
    return acc;
  },
  {} as Record<PotionId, PotionConfig>
);

export function getPotionConfig(id: string | undefined): PotionConfig {
  if (id && id in POTION_MAP) {
    return POTION_MAP[id as PotionId];
  }
  return POTION_MAP.speed;
}

export function isValidPotionId(val: unknown): val is PotionId {
  return typeof val === 'string' && val in POTION_MAP;
}
