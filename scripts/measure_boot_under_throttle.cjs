// Measures how long the app takes from a page reload until the learn view's priority
// button is visible, at several CPU throttle levels (Chromium DevTools protocol).
//
// Why: several browser scenarios reload the page and then wait for
// [data-session="priority"] with Playwright's default 30 s limit. Session state is not
// persisted, so after a reload the button can only be missing if boot is slow or fails.
// This script measures that boot cost directly, so a timeout can be attributed to a
// measured cost rather than guessed.
//
// Usage (Chromium only; the throttle is a CDP feature):
//   BROWSER_EXECUTABLE=/path/to/chromium node scripts/measure_boot_under_throttle.cjs
//   RUNS=5 THROTTLE=1,4,8 node scripts/measure_boot_under_throttle.cjs --json out.json
//
// Output is the raw samples plus median and p95 per throttle level. Nothing is compared
// against a target here; the caller decides what the numbers mean.
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const os = require('node:os');
const playwright = require('playwright-core');

const RUNS = Number(process.env.RUNS || 5);
const THROTTLES = (process.env.THROTTLE || '1,4,8').split(',').map(Number);
const jsonIndex = process.argv.indexOf('--json');
const jsonOut = jsonIndex > -1 ? process.argv[jsonIndex + 1] : null;

function percentile(values, p) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return null;
  const rank = Math.ceil((p / 100) * sorted.length) - 1;
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank))];
}

async function main() {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'));
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const browser = await playwright.chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'], headless: true });
  const version = browser.version();
  const results = {};
  try {
    for (const rate of THROTTLES) {
      const samples = [];
      for (let run = 0; run < RUNS; run += 1) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
        const page = await context.newPage();
        const cdp = await context.newCDPSession(page);
        await cdp.send('Emulation.setCPUThrottlingRate', { rate });
        await page.goto(`http://127.0.0.1:${server.address().port}`);
        await page.waitForSelector('[data-session="priority"]', { timeout: 120_000 });
        // Reload the way the suites do, and time until the button is visible again.
        const started = Date.now();
        await page.reload();
        await page.waitForSelector('[data-session="priority"]', { state: 'visible', timeout: 120_000 });
        samples.push(Date.now() - started);
        await context.close();
      }
      results[`throttle-${rate}x`] = {
        rate,
        samplesMs: samples,
        medianMs: percentile(samples, 50),
        p95Ms: percentile(samples, 95),
      };
      console.log(`throttle ${rate}x: median ${percentile(samples, 50)} ms, p95 ${percentile(samples, 95)} ms (n=${samples.length})`);
    }
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
  const report = {
    schema: 'boot-under-throttle/1',
    measuredAt: new Date().toISOString(),
    browser: { engine: 'chromium', version },
    environment: { platform: os.platform(), arch: os.arch(), cpus: os.cpus().length, cpuModel: os.cpus()[0]?.model, node: process.version, totalMemMB: Math.round(os.totalmem() / 1048576) },
    runsPerLevel: RUNS,
    results,
    note: 'Reload to priority-button-visible, same host and browser for every level. Not a device measurement.',
  };
  if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(report, null, 2) + '\n');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
