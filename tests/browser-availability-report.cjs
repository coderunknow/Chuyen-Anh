// Real-browser end-to-end test for the availability diagnostic.
//
// The unit suites prove the report agrees with the planner and that the view
// renders it. This proves the SHIPPED PAGE shows it: that the module is in
// the build, that the priority summary carries the reason, and that the
// learner can read it in both interface languages.
//
// The test drives the app through its own controls -- the exercise chips in
// the study configuration panel -- rather than writing storage directly, so
// it fails if the shipped page cannot produce the condition at all.
//
// Optional dependency, like the other browser suites: no production or CI
// dependency is added.
//   npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0
//   node tests/browser-availability-report.cjs
// Alternatively provide BROWSER_EXECUTABLE with playwright-core installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  let executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  let args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  if (engineName === 'chromium' && !executablePath) {
    try {
      const bundled = require('@sparticuz/chromium');
      const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
      executablePath = await bundled.executablePath();
      await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
      process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
      args = bundled.args;
    } catch {
      executablePath = undefined;
    }
  }
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

// Turns every exercise type off except one, through the app's own chips.
async function enableOnly(page, type) {
  const chips = await page.locator('[data-exercise]').all();
  for (const chip of chips) {
    const name = await chip.getAttribute('data-exercise');
    const on = await chip.getAttribute('aria-pressed');
    const shouldBeOn = name === type;
    if ((on === 'true') !== shouldBeOn) await chip.click();
  }
}

async function main() {
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    // The study configuration panel holds the exercise chips; open the
    // advanced details so the chips are reachable.
    await page.locator('#priority-details summary').first().click().catch(() => {});
    await page.waitForSelector('[data-exercise]', { timeout: 15_000 });

    // Only cloze. Almost every shipped word has no example sentence, so the
    // planner must drop most of them and the summary must explain.
    await enableOnly(page, 'cloze');
    await page.waitForTimeout(300);

    const blocked = await page.locator('.priority-blocked').count();
    assert.equal(blocked, 1, `the diagnostic block appears when a word cannot be asked (found ${blocked})`);
    const blockedText = await page.locator('.priority-blocked').innerText();
    assert.ok(/thiếu câu ví dụ/.test(blockedText),
      `the missing requirement is named in Vietnamese: ${JSON.stringify(blockedText)}`);
    assert.ok(/Điền câu/.test(blockedText),
      `the exercise type the reason applies to is named: ${JSON.stringify(blockedText)}`);

    // The English page must not keep the Vietnamese text.
    // The interface language lives in its own storage key (a device setting,
    // not part of the learner's study data).
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.language.v1', 'en');
    });
    await page.reload();
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.locator('#priority-details summary').first().click().catch(() => {});
    await page.waitForSelector('#priority-summary', { timeout: 15_000 });
    const englishText = await page.locator('.priority-blocked').first().innerText().catch(() => '');
    assert.ok(/These eligible words have no usable exercise right now/.test(englishText),
      `the diagnostic is in the interface language: ${JSON.stringify(englishText)}`);
    assert.ok(/no example sentence/.test(englishText),
      `the reason is in the interface language: ${JSON.stringify(englishText)}`);
    assert.ok(!/thiếu câu ví dụ/.test(englishText),
      `no Vietnamese reason text is left on the English page: ${JSON.stringify(englishText)}`);
    // The exercise label is a SEPARATE text node, and the shell localises a
    // node as a whole: a node reading "(Điền câu)" has no dictionary entry,
    // so the Vietnamese label survives on the English page unless each label
    // is translated before it is joined.
    assert.ok(!/Điền câu/.test(englishText),
      `no Vietnamese exercise label is left on the English page: ${JSON.stringify(englishText)}`);
    assert.ok(/Fill sentence/.test(englishText),
      `the exercise label is translated: ${JSON.stringify(englishText)}`);

    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS: ${engineName} — the availability diagnostic reaches the shipped page in both languages`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(`FAIL: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
