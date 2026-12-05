// Real-browser hostile-input suite for the learner-typed ambiguity panel (SEC-01, register sink 11).
//
// The panel quotes the learner's own typed text (`escapeHtml(given)` in main.js). It appears when a
// typed answer equals the meaning of a different word that is still in the study deck. To drive it
// deterministically this suite:
//   * builds the served copy in memory from index.html; the shipped data on disk is not changed;
//   * takes two single-sense B1/B2 headwords: T (its meaning becomes PLAIN_MEANING) and B (its meaning
//     becomes HOSTILE). The default study level selection includes B1/B2 only;
//   * archives every other word in the served copy only. The study deck excludes archived words, and
//     the ambiguity check compares against the deck, so B must stay in it;
//   * seeds T as a due review word and B as mastered and not due. The explicit due session
//     ("priority") then plans T alone, using the configured exercise types, and only fill_vi is enabled;
//   * pins Math.random to 0 in the page, so the order is fixed.
// Typing HOSTILE for T is then ambiguous: it equals B's meaning and is not T's own answer.
//
// Checked: the typed text is shown as text, no element or handler is created, the learner can still
// decide (answer as wrong), no dialog opens and no page error is raised.
//
// Negative control (SEC01_AMBIG_NEGATIVE_CONTROL=1): escapeHtml is switched off in the served copy;
// the suite must fail with "a payload executed". Like the learn-flow control, this disables the
// escaper for the whole page, so it shows the suite detects unescaped output, not one sink alone.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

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
      /^(script|iframe|object|embed)$/i.test(el.tagName)
      || [...el.attributes].some(attr => /^on/i.test(attr.name) || /^javascript:/i.test(attr.value)));
    return { pwned: window.__pwned === true, badElements: bad.map(el => el.tagName.toLowerCase()), imagesWithSourceX: scope.querySelectorAll('img[src="x"]').length };
  });
  assert.equal(report.pwned, false, `${label}: a payload executed`);
  assert.deepEqual(report.badElements, [], `${label}: injected elements`);
  assert.equal(report.imagesWithSourceX, 0, `${label}: injected image`);
}

// Returns the served page and the seeded target. Pure string work on the built page.
function servedHtml({ negativeControl }) {
  let html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
  const tag = /(<script id="vocabulary-data" type="application\/json">)([\s\S]*?)(<\/script>)/;
  const match = html.match(tag);
  assert.ok(match, 'the vocabulary-data block exists in the built page');
  const rows = JSON.parse(match[2]);
  const studied = rows.filter(row => !row.familyHead && (!Array.isArray(row.senses) || row.senses.length <= 1)
    && typeof row.meaning === 'string' && row.meaning.trim()
    && ['B1', 'B2'].includes(row.senses?.[0]?.cefr));
  assert.ok(studied.length >= 2, 'two single-sense B1/B2 headwords exist');
  const [T, B] = studied;
  assert.ok(!rows.some(row => row !== T && row.meaning === PLAIN_MEANING), 'the plain meaning is unique');
  T.meaning = PLAIN_MEANING;
  B.meaning = HOSTILE;
  for (const row of rows) {
    if (row !== T && row !== B) row.tags = [...(Array.isArray(row.tags) ? row.tags : []), ARCHIVED_TAG];
  }
  html = html.replace(tag, (_all, open, _body, close) => open + JSON.stringify(rows) + close);
  if (negativeControl) {
    const head = 'export function escapeHtml(value) {';
    assert.equal(html.split(head).length - 1, 1, 'escapeHtml found exactly once for the negative control');
    html = html.replace(head, head + '\n  return String(value ?? \'\');');
  }
  return { html, target: { id: T.id, word: T.word, bId: B.id } };
}

async function main() {
  const negativeControl = process.env.SEC01_AMBIG_NEGATIVE_CONTROL === '1';
  const { html, target } = servedHtml({ negativeControl });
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
    await page.addInitScript((seed) => {
      window.__pwned = false;
      Math.random = () => 0;
      // Every exercise type is set explicitly: the stored map is merged with the defaults.
      const exercises = { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: true, fill_en: false, cloze: false, match: false, flashcard: false };
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({ exercises, size: 10 }));
      const now = Date.now();
      const progress = {};
      progress[seed.bId] = { id: seed.bId, state: 'mastered', correctCount: 6, wrongCount: 0, streak: 5, lastReviewed: now - 864e5, nextReview: now + 864e6, interval: 60, ease: 2.5, difficulty: 0 };
      progress[seed.id] = { id: seed.id, state: 'review', correctCount: 4, wrongCount: 0, streak: 3, lastReviewed: now - 864e5, nextReview: now - 1000, interval: 3, ease: 2.5, difficulty: 0 };
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
    }, target);
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.locator('[data-session="priority"]').first().click();

    // The due session holds T alone; its exercise is the typed Vietnamese card (prompt: the English word).
    await page.waitForSelector('#spelling-input[data-input="vi"]', { timeout: 15_000 });
    const cardText = await page.locator('#content').innerText();
    assert.ok(cardText.includes(target.word), `the typed card is for the target word ${target.word}`);

    await page.locator('#spelling-input').fill(HOSTILE);
    await page.locator('#submit-answer').click();
    await page.waitForSelector('#ambiguous-correct', { timeout: 10_000 });
    await assertInert(page, 'ambiguity panel, learner-typed hostile text');
    const panel = await page.locator('.feedback.ambiguous').innerText();
    assert.ok(panel.includes('<img src=x'), `the panel quotes the typed text as text: ${panel.slice(0, 120)}`);
    assert.equal(await page.locator('.feedback.ambiguous img').count(), 0, 'no image element is created in the panel');

    // The learner still decides: the panel's choice is taken and the page stays inert.
    await page.locator('#ambiguous-wrong').click();
    await page.waitForSelector('#feedback-area .feedback', { timeout: 10_000 });
    await assertInert(page, 'after the learner self-assesses');

    assert.deepEqual(dialogs, [], 'no dialog opened from learner content');
    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS${negativeControl ? ' (negative control: escapeHtml disabled, this run must fail)' : ''}: ${engineName} — learner-typed ambiguity panel with hostile text (word ${target.word}): no element, handler, dialog or page error.`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
