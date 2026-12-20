export type PotionId = 'jump' | 'damage' | 'speed' | 'invisibility';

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
    id: 'jump',
    name: 'Jump Boost',
    shortLabel: 'JUMP',
    color: '#38bdf8',
    durationMs: 8_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+45% jump · 8s',
  },
  {
    id: 'damage',
    name: 'Damage',
    shortLabel: 'DMG',
    color: '#ef4444',
    durationMs: 7_000,
    cooldownMs: POTION_COOLDOWN_MS,
    summary: '+35% damage · 7s',
  },
  {
    id: 'speed',
    name: 'Speed',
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
