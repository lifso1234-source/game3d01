export type WeaponDesign =
  | 'compact-cyan'
  | 'spread-orange'
  | 'heavy-red'
  | 'rapid-yellow'
  | 'long-teal'
  | 'beam-magenta';

export interface WeaponConfig {
  id: number;
  name: string;
  ammo: number;
  damage: number;
  cooldown: number;
  design: WeaponDesign;
}

export const DEFAULT_WEAPONS: WeaponConfig[] = [
  { id: 1, name: 'Pistol', ammo: 12, damage: 20, cooldown: 350, design: 'compact-cyan' },
  { id: 2, name: 'Shotgun', ammo: 6, damage: 15, cooldown: 850, design: 'spread-orange' },
  { id: 3, name: 'Bazooka', ammo: 3, damage: 75, cooldown: 1600, design: 'heavy-red' },
  { id: 4, name: 'SMG', ammo: 30, damage: 12, cooldown: 130, design: 'rapid-yellow' },
  { id: 5, name: 'Sniper', ammo: 4, damage: 90, cooldown: 1400, design: 'long-teal' },
  { id: 6, name: 'Laser', ammo: 10, damage: 35, cooldown: 450, design: 'beam-magenta' },
];