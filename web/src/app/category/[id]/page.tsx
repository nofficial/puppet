import Link from 'next/link';
import { db } from '../../../db/client';
import { subcategories } from '../../../db/schema';
import { eq, asc } from 'drizzle-orm';

type Params = { params: { id: string } };

export default async function CategoryPage({ params }: Params) {
  const id = Number(params.id);
  const rows = await db.select().from(subcategories).where(eq(subcategories.categoryId, id)).orderBy(asc(subcategories.title));
  return (
    <div className="list">
      <h1>Subcategories</h1>
      {rows.map((s) => (
        <div key={s.id} className="card">
          <Link href={`/subcategory/${s.id}`}>{s.title}</Link>
        </div>
      ))}
    </div>
  );
}
