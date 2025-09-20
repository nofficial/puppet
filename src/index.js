require('dotenv').config();
const puppeteer = require('puppeteer');
const { promisify } = require('util');
const fs = require('fs');
const path = require('path');
const os = require('os');

// Promisify fs functions
const mkdir = promisify(fs.mkdir);
const writeFile = promisify(fs.writeFile);

// Configuration
const config = {
  headless: false,
  slowMo: parseInt(process.env.SLOW_MO || '0', 10),
  timeout: parseInt(process.env.TIMEOUT || '30000', 10),
  viewport: {
    width: 1920,
    height: 1080,
  },
  keepOpen: (process.env.KEEP_OPEN || 'true') !== 'false',
};

// Create screenshots directory if it doesn't exist
const ensureScreenshotsDir = async () => {
  const dir = path.join(__dirname, '../screenshots');
  if (!fs.existsSync(dir)) {
    await mkdir(dir, { recursive: true });
  }
  return dir;
};

// Take a screenshot
const takeScreenshot = async (page, name = 'screenshot') => {
  const screenshotsDir = await ensureScreenshotsDir();
  const fileName = `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}.png`;
  const filePath = path.join(screenshotsDir, fileName);
  await page.screenshot({ path: filePath, fullPage: true });
  console.log(`Screenshot saved: ${filePath}`);
  return filePath;
};

// Main function
const run = async () => {
  console.log('Starting browser...');

  let browser;
  let page;
  try {
    // Determine executable path
    const envExecutable = process.env.PUPPETEER_EXECUTABLE_PATH && process.env.PUPPETEER_EXECUTABLE_PATH.trim();
    const detectedExecutable = typeof puppeteer.executablePath === 'function' ? puppeteer.executablePath() : undefined;
    const executablePath = envExecutable || detectedExecutable;
    console.log('Puppeteer executable path:', executablePath || '(using bundled default)');

    const userDataDir = path.join(os.tmpdir(), 'puppeteer-demo-profile');
    // Helper with simple retry to mitigate intermittent launch races
    const launchOnce = async (usePipe = false) => puppeteer.launch({
      headless: !!config.headless,
      slowMo: config.slowMo,
      protocolTimeout: Math.max(config.timeout * 2, 60000),
      defaultViewport: null,
      executablePath,
      userDataDir,
      pipe: !!usePipe,
      dumpio: true, // surface chromium logs to this process stderr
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
      // first attempt: WebSocket transport (more common path)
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

    page = await browser.newPage();
    await page.setViewport(config.viewport);
    page.setDefaultTimeout(config.timeout);

    // Helpful diagnostics
    page.on('console', (msg) => console.log('[PAGE CONSOLE]', msg.type(), msg.text()));
    page.on('pageerror', (err) => console.error('[PAGE ERROR]', err));
    page.on('requestfailed', (req) => console.warn('[REQUEST FAILED]', req.url(), req.failure()?.errorText));

    console.log('Navigating to example.com...');
    await page.goto('https://luluvid.com/1loifbsc6nut', { waitUntil: 'domcontentloaded' });

    await page.setRequestInterception(true);
    const found = {
      m3u8: null,
      segs: new Set(),
    };

    page.on('request', req => {
      const url = req.url();
      // inspect extension or containing patterns

      if (!found.m3u8 && url.match(/index-v1-a1.m3u8($|\?)/i)) {
        found.m3u8 = url;
        console.log('Detected m3u8:', url);
      }
      if (url.match(/seg[-\w]*\.ts/i) || url.match(/\.ts($|\?)/i) || url.match(/segment.*\.m4s/i)) {
        found.segs.add(url);
        // console.log('Detected segment:', url);
      }
      req.continue();
    });

    // Run following script in browser console
    // document.querySelector('main .videoplayer-embed iframe').contentDocument.querySelector("video").click();
    await page.evaluate(() => {
      const iframe = document.querySelector('main .videoplayer-embed iframe');
      const video = iframe.contentDocument.querySelector('video');
      video.click();
    });
    
    // Example: Get the page title
    const title = await page.title();
    console.log(`Page title: ${title}`);
    
    // Example: Click on a link (uncomment and modify as needed)
    // await page.click('a');
    
    // Example: Type into a search box (uncomment and modify as needed)
    // await page.type('input[name="q"]', 'Puppeteer');
    // await page.keyboard.press('Enter');
    // await page.waitForNavigation();
    
    console.log('Task completed successfully!');

    if (config.keepOpen) {
      console.log('KEEP_OPEN is enabled — keeping the script and browser running. Press Ctrl+C to exit.');
      // Block the event loop to keep the process alive until user interrupts
      // This allows ongoing network interception at
      // /Users/nandan/Documents/puppet/CascadeProjects/windsurf-project/puppeteer-demo/src/index.js:L124-L135
      // to continue capturing requests.
      await new Promise(() => {});
    }
  } catch (error) {
    console.error('An error occurred:', error);
    // Take a screenshot if there's an error
    try {
      if (page) {
        await takeScreenshot(page, 'error');
      }
    } catch (e) {
      // ignore secondary screenshot errors
    }
    throw error;
  } finally {
    // if (browser) {
    //   await browser.close();
    //   console.log('Browser closed.');
    // }
  }
};

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
  process.exit(1);
});

// Run the script
if (require.main === module) {
  run().catch((error) => {
    console.error('Script failed:', error);
    process.exit(1);
  });
}

// Export for testing
module.exports = { run, takeScreenshot };

// Graceful shutdown
const signals = ['SIGINT', 'SIGTERM'];
signals.forEach((sig) => {
  process.on(sig, () => {
    console.log(`Received ${sig}, exiting...`);
    process.exit(0);
  });
});
