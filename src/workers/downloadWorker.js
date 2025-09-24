'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const pLimit = require('p-limit').default;
const puppeteer = require('puppeteer');
const { sql, eq } = require('drizzle-orm');
const { db, pool } = require('../db/client');
const { downloadJWToFile } = require('../i2');

async function ensureDir(dir) {
  await fs.promises.mkdir(dir, { recursive: true }).catch(() => {});
}

function downloadsDir() {
  const base = process.env.MEDIA_ROOT ? path.resolve(process.env.MEDIA_ROOT) : process.cwd();
  const dir = path.resolve(base, 'downloads');
  return dir;
}

function now() { return new Date(); }

async function claimPending(limit = 5) {
  // Atomically claim a batch of pending rows with SKIP LOCKED semantics
  const q = sql`WITH cte AS (
    SELECT id FROM video_parts
    WHERE status = 'pending' AND provider = 'luluvid'
    ORDER BY created_at ASC
    LIMIT ${limit}
    FOR UPDATE SKIP LOCKED
  )
  UPDATE video_parts vp
  SET status = 'in_progress', updated_at = NOW()
  FROM cte
  WHERE vp.id = cte.id
  RETURNING vp.id, vp.url, vp.provider, vp.video_page_id`;
  const res = await db.execute(q);
  // drizzle returns { rows } with node-postgres driver
  const rows = res.rows || res;
  return rows;
}

async function markCompleted(id, downloadedPath) {
  const { videoParts } = await import('../db/schema.mjs');
  await db.update(videoParts)
    .set({ status: 'completed', downloadedPath, downloadedAt: now(), errorMessage: null, updatedAt: now() })
    .where(eq(videoParts.id, id));
}

async function markFailed(id, message) {
  const { videoParts } = await import('../db/schema.mjs');
  await db.update(videoParts)
    .set({ status: 'failed', errorMessage: message?.toString().slice(0, 1000) || 'unknown error', updatedAt: now() })
    .where(eq(videoParts.id, id));
}

async function processItem(item, outDir, browser, counters) {
  const outFile = path.join(outDir, `vpart_${item.id}_${Date.now()}.mp4`);
  try {
    await downloadJWToFile(item.url, outFile, {
      browser,
      concurrency: parseInt(process.env.DOWNLOAD_CONCURRENCY || '4', 10),
      onProgress: (e) => {
        if (e.type === 'segment') {
          if (e.index % 25 === 0) console.log(`[worker] ${item.id} segment ${e.index}/${e.total}`);
        } else if (e.type === 'merge') {
          console.log(`[worker] ${item.id} merging -> ${e.path}`);
        }
      }
    });
    const base = process.env.MEDIA_ROOT ? path.resolve(process.env.MEDIA_ROOT) : process.cwd();
    const relPath = path.relative(base, outFile);
    await markCompleted(item.id, relPath);
    if (counters) {
      counters.downloadedCount += 1;
      try { console.log(JSON.stringify({ event: 'download/progress', downloadedCount: counters.downloadedCount, total: counters.total })); } catch (_) {}
    }
    console.log(`[worker] Completed ${item.id} -> ${outFile}`);
  } catch (err) {
    console.error(`[worker] Failed ${item.id}:`, err && (err.stack || err.message || err));
    await markFailed(item.id, err && (err.message || String(err)));
  }
}

async function main() {
  const batchSize = parseInt(process.env.DOWNLOAD_BATCH_SIZE || '10', 10);
  const concurrency = Math.max(1, Math.min(parseInt(process.env.DOWNLOAD_CONCURRENCY || '2', 10), 8));

  const outDir = downloadsDir();
  await ensureDir(outDir);

  const items = await claimPending(batchSize);
  if (!items || items.length === 0) {
    console.log('[worker] No pending video parts found.');
    return;
  }

  const counters = { total: items.length, downloadedCount: 0 };
  try { console.log(JSON.stringify({ event: 'download/start', total: counters.total })); } catch (_) {}

  let browser;
  try {
    // Prefer system Chrome channel; fall back to bundled Chromium
    try {
      browser = await puppeteer.launch({ headless: true, channel: 'chrome', protocolTimeout: 120000, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, args: [
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ]});
    } catch (_) {
      browser = await puppeteer.launch({ headless: true, protocolTimeout: 120000, executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, args: [
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
        '--disable-gpu',
        '--no-sandbox',
        '--disable-setuid-sandbox',
      ]});
    }

    const limit = pLimit(concurrency);
    await Promise.all(items.map((it) => limit(() => processItem(it, outDir, browser, counters))));
  } finally {
    if (browser) {
      try { await browser.close(); } catch (_) {}
    }
  }

  try { console.log(JSON.stringify({ event: 'download/done', total: counters.total, downloadedCount: counters.downloadedCount })); } catch (_) {}
}

if (require.main === module) {
  (async () => {
    try {
      await main();
    } catch (e) {
      console.error('[worker] Fatal error:', e && (e.stack || e.message || e));
      process.exitCode = 1;
    } finally {
      try { await pool.end(); } catch (_) {}
    }
  })();
}

module.exports = { main };
