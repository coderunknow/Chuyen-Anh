#!/usr/bin/env node
// Shared DP-17 benchmark runner for the B2 flow prototypes.
//
// Why this exists: flows 2, 3 and 4 each carried their own copy of this harness
// (learn_tasks.mjs, exam_exec_tasks.mjs, review_tasks.mjs). Five more flows were
// queued and the copies were already drifting - each had to re-decide which
// selectors the layout probe should match. This file is that logic once; a flow
// supplies only its task table, its per-prototype step plans, and which elements
// the layout probe should measure.
//
// The three standalone harnesses are deliberately NOT rewritten: their results are
// already recorded and cited by LEARN_/EXAM_EXEC_/REVIEW_PROTOTYPE_DECISION.md, and
// re-generating them through a new runner would change evidence files that nothing
// is waiting on. New flows use this one.
//
// What the metrics are, and are not:
//   * deterministic structural measurements, n = 1 per prototype/viewport/task;
//   * NOT a user study, NOT a timing benchmark;
//   * the manual keyboard layer is exercised for real with Tab/Enter (real key
//     events through the browser input pipeline) but only over this prototype's
//     own step plan - it is not a WCAG 2.1/2.2 manual conformance pass;
//   * the screen-reader layer is NOT covered and must never be inferred from
//     anything this file reports.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/<flow>_tasks.mjs
import { writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import { createRequire } from 'node:module';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTO = path.resolve(HERE, '..', 'prototypes');
const require = createRequire(import.meta.url);

export const VIEWPORTS = [
  { name: 'mobile-390x844', width: 390, height: 844 },
  { name: 'desktop-1280x800', width: 1280, height: 800 }
];

/**
 * @param {object} cfg
 * @param {string} cfg.flow            short flow name, written into the artifact
 * @param {string} cfg.resultFile      file name under benchmarks/results/
 * @param {object} cfg.tasks           { id: { desc, goal: { key, value } } }
 * @param {object} cfg.plans           { prototype.html: { taskId: [[kind, selector], ...] } }
 * @param {object} cfg.open            { prototype.html: [[kind, selector], ...] } steps that
 *                                     put the prototype in its "working" state, used by both
 *                                     the second axe scan and the layout probe
 * @param {object} [cfg.layout]        { content, evidence } selectors the layout probe measures
 * @param {string} [cfg.note]          extra caveat appended to the artifact's note
 */
export async function runFlow(cfg) {
  let chromium;
  try { ({ chromium } = await import('playwright-core')); }
  catch { console.error('playwright-core not installed'); process.exit(2); }
  const axePath = require.resolve('axe-core');
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}),
    args: ['--no-sandbox']
  });

  const files = Object.keys(cfg.plans);

  async function docBottom(page, locator) {
    return locator.evaluate(el => {
      const r = el.getBoundingClientRect();
      return { visible: r.height > 0 && getComputedStyle(el).visibility !== 'hidden', bottom: r.bottom + window.scrollY };
    }).catch(() => ({ visible: false, bottom: 0 }));
  }

  const goalMet = async (page, taskId) => {
    const { key, value } = cfg.tasks[taskId].goal;
    return (await page.evaluate(k => document.body.dataset[k], key)) === value;
  };

  async function runTask(file, taskId, vp) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(PROTO, file)).href);
    const plan = cfg.plans[file][taskId];
    let interactions = 0, maxTargetBottom = 0, keyPresses = 0, scrolledPx = 0;
    for (const step of plan) {
      const [kind, sel, text] = step;
      const loc = page.locator(sel);
      const d = await docBottom(page, loc);
      if (d.visible) maxTargetBottom = Math.max(maxTargetBottom, d.bottom);
      if (kind === 'click') await loc.click();
      else if (kind === 'check') await loc.check();
      else if (kind === 'type') {
        // Real keystrokes through the input pipeline, one key press counted per character.
        await loc.click();
        await loc.pressSequentially(text, { delay: 0 });
        keyPresses += text.length;
      } else if (kind === 'scrollTo') {
        // A layout that already has the content in the page has no control to press;
        // its cost is the scroll. Measured, not guessed: the distance actually travelled.
        const before = await page.evaluate(() => window.scrollY);
        await loc.scrollIntoViewIfNeeded();
        const after = await page.evaluate(() => window.scrollY);
        scrolledPx += Math.round(Math.abs(after - before));
      }
      interactions++;
    }
    // The stacked layout records a block as reached from an IntersectionObserver, which
    // fires on the next frame rather than inside the click handler. Give the page one
    // second to settle; a goal that never appears is still a failure.
    const { key, value } = cfg.tasks[taskId].goal;
    await page.waitForFunction(
      ([k, v]) => document.body.dataset[k] === v, [key, value], { timeout: 1000 }
    ).catch(() => {});
    const completed = await goalMet(page, taskId);
    const overflow = Math.max(0, Math.round(maxTargetBottom - vp.height));

    // Keyboard-only pass: Tab to each target from the document start, then operate it.
    const kb = await context.newPage();
    await kb.goto(pathToFileURL(path.join(PROTO, file)).href);
    let keyboardOk = true;
    for (const step of plan) {
      const [kind, sel, text] = step;
      const loc = kb.locator(sel);
      // The target must be on screen *before* it is operated: a control the keyboard
      // cannot reach because the layout kept it hidden is the failure this measures.
      if (!(await loc.isVisible().catch(() => false))) { keyboardOk = false; break; }
      // A scroll is a keyboard operation too: a keyboard user issues it with an arrow,
      // PageDown or Home/End rather than with a wheel. Perform it, count one key press,
      // and let the page settle the same way the mouse pass does.
      if (kind === 'scrollTo') {
        await loc.scrollIntoViewIfNeeded();
        keyPresses++;
        continue;
      }
      if (kind === 'type') {
        // A keyboard user tabs to the field and types; the characters are the presses.
        await loc.click();
        await loc.pressSequentially(text, { delay: 0 });
        keyPresses += text.length;
        continue;
      }
      let guard = 0;
      while (guard++ < 150) {
        const isTarget = await loc.evaluate(h => document.activeElement === h).catch(() => false);
        if (isTarget) break;
        await kb.keyboard.press('Tab'); keyPresses++;
      }
      if (guard >= 150) { keyboardOk = false; break; }
      await kb.keyboard.press('Enter'); keyPresses++;
    }
    if (keyboardOk) {
      const { key, value } = cfg.tasks[taskId].goal;
      await kb.waitForFunction(
        ([k, v]) => document.body.dataset[k] === v, [key, value], { timeout: 1000 }
      ).catch(() => {});
      keyboardOk = keyboardOk && (await goalMet(kb, taskId));
    }
    await kb.close();
    await context.close();
    return {
      interactions,
      taskCompleted: completed,
      scrollNeededPx: overflow,
      scrollDistancePx: scrolledPx,
      keyboardKeyPresses: keyPresses,
      keyboardOnlyCompletes: keyboardOk
    };
  }

  async function measureLayout(file, vp) {
    const context = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.join(PROTO, file)).href);
    for (const [kind, sel, text] of (cfg.open[file] || [])) {
      // Open steps must support the same verbs as task plans, or a design whose state
      // depends on typing is silently measured in its un-opened state.
      if (kind === 'click') await page.locator(sel).click();
      else if (kind === 'check') await page.locator(sel).check();
      else if (kind === 'type') { await page.locator(sel).click(); await page.locator(sel).pressSequentially(text, { delay: 0 }); }
    }
    // The probe reads from the top of the page so that evidenceScrollPx means
    // "how far below the first screenful this sits", a figure that is comparable across
    // prototypes rather than dependent on where the last click happened to leave us.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(50);
    const out = await page.evaluate(([contentSel, evidenceSel]) => {
      const vh = window.innerHeight;
      const measure = sel => {
        if (!sel) return null;
        const el = document.querySelector(sel);
        return el ? el.getBoundingClientRect() : null;
      };
      const c = measure(contentSel);
      const e = measure(evidenceSel);
      return {
        pageHeightPx: document.documentElement.scrollHeight,
        contentTopPx: c ? Math.round(c.top) : null,
        evidenceScrollPx: e ? Math.max(0, Math.round(e.bottom - vh)) : null
      };
    }, [cfg.layout?.content ?? null, cfg.layout?.evidence ?? null]);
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
        const res = await axe.run(document, {
          runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag22aa'] },
          resultTypes: ['violations']
        });
        return res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length }));
      });
      return { state: label, violations: r };
    };
    const initial = await scan('initial');
    for (const [kind, sel, text] of (cfg.open[file] || [])) {
      if (kind === 'click') await page.locator(sel).click();
      else if (kind === 'check') await page.locator(sel).check();
      else if (kind === 'type') { await page.locator(sel).click(); await page.locator(sel).pressSequentially(text, { delay: 0 }); }
    }
    const opened = await scan('open');
    await context.close();
    return [initial, opened];
  }

  const out = {
    protocolVersion: 1,
    flow: cfg.flow,
    generatedAt: new Date().toISOString(),
    browser: browser.version(),
    axeCore: require('axe-core/package.json').version,
    note: 'Structural measurements only; n=1 per prototype, viewport and task. Not a user study. '
      + 'Not a timing benchmark. The keyboard pass is real Tab/Enter over this prototype\'s own step '
      + 'plan, not a WCAG manual conformance pass. The screen-reader layer is NOT covered here and '
      + 'must not be inferred from anything in this file.'
      + (cfg.note ? ' ' + cfg.note : ''),
    taskDefinitions: cfg.tasks,
    results: {}
  };
  try {
    for (const file of files) {
      out.results[file] = { axe: await axeScan(file), viewports: {} };
      for (const vp of VIEWPORTS) {
        out.results[file].viewports[vp.name] = { layout: await measureLayout(file, vp) };
        for (const t of Object.keys(cfg.tasks)) {
          out.results[file].viewports[vp.name][t] = await runTask(file, t, vp);
        }
      }
    }
    await writeFile(path.join(HERE, 'results', cfg.resultFile), JSON.stringify(out, null, 2) + '\n');
    console.log(JSON.stringify(out.results, null, 2));
  } finally {
    await browser.close();
  }
}
