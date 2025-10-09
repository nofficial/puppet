import { NextRequest, NextResponse } from 'next/server';
import { pool } from '../../../../../db/client';

export const runtime = 'nodejs';

function ensureSecret(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return true;
  const h = req.headers.get('x-jobs-secret') || '';
  const q = req.nextUrl.searchParams.get('secret') || '';
  return h === secret || q === secret;
}

export async function POST(req: NextRequest) {
  try {
    if (!ensureSecret(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    const body = await req.json().catch(() => ({}));
    const days = Number.isFinite(body?.days) ? Math.max(1, Math.floor(body.days)) : 7;
    const beforeIso: string | null = typeof body?.before === 'string' && body.before ? body.before : null;
    const jobType: string | null = typeof body?.jobType === 'string' && body.jobType ? body.jobType : null;
    const jobId: string | null = typeof body?.jobId === 'string' && body.jobId ? body.jobId : null;

    const beforeDate = beforeIso ? new Date(beforeIso) : new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    if (Number.isNaN(beforeDate.getTime())) {
      return NextResponse.json({ ok: false, error: 'invalid before date' }, { status: 400 });
    }

    const params: any[] = [beforeDate];
    let sql = 'DELETE FROM job_logs WHERE created_at < $1';
    if (jobType) { params.push(jobType); sql += ` AND job_type = $${params.length}`; }
    if (jobId) { params.push(jobId); sql += ` AND job_id = $${params.length}`; }

    const res = await pool.query(sql, params);
    // node-postgres returns rowCount for DELETE
    const deleted = (res && typeof res.rowCount === 'number') ? res.rowCount : 0;
    return NextResponse.json({ ok: true, deleted });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
