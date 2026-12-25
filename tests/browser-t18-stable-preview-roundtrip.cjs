// Thread 18 (PR #121, src/app/domain/scheduler.js:83, DP-36 shared progress store): a real browser round trip
// preview -> stable -> preview, with the SHIPPED stable bundle (git tag v1.0.0, index.html) rather than a
// simulation of its writes.
//
// Both builds are served from one origin, so they share localStorage exactly as the Pages channels do:
//   /            -> stable  v1.0.0 index.html (from `git show v1.0.0:index.html`)
//   /preview/    -> the current build (index.html in this checkout)
//
// Steps:
//   1. Preview boots with a no-history record that carries XP (xpAwards 1) and the XP marker copy.
//   2. Stable boots on the same origin and saves the progress store through its own persist path
//      (session-size change). Premise check: the stable write removes xpAwards from the record. If it does
//      not, this test has not exercised the scenario and it fails rather than passing.
//   3. Preview boots again and saves; the award must come back from the marker.
//
// Run (needs playwright-core and a Chromium build; the tag must be present locally: `git fetch --tags`):
//   node tests/browser-t18-stable-preview-roundtrip.cjs
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const STABLE_TAG = 'v1.0.0';
const PROGRESS_KEY = 'chuyen-anh.progress.v1';
const XP_KEY = 'chuyen-anh.xp-awards.v1';
const SIZE_LABEL = 'Số thẻ mặc định mỗi phiên';

function stableHtml() {
  try {
    return execFileSync('git', ['-C', ROOT, 'show', `${STABLE_TAG}:index.html`], { maxBuffer: 128 * 1024 * 1024 });
  } catch (err) {
    throw new Error(`the stable tag ${STABLE_TAG} is not available locally (run: git fetch --tags): ${err.message.split('\n')[0]}`);
  }
}

async function launch() {
  if (process.env.BROWSER_EXECUTABLE) {
    return playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox'], headless: true });
  }
  const bundledMod = require('@sparticuz/chromium');
  const bundled = bundledMod.default || bundledMod;
  const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
  const executablePath = await bundled.executablePath();
  await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
  process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  return playwright.chromium.launch({ executablePath, args: bundled.args, headless: true });
}

function serve(stable, preview) {
  const server = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (p === '/' || p === '/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(stable);
    } else if (p === '/preview/' || p === '/preview/index.html') {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(preview);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function touchSessionSize(page) {
  await page.locator('[data-view="settings"]').click();
  const select = page.getByRole('combobox', { name: SIZE_LABEL, exact: true });
  const current = await select.inputValue();
  const options = await select.locator('option').evaluateAll(opts => opts.map(o => o.value));
  const next = options.find(value => value !== current);
  assert.ok(next, 'the session-size select offers a value other than the current one');
  await select.selectOption(next);
  await page.waitForTimeout(800);
}

async function readProgress(page) {
  return page.evaluate(([key]) => JSON.parse(localStorage.getItem(key) || 'null'), [PROGRESS_KEY]);
}

async function main() {
  const stable = stableHtml();
  // PREVIEW_HTML lets the same test run against a pre-fix build (the discrimination control).
  const preview = fs.readFileSync(process.env.PREVIEW_HTML || path.join(ROOT, 'index.html'));
  const server = await serve(stable, preview);
  const origin = `http://127.0.0.1:${server.address().port}`;
  const browser = await launch();
  try {
    const context = await browser.newContext();
    // Seed the preview's store before its first script runs, only on the preview path and only once per tab.
    await context.addInitScript(([progressKey, xpKey]) => {
      if (!location.pathname.startsWith('/preview/')) return;
      if (sessionStorage.getItem('t18-seeded')) return;
      sessionStorage.setItem('t18-seeded', '1');
      localStorage.setItem(progressKey, JSON.stringify({
        '2': { state: 'new', xpAwards: 1 },
        // Marker-only record: the award lives in the XP marker key alone.
        '4': { state: 'new' },
      }));
      localStorage.setItem(xpKey, JSON.stringify({ '2': 1, '4': 1 }));
    }, [PROGRESS_KEY, XP_KEY]);

    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));

    // 1. Preview boots with the award.
    await page.goto(`${origin}/preview/`, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    const seeded = await readProgress(page);
    assert.equal(seeded?.['2']?.xpAwards, 1, 'the preview holds the award before the round trip');

    // 2. Stable boots on the same origin and saves through its own persist path.
    await page.goto(`${origin}/`, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    await touchSessionSize(page);
    const afterStable = await readProgress(page);
    assert.ok(afterStable && typeof afterStable === 'object', 'the stable build wrote the progress store');
    assert.equal(afterStable['2']?.xpAwards, undefined,
      'premise: the shipped stable build drops xpAwards from the record it saves (otherwise the scenario did not run)');

    // 3. Preview again: the award is restored from the marker on its save.
    await page.goto(`${origin}/preview/`, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    await touchSessionSize(page);
    const back = await readProgress(page);
    assert.equal(back?.['2']?.xpAwards, 1, 'preview restores the award after the stable round trip');
    assert.equal(back?.['4']?.xpAwards, 1, 'the marker-only record is restored after the stable round trip');
    assert.deepEqual(pageErrors, [], `no uncaught page errors: ${pageErrors.join(' | ')}`);

    await context.close();
    console.log(`T-18 preview -> stable ${STABLE_TAG} -> preview round trip: PASS`);
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error(`T-18 preview -> stable -> preview round trip: FAIL ${err.message}`);
  process.exitCode = 1;
});
