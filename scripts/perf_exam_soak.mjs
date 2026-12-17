#!/usr/bin/env node
// Exam interaction latency, end-to-end input latency, and long-session memory (Phase A, A3 / PERF-01).
//
// Measurements, reported separately:
//   1. Exam next-question and answer latency across representative papers. Each interaction is a real
//      mouse click (Playwright page.mouse, which goes through the browser's input pipeline), not a
//      script-dispatched click. Latency = click event timestamp -> two animation frames later, in-page.
//   2. Long-session soak: a mixed loop (search, exam navigation and answers, learn sessions) for
//      --soak-minutes. Every --sample-seconds it records JS heap after forced GC (Runtime.getHeapUsage)
//      and DOM counters (Memory.getDOMCounters: nodes, documents, JS event listeners).
//      --snapshot-minutes M1,M2 writes heap snapshots at those minutes (for attribution, see
//      scripts/heap_snapshot_diff.mjs) into --snapshot-dir.
//
// Not measured here: rendered frames on a device (DP-04), other engines, and anything beyond this build.
// A measurement that cannot run is reported as skipped with its reason; nothing is invented.
//
// Usage: node scripts/perf_exam_soak.mjs [--soak-minutes 30] [--sample-seconds 60] [--json out.json]
//          [--snapshot-minutes 2,10] [--snapshot-dir dir] [--papers 3] [--max-questions 80]
// Browser: BROWSER_EXECUTABLE (optional) or Playwright's bundled Chromium. Needs playwright-core.

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { cpus, platform, release, totalmem, arch } from 'node:os';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const SOAK_MINUTES = Number(flag('--soak-minutes', 30));
const SAMPLE_SECONDS = Number(flag('--sample-seconds', 60));
const JSON_OUT = flag('--json', null);
const SNAPSHOT_MINUTES = String(flag('--snapshot-minutes', '')).split(',').filter(Boolean).map(Number);
const SNAPSHOT_DIR = flag('--snapshot-dir', null);
const PAPER_COUNT = Number(flag('--papers', 3));
const MAX_QUESTIONS = Number(flag('--max-questions', 80));
// Representative papers: a multiple-choice paper, a large paper, and an HTML/OCR record (warning path).
const PAPERS = [
  { id: '2025/thai-nguyen/so', search: 'thai nguyen', kind: 'MC, DOCX-derived' },
  { id: '2026/dak-lak/so', search: 'dak lak', kind: 'MC, DOCX-derived' },
  { id: '2022/binh-phuoc/so', search: 'binh phuoc', kind: 'HTML/OCR record' },
].slice(0, PAPER_COUNT);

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

const htmlBytes = await readFile(path.join(ROOT, 'index.html'));

async function serve() {
  const html = htmlBytes;
  const server = createServer((_req, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return server;
}

// Leave any open practice or detail view, then open the paper from the searched list.
async function openPaper(page, paper) {
  for (let hop = 0; hop < 4; hop += 1) {
    const back = page.locator('#exam-practice-back:visible, #exam-detail-back:visible').first();
    if (!(await back.count())) break;
    await back.click();
    await page.waitForTimeout(100);
  }
  await page.locator('[data-view="exams"]').click();
  await page.locator('#exam-search').fill(paper.search);
  await waitVisible(page, '#exam-list', 30000);
  await page.locator(`[data-exam-open="${paper.id}"]`).click();
  // A practice already in progress for this paper opens on its questions; otherwise start it.
  await waitVisible(page, '#exam-practice-start, #exam-current-question-heading', 30000);
  if (await page.locator('#exam-practice-start').count()) await page.locator('#exam-practice-start').click();
  await waitVisible(page, '#exam-current-question-heading', 30000);
}

// Real mouse click on a visible, enabled control. Returns two in-page timings from the trusted click event:
//   dispatch: click event timestamp -> end of event dispatch (all listeners, bubble phase at window);
//   frame:    click event timestamp -> the first animation frame requested after dispatch.
// Returns null when the control is absent or disabled (nothing was measured, so nothing is counted).
// Readiness wait for re-rendered elements, polled inside the page.
// Playwright's waitForSelector / locator.waitFor keep matched elements referenced in
// the utility world; with views that re-render, that kept each old search view's DOM
// alive (docs/perf/MEMORY_ANALYSIS.md: about 1,500 DOM nodes per cycle with waitForSelector, flat without).
// Visibility here is "has client rects", the same condition used for the clicks.
// Timeouts are unchanged from the waits they replace.
async function waitVisible(page, selector, timeout, { attached = false } = {}) {
  await page.evaluate(({ selector, timeout, attached }) => new Promise((resolve, reject) => {
    const started = performance.now();
    const check = () => {
      const found = [...document.querySelectorAll(selector)].some(node => attached || node.getClientRects().length > 0);
      if (found) { resolve(true); return; }
      if (performance.now() - started > timeout) { reject(new Error(`timeout waiting for ${selector}`)); return; }
      setTimeout(check, 50);
    };
    check();
  }), { selector, timeout, attached });
}

async function inputClick(page, locator) {
  const target = locator.first();
  if (!(await target.count())) return null;
  const box = await target.boundingBox();
  if (!box || box.width === 0 || box.height === 0) return null;
  if (await target.isDisabled().catch(() => false)) return null;
  await page.evaluate(() => {
    window.__click = null;
    if (!window.__clickListeners) {
      window.__clickListeners = true;
      window.addEventListener('click', event => { if (event.isTrusted) window.__click = { stamp: event.timeStamp, done: null }; }, true);
      window.addEventListener('click', event => { if (event.isTrusted && window.__click) window.__click.done = performance.now(); }, false);
    }
  });
  const pending = page.evaluate(() => new Promise(resolve => {
    const wait = () => {
      if (!window.__click || window.__click.done === null) { requestAnimationFrame(wait); return; }
      const { stamp, done } = window.__click;
      requestAnimationFrame(() => resolve({ dispatch: done - stamp, frame: performance.now() - stamp }));
    };
    wait();
  }));
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  return pending;
}

async function measureExamLatency(page) {
  const papers = [];
  const allNext = [];
  for (const paper of PAPERS) {
    await openPaper(page, paper);
    const next = [], answer = [], nextFrame = [], answerFrame = [];
    const total = await page.locator('[data-question-index]').count();
    for (let step = 0; step < Math.min(total, MAX_QUESTIONS); step += 1) {
      const choice = page.locator('[data-practice-choice]:visible:not([disabled])').first();
      if (await choice.count()) {
        const t = await inputClick(page, choice);
        if (t !== null) { answer.push(t.dispatch); answerFrame.push(t.frame); }
      }
      const t = await inputClick(page, page.locator('#exam-question-next:visible'));
      if (t === null) break; // last question: Next is disabled
      next.push(t.dispatch);
      nextFrame.push(t.frame);
      allNext.push(t.dispatch);
    }
    papers.push({
      id: paper.id, kind: paper.kind, questionsInPaper: total,
      nextQuestion: { turns: next.length, dispatchMs: summarize(next), frameMs: summarize(nextFrame) },
      answer: { turns: answer.length, dispatchMs: summarize(answer), frameMs: summarize(answerFrame) },
    });
  }
  return {
    method: 'real mouse input (page.mouse.click); in-page: dispatchMs = click event timestamp to end of dispatch; frameMs = click event timestamp to the first animation frame after dispatch',
    papers,
    nextQuestionAll: summarize(allNext),
  };
}

async function heapMb(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const { usedSize } = await cdp.send('Runtime.getHeapUsage');
  return usedSize / 1048576;
}

async function domCounters(cdp) {
  const c = await cdp.send('Memory.getDOMCounters');
  return { documents: c.documents, nodes: c.nodes, jsEventListeners: c.jsEventListeners };
}

async function takeSnapshot(cdp, file) {
  const chunks = [];
  const onChunk = ({ chunk }) => chunks.push(chunk);
  cdp.on('HeapProfiler.addHeapSnapshotChunk', onChunk);
  await cdp.send('HeapProfiler.collectGarbage');
  await cdp.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  cdp.off('HeapProfiler.addHeapSnapshotChunk', onChunk);
  await writeFile(file, chunks.join(''), 'utf8');
  return file;
}

async function soak(page, cdp) {
  const samples = [];
  const snapshots = [];
  const started = Date.now();
  const deadline = started + SOAK_MINUTES * 60000;
  let nextSample = started;
  const pendingSnapshots = [...SNAPSHOT_MINUTES].sort((a, b) => a - b);
  let cycle = 0;
  const clicks = { search: 0, examNavigate: 0, examAnswer: 0, learnSession: 0, learnOption: 0, learnExit: 0 };
  let failures = 0;
  const failureMessages = [];
  while (Date.now() < deadline) {
    const minute = (Date.now() - started) / 60000;
    if (Date.now() >= nextSample) {
      samples.push({ x: minute, y: await heapMb(cdp), dom: await domCounters(cdp) });
      nextSample += SAMPLE_SECONDS * 1000;
    }
    while (pendingSnapshots.length && minute >= pendingSnapshots[0]) {
      const m = pendingSnapshots.shift();
      if (SNAPSHOT_DIR) {
        await mkdir(SNAPSHOT_DIR, { recursive: true });
        const file = path.join(SNAPSHOT_DIR, `minute-${m}.heapsnapshot`);
        snapshots.push({ minute: round(minute), file: path.relative(ROOT, file) });
        await takeSnapshot(cdp, file);
      }
    }
    const kind = cycle % 3;
    try {
      if (kind === 0) {
        await page.locator('[data-view="search"]').click();
        await waitVisible(page, '#search-field', 30000);
        await page.locator('#search-field').fill('ab');
        await page.locator('#search-field').fill('');
        clicks.search += 1;
      } else if (kind === 1) {
        await openPaper(page, PAPERS[cycle % PAPERS.length]);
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
        await page.waitForTimeout(100);
        if (await page.locator('#exit-session:visible').count()) { await page.locator('#exit-session').click(); clicks.learnExit += 1; }
        await page.locator('[data-view="learn"]').click();
        const session = page.locator('[data-session="quick10"]:visible').first();
        if (await session.count()) { await session.click(); clicks.learnSession += 1; }
        // Same step order as scripts/perf_protocol.mjs: introduction, option, flip, next.
        for (let i = 0; i < 12; i += 1) {
          const step = await page.evaluate(() => {
            const vis2 = el => !!el && el.offsetParent !== null;
            const option = [...document.querySelectorAll('[data-option]')].find(e => !e.disabled && vis2(e));
            if (option) return 'option';
            for (const sel of ['#start-quiz', '#flip-card', '#next-card']) if (vis2(document.querySelector(sel))) return sel;
            return null;
          });
          if (!step) break;
          if (step === 'option') { await page.locator('[data-option]:not([disabled])').first().click(); clicks.learnOption += 1; }
          else await page.locator(step).first().click();
          await page.waitForTimeout(100);
        }
      }
    } catch (error) {
      failures += 1;
      if (failureMessages.length < 5) failureMessages.push(`${['search', 'exam', 'learn'][kind]}: ${String(error.message).split('\n')[0].slice(0, 160)}`);
      if (failures > 20) throw error;
    }
    cycle += 1;
    await page.waitForTimeout(500);
  }
  const endMinute = (Date.now() - started) / 60000;
  while (pendingSnapshots.length && endMinute >= pendingSnapshots[0]) {
    const m = pendingSnapshots.shift();
    if (SNAPSHOT_DIR) {
      await mkdir(SNAPSHOT_DIR, { recursive: true });
      const file = path.join(SNAPSHOT_DIR, `minute-${m}.heapsnapshot`);
      snapshots.push({ minute: round(endMinute), file: path.relative(ROOT, file) });
      await takeSnapshot(cdp, file);
    }
  }
  samples.push({ x: endMinute, y: await heapMb(cdp), dom: await domCounters(cdp) });
  const ys = samples.map(s => s.y);
  return {
    minutes: round(endMinute),
    cycles: cycle,
    actions: cycle - failures,
    clicks,
    actionFailures: failures,
    actionFailureSamples: failureMessages,
    heapMb: { first: round(ys[0]), last: round(ys[ys.length - 1]), min: round(Math.min(...ys)), max: round(Math.max(...ys)) },
    slopeMbPerMinute: slope(samples.map(s => ({ x: s.x, y: s.y }))),
    samples: samples.map(s => ({ minute: round(s.x), heapMb: round(s.y), dom: s.dom })),
    snapshots,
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
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: 'reduce' });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));
  const cdp = await context.newCDPSession(page);
  const report = {
    // Provenance: the exact build the numbers describe, so the artifact can never be attributed to
    // a different index.html than the one measured.
    build: {
      path: 'index.html',
      bytes: Buffer.byteLength(htmlBytes),
      sha256: createHash('sha256').update(htmlBytes).digest('hex')
    },
    environment: {
      browser: `Chromium ${browser.version()}`, node: process.version, platform: platform(), release: release(), arch: arch(),
      cpu: cpus()[0]?.model ?? 'unknown', cpus: cpus().length, totalMemoryMb: Math.round(totalmem() / 1048576),
      executable: executablePath ?? 'playwright bundled', note: 'sandbox, not a device (DP-04)',
    },
    parameters: { soakMinutes: SOAK_MINUTES, sampleSeconds: SAMPLE_SECONDS, papers: PAPERS, maxQuestions: MAX_QUESTIONS, snapshotMinutes: SNAPSHOT_MINUTES },
  };
  try {
    await page.goto(url);
    await waitVisible(page, '[data-view="exams"]', 60000, { attached: true });
    report.examLatency = await measureExamLatency(page);
    if (SOAK_MINUTES > 0) {
      try {
        report.soak = await soak(page, cdp);
        // The window IS the measurement. A soak that returns early — because the page, the browser or a
        // click died partway — has measured a shorter run than `parameters.soakMinutes` claims, and an
        // artifact describing a 30-minute soak that lasted four minutes is worse than no artifact.
        // Observed directly: an interrupted run wrote no `soak` block at all and still exited 0, because
        // only `pageErrors` could set the exit code.
        if (!report.soak || report.soak.cycles === 0) {
          throw new Error(`the soak loop completed ${report.soak ? 0 : 'no'} cycles in ${report.soak ? report.soak.minutes : 0} min`);
        }
        if (report.soak.minutes < SOAK_MINUTES - 1) {
          throw new Error(`the soak ran ${report.soak.minutes} min of a requested ${SOAK_MINUTES} min`);
        }
        if (report.soak.actionFailures) {
          throw new Error(`${report.soak.actionFailures} soak action(s) failed: ${String((report.soak.actionFailureSamples || [])[0] || '').slice(0, 120)}`);
        }
      } catch (error) {
        report.soakError = String(error.message).split('\n')[0].slice(0, 300);
      }
    } else {
      report.soak = { skipped: '--soak-minutes 0' };
    }
  } finally {
    report.pageErrors = pageErrors;
    await browser.close();
    server.close();
  }
  const text = JSON.stringify(report, null, 2);
  if (JSON_OUT) await writeFile(JSON_OUT, `${text}\n`, 'utf8');
  console.log(text);
  // A soak error is a failure of the measurement, not a field to read later: the job that runs this must
  // not bind an artifact that describes a soak which did not happen.
  if (pageErrors.length || report.soakError) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; });
