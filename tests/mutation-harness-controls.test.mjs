// A1.1: negative controls for the mutation harness's inconclusive-result rule.
//
// The matrix counts a mutant as KILLED only when a killer suite ran and a test inside it failed.
// A suite that exits non-zero without running a test - a SyntaxError in the mutated file, a missing
// export, a process crash, a run that produced no results at all - must be INCONCLUSIVE, never a
// kill, and the run must fail so nobody reads it as coverage. That rule was only ever exercised by
// luck: if a mutation run happened to produce no load failures, nothing showed the rule works.
//
// These tests drive `classifyKillerRun` (the exported rule) and `runKillers` (the loop that applies
// it) with fabricated runner results, so both directions are pinned:
//   * a genuine failing test is a kill;
//   * a load failure is inconclusive, even though the exit status is non-zero;
//   * a crash with no test output is inconclusive;
//   * a green run kills nothing;
//   * `runKillers` propagates every verdict to the right bucket, and a mutant is only "killed" when
//     `failing` is non-empty.
// A mutant with only inconclusive suites has `failing: []`, so it also has to make the overall run
// fail; the last test pins that at the source level (the harness exits 2 when any row is
// inconclusive), because running the whole matrix to prove it would take an hour.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classifyKillerRun, runKillers, runKillerProcess, MUTANTS } from '../scripts/mutation_critical_paths.mjs';

const FILE = 'tests/core-invariants.test.js';

test('mutation harness: a failing test inside a killer suite is a kill', () => {
  const verdict = classifyKillerRun({
    file: FILE,
    status: 1,
    stdout: 'TAP version 13\nnot ok 3 - scheduler: mastery gate\n  ---\n  error: expected 21\n  ---\n# fail 1\n'
  });
  assert.equal(verdict.verdict, 'killed');
});

test('mutation harness: a load failure is inconclusive, not a kill, despite a non-zero exit', () => {
  // This is how node:test reports a file it could not load: one "not ok" named after the file.
  const verdict = classifyKillerRun({
    file: FILE,
    status: 1,
    stdout: `TAP version 13\nnot ok 1 - ${FILE}\n  ---\n  error: 'SyntaxError: Unexpected token'\n  ---\n# fail 1\n`
  });
  assert.equal(verdict.verdict, 'inconclusive');
  assert.equal(verdict.reason, 'load-failure');
});

test('mutation harness: a non-zero exit with no test results at all is inconclusive', () => {
  // A crash, a killed process or an empty suite: nothing proves the mutant was exercised.
  assert.equal(classifyKillerRun({ file: FILE, status: 2, stdout: '', stderr: 'FATAL ERROR: heap out of memory' }).verdict, 'inconclusive');
  assert.equal(classifyKillerRun({ file: FILE, status: 1, stdout: '# tests 0\n# pass 0\n' }).verdict, 'inconclusive');
});

test('mutation harness: a green run kills nothing', () => {
  assert.equal(classifyKillerRun({ file: FILE, status: 0, stdout: '# pass 42\n# fail 0\n' }).verdict, 'green');
});

test('mutation harness: runKillers routes each verdict and never kills from an inconclusive suite', () => {
  const outputs = {
    [FILE]: { status: 1, stdout: 'not ok 1 - a real failure\n' },
    'tests/critical-path-invariants.test.js': { status: 1, stdout: `not ok 1 - tests/critical-path-invariants.test.js\n` },
    'tests/exam-scoring.test.js': { status: 0, stdout: '# pass 9\n' }
  };
  const runner = (_node, args) => ({ ...outputs[args[1]], stdout: outputs[args[1]].stdout, stderr: '' });
  const { failing, loadFailures } = runKillers('.', Object.keys(outputs), runner);
  assert.deepEqual(failing, [FILE]);
  assert.deepEqual(loadFailures, ['tests/critical-path-invariants.test.js']);

  // Only inconclusive results: no killers at all, which the matrix treats as a failed run.
  const onlyLoad = (_node, args) => ({ status: 1, stdout: `not ok 1 - ${args[1]}\n`, stderr: '' });
  const second = runKillers('.', ['tests/exam-scoring.test.js'], onlyLoad);
  assert.deepEqual(second.failing, []);
  assert.deepEqual(second.loadFailures, ['tests/exam-scoring.test.js']);
});

test('mutation harness: a hung killer is bounded and cannot wedge the run (M57 negative control)', () => {
  // A child that never exits, the way a mutant-driven infinite loop does. With the bound it must
  // return in seconds, not hang: the status is non-zero (124 from timeout) and the output is empty.
  const started = Date.now();
  const hung = runKillerProcess(process.execPath, ['-e', 'setInterval(() => {}, 1000)'],
    { encoding: 'utf8' }, 2, 2);
  assert.ok(Date.now() - started < 30000, 'the bounded run must return, not hang');
  assert.notEqual(hung.status, 0);
  assert.equal(classifyKillerRun({ file: 'tests/exam-scoring.test.js', status: hung.status, stdout: hung.stdout }).verdict, 'inconclusive');
});

test('mutation harness: the overall run fails when any mutant is inconclusive', () => {
  const source = readFileSync(new URL('../scripts/mutation_critical_paths.mjs', import.meta.url), 'utf8');
  assert.match(source, /status: 'INCONCLUSIVE-LOAD-FAILURE'/, 'an inconclusive mutant is recorded as such, not as killed');
  // Inconclusive is its own status and sets exit code 2; it is never folded into "killed".
  assert.match(source, /if \(loadFailures\.length\) \{/, 'an inconclusive mutant is handled separately');
  assert.match(source, /status: 'INCONCLUSIVE-LOAD-FAILURE'[\s\S]{0,200}?process\.exitCode = 2;/,
    'an inconclusive mutant fails the run');
  assert.match(source, /if \(process\.exitCode === 2\) process\.exit\(2\);/);
  // The matrix must never be able to report "killed" from an inconclusive result.
  assert.match(source, /const killed = failing\.length > 0;/);
  assert.match(source, /status: killed \? 'killed' : 'SURVIVED'/);
});

test('mutation harness: every mutant names at least one killer suite and a unique id', () => {
  const ids = new Set();
  for (const mutant of MUTANTS) {
    assert.match(mutant.id, /^M\d\d$/, `${mutant.id} is not an M-number`);
    assert.ok(!ids.has(mutant.id), `duplicate mutant id ${mutant.id}`);
    ids.add(mutant.id);
    assert.ok(mutant.killers.length > 0, `${mutant.id} has no killer suite`);
    assert.ok(mutant.attacks && mutant.attacks.length > 10, `${mutant.id} does not say what it attacks`);
    assert.ok(['index.html', 'api/telemetry.js'].includes(mutant.file), `${mutant.id} mutates ${mutant.file}, which is not a reviewed target`);
  }
  // The matrix is curated, not exhaustive: the code must not claim whole-program coverage.
  const source = readFileSync(new URL('../scripts/mutation_critical_paths.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(source, /whole[- ]program (coverage|mutants?)/i, 'the harness must not claim whole-program mutation coverage');
});

test('mutation harness: every mutant anchor still occurs exactly once in its target', () => {
  // A mutant whose anchor has drifted silently scores nothing; the harness throws, but only when
  // the matrix runs. This checks the anchors without running any suite.
  for (const mutant of MUTANTS) {
    const text = readFileSync(new URL(`../${mutant.file}`, import.meta.url), 'utf8');
    const occurrences = text.split(mutant.from).length - 1;
    assert.equal(occurrences, 1, `${mutant.id}: anchor occurs ${occurrences} times in ${mutant.file}`);
    assert.notEqual(mutant.from, mutant.to, `${mutant.id}: no-op mutation`);
  }
});
