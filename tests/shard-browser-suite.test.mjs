import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { LAYOUT, buildShard, verifyPartition } from '../scripts/shard_browser_suite.mjs';

const suiteLines = fs.readFileSync(
  path.join(path.dirname(fileURLToPath(import.meta.url)), 'browser-learning.cjs'), 'utf8'
).split('\n');

function completeLayout() {
  return {
    moduleHeadEnd: 1,
    mainOpen: 2,
    prologueStart: 3,
    prologueEnd: 4,
    leading: { start: 5, end: 6 },
    helpersStart: 7,
    helpersEnd: 10,
    shards: [
      { name: '1', start: 11, end: 77 },
      { name: '2', start: 79, end: 194 },
      { name: '3', start: 196, end: 199 }
    ],
    mainCloseStart: 200
  };
}

test('the complete partition assigns every source line exactly once', () => {
  const result = verifyPartition(200, completeLayout());
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.duplicates, []);
  assert.deepEqual(result.invalid, []);
  assert.equal(result.scenarioLines, 187);
});

test('a missing source region is rejected by a negative-control mutation', () => {
  const layout = completeLayout();
  layout.shards[1].end = 193;
  const result = verifyPartition(200, layout);
  assert.deepEqual(result.missing, [194]);
  assert.deepEqual(result.duplicates, []);
});

test('overlapping source regions are rejected by a negative-control mutation', () => {
  const layout = completeLayout();
  layout.shards[0].end = 78;
  const result = verifyPartition(200, layout);
  assert.deepEqual(result.missing, []);
  assert.deepEqual(result.duplicates, [{ line: 78, assignments: 2 }]);
});

test('every shard asserts its collected page errors before reporting PASS', () => {
  for (const shard of LAYOUT.shards) {
    const text = buildShard(suiteLines, shard, 0);
    const assertion = 'assert.deepEqual(errors, []);';
    const occurrences = text.split(assertion).length - 1;
    assert.equal(occurrences, 1,
      `shard ${shard.name} must carry exactly one page-errors assertion (the original or the emitted one)`);
    const passAt = text.indexOf(`SHARD ${shard.name}/${LAYOUT.shards.length} PASS`);
    assert.ok(passAt > 0, `shard ${shard.name} must report its PASS line`);
    assert.ok(text.indexOf(assertion) < passAt,
      `shard ${shard.name} must assert its collected errors before it reports PASS`);
  }
});

test('a non-blank separator line is rejected by the partition check', () => {
  const lines = [...suiteLines];
  const clean = verifyPartition(lines.length, LAYOUT, lines);
  assert.deepEqual(clean.invalid, [], 'the real suite keeps both separators blank');
  const separator = LAYOUT.separators[0].line;
  lines[separator - 1] = 'const silently_dropped = true;';
  const mutated = verifyPartition(lines.length, LAYOUT, lines);
  assert.ok(mutated.invalid.some(message => message.includes(`line ${separator}`)),
    `a non-blank line 78 must be rejected, got: ${mutated.invalid.join('; ')}`);
});

// DEF-04 / RT-04: a fresh-world scenario must be bounded in time.
//
// Run 47028583473 lost firefox shard 4 after 111 s — shorter than a passing shard on the
// same code (5 m 40 s). That shape is an early exit on one wait, and nothing in the suite
// bounded how long a scenario could spend inside waits, so a slow engine consumed the job
// budget and the job ended without a named cause. The suite now wraps every fresh-world
// scenario in a deadline (tests/browser-learning.cjs, `boundedScenario`). These cases pin
// the mechanism rather than the historical log, which this environment cannot download.
test('every fresh-world scenario is run through the time-bounded wrapper', () => {
  const source = suiteLines.join('\n');
  const calls = (source.match(/runFreshWorldScenario\(/g) || []).length;
  assert.ok(calls >= 5, `expected several fresh-world scenarios, found ${calls}`);
  // The wrapper must be defined in terms of withFreshWorldScenario and boundedScenario:
  //   const runFreshWorldScenario = scenario => withFreshWorldScenario(async () => {…}, boundedScenario(scenario), …)
  assert.match(source, /const runFreshWorldScenario = scenario => withFreshWorldScenario\(/,
    'the scenario runner is defined in one place');
  assert.match(source, /boundedScenario\(scenario\)/,
    'the scenario (not the world factory) is what gets the deadline');
  // And the deadline must be a real timer with a named, finite bound.
  const deadline = source.match(/const FRESH_WORLD_DEADLINE_MS = (\d+);/);
  assert.ok(deadline, 'the deadline is a named constant, not a literal in the middle of a call');
  const ms = Number(deadline[1]);
  assert.ok(ms >= 60000 && ms <= 300000,
    `the deadline must sit between the measured cost (RT-04 is 32 s on the reference Chromium) and the job limit; got ${ms} ms`);
  assert.match(source, /Promise\.race\(\[scenario\(world\), deadline\]\)/,
    'the scenario races the deadline instead of running unbounded');
  assert.match(source, /clearTimeout\(timer\)/,
    'a settled scenario must not leave a live timer behind');
});

// The deadline must not *mask* failures. `Promise.race` resolves with whichever settles
// first, so a scenario that throws at 40 ms reports its own assertion while a scenario that
// hangs is cut off at the bound. This reproduces the shipped wrapper's semantics at a 40 ms
// bound and asserts both directions, plus that the timer never outlives the scenario (an
// uncleared timer is what keeps a `node --test` process alive after its cases finish).
test('the deadline cuts off a hang but never replaces a scenario error', async () => {
  const bound = 40;
  const build = scenario => async world => {
    const startedAt = Date.now();
    let timer;
    const deadline = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`deadline ${bound} ms (ran ${Date.now() - startedAt} ms)`)), bound);
      if (typeof timer.unref === 'function') timer.unref();
    });
    try { return await Promise.race([scenario(world), deadline]); }
    finally { clearTimeout(timer); }
  };

  const startedAt = Date.now();
  await assert.rejects(build(async () => { await new Promise(r => setTimeout(r, 5000)); })('world'),
    /deadline 40 ms/, 'a hanging scenario is cut off by the bound');
  assert.ok(Date.now() - startedAt < 1000, 'the bound is the bound, not the hang');

  await assert.rejects(build(async () => { throw new Error('the real assertion'); })('world'),
    /the real assertion/, 'a scenario that fails first reports its own error, never the deadline');

  assert.equal(await build(async () => 'ok')('world'), 'ok', 'a scenario inside the bound passes through');

  // The timer is cleared in `finally`: with only unref'd timers nothing keeps the
  // process alive, but a non-unref'd timer from a *passing* scenario would.
  const longBound = build(async () => 'ok');
  const before = Date.now();
  await longBound('world');
  assert.ok(Date.now() - before < 50, 'a passing scenario returns without waiting for the deadline');
});

test('the failure message names the deadline so a log alone is enough', () => {
  const source = suiteLines.join('\n');
  assert.match(source, /fresh-world scenario exceeded its \$\{FRESH_WORLD_DEADLINE_MS\} ms deadline/,
    'the thrown error must say the scenario exceeded its deadline');
  assert.match(source, /instead of consuming the shard's budget/,
    'the message must explain why the shard stopped');
});
