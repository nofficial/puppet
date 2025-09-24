import { db } from '../../../db/client';
import { videoPages, videoParts } from '../../../db/schema';
import { eq, asc, and, isNotNull, isNull } from 'drizzle-orm';
import FeedClient from '../../../components/FeedClient';

type Params = { params: { id: string }, searchParams: { pageId?: string; partId?: string } };

export default async function SubcategoryFeedPage({ params, searchParams }: Params) {
  const subId = Number(params.id);
  const pages = await db
    .select()
    .from(videoPages)
    .where(and(eq(videoPages.subcategoryId, subId), isNull(videoPages.deletedAt)))
    .orderBy(asc(videoPages.viewed), asc(videoPages.createdAt));

  const result: { id: number; title: string; parts: { id: number; downloadedPath: string }[] }[] = [];
  for (const p of pages) {
    const partsRaw = await db.select({ id: videoParts.id, downloadedPath: videoParts.downloadedPath })
      .from(videoParts)
      .where(and(eq(videoParts.videoPageId, p.id), isNotNull(videoParts.downloadedPath)))
      .orderBy(asc(videoParts.id));
    const parts = partsRaw.filter((x) => x.downloadedPath != null) as { id: number; downloadedPath: string }[];
    if (parts.length) result.push({ id: p.id, title: p.title, parts });
  }

  // Determine initial indices if deep-linking with pageId & partId
  let initialPageIdx = 0;
  let initialPartIdx = 0;
  if (searchParams?.pageId) {
    const pid = Number(searchParams.pageId);
    const pageIndex = result.findIndex((r) => r.id === pid);
    if (pageIndex >= 0) {
      initialPageIdx = pageIndex;
      if (searchParams.partId) {
        const partid = Number(searchParams.partId);
        const partIndex = result[pageIndex].parts.findIndex((pp) => pp.id === partid);
        if (partIndex >= 0) initialPartIdx = partIndex;
      }
    }
  }

  return (
    <FeedClient pages={result} initialPageIdx={initialPageIdx} initialPartIdx={initialPartIdx} />
  );
}
