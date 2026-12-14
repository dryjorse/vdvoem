import { Logger } from '@nestjs/common';
import { drizzle } from 'drizzle-orm/node-postgres';
import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { resolve } from 'node:path';
import pg from 'pg';
import { config } from './config.js';

/** Применяет SQL-миграции из apps/server/drizzle при старте (в облаке нет ручного шага). */
export async function runMigrations() {
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    await migrate(drizzle(pool), { migrationsFolder: resolve(process.cwd(), 'drizzle') });
    new Logger('Migrations').log('База данных в актуальном состоянии');
  } finally {
    await pool.end();
  }
}
