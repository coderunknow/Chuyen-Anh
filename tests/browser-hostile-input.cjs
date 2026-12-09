// Real-browser hostile-input suite (SEC-01 runtime coverage).
//
// The static register and the helper tests show what each sink *should* do. This suite
// drives the learner-controlled inputs through the live page, in a real DOM, and checks
// what actually happens: no element is created from the input, no handler runs, no
// dialog opens, no page error is raised, and the highlight markup stays intact.
//
// Sinks covered at runtime:
//   * vocabulary search query -> highlightMatch() -> #results innerHTML
//   * phrase search query     -> the phrase list innerHTML
// Exam sinks are covered by tests/browser-exam-hostile.cjs. Neither browser-exams.cjs nor
// browser-learning.cjs asserts inertness for hostile data (checked by grep, not assumed).
// Run after browser-learning.cjs and browser-exams.cjs; uses the same launch rules.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

// Each payload is a real attack shape for an HTML sink. If one is ever interpreted as
// markup, its handler sets window.__pwned (or a dialog opens, or an element appears).
const HOSTILE_QUERIES = [
  { name: 'img onerror', value: '<img src=x onerror="window.__pwned=true">' },
  { name: 'attribute breakout + svg onload', value: '"><svg onload="window.__pwned=true"><' },
  { name: 'javascript URL', value: 'javascript:window.__pwned=true' },
  { name: 'closing tag', value: '</span><b>x</b>' },
  { name: 'control characters', value: 'a\u0000b\u0001c\u0002' },
  { name: 'regex metacharacters', value: '(a|<b>[.*+?^${}()|[\\]\\\\' },
  { name: 'empty after trim', value: '   ' },
];

// Structural checks that hold for every query: nothing the query wrote is an element
// with an event handler or a script/iframe, and the handler flag is still false.
async function assertInert(page, label) {
  const report = await page.evaluate(() => {
    const scope = document.getElementById('app') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter(el =>
      /^(script|iframe|object|embed)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value)));
    return {
      pwned: window.__pwned === true,
      badElements: bad.map(el => el.tagName.toLowerCase()),
      imagesWithSourceX: scope.querySelectorAll('img[src="x"]').length,
    };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
  assert.equal(report.imagesWithSourceX, 0, `${label}: injected image`);
}

// A single-sense, headword row that the vocabulary search shows. Its meaning is the
// data-derived text the search renders through highlightMatch().
const HOSTILE_MEANING = '<img src=x onerror="window.__pwned=true"> & "quote"';

// The page does not embed data/vocabulary.json verbatim: the build emits only the fields the
// runtime reads and the loader restores the rest (see scripts/build_app.py). So this test patches
// the document the page actually ships, addressed by id, with the losslessness checks in
// tests/helpers/page_data_block.cjs. That helper is unit-tested by the Node gate.
const { readDataBlock, rewriteRecord } = require(path.join(__dirname, 'helpers/page_data_block.cjs'));

function readPage() {
  return { html: fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8') };
}

function pickRecord(rows) {
  const row = rows.find(entry => !entry.familyHead && (!Array.isArray(entry.senses) || entry.senses.length <= 1)
    && typeof entry.word === 'string' && /^[A-Za-z]{5,}$/.test(entry.word) && typeof entry.meaning === 'string');
  assert.ok(row, 'a single-sense headword exists in the embedded data');
  return row;
}

// Serves index.html with one record's meaning replaced by the hostile text. The record is addressed
// by id inside the parsed document, so the substitution cannot hit another row; rewriteRecord fails
// unless the hostile text ends up in exactly one record and the rest of the page is untouched.
function servedHtml(record, { negativeControl }) {
  const { html } = readPage();
  let text = rewriteRecord(html, entry => entry.id === record.id,
    entry => { entry.meaning = HOSTILE_MEANING; }, { label: 'browser-hostile-input' }).html;
  assert.equal(text.split('__pwned').length - 1, 1, 'the hostile text landed in exactly one record');
  if (negativeControl) {
    // Negative control: switch the escaper off inside highlightMatch, the sink under test.
    const head = 'export function highlightMatch(text, query) {';
    assert.equal(text.split(head).length - 1, 1, 'highlightMatch found for the negative control');
    text = text.replace(head, head + '\n  return String(text ?? \'\');');
  }
  return text;
}

async function main() {
  const negativeControl = process.env.HOSTILE_NEGATIVE_CONTROL === '1';
  const record = pickRecord(readDataBlock(readPage().html, 'browser-hostile-input').rows);
  const html = Buffer.from(servedHtml(record, { negativeControl }), 'utf8');
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser, engineName = 'chromium';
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
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    // Vocabulary search. The hostile record is shown first (it is the only row whose
    // headword matches its own prefix), so the payload really goes through the sink.
    await page.locator('[data-view="search"]').click();
    await page.waitForSelector('#search-field');
    await page.locator('#search-field').fill(record.word);
    await page.waitForSelector('#results .vocab-meaning', { timeout: 10_000 });
    await assertInert(page, 'search, hostile shipped meaning');
    const rendered = await page.locator('#results .vocab-meaning').first().innerText();
    assert.ok(rendered.includes('<img src=x'), `the hostile text is shown as text, not hidden: ${rendered.slice(0, 60)}`);
    for (const query of HOSTILE_QUERIES) {
      await page.locator('#search-field').fill(query.value);
      // fill() dispatches input and the search handler re-renders synchronously, so the DOM
      // already reflects this query when fill() resolves. No sleep is needed. The
      // assertions below are the security check and are unchanged.
      await assertInert(page, `search, ${query.name}`);
      // Round-trip of the typed text. Firefox does not keep NUL and other C0 control
      // characters in an <input> value (run 47309657406: 'the field keeps the typed text'
      // failed only for 'control characters', while its inertness check passed). That is a
      // property of the input element, not of escaping, so the round-trip is required only
      // for printable queries. Inertness above still runs for every query, including this one.
      if (!/[\u0000-\u001f]/.test(query.value)) {
        assert.equal(await page.locator('#search-field').inputValue(), query.value, `search, ${query.name}: the field keeps the typed text`);
      }
    }
    // Highlight still works on real matches (regression for the highlightMatch sentinel fix).
    await page.locator('#search-field').fill('advers');
    await page.waitForSelector('#results mark', { timeout: 10_000 });
    const marks = await page.locator('#results mark').allInnerTexts();
    assert.ok(marks.length > 0, 'a real match is highlighted');
    assert.ok(marks.every(text => /^advers$/i.test(text)), `only the matched text is wrapped: ${JSON.stringify(marks.slice(0, 3))}`);
    await assertInert(page, 'search, real match');

    // Phrase search.
    await page.locator('[data-view="phrases"]').click();
    await page.waitForSelector('#phrase-field');
    for (const query of HOSTILE_QUERIES) {
      await page.locator('#phrase-field').fill(query.value);
      await assertInert(page, `phrases, ${query.name}`);
    }

    assert.deepEqual(dialogs, [], 'no dialog opened from any input');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escaping disabled, this run must fail)' : ''}: ${engineName} — hostile shipped meaning and ${HOSTILE_QUERIES.length} hostile queries in vocabulary and phrase search: no element, handler, dialog or page error; highlight intact.`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
