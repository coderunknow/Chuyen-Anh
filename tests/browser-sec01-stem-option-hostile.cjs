// Real-browser hostile-input suite for exam STEM and OPTION text (SEC-01 browser-path coverage, A11.1).
//
// browser-exam-hostile.cjs covers the card, detail metadata and the Markdown body. This suite drives the
// question stem (#exam-current-question-heading) and the option text of a parsed question through the real
// practice view. The archive record's Markdown is replaced with a two-question paper whose stem and first
// option carry hostile payloads. The parser (src/app/exam/answer-keys.js) splits it into questions, and
// exam-view.js renders the stem through escapeHtml.
//
// Checks: no injected element, handler, javascript: URL or image, no dialog, no page error, and the stem
// and option text are shown as text.
//
// Negative control (STEM_OPTION_HOSTILE_NEGATIVE_CONTROL=1): escapeHtml is disabled in the served copy.
// The suite must then fail. A passing run without the control proves nothing unless the control fails.
// Engines: BROWSER_ENGINE=chromium|firefox|webkit (default chromium).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const TARGET_ID = '2022/an-giang/so';
const PAYLOAD_STEM = '<img src=x onerror="window.__pwned=true">';
const PAYLOAD_OPTION = '"><svg onload="window.__pwned=true">';

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

// Replaces the exam-data block with the target record, whose Markdown is a hostile two-question paper.
function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const open = '<script id="exam-data" type="application/json">';
  const close = '</script>';
  const start = html.indexOf(open);
  assert.ok(start >= 0, 'the exam-data block exists in the built page');
  assert.equal(html.indexOf(open, start + 1), -1, 'the exam-data block is unique');
  const bodyStart = start + open.length;
  const bodyEnd = html.indexOf(close, bodyStart);
  const container = JSON.parse(html.slice(bodyStart, bodyEnd));
  // #exam-data is the interned envelope since F-05: the records to mutate live under `records`, and the
  // block is written back in the shape it was read, so the page still exercises the shipped encoder and
  // decoder instead of a hand-made array. A plain array is handled too, because that is what a page
  // cached before interning existed carries.
  const records = Array.isArray(container) ? container : container.records;
  const target = records.find(record => record.id === TARGET_ID);
  assert.ok(target, `the shipped archive contains ${TARGET_ID}`);
  // The archive validator requires at least 5000 characters of Markdown, so the body is kept and
  // only the first question's stem sentence and its option A line are replaced in place. The
  // parser splits the paper exactly as it does for the shipped record, and that question is first.
  const STEM_SENTENCE = 'Amy says the most important skill for a designer is ______________.';
  const stemAt = target.markdown.indexOf(STEM_SENTENCE);
  assert.ok(stemAt >= 0, 'the first question stem of the target record is found');
  // Option A of that question: its own wording is replaced, so the parsed option carries the payload.
  const OPTION_TEXT = 'remaining patient in difficult situation';
  const hostileStem = `${PAYLOAD_STEM} Choose the best word.`;
  let markdown = target.markdown.slice(0, stemAt) + hostileStem + target.markdown.slice(stemAt + STEM_SENTENCE.length);
  const optAt = markdown.indexOf(OPTION_TEXT, stemAt);
  assert.ok(optAt >= 0, 'the option A wording of the first question is found after its stem');
  assert.equal(markdown.indexOf(OPTION_TEXT, optAt + 1), -1, 'the option wording occurs once in the target record');
  markdown = markdown.slice(0, optAt) + PAYLOAD_OPTION + markdown.slice(optAt + OPTION_TEXT.length);
  target.markdown = markdown;
  const serialized = JSON.stringify(container).replace(/</g, '\\u003c');
  html = html.slice(0, bodyStart) + '\n' + serialized + '\n' + html.slice(bodyEnd);
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml is found once for the negative control');
    html = html.replace(head, head + "\n  return String(value ?? '');");
  }
  return html;
}

async function assertInert(page, label) {
  const report = await page.evaluate(() => {
    const scope = document.getElementById('app') || document.body;
    const bad = [...scope.querySelectorAll('*')].filter(el =>
      /^(script|iframe|object|embed)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value.trim())));
    return {
      pwned: window.__pwned === true,
      badElements: bad.map(el => el.tagName.toLowerCase()),
      injectedImages: scope.querySelectorAll('img[src="x"]').length,
      injectedSvg: scope.querySelectorAll('svg[onload]').length,
    };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
  assert.equal(report.injectedImages, 0, `${label}: injected image`);
  assert.equal(report.injectedSvg, 0, `${label}: injected svg`);
}

async function main() {
  const negativeControl = process.env.STEM_OPTION_HOSTILE_NEGATIVE_CONTROL === '1';
  const html = Buffer.from(servedHtml({ negativeControl }), 'utf8');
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

    await page.locator('[data-view="exams"]').click();
    await page.locator('#exam-search').fill('an giang');
    await page.waitForSelector(`[data-exam-open="${TARGET_ID}"]`, { state: 'visible', timeout: 15_000 });
    await page.locator(`[data-exam-open="${TARGET_ID}"]`).first().click();
    await page.waitForSelector('#exam-practice-start', { timeout: 15_000 });
    await page.locator('#exam-practice-start').click();

    // Open the first question from the navigator (the session starts on the overview).
    await page.waitForSelector('.exam-question-nav', { timeout: 15_000 });
    await page.locator('.exam-question-nav[data-question-index="0"]').click();
    // Its stem heading must show the payload as text. The inertness check runs first and after a
    // short settle, so an injected element's onerror handler has time to fire (negative control).
    await page.waitForSelector('#exam-current-question-heading', { timeout: 15_000 });
    await page.waitForTimeout(750);
    await assertInert(page, 'exam practice stem');
    await page.waitForFunction(
      payload => (document.getElementById('exam-current-question-heading')?.innerText || '').includes(payload),
      PAYLOAD_STEM,
      { timeout: 15_000 },
    );
    const stemText = await page.locator('#exam-current-question-heading').innerText();
    assert.ok(stemText.includes(PAYLOAD_STEM), `the hostile stem is shown as text: ${stemText.slice(0, 80)}`);

    // The option text is shown as text too (the option is in the same practice section).
    const sectionText = await page.locator('.exam-practice-question').first().innerText();
    assert.ok(sectionText.includes('<svg onload'), 'the hostile option text is shown as text in the practice section');
    await assertInert(page, 'exam practice option');

    assert.deepEqual(dialogs, [], 'no dialog opened from exam stem or option text');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escaping disabled, this run must fail)' : ''}: ${engineName} — hostile exam stem and option text: no element, handler, javascript: URL, dialog or page error.`);
    await context.close();
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
