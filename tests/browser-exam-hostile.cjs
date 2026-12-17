// Real-browser hostile-input suite for the exam sinks (SEC-01 runtime coverage).
//
// Covers the exam archive shell (province select), the exam card list, the exam detail page,
// the exam Markdown renderer, and the learner-typed exam practice response. The archive is shipped data, but its text fields are
// data-derived and reach innerHTML, so this suite treats them as untrusted text.
//
// Method: the served copy is rebuilt with one record's text fields (unitLabel, quality,
// answers, note) and its Markdown body replaced by hostile payloads. The page then renders
// that record through the real code path. The checks are the same as the vocabulary suite:
// no injected element, no handler, no javascript: URL, no dialog, no page error, and the
// payload is shown as text.
//
// The page ships two exam blocks: #exam-data (the whole archive) and #exam-catalogue (the
// same records minus markdown and answerKey). The list and the province select read the
// catalogue; only an opened paper reads the archive. A payload planted in #exam-data alone
// therefore never reaches the card or the select, and the assertions below would pass
// without testing anything - which is exactly what happened when the catalogue was added
// and firefox/webkit shard 5 went red on 'the hostile unit label is shown as text'
// (run 48246036816). Both blocks are mutated here, in step, so the served page stays a
// valid build and the payload reaches the surface each check names.
//
// Negative control (EXAM_HOSTILE_NEGATIVE_CONTROL=1): escapeHtml is disabled in the served
// copy. The suite must then fail with 'a payload executed'. A passing run without the
// control proves nothing unless the control fails.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

const TARGET_ID = '2022/an-giang/so';
const PAYLOAD_TEXT = '<img src=x onerror="window.__pwned=true">';
const PAYLOAD_LINK = '[click](javascript:window.__pwned=true)';
const PAYLOAD_ATTR = '"><svg onload="window.__pwned=true">';

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

// The catalogue block is the archive minus markdown and answerKey. It is rebuilt from the
// document the page actually ships, exactly like the archive block above, so a change to the
// build's catalogue derivation fails here instead of silently serving a page where the card
// payload never lands.
function rewriteCatalogue(html, mutate) {
  const open = '<script id="exam-catalogue" type="application/json">';
  const start = html.indexOf(open);
  assert.ok(start >= 0, 'the exam-catalogue block exists in the built page');
  assert.equal(html.indexOf(open, start + 1), -1, 'the exam-catalogue block is unique');
  const bodyStart = start + open.length;
  const bodyEnd = html.indexOf('</script>', bodyStart);
  const catalogue = JSON.parse(html.slice(bodyStart, bodyEnd));
  const serialized = JSON.stringify(mutate(catalogue)).replace(/</g, '\\u003c');
  return html.slice(0, bodyStart) + '\n' + serialized + '\n' + html.slice(bodyEnd);
}

// Rebuilds the exam-data block with the hostile record. Replacing the whole block (not one
// byte range) keeps the test independent of the build's serialization.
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
  target.unitLabel = `${PAYLOAD_TEXT} ${PAYLOAD_LINK}`;
  // The province select in the archive shell is built from every record's province, read from
  // the catalogue block. A second record carries the attribute-breakout payload there, so the
  // select option is tested.
  const provinceRecord = records.find(record => record.id === '2025/bac-giang/so');
  assert.ok(provinceRecord, 'the shipped archive contains 2025/bac-giang/so');
  provinceRecord.province = PAYLOAD_ATTR;
  target.quality = PAYLOAD_TEXT;
  target.answers = `${PAYLOAD_ATTR} ${PAYLOAD_TEXT}`;
  target.note = `${PAYLOAD_LINK} ${PAYLOAD_TEXT}`;
  target.markdown = `${target.markdown}\n\n${PAYLOAD_TEXT}\n\n<img src=x onerror="window.__pwned=true">\n\n${PAYLOAD_LINK}\n`;
  // Serialize like the build does: '<' escaped so the payload cannot close the script element.
  const serialized = JSON.stringify(container).replace(/</g, '\\u003c');
  html = html.slice(0, bodyStart) + '\n' + serialized + '\n' + html.slice(bodyEnd);
  // The same fields on the catalogue record, so the card and the province select - which read
  // that block - carry the payload the assertions look for. markdown/answerKey are not in the
  // catalogue, which is what keeps this a faithful build rather than a hand-made page.
  html = rewriteCatalogue(html, catalogue => {
    const listed = catalogue.find(record => record.id === TARGET_ID);
    assert.ok(listed, `the shipped catalogue contains ${TARGET_ID}`);
    listed.unitLabel = `${PAYLOAD_TEXT} ${PAYLOAD_LINK}`;
    const listedProvince = catalogue.find(record => record.id === '2025/bac-giang/so');
    assert.ok(listedProvince, 'the shipped catalogue contains 2025/bac-giang/so');
    listedProvince.province = PAYLOAD_ATTR;
    listed.quality = PAYLOAD_TEXT;
    listed.answers = `${PAYLOAD_ATTR} ${PAYLOAD_TEXT}`;
    listed.note = `${PAYLOAD_LINK} ${PAYLOAD_TEXT}`;
    return catalogue;
  });
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml is found once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  return html;
}

// Checks that hold for every rendered view: nothing the payload wrote is an active element.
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
  const negativeControl = process.env.EXAM_HOSTILE_NEGATIVE_CONTROL === '1';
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

    // Exam card list. The hostile record is the first card whose open button carries its id.
    await page.locator('[data-view="exams"]').click();
    // The list is paged (24 per page). A learner narrows it with the search field; the
    // province and year are unchanged by the payload, so the search still finds the target.
    await page.locator('#exam-search').fill('an giang');
    await page.waitForSelector(`[data-exam-open="${TARGET_ID}"]`, { state: 'visible', timeout: 15_000 });
    await assertInert(page, 'exam card list');
    const cardText = await page.locator(`[data-exam-open="${TARGET_ID}"]`).first().locator('xpath=ancestor::article[1]').innerText();
    assert.ok(cardText.includes('<img src=x'), `the hostile unit label is shown as text: ${cardText.slice(0, 80)}`);

    // Exam detail: Markdown body and metadata.
    await page.locator(`[data-exam-open="${TARGET_ID}"]`).first().click();
    await page.waitForSelector('.exam-detail, [data-exam-detail], article.exam-detail', { timeout: 15_000 }).catch(() => {});
    await page.waitForFunction(() => document.body.innerText.includes('<img src=x'), null, { timeout: 15_000 });
    await assertInert(page, 'exam detail');
    const detailText = await page.locator('body').innerText();
    assert.ok(detailText.includes('<img src=x'), 'the hostile Markdown is shown as text in the detail view');
    assert.ok(detailText.includes('javascript:window.__pwned=true') || detailText.includes('click'), 'the hostile link text is shown as text');

    // Learner-typed practice response (the textarea is the only learner input on this page).
    await page.locator('#exam-practice-start').click();
    // Only some questions take a typed answer (the rest are choices). Step through the
    // question navigator until one shows the textarea.
    await page.waitForSelector('.exam-question-nav', { timeout: 15_000 });
    const navCount = await page.locator('.exam-question-nav').count();
    let typedFound = false;
    for (let i = 0; i < navCount && !typedFound; i += 1) {
      await page.locator(`.exam-question-nav[data-question-index="${i}"]`).click();
      typedFound = (await page.locator('#exam-practice-response').count()) > 0;
    }
    assert.ok(typedFound, 'the archive record has at least one question with a typed answer');
    await page.waitForSelector('#exam-practice-response', { timeout: 15_000 });
    await page.locator('#exam-practice-response').fill(`${PAYLOAD_ATTR} ${PAYLOAD_TEXT}`);
    assert.equal(await page.locator('#exam-practice-response').inputValue(), `${PAYLOAD_ATTR} ${PAYLOAD_TEXT}`,
      'the practice response keeps the typed text');
    await assertInert(page, 'exam practice response');

    // The archive shell's province select (built from the second record's catalogue entry).
    await page.locator('[data-view="exams"]').click();
    await page.waitForSelector('#exam-province', { timeout: 15_000 });
    await assertInert(page, 'exam archive shell (province select)');

    assert.deepEqual(dialogs, [], 'no dialog opened from exam content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escaping disabled, this run must fail)' : ''}: ${engineName} — hostile exam card text, detail metadata and Markdown: no element, handler, javascript: URL, dialog or page error.`);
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
