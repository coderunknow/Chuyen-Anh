#!/usr/bin/env node
// DP-17 evidence for the exam-review flow: the same representative tasks run on each
// prototype, exactly the way prototype_tasks.mjs does it for exam setup and exam_exec_tasks.mjs
// does it for the attempt itself.
// Planning only. Prototypes are static HTML under docs/v1.1.0/evidence/prototypes/ and do
// not touch production.
//
// Metrics are deterministic structural measurements (n = 1 per prototype/viewport/task).
// They are NOT user-study results and NOT timing measurements, and the manual keyboard and
// screen-reader layers are NOT covered here — those are B4's and stay unperformed (DP-39,
// DP-24) no matter what this file reports.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/learn_tasks.mjs
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(HERE, '..', 'prototypes');
const require = createRequire(import.meta.url);

const VIEWPORTS = [{ name: 'mobile-390x844', width: 390, height: 844 }, { name: 'desktop-1280x800', width: 1280, height: 800 }];
// Identical goals for every prototype. R1 is just getting into the review; R2 is where a
// layout can make the reader travel - a list to expand, a pane to select into, or two more
// presses through a paged sequence; R3 repeats R2 five questions later, which is where a
// per-question cost stops being a detail.
const TASKS = {
  R1: { desc: 'Open the completed attempt in review', goal: { key: 'opened', value: 'true' } },
  R2: { desc: 'Open the review and reach the explanation for question 3', goal: { key: 'explained', value: '3' } },
  // R3 is the same task five questions later. It exists to expose the cost that only grows
  // with the index: a paged layout pays per question, a list or a pane pays once.
  R3: { desc: 'Open the review and reach the explanation for the last question (Q5)', goal: { key: 'explained', value: '5' } }
};
// Every prototype exposes the same controls with the same ids; only the layout differs, which
// is the point of the comparison.
const PLANS = {
  'proto-j-review-list.html': {
    R1: [['click', '#open']],
    R2: [['click', '#open'], ['click', '#q3 > summary']],
    R3: [['click', '#open'], ['click', '#q5 > summary']]
  },
  'proto-k-review-split.html': {
    R1: [['click', '#open']],
    R2: [['click', '#open'], ['click', '#qlist .qbtn:nth-child(3)']],
    R3: [['click', '#open'], ['click', '#qlist .qbtn:nth-child(5)']]
  },
  'proto-l-review-paged.html': {
    R1: [['click', '#open']],
    // One question at a time: reaching Q3 costs two more Next presses, and Q5 costs four.
    R2: [['click', '#open'], ['click', '#next'], ['click', '#next']],
    R3: [['click', '#open'], ['click', '#next'], ['click', '#next'], ['click', '#next'], ['click', '#next']]
  }
};

let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core not installed'); process.exit(2); }
const axePath = require.resolve('axe-core');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}), args: ['--no-sandbox'] });

async function docBottom(page, locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { visible: r.height > 0 && getComputedStyle(el).visibility !== 'hidden', bottom: r.bottom + window.scrollY };
  }).catch(() => ({ visible: false, bottom: 0 }));
}

async function goalMet(page, task) {
  const { key, value } = TASKS[task].goal;
  return (await page.evaluate(k => document.body.dataset[k], key)) === value;
}

async function runTask(file, taskId, vp) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  const plan = PLANS[file][taskId];
  let interactions = 0, maxTargetBottom = 0, keyPresses = 0;
  for (const [kind, sel] of plan) {
    const loc = page.locator(sel);
    const d = await docBottom(page, loc);
    if (d.visible) maxTargetBottom = Math.max(maxTargetBottom, d.bottom);
    if (kind === 'click') await loc.click();
    else if (kind === 'check') await loc.check();
    interactions++;
  }
  const started = await page.evaluate(() => document.body.dataset.started);
  const completed = await goalMet(page, taskId);
  const overflow = Math.max(0, Math.round(maxTargetBottom - vp.height));

  // Keyboard-only pass: Tab to each target from the document start, then operate it.
  const kb = await context.newPage();
  await kb.goto(pathToFileURL(path.join(PROTO, file)).href);
  let keyboardOk = true;
  for (const [kind, sel] of plan) {
    const loc = kb.locator(sel);
    // The target must be on screen *before* it is operated: a control the keyboard cannot
    // reach because the layout kept it hidden is the failure this measures. (Checking the
    // target after operating it would fail every step that intentionally hides its own
    // control — which is what the first version of this loop did, and every prototype
    // reported keyboardOnlyCompletes: false for that reason alone.)
    if (!(await loc.isVisible().catch(() => false))) { keyboardOk = false; break; }
    let guard = 0;
    while (guard++ < 150) {
      const isTarget = await loc.evaluate(h => document.activeElement === h).catch(() => false);
      if (isTarget) break;
      await kb.keyboard.press('Tab'); keyPresses++;
    }
    if (guard >= 150) { keyboardOk = false; break; }
    await kb.keyboard.press('Enter'); keyPresses++;
  }
  keyboardOk = keyboardOk && (await goalMet(kb, taskId));
  await kb.close();
  await context.close();
  return {
    interactions,
    startedAfterMouse: started === 'true',
    taskCompleted: completed,
    scrollNeededPx: overflow,
    keyboardKeyPresses: keyPresses,
    keyboardOnlyCompletes: keyboardOk
  };
}

// Layout measurements taken with the review open: how far down the viewport the first piece
// of review content starts, how far the page must scroll before an explanation block is fully
// on screen, and how tall the page is.
async function measureLayout(file, vp) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  await page.locator('#open').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const out = await page.evaluate(() => {
    const vh = window.innerHeight;
    // The three layouts put their first review affordance in different places, so the
    // selector matches any of them rather than a single shared id the prototypes do not have.
    const opt = document.querySelector('#review summary, #qlist .qbtn, #prompt');
    const ev = document.querySelector('.src');
    const optRect = opt ? opt.getBoundingClientRect() : null;
    const evRect = ev ? ev.getBoundingClientRect() : null;
    return {
      pageHeightPx: document.documentElement.scrollHeight,
      firstReviewTopPx: optRect ? Math.round(optRect.top) : null,
      evidenceScrollPx: evRect ? Math.max(0, Math.round(evRect.bottom - vh)) : null
    };
  });
  await context.close();
  return out;
}

async function axeScan(file) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  const scan = async label => {
    await page.addScriptTag({ path: axePath });
    const r = await page.evaluate(async () => {
      const res = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] }, resultTypes: ['violations'] });
      return res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
    });
    return { state: label, violations: r };
  };
  const initial = await scan('picker');
  await page.locator('#open').click();
  const inSession = await scan('session');
  await context.close();
  return [initial, inSession];
}

const out = {
  protocolVersion: 1,
  generatedAt: new Date().toISOString(),
  browser: browser.version(),
  axeCore: require('axe-core/package.json').version,
  note: 'Structural measurements only; n=1 per prototype, viewport and task. Not a user study. Not a timing benchmark. Manual keyboard and screen-reader checks are NOT covered here.',
  taskDefinitions: TASKS,
  results: {}
};
try {
  for (const file of Object.keys(PLANS)) {
    out.results[file] = { axe: await axeScan(file), viewports: {} };
    for (const vp of VIEWPORTS) {
      out.results[file].viewports[vp.name] = { layout: await measureLayout(file, vp) };
      for (const t of Object.keys(TASKS)) out.results[file].viewports[vp.name][t] = await runTask(file, t, vp);
    }
  }
  await writeFile(path.join(HERE, 'results', 'review_tasks.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out.results, null, 2));
} finally {
  await browser.close();
}
