import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('potions')
export class Potion {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id!: string;

  @Column({ type: 'varchar', length: 48, unique: true })
  name!: string;

  @Column({ type: 'varchar', length: 32, name: 'effect_type' })
  effectType!: string;

  @Column({ type: 'float', default: 1.0 })
  multiplier!: number;

  @Column({ type: 'int', name: 'duration_ms' })
  durationMs!: number;

  @Column({ type: 'int', name: 'cooldown_ms', default: 45000 })
  cooldownMs!: number;

  @Column({ type: 'varchar', length: 16 })
  color!: string;

  @Column({ type: 'varchar', length: 120 })
  summary!: string;
}
