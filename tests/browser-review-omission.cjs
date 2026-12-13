// What a re-practice request became, on the shipped page.
//
// WHY THIS TEST EXISTS. The unit suites pin the pieces: the plan counts the
// words the pool could not serve, the session flow reports the count, the
// summary renders it. None of them prove the learner can GET the report from
// the shipped page, and none of them prove the re-practice session is even
// named: the mode label table had no entry for it, so the live header and the
// summary both fell back to the generic "Phiên học" while the session itself
// was perfectly real.
//
// WHAT IT DOES. It seeds TWO words as due words, one whose only level is B2
// and one whose only level is C1, so the "Due" session asks exactly those two
// and nothing else. It answers BOTH wrongly, so the summary names both. It
// then changes the level filter to B2 only FROM A SECOND TAB - the same way a
// learner who has the app open in two windows would - which takes the C1 word
// out of the pool while the summary is still on screen. Clicking "Practise
// these words again" therefore asks for two words and can serve one.
//
// WHAT IT ASSERTS.
//   * the re-practice request reports the word it could not serve;
//   * the session that starts holds the word it could serve, and only that;
//   * the re-practice session is named, not the generic fallback;
//   * the page raises no error along the way.
//
// Optional dependency, like the other browser suites: no production or CI
// dependency is added.
//   npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0
//   node tests/browser-review-omission.cjs
// Alternatively provide BROWSER_EXECUTABLE with playwright-core installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');

async function launchSelectedBrowser() {
  const engineName = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
  const browserType = playwright[engineName];
  if (!browserType) throw new Error(`Unsupported BROWSER_ENGINE: ${engineName}`);
  let executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  let args = engineName === 'chromium' ? ['--no-sandbox'] : [];
  if (engineName === 'chromium' && !executablePath) {
    try {
      const bundled = require('@sparticuz/chromium');
      const lambdaFs = require('@sparticuz/chromium/build/lambdafs').default;
      executablePath = await bundled.executablePath();
      await lambdaFs.inflate(path.join(path.dirname(require.resolve('@sparticuz/chromium')), '../bin/al2023.tar.br'));
      process.env.LD_LIBRARY_PATH = ['/tmp/al2023/lib', process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');
      args = bundled.args;
    } catch {
      executablePath = undefined;
    }
  }
  const browser = await browserType.launch({ ...(executablePath ? { executablePath } : {}), ...(args.length ? { args } : {}), headless: true });
  return { browser, engineName };
}

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

const CEFR_KEY = 'chuyen-anh.cefr.v1';
const PROGRESS_KEY = 'chuyen-anh.progress.v1';
const REVIEW_LABEL = 'Ôn lại từ sai';

// The two words the session will ask.
//
// Both must be in the DEFAULT CEFR pool (B2 + C1) so the "Due" session asks
// them, both must already be studied (a new word is introduced before it is
// asked, and the introduction is not an answer), and neither may carry an
// example sentence: an example would put the card on the cloze rotation,
// which offers no options to answer.
//
// The levels are what make the test work. The B2 word stays in the pool when
// the filter narrows to B2; the C1 word does not.
function pickWords() {
  const block = html.match(/<script id="vocabulary-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(block, 'index.html must embed its vocabulary');
  const rows = JSON.parse(block[1].trim());
  const levelsOf = row => [...new Set((row.senses || []).map(sense => sense.cefr))];
  const usable = row => row && !row.familyHead && row.word && row.meaning
    && !(row.tags || []).includes('curation:archived')
    && !(row.examples && row.examples.length);
  const b2 = rows.find(row => {
    const levels = levelsOf(row);
    return usable(row) && levels.includes('B2') && !levels.includes('C1');
  });
  const c1 = rows.find(row => {
    const levels = levelsOf(row);
    return usable(row) && levels.includes('C1') && !levels.includes('B2');
  });
  assert.ok(b2, 'the vocabulary must contain a B2-only headword');
  assert.ok(c1, 'the vocabulary must contain a C1-only headword');
  return {
    kept: { id: String(b2.id), word: b2.word, meaning: b2.meaning },
    dropped: { id: String(c1.id), word: c1.word, meaning: c1.meaning }
  };
}

// Seeds the two words as due, studied words, and pins the level filter to the
// default so the "Due" session asks exactly these two.
function seedScript(targets) {
  return `(() => {
    const record = id => ({
      id,
      state: 'review',
      correctCount: 2,
      wrongCount: 1,
      streak: 1,
      lastReviewed: Date.now() - 86400000,
      nextReview: Date.now() - 3600000,
      interval: 3,
      ease: 2.5,
      difficulty: 0.4
    });
    localStorage.setItem(${JSON.stringify(PROGRESS_KEY)}, JSON.stringify({
      [${JSON.stringify(targets.kept.id)}]: record(${JSON.stringify(targets.kept.id)}),
      [${JSON.stringify(targets.dropped.id)}]: record(${JSON.stringify(targets.dropped.id)})
    }));
    localStorage.setItem(${JSON.stringify(CEFR_KEY)}, JSON.stringify({ version: 1, levels: ['B2', 'C1'], unclassified: false }));
  })()`;
}

// Every toast the app renders: the report the learner must get arrives this
// way, and a toast is removed after a few seconds, so it is recorded as it
// appears rather than read afterwards.
function recordToasts(context, into) {
  context.exposeBinding('__recordToast', (_source, text) => { into.push(text); });
  context.addInitScript(() => {
    new MutationObserver(records => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node.nodeType === 1 && node.classList && node.classList.contains('toast')) {
            window.__recordToast(node.textContent || '');
          }
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

// The keys of the `storage` events this tab received. The level filter is
// changed in another tab, so the test waits for the event to arrive instead of
// guessing how long the browser takes.
function recordStorageEvents(page) {
  page.addInitScript(() => {
    window.__storageEvents = [];
    window.addEventListener('storage', event => {
      window.__storageEvents.push(event.key);
    });
  });
}

// Answers every graded card wrongly, until the summary is on screen.
//
// The correct option is the one carrying the word's own id (the option id IS
// the vocabulary id), so any other option is provably wrong: the test does not
// have to guess. A practice retry is a typed turn and is answered with
// nonsense; it is not a first-pass turn, so it is never part of the missed
// list.
async function playUntilSummary(page, targets) {
  const asked = [];
  for (let guard = 0; guard < 200; guard += 1) {
    if (await page.locator('.summary').count()) break;
    if (await page.locator('#next-card').count()) {
      await page.locator('#next-card').click();
      await page.waitForTimeout(120);
      continue;
    }
    if (await page.locator('#start-quiz').count()) {
      await page.locator('#start-quiz').click();
      await page.waitForTimeout(120);
      continue;
    }
    if (await page.locator('#spelling-input').count()) {
      await page.locator('#spelling-input').fill('not-the-answer');
      await page.locator('#submit-answer').click();
      await page.waitForTimeout(150);
      continue;
    }
    const optionIds = await page.evaluate(() => [...document.querySelectorAll('.flashcard [data-option]')]
      .map(node => node.dataset.option));
    if (optionIds.length) {
      const prompt = await page.locator('.flashcard .prompt').first().innerText().catch(() => '');
      const current = targets.find(target => target.word === prompt.trim());
      const wrong = optionIds.find(id => !current || id !== current.id);
      assert.ok(wrong, `the card must offer an option other than the correct one (options: ${optionIds.join(', ')})`);
      if (current) asked.push(current.id);
      await page.locator(`.flashcard [data-option="${wrong}"]`).click();
      await page.waitForTimeout(150);
      continue;
    }
    const skip = page.locator('#skip-card');
    if (await skip.count() && await skip.isEnabled()) {
      await skip.click();
      await page.waitForTimeout(150);
      continue;
    }
    await page.waitForTimeout(150);
  }
  await page.locator('.summary').waitFor({ timeout: 60_000 });
  return asked;
}

async function main() {
  const targets = pickWords();
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  let browser;
  let engineName = 'chromium';
  const toasts = [];
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    // One context = one origin = one localStorage, shared by both tabs, exactly
    // as two real windows of the same app.
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    recordToasts(context, toasts);
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    recordStorageEvents(page);
    await page.goto(url);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.evaluate(seedScript(targets));
    await page.reload();
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    // The "Due" session asks the due words and never fills up with others, so
    // the two seeded words are the whole session.
    await page.locator('.session-card[data-session="due"]').click();
    await page.waitForSelector('.flashcard', { timeout: 30_000 });

    const asked = await playUntilSummary(page, [targets.kept, targets.dropped]);
    assert.ok(asked.includes(targets.kept.id) && asked.includes(targets.dropped.id),
      `both seeded words were asked: ${JSON.stringify(asked)}`);

    // The summary names both missed words.
    const missedWords = await page.evaluate(() => [...document.querySelectorAll('.summary-missed li .vocab-word')]
      .map(node => node.textContent.trim()));
    assert.ok(missedWords.includes(targets.kept.word) && missedWords.includes(targets.dropped.word),
      `the summary names both missed words: ${JSON.stringify(missedWords)}`);

    // The level filter changes in ANOTHER tab, while this summary is on
    // screen. The C1 word leaves the pool; the B2 word stays.
    const other = await context.newPage();
    await other.goto(url);
    await other.evaluate(level => {
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: [level], unclassified: false }));
    }, 'B2');
    await page.waitForFunction(key => (window.__storageEvents || []).includes(key), CEFR_KEY, { timeout: 20_000 });
    // The event has arrived; the app reloads its stores and redraws.
    await page.waitForTimeout(500);

    // The re-practice request now asks for two words and can serve one.
    const reviewButton = page.locator('#review-missed');
    assert.equal(await reviewButton.count(), 1, 'the summary still offers to practise the missed words again');
    await reviewButton.click();

    // The report. It is a toast, so it is read from the recorder. The wait
    // is on the recorder, not on the page: the page-side counter the old
    // wait used is never set, so the predicate was true at once and the
    // read that followed raced the toast.
    const reportDeadline = Date.now() + 5000;
    while (!toasts.some(text => /từ đã yêu cầu ôn lại/.test(text)) && Date.now() < reportDeadline) {
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    const report = toasts.find(text => /từ đã yêu cầu ôn lại/.test(text));
    assert.ok(report, `the learner is told how many requested words were left out: ${JSON.stringify(toasts)}`);
    assert.match(report, /^1 từ đã yêu cầu ôn lại/,
      `the report names how many words were left out: ${JSON.stringify(report)}`);

    // A session started, and it holds the word the pool could serve.
    await page.locator('.flashcard', { timeout: 30_000 }).waitFor();
    assert.equal(await page.locator('.summary').count(), 0, 'the review session replaced the summary');
    const askedText = await page.evaluate(() => ({
      prompt: document.querySelector('.flashcard .prompt')?.textContent?.trim() || '',
      options: [...document.querySelectorAll('.flashcard [data-option]')].map(node => node.textContent.trim()),
      words: [...document.querySelectorAll('.flashcard .vocab-word')].map(node => node.textContent.trim()),
      header: document.querySelector('.page-header p')?.textContent?.trim() || '',
      counter: document.querySelector('.flashcard .card-counter')?.textContent?.trim() || ''
    }));
    const card = [askedText.prompt, ...askedText.options, ...askedText.words].join(' | ');
    assert.ok(card.includes(targets.kept.word),
      `the review session asks the word the pool could still serve: ${JSON.stringify(askedText)}`);
    assert.ok(!card.includes(targets.dropped.word),
      `the word that left the pool is not asked: ${JSON.stringify(askedText)}`);
    assert.ok(/1\s*\/\s*1/.test(askedText.counter),
      `the review session holds only the word it could serve: ${JSON.stringify(askedText)}`);

    // The session is named. Before the fix the header fell back to "Phiên học".
    assert.ok(askedText.header.includes(REVIEW_LABEL),
      `the re-practice session is named: ${JSON.stringify(askedText.header)}`);

    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS: ${engineName} — the re-practice request reports the word it could not serve, and the session is named`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(`FAIL: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
