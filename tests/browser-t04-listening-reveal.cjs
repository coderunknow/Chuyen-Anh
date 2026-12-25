// T-04 (PR #121, review thread on listening-view.js:110, P1): the English answer phrase must not be in the
// page before the learner opens the original. Before the fix, `entry.phrase` was rendered into #listen-phrase
// outside the `revealed` guard, so the answer was in the DOM (and visible to a screen reader) before reveal.
// This drives the real screen and asserts the hidden state, then asserts reveal shows the phrase.
// It fails on the pre-fix build (the phrase element has no --hidden modifier and holds the phrase).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.join(__dirname, '..');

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
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(url);
    await page.locator('[data-view="phrases"]').click();
    await page.locator('#phrase-listening-open').click();
    const phrase = page.locator('#listen-phrase');
    await phrase.waitFor();

    // Before reveal: the answer phrase is not rendered; the placeholder is.
    const beforeClass = await phrase.getAttribute('class');
    assert.match(beforeClass || '', /listen-phrase--hidden/, 'before reveal the phrase element is the hidden placeholder');
    const beforeText = (await phrase.innerText()).trim();
    assert.ok(beforeText.length > 0, 'the placeholder text is shown');
    assert.equal(await page.locator('.listen-transcript-en').count(), 0, 'no transcript sentence is in the page before reveal');
    const answer = await page.locator('#listen-phrase').evaluate(node => node.getAttribute('lang'));
    assert.notEqual(answer, 'en', 'the phrase element carries no English language tag before reveal');

    // Reveal shows the phrase, so the guard is a gate and not a blank screen.
    await page.locator('#listen-reveal').click();
    await page.waitForFunction(() => {
      const node = document.querySelector('#listen-phrase');
      return node && !node.classList.contains('listen-phrase--hidden') && node.textContent.trim().length > 0;
    });
    const revealedText = (await page.locator('#listen-phrase').innerText()).trim();
    assert.ok(revealedText.length > 0 && revealedText !== beforeText, 'after reveal the phrase is shown');
    assert.deepEqual(errors, [], 'no page errors during the listening reveal');
    console.log('T-04 browser listening reveal: PASS (phrase hidden before reveal, shown after)');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exit(1);
});
