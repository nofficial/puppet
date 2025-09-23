import { NextRequest, NextResponse } from 'next/server';
import { db } from '../../../../db/client';
import { videoParts } from '../../../../db/schema';
import { eq } from 'drizzle-orm';
import fs from 'fs';
import path from 'path';

export const runtime = 'nodejs';

function mediaRoot() {
  return process.env.MEDIA_ROOT || path.resolve(process.cwd(), '..');
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const id = Number(params.id);
  const row = (await db.select({ downloadedPath: videoParts.downloadedPath }).from(videoParts).where(eq(videoParts.id, id)).limit(1))[0];
  if (!row?.downloadedPath) {
    return new NextResponse('Not Found', { status: 404 });
  }
  const filePath = path.resolve(mediaRoot(), row.downloadedPath);
  if (!fs.existsSync(filePath)) {
    return new NextResponse('File Not Found', { status: 404 });
  }

  const stat = fs.statSync(filePath);
  const range = req.headers.get('range');
  const contentType = 'video/mp4';

  if (range) {
    const match = /bytes=(\d+)-(\d*)/.exec(range);
    const start = match ? parseInt(match[1], 10) : 0;
    const end = match && match[2] ? parseInt(match[2], 10) : stat.size - 1;
    const chunkSize = (end - start) + 1;
    const stream = fs.createReadStream(filePath, { start, end });
    return new NextResponse(stream as any, {
      status: 206,
      headers: {
        'Content-Range': `bytes ${start}-${end}/${stat.size}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': String(chunkSize),
        'Content-Type': contentType,
      },
    });
  }

  const stream = fs.createReadStream(filePath);
  return new NextResponse(stream as any, {
    headers: {
      'Content-Length': String(stat.size),
      'Content-Type': contentType,
    },
  });
}
