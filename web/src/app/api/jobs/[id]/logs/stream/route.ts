import { NextRequest } from 'next/server';
import { pool } from '../../../../../../db/client';

export const runtime = 'nodejs';

function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  } as Record<string, string>;
}

function serializeEvent(event: string, data: any, id?: number) {
  let s = '';
  if (id !== undefined) s += `id: ${id}\n`;
  s += `event: ${event}\n` + `data: ${JSON.stringify(data)}\n\n`;
  return s;
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const jobId = params.id;
  const url = req.nextUrl;
  const afterIdParam = url.searchParams.get('afterId');
  const lastEventIdHeader = req.headers.get('last-event-id');
  const initialLimitParam = url.searchParams.get('initial');
  const initialLimit = Math.max(1, Math.min(parseInt(String(initialLimitParam || '200'), 10) || 200, 1000));
  let lastId: number = afterIdParam ? parseInt(String(afterIdParam), 10) : (lastEventIdHeader ? parseInt(String(lastEventIdHeader), 10) : 0);

  const encoder = new TextEncoder();
  let interval: NodeJS.Timeout | null = null;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let isClosed = false;
      const safeEnqueue = (event: string, data: any, id?: number) => {
        if (isClosed) return;
        try { controller.enqueue(encoder.encode(serializeEvent(event, data, id))); } catch { isClosed = true; }
      };
      const safeClose = () => {
        if (isClosed) return;
        try { controller.close(); } catch {}
        isClosed = true;
      };

      // Send initial recent logs up to initialLimit
      try {
        const res = await pool.query(
          `SELECT id, level, message, created_at as "createdAt"
           FROM job_logs WHERE job_id = $1 AND ($2::bigint IS NULL OR id > $2)
           ORDER BY id ASC
           LIMIT $3`,
          [jobId, lastId || null, initialLimit]
        );
        for (const row of res.rows) {
          lastId = row.id;
          safeEnqueue('log', { id: row.id, level: row.level, message: row.message, createdAt: row.createdAt }, row.id);
        }
      } catch (e) {
        // ignore
      }

      // Poll for new logs
      interval = setInterval(async () => {
        try {
          const res = await pool.query(
            `SELECT id, level, message, created_at as "createdAt"
             FROM job_logs WHERE job_id = $1 AND id > $2
             ORDER BY id ASC LIMIT 500`,
            [jobId, lastId || 0]
          );
          for (const row of res.rows) {
            lastId = row.id;
            safeEnqueue('log', { id: row.id, level: row.level, message: row.message, createdAt: row.createdAt }, row.id);
          }
          // heartbeat
          safeEnqueue('ping', { t: Date.now() });
        } catch (e) {
          // ignore
        }
      }, 1000);

      // Guard on client disconnect
      // @ts-ignore
      req.signal?.addEventListener?.('abort', () => {
        if (interval) clearInterval(interval);
        safeClose();
      });
    },
    cancel() {
      if (interval) clearInterval(interval);
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}
