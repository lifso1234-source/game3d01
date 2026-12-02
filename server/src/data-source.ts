import 'reflect-metadata';
import { DataSource } from 'typeorm';
import dotenv from 'dotenv';
import { PlayerRecord } from './entities/PlayerRecord';
import { SavedProp } from './entities/SavedProp';
import { Weapon } from './entities/Weapon';

dotenv.config();

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  synchronize: false,
  logging: false,
  entities: [PlayerRecord, SavedProp, Weapon],
  extra: { max: 5 },
});