// Bound artifacts and the prose that cites them must agree, and each artifact must agree with itself.
//
// WHY THIS FILE EXISTS. Twice in this branch a claim outlived the number behind it. The changelog quoted
// search recall as `0.1398 → 0.9928` after the artifact had been re-measured at `0.1114 → 0.9972` — the
// bench had grown from 279 to 359 queries and the prose had not been told. And the PR text reported a
// "+3.0% keystroke shift, distinguishable from noise" from an artifact whose own flag was produced by a
// three-round spread estimate this harness has since been shown to be unable to make (AGENTS_LOG items 31,
// 32). The manifest binds artifacts to a *build*; nothing bound the *sentences* to the artifacts, so a
// regenerated JSON with stale prose passes every gate in the repository.
//
// Two kinds of check, both cheap and both pure-filesystem:
//   * **prose vs artifact** — the numbers the changelog quotes for a measured claim must be the numbers the
//     bound artifact reports today;
//   * **artifact vs itself** — derived fields must be derived, ceilings must be applied only to the gated
//     shapes, and a verdict must be a function of the rows rather than a hand-written word.
//
// A gate that reads its own inputs cannot be updated out of sync with them, which is the point.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const readJson = relative => JSON.parse(readFileSync(join(ROOT, relative), 'utf8'));
const changelog = readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8');

/**
 * Every `X → Y` recall pair quoted in prose, so the changelog can be compared against the artifact.
 * Only pairs whose surrounding line mentions recall are collected, so unrelated `0.4 → 0.9` numbers in
 * other contexts are not swept into a claim they never made.
 */
export function quotedRecallPairs(text) {
  const pairs = [];
  for (const line of text.split('\n')) {
    if (!/recall/i.test(line)) continue;
    for (const match of line.matchAll(/(\d\.\d{3,4})\s*(?:→|->)\s*(\d\.\d{3,4})/g)) {
      pairs.push([Number(match[1]), Number(match[2])]);
    }
  }
  return pairs;
}

/**
 * The part of the changelog that describes the build currently bound: the top bullets plus the newest
 * round section. Older sections legitimately quote numbers from the artifacts of their own round, and a
 * gate that scanned them would demand that history be rewritten every time a bench grew.
 */
export function currentChangelogSection(text, sections = 2) {
  let cut = text.length;
  let seen = 0;
  for (const match of text.matchAll(/^## /gm)) {
    seen += 1;
    if (seen === sections) { cut = match.index; break; }
  }
  return text.slice(0, cut);
}

/** Derived-field and ceiling rules inside one recall A/B artifact. */
export function recallInconsistencies(report) {
  const problems = [];
  const gated = report.thresholds?.gatedKinds ?? [];
  const ceiling = report.thresholds?.maxSlowdownRatio;
  for (const kind of gated) {
    const ratio = report.latencyMsPerQuery?.byKind?.[kind]?.ratio;
    if (typeof ratio === 'number' && typeof ceiling === 'number' && ratio > ceiling) {
      problems.push(`gated shape ${kind} slows ${ratio}x beyond the ${ceiling}x ceiling`);
    }
  }
  if ((report.recall?.lostHitsAgainstOldRule ?? 0) !== 0) {
    problems.push(`the new rule lost ${report.recall.lostHitsAgainstOldRule} hits the old rule found`);
  }
  if (report.verdict === 'PASS' && (report.failures ?? []).length) {
    problems.push(`verdict PASS with ${report.failures.length} recorded failure(s)`);
  }
  if (report.verdict !== 'PASS' && !(report.failures ?? []).length && !problems.length) {
    problems.push(`verdict ${report.verdict} with no recorded failure to explain it`);
  }
  return problems;
}

/** A shift flag must be a function of the numbers printed beside it, never a hand-written word. */
export function renderLatencyInconsistencies(report) {
  const problems = [];
  for (const [name, series] of Object.entries(report.interactions ?? {})) {
    if (series.insufficientRounds) {
      if ('distinguishableFromNoise' in series) problems.push(`${name}: refuses the shift but still asserts a verdict`);
      continue;
    }
    const floor = report.noiseFloorPct;
    const noise = series.noisePct;
    const shift = Math.abs(series.medianShiftPct ?? 0);
    if (typeof floor === 'number' && typeof noise === 'number' && noise < Math.max(floor, series.measuredNoisePct ?? 0)) {
      problems.push(`${name}: noisePct ${noise} is below its own floor ${floor} / measured ${series.measuredNoisePct}`);
    }
    if (typeof noise === 'number' && series.distinguishableFromNoise !== (shift > noise)) {
      problems.push(`${name}: |shift| ${shift}% against noise ${noise}% but flag says ${series.distinguishableFromNoise}`);
    }
  }
  const counted = Object.values(report.interactions ?? {}).filter(s => s.distinguishableFromNoise === true).length;
  const stated = Number(String(report.reading ?? '').match(/^(\d+)/)?.[1] ?? counted);
  if (counted !== stated && !String(report.reading ?? '').startsWith('no series')) {
    problems.push(`reading says ${stated} separated series, the rows contain ${counted}`);
  }
  return problems;
}

/** The a11y gate's recorded margins must equal the values they were computed from. */
export function a11yMarginInconsistencies(report) {
  const problems = [];
  for (const entry of report.reflow ?? []) {
    if (typeof entry.rawMinHeight !== 'number' || typeof entry.marginAboveBar !== 'number') continue;
    const derived = Number((entry.rawMinHeight - 24).toFixed(2));
    if (derived !== entry.marginAboveBar) problems.push(`${entry.view}: marginAboveBar ${entry.marginAboveBar} != ${derived}`);
    if (entry.marginAboveBar < 0) problems.push(`${entry.view}: recorded a negative margin yet the gate passed`);
  }
  for (const key of ['overlays', 'overlaysGloss']) {
    for (const row of report[key] ?? []) {
      if (typeof row.ratio === 'number' && typeof row.ratioReported === 'number'
        && Math.abs(row.ratio - row.ratioReported) > 0.005) {
        problems.push(`${key}: compared ratio ${row.ratio} is not the reported ${row.ratioReported}`);
      }
      if (typeof row.ratio === 'number' && row.ratio < 4.5) problems.push(`${key}: ${row.ratio}:1 below the 4.5:1 bar`);
    }
  }
  return problems;
}

/**
 * Suite sizes quoted in prose must equal the sizes the generated checklist row declares.
 *
 * The changelog writes things like ```tests/search-recall.test.mjs` (8)`` by hand, while the checklist's Node
 * row is regenerated from `node --test` runs of the same files. The row is authoritative and machine-kept, so
 * a prose number that disagrees is a sentence describing a suite that no longer exists in that shape — the
 * same drift as a stale recall figure, one level up.
 */
export function quotedSuiteSizes(text) {
  const sizes = new Map();
  for (const match of text.matchAll(/`tests\/([\w.-]+\.test\.(?:js|mjs|cjs))`\s*\(\*\*(\d+)\*\*\)/g)) {
    sizes.set(match[1], Number(match[2]));
  }
  for (const match of text.matchAll(/`tests\/([\w.-]+\.test\.(?:js|mjs|cjs))`\s*\((\d+)\)/g)) {
    if (!sizes.has(match[1])) sizes.set(match[1], Number(match[2]));
  }
  return sizes;
}

/** `name → declared count` from the generated checklist row's parts. */
export function declaredSuiteSizes(checklistRow) {
  const sizes = new Map();
  for (const match of checklistRow.matchAll(/`([\w.-]+\.test\.(?:js|mjs|cjs))` \(`([\d,]+)`\)/g)) {
    sizes.set(match[1], Number(match[2].replace(/,/g, '')));
  }
  return sizes;
}

export function sizeDisagreements(quoted, declared) {
  const problems = [];
  for (const [name, size] of quoted) {
    const actual = declared.get(name);
    if (actual === undefined) continue;  // a prose mention of a file the row does not carry is another gate's problem
    if (actual !== size) problems.push(`${name}: prose says ${size}, the generated row declares ${actual}`);
  }
  return problems;
}

test('the changelog quotes today’s measured recall, not a previous run’s', () => {
  const report = readJson('docs/perf/SEARCH_RECALL_AB_2026-12-16.json');
  const scope = currentChangelogSection(changelog);
  const quoted = quotedRecallPairs(scope);
  assert.ok(quoted.length >= 1, 'the changelog cites recall numbers at all');
  assert.ok(scope.length < changelog.length, 'the section scope actually cut the file; an unscoped scan is a different claim');
  const current = [report.recall.old, report.recall.new];
  const stale = quoted.filter(pair => !pair.every((value, index) => Math.abs(value - current[index]) < 5e-5));
  // A quoted pair must be the artifact's pair. This is the exact mistake this round made by hand: the bench
  // grew from 279 to 359 queries, the artifact changed under the sentence, and no gate noticed.
  assert.deepEqual([], stale, `changelog cites ${JSON.stringify(stale)} but the bound artifact reports ${JSON.stringify(current)}`);
});

test('a stale prose number is caught by the same comparison', () => {
  const doctored = '- recall **0.1398 → 0.9928** over 279 queries\n';
  const report = readJson('docs/perf/SEARCH_RECALL_AB_2026-12-16.json');
  const quoted = quotedRecallPairs(doctored);
  const current = [report.recall.old, report.recall.new];
  assert.deepEqual([[0.1398, 0.9928]], quoted, 'the fixture is recognised as a recall pair');
  assert.equal(1, quoted.filter(pair => !pair.every((value, index) => Math.abs(value - current[index]) < 5e-5)).length,
    'a number from an older run must show up as stale');
});

test('the recall artifact is internally consistent', () => {
  const report = readJson('docs/perf/SEARCH_RECALL_AB_2026-12-16.json');
  assert.deepEqual([], recallInconsistencies(report));
  assert.ok(report.thresholds.gatedKinds.length >= 2, 'the gated shapes are declared, not implied');
  assert.ok(!report.thresholds.gatedKinds.includes('typo-delete'),
    'the fallback shape is not gated, so the mixed overall ratio is not a violation');
});

test('a gated slowdown beyond the ceiling is caught', () => {
  const report = readJson('docs/perf/SEARCH_RECALL_AB_2026-12-16.json');
  report.latencyMsPerQuery.byKind[report.thresholds.gatedKinds[0]].ratio = report.thresholds.maxSlowdownRatio + 0.2;
  assert.match(recallInconsistencies(report).join('\n'), /beyond the .* ceiling/);
});

test('a PASS verdict with recorded failures is caught', () => {
  const report = readJson('docs/perf/SEARCH_RECALL_AB_2026-12-16.json');
  report.failures = ['shape reordered exceeded the ceiling'];
  assert.match(recallInconsistencies(report).join('\n'), /verdict PASS with 1 recorded failure/);
});

test('the render-latency artifact’s flags are functions of its own numbers', () => {
  const report = readJson('docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json');
  assert.deepEqual([], renderLatencyInconsistencies(report));
  assert.equal(typeof report.noiseFloorPct, 'number', 'the floor is recorded in the artifact, not only in the script');
});

test('a hand-written distinguishable flag is caught', () => {
  const report = readJson('docs/perf/PERF_AB_RENDER_LATENCY_2026-12-11.json');
  const name = Object.keys(report.interactions)[0];
  report.interactions[name].distinguishableFromNoise = true;
  report.interactions[name].medianShiftPct = 0.1;
  report.interactions[name].noisePct = report.noiseFloorPct;
  assert.match(renderLatencyInconsistencies(report).join('\n'), /but flag says true/);
});

test('the a11y artifact’s recorded margins equal the values they claim to derive from', () => {
  const report = readJson('docs/phase-a/evidence/a11y-wcag22-chromium.json');
  assert.deepEqual([], a11yMarginInconsistencies(report));
  const speaker = (report.reflow ?? []).find(entry => typeof entry.marginAboveBar === 'number');
  assert.ok(speaker, 'the touch-target margin is recorded, which is the whole point of the raw comparison');
});

test('suite sizes quoted in the changelog match the generated checklist row', () => {
  const checklist = readFileSync(join(ROOT, 'audit/v100/FINAL_READINESS_CHECKLIST.md'), 'utf8');
  const nodeRow = checklist.split('\n').find((line) => line.includes('Node test suites')) ?? '';
  const declared = declaredSuiteSizes(nodeRow);
  assert.ok(declared.size >= 70, `the generated row should name nearly every suite; parsed ${declared.size}`);
  // Scoped to the section under review on purpose. Older entries recorded the size of a suite *as added*, and
  // rewriting them would turn a changelog into a mirror; a live claim has to match a run, a historical one has
  // to have matched once. Widening this scan silently would rewrite history rather than measure it.
  const scope = currentChangelogSection(changelog);
  const quoted = quotedSuiteSizes(scope);
  assert.ok(quoted.size >= 3, `expected the current section to cite suite sizes, found ${quoted.size}`);
  assert.deepEqual([], sizeDisagreements(quoted, declared));
});

test('a suite size that drifted out of the prose is caught', () => {
  const declared = declaredSuiteSizes('`a.test.mjs` (`9`), `b.test.mjs` (`14`)');
  const quoted = quotedSuiteSizes('`tests/a.test.mjs` (8) and `tests/b.test.mjs` (**14**)');
  assert.deepEqual(['a.test.mjs: prose says 8, the generated row declares 9'],
                   sizeDisagreements(quoted, declared));
});
