'use strict';
const { pool } = require('./client');

let ensured = false;

async function ensureLogsTable() {
  if (ensured) return;
  const sql = `
  CREATE TABLE IF NOT EXISTS job_logs (
    id BIGSERIAL PRIMARY KEY,
    job_id VARCHAR(64),
    job_type VARCHAR(32),
    level VARCHAR(16) NOT NULL,
    message TEXT NOT NULL,
    meta JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_job_logs_job_id ON job_logs(job_id);
  CREATE INDEX IF NOT EXISTS idx_job_logs_job_type ON job_logs(job_type);
  CREATE INDEX IF NOT EXISTS idx_job_logs_created_at ON job_logs(created_at);
  `;
  try {
    await pool.query(sql);
    ensured = true;
  } catch (e) {
    // Avoid crashing if table creation fails; logs will fallback to console-only
    console.error('[logs] Failed to ensure job_logs table:', e && (e.message || e));
  }
}

module.exports = { ensureLogsTable };
