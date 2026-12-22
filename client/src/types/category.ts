import type { PotionId } from './potion';

export type CategoryId =
  | 'tank'
  | 'mage'
  | 'trapper'
  | 'support'
  | 'grappler'
  | 'berserker';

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

export const CATEGORIES: CategoryConfig[] = [
  {
    id: 'tank',
    name: 'Tank',
    roleSummary: 'Tower holder, shield & knockback slam',
    color: '#64748b',
    accentColor: '#38bdf8',
    appearanceStyle: 'tank',
    maxHp: 135,
    moveSpeed: 8.4,
    jumpForce: 9.2,
    weaponIds: [2, 3, 1],
    potionIds: ['shield', 'jump'],
    defaultPotionId: 'shield',
  },
  {
    id: 'mage',
    name: 'Mage',
    roleSummary: 'Physics control, low-gravity & knockback',
    color: '#6366f1',
    accentColor: '#c084fc',
    appearanceStyle: 'mage',
    maxHp: 90,
    moveSpeed: 9.6,
    jumpForce: 10.4,
    weaponIds: [6, 3, 5],
    potionIds: ['low_gravity', 'invisibility'],
    defaultPotionId: 'low_gravity',
  },
  {
    id: 'trapper',
    name: 'Trapper',
    roleSummary: 'Chokepoint lockdown & tactical traps',
    color: '#16a34a',
    accentColor: '#facc15',
    appearanceStyle: 'trapper',
    maxHp: 100,
    moveSpeed: 9.4,
    jumpForce: 9.6,
    weaponIds: [4, 2, 5],
    potionIds: ['trap', 'invisibility'],
    defaultPotionId: 'trap',
  },
  {
    id: 'support',
    name: 'Support / Medic',
    roleSummary: 'Healing, shields & team buffs',
    color: '#10b981',
    accentColor: '#f8fafc',
    appearanceStyle: 'support',
    maxHp: 105,
    moveSpeed: 9.8,
    jumpForce: 9.8,
    weaponIds: [1, 4, 6],
    potionIds: ['heal', 'speed'],
    defaultPotionId: 'heal',
  },
  {
    id: 'grappler',
    name: 'Grappler',
    roleSummary: 'Hook pulls, vertical mobility & prop yanking',
    color: '#f97316',
    accentColor: '#38bdf8',
    appearanceStyle: 'grappler',
    maxHp: 95,
    moveSpeed: 10.4,
    jumpForce: 11.2,
    weaponIds: [2, 4, 1],
    potionIds: ['jump', 'speed'],
    defaultPotionId: 'jump',
  },
  {
    id: 'berserker',
    name: 'Berserker',
    roleSummary: 'Close-range rush, low-HP rage & speed boost',
    color: '#dc2626',
    accentColor: '#fbbf24',
    appearanceStyle: 'berserker',
    maxHp: 110,
    moveSpeed: 10.2,
    jumpForce: 9.8,
    weaponIds: [2, 4, 3],
    potionIds: ['damage', 'speed'],
    defaultPotionId: 'damage',
  },
];

export const CATEGORY_MAP: Record<CategoryId, CategoryConfig> =
  CATEGORIES.reduce(
    (acc, c) => {
      acc[c.id] = c;
      return acc;
    },
    {} as Record<CategoryId, CategoryConfig>
  );

export function isValidCategoryId(val: unknown): val is CategoryId {
  return typeof val === 'string' && val in CATEGORY_MAP;
}

export function getCategoryConfig(id: string | undefined): CategoryConfig {
  if (id && id in CATEGORY_MAP) {
    return CATEGORY_MAP[id as CategoryId];
  }
  return CATEGORY_MAP.tank;
}
