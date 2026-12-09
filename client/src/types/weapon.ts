export interface WeaponConfig {
  id: number;
  name: string;
  ammo: number;
  damage: number;
  cooldown: number;
  design: string;
}

export interface SightConfig {
  range: number;
  dashSize: number;
  gapSize: number;
  color: string;
  spreadAngle?: number;
}

export const DEFAULT_WEAPONS: WeaponConfig[] = [
  { id: 1, name: 'Pistol', ammo: 12, damage: 20, cooldown: 350, design: 'compact-cyan' },
  { id: 2, name: 'Shotgun', ammo: 6, damage: 15, cooldown: 850, design: 'spread-orange' },
  { id: 3, name: 'Bazooka', ammo: 3, damage: 75, cooldown: 1600, design: 'heavy-red' },
  { id: 4, name: 'SMG', ammo: 30, damage: 12, cooldown: 130, design: 'rapid-yellow' },
  { id: 5, name: 'Sniper', ammo: 4, damage: 90, cooldown: 1400, design: 'long-teal' },
  { id: 6, name: 'Laser', ammo: 10, damage: 35, cooldown: 450, design: 'beam-magenta' },
];

export const WEAPON_SIGHTS: Record<number, SightConfig> = {
  1: { range: 38, dashSize: 0.55, gapSize: 0.35, color: '#38bdf8' },
  2: { range: 20, dashSize: 0.35, gapSize: 0.3, color: '#f97316', spreadAngle: 0.22 },
  3: { range: 50, dashSize: 0.9, gapSize: 0.45, color: '#ef4444' },
  4: { range: 28, dashSize: 0.3, gapSize: 0.25, color: '#facc15' },
  5: { range: 95, dashSize: 1.4, gapSize: 0.35, color: '#14b8a6' },
  6: { range: 90, dashSize: 0.7, gapSize: 0.2, color: '#e879f9' },
};

export function getSightConfig(weaponId: number): SightConfig {
  return WEAPON_SIGHTS[weaponId] ?? WEAPON_SIGHTS[1];
}

export type WeaponDesign =
  | 'compact-cyan'
  | 'spread-orange'
  | 'heavy-red'
  | 'rapid-yellow'
  | 'long-teal'
  | 'beam-magenta';