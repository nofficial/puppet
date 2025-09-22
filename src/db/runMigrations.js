'use strict';
require('dotenv').config();
const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');
const { migrate } = require('drizzle-orm/node-postgres/migrator');

(async () => {
  const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/puppeteer_demo';
  const pool = new Pool({ connectionString });
  const db = drizzle(pool);
  try {
    console.log('[drizzle] Running migrations from ./drizzle');
    await migrate(db, { migrationsFolder: 'drizzle' });
    console.log('[drizzle] Migrations completed');
  } catch (e) {
    console.error('[drizzle] Migration failed:', e && (e.stack || e.message || e));
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
})();
