import Link from 'next/link';
import { db } from '../../db/client';
import { videoReactions, videoParts, videoPages } from '../../db/schema';
import { and, eq, isNull, isNotNull, desc } from 'drizzle-orm';

export default async function DislikedPage() {
  const items = await db
    .select({
      partId: videoParts.id,
      pageId: videoPages.id,
      subcategoryId: videoPages.subcategoryId,
      title: videoPages.title,
      downloadedPath: videoParts.downloadedPath,
    })
    .from(videoReactions)
    .innerJoin(videoParts, eq(videoReactions.videoPartId, videoParts.id))
    .innerJoin(videoPages, eq(videoParts.videoPageId, videoPages.id))
    .where(and(eq(videoReactions.reaction, 'dislike'), isNull(videoPages.deletedAt), isNotNull(videoParts.downloadedPath)))
    .orderBy(desc(videoPages.createdAt));

  return (
    <div className="list">
      <h1>Disliked</h1>
      <div className="grid grid-cols-3 gap-1">
        {items.map((it) => (
          <Link key={`${it.pageId}:${it.partId}`} href={`/subcategory/${it.subcategoryId}?pageId=${it.pageId}&partId=${it.partId}`} className="block aspect-square bg-black">
            <video className="w-full h-full object-cover" preload="metadata" muted playsInline src={`/api/video/${it.partId}`} />
          </Link>
        ))}
      </div>
    </div>
  );
}
