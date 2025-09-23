import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../db/client';
import { videoReactions } from '../../../db/schema';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const videoPartId = Number(body.videoPartId);
    const reaction = String(body.reaction || '');
    if (!videoPartId || (reaction !== 'like' && reaction !== 'dislike')) {
      return NextResponse.json({ ok: false, error: 'invalid input' }, { status: 400 });
    }

    const clientId = 'universal'; // universal client for now
    const rows = await db.insert(videoReactions)
      .values({ videoPartId, clientId, reaction, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [videoReactions.videoPartId, videoReactions.clientId], set: { reaction, updatedAt: new Date() } })
      .returning({ id: videoReactions.id });

    return NextResponse.json({ ok: true, id: rows[0].id });
  } catch (e: any) {
    console.error('[reaction] error', e?.message || e);
    return NextResponse.json({ ok: false, error: 'server error' }, { status: 500 });
  }
}
