import { NextResponse } from 'next/server';
import { listRuns } from '../../../lib/jobStore';

export const runtime = 'nodejs';

export async function GET() {
  try {
    const runs = listRuns();
    return NextResponse.json({ ok: true, runs });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
