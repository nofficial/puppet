import { pool } from './client';

let ensured = false;

export async function ensureJobRunsTable() {
  if (ensured) return;
  const sql = `
  CREATE TABLE IF NOT EXISTS job_runs (
    id VARCHAR(64) PRIMARY KEY,
    job_type VARCHAR(32) NOT NULL,
    status VARCHAR(16) NOT NULL,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at TIMESTAMPTZ,
    page_number INT,
    batch_size INT,
    concurrency INT,
    new_pages_inserted INT,
    pages_to_extract INT,
    extracted_count INT,
    total INT,
    downloaded_count INT,
    exit_code INT,
    error_message TEXT,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );
  CREATE INDEX IF NOT EXISTS idx_job_runs_type ON job_runs(job_type);
  CREATE INDEX IF NOT EXISTS idx_job_runs_started_at ON job_runs(started_at);
  `;
  try {
    await pool.query(sql);
    ensured = true;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[web/db] Failed to ensure job_runs table:', e && (e as any).message);
  }
}
