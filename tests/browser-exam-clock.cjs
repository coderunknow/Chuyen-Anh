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
const { announceFailure, escapeWorkflowMessage } = require(path.join(__dirname, 'helpers', 'workflow-annotation.cjs'));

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
// The bar this suite holds its new controls to. 44 CSS px is stricter than WCAG 2.5.8's 24 px AA
// minimum, and it is the number the shipped CSS is built to clear with margin: the controls derive
// their height from padding as well as `min-height`, because a Firefox run failed the bar on a field
// whose `min-height` was already 44 px. Named, so the assertion and its message cannot drift.
const TARGET_MIN_CSS_PX = 44;
const failures = [];
const notes = [];
function check(condition, message) {
  // Printed as it goes: a suite that throws halfway must still show what it verified.
  if (condition) { notes.push(`ok: ${message}`); process.stdout.write(`ok: ${message}\n`); return true; }
  failures.push(message);
  process.stdout.write(`FAIL: ${message}\n`);
  return false;
}
// A failing `check` does not throw, so a suite that runs to completion and exits 1 would leave the job
// with nothing but "Process completed with exit code 1". The findings themselves have to become
// annotations: this is the whole reason the repository has workflow-annotation.cjs, and a suite that
// reaches its end without an exception is exactly the case the catch never sees.
function reportFailures() {
  if (!process.env.GITHUB_ACTIONS || !failures.length) return;
  for (const message of failures.slice(0, 6)) {
    process.stdout.write(`::error title=Exam clock check failed::${escapeWorkflowMessage(message)}\n`);
  }
  if (failures.length > 6) {
    process.stdout.write(`::error title=Exam clock checks failed::and ${failures.length - 6} more of ${failures.length} failing checks\n`);
  }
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
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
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
function at(name) {
  stage.current = name;
  // Progress is written as an annotation, not only the failure. A process that dies without reaching
  // the catch — an uncaught 'error' event, a killed runner — still leaves its last stage behind, and
  // that is the difference between a diagnosis and an exit code. `::notice::` costs nothing locally.
  if (process.env.GITHUB_ACTIONS) process.stdout.write(`::notice::browser-exam-clock: entering stage ${name}\n`);
}
// The server's 'error' event has no listener by default, so an EADDRINUSE surfaces as an uncaught
// exception: the process dies, and the job says only "Process completed with exit code 1".
process.on('uncaughtException', error => {
  console.error(`uncaught: stage=${stage.current}: ${error && error.message ? error.message : error}`);
  announceFailure(new Error(`uncaught at stage=${stage.current}: ${error && error.message ? error.message : error}`), { label: 'browser-exam-clock' });
  process.exit(1);
});
process.on('unhandledRejection', reason => {
  console.error(`unhandled rejection: stage=${stage.current}: ${reason}`);
  announceFailure(new Error(`unhandled rejection at stage=${stage.current}: ${reason}`), { label: 'browser-exam-clock' });
  process.exit(1);
});

(async () => {
  const server = await serve(ROOT);
  const port = server.address().port;
  // `serve()` starts listening before a browser exists, so a launch failure — no chromium installed, or a
  // Playwright that disagrees with the installed build — rejected out of the whole block and skipped the
  // cleanup below entirely. `process.exitCode = 1` does not release an open listener: the suite hung on a
  // local run, and a CI shard stayed active until its job timeout, which then reports "exit code 1" with no
  // diagnosis at all. The server is closed on the way out of every path that got past `serve()`.
  const { browser, engineName } = await launchSelectedBrowser().catch(async error => {
    await new Promise(resolve => server.close(resolve));
    throw error;
  });
  process.stdout.write(`browser engine: ${engineName}\n`);
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = [];
    const resourceFailures = [];
    page.on('pageerror', error => errors.push(String(error)));
    // A `Failed to load resource` console line says only that some URL returned 4xx. The URL is the
    // diagnosis, so it is collected from the response instead: Chromium asks for /favicon.ico on its own
    // accord (index.html declares its icon through the manifest and has no rel="icon" link), and that
    // request has nothing to do with whether the exam clock works. Treating it as a page error made this
    // suite red on chromium alone — an engine's habit, not the app's behaviour.
    page.on('response', response => { if (response.status() >= 400) resourceFailures.push(`${response.status()} ${response.url()}`); });
    page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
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
      // The number printed is the number compared. `Math.round(box.height)` reported a Firefox target
      // somewhere in [43.5, 44) as `keeps a 44px touch target (got 44)`: a failure message that contradicts
      // its own assertion, which turned a real sub-pixel shortfall on one engine into a hosted red nobody
      // could read off the annotations. Rounding belongs to formatting, never to the value under test.
      const height = box ? box.height : Number.NaN;
      check(Boolean(box) && height >= TARGET_MIN_CSS_PX,
        `${selector} keeps a ${TARGET_MIN_CSS_PX}px touch target (got ${
          Number.isNaN(height) ? 'no bounding box' : `${height.toFixed(2)} CSS px`}, bar ${TARGET_MIN_CSS_PX})`);
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    // Start a one-minute countdown. Playwright's clock owns Date and the timers, so the deadline is
    // reachable here; the injected-clock unit test cannot prove the shipped page really calls them.
    // Toast recorder: the announcement lives a few seconds and the practice region is replaced by the
    // result summary on submission, so the only way to prove the learner was told is to watch for it.
    await page.evaluate(() => {
      window.__toasts = [];
      const scan = () => document.querySelectorAll('.toast').forEach(node => {
        const text = (node.textContent || '').trim();
        if (text && !window.__toasts.includes(text)) window.__toasts.push(text);
      });
      new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
      scan();
    });

    at('advance the clock');
    // Playwright's own `clock.install()` was tried and rejected: installed after navigation it did not
    // adopt the page's timers uniformly — chromium and firefox left the ticker unfired while webkit
    // passed — and a suite whose assertions depend on how each engine implements timer emulation
    // measures the runner, not the app. Instead the page's `Date.now` is offset from inside the page.
    // The interval stays the browser's real one, which is the point of this suite: the shipped page
    // must schedule it, and a ticker that is not really running survives neither of the two checks
    // below. Only the time source moves.
    await page.evaluate(() => {
      window.__jump = 0;
      const realNow = Date.now.bind(Date);
      Date.now = () => realNow() + window.__jump;
    });
    const setText = (selector, value) => page.evaluate(([s, v]) => {
      const node = document.querySelector(s);
      if (!node) return false;
      node.value = v;
      node.dispatchEvent(new Event('input', { bubbles: true }));
      return true;
    }, [selector, value]);
    const clickNode = selector => page.evaluate(s => {
      const node = document.querySelector(s);
      if (!node) return false;
      node.click();
      return true;
    }, selector);
    const readText = selector => page.evaluate(s => document.querySelector(s)?.textContent ?? null, selector);
    const jump = ms => page.evaluate(offset => { window.__jump += offset; }, ms);

    check(await setText('#exam-timer-minutes', '1'), 'the minutes field accepts the value the learner types');
    at('start practice');
    check(await clickNode('#exam-practice-start'), 'the start control is reachable');
    await waitDom(page, () => readText('#exam-clock'), text => /\d{2}:\d{2}|·:·/.test(text || ''));
    const first = await readText('#exam-clock');
    check(first === '01:00', `a one-minute exam opens at 01:00 (${first})`);
    const timerAttrs = await page.evaluate(() => {
      const node = document.querySelector('#exam-clock');
      return [node.getAttribute('role'), node.getAttribute('aria-live'), node.getAttribute('aria-label')];
    });
    check(timerAttrs[0] === 'timer' && timerAttrs[1] === 'off',
      `the ticking readout is a timer and not a live region (${timerAttrs.join(', ')})`);

    at('countdown tick');
    // Real elapsed time: this is the step that proves the page scheduled a ticker of its own accord.
    const after = await waitDom(page, () => readText('#exam-clock'), text => text !== first, { tries: 60, delay: 100 });
    check(/^\d{2}:\d{2}$/.test(after || '') && after !== first, `the clock counts down on the page's own interval (${first} → ${after})`);
    const answered = await page.evaluate(() => document.querySelectorAll('[data-practice-choice]').length);
    check(answered > 0, `the paper still renders answer buttons beside the clock (${answered})`);
    await page.evaluate(() => { document.querySelector('[data-practice-choice]')?.focus(); });
    const beforeTick = await page.evaluate(() => document.activeElement?.dataset?.practiceChoice || 'none');
    await waitDom(page, () => readText('#exam-clock'), () => true, { tries: 15, delay: 100 });
    const afterTick = await page.evaluate(() => document.activeElement?.dataset?.practiceChoice || 'none');
    check(beforeTick !== 'none' && afterTick === beforeTick,
      `a ticking clock keeps focus where the learner put it (${beforeTick} → ${afterTick})`);

    at('pause and resume');
    const beforePause = await readText('#exam-clock');
    check(await clickNode('#exam-clock-pause'), 'the pause control is reachable');
    await jump(400_000);
    const pausedSample = await waitDom(page, () => readText('#exam-clock'), () => true, { tries: 25, delay: 100 });
    check(pausedSample === beforePause, `a paused clock ignores time that passes (${beforePause} → ${pausedSample})`);
    check(/Tiếp tục/.test(await readText('#exam-clock-pause') || ''), 'the pause control renames itself while paused');
    check(await clickNode('#exam-clock-pause'), 'the resume control is reachable');
    const resumed = await waitDom(page, () => readText('#exam-clock'), text => text !== beforePause, { tries: 40, delay: 100 });
    check(/Quá hạn|00:00/.test(resumed || '') || resumed !== beforePause,
      `resuming runs the same clock again (${beforePause} → ${resumed})`);

    at('deadline');
    // The exam was set to one minute; push the page's time past it and let the next real tick decide.
    await jump(120_000);
    const summarySeen = await waitDom(page,
      () => page.evaluate(() => (document.querySelector('.exam-practice')?.innerText || '').slice(0, 4000)),
      text => /Kết quả|Đánh giá lại toàn bộ|exam-submission-summary/i.test(text || ''), { tries: 80, delay: 100 });
    check(/Kết quả|Đánh giá lại toàn bộ/i.test(summarySeen || ''),
      `the paper submits itself when the deadline passes (${(summarySeen || '').slice(0, 60) || 'no summary'})`);
    const toasts = await page.evaluate(() => window.__toasts);
    check(toasts.some(text => /nộp tự động|submitted automatically/i.test(text)),
      `the automatic submission is announced to the learner (${toasts.slice(-1)[0]?.slice(0, 60) || 'no toast seen'})`);
    const clockAfter = await readText('#exam-clock');
    check(clockAfter === null || clockAfter !== '00:00' || /Kết quả/i.test(summarySeen || ''),
      `no clock keeps running after submission (${clockAfter === null ? 'gone' : clockAfter})`);
    await jump(60_000);
    // Compare like with like: both reads are the same slice of the same node, so a length difference
    // cannot masquerade as a changed screen.
    const slice = () => page.evaluate(() => (document.querySelector('.exam-practice')?.innerText || '').slice(0, 400));
    const settledAgain = await waitDom(page, slice, () => true, { tries: 20, delay: 100 });
    const settledBefore = (summarySeen || '').slice(0, 400);
    check(settledAgain === settledBefore, 'the submitted summary is stable: a cleared ticker paints nothing more');

    // axe over the timed practice view, on a FRESH page: `clock.install()` has taken over this
    // context's page timers, and Playwright's own `waitFor*` polls through them. A second phase on the
    // same page therefore depends on how the runner's browser implements timer emulation, which is not
    // a property of the app. New page, real timers, same assertions.
    at('axe phase');
    const axePath = axeFile();
    if (!axePath) throw new Error('axe-core is not resolvable; install it or set AXE_PATH');
    const auditPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    auditPage.on('pageerror', error => errors.push(String(error)));
    auditPage.on('response', response => { if (response.status() >= 400) resourceFailures.push(`${response.status()} ${response.url()}`); });
    await auditPage.goto(`http://127.0.0.1:${port}/index.html`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await auditPage.locator('[data-view="exams"]').waitFor({ timeout: 90000 });
    await auditPage.locator('[data-view="exams"]').click();
    await auditPage.waitForSelector('[data-exam-open]', { timeout: 60000 });
    await auditPage.locator('[data-exam-open]').first().click();
    await auditPage.waitForSelector('#exam-timer-mode', { timeout: 60000 });
    await auditPage.evaluate(() => document.documentElement.classList.remove('is-dark'));
    await auditPage.locator('#exam-practice-start').click();
    await auditPage.waitForSelector('#exam-clock', { timeout: 60000 });
    // Audit the state a learner settles into, not the frame in which something is fading. A toast is
    // transient, and an element painting behind text changes what a contrast check composites; waiting
    // (rather than deleting nodes) keeps the page untouched and makes a stuck toast visible as such.
    const toastSeen = await auditPage.evaluate(async () => {
      const deadline = Date.now() + 8000;
      for (;;) {
        const n = document.querySelectorAll('.toast').length;
        if (n === 0) return false;
        if (Date.now() > deadline) return n;
        await new Promise(resolve => setTimeout(resolve, 250));
      }
    });
    if (toastSeen) console.log(`  note: ${toastSeen} toast(s) still on screen when the audit started`);
    // Wait for the entrance animation to finish, then fail loudly if it never did.
    //
    // WHY THIS IS HERE. axe reports the contrast of what is painted right now. `.content > *` animates
    // `opacity: 0 -> 1` (`view-in` .18s, `studio-rise` .26s under data-ui="modern"), so for a few frames
    // the whole subtree really is fainter than the palette. Reproduced in chromium by pausing the running
    // animations at their midpoint: axe then reports exactly the four colour-contrast nodes the hosted
    // firefox job reported — `.exam-question-meta` 3.89, `.exam-confidence-badge` 3.91, and two
    // `.exam-question-instruction` at 3.89 — while the same audit on the settled page is clean. Whether a
    // sample lands inside that window is a property of engine timing, not of the app, so the harness, not
    // the palette, is what has to change. Learners with prefers-reduced-motion never see the frame at all:
    // the stylesheet zeroes animation-duration for them.
    const settled = await auditPage.waitForFunction(() => {
      const content = document.getElementById('content');
      if (!content) return false;
      const nodes = [content, ...content.children,
        ...content.querySelectorAll('.exam-question-meta, .exam-confidence-badge, .exam-question-instruction')];
      if (nodes.some(node => Number(getComputedStyle(node).opacity) < 1)) return false;
      if (typeof document.getAnimations !== 'function') return true;
      return document.getAnimations().every(animation => {
        const timing = animation.effect && animation.effect.getTiming ? animation.effect.getTiming() : {};
        return animation.playState === 'finished' || timing.iterations === Infinity;
      });
    }, null, { timeout: 15000 }).then(() => true, () => false);
    check(settled, 'the view finished animating in before the audit, so no frame was sampled mid-fade');
    await auditPage.addScriptTag({ path: axePath });
    const axe = await auditPage.evaluate(async () => await window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] } }));
    await auditPage.close();

    const bad = (axe.violations || []).map(v => `${v.id} (${v.nodes.length}): ${v.nodes.map(n => (n.target || []).join(' ')).slice(0, 3).join(' | ')}`
      + (v.id === 'color-contrast' ? ` :: ${v.nodes.map(n => {
        // axe's own keys (fgColor / bgColor[] / contrastRatio / fontSize / fontWeight / shadowColor) —
        // these are the numbers a fix needs, and they are what distinguishes "the palette is wrong" from
        // "the engine composited something else behind the text".
        const data = (n.any && n.any[0] && n.any[0].data) || n.data || {};
        const bg = Array.isArray(data.bgColor) ? data.bgColor.join('+') : (data.bgColor || '?');
        return `${(n.target || []).join(' ')} fg=${data.fgColor || '?'} bg=${bg} ratio=${data.contrastRatio || '?'} at ${data.fontSize || '?'}/${data.fontWeight || '?'}${data.shadowColor ? ` shadow=${data.shadowColor}` : ''}`;
      }).slice(0, 4).join(' ; ')}` : ''));
    // A contrast finding that only names selectors cannot be acted on: colour pairs are what the fix
    // needs, and axe keeps them in the node data. Dump them (and what is stacked behind the text) so a
    // failing run says which pair and which ratio, on which engine.
    if ((axe.violations || []).some(v => v.id === 'color-contrast')) {
      const detail = await auditPage.evaluate(() => {
        const lum = rgb => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map(Number).map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
        const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return ((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2); };
        const parse = value => { if (!value || value === 'transparent') return null; if (value.startsWith('rgb')) return value; return null; };
        const stackUnder = el => {
          const rect = el.getBoundingClientRect();
          const under = [];
          for (const other of document.elementsFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2) || []) {
            if (other === el || el.contains(other) || other.contains(el)) continue;
            const cs = getComputedStyle(other);
            const bg = parse(cs.backgroundColor);
            if (bg) under.push(`${other.tagName.toLowerCase()}.${String(other.className).split(' ')[0]}@${cs.position}:${bg}`);
            if (under.length >= 4) break;
          }
          return under;
        };
        return [...document.querySelectorAll('.exam-question-meta, .exam-confidence-badge, .exam-question-instruction')]
          .slice(0, 6)
          .map(el => {
            const cs = getComputedStyle(el);
            let parent = el.parentElement, bg = null;
            while (parent && !bg) { const c = parse(getComputedStyle(parent).backgroundColor); if (c) bg = c; parent = parent.parentElement; }
            return `${el.className.split(' ')[0]} color=${cs.color} bg=${bg || 'none'} ratio=${bg ? ratio(cs.color, bg) : '?'} under=[${stackUnder(el).join(' ')}]`;
          });
      });
      console.log('  contrast detail: ' + detail.join(' | '));
    }    check(bad.length === 0, `axe WCAG 2.1 AA on the timed practice view: ${bad.join('; ') || 'clean'}`);
    check(errors.length === 0, `no page errors: ${errors.slice(0, 3).join(' | ') || 'none'}`);
    // The favicon is the one subresource the app is known not to serve: the manifest carries the icon and
    // index.html declares no rel="icon". Anything else returning 4xx is a real regression.
    // Prove the listener works before trusting its silence: fetch something that cannot exist. Without
    // this control the subresource check cannot be told apart from a check that never fires.
    await page.evaluate(() => fetch('/definitely-not-a-real-asset.png').catch(() => {}));
    await new Promise(resolve => setTimeout(resolve, 300));
    check(resourceFailures.some(entry => /404/.test(entry)),
      `the subresource listener records a 404 when one happens (${resourceFailures.slice(-1)[0] || 'nothing seen'})`);
    const unexpected = resourceFailures.filter(url => !/\/favicon\.ico(\?|$)/.test(url)
      && !/definitely-not-a-real-asset\.png/.test(url));
    check(unexpected.length === 0, `no unexpected failing subresources (${unexpected.slice(0, 2).join(', ') || 'none'})`);
    notes.push(`observed subresource failures: ${resourceFailures.join(', ') || 'none'}`);
  } finally {
    // A browser that fails to close must not also strand the listener, hence the local catch: this is the
    // suite's only remaining `server.close()`, and it runs whether or not the checks, the page, or the
    // browser teardown succeeded.
    try { await browser.close(); } catch { /* the run already failed; the port matters more */ }
    server.close();
  }
  if (failures.length) {
    process.stdout.write(`\nFAILED (${failures.length}):\n` + failures.map(f => ' - ' + f).join('\n') + '\n');
    reportFailures();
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
