'use strict';
require('dotenv').config();
const { Pool } = require('pg');
const { drizzle } = require('drizzle-orm/node-postgres');

const connectionString = process.env.DATABASE_URL || 'postgres://postgres:postgres@localhost:5432/puppeteer_demo';

const pool = new Pool({ connectionString });
const db = drizzle(pool);

module.exports = { db, pool };
