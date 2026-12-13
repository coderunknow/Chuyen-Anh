// The session summary names the missed words and asks exactly those words again.
//
// WHY THIS TEST EXISTS. The unit suites prove the pieces: the recorder keeps
// the first-pass misses, the summary block caps the list, the review selection
// keeps the order and drops the words that left the pool. None of them prove
// that the learner can actually GET there from the shipped page.
//
// They could not, in fact. `startReviewSession` was defined in the session flow
// and wired into the composition root, but it was missing from the object
// `createSessionFlow` returns, so the button on the summary called
// `undefined` and nothing happened. The learn-view suite passes because it
// injects its own action; the real page was never driven to this button. This
// suite drives the real page.
//
// WHAT IT DOES. It seeds ONE word as a due word, so the "Due" session asks
// exactly that word and nothing else. It answers that word WRONG (the
// correct option is the one carrying the word's own id, so any other option
// is provably wrong), reads the summary, and clicks "Practise these words
// again". It then asserts that a session started and that it is asking the
// word that was missed.
//
// WHAT IT ASSERMS.
//   * the summary names the missed word, with its gloss;
//   * the button starts a session;
//   * that session asks the missed word — and nothing else;
//   * the page raises no error along the way.
//
// Optional dependency, like the other browser suites: no production or CI
// dependency is added.
//   npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0
//   node tests/browser-missed-review.cjs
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

// The word that will be answered wrongly.
//
// It must be in the DEFAULT CEFR pool (B2 + C1), because a review session
// asks only the words that are still in the pool, and it must not be a NEW
// word: a new word is introduced before it is asked, and the introduction is
// not an answer.
function pickMissedWord() {
  const block = html.match(/<script id="vocabulary-data" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(block, 'index.html must embed its vocabulary');
  const rows = JSON.parse(block[1].trim());
  const inPool = row => (row.senses || []).some(sense => sense.cefr === 'B2' || sense.cefr === 'C1');
  const head = rows.find(row => row && !row.familyHead && row.word && row.meaning
    && inPool(row) && !(row.tags || []).includes('curation:archived'));
  assert.ok(head, 'the vocabulary must contain a B2/C1 headword to practise');
  return { id: String(head.id), word: head.word, meaning: head.meaning };
}

// Seeds exactly ONE word, and makes it due: the "Due" session asks the due
// words and never fills up with others, so the session contains this word and
// nothing else. The word is studied (state "review", with counts), so it is
// asked directly rather than introduced.
function seedScript(target) {
  return `(() => {
    const record = {
      id: ${JSON.stringify(target.id)},
      state: 'review',
      correctCount: 2,
      wrongCount: 1,
      streak: 1,
      lastReviewed: Date.now() - 86400000,
      nextReview: Date.now() - 3600000,
      interval: 3,
      ease: 2.5,
      difficulty: 0.4
    };
    localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({ [${JSON.stringify(target.id)}]: record }));
  })()`;
}

async function main() {
  const target = pickMissedWord();
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let browser;
  let engineName = 'chromium';
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });
    await page.evaluate(seedScript(target));
    await page.reload();
    await page.waitForSelector('[data-view="learn"]', { timeout: 30_000 });

    // The "Due" session asks the due words and never fills up with others, so
    // the one seeded word is the whole session.
    await page.locator('.session-card[data-session="due"]').click();
    await page.waitForSelector('.flashcard', { timeout: 30_000 });

    // The card is the seeded word. The correct option is the one carrying that
    // word's own id (the option id IS the vocabulary id), so every other option
    // is provably wrong: the test does not have to guess.
    const optionIds = await page.evaluate(() => [...document.querySelectorAll('[data-option]')].map(node => node.dataset.option));
    assert.ok(optionIds.length > 0, 'the card offers options to answer');
    const wrongOption = optionIds.find(id => id !== target.id);
    assert.ok(wrongOption, `the card must offer an option other than the correct one (options: ${optionIds.join(', ')})`);
    await page.locator(`[data-option="${wrongOption}"]`).click();

    // The answer was wrong: the feedback says so.
    await page.locator('.feedback.wrong', { timeout: 15_000 }).waitFor();
    const feedbackText = await page.locator('.feedback').innerText();
    assert.ok(!/Chính xác/.test(feedbackText),
      `the seeded word was answered wrongly on purpose: ${JSON.stringify(feedbackText)}`);

    // Finish the session. The practice retry the miss queues is not a
    // first-pass turn, so it is not recorded: the summary still names exactly
    // the word that was missed. The retry is answered (any answer will do) so
    // the session can reach its summary.
    for (let guard = 0; guard < 60; guard += 1) {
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
      // A typed turn (the practice retry is a spelling turn): answer it.
      if (await page.locator('#spelling-input').count()) {
        await page.locator('#spelling-input').fill('not-the-answer');
        await page.locator('#submit-answer').click();
        await page.waitForTimeout(150);
        continue;
      }
      const options = page.locator('[data-option]');
      if (await options.count()) {
        await options.first().click();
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

    // The summary names the missed word, with its gloss.
    const missedBlock = page.locator('.summary-missed');
    assert.equal(await missedBlock.count(), 1, 'the summary names the words the learner missed');
    const missedText = await missedBlock.innerText();
    assert.ok(missedText.includes(target.word),
      `the summary names the missed word: ${JSON.stringify(missedText)}`);
    const missedWords = await page.evaluate(() => [...document.querySelectorAll('.summary-missed li .vocab-word')]
      .map(node => node.textContent.trim()));
    assert.deepEqual(missedWords, [target.word],
      `the summary lists exactly the word that was missed: ${JSON.stringify(missedWords)}`);
    const missedGlosses = await page.evaluate(() => [...document.querySelectorAll('.summary-missed li .vocab-meaning')]
      .map(node => node.textContent.trim()));
    assert.ok(missedGlosses.length === 1 && missedGlosses[0].length > 0,
      `the summary gives the missed word its gloss: ${JSON.stringify(missedGlosses)}`);
    // The exercise the word was missed in is named next to it. Without it the
    // summary says "you got this wrong" and nothing about what kind of
    // question it was, so the re-practice session has nothing to repeat.
    const missedExercises = await page.evaluate(() => [...document.querySelectorAll('.summary-missed li .summary-exercise')]
      .map(node => node.textContent.trim()));
    assert.equal(missedExercises.length, 1 && missedExercises[0].length > 0 ? 1 : 0, 1,
      `the summary names the exercise the word was missed in: ${JSON.stringify(missedExercises)}`);

    // Every missed word carries its own action, next to the word. The
    // learner often wants to go back to ONE word and not to the whole set.
    const wordActions = await page.evaluate(() => [...document.querySelectorAll('.summary-missed [data-review-word]')]
      .map(node => ({
        word: node.getAttribute('data-review-word'),
        label: node.getAttribute('aria-label') || '',
        type: node.getAttribute('type') || ''
      })));
    assert.equal(wordActions.length, 1,
      `every missed word carries its own action: ${JSON.stringify(wordActions)}`);
    assert.equal(wordActions[0].type, 'button', 'the action is a button');
    assert.ok(wordActions[0].label.includes(target.word),
      `the action names the word it asks again: ${JSON.stringify(wordActions[0])}`);

    // The breakdown says how many of each exercise were right. A count alone
    // says what the session did; the pair says where the mistakes were.
    const breakdown = await page.evaluate(() => [...document.querySelectorAll('.summary-breakdown li')]
      .map(node => ({
        label: node.querySelector('span')?.textContent?.trim() || '',
        asked: node.querySelector('strong')?.textContent?.trim() || '',
        detail: node.querySelector('.summary-breakdown-detail')?.textContent?.trim() || ''
      })));
    assert.ok(breakdown.length >= 1,
      `the summary breaks the session down by exercise: ${JSON.stringify(breakdown)}`);
    assert.ok(breakdown.every(row => Number(row.asked) >= 1),
      `every exercise in the breakdown was asked at least once: ${JSON.stringify(breakdown)}`);
    const missedRow = breakdown.find(row => row.detail.includes('0') && row.detail.includes(String(row.asked)));
    assert.ok(missedRow,
      `the exercise the word was missed in says that nothing in it was right: ${JSON.stringify(breakdown)}`);

    // The button. THIS is the assertion the unit tests could not make: on the
    // pre-fix build this click called `undefined` and nothing happened.
    const reviewButton = page.locator('#review-missed');
    assert.equal(await reviewButton.count(), 1, 'the summary offers to practise the missed words again');
    await reviewButton.click();

    // A session must start. Before the fix this stayed on the summary.
    await page.locator('.flashcard', { timeout: 30_000 }).waitFor();
    assert.equal(await page.locator('.summary').count(), 0, 'the review session replaced the summary');

    // And it must ask the word that was missed — and nothing else. The card may
    // ask in either direction (word -> gloss or gloss -> word), so every string
    // the card shows is searched: the prompt, the options and the header.
    const asked = await page.evaluate(() => ({
      prompt: document.querySelector('.flashcard .prompt')?.textContent?.trim() || '',
      options: [...document.querySelectorAll('.flashcard [data-option]')].map(node => node.textContent.trim()),
      words: [...document.querySelectorAll('.flashcard .vocab-word')].map(node => node.textContent.trim()),
      header: document.querySelector('.page-header p')?.textContent?.trim() || '',
      counter: document.querySelector('.flashcard .card-counter')?.textContent?.trim() || ''
    }));
    // The re-practice session is named. Before the fix the mode label table
    // had no entry for it, so the header fell back to the generic "Phiên học".
    assert.ok(asked.header.includes('Ôn lại từ sai'),
      `the re-practice session is named: ${JSON.stringify(asked.header)}`);
    const askedText = [asked.prompt, ...asked.options, ...asked.words, asked.header].join(' | ');
    assert.ok(askedText.includes(target.word),
      `the review session asks the word that was missed: ${JSON.stringify(askedText)}`);
    // THE SAME EXERCISE AGAIN. The word was missed in a recognition question
    // (the headword is the prompt, the glosses are the options). Its counts
    // have moved on since - the wrong answer changed them - so the classic
    // rotation would now ask the opposite direction, with the gloss as the
    // prompt. The prompt is still the headword, so the review session asked
    // the word in the exercise it was actually missed in.
    assert.ok(asked.prompt.includes(target.word),
      `the review session asks the word in the same exercise it was missed in: ${JSON.stringify(asked)}`);
    assert.ok(!asked.prompt.includes(target.meaning),
      `the review session did not fall back to the classic rotation: ${JSON.stringify(asked)}`);
    // One word, one turn: the review session is not topped up with other
    // words. The card counter reads "<done> / <total> lượt", and the total is
    // the number of turns the session will ask — one, because one word was
    // missed. (The options on the card are distractors, not asked words, so
    // the turn count is what proves the session was not filled up.)
    assert.ok(/1\s*\/\s*1/.test(asked.counter),
      `the review session contains only the missed word: ${JSON.stringify(asked)}`);

    assert.deepEqual(pageErrors, [], `no page error: ${pageErrors.join(' | ')}`);
    console.log(`PASS: ${engineName} — the summary names the missed word and the button asks exactly that word again`);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  console.error(`FAIL: ${error && error.stack ? error.stack : error}`);
  process.exit(1);
});
