import { NextResponse } from 'next/server';
import { listRuns } from '../../../lib/jobStore';
import { pool } from '../../../db/client';
import { ensureJobRunsTable } from '../../../db/ensureJobRunsTable';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const memRuns = listRuns();
    await ensureJobRunsTable();
    const dbRes = await pool.query('SELECT * FROM job_runs ORDER BY started_at DESC LIMIT 200');
    const dbRuns = (dbRes.rows || []).map((r: any) => ({
      id: r.id,
      type: r.job_type,
      status: r.status,
      startedAt: r.started_at ? new Date(r.started_at).toISOString() : new Date().toISOString(),
      endedAt: r.ended_at ? new Date(r.ended_at).toISOString() : undefined,
      pageNumber: r.page_number ?? undefined,
      batchSize: r.batch_size ?? undefined,
      concurrency: r.concurrency ?? undefined,
      newPagesInserted: r.new_pages_inserted ?? undefined,
      pagesToExtract: r.pages_to_extract ?? undefined,
      extractedCount: r.extracted_count ?? undefined,
      total: r.total ?? undefined,
      downloadedCount: r.downloaded_count ?? undefined,
      exitCode: r.exit_code ?? undefined,
      errorMessage: r.error_message ?? undefined,
      logs: [],
    }));
    // Merge: prefer memory version when IDs overlap
    const byId = new Map<string, any>();
    for (const r of dbRuns) byId.set(r.id, r);
    for (const r of memRuns) byId.set(r.id, r);
    const merged = Array.from(byId.values()).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    return NextResponse.json({ ok: true, runs: merged });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
