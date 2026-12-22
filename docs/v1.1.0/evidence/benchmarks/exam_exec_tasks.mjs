#!/usr/bin/env node
// DP-17 evidence for the exam-execution flow: the same representative tasks run on each
// prototype, exactly the way prototype_tasks.mjs does it for exam setup and learn_tasks.mjs
// does it for the study session.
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
// Identical goal for every prototype. S1 is the whole loop up to a graded answer; S2 adds the
// continuation, which is where a layout can hide the "next" control behind a scroll.
const TASKS = {
  X1: { desc: 'Start the mock and answer question 1 correctly', goal: { key: 'answered', value: 'correct' } },
  X2: { desc: 'Start the mock, then jump to question 5 from the navigator', goal: { key: 'navigated', value: '5' } }
};
// Every prototype exposes the same controls with the same ids; only the layout differs, which
// is the point of the comparison.
const PLANS = {
  'proto-g-exam-inline.html': {
    X1: [['click', '#start'], ['click', '[data-correct]']],
    X2: [['click', '#start'], ['click', '#palette button:nth-child(5)']]
  },
  'proto-h-exam-rail.html': {
    X1: [['click', '#start'], ['click', '[data-correct]']],
    X2: [['click', '#start'], ['click', '#palette button:nth-child(5)']]
  },
  'proto-i-exam-focus.html': {
    X1: [['click', '#start'], ['click', '[data-correct]']],
    // The navigator lives behind a disclosure here, so this layout costs one more
    // interaction than G and H. That is the measurement, not an accident.
    X2: [['click', '#start'], ['click', '#toggle-nav'], ['click', '#palette button:nth-child(5)']]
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

// Layout measurements taken with the session open, before any answer: how far down the
// viewport the first answer starts, how far the page must scroll before the word's evidence
// is fully on screen, and how tall the page is. These are the three dimensions on which the
// three layouts actually differ — interaction counts and axe results do not separate them.
async function measureLayout(file, vp) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  await page.locator('#start').click();
  await page.evaluate(() => window.scrollTo(0, 0));
  const out = await page.evaluate(() => {
    const vh = window.innerHeight;
    const opt = document.querySelector('[data-correct]');
    const ev = document.querySelector('[data-evidence]');
    const optRect = opt ? opt.getBoundingClientRect() : null;
    const evRect = ev ? ev.getBoundingClientRect() : null;
    return {
      pageHeightPx: document.documentElement.scrollHeight,
      firstOptionTopPx: optRect ? Math.round(optRect.top) : null,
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
  await page.locator('#start').click();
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
  await writeFile(path.join(HERE, 'results', 'exam_exec_tasks.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out.results, null, 2));
} finally {
  await browser.close();
}
