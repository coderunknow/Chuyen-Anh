/**
 * F0 / SY-01: the per-data-class conflict rules have to survive the two-device
 * offline scenario each one exists for, and universal last-write-wins has to fail it.
 *
 * The second half matters as much as the first. A rule that "passes" because the
 * scenario is too weak to lose anything proves nothing, so every scenario here is
 * paired with the control that DP-23 was written to reject (answer 52: overwrite by
 * latest timestamp is not acceptable as a universal strategy) and the control is
 * required to lose.
 *
 * These tests also pin the prototype's scope: it is a harness, not a sync engine.
 * Nothing in `src/` or in the shipped `index.html` may reference it.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

import {
  buildVerdict,
  mergeReviewEvents,
  mergeExamAttempts,
  mergeFavourites,
  deriveSchedulerState,
  mergePreferences,
  syncProjection,
  mergeUniversalLWW,
  runScenarios,
  runProperties,
  compareClock,
} from '../scripts/sync_conflict_prototype.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACT = path.join(ROOT, 'docs/v1.1.0/evidence/f0-conflict-prototype.json');
const clock = (counter, ts, deviceId) => ({ counter, ts, deviceId });

test('F0 verdict: no DP-23 rule loses data, and every scenario discriminates', () => {
  const verdict = buildVerdict();
  assert.equal(verdict.summary.lossesUnderDp23Rule, 0,
    JSON.stringify(verdict.scenarios.filter((s) => s.dp23.lost), null, 2));
  assert.equal(verdict.summary.propertyFailures, 0);
  assert.equal(verdict.summary.inconclusive, 0,
    'a scenario universal LWW also survives is not evidence; it must be reported, not counted as a pass');
  assert.ok(verdict.summary.lossesUnderUniversalLwwControl >= 5,
    `the control must lose in most scenarios, found ${verdict.summary.lossesUnderUniversalLwwControl}`);
  assert.ok(verdict.summary.universalLwwIsNotFitAsARule);
  assert.ok(['CONFIRMED', 'CONFIRMED WITH GAPS'].includes(verdict.verdict),
    `verdict was ${verdict.verdict}`);
});

test('F0 verdict: every class in DP-23 is covered and none needs a revision', () => {
  const verdict = buildVerdict();
  const byClass = Object.fromEntries(verdict.ruleTable.map((row) => [row.dataClass, row]));
  for (const dataClass of [
    'review/learning events',
    'exam attempts and results',
    'favourites and flags',
    'scheduler state',
    'preferences and settings',
    'unclassified',
  ]) {
    assert.ok(byClass[dataClass], `missing rule-table row for ${dataClass}`);
    assert.equal(byClass[dataClass].verdict, 'confirmed',
      `${dataClass}: ${byClass[dataClass].verdict}`);
    assert.ok(byClass[dataClass].scenarios.length >= 1);
  }
  assert.equal(verdict.summary.classesRequiringRevision, 0);
});

test('F0: merge is commutative, associative, idempotent and keeps the earliest event', () => {
  for (const property of runProperties()) {
    assert.ok(property.holds, `${property.id}: ${property.detail}`);
  }
});

test('F0: the committed artifact matches a fresh run byte for byte', () => {
  assert.ok(existsSync(ARTIFACT), 'run: node scripts/sync_conflict_prototype.mjs --write <path>');
  const result = spawnSync(process.execPath,
    [path.join(ROOT, 'scripts/sync_conflict_prototype.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), readFileSync(ARTIFACT, 'utf8').trim(),
    'the committed verdict is stale; re-run --write');
});

test('F0: the artifact records its own limits rather than implying a real sync', () => {
  const verdict = JSON.parse(readFileSync(ARTIFACT, 'utf8'));
  assert.match(verdict.scope, /test harness only/);
  assert.ok(verdict.limitations.some((line) => line.includes('DP-24')),
    'the harness must say it runs on synthetic histories, not learner data');
  assert.ok(verdict.limitations.some((line) => line.includes('no server is contacted')));
  assert.match(verdict.protocol.rules, /DP-23/);
});

test('F0 scope: the prototype is never referenced by application code', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
        continue;
      }
      if (!/\.(js|mjs|cjs|html)$/.test(entry.name)) continue;
      if (full.endsWith(path.join('scripts', 'sync_conflict_prototype.mjs'))) continue;
      if (readFileSync(full, 'utf8').includes('sync_conflict_prototype')) {
        offenders.push(path.relative(ROOT, full));
      }
    }
  };
  walk(path.join(ROOT, 'src'));
  if (readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('sync_conflict_prototype')) {
    offenders.push('index.html');
  }
  assert.deepEqual([], offenders,
    'F0 is a test harness; these shipped files pull it into the app');
});

// ---------------------------------------------------------------- class rules

test('review events: the union keeps events from both devices; whole-state LWW drops one', () => {
  const a = [
    { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(1, 10, 'A') },
    { id: 'ev-2', cardId: 'w2', correct: false, clock: clock(2, 11, 'A') },
  ];
  const b = [{ id: 'ev-3', cardId: 'w3', correct: true, clock: clock(3, 12, 'B') }];

  const merged = mergeReviewEvents(a, b);
  assert.equal(merged.length, 3, 'append-only union must keep every device\'s events');
  assert.deepEqual(mergeReviewEvents(b, a), merged, 'merge order must not matter');

  const duplicated = mergeReviewEvents(a, [{ ...a[0] }]);
  assert.equal(duplicated.length, 2, 'a re-uploaded event must collapse by ID');

  const lww = mergeUniversalLWW(
    { clock: clock(3, 12, 'B'), payload: b },
    { clock: clock(1, 10, 'A'), payload: a },
  );
  assert.equal(lww.length, 1, 'control: whole-state LWW keeps only the later device');
  assert.notDeepEqual(merged, lww, 'the rule and the control must not agree');
});

test('exam attempts: a differing payload for a submitted ID is reported, never written', () => {
  const original = { id: 'att-1', score: 24, total: 40, clock: clock(5, 200, 'A') };
  const tampered = { id: 'att-1', score: 40, total: 40, clock: clock(9, 400, 'B') };

  const result = mergeExamAttempts([original], [tampered]);
  assert.equal(result.conflicts.length, 1, 'a differing write must be surfaced');
  assert.equal(result.attempts.length, 1);
  assert.equal(result.attempts[0].score, 24, 'the submitted record must survive');
  assert.equal(result.conflicts[0].rejected.score, 40);

  const idempotent = mergeExamAttempts([original], [{ ...original }]);
  assert.equal(idempotent.conflicts.length, 0, 'an identical duplicate is not a conflict');
  assert.equal(idempotent.attempts.length, 1);

  const correction = { id: 'att-2', corrects: 'att-1', score: 25, total: 40, clock: clock(9, 401, 'B') };
  const withCorrection = mergeExamAttempts([original], [correction]);
  assert.equal(withCorrection.conflicts.length, 0);
  assert.equal(withCorrection.attempts.length, 2, 'a correction is a new record');
  assert.equal(withCorrection.attempts.find((x) => x.id === 'att-2').corrects, 'att-1');
});

test('favourites: a concurrent add survives; a remove that saw the add still removes', () => {
  const add = { id: 'op-a1', item: 'w7', op: 'add', observed: [], clock: clock(6, 300, 'A') };
  const concurrentRemove = { id: 'op-b1', item: 'w7', op: 'remove', observed: [], clock: clock(7, 301, 'B') };
  const observedRemove = { id: 'op-b2', item: 'w7', op: 'remove', observed: ['op-a1'], clock: clock(8, 302, 'B') };

  const raced = mergeFavourites([add], [concurrentRemove]).find((x) => x.item === 'w7');
  assert.equal(raced.present, true, 'concurrent add must win: DP-23 leaves that choice to F0');
  assert.match(raced.reason, /concurrent add and remove/);

  const sequential = mergeFavourites([add], [observedRemove]).find((x) => x.item === 'w7');
  assert.equal(sequential.present, false, 'a later removal that saw the add is a real removal');

  const tombstonesOnly = mergeFavourites([], [concurrentRemove]).find((x) => x.item === 'w7');
  assert.equal(tombstonesOnly.present, false, 'a tombstone with no add keeps the item absent');

  // Control: B's stale snapshot overwrites A's add entirely.
  const lww = mergeUniversalLWW(
    { clock: clock(7, 301, 'B'), payload: [] },
    { clock: clock(6, 300, 'A'), payload: [{ item: 'w7', present: true }] },
  );
  assert.deepEqual(lww, [], 'control: whole-state LWW drops the add');
});

test('scheduler state: derived by replay, so both devices converge on the same state', () => {
  const base = [
    { id: 'ev-1', cardId: 'w1', correct: true, clock: clock(1, 10, 'A') },
    { id: 'ev-2', cardId: 'w1', correct: false, clock: clock(2, 11, 'A') },
  ];
  const offA = { id: 'ev-3', cardId: 'w1', correct: true, clock: clock(5, 50, 'A') };
  const offB = { id: 'ev-4', cardId: 'w1', correct: true, clock: clock(6, 51, 'B') };

  const fromA = deriveSchedulerState([...base, offA]);
  const fromB = deriveSchedulerState([...base, offB]);
  const merged = deriveSchedulerState([...base, offA, offB]);
  const reversed = deriveSchedulerState([...base, offB, offA]);

  assert.deepEqual(merged, reversed, 'replay order must not change the derived state');
  assert.equal(merged[0].reviews, 4, 'every review event must be replayed');
  assert.notDeepEqual(merged, fromA, 'device A alone has not seen device B\'s review');
  assert.notDeepEqual(merged, fromB);

  const lww = mergeUniversalLWW(
    { clock: clock(6, 51, 'B'), payload: fromB },
    { clock: clock(5, 50, 'A'), payload: fromA },
  );
  assert.equal(lww[0].reviews, 3, 'control: picking one device loses a review');
  assert.notDeepEqual(lww, merged);
});

test('preferences: per-field LWW keeps both devices\' choices; whole-object LWW reverts one', () => {
  const a = {
    values: { theme: 'dark', language: 'vi', cefr: 'B2' },
    clocks: { theme: clock(3, 100, 'A'), language: clock(1, 90, 'A'), cefr: clock(1, 90, 'A') },
  };
  const b = {
    values: { theme: 'light', language: 'en', cefr: 'B2' },
    clocks: { theme: clock(1, 90, 'B'), language: clock(4, 101, 'B'), cefr: clock(1, 90, 'B') },
  };

  const merged = mergePreferences(a, b);
  assert.equal(merged.values.theme, 'dark', 'A\'s later theme choice survives');
  assert.equal(merged.values.language, 'en', 'B\'s later language choice survives');
  assert.equal(merged.values.cefr, 'B2', 'an untouched field is never a casualty');
  assert.equal(merged.perField.theme, 'A', 'the later theme clock is device A');
  assert.equal(merged.perField.language, 'B', 'the later language clock is device B');
  assert.deepEqual(merged, mergePreferences(b, a),
    'values and the per-field winner must not depend on argument order');

  const lww = mergeUniversalLWW(
    { clock: clock(4, 101, 'B'), payload: b.values },
    { clock: clock(3, 100, 'A'), payload: a.values },
  );
  assert.equal(lww.theme, 'light', 'control: whole-object LWW reverts A\'s theme');
  assert.equal(lww.language, 'en');
  assert.notDeepEqual(lww, merged.values, 'the two rules must not agree here');
});

test('unclassified data is withheld from the sync projection', () => {
  const document = {
    reviewEvents: [{ id: 'ev-1' }],
    preferences: { values: { theme: 'dark' } },
    draftExperiment: { flag: true },
    localOnlyScratch: 'x',
  };
  const { emitted, withheld } = syncProjection(document);
  assert.deepEqual(withheld.sort(), ['draftExperiment', 'localOnlyScratch']);
  assert.deepEqual(Object.keys(emitted).sort(), ['preferences', 'reviewEvents']);
  assert.ok(!('draftExperiment' in emitted));
  assert.ok(!('localOnlyScratch' in emitted));

  // Control: a projection that copies every key would sync unclassified data.
  assert.notDeepEqual(Object.keys(document).sort(), Object.keys(emitted).sort());
});

test('clock order is total and stable, so per-field winners are reproducible', () => {
  assert.equal(compareClock(clock(1, 10, 'A'), clock(1, 10, 'B')), -1, 'deviceId breaks a tie');
  assert.equal(compareClock(clock(2, 10, 'B'), clock(1, 99, 'A')), 1, 'counter leads');
  assert.equal(compareClock(clock(1, 5, 'A'), clock(1, 5, 'A')), 0);
  const values = [clock(1, 5, 'B'), clock(1, 5, 'A'), clock(2, 1, 'C')];
  const sorted = [...values].sort(compareClock);
  assert.deepEqual(sorted.map((c) => c.deviceId), ['A', 'B', 'C']);
});

test('every scenario is reported with its rule, its control and a verdict', () => {
  const scenarios = runScenarios();
  assert.equal(scenarios.length, 6, 'one scenario per DP-23 class');
  for (const scenario of scenarios) {
    assert.ok(scenario.id && scenario.dataClass && scenario.rule);
    assert.equal(typeof scenario.dp23.lost, 'boolean');
    assert.equal(typeof scenario.universalLwwControl.lost, 'boolean');
    assert.ok(scenario.notes.length > 10, `${scenario.id} has no explanation`);
    assert.ok(['confirmed', 'revised', 'inconclusive'].includes(scenario.verdict));
  }
  assert.equal(new Set(scenarios.map((s) => s.id)).size, scenarios.length,
    'scenario ids must be unique');
});
