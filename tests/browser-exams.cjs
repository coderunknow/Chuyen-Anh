// Real-browser regression suite for the offline archive, scoring, corrections,
// persistence and the session-focus control. Run sequentially after browser-learning.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const playwright = require('playwright-core');
const { declaredVersion } = require(path.join(__dirname, 'helpers/release_version.cjs'));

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


// Failure capture, reachable from inside `main()` before the `finally` closes the
// browser. Capturing from `main().catch` ran *after* `browser.close()`, which
// closes every page, so the screenshot always threw (CodeRabbit, PR #86).
let failedPage = null;

async function captureFailureScreenshot() {
  const dir = process.env.BROWSER_SCREENSHOT_DIR;
  if (!dir || !failedPage) return;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const engine = (process.env.BROWSER_ENGINE || 'chromium').toLowerCase();
    await failedPage.screenshot({ path: path.join(dir, `exams-${engine}-failure.png`), fullPage: true });
    console.error(`failure screenshot written to ${dir}`);
  } catch (shotError) {
    console.error(`could not capture a failure screenshot: ${shotError.message}`);
  }
}

async function main() {
  const html = fs.readFileSync(path.join(__dirname, '../index.html'));
  const keyManifest = JSON.parse(fs.readFileSync(path.join(__dirname, '../data/exam-answer-keys.json'), 'utf8'));
  const screenshotDir = process.env.BROWSER_SCREENSHOT_DIR;
  if (screenshotDir) fs.mkdirSync(screenshotDir, { recursive: true });
  const server = http.createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  let browser, engineName = 'chromium', serverClosed = false;
  try {
    ({ browser, engineName } = await launchSelectedBrowser());
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    // The page a failure should be photographed from; the file:// scenario
    // reassigns it below.
    failedPage = page;
    await page.clock.setFixedTime(new Date('2026-10-29T12:00:00Z'));
    const errors = [], external = [];
    const origin = `http://127.0.0.1:${server.address().port}`;
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => { if (!request.url().startsWith(origin)) external.push(request.url()); });
    await page.goto(origin);
    await page.locator('[data-view="exams"]').click();
    await page.locator('#exam-results-count').filter({ hasText: '106 bản chép' }).waitFor();
    const catalogueWarning = await page.locator('.exam-warning').first().innerText();
    assert.match(catalogueWarning, /chỉ chấm những câu có khóa đáp án dùng được/i);
    assert.match(catalogueWarning, /câu chấm được/i);
    assert.match(catalogueWarning, /không chấm/i);
    assert.doesNotMatch(catalogueWarning, /chấm 100%/i, 'the catalogue must not promise 100% scoring');
    assert.match(await page.locator('.exam-warning').innerText(), /audio nghe không được nhúng/i);
    assert.equal(await page.locator('#exam-list .exam-card').count(), 24);
    await page.locator('#exam-search').fill('thai nguyen');
    await page.locator('[data-exam-open="2025/thai-nguyen/so"]').click();
    await page.locator('#exam-practice-start').waitFor();
    assert.match(await page.locator('.exam-practice-note').innerText(), /không phải điểm (?:thi )?chính thức/i);
    assert.equal(await page.locator('.exam-document script, .exam-document img, .exam-document iframe').count(), 0);
    assert.match(await page.locator('.exam-source-metadata').innerText(), /SHA-256/);
    const paper = keyManifest.records.find(record => record.id === '2025/thai-nguyen/so');
    assert.ok(paper && paper.questionCount > 20);
    await page.locator('#exam-practice-start').click();
    await page.locator('#exam-current-question-heading').waitFor();
    assert.equal(await page.locator('[data-question-index]').count(), paper.questionCount);
    assert.equal(await page.locator('.exam-key-correction').count(), 0, 'no key UI before submission');
    assert.equal(await page.locator('.exam-pill-success').count(), 0, 'no correctness feedback before submission');
    assert.doesNotMatch(await page.locator('.exam-practice').innerText(), /Đáp án đối chiếu/);
    // Answer up to six keyed choice questions from the generated key data. The
    // test uses the same key IDs the app uses; it never invents correctness.
    let expectedCorrect = 0, expectedWrong = 0;
    const keyed = paper.answerKeys;
    for (let index = 0; index < paper.questionCount && expectedCorrect + expectedWrong < 6; index += 1) {
      await page.locator(`[data-question-index="${index}"]`).click();
      const options = page.locator('[data-practice-choice]');
      if (await options.count() === 0) continue;
      const key = keyed[index];
      if (!key?.candidates?.length || !key.candidates.every(id => id.startsWith('choice-'))) continue;
      const wantCorrect = expectedCorrect < 3;
      let target = wantCorrect ? key.candidates[0] : `choice-${key.candidates[0].replace('choice-', '') === 'A' ? 'B' : 'A'}`;
      const available = await options.evaluateAll(nodes => nodes.map(node => node.dataset.practiceChoice));
      if (!available.includes(target)) continue;
      await page.locator(`[data-practice-choice="${target}"]`).click();
      if (wantCorrect) expectedCorrect += 1; else expectedWrong += 1;
    }
    assert.equal(expectedCorrect, 3, 'three keyed choices were answered correctly');
    assert.equal(expectedWrong, 3, 'three keyed choices were answered incorrectly');
    await page.locator('#exam-review-answers').click();
    assert.equal(await page.locator('.exam-key-correction').count(), 0, 'pre-submit review still hides keys');
    await page.locator('#exam-submit').click();
    await page.locator('#exam-submission-summary').waitFor();
    assert.equal(Number(await page.locator('#exam-practice-correct-count').innerText()), expectedCorrect);
    assert.equal(Number(await page.locator('#exam-practice-incorrect-count').innerText()), expectedWrong);
    assert.equal(Number(await page.locator('#exam-practice-provisional-count').innerText()) >= 6, true);
    assert.equal(await page.locator('#exam-practice-graded-count').count(), 1);
    // The denominator is now the number of scorable items, not the parsed item
    // count, so the assertion checks the semantics instead of a hard-coded ratio.
    const summaryText = await page.locator('#exam-submission-summary').innerText();
    const denominator = Number(await page.locator('#exam-practice-denominator-count').innerText());
    assert.ok(denominator > 0 && denominator <= paper.questionCount, `denominator ${denominator} must be the scorable subset`);
    assert.match(summaryText, new RegExp(`3/${denominator} điểm trên ${denominator} câu chấm được`));
    // The paper scorable rate now prints its percentage in parentheses, so the
    // assertion checks both numbers and the percent sign instead of punctuation.
    assert.match(summaryText, /\d+\/\d+ câu \(\d+(\.\d+)?%\); \d+ câu không chấm được/);
    // The efficiency line now uses the graded denominator so an answered but
    // unscorable item cannot drag a correct result towards 0 % (rc9 review round).
    assert.match(await page.locator('#exam-submission-summary').innerText(), /trên 6 câu đã chấm: 3\/6 — 50%/);
    assert.match(await page.locator('#exam-submission-summary').innerText(), /KHÔNG phải điểm thi chính thức/i);
    assert.match(await page.locator('#exam-confidence-breakdown').innerText(), /HIGH:[\s\S]*MEDIUM:[\s\S]*LOW:[\s\S]*VERY_LOW:/);
    assert.match(await page.evaluate(() => localStorage.getItem('chuyen-anh.exam-results.v1')), /"attempts"/);
    await page.locator('#exam-review-submitted').click();
    assert.ok(await page.locator('.exam-practice-review-item').count() > 0, 'submitted review lists every item');
    assert.match(await page.locator('.exam-practice-review-list').innerText(), /Bản chép đơn nguồn|Suy luận ngôn ngữ học|Phục dựng từ HTML\/OCR|Thiếu ngữ liệu/);
    await page.locator('[data-review-question="0"]').click();
    await page.locator('#exam-current-question-heading').waitFor();
    // Locate a graded choice item through the same DOM state a learner sees.
    let correctionTarget = null;
    for (let index = 0; index < paper.questionCount && !correctionTarget; index += 1) {
      if (!paper.answerKeys[index]?.candidates?.length) continue;
      await page.locator(`[data-question-index="${index}"]`).click();
      if (await page.locator('.exam-key-correction').count()) correctionTarget = index;
    }
    assert.notEqual(correctionTarget, null, 'at least one submitted item can be corrected');
    await page.locator('.exam-key-correction summary').click();
    const keyInput = page.locator('#exam-key-correct-input');
    const originalKey = await keyInput.inputValue();
    const replacement = /^A$/.test(originalKey.trim()) ? 'B' : 'A';
    await keyInput.fill(replacement);
    await page.locator('#exam-key-correct-note').fill('Browser regression: learner corrected the key.');
    await page.locator('#exam-key-correct-save').click();
    await page.locator('.toast-success').waitFor();
    assert.match(await page.locator('.toast-success').innerText(), /hiệu chỉnh người học/i);
    assert.match(await page.evaluate(() => localStorage.getItem('chuyen-anh.exam-results.v1')), /user_confirmed/);
    await page.locator('#exam-practice-back').click();
    await page.locator('#exam-submission-summary').waitFor();
    assert.match(await page.locator('#exam-submission-summary').innerText(), /hiệu chỉnh|Có hiệu chỉnh|Đã chấm/);
    // History survives reload and can be inspected.
    await page.reload();
    await page.locator('[data-view="settings"]').click();
    await page.locator('#exam-history-list .exam-history-row').waitFor();
    assert.equal(await page.locator('#exam-history-list .exam-history-row').count(), 1);
    await page.locator('[data-exam-history-open]').click();
    await page.locator('#exam-submission-summary').waitFor();
    assert.match(await page.locator('#exam-submission-summary').innerText(), /Kết quả luyện đề/);
    // Export / malformed import / valid import round trip.
    await page.locator('[data-view="settings"]').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#exam-history-export').click();
    const download = await downloadPromise;
    const exportPath = await download.path();
    const exported = JSON.parse(fs.readFileSync(exportPath, 'utf8'));
    assert.equal(exported.schemaVersion, 1);
    assert.equal(exported.attempts.length, 1);
    const malformed = Buffer.from(JSON.stringify({ schemaVersion: 99, attempts: [{}] }));
    await page.locator('#exam-history-import').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: malformed });
    await page.locator('.toast-error').waitFor();
    assert.equal(await page.locator('#exam-history-list .exam-history-row').count(), 1, 'malformed import changed nothing');
    page.once('dialog', dialog => dialog.accept());
    await page.locator('#exam-history-clear').click();
    await page.locator('#exam-history-list .empty').waitFor();
    await page.locator('#exam-history-import').setInputFiles({ name: 'history.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(exported)) });
    await page.locator('#exam-history-list .exam-history-row').waitFor();
    assert.equal(await page.locator('#exam-history-list .exam-history-row').count(), 1, 'valid history imports atomically');
    // Session focus: an off group's focus button is operable, not a dead disabled control.
    const focusButtons = page.locator('#settings-focus [data-focus]');
    assert.ok(await focusButtons.count() > 1);
    assert.equal(await focusButtons.evaluateAll(nodes => nodes.some(node => node.disabled)), false, 'no focus control is disabled');
    const firstGroup = page.locator('#settings-groups [data-group]').first();
    const groupName = await firstGroup.getAttribute('data-group');
    await firstGroup.click();
    await page.locator(`#settings-groups [data-group="${groupName}"][aria-pressed="false"]`).waitFor();
    const focusButton = page.locator(`#settings-focus [data-focus="${groupName}"]`);
    assert.notEqual(await focusButton.evaluate(node => getComputedStyle(node).cursor), 'not-allowed');
    await focusButton.focus();
    await page.keyboard.press('Enter');
    await page.locator(`#settings-groups [data-group="${groupName}"][aria-pressed="true"]`).waitFor();
    assert.equal(await focusButton.getAttribute('aria-pressed'), 'true');
    // English + Modern, responsive summary/catalogue/practice.
    await page.locator('[data-interface="modern"]').first().click();
    await page.locator('#language-setting').selectOption('en');
    await page.locator('[data-view="exams"]').click();
    await page.locator('#exam-results-count').filter({ hasText: '106 transcriptions' }).waitFor();
    const catalogueWarningEn = await page.locator('.exam-warning').first().innerText();
    assert.match(catalogueWarningEn, /only the items whose stored key can actually answer them/i);
    assert.match(catalogueWarningEn, /not scored/i);
    assert.doesNotMatch(catalogueWarningEn, /score 100%/i, 'the English catalogue must not promise 100% scoring');
    for (const viewport of [{ width: 320, height: 720 }, { width: 375, height: 812 }, { width: 768, height: 900 }, { width: 1024, height: 900 }, { width: 1440, height: 1000 }]) {
      await page.setViewportSize(viewport);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `catalogue fits ${viewport.width}px`);
      if (screenshotDir) await page.screenshot({ path: path.join(screenshotDir, `rc8-catalogue-${engineName}-${viewport.width}.png`), fullPage: true });
    }
    await page.locator('#exam-search').fill('dak lak');
    await page.locator('[data-exam-open="2026/dak-lak/so"]').click();
    await page.locator('#exam-practice-start').waitFor();
    for (const viewport of [{ width: 320, height: 720 }, { width: 375, height: 812 }, { width: 768, height: 900 }, { width: 1024, height: 900 }, { width: 1440, height: 1000 }]) {
      await page.setViewportSize(viewport);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, `practice fits ${viewport.width}px`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.locator('#exam-detail-back').click();
    await page.locator('#exam-search').fill('binh phuoc');
    await page.locator('[data-exam-open="2022/binh-phuoc/so"]').click();
    await page.locator('.exam-ocr-warning').waitFor();
    assert.equal(await page.locator('#exam-practice-start').count(), 1, 'HTML/OCR record opens interactive practice with explicit warning');
    assert.match(await page.locator('.exam-ocr-warning').innerText(), /HTML\/OCR/);
    await page.locator('#exam-practice-start').click();
    await page.locator('#exam-current-question-heading').waitFor();
    assert.match(await page.locator('.exam-practice-question .exam-meta-badges').innerText(), /LOW|VERY_LOW/);
    const axeSource = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
    await page.evaluate(axeSource);
    const examAxeViolations = await page.evaluate(async () => {
      const result = await axe.run(document, {
        runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
        resultTypes: ['violations']
      });
      return result.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.target.join(' ')).slice(0, 4) }));
    });
    assert.deepEqual(examAxeViolations, [], `exam view WCAG 2.2 AA axe violations: ${JSON.stringify(examAxeViolations)}`);

    // Verify 2022/hai-phong/so rawUnsafeHtml (<studying ...>) is escaped inert text in live DOM.
    await page.locator('#exam-detail-back').click();
    await page.locator('#exam-search').fill('hai phong');
    await page.locator('[data-exam-open="2022/hai-phong/so"]').click();
    await page.locator('.exam-document').waitFor();
    assert.equal(await page.evaluate(() => document.querySelectorAll('studying').length), 0,
      'angle-bracket constituent in 2022/hai-phong/so never creates a DOM element');
    assert.match(await page.locator('.exam-document').innerText(),
      /<studying the species of dolphin called bottlenose dolphins>/,
      'angle-bracket constituent is preserved as literal visible text');

    // ---- Round 9 R9-21: no exam table may expose a nameless column header.
    // The markdown renderer sized the header row to `max(header, body)` cells
    // and filled the gap from `undefined`, so a paper whose transcription has a
    // shorter header row than body row produced `<th scope="col"></th>`. The
    // suite used to open a single paper, which happens to be well formed, so
    // this survived CI. Sweep every openable record instead.
    // The assertion reads the usable name of each header (text, else aria-label),
    // so it fails on a nameless <th> but not on an intentionally empty <td>.
    {
      await page.locator('button[data-view="exams"]').click();
      await page.locator('#exam-search').fill('');
      await page.waitForSelector('[data-exam-open]');
      const sweep = [];
      const openable = await page.evaluate(() => [...document.querySelectorAll('[data-exam-open]')]
        .map(el => el.dataset.examOpen));
      assert.ok(openable.length >= 20,
        `expected at least 20 openable exam records, saw ${openable.length}`);
      for (const id of openable) {
        await page.evaluate(record => document.querySelector(`[data-exam-open="${record}"]`).click(), id);
        await page.waitForSelector('.exam-document');
        const stat = await page.evaluate(() => {
          const headers = [...document.querySelectorAll('.exam-document table.exam-table thead th')];
          const name = th => (th.getAttribute('aria-label') || '').trim() || th.textContent.trim();
          const nameless = headers.filter(th => !th.getAttribute('scope') || !name(th));
          return {
            tables: document.querySelectorAll('.exam-document table.exam-table').length,
            headers: headers.length,
            nameless: nameless.length,
            where: nameless.slice(0, 3).map(th => th.outerHTML.slice(0, 120))
          };
        });
        sweep.push({ id, ...stat });
        assert.equal(stat.nameless, 0,
          `${id}: ${stat.nameless} nameless column header(s) in ${stat.tables} table(s): ${stat.where.join(' | ')}`);
        await page.locator('#exam-detail-back').click();
        await page.waitForSelector('[data-exam-open]');
      }
      const tables = sweep.reduce((n, r) => n + r.tables, 0);
      const headers = sweep.reduce((n, r) => n + r.headers, 0);
      // Guard against a vacuous pass: the sweep must have actually parsed tables.
      assert.ok(tables > 400 && headers > 1000,
        `sweep parsed ${tables} tables / ${headers} headers, which is too few to be meaningful`);
      console.log(`    exam table headers: ${sweep.length} papers, ${tables} tables, ${headers} headers, 0 nameless`);
    }

    // ---- Paper navigation must walk the list's order (PR #105).
    // The archive block ships oldest-first while the list sorts newest-first, and the detail view
    // used to index the block directly. On the shipped data that made 10 of 212 "previous/next"
    // buttons skip to a paper that is not the neighbour of the card just opened, and slot 21 of
    // page 1 (2026 Vinh Long) got a DISABLED "next" while a real next card sat right beside it.
    // The assertion reads the buttons the user actually clicks, not the sorting helper.
    {
      await page.locator('button[data-view="exams"]').click();
      await page.locator('#exam-search').fill('');
      await page.waitForSelector('[data-exam-open]');
      const cards = await page.$$eval('[data-exam-open]', els => els.map(el => el.dataset.examOpen));
      assert.ok(cards.length > 1, 'the first list page must render more than one card');
      let checked = 0;
      // Walk the whole first page: every card's next/previous button must match its list neighbour.
      for (let slot = 0; slot < cards.length; slot++) {
        const expectNext = cards[slot + 1] || null;
        await page.evaluate(id => document.querySelector(`[data-exam-open="${id}"]`).click(), cards[slot]);
        await page.waitForSelector('.exam-document');
        const nav = await page.evaluate(() => {
          const next = document.querySelector('#exam-paper-next');
          const previous = document.querySelector('#exam-paper-previous');
          return { nextDisabled: next.disabled, nextId: next.dataset.paperId || null, prevDisabled: previous.disabled };
        });
        if (expectNext === null && slot === cards.length - 1) {
          // Only the final card of the final page may have no "next"; page 1 has more pages.
          assert.equal(nav.nextDisabled, false,
            `${cards[slot]}: last card on page 1 must still offer a "next" (more pages follow)`);
        } else if (expectNext) {
          assert.equal(nav.nextId, expectNext,
            `${cards[slot]}: "next" points at ${nav.nextDisabled ? 'DISABLED' : nav.nextId}, but the next card is ${expectNext}`);
          assert.equal(nav.nextDisabled, false, `${cards[slot]}: "next" must be enabled when a next card exists`);
        }
        assert.equal(nav.prevDisabled, slot === 0, `${cards[slot]}: "previous" must be disabled only on the first card`);
        checked += 1;
        await page.locator('#exam-detail-back').click();
        await page.waitForSelector('[data-exam-open]');
      }
      assert.ok(checked >= 20, `expected to check the whole first page, checked ${checked}`);
      console.log(`    paper navigation: ${checked} cards on page 1, next/prev match list order`);
    }

    await page.locator('[data-view="settings"]').click();
    await page.locator('#language-setting').selectOption('vi');
    await page.locator('[data-interface="classic"]').first().click();
    assert.deepEqual(external, [], 'no external request during the offline flow');
    assert.deepEqual(errors, [], 'no browser exceptions');
    const browserVersion = browser.version();
    await browser.close();
    browser = null;
    await new Promise(resolve => server.close(resolve));
    serverClosed = true;

    // Verify direct file:// standalone offline execution with NO HTTP server running.
    ({ browser, engineName } = await launchSelectedBrowser());
    const filePage = await browser.newPage({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
    failedPage = filePage;
    const fileErrors = [];
    const fileExternal = [];
    filePage.on('pageerror', error => fileErrors.push(error.message));
    filePage.on('request', req => {
      const url = req.url();
      if (!url.startsWith('file://') && !url.startsWith('data:') && !url.startsWith('blob:')) fileExternal.push(url);
    });
    await filePage.goto(`file://${path.resolve(__dirname, '../index.html')}`);
    await filePage.locator('[data-session="new"]').waitFor();
    await filePage.locator('[data-view="exams"]').click();
    await filePage.locator('#exam-results-count').filter({ hasText: '106 bản chép' }).waitFor();
    await filePage.locator('[data-view="settings"]').click();
    // Derived, not typed: the screen must report the version the sources declare. A literal here
    // has to be edited at every release and hides a forgotten bump instead of failing on it.
    assert.equal(await filePage.locator('#app-version').innerText(), declaredVersion());
    assert.deepEqual(fileExternal, [], 'no external network call under file://');
    assert.deepEqual(fileErrors, [], 'no page error under file://');

    console.log(`PASS: ${engineName} ${browserVersion} — 106-record catalogue; scorable-only grading with per-paper coverage; 3 correct/3 incorrect deterministic summary; key hidden before submit; user correction recalculated and persisted; history reload/export/malformed import/valid import; operable session-focus control; HTML/OCR interactive with LOW/VERY_LOW warning; WCAG 2.1 AA axe clean; 2022/hai-phong/so angle-bracket escaped in live DOM; standalone file:// offline verified; VI/EN, Classic/Modern; 320/375/768/1024/1440px; no network or page errors.`);
  } catch (error) {
    // Capture before the `finally` below closes the browser.
    await captureFailureScreenshot();
    throw error;
  } finally {
    if (browser) await browser.close();
    if (!serverClosed) await new Promise(resolve => server.close(resolve));
  }
}
main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
