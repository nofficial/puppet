'use strict';
require('dotenv').config();
const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/puppeteer_demo';

const pool = new Pool({
  connectionString,
  max: parseInt(process.env.PG_POOL_MAX || '5', 10),
  idleTimeoutMillis: parseInt(process.env.PG_IDLE_TIMEOUT_MS || '30000', 10),
  connectionTimeoutMillis: parseInt(process.env.PG_CONNECT_TIMEOUT_MS || '10000', 10),
});
const db = drizzle(pool);

module.exports = { db, pool };
