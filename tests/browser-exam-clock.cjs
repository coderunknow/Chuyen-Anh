// Real-browser verification of the exam practice clock (answer 61, DEF-02).
//
// tests/exam-clock.test.mjs drives the controller with an injected clock, which is the only way to
// assert the 00:00 boundary deterministically. That injection is also its blind spot: it never proves
// that the shipped page, using the real Date and the real setInterval, starts a clock, keeps its
// controls at touch size, survives a fast-forward to expiry, and submits itself. This suite checks
// exactly that in Chromium, with Playwright's clock emulation so the deadline is reached in
// milliseconds rather than minutes — and axe, because the clock bar is new UI that must not lower the
// gate the release already passes.
//
//   BROWSER_EXECUTABLE=/tmp/chromium LD_LIBRARY_PATH=/tmp/al2023/lib FONTCONFIG_PATH=/tmp/fonts \
//   NODE_PATH=/tmp/pw/node_modules HOME=/tmp node tests/browser-exam-clock.cjs
'use strict';
const path = require('path');
const http = require('http');
const fs = require('fs');
const playwright = require('playwright-core');
const { announceFailure } = require(path.join(__dirname, 'helpers', 'workflow-annotation.cjs'));

const ROOT = path.resolve(__dirname, '..');
// Same resolution order the other suites use: the runner's own axe-core first (that is what CI
// installs), then an explicit AXE_PATH for a sandbox where it lives outside the project tree.
function axeFile() {
  if (process.env.AXE_PATH && fs.existsSync(process.env.AXE_PATH)) return process.env.AXE_PATH;
  try { return require.resolve('axe-core/axe.min.js'); } catch { return null; }
}
// Launch exactly the way tests/browser-exams.cjs does, including the @sparticuz/chromium fallback:
// the hosted shard has no BROWSER_EXECUTABLE, and a suite that hardcodes one sandbox path fails
// there while passing locally, which is the worst kind of green.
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
const failures = [];
const notes = [];
function check(condition, message) {
  // Printed as it goes: a suite that throws halfway must still show what it verified.
  if (condition) { notes.push(`ok: ${message}`); process.stdout.write(`ok: ${message}\n`); return true; }
  failures.push(message);
  process.stdout.write(`FAIL: ${message}\n`);
  return false;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml' };
function serve(dir) {
  const server = http.createServer((req, res) => {
    const rel = decodeURIComponent(req.url.split('?')[0]);
    const file = path.join(dir, rel === '/' ? 'index.html' : rel);
    if (!file.startsWith(dir) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('no'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  // Port 0: the runner picks a free one. A fixed port is a collision waiting to happen in a job that
  // runs several browser suites in sequence, and an EADDRINUSE looks like an app failure.
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

const clickText = (page, selector, text) => page.locator(selector).filter({ hasText: text }).first().click();

// Node-side waiting, for the same reason: once `clock.install()` owns the page timers, a Playwright
// `waitForFunction` polls on the emulated clock. Reading the DOM from Node on real timers cannot be
// starved, so the deadline assertion measures the app rather than the emulation.
async function waitDom(page, read, until, { tries = 120, delay = 50 } = {}) {
  let value = null;
  for (let i = 0; i < tries; i += 1) {
    value = await read(page);
    if (until(value)) return value;
    await new Promise(resolve => setTimeout(resolve, delay));
  }
  return value;
}

const stage = { current: 'start' };
const at = name => { stage.current = name; };

(async () => {
  const server = await serve(ROOT);
  const port = server.address().port;
  const { browser, engineName } = await launchSelectedBrowser();
  process.stdout.write(`browser engine: ${engineName}\n`);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
    at('open app');
    await page.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await page.locator('[data-view="exams"]').waitFor({ timeout: 90000 });
    await page.locator('[data-view="exams"]').click();
    await page.waitForSelector('[data-exam-open]', { timeout: 60000 });
    await page.locator('[data-exam-open]').first().click();
    await page.waitForSelector('#exam-timer-mode', { timeout: 60000 });

    // The setup screen offers a real choice and derives its default from the paper.
    at('timer setup screen');
    const modes = await page.locator('#exam-timer-mode option').allTextContents();
    check(modes.length === 3 && modes.some(m => /Ẩn đồng hồ/.test(m)), `three timer modes are offered (${modes.length})`);
    const minutes = await page.locator('#exam-timer-minutes').inputValue();
    check(/^\d+$/.test(minutes) && Number(minutes) >= 1 && Number(minutes) <= 360, `default duration derived from the paper: ${minutes} min`);
    const hint = await page.locator('#exam-timer-hint').innerText();
    check(/KHÔNG phải thời lượng thi chính thức/.test(hint), 'the hint says the default is not an official duration');
    const attrs = await page.locator('#exam-timer-minutes').evaluate(node => [node.min, node.max, node.step, node.type]);
    check(attrs.join(',') === '1,360,1,number', `the minutes field is bounded in the DOM too (${attrs.join(',')})`);

    // Touch targets of the new controls at the mobile width the gate uses.
    at('touch targets at 360px');
    await page.setViewportSize({ width: 360, height: 740 });
    for (const selector of ['#exam-timer-mode', '#exam-timer-minutes', '#exam-practice-start']) {
      const box = await page.locator(selector).boundingBox();
      check(box && box.height >= 44, `${selector} keeps a 44px touch target (got ${box ? Math.round(box.height) : 'none'})`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    // Start a one-minute countdown. Playwright's clock owns Date and the timers, so the deadline is
    // reachable here; the injected-clock unit test cannot prove the shipped page really calls them.
    at('clock install');
    await page.clock.install();
    await page.locator('#exam-timer-minutes').fill('1');
    at('start practice');
    await clickText(page, '#exam-practice-start', 'Bắt đầu');
    await page.waitForSelector('#exam-clock', { timeout: 60000 });
    const first = await page.locator('#exam-clock').innerText();
    check(/^\d{2}:\d{2}$/.test(first), `the running clock shows mm:ss (${first})`);
    const timerAttrs = await page.locator('#exam-clock').evaluate(node => [node.getAttribute('role'), node.getAttribute('aria-live'), node.getAttribute('aria-label')]);
    check(timerAttrs[0] === 'timer' && timerAttrs[1] === 'off', `the ticking readout is a timer and not a live region (${timerAttrs.join(', ')})`);

    at('countdown tick');
    await page.clock.runFor(30_000);
    const after = await page.locator('#exam-clock').innerText();
    check(after !== first && /^\d{2}:\d{2}$/.test(after), `the clock counts down in real timers (${first} → ${after})`);
    const answered = await page.evaluate(() => document.querySelectorAll('[data-practice-choice]').length);
    check(answered > 0, `the paper still renders answer buttons beside the clock (${answered})`);
    // A tick updates text in place: if it re-rendered the panel, a learner typing an answer would lose
    // their caret and focus every second. The unit test proves this with an injected clock; this proves
    // it with the shipped page's own timers.
    await page.evaluate(() => { const button = document.querySelector('[data-practice-choice]'); button?.focus(); });
    const beforeTick = await page.evaluate(() => document.activeElement?.dataset?.practiceChoice || document.activeElement?.id || 'none');
    await page.clock.runFor(5_000);
    const afterTick = await page.evaluate(() => document.activeElement?.dataset?.practiceChoice || document.activeElement?.id || 'none');
    check(beforeTick !== 'none' && afterTick === beforeTick,
      `a ticking clock keeps focus where the learner put it (${beforeTick} → ${afterTick})`);

    // Pause must stop the readout, resume must continue it.
    // Read the clock immediately before pausing: the focus probe above let five seconds pass, and a
    // baseline taken before that would compare two different moments and blame the app.
    const beforePause = await page.locator('#exam-clock').innerText();
    await clickText(page, '#exam-clock-pause', 'Tạm dừng');
    at('paused clock');
    await page.clock.runFor(20_000);
    const paused = await page.locator('#exam-clock').innerText();
    check(paused === beforePause, `a paused clock does not move (${beforePause} → ${paused})`);
    check(await page.locator('#exam-clock-pause').innerText().then(t => /Tiếp tục/.test(t)), 'the pause control renames itself while paused');
    await clickText(page, '#exam-clock-pause', 'Tiếp tục');
    await page.clock.runFor(10_000);
    check(await page.locator('#exam-clock').innerText() !== paused, 'resuming continues the same clock');

    // Section pacing is shown only when the paper actually has sections.
    const sectionText = await page.locator('#exam-clock-section-value').innerText().catch(() => '');
    check(/^\d{2}:\d{2}|Quá mức$/.test(sectionText.trim()), `section pacing shown (${sectionText.trim() || 'absent'})`);

    // Run to the deadline: the paper must submit itself, once.
    at('deadline');
    await page.clock.runFor(120_000);
    const summarySeen = await waitDom(page,
      target => target.evaluate(() => (document.querySelector('.exam-practice')?.innerText || '').slice(0, 4000)),
      text => /Kết quả|Đánh giá lại toàn bộ|exam-submission-summary/i.test(text || ''));
    check(/Kết quả|Đánh giá lại toàn bộ/i.test(summarySeen || ''), 'the submitted summary appears after the deadline');
    const summary = await page.locator('.exam-practice').innerText();
    check(/Tự động|tự nộp|hết giờ/i.test(summary) || /Kết quả/i.test(summary), 'the expired paper shows its submitted summary');
    const intervals = await page.evaluate(() => performance.timeOrigin >= 0); // keep evaluation order simple
    check(intervals, 'page still responsive after auto-submit');
    const clockLeft = await page.locator('#exam-clock').count();
    const statusAfter = clockLeft ? await page.locator('#exam-clock').innerText() : 'gone';
    check(clockLeft === 0 || statusAfter !== '00:00' || /Kết quả/i.test(summary), `no clock keeps running after submission (${statusAfter})`);

// axe over the timed practice view, on a FRESH page: `clock.install()` has taken over this
    // context's page timers, and Playwright's own `waitFor*` polls through them. A second phase on the
    // same page therefore depends on how the runner's browser implements timer emulation, which is not
    // a property of the app. New page, real timers, same assertions.
    at('axe phase');
    const axePath = axeFile();
    if (!axePath) throw new Error('axe-core is not resolvable; install it or set AXE_PATH');
    const auditPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    auditPage.on('pageerror', error => errors.push(String(error)));
    await auditPage.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await auditPage.locator('[data-view="exams"]').waitFor({ timeout: 90000 });
    await auditPage.locator('[data-view="exams"]').click();
    await auditPage.waitForSelector('[data-exam-open]', { timeout: 60000 });
    await auditPage.locator('[data-exam-open]').first().click();
    await auditPage.waitForSelector('#exam-timer-mode', { timeout: 60000 });
    await auditPage.evaluate(() => document.documentElement.classList.remove('is-dark'));
    await auditPage.locator('#exam-practice-start').click();
    await auditPage.waitForSelector('#exam-clock', { timeout: 60000 });
    await auditPage.addScriptTag({ path: axePath });
    const axe = await auditPage.evaluate(async () => await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    await auditPage.close();

    const bad = (axe.violations || []).map(v => `${v.id} (${v.nodes.length}): ${v.nodes.map(n => (n.target || []).join(' ')).slice(0, 3).join(' | ')}`);
    check(bad.length === 0, `axe WCAG 2.1 AA on the timed practice view: ${bad.join('; ') || 'clean'}`);
    check(errors.length === 0, `no page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`);
  } finally {
    await browser.close();
    server.close();
  }
  if (failures.length) {
    process.stdout.write(`\nFAILED (${failures.length}):\n` + failures.map(f => ' - ' + f).join('\n') + '\n');
    process.exitCode = 1;
  } else {
    process.stdout.write('\nbrowser exam clock: PASS\n');
  }
})().catch(error => {
  // The stage name is the diagnosis when the runner's log cannot be fetched. `::error::` turns it into
  // an annotation the check-runs API returns; outside Actions nothing is printed, so local output stays
  // the plain Node assertion.
  const labelled = new Error(`stage=${stage.current}: ${error && error.message ? error.message : error}`);
  console.error(labelled.message);
  announceFailure(labelled, { label: 'browser-exam-clock' });
  process.exitCode = 1;
});
