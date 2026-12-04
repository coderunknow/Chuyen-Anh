// Real-browser hostile-input suite for the learn flow (SEC-01, register sinks 7, 10, 12 and 24).
//
// The learn flow chooses its question mode from the enabled exercises and from data, and new
// words are only ever shown as multiple choice. To make the run deterministic this suite:
//   * seeds the study configuration so that only the multiple-choice exercise is enabled;
//   * pins Math.random to 0 in the page, so the card and distractor order is fixed;
//   * gives every single-sense headword in the served copy a different hostile meaning, so the
//     options are distinct (identical meanings would send the grader to the ambiguity panel).
// The served copy is built in memory from index.html. The shipped data is not modified on disk.
//
// Checked for each sink: the hostile text reaches the real render path, it is displayed as
// text, no element or handler is created, no dialog opens, and no page error is raised.
//
// Negative control (SEC01_LEARN_NEGATIVE_CONTROL=1): escapeHtml is switched off in the served
// copy. The suite must then fail with "a payload executed". It disables the escaper for the
// whole page, so it shows the suite detects unescaped output; it does not isolate one sink.
//
// Sinks NOT covered here (still classified by reading in the register): the learner-typed
// ambiguity panel (sink 11) needs a reviewed word with progress before the typed exercise is
// offered; see docs/phase-a/PHASE_A_REPORT.md.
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

const HOSTILE_MEANING = '<img src=x onerror="window.__pwned=true"> & "q"';

// Structural inertness, identical in meaning to browser-hostile-input.cjs.
async function assertInert(page, label) {
  const report = await page.evaluate(() => {
    const scope = document.getElementById('app') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter(el =>
      /^(script|iframe|object|embed)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value)));
    return { pwned: window.__pwned === true, badElements: bad.map(el => el.tagName.toLowerCase()), imagesWithSourceX: scope.querySelectorAll('img[src="x"]').length };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
  assert.equal(report.imagesWithSourceX, 0, `${label}: injected image`);
}

// Returns the served page. Every single-sense headword's meaning is replaced, by the same
// serialized JSON path the app parses, with a distinct hostile string.
function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="vocabulary-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const match = html.match(tag);
  assert.ok(match, 'the vocabulary-data block exists in the built page');
  const rows = JSON.parse(match[2]);
  let index = 0;
  let replaced = 0;
  for (const row of rows) {
    if (!row.familyHead && (!Array.isArray(row.senses) || row.senses.length <= 1) && typeof row.meaning === 'string') {
      row.meaning = `${HOSTILE_MEANING} #${index}`;
      index += 1;
      replaced += 1;
    }
  }
  assert.ok(replaced > 100, `enough single-sense rows were made hostile (${replaced})`);
  html = html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(rows) + close);
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml found exactly once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  return html;
}

async function main() {
  const negativeControl = process.env.SEC01_LEARN_NEGATIVE_CONTROL === '1';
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
    await page.addInitScript(() => {
      window.__pwned = false;
      // Fixed card and distractor order: every random draw returns 0.
      Math.random = () => 0;
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({ exercises: { mc_en_vi: true }, size: 10 }));
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.locator('[data-session="quick10"]').first().click();
    // New words open on an introduction screen; its start button is optional.
    await page.waitForSelector('#start-quiz, [data-option]', { timeout: 15_000 });
    // Register site 7: the introduction card quotes the shipped meaning. Check it before starting.
    if (await page.locator('#start-quiz').count()) {
      await assertInert(page, 'learn introduction, hostile shipped meaning');
      const intro = await page.locator('#content').innerText();
      assert.ok(intro.includes('<img src=x'), `the introduction shows the hostile meaning as text: ${intro.slice(0, 120)}`);
      await page.locator('#start-quiz').click();
    }
    await page.waitForSelector('[data-option]', { timeout: 15_000 });

    // Sink 10: the multiple-choice option labels come from shipped meanings.
    await assertInert(page, 'learn options, hostile shipped meaning');
    const optionTexts = await page.locator('[data-option]').allInnerTexts();
    assert.ok(optionTexts.some(text => text.includes('<img src=x')),
      `the hostile meaning is shown as text in an option: ${JSON.stringify(optionTexts.map(t => t.slice(0, 40)))}`);
    assert.equal(await page.locator('[data-option] img').count(), 0, 'no image element is created inside an option');

    // Sink 12: answering shows the feedback, which quotes the answer text. Answer the first option.
    await page.locator('[data-option]').first().click();
    await page.waitForSelector('#feedback-area .feedback', { timeout: 10_000 });
    await assertInert(page, 'learn feedback, hostile shipped answer');
    const feedback = await page.locator('#feedback-area').innerText();
    assert.ok(feedback.includes('<img src=x') || feedback.includes('Chính xác'),
      `the feedback is shown and carries either the hostile answer as text or a correct verdict: ${feedback.slice(0, 80)}`);

    // Settings flagged-word list (register site 24): the flagged words are read from the deck,
    // so flag one hostile single-sense word and open Settings.
    await page.evaluate(() => {
      const raw = JSON.parse(document.getElementById('vocabulary-data').textContent);
      const row = raw.find(entry => !entry.familyHead && (!Array.isArray(entry.senses) || entry.senses.length <= 1) && String(entry.meaning).includes('<img'));
      localStorage.setItem('chuyen-anh.flagged.v1', JSON.stringify([row.id]));
    });
    await page.reload();
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.locator('[data-view-link="settings"], [data-view="settings"]').first().click();
    await page.waitForSelector('.flagged-row', { timeout: 15_000 });
    await assertInert(page, 'settings flagged list, hostile shipped meaning');
    const flaggedText = await page.locator('.flagged-row').first().innerText();
    assert.ok(flaggedText.includes('<img src=x'), `the flagged row shows the hostile meaning as text: ${flaggedText.slice(0, 80)}`);
    assert.equal(await page.locator('.flagged-row img').count(), 0, 'no image element is created in the flagged list');

    assert.deepEqual(dialogs, [], 'no dialog opened from learn content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escapeHtml disabled, this run must fail)' : ''}: ${engineName} — learn options, feedback and settings flagged list with hostile shipped meanings: no element, handler, dialog or page error.`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
