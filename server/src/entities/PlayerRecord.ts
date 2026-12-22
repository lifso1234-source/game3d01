import { Entity, PrimaryGeneratedColumn, Column, UpdateDateColumn } from 'typeorm';

@Entity('players')
export class PlayerRecord {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 32, unique: true })
  username!: string;

  @Column({ type: 'varchar', length: 16, default: '#38bdf8' })
  color!: string;

  @Column({ type: 'varchar', length: 32, name: 'category_id', default: 'tank', nullable: true })
  categoryId!: string | null;

  @Column({ type: 'int', default: 0 })
  kills!: number;

  @Column({ type: 'int', default: 0 })
  deaths!: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}