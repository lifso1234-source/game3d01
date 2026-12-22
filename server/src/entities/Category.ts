import { Entity, PrimaryColumn, Column } from 'typeorm';

@Entity('categories')
export class Category {
  @PrimaryColumn({ type: 'varchar', length: 32 })
  id!: string;

  @Column({ type: 'varchar', length: 48, unique: true })
  name!: string;

  @Column({ type: 'varchar', length: 120, name: 'role_summary' })
  roleSummary!: string;

  @Column({ type: 'varchar', length: 16 })
  color!: string;

  @Column({ type: 'varchar', length: 16, name: 'accent_color' })
  accentColor!: string;

  @Column({ type: 'varchar', length: 32, name: 'appearance_style' })
  appearanceStyle!: string;

  @Column({ type: 'int', name: 'max_hp', default: 100 })
  maxHp!: number;

  @Column({ type: 'float', name: 'move_speed', default: 9.5 })
  moveSpeed!: number;

  @Column({ type: 'float', name: 'jump_force', default: 9.6 })
  jumpForce!: number;

  @Column({ type: 'varchar', length: 32, name: 'default_potion_id', nullable: true })
  defaultPotionId!: string | null;
}
