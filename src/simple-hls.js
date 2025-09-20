#!/usr/bin/env node
/**
 * Simple HLS downloader:
 *  - Opens a page (single link), waits until an .m3u8 response is seen
 *  - Fetches manifest using the same headers as the request
 *  - Downloads segments (sequentially) and uses ffmpeg to concat -> output.mp4
 *
 * Usage:
 *   node simple-hls-download.js --url "https://luluvid.com/1loifbsc6nut" --output out.mp4
 */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn } = require('child_process');
const axios = require('axios');
const m3u8Parser = require('m3u8-parser');
const puppeteer = require('puppeteer');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');

function resolveUrl(base, relative) {
  try { return new URL(relative, base).toString(); }
  catch (e) {
    if (relative.startsWith('/')) {
      const u = new URL(base);
      return `${u.protocol}//${u.host}${relative}`;
    }
    return base.replace(/\/[^/]*$/, '/') + relative;
  }
}

async function runFFmpegConcat(listFilePath, outFile) {
  return new Promise((resolve, reject) => {
    const tmpOut = outFile.endsWith('.mp4') ? outFile.replace(/\.mp4$/, '.ts') : outFile + '.ts';
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', listFilePath, '-c', 'copy', tmpOut];
    const ff = spawn('ffmpeg', args, { stdio: 'inherit' });
    ff.on('exit', code => {
      if (code !== 0) return reject(new Error('ffmpeg concat failed: ' + code));
      if (outFile.endsWith('.mp4')) {
        const remux = spawn('ffmpeg', ['-y', '-i', tmpOut, '-c', 'copy', outFile], { stdio: 'inherit' });
        remux.on('exit', c2 => {
          if (c2 !== 0) return reject(new Error('ffmpeg remux failed: ' + c2));
          try { fs.unlinkSync(tmpOut); } catch(e){}
          resolve();
        });
      } else resolve();
    });
  });
}

async function fetchTextWithHeaders(url, headers = {}) {
  const res = await axios.get(url, { headers, responseType: 'text', timeout: 30000 });
  return res.data;
}
async function downloadBinary(url, headers = {}, dest) {
  const res = await axios.get(url, { headers, responseType: 'stream', timeout: 60000 });
  return new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(dest);
    res.data.pipe(ws);
    ws.on('finish', () => resolve());
    ws.on('error', reject);
  });
}

(async () => {
  const argv = yargs(hideBin(process.argv))
    .option('url', { type: 'string', demandOption: true })
    .option('output', { type: 'string', default: 'output.mp4' })
    .argv;

  const pageUrl = argv.url;
  const outFile = argv.output;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hls-simple-'));
  console.log('Temp dir:', tmpDir);

  let browser;
  try {
    console.log('Opening page:', pageUrl);

    // Determine executable path and use a persistent profile for stability
    const envExecutable = process.env.PUPPETEER_EXECUTABLE_PATH && process.env.PUPPETEER_EXECUTABLE_PATH.trim();
    const detectedExecutable = typeof puppeteer.executablePath === 'function' ? puppeteer.executablePath() : undefined;
    const executablePath = envExecutable || detectedExecutable;
    console.log('Puppeteer executable path:', executablePath || '(using bundled default)');

    const userDataDir = path.join(os.tmpdir(), 'puppeteer-demo-profile');

    const launchOnce = async (usePipe = false) => puppeteer.launch({
      headless: true,
      protocolTimeout: 60000,
      defaultViewport: null,
      executablePath,
      userDataDir,
      pipe: !!usePipe,
      dumpio: true,
      args: [
        '--no-sandbox',
        '--disable-setuid-sandbox',
        '--disable-dev-shm-usage',
        '--no-first-run',
        '--no-zygote',
        '--disable-background-networking',
        '--enable-features=NetworkService,NetworkServiceInProcess',
      ],
    });

    const sleep = (ms) => new Promise((res) => setTimeout(res, ms));

    try {
      browser = await launchOnce(false);
    } catch (e) {
      const msg = String((e && e.stack) || (e && e.message) || e).toLowerCase();
      if (
        msg.includes('socket hang up') ||
        msg.includes('ecconnreset') ||
        msg.includes('target closed') ||
        msg.includes('targetcloseerror') ||
        msg.includes('connection closed')
      ) {
        console.warn('Launch failed with WebSocket transport, retrying once with pipe in 500ms...');
        await sleep(500);
        browser = await launchOnce(true);
      } else {
        throw e;
      }
    }

    const spawned = browser.process?.();
    if (spawned) {
      console.log('Launched browser PID:', spawned.pid);
      console.log('Spawn args:', spawned.spawnargs);
    }

    const page = await browser.newPage();
    page.setDefaultTimeout(30000);
    page.on('console', (msg) => console.log('[PAGE CONSOLE]', msg.type(), msg.text()));
    page.on('pageerror', (err) => console.error('[PAGE ERROR]', err));
    page.on('requestfailed', (req) => console.warn('[REQUEST FAILED]', req.url(), req.failure()?.errorText));

    // We'll capture the request headers used to fetch the m3u8 (so we can reuse them)
    let found = null; // { url, headers, text }
    page.on('response', async (response) => {
      try {
        const url = response.url();
        if (!found && url.match(/index-v1-a1.m3u8($|\?)/i)) {
          // get the request that caused this response to access its headers
          const req = response.request();
          const reqHeaders = req.headers();
          console.log('Found m3u8:', url);
          // Use the original network response body to avoid 403 from separate axios fetch
          const manifestText = await response.text();
          found = { url, headers: reqHeaders, text: manifestText };
        }
      } catch (e) {
        // ignore minor errors while sniffing
      }
    });

    console.log('Opening page:', pageUrl);
    // navigate; domcontentloaded is generally sufficient and avoids long idles
    await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });

    // Cross-origin safe: traverse into the iframe via Puppeteer's Frame API
    try {
      const iframeHandle = await page.waitForSelector('main .videoplayer-embed iframe', { timeout: 15000 });
      const playerFrame = await iframeHandle.contentFrame();
      if (playerFrame) {
        await playerFrame.waitForSelector('video', { timeout: 15000 });
        await playerFrame.evaluate(() => {
          const v = document.querySelector('video');
          if (v) v.click();
        });
      }
    } catch (e) {
      console.warn('Iframe/video click attempt failed:', e && e.message ? e.message : e);
    }

    // wait up to 20s for an m3u8 to be captured
    const timeoutAt = Date.now() + 20000;
    while (!found && Date.now() < timeoutAt) {
      await new Promise(r => setTimeout(r, 300));
    }

    if (!found) {
      throw new Error('No .m3u8 found on page within timeout. Check devtools and try again.');
    }

    console.log('Parsing manifest from:', found.url);
    // parse manifest
    const parser = new m3u8Parser.Parser();
    parser.push(found.text);
    parser.end();
    let manifest = parser.manifest;

    // if master playlist, pick highest bandwidth variant
    if (manifest.playlists && manifest.playlists.length) {
      const best = manifest.playlists.reduce((p, c) => {
        const pbw = p.attributes && p.attributes.BANDWIDTH ? p.attributes.BANDWIDTH : 0;
        const cbw = c.attributes && c.attributes.BANDWIDTH ? c.attributes.BANDWIDTH : 0;
        return cbw > pbw ? c : p;
      }, manifest.playlists[0]);
      const variantUrl = resolveUrl(found.url, best.uri);
      console.log('Master playlist -> selected variant:', variantUrl);
      // Prefer capturing the variant via the same Chromium session to avoid 403s
      let variantText;
      try {
        const matchNormalized = (a, b) => {
          // Normalize to compare without query variance if needed
          const strip = (u) => {
            try { const uu = new URL(u); return uu.origin + uu.pathname; } catch { return u.split('?')[0]; }
          };
          return strip(a) === strip(b);
        };
        const resp = await page.waitForResponse(r => matchNormalized(r.url(), variantUrl), { timeout: 10000 });
        variantText = await resp.text();
      } catch (_) {
        // Fallback to axios with captured headers
        variantText = await fetchTextWithHeaders(variantUrl, found.headers);
      }
      const p2 = new m3u8Parser.Parser();
      p2.push(variantText);
      p2.end();
      manifest = p2.manifest;
      // update base URL for resolving segments
      found.url = variantUrl;
    }

    // check for encryption
    if (manifest.segments && manifest.segments.some(s => s.key)) {
      throw new Error('Playlist contains EXT-X-KEY (encrypted). This script does not decrypt DRM.');
    }

    if (!manifest.segments || manifest.segments.length === 0) {
      throw new Error('No segments found in manifest.');
    }

    // Build segment URLs
    const base = found.url;
    const segmentUrls = manifest.segments.map(s => resolveUrl(base, s.uri));
    console.log('Segments to download:', segmentUrls.length);

    // Download sequentially (simple)
    const segPaths = [];
    for (let i = 0; i < segmentUrls.length; i++) {
      const segUrl = segmentUrls[i];
      const ext = path.extname(segUrl.split('?')[0]) || '.ts';
      const fname = String(i).padStart(5, '0') + ext;
      const dest = path.join(tmpDir, fname);
      console.log(`Downloading segment ${i+1}/${segmentUrls.length}`);
      await downloadBinary(segUrl, found.headers, dest);
      segPaths.push(dest);
    }

    // create files.txt for ffmpeg concat
    const listFile = path.join(tmpDir, 'files.txt');
    const listContent = segPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listFile, listContent);

    console.log('Merging segments with ffmpeg ->', outFile);
    await runFFmpegConcat(listFile, outFile);
    console.log('Done. Output saved to', outFile);

    // close browser now so script can be reused for another link
    await browser.close();
    browser = null;
    console.log('Browser closed. Temporary files left at:', tmpDir);

  } catch (err) {
    console.error('Error:', err);
    if (browser) await browser.close();
    process.exitCode = 1;
  }
})();
