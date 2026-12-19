// DEF-04: the browser install step keeps its own log, uploaded on every outcome.
//
// A run cancelled during `Install <browser> for Playwright` used to leave no log,
// because the browser log only exists once the test step starts. This suite pins
// the evidence path in .github/workflows/ci.yml. It reads the workflow as text
// (the project stays dependency-free), and each check has a negative control.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const WORKFLOW = fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url));
const workflow = readFileSync(WORKFLOW, 'utf8');

// The text of one step, from its `- name:` line to the next step's `- name:` line.
function stepBlock(text, name) {
  const start = text.indexOf(`      - name: ${name}`);
  if (start === -1) return null;
  const next = text.indexOf('\n      - name:', start + 1);
  return text.slice(start, next === -1 ? undefined : next);
}

const INSTALL = 'Install ${{ matrix.browser }} for Playwright';
const UPLOAD = 'Upload install log';

// Returns the list of problems; an empty list means the evidence path is intact.
function checkInstallLog(text) {
  const problems = [];
  const install = stepBlock(text, INSTALL);
  const upload = stepBlock(text, UPLOAD);
  if (install === null) return ['install step is missing'];
  // The install writes to the log with `>>` and prints it after the loop. A pipe to tee was the
  // original mechanism and it cannot carry a bound: the apt-get that --with-deps starts inherits
  // the write end, so the pipeline stays open after the signal reaches npx (run 48107584148). What
  // matters is that the output reaches the file, so the property is "written", not "tee".
  // The installer's own output must reach the file. Checking the step for `>> "$INSTALL_LOG"`
  // anywhere was too weak: the status echoes carry the same redirect, so removing it from the
  // installer left the check green.
  const installerLines = install.split('\n').filter(line => line.includes('playwright@1.55.1 install'));
  if (installerLines.length !== 1) {
    problems.push(`expected one installer invocation, found ${installerLines.length}`);
  } else if (!installerLines[0].includes('>> "$INSTALL_LOG"')) {
    problems.push('install output is not written to the install log');
  }
  if (!install.includes('cat "$INSTALL_LOG"')) {
    problems.push('the install log is never printed, so a step failure shows nothing');
  }
  const create = install.indexOf(': > "$INSTALL_LOG"');
  const installer = install.indexOf('playwright@1.55.1 install');
  if (create === -1 || installer === -1 || create > installer) {
    problems.push('install log is not created before the installer starts');
  }
  for (const line of install.split('\n')) {
    if (line.trim().startsWith('#') || !line.includes('timeout')) continue;
    if (line.includes('|')) problems.push('the bounded installer is piped, so the bound does not hold');
  }
  // DEF-04's rule was "do not mask a failure". A bounded retry is not masking: every attempt writes
  // to the same log, and exhausting the attempts still exits non-zero with an ::error::. What stays
  // forbidden is continue-on-error and a retry whose exhaustion does not fail the step.
  if (install.includes('continue-on-error')) {
    problems.push('install step must not be masked by continue-on-error');
  }
  // The exhaustion message is matched by name, not by "the step contains an ::error::": the webkit
  // refusal below also emits one, and a check that passes because some unrelated annotation exists is
  // the vacuous kind this file keeps getting called out for.
  if (/INSTALL_ATTEMPTS/.test(install) && !install.includes('::error::could not install')) {
    problems.push('a bounded retry must still fail the step when the attempts are exhausted');
  }
  // DEF-04 (2026-12-16): the no-deps fallback is only safe for engines whose system libraries ship in
  // the runner image. Webkit is not one of them -- an install without --with-deps produced a MiniBrowser
  // that died on libwayland-server.so.0, and the failure surfaced ten minutes later inside the learning
  // shard as `Target page, context or browser has been closed`. The step must refuse that combination and
  // say why, instead of handing a broken browser to a suite that will be blamed for it.
  const fallback = install.indexOf("DEPS=''");
  const webkitGuard = install.search(/=\s*webkit\s*\]/);
  if (fallback === -1) {
    problems.push('the no-deps fallback is missing, so a locked apt blocks every engine');
  } else if (webkitGuard === -1 || webkitGuard > fallback) {
    problems.push('webkit must be refused before the no-deps fallback is taken');
  }
  if (upload === null) {
    problems.push('install log upload step is missing');
  } else {
    if (!/^\s+if: always\(\)\s*$/m.test(upload)) problems.push('install log upload must run on every outcome (always())');
    if (!upload.includes('path: ${{ runner.temp }}/install-${{ matrix.browser }}.log')) {
      problems.push('upload path does not match the log written by the install step');
    }
    if (!/if-no-files-found: (warn|error)/.test(upload)) problems.push('upload must declare how a missing file is handled');
  }
  return problems;
}

test('DEF-04: the shipped workflow keeps the install log and its upload', () => {
  assert.deepEqual(checkInstallLog(workflow), []);
});

test('DEF-04 negative control: removing the log from the install step is detected', () => {
  // Plain string removal: the escaping needed for these patterns inside a RegExp literal is the
  // kind of thing that silently mutates nothing, and a control that mutates nothing proves nothing.
  const broken = workflow.split('>> "$INSTALL_LOG" 2>&1').join('');
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('install output') || p.includes('not created')));
});

test('DEF-04 negative control: an upload that skips on cancel is detected', () => {
  const upload = stepBlock(workflow, UPLOAD);
  const broken = workflow.replace(upload, upload.replace('if: always()', 'if: success()'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('every outcome')));
});

test('DEF-04 negative control: a piped bounded installer is detected', () => {
  const install = stepBlock(workflow, INSTALL);
  const broken = workflow.replace(install, install.replace('>> "$INSTALL_LOG" 2>&1', '2>&1 | tee -a "$INSTALL_LOG"'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('piped')), checkInstallLog(broken).join('; '));
});

test('DEF-04 negative control: a retry that swallows its failure is detected', () => {
  const install = stepBlock(workflow, INSTALL);
  const broken = workflow.replace(install, install.replace('echo "::error::could not install', 'echo "::warning::could not install'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('exhausted')), checkInstallLog(broken).join('; '));
});

test('DEF-04 negative control: a masked installer is detected', () => {
  const install = stepBlock(workflow, INSTALL);
  const broken = workflow.replace(install, install.replace('        run: |', '        continue-on-error: true\n        run: |'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('must not be masked')));
});
test('DEF-04 negative control: dropping the webkit refusal is detected', () => {
  const install = stepBlock(workflow, INSTALL);
  const from = install.indexOf('              if [ "${{ matrix.browser }}" = webkit ]; then');
  const to = install.indexOf("              DEPS=''");
  assert.ok(from !== -1 && to > from, 'the guard is present to be removed');
  const broken = workflow.replace(install, install.slice(0, from) + install.slice(to));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('webkit must be refused')), checkInstallLog(broken).join('; '));
});
