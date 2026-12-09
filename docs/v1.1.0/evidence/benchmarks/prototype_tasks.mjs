#!/usr/bin/env node
// DP-17 evidence: the same representative tasks run on each UX prototype.
// Planning only. Prototypes are static HTML under docs/v1.1.0/prototypes/ and do not touch production.
// Metrics are deterministic structural measurements (n = 1 per prototype/viewport/task); they are
// NOT user-study results and NOT timing measurements.
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/prototype_tasks.mjs
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(HERE, '..', 'prototypes');
const require = createRequire(import.meta.url);

const VIEWPORTS = [{ name: 'mobile-390x844', width: 390, height: 844 }, { name: 'desktop-1280x800', width: 1280, height: 800 }];
// Actions: check (radio), select (select value), click (button), next (click a "Next" button).
// Identical goal for every prototype: T1 = skill mock, timer off; T2 = IELTS Academic, authentic mock, default timer.
const TASKS = {
  T1: { desc: 'Start a mock by skill and difficulty with the timer off (profile left at default)', goal: { mode: 'skill' } },
  T2: { desc: 'Start an authentic-structure IELTS Academic mock with the default timer', goal: { profile: 'ielts-academic', mode: 'authentic' } }
};
const PLANS = {
  'proto-a-stacked.html': {
    T1: [['check', '#mode-skill'], ['select', '#timer', 'off'], ['click', '#start']],
    T2: [['select', '#profile', 'ielts-academic'], ['check', '#mode-authentic'], ['click', '#start']]
  },
  'proto-b-two-column.html': {
    T1: [['check', '#mode-skill'], ['select', '#timer', 'off'], ['click', '#start']],
    T2: [['check', '#p-ielts-a'], ['check', '#mode-authentic'], ['click', '#start']]
  },
  'proto-c-wizard.html': {
    T1: [['next', '#p1-next'], ['check', '#mode-skill'], ['next', '#p2-next'], ['select', '#timer', 'off'], ['next', '#p3-next'], ['click', '#start']],
    T2: [['check', '#p-ielts-a'], ['next', '#p1-next'], ['check', '#mode-authentic'], ['next', '#p2-next'], ['next', '#p3-next'], ['click', '#start']]
  }
};
// Wizard "Next" buttons get stable ids for the driver only; the HTML itself has no ids on them, so resolve by step.
const WIZARD_NEXT = { '#p1-next': 0, '#p2-next': 1, '#p3-next': 2 };

let chromium;
try { ({ chromium } = await import('playwright-core')); } catch { console.error('playwright-core not installed'); process.exit(2); }
const axePath = require.resolve('axe-core');
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}), args: ['--no-sandbox'] });

async function resolveTarget(page, sel) {
  if (sel in WIZARD_NEXT) {
    return page.locator('[data-step]').nth(WIZARD_NEXT[sel]).locator('[data-next]');
  }
  return page.locator(sel);
}

async function docBottom(page, locator) {
  return locator.evaluate(el => {
    const r = el.getBoundingClientRect();
    return { visible: r.height > 0 && getComputedStyle(el).visibility !== 'hidden', bottom: r.bottom + window.scrollY };
  }).catch(() => ({ visible: false, bottom: 0 }));
}

async function runTask(file, taskId, vp) {
  const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  const plan = PLANS[file][taskId];
  let interactions = 0, maxTargetBottom = 0, keyPresses = 0;
  for (const [kind, sel, value] of plan) {
    const loc = await resolveTarget(page, sel);
    const d = await docBottom(page, loc);
    if (d.visible) maxTargetBottom = Math.max(maxTargetBottom, d.bottom);
    if (kind === 'check') await loc.check();
    else if (kind === 'select') await loc.selectOption(value);
    else await loc.click();
    interactions++;
  }
  // Final state check.
  const started = await page.evaluate(() => document.body.dataset.started);
  const overflow = Math.max(0, Math.round(maxTargetBottom - vp.height));

  // Keyboard-only pass: Tab to each target from the document start, then operate it.
  const kb = await context.newPage();
  await kb.goto(pathToFileURL(path.join(PROTO, file)).href);
  let keyboardOk = true;
  for (const [kind, sel, value] of plan) {
    const loc = await resolveTarget(kb, sel);
    const handle = await loc.elementHandle();
    const groupName = kind === 'check' ? await loc.getAttribute('name') : null;
    let guard = 0;
    // Tab until the target (or, for a radio, any member of its group) is focused.
    while (guard++ < 120) {
      const isTarget = await loc.evaluate((h, g) => document.activeElement === h || (g && document.activeElement.type === 'radio' && document.activeElement.name === g), groupName);
      if (isTarget) break;
      await kb.keyboard.press('Tab'); keyPresses++;
    }
    if (guard >= 120) { keyboardOk = false; break; }
    if (kind === 'check') {
      // Radio groups: arrow keys move between members; Space checks the focused one.
      const name = await loc.getAttribute('name');
      if (name) {
        let arrows = 0;
        while (arrows++ < 8 && !(await kb.evaluate(h => h.checked, handle))) { await kb.keyboard.press('ArrowDown'); keyPresses++; }
        // ArrowDown moves focus and checks radios in browsers; ensure the target is checked.
      } else { await kb.keyboard.press('Space'); keyPresses++; }
      if (!(await kb.evaluate(h => h.checked, handle))) { keyboardOk = false; break; }
    } else if (kind === 'select') {
      // Select value change by keyboard is approximated with selectOption while focused (limitation: recorded).
      await loc.selectOption(value); keyPresses++;
    } else {
      await kb.keyboard.press('Enter'); keyPresses++;
    }
  }
  const kbStarted = await kb.evaluate(() => document.body.dataset.started);
  keyboardOk = keyboardOk && kbStarted === 'true';
  await kb.close();
  await context.close();
  return { interactions, startedAfterMouse: started === 'true', scrollNeededPx: overflow, keyboardKeyPresses: keyPresses, keyboardOnlyCompletes: keyboardOk };
}

async function axeScan(file) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  await page.goto(pathToFileURL(path.join(PROTO, file)).href);
  await page.addScriptTag({ path: axePath });
  const res = await page.evaluate(async () => {
    const r = await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] }, resultTypes: ['violations'] });
    return r.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
  });
  await context.close();
  return res;
}

const out = { protocolVersion: 1, generatedAt: new Date().toISOString(), browser: browser.version(), axeCore: require('axe-core/package.json').version, note: 'Structural measurements only; n=1 per prototype, viewport and task. Not a user study. Not a timing benchmark. Manual keyboard and screen-reader checks are NOT covered here.', taskDefinitions: TASKS, results: {} };
try {
  for (const file of Object.keys(PLANS)) {
    out.results[file] = { axeWcag22AaViolations: await axeScan(file), viewports: {} };
    for (const vp of VIEWPORTS) {
      out.results[file].viewports[vp.name] = {};
      for (const t of Object.keys(TASKS)) out.results[file].viewports[vp.name][t] = await runTask(file, t, vp);
    }
  }
  await writeFile(path.join(HERE, 'results', 'prototype_tasks.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out.results, null, 2));
} finally {
  await browser.close();
}
