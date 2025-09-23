const fs = require('fs');
const os = require('os');
const path = require('path');
const axios = require('axios');
const { spawn } = require('child_process');
const puppeteer = require('puppeteer');
const m3u8Parser = require('m3u8-parser');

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

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function downloadBinary(url, headers = {}, dest) {
  const res = await axios.get(url, { headers, responseType: 'stream', timeout: 60000 });
  return new Promise((resolve, reject) => {
    const ws = fs.createWriteStream(dest);
    res.data.pipe(ws);
    ws.on('finish', () => resolve());
    ws.on('error', reject);
  });
}

async function downloadBinaryWithRetry(url, headers = {}, dest, retries = 3) {
  let attempt = 0;
  while (true) {
    try {
      await downloadBinary(url, headers, dest);
      return;
    } catch (err) {
      attempt++;
      if (attempt > retries) throw err;
      const status = err && err.response && err.response.status;
      const backoff = Math.min(2000 * Math.pow(2, attempt - 1), 8000);
      // Backoff on transient/network or rate limit errors
      if (status === 429 || status === 502 || status === 503 || status === 504 || !status) {
        await sleep(backoff);
        continue;
      }
      // For 403/404, still retry a couple of times in case of edge CDN issues
      if (status === 403 || status === 404) {
        await sleep(backoff);
        continue;
      }
      throw err;
    }
  }
}

async function fetchTextWithHeaders(url, headers = {}) {
  const res = await axios.get(url, { headers, responseType: 'text', timeout: 30000 });
  return res.data;
}

async function runFFmpegConcat(listFilePath, outFile) {
  const tmpOut = outFile.endsWith('.mp4') ? outFile.replace(/\.mp4$/, '.ts') : outFile + '.ts';
  await new Promise((resolve, reject) => {
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', listFilePath, '-c', 'copy', tmpOut];
    const ff = spawn('ffmpeg', args, { stdio: 'inherit' });
    ff.on('exit', code => code === 0 ? resolve() : reject(new Error('ffmpeg concat failed: ' + code)));
  });
  if (outFile.endsWith('.mp4')) {
    await new Promise((resolve, reject) => {
      const remux = spawn('ffmpeg', ['-y', '-i', tmpOut, '-c', 'copy', outFile], { stdio: 'inherit' });
      remux.on('exit', c2 => c2 === 0 ? resolve() : reject(new Error('ffmpeg remux failed: ' + c2)));
    });
    try { fs.unlinkSync(tmpOut); } catch (e) {}
  }
}

async function extractM3u8FromJW(page) {
  const frames = page.frames();
  for (const f of frames) {
    try {
      const jw = await f.evaluate(() => {
        try {
          const hasJW = typeof window.jwplayer === 'function';
          if (!hasJW) return null;
          const node = document.getElementById('vplayer');
          const player = node ? window.jwplayer('vplayer') : window.jwplayer();
          let sources = null;
          if (player && typeof player.getConfig === 'function') {
            const cfg = player.getConfig();
            sources = cfg && cfg.sources;
          }
          if ((!sources || !sources.length) && player && typeof player.getPlaylistItem === 'function') {
            const item = player.getPlaylistItem();
            if (item && item.file) sources = [{ file: item.file }];
          }
          if (sources && sources.length) {
            const s = sources.find(s => s && typeof s.file === 'string' && /\.m3u8(\?|$)/i.test(s.file));
            if (s) return { file: s.file, origin: location.origin + '/' };
          }
          return null;
        } catch (e) { return null; }
      });
      if (jw && jw.file) return jw;
    } catch (_) {}
  }
  return null;
}

async function launchBrowserHeadless() {
  // Prefer system Chrome channel for stability; fall back to bundled Chromium
  try {
    return await puppeteer.launch({ headless: 'new', channel: 'chrome', protocolTimeout: 120000, args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ]});
  } catch (_) {
    return await puppeteer.launch({ headless: 'new', protocolTimeout: 120000, args: [
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-blink-features=AutomationControlled',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-setuid-sandbox',
    ]});
  }
}

async function downloadJWToFile(pageUrl, outFile, options = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hls-simple-'));
  let browser = options.browser;
  let page = options.page;
  let createdBrowser = false;
  let createdPage = false;
  try {
    if (!browser && !page) {
      browser = await launchBrowserHeadless();
      createdBrowser = true;
    }
    if (!page) {
      page = await browser.newPage();
      createdPage = true;
    }

    // Set a realistic UA for both page and requests
    let ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 13_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
    try {
      const b = page.browser ? page.browser() : browser;
      if (b && typeof b.userAgent === 'function') {
        ua = await b.userAgent();
        ua = ua.replace('HeadlessChrome', 'Chrome');
      }
    } catch (_) {}
    if (createdPage) {
      await page.setUserAgent(ua);
      await page.setExtraHTTPHeaders({ 'Accept-Language': 'en-US,en;q=0.9' });
      page.setDefaultNavigationTimeout(60000);
      page.setDefaultTimeout(60000);
    }

    await page.goto(pageUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });

    const jw = await extractM3u8FromJW(page);
    if (!jw) throw new Error('JW Player config not found with .m3u8 source');

    const origin = jw.origin || (new URL(pageUrl).origin + '/');
    const headers = {
      'Accept': '*/*',
      'Accept-Language': 'en-US,en;q=0.9',
      'User-Agent': ua,
      'Referer': origin,
      'Origin': origin.replace(/\/$/, ''),
    };

    // Fetch master manifest text
    const masterText = await fetchTextWithHeaders(jw.file, headers);
    // Early DRM check to fail fast
    if (/EXT-X-KEY/i.test(masterText)) {
      throw new Error('Playlist contains EXT-X-KEY (encrypted). This script does not decrypt DRM.');
    }
    let parser = new m3u8Parser.Parser();
    parser.push(masterText);
    parser.end();
    let manifest = parser.manifest;
    let baseUrl = jw.file;

    // If master, select best bandwidth variant
    if (manifest.playlists && manifest.playlists.length) {
      const best = manifest.playlists.reduce((p, c) => {
        const pbw = p.attributes && p.attributes.BANDWIDTH ? p.attributes.BANDWIDTH : 0;
        const cbw = c.attributes && c.attributes.BANDWIDTH ? c.attributes.BANDWIDTH : 0;
        return cbw > pbw ? c : p;
      }, manifest.playlists[0]);
      const variantUrl = resolveUrl(jw.file, best.uri);
      const variantText = await fetchTextWithHeaders(variantUrl, headers);
      const p2 = new m3u8Parser.Parser();
      p2.push(variantText);
      p2.end();
      manifest = p2.manifest;
      baseUrl = variantUrl;
    }

    if (manifest.segments && manifest.segments.some(s => s.key)) {
      throw new Error('Playlist contains EXT-X-KEY (encrypted). This script does not decrypt DRM.');
    }
    if (!manifest.segments || manifest.segments.length === 0) {
      throw new Error('No segments found in manifest.');
    }

    const segmentUrls = manifest.segments.map(s => resolveUrl(baseUrl, s.uri));

    // Download segments with controlled concurrency
    const total = segmentUrls.length;
    const concurrency = Math.max(1, Math.min((options.concurrency || 4), 8));
    const segPaths = new Array(total);
    let nextIndex = 0;

    async function worker() {
      while (true) {
        const i = nextIndex++;
        if (i >= total) break;
        const segUrl = segmentUrls[i];
        const ext = path.extname(segUrl.split('?')[0]) || '.ts';
        const fname = String(i).padStart(5, '0') + ext;
        const dest = path.join(tmpDir, fname);
        await downloadBinaryWithRetry(segUrl, headers, dest);
        segPaths[i] = dest;
        if (options.onProgress) options.onProgress({ type: 'segment', index: i + 1, total });
      }
    }

    const workers = Array.from({ length: concurrency }, () => worker());
    await Promise.all(workers);

    // Concat with ffmpeg
    const listFile = path.join(tmpDir, 'files.txt');
    const listContent = segPaths.map(p => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listFile, listContent);
    if (options.onProgress) options.onProgress({ type: 'merge', path: outFile });
    await runFFmpegConcat(listFile, outFile);

    return { output: outFile, segments: segPaths.length };
  } finally {
    if (createdPage && page) {
      try { await page.close(); } catch (_) {}
    }
    if (createdBrowser && browser) {
      try { await browser.close(); } catch (_) {}
    }
  }
}

module.exports = { downloadJWToFile };

// CLI support: node src/i2.js --url <URL> --out <FILE>
if (require.main === module) {
//   const args = require('yargs/yargs')(process.argv.slice(2))
//     .option('url', { type: 'string', demandOption: true })
//     .option('out', { type: 'string', demandOption: true })
//     .help()
//     .argv;

  (async () => {
    try {
      const res = await downloadJWToFile('https://luluvid.com/2kj7kao8fwqk', `myclip${Date.now()}.mp4`, {
        onProgress: (e) => {
          if (e.type === 'segment') {
            console.log(`Downloading segment ${e.index}/${e.total}`);
          } else if (e.type === 'merge') {
            console.log(`Merging segments -> ${e.path}`);
          }
        }
      });
      console.log('Done:', res);
    } catch (err) {
      console.error('Error:', err && (err.stack || err.message || err));
      process.exit(1);
    }
  })();
}
