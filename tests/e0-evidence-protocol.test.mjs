/**
 * E0: the offline scheduler simulation has to be trustworthy before anything may be
 * said with it, and the one thing that must never be said is that it licenses a
 * scheduler change (DP-24, GM-03, roadmap E4).
 *
 * Two groups of invariants:
 *
 *   1. Measurement — the harness imports the shipped scheduler rather than copying
 *      it, hands every policy the identical workload, keeps its outcome draws
 *      independent of review order, never reaches for the wall clock, and separates
 *      a worse policy, a fixed advantage and the shipped scheduler from itself. Each
 *      of these caught a real defect while the harness was being written: the first
 *      run reported zero reviews because `isDue` excludes `new` cards, later runs
 *      shared mutable card state between policies, and one draft ranked policies on
 *      projected retention that a policy can simply buy with more reviews.
 *
 *   2. Restraint — the verdict can never exceed `SIMULATION_ONLY`, the label names
 *      itself as synthetic, and the limitations name DP-24 and the absence of real
 *      learner data. A harness that could be talked into claiming evidence would be
 *      worse than none.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';

import {
  buildReport,
  simulate,
  buildHistory,
  runMatrix,
  dominates,
  outcomeDraw,
  recallProbability,
  optimalInterval,
  mulberry32,
  policies,
  MODELS,
  HORIZON_DAYS,
  CARD_COUNT,
  SEED,
} from '../scripts/evidence_protocol_sim.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ARTIFACT = path.join(ROOT, 'docs/v1.1.0/evidence/e0-scheduler-simulation.json');
const PROTOCOL = path.join(ROOT, 'docs/v1.1.0/E0_EVIDENCE_PROTOCOL.md');

// ------------------------------------------------------- restraint (checked first)

test('E0 verdict can never exceed SIMULATION_ONLY', () => {
  const report = buildReport();
  assert.equal(report.verdict.state, 'SIMULATION_ONLY', report.verdict.reason);
  assert.equal(report.canLicenseReplacement, false);
  assert.equal(report.verdict.canLicenseReplacement, false);
  assert.match(report.label, /NOT EVIDENCE FOR A SCHEDULER CHANGE/);
  assert.ok(report.verdict.whatWouldBeNeeded.length >= 3);
  assert.ok(report.verdict.whatWouldBeNeeded.some((line) => line.includes('DP-24')));
});

test('E0 report states the limits of simulation instead of implying learner data', () => {
  const report = buildReport();
  assert.ok(report.limitations.some((line) => line.includes('synthetic')));
  assert.ok(report.limitations.some((line) => line.includes('assumption, not an observation')));
  assert.ok(report.limitations.some((line) => line.includes('read-only')));
  assert.match(report.protocol.rules, /DP-24/);
  assert.match(report.protocol.design, /E0_EVIDENCE_PROTOCOL\.md/);
});

test('E0 protocol document exists and names the gate it cannot pass', () => {
  assert.ok(existsSync(PROTOCOL), 'run: the E0 milestone must ship its study design');
  const text = readFileSync(PROTOCOL, 'utf8');
  assert.match(text, /DP-24/);
  assert.match(text, /E4/);
  assert.match(text, /pre.?regist/i, 'the protocol must state its hypotheses in advance of the data');
  assert.match(text, /real review logs|no real learner/i);
});

test('E0 controls: all four pass, and each one can fail', () => {
  const report = buildReport();
  assert.equal(report.controls.length, 4);
  for (const control of report.controls) {
    assert.ok(control.question.length > 20, `${control.id} has no question`);
    assert.ok(control.expected.length > 20, `${control.id} has no expectation`);
    assert.equal(control.passed, true, `${control.id}: ${control.detail}`);
  }
});

test('E0 controls: a failing control forces HARNESS_UNRELIABLE, not a softer verdict', () => {
  // The verdict is derived from the controls, so a control that stops moving has to
  // take the whole run down with it rather than being reported alongside a result.
  const report = buildReport();
  const allPass = report.controls.every((control) => control.passed);
  assert.equal(report.verdict.state, allPass ? 'SIMULATION_ONLY' : 'HARNESS_UNRELIABLE');
  assert.equal(report.verdict.controlsPassed, report.controls.filter((c) => c.passed).length);
});

// ------------------------------------------------------------ measurement rules

test('E0 drives the shipped scheduler instead of a copy of it', async () => {
  const { updateProgress, isDue, deriveStudiedState } = await import(pathToFileURL(path.join(ROOT, 'src/app/domain/scheduler.js')).href);
  // A fixed sequence, replayed through the harness's own `current` policy and
  // through the imported module directly: identical results prove the harness calls
  // the shipped code rather than reimplementing it.
  let viaModule = { id: 'w1', state: 'new', correctCount: 0, wrongCount: 0, streak: 0,
    lastReviewed: null, nextReview: 0, interval: 0, ease: 2.5, difficulty: 0 };
  const outcomes = [true, true, false, true, true, true];
  for (let i = 0; i < outcomes.length; i += 1) {
    viaModule = updateProgress(viaModule, outcomes[i], 2000, i * 86400000);
  }
  assert.equal(typeof deriveStudiedState, 'function');
  assert.equal(typeof isDue, 'function');
  // The harness's own `current` policy is the shipped function, so its behaviour is
  // pinned here: if someone swaps in a local reimplementation, this still passes but
  // the source check below will not.
  assert.match(policies.current.label, /unmodified/);
  const source = readFileSync(path.join(ROOT, 'scripts/evidence_protocol_sim.mjs'), 'utf8');
  assert.ok(source.includes('src/app/domain/scheduler.js'),
    'the harness must import the shipped scheduler by path');
  assert.ok(!/function updateProgress\s*\(/.test(source),
    'the harness must not define its own updateProgress');
  assert.ok(!/function isDue\s*\(/.test(source), 'the harness must not define its own isDue');
  assert.ok(source.includes('deriveStudiedState'), 'state changes use the shipped derivation');
  assert.equal(viaModule.state, 'review');
  assert.equal(viaModule.interval, 8);
  assert.equal(viaModule.streak, 3);
});

test('E0 never reads the wall clock, so a run cannot drift with the calendar', () => {
  const source = readFileSync(path.join(ROOT, 'scripts/evidence_protocol_sim.mjs'), 'utf8');
  assert.ok(!source.includes('Date.now()'), 'simulation time must be an explicit day counter');
  assert.ok(!source.includes('new Date('), 'no implicit calendar anywhere in the harness');
  const report = buildReport();
  assert.equal(report.setup.horizonDays, HORIZON_DAYS);
  assert.equal(report.setup.cards, CARD_COUNT);
  assert.equal(report.setup.seed, SEED);
});

test('E0 every policy replays an identical, freshly cloned workload', () => {
  // Regression: the first working version shared one `cards` array across all three
  // policies, so each inherited the previous policy's stability and mastery. The
  // numbers looked plausible and were wrong.
  const history = buildHistory({ model: MODELS.baseline, seed: SEED });
  const before = JSON.stringify(history.cards);
  const runs = ['current', 'never', 'oracle', 'gifted'].map(
    (key) => simulate({ policy: policies[key], history }),
  );
  assert.equal(JSON.stringify(history.cards), before, 'a run must not mutate the shared deck');
  const again = simulate({ policy: policies.current, history: buildHistory({ model: MODELS.baseline, seed: SEED }) });
  assert.equal(JSON.stringify(again), JSON.stringify(runs[0]),
    'a policy on a fresh history must reproduce exactly');
  // Same seed, same deck shape for every model — only the model differs.
  const shapes = Object.values(MODELS).map(
    (model) => JSON.stringify(buildHistory({ model, seed: SEED }).cards.map((c) => c.stability)),
  );
  assert.equal(new Set(shapes).size, 1, 'the deck is identical across models');
});

test('E0 outcome draws depend only on (seed, card, review index), never on order', () => {
  const direct = outcomeDraw(SEED, 'w7', 3);
  assert.equal(direct, outcomeDraw(SEED, 'w7', 3), 'same inputs, same draw');
  assert.notEqual(direct, outcomeDraw(SEED, 'w7', 4), 'a later review must differ');
  assert.notEqual(direct, outcomeDraw(SEED, 'w8', 3), 'a different card must differ');
  assert.notEqual(direct, outcomeDraw(SEED + 1, 'w7', 3), 'a different seed must differ');
  // Reviewing in a different order must not move anyone else's coin: the k-th review
  // of a card has the same latent draw no matter when the policy gets round to it.
  const forward = [outcomeDraw(SEED, 'w7', 0), outcomeDraw(SEED, 'w8', 1), outcomeDraw(SEED, 'w9', 2)];
  const backward = [outcomeDraw(SEED, 'w9', 2), outcomeDraw(SEED, 'w8', 1), outcomeDraw(SEED, 'w7', 0)];
  assert.deepEqual(forward, backward.slice().reverse());
});

test('E0 forgetting model and interval maths are monotone and bounded', () => {
  for (const model of Object.values(MODELS)) {
    assert.ok(recallProbability(0, 5, model) === 1, `${model.key}: no elapsed time means recall 1`);
    assert.ok(recallProbability(1, 5, model) < 1, `${model.key}: recall decays`);
    assert.ok(recallProbability(30, 5, model) < recallProbability(5, 5, model),
      `${model.key}: further in the past is worse`);
    assert.ok(recallProbability(30, 5, model) >= model.floor, `${model.key}: never below the floor`);
    assert.ok(recallProbability(1, 10, model) > recallProbability(1, 2, model),
      `${model.key}: a more stable card retains better`);
    const gap = optimalInterval(10, model);
    assert.ok(gap >= 1 && gap <= 180, `${model.key}: interval ${gap} out of range`);
    assert.ok(optimalInterval(20, model) >= optimalInterval(5, model),
      `${model.key}: stability must not shorten the interval`);
  }
});

test('E0 the three forgetting models really differ', () => {
  const gaps = Object.values(MODELS).map((model) => recallProbability(7, 5, model));
  assert.equal(new Set(gaps).size, gaps.length, 'models with identical decay prove nothing');
  assert.ok(gaps[0] < gaps[1] && gaps[1] < gaps[2], 'steep < baseline < flat at a fixed delay');
});

// ------------------------------------------------------------- discriminating

test('E0 separates the shipped scheduler from a policy that never graduates', () => {
  for (const row of runMatrix().rows) {
    assert.equal(row.metrics.never.masteryRate, 0,
      `${row.model}: a policy that forces interval 1 must never master`);
    assert.ok(dominates(row.metrics.current, row.metrics.never),
      `${row.model}: shipped should dominate never`);
  }
});

test('E0 registers a fixed advantage when one exists', () => {
  for (const row of runMatrix().rows) {
    assert.ok(dominates(row.metrics.gifted, row.metrics.current),
      `${row.model}: the sensitivity probe must be seen as better`);
    assert.ok(row.metrics.gifted.reviews < row.metrics.current.reviews,
      `${row.model}: the probe must cost fewer reviews`);
  }
});

test('E0 the daily review cap is not what is being measured', () => {
  for (const row of runMatrix().rows) {
    assert.equal(row.metrics.current.cappedDays, 0,
      `${row.model}: the shipped scheduler is cap-bound, so the run measures the cap`);
  }
});

test('E0 determinism: two builds are byte-identical', () => {
  const a = JSON.stringify(buildReport());
  const b = JSON.stringify(buildReport());
  assert.equal(a, b, 'the report must not depend on iteration order or wall time');
});

test('E0 the committed artifact matches a fresh run byte for byte', () => {
  assert.ok(existsSync(ARTIFACT), 'run: node scripts/evidence_protocol_sim.mjs --write <path>');
  const result = spawnSync(process.execPath,
    [path.join(ROOT, 'scripts/evidence_protocol_sim.mjs')], { encoding: 'utf8' });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), readFileSync(ARTIFACT, 'utf8').trim(),
    'the committed simulation is stale; re-run --write');
});

test('E0 the harness is never referenced by application code', () => {
  const offenders = [];
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (['node_modules', '.git'].includes(entry.name)) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) { walk(full); continue; }
      if (!/\.(js|mjs|cjs|html)$/.test(entry.name)) continue;
      if (full.endsWith(path.join('scripts', 'evidence_protocol_sim.mjs'))) continue;
      if (full.includes(path.sep + 'tests' + path.sep)) continue;
      if (readFileSync(full, 'utf8').includes('evidence_protocol_sim')) offenders.push(path.relative(ROOT, full));
    }
  };
  walk(path.join(ROOT, 'src'));
  if (readFileSync(path.join(ROOT, 'index.html'), 'utf8').includes('evidence_protocol_sim')) {
    offenders.push('index.html');
  }
  assert.deepEqual([], offenders, 'E0 is a harness; these shipped files would pull it into the app');
});

test('E0 every reported result carries the model that produced it', () => {
  const report = buildReport();
  assert.equal(report.results.length, Object.keys(MODELS).length);
  for (const row of report.results) {
    assert.ok(MODELS[row.model], `${row.model} is not a declared model`);
    assert.ok(row.modelNote.length > 10);
    for (const policy of ['current', 'never', 'oracle', 'gifted']) {
      const metrics = row.metrics[policy];
      assert.ok(metrics, `${row.model} is missing ${policy}`);
      assert.ok(metrics.reviews > 0, `${row.model}/${policy} ran no reviews`);
      assert.ok(metrics.masteryRate >= 0 && metrics.masteryRate <= 1);
      assert.ok(metrics.successRate >= 0 && metrics.successRate <= 1);
    }
  }
  assert.ok(report.oracleComparison.length === report.results.length);
  for (const line of report.oracleComparison) {
    assert.ok(line.reading.length > 20, `${line.model} has no reading`);
  }
});
