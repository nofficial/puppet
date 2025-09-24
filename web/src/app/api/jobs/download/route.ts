import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';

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

    const body = await req.json();
    const batchSize = parseInt(String(body.batchSize || ''), 10) || undefined;
    const concurrency = parseInt(String(body.concurrency || ''), 10) || undefined;

    const repoRoot = path.resolve(process.cwd(), '..');
    const cmd = process.execPath;
    const args = ['src/workers/downloadWorker.js'];
    const env = { ...process.env } as NodeJS.ProcessEnv;
    if (batchSize) env.DOWNLOAD_BATCH_SIZE = String(batchSize);
    if (concurrency) env.DOWNLOAD_CONCURRENCY = String(concurrency);

    const child = spawn(cmd, args, { cwd: repoRoot, env, stdio: 'inherit' });
    child.on('error', (e) => console.error('[api/jobs/download] spawn error:', e));

    return NextResponse.json({ ok: true, started: true });
  } catch (e: any) {
    console.error('[api/jobs/download] error', e?.message || e);
    return NextResponse.json({ ok: false, error: 'server error' }, { status: 500 });
  }
}
