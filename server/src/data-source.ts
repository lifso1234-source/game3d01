import 'reflect-metadata';
import { DataSource } from 'typeorm';
import dotenv from 'dotenv';
import { PlayerRecord } from './entities/PlayerRecord';
import { SavedProp } from './entities/SavedProp';
import { Weapon } from './entities/Weapon';
import { Potion } from './entities/Potion';
import { Category } from './entities/Category';

dotenv.config();

export const AppDataSource = new DataSource({
  type: 'postgres',
  url: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
  synchronize: false,
  logging: false,
  entities: [PlayerRecord, SavedProp, Weapon, Potion, Category],
  extra: { max: 5 },
});