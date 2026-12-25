// The exam soak must fail when it did not actually soak.
//
// WHY THIS TEST EXISTS. `scripts/perf_exam_soak.mjs` writes `docs/perf/PERF_EXAM_SOAK_PHASE_A.json`, which
// `scripts/evidence_manifest.py` binds to a build, and `--check` treats a stale binding as a failure. The
// generator took a 30-minute window as a parameter and recorded whatever it got: an interrupted run — page
// or browser closed partway, which is ordinary in a sandbox with a two-minute tool timeout — wrote an
// artifact whose `soak` block was absent and whose `soakError` named the cause, and **still exited 0**. The
// re-measure job's `record()` wrapper only fails on a non-zero exit, so a four-minute run would have been
// bound to a file describing a thirty-minute soak.
//
// Observed, not hypothetical: it happened while this round's evidence pass was being produced.
//
// WHAT IT CHECKS. The generator's source, as text, in the style of `tests/def04-install-log.test.mjs`: the
// window is compared against the request, an empty soak is a failure, and the exit code carries the soak
// error and not only page errors. Every check has a negative control that mutates the text and asserts the
// check notices, because a guard that matches nothing at all passes for the wrong reason.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const SOURCE = fileURLToPath(new URL('../scripts/perf_exam_soak.mjs', import.meta.url));
const script = readFileSync(SOURCE, 'utf8');

// Returns the problems with the guard; an empty list means the soak cannot report success on a run that
// did not happen.
function checkSoakGuard(text) {
  const problems = [];
  // The soak data block must be inspected, not just recorded.
  if (!/report\.soak\s*=\s*await soak\(page, cdp\)/.test(text)) problems.push('the soak result is not assigned to report.soak');
  if (!/report\.soak\.cycles === 0/.test(text)) problems.push('a soak that completed zero cycles is not treated as a failure');
  if (!/report\.soak\.minutes < SOAK_MINUTES - 1/.test(text)) problems.push('the elapsed window is not compared with the requested window');
  if (!/report\.soak\.actionFailures/.test(text)) problems.push('soak action failures are not surfaced');
  // An exit condition that reads a field nothing ever assigns is the shape a vacuous guard takes: the
  // check is present, the regex matches, and the verdict never changes. Require both ends.
  if (!/report\.soakError = String\(error\.message\)/.test(text)) {
    problems.push('the soak error is recorded under a different name, so the exit check reads a value that is never set');
  }
  // The verdict: soakError must reach the exit code, and the artifact must still be written so the
  // failure can be read (data kept, verdict changed).
  if (!/if \(pageErrors\.length \|\| report\.soakError\) process\.exitCode = 1;/.test(text)) {
    problems.push('a soak error does not fail the process');
  }
  const writeIndex = text.indexOf('if (JSON_OUT) await writeFile(JSON_OUT');
  const exitIndex = text.indexOf('process.exitCode = 1;');
  if (!(writeIndex > -1 && exitIndex > writeIndex)) problems.push('the artifact is not written before the verdict is set');
  return problems;
}

test('the soak generator refuses to report success on a run that did not fill its window', () => {
  assert.deepEqual(checkSoakGuard(script), [], 'the soak guard is intact');
});

test('negative control: dropping the window comparison is detected', () => {
  const mutated = script.replace(/if \(report\.soak\.minutes < SOAK_MINUTES - 1\) \{[\s\S]*?\n        \}/, '');
  assert.notEqual(mutated, script, 'the control must actually change the text');
  assert.match(checkSoakGuard(mutated).join(' | '), /elapsed window is not compared/);
});

test('negative control: tolerating zero cycles is detected', () => {
  const mutated = script.replace('report.soak.cycles === 0', 'report.soak.cycles < 0');
  assert.notEqual(mutated, script, 'the control must actually change the text');
  assert.match(checkSoakGuard(mutated).join(' | '), /zero cycles/);
});

test('negative control: an exit code that ignores soakError is detected', () => {
  // This is the exact defect: only page errors could fail the job, so an interrupted soak passed.
  const mutated = script.replace('if (pageErrors.length || report.soakError) process.exitCode = 1;',
    'if (pageErrors.length) process.exitCode = 1;');
  assert.notEqual(mutated, script, 'the control must actually change the text');
  assert.match(checkSoakGuard(mutated).join(' | '), /does not fail the process/);
});

test('negative control: swallowing the soak error is detected', () => {
  const mutated = script.replace('report.soakError = String(error.message)', 'report.soakNote = String(error.message)');
  assert.notEqual(mutated, script, 'the control must actually change the text');
  // Renaming the field leaves the exit condition referring to a value that is never set, which is precisely
  // how a check becomes vacuous while still looking present in the source.
  assert.match(checkSoakGuard(mutated).join(' | '), /reads a value that is never set/);
});

test('the guard is anchored in the same block that writes the artifact', () => {
  // The point of the design: a failed soak still produces its JSON, so the operator can read what happened,
  // and the non-zero exit is what stops the manifest from binding it.
  const block = script.slice(script.indexOf('  try {'), script.indexOf('  } finally {'));
  assert.match(block, /report\.soakError = /, 'the soak error is recorded inside the measured block');
  assert.match(block, /throw new Error\(`the soak ran/, 'a short window throws with the numbers in the message');
});

test('the interrupted run left evidence of why this file exists', () => {
  // Recorded so the reason cannot be read as paranoia: the parameters named 30 minutes, the soak block was
  // absent, and the process exited 0.
  assert.match(script, /Observed directly|the artifact describing a 30-minute soak|no soak block|because/,
    'the generator carries a comment explaining the failure mode it now refuses');
});
