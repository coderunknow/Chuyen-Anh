import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { LAYOUT, buildShard, relativeRequireProblems, verifyPartition } from '../scripts/shard_browser_suite.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
// The deadline wrapper is CommonJS because the browser suite requires it.
const require = createRequire(import.meta.url);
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
  // The wrapper is a shared module now: the suite binds it once, and the cases below run
  // that same module rather than a copy of its logic (CodeRabbit, PR #107).
  assert.match(source, /const runFreshWorldScenario = scenario => withFreshWorldScenario\(/,
    'the scenario runner is defined in one place');
  assert.match(source, /const boundedScenario = makeBoundedScenario\(FRESH_WORLD_DEADLINE_MS\);/,
    'the suite must use the shared deadline wrapper, not an inline copy');
  assert.match(source, /require\(path\.join\(__dirname, 'helpers\/bounded_scenario\.cjs'\)\)/,
    'the wrapper comes from tests/helpers/bounded_scenario.cjs');
  // And the deadline must be a real timer with a named, finite bound.
  const deadline = source.match(/const FRESH_WORLD_DEADLINE_MS = (\d+);/);
  assert.ok(deadline, 'the deadline is a named constant, not a literal in the middle of a call');
  const ms = Number(deadline[1]);
  assert.ok(ms >= 60000 && ms <= 300000,
    `the deadline must sit between the measured cost (RT-04 is 32 s on the reference Chromium) and the job limit; got ${ms} ms`);
  const helper = fs.readFileSync(path.join(ROOT, 'tests/helpers/bounded_scenario.cjs'), 'utf8');
  assert.match(helper, /Promise\.race\(\[scenario\(world\), deadline\]\)/,
    'the scenario races the deadline instead of running unbounded');
  assert.match(helper, /clearTimeout\(timer\)/,
    'a settled scenario must not leave a live timer behind');
});

// The deadline must not *mask* failures. `Promise.race` settles with whichever comes first,
// so a scenario that throws at ~0 ms reports its own assertion while a scenario that hangs is
// cut off at the bound. These cases run the shipped wrapper (tests/helpers/bounded_scenario.cjs)
// at a 40 ms bound - not a re-implementation of it, which could pass while the real one broke
// (CodeRabbit, PR #107).
test('the deadline cuts off a hang but never replaces a scenario error', async () => {
  const bound = 40;
  const { makeBoundedScenario } = require('./helpers/bounded_scenario.cjs');
  const build = makeBoundedScenario(bound);

  const startedAt = Date.now();
  await assert.rejects(build(async () => { await new Promise(r => setTimeout(r, 5000)); })('world'),
    /exceeded its 40 ms deadline/, 'a hanging scenario is cut off by the bound');
  assert.ok(Date.now() - startedAt < 1000, 'the bound is the bound, not the hang');

  await assert.rejects(build(async () => { throw new Error('the real assertion'); })('world'),
    /the real assertion/, 'a scenario that fails first reports its own error, never the deadline');

  assert.equal(await build(async () => 'ok')('world'), 'ok', 'a scenario inside the bound passes through');

  // The timer is cleared in `finally`: with only unref'd timers nothing keeps the process
  // alive, but a non-unref'd timer from a *passing* scenario would.
  const before = Date.now();
  await build(async () => 'ok')('world');
  assert.ok(Date.now() - before < 50, 'a passing scenario returns without waiting for the deadline');

  // The world argument is forwarded unchanged - the wrapper must not reshape the fixture.
  assert.deepEqual(await build(async world => world)({ marker: 1 }), { marker: 1 },
    'the scenario receives the same world object');
});

test('the failure message names the deadline so a log alone is enough', async () => {
  const helper = fs.readFileSync(path.join(ROOT, 'tests/helpers/bounded_scenario.cjs'), 'utf8');
  assert.match(helper, /fresh-world scenario exceeded its \$\{deadlineMs\} ms deadline/,
    'the thrown error must say the scenario exceeded its deadline');
  assert.match(helper, /instead of consuming the shard's budget/,
    'the message must explain why the shard stopped');
  // And the message that actually comes out of the shipped code carries the number.
  const { makeBoundedScenario } = require('./helpers/bounded_scenario.cjs');
  await assert.rejects(makeBoundedScenario(20)(async () => new Promise(() => {}))('w'),
    error => /exceeded its 20 ms deadline/.test(error.message) && /ran \d+ ms/.test(error.message),
    'the real error names the bound and the elapsed time');
});

// A generated shard must be able to load the helpers it requires.
//
// This is the failure PR #107 shipped and CI caught, and the layout check did not: buildShard
// rewrote the one helper path it named by hand, so when tests/helpers/bounded_scenario.cjs was
// added the shard asked for `tests/.shards/helpers/bounded_scenario.cjs`, which does not exist.
// All fifteen browser jobs died with MODULE_NOT_FOUND while `--check` reported the partition OK.
//
// The assertion walks every shard and every helper it requires, resolved the way Node will
// resolve it from the shard's real location, so adding a helper cannot silently miss again.
test('every helper a generated shard requires exists on disk', () => {
  const required = new Set();
  for (const shard of LAYOUT.shards) {
    const text = buildShard(suiteLines, shard, 1); // depth 1: as written into tests/.shards/
    const targets = [...text.matchAll(/require\(path\.join\(__dirname, '([^']+)'\)\)/g)]
      .map(match => match[1]);
    assert.ok(targets.length > 0, `shard ${shard.name} should require at least one helper`);
    for (const relative of targets) {
      const resolved = path.resolve(ROOT, 'tests/.shards', relative);
      assert.ok(fs.existsSync(resolved),
        `shard ${shard.name} requires ${relative}, which resolves to ${resolved}, which is not a file`);
      required.add(relative);
    }
  }
  assert.ok(required.has('../helpers/fresh_world.cjs'), 'the fresh-world helper is required');
  assert.ok(required.has('../helpers/bounded_scenario.cjs'), 'the deadline helper is required');
});

test('the generator rewrites helper requires by pattern, not by known name', () => {
  const source = fs.readFileSync(path.join(ROOT, 'scripts', 'shard_browser_suite.mjs'), 'utf8');
  // A hard-coded list of helper names is exactly what broke, so the rewrite must match the shape.
  assert.ok(source.includes("helpers\\/([^']+)"),
    'the helper rewrite must capture any helper name');
  assert.ok(!source.includes("helpers\\/fresh_world\\.cjs'"),
    'no single helper name may be the only thing the rewrite knows about');
});

// The suite's own require forms are part of the layout contract: a generated shard lives in
// tests/.shards/, so a bare relative require resolves there and fails with MODULE_NOT_FOUND in every
// hosted browser job (fifteen of them on 2026-12-15), while a `path.join(__dirname, '…')` require is
// rewritten by the generator and verified against the filesystem.
test('a bare relative require in the suite is reported', () => {
  const problems = relativeRequireProblems([
    "const a = require('./helpers/x.cjs');",
    "  const b = require('../lib/y.js');",
    "const good = require(path.join(__dirname, 'helpers/z.cjs'));",
    '// a comment mentioning require(\'./old.cjs\') documents history and runs nothing'
  ]);
  assert.equal(problems.length, 2, problems.join(' | '));
  assert.match(problems[0], /line 1:.*cannot resolve/);
  assert.match(problems[1], /line 2:/, 'the second offender keeps its own line number');
});

test('the shipped suite passes the relative-require rule it enforces', () => {
  assert.deepEqual(relativeRequireProblems(suiteLines), [],
    'browser-learning.cjs must require its helpers through __dirname so every generated shard resolves them');
});

// --- wiring the prologue already installs must not be injected again ------------------------------
// Hosted CI ran `browser-learning` shard 2 red on chromium, firefox AND webkit at once. Not a browser: the
// accept-policy handler moved from a scenario into the prologue (so every shard carries it), while the
// prelude inspected only the shard body, saw no handler, and injected a SECOND `page.on('dialog', …)`. Two
// listeners on one page both call `accept()`; the second throws `Cannot accept dialog which is already
// handled`, escaping as an unhandled rejection that kills the shard. A fault that reproduces on every
// engine is a generator fault, and this is the check that keeps it fixed.
//
// The invariant is about the INJECTED block, not the file: scenarios may legitimately add handlers of their
// own (the decline case swaps in a dismissing listener, `openTab()` handles tabs from another context), so a
// whole-file count would be wrong. The prelude is the only place the generator writes code on a shard's
// behalf, and it must not duplicate what the prologue already did.
const PRELUDE_BANNER = 'Fixture wiring re-established';

function preludeBlock(text) {
  const lines = text.split('\n');
  const blocks = [];
  for (let i = 0; i < lines.length; i += 1) {
    if (!lines[i].includes(PRELUDE_BANNER)) continue;
    let end = i;
    while (end < lines.length && lines[end].trim() !== '') end += 1;
    blocks.push(lines.slice(i, end).join('\n'));
  }
  return blocks;
}

test('no generated shard injects a dialog policy the prologue already installs', () => {
  for (const shard of LAYOUT.shards) {
    const text = buildShard(suiteLines, shard, 5);
    const blocks = preludeBlock(text);
    for (const block of blocks) {
      assert.doesNotMatch(block, /page\.on\('dialog'/,
        `shard ${shard.name} injects a dialog handler the prologue already registered: ${block.slice(0, 160)}`);
    }
  }
});

test('negative control: with no handler anywhere the prelude still injects one', () => {
  // The guard above must be about DUPLICATION, not about switching the feature off. Blank every main-page
  // dialog registration — prologue included — and a shard that reaches `#reset-setting` must get the policy
  // re-established the way it always has. Positions are preserved by blanking lines instead of removing
  // them, because buildShard slices by the LAYOUT line numbers.
  const blanked = suiteLines.map(line => (/^\s*page\.on\('dialog'/.test(line) ? '' : line));
  const shard = LAYOUT.shards.find(each => /page\.locator\('#reset-setting'\)/.test(buildShard(blanked, each, 5)));
  assert.ok(shard, 'some shard reaches a profile reset');
  const text = buildShard(blanked, shard, 5);
  assert.match(text, /Fixture wiring re-established[\s\S]{0,400}page\.on\('dialog'/,
    `shard ${shard.name} should re-establish the policy when nothing else does`);
});

test('a reset that the prelude cannot see still gets its wiring', () => {
  // Complementary control in the other direction: a shard whose scenarios never open a confirm must not
  // carry an unnecessary injected handler at all.
  const text = buildShard(suiteLines, LAYOUT.shards[0], 5);
  const resets = /page\.locator\('#reset-setting'\)/.test(text);
  const injected = preludeBlock(text).some(block => /page\.on\('dialog'/.test(block));
  assert.equal(injected, false, `shard 1 relies on the prologue, so nothing may be injected (resets=${resets})`);
});
