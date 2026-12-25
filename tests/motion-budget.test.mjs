// GM-04 (answer 71): "motion budget per screen recorded; reduced-motion test."
//
// The budget lives in docs/v1.1.0/evidence/motion-budget.json and this test is what
// keeps it true. It re-derives the animation inventory from the built page's <style>
// block and requires an exact match, so a new @keyframes or a new `animation:`
// declaration cannot ship without the record being updated in the same change — which
// is the whole point of a budget: it is a list someone has to add to in public.
//
// It also checks the reduced-motion side. The guarantee the app actually makes is a
// global one: every `@media (prefers-reduced-motion: reduce)` block that targets `*`
// sets `animation-duration: 0s !important`, so nothing moves. The Modern interface
// additionally sets `animation: none !important` on the selectors it animates, which is
// stronger (an animation with a zero duration and `both` fill still applies its final
// frame). Both are recorded; neither is claimed to be a WCAG conformance statement —
// the manual layers are B4's job and no screen reader has been run (DP-24).
//
// The last three tests are the controls. A budget check that cannot fail is a comment,
// so each one feeds deliberately broken CSS through the same function the real page
// goes through and requires it to complain.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const BUDGET = JSON.parse(fs.readFileSync(path.join(ROOT, 'docs/v1.1.0/evidence/motion-budget.json'), 'utf8'));

// --- parsing ----------------------------------------------------------------

function styleCss(html) {
  return [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map(match => match[1]).join('\n');
}

// Splits CSS into rules, keyframes and at-rules by counting braces. Comments are
// stripped first: a `/* ... */ .flashcard` selector would otherwise carry the comment
// into the recorded selector string, and two builds of the same CSS with different
// comment text would then disagree about a budget that has not changed.
function parse(css) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
  const out = [];
  let i = 0;
  while (i < clean.length) {
    const open = clean.indexOf('{', i);
    if (open < 0) break;
    const selector = clean.slice(i, open).replace(/\s+/g, ' ').trim();
    let depth = 1;
    let j = open + 1;
    while (j < clean.length && depth > 0) {
      if (clean[j] === '{') depth += 1;
      else if (clean[j] === '}') depth -= 1;
      j += 1;
    }
    const body = clean.slice(open + 1, j - 1);
    if (selector.startsWith('@keyframes')) out.push({ kind: 'keyframes', selector, body });
    else if (selector.startsWith('@')) out.push({ kind: 'at', selector, body: parse(body) });
    else out.push({ kind: 'rule', selector, body });
    i = j;
  }
  return out;
}

function walk(nodes, prefix, visit) {
  for (const node of nodes) {
    if (node.kind === 'rule') visit(prefix + node.selector, node.body);
    else if (node.kind === 'at' && Array.isArray(node.body)) walk(node.body, `${prefix}${node.selector} `, visit);
  }
}

// Returns { keyframes, declarations, reducedMotion } for a block of CSS.
function inventory(css) {
  const tree = parse(css);
  const keyframes = new Set();
  const declarations = [];
  const reducedMotion = [];
  const collect = nodes => {
    for (const node of nodes) {
      if (node.kind === 'keyframes') keyframes.add(node.selector.replace(/^@keyframes\s+/, '').trim());
      else if (node.kind === 'at') {
        if (Array.isArray(node.body)) collect(node.body);
        if (/prefers-reduced-motion:\s*reduce/.test(node.selector)) {
          const text = flatten(node.body);
          if (/animation-duration:\s*0s\s*!important/.test(text) && /(^|\s|\*)\*(::before|::after)?(\s|,|$)/.test(text)) {
            reducedMotion.push(node.selector);
          }
        }
      }
    }
  };
  collect(tree);
  walk(tree, '', (selector, body) => {
    const match = body.match(/(?<![-\w])animation\s*:\s*([^;]+);/);
    if (!match) return;
    const name = match[1].trim().split(/\s+/)[0];
    if (name === 'none') return; // a neutralisation, not a motion
    declarations.push({ selector: selector.replace(/\s+/g, ' ').trim(), keyframe: name });
  });
  return {
    keyframes: [...keyframes].sort(),
    declarations,
    reducedMotion,
  };
}

function flatten(nodes) {
  if (typeof nodes === 'string') return nodes;
  return nodes.map(node => (node.kind === 'at' ? `${node.selector} ${flatten(node.body)}` : `${node.selector} { ${node.body} }`)).join(' ');
}

// The check itself, written to take any CSS so the controls below can feed it broken
// input. Returns a list of complaints; an empty list means the CSS matches the budget.
function checkMotion(css, budget) {
  const problems = [];
  const found = inventory(css);

  const declared = new Set(budget.keyframes);
  const used = new Set(found.declarations.map(declaration => declaration.keyframe));

  for (const name of found.keyframes) {
    if (!declared.has(name)) problems.push(`@keyframes ${name} is not in the motion budget`);
  }
  for (const name of declared) {
    if (!found.keyframes.includes(name)) problems.push(`the budget records @keyframes ${name}, which the build no longer defines`);
    if (!used.has(name)) problems.push(`the budget records @keyframes ${name}, which nothing animates`);
  }
  for (const name of used) {
    if (!found.keyframes.includes(name)) problems.push(`animation: ${name} has no @keyframes definition`);
  }

  const counts = {};
  for (const declaration of found.declarations) {
    counts[declaration.keyframe] = (counts[declaration.keyframe] || 0) + 1;
  }
  const budgetCounts = budget.declarationCounts;
  const keys = new Set([...Object.keys(counts), ...Object.keys(budgetCounts)]);
  for (const key of keys) {
    if ((counts[key] || 0) !== (budgetCounts[key] || 0)) {
      problems.push(`animation: ${key} runs ${(counts[key] || 0)} time(s) in the build, budget says ${budgetCounts[key] || 0}`);
    }
  }
  if (found.declarations.length !== budget.declarations.length) {
    problems.push(`${found.declarations.length} animated rules in the build, budget records ${budget.declarations.length}`);
  } else {
    const actual = found.declarations.map(d => `${d.keyframe}::${d.selector}`).sort();
    const recorded = budget.declarations.map(d => `${d.keyframe}::${d.selector}`).sort();
    for (let index = 0; index < actual.length; index += 1) {
      if (actual[index] !== recorded[index]) {
        problems.push(`animated rule ${index} differs: build has ${actual[index]}, budget has ${recorded[index]}`);
        break;
      }
    }
  }

  if (found.reducedMotion.length === 0) {
    problems.push('no reduced-motion block neutralises animation-duration on *');
  }
  return problems;
}

// --- the real page ----------------------------------------------------------

test('the built page matches the recorded motion budget exactly', () => {
  assert.deepEqual(checkMotion(styleCss(INDEX), BUDGET), [],
    'index.html and docs/v1.1.0/evidence/motion-budget.json disagree — update the budget in the same change');
});

test('every budget entry is a motion the build actually has', () => {
  const found = inventory(styleCss(INDEX));
  assert.deepEqual(found.keyframes, [...BUDGET.keyframes].sort(),
    'the budget\'s keyframe list must equal the build\'s');
  assert.equal(found.declarations.length, BUDGET.declarations.length);
  // Each budgeted motion names the surface it belongs to, so the record is per screen
  // rather than a bare list of names.
  for (const declaration of BUDGET.declarations) {
    assert.ok(declaration.selector && declaration.keyframe, 'every budgeted rule carries a selector and a keyframe');
    assert.ok(BUDGET.keyframes.includes(declaration.keyframe), `${declaration.selector} budgets an undefined keyframe`);
  }
});

test('the budget covers the whole build, so nothing is animated off the record', () => {
  const found = inventory(styleCss(INDEX));
  const budgeted = new Set(BUDGET.declarations.map(declaration => `${declaration.keyframe}::${declaration.selector}`));
  for (const declaration of found.declarations) {
    assert.ok(budgeted.has(`${declaration.keyframe}::${declaration.selector}`),
      `${declaration.selector} animates ${declaration.keyframe} and is not in the budget`);
  }
  const used = new Set(found.declarations.map(declaration => declaration.keyframe));
  assert.deepEqual([...used].sort(), BUDGET.keyframes.filter(name => used.has(name)).sort(),
    'a keyframe that nothing uses should not be budgeted');
});

test('reduced motion neutralises animation globally, and the Modern interface opts out entirely', () => {
  const found = inventory(styleCss(INDEX));
  assert.ok(found.reducedMotion.length >= 1, 'at least one reduced-motion block must zero animation-duration on *');
  // The stronger, Modern-specific opt-out: `animation: none` rather than a zero
  // duration, so a `both` fill cannot apply a final frame.
  const css = styleCss(INDEX);
  const modern = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{[^]*?animation:\s*none\s*!important/);
  assert.ok(modern, 'the Modern interface must set animation: none under reduced motion');
  assert.match(css, /animation-duration:\s*0s\s*!important/, 'the global neutralisation must zero animation-duration');
});

// --- controls: the check must be able to fail --------------------------------

test('control: a keyframe the budget does not know about is reported', () => {
  const css = `${styleCss(INDEX)}\n@keyframes wiggle { from { transform: rotate(0); } to { transform: rotate(5deg); } }`;
  const problems = checkMotion(css, BUDGET);
  assert.ok(problems.some(problem => problem.includes('@keyframes wiggle')),
    `expected the extra keyframe to be reported, got ${JSON.stringify(problems)}`);
});

test('control: an animation added to a selector the budget does not list is reported', () => {
  const css = `${styleCss(INDEX)}\n.brand-new-thing { animation: card-in var(--dur) var(--ease); }`;
  const problems = checkMotion(css, BUDGET);
  // The expected count is derived from the budget rather than typed: the budget is supposed to
  // change as animations come and go, and a control that hard-codes today's total would fail on
  // the next legitimate change and invite the number to be edited rather than the check kept.
  const expected = (BUDGET.declarationCounts['card-in'] || 0) + 1;
  assert.ok(problems.some(problem => problem.includes('card-in') && problem.includes(`runs ${expected}`)),
    `expected the extra card-in use to be reported, got ${JSON.stringify(problems)}`);
});

test('the two events that used to carry two motions each now carry one', () => {
  // GM-04's rule is one purposeful motion per event. These two pairs were declared exceptions
  // on 2026-12-21 and resolved on 2026-12-23 by removing the second motion from each pair,
  // not by relaxing the rule. This test is what stops them coming back: the budget may not
  // carry an unresolved exception, and neither element may animate at all.
  assert.deepEqual(BUDGET.exceptions, [],
    'an unresolved exception in the budget means "one motion per event" is partial again');
  assert.ok(Array.isArray(BUDGET.resolutions) && BUDGET.resolutions.length === 2,
    'both pairs are recorded as resolutions, with what changed and when');
  const found = inventory(styleCss(INDEX));
  for (const selector of ['.feedback', '.summary-mark']) {
    const ours = found.declarations.filter(declaration => declaration.selector === selector);
    assert.deepEqual(ours, [],
      `${selector} shares its event with another motion, so it must not animate`);
  }
  const grading = found.declarations.filter(declaration => declaration.selector === '.option.wrong');
  assert.equal(grading.length, 1, 'the wrong option keeps its shake — that is the event\'s one motion');
  const badge = found.declarations.filter(declaration => declaration.selector === '.badge--new');
  assert.equal(badge.length, 1, 'a newly earned badge keeps its pop — that is the event\'s one motion');
});

test('control: removing the reduced-motion neutralisation is reported', () => {
  const css = styleCss(INDEX).replace(/@media \(prefers-reduced-motion: reduce\)/g, '@media (prefers-reduced-motion: no-preference)');
  const problems = checkMotion(css, BUDGET);
  assert.ok(problems.some(problem => problem.includes('reduced-motion')),
    `expected the missing neutralisation to be reported, got ${JSON.stringify(problems)}`);
});

test('control: the budget records nothing the build lacks', () => {
  const slim = { ...BUDGET, keyframes: [...BUDGET.keyframes, 'ghost-motion'], declarationCounts: { ...BUDGET.declarationCounts, 'ghost-motion': 1 } };
  const problems = checkMotion(styleCss(INDEX), slim);
  assert.ok(problems.some(problem => problem.includes('ghost-motion')),
    `expected the phantom budget entry to be reported, got ${JSON.stringify(problems)}`);
});
