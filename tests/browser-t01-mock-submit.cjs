// T-01 (PR #121, review thread on mock-screen.js:250): a mock paper must persist its graded attempt.
// Before the fix, mockPracticeRecord omitted contentSha256, createExamResultRecord threw on submit,
// and no attempt was stored. This drives the real screen: assemble, start, answer, submit, then read
// the store the app writes. It fails on the pre-fix build (no `mock:` attempt in the store).
// Run: node tests/browser-t01-mock-submit.cjs  (BROWSER_EXECUTABLE selects the browser; see
// tests/browser-t05-xp-roundtrip.cjs for the launch rules).
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const ROOT = path.join(__dirname, '..');
const RESULTS_KEY = 'chuyen-anh.exam-results.v1';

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
    await page.locator('#mock-compose').click();
    await page.locator('#exam-practice-start').waitFor({ timeout: 60000 });
    await page.locator('#exam-practice-start').click();
    await page.locator('#exam-current-question-heading').waitFor();
    // Answer the first item that offers choices; a mock with only open items is not this test's subject.
    const choice = page.locator('[data-practice-choice]').first();
    if (await choice.count()) await choice.click();
    else await page.locator('#exam-practice-response').fill('a').catch(() => {});
    await page.locator('#exam-submit').click();
    await page.locator('#exam-submission-summary').waitFor({ timeout: 60000 });

    const stored = await page.evaluate(key => localStorage.getItem(key), RESULTS_KEY);
    assert.ok(stored, 'the exam-results store was written after the mock submit');
    const parsed = JSON.parse(stored);
    // An attempt is stored under its paper key and exam id; both carry the mock: prefix.
    const mockAttempts = (parsed.attempts || []).filter(attempt => String(attempt.examId || '').startsWith('mock:') && String(attempt.paperKey || '').startsWith('mock:'));
    assert.ok(mockAttempts.length >= 1, 'a graded attempt for the mock (id mock:…) was persisted');
    assert.deepEqual(errors, [], 'no page errors during the mock submit');
    console.log('T-01 browser mock submit: PASS (attempt persisted under a mock: id)');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error && error.stack || error);
  process.exit(1);
});
