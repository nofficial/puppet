'use strict';
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { pool } = require('./db/client');

async function query(sql, params = []) {
  const client = await pool.connect();
  try {
    const res = await client.query(sql, params);
    return res.rows;
  } finally {
    client.release();
  }
}

async function getDislikedPageIds() {
  const rows = await query(`
    SELECT vp.id
    FROM video_pages vp
    JOIN video_parts vpt ON vpt.video_page_id = vp.id
    JOIN video_reactions vr ON vr.video_part_id = vpt.id AND vr.reaction = 'dislike'
    WHERE vp.deleted_at IS NULL
    GROUP BY vp.id
  `);
  return rows.map((r) => r.id);
}

async function getPartsForPage(pageId) {
  return await query(
    `SELECT id, downloaded_path FROM video_parts WHERE video_page_id = $1 AND downloaded_path IS NOT NULL`,
    [pageId]
  );
}

function safeUnlinkAbsolute(absPath) {
  try {
    if (!fs.existsSync(absPath)) return { ok: true, skipped: true };
    fs.unlinkSync(absPath);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e };
  }
}

async function cleanupPage(pageId) {
  const repoRoot = path.resolve(__dirname, '..');
  const parts = await getPartsForPage(pageId);
  for (const p of parts) {
    const abs = path.resolve(repoRoot, p.downloaded_path);
    if (!abs.startsWith(repoRoot)) {
      console.warn(`[cleanup] Skip unsafe path outside repo: ${abs}`);
      continue;
    }
    const res = safeUnlinkAbsolute(abs);
    if (!res.ok) {
      console.warn(`[cleanup] Failed to delete ${abs}:`, res.error && (res.error.message || res.error));
    } else {
      console.log(`[cleanup] Deleted ${abs}`);
    }
  }
  // Null out downloaded_path timestamps
  await query(`UPDATE video_parts SET downloaded_path = NULL, downloaded_at = NULL WHERE video_page_id = $1`, [pageId]);
  // Mark page deleted
  await query(`UPDATE video_pages SET deleted_at = NOW() WHERE id = $1`, [pageId]);
}

async function main() {
  try {
    const pageIds = await getDislikedPageIds();
    if (pageIds.length === 0) {
      console.log('[cleanup] No disliked pages to clean.');
      return;
    }
    console.log(`[cleanup] Cleaning ${pageIds.length} pages...`);
    for (const pid of pageIds) {
      await cleanupPage(pid);
    }
    console.log('[cleanup] Done.');
  } catch (e) {
    console.error('[cleanup] Error:', e && (e.stack || e.message || e));
    process.exitCode = 1;
  } finally {
    try { await pool.end(); } catch {}
  }
}

if (require.main === module) {
  main();
}
