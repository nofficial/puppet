export type JobType = 'extract' | 'download' | 'cleanup';
export type JobStatus = 'running' | 'completed' | 'failed' | 'canceled';

export interface JobRun {
  id: string;
  type: JobType;
  status: JobStatus;
  startedAt: string; // ISO
  endedAt?: string; // ISO
  pageNumber?: number;
  batchSize?: number;
  concurrency?: number;
  newPagesInserted?: number;
  pagesToExtract?: number;
  extractedCount?: number;
  total?: number;
  downloadedCount?: number;
  exitCode?: number;
  errorMessage?: string;
  logs: string[];
}

const runs = new Map<string, JobRun>();

// DB persistence
import { pool } from '../db/client';
import { ensureJobRunsTable } from '../db/ensureJobRunsTable';

async function persistRunUpsert(run: JobRun) {
  try {
    await ensureJobRunsTable();
    await pool.query(
      `INSERT INTO job_runs (id, job_type, status, started_at, ended_at, page_number, batch_size, concurrency, new_pages_inserted, pages_to_extract, extracted_count, total, downloaded_count, exit_code, error_message, updated_at)
       VALUES ($1, $2, $3, to_timestamp($4::double precision/1000), to_timestamp($5::double precision/1000), $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, NOW())
       ON CONFLICT (id) DO UPDATE SET
         job_type = EXCLUDED.job_type,
         status = EXCLUDED.status,
         started_at = EXCLUDED.started_at,
         ended_at = EXCLUDED.ended_at,
         page_number = EXCLUDED.page_number,
         batch_size = EXCLUDED.batch_size,
         concurrency = EXCLUDED.concurrency,
         new_pages_inserted = EXCLUDED.new_pages_inserted,
         pages_to_extract = EXCLUDED.pages_to_extract,
         extracted_count = EXCLUDED.extracted_count,
         total = EXCLUDED.total,
         downloaded_count = EXCLUDED.downloaded_count,
         exit_code = EXCLUDED.exit_code,
         error_message = EXCLUDED.error_message,
         updated_at = NOW()`,
      [
        run.id,
        run.type,
        run.status,
        Date.parse(run.startedAt),
        run.endedAt ? Date.parse(run.endedAt) : null,
        run.pageNumber ?? null,
        run.batchSize ?? null,
        run.concurrency ?? null,
        run.newPagesInserted ?? null,
        run.pagesToExtract ?? null,
        run.extractedCount ?? null,
        run.total ?? null,
        run.downloadedCount ?? null,
        run.exitCode ?? null,
        run.errorMessage ?? null,
      ]
    );
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[jobStore] persist upsert failed:', (e as any)?.message);
  }
}

async function persistRunPatch(id: string, patch: Partial<JobRun>) {
  try {
    await ensureJobRunsTable();
    const sets: string[] = ['updated_at = NOW()'];
    const params: any[] = [];
    function set(col: string, val: any) { params.push(val); sets.push(`${col} = $${params.length}`); }
    if (patch.type) set('job_type', patch.type);
    if (patch.status) set('status', patch.status);
    if (patch.startedAt) set('started_at', new Date(patch.startedAt));
    if (patch.endedAt) set('ended_at', new Date(patch.endedAt));
    if (patch.pageNumber !== undefined) set('page_number', patch.pageNumber);
    if (patch.batchSize !== undefined) set('batch_size', patch.batchSize);
    if (patch.concurrency !== undefined) set('concurrency', patch.concurrency);
    if (patch.newPagesInserted !== undefined) set('new_pages_inserted', patch.newPagesInserted);
    if (patch.pagesToExtract !== undefined) set('pages_to_extract', patch.pagesToExtract);
    if (patch.extractedCount !== undefined) set('extracted_count', patch.extractedCount);
    if (patch.total !== undefined) set('total', patch.total);
    if (patch.downloadedCount !== undefined) set('downloaded_count', patch.downloadedCount);
    if (patch.exitCode !== undefined) set('exit_code', patch.exitCode);
    if (patch.errorMessage !== undefined) set('error_message', patch.errorMessage);
    if (sets.length > 1) {
      params.push(id);
      await pool.query(`UPDATE job_runs SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    }
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('[jobStore] persist patch failed:', (e as any)?.message);
  }
}

export function createRun(init: JobRun) {
  runs.set(init.id, { ...init, logs: init.logs || [] });
  // Fire-and-forget DB upsert
  // eslint-disable-next-line @typescript-eslint/no-floating-promises
  persistRunUpsert({ ...init, logs: [] });
}

export function updateRun(id: string, patch: Partial<JobRun>) {
  const prev = runs.get(id);
  if (!prev) return;
  runs.set(id, { ...prev, ...patch });
  // Fire-and-forget DB update
  // eslint-disable-next-line @typescript-eslint/no-floating-promises
  persistRunPatch(id, patch);
}

export function appendLog(id: string, line: string) {
  const prev = runs.get(id);
  if (!prev) return;
  const next = prev.logs.concat(line);
  // keep last 500 lines
  const trimmed = next.length > 500 ? next.slice(next.length - 500) : next;
  runs.set(id, { ...prev, logs: trimmed });
}

export function listRuns(): JobRun[] {
  return Array.from(runs.values()).sort((a, b) => (b.startedAt.localeCompare(a.startedAt)));
}

export function getRun(id: string) {
  return runs.get(id) || null;
}
