#!/usr/bin/env node
// Reproducible performance protocol for the single-file app (Phase A, A3).
//
// What it measures, and keeps separate:
//   node   - parse + evaluate of the app module in Node (no browser, no layout).
//   browser- cold and warm page load, search latency (DOM-settled), JS heap.
// Every series reports n, median and p95 (nearest-rank) over the same run count,
// plus the environment it ran in. Budgets are PROVISIONAL and are reported
// against, never enforced: they are a baseline to argue about, not a gate.
//
// Not measured (recorded as limitations in the JSON, never invented):
//   - Android / low-end device behaviour (DP-04: device details unknown).
//   - Exam per-turn latency and 30-minute memory growth (not scripted yet).
//   - Learn per-interaction latency and session open are measured in-page (see
//     learnSession); they are DOM-state proxies, not rendered-frame timings.
//   - Frame-accurate TTI: "ready" is the search field being enabled.
//
// Usage: node scripts/perf_protocol.mjs [--runs 10] [--json out.json]
// Browser: BROWSER_EXECUTABLE (optional) or Playwright's bundled Chromium.
// Needs playwright-core (installed --no-save in CI, like the browser suites).

import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release, totalmem, arch } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = name => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const RUNS = Number(flag('--runs') || 10);
const JSON_OUT = flag('--json');
const LEARN_TURNS = 10;
if (!Number.isInteger(RUNS) || RUNS < 3) { console.error('--runs must be an integer >= 3'); process.exit(2); }

// Provisional budgets (ms unless stated). Reported as pass/over; not enforced.
const BUDGETS = Object.freeze({
  nodeParseMedianMs: 400,
  browserColdReadyMedianMs: 4000,
  browserWarmReadyMedianMs: 2000,
  searchMedianMs: 300,
  searchP95Ms: 800,
  browserHeapMedianMb: 250,
  learnStepMedianMs: 300,
  learnStepP95Ms: 800,
  learnSessionOpenMedianMs: 1000
});

function summarize(values) {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (xs.length === 0) return { n: 0, median: null, p95: null, min: null, max: null };
  const rank = p => xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];
  const mid = xs.length >> 1;
  const median = xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  return { n: xs.length, median: round(median), p95: round(rank(95)), min: round(xs[0]), max: round(xs[xs.length - 1]) };
}
const round = v => Math.round(v * 10) / 10;

// A budget is only compared when the series has a finite median. A null or missing
// median (for example, no performance.memory) is reported as unavailable, not as within.
const budgetStatus = (median, limit) => (Number.isFinite(median) ? (median <= limit ? 'within' : 'over') : 'unavailable');

async function nodeParse(html) {
  const script = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
  const times = [];
  let heap = null;
  for (let i = 0; i < RUNS; i++) {
    // A trailing comment makes each data: URL distinct, so each run really re-parses.
    const url = `data:text/javascript;base64,${Buffer.from(`${script}\n//run-${i}`).toString('base64')}`;
    const t0 = performance.now();
    await import(url);
    times.push(performance.now() - t0);
    heap = process.memoryUsage().heapUsed;
  }
  return { ...summarize(times), heapUsedMb: round(heap / 1048576), unit: 'ms', scope: 'Node parse + evaluate of the app module; no browser' };
}

async function browserSuite(html) {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch {
    return { skipped: 'playwright-core not installed (run: npm install --no-save --package-lock=false playwright-core@1.55.1)' };
  }
  const server = createServer((req, res) => {
    if (req.url === '/' || req.url.startsWith('/index.html')) {
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      res.end(html);
    } else { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/`;
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const browser = await chromium.launch({ headless: true, ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'] });
  const version = browser.version();
  const cold = [], warm = [], heaps = [], search = [], opens = [], turnTimes = [], learnErrors = [];
  try {
    for (let i = 0; i < RUNS; i++) {
      // Cold: a brand-new context (empty storage, empty HTTP cache).
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const t0 = Date.now();
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
      cold.push(Date.now() - t0);
      // Search latency, every run: the first query after a fresh load is "cold",
      // three follow-up queries on the same page are "warm".
      await page.locator('[data-view="search"]').click();
      await page.waitForSelector('#search-field:visible', { timeout: 60000 });
      const queries = ['go', 'house', 'học', 'Hà Nội'];
      for (let q = 0; q < queries.length; q++) {
        const outcome = await settleSearch(page, queries[q]);
        search.push({ kind: q === 0 ? 'cold' : 'warm', ms: outcome.ms, complete: outcome.complete });
      }
      // Warm: reload in the same context, so HTTP cache and a warm JIT are in play.
      const w0 = Date.now();
      await page.reload({ waitUntil: 'load' });
      await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
      warm.push(Date.now() - w0);
      const heap = await page.evaluate(() => (performance.memory ? performance.memory.usedJSHeapSize : null));
      if (Number.isFinite(heap)) heaps.push(heap / 1048576);
      // Learn session on the same page, after the heap sample so it does not inflate it.
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
      const session = await learnSession(page, LEARN_TURNS);
      if (session.error) learnErrors.push(session.error);
      else { opens.push(session.openMs); turnTimes.push(...session.stepMs); }
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  // Only settled searches enter the statistics; timeouts are counted, never averaged in.
  const coldSearch = search.filter(s => s.kind === 'cold' && s.complete).map(s => s.ms);
  const warmSearch = search.filter(s => s.kind === 'warm' && s.complete).map(s => s.ms);
  const searchIncomplete = search.filter(s => !s.complete).length;
  return {
    engineVersion: version,
    coldReady: { ...summarize(cold), unit: 'ms', scope: 'navigation start to the app shell nav button ([data-view="search"]) visible, new context' },
    warmReady: { ...summarize(warm), unit: 'ms', scope: 'reload in the same context' },
    searchCold: { ...summarize(coldSearch), unit: 'ms', scope: 'first query after load, input event to DOM settled' },
    searchWarm: { ...summarize(warmSearch), unit: 'ms', scope: 'subsequent queries on the same page, input event to DOM settled' },
    searchIncomplete,
    learnSessionOpen: { ...summarize(opens), unit: 'ms', scope: 'click starting a new Learn session to the first actionable control, in-page' },
    learnStep: { ...summarize(turnTimes), unit: 'ms', scope: `per interaction (${LEARN_TURNS} clicks per run: intro, answer, flip, next): click to the next valid control, in-page` },
    learnErrors,
    heapMb: { ...summarize(heaps), unit: 'MB', scope: 'performance.memory.usedJSHeapSize after warm load (Chromium only)' }
  };
}

// Scripted Learn session, timed inside the page. Opens a new session, then performs
// up to `turns` interaction clicks. Each step is timed from the click to the moment a
// valid successor control is visible. "Open" is timed from the click that
// starts a new session to the first actionable control. Playwright round-trips are
// excluded. These are DOM-state proxies, not rendered-frame timings.
async function learnSession(page, turns) {
  return page.evaluate(async ({ turns, maxMs }) => {
    const vis = el => { if (!el || el.disabled) return false; const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
    const pick = () => {
      const opt = [...document.querySelectorAll('[data-option]')].find(e => !e.disabled && vis(e));
      if (opt) return { kind: 'option', el: opt };
      const flip = document.querySelector('#flip-card'); if (vis(flip)) return { kind: 'flip', el: flip };
      const next = document.querySelector('#next-card'); if (vis(next)) return { kind: 'next', el: next };
      const start = document.querySelector('#start-quiz'); if (vis(start)) return { kind: 'intro', el: start };
      const first = document.querySelector('.first-look button'); if (vis(first)) return { kind: 'intro', el: first };
      return null;
    };
    const waitUntil = async (test) => {
      const t0 = performance.now();
      while (performance.now() - t0 < maxMs) { const c = test(); if (c) return c; await new Promise(r => setTimeout(r, 5)); }
      return null;
    };
    // Valid successors of each control. A new card cycles intro -> option|flip -> next -> intro.
    const successors = {
      intro: ['option', 'flip', 'next'],
      option: ['next'],
      flip: ['next'],
      next: ['intro', 'option', 'flip']
    };
    const newBtn = [...document.querySelectorAll('[data-session="new"]')].find(vis);
    if (!newBtn) return { error: 'no new-session control visible' };
    const openT0 = performance.now();
    newBtn.click();
    let cur = await waitUntil(pick);
    if (!cur) return { error: 'session did not open' };
    const openMs = performance.now() - openT0;
    const stepMs = [];
    let guard = 0;
    while (stepMs.length < turns && guard++ < turns * 4) {
      const t0 = performance.now();
      cur.el.click();
      const expected = successors[cur.kind];
      const after = await waitUntil(() => { const c = pick(); return c && expected.includes(c.kind) ? c : null; });
      if (!after) return { openMs, stepMs, error: `no advance after ${cur.kind}` };
      stepMs.push(performance.now() - t0);
      cur = after;
    }
    return { openMs, stepMs, completedSteps: stepMs.length };
  }, { turns, maxMs: 10000 });
}

// Time from an input event to the DOM going quiet. "Settled" means no mutation
// for 50 ms after the first one, capped at 5 s. This is a DOM-settled proxy, not
// a rendered-frame measurement.
async function settleSearch(page, query) {
  return page.evaluate(async q => {
    const field = document.querySelector('#search-field');
    field.focus();
    const start = performance.now();
    let last = null, first = null;
    const observer = new MutationObserver(() => { const now = performance.now(); if (first === null) first = now; last = now; });
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    field.value = q;
    field.dispatchEvent(new Event('input', { bubbles: true }));
    const outcome = await new Promise(resolve => {
      const check = () => {
        const now = performance.now();
        // Settled: 50 ms with no mutation after at least one mutation. The elapsed time
        // is measured to this moment, so it includes the quiet period.
        if (last !== null && now - last >= 50) resolve({ ms: now - start, complete: true });
        else if (now - start >= 5000) resolve({ ms: now - start, complete: false });
        else setTimeout(check, 10);
      };
      setTimeout(check, 60);
    });
    observer.disconnect();
    field.value = '';
    field.dispatchEvent(new Event('input', { bubbles: true }));
    return outcome;
  }, query);
}

const html = await readFile(path.join(ROOT, 'index.html'), 'utf8');
const started = new Date().toISOString();
const node = await nodeParse(html);
const browser = await browserSuite(html);
const report = {
  protocolVersion: 1,
  generatedAt: started,
  runs: RUNS,
  environment: {
    node: process.version, platform: platform(), release: release(), arch: arch(),
    cpuModel: cpus()[0]?.model ?? 'unknown', cpuCount: cpus().length,
    totalMemMb: Math.round(totalmem() / 1048576),
    browser: browser.engineVersion ?? null,
    deviceProfile: 'desktop Linux sandbox; Android/low-end device NOT measured (DP-04 unknown)',
    appBytes: Buffer.byteLength(html, 'utf8')
  },
  series: { node, ...(browser.skipped ? { browserSkipped: browser.skipped } : browser) },
  budgets: BUDGETS,
  budgetStatus: {
    nodeParseMedian: budgetStatus(node.median, BUDGETS.nodeParseMedianMs),
    ...(browser.skipped ? {} : {
      browserColdReadyMedian: budgetStatus(browser.coldReady.median, BUDGETS.browserColdReadyMedianMs),
      browserWarmReadyMedian: budgetStatus(browser.warmReady.median, BUDGETS.browserWarmReadyMedianMs),
      searchWarmMedian: budgetStatus(browser.searchWarm.median, BUDGETS.searchMedianMs),
      searchWarmP95: budgetStatus(browser.searchWarm.p95, BUDGETS.searchP95Ms),
      learnStepMedian: budgetStatus(browser.learnStep.median, BUDGETS.learnStepMedianMs),
      learnStepP95: budgetStatus(browser.learnStep.p95, BUDGETS.learnStepP95Ms),
      learnSessionOpenMedian: budgetStatus(browser.learnSessionOpen.median, BUDGETS.learnSessionOpenMedianMs),
      heapMedian: budgetStatus(browser.heapMb.median, BUDGETS.browserHeapMedianMb)
    })
  },
  limitations: [
    'Provisional budgets: reported, not enforced.',
    'Desktop Chromium in a Linux sandbox only; no Android conformance is claimed.',
    'Learn per-interaction latency and session open are in-page DOM-state proxies over new-card sessions only; Exam turns and 30-minute memory growth are not measured.',
    'Search and ready times are DOM-settled proxies, not rendered-frame timings.'
  ]
};
const text = JSON.stringify(report, null, 2);
if (JSON_OUT) await writeFile(JSON_OUT, text + '\n');
console.log(text);
