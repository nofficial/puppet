import { NextRequest, NextResponse } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';

export const runtime = 'nodejs';

function ensureSecret(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return true; // no secret set => allow
  const h = req.headers.get('x-jobs-secret') || '';
  const q = req.nextUrl.searchParams.get('secret') || '';
  return h === secret || q === secret;
}

export async function POST(req: NextRequest) {
  try {
    if (!ensureSecret(req)) return NextResponse.json({ ok: false, error: 'unauthorized' }, { status: 401 });
    const body = await req.json();
    const page = parseInt(String(body.page || '1'), 10) || 1;

    const repoRoot = path.resolve(process.cwd(), '..');
    const cmd = process.execPath;
    const args = ['src/extractLinks.js'];
    const env = {
      ...process.env,
      SUBCATEGORY_PAGE: String(page),
      HEADLESS: 'true',
    } as NodeJS.ProcessEnv;

    // Fire and forget
    const child = spawn(cmd, args, { cwd: repoRoot, env, stdio: 'inherit' });
    child.on('error', (e) => console.error('[api/extract] spawn error:', e));

    return NextResponse.json({ ok: true, started: true });
  } catch (e: any) {
    console.error('[api/extract] error', e?.message || e);
    return NextResponse.json({ ok: false, error: 'server error' }, { status: 500 });
  }
}
