// import { Entity, PrimaryColumn, Column } from 'typeorm';

// @Entity('weapons')
// export class Weapon {
//   @PrimaryColumn({ type: 'int' })
//   id!: number;

//   @Column({ type: 'varchar', length: 32, unique: true })
//   name!: string;

//   @Column({ type: 'int' })
//   ammo!: number;

//   @Column({ type: 'int' })
//   damage!: number;

//   @Column({ type: 'int' })
//   cooldown!: number;

//   @Column({ type: 'varchar', length: 32 })
//   design!: string;
// }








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

  @Column({ type: 'float', name: 'max_range', default: 38 })
  maxRange!: number;

  @Column({ type: 'float', name: 'max_yaw_offset', default: 0.55 })
  maxYawOffset!: number;

  @Column({ type: 'float', name: 'max_pitch_offset', default: 0.35 })
  maxPitchOffset!: number;

  @Column({ type: 'float', name: 'spread_angle', default: 0.04 })
  spreadAngle!: number;
}