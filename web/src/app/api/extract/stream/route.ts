import { NextRequest } from 'next/server';
import { spawn } from 'child_process';
import path from 'path';
import crypto from 'crypto';
import { registerJob, unregisterJob } from '../../../../lib/jobRegistry';
import { appendLog, createRun, updateRun } from '../../../../lib/jobStore';

export const runtime = 'nodejs';

function ensureSecret(req: NextRequest) {
  const secret = process.env.JOBS_SECRET;
  if (!secret) return true; // no secret set => allow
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

  const page = Math.max(1, parseInt(String(req.nextUrl.searchParams.get('page') || '1'), 10) || 1);

  const repoRoot = path.resolve(process.cwd(), '..');
  const cmd = process.execPath;
  const args = ['src/extractLinks.js'];
  const baseEnv = {
    ...process.env,
    SUBCATEGORY_PAGE: String(page),
    HEADLESS: 'true',
  } as NodeJS.ProcessEnv;

  const encoder = new TextEncoder();
  let child: import('child_process').ChildProcess | null = null;
  let jobId: string | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let isClosed = false;
      const safeEnqueue = (event: string, data: any) => {
        if (isClosed) return;
        try { controller.enqueue(encoder.encode(serializeEvent(event, data))); } catch { isClosed = true; }
      };
      const safeClose = () => {
        if (isClosed) return;
        try { controller.close(); } catch {}
        isClosed = true;
      };
      // Send a start event
      safeEnqueue('extract/start', { page });

      jobId = crypto.randomUUID();
      const env = { ...baseEnv, JOB_ID: jobId, JOB_TYPE: 'extract' } as NodeJS.ProcessEnv;
      child = spawn(cmd, args, { cwd: repoRoot, env });
      registerJob(jobId, child);
      safeEnqueue('extract/job', { jobId });
      // Track run in memory
      createRun({
        id: jobId,
        type: 'extract',
        status: 'running',
        startedAt: new Date().toISOString(),
        pageNumber: page,
        logs: [],
      } as any);

      const handleLine = (line: string) => {
        const msg = line.trim();
        if (!msg) return;
        try {
          const obj = JSON.parse(msg);
          if (obj && obj.event && typeof obj.event === 'string' && obj.event.startsWith('extract/')) {
            safeEnqueue(obj.event, obj);
            if (jobId) {
              if (obj.event === 'extract/progress') {
                updateRun(jobId, {
                  newPagesInserted: obj.newPagesInserted,
                  pagesToExtract: obj.pagesToExtract,
                  extractedCount: obj.extractedCount,
                } as any);
              } else if (obj.event === 'extract/done') {
                updateRun(jobId, {
                  newPagesInserted: obj.newPagesInserted,
                  pagesToExtract: obj.pagesToExtract,
                  extractedCount: obj.extractedCount,
                } as any);
              }
            }
            if (obj.event === 'extract/done') {
              // we'll allow process close to finish stream
            }
            return;
          }
        } catch (_) {
          // Not JSON, forward as a log event
        }
        // Only forward curated extract logs or errors
        if (/^\[extract\]/.test(msg) || /error/i.test(msg)) {
          if (jobId) appendLog(jobId, msg);
          safeEnqueue('log', { message: msg });
        }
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
        safeEnqueue('extract/error', { message: err?.message || String(err) });
        if (jobId) updateRun(jobId, { status: 'failed', errorMessage: err?.message || String(err) } as any);
      });

      child.on('close', (code) => {
        if (jobId) updateRun(jobId, { status: code === 0 ? 'completed' : 'failed', endedAt: new Date().toISOString(), exitCode: code || 0 } as any);
        if (jobId) unregisterJob(jobId);
        safeEnqueue('extract/exit', { code });
        safeClose();
      });
    },
    cancel() {
      // Client disconnected: do NOT kill the job. Let it continue in background.
      // Stream will end naturally. A user can explicitly stop via /api/jobs/kill.
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}
