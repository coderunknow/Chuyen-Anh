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
  if (!install.includes('$INSTALL_LOG') || !install.includes('tee -a')) {
    problems.push('install output is not written to the install log');
  }
  const create = install.indexOf(': > "$INSTALL_LOG"');
  const installer = install.indexOf('playwright@1.55.1 install');
  if (create === -1 || installer === -1 || create > installer) {
    problems.push('install log is not created before the installer starts');
  }
  if (!install.includes('set -o pipefail')) problems.push('a failing installer would be masked by tee');
  if (install.includes('continue-on-error') || /retry/i.test(install)) {
    problems.push('install step must not be masked by continue-on-error or retries');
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
  const broken = workflow.replace(/          : > "\$INSTALL_LOG"\n/, '').replace(/ \| tee -a "\$INSTALL_LOG"/g, '');
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('install output') || p.includes('not created')));
});

test('DEF-04 negative control: an upload that skips on cancel is detected', () => {
  const upload = stepBlock(workflow, UPLOAD);
  const broken = workflow.replace(upload, upload.replace('if: always()', 'if: success()'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('every outcome')));
});

test('DEF-04 negative control: a masked installer is detected', () => {
  const install = stepBlock(workflow, INSTALL);
  const broken = workflow.replace(install, install.replace('        run: |', '        continue-on-error: true\n        run: |'));
  assert.notEqual(broken, workflow, 'the mutation applied');
  assert.ok(checkInstallLog(broken).some(p => p.includes('must not be masked')));
});
