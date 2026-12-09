// Real-browser hostile-input suite for the match-round feedback (SEC-01, register sink 13).
//
// renderMatchFeedback (src/app/app/main.js) builds one row per pair from `vocab.word` and `vocab.meaning`
// through escapeHtml, and the match board tiles use the same values. The shipped data is the only source,
// so this suite makes one word hostile in the served copy only (the shipped data and index.html on disk
// are unchanged), with the same deterministic setup as the ambiguity suite:
//   * takes four single-sense B2 headwords (a board holds MATCH_PAIRS_PER_BOARD = 4 pairs). The first
//     one, B, has a HOSTILE meaning; the others keep their shipped meanings. B2 is used because the default
//     CEFR selection is B2 and C1, and a B1 word is outside the default scope (it was not in the deck);
//   * archives every other word in the served copy, so the deck is exactly these four;
//   * seeds all four as due, enables the match exercise only, pins Math.random to 0;
//   * starts the explicit due session, pairs every tile correctly, and reads the feedback.
// Checked: the pair rows and tiles show the payload as text, no element or handler is created from it,
// no dialog opens and no page error is raised.
//
// Negative control (SEC01_MATCH_NEGATIVE_CONTROL=1): escapeHtml is switched off in the served copy; the
// suite must fail with "a payload executed". Like the other SEC-01 controls, this disables the escaper for
// the whole page, so it shows the suite detects unescaped output on this path, not one sink alone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');
const { pathToFileURL } = require('node:url');

const ARCHIVED_TAG = 'curation:archived';
const PLAIN_MEANING = 'nghĩa kiểm thử';
const HOSTILE = '<img src=x onerror="window.__pwned=true"> & "q"';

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

async function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="vocabulary-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const match = html.match(tag);
  assert.ok(match, 'the vocabulary-data block exists in the built page');
  const rows = JSON.parse(match[2]);
  const studied = rows.filter(row => !row.familyHead && (!Array.isArray(row.senses) || row.senses.length <= 1)
    && typeof row.meaning === 'string' && row.meaning.trim()
    && row.senses?.[0]?.cefr === 'B2');
  assert.ok(studied.length >= 4, 'single-sense B2 headwords exist');
  // The board is the first hostile-word candidate plus three more that the real board predicate accepts
  // together (distinct words and distinct masked meanings). The planner counts only such boards.
  const { isUnambiguousMatchGroup } = await import(pathToFileURL(path.join(__dirname, '../src/app/domain/grading.js')).href);
  const [B, ...candidates] = studied;
  B.meaning = HOSTILE;
  const board = [B];
  for (const candidate of candidates) {
    if (board.length === 4) break;
    if (isUnambiguousMatchGroup([...board, candidate].map(row => ({ word: row.word, meaning: row.meaning })))) board.push(candidate);
  }
  assert.equal(board.length, 4, 'four match-compatible single-sense B2 headwords exist');
  const boardIds = new Set(board.map(row => row.id));
  for (const row of rows) {
    if (!boardIds.has(row.id)) row.tags = [...(Array.isArray(row.tags) ? row.tags : []), ARCHIVED_TAG];
  }
  html = html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(rows) + close);
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml found exactly once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  return { html, boardIds: board.map(row => row.id) };
}

async function main() {
  const negativeControl = process.env.SEC01_MATCH_NEGATIVE_CONTROL === '1';
  const { html, boardIds } = await servedHtml({ negativeControl });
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
    await page.addInitScript((ids) => {
      window.__pwned = false;
      Math.random = () => 0;
      const exercises = { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false };
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({ exercises, size: 10 }));
      const now = Date.now();
      const progress = {};
      for (const id of ids) progress[id] = { id, state: 'review', correctCount: 4, wrongCount: 0, streak: 3, lastReviewed: now - 864e5, nextReview: now - 1000, interval: 3, ease: 2.5, difficulty: 0 };
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
    }, boardIds);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.locator('[data-session="priority"]').first().click();

    // The match board: pair each word tile with its meaning tile, correctly, by id.
    await page.waitForSelector('[data-match-word]', { timeout: 15_000 });
    await assertInert(page, 'match board tiles, hostile meaning');
    const wordIds = await page.locator('[data-match-word]').evaluateAll(nodes => nodes.map(node => node.dataset.matchWord));
    assert.deepEqual([...wordIds].sort(), boardIds.map(String).sort(), 'the board holds exactly the four seeded words');
    for (const id of wordIds) {
      await page.locator(`[data-match-word="${id}"]`).click();
      await page.locator(`[data-match-meaning="${id}"]`).click();
    }

    await page.waitForSelector('.match-result', { timeout: 10_000 });
    await assertInert(page, 'match feedback, hostile meaning');
    const feedback = await page.locator('.match-result').innerText();
    assert.ok(feedback.includes('<img src=x'), `the feedback quotes the hostile meaning as text: ${feedback.slice(0, 160)}`);
    assert.equal(await page.locator('.match-result img').count(), 0, 'no image element is created in the feedback');

    assert.deepEqual(dialogs, [], 'no dialog opened from vocabulary content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escapeHtml disabled, this run must fail)' : ''}: ${engineName} — match board and feedback with a hostile meaning (${wordIds.length} pairs)`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
