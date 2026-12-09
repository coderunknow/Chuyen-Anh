// Real-browser hostile-input suite for the phrase learn view and phrase recall (SEC-01, register sinks 22 and 23).
//
// Sink 22 (phrase first look) and sink 23 (phrase recall question), both in renderPhrasePractice in
// src/app/app/phrase-view.js, interpolate phrase fields through escapeHtml. The search-results sink (register
// id 20) is driven by tests/browser-hostile-input.cjs.
// The shipped phrase bank is data, so this suite makes it hostile in the served copy only:
//   * phrase P004 ("carry out", level B2) gets a payload in its phrase, meaning, usage and pattern fields. The
//     shipped data on disk and index.html are not changed; the page is built in memory. B2 is chosen
//     because the default CEFR selection is B2 and C1; a B1 phrase is outside the default scope and
//     would not appear in search at all;
//   * every other phrase is seeded as practised and always correct in the phrase progress store.
//     selectPhraseSession ranks unseen phrases first (accuracy -1), so the practice session is P004
//     first. The seeding is explicit and does not depend on randomness.
//
// Checked: the payload is shown as text on the search results and in the practice view, no element or
// handler is created, no dialog opens and no page error is raised, on every configured engine.
//
// Negative control (SEC01_PHRASE_NEGATIVE_CONTROL=1): escapeHtml is switched off in the served copy. The
// suite must fail with "a payload executed". Like the other SEC-01 controls, this disables the escaper for
// the whole page, so it shows the suite detects unescaped output on these paths, not one sink alone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const HOSTILE = '<img src=x onerror="window.__pwned=true"> & "q"';
const TARGET_ID = 'P004';
const TARGET_BASE = 'carry out';
const PHRASE_STORAGE_KEY = 'chuyen-anh.phrases.v1';

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

async function assertInert(page, label) {
  const report = await page.evaluate(() => {
    const scope = document.getElementById('app') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter(el =>
      /^(script|iframe|object|embed|img)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value)));
    return { pwned: window.__pwned === true, badElements: bad.map(el => el.tagName.toLowerCase()) };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
}

// Returns the served page and the seeded phrase progress. Pure string work on the built page.
function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="phrase-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const match = html.match(tag);
  assert.ok(match, 'the phrase-data block exists in the built page');
  const rows = JSON.parse(match[2]);
  const target = rows.find(row => row.id === TARGET_ID);
  assert.ok(target, `${TARGET_ID} exists in the shipped bank`);
  assert.equal(rows.filter(row => row.phrase === target.phrase).length, 1, 'the target phrase is unique');
  target.phrase = `${TARGET_BASE} ${HOSTILE}`;
  target.meaning = `từ bỏ ${HOSTILE}`;
  target.usage = HOSTILE;
  target.pattern = HOSTILE;
  html = html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(rows) + close);
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml found exactly once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  const progress = {};
  const now = Date.now();
  for (const row of rows) {
    if (row.id !== TARGET_ID) progress[row.id] = { attempts: 1, correct: 1, wrong: 0, lastPracticed: now - 864e5 };
  }
  return { html, progressJson: JSON.stringify(progress) };
}

async function main() {
  const negativeControl = process.env.SEC01_PHRASE_NEGATIVE_CONTROL === '1';
  const { html, progressJson } = servedHtml({ negativeControl });
  const body = Buffer.from(html, 'utf8');
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(body); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const dialogs = [];
    const pageErrors = [];
    page.on('dialog', async dialog => { dialogs.push(dialog.message()); await dialog.dismiss(); });
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.addInitScript(({ key, value }) => {
      window.__pwned = false;
      localStorage.setItem(key, value);
    }, { key: PHRASE_STORAGE_KEY, value: progressJson });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="phrases"]', { timeout: 30_000 });
    await page.locator('[data-view="phrases"]').first().click();
    await page.waitForSelector('#phrase-field', { timeout: 15_000 });

    // Sink 22: the phrase search results show the payload as text.
    await page.locator('#phrase-field').fill(TARGET_BASE);
    await page.waitForSelector('.vocab-row', { timeout: 10_000 });
    await assertInert(page, 'phrase search results, hostile phrase bank entry');
    const rowText = await page.locator('.vocab-row', { hasText: '<img src=x' }).first().innerText();
    assert.ok(rowText.includes('<img src=x'), `the hostile phrase is quoted as text: ${rowText.slice(0, 120)}`);
    assert.equal(await page.locator('#content img').count(), 0, 'no image element is created in the phrase results');

    // Sink 23: the practice session starts with the target (the only unseen phrase) and shows its payload.
    await page.locator('#phrase-practice-start').click();
    await page.waitForFunction(() => document.querySelector('#content') && /phrase|cụm|Luyện/i.test(document.querySelector('#content').innerText), null, { timeout: 10_000 });
    await assertInert(page, 'phrase practice, hostile phrase bank entry');
    const practiceText = await page.locator('#content').innerText();
    assert.ok(practiceText.includes('<img src=x'), `the practice view quotes the payload as text: ${practiceText.slice(0, 160)}`);
    assert.equal(await page.locator('#content img').count(), 0, 'no image element is created in the practice view');

    assert.deepEqual(dialogs, [], 'no dialog opened from phrase content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escapeHtml disabled, this run must fail)' : ''}: ${engineName} — phrase search (sink 22) and practice (sink 23) with a hostile ${TARGET_ID}`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
