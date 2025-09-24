import { NextResponse } from 'next/server';
import { db } from '../../../../db/client';
import { categories, subcategories, videoPages, videoParts, videoReactions } from '../../../../db/schema';
import { and, eq, isNull, sql } from 'drizzle-orm';

export const runtime = 'nodejs';

export async function GET() {
  try {
    // Totals
    const [{ count: totalCategories }] = await db.select({ count: sql<number>`count(*)` }).from(categories);
    const [{ count: totalSubcategories }] = await db.select({ count: sql<number>`count(*)` }).from(subcategories);
    const [{ count: totalPages }] = await db.select({ count: sql<number>`count(*)` }).from(videoPages).where(isNull(videoPages.deletedAt));
    const [{ count: extractedPages }] = await db.select({ count: sql<number>`count(*)` }).from(videoPages).where(and(isNull(videoPages.deletedAt), eq(videoPages.isExtracted, true)));
    const pendingPages = Number(totalPages) - Number(extractedPages);

    // Video parts by status
    const statuses = await db
      .select({ status: videoParts.status, count: sql<number>`count(*)` })
      .from(videoParts)
      .groupBy(videoParts.status);

    // Downloads today (completed today)
    const [{ count: downloadsToday }] = await db
      .select({ count: sql<number>`count(*)` })
      .from(videoParts)
      .where(and(eq(videoParts.status, 'completed'), sql`downloaded_at >= date_trunc('day', now())`));

    // Reactions
    const reactions = await db
      .select({ reaction: videoReactions.reaction, count: sql<number>`count(*)` })
      .from(videoReactions)
      .groupBy(videoReactions.reaction);

    return NextResponse.json({
      ok: true,
      totals: {
        categories: Number(totalCategories),
        subcategories: Number(totalSubcategories),
        pages: Number(totalPages),
        extractedPages: Number(extractedPages),
        pendingPages: Number(pendingPages),
      },
      partsByStatus: statuses.map((s) => ({ status: s.status, count: Number(s.count) })),
      downloadsToday: Number(downloadsToday),
      reactions: reactions.map((r) => ({ reaction: r.reaction, count: Number(r.count) })),
    });
  } catch (e: any) {
    return NextResponse.json({ ok: false, error: e?.message || 'server error' }, { status: 500 });
  }
}
