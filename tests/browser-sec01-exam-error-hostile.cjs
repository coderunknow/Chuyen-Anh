// Real-browser hostile-input suite for the exam-archive load error (SEC-01, register sink 26).
//
// renderExams (src/app/exam/exam-view.js) shows `error.message` inside the warning panel through
// escapeHtml. The archive loader (src/app/exam/archive.js, loadExamArchive) builds some of its error
// messages from `record.id` (answer-key and source-metadata errors). The invariant that keeps that safe
// is code-level: each record's id must match /^20\d{2}\/[a-z0-9-]+\/[a-z0-9-]+$/ before any message
// interpolates it, so a hostile id is rejected with a fixed message that does not contain the id.
//
// This suite serves a copy in which the last paper's id contains HTML and its answer-key schema is
// invalid, then opens the exams view. Checked: the warning shows the loader's fixed message, the page is
// inert, no dialog opens and no page error is raised. The shipped data on disk is not changed.
//
// Negative control (SEC01_EXAM_ERROR_NEGATIVE_CONTROL=1): the served copy removes the id check and disables
// escapeHtml. The hostile id then reaches the answer-key error message, which is rendered unescaped, and
// the suite must fail with "a payload executed". This disables the id guard and the escaper together, so
// it shows the suite detects an unguarded, unescaped path, not that either control is sufficient alone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const HOSTILE_ID = '2026/<img src=x onerror="window.__pwned=true">/so';
const FIXED_REJECTION = 'Một bản chép trong kho đề thiếu metadata hoặc nội dung cần thiết.';
const ID_CHECK = '!/^20\\d{2}\\/[a-z0-9-]+\\/[a-z0-9-]+$/.test(record.id)';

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

function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="exam-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const match = html.match(tag);
  assert.ok(match, 'the exam-data block exists in the built page');
  const container = JSON.parse(match[2]);
  // F-05: #exam-data is `{ schema, strings, records }`. The corruption is applied to the records and
  // the envelope is written back intact, so this suite still attacks the block the build really ships.
  const records = Array.isArray(container) ? container : container.records;
  assert.equal(records.length, 106, 'the archive holds 106 papers');
  const last = records[records.length - 1];
  last.id = HOSTILE_ID;
  // Only the answer-key check (which interpolates the id) can fail after the id guard is removed.
  last.answerKeySchemaVersion = 2;
  html = html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(container) + close);
  // The exam tab parses #exam-catalogue, not #exam-data; the archive is read only when a paper is
  // opened. Corrupting the archive alone therefore left the list loading fine and this suite timed
  // out waiting for the error panel (run 48253494568, chromium/firefox/webkit shard 5). The same
  // hostile id goes into the block the list actually reads, and the archive keeps it too so the
  // served page stays consistent with itself.
  const catalogueTag = /(<script id="exam-catalogue" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const catalogueMatch = html.match(catalogueTag);
  assert.ok(catalogueMatch, 'the exam-catalogue block exists in the built page');
  const catalogue = JSON.parse(catalogueMatch[2]);
  assert.equal(catalogue.length, 106, 'the catalogue holds the same 106 papers');
  const lastListed = catalogue[catalogue.length - 1];
  lastListed.id = HOSTILE_ID;
  lastListed.answerKeySchemaVersion = 2;
  html = html.replace(catalogueTag, (_all, open, _body, close) => open + JSON.stringify(catalogue) + close);
  assert.equal(html.split(ID_CHECK).length - 1, 1, 'the record id check appears exactly once');
  if (negativeControl) {
    html = html.replace(ID_CHECK, 'false');
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml found exactly once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  return html;
}

async function main() {
  const negativeControl = process.env.SEC01_EXAM_ERROR_NEGATIVE_CONTROL === '1';
  const body = Buffer.from(servedHtml({ negativeControl }), 'utf8');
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
    await page.addInitScript(() => { window.__pwned = false; });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="exams"]', { timeout: 30_000 });
    await page.locator('[data-view="exams"]').first().click();
    await page.waitForSelector('.exam-warning[role="alert"]', { timeout: 15_000 });

    await assertInert(page, 'exam archive load error, hostile paper id');
    const warning = await page.locator('.exam-warning[role="alert"]').innerText();
    if (!negativeControl) {
      assert.ok(warning.includes(FIXED_REJECTION), `the loader rejects the hostile id with its fixed message: ${warning.slice(0, 160)}`);
      assert.ok(!warning.includes('<img'), 'the hostile id is not quoted in the warning');
    }
    assert.equal(await page.locator('.exam-warning img').count(), 0, 'no image element is created in the warning');

    assert.deepEqual(dialogs, [], 'no dialog opened from archive content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: id guard removed and escapeHtml disabled, this run must fail)' : ''}: ${engineName} — exam archive load error with a hostile paper id`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
