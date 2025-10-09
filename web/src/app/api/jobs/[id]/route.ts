import { NextRequest, NextResponse } from 'next/server';
import { getRun } from '../../../../lib/jobStore';
import { pool } from '../../../../db/client';
import { ensureJobRunsTable } from '../../../../db/ensureJobRunsTable';

export const runtime = 'nodejs';

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const memRun = getRun(params.id);
    if (memRun) return NextResponse.json({ ok: true, run: memRun });

    // Fallback to DB persistence if memory has no record (e.g., after restart)
    await ensureJobRunsTable();
    const res = await pool.query('SELECT * FROM job_runs WHERE id = $1', [params.id]);
    const r = res.rows && res.rows[0];
    if (r) {
      const dbRun = {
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
      };
      return NextResponse.json({ ok: true, run: dbRun });
    }

    // Fallback to synthesize from job_logs
    const agg = await pool.query(
      `SELECT job_type as "jobType", MIN(created_at) as "startedAt", MAX(created_at) as "endedAt"
       FROM job_logs WHERE job_id = $1 GROUP BY job_type`,
      [params.id]
    );
    if (!agg.rows || agg.rows.length === 0) {
      return NextResponse.json({ ok: false, error: 'not_found' }, { status: 404 });
    }
    const jobType = agg.rows[0].jobType as 'extract' | 'download' | 'cleanup';
    const startedAt = new Date(agg.rows[0].startedAt).toISOString();
    const endedAtVal = agg.rows[0].endedAt ? new Date(agg.rows[0].endedAt).toISOString() : undefined;
    const doneRes = await pool.query(
      `SELECT EXISTS(
         SELECT 1 FROM job_logs WHERE job_id = $1 AND (
           (meta->>'event') IN ('extract/done','download/done')
         )
       ) as done,
       EXISTS(
         SELECT 1 FROM job_logs WHERE job_id = $1 AND level = 'error'
       ) as has_error`,
      [params.id]
    );
    const done = !!doneRes.rows[0]?.done;
    const hasError = !!doneRes.rows[0]?.has_error;
    const status = hasError ? 'failed' : (done ? 'completed' : 'running');
    const synth = {
      id: params.id,
      type: jobType,
      status: status as 'running' | 'completed' | 'failed' | 'canceled',
      startedAt,
      endedAt: done || hasError ? endedAtVal : undefined,
      logs: [],
    };
    return NextResponse.json({ ok: true, run: synth });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
