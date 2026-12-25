// T-05 browser round trip (PR #121, P2): carried XP must survive the app's own load-and-save path in a real
// browser, not only in Node. A no-history progress record carrying `xpAwards: 1` (and the same award held only
// in the XP marker key) must still carry the award after the app boots and rewrites its stores.
//
// Control: a junk field seeded into the progress record must be removed by that rewrite. If it is not, the app
// did not write the store at all and the XP assertion would be a stale-seed false pass, so the run fails.
//
// Run (needs playwright-core and a Chromium build; see tests/browser-learning.cjs for the launch options):
//   node tests/browser-t05-xp-roundtrip.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const PROGRESS_KEY = 'chuyen-anh.progress.v1';
const XP_KEY = 'chuyen-anh.xp-awards.v1';

async function launch() {
  // CI supplies the browser it installed (BROWSER_EXECUTABLE) and does not install @sparticuz/chromium,
  // so the explicit path is taken first and the bundled fallback is only required when it is absent.
  if (process.env.BROWSER_EXECUTABLE) {
    return playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox'], headless: true });
  }
  const bundledMod = require('@sparticuz/chromium');
  const bundled = bundledMod.default || bundledMod;
  let executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  let args = ['--no-sandbox'];
  if (!executablePath) {
    const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
    executablePath = await bundled.executablePath();
    await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
    process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
    args = bundled.args;
  }
  return playwright.chromium.launch({ executablePath, args, headless: true });
}

function serve() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'));
  const server = http.createServer((req, res) => {
    if (req.url.split('?')[0] === '/' || req.url.endsWith('/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else {
      res.writeHead(404);
      res.end();
    }
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launch();
  try {
    // Scenario 1: control. The app must rewrite the progress store, which removes a junk field.
    // Scenario 2: T-05. The XP award survives that rewrite on the record and in the marker copy.
    const context = await browser.newContext();
    // Seed BEFORE the app's first script runs, so the storage baseline the app registers at boot already holds
    // the seed. Seeding after boot looks like a foreign write to the multi-tab conflict guard, which refuses the
    // save (the first run of this check showed exactly that: the junk field survived a settings change).
    await context.addInitScript(([progressKey, xpKey]) => {
      if (sessionStorage.getItem('t05-seeded')) return;
      sessionStorage.setItem('t05-seeded', '1');
      localStorage.setItem(progressKey, JSON.stringify({
        '2': { state: 'new', xpAwards: 1, junk: 7 },
        '3': { state: 'new', junk: 7 },
        // Real vocabulary ids (the loader drops unknown ids). '4' carries only the marker copy: no xpAwards on the record itself.
        '4': { state: 'new' },
      }));
      localStorage.setItem(xpKey, JSON.stringify({ '2': 1, '4': 1 }));
    }, [PROGRESS_KEY, XP_KEY]);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', err => pageErrors.push(err.message));
    await page.goto(url, { waitUntil: 'load' });
    await page.waitForTimeout(500);
    // Boot does not write the stores. The session-size setting does: setSessionSize calls persist(), which saves
    // all five stores, so the progress store is rewritten through the app's own load-and-save path.
    // (The theme setting only stores a preference and does not persist learner stores.)
    await page.locator('[data-view="settings"]').click();
    const sizeSelect = page.getByRole('combobox', { name: 'Số thẻ mặc định mỗi phiên', exact: true });
    const current = await sizeSelect.inputValue();
    const options = await sizeSelect.locator('option').evaluateAll(opts => opts.map(o => o.value));
    const next = options.find(value => value !== current);
    assert.ok(next, 'the session-size select offers a value other than the current one');
    await sizeSelect.selectOption(next);
    await page.waitForTimeout(800);
    const after = await page.evaluate(([progressKey]) => JSON.parse(localStorage.getItem(progressKey) || 'null'), [PROGRESS_KEY]);
    assert.ok(after && typeof after === 'object', 'the progress store is present after boot');

    // Control: the app rewrote the store (junk removed). Without this the next assertions prove nothing.
    assert.equal(after['2'] && 'junk' in after['2'], false, 'control: the app rewrote the progress store on boot (junk field removed)');
    assert.equal(after['3'] && 'junk' in after['3'], false, 'control: the rewrite covers every record');

    // T-05: the award survives the rewrite on the record that carried it.
    assert.equal(after['2']?.xpAwards, 1, 'carried XP on a no-history record survives the load-and-save path');
    // T-05: the marker copy restores the award when the record has none (the stable build's rewrite case).
    assert.equal(after['4']?.xpAwards, 1, 'the XP marker restores the award on a record that lost it');
    // And the award is not doubled by the restore: still exactly one.
    assert.equal(after['2']?.xpAwards, 1, 'the award is not duplicated on reload');

    assert.deepEqual(pageErrors, [], `no uncaught page errors: ${pageErrors.join(' | ')}`);

    // Scenario 3 (DP-36 shared store, review thread on scheduler.js:83): preview -> stable -> preview.
    // The stable build writes the SAME progress key without `xpAwards` and never touches the XP marker key.
    // LIMIT: the shipped v1.0.0 bundle cannot be fetched here (release-asset host is not on the allowlist), so the
    // stable write is reproduced exactly as its documented behaviour: the progress store is rewritten with every
    // `xpAwards` removed, the marker key is left alone. Preview must still restore the award from the marker.
    await page.evaluate(([progressKey]) => {
      const raw = JSON.parse(localStorage.getItem(progressKey));
      for (const record of Object.values(raw)) delete record.xpAwards;
      localStorage.setItem(progressKey, JSON.stringify(raw));
    }, [PROGRESS_KEY]);
    const stripped = await page.evaluate(([progressKey]) => JSON.parse(localStorage.getItem(progressKey))['2'], [PROGRESS_KEY]);
    assert.equal(stripped.xpAwards, undefined, 'the simulated stable write removed the record award');
    await page.reload({ waitUntil: 'load' });
    await page.waitForTimeout(500);
    await page.locator('[data-view="settings"]').click();
    const sizeAgain = page.getByRole('combobox', { name: 'Số thẻ mặc định mỗi phiên', exact: true });
    const cur2 = await sizeAgain.inputValue();
    await sizeAgain.selectOption((await sizeAgain.locator('option').evaluateAll(o => o.map(x => x.value))).find(v => v !== cur2));
    await page.waitForTimeout(800);
    const back = await page.evaluate(([progressKey]) => JSON.parse(localStorage.getItem(progressKey)), [PROGRESS_KEY]);
    assert.equal(back['2']?.xpAwards, 1, 'preview restores a stable-stripped award from the XP marker after the round trip');
    assert.equal(back['4']?.xpAwards, 1, 'the marker-only record is still restored after the round trip');

    await context.close();
    console.log('T-05 browser round trip: PASS (control + XP survives boot rewrite + marker restore + preview/stable/preview)');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch(err => {
  console.error(`T-05 browser round trip: FAIL ${err.message}`);
  process.exitCode = 1;
});
