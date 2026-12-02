import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('weapons')
export class Weapon {
  @PrimaryColumn({ type: 'int' })
  id!: number;

  @Column({ type: 'varchar', length: 32, unique: true })
  name!: string;

  @Column({ type: 'int' })
  ammo!: number;

  @Column({ type: 'int' })
  damage!: number;

  @Column({ type: 'int' })
  cooldown!: number;

  @Column({ type: 'varchar', length: 32 })
  design!: string;
}