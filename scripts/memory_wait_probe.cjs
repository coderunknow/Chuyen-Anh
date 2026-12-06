// Memory-attribution control for the long-session soak (docs/perf/MEMORY_ANALYSIS.md).
//
// Question: does navigating the search view retain DOM by itself, or does the harness's
// own wait API retain it? Variants (same navigation, different waits):
//   evaluate         click via page.evaluate, no waits
//   evaluate_wait    click via page.evaluate, then Playwright waitForSelector on #search-field
//   locator          Playwright locator click, waitForSelector, locator click
//   locator_click_only  Playwright locator clicks only, no waits
// Every 20 cycles: forced GC, V8 heap after GC, and Memory.getDOMCounters (Blink nodes and listeners).
//
// Result recorded in the report: DOM and listeners grow ~1,500 nodes per cycle only in the
// variants that call waitForSelector; they stay flat otherwise.
//
// Usage (repository copy with playwright-core resolvable, e.g. NODE_PATH=…/node_modules):
//   BROWSER_EXECUTABLE=/path/to/chromium node scripts/memory_wait_probe.cjs <index.html> <variant> [cycles]
// Every 20 cycles: forced GC, then heap usage and DOM counters.
const { chromium } = require('playwright-core');
const path = require('path');
const url = 'file://' + path.resolve(process.argv[2]);
const variant = process.argv[3];
const cycles = Number(process.argv[4] || 60);
(async () => {
  const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE || undefined, args: ['--no-sandbox'], headless: true });
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-view="search"]');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('HeapProfiler.enable');
  const gc = async () => {
    await cdp.send('HeapProfiler.collectGarbage');
    return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1048576;
  };
  const base = await gc();
  const out = [];
  for (let i = 1; i <= cycles; i++) {
    if (variant === 'evaluate_wait') {
      await page.evaluate(() => { document.querySelector('[data-view="search"]').click(); });
      await page.waitForSelector('#search-field:visible');
      await page.evaluate(() => { document.querySelector('[data-view="learn"]').click(); });
    } else if (variant === 'locator_click_only') {
      await page.locator('[data-view="search"]').click();
      await page.locator('[data-view="learn"]').click();
    } else if (variant === 'evaluate') {
      await page.evaluate(() => { document.querySelector('[data-view="search"]').click(); });
      await page.evaluate(() => new Promise(r => requestAnimationFrame(() => r())));
      await page.evaluate(() => { document.querySelector('[data-view="learn"]').click(); });
    } else {
      await page.locator('[data-view="search"]').click();
      await page.waitForSelector('#search-field:visible');
      await page.locator('[data-view="learn"]').click();
    }
    if (i % 20 === 0) {
      const heap = await gc();
      const d = await cdp.send('Memory.getDOMCounters');
      out.push({ cycle: i, heapAfterGcMb: +heap.toFixed(2), docNodes: d.nodes, listeners: d.jsEventListeners });
    }
  }
  console.log(JSON.stringify({ variant, cycles, baseHeapMb: +base.toFixed(2), samples: out }));
  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
