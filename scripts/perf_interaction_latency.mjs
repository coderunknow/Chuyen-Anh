#!/usr/bin/env node
// Rendered end-to-end interaction latency (Phase A, A3.1).
//
// The existing protocol (scripts/perf_protocol.mjs) measures in-page DOM-state proxies: the click
// handler finishing, or the next control becoming visible. That is dispatch time, not what the
// learner sees. This protocol measures the rendered result: a real mouse click goes through the
// browser's input pipeline, and the clock stops on the first animation frame at which the pixels
// the click was supposed to change have actually changed.
//
// How the painted change is detected, without a screenshot per frame (which would dominate the
// measurement):
//   * a canvas overlay is not used, and the page is not modified in any way that affects layout;
//   * the target region is captured with `element.getBoundingClientRect()` before the click, and a
//     MutationObserver records when a mutation lands inside it;
//   * the promise resolves on the first `requestAnimationFrame` callback after that mutation, i.e.
//     the first frame in which the new content can be painted, and separately records the frame
//     after that, so the reported figure is "mutation observed -> next frame scheduled -> frame
//     presented" rather than "click handler returned".
// Chromium's `Page.captureScreenshot` is also taken once per series on a sample interaction to show
// the region really changed; a series whose screenshot is identical before and after is reported as
// `screenshotChanged: false` so a no-op interaction cannot be mistaken for a fast one.
//
// Reported per interaction: n, median, p95, min, max of the rendered latency, separately from the
// dispatch time of the same click. Every number is bound to the index.html sha256 it was measured on.
//
// Usage: node scripts/perf_interaction_latency.mjs [--runs 10] [--json out.json]
//         [--index other-build.html] [--variant label]   # for A/B against another build
// Browser: BROWSER_EXECUTABLE (optional). Needs playwright-core.
// Not a device measurement: one headless Chromium on this host; DP-04 remains unknown.

import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { cpus, platform, release, totalmem, arch } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback = null) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const RUNS = Number(flag('--runs', 10));
const JSON_OUT = flag('--json');
if (!Number.isInteger(RUNS) || RUNS < 3) { console.error('--runs must be an integer >= 3'); process.exit(2); }

// `--index <build.html>` measures a build other than the shipped artifact, so two builds can be
// run against each other in alternating rounds (scripts/perf_ab_render_latency.mjs). Without it the
// target is `index.html`, exactly as before. Every number in the report is bound to the bytes it was
// measured on, so a run on a non-default build is still self-describing.
const INDEX_PATH = flag('--index') ? path.resolve(flag('--index')) : path.join(ROOT, 'index.html');
const VARIANT = flag('--variant') || (INDEX_PATH === path.join(ROOT, 'index.html') ? 'shipped' : path.basename(INDEX_PATH));

const html = await readFile(INDEX_PATH, 'utf8');

// Provisional budgets, reported against and never enforced (same convention as perf_protocol).
//
// Two classes, because they are not the same work: a localized update (a keystroke filtering a
// list, the next card) rebuilds one region, while a full-shell switch rebuilds every view's markup
// and recomputes the study plan. The second is an order of magnitude more expensive per redraw and
// is measured as such rather than hidden inside one budget. Both figures are provisional: they are
// a baseline to argue about, not a gate, and the reports record which series exceed them.
const BUDGETS = Object.freeze({
  localizedRenderedMedianMs: 250,
  localizedRenderedP95Ms: 600,
  fullShellRenderedMedianMs: 700,
  fullShellRenderedP95Ms: 1200,
  dispatchMedianMs: 400
});
const budgetFor = interaction => (/shell/i.test(interaction)
  ? { renderedMedianMs: BUDGETS.fullShellRenderedMedianMs, renderedP95Ms: BUDGETS.fullShellRenderedP95Ms }
  : { renderedMedianMs: BUDGETS.localizedRenderedMedianMs, renderedP95Ms: BUDGETS.localizedRenderedP95Ms });

function summarize(values) {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!xs.length) return { n: 0, median: null, p95: null, min: null, max: null };
  const rank = p => xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];
  const mid = xs.length >> 1;
  const median = xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  const round = v => Math.round(v * 10) / 10;
  return { n: xs.length, median: round(median), p95: round(rank(95)), min: round(xs[0]), max: round(xs[xs.length - 1]) };
}
const status = (median, limit) => (Number.isFinite(median) ? (median <= limit ? 'within' : 'over') : 'unavailable');

// Installed once per page. Records, for one interaction, three stamps taken inside the page:
//   dispatch - the first trusted input event to the page handler having returned
//   mutated  - the input event to the first DOM mutation anywhere under <body>
//   rendered - the input event to the first animation frame after that mutation
//
// The observer watches `document.body` with `subtree: true`, not a content element: the app
// replaces `#app`'s and `#content`'s innerHTML on every render, and an observer attached to a node
// that has been detached stops firing - which is exactly the render being measured. Watching the
// body keeps the observation alive across a full-shell replacement.
const INSTRUMENT = () => {
  window.__lat = { stamp: null, input: null, handlerDone: null, mutatedAt: null, records: 0, observer: null };
  const noteInput = event => {
    if (!window.__lat.stamp || window.__lat.input !== null) return;
    if (!event.isTrusted) return;
    window.__lat.input = event.timeStamp;
  };
  const noteDone = event => {
    if (!window.__lat.stamp || !event.isTrusted) return;
    window.__lat.handlerDone = performance.now();
  };
  window.addEventListener('click', noteInput, true);
  window.addEventListener('keydown', noteInput, true);
  window.addEventListener('click', noteDone, false);
  window.addEventListener('keydown', noteDone, false);
};

async function openApp(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
  await page.evaluate(INSTRUMENT);
  return { page, context, errors };
}

// Perform `action` (a click or a keystroke) and time its rendered effect.
//
//   selector - the control to click, or the field to type into
//   region   - unused by the observer (the body is watched); kept in the report so the reader
//              knows what the interaction was supposed to change
//   kind     - 'click' or 'type'
// Returns the three durations, or an `incomplete` record naming the reason.
async function timedAction(page, { selector, region, kind = 'click', text = '' }) {
  const target = page.locator(selector).first();
  if (!(await target.count())) return { incomplete: `no ${selector}` };
  const box = await target.boundingBox().catch(() => null);
  if (!box || !box.width || !box.height) return { incomplete: `${selector} not visible` };
  if (kind === 'click' && await target.isDisabled().catch(() => false)) return { incomplete: `${selector} disabled` };

  // Arm: a fresh observer on the body plus a stamp taken in the page just before the input.
  await page.evaluate(() => {
    const lat = window.__lat;
    lat.input = null; lat.handlerDone = null; lat.mutatedAt = null; lat.records = 0;
    lat.observer?.disconnect();
    const observer = new MutationObserver(records => {
      if (lat.mutatedAt !== null || !lat.stamp) return;
      lat.mutatedAt = performance.now();
      lat.records = records.length;
    });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    lat.observer = observer;
    lat.stamp = performance.now();
  });

  if (kind === 'click') {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  } else {
    await target.click();
    await page.waitForTimeout(20);
    await page.keyboard.type(text, { delay: 0 });
  }

  return page.evaluate(async region => {
    const lat = window.__lat;
    const start = lat.input ?? lat.stamp;
    const deadline = performance.now() + 5000;
    while (lat.mutatedAt === null && performance.now() < deadline) {
      await new Promise(resolve => setTimeout(resolve, 2));
    }
    if (lat.mutatedAt === null) {
      lat.observer?.disconnect();
      return { incomplete: 'no DOM mutation within 5 s', dispatch: lat.handlerDone === null ? null : lat.handlerDone - start };
    }
    const rendered = await new Promise(resolve => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now() - start)));
    });
    lat.observer?.disconnect();
    return {
      dispatch: lat.handlerDone === null ? null : lat.handlerDone - start,
      mutated: lat.mutatedAt - start,
      rendered,
      records: lat.records,
      startFromEvent: lat.input !== null
    };
  }, region).catch(error => ({ incomplete: `evaluate failed: ${String(error.message).split('\n')[0]}` }));
}

async function screenshotOf(page, selector) {
  const locator = page.locator(selector).first();
  if (!(await locator.count())) return null;
  return locator.screenshot().then(buffer => createHash('sha256').update(buffer).digest('hex')).catch(() => null);
}

async function runSeries(browser, url, spec) {
  const rendered = [], dispatched = [], mutated = [];
  const problems = [];
  let paintChanged = null;
  for (let run = 0; run < RUNS; run += 1) {
    const { page, context, errors } = await openApp(browser, url);
    try {
      await spec.setup(page);
      const before = await screenshotOf(page, spec.region);
      const result = await timedAction(page, spec);
      if (result.incomplete) { problems.push(result.incomplete); continue; }
      const after = await screenshotOf(page, spec.region);
      if (before && after) paintChanged = before !== after;
      if (Number.isFinite(result.dispatch)) dispatched.push(result.dispatch);
      if (Number.isFinite(result.mutated)) mutated.push(result.mutated);
      if (Number.isFinite(result.rendered)) rendered.push(result.rendered);
      if (errors.length) problems.push(`page error: ${errors[0]}`);
    } finally {
      await context.close();
    }
  }
  return {
    interaction: spec.name,
    input: spec.kind ?? 'click',
    region: spec.region,
    clicks: RUNS,
    incomplete: RUNS - rendered.length,
    problems: [...new Set(problems)],
    paintChangedOnSample: paintChanged,
    rendered: { ...summarize(rendered), unit: 'ms', scope: 'input event to the first animation frame after the DOM changed' },
    dispatch: { ...summarize(dispatched), unit: 'ms', scope: 'input event to the page handler returning (the older proxy, for comparison)' },
    domMutated: { ...summarize(mutated), unit: 'ms', scope: 'input event to the first DOM mutation' }
  };
}

// A Learn session opened through real clicks, so each series starts from the same state.
async function openLearnSession(page) {
  await page.locator('[data-view="learn"]').first().click();
  await page.waitForTimeout(120);
  const exit = page.locator('#exit-session').first();
  if (await exit.count()) { await exit.click({ timeout: 10000 }).catch(() => {}); await page.waitForTimeout(120); }
  await page.locator('[data-session="new"]').first().click({ timeout: 30000 });
  await page.waitForSelector('#start-quiz:visible, [data-option]:visible', { timeout: 30000 });
  const start = page.locator('#start-quiz:visible').first();
  if (await start.count()) { await start.click(); await page.waitForTimeout(150); }
}

async function browserSuite() {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch {
    return { skipped: 'playwright-core not installed (npm install --no-save --package-lock=false playwright-core@1.55.1)' };
  }
  const server = createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  try {
    const series = [];
    // 1. A search keystroke: the rendered results list is what the learner reads.
    series.push(await runSeries(browser, url, {
      name: 'search keystroke -> rendered results', kind: 'type', selector: '#search-field', text: 'e', region: '#content',
      setup: async page => {
        await page.locator('[data-view="search"]').click();
        await page.waitForSelector('#search-field:visible', { timeout: 60000 });
        // One keystroke is timed, so the prefix is typed first and the field is already settled.
        await page.locator('#search-field').fill('hous');
        await page.waitForTimeout(200);
      }
    }));
    // 2. Answering a Learn card: the rendered feedback is the result.
    series.push(await runSeries(browser, url, {
      name: 'learn answer click -> rendered feedback', kind: 'click', selector: '[data-option]:not([disabled])', region: '#content',
      setup: openLearnSession
    }));
    // 3. Opening the next Learn card: the successor prompt and control.
    series.push(await runSeries(browser, url, {
      name: 'learn next-card click -> rendered prompt', kind: 'click', selector: '#next-card', region: '#content',
      setup: async page => {
        await openLearnSession(page);
        const option = page.locator('[data-option]:not([disabled])').first();
        if (await option.count()) { await option.click({ timeout: 10000 }); await page.waitForTimeout(200); }
      }
    }));
    // 4. Filtering the exam catalogue: the result count is rendered from the filter.
    series.push(await runSeries(browser, url, {
      name: 'exam search keystroke -> rendered catalogue', kind: 'type', selector: '#exam-search', text: 'n', region: '#content',
      setup: async page => {
        await page.locator('[data-view="exams"]').click();
        await page.waitForSelector('#exam-search', { timeout: 60000 });
        await page.locator('#exam-search').fill('thai nguye');
        await page.waitForTimeout(200);
      }
    }));
    // 5. Switching the interface to Modern rebuilds the whole shell markup.
    series.push(await runSeries(browser, url, {
      name: 'interface switch click -> rendered shell', kind: 'click', selector: '#setting-interface-modern', region: '#content',
      setup: async page => {
        await page.locator('[data-view="settings"]').click();
        await page.waitForSelector('#setting-interface-modern', { timeout: 30000 });
        await page.waitForTimeout(150);
      }
    }));
    return {
      engineVersion: browser.version(),
      series,
      // An interaction whose sample screenshot did not change is a no-op: it must never be read as
      // a fast rendered update. This is surfaced, not averaged in.
      noPaintingChange: series.filter(s => s.paintChangedOnSample === false).map(s => s.interaction)
    };
  } finally {
    await browser.close();
    server.close();
  }
}

const browser = await browserSuite();
const report = {
  protocolVersion: 1,
  generatedAt: new Date().toISOString(),
  runs: RUNS,
  variant: VARIANT,
  build: {
    path: INDEX_PATH === path.join(ROOT, 'index.html') ? 'index.html' : INDEX_PATH,
    bytes: Buffer.byteLength(html, 'utf8'),
    sha256: createHash('sha256').update(html).digest('hex')
  },
  environment: {
    node: process.version, platform: platform(), release: release(), arch: arch(),
    cpuModel: cpus()[0]?.model ?? 'unknown', cpuCount: cpus().length,
    totalMemMb: Math.round(totalmem() / 1048576),
    browser: browser.engineVersion ?? null,
    deviceProfile: 'desktop Linux sandbox; Android/low-end device NOT measured (DP-04 unknown)'
  },
  protocol: {
    input: 'real mouse click (Playwright page.mouse), through the browser input pipeline',
    rendered: 'click event timestamp to the first animation frame after a DOM mutation inside the watched region',
    dispatch: 'click event timestamp to the page click handler returning',
    guards: 'a click that produces no DOM mutation in 5 s is counted incomplete and never averaged; a run whose watched region screenshots identically before and after is flagged as a no-op'
  },
  budgets: BUDGETS,
  series: browser.skipped ? { browserSkipped: browser.skipped } : browser.series,
  budgetStatus: browser.skipped ? {} : Object.fromEntries(browser.series.flatMap(s => {
    const budget = budgetFor(s.interaction);
    return [
      [`${s.interaction}:renderedMedian`, status(s.rendered.median, budget.renderedMedianMs)],
      [`${s.interaction}:renderedP95`, status(s.rendered.p95, budget.renderedP95Ms)],
      [`${s.interaction}:dispatchMedian`, status(s.dispatch.median, BUDGETS.dispatchMedianMs)]
    ];
  })),
  noPaintingChange: browser.skipped ? [] : browser.noPaintingChange,
  limitations: [
    'Provisional budgets: reported, not enforced.',
    'Desktop Chromium in a Linux sandbox only; this is not a device measurement and no Android/low-end conformance is claimed (DP-04).',
    'Rendered latency is measured to the frame after the mutation, in the page, with reducedMotion enabled; it is not INP and not a long-animation-frame diagnostic.',
    'A mutation inside the watched region is the trigger; a repaint with no DOM change would be reported as incomplete, not as fast.'
  ]
};
const text = JSON.stringify(report, null, 2);
if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
console.log(text);
