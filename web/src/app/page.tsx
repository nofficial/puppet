import Link from 'next/link';
import { db } from '../db/client';
import { categories } from '../db/schema';
import { asc } from 'drizzle-orm';

export default async function HomePage() {
  try {
    if (!process.env.DATABASE_URL) {
      return (
        <div className="list">
          <h1>Categories</h1>
          <div className="card"><Link href="/liked">❤️ Liked</Link></div>
          <div className="card"><Link href="/disliked">💔 Disliked</Link></div>
          <div className="card"><Link href="/admin/extract">🔧 Admin: Extract</Link></div>
          <p>
            DATABASE_URL is not set. Create <code>web/.env.local</code> with your Postgres connection string
            or ensure the parent <code>.env</code> is populated.
          </p>
        </div>
      );
    }
    const rows = await db.select().from(categories).orderBy(asc(categories.title));
    return (
      <div className="list">
        <h1>Categories</h1>
        <div className="card"><Link href="/liked">❤️ Liked</Link></div>
        <div className="card"><Link href="/disliked">💔 Disliked</Link></div>
        <div className="card"><Link href="/admin/extract">🔧 Admin: Extract</Link></div>
        {rows.map((c) => (
          <div key={c.id} className="card">
            <Link href={`/category/${c.id}`}>{c.title}</Link>
          </div>
        ))}
      </div>
    );
  } catch (e: any) {
    console.error('[home] DB error:', e?.message || e);
    return (
      <div className="list">
        <h1>Categories</h1>
        <div className="card"><Link href="/liked">❤️ Liked</Link></div>
        <div className="card"><Link href="/disliked">💔 Disliked</Link></div>
        <div className="card"><Link href="/admin/extract">🔧 Admin: Extract</Link></div>
        <p>Could not connect to the database. Please check DATABASE_URL in <code>web/.env.local</code> or parent <code>.env</code>.</p>
      </div>
    );
  }
}
