export interface WeaponConfig {
  id: number;
  name: string;
  ammo: number;
  damage: number;
  cooldown: number;
  design: string;
}

export const DEFAULT_WEAPONS: WeaponConfig[] = [
  { id: 1, name: 'Pistol', ammo: 12, damage: 20, cooldown: 350, design: 'compact-cyan' },
  { id: 2, name: 'Shotgun', ammo: 6, damage: 15, cooldown: 850, design: 'spread-orange' },
  { id: 3, name: 'Bazooka', ammo: 3, damage: 75, cooldown: 1600, design: 'heavy-red' },
];