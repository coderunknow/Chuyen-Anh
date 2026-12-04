#!/usr/bin/env node
// Exam interaction latency and long-session memory (Phase A, A3 / PERF-01 follow-up).
//
// Two measurements, reported separately and never mixed:
//   1. Exam turn latency: for each answer or next-question action in exam practice, the time of the
//      synchronous click handler (`sync`) and the time until the next two animation frames (`frame`).
//      Both are measured in the page with performance.now(), around a real element.click().
//   2. Long-session soak: the same page runs a mixed loop (search, exam practice, learn options) for
//      --soak-minutes. JS heap is sampled every --sample-seconds after a forced garbage collection
//      (CDP HeapProfiler.collectGarbage + Runtime.getHeapUsage). The report gives the first and last
//      samples, min, max, and the least-squares slope in MB per minute over all samples.
//
// Not measured here: rendered frames on a device (DP-04), and anything outside this Chromium build.
// Environment is recorded in the output. Nothing is invented: a measurement that cannot run is
// reported as skipped with its reason.
//
// Usage: node scripts/perf_exam_soak.mjs [--turns 40] [--soak-minutes 30] [--sample-seconds 60] [--json out.json]
// Browser: BROWSER_EXECUTABLE (optional) or Playwright's bundled Chromium. Needs playwright-core.

import { readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release, totalmem, arch } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const TURNS = Number(flag('--turns', 40));
const SOAK_MINUTES = Number(flag('--soak-minutes', 30));
const SAMPLE_SECONDS = Number(flag('--sample-seconds', 60));
const JSON_OUT = flag('--json', null);
const PAPER = '2025/thai-nguyen/so';

const round = v => Math.round(v * 100) / 100;
function summarize(values) {
  const xs = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (xs.length === 0) return { n: 0, median: null, p95: null, min: null, max: null };
  const rank = p => xs[Math.min(xs.length - 1, Math.ceil((p / 100) * xs.length) - 1)];
  const mid = xs.length >> 1;
  const median = xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
  return { n: xs.length, median: round(median), p95: round(rank(95)), min: round(xs[0]), max: round(xs[xs.length - 1]) };
}
// Least-squares slope of y over x (x in minutes, y in MB).
function slope(points) {
  const n = points.length;
  if (n < 2) return null;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0, den = 0;
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  return den === 0 ? null : round(num / den);
}

async function serve() {
  const html = await readFile(path.join(ROOT, 'index.html'));
  const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

async function openPracticeAt(page) {
  // Leave any open practice or detail view first, so the list (and its search) is on screen.
  for (let hop = 0; hop < 4; hop += 1) {
    const back = page.locator('#exam-practice-back:visible, #exam-detail-back:visible').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(100);
  }
  await page.locator('[data-view="exams"]').click();
  await page.locator('#exam-search').fill('thai nguyen');
  await page.locator('#exam-list').waitFor({ timeout: 30000 });
  await page.locator(`[data-exam-open="${PAPER}"]`).click();
  // A practice already in progress for this paper opens on its questions; otherwise start it.
  await page.locator('#exam-practice-start, #exam-current-question-heading').first().waitFor({ timeout: 30000 });
  if (await page.locator('#exam-practice-start').count()) await page.locator('#exam-practice-start').click();
  await page.locator('#exam-current-question-heading').waitFor({ timeout: 30000 });
}

// Times one action in the page: synchronous handler, then the next two animation frames.
async function timedClick(page, selector) {
  return page.evaluate(sel => new Promise(resolve => {
    const el = document.querySelector(sel);
    if (!el || el.disabled) { resolve(null); return; }
    const t0 = performance.now();
    el.click();
    const sync = performance.now() - t0;
    requestAnimationFrame(() => requestAnimationFrame(() => resolve({ sync, frame: performance.now() - t0 })));
  }), selector);
}

async function measureExamLatency(page) {
  const answer = { sync: [], frame: [] };
  const next = { sync: [], frame: [] };
  await openPracticeAt(page);
  let answered = 0;
  for (let step = 0; step < TURNS * 4 && answered < TURNS; step += 1) {
    // Choose the first visible, enabled choice of the current question; otherwise move on.
    const choice = await page.evaluate(() => {
      const option = [...document.querySelectorAll('[data-practice-choice]')].find(el => !el.disabled && el.offsetParent !== null);
      return option ? `[data-practice-choice="${option.dataset.practiceChoice}"]` : null;
    });
    if (choice) {
      const t = await timedClick(page, choice);
      if (t) { answer.sync.push(t.sync); answer.frame.push(t.frame); answered += 1; }
      await page.waitForTimeout(20);
    } else {
      const t = await timedClick(page, '#exam-question-next');
      if (!t) break; // last question reached: Next is disabled
      next.sync.push(t.sync); next.frame.push(t.frame);
      await page.waitForTimeout(20);
    }
  }
  return {
    answer: { turns: answer.sync.length, sync: summarize(answer.sync), frame: summarize(answer.frame) },
    nextQuestion: { turns: next.sync.length, sync: summarize(next.sync), frame: summarize(next.frame) },
  };
}

async function heapMb(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return usedSize / 1048576;
}

async function soak(page, cdp) {
  const samples = [];
  const started = Date.now();
  const deadline = started + SOAK_MINUTES * 60000;
  let nextSample = started;
  let cycle = 0;
  let actions = 0;
  const clicks = { search: 0, examNavigate: 0, examAnswer: 0, learnSession: 0, learnOption: 0, learnExit: 0, learnListMissing: 0 };
  let failures = 0;
  const failureMessages = [];
  while (Date.now() < deadline) {
    if (Date.now() >= nextSample) {
      samples.push({ x: (Date.now() - started) / 60000, y: await heapMb(cdp) });
      nextSample += SAMPLE_SECONDS * 1000;
    }
    try {
      const kind = cycle % 3;
      if (kind === 0) {
        await page.locator('[data-view="search"]').click();
        await page.waitForSelector('#search-field:visible', { timeout: 30000 });
        await page.locator('#search-field').fill('ab');
        await page.locator('#search-field').fill('');
        clicks.search += 1;
      } else if (kind === 1) {
        await openPracticeAt(page);
        // Navigate by question buttons (not Next, which is disabled at the end) and answer the first visible choice.
        const total = await page.locator('[data-question-index]').count();
        for (let i = 0; i < 3 && total > 0; i += 1) {
          const index = (cycle * 7 + i * 5) % total;
          await page.locator(`[data-question-index="${index}"]`).click();
          clicks.examNavigate += 1;
          const choice = page.locator('[data-practice-choice]:not([disabled])').first();
          if (await choice.count()) { await choice.click(); clicks.examAnswer += 1; }
        }
      } else {
        await page.locator('[data-view="learn"]').click();
        // An unfinished session shows its exit control; end it so a new session can start.
        if (await page.locator('#exit-session:visible').count()) { await page.locator('#exit-session').click(); clicks.learnExit += 1; }
        const session = page.locator('[data-session="quick10"]:visible').first();
        if (await session.count()) { await session.click(); clicks.learnSession += 1; } else clicks.learnListMissing += 1;
        // Same step order as scripts/perf_protocol.mjs: introduction, option, flip, next.
        for (let i = 0; i < 12; i += 1) {
          const step = await page.evaluate(() => {
            const vis = el => !!el && el.offsetParent !== null;
            const option = [...document.querySelectorAll('[data-option]')].find(e => !e.disabled && vis(e));
            if (option) return ['option', `[data-option]:not([disabled])`];
            for (const [kind, sel] of [['intro', '#start-quiz'], ['flip', '#flip-card'], ['next', '#next-card']]) {
              if (vis(document.querySelector(sel))) return [kind, sel];
            }
            return null;
          });
          if (!step) break;
          const [kind, sel] = step;
          if (kind === 'option') { await page.locator(sel).first().click(); clicks.learnOption += 1; }
          else await page.locator(sel).first().click();
          await page.waitForTimeout(100);
        }
      }
      actions += 1;
    } catch (error) {
      failures += 1;
      if (failureMessages.length < 5) failureMessages.push(`${(cycle % 3) === 0 ? 'search' : (cycle % 3) === 1 ? 'exam' : 'learn'}: ${String(error.message).split('\n')[0].slice(0, 160)}`);
      if (failures > 20) throw error;
    }
    cycle += 1;
    await page.waitForTimeout(500);
  }
  samples.push({ x: (Date.now() - started) / 60000, y: await heapMb(cdp) });
  const ys = samples.map(s => s.y);
  return {
    minutes: round((Date.now() - started) / 60000),
    cycles: cycle,
    actions,
    clicks,
    actionFailures: failures,
    actionFailureSamples: failureMessages,
    heapMb: { first: round(ys[0]), last: round(ys[ys.length - 1]), min: round(Math.min(...ys)), max: round(Math.max(...ys)) },
    slopeMbPerMinute: slope(samples),
    samples: samples.map(s => ({ minute: round(s.x), heapMb: round(s.y) })),
  };
}

async function main() {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); } catch {
    console.log(JSON.stringify({ skipped: 'playwright-core not installed (npm install --no-save --package-lock=false playwright-core@1.55.1)' }));
    return;
  }
  const server = await serve();
  const url = `http://127.0.0.1:${server.address().port}`;
  const executablePath = process.env.BROWSER_EXECUTABLE || undefined;
  const browser = await chromium.launch({ ...(executablePath ? { executablePath } : {}), args: ['--no-sandbox'], headless: true });
  const version = browser.version();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const cdp = await context.newCDPSession(page);
  const report = {
    environment: {
      browser: `Chromium ${version}`, node: process.version, platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model ?? 'unknown', cpus: cpus().length, totalMemoryMb: Math.round(totalmem() / 1048576),
      executable: executablePath ?? 'playwright bundled', note: 'sandbox, not a device (DP-04)',
    },
    parameters: { turns: TURNS, soakMinutes: SOAK_MINUTES, sampleSeconds: SAMPLE_SECONDS, paper: PAPER },
  };
  try {
    await page.goto(url);
    await page.waitForSelector('[data-view="exams"]', { timeout: 60000 });
    report.examLatency = await measureExamLatency(page);
    try {
      report.soak = await soak(page, cdp);
    } catch (error) {
      report.soakError = String(error.message).split('\n')[0].slice(0, 300);
    }
  } finally {
    report.pageErrors = pageErrors;
    await browser.close();
    server.close();
  }
  const text = JSON.stringify(report, null, 2);
  if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
  console.log(text);
  if (pageErrors.length) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
