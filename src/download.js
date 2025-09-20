#!/usr/bin/env node
/*
 * HLS Downloader with optional Puppeteer page sniffing
 *
 * Usage examples:
 *  node src/download.js --m3u8 "https://example.com/path/playlist.m3u8" --output out.mp4
 *  node src/download.js --page "https://example.com/watch/123" --output out.mp4 --headers '{"Cookie":"SID=abc","User-Agent":"Mozilla/5.0"}'
 *
 * Behavior:
 *  - If --m3u8 provided it downloads that playlist.
 *  - If --page provided it launches puppeteer and watches the network to find .m3u8 or .ts URLs.
 *  - Downloads segments with concurrency and runs ffmpeg concat to produce final output.
 *
 * CAVEATS:
 *  - Will abort if playlist contains EXT-X-KEY (encrypted).
 *  - Not intended to bypass DRM.
 */

require('dotenv').config();
const fs = require('fs');
const path = require('path');
const os = require('os');
const axios = require('axios');
const m3u8Parser = require('m3u8-parser');
const pLimit = require('p-limit');
const { spawn } = require('child_process');
const yargs = require('yargs/yargs');
const { hideBin } = require('yargs/helpers');
const puppeteer = require('puppeteer');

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

async function fetchText(url, headers) {
  const r = await axios.get(url, { headers, responseType: 'text', timeout: 30000 });
  return r.data;
}

async function downloadStream(url, headers, destPath) {
  const res = await axios.get(url, { headers, responseType: 'stream', timeout: 60000 });
  return new Promise((resolve, reject) => {
    const w = fs.createWriteStream(destPath);
    res.data.pipe(w);
    let err = null;
    w.on('error', (e) => { err = e; w.close(); reject(e); });
    w.on('close', () => { if (!err) resolve(); });
  });
}

async function runFFmpegConcat(listFilePath, outFile) {
  return new Promise((resolve, reject) => {
    const tmpOut = outFile.endsWith('.mp4') ? outFile.replace(/\.mp4$/, '.ts') : `${outFile}.ts`;
    const args = ['-y', '-f', 'concat', '-safe', '0', '-i', listFilePath, '-c', 'copy', tmpOut];
    console.log('Running ffmpeg', args.join(' '));
    const ff = spawn('ffmpeg', args, { stdio: 'inherit' });
    ff.on('exit', (code) => {
      if (code !== 0) return reject(new Error(`ffmpeg exited ${code}`));
      if (outFile.endsWith('.mp4')) {
        const remuxArgs = ['-y', '-i', tmpOut, '-c', 'copy', outFile];
        console.log('Remuxing to mp4:', remuxArgs.join(' '));
        const ff2 = spawn('ffmpeg', remuxArgs, { stdio: 'inherit' });
        ff2.on('exit', (code2) => {
          if (code2 !== 0) return reject(new Error(`ffmpeg remux exited ${code2}`));
          try { fs.unlinkSync(tmpOut); } catch (e) { /* ignore */ }
          resolve();
        });
      } else resolve();
    });
  });
}

async function createBrowser() {
  const headless = (process.env.HEADLESS || 'true') !== 'false';
  const envExecutable = process.env.PUPPETEER_EXECUTABLE_PATH && process.env.PUPPETEER_EXECUTABLE_PATH.trim();
  const detectedExecutable = typeof puppeteer.executablePath === 'function' ? puppeteer.executablePath() : undefined;
  const executablePath = envExecutable || detectedExecutable;
  const userDataDir = path.join(os.tmpdir(), 'puppeteer-demo-profile');

  console.log('Puppeteer executable path:', executablePath || '(using bundled default)');

  const base = {
    headless,
    protocolTimeout: 60000,
    defaultViewport: null,
    executablePath,
    userDataDir,
    dumpio: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-zygote',
    ],
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  try {
    return await puppeteer.launch({ ...base, pipe: false });
  } catch (e) {
    const msg = String((e && e.stack) || (e && e.message) || e).toLowerCase();
    if (msg.includes('socket hang up') || msg.includes('target closed') || msg.includes('ecconnreset')) {
      console.warn('Launch failed with WebSocket transport, retrying with pipe...');
      await sleep(500);
      return puppeteer.launch({ ...base, pipe: true });
    }
    throw e;
  }
}

async function findPlaylistOrSegmentsFromPage(pageUrl, headers, timeout = 20000) {
  const browser = await createBrowser();
  const page = await browser.newPage();

  if (headers && Object.keys(headers).length) {
    await page.setExtraHTTPHeaders(headers);
  }

  const found = { m3u8: null, segs: new Set() };

  await page.setRequestInterception(true);
  page.on('request', (req) => {
    const url = req.url();
    if (!found.m3u8 && url.match(/\.m3u8($|\?)/i)) {
      found.m3u8 = url;
      console.log('Detected m3u8:', url);
    }
    if (url.match(/seg[-\w]*\.ts/i) || url.match(/\.ts($|\?)/i) || url.match(/segment.*\.m4s/i)) {
      found.segs.add(url);
    }
    req.continue();
  });

  try {
    await page.goto(pageUrl, { waitUntil: 'networkidle2', timeout: 30000 });
  } catch (e) {
    console.warn('Page goto warning:', e.message);
  }

  const waitAtMost = Date.now() + timeout;
  while (Date.now() < waitAtMost) {
    if (found.m3u8) break;
    if (found.segs.size >= 6) break;
    // poke the page a bit (some players require a user gesture)
    try {
      await page.mouse.move(10, 10);
      await page.mouse.click(10, 10, { delay: 50 });
    } catch (_) {}
    await new Promise((r) => setTimeout(r, 500));
  }

  // extra second to catch late requests
  await new Promise((r) => setTimeout(r, 1000));

  await browser.close();
  return found;
}

(async () => {
  const argv = yargs(hideBin(process.argv))
    .option('m3u8', { type: 'string', describe: 'Direct .m3u8 manifest URL' })
    .option('page', { type: 'string', describe: 'Page URL to open and sniff for playlist/segments' })
    .option('output', { type: 'string', default: 'output.mp4' })
    .option('concurrency', { type: 'number', default: 6 })
    .option('headers', { type: 'string', describe: 'JSON string of extra headers (Cookie, Referer, User-Agent)' })
    .argv;

  if (!argv.m3u8 && !argv.page) {
    console.error('Provide either --m3u8 or --page');
    process.exit(1);
  }

  let headers = {};
  if (argv.headers) {
    try { headers = JSON.parse(argv.headers); } catch (e) {
      console.error('Invalid JSON headers:', e.message); process.exit(1);
    }
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hls-dl-'));
  console.log('Temp dir:', tmpDir);

  try {
    let playlistUrl = argv.m3u8;
    let segmentUrls = [];

    if (!playlistUrl) {
      console.log('Launching browser and sniffing network for playlist / segments...');
      const found = await findPlaylistOrSegmentsFromPage(argv.page, headers, 25000);
      if (found.m3u8) {
        playlistUrl = found.m3u8;
      } else if (found.segs.size) {
        segmentUrls = Array.from(found.segs).sort();
        console.log(`Captured ${segmentUrls.length} segment URLs from page intercepted traffic.`);
      } else {
        console.error('No manifest or segments detected. Try increasing timeout or inspect in browser devtools.');
        process.exit(1);
      }
    }

    if (playlistUrl) {
      console.log('Fetching playlist:', playlistUrl);
      const manifestText = await fetchText(playlistUrl, headers);

      let parser = new m3u8Parser.Parser();
      parser.push(manifestText);
      parser.end();
      let manifest = parser.manifest;

      if (manifest.playlists && manifest.playlists.length) {
        const best = manifest.playlists.reduce((p, c) => {
          const pbw = p.attributes && p.attributes.BANDWIDTH ? p.attributes.BANDWIDTH : 0;
          const cbw = c.attributes && c.attributes.BANDWIDTH ? c.attributes.BANDWIDTH : 0;
          return cbw > pbw ? c : p;
        }, manifest.playlists[0]);
        playlistUrl = resolveUrl(playlistUrl, best.uri);
        console.log('Master playlist found, selected variant:', playlistUrl);
        const variantText = await fetchText(playlistUrl, headers);
        parser = new m3u8Parser.Parser();
        parser.push(variantText);
        parser.end();
        manifest = parser.manifest;
      }

      if (manifest.segments && manifest.segments.some((s) => s.key)) {
        console.error('Playlist segments are encrypted (EXT-X-KEY found). Cannot decrypt.');
        process.exit(2);
      }

      if (!manifest.segments || !manifest.segments.length) {
        console.error('No segments found in playlist.');
        process.exit(1);
      }

      const base = playlistUrl;
      segmentUrls = manifest.segments.map((s) => resolveUrl(base, s.uri));
      console.log(`Playlist contains ${segmentUrls.length} segments.`);
    }

    segmentUrls = Array.from(new Set(segmentUrls));
    segmentUrls.sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const limit = pLimit(Math.max(1, Math.min(64, argv.concurrency || 6)));
    const segPaths = [];
    let failedAny = false;

    console.log('Starting segment downloads — count:', segmentUrls.length);
    await Promise.all(segmentUrls.map((url, idx) => limit(async () => {
      const ext = path.extname(url.split('?')[0]) || '.ts';
      const name = String(idx).padStart(6, '0') + ext;
      const dest = path.join(tmpDir, name);
      segPaths[idx] = dest;
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          await downloadStream(url, headers, dest);
          process.stdout.write('.');
          break;
        } catch (err) {
          console.warn(`\nDownload error for segment #${idx} (${url.slice(0, 80)}) attempt ${attempt}:`, err.message || err);
          if (attempt === 3) {
            failedAny = true;
          } else {
            await new Promise((r) => setTimeout(r, 1000 * attempt));
          }
        }
      }
    })));

    console.log('\nDownloads finished.');
    if (failedAny) {
      console.error('One or more segments failed to download. Aborting.');
      process.exit(1);
    }

    const listFile = path.join(tmpDir, 'files.txt');
    const content = segPaths.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n');
    fs.writeFileSync(listFile, content);

    console.log('Merging with ffmpeg to:', argv.output);
    await runFFmpegConcat(listFile, argv.output);
    console.log('Finished. Output:', argv.output);
  } catch (err) {
    console.error('Error:', err && err.message ? err.message : err);
    process.exitCode = 1;
  } finally {
    console.log('Temporary files kept at:', tmpDir, ' (delete when satisfied)');
  }
})();
