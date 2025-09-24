import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../db/client';
import { videoPages } from '../../../db/schema';
import { eq } from 'drizzle-orm';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const pageId = Number(body.pageId);
    if (!pageId) return NextResponse.json({ ok: false, error: 'invalid pageId' }, { status: 400 });
    await db.update(videoPages).set({ viewed: true }).where(eq(videoPages.id, pageId));
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error('[viewed] error', e?.message || e);
    return NextResponse.json({ ok: false, error: 'server error' }, { status: 500 });
  }
}
