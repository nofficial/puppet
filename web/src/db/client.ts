import dotenv from 'dotenv';
import path from 'path';
// Load env files in order: .env.local (web), then .env (web) if still missing, then parent .env as final fallback
dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
}
if (!process.env.DATABASE_URL) {
  dotenv.config({ path: path.resolve(process.cwd(), '..', '.env') });
}
import { Pool } from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/puppeteer_demo';
if (!process.env.DATABASE_URL) {
  console.warn('[web/db] DATABASE_URL not set. Falling back to postgres://postgres:postgres@localhost:5432/puppeteer_demo');
}

const globalForDb = globalThis as unknown as {
  __dbPool?: Pool;
  __db?: ReturnType<typeof drizzle>;
};

export const pool = globalForDb.__dbPool ?? new Pool({
  connectionString,
  max: parseInt(process.env.PG_POOL_MAX || '5', 10),
  idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT_MS || '30000', 10),
  connectionTimeoutMillis: parseInt(process.env.PG_CONNECT_TIMEOUT_MS || '10000', 10),
});

export const db = globalForDb.__db ?? drizzle(pool);

if (!globalForDb.__dbPool) {
  globalForDb.__dbPool = pool;
}
if (!globalForDb.__db) {
  globalForDb.__db = db;
}
