import { NextRequest, NextResponse } from 'next/server';
import { pool } from '../../../../../db/client';

export const runtime = 'nodejs';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  try {
    const jobId = params.id;
    const url = req.nextUrl;
    const limitParam = url.searchParams.get('limit');
    const afterIdParam = url.searchParams.get('afterId');
    const limit = Math.max(1, Math.min(parseInt(String(limitParam || '200'), 10) || 200, 500));
    const afterId = afterIdParam ? parseInt(String(afterIdParam), 10) : null;

    const res = await pool.query(
      `SELECT id, job_id as "jobId", job_type as "jobType", level, message, meta, created_at as "createdAt"
       FROM job_logs
       WHERE job_id = $1 AND ($2::bigint IS NULL OR id > $2)
       ORDER BY id ASC
       LIMIT $3`,
      [jobId, afterId, limit]
    );
    return NextResponse.json({ ok: true, logs: res.rows });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
