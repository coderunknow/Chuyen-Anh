// T-02 (PR #121, review thread on mock-screen.js:251, P1): a listening item inside an assembled mock keeps its
// own source transcript. Before the fix, mockPracticeRecord set `markdown: ''`, the renderer read the transcript
// only from the record, and the learner saw "incomplete stimulus" (VERY_LOW, exempt) for an item whose source
// paper carried a transcript. This assembles a fixed mock (seed 3 holds listening items), opens a listening item
// flagged as audio-unavailable, and asserts its transcript fallback is shown with real text.
// It fails on the pre-fix build (the fallback shows the incomplete-stimulus banner instead).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const SEED = '3';

async function launch() {
  if (process.env.BROWSER_EXECUTABLE) {
    return playwright.chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, args: ['--no-sandbox'], headless: true });
  }
  const bundled = require('@sparticuz/chromium').default || require('@sparticuz/chromium');
  const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
  const executablePath = await bundled.executablePath();
  await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
  process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
  return playwright.chromium.launch({ executablePath, args: bundled.args, headless: true });
}

function serve() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'));
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function main() {
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}/`;
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    await page.clock.setFixedTime(new Date('2026-10-29T12:00:00Z'));
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.locator('[data-view="exams"]').click();
    await page.locator('#exam-mock-open').click();
    await page.locator('#mock-compose:not([disabled])').waitFor({ timeout: 60000 });
    await page.locator('#mock-seed').fill(SEED);
    await page.locator('#mock-compose').click();
    await page.locator('#mock-result tbody tr').first().waitFor();

    // Every listening item of the mock is opened. Some source papers carry a transcript and some do not
    // (the archive has no transcript for those items), so the test does not require every item to show one.
    // It requires the fix's observable: at least one listening item shows its transcript with real text, and
    // an item whose source has no transcript is labelled as an incomplete stimulus, never given a transcript.
    const skills = await page.locator('#mock-result tbody tr td:nth-child(5)').allInnerTexts();
    const listeningIdx = skills.map((skill, index) => (/listening/i.test(skill) ? index : -1)).filter(index => index >= 0);
    assert.ok(listeningIdx.length > 0, `seed ${SEED} assembles a mock with listening items`);

    await page.locator('#exam-practice-start').click();
    let withTranscript = 0;
    const shownFor = [];
    for (const index of listeningIdx) {
      await page.locator(`[data-question-index="${index}"]`).click();
      await page.locator('#exam-current-question-heading').waitFor();
      const fallback = page.locator('.exam-transcript-fallback');
      if (await fallback.count() === 1) {
        await fallback.locator('summary').click();
        const text = (await fallback.innerText()).replace(/\s+/g, ' ').trim();
        assert.ok(text.length > 80, `item ${index + 1}: the transcript carries the source text`);
        withTranscript += 1;
        shownFor.push(index + 1);
      } else {
        const banners = await page.locator('.exam-stimulus-banner').allInnerTexts();
        assert.ok(banners.some(text => /không kèm|incomplete_stimulus/i.test(text)),
          `item ${index + 1}: without a transcript the item says so (incomplete stimulus)`);
      }
    }
    assert.ok(withTranscript >= 1, 'at least one listening item of the mock shows its own source transcript');
    assert.deepEqual(errors, [], 'no page errors while opening the listening item');
    console.log(`T-02 browser mock listening transcript: PASS (seed ${SEED}, transcript shown for items ${shownFor.join(', ')})`);
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exit(1);
});
