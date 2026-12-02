import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('saved_props')
export class SavedProp {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  id!: string;

  @Column({ type: 'varchar', length: 16 })
  shape!: 'box' | 'sphere' | 'cylinder' | 'cone';

  @Column({ name: 'pos_x', type: 'double precision' })
  posX!: number;

  @Column({ name: 'pos_y', type: 'double precision' })
  posY!: number;

  @Column({ name: 'pos_z', type: 'double precision' })
  posZ!: number;

  @Column({ type: 'double precision' })
  size!: number;

  @Column({ type: 'varchar', length: 16 })
  color!: string;

  @Column({ type: 'double precision' })
  density!: number;

  @Column({ name: 'is_movable', type: 'boolean', default: true })
  isMovable!: boolean;
}