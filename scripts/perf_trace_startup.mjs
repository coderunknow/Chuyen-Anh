#!/usr/bin/env node
// PERF-01: trace-level decomposition of cold startup (Chromium DevTools trace).
//
// The protocol in perf_protocol.mjs measures cold ready from Node, which includes
// protocol round-trips. This script records a Chromium trace of each cold load and
// attributes the main-thread time between navigation start and the moment the
// search view is visible (a harness performance.mark, set outside the app).
//
// Reported per run and as median / p95 over the runs:
//   - window: navigationStart -> harness mark ("ready"), from the trace clock;
//   - inclusive main-thread time for each event type inside that window. Event
//     types nest (for example, FunctionCall contains EvaluateScript), so the
//     inclusive values overlap and must not be summed to 100%. The exclusive
//     (self-time) split is reported too, computed from the nesting of the trace;
//   - the idle remainder (window minus the busy union of the main thread);
//   - `otherBreakdown`: what the `other` bucket is made of, named per event type, so the
//     unattributed remainder can be read instead of guessed at (PERF-01).
//
// Nothing here is a device measurement. The environment block states the host.
//
// Usage: node scripts/perf_trace_startup.mjs [--runs 10] [--json out.json]
// Browser: BROWSER_EXECUTABLE (optional) or Playwright's bundled Chromium.
// Needs playwright-core (npm install --no-save --package-lock=false playwright-core@1.55.1).

import { createHash } from 'node:crypto';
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
const HTML_PATH = flag('--html') || path.join(ROOT, 'index.html');
if (!Number.isInteger(RUNS) || RUNS < 3) { console.error('--runs must be an integer >= 3'); process.exit(2); }

const round = value => (Number.isFinite(value) ? Math.round(value * 10) / 10 : null);
function summarize(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, median: null, p95: null };
  const median = sorted.length % 2 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
  const p95 = sorted[Math.min(sorted.length - 1, Math.ceil(0.95 * sorted.length) - 1)];
  return { n: sorted.length, median: round(median), p95: round(p95) };
}

// Event names that matter for startup. Anything else in the window is "other".
const CATEGORIES = [
  'ParseHTML', 'EvaluateScript', 'FunctionCall', 'v8.compile', 'v8.compileModule',
  'UpdateLayoutTree', 'Layout', 'Paint', 'CompositeLayers', 'ParseAuthorStyleSheet',
  'EvaluateModule', 'V8.Execute', 'ResourceSendRequest', 'ResourceReceiveResponse', 'ResourceFinish',
  'GCEvent', 'MajorGC', 'MinorGC', 'RunTask', 'TimerFire', 'EventDispatch',
];

// Self time per event: duration minus the time covered by its direct children on
// the same thread. Events are sorted by start time; a stack gives the nesting.
function selfTimes(events) {
  const sorted = [...events].sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const self = new Map();
  const stack = [];
  for (const ev of sorted) {
    while (stack.length && ev.ts >= stack[stack.length - 1].end) stack.pop();
    if (stack.length) {
      const parent = stack[stack.length - 1];
      self.set(parent.ev, (self.get(parent.ev) ?? parent.ev.dur) - ev.dur);
    }
    self.set(ev, self.get(ev) ?? ev.dur);
    stack.push({ ev, end: ev.ts + ev.dur });
  }
  return self;
}

function analyse(traceEvents, readyMarkTs) {
  // Locate the renderer main thread: the thread that runs ParseHTML for the page.
  const counts = new Map();
  for (const ev of traceEvents) {
    if (ev.name === 'ParseHTML' && ev.ph === 'X') {
      const key = `${ev.pid}:${ev.tid}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
  }
  const mainKey = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (!mainKey) return { error: 'no ParseHTML events on any thread' };
  const [pid, tid] = mainKey.split(':').map(Number);
  const navStart = traceEvents.filter(ev => ev.name === 'navigationStart' && ev.pid === pid).map(ev => ev.ts).sort((a, b) => a - b)[0];
  if (!Number.isFinite(navStart)) return { error: 'no navigationStart' };
  const windowEnd = readyMarkTs;
  if (!Number.isFinite(windowEnd) || windowEnd <= navStart) return { error: 'ready mark not inside the navigation' };
  const onMain = traceEvents.filter(ev => ev.pid === pid && ev.tid === tid && ev.ph === 'X' && Number.isFinite(ev.dur));
  // Keep events that overlap the window, clipped to it, so long tasks that began
  // before the navigation are counted only for their part inside the window.
  const inWindow = onMain
    .filter(ev => ev.ts < windowEnd && ev.ts + ev.dur > navStart)
    .map(ev => {
      const start = Math.max(ev.ts, navStart);
      const end = Math.min(ev.ts + ev.dur, windowEnd);
      return { name: ev.name, ts: start, dur: end - start };
    })
    .filter(ev => ev.dur > 0);
  const inclusive = {};
  for (const name of CATEGORIES) inclusive[name] = 0;
  inclusive.other = 0;
  for (const ev of inWindow) {
    if (CATEGORIES.includes(ev.name)) inclusive[ev.name] += ev.dur;
  }
  // Exclusive split: self time per event type. The sum is the busy time, because
  // self times partition the covered time.
  const selfMap = selfTimes(inWindow);
  const exclusive = {};
  for (const name of [...CATEGORIES, 'other']) exclusive[name] = 0;
  // PERF-01: `other` used to be reported as one number, which left the largest question about
  // startup — what is actually in it — unanswered, and made "largest phase identified"
  // unsupportable no matter how many runs were taken. Every event type that falls outside
  // CATEGORIES is now named, so the bucket can be read rather than guessed at.
  const otherByName = new Map();
  let busy = 0;
  for (const [ev, self] of selfMap) {
    const value = Math.max(0, self);
    const key = CATEGORIES.includes(ev.name) ? ev.name : 'other';
    exclusive[key] += value;
    busy += value;
    if (key === 'other' && value > 0) otherByName.set(ev.name, (otherByName.get(ev.name) ?? 0) + value);
  }
  const windowMs = (windowEnd - navStart) / 1000;
  const toMs = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, round(v / 1000)]).filter(([, v]) => v > 0));
  return {
    windowMs: round(windowMs),
    busyMs: round(busy / 1000),
    idleMs: round(windowMs - busy / 1000),
    inclusiveMs: toMs(inclusive),
    exclusiveMs: toMs(exclusive),
    otherMs: toMs(Object.fromEntries(otherByName)),
  };
}

async function main() {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch {
    console.error('playwright-core not installed (npm install --no-save --package-lock=false playwright-core@1.55.1)');
    process.exit(1);
  }
  const html = await readFile(HTML_PATH, 'utf8');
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
  const runs = [];
  const failures = [];
  try {
    for (let i = 0; i < RUNS; i++) {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      const collected = [];
      cdp.on('Tracing.dataCollected', data => collected.push(...data.value));
      const done = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.start', {
        categories: ['devtools.timeline', 'disabled-by-default-devtools.timeline', 'blink.user_timing', 'v8.execute'].join(','),
        transferMode: 'ReportEvents',
      });
      await page.goto(url, { waitUntil: 'load' });
      await page.waitForSelector('[data-view="search"]:visible', { timeout: 60000 });
      // Harness mark, outside the app: the moment the search view is visible.
      await page.evaluate(() => performance.mark('perf-trace-ready'));
      await cdp.send('Tracing.end');
      await done;
      // The mark's trace timestamp comes from the user-timing event in the trace.
      const mark = collected.find(ev => ev.name === 'perf-trace-ready');
      const result = mark ? analyse(collected, mark.ts) : { error: 'ready mark not found in trace' };
      if (result.error) failures.push(result.error); else runs.push(result);
      await ctx.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  const stat = key => summarize(runs.map(r => r[key]));
  const names = new Set();
  runs.forEach(r => { Object.keys(r.inclusiveMs).forEach(k => names.add(k)); Object.keys(r.exclusiveMs).forEach(k => names.add(k)); });
  const perEvent = {};
  for (const name of names) {
    perEvent[name] = {
      inclusive: summarize(runs.map(r => r.inclusiveMs[name] ?? 0)),
      exclusive: summarize(runs.map(r => r.exclusiveMs[name] ?? 0)),
    };
  }
  // PERF-01: name what is inside `other`. A run where a name does not appear contributes 0, so
  // every distribution below is over the same n runs as the bucket itself. These are per-name
  // medians, which are deliberately NOT added up — medians are not additive, and a "sum of
  // medians" would be a number no run ever produced.
  const otherNames = new Set();
  runs.forEach(r => Object.keys(r.otherMs ?? {}).forEach(name => otherNames.add(name)));
  const otherBreakdown = [...otherNames]
    .map(name => ({ name, ...summarize(runs.map(r => r.otherMs?.[name] ?? 0)) }))
    .filter(entry => (entry.median ?? 0) >= 0.1)
    .sort((a, b) => (b.median ?? 0) - (a.median ?? 0));
  const report = {
    schema: 'perf-trace-startup/1',
    html: {
      path: path.resolve(HTML_PATH),
      bytes: Buffer.byteLength(html),
      // The exact artifact these timings describe: a trace from a different build is not comparable.
      sha256: createHash('sha256').update(html).digest('hex')
    },
    runsRequested: RUNS,
    runsAnalysed: runs.length,
    failures,
    environment: {
      platform: platform(), release: release(), arch: arch(), cpus: cpus().length,
      cpuModel: cpus()[0]?.model ?? 'unknown', totalMemMb: Math.round(totalmem() / 1048576),
      node: process.version, browser: browser.version(),
    },
    window: { note: 'navigationStart to harness mark perf-trace-ready (search view visible), trace clock', ms: stat('windowMs') },
    busy: stat('busyMs'),
    idle: stat('idleMs'),
    perEvent,
    // What `other` is made of, named. `perEvent.other` is the bucket; `events` is every event
    // type outside CATEGORIES with its own distribution over the same runs.
    otherBreakdown: {
      note: 'exclusive self time of each event type outside CATEGORIES, over the same runs as the bucket (a run without the name counts 0). Per-name medians are not additive and are not summed.',
      bucket: perEvent.other ?? { inclusive: { n: 0, median: null, p95: null }, exclusive: { n: 0, median: null, p95: null } },
      events: otherBreakdown,
    },
    samples: {
      windowMs: runs.map(r => r.windowMs),
      busyMs: runs.map(r => r.busyMs),
      parseHtmlSelfMs: runs.map(r => r.exclusiveMs.ParseHTML ?? 0),
      otherSelfMs: runs.map(r => r.exclusiveMs.other ?? 0),
    },
    caveats: [
      'Inclusive values overlap (a FunctionCall contains EvaluateScript); do not add them up.',
      'Exclusive values partition the busy time of the window.',
      'Single headless Chromium on this host. Not a device measurement (DP-04).',
    ],
  };
  console.log(JSON.stringify(report, null, 2));
  if (JSON_OUT) await writeFile(JSON_OUT, JSON.stringify(report, null, 2) + '\n');
  if (!runs.length) process.exit(1);
}

main().catch(error => { console.error(error); process.exit(1); });
