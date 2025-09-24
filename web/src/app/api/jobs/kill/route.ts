import { NextRequest, NextResponse } from 'next/server';
import { killJob } from '../../../../lib/jobRegistry';

export const runtime = 'nodejs';

function ensureSecret(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return true;
  const h = req.headers.get('x-jobs-secret') || '';
  const q = req.nextUrl.searchParams.get('secret') || '';
  return h === secret || q === secret;
}

export async function POST(req: NextRequest) {
  if (!ensureSecret(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
  try {
    let body: any = {};
    try { body = await req.json(); } catch {}
    const jobId = String(body?.jobId || req.nextUrl.searchParams.get('jobId') || '');
    if (!jobId) return NextResponse.json({ ok: false, error: 'missing jobId' }, { status: 400 });
    const killed = killJob(jobId);
    return NextResponse.json({ ok: true, killed });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
