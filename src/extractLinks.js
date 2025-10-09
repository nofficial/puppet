#!/usr/bin/env node
const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer');
const { db, pool } = require('./db/client');
const { eq } = require('drizzle-orm');
const { buildLogger } = require('./logging/logger');
const { log } = require('console');

async function launchHeadful() {
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pptr-profile-'));
  const headless = String(process.env.HEADLESS || 'false').toLowerCase() !== 'false';
  try {
    return await puppeteer.launch({
      headless,
      // devtools: true,
      channel: 'chrome',
      args: [
        `--user-data-dir=${profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
      ],
    });
  } catch (_) {
    return await puppeteer.launch({
      headless,
      args: [
        `--user-data-dir=${profileDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-blink-features=AutomationControlled',
      ],
    });
  }
}

function buildHelpers() {
  return () => {
    function cssPath(el) {
      if (!(el instanceof Element)) return '';
      const path = [];
      while (el && el.nodeType === Node.ELEMENT_NODE) {
        let selector = el.nodeName.toLowerCase();
        if (el.id) {
          selector += '#' + el.id;
          path.unshift(selector);
          break;
        } else {
          let sib = el, nth = 1;
          while (sib = sib.previousElementSibling) {
            if (sib.nodeName.toLowerCase() === selector) nth++;
          }
          selector += `:nth-of-type(${nth})`;
        }
        path.unshift(selector);
        el = el.parentNode;
      }
      return path.join(' > ');
    }

    function unique(arr) {
      return Array.from(new Set(arr.filter(Boolean)));
    }

    async function extractLinks(selectorOrXPath, attribute = 'href', filterRegex = null) {
      try {
        let nodes = [];
        if (selectorOrXPath && /^xpath:/i.test(selectorOrXPath)) {
          const xp = selectorOrXPath.replace(/^xpath:/i, '');
          const it = document.evaluate(xp, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
          for (let i = 0; i < it.snapshotLength; i++) nodes.push(it.snapshotItem(i));
        } else if (selectorOrXPath) {
          nodes = Array.from(document.querySelectorAll(selectorOrXPath));
        } else {
          nodes = Array.from(document.querySelectorAll('a[href]'));
        }
        const re = filterRegex ? new RegExp(filterRegex) : null;
        const vals = nodes.map(n => (attribute in n ? n[attribute] : n.getAttribute(attribute))).filter(Boolean);
        const filtered = re ? vals.filter(v => re.test(v)) : vals;
        const links = unique(filtered);
        console.log(`[extractLinks] Found ${links.length} link(s)`);
        return links;
      } catch (e) {
        console.error('[extractLinks] Error:', e && (e.stack || e.message || e));
        return [];
      }
    }

    // Expose on window for DevTools usage
    Object.defineProperty(window, '__cssPath', { value: cssPath, writable: false });
    Object.defineProperty(window, '__extractLinks', { value: extractLinks, writable: false });

    // Optional: Shift+Click to log element path and main URL attribute
    window.addEventListener('click', ev => {
      if (!ev.shiftKey) return;
      try {
        const el = ev.target.closest('a, img, video, source');
        const attr = el && (el.href ? 'href' : (el.src ? 'src' : null));
        const val = attr ? (el[attr] || el.getAttribute(attr)) : '';
        console.log('[extractLinks] Shift+Click:', { attr, val, path: cssPath(el || ev.target) });
      } catch (_) {}
    }, true);

    console.log('[extractLinks] Helpers injected: __extractLinks(selector, attr?, filterRegex?), __cssPath(el)');
  };
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function getProviderFromUrl(u) {
  try {
    const host = new URL(u).hostname;
    if (host.includes('lulu')) return 'luluvid';
    if (host.includes('streama2z')) return 'streama2z';
    return 'unknown';
  } catch (_) {
    return 'unknown';
  }
}

async function main() {
  const args = {
    url: 'https://mmsdose.live/',
  };
  const SUBCATEGORY_PAGE = parseInt(process.env.SUBCATEGORY_PAGE || '1', 10);
  
  const logger = buildLogger({ jobId: process.env.JOB_ID, jobType: process.env.JOB_TYPE || 'extract' });

  // Load schema (ESM) and define DB helpers
  const { categories, subcategories, videoPages, videoParts } = await import('./db/schema.mjs');

  async function upsertCategory(title) {
    const rows = await db.insert(categories)
      .values({ title })
      .onConflictDoUpdate({ target: categories.title, set: { title } })
      .returning({ id: categories.id });
    return rows[0] && rows[0].id;
  }

  async function upsertSubcategory(categoryId, title, externalUrl) {
    const rows = await db.insert(subcategories)
      .values({ categoryId, title, externalUrl })
      .onConflictDoUpdate({ target: subcategories.externalUrl, set: { categoryId, title } })
      .returning({ id: subcategories.id });
    return rows[0] && rows[0].id;
  }

  let newPagesInserted = 0;
  let pagesToExtract = 0;
  let extractedCount = 0;

  async function upsertVideoPage(subcategoryId, title, externalUrl, pageNumber) {
    // First try insert; if exists, do nothing and then update fields
    const inserted = await db.insert(videoPages)
      .values({ subcategoryId, title, externalUrl, pageNumber })
      .onConflictDoNothing()
      .returning({ id: videoPages.id });
    if (inserted && inserted.length > 0) {
      newPagesInserted += 1;
      return inserted[0].id;
    }
    // Fetch existing id and update fields
    const existing = (await db.select({ id: videoPages.id })
      .from(videoPages)
      .where(eq(videoPages.externalUrl, externalUrl))
      .limit(1))[0];
    if (existing?.id) {
      await db.update(videoPages)
        .set({ subcategoryId, title, pageNumber })
        .where(eq(videoPages.id, existing.id));
      return existing.id;
    }
    // Should not happen, but return undefined to skip
    return undefined;
  }

  async function getIsExtracted(pageId) {
    const rows = await db.select({ isExtracted: videoPages.isExtracted }).from(videoPages).where(eq(videoPages.id, pageId));
    return rows.length ? !!rows[0].isExtracted : false;
  }

  async function insertVideoParts(videoPageId, urls) {
    if (!Array.isArray(urls)) return;
    const values = urls.filter(Boolean).map((url) => ({ videoPageId, url, provider: getProviderFromUrl(url) }));
    if (!values.length) return;
    await db.insert(videoParts).values(values).onConflictDoNothing();
  }

  const browser = await launchHeadful();
  const page = await browser.newPage();
  page.setDefaultNavigationTimeout(120000);
  page.setDefaultTimeout(120000);

  // Reduce noise: do not pipe page console directly. We'll log curated messages from Node below.

  // Inject helpers to every frame
  await page.evaluateOnNewDocument(buildHelpers());
  await sleep(1000);
  if (args.url) {
    await page.goto(args.url, { waitUntil: 'domcontentloaded' });
  } else {
    await page.goto('about:blank');
  }

  // Curated log: start of extraction
  try { logger.info(`[extract] Starting extraction for subcategory page ${SUBCATEGORY_PAGE}`); } catch (_) {}

  // Iterate through all category names

  const cats = await page.evaluate(() => {
    const cats = [];

    document.querySelectorAll('#ipsLayout_mainArea > section > ol > li').forEach(x => {
      const title = (x.querySelector('h2').textContent).trim()
      const subCats = []
      x.querySelectorAll('ol > li').forEach(y => {
         subCats.push({
             link: y.querySelector('div.ipsDataItem_main > h4 > a').getAttribute('href'),
             title: y.querySelector('div.ipsDataItem_main > h4 > a').textContent.trim()
         })
      })    
       cats.push({
          title,
          subCats})
    })
    return cats;
  })

  // Persist categories and subcategories to DB
  const catIdByTitle = new Map();
  const subcatIdByUrl = new Map();
  for (const c of cats.slice(0, 2)) {
    try {
      const catId = await upsertCategory(c.title);
      catIdByTitle.set(c.title, catId);
      for (const sc of c.subCats) {
        const subId = await upsertSubcategory(catId, sc.title, sc.link);
        subcatIdByUrl.set(sc.link, subId);
      }
    } catch (e) {
      console.error('DB error persisting category/subcategory', c && c.title, e && (e.message || e));
    }
  }

  // lets loop through all categories and subcategories and go to each link and extract links
  const allVideoPages = [];
  const categoryLimit = parseInt(process.env.CATEGORY_LIMIT || '2', 10);
  const catsToProcess = categoryLimit > 0 ? cats.slice(0, categoryLimit) : cats;
  for (let cat of catsToProcess) {
    for (let subCat of cat.subCats) {
      // Curated log: listing subcategory
      try { logger.info(`[extract] Listing subcategory: ${cat.title} / ${subCat.title} — page ${SUBCATEGORY_PAGE}`); } catch (_) {}
      // Append /page/{page}/ when provided
      const pageSuffix = SUBCATEGORY_PAGE > 1 ? (subCat.link.endsWith('/') ? `page/${SUBCATEGORY_PAGE}/` : `/page/${SUBCATEGORY_PAGE}/`) : '';
      const subPageUrl = pageSuffix ? (subCat.link.endsWith('/') ? `${subCat.link}${pageSuffix}` : `${subCat.link}/${pageSuffix}`) : subCat.link;

      await page.goto(subPageUrl, { waitUntil: 'domcontentloaded' });
      await sleep(1000);
      const videoLinks = await page.evaluate(() => {
        const links = [];
        document.querySelectorAll('.tthumb_gal_item').forEach(x => {
          const title = x.querySelector('div .tthumb_gal_title a:not(.ipsTag_prefix)').textContent.trim();
          const link = x.querySelector('div .tthumb_gal_title a:not(.ipsTag_prefix)').getAttribute('href')
          links.push ({title, link})
        })
        return links;  
      })
      // Curated log: count of videos found in this subcategory page
      try { logger.info(`[extract] Found ${videoLinks.length} videos in subcategory: ${subCat.title}`); } catch (_) {}
      const subId = subcatIdByUrl.get(subCat.link);
      for (const v of videoLinks) {
        try {
          const pageId = await upsertVideoPage(subId, v.title, v.link, SUBCATEGORY_PAGE || 1);
          // Skip pages already extracted
          let extracted = false;
          try { extracted = await getIsExtracted(pageId); } catch (_) {}
          if (!extracted) {
            allVideoPages.push({ ...v, id: pageId });
            pagesToExtract += 1;
            // emit progress for listing phase
            try { console.log(JSON.stringify({ event: 'extract/progress', phase: 'listing', newPagesInserted, pagesToExtract, extractedCount })); } catch (_) {}
          }
        } catch (e) {
          console.error(e);
          logger.error(`[extract] DB error persisting video page ${v && v.link ? v.link : ''}: ${e && (e.message || e)}`);
        }
      }
    }
  }

  // lets loop through all video links and download them using i2.js
  for (let videoLink of allVideoPages) {
    await page.goto(videoLink.link, { waitUntil: 'domcontentloaded' });
    await sleep(1000);
    const videoUrl = await page.evaluate(() => {
      const allLinks = [];
      document.querySelectorAll('a').forEach(x => {
        allLinks.push(x.getAttribute('href'));
      })
      const lulvidLinks = allLinks.filter(x => x?.startsWith('https://lulu'));
      const streama2zLinks = allLinks.filter(x => x?.startsWith('https://streama2z'));
      if (lulvidLinks.length > 0) {
        return lulvidLinks;
      } else if (streama2zLinks.length > 0) {
        return streama2zLinks;
      }
      return null;
    })
    if (Array.isArray(videoUrl) && videoUrl.length) {
      try {
        await insertVideoParts(videoLink.id, videoUrl);
        // Mark page as extracted
        await db.update(videoPages).set({ isExtracted: true }).where(eq(videoPages.id, videoLink.id));
        extractedCount += 1;
        try { console.log(JSON.stringify({ event: 'extract/progress', phase: 'extracting', newPagesInserted, pagesToExtract, extractedCount })); } catch (_) {}
      } catch (e) {
        console.error('DB error persisting video parts for page', videoLink && videoLink.link, e && (e.message || e));
      }
    }
  }
  try { console.log(JSON.stringify({ event: 'extract/done', newPagesInserted, pagesToExtract, extractedCount })); } catch (_) {}
  // Curated log: final summary
  try { logger.info(`[extract] Finished. New=${newPagesInserted} ToExtract=${pagesToExtract} Extracted=${extractedCount}`); } catch (_) {}
  

  if (args.selector) {
    // Auto-extract once and write to file
    const links = await page.evaluate((sel, attr) => {
      return window.__extractLinks(sel, attr);
    }, args.selector, args.attr);
    const outPath = path.resolve(args.out);
    fs.writeFileSync(outPath, links.join('\n') + (links.length ? '\n' : ''));
    console.log(`[extractLinks] Wrote ${links.length} link(s) to ${outPath}`);
    // Keep browser open to inspect if desired
    console.log('[extractLinks] Browser left open. Close it to end.');
  } else {
    console.log('[extractLinks] Navigate to your target page and open DevTools Console.');
    console.log('[extractLinks] Use: await __extractLinks("CSS_SELECTOR") or await __extractLinks("xpath://...")');
    console.log('[extractLinks] Tip: Shift+Click any element to log its CSS path and primary URL attribute.');
    console.log('[extractLinks] When ready, you can rerun with --selector to write links to file.');
  }

  try {
    await browser.close();
  } catch (_) {}
}

main()
  .then(async () => {
    try { await pool.end(); } catch (_) {}
  })
  .catch(async err => {
    try {
      const logger = buildLogger({ jobId: process.env.JOB_ID, jobType: process.env.JOB_TYPE || 'extract' });
      logger.error(`[extract] Fatal error: ${err && (err.stack || err.message || err)}`);
    } catch (_) {
      // ignore
    }
    try { await pool.end(); } catch (_) {}
    process.exit(1);
  });

