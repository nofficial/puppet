import { NextRequest } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import crypto from 'crypto';
import { registerJob, unregisterJob } from '../../../../../lib/jobRegistry';
import { appendLog, createRun, updateRun } from '../../../../../lib/jobStore';

export const runtime = 'nodejs';

function ensureSecret(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return true;
  const q = req.nextUrl.searchParams.get('secret') || '';
  return q === secret;
}

function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
  } as Record<string, string>;
}

function serializeEvent(event: string, data: any) {
  return `event: ${event}\n` + `data: ${JSON.stringify(data)}\n\n`;
}

export async function GET(req: NextRequest) {
  if (!ensureSecret(req)) {
    return new Response('unauthorized', { status: 401 });
  }

  const batchSize = req.nextUrl.searchParams.get('batchSize');
  const concurrency = req.nextUrl.searchParams.get('concurrency');

  const repoRoot = path.resolve(process.cwd(), '..');
  const cmd = process.execPath;
  const args = ['src/workers/downloadWorker.js'];
  const env = {
    ...process.env,
    ...(batchSize ? { DOWNLOAD_BATCH_SIZE: String(batchSize) } : {}),
    ...(concurrency ? { DOWNLOAD_CONCURRENCY: String(concurrency) } : {}),
  } as NodeJS.ProcessEnv;

  const encoder = new TextEncoder();

  let child: import('child_process').ChildProcess | null = null;
  let jobId: string | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      child = spawn(cmd, args, { cwd: repoRoot, env });
      jobId = crypto.randomUUID();
      registerJob(jobId, child);
      controller.enqueue(encoder.encode(serializeEvent('download/job', { jobId })));
      // Track run
      createRun({ id: jobId, type: 'download', status: 'running', startedAt: new Date().toISOString(), batchSize: batchSize ? parseInt(String(batchSize), 10) : undefined, concurrency: concurrency ? parseInt(String(concurrency), 10) : undefined, logs: [] } as any);

      const handleLine = (line: string) => {
        const msg = line.trim();
        if (!msg) return;
        try {
          const obj = JSON.parse(msg);
          if (obj && obj.event && typeof obj.event === 'string' && obj.event.startsWith('download/')) {
            controller.enqueue(encoder.encode(serializeEvent(obj.event, obj)));
            return;
          }
        } catch (_) {
          // Not JSON, forward as log
        }
        if (jobId) appendLog(jobId, msg);
        controller.enqueue(encoder.encode(serializeEvent('log', { message: msg })));
      };

      if (child.stdout) {
        child.stdout.setEncoding('utf8');
        child.stdout.on('data', (chunk: string) => {
          for (const line of chunk.split(/\r?\n/)) handleLine(line);
        });
      }
      if (child.stderr) {
        child.stderr.setEncoding('utf8');
        child.stderr.on('data', (chunk: string) => {
          for (const line of chunk.split(/\r?\n/)) handleLine(line);
        });
      }

      child.on('error', (err) => {
        controller.enqueue(encoder.encode(serializeEvent('download/error', { message: err?.message || String(err) })));
        if (jobId) updateRun(jobId, { status: 'failed', errorMessage: err?.message || String(err) } as any);
      });

      child.on('close', (code) => {
        if (jobId) updateRun(jobId, { status: code === 0 ? 'completed' : 'failed', endedAt: new Date().toISOString(), exitCode: code || 0 } as any);
        if (jobId) unregisterJob(jobId);
        controller.enqueue(encoder.encode(serializeEvent('download/exit', { code })));
        try { controller.close(); } catch {}
      });
    },
    cancel() {
      if (child && jobId) {
        try { child.kill('SIGTERM'); } catch {}
        unregisterJob(jobId);
        updateRun(jobId, { status: 'canceled', endedAt: new Date().toISOString() } as any);
      }
    }
  });

  return new Response(stream, { headers: sseHeaders() });
}
