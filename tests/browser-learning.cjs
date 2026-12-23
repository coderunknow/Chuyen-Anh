// Optional real-browser regression suite. No production or CI dependency is added.
// npm install --no-save --package-lock=false playwright-core @sparticuz/chromium@133.0.0 axe-core@4.14.0
// node tests/browser-learning.cjs
// Alternatively provide BROWSER_EXECUTABLE with playwright-core installed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');
const { announceFailure } = require(path.join(__dirname, 'helpers/workflow-annotation.cjs'));
const { declaredVersion } = require(path.join(__dirname, 'helpers/release_version.cjs'));
const { withFreshWorldScenario } = require(path.join(__dirname, 'helpers/fresh_world.cjs'));
const { makeBoundedScenario } = require(path.join(__dirname, 'helpers/bounded_scenario.cjs'));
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


// Failure capture, kept at module scope so it can be reached from inside `main()`
// *before* the `finally` block tears the browser down. Capturing from
// `main().catch` was wrong: `finally` runs first, `browser.close()` closes every
// page, and the screenshot then throws - the artifact would be empty exactly when
// it is needed (CodeRabbit, PR #86).
let failedPage = null;

// The failure hook used to exit silently in three cases - no directory, no page, or no browser -
// so an empty artifact was ambiguous: it could mean "nothing to capture" or "the hook did not run".
// That ambiguity cost a whole diagnosis on run 47028583473, where firefox shard 4 produced a 96 KB
// screenshot while every passing shard produced a ~0.7 KB log, and the shard's cause could not be
// separated from a crash. Each outcome is now named in the log, and the reason is written to the
// artifact directory as well, so the uploaded artifact always states what happened.
//
// What that run's log still left open is settled in tests/helpers/failure_capture.cjs. The log
// printed `failure screenshot written` and then `could not capture a failure screenshot: Target
// page, context or browser has been closed`, because the fresh-world catch photographed the page
// before its `finally` closed that scenario's browser, and `main()`'s catch then retried after the
// close. The retry can never succeed, and a crash-shaped line in the failure tail is exactly what
// made the cause inseparable from a crash, so a closed target is a named skip. The behaviour lives
// in the helper so tests/fresh-world-failure.test.cjs exercises the shipped hook, not a copy.
const { createFailureCapture } = require(path.join(__dirname, 'helpers/failure_capture.cjs'));
const captureFailureScreenshot = createFailureCapture({
  getDir: () => process.env.BROWSER_SCREENSHOT_DIR,
  getEngine: () => (process.env.BROWSER_ENGINE || 'chromium').toLowerCase(),
  getPage: () => failedPage,
});

// DEF-04 diagnostics. Waits for the priority session exactly as before (same
// default timeout, same error); only on failure does it record the state that
// decides whether the session is offered, then rethrow. Without this the
// historical Firefox failure reported a bare timeout with no state.
async function waitForPrioritySession(page, label) {
  try {
    await page.locator('[data-session="priority"]').waitFor();
  } catch (error) {
    const state = await page.evaluate(() => ({
      url: location.pathname + location.search,
      study: localStorage.getItem('chuyen-anh.study.v1'),
      cefr: localStorage.getItem('chuyen-anh.cefr.v1'),
      favorites: localStorage.getItem('chuyen-anh.favorites.v1'),
      sessionKeys: [...document.querySelectorAll('[data-session]')].map(el => el.getAttribute('data-session')),
      exerciseChips: [...document.querySelectorAll('.chip--exercise')].map(el => el.textContent.replace(/\s+/g, ' ').trim()).slice(0, 12),
      priorityText: (document.querySelector('#priority-config') || document.querySelector('.priority-head') || document.querySelector('#content') || { innerText: '' }).innerText.replace(/\s+/g, ' ').slice(0, 400)
    })).catch(evalError => ({ evalError: String(evalError) }));
    console.error(`DIAG priority-session wait failed (${label}): ${JSON.stringify(state)}`);
    throw error;
  }
}


// Phase timings. R9-20 established that the suite's total time drifts by minutes
// between runs on identical code, and that a slow run could not say *which*
// scenario was slow. This records a timestamp at every `// ---- ` scenario banner
// and prints the deltas at the end, so a slow CI run is diagnosable from its log
// alone. It is diagnostics only: it asserts nothing and changes no behaviour.
const phaseTimings = [];
// The interval before a banner belongs to the phase that was *running*, not to
// the label being set: the old code attributed each wait to the next label
// (timed-practice waits were reported as sprint time) and never recorded the
// final interval, because nothing ran after the last banner (CodeRabbit, PR #86).
let activePhaseLabel = 'prologue';
let lastPhaseAt = Date.now();
function markPhase(label) {
  const now = Date.now();
  phaseTimings.push({ label: activePhaseLabel, ms: now - lastPhaseAt });
  activePhaseLabel = label;
  lastPhaseAt = now;
}
function reportPhaseTimings(engineLabel) {
  if (activePhaseLabel !== null) {
    // Flush the still-running phase so the final interval is reported exactly once.
    phaseTimings.push({ label: activePhaseLabel, ms: Date.now() - lastPhaseAt });
    activePhaseLabel = null;
  }
  const total = phaseTimings.reduce((sum, entry) => sum + entry.ms, 0);
  const rows = [...phaseTimings].sort((a, b) => b.ms - a.ms);
  const lines = [
    `phase timings (${engineLabel}): ${phaseTimings.length} phases, ${(total / 1000).toFixed(1)}s instrumented`,
    ...rows.map(entry => `  ${(entry.ms / 1000).toFixed(1).padStart(7)}s  ${entry.label}`)
  ];
  console.error(lines.join('\n'));
  const out = process.env.BROWSER_PHASE_TIMINGS;
  if (out) { try { fs.writeFileSync(out, lines.join('\n') + '\n'); } catch { /* diagnostics must never fail a run */ } }
}

async function main() {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'));
  const server = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(html);
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser;
  try {
    const launched = await launchSelectedBrowser();
    browser = launched.browser;
    const engineLabel = launched.engineName;
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    // The page a failure should be photographed from. Scenarios that open their
    // own browser (freshWorld) reassign this while they run.
    failedPage = page;
    // Dialogs are answered HERE, at page creation, rather than inside the scenario that happens to need
    // one. Two reasons, and the first one bit this suite when the backup-import confirmation landed:
    // `run-browser-suites.sh` splits this file into parts, so a `page.on('dialog', ...)` registered in
    // scenario N is absent from the shard that runs scenario M -- the import scenarios passed or failed
    // depending on where the cut fell, which is not a property of the app. And Playwright's default is to
    // DISMISS, so an unhandled confirm silently cancels a destructive action and the suite then waits
    // forever for a success toast that the app was right never to show.
    const dialogAnswers = [];
    page.on('dialog', dialog => { dialogAnswers.push(dialog.type()); dialog.accept(); });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // This suite was written against the whole vocabulary bank and mostly drives
    // legacy ids (1-913, which carry no CEFR level). rc9 gives a new profile the
    // B2+C1 study filter, which would hide those words and turn every scenario
    // into an empty-session test. Seed "all levels" before any app script runs,
    // and re-seed after the suite's own localStorage.clear() calls; the CEFR
    // filter itself is covered by tests/static-app.test.js and browser-exams.cjs.
    await page.addInitScript(() => {
      const key = 'chuyen-anh.cefr.v1';
      const all = JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true });
      try { window.localStorage.setItem(key, all); } catch {}
      const clear = Storage.prototype.clear;
      Storage.prototype.clear = function patchedClear() {
        clear.call(this);
        if (this === window.localStorage) { try { window.localStorage.setItem(key, all); } catch {} }
      };
    });
    await page.goto(`http://127.0.0.1:${server.address().port}`);
    await page.locator('[data-session="new"]').waitFor();
    assert.match(await page.locator('.session-grid--focus [data-session="due"]').innerText(), /0 từ/);
    assert.equal(await page.locator('.study-recommendation [data-session]').getAttribute('data-session'), 'quick10',
      'a fresh profile is offered a short mixed session instead of an empty due queue');
    // Newer Chromium reports the outline-WIDTH from the :focus-visible rule even
    // when .content:focus sets outline-style:none; what matters is that nothing is
    // painted, so accept style:none (no frame) or width 0px.
    const contentOutline = await page.evaluate(() => {
      const cs = getComputedStyle(document.querySelector('#content'));
      return { style: cs.outlineStyle, width: cs.outlineWidth };
    });
    assert.equal(contentOutline.style === 'none' || contentOutline.width === '0px', true,
      `programmatic focus does not draw a frame around the whole page (outline ${JSON.stringify(contentOutline)})`);
    assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#f5f7fb', 'the browser chrome starts in the light theme');
    assert.equal(await page.evaluate(() => document.documentElement.dataset.themeChoice), 'system',
      'a fresh profile follows prefers-color-scheme until the learner chooses a theme');
    await page.setViewportSize({ width: 375, height: 812 });
    const homeMobile = await page.evaluate(() => {
      const rect = selector => { const { top, bottom, width } = document.querySelector(selector).getBoundingClientRect(); return { top, bottom, width }; };
      return { main: rect('#content'), action: rect('[data-session="priority"]'), nav: rect('.sidebar'), support: rect('.support-sidebar'), scrollWidth: document.documentElement.scrollWidth };
    });
    assert.equal(homeMobile.main.top < 220, true, 'the main study choice follows compact mobile navigation');
    assert.equal(homeMobile.action.bottom < 812, true, 'the primary study action is in the first 375×812 viewport');
    assert.equal(homeMobile.support.top > homeMobile.main.top, true, 'secondary progress/help follows the study entry point on mobile');
    assert.equal(homeMobile.scrollWidth <= 375, true, 'the homepage does not overflow horizontally');
    assert.equal(await page.locator('.session-card .icon').count() > 0, true, 'session icons are self-contained SVGs');
    assert.equal(await page.locator('.session-card').first().evaluate(el => getComputedStyle(el).transitionDuration), '0s', 'reduced motion removes nonessential card transitions');
    await page.setViewportSize({ width: 320, height: 720 });
    const homeNarrow = await page.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      mainTop: document.querySelector('#content').getBoundingClientRect().top,
      actionBottom: document.querySelector('[data-session="priority"]').getBoundingClientRect().bottom
    }));
    assert.equal(homeNarrow.width <= 320, true, 'the minimum supported 320px viewport has no horizontal overflow');
    assert.equal(homeNarrow.mainTop < 220, true, 'the primary study content stays near the top at 320px');
    assert.equal(homeNarrow.actionBottom < 720, true, 'the recommended action fits the first 320×720 viewport');
    await page.setViewportSize({ width: 768, height: 900 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the tablet breakpoint does not introduce horizontal overflow');
    await page.setViewportSize({ width: 1280, height: 900 });

    markPhase("Timed practice: a real clock, unanswered questions are blank, not wrong.");
    // ---- Timed practice: a real clock, unanswered questions are blank, not wrong.
    // This runs on the real clock before the date is frozen for the date-sensitive
    // scenarios below; the minimum selectable limit is one minute, so the wait is
    // a real minute rather than a simulated one.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298', '2', '3']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: true, weak: true, new: true, review: true },
        focus: 'due',
        exercises: { mc_en_vi: true, mc_vi_en: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false },
        size: 10, timed: true, timerMinutes: 1
      }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    assert.equal(await page.locator('#session-timer').count(), 1, 'a timed session shows its remaining time');
    assert.equal(await page.locator('#session-timer').innerText(), '01:00');
    assert.equal(await page.locator('#session-timer').getAttribute('role'), 'timer');
    const progressBeforeTimeout = await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1'));
    const historyBeforeTimeout = await page.evaluate(() => localStorage.getItem('chuyen-anh.history.v1'));
    await page.locator('#session-timer').filter({ hasText: /^00:4\d$/ }).waitFor({ timeout: 40000 });
    assert.equal(await page.locator('#session-timer').count(), 1, 're-rendering a card never duplicates the timer');
    await page.locator('.summary').waitFor({ timeout: 60000 });
    assert.equal(await page.locator('#session-timer').count(), 0, 'the timer stops when it reaches zero');
    const timeoutSummary = await page.locator('.summary').innerText();
    assert.match(timeoutSummary, /Hết giờ/, 'an expired session lands on its results');
    assert.match(timeoutSummary, /3\s*\n?\s*Bỏ trống/, 'unanswered questions are reported as blank');
    assert.match(timeoutSummary, /XP nhận trong phiên\s*\n?\s*\+0/, 'a session with no graded answer earns no XP');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.history.v1')), historyBeforeTimeout,
      'an unanswered session does not enter the accuracy history');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), progressBeforeTimeout,
      'an unanswered session writes no scheduling state');
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.clock.setFixedTime(new Date('2026-10-13T12:00:00Z'));

    const key = name => `chuyen-anh.${name}.v1`;
    const read = name => page.evaluate(k => JSON.parse(localStorage.getItem(k)), key(name));
    async function seed(ids) {
      await page.evaluate(ids => {
        localStorage.clear();
        localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(ids));
        // rc10: favourites obey the CEFR filter, and this fixture's starred words
        // are unclassified, so the fixture must select every level including Unclassified.
        localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
      }, ids);
      await page.reload();
      await page.locator('[data-session="favorites"]').click();
    }
    // Grade the card currently on screen, whichever exercise the session chose, and return once the app
    // has recorded it. Needed by the backup-import scenarios: the confirmation prompt is about LOSS, so it
    // only fires on a device that actually has studied progress -- and seeding favourites or an unstarted
    // deck is not studied progress. Clicking a WRONG option is deliberate: it needs no knowledge of the
    // answer and still leaves a row with wrongCount > 0, which is what the gate reads.
    async function gradeCurrentCard() {
      const options = page.locator('[data-option]:enabled');
      if (await options.count()) {
        await options.first().click();
      } else if (await page.locator('#spelling-input').count()) {
        await page.locator('#spelling-input').fill('definitely not the word');
        await page.locator('#spelling-input').press('Enter');
      } else {
        // A card with no options and no spelling box is a reveal card: flipping it and pressing the
        // self-grade button is the only way to record an answer, and `again` is the grade that cannot be
        // mistaken for a correct one.
        await page.locator('#flip-card').click();
        await page.locator('#again').click();
      }
      await page.locator('#next-card, #feedback-area, .session-summary').first().waitFor();
      await page.waitForTimeout(80);
    }

    async function next() {
      assert.equal(await page.evaluate(() => document.activeElement.id), 'next-card');
      await page.keyboard.press('Enter');
    }
    // A card that owns an input moves focus into it from `setTimeout(…, 0)` while
    // it renders. Blurring before that task runs is undone when it does, and Space
    // is then typed into the input instead of revealing the card. That is the race
    // that failed CI run 122763067884 with "a revealed spelling card cannot be
    // typed into" while the same line passed locally: the CI runner was slow
    // enough for the focus task to land after the blur. Let the card's focus land
    // first, then blur, and retry if it lands again, so the key really reaches the
    // document handler the way it does for a learner who is not typing.
    async function pressSpaceShortcut() {
      const ownsKey = () => page.evaluate(() => Boolean(document.activeElement
        && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName)));
      await page.waitForFunction(() => document.activeElement
        && ['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName),
      null, { timeout: 500 }).catch(() => {});
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const editable = await page.evaluate(() => {
          const active = document.activeElement;
          if (!active || !['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName)) return false;
          active.blur();
          return true;
        });
        if (!editable) break;
        await page.waitForTimeout(30); // does the card take focus back?
      }
      assert.equal(await ownsKey(), false,
        'the Space shortcut is pressed while the document, not an input, owns the key');
      await page.keyboard.press(' ');
    }
    async function answer(id, correct) {
      await startQuizFromIntroduction();
      await page.locator(correct ? `[data-option="${id}"]` : `[data-option]:not([data-option="${id}"])`).first().click();
    }
    async function typeAnswer(value) {
      await startQuizFromIntroduction();
      await page.locator('#spelling-input').fill(value);
      await page.locator('#spelling-input').press('Enter');
    }
    async function history(expected) {
      const entries = await read('history');
      assert.equal(entries.length, 1);
      for (const [field, value] of Object.entries(expected)) assert.equal(entries[0][field], value, field);
    }
    async function entryFor(word) {
      return page.evaluate(w => JSON.parse(document.getElementById('vocabulary-data').textContent)
        .find(item => item.word.toLowerCase() === w.toLowerCase()), word);
    }
    // A recognition card prompts with the English word, a recall/spelling card with
    // the meaning, so the card on screen is resolved from its own prompt instead of
    // assuming which of the seeded favourites comes first. A favourites session
    // follows vocabulary order, which is data rather than a fixture constant.
    async function currentEntry(ids) {
      const prompt = (await page.locator('.prompt').innerText()).trim().toLowerCase();
      const matches = await page.evaluate(({ prompt, ids }) => {
        const wanted = new Set(ids);
        return JSON.parse(document.getElementById('vocabulary-data').textContent)
          .filter(item => wanted.has(item.id)
            && (item.word.trim().toLowerCase() === prompt || item.meaning.trim().toLowerCase() === prompt))
          .map(item => ({ id: item.id, word: item.word, meaning: item.meaning }));
      }, { prompt, ids });
      assert.equal(matches.length, 1, `the prompt identifies exactly one seeded card: ${prompt}`);
      return matches[0];
    }
    // A never-studied card opens on its introduction; the quiz starts from there.
    async function startQuizFromIntroduction() {
      if (await page.locator('#start-quiz').count()) await page.locator('#start-quiz').click();
    }

    markPhase("\"Học cấp tốc\" is a learning method, not only a faster hand-off. Every");
    // ---- "Học cấp tốc" is a learning method, not only a faster hand-off. Every
    // configured word is asked at the retrieval level its record has earned and is
    // then checked once more after other cards. This drives the real app for ten
    // words: ten first passes, ten delayed consolidations and one typed retry.
    // Reuse the open tab: the sandbox browser cannot reliably open a third page
    // after the storage-failure scenario has closed its own tab.
    const sprint = page;
    const sprintErrors = [];
    sprint.on('pageerror', error => sprintErrors.push(error.message));
    await sprint.setViewportSize({ width: 1280, height: 900 });
    await sprint.goto(`http://127.0.0.1:${server.address().port}`);
    await sprint.locator('[data-session="new"]').waitFor();

    // Ten eligible words is already more than the retired seven-card cap.
    const sprintPlan = await sprint.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      const progress = {};
      data.forEach((entry, index) => {
        const wrongCount = 40 - index * 2; // distinct, so the priority order is deterministic
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
      return data.map((entry, index) => ({ id: entry.id, word: entry.word, meaning: entry.meaning, wrongCount: 40 - index * 2 }));
    });
    await sprint.reload();
    await sprint.locator('[data-session="sprint"]').waitFor();

    // The banner reports the real pool, the real queue and the chosen target.
    assert.match(await sprint.locator('#sprint-title').innerText(), /Học cấp tốc · 10 từ \/ phiên/);
    assert.match(await sprint.locator('#sprint-pool').innerText(),
      /6841 từ đủ điều kiện · xếp 10 · 10 đến hạn · 10 từ yếu/,
      'the banner counts the whole eligible pool and the real queue');
    assert.equal(await sprint.locator('.sprint-banner .recommendation-mark strong').innerText(), '10',
      'the banner shows the configured session size, not a fixed 7');

    await sprint.locator('[data-session="sprint"]').click();
    assert.match(await sprint.locator('.page-header p').innerText(), /Học cấp tốc · 10 từ đã xếp · 10 lượt còn lại/,
      'starting the sprint queues all ten requested words');
    assert.match(await sprint.locator('.flashcard-head').innerText(), /1 \/ 10 lượt · 10 còn lại/);

    // The ten queued words are asked in priority order; the wrong answer is
    // deliberately the third first pass so later cards still exercise the flow.
    const ordered = [...sprintPlan].sort((a, b) => b.wrongCount - a.wrongCount);
    const byWord = new Map(ordered.map(entry => [entry.word, entry]));
    const byMeaning = new Map(ordered.map(entry => [entry.meaning, entry]));
    assert.equal(byMeaning.size, ordered.length, 'the seeded meanings identify exactly one queued word');
    const missed = ordered[2];

    const turns = [];
    let practiceTurns = 0;
    let firstPassTurns = 0;
    let guard = 0;
    while (await sprint.locator('.summary').count() === 0) {
      guard += 1;
      assert.ok(guard <= 30, 'the sprint must finish inside its three-turn-per-word budget');
      const label = (await sprint.locator('.mode-label').innerText()).toLowerCase();
      const consolidation = label.includes('củng cố');
      const practice = label.includes('luyện lại');
      const mode = label.includes('nhận diện') ? 'recognition'
        : label.includes('gợi nhớ ngược') ? 'recall'
          : label.includes('chính tả') ? 'spelling' : null;
      assert.ok(mode, `every sprint turn uses a known retrieval format: ${label}`);
      const prompt = (await sprint.locator('.prompt').innerText()).trim();
      // Recognition shows the English word; recall and spelling show the meaning.
      const entry = mode === 'recognition' ? byWord.get(prompt) : byMeaning.get(prompt);
      assert.ok(entry, `the turn can be traced to one of the queued words: ${prompt}`);
      assert.equal(await sprint.locator('#skip-card').isDisabled(), consolidation,
        'a consolidation turn cannot be skipped while a first-pass card can');

      const wrong = !consolidation && !practice && entry.id === missed.id;
      if (mode === 'spelling') {
        assert.equal(prompt, entry.meaning, `spelling prompt for ${entry.word}`);
        await sprint.locator('#spelling-input').fill(wrong ? 'definitely not the word' : entry.word);
        await sprint.locator('#spelling-input').press('Enter');
      } else {
        // Recognition asks for the meaning, recall and cloze ask for the word.
        const correctText = mode === 'recognition' ? entry.meaning : entry.word;
        const options = sprint.locator('[data-option]');
        const count = await options.count();
        let chosen = false;
        for (let index = 0; index < count; index += 1) {
          const text = (await options.nth(index).innerText()).replace(/^\d+\s*/, '').trim();
          if ((text === correctText) !== wrong) { await options.nth(index).click(); chosen = true; break; }
        }
        assert.equal(chosen, true, `an answerable option exists for ${entry.word}`);
      }

      turns.push({ kind: consolidation ? 'consolidation' : practice ? 'practice' : 'first-pass', mode, id: entry.id, word: entry.word });
      if (practice) practiceTurns += 1;
      if (!consolidation && !practice) firstPassTurns += 1;

      if (wrong) {
        const feedback = await sprint.locator('#feedback-area').innerText();
        assert.match(feedback, /Chưa đúng · Đáp án:/, 'a missed sprint word shows the answer');
        assert.match(feedback, /Đã xếp một lượt gõ lại/, 'the sprint queues a real corrective retry');
        assert.equal(await sprint.locator('#next-card').count(), 1);
        assert.equal(await sprint.locator('.handoff-strip').count(), 0,
          'a wrong answer is not carried away as a strip');
        const head = await sprint.locator('.flashcard-head').innerText();
        await sprint.waitForTimeout(2300);
        assert.equal(await sprint.locator('.flashcard-head').innerText(), head,
          'a wrong answer never advances itself');
        await sprint.locator('#next-card').click();
      } else if (consolidation || practice) {
        const feedback = await sprint.locator('#feedback-area').innerText();
        if (consolidation) {
          assert.match(feedback, /Củng cố đạt/,
            'the delayed check reports its own result instead of pretending to be a first pass');
        } else {
          assert.match(feedback, /Lượt luyện đã hoàn tất/);
        }
        assert.equal(await sprint.locator('#next-card').count(), 1,
          'a consolidation and a retry keep an explicit continue');
        await sprint.waitForTimeout(400);
        assert.equal(await sprint.locator('.summary').count(), 0,
          'practice and consolidation never hand off on their own');
        await sprint.locator('#next-card').click();
      } else {
        // Correct first-pass answer: the next card replaces it immediately and the
        // graded answer survives as a strip. No dwell timer, no extra click.
        const started = Date.now();
        const strip = sprint.locator('.handoff-strip');
        await strip.waitFor({ timeout: 2000 });
        assert.equal(Date.now() - started < 800, true,
          'the hand-off is immediate rather than a fixed dwell');
        assert.match(await strip.innerText(), /Đã trả lời đúng/);
        assert.equal(await sprint.locator('#next-card').count(), 0,
          'a correct sprint answer needs no continue control');
        assert.match(await sprint.locator('.page-header p').innerText(), /Học cấp tốc/);
      }
    }

    const firstPass = turns.filter(turn => turn.kind === 'first-pass');
    const consolidations = turns.filter(turn => turn.kind === 'consolidation');
    const practices = turns.filter(turn => turn.kind === 'practice');
    assert.equal(firstPassTurns, 10, 'the sprint graded all ten requested words, not seven');
    assert.deepEqual(firstPass.map(turn => turn.word), ordered.map(entry => entry.word),
      'all ten words receive their first graded retrieval in priority order');
    assert.equal(practiceTurns, 1, 'exactly one corrective retry was queued');
    assert.equal(practices[0].id, missed.id);
    assert.equal(consolidations.length, 10,
      'every word whose first pass was only recognition is checked again after other cards');
    assert.deepEqual([...new Set(consolidations.map(turn => turn.id))].sort(), ordered.map(entry => entry.id).sort(),
      'one consolidation per word, no duplicates and no invented word');
    assert.ok(consolidations.every(turn => turn.mode === 'recall'),
      'a recognised word is checked by recall, one level above the first pass');
    assert.equal(turns.length, 21, 'ten first passes, ten consolidations and one retry — no silently dropped turn');
    ordered.forEach((entry, index) => {
      const first = turns.findIndex(turn => turn.kind === 'first-pass' && turn.id === entry.id);
      const check = turns.findIndex(turn => turn.kind === 'consolidation' && turn.id === entry.id);
      assert.ok(check > first, `the consolidation of ${entry.word} comes after its own first pass`);
      // The last two checks fall near the end of the queue, where the full gap no
      // longer exists; the exact insertion distance is unit-tested on
      // queueConsolidation, and every check still waits behind the retry-queue tail.
      const requiredGap = index < ordered.length - 2 ? 3 : 1;
      assert.ok(check - first - 1 >= requiredGap,
        `the consolidation of ${entry.word} waits behind other cards`);
    });

    const sprintSummary = await sprint.locator('.summary').innerText();
    assert.match(sprintSummary, /10 từ/);
    assert.match(sprintSummary, /90%/);
    assert.match(sprintSummary, /Luyện lại: 1 đúng · 0 chưa đúng \/ 1 lượt/,
      'the correction is reported separately from first-pass accuracy');
    assert.match(sprintSummary, /Củng cố: 10 đúng · 0 chưa đúng \/ 10 lượt/,
      'the delayed retrieval is reported as its own evidence, never as first-pass accuracy');
    const sprintHistory = await sprint.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.history.v1')));
    assert.equal(sprintHistory.length, 1);
    assert.deepEqual(
      { total: sprintHistory[0].total, correct: sprintHistory[0].correct, wrong: sprintHistory[0].wrong, accuracy: sprintHistory[0].accuracy, mode: sprintHistory[0].mode },
      { total: 10, correct: 9, wrong: 1, accuracy: 90, mode: 'sprint' });
    const sprintProgress = await sprint.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.progress.v1')));
    for (const entry of ordered) {
      if (entry.id === missed.id) {
        assert.equal(sprintProgress[entry.id].wrongCount, entry.wrongCount + 1, 'the missed word was graded wrong once');
        assert.equal(sprintProgress[entry.id].correctCount, 0,
          'neither the corrective retry nor the consolidation adds a correct first pass');
        assert.equal(sprintProgress[entry.id].state, 'weak');
      } else {
        assert.equal(sprintProgress[entry.id].correctCount, 1, `${entry.word} was graded correct once`);
        assert.equal(sprintProgress[entry.id].wrongCount, entry.wrongCount,
          `${entry.word} kept its wrong count through the consolidation`);
        assert.equal(sprintProgress[entry.id].state, 'learning',
          'the consolidation does not advance the stored state on its own');
      }
    }
    const sprintSnapshot = await sprint.evaluate(() => ({ ...localStorage }));
    await sprint.reload();
    await sprint.locator('[data-session="sprint"]').waitFor();
    assert.deepEqual(await sprint.evaluate(() => ({ ...localStorage })), sprintSnapshot,
      'the sprint progress survives a reload unchanged');

    // Navigating away mid-sprint must not shift the queue, fabricate a finished
    // session or lose a graded answer, and the queued consolidation must still be
    // there when the learner returns.
    await sprint.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount: 40 - index * 2, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
    });
    await sprint.reload();
    await sprint.locator('[data-session="sprint"]').waitFor();
    await sprint.locator('[data-session="sprint"]').click();
    const navPlan = await sprint.evaluate(() => {
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      return data.map(entry => ({ id: entry.id, word: entry.word, meaning: entry.meaning }));
    });

    const gradeCard = async (entry, correct) => {
      const label = (await sprint.locator('.mode-label').innerText()).toLowerCase();
      if (label.includes('chính tả')) {
        await sprint.locator('#spelling-input').fill(correct ? entry.word : 'definitely not the word');
        await sprint.locator('#spelling-input').press('Enter');
        return;
      }
      const wantMeaning = label.includes('nhận diện');
      const options = sprint.locator('[data-option]');
      const count = await options.count();
      for (let index = 0; index < count; index += 1) {
        const text = (await options.nth(index).innerText()).replace(/^\d+\s*/, '').trim();
        const matched = navPlan.find(item => (wantMeaning ? item.meaning : item.word) === text);
        const isCorrect = Boolean(matched) && matched.id === entry.id;
        if (isCorrect === correct) { await options.nth(index).click(); return; }
      }
      throw new Error('no matching option for the navigation scenario');
    };

    // First card: answered correctly, so the sprint hands off instantly and the
    // delayed check for this word joins the queue.
    await gradeCard(navPlan[0], true);
    await sprint.locator('.handoff-strip').waitFor();
    assert.match(await sprint.locator('.handoff-strip').innerText(), new RegExp(navPlan[0].word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      'the graded word is carried onto the next card');
    assert.match(await sprint.locator('.page-header p').innerText(), /10 lượt còn lại/,
      'the queued consolidation is counted as a remaining turn');

    await sprint.locator('[data-view="dashboard"]').click();
    await sprint.waitForTimeout(600);
    assert.equal(await sprint.locator('.flashcard').count(), 0, 'the study card is no longer on screen');
    assert.equal(await sprint.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.history.v1') || '[]').length), 0,
      'navigating away does not finish or record the session');
    await sprint.locator('[data-view="learn"]').click();
    const navHeader = await sprint.locator('.page-header p').innerText();
    assert.match(navHeader, /Học cấp tốc · 10 từ đã xếp · 10 lượt còn lại/,
      'the queue advanced exactly once and is still the same session');
    assert.match(await sprint.locator('.handoff-strip').innerText(), /Đã trả lời đúng/,
      'the carried answer survives navigation inside the session');

    // Second card: answered wrong. Nothing may advance, and the panel must survive
    // a trip to another screen and back.
    const remainingBeforeMiss = Number((await sprint.locator('.page-header p').innerText()).match(/(\d+) lượt còn lại/)[1]);
    await gradeCard(navPlan[1], false);
    assert.match(await sprint.locator('#feedback-area').innerText(), /Chưa đúng/);
    const remainingAfterMiss = Number((await sprint.locator('.page-header p').innerText()).match(/(\d+) lượt còn lại/)[1]);
    assert.equal(remainingAfterMiss, remainingBeforeMiss + 2,
      'a miss adds exactly its corrective retry and its delayed check to the queue');
    const wrongPrompt = (await sprint.locator('.prompt').innerText()).trim();
    await sprint.locator('[data-view="search"]').click();
    await sprint.waitForTimeout(300);
    await sprint.locator('[data-view="learn"]').click();
    assert.equal((await sprint.locator('.prompt').innerText()).trim(), wrongPrompt,
      'an unanswered correction keeps its card');
    assert.match(await sprint.locator('#feedback-area').innerText(), /Chưa đúng/,
      'the graded answer was not lost while another screen was open');
    await sprint.locator('#next-card').click();
    const afterContinue = Number((await sprint.locator('.page-header p').innerText()).match(/(\d+) lượt còn lại/)[1]);
    assert.equal(afterContinue, remainingAfterMiss - 1,
      'the continue advances exactly one card and keeps the queued retry and check');
    await sprint.locator('#exit-session').click();
    assert.equal(await sprint.locator('.flashcard').count(), 0, 'exiting the sprint leaves no active card');

    // A skip rotates the queue, so the answer carried by the strip no longer
    // describes the card that came before the visible one. Regression: the strip
    // survived the rotation and labelled an unrelated word with an old verdict.
    await sprint.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount: 40 - index * 2, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
    });
    await sprint.reload();
    await sprint.locator('[data-session="sprint"]').waitFor();
    await sprint.locator('[data-session="sprint"]').click();
    await gradeCard(navPlan[0], true);
    await sprint.locator('.handoff-strip').waitFor();
    const carriedBeforeSkip = (await sprint.locator('.handoff-strip').innerText()).replace(/\s+/g, ' ').trim();
    assert.match(carriedBeforeSkip, new RegExp(navPlan[0].word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')),
      'the strip carries the word graded on the previous card');
    const promptBeforeSkip = (await sprint.locator('.prompt').innerText()).trim();
    await sprint.locator('#skip-card').click();
    assert.equal(await sprint.locator('.handoff-strip').count(), 0,
      'the carried answer is dropped when a skip breaks its adjacency');
    const promptAfterSkip = (await sprint.locator('.prompt').innerText()).trim();
    assert.notEqual(promptAfterSkip, promptBeforeSkip, 'skip moves the session to a different card');
    assert.equal(await sprint.locator('#feedback-area .feedback').count(), 0,
      'a skipped card shows no leftover feedback from the previous answer');
    assert.match(await sprint.locator('.page-header p').innerText(), /10 lượt còn lại/,
      'a skip rotates the queue without consuming a graded turn');
    await sprint.locator('#exit-session').click();

    // The shipped build identifies itself.
    await sprint.locator('[data-view="settings"]').click();
    assert.equal(await sprint.locator('#app-version').innerText(), declaredVersion());
    assert.deepEqual(sprintErrors, []);

    // Error -> intervening word -> typed corrective retrieval -> truthful summary.
    // A favourites session follows vocabulary order, so the card order is data, not
    // a constant: read the word on screen instead of assuming which id comes first
    // (an earlier version assumed 298 preceded 2 and silently graded the wrong word).
    await seed(['298', '2']);
    await startQuizFromIntroduction();
    const firstWord = (await page.locator('.prompt').innerText()).trim();
    const firstEntry = await entryFor(firstWord);
    assert.ok(firstEntry && ['2', '298'].includes(firstEntry.id), `unexpected first favourites card: ${firstWord}`);
    await page.locator(`[data-option]:not([data-option="${firstEntry.id}"])`).first().click();
    const failedProgress = (await read('progress'))[firstEntry.id];
    assert.equal(failedProgress.state, 'weak');
    assert.match(await page.locator('#feedback-area').innerText(), /Đã xếp một lượt gõ lại/);
    await next();
    const secondWord = (await page.locator('.prompt').innerText()).trim();
    assert.notEqual(secondWord, firstWord, 'the second card is the other favourite');
    await answer((await entryFor(secondWord)).id, true);
    await next();
    assert.match(await page.locator('.mode-label').innerText(), /Luyện lại.*Chính tả/i);
    assert.equal(await page.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '67');

    // Native Space on a focused favorite button must not reveal the answer.
    await page.locator('#favorite-card').focus();
    await page.keyboard.press('Space');
    assert.equal(await page.locator('.reveal').count(), 0);
    await page.locator('#favorite-card').click(); // Restore favorite.
    await page.locator('#theme-button').click();
    assert.equal(await page.locator('html').getAttribute('data-theme'), 'dark');
    assert.equal(await page.locator('meta[name="theme-color"]').getAttribute('content'), '#0d1526', 'the browser chrome follows the dark theme');
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator('.prompt').evaluate(el => getComputedStyle(el).color), 'rgb(238, 242, 250)');
    if (process.env.BROWSER_SCREENSHOT) await page.screenshot({ path: process.env.BROWSER_SCREENSHOT, fullPage: true });
    await page.setViewportSize({ width: 375, height: 812 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.equal(await page.locator('#spelling-input').isVisible(), true);
    await typeAnswer(firstWord);
    assert.deepEqual((await read('progress'))[firstEntry.id], failedProgress);
    await next();
    assert.match(await page.locator('.summary').innerText(), /50%/);
    assert.match(await page.locator('.summary').innerText(), /Luyện lại: 1 đúng · 0 chưa đúng \/ 1 lượt/);
    await history({ total: 2, correct: 1, wrong: 1, accuracy: 50 });
    await page.locator('#summary-dashboard').click();
    assert.match(await page.locator('.history').innerText(), /50%/);
    await page.reload();
    assert.deepEqual((await read('progress'))[firstEntry.id], failedProgress);
    assert.equal((await read('prefs')).darkMode, true);
    assert.deepEqual((await read('favorites')).sort(), ['2', '298']);
    assert.match(await page.locator('.session-grid--focus [data-session="due"]').innerText(), /1 từ/);

    // A genuinely due review becomes the recommended action; it is not filled with future cards.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '298': { id: '298', state: 'review', correctCount: 2, wrongCount: 0, streak: 2, lastReviewed: 0, nextReview: 0, interval: 1, ease: 2.5, difficulty: 0 }
      }));
    });
    await page.reload();
    await page.locator('.study-recommendation [data-session="due"]').waitFor();
    assert.match(await page.locator('.study-recommendation').innerText(), /1 từ đang đến hạn/);
    await page.locator('.study-recommendation [data-session="due"]').click();
    assert.match(await page.locator('.page-header').innerText(), /Ôn đến hạn · 1 từ đã xếp · 1 lượt còn lại/,
      'the session header reports the queued word count and the remaining turns');
    assert.equal(await page.locator('.first-look').count(), 0, 'the due review does not introduce a previously studied card');
    await page.locator('#exit-session').click();

    // Export and valid/invalid import preserve the post-session backup.
    await page.locator('[data-view="settings"]').click();
    assert.equal(await page.getByRole('combobox', { name: 'Giao diện', exact: true }).count(), 1, 'the theme choice has a learner-facing accessible name');
    assert.equal(await page.locator('#theme-setting option').count(), 3, 'system, light and dark are all selectable');
    assert.equal(await page.getByRole('checkbox', { name: 'Phím tắt bàn phím' }).count(), 1, 'the shortcut switch has a learner-facing accessible name');
    assert.equal(await page.getByRole('combobox', { name: 'Ngôn ngữ giao diện' }).count(), 1, 'the interface-language select has a name');
    assert.equal(await page.getByRole('combobox', { name: 'Số thẻ mặc định mỗi phiên' }).count(), 1, 'the session-size select has a name');
    const tabKey = engineLabel === 'webkit' ? 'Alt+Tab' : 'Tab';
    await page.keyboard.press(tabKey);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'settings-search', 'keyboard navigation reaches the settings search before the page controls');
    await page.keyboard.press(tabKey);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'language-setting', 'keyboard navigation continues from search to the interface-language selector');
    await page.keyboard.press(tabKey);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'theme-setting', 'keyboard navigation reaches the named theme selector');
    await page.keyboard.press(tabKey);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'keys-setting', 'keyboard navigation reaches the named shortcut switch');
    const switchFocus = await page.locator('#keys-setting').evaluate(input => ({
      visible: input.matches(':focus-visible'),
      outlineStyle: getComputedStyle(input.nextElementSibling).outlineStyle,
      outlineWidth: getComputedStyle(input.nextElementSibling).outlineWidth
    }));
    assert.deepEqual(switchFocus, { visible: true, outlineStyle: 'solid', outlineWidth: '3px' }, 'the hidden checkbox gives its visible switch a focus ring');
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#export-setting').click();
    const download = await downloadPromise;
    const backup = fs.readFileSync(await download.path());
    await page.locator('#import-setting').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: backup });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    const beforeBadImport = await page.evaluate(() => ({ ...localStorage }));
    await page.locator('#import-setting').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"app":"wrong"}') });
    await page.locator('.toast').filter({ hasText: 'Import thất bại' }).waitFor();
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), beforeBadImport);

    // Last-card failure gets exactly one retry; another failure cannot loop.
    await seed(['298']);
    await answer('298', false);
    const lastFailed = (await read('progress'))['298'];
    await page.keyboard.press('r'); // Already auto-queued: no duplicate.
    await typeAnswer('wrong');
    assert.deepEqual((await read('progress'))['298'], lastFailed);
    await next();
    assert.match(await page.locator('.summary').innerText(), /Luyện lại: 0 đúng · 1 chưa đúng \/ 1 lượt/);
    await history({ total: 1, correct: 0, wrong: 1, accuracy: 0 });

    // An all-correct session ends without adding practice.
    await seed(['298']);
    await answer('298', true);
    await next();
    assert.doesNotMatch(await page.locator('.summary').innerText(), /Luyện lại:/);
    await history({ total: 1, correct: 1, wrong: 0, accuracy: 100 });

    // Optional R after a correct answer also stays practice-only.
    await seed(['298']);
    await answer('298', true);
    const correctProgress = (await read('progress'))['298'];
    await page.keyboard.press('r');
    await typeAnswer('wrong');
    assert.deepEqual((await read('progress'))['298'], correctProgress);
    await next();
    await history({ total: 1, correct: 1, wrong: 0, accuracy: 100 });

    // Multiple errors queue one practice turn each in the order they were missed;
    // skipping a practice card defers it behind the next pending one instead of
    // adding another turn.
    await seed(['298', '2']);
    const missedCards = [];
    for (let index = 0; index < 2; index += 1) {
      await startQuizFromIntroduction();
      const card = await currentEntry(['298', '2']);
      assert.equal(missedCards.some(missed => missed.id === card.id), false, 'each card is missed once');
      missedCards.push(card);
      await page.locator(`[data-option]:not([data-option="${card.id}"])`).first().click();
      await next();
    }
    const practiceHead = await page.locator('.flashcard-head').innerText();
    assert.equal((await currentEntry(['298', '2'])).id, missedCards[0].id,
      'the first practice turn belongs to the first missed word');
    await page.locator('#skip-card').click();
    assert.equal((await currentEntry(['298', '2'])).id, missedCards[1].id,
      'skipping a practice card shows the other pending word instead of repeating the same card');
    // The turn counter is what must not change on a skip; the CEFR badge in the
    // head legitimately follows the rotated card (the two seeded words sit at
    // different levels), so compare the counter, not the whole head text.
    const counterNow = (await page.locator('.flashcard-head .card-counter').innerText()).replace(/\s+/g, ' ').trim();
    const counterBefore = practiceHead.replace(/\s+/g, ' ').trim().match(/^\d+ \/ \d+ lượt · \d+ còn lại/)?.[0];
    assert.equal(counterNow, counterBefore, 'a skip rotates the practice card without adding a turn');
    await typeAnswer(missedCards[1].word);
    await next();
    assert.equal((await currentEntry(['298', '2'])).id, missedCards[0].id,
      'the skipped word still gets exactly one practice turn of its own');
    await typeAnswer(missedCards[0].word);
    await next();
    assert.match(await page.locator('.summary').innerText(), /Luyện lại: 2 đúng · 0 chưa đúng \/ 2 lượt/);
    await history({ total: 2, correct: 0, wrong: 2, accuracy: 0 });

    // A never-studied word is introduced first, and the introduction is not an answer.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').click();
    assert.equal(await page.locator('#start-quiz').count(), 1, 'a new word opens on its introduction');
    assert.equal(await page.locator('[data-option]').count(), 0, 'the introduction must not offer an answer');
    assert.equal(await page.locator('.first-look').count(), 1);
    const introWord = (await page.locator('.prompt').innerText()).trim();
    const introEntry = await entryFor(introWord);
    assert.equal(await page.locator('.first-look-meaning strong').innerText(), introEntry.meaning);
    assert.match(await page.locator('.mode-label').innerText(), /Từ mới/i);
    await page.waitForFunction(() => document.activeElement.id === 'start-quiz', null, { timeout: 4000 });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'start-quiz', 'the introduction is keyboard-ready');
    assert.equal(await page.locator('[role="progressbar"]').getAttribute('aria-valuenow'), '0');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), null, 'reading an introduction writes no progress');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.streak.v1')), null, 'reading an introduction must not extend the streak');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.history.v1')), null);

    // The introduction is readable and operable on a small screen.
    await page.setViewportSize({ width: 375, height: 812 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'the introduction fits a 375px viewport');
    assert.equal(await page.locator('#start-quiz').isVisible(), true);
    assert.equal(await page.locator('.first-look-meaning strong').isVisible(), true);
    await page.setViewportSize({ width: 1280, height: 900 });

    // The document-level Space shortcut starts the quiz from the introduction.
    await pressSpaceShortcut();
    assert.equal(await page.locator('#start-quiz').count(), 0);
    assert.equal(await page.locator('[data-option]').count(), 4);
    assert.equal(await page.locator('.first-look').count(), 0);

    // The four options are plausible: distinct texts sharing the headword's part of speech.
    const options = await page.evaluate(id => {
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent);
      const tokens = value => String(value ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
      const shares = (a, b) => { const right = new Set(tokens(b.pos)); return tokens(a.pos).some(token => right.has(token)); };
      const buttons = [...document.querySelectorAll('[data-option]')];
      const answer = data.find(item => item.id === id);
      return {
        ids: buttons.map(button => button.dataset.option),
        texts: buttons.map(button => button.querySelector('span:last-child').textContent.trim()),
        answerPos: answer.pos,
        peers: new Set(data.filter(item => item.id !== id
          && item.meaning.trim().toLowerCase() !== answer.meaning.trim().toLowerCase())
          .filter(item => shares(item, answer)).map(item => item.meaning.trim().toLowerCase())).size,
        distractors: buttons.map(button => button.dataset.option).filter(optionId => optionId !== id)
          .map(optionId => ({ pos: data.find(item => item.id === optionId).pos, shares: shares(data.find(item => item.id === optionId), answer) }))
      };
    }, introEntry.id);
    assert.equal(new Set(options.texts.map(text => text.toLowerCase())).size, 4, 'no option text is repeated');
    assert.equal(options.ids.filter(optionId => optionId === introEntry.id).length, 1, 'the answer appears exactly once');
    if (options.peers >= 3) {
      assert.equal(options.distractors.filter(distractor => distractor.shares).length, 3,
        `${introEntry.word} (${options.answerPos}): all three distractors share its part of speech`);
    }
    await page.locator(`[data-option="${introEntry.id}"]`).click();
    const introGraded = (await read('progress'))[introEntry.id];
    assert.equal(introGraded.state, 'learning');
    assert.equal(introGraded.correctCount, 1, 'the quiz after the introduction is the graded attempt');

    // Revealing an answer locks the options; only self-assessment may grade the card.
    await next();
    assert.equal(await page.locator('#start-quiz').count(), 1, 'the next never-studied word is introduced too');
    await page.locator('#start-quiz').click();
    const revealWord = (await page.locator('.prompt').innerText()).trim();
    const revealEntry = await entryFor(revealWord);
    assert.equal(await page.locator(`[data-option="${revealEntry.id}"]`).isEnabled(), true);
    const beforeReveal = structuredClone((await read('progress'))[revealEntry.id]);
    await page.keyboard.press(' ');
    assert.equal(await page.locator('.reveal').count(), 1);
    assert.equal(await page.locator('[data-option]:enabled').count(), 0, 'revealed options are locked');
    assert.equal(await page.locator('.option.locked').count(), 4, 'locked options are visually marked as inactive');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'reveal-correct', 'self-assessment takes focus after a reveal');
    assert.equal(await page.locator('#feedback-area').innerText(), '', 'nothing is graded by revealing');
    // Neither a click nor the 1–4 shortcut may answer a revealed card.
    await page.evaluate(id => document.querySelector(`[data-option="${id}"]`).click(), revealEntry.id);
    await page.keyboard.press('1');
    assert.equal(await page.locator('.reveal').count(), 1, 'the card is still waiting for self-assessment');
    assert.equal(await page.locator('#next-card').count(), 0);
    assert.deepEqual((await read('progress'))[revealEntry.id], beforeReveal, 'a revealed answer cannot be graded by selection');
    assert.equal(beforeReveal.state, 'new', 'the card was never studied before the reveal');
    await page.locator('#reveal-correct').click();
    assert.match(await page.locator('#feedback-area').innerText(), /tự đánh giá/);
    assert.equal((await read('progress'))[revealEntry.id].correctCount, 1, 'self-assessment grades the card');
    await next();

    // An introduced word is not introduced again when it returns in the same session.
    await seed(['298', '2', '3']);
    assert.equal(await page.locator('#start-quiz').count(), 1);
    await page.locator('#start-quiz').click();
    const gradedFirst = await currentEntry(['298', '2', '3']);
    await page.locator(`[data-option="${gradedFirst.id}"]`).click();
    await next();
    assert.equal(await page.locator('#start-quiz').count(), 1, 'the second never-studied word is introduced');
    await page.locator('#start-quiz').click();
    const introduced = await currentEntry(['298', '2', '3']);
    await page.locator('#skip-card').click();
    const rotated = await currentEntry(['298', '2', '3']);
    assert.notEqual(rotated.id, introduced.id, 'a skip moves on to another pending word');
    await page.locator('#skip-card').click();
    assert.equal((await currentEntry(['298', '2', '3'])).id, introduced.id,
      'the skipped word comes back later in the same session');
    assert.equal(await page.locator('#start-quiz').count(), 0, 'an introduced word is not introduced again in the same session');
    assert.equal(await page.locator('.first-look').count(), 0);
    assert.equal(await page.locator('[data-option]').count(), 4);

    // A revealed typed card locks its input as well, and practice stays practice.
    await seed(['298']);
    await page.locator('#start-quiz').click();
    await page.locator('[data-option]:not([data-option="298"])').first().click();
    await next();
    assert.equal(await page.locator('#spelling-input').isEnabled(), true);
    // Space is a normal character while typing, so reveal from the card shortcut.
    await pressSpaceShortcut();
    assert.equal(await page.locator('#spelling-input').isDisabled(), true, 'a revealed spelling card cannot be typed into');
    assert.equal(await page.locator('.reveal').count(), 1);
    await page.locator('#reveal-wrong').click();
    assert.match(await page.locator('#feedback-area').innerText(), /tự đánh giá/);
    await next();
    assert.match(await page.locator('.summary').innerText(), /Luyện lại: 0 đúng · 1 chưa đúng \/ 1 lượt/);
    await history({ total: 1, correct: 0, wrong: 1, accuracy: 0 });

    // The introduction is not persisted: a reload mid-session re-introduces the word.
    await seed(['298']);
    assert.equal(await page.locator('#start-quiz').count(), 1);
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    assert.equal(await page.locator('#start-quiz').count(), 1, 'an ungraded new word is introduced again after a reload');

    // The only record with an example sentence is asked as cloze, and no option is a
    // word that is already printed in that sentence (ID 448, 'Menial task').
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['448']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '448': { id: '448', state: 'learning', correctCount: 3, wrongCount: 0, streak: 3, lastReviewed: 0, nextReview: 0, interval: 1, ease: 2.5, difficulty: 0 }
      }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    assert.match(await page.locator('.mode-label').innerText(), /ĐIỀN VÀO NGỮ CẢNH/i);
    assert.match(await page.locator('.prompt').innerText(), /_____/);
    const clozeOptions = await page.locator('[data-option] > span:last-child').allInnerTexts();
    const sentence = await page.evaluate(() => {
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent);
      return data.find(item => item.id === '448').examples[0].en;
    });
    const printed = new Set(sentence.toLowerCase().split(/[^a-z']+/).filter(Boolean));
    for (const option of clozeOptions) {
      assert.equal(printed.has(option.trim().toLowerCase()), false,
        `"${option}" is already printed in the cloze sentence`);
    }

    // Existing saved progress is untouched: a scheduled card is never introduced.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '298': { id: '298', state: 'review', correctCount: 3, wrongCount: 0, streak: 2, lastReviewed: 0, nextReview: 0, interval: 5, ease: 2.4, difficulty: 0.2 }
      }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    assert.equal(await page.locator('#start-quiz').count(), 0, 'a card with existing progress is not reintroduced');
    assert.equal(await page.locator('[data-option]').count(), 4);
    assert.equal(await page.locator('.state-pill').innerText(), 'Ôn tập');
    assert.equal((await read('progress'))['298'].correctCount, 3);
    await page.locator('[data-option="298"]').click();
    const continued = (await read('progress'))['298'];
    assert.equal(continued.correctCount, 4, 'the stored counters keep growing from their old value');
    assert.equal(continued.wrongCount, 0);

    markPhase("Searching \"advers\" and favoriting a result must not reset the view.");
    // ---- Searching "advers" and favoriting a result must not reset the view.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-view="search"]').click();
    await page.locator('#search-field').fill('advers');
    await page.locator('#results .vocab-row').first().waitFor();
    const searchMetaBefore = await page.locator('#results .results-meta').innerText();
    const searchRowsBefore = await page.locator('#results .vocab-row').count();
    // Only headwords are separate records: a fixed-size expectation goes stale as
    // soon as a family member is merged into its headword (`Adversity` id 1 has been
    // folded into `Adverse` id 298 since beta7), so the expected count is derived.
    const searchMatches = await page.evaluate(() => JSON.parse(document.getElementById('vocabulary-data').textContent)
      .filter(entry => !entry.familyHead)
      .filter(entry => `${entry.word} ${entry.meaning}`.toLowerCase().includes('advers'))
      .map(entry => entry.word));
    assert.ok(searchMatches.length >= 1, 'the query matches at least one headword');
    assert.match(searchMetaBefore, new RegExp(`${searchMatches.length} kết quả · trang 1/1`),
      `the query matches its ${searchMatches.length} headword record(s)`);
    assert.equal(searchRowsBefore, searchMatches.length, 'the visible rows are the matching headwords');
    await page.locator('#sort-filter').selectOption('za');
    const targetWord = (await page.locator('#results .vocab-row .vocab-word').first().innerText()).trim();
    const targetEntry = await entryFor(targetWord);
    const targetRow = () => page.locator('#results .vocab-row').filter({ hasText: targetWord }).first();
    assert.equal(await targetRow().locator('.fav.active').count(), 0);

    await targetRow().locator('.fav').click();
    assert.equal(await page.locator('#search-field').inputValue(), 'advers', 'the active query survives a favorite toggle');
    assert.equal(await page.locator('#sort-filter').inputValue(), 'za', 'the sort order survives a favorite toggle');
    assert.equal(await page.locator('#state-filter').inputValue(), 'all', 'the state filter survives a favorite toggle');
    assert.equal(await page.locator('#pos-filter').inputValue(), 'all');
    assert.equal(await page.locator('#results .results-meta').innerText(), searchMetaBefore, 'the result count and page survive a favorite toggle');
    assert.equal(await page.locator('#results .vocab-row').count(), searchRowsBefore, 'the visible result set survives a favorite toggle');
    assert.equal(await targetRow().locator('.fav.active').count(), 1, 'the star shows the new favorite state');
    assert.deepEqual(await read('favorites'), [targetEntry.id], 'the favorite is persisted');

    await targetRow().locator('.fav').click();
    assert.equal(await page.locator('#search-field').inputValue(), 'advers', 'un-favoriting also keeps the query');
    assert.equal(await page.locator('#results .vocab-row').count(), searchRowsBefore);
    assert.deepEqual(await read('favorites'), []);
    await page.locator('#clear-search').click();

    markPhase("Reset and import end the running session instead of resurrecting it.");
    // ---- Reset and import end the running session instead of resurrecting it.
    await seed(['298', '2']);
    await page.locator('#start-quiz').click();
    assert.equal(await page.locator('.flashcard').count(), 1);
    await page.locator('[data-view="settings"]').click();
    // accepted by the page-level handler registered at creation
    await page.locator('#reset-setting').click();
    await page.locator('.toast').filter({ hasText: 'Đã xóa dữ liệu học' }).waitFor();
    await page.locator('[data-view="learn"]').click();
    assert.equal(await page.locator('.session-grid--focus').count(), 1, 'reset returns to the session chooser');
    assert.equal(await page.locator('.flashcard').count(), 0, 'a reset session is not resurrected');
    assert.equal(await page.locator('#exit-session').count(), 0);
    assert.equal(await page.locator('.prompt').count(), 0);
    assert.equal((await read('progress'))['298'].correctCount, 0);

    await seed(['298', '2']);
    await page.locator('#start-quiz').click();
    const importPrompt = (await page.locator('.prompt').innerText()).trim();
    await page.locator('[data-view="settings"]').click();
    const activeDownload = page.waitForEvent('download');
    await page.locator('#export-setting').click();
    const activeBackup = fs.readFileSync(await (await activeDownload).path());
    // Give the device something to lose. The prompt is gated on loss, so an assertion that it fired is only
    // meaningful once a graded answer exists -- against an untouched profile the correct behaviour is to
    // import without asking, which is the other scenario below.
    await page.locator('[data-view="learn"]').click();
    await page.locator('.flashcard').first().waitFor();
    await gradeCurrentCard();
    await page.locator('[data-view="settings"]').click();
    const dialogsBefore = dialogAnswers.length;
    await page.locator('#import-setting').setInputFiles({ name: 'active.json', mimeType: 'application/json', buffer: activeBackup });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    // The prompt is the feature. Asserting it fired here -- on the page, through a real confirm() -- is
    // what keeps a future refactor from quietly dropping the gate while the import still succeeds.
    assert.equal(dialogAnswers.length, dialogsBefore + 1, 'the backup import asked before overwriting');
    assert.equal(dialogAnswers[dialogAnswers.length - 1], 'confirm');
    await page.locator('[data-view="learn"]').click();
    assert.equal(await page.locator('.session-grid--focus').count(), 1, 'import returns to the session chooser');
    assert.equal(await page.locator('.flashcard').count(), 0, 'an imported bundle does not continue the previous session');
    assert.equal(importPrompt.length > 0, true);

    markPhase("ID 448 shows its canonical meaning and labels the retained old wording.");
    // ---- ID 448 shows its canonical meaning and labels the retained old wording.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['448']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    const menial = await entryFor('Menial task');
    assert.equal(menial.meaning, 'công việc tay chân tầm thường, ít được coi trọng', 'the canonical meaning is unchanged');
    assert.equal(menial.notes, 'Previous app definition (data/vocabulary.json): công việc lao dịch, tay chân vất vả, ít được coi trọng');
    const introduction = await page.locator('.first-look').innerText();
    assert.ok(introduction.includes(menial.meaning), 'the introduction shows the canonical meaning');
    assert.match(introduction, /Nghĩa của phiên bản ứng dụng trước/);
    assert.match(introduction, /chỉ tham chiếu lịch sử; không phải nghĩa hiện tại/);
    assert.equal(/Previous app definition/.test(introduction), false, 'the internal marker is not learner-facing');
    assert.equal(/Ghi chú \/ phân biệt \/ nguồn/.test(introduction), false, 'the historical gloss is not filed as an ordinary note');
    await page.locator('#start-quiz').click();
    assert.equal(await page.getByRole('group', { name: 'Chọn nghĩa tiếng Việt' }).count(), 1);
    await page.locator('[data-option="448"]').click();
    await page.locator('#next-card').waitFor();
    const menialFeedback = await page.locator('#feedback-area').innerText();
    assert.ok(menialFeedback.includes(menial.meaning), 'the answer shows the canonical meaning');
    assert.match(menialFeedback, /Nghĩa của phiên bản ứng dụng trước/);
    assert.equal(/Previous app definition/.test(menialFeedback), false);
    assert.equal(/data\/vocabulary\.json/.test(menialFeedback), false);
    // The same label appears on the graded cloze card of an already-studied record.
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '448': { id: '448', state: 'learning', correctCount: 3, wrongCount: 0, streak: 3, lastReviewed: 0, nextReview: 0, interval: 1, ease: 2.5, difficulty: 0 }
      }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    assert.match(await page.locator('.mode-label').innerText(), /ĐIỀN VÀO NGỮ CẢNH/i);
    assert.equal(await page.getByRole('group', { name: 'Chọn từ tiếng Anh' }).count(), 1, 'cloze choices are a named English-word button group');
    assert.equal(await page.locator('.options').getAttribute('aria-label'), 'Chọn từ tiếng Anh');
    await page.locator('[data-option="448"]').click();
    await page.locator('#next-card').waitFor();
    const clozeFeedback = await page.locator('#feedback-area').innerText();
    assert.ok(clozeFeedback.includes(menial.meaning));
    assert.match(clozeFeedback, /Nghĩa của phiên bản ứng dụng trước \(chỉ tham chiếu lịch sử; không phải nghĩa hiện tại\)/);

    markPhase("The answer choices are a named button group, not a radio group.");
    // ---- The answer choices are a named button group, not a radio group.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').click();
    await page.locator('#start-quiz').click();
    assert.equal(await page.locator('[role="radiogroup"]').count(), 0, 'no radio-group role is used');
    assert.equal(await page.locator('input[type="radio"]').count(), 0);
    const optionGroup = page.getByRole('group', { name: 'Chọn nghĩa tiếng Việt' });
    assert.equal(await optionGroup.count(), 1, 'the choice group is named for what it contains');
    assert.equal(await page.locator('.options').getAttribute('role'), 'group');
    assert.equal(await optionGroup.getByRole('button').count(), 4);
    for (const label of await optionGroup.getByRole('button').allInnerTexts()) {
      assert.ok(label.trim().length > 0, 'every option button has an accessible name');
    }

    markPhase("Shortcuts belong to the visible card, not to a hidden session.");
    // ---- Shortcuts belong to the visible card, not to a hidden session.
    await seed(['298', '2']);
    await page.locator('#start-quiz').click();
    const hiddenPrompt = (await page.locator('.prompt').innerText()).trim();
    await page.locator('[data-view="search"]').click();
    await page.locator('#search-field').fill('advers');
    assert.equal(await page.locator('#results .vocab-row').count(), searchRowsBefore);
    await page.evaluate(() => document.activeElement.blur());
    const storageBeforeShortcuts = await page.evaluate(() => ({ ...localStorage }));
    for (const key of ['Space', '1', 'r', 'Enter']) await page.keyboard.press(key);
    assert.equal(await page.locator('#search-field').count(), 1, 'another view is not replaced by the hidden session');
    assert.equal(await page.locator('.flashcard').count(), 0);
    assert.equal(await page.locator('.reveal').count(), 0);
    assert.equal(await page.locator('#results .vocab-row').count(), searchRowsBefore, 'the typed query is untouched');
    await page.locator('[data-view="learn"]').click();
    assert.equal((await page.locator('.prompt').innerText()).trim(), hiddenPrompt, 'the hidden card was neither answered nor skipped');
    assert.equal(await page.locator('.reveal').count(), 0);
    assert.equal(await page.locator('#next-card').count(), 0);
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), storageBeforeShortcuts, 'the hidden card was not graded or rescheduled');

    markPhase("A chord belongs to the browser, never to the card (review round 2).");
    // ---- A chord belongs to the browser, never to the card (review round 2).
    // This drives the *registered* document keydown handler with real key presses,
    // so a regression that stops calling acceptsShortcutKey() fails here even if the
    // helper itself still returns the right answer. Ctrl+F used to add the current
    // word to the hard-word list, Ctrl+R queued a retry, and Shift+F / Shift+Space
    // did the same through a capital letter and a scroll-up chord.
    await seed(['298']);
    await startQuizFromIntroduction();
    const chordPrompt = (await page.locator('.prompt').innerText()).trim();
    const beforeChords = await page.evaluate(() => ({ ...localStorage }));
    const chords = [
      ['Control+F', 'find in page'], ['Control+R', 'reload'], ['Control+1', 'switch tab'],
      ['Control+Space', 'input method'], ['Alt+1', 'menu accelerator'],
      ['Shift+F', 'capital F'], ['Shift+R', 'capital R'], ['Shift+Space', 'scroll up'],
      ['Shift+Enter', 'modified submit'], ['Control+Shift+F', 'combined chord']
    ];
    for (const [chord, reason] of chords) {
      await page.evaluate(() => document.activeElement && document.activeElement.blur());
      await page.keyboard.press(chord);
      await page.waitForTimeout(60);
      assert.equal(await page.locator('.reveal').count(), 0, `${chord} (${reason}) must not reveal the answer`);
      assert.equal(await page.locator('#next-card').count(), 0, `${chord} (${reason}) must not grade the card`);
      assert.equal(await page.locator('#feedback-area').innerText(), '', `${chord} (${reason}) must not answer the card`);
      assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), beforeChords,
        `${chord} (${reason}) must leave learner storage untouched`);
    }
    // IME composition is the one guard the helper test cannot protect: a composing
    // keydown carries no modifier, so only the handler's use of acceptsShortcutKey()
    // decides whether it reaches the card. Dispatch it on the document the handler is
    // registered on, exactly as a real IME would.
    await page.evaluate(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', isComposing: true, bubbles: true }));
      document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', isComposing: true, bubbles: true }));
    });
    await page.waitForTimeout(60);
    assert.equal(await page.locator('.reveal').count(), 0, 'a composing key must not reveal the answer');
    assert.equal(await page.locator('#next-card').count(), 0, 'a composing key must not grade the card');
    assert.equal(await page.locator('#feedback-area').innerText(), '', 'a composing key must not answer the card');
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), beforeChords,
      'a composing key must leave learner storage untouched');
    assert.equal((await page.locator('.prompt').innerText()).trim(), chordPrompt, 'the card was neither answered nor skipped');
    // The plain keys the app documents still work on the same card.
    await page.keyboard.press('f');
    assert.deepEqual(await read('flagged'), ['298'], 'the unmodified f shortcut still flags the word');
    await page.keyboard.press('f');
    assert.deepEqual(await read('flagged'), []);
    await pressSpaceShortcut();
    assert.equal(await page.locator('.reveal').count(), 1, 'the unmodified Space shortcut still reveals');
    await page.locator('#reveal-correct').click();
    await next();

    markPhase("A backup file round-trips: export → wipe → import → export preserves data.");
    // ---- A backup file round-trips: export → wipe → import → export preserves data.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await seed(['298']);
    await answer('298', true);
    await next();
    await page.locator('.summary').waitFor();
    const stateAfterSession = await page.evaluate(() => ({ ...localStorage }));
    await page.locator('[data-view="settings"]').click();
    const roundTripDownload = page.waitForEvent('download');
    await page.locator('#export-setting').click();
    const roundTripFile = await roundTripDownload;
    assert.match(await roundTripFile.suggestedFilename(), /^chuyen-anh-progress-\d{4}-\d{2}-\d{2}\.json$/);
    const roundTripPath = await roundTripFile.path();
    const roundTripBundle = JSON.parse(fs.readFileSync(roundTripPath, 'utf8'));
    assert.equal(roundTripBundle.app, 'chuyen-anh-flashcard');
    assert.equal(roundTripBundle.version, 1);
    assert.equal(roundTripBundle.history.length, 1);
    assert.equal(roundTripBundle.history[0].total, 1);
    assert.equal(roundTripBundle.history[0].correct, 1);
    assert.deepEqual(roundTripBundle.favorites, ['298']);
    assert.equal(roundTripBundle.progress['298'].correctCount, 1);
    assert.equal(roundTripBundle.progress['298'].state, 'learning');
    assert.equal(typeof roundTripBundle.exportedAt, 'string');

    // Wipe the device, then restore from the file: the state must come back.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('[data-view="settings"]').click();
    await page.locator('#import-setting').setInputFiles({ name: 'roundTripBundle.json', mimeType: 'application/json', buffer: fs.readFileSync(roundTripPath) });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    await page.reload();
    const restored = await page.evaluate(() => ({ ...localStorage }));
    assert.deepEqual(restored, stateAfterSession, 'the restored device state must match the exported one');

    // Exporting the restored state again reproduces the same logical bundle.
    await page.locator('[data-view="settings"]').click();
    const secondDownload = page.waitForEvent('download');
    await page.locator('#export-setting').click();
    const secondBundle = JSON.parse(fs.readFileSync(await (await secondDownload).path(), 'utf8'));
    const stripVolatile = ({ exportedAt, ...rest }) => rest;
    assert.deepEqual(stripVolatile(secondBundle), stripVolatile(roundTripBundle), 'a repeated import/export must not mutate the bundle');

    // A roundTripBundle from a different application or version is refused without touching data.
    const beforeWrongVersion = await page.evaluate(() => ({ ...localStorage }));
    await page.locator('#import-setting').setInputFiles({ name: 'v2.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...roundTripBundle, version: 2 })) });
    await page.locator('.toast').filter({ hasText: 'Import thất bại' }).waitFor();
    assert.match(await page.locator('.toast').innerText(), /không đúng phiên bản/);
    assert.deepEqual(await page.evaluate(() => ({ ...localStorage })), beforeWrongVersion, 'a refused import changes nothing');

    markPhase("History keeps one retention window, so a roundTripBundle cannot drop sessions.");
    // ---- History keeps one retention window, so a roundTripBundle cannot drop sessions.
    const seededHistory = Array.from({ length: 50 }, (_, index) => ({
      date: new Date(Date.UTC(2026, 8, 1, 0, index)).toISOString(),
      total: 1, correct: 1, wrong: 0, accuracy: 100, mode: 'due', durationSec: 10
    }));
    await page.evaluate(entries => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.history.v1', JSON.stringify(entries));
    }, seededHistory);
    await page.reload();
    await page.locator('[data-session="favorites"]').click();
    await answer('298', true);
    await next();
    await page.locator('.summary').waitFor();
    const retained = await read('history');
    assert.equal(retained.length, 50, 'the newest session enters the window and the oldest leaves it');
    assert.equal(retained[retained.length - 1].mode, 'favorites', 'the session just finished is kept');
    assert.equal(retained[0].date, seededHistory[1].date, 'only the oldest entry is dropped');
    await page.locator('[data-view="settings"]').click();
    const retentionDownload = page.waitForEvent('download');
    await page.locator('#export-setting').click();
    const retentionBundle = JSON.parse(fs.readFileSync(await (await retentionDownload).path(), 'utf8'));
    assert.equal(retentionBundle.history.length, 50, 'the export contains exactly the retained window');
    // Restoring that roundTripBundle keeps every session it contains.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-view="settings"]').click();
    await page.locator('#import-setting').setInputFiles({ name: 'retention.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(retentionBundle)) });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    await page.reload();
    const restoredHistory = await read('history');
    assert.equal(restoredHistory.length, 50, 'no session is lost when the roundTripBundle is restored');
    assert.deepEqual(restoredHistory, retentionBundle.history);


    markPhase("English interface: the note that explains a turn is interface copy and");
    // ---- English interface: the note that explains a turn is interface copy and
    // must be translated. Regression: it was rendered inside `.sub-prompt`, which
    // the localizer protects because it also carries prompt content, so an English
    // learner read a Vietnamese sentence. Ten weak words keep the queue at exactly
    // ten, so the first word's delayed check arrives after four turns.
    const englishPlan = await page.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount: 40 - index, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: false, darkMode: false }));
      localStorage.setItem('chuyen-anh.language.v1', 'en');
      return data.map(entry => ({ word: entry.word, meaning: entry.meaning }));
    });
    await page.reload();
    await page.locator('[data-session="sprint"]').waitFor();
    await page.locator('[data-session="sprint"]').click();
    assert.match(await page.locator('.mode-label').innerText(), /RECOGNITION/i,
      'an English sprint card shows an English retrieval label');
    let englishCheck = null;
    for (let turn = 0; turn < 6 && !englishCheck; turn += 1) {
      const label = await page.locator('.mode-label').innerText();
      if (/CONSOLIDATION/i.test(label)) {
        // Read the explanatory paragraph through either class so a regression is
        // reported as untranslated copy instead of a locator timeout.
        const noteHolder = await page.locator('.turn-note').count() ? page.locator('.turn-note') : page.locator('.sub-prompt').last();
        const note = (await noteHolder.innerText()).trim();
        englishCheck = {
          note,
          translated: /^Consolidation turn: this word returns after a few other cards/.test(note),
          vietnamese: /[àáảãạăâđêôơư]/i.test(note.replace(/[·→]/g, '')),
          nested: await page.locator('.sub-prompt.turn-note').count()
        };
        break;
      }
      const prompt = (await page.locator('.prompt').innerText()).trim();
      const entry = englishPlan.find(item => item.word === prompt || item.meaning === prompt);
      assert.ok(entry, `the English card is one of the queued words: ${prompt}`);
      const options = page.locator('[data-option]');
      const wantMeaning = /RECOGNITION/i.test(label);
      let chosen = false;
      for (let index = 0; index < await options.count(); index += 1) {
        const text = (await options.nth(index).innerText()).replace(/^\d+\s*/, '').trim();
        if (text === (wantMeaning ? entry.meaning : entry.word)) { await options.nth(index).click(); chosen = true; break; }
      }
      assert.equal(chosen, true, `an answerable option exists for ${entry.word} in the English interface`);
      await page.locator('.handoff-strip').waitFor({ timeout: 2000 });
    }
    assert.ok(englishCheck, 'the delayed check of the first word appeared inside six turns');
    assert.equal(englishCheck.translated, true,
      `the consolidation note is translated in the English interface: ${englishCheck.note}`);
    assert.equal(englishCheck.vietnamese, false,
      `the translated note keeps no Vietnamese copy: ${englishCheck.note}`);
    assert.equal(englishCheck.nested, 0,
      'interface copy is not rendered inside the protected prompt class');
    // Leave the device in the default interface language for the scenarios below.
    await page.evaluate(() => localStorage.removeItem('chuyen-anh.language.v1'));
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();

    markPhase("Scope A (beta4 follow-up): the card-footer keyboard hints are interface");
    // ---- Scope A (beta4 follow-up): the card-footer keyboard hints are interface
    // copy, asserted as rendered behaviour on every turn kind. The static suite
    // checks the dictionary entries; this pins what the learner actually sees on
    // first-pass, hand-off, consolidation and first-look cards in English.
    const footerText = async () => (await page.locator('.card-footer span').last().innerText()).replace(/\s+/g, ' ').trim();
    await page.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 10);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount: 40 - index, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: false, darkMode: false }));
      localStorage.setItem('chuyen-anh.language.v1', 'en');
    });
    await page.reload();
    await page.locator('[data-session="sprint"]').waitFor();
    await page.locator('[data-session="sprint"]').click();
    const footerPlan = await page.evaluate(() => JSON.parse(document.getElementById('vocabulary-data').textContent)
      .filter(entry => !entry.familyHead)
      .slice(0, 10).map(entry => ({ word: entry.word, meaning: entry.meaning })));
    assert.equal(await footerText(), 'Space reveal · Enter next',
      `the English first-pass footer is complete: "${await footerText()}"`);
    let footerSawConsolidation = null;
    for (let turn = 0; turn < 8 && !footerSawConsolidation; turn += 1) {
      const label = await page.locator('.mode-label').innerText();
      if (/CONSOLIDATION/i.test(label)) {
        footerSawConsolidation = await footerText();
        break;
      }
      const prompt = (await page.locator('.prompt').innerText()).trim();
      const entry = footerPlan.find(item => item.word === prompt || item.meaning === prompt);
      const options = page.locator('[data-option]');
      // Recognition shows the English word, so the options are the meanings.
      const wantMeaning = footerPlan.some(item => item.word === prompt);
      for (let index = 0; index < await options.count(); index += 1) {
        const text = (await options.nth(index).innerText()).replace(/^\d+\s*/, '').trim();
        if (text === (wantMeaning ? entry.meaning : entry.word)) { await options.nth(index).click(); break; }
      }
      await page.locator('.handoff-strip').waitFor({ timeout: 2000 });
      const nextLabel = await page.locator('.mode-label').innerText();
      if (!/CONSOLIDATION/i.test(nextLabel)) {
        assert.equal(await footerText(), 'Space reveal · Enter next',
          'the hand-off card keeps the complete English hint');
      }
    }
    assert.equal(footerSawConsolidation, 'Consolidation turn · Space reveal',
      `the consolidation footer is fully English: "${footerSawConsolidation}"`);
    await page.locator('#exit-session').click();
    // The first-look footer.
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['3']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '3': { id: '3', state: 'new', correctCount: 0, wrongCount: 0, streak: 0, lastReviewed: null, nextReview: Date.now(), interval: 0, ease: 2.5, difficulty: 0 }
      }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').waitFor();
    await page.locator('[data-session="favorites"]').click();
    assert.match(await page.locator('.mode-label').innerText(), /NEW/i,
      'a never-studied favorite opens on its introduction');
    assert.equal(await footerText(), 'Enter start quiz',
      `the first-look footer is fully English: "${await footerText()}"`);
    await page.locator('#start-quiz').click();
    assert.equal(await footerText(), 'Space reveal · Enter next',
      'after the introduction the footer returns to the graded-card hint');
    await page.locator('#exit-session').click();
    await page.evaluate(() => localStorage.removeItem('chuyen-anh.language.v1'));

    markPhase("Scope B (beta4 follow-up): the daily streak is written by first-pass");
    // ---- Scope B (beta4 follow-up): the daily streak is written by first-pass
    // CORRECT turns only (README L127: "Chuỗi ngày vẫn chỉ tính lượt trả lời
    // đúng ở lần đầu"), and a first-look introduction writes nothing. The static suite
    // pins the code shape; this scenario makes the contract observable at runtime
    // by moving the clock across midnight so the first turn answered on the new
    // day is a consolidation. Only streak writes that change the stored value are
    // counted: the generic persist() rewrites an unchanged streak alongside
    // progress, and only updateStreak() can alter the value itself.
    const streakDateKey = () => page.evaluate(() => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    });
    const readStreak = () => page.evaluate(() => ({
      writes: window.__streakWrites,
      streak: JSON.parse(localStorage.getItem('chuyen-anh.streak.v1') || 'null')
    }));
    await page.addInitScript(() => {
      window.__streakWrites = 0;
      const nativeSetItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key === 'chuyen-anh.streak.v1' && this.getItem(key) !== value) window.__streakWrites += 1;
        return nativeSetItem.call(this, key, value);
      };
    });
    await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'));
    await page.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 4);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id, state: 'weak', correctCount: 0, wrongCount: 40 - index, streak: 0,
          lastReviewed: now - 86400000, nextReview: now - 3600000,
          interval: 0, ease: 2.3, difficulty: 0.5
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: false, darkMode: false }));
      localStorage.setItem('chuyen-anh.streak.v1', JSON.stringify({ current: 2, longest: 5, lastDate: '2026-10-19' }));
    });
    await page.reload();
    await page.locator('[data-session="sprint"]').waitFor();
    await page.locator('[data-session="sprint"]').click();
    const streakPlan = await page.evaluate(() => JSON.parse(document.getElementById('vocabulary-data').textContent)
      .filter(entry => !entry.familyHead)
      .slice(0, 4).map(entry => ({ id: entry.id, word: entry.word, meaning: entry.meaning })));
    const streakAnswer = async plan => {
      const prompt = (await page.locator('.prompt').innerText()).trim();
      const entry = plan.find(item => item.word === prompt || item.meaning === prompt);
      assert.ok(entry, `the streak scenario card is a seeded word: ${prompt}`);
      const options = page.locator('[data-option]');
      const wantMeaning = plan.some(item => item.word === prompt);
      for (let index = 0; index < await options.count(); index += 1) {
        const text = (await options.nth(index).innerText()).replace(/^\d+\s*/, '').trim();
        if (text === (wantMeaning ? entry.meaning : entry.word)) { await options.nth(index).click(); return; }
      }
      throw new Error('no option matched in the streak scenario');
    };
    // Day one (2026-10-20): four correct first passes. Exactly one write.
    for (let index = 0; index < 4; index += 1) {
      await streakAnswer(streakPlan);
      await page.locator('.handoff-strip').waitFor({ timeout: 3000 });
    }
    let streakState = await readStreak();
    assert.equal(streakState.writes, 1, 'the first graded turn of the day writes the streak once');
    assert.equal(streakState.streak.current, 3, 'the streak continues from the seeded value');
    assert.equal(streakState.streak.lastDate, '2026-10-20');
    // Day two begins without a reload. The first turn answered on the new day is
    // word 1's delayed consolidation.
    await page.clock.setFixedTime(new Date('2026-10-21T12:00:00Z'));
    assert.equal(await streakDateKey(), '2026-10-21', 'the shifted clock really crossed midnight');
    for (let index = 0; index < 4; index += 1) {
      assert.match((await page.locator('.mode-label').innerText()).toLowerCase(), /củng cố/,
        'the new day opens with the delayed checks');
      await streakAnswer(streakPlan);
      await page.locator('#next-card').click();
      if (index === 0) {
        streakState = await readStreak();
        assert.equal(streakState.writes, 1,
          'a consolidation turn must not write the daily streak, even across midnight');
      }
    }
    streakState = await readStreak();
    assert.equal(streakState.writes, 1, 'an all-consolidation day leaves the streak untouched');
    assert.equal(streakState.streak.lastDate, '2026-10-20', 'the recorded day is still the previous day');
    assert.equal(streakState.streak.current, 3, 'the consolidation did not extend the streak');
    // Day three: the first graded turn is a wrong first pass (a favourites
    // session on an already-studied word is a first-pass turn, not a practice
    // turn). README counts only first-pass CORRECT answers, so it writes
    // nothing and the streak day stands.
    await page.clock.setFixedTime(new Date('2026-10-22T12:00:00Z'));
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '298': { id: '298', state: 'learning', correctCount: 2, wrongCount: 0, streak: 2, lastReviewed: now, nextReview: now + 3600000, interval: 1, ease: 2.5, difficulty: 0 }
      }));
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
    });
    await page.reload(); // the write counter restarts with the document
    await page.locator('[data-session="favorites"]').waitFor();
    await page.locator('[data-session="favorites"]').click();
    await page.locator('#spelling-input').fill('wrong on purpose');
    await page.locator('#submit-answer').click();
    assert.match(await page.locator('#feedback-area').innerText(), /Chưa đúng/);
    streakState = await readStreak();
    assert.equal(streakState.writes, 0, 'a wrong first pass records no streak day');
    assert.equal(streakState.streak.lastDate, '2026-10-20', 'the wrong answer leaves the streak day unchanged');
    assert.equal(streakState.streak.current, 3, 'a wrong first pass never extends the run');
    await page.locator('#exit-session').click();
    // Day five: a first-look introduction is not a graded turn and records
    // nothing; the first real answer of the day does.
    await page.clock.setFixedTime(new Date('2026-10-24T12:00:00Z'));
    await page.evaluate(() => {
      const now = Date.now();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        '2': { id: '2', state: 'new', correctCount: 0, wrongCount: 0, streak: 0, lastReviewed: null, nextReview: now, interval: 0, ease: 2.5, difficulty: 0 }
      }));
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['2']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
    });
    await page.reload();
    await page.locator('[data-session="favorites"]').waitFor();
    await page.locator('[data-session="favorites"]').click();
    assert.ok(await page.locator('#start-quiz').count(), 'the new word opens on its introduction');
    const progressBeforeIntro = await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1'));
    assert.equal((await readStreak()).writes, 0, 'rendering an introduction writes no streak');
    await page.locator('#start-quiz').click();
    assert.equal((await readStreak()).writes, 0, 'starting the quiz is still not an answer');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), progressBeforeIntro,
      'the introduction records no progress');
    const introCard = await page.evaluate(() => {
      const entry = JSON.parse(document.getElementById('vocabulary-data').textContent).find(item => item.id === '2');
      return { word: entry.word, meaning: entry.meaning };
    });
    await streakAnswer([introCard]);
    streakState = await readStreak();
    assert.equal(streakState.writes, 1, 'the first real answer of the day records the day');
    assert.equal(streakState.streak.current, 1, 'a skipped day resets the run before this answer');


    markPhase("A blank spelling submission is not a graded attempt. (dev3 regression)");
    // ---- A blank spelling submission is not a graded attempt. (dev3 regression)
    async function seedSpellingCard() {
      await page.evaluate(() => {
        localStorage.clear();
        localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298']));
        // rc10: favourites obey the CEFR filter, and this fixture's starred words
        // are unclassified, so the fixture must select every level including Unclassified.
        localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
        localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
          '298': { id: '298', state: 'learning', correctCount: 2, wrongCount: 0, streak: 2, lastReviewed: 0, nextReview: 0, interval: 1, ease: 2.5, difficulty: 0 }
        }));
      });
      await page.reload();
      await page.locator('[data-session="favorites"]').click();
      assert.match(await page.locator('.mode-label').innerText(), /Chính tả/i,
        'the seeded counters lead the only card to a spelling question');
    }
    async function revealFromKeyboard() {
      await page.locator('#spelling-input').focus();
      await pressSpaceShortcut();
    }
    await seedSpellingCard();
    const beforeBlank = (await read('progress'))['298'];
    await page.locator('#submit-answer').click();
    await page.locator('.toast').filter({ hasText: 'Hãy nhập câu trả lời trước khi xác nhận.' }).waitFor();
    assert.equal(await page.locator('#feedback-area').innerText(), '', 'a blank submission produces no graded feedback');
    assert.equal(await page.locator('#next-card').count(), 0, 'a blank submission does not advance the session');
    await page.locator('#spelling-input').fill('   ');
    await page.locator('#spelling-input').press('Enter');
    assert.deepEqual((await read('progress'))['298'], beforeBlank,
      'blank and whitespace-only submissions change no progress');
    await typeAnswer('Adverse');
    assert.equal((await read('progress'))['298'].correctCount, beforeBlank.correctCount + 1,
      'a real submission still grades exactly once');
    await next();

    markPhase("Self-assessment grades exactly once, even when activated twice. (dev3 regression)");
    // ---- Self-assessment grades exactly once, even when activated twice. (dev3 regression)
    await seedSpellingCard();
    await revealFromKeyboard();
    await page.locator('#reveal-correct').waitFor();
    const beforeSelfGrade = (await read('progress'))['298'];
    await page.locator('#reveal-correct').evaluate(element => { element.click(); element.click(); });
    await page.waitForTimeout(50);
    const afterSelfGrade = (await read('progress'))['298'];
    assert.equal(afterSelfGrade.correctCount, beforeSelfGrade.correctCount + 1,
      'double-activating self-assessment cannot grade the same turn twice');
    assert.equal(afterSelfGrade.streak, beforeSelfGrade.streak + 1, 'the streak advances once per graded turn');
    assert.equal(await page.locator('#next-card').count(), 1, 'one turn produces one feedback panel');

    markPhase("A revealed card cannot be skipped past its self-assessment. (dev3 regression)");
    // ---- A revealed card cannot be skipped past its self-assessment. (dev3 regression)
    await seedSpellingCard();
    await revealFromKeyboard();
    await page.locator('#reveal-correct').waitFor();
    assert.equal(await page.locator('#skip-card').isDisabled(), true,
      'the self-assessment lock also disables skipping the revealed card');
    assert.equal(await page.locator('#exit-session').isEnabled(), true, 'leaving the session stays possible');
    assert.deepEqual((await read('progress'))['298'],
      { id: '298', state: 'learning', correctCount: 2, wrongCount: 0, streak: 2, lastReviewed: 0, nextReview: 0, interval: 1, ease: 2.5, difficulty: 0 },
      'revealing and locking writes nothing to progress');

    markPhase("beta4 regressions (Scopes A, B, E, F) on live Chromium page before quota-failure scenario");
    // ---- beta4 regressions (Scopes A, B, E, F) on live Chromium page before quota-failure scenario
    {
      const netRequests = [];
      const onNetReq = req => {
        if (!req.url().startsWith(`http://127.0.0.1:${server.address().port}`) && !req.url().startsWith('blob:') && !req.url().startsWith('data:')) {
          netRequests.push(req.url());
        }
      };
      page.on('request', onNetReq);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.clock.setFixedTime(new Date('2026-10-20T12:00:00Z'));
      await page.evaluate(() => {
        localStorage.clear();
        localStorage.setItem('chuyen-anh.language.v1', 'en');
        localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298', '2']));
        // rc10: favourites obey the CEFR filter, and this fixture's starred words
        // are unclassified, so the fixture must select every level including Unclassified.
        localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      });
      await page.reload();
      await page.locator('[data-session="favorites"]').waitFor();

      // Scope E: unstudied favorite in English mode opens on First-Look with zero progress/streak storage writes
      await page.locator('[data-session="favorites"]').click();
      await page.locator('#start-quiz').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), null,
        'opening first-look in favorites mode writes zero progress to localStorage');
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.streak.v1')), null,
        'opening first-look writes zero streak to localStorage');

      // Scope A: Search view in English mode never corrupts real Vietnamese meanings containing UI tokens (Assimilate = "tiếp thu, đồng hóa")
      await page.locator('#exit-session').click();
      await page.locator('[data-view="search"]').click();
      await page.locator('#search-field').fill('Assimilate');
      await page.locator('#results .vocab-row').first().waitFor();
      assert.match(await page.locator('#results .vocab-row .vocab-meaning').first().innerText(), /tiếp thu, đồng hóa/,
        'English UI never corrupts Vietnamese vocabulary meanings containing "tiếp"');

      // Scope B.1 + B.2 + Scope A shortcut check in a real 5-word English Sprint session
      await page.evaluate(() => {
        const vocabData = JSON.parse(document.getElementById('vocabulary-data').textContent);
        const keep = vocabData.filter(entry => !entry.familyHead).slice(0, 5);
        const assim = vocabData.find(v => v.word === 'Assimilate');
        if (assim && !keep.some(v => v.id === assim.id)) keep[0] = assim;
        localStorage.clear();
        localStorage.setItem('chuyen-anh.language.v1', 'en');
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, darkMode: false, keyboardShortcuts: true }));
        document.getElementById('vocabulary-data').textContent = JSON.stringify(keep);
      });
      await page.evaluate(async () => {
        const mod = await import(URL.createObjectURL(new Blob([document.getElementById('app-script').textContent], { type: 'text/javascript' })));
        document.getElementById('app').innerHTML = '';
        await mod.createApp(document.getElementById('app'));
      });
      await page.locator('[data-session="sprint"]').click();
      const sprintTurnSeq = [];
      for (let guard = 0; guard < 25; guard += 1) {
        if (await page.locator('.summary').count()) break;
        if (await page.locator('#start-quiz').count()) {
          const flText = await page.locator('.first-look').innerText();
          assert.doesNotMatch(flText, /\bnext thu\b/i, 'First-look never mangles "tiếp thu" into "next thu"');
          await page.locator('#start-quiz').click();
        }
        const modeTxt = await page.locator('.mode-label').innerText();
        const promptTxt = (await page.locator('.prompt').innerText()).trim();
        const isConsol = /Consolidation/i.test(modeTxt);
        const footerTxt = await page.locator('.card-footer').innerText();
        assert.doesNotMatch(footerTxt, /\blật\b|\btiếp\b|\bLượt củng cố\b/i,
          `English card footer leaked Vietnamese UI text: ${footerTxt}`);
        sprintTurnSeq.push({ promptTxt, isConsol });
        if (isConsol) {
          const progBefore = await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1'));
          await page.evaluate(() => localStorage.setItem('chuyen-anh.streak.v1', JSON.stringify({ current: 4, longest: 4, lastDate: '2026-10-19' })));
          if (await page.locator('#spelling-input').count()) {
            await page.locator('#spelling-input').fill('wrong_answer');
            await page.locator('#submit-answer').click();
          } else {
            await page.locator('[data-option]').first().click();
          }
          await page.locator('#next-card').waitFor();
          const streakAfterConsol = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.streak.v1')));
          const progAfter = await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1'));
          assert.deepEqual(streakAfterConsol, { current: 4, longest: 4, lastDate: '2026-10-19' },
            'Answering a consolidation turn must never update streak');
          assert.equal(progAfter, progBefore, 'Answering a consolidation turn must never mutate stored progress');
          await page.locator('#next-card').click();
        } else {
          const rightId = await page.evaluate(() => {
            const p = document.querySelector('.prompt').innerText.trim();
            const vocabData = JSON.parse(document.getElementById('vocabulary-data').textContent);
            const match = vocabData.find(v => v.word === p || v.meaning === p);
            return match?.id;
          });
          await page.locator(`[data-option="${rightId}"]`).click();
        }
      }
      assert.equal(sprintTurnSeq.length, 10, '5-word consolidated sprint executes all 10 turns');
      const turnWords = await page.evaluate((seq) => {
        const vocabData = JSON.parse(document.getElementById('vocabulary-data').textContent);
        return seq.map(item => vocabData.find(v => v.word === item.promptTxt || v.meaning === item.promptTxt)?.id);
      }, sprintTurnSeq);
      for (const id of new Set(turnWords)) {
        const firstIdx = turnWords.indexOf(id);
        const consolIdx = turnWords.lastIndexOf(id);
        assert.ok(consolIdx - firstIdx - 1 >= 3, `5-word browser sprint achieved gap ${consolIdx - firstIdx - 1} (< 3) for word ${id}`);
      }
      assert.deepEqual(netRequests, [], 'Standalone app made zero external network requests');
      page.off('request', onNetReq);
    }


    markPhase("beta5: the priority configuration, all seven exercise types, skipped");
    // ---- beta5: the priority configuration, all seven exercise types, skipped
    // questions, hard words, XP/badges and the v1 backup contract are exercised
    // through the interface, in the learner's own workflow.
    const beta5Seed = await page.evaluate(() => {
      const now = Date.now();
      const data = JSON.parse(document.getElementById('vocabulary-data').textContent).filter(entry => !entry.familyHead).slice(0, 12);
      const progress = {};
      data.forEach((entry, index) => {
        progress[entry.id] = {
          id: entry.id,
          state: ['weak', 'learning', 'review', 'new'][index % 4],
          correctCount: index % 3,
          wrongCount: index % 4,
          streak: 1,
          lastReviewed: now - 86400000,
          nextReview: index % 2 ? now - 3600000 : now + 86400000 * 4,
          interval: 2,
          ease: 2.4,
          difficulty: 0.3
        };
      });
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      return data.map(entry => ({ id: entry.id, word: entry.word, meaning: entry.meaning }));
    });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    // The detailed controls live in a collapsed <details>; open it like a learner would.
    const openPriorityDetails = () => page.evaluate(() => document.querySelector('#priority-details')?.setAttribute('open', ''));
    await openPriorityDetails();
    assert.match(await page.locator('#priority-summary').innerText(), /\d+ từ đủ điều kiện/,
      'the priority panel reports the eligible pool before a session starts');
    assert.match(await page.locator('#priority-effective').innerText(), /Trọng tâm: /);
    // Disabling a group removes its words from the promised pool and is persisted.
    const beforeGroupOff = Number((await page.locator('#priority-summary').innerText()).match(/(\d+) từ đủ điều kiện/)[1]);
    await page.locator('#priority-config [data-group="review"]').click();
    const afterGroupOff = Number((await page.locator('#priority-summary').innerText()).match(/(\d+) từ đủ điều kiện/)[1]);
    assert.equal(afterGroupOff < beforeGroupOff, true, 'switching a group off shrinks the reported eligible count');
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.study.v1')))).groups.review, false,
      'the group choice is stored');
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    await openPriorityDetails();
    assert.equal(await page.locator('#priority-config [data-group="review"]').getAttribute('aria-pressed'), 'false',
      'the group choice survives a reload');
    await page.locator('#priority-config [data-group="review"]').click();
    // Focus visibly changes the allocation.
    await page.locator('#priority-config [data-focus="weak"]').click();
    assert.match(await page.locator('#priority-effective').innerText(), /Trọng tâm: Từ yếu hoặc thường sai/);
    // All eight exercise types, including the ones that are off by default.
    for (const type of ['cloze', 'match', 'flashcard', 'mc4']) {
      const chip = page.locator(`#priority-config [data-exercise="${type}"]`);
      if (await chip.getAttribute('aria-pressed') === 'false') await chip.click();
    }
    const storedConfig = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.study.v1')));
    assert.equal(Object.values(storedConfig.exercises).filter(Boolean).length, 8, 'every exercise type can be enabled');
    assert.equal(storedConfig.focus, 'weak');
    await page.locator('#priority-config #priority-size').selectOption('10');
    assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.study.v1')))).size, 10);

    await page.locator('[data-session="priority"]').click();
    await page.locator('.flashcard').waitFor();
    assert.match(await page.locator('.page-header').innerText(), /Phiên ưu tiên/);
    const seenExercises = new Set();
    const turnLog = [];
    let lastTurnSeq = null;
    let handled = 0;
    let skipChecked = false;
    let flagChecked = false;
    while (await page.locator('.summary').count() === 0) {
      handled += 1;
      assert.ok(handled < 60, 'the priority session terminates');
      // An introduction is the same turn as the question that follows it, so
      // it is confirmed before the turn is logged.
      if (await page.locator('#start-quiz').count()) {
        await page.locator('#start-quiz').click();
        continue;
      }
      const exercise = await page.locator('.flashcard').getAttribute('data-exercise');
      // A matching board re-renders after every pair, so the turn log records one
      // entry per turn (turnSeq) rather than one per paint.
      const turnSeq = await page.locator('.flashcard').getAttribute('data-turn-seq');
      if (turnSeq !== lastTurnSeq) {
        seenExercises.add(exercise);
        turnLog.push(exercise);
        lastTurnSeq = turnSeq;
      }
      if (!flagChecked) {
        await page.locator('#flag-card').click();
        flagChecked = true;
        assert.equal((await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.flagged.v1') || '[]'))).length, 1,
          'marking a hard word writes only the separate hard-word list');
        continue;
      }
      if (!skipChecked && await page.locator('#skip-card:enabled').count()) {
        const skippedWord = (await page.locator('.prompt').innerText()).trim();
        await page.locator('#skip-card').click();
        skipChecked = true;
        assert.match(await page.locator('.pending-row').innerText(), /Đã bỏ qua \(1\)/,
          'a skipped question is listed as pending');
        await page.locator('[data-return-id]').first().click();
        assert.equal((await page.locator('.prompt').innerText()).trim(), skippedWord,
          'a pending question can be reopened at the front of the queue');
        continue;
      }
      if (await page.locator('.match-board').count()) {
        // Keyboard parity: tiles are buttons, so Tab + Enter selects them.
        const target = await page.evaluate(() => {
          const vocab = JSON.parse(document.getElementById('vocabulary-data').textContent);
          const word = document.querySelector('[data-match-word]:not([disabled])');
          const entry = vocab.find(item => item.id === word.dataset.matchWord);
          const meaning = [...document.querySelectorAll('[data-match-meaning]:not([disabled])')]
            .find(node => node.textContent.trim() === entry.meaning.trim());
          return { word: word.dataset.matchWord, meaning: meaning?.dataset.matchMeaning };
        });
        assert.ok(target.meaning, 'each word tile has a matching meaning tile');
        await page.locator(`[data-match-word="${target.word}"]`).focus();
        await page.keyboard.press('Enter');
        await page.locator(`[data-match-meaning="${target.meaning}"]`).focus();
        await page.keyboard.press('Enter');
        await page.waitForTimeout(80);
        if (await page.locator('#next-card').count()) await page.locator('#next-card').click();
        continue;
      }
      if (await page.locator('#flip-card').count()) {
        await page.locator('#flip-card').click();
        assert.equal(await page.locator('.reveal').count(), 1, 'a flashcard reveals its own answer');
        assert.equal(await page.locator('[data-option]').count(), 0);
        await page.locator('#reveal-correct').click();
        continue;
      }
      if (await page.locator('#ambiguous-correct').count()) {
        await page.locator('#ambiguous-correct').click();
        continue;
      }
      if (await page.locator('#spelling-input').count()) {
        const label = await page.locator('.mode-label').innerText();
        const prompt = (await page.locator('.prompt').innerText()).trim();
        const entry = beta5Seed.find(item => item.word === prompt || item.meaning === prompt);
        const vi = /GÕ NGHĨA|Gõ nghĩa/.test(label);
        // Vietnamese diacritics are required: a folded spelling is not correct.
        if (vi) await page.locator('#spelling-input').fill('nghich canh');
        else await page.locator('#spelling-input').fill(entry ? entry.word : 'wrong');
        await page.locator('#submit-answer').click();
        if (vi) {
          const progress = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.progress.v1')));
          const wrongIds = Object.values(progress).filter(record => record.wrongCount > 0).map(record => record.id);
          assert.ok(wrongIds.length >= 1, 'a diacritic-free Vietnamese answer is graded, not ignored');
        }
        if (await page.locator('#next-card').count()) await page.locator('#next-card').click();
        continue;
      }
      if (await page.locator('[data-option]:enabled').count()) {
        await page.locator('[data-option]:enabled').first().click();
        if (await page.locator('#next-card').count()) await page.locator('#next-card').click();
        continue;
      }
      if (await page.locator('#next-card').count()) {
        await page.locator('#next-card').click();
        continue;
      }
    }
    assert.equal(seenExercises.size >= 4, true, `the mixed session uses several exercise types: ${[...seenExercises].join(',')}`);
    assert.equal(seenExercises.has('match'), true, 'the matching board appears in a mixed session');
    for (let index = 1; index < turnLog.length; index += 1) {
      assert.equal(turnLog[index] === 'match' && turnLog[index - 1] === 'match', false, 'two matching boards never sit together');
    }
    const summaryText = await page.locator('.summary').innerText();
    assert.match(summaryText, /XP nhận trong phiên/);
    assert.match(summaryText, /Huy hiệu/);
    assert.match(summaryText, /Dạng bài trong phiên/);
    const xpAfterSession = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.badges.v1') || '[]'));
    assert.ok(Array.isArray(xpAfterSession));
    // The hard word is listed in Settings and starts its own session.
    await page.locator('[data-view="settings"]').click();
    assert.equal(await page.locator('.flagged-row').count(), 1, 'the marked hard word is listed in the manage view');
    await page.locator('.flagged-row [data-unflag]').click();
    assert.equal(await page.locator('.flagged-row').count(), 0);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.flagged.v1'))), []);

    markPhase("A v1 file from an older build keeps this device's hard words and config.");
    // ---- A v1 file from an older build keeps this device's hard words and config.
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.flagged.v1', JSON.stringify(['3']));
    });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    const studyBeforeV1 = await page.evaluate(() => localStorage.getItem('chuyen-anh.study.v1'));
    await page.locator('[data-view="settings"]').click();
    const v1Bundle = {
      app: 'chuyen-anh-flashcard',
      version: 1,
      exportedAt: '2026-09-01T00:00:00.000Z',
      progress: {},
      prefs: { sessionSize: 20, keyboardShortcuts: true, darkMode: false },
      favorites: [],
      history: [],
      streak: { current: 0, longest: 0, lastDate: null }
    };
    await page.locator('#import-setting').setInputFiles({ name: 'v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(v1Bundle)) });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.flagged.v1'))), ['3'],
      'a v1 backup does not wipe the hard-word list');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.study.v1')), studyBeforeV1,
      'a v1 backup does not reset the study configuration');

    markPhase("Every new interface string is translated in the English interface.");
    // ---- Every new interface string is translated in the English interface.
    await page.evaluate(() => { localStorage.setItem('chuyen-anh.language.v1', 'en'); });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    const untranslated = async () => page.evaluate(() => {
      // The product name stays Vietnamese in both interfaces; everything else must translate.
      const protectedSelectors = '.exam-document, .exam-question-source, .vocab-word, .vocab-meaning, .vocab-pos, .vocabulary-metadata dd, .prompt, .option, .example em, .example span, .code, .brand-name, .brand-detail, .eyebrow--brand, .about-name, script, style';
      const vietnamese = /[àáảãạăâđêôơưèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;
      const found = [];
      const walk = node => {
        if (node.nodeType === 3) {
          const text = node.nodeValue.trim();
          if (text && !node.parentElement?.closest(protectedSelectors) && vietnamese.test(text)) found.push(text.slice(0, 90));
          return;
        }
        if (node.nodeType !== 1) return;
        for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
          const value = node.getAttribute?.(name);
          if (value && vietnamese.test(value)) found.push(`${name}=${value.slice(0, 60)}`);
        }
        for (const child of node.childNodes) walk(child);
      };
      walk(document.getElementById('app'));
      return [...new Set(found)];
    });
    assert.deepEqual(await untranslated(), [], 'the study home has no untranslated beta5 copy');
    await page.locator('[data-view="settings"]').click();
    assert.deepEqual(await untranslated(), [], 'Settings has no untranslated beta5 copy');
    await page.locator('[data-view="dashboard"]').click();
    assert.deepEqual(await untranslated(), [], 'the dashboard has no untranslated beta5 copy');
    await page.evaluate(() => localStorage.removeItem('chuyen-anh.language.v1'));
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();

    markPhase("beta6: a session always opens where the learner can see it, the XP a");
    // ---- beta6: a session always opens where the learner can see it, the XP a
    // summary reports is the XP that session earned, a typed answer survives the
    // star/flag toggles, sprints honour the timer, and a start that cannot run
    // explains itself instead of doing nothing.
    const answerEverything = async () => {
      for (let turn = 0; turn < 80; turn += 1) {
        if (await page.locator('.summary').count()) return;
        if (await page.locator('#next-card').count()) { await page.locator('#next-card').click(); await page.waitForTimeout(40); continue; }
        if (await page.locator('#start-quiz').count()) { await page.locator('#start-quiz').click(); await page.waitForTimeout(60); continue; }
        if (await page.locator('#flip-card').count()) { await page.locator('#flip-card').click(); await page.waitForTimeout(60); continue; }
        if (await page.locator('#reveal-correct').count()) { await page.locator('#reveal-correct').click(); await page.waitForTimeout(60); continue; }
        if (await page.locator('[data-option]:enabled').count()) { await page.locator('[data-option]:enabled').first().click(); await page.waitForTimeout(60); continue; }
        if (await page.locator('#spelling-input').count()) {
          await page.locator('#spelling-input').fill('not-the-answer');
          await page.locator('#submit-answer').click();
          await page.waitForTimeout(60);
          continue;
        }
        if (await page.locator('.match-board').count()) {
          for (let pair = 0; pair < 6; pair += 1) {
            const ids = await page.evaluate(() => [...document.querySelectorAll('[data-match-word]')]
              .filter(node => !node.disabled).map(node => node.dataset.matchWord));
            if (!ids.length) break;
            await page.locator(`[data-match-word="${ids[0]}"]`).click();
            await page.locator(`[data-match-meaning="${ids[0]}"]`).click();
            await page.waitForTimeout(50);
            if (await page.locator('#next-card').count()) break;
          }
          continue;
        }
        return;
      }
    };

    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('[data-view="settings"]').click();
    await page.locator('.setting-actions [data-session="priority"]').click();
    await page.waitForTimeout(400);
    assert.equal(await page.locator('.flashcard').count(), 1,
      'starting a priority session from Settings opens the card instead of doing nothing');
    assert.match(await page.locator('.nav-button.active').innerText(), /Học/,
      'the study view becomes the active view');
    await page.locator('#exit-session').click();

    // The summary's "XP earned" must equal the increase in the total XP, the gain must be bounded to what one 10-word session can earn, and the total the summary prints must equal the total the picker recomputes from the same persisted records with the app's own calculateXp -- that last pairing is the non-vacuity check, because a stale or invented total cannot satisfy it. A `xpGainedShown > 0` guard used to sit where the bound does now, and it asserted something the product deliberately does not guarantee: answerEverything clicks the first enabled option, so quick10 can be answered wrongly throughout, and an all-wrong session pays nothing (calculateXp only counts first-pass correct records and history entries with correct > 0; pinned in tests/static-app.test.js). That is a correct report, not a defect -- but it failed CI twice as `the reported gain is session-sized, got 0`, on chromium shard 3 at 24fc12f and firefox shard 3 at 6cba07c. Negative control: answering every turn wrong renders exactly `+0` against the unchanged 10800 total; positive control: answering every turn right renders `+125` and the picker then shows 10925.
    await page.evaluate(() => {
      const progress = {};
      for (let index = 1; index <= 120; index += 1) {
        progress[String(index)] = {
          id: String(index), state: 'review', ease: 2.5, interval: 10,
          correctCount: 9, wrongCount: 0, streak: 9,
          lastReviewed: Date.now() - 86400000, nextReview: Date.now() + 9 * 86400000, lapses: 0
        };
      }
      localStorage.clear();
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify(progress));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
    });
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    const xpBeforeQuick = Number((await page.locator('.hero-metric strong').last().innerText()).replace(/\D/g, ''));
    assert.equal(xpBeforeQuick, 10800, 'the seeded profile really carries 10,800 XP');
    await page.locator('.session-card[data-session="quick10"]').click();
    await answerEverything();
    const quickSummary = await page.locator('.summary').innerText();
    const xpGainedShown = Number((quickSummary.match(/\+(\d+)/) || [])[1]);
    const xpTotalShown = Number((quickSummary.match(/Tổng (\d+) XP/) || [])[1]);
    assert.equal(xpTotalShown - xpBeforeQuick, xpGainedShown,
      `a classic session reports only its own XP (shown +${xpGainedShown} of ${xpTotalShown}, baseline ${xpBeforeQuick})`);
    assert.ok(xpGainedShown >= 0 && xpGainedShown < 500, `the reported gain is session-sized and never negative, got ${xpGainedShown}`);
    await page.locator('#again').click();
    assert.equal(await page.locator('.flashcard').count(), 0, 'Học tiếp returns to the session picker');
    assert.equal(Number((await page.locator('.hero-metric strong').last().innerText()).replace(/\D/g, '')), xpTotalShown, 'the picker recomputes from the persisted records the same XP total the summary reported');

    // A typed answer is not thrown away by the star or flag button.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: true, weak: true, new: true, review: true }, focus: 'new',
        exercises: { mc_en_vi: false, mc_vi_en: false, fill_vi: false, fill_en: true, cloze: false, match: false, flashcard: false },
        size: 10, timed: false, timerMinutes: 0
      }));
    });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    await page.locator('.priority-head-actions [data-session="priority"]').click();
    await page.locator('#start-quiz').click();
    await page.locator('#spelling-input').waitFor();
    await page.locator('#spelling-input').fill('half-typed');
    await page.locator('#flag-card').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#spelling-input').inputValue(), 'half-typed',
      'marking a hard word keeps the typed answer');
    assert.equal(await page.locator('#flag-card').getAttribute('aria-pressed'), 'true');
    await page.locator('#favorite-card').click();
    await page.waitForTimeout(120);
    assert.equal(await page.locator('#spelling-input').inputValue(), 'half-typed',
      'favouriting a word keeps the typed answer');
    await page.locator('#exit-session').click();
    await page.evaluate(() => { localStorage.removeItem('chuyen-anh.favorites.v1'); });

    // A sprint honours the timer the learner switched on.
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: true, weak: true, new: true, review: true }, focus: 'new',
        exercises: { mc_en_vi: true, mc_vi_en: true, fill_vi: true, fill_en: true, cloze: false, match: false, flashcard: true },
        size: 10, timed: true, timerMinutes: 1
      }));
    });
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('.sprint-banner [data-session="sprint"]').click();
    await page.locator('#session-timer').waitFor({ timeout: 5000 });
    assert.match(await page.locator('#session-timer').innerText(), /^0[01]:\d\d$/,
      'a timed sprint shows a real countdown');
    await page.locator('#exit-session').click();
    await page.locator('[data-view="settings"]');
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: false, weak: false, new: false, review: true }, focus: 'review',
        exercises: { mc_en_vi: true, mc_vi_en: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false },
        size: 10, timed: false, timerMinutes: 0
      }));
    });
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();

    // A start that cannot run explains itself rather than swallowing the click.
    const blockedStart = page.locator('.priority-head-actions [data-session="priority"]');
    assert.equal(await blockedStart.getAttribute('data-blocked'), 'true', 'the blocked start is marked');
    assert.equal(await blockedStart.getAttribute('aria-describedby'), 'priority-summary', 'the reason is announced');
    assert.equal(await blockedStart.isDisabled(), false, 'the blocked start is still operable');
    await blockedStart.click();
    await page.locator('.toast').filter({ hasText: 'Không có từ nào thuộc nhóm đang bật' }).waitFor();
    assert.equal(await page.locator('.flashcard').count(), 0, 'a refused start opens no card');
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.history.v1')), null,
      'a refused start writes no session');

    // A new session never inherits the previous one's skipped questions.
    await page.evaluate(() => {
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: true, weak: true, new: true, review: true }, focus: 'new',
        exercises: { mc_en_vi: true, mc_vi_en: true, fill_vi: true, fill_en: true, cloze: false, match: false, flashcard: true },
        size: 10, timed: false, timerMinutes: 0
      }));
    });
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('.priority-head-actions [data-session="priority"]').click();
    await page.locator('#skip-card').click();
    assert.equal(await page.locator('.pending-row').count(), 1, 'a skipped question is listed');
    await page.locator('[data-view="settings"]').click();
    await page.locator('.setting-actions [data-session="priority"]').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.pending-row').count(), 0,
      'a new session starts with no pending list from the previous one');
    await page.locator('#exit-session').click();

    markPhase("A failed device write is reported, never replaced by a success message.");
    // ---- A failed device write is reported, never replaced by a success message.
    markPhase("beta7: the phrase bank browses, searches, filters and practises on its");
    // ---- beta7: the phrase bank browses, searches, filters and practises on its
    // own storage key; word progress must be untouched by any of it.
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('[data-view="phrases"]').click();
    await page.locator('#phrase-results .vocab-row').first().waitFor();
    assert.match(await page.locator('.page-header p').innerText(), /1094 cụm\b/, 'the header reports the real phrase count');
    assert.equal(await page.locator('#phrase-results .vocab-row').count(), 80, 'the list is capped for rendering');
    const wordProgressBeforePhrases = await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1'));

    await page.locator('#phrase-field').fill('take');
    const takeRows = await page.locator('#phrase-results .vocab-row').count();
    assert.ok(takeRows > 0 && takeRows < 80, `searching narrows the list (got ${takeRows})`);
    await page.locator('#phrase-field').fill('không tồn tại zzz');
    await page.locator('#phrase-results .empty').waitFor();
    assert.equal(await page.locator('#phrase-practice-start').isDisabled(), true, 'an empty result cannot start a session');
    await page.locator('#phrase-field').fill('');

    await page.locator('#phrase-type').selectOption('idiom');
    await page.locator('#phrase-results .vocab-row').first().waitFor();
    const typeLabels = await page.locator('#phrase-results .vocab-row .vocab-pos').allInnerTexts();
    assert.ok(typeLabels.every(text => text === 'Thành ngữ'), 'the type filter shows only idioms');
    await page.locator('#phrase-type').selectOption('all');
    await page.locator('#phrase-level').selectOption('C1');
    await page.locator('#phrase-results .vocab-row').first().waitFor();
    const c1Count = await page.locator('#phrase-results .vocab-row').count();
    assert.ok(c1Count > 0 && c1Count < 1094, `the level filter narrows the list (${c1Count} C1 phrases)`);
    await page.locator('#phrase-level').selectOption('all');

    await page.locator('#phrase-practice-start').click();
    await page.locator('.flashcard').waitFor();
    let phraseTurns = 0;
    for (let turn = 0; turn < 80; turn += 1) {
      if (await page.locator('.summary').count()) break;
      if (await page.locator('#phrase-next').count()) { await page.locator('#phrase-next').click(); await page.waitForTimeout(30); continue; }
      // An unseen phrase is introduced first; confirming it records nothing.
      if (await page.locator('#phrase-start-quiz').count()) { await page.locator('#phrase-start-quiz').click(); await page.waitForTimeout(30); continue; }
      if (await page.locator('[data-phrase-option]:enabled').count()) {
        await page.locator('[data-phrase-option]:enabled').first().click();
        phraseTurns += 1;
        await page.waitForTimeout(30);
        continue;
      }
      if (await page.locator('#phrase-answer').count()) {
        await page.locator('#phrase-answer').fill('một cụm từ sai');
        await page.locator('#phrase-submit').click();
        phraseTurns += 1;
        await page.waitForTimeout(30);
        continue;
      }
      await page.waitForTimeout(30);
    }
    await page.locator('.summary').waitFor();
    assert.ok(phraseTurns > 0, 'the phrase session asked questions');
    assert.match(await page.locator('.summary-hero').innerText(), /\d+\/10/);
    const phraseStore = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.phrases.v1') || 'null'));
    assert.ok(phraseStore && Object.keys(phraseStore).length === 10, 'ten phrases were recorded in the phrase store');
    for (const record of Object.values(phraseStore)) {
      assert.equal(record.attempts, 1, 'each phrase was graded once');
      assert.equal(record.correct + record.wrong, 1, 'every attempt is recorded as right or wrong');
      assert.ok(record.lastPracticed > 0, 'the attempt carries a timestamp');
    }
    assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), wordProgressBeforePhrases,
      'practising phrases never writes word progress');
    await page.locator('#phrase-back').click();
    await page.locator('#phrase-results .vocab-row').first().waitFor();

    // The list now reflects the practised phrases: their state is no longer "new".
    const practisedPills = await page.locator('#phrase-results .vocab-row .state-pill').allInnerTexts();
    assert.ok(practisedPills.some(text => text !== 'Từ mới'), 'a practised phrase leaves the new state');

    // The English interface translates the phrase screens without touching phrase text.
    await page.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'en'));
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();
    await page.locator('[data-view="phrases"]').click();
    await page.locator('#phrase-results .vocab-row').first().waitFor();
    const phraseUntranslated = () => page.evaluate(() => {
      const protectedSelectors = '.vocab-word, .vocab-meaning, .vocab-pos, .vocabulary-metadata dd, .prompt, .option, .example em, .example span, .code, .brand-name, .brand-detail, script, style';
      const vietnamese = /[àáảãạăâđêôơưèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;
      const found = [];
      const walk = node => {
        if (node.nodeType === 3) {
          const text = node.nodeValue.trim();
          if (text && !node.parentElement?.closest(protectedSelectors) && vietnamese.test(text)) found.push(text.slice(0, 90));
          return;
        }
        if (node.nodeType !== 1) return;
        for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
          const value = node.getAttribute?.(name);
          if (value && vietnamese.test(value)) found.push(`${name}=${value.slice(0, 60)}`);
        }
        for (const child of node.childNodes) walk(child);
      };
      walk(document.getElementById('app'));
      return [...new Set(found)];
    });
    assert.deepEqual(await phraseUntranslated(), [], 'the phrase list has no untranslated interface copy');
    assert.match(await page.locator('.page-header h1').innerText(), /Phrases/);
    await page.locator('#phrase-practice-start').click();
    await page.locator('.flashcard').waitFor();
    await page.waitForTimeout(80);
    assert.deepEqual(await phraseUntranslated(), [], 'the phrase practice screen has no untranslated interface copy');
    await page.evaluate(() => localStorage.removeItem('chuyen-anh.language.v1'));
    await page.reload();
    await page.locator('[data-session="new"]').waitFor();

    // Resetting the profile clears the phrase store as well as the word store.
    await page.locator('[data-view="settings"]').click();
    // The page-level handler answers this confirm; relying on a sibling scenario to have registered
    // one is what made this suite shard-order dependent.
    await page.locator('#reset-setting').click();
    await page.locator('.toast').filter({ hasText: 'Đã xóa dữ liệu học' }).waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.phrases.v1') || '{}')), {},
      'reset clears phrase progress');

    markPhase("Declining the backup confirmation is a true no-op in the browser.");
    // ---- Declining the backup confirmation is a true no-op in the browser.
    // The unit suite proves this against a fake storage; the thing only a browser can show is that the
    // dialog is a real window.confirm the learner can say no to, and that saying no leaves the running
    // session, the stored progress and the picked file exactly as they were.
    await seed(['298', '2']);
    await page.locator('#start-quiz').click();
    assert.equal(await page.locator('.flashcard').count(), 1, 'a session is running before the attempt');
    const declinedDownload = page.waitForEvent('download');
    await page.locator('[data-view="settings"]').click();
    await page.locator('#export-setting').click();
    const declineBackup = fs.readFileSync(await (await declinedDownload).path());
    // The bundle is exported before the device has anything studied, on purpose: importing it back must be
    // refused by a prompt that is justified by the DEVICE's progress, not by the file's. Grade a card now,
    // so "this device has N studied words that will be replaced" is true, and read the counts afterwards so
    // progressBefore includes the graded row. The fixture also leaves favourites starred on this device, which
    // is the second half of what the import would erase — see the assertions below.
    await page.locator('[data-view="learn"]').click();
    await page.locator('.flashcard').first().waitFor();
    await gradeCurrentCard();
    await page.locator('[data-view="settings"]').click();
    const gradedProgress = await read('progress');
    const studiedHere = Object.values(gradedProgress || {}).filter(value => value && ((value.correctCount || 0) > 0 || (value.wrongCount || 0) > 0)).length;
    assert.ok(studiedHere > 0, 'precondition: the device now holds studied progress for the gate to protect');
    // Snapshot AFTER grading: the claim being tested is that a declined import leaves the device exactly as
    // it was, and "as it was" includes the work the gate exists to protect.
    const progressBefore = await read('progress');
    // Swap the page-level accepting handler for a dismissing one, for this action only.
    page.removeAllListeners('dialog');
    let confirmText = '';
    page.on('dialog', async dialog => { confirmText = dialog.message(); await dialog.dismiss(); });
    await page.locator('#import-setting').setInputFiles({ name: 'decline.json', mimeType: 'application/json', buffer: declineBackup });
    await page.locator('.toast').filter({ hasText: 'Đã hủy nhập' }).waitFor();
    // The prompt has to state the device's whole loss, not the flashcard half of it. This scenario is exactly
    // the case the single-store check got wrong: the device holds studied words AND starred favourites, and the
    // import replaces both, so both counts belong in the sentence the learner reads before deciding.
    assert.match(confirmText, new RegExp(`Máy này đang có ${studiedHere} từ đã học`),
      `the prompt states the device's studied words (${studiedHere}): ${confirmText}`);
    const starredHere = Array.isArray(await read('favorites')) ? (await read('favorites')).length : 0;
    assert.ok(starredHere > 0, 'precondition: this device holds favourites as well as studied words');
    assert.ok(confirmText.includes(`${starredHere} từ yêu thích`),
      `the prompt names the favourites the import would replace (${starredHere}): ${confirmText}`);
    assert.match(confirmText, /sẽ bị thay thế\. Tiếp tục\?/, `and it stays a question: ${confirmText}`);
    assert.deepEqual(await read('progress'), progressBefore, 'no stored progress changed');
    await page.locator('[data-view="learn"]').click();
    assert.equal(await page.locator('.flashcard').count(), 1, 'the running session survived the declined import');
    // Restore the accepting handler for every scenario that follows.
    page.removeAllListeners('dialog');
    page.on('dialog', dialog => { dialogAnswers.push(dialog.type()); dialog.accept(); });
    // Picking the SAME file again must run the import. `inputValue()` on a file input is always '' in a
    // browser, so asserting the field was cleared would be vacuous -- the only observable proof that the
    // handler reset `event.target.value` is that a repeat selection of an identical file fires `change`
    // again, which is what the retry below checks by succeeding.
    const dialogsBeforeRetry = dialogAnswers.length;
    await page.locator('[data-view="settings"]').click();
    await page.locator('#import-setting').setInputFiles({ name: 'decline.json', mimeType: 'application/json', buffer: declineBackup });
    await page.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).waitFor();
    assert.equal(dialogAnswers.length, dialogsBeforeRetry + 1, 'the retry asked again, then imported');
    await page.locator('[data-view="learn"]').click();
    assert.equal(await page.locator('.flashcard').count(), 0, 'the accepted retry did end the session it had preserved');

    markPhase("RC2: a matching board introduces new words first, changing the left");
    // ---- RC2: a matching board introduces new words first, changing the left
    // selection never grades, and the four-option exercise is selectable.
    await page.evaluate(() => {
      localStorage.clear();
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
        groups: { due: false, weak: false, new: true, review: false },
        focus: 'new',
        exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
        size: 10, timed: false, timerMinutes: 0
      }));
    });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    await page.locator('[data-session="priority"]').click();
    // The board holds only never-studied words, so it opens with an
    // introduction, not with a graded board.
    await page.locator('.first-look--board').waitFor();
    assert.equal(await page.locator('.first-look--board .first-look-row').count(), 4,
      'every new word on the board is introduced with its meaning');
    assert.equal(await page.locator('.match-board').count(), 0, 'no board is playable before the introduction');
    const gradedTotal = () => page.evaluate(() => Object.values(
      JSON.parse(localStorage.getItem('chuyen-anh.progress.v1') || '{}')
    ).reduce((sum, record) => sum + (record.correctCount || 0) + (record.wrongCount || 0), 0));
    assert.equal(await gradedTotal(), 0, 'viewing the introduction grades nothing');
    await page.locator('#start-quiz').click();
    await page.locator('.match-board').waitFor();
    assert.equal(await gradedTotal(), 0, 'confirming the introduction still grades nothing');
    const boardIds = await page.evaluate(() => [...document.querySelectorAll('[data-match-word]')]
      .map(node => node.dataset.matchWord));
    assert.equal(boardIds.length, 4);
    const countsOf = id => page.evaluate(wordId => {
      const record = JSON.parse(localStorage.getItem('chuyen-anh.progress.v1') || '{}')[wordId];
      return { correct: record?.correctCount || 0, wrong: record?.wrongCount || 0 };
    }, id);
    // Changing the left-column selection is only a selection.
    await page.locator(`[data-match-word="${boardIds[0]}"]`).click();
    await page.locator(`[data-match-word="${boardIds[1]}"]`).click();
    assert.equal(await page.locator('.match-error').count(), 0,
      'changing the left selection shows no wrong-answer feedback');
    assert.equal(await page.locator(`[data-match-word="${boardIds[1]}"]`).getAttribute('aria-pressed'), 'true');
    assert.equal(await gradedTotal(), 0, 'changing the left selection writes no grade');
    // Completing the pair grades that word exactly once.
    await page.locator(`[data-match-meaning="${boardIds[1]}"]`).click();
    assert.deepEqual(await countsOf(boardIds[1]), { correct: 1, wrong: 0 });
    assert.equal(await gradedTotal(), 1);
    // A completed wrong pair flags only the selected word, and only when it
    // is finally matched; the owner of the misused meaning tile is untouched.
    await page.locator(`[data-match-word="${boardIds[2]}"]`).click();
    await page.locator(`[data-match-meaning="${boardIds[3]}"]`).click();
    assert.equal(await page.locator('.match-error').count(), 1, 'a completed wrong pair is reported');
    assert.equal(await gradedTotal(), 1, 'the wrong pair itself persists no grade yet');
    await page.locator(`[data-match-word="${boardIds[2]}"]`).click();
    await page.locator(`[data-match-meaning="${boardIds[2]}"]`).click();
    assert.deepEqual(await countsOf(boardIds[2]), { correct: 0, wrong: 1 });
    await page.locator(`[data-match-word="${boardIds[3]}"]`).click();
    await page.locator(`[data-match-meaning="${boardIds[3]}"]`).click();
    assert.deepEqual(await countsOf(boardIds[3]), { correct: 1, wrong: 0 },
      'the word whose meaning tile was misused keeps its own first pass');
    await page.locator('[data-match-word]:enabled').first().click();
    const lastId = boardIds[0];
    await page.locator(`[data-match-meaning="${lastId}"]`).click();
    await page.locator('#next-card').waitFor();
    assert.equal(await gradedTotal(), 4, 'the finished board graded each word once');
    await page.locator('#next-card').click();
    await page.locator('.summary').waitFor();
    // The four-option exercise is selectable on its own and offers four options.
    await page.locator('#again').click();
    await page.locator('[data-session="priority"]').waitFor();
    await page.evaluate(() => {
      const config = JSON.parse(localStorage.getItem('chuyen-anh.study.v1'));
      config.exercises = { mc_en_vi: false, mc_vi_en: false, mc4: true, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false };
      localStorage.setItem('chuyen-anh.study.v1', JSON.stringify(config));
    });
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    const gradedBeforeMc4 = await gradedTotal();
    await page.locator('[data-session="priority"]').click();
    if (await page.locator('#start-quiz').count()) await page.locator('#start-quiz').click();
    await page.locator('[data-option]:enabled').first().waitFor();
    assert.equal(await page.locator('.flashcard').getAttribute('data-exercise'), 'mc4');
    assert.equal(await page.locator('[data-option]').count(), 4, 'a four-option turn shows four options');
    assert.match(await page.locator('.mode-label').innerText(), /Trắc nghiệm 4 phương án/i);
    await page.locator('[data-option]:enabled').first().click();
    await page.locator('#next-card').waitFor();
    assert.equal(await gradedTotal(), gradedBeforeMc4 + 1, 'one four-option answer grades exactly once');
    await page.locator('#exit-session').click();
    await page.locator('[data-session="priority"]').waitFor();
    await page.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'en'));
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();
    await page.evaluate(() => document.querySelector('#priority-details')?.setAttribute('open', ''));
    assert.match(await page.locator('#priority-config [data-exercise="mc4"]').innerText(), /Four-option multiple choice/);
    await page.evaluate(() => localStorage.removeItem('chuyen-anh.language.v1'));
    await page.reload();
    await page.locator('[data-session="priority"]').waitFor();

    markPhase("RC2 remediation regressions: RT-01 / RT-07 ----");
    // ---- RC2 remediation regressions: RT-01 / RT-07 ----
    // Each scenario runs in its own freshly launched browser: in this
    // environment closing a context tears down its single-process browser, so
    // the regression scenarios must not share the suite's main browser.
    const origin = `http://127.0.0.1:${server.address().port}`;
    const seedStudy = {
      groups: { due: true, weak: true, new: true, review: true },
      focus: 'due',
      exercises: { mc_en_vi: true, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false },
      size: 10, timed: false, timerMinutes: 1
    };
    // A fresh-world scenario is bounded in time (DEF-07 / RT-04). The wrapper lives in
    // tests/helpers/bounded_scenario.cjs so the unit tests exercise this exact code rather
    // than a copy of it; the reasoning for the bound is documented there and in
    // docs/phase-a/RT04_ROOT_CAUSE.md.
    const FRESH_WORLD_DEADLINE_MS = 120000;
    const boundedScenario = makeBoundedScenario(FRESH_WORLD_DEADLINE_MS);
    const runFreshWorldScenario = scenario => withFreshWorldScenario(async () => {
      const { browser: ownBrowser } = await launchSelectedBrowser();
      const ownErrors = [];
      const ownContext = await ownBrowser.newContext();
      const openTab = async () => {
        const page = await ownContext.newPage();
        // The scenario's own tab is what a failure here should photograph.
        failedPage = page;
        page.on('pageerror', error => ownErrors.push(error.message));
        // Same rule as the main page: a tab from a separate context gets its own accepting handler, because
        // Playwright's default DISMISSES a confirm and this suite's tabs are where the destructive actions
        // live (the quota-failure import, RT-07). Without this, the learner's own "yes, replace my progress"
        // is answered by an automation default and the scenario waits for a toast the app was right not to
        // show -- and because the file is sharded, nothing about that failure is reproducible from the part
        // list alone.
        page.on('dialog', dialog => dialog.accept());
        await page.goto(origin);
        // The first navigation can settle a beat after goto resolves in this
        // single-process Chromium; bounded retries classify it instead of
        // crashing the scenario (see the remediation notes for RT-04).
        let ready = false;
        for (let attempt = 0; attempt < 5 && !ready; attempt += 1) {
          try {
            await page.waitForLoadState('load');
            ready = await page.evaluate(() => document.readyState === 'complete');
          } catch {
            await page.waitForTimeout(100);
          }
        }
        if (!ready) throw new Error('the regression page never reached a stable document');
        return page;
      };
      const seedRace = async page => {
        await page.evaluate(study => {
          localStorage.clear();
          localStorage.setItem('chuyen-anh.study.v1', JSON.stringify(study));
          localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['2', '3']));
          // rc10: favourites obey the CEFR filter, and this fixture's starred words
          // are unclassified, so the fixture must select every level including Unclassified.
          localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
          localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
          // rc10: favourites obey the CEFR filter, so this fixture has to select
          // the levels its two starred words actually carry. Words 2 and 3 are
          // unclassified, hence "unclassified: true"; the race being exercised is
          // two tabs writing progress, not the level filter.
          localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
        }, seedStudy);
        await page.reload();
        await page.locator('[data-session="favorites"]').waitFor();
      };
      const startRaceSession = async page => {
        await page.locator('[data-session="favorites"]').click();
        await page.locator('#start-quiz').waitFor();
        await page.locator('#start-quiz').click();
        await page.locator('[data-option]:enabled').first().waitFor();
      };
      const gradeRace = async (page, id, correct) => {
        if (correct) {
          await page.locator(`[data-option="${id}"]`).click();
        } else {
          const other = await page.evaluate(rid => [...document.querySelectorAll('[data-option]')]
            .find(node => node.dataset.option !== String(rid) && !node.disabled)?.dataset.option, id);
          await page.locator(`[data-option="${other}"]`).click();
        }
        await page.waitForFunction(sid => {
          try {
            const rec = (JSON.parse(localStorage.getItem('chuyen-anh.progress.v1') || '{}'))[sid];
            return !!rec && (rec.correctCount || 0) + (rec.wrongCount || 0) >= 1;
          } catch { return false; }
        }, id, { timeout: 8000 });
        const next = page.locator('#next-card');
        if (await next.isVisible().catch(() => false)) await next.click().catch(() => null);
      };
      const raceRec = (page, id) => page.evaluate(sid => {
        try {
          const rec = JSON.parse(localStorage.getItem('chuyen-anh.progress.v1') || '{}')[sid];
          return rec ? { state: rec.state, correct: rec.correctCount, wrong: rec.wrongCount } : null;
        } catch { return null; }
      }, id);
      return { ownBrowser, ownContext, ownErrors, openTab, seedRace, startRaceSession, gradeRace, raceRec };
    }, boundedScenario(scenario), captureFailureScreenshot);

    // RT-01 core: B skips id2, A grades id2, B grades id3 — id2 must survive.
    {
      await runFreshWorldScenario(async world => {
        const tabA = await world.openTab();
        await world.seedRace(tabA);
        const tabB = await world.openTab();
        await tabB.locator('[data-session="favorites"]').waitFor();
        await world.startRaceSession(tabA);
        await world.startRaceSession(tabB);
        await tabB.locator('#skip-card').click();
        if (await tabB.locator('#start-quiz').isVisible().catch(() => false)) {
          await tabB.locator('#start-quiz').click();
          await tabB.locator('[data-option]:enabled').first().waitFor();
        }
        await world.gradeRace(tabA, '2', true);
        await new Promise(resolve => setTimeout(resolve, 300));
        await world.gradeRace(tabB, '3', true);
        assert.deepEqual(await world.raceRec(tabB, '2'), { state: 'learning', correct: 1, wrong: 0 },
          'a grade written by another tab survives this tab\'s write (RT-01)');
        await tabA.reload();
        await tabA.locator('[data-session="favorites"]').waitFor();
        assert.deepEqual(await world.raceRec(tabA, '2'), { state: 'learning', correct: 1, wrong: 0 },
          'a reload keeps the other tab\'s grade instead of reverting to the boot snapshot (RT-01)');
        assert.deepEqual(world.ownErrors, [], 'RT-01 core ran without page errors');
      });
    }

    // RT-01 sameid: both tabs grade id2 (correct, then wrong) — counts accumulate.
    {
      await runFreshWorldScenario(async world => {
        const tabA = await world.openTab();
        await world.seedRace(tabA);
        const tabB = await world.openTab();
        await tabB.locator('[data-session="favorites"]').waitFor();
        await world.startRaceSession(tabA);
        await world.startRaceSession(tabB);
        await world.gradeRace(tabA, '2', true);
        await new Promise(resolve => setTimeout(resolve, 300));
        await world.gradeRace(tabB, '2', false);
        const rec = await world.raceRec(tabB, '2');
        assert.equal(rec.correct, 1, 'the correct answer from the other tab is kept (RT-01 sameid)');
        assert.equal(rec.wrong, 1, 'the wrong answer of this tab is added, not substituted (RT-01 sameid)');
        assert.deepEqual(world.ownErrors, [], 'RT-01 sameid ran without page errors');
      });
    }

    // RT-01 reset: a wipe in one tab must not be resurrected by the other tab.
    {
      await runFreshWorldScenario(async world => {
        const tabA = await world.openTab();
        await world.seedRace(tabA);
        const tabB = await world.openTab();
        await tabB.locator('[data-session="favorites"]').waitFor();
        await world.startRaceSession(tabA);
        await world.gradeRace(tabA, '2', true);
        // no dialog handler here: openTab() registered one, and a second listener would call accept()
        // twice on the same dialog and reject with "Dialog is already handled".
        await tabB.locator('[data-view="settings"]').click();
        await tabB.locator('#reset-setting').click();
        await tabB.locator('.toast').filter({ hasText: 'Đã xóa dữ liệu học' }).waitFor();
        await new Promise(resolve => setTimeout(resolve, 400));
        if (await tabA.locator('#start-quiz').isVisible().catch(() => false)) {
          await tabA.locator('#start-quiz').click();
          await tabA.locator('[data-option]:enabled').first().waitFor();
        }
        await world.gradeRace(tabA, '3', true);
        const resurrected = await world.raceRec(tabA, '2');
        assert.ok(resurrected === null || (resurrected.state === 'new' && resurrected.correct === 0 && resurrected.wrong === 0),
          `a wiped grade must not be resurrected by the other tab (RT-01), saw ${JSON.stringify(resurrected)}`);
        assert.deepEqual(await world.raceRec(tabA, '3'), { state: 'learning', correct: 1, wrong: 0 },
          'the post-wipe grade is recorded normally');
        assert.deepEqual(world.ownErrors, [], 'RT-01 reset ran without page errors');
      });
    }

    // RT-07: a restore that cannot fit must fail before any key changes, report
    // honestly, and fully succeed once space is freed.
    {
      await runFreshWorldScenario(async world => {
        const quota = await world.openTab();
        const quotaBundle = await quota.evaluate(() => {
          const ids = JSON.parse(document.getElementById('vocabulary-data').textContent)
            .filter(entry => !entry.familyHead).map(entry => String(entry.id));
          const pids = JSON.parse(document.getElementById('phrase-data').textContent).map(entry => entry.id);
          const progress = {};
          for (const id of ids.slice(0, 19)) {
            progress[id] = { id, state: 'review', correctCount: 5, wrongCount: 1, streak: 3,
              lastReviewed: 1760000000000, nextReview: 1760003600000, interval: 3, ease: 2.5, difficulty: 0.2 };
          }
          progress['2'] = { id: '2', state: 'learning', correctCount: 7, wrongCount: 2, streak: 2,
            lastReviewed: 1760000000000, nextReview: 1760003600000, interval: 1, ease: 2.5, difficulty: 0.3 };
          const phrases = {};
          for (const pid of pids) phrases[pid] = { attempts: 2, correct: 1, wrong: 1, lastPracticed: 1760000000000 };
          return JSON.stringify({
            app: 'chuyen-anh-flashcard', version: 1, exportedAt: '2026-10-20T00:00:00.000Z',
            progress, prefs: { sessionSize: 10, keyboardShortcuts: true, darkMode: false },
            favorites: ['2', '3'], history: [], streak: { current: 4, longest: 6, lastDate: '2026-10-19' },
            phrases
          });
        });
        await quota.evaluate(() => {
          const chunk = 262144;
          let index = 0;
          const fits = (key, size) => {
            try { localStorage.setItem(key, 'x'.repeat(size)); return true; } catch { return false; }
          };
          while (fits(`__quota.filler.${index}`, chunk)) index += 1;
          let lo = 0; let hi = chunk;
          const probe = size => {
            try { localStorage.setItem('__quota.probe', 'x'.repeat(size)); localStorage.removeItem('__quota.probe'); return true; }
            catch { return false; }
          };
          if (!probe(hi)) hi = Math.max(0, hi - 1); else lo = hi;
          while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (probe(mid)) lo = mid; else hi = mid - 1;
          }
          const tail = lo - 2048;
          if (tail > 0) fits(`__quota.filler.${index}`, tail);
        });
        const storesSnapshot = () => quota.evaluate(() => {
          const out = {};
          for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (!key.startsWith('__quota.')) out[key] = localStorage.getItem(key);
          }
          return out;
        });
        const quotaBefore = await storesSnapshot();
        await quota.locator('[data-view="settings"]').click();
        const quotaImport = async () => {
          // Any earlier toast must be gone so the text read belongs to THIS import.
          await quota.locator('.toast').first().waitFor({ state: 'detached', timeout: 7000 }).catch(() => null);
          await quota.locator('#import-setting').setInputFiles({
            name: 'quota.json', mimeType: 'application/json', buffer: Buffer.from(quotaBundle)
          });
          try {
            await quota.locator('.toast').first().waitFor({ timeout: 8000 });
            return await quota.locator('.toast').first().innerText();
          } catch { return null; }
        };
        const quotaToast = await quotaImport();
        assert.match(quotaToast || '', /Không thể lưu dữ liệu vừa nhập/,
          'an import that cannot fit reports failure instead of success (RT-07)');
        assert.equal((quotaToast || '').includes('Đã khôi phục'), false, 'no success toast on a failed restore');
        assert.deepEqual(await storesSnapshot(), quotaBefore, 'a failed import changes not a single store (all-or-nothing)');
        await quota.evaluate(() => {
          const keys = [];
          for (let i = 0; i < localStorage.length; i += 1) {
            const key = localStorage.key(i);
            if (key.startsWith('__quota.filler')) keys.push(key);
          }
          keys.forEach(key => localStorage.removeItem(key));
        });
        const quotaRetryToast = await quotaImport();
        assert.match(quotaRetryToast || '', /Đã khôi phục/, 'retry after freeing the quota succeeds');
        await quota.reload();
        await quota.locator('[data-view="settings"]').waitFor();
        const quotaFinal = await quota.evaluate(() => {
          const progress = JSON.parse(localStorage.getItem('chuyen-anh.progress.v1') || '{}');
          const phrases = JSON.parse(localStorage.getItem('chuyen-anh.phrases.v1') || '{}');
          return { id2: progress['2'] ? `${progress['2'].state}/${progress['2'].correctCount}` : null, phrases: Object.keys(phrases).length };
        });
        assert.equal(quotaFinal.id2, 'learning/7', 'the retry stores the imported progress');
        assert.equal(quotaFinal.phrases, 1094, 'the retry stores all 1094 phrase records (no silent loss)');
        assert.deepEqual(world.ownErrors, [], 'RT-07 ran without page errors');
      });
    }

    markPhase("RC2 remediation regression: RT-04 first-pass-correct streak ----");
    // ---- RC2 remediation regression: RT-04 first-pass-correct streak ----
    // README: "Chuỗi ngày vẫn chỉ tính lượt trả lời đúng ở lần đầu." A wrong
    // first answer — typed, chosen, self-assessed, or a failed match claim —
    // must never extend the day streak; the next first-pass correct answer must.
    {
      await runFreshWorldScenario(async world => {
        const page = await world.openTab();
        const seedStreak = () => page.evaluate(() => {
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          localStorage.setItem('chuyen-anh.streak.v1',
            JSON.stringify({ current: 1, longest: 9, lastDate: key(yesterday) }));
        });
        const seedStudy = exercises => page.evaluate(ex => {
          localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
            groups: { due: true, weak: true, new: true, review: true },
            focus: 'due', exercises: ex, size: 10, timed: false, timerMinutes: 0
          }));
          localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['2', '3', '4']));
          // rc10: favourites obey the CEFR filter, and this fixture's starred words
          // are unclassified, so the fixture must select every level including Unclassified.
          localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
        }, exercises);
        const readStreak = () => page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.streak.v1')));
        const isToday = value => {
          const now = new Date();
          const key = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
          return value === key;
        };
        const yesterdayKey = () => {
          const d = new Date();
          d.setDate(d.getDate() - 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        const startPrioritySession = async () => {
          await page.locator('[data-session="priority"]').click();
          // A first-look introduction or the card itself may come up; keep
          // confirming introductions until the card is on screen.
          for (let turn = 0; turn < 12; turn += 1) {
            const intro = page.locator('#start-quiz');
            const card = page.locator('.flashcard');
            await intro.or(card).first().waitFor({ timeout: 15000 }).catch(() => null);
            if (await intro.isVisible().catch(() => false)) {
              await intro.click();
              continue;
            }
            if (await card.isVisible().catch(() => false)) return;
          }
          await page.locator('.flashcard').waitFor({ timeout: 15000 });
        };
        const promptWordId = () => page.evaluate(() => {
          const prompt = (document.querySelector('.prompt')?.innerText || '').trim();
          const vocab = JSON.parse(document.getElementById('vocabulary-data').textContent);
          const hit = vocab.find(entry => entry.word === prompt);
          return hit ? String(hit.id) : null;
        });
        // (1) typed first answer wrong — the streak must not move.
        await seedStreak();
        await seedStudy({ mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: true, cloze: false, match: false, flashcard: false });
        await page.reload();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        await page.locator('#spelling-input').fill('definitely not the word');
        await page.locator('#spelling-input').press('Enter');
        await page.locator('#next-card').waitFor();
        let streak = await readStreak();
        assert.deepEqual(streak, { current: 1, longest: 9, lastDate: yesterdayKey() },
          `RT-04 typed wrong first answer must not extend the streak (saw ${JSON.stringify(streak)})`);
        // control: a first-pass correct answer in a fresh session extends it
        // (the queued practice turn after the miss is not a first pass).
        await page.locator('#exit-session').click();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        await page.locator('#spelling-input').fill(await page.evaluate(() => {
          const prompt = (document.querySelector('.prompt')?.innerText || '').trim();
          const vocab = JSON.parse(document.getElementById('vocabulary-data').textContent);
          const hit = vocab.find(entry => entry.meaning === prompt);
          return hit ? hit.word : prompt;
        }));
        await page.locator('#spelling-input').press('Enter');
        await page.locator('#next-card').waitFor();
        streak = await readStreak();
        assert.equal(streak.current, 2, 'a first-pass correct answer extends the streak');
        assert.equal(isToday(streak.lastDate), true, 'the streak lands on today');

        // (2) multiple-choice first answer wrong — same rule.
        await seedStreak();
        await seedStudy({ mc_en_vi: true, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false });
        await page.reload();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        const wrongId = await promptWordId();
        const wrongOption = await page.evaluate(id => {
          const nodes = [...document.querySelectorAll('[data-option]')];
          const other = nodes.find(node => node.dataset.option !== String(id));
          return other ? other.dataset.option : null;
        }, wrongId);
        await page.locator(`[data-option="${wrongOption}"]`).click();
        await page.locator('#next-card').waitFor();
        streak = await readStreak();
        assert.deepEqual(streak, { current: 1, longest: 9, lastDate: yesterdayKey() },
          `RT-04 wrong first selection must not extend the streak (saw ${JSON.stringify(streak)})`);
        await page.locator('#exit-session').click();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        const mcId = await promptWordId();
        await page.locator(`[data-option="${mcId}"]`).click();
        await page.locator('#next-card').waitFor();
        streak = await readStreak();
        assert.equal(streak.current, 2, 'a correct first selection extends the streak');

        // (3) flashcard self-assessed wrong — same rule.
        await seedStreak();
        await seedStudy({ mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: true });
        await page.reload();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        // A flashcard flips first, then offers the self-assessment buttons.
        await page.locator('#flip-card').click();
        await page.locator('#reveal-wrong').click();
        await page.locator('#next-card').waitFor();
        streak = await readStreak();
        assert.deepEqual(streak, { current: 1, longest: 9, lastDate: yesterdayKey() },
          `RT-04 self-assessed wrong must not extend the streak (saw ${JSON.stringify(streak)})`);
        await page.locator('#exit-session').click();
        await waitForPrioritySession(page, 'RT-04');
        await startPrioritySession();
        await page.locator('#flip-card').click();
        await page.locator('#reveal-correct').click();
        await page.locator('#next-card').waitFor();
        streak = await readStreak();
        assert.equal(streak.current, 2, 'a self-assessed correct first pass extends the streak');
        assert.deepEqual(world.ownErrors, [], 'RT-04 card scenarios ran without page errors');
      });
    }

    // A failed match claim resolved later must not extend the streak either;
    // the next clean first-pass pair must.
    {
      await runFreshWorldScenario(async world => {
        const page = await world.openTab();
        await page.evaluate(() => {
          const yesterday = new Date();
          yesterday.setDate(yesterday.getDate() - 1);
          const key = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          localStorage.setItem('chuyen-anh.streak.v1',
            JSON.stringify({ current: 1, longest: 9, lastDate: key(yesterday) }));
          localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
            groups: { due: true, weak: true, new: true, review: true },
            focus: 'due',
            exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
            size: 10, timed: false, timerMinutes: 0
          }));
        });
        await page.reload();
        await waitForPrioritySession(page, 'RT-04');
        await page.locator('[data-session="priority"]').click();
        await page.locator('#start-quiz').waitFor();
        await page.locator('#start-quiz').click();
        await page.locator('.match-board').waitFor();
        const boardIds = await page.evaluate(() => [...document.querySelectorAll('[data-match-word]')]
          .map(node => node.dataset.matchWord));
        assert.ok(boardIds.length >= 4, 'the board has pairs');
        const streakNow = () => page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.streak.v1')));
        const yesterdayKey = () => {
          const d = new Date();
          d.setDate(d.getDate() - 1);
          return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        };
        // Wrong claim first (marks the word missed), then resolve it correctly:
        // the resolution is graded wrong and must not extend the streak.
        await page.locator(`[data-match-word="${boardIds[0]}"]`).click();
        await page.locator(`[data-match-meaning="${boardIds[1]}"]`).click();
        await page.locator('.match-error').waitFor();
        await page.locator(`[data-match-word="${boardIds[0]}"]`).click();
        await page.locator(`[data-match-meaning="${boardIds[0]}"]`).click();
        await page.locator(`[data-match-word="${boardIds[0]}"][disabled]`).waitFor({ timeout: 4000 }).catch(() => null);
        let streak = await streakNow();
        assert.deepEqual(streak, { current: 1, longest: 9, lastDate: yesterdayKey() },
          `RT-04 resolving a missed pair must not extend the streak (saw ${JSON.stringify(streak)})`);
        // A clean first-pass pair on the same board extends it.
        await page.locator(`[data-match-word="${boardIds[2]}"]`).click();
        await page.locator(`[data-match-meaning="${boardIds[2]}"]`).click();
        streak = await streakNow();
        assert.equal(streak.current, 2, 'a clean first-pass match extends the streak');
        assert.deepEqual(world.ownErrors, [], 'RT-04 match scenario ran without page errors');
      });
    }

    markPhase("RC2 remediation regression: RT-08 skipped cards are counted once ----");
    // ---- RC2 remediation regression: RT-08 skipped cards are counted once ----
    // README: a skipped turn stays pending and expiry reports blanks without
    // miscounting. A skip must not add a phantom blank at expiry, and a
    // practice turn that was skipped and then answered must not be reported
    // as unanswered when the session ends normally.
    {
      await runFreshWorldScenario(async world => {
        const page = await world.openTab();
        await page.evaluate(() => {
          localStorage.clear();
          localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298', '2', '3']));
          // rc10: favourites obey the CEFR filter, and this fixture's starred words
          // are unclassified, so the fixture must select every level including Unclassified.
          localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
          localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
            groups: { due: true, weak: true, new: true, review: true },
            focus: 'due',
            exercises: { mc_en_vi: true, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false },
            size: 10, timed: true, timerMinutes: 1
          }));
        });
        await page.reload();
        await page.locator('[data-session="favorites"]').click();
        assert.equal(await page.locator('#session-timer').innerText(), '01:00');
        // Skip the first card; the other two stay pending too. Expiry must
        // report three blanks — never one phantom blank per skip.
        if (await page.locator('#start-quiz').isVisible().catch(() => false)) {
          await page.locator('#start-quiz').click();
        }
        await page.locator('#skip-card').waitFor();
        await page.locator('#skip-card').click();
        assert.match(await page.locator('.pending-row').innerText(), /Đã bỏ qua \(1\)/);
        await page.locator('.summary').waitFor({ timeout: 75000 });
        const summary = await page.locator('.summary').innerText();
        assert.match(summary, /Hết giờ/, 'the session expired');
        assert.match(summary, /3\s*\n?\s*Bỏ trống/,
          `RT-08: three cards pending means three blanks, skip included (saw: ${summary.replace(/\n/g, ' | ')})`);
        assert.deepEqual(world.ownErrors, [], 'RT-08 expiry ran without page errors');
      });
    }

    {
      await runFreshWorldScenario(async world => {
        const page = await world.openTab();
        await page.evaluate(() => {
          localStorage.clear();
          localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['298', '2', '3']));
          // rc10: favourites obey the CEFR filter, and this fixture's starred words
          // are unclassified, so the fixture must select every level including Unclassified.
          localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
          localStorage.setItem('chuyen-anh.study.v1', JSON.stringify({
            groups: { due: true, weak: true, new: true, review: true },
            focus: 'due',
            exercises: { mc_en_vi: true, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false },
            size: 10, timed: false, timerMinutes: 0
          }));
        });
        await page.reload();
        await page.locator('[data-session="favorites"]').click();
        const promptWord = () => (page.locator('.prompt').innerText()).then(t => t.trim());
        const wordIdFor = prompt => page.evaluate(text => {
          const vocab = JSON.parse(document.getElementById('vocabulary-data').textContent);
          const hit = vocab.find(entry => entry.word === text);
          return hit ? String(hit.id) : null;
        }, prompt);
        const wrongOptionFor = id => page.evaluate(wid => {
          const nodes = [...document.querySelectorAll('[data-option]')];
          const other = nodes.find(node => node.dataset.option !== String(wid));
          return other ? other.dataset.option : null;
        }, id);
        // First-look introductions can render a beat after the click that
        // reveals them; race introduction vs a ready card (options or the
        // typed-answer field — practice retries arrive as spelling turns).
        const settleTurn = async () => {
          const intro = page.locator('#start-quiz');
          const options = page.locator('[data-option]:enabled');
          const typing = page.locator('#spelling-input');
          for (let attempt = 0; attempt < 8; attempt += 1) {
            const hit = await Promise.race([
              intro.first().waitFor({ timeout: 15000 }).then(() => 'intro'),
              options.first().waitFor({ timeout: 15000 }).then(() => 'options'),
              typing.waitFor({ timeout: 15000 }).then(() => 'typing')
            ]).catch(() => 'none');
            if (hit === 'intro') { await intro.click(); continue; }
            if (hit === 'options') return 'options';
            if (hit === 'typing') return 'typing';
            return 'none';
          }
          return 'none';
        };
        const isPracticeTurn = async () =>
          /luyện lại/i.test(await page.locator('.mode-label').innerText().catch(() => ''));
        // Card 1: answer wrongly so a practice retry is queued.
        assert.equal(await settleTurn(), 'options', 'the first card is on screen');
        const firstPrompt = await promptWord();
        const firstId = await wordIdFor(firstPrompt);
        await page.locator(`[data-option="${await wrongOptionFor(firstId)}"]`).click();
        await page.locator('#next-card').click();
        // Work through the queue until the practice retry of the first word is
        // on screen (it is queued after the remaining cards), then skip it.
        let skippedPractice = false;
        for (let turn = 0; turn < 10 && !skippedPractice; turn += 1) {
          const state = await settleTurn();
          if (state === 'none') break;
          if (await isPracticeTurn()) {
            await page.locator('#skip-card').click();
            skippedPractice = true;
            break;
          }
          assert.equal(state, 'options', 'a first-pass card in this session is multiple choice');
          const id = await wordIdFor(await promptWord());
          await page.locator(`[data-option="${id}"]`).click();
          await page.locator('#next-card').click();
        }
        assert.equal(skippedPractice, true, 'the practice retry reached the screen and was skipped');
        assert.match(await page.locator('.pending-row').innerText(), /Đã bỏ qua \(1\)/);
        // The skipped practice card is on screen again (queue length one);
        // answer it (a typed retry) and let the session finish normally.
        assert.equal(await settleTurn(), 'typing', 'the skipped practice card is offered again');
        assert.equal(await isPracticeTurn(), true, 'the retry comes back as the practice turn');
        await page.locator('#spelling-input').fill('practice answer');
        await page.locator('#spelling-input').press('Enter');
        await page.locator('#next-card').click();
        await page.locator('.summary').waitFor({ timeout: 20000 });
        const summary = await page.locator('.summary').innerText();
        assert.match(summary, /0\s*\n?\s*Bỏ trống/,
          `RT-08: every word was graded, so nothing may be reported as blank (saw: ${summary.replace(/\n/g, ' | ')})`);
        assert.deepEqual(world.ownErrors, [], 'RT-08 practice-skip ran without page errors');
      });
    }

    markPhase("RT-03: WCAG 2.2 AA, light and dark, on every view.");
    // ---- RT-03: WCAG 2.2 AA (plus 2.0/2.1 A/AA), light and dark, on every view.
    // RC2 flagged a label mismatch on the brand/export controls (their
    // accessible names hid the visible text) and 2.77:1 locked-badge text.
    //
    // Round 9 (R9-22): this used to run only two rules
    // (`label-content-name-mismatch`, `color-contrast`), so "axe clean" meant
    // "two rules clean" - an unlabelled icon button or an empty table header
    // elsewhere on the page could not fail it. It now runs the full normative
    // WCAG 2.1 A/AA rule set on all six views, which is what the evidence
    // documents claim. A positive control runs first so a broken probe cannot
    // read as a pass: the same runner must report three known-bad nodes.
    {
      const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
      const WCAG = { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] };
      const runAxe = () => page.evaluate(async (runOnly) => {
        const result = await axe.run(document, { runOnly, resultTypes: ['violations'] });
        return result.violations.map(v => ({
          id: v.id,
          impact: v.impact,
          nodes: v.nodes.map(n => n.target.join(' ')).slice(0, 6)
        }));
      }, WCAG);
      const audit = async (label) => {
        await page.evaluate(axeSource);
        const violations = await runAxe();
        assert.deepEqual(violations, [], `RT-03 ${label}: ${JSON.stringify(violations)}`);
      };

      // Positive control: inject three defects axe must find. If this does not
      // fail, the probe or the axe build is broken and every audit below is
      // meaningless - so the assertion is on the control, not on the app.
      await page.evaluate(axeSource);
      const control = await page.evaluate(async (runOnly) => {
        const box = document.createElement('div');
        box.id = 'rt03-positive-control';
        box.innerHTML = '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7">'
          + '<p style="color:#eeeeee;background-color:#ffffff;font-size:14px">contrast control</p>'
          + '<button><svg width="16" height="16"><rect width="16" height="16"/></svg></button>';
        document.querySelector('main').appendChild(box);
        const result = await axe.run(box, { runOnly, resultTypes: ['violations'] });
        box.remove();
        return result.violations.map(v => v.id).sort();
      }, WCAG);
      for (const expected of ['button-name', 'color-contrast', 'image-alt']) {
        assert.ok(control.includes(expected),
          `RT-03 positive control: axe did not report ${expected} on known-bad markup (saw ${control.join(',') || 'nothing'}) - the audit below would be vacuous`);
      }

      for (const view of ['learn', 'dashboard', 'search', 'phrases', 'exams', 'settings']) {
        await page.locator(`button[data-view="${view}"]`).click();
        await page.waitForTimeout(250);
        await audit(`${view} (light)`);
      }
      await page.locator('button[data-view="learn"]').click();
      await page.waitForSelector('#brand-link');
      await page.evaluate(() => {
        const prefs = JSON.parse(localStorage.getItem('chuyen-anh.prefs.v1') || '{}');
        prefs.darkMode = true;
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify(prefs));
      });
      await page.reload();
      await page.waitForSelector('#brand-link');
      for (const view of ['learn', 'dashboard', 'search', 'phrases', 'exams', 'settings']) {
        await page.locator(`button[data-view="${view}"]`).click();
        await page.waitForTimeout(250);
        await audit(`${view} (dark)`);
      }

      markPhase("R9-23: the contrast axe cannot decide.");
      // ---- R9-23: the contrast axe cannot decide.
      // axe returns `incomplete` (not a violation) whenever a backdrop is a
      // gradient or a translucent chip, which in this app is exactly where the
      // fragile colour pairs live: white text on the primary gradient, and the
      // translucent count pill on top of it. R9-23 was found this way and axe
      // would never have reported it. Recompute those pairs from the computed
      // styles: take every gradient stop and every tinted layer, composite them,
      // and require AA at the element's own size threshold.
      const contrastOf = async () => page.evaluate(() => {
        const parse = value => {
          const parts = (String(value).match(/-?[\d.]+/g) || []).map(Number);
          if (parts.length < 3) return null;
          // `color(srgb 0.29 0.26 0.87 / 0.1)` is 0..1, `rgb(36,71,200)` is 0..255
          const unit = String(value).includes('.') && parts[0] <= 1.001 && parts[1] <= 1.001;
          const scale = unit ? 255 : 1;
          return { r: parts[0] * scale, g: parts[1] * scale, b: parts[2] * scale,
            a: parts.length > 3 ? parts[3] : 1 };
        };
        const lum = c => {
          const f = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
        };
        const ratio = (a, b) => {
          const hi = Math.max(lum(a), lum(b)), lo = Math.min(lum(a), lum(b));
          return (hi + 0.05) / (lo + 0.05);
        };
        const over = (top, bottom) => ({
          r: top.r * top.a + bottom.r * (1 - top.a),
          g: top.g * top.a + bottom.g * (1 - top.a),
          b: top.b * top.a + bottom.b * (1 - top.a)
        });
        const stopsOf = value => {
          const found = String(value).match(/(?:rgba?\([^)]*\)|color\(srgb [^)]*\))/g);
          return found ? found.map(parse).filter(Boolean) : [];
        };
        const probe = (selector, needed) => {
          const el = document.querySelector(selector);
          if (!el) return { selector, missing: true };
          const cs = getComputedStyle(el);
          const fg = parse(cs.color);
          const ownStops = stopsOf(cs.backgroundImage);
          const ownColor = parse(cs.backgroundColor);
          let backgrounds;
          if (ownStops.length) {
            // The element paints its own gradient (e.g. the sprint badge); the
            // translucent layer beneath it, if any, is the page behind that.
            backgrounds = ownStops;
          } else if (ownColor && ownColor.a >= 1) {
            backgrounds = [ownColor];
          } else {
            // A translucent chip (the nav count pill) sits on the PARENT's
            // gradient, not on the page background.
            const host = el.parentElement;
            const hostCs = host ? getComputedStyle(host) : null;
            const hostStops = hostCs ? stopsOf(hostCs.backgroundImage) : [];
            const bases = hostStops.length ? hostStops
              : hostCs && parse(hostCs.backgroundColor) ? [parse(hostCs.backgroundColor)]
              : [parse(getComputedStyle(document.documentElement).backgroundColor)];
            backgrounds = ownColor && ownColor.a > 0
              ? bases.filter(Boolean).map(base => over(ownColor, base))
              : bases.filter(Boolean);
          }
          const worst = Math.min(...backgrounds.map(bg => ratio(fg, bg)));
          return { selector, needed, worst: Number(worst.toFixed(2)), pass: worst >= needed };
        };
        return [
          // 10.9px / 14.4px white-on-readable: 4.5:1
          probe('.sprint-badge', 4.5),
          probe('.nav-button.active .nav-count', 4.5)
        ];
      });
      // The badge lives on the learn view; the loop above ended on settings.
      // Set the theme explicitly for each label and assert it took effect: an
      // earlier version of this loop inherited whatever theme the previous block
      // left behind and silently audited dark twice under a "light" label.
      for (const themeLabel of ['light', 'dark']) {
        await page.evaluate(label => {
          localStorage.setItem('chuyen-anh.theme.v1', label);
        }, themeLabel);
        await page.reload();
        await page.waitForSelector('#brand-link');
        assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), themeLabel,
          `R9-23: wanted to audit the ${themeLabel} theme but the app resolved a different one`);
        await page.locator('button[data-view="learn"]').click();
        await page.waitForSelector('.sprint-badge');
        const results = await contrastOf();
        for (const result of results) {
          assert.ok(!result.missing, `R9-23 ${themeLabel}: ${result.selector} not found`);
          assert.ok(result.worst >= result.needed,
            `R9-23 ${themeLabel}: ${result.selector} contrast ${result.worst}:1, needs ${result.needed}:1 (axe cannot see this: the backdrop is a gradient or a translucent chip)`);
        }
      }
      // Return to light for the rest of the suite.
      await page.evaluate(() => {
        const prefs = JSON.parse(localStorage.getItem('chuyen-anh.prefs.v1') || '{}');
        prefs.darkMode = false;
        localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify(prefs));
        localStorage.setItem('chuyen-anh.theme.v1', 'light');
      });
      await page.reload();
      await page.waitForSelector('#brand-link');
      await page.evaluate(() => localStorage.removeItem('chuyen-anh.prefs.v1'));
      await page.reload();
      await page.waitForSelector('#brand-link');
    }

    markPhase("Curation: an archived row stays findable and labelled, but it is not");
    // ---- Curation: an archived row stays findable and labelled, but it is not
    // part of the learning deck, so it offers no favourite toggle and cannot be
    // queued into a session.
    await page.locator('[data-view="search"]').click();
    await page.locator('#search-field').fill('broom');
    const archivedRow = page.locator('#results .vocab-row').first();
    await archivedRow.waitFor();
    assert.ok(await archivedRow.evaluate(node => node.classList.contains('vocab-row--archived')),
      'an archived word is visibly marked in search results');
    assert.equal(await archivedRow.locator('.fav').count(), 0, 'an archived row offers no favourite toggle');
    assert.match(await archivedRow.locator('.state-pill').innerText(), /Lưu trữ/);
    await page.locator('#search-field').fill('');
    await page.locator('#state-filter').selectOption('archived');
    assert.match(await page.locator('.results-meta').innerText(), /1\.271 kết quả · trang 1\/26 · mục lưu trữ không vào phiên học/,
      'the archived filter reports the reviewed archive, grouped for the reader, and its scope');
    assert.match(await page.locator('.brand-detail').innerText(), /6\.841 từ trọng tâm/,
      'the shell counts the focus deck, not every stored row');

    markPhase("About: name, real version, licence from LICENSE and a short purpose.");
    // ---- About: name, real version, licence from LICENSE and a short purpose.
    await page.locator('[data-view="settings"]').click();
    const about = page.locator('.about-panel');
    await about.waitFor();
    const aboutText = await about.innerText();
    assert.match(aboutText, /Chuyên Anh/);
    assert.match(aboutText, new RegExp(declaredVersion().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), 'the About panel shows the shipped version');
    assert.match(aboutText, /MIT License · © 2026 coderunknow/);
    assert.match(aboutText, /Flashcard từ vựng/);
    await about.locator('summary').click();
    assert.match(await about.locator('pre').innerText(), /Permission is hereby granted, free of charge/,
      'the licence text is the real MIT text, not a summary');
    assert.match(await page.locator('.settings .data-info').last().innerText(), /6\.841 từ trọng tâm · 1\.271 từ lưu trữ/);
    assert.equal(await page.locator('.skip-link').getAttribute('href'), '#content',
      'keyboard users can skip the chrome');

    markPhase("Diagnostics log: off by default, opt-in, downloadable, and erased when");
    // ---- Diagnostics log: off by default, opt-in, downloadable, and erased when
    // consent is withdrawn. The application must also make no network request
    // while the switch is used, and the downloaded file must not carry learner text.
    {
      const logNet = [];
      const onLogReq = req => {
        if (!req.url().startsWith(`http://127.0.0.1:${server.address().port}`) && !req.url().startsWith('blob:') && !req.url().startsWith('data:')) logNet.push(req.url());
      };
      page.on('request', onLogReq);
      await page.evaluate(() => { localStorage.removeItem('chuyen-anh.telemetry-consent.v1'); localStorage.removeItem('chuyen-anh.telemetry.v1'); });
      await page.reload();
      await page.locator('[data-session="new"]').waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.telemetry.v1')), null,
        'a device that never consented stores no diagnostics');
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.telemetry-consent.v1')), null);
      await page.locator('[data-view="settings"]').click();
      // The switch input is visually hidden behind its styled track, so it is
      // asserted through the control the learner actually clicks (the label).
      const telemetryToggle = page.locator('#telemetry-setting');
      const telemetrySwitch = page.locator('label.switch', { has: page.locator('#telemetry-setting') });
      await telemetryToggle.waitFor({ state: 'attached' });
      await telemetrySwitch.waitFor();
      assert.equal(await telemetryToggle.isChecked(), false, 'the diagnostics log is off by default');
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.telemetry.v1')), null, 'nothing was recorded while off');
      assert.equal(await page.locator('#telemetry-download').isDisabled(), true, 'there is nothing to download while off');

      // Turn it on, then produce a real event (a search visit).
      await telemetrySwitch.click();
      await page.locator('.toast').filter({ hasText: 'Đã bật nhật ký chẩn đoán' }).waitFor();
      const consent = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.telemetry-consent.v1')));
      assert.equal(consent.enabled, true);
      assert.match(consent.decidedAt, /^\d{4}-\d\d-\d\dT/, 'the consent decision is timestamped');
      await page.locator('[data-view="search"]').click();
      await page.locator('#search-field').fill('advers');
      await page.locator('#results .vocab-row').first().waitFor();
      const events = await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.telemetry.v1')));
      assert.ok(events.length >= 2, `expected boot/settings/search events, got ${events.length}`);
      assert.deepEqual([...new Set(events.map(event => event.kind))].filter(kind => !['boot', 'settings', 'search-open'].includes(kind)), []);
      assert.equal(JSON.stringify(events).includes('advers'), false, 'a search query is never recorded');
      assert.ok(events.every(event => typeof event.at === 'string' && typeof event.kind === 'string'));

      // The download is the report the learner sends, and it states its own limits.
      await page.locator('[data-view="settings"]').click();
      const [download] = await Promise.all([
        page.waitForEvent('download'),
        page.locator('#telemetry-download').click()
      ]);
      assert.match(download.suggestedFilename(), /^chuyen-anh-diagnostics-\d{4}-\d\d-\d\d\.json$/);
      const report = JSON.parse(fs.readFileSync(await download.path(), 'utf8'));
      assert.equal(report.product, 'Chuyen-Anh');
      assert.match(report.appVersion, new RegExp('^' + declaredVersion().replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$'));
      assert.equal(report.consent.enabled, true);
      assert.equal(report.eventCount, report.events.length);
      assert.equal(['mobile', 'tablet', 'desktop'].includes(report.environment.viewport), true, 'the viewport is bucketed, not exact');
      assert.equal(JSON.stringify(report).includes('advers'), false, 'the downloaded file carries no learner text');
      assert.equal(JSON.stringify(report).includes('Mozilla/5.0'), false, 'the user agent is not collected');
      assert.ok(Array.isArray(report.notCollected) && report.notCollected.length >= 5);

      // Withdrawing consent erases what was recorded.
      await telemetrySwitch.click();
      await page.locator('.toast').filter({ hasText: 'Đã tắt và xóa nhật ký chẩn đoán' }).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.telemetry.v1')), null,
        'turning the log off erases it');
      assert.equal(await page.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.telemetry-consent.v1')).enabled), false);
      await page.locator('[data-view="search"]').click();
      await page.waitForTimeout(150);
      assert.equal(await page.evaluate(() => localStorage.getItem('chuyen-anh.telemetry.v1')), null, 'nothing is recorded after withdrawal');

      // The English interface translates the panel and the switch.
      await page.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'en'));
      await page.reload();
      await page.locator('[data-view="settings"]').click();
      const privacyText = await page.locator('[aria-labelledby="privacy-title"]').innerText();
      // `.panel-heading` is upper-cased by CSS, and innerText reflects that.
      assert.match(privacyText, /Privacy & diagnostics log/i);
      assert.match(privacyText, /Record a diagnostics log/);
      assert.match(privacyText, /Download the log \(JSON\)/);
      assert.equal(await page.locator('#telemetry-setting').isChecked(), false, 'the withdrawal survives a reload');
      assert.deepEqual(logNet, [], 'the diagnostics feature makes no network request');
      page.off('request', onLogReq);
      await page.evaluate(() => localStorage.setItem('chuyen-anh.language.v1', 'vi'));
      await page.reload();
      await page.locator('[data-session="new"]').waitFor();
    }

    const failing = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const failingErrors = [];
    failing.on('pageerror', error => failingErrors.push(error.message));
    failing.on('dialog', dialog => dialog.accept());
    await failing.clock.setFixedTime(new Date('2026-10-13T12:00:00Z'));
    await failing.addInitScript(() => {
      Storage.prototype.setItem = function () { throw new Error('quota exceeded'); };
    });
    await failing.goto(`http://127.0.0.1:${server.address().port}`);
    // This page inherits the origin's storage from the previous scenario, so start
    // from an empty device to make "nothing was stored" a real assertion.
    // Storage.prototype.clear is not overridden; only writes fail.
    await failing.evaluate(() => localStorage.clear());
    await failing.reload();
    await failing.locator('[data-session="new"]').waitFor();
    await failing.locator('[data-view="settings"]').click();
    await failing.locator('#reset-setting').click();
    await failing.locator('.toast').filter({ hasText: 'Không thể xóa dữ liệu' }).waitFor();
    assert.equal(await failing.locator('.toast').filter({ hasText: 'Đã xóa dữ liệu học' }).count(), 0, 'a failed wipe is not reported as success');
    // A partial refusal is reported as partial, never as success. Only the hard-word store refuses
    // here, so the five learner stores really are cleared: the old code showed the success toast
    // because it only consulted persist(), which writes those five keys and not this one.
    // A context of its own: the seeding page below must share its localStorage, and this
    // Playwright build does not allow newPage() on a browser that already has an implicit context.
    const partialContext = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    const partial = await partialContext.newPage();
    const partialErrors = [];
    partial.on('pageerror', error => partialErrors.push(error.message));
    partial.on('dialog', dialog => dialog.accept());
    await partial.addInitScript(() => {
      const realSet = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (String(key) === 'chuyen-anh.flagged.v1') throw new Error('quota exceeded');
        return realSet.call(this, key, value);
      };
    });
    // Seed the hard word in a page WITHOUT the override, and with the same origin storage.
    // addInitScript runs on every navigation of `partial`, so the seeding page must be a different
    // page; and this Playwright build gives each browser.newPage() its own context, so the seeding
    // page is created from `partial`'s context to share its localStorage.
    const seedPage = await partialContext.newPage();
    await seedPage.goto(`http://127.0.0.1:${server.address().port}`);
    await seedPage.evaluate(() => localStorage.setItem('chuyen-anh.flagged.v1', JSON.stringify(['1'])));
    await seedPage.close();
    await partial.goto(`http://127.0.0.1:${server.address().port}`);
    await partial.locator('[data-session="new"]').waitFor();
    await partial.locator('[data-session="new"]').waitFor();
    await partial.locator('[data-view="settings"]').click();
    await partial.locator('#reset-setting').click();
    const partialToast = partial.locator('.toast').filter({ hasText: 'Không thể xóa dữ liệu' });
    await partialToast.waitFor();
    assert.equal(await partial.locator('.toast').filter({ hasText: 'Đã xóa dữ liệu học' }).count(), 0,
      'a reset that only partly cleared is not reported as success');
    const partialText = await partialToast.innerText();
    assert.match(partialText, /Không xóa được: danh sách từ khó/,
      'the failure names the store that survived');
    assert.equal(await partial.evaluate(() => localStorage.getItem('chuyen-anh.flagged.v1')), JSON.stringify(['1']),
      'the surviving store really is still there, which is why the message must not claim a wipe');
    assert.deepEqual(partialErrors, [], 'a refused write raises no page error');
    await partialContext.close();

    await failing.locator('#import-setting').setInputFiles({ name: 'active.json', mimeType: 'application/json', buffer: activeBackup });
    await failing.locator('.toast').filter({ hasText: 'Không thể lưu dữ liệu vừa nhập' }).waitFor();
    assert.equal(await failing.locator('.toast').filter({ hasText: 'Đã khôi phục tiến độ' }).count(), 0, 'a failed import is not reported as success');
    assert.equal(await failing.evaluate(() => localStorage.getItem('chuyen-anh.progress.v1')), null, 'nothing was stored');
    const deviceAfterFailedWrites = await failing.evaluate(() => ({ ...localStorage }));
    await failing.locator('[data-view="search"]').click();
    await failing.locator('#search-field').fill('advers');
    await failing.locator('#results .vocab-row').first().waitFor();
    const failingRows = await failing.locator('#results .vocab-row').count();
    await failing.locator('#results .vocab-row .fav').first().click();
    await failing.locator('.toast').filter({ hasText: 'Không thể lưu danh sách yêu thích' }).waitFor();
    assert.equal(await failing.locator('#search-field').inputValue(), 'advers');
    assert.equal(await failing.locator('#results .vocab-row').count(), failingRows);
    await failing.locator('#theme-button').click();
    await failing.locator('.toast').filter({ hasText: 'Không thể lưu giao diện' }).waitFor();
    assert.deepEqual(await failing.evaluate(() => ({ ...localStorage })), deviceAfterFailedWrites, 'failed writes leave the device unchanged');
    assert.deepEqual(failingErrors, []);
    await failing.close();

    markPhase("rc5: \"only after answering\" deletes the preview stage; it does not mask it.");
    // ---- rc5: "only after answering" deletes the preview stage; it does not mask it.
    // A separate page keeps the scenarios above untouched. The device starts empty,
    // the preference is chosen in Settings, and every visible surface is checked for
    // the two ways rc4 could leak: a mask, or a gloss printed in clear text.
    // A second full 14 MB document in the same exhausted Chromium process killed
    // this suite (and rc5's baseline) after ~9 minutes on a 2-CPU sandbox. Close
    // the finished process, launch a fresh one, then open the single rc5 page.
    await browser.close();
    browser = (await launchSelectedBrowser()).browser;
    const rc5 = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
    failedPage = rc5;
    const rc5Errors = [];
    rc5.on('pageerror', error => rc5Errors.push(error.message));
    await rc5.goto(`http://127.0.0.1:${server.address().port}`);
    await rc5.evaluate(() => localStorage.clear());
    await rc5.reload();
    await rc5.locator('[data-session="new"]').waitFor();
    await rc5.locator('[data-view="settings"]').click();
    await rc5.locator('#setting-meanings-hide').click();
    await rc5.locator('#setting-meanings-hide[aria-pressed="true"]').waitFor();
    assert.equal(await rc5.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.presentation.v1')).meanings), 'hide',
      'the preference is stored on its own key');

    // A lookup row keeps the headword, part of speech, state and favourite, and
    // drops the gloss column instead of printing a placeholder.
    await rc5.locator('[data-view="search"]').click();
    await rc5.locator('#search-field').fill('advers');
    await rc5.locator('#results .vocab-row').first().waitFor();
    assert.equal(await rc5.locator('#results .vocab-list--no-gloss').count(), 1, 'the results list drops the gloss column');
    assert.equal(await rc5.locator('#results .vocab-meaning').count(), 0, 'no gloss and no mask in the results');
    assert.equal((await rc5.locator('#results').innerText()).includes('•'), false, 'the results never print a mask');
    assert.equal(await rc5.locator('#results .vocab-word').first().isVisible(), true, 'the headword is still there');

    // The phrase bank list follows the same rule.
    await rc5.locator('[data-view="phrases"]').click();
    await rc5.locator('.vocab-row').first().waitFor();
    assert.equal(await rc5.locator('.vocab-row--no-gloss').count() > 0, true, 'phrase rows drop the gloss column');
    assert.equal(await rc5.locator('.vocab-row .vocab-meaning').count(), 0, 'the phrase bank prints no gloss and no mask');

    // A new-word session opens on the exercise: no introduction panel, no gate
    // button, and the required stimulus is already on the card.
    await rc5.locator('[data-view="learn"]').click();
    await rc5.locator('[data-session="new"]').click();
    await rc5.locator('.flashcard').waitFor();
    assert.equal(await rc5.locator('.first-look').count(), 0, 'the preview stage is skipped, not masked');
    assert.equal(await rc5.locator('#start-quiz').count(), 0, 'there is no "start the quiz" gate to dismiss');
    assert.equal(await rc5.locator('#meaning-toggle').getAttribute('aria-pressed'), 'true',
      'the card still reports the active preference');
    assert.equal((await rc5.locator('.flashcard').innerText()).includes('•'), false, 'the card never prints a mask');
    const stimulus = await rc5.evaluate(() => ({
      prompt: Boolean(document.querySelector('.flashcard .prompt')),
      options: document.querySelectorAll('.flashcard .option').length,
      spelling: Boolean(document.querySelector('.flashcard .spelling')),
      board: Boolean(document.querySelector('.flashcard .match-board, .flashcard [data-match]'))
    }));
    assert.equal(stimulus.prompt || stimulus.options > 0 || stimulus.spelling || stimulus.board, true,
      'the exercise itself is shown immediately');

    // Grading still prints the answer. The exercise is whatever the session
    // picked, so answer it the way its own control expects.
    const card = rc5.locator('.flashcard');
    if (await card.locator('[data-option]:enabled').count() > 0) {
      await card.locator('[data-option]:enabled').first().click();
    } else if (await card.locator('#submit-answer').count() > 0) {
      await card.locator('#spelling-input').fill('adversity');
      await card.locator('#submit-answer').click();
    } else {
      await card.locator('.reveal').first().click();
      await card.locator('#reveal-correct').click();
    }
    await rc5.locator('#feedback-area .vocab-meaning').first().waitFor();
    const graded = await rc5.locator('#feedback-area').innerText();
    assert.equal(graded.length > 0, true, 'the graded answer is still printed after answering');
    assert.equal(await rc5.locator('#feedback-area .vocab-meaning').count() > 0, true,
      'the gloss appears once the card is graded');
    assert.equal(await rc5.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.presentation.v1')).meanings), 'hide',
      'grading never flips the preference');

    // Reload first: the session below must start from the study home, and the
    // preference lives in storage, so a reload is both safe and deterministic.
    await rc5.reload();
    await rc5.locator('[data-session="new"]').waitFor();
    assert.equal(await rc5.evaluate(() => JSON.parse(localStorage.getItem('chuyen-anh.presentation.v1')).meanings), 'hide',
      'the preference survives a reload');

    // Switching back restores the introduction, with the real gloss and no mask.
    await rc5.locator('[data-view="settings"]').click();
    await rc5.locator('#setting-meanings-show').click();
    await rc5.locator('#setting-meanings-show[aria-pressed="true"]').waitFor();
    await rc5.locator('[data-view="learn"]').click();
    await rc5.locator('[data-session="new"]').click();
    await rc5.locator('.first-look').waitFor();
    assert.equal(await rc5.locator('#start-quiz').count(), 1, 'the introduction has its own start button again');
    const firstLookText = await rc5.locator('.first-look').innerText();
    assert.equal(firstLookText.includes('•'), false, 'the introduction prints the gloss, never a mask');
    assert.equal(await rc5.locator('.first-look .vocab-meaning').first().innerText().then(text => text.trim().length > 0), true,
      'the introduction carries the real Vietnamese gloss');
    assert.equal(await rc5.locator('[data-reveal-meaning], [data-reveal-phrase]').count(), 0,
      'no per-word reveal control exists in either mode');
    markPhase("rc7: a gloss that quotes its own headword never prints the answer");
    // ---- rc7: a gloss that quotes its own headword never prints the answer
    // inside the question. Record 453 "Derive" is glossed "bắt nguồn từ
    // (derive from); thu được, rút ra (derive sth from)": before rc7 the
    // Việt→Anh prompt contained the very word being asked for. The browser
    // sees the masked prompt before answering and the recorded gloss only
    // in the post-answer feedback.
    // Reuse the rc5 page: it is already open on the relaunched browser, and
    // one more fresh 14 MB page is exactly what exhausted this sandbox in rc6.
    const rc7 = rc5;
    const rc7ErrorCount = rc5Errors.length;
    await rc7.goto(`http://127.0.0.1:${server.address().port}`);
    await rc7.evaluate(() => {
      localStorage.clear();
      const now = Date.now();
      // One prior correct answer: not new (no introduction) and the classic
      // rotation lands on recall, the direction whose prompt is the gloss.
      localStorage.setItem('chuyen-anh.progress.v1', JSON.stringify({
        453: { id: '453', state: 'review', correctCount: 1, wrongCount: 0, streak: 1, lastReviewed: now - 86400000, nextReview: now - 3600000, interval: 1, ease: 2.5, difficulty: 0.3 }
      }));
      localStorage.setItem('chuyen-anh.favorites.v1', JSON.stringify(['453']));
      // rc10: favourites obey the CEFR filter, and this fixture's starred words
      // are unclassified, so the fixture must select every level including Unclassified.
      localStorage.setItem('chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true }));
      localStorage.setItem('chuyen-anh.prefs.v1', JSON.stringify({ sessionSize: 10, keyboardShortcuts: true, darkMode: false }));
    });
    await rc7.reload();
    await rc7.locator('[data-session="favorites"]').click();
    await rc7.locator('.flashcard').waitFor();
    assert.equal(await rc7.locator('#start-quiz').count(), 0, 'a reviewed word opens on its question');
    const rc7Prompt = (await rc7.locator('.flashcard .prompt').innerText()).trim();
    assert.equal(rc7Prompt, 'bắt nguồn từ (_____ from); thu được, rút ra (_____ sth from)',
      'the Việt→Anh prompt masks the headword quoted inside its own gloss');
    const rc7SubPrompt = (await rc7.locator('.flashcard .sub-prompt').innerText()).trim();
    assert.equal(/derive/i.test(`${rc7Prompt} ${rc7SubPrompt}`), false, 'no pre-answer prompt surface prints the answer');
    const rc7Options = await rc7.evaluate(() => [...document.querySelectorAll('.flashcard .option')]
      .map(button => button.querySelector('span:last-child')?.textContent.trim()));
    assert.equal(rc7Options.filter(text => text === 'Derive').length, 1,
      'the answer itself remains exactly one of the selectable options');
    await rc7.locator('[data-option="453"]').click();
    await rc7.locator('#feedback-area .feedback').waitFor();
    assert.equal((await rc7.locator('#feedback-area').innerText()).includes('(derive from)'), true,
      'the recorded gloss is printed in full only after answering');
    assert.equal(rc5Errors.length, rc7ErrorCount, 'no page errors during the rc7 scenario');
    assert.deepEqual(rc5Errors, []);
    await rc5.close();


    assert.deepEqual(errors, []);
    reportPhaseTimings(engineLabel);

    console.log(`PASS: ${engineLabel} ${browser.version()} — first-look introduction for new words, same-part-of-speech distractors, cloze options absent from the sentence, revealed answers locked to self-assessment, corrective retrieval, bounded retries, R, skips, first-pass history, existing progress preserved, persistence, import/export, keyboard focus, light/dark, 320/375/768px responsive layout, reduced-motion setting, search state across a favorite toggle, session clearing on reset/import, the ID 448 historical label, named option groups, shortcuts limited to the visible card, failed writes reported truthfully, JSON backup round-trips that keep every retained session, blank spelling submissions ignored, single-graded self-assessment, skip locked after a reveal, and 'Học cấp tốc' processing all ten requested words with a truthful single correction, automatic advance only after correct answers, accurate first-pass statistics, persisted progress, an immediate hand-off with the graded answer carried onto the next card, a queue that never shifts while another screen is open, and interface copy on a consolidation turn translated in the English interface; the beta5 priority configuration with all eight exercise types, a matching board driven from the keyboard, a skipped question reopened from the pending list, a hard word marked and unmarked, a real one-minute timed session that ends on its results with unanswered questions reported as blank, a v1 backup that keeps the device hard-word list, English rendering of every new screen, and the beta6 regressions: a priority session started from Settings opens where the learner can see it, a classic session reports only its own XP, a typed answer survives the star/flag toggles, a sprint honours the timer, a start that cannot run explains itself, a new session inherits no skipped questions, and the beta7 phrase bank: 1,094 phrases browsed, searched, filtered by type and level, practised for ten turns with typed and multiple-choice retrieval recorded in its own store while word progress stayed byte-identical, English rendering of the phrase screens, and a reset that clears phrase progress; the RC2 remediation regressions: two-tab grades surviving cross-tab writes with wipes never resurrected, an over-quota restore failing atomically with a truthful error then recovering fully once space is freed, the day streak moving only on first-pass correct answers — typed, chosen, self-assessed, and match resolutions alike — and skipped cards counted exactly once, at expiry and in a finished session; the curation release: an archived word marked in Tra cứu with no favourite toggle and a 1.271-row archived scope, every count driven by the 6,841-word focus deck, and an About panel stating the real version and the MIT licence read from LICENSE; the opt-in diagnostics log: off by default with no key on a device that never consented, a timestamped consent record, boot/settings/search events with no search text inside them, a downloaded report that names what it omits and carries no user agent, erasure on withdrawal; the rc7 answer-leakage regression: a gloss quoting its own headword is masked in the pre-answer prompt and printed in full only in feedback; no page errors.`);
  } catch (error) {
    // Capture first: the `finally` below closes the browser, and a closed browser
    // cannot take a screenshot. Rethrowing keeps the exit code and the message.
    await captureFailureScreenshot();
    throw error;
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {
  console.error(error);
  // The exit code alone is not diagnosable when the Actions log cannot be fetched: this is what
  // the check-runs annotations API returns.
  announceFailure(error, { label: 'browser-learning' });
  process.exitCode = 1;
});
