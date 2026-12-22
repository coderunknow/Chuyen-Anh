// The browser-install retry in .github/workflows/ci.yml waits for apt before each --with-deps
// attempt. A timed-out first attempt can leave apt locked while its package operation finishes;
// the bounded wait must let the retry continue with system dependencies rather than refusing
// WebKit immediately or installing it without the libraries it needs.
//
// These tests take the workflow's own `run:` text out of ci.yml, substitute the GitHub expressions,
// and execute it against stubbed `sudo`/`fuser`/`npx`/`timeout`/`sleep`, so what is tested is the
// shell CI will actually run rather than a re-implementation of it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORKFLOW = fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url));
const workflow = readFileSync(WORKFLOW, 'utf8');
const INSTALL = 'Install ${{ matrix.browser }} for Playwright';
const exists = p => existsSync(p);

// The `run: |` body of one step, de-indented to a standalone script.
function runScript(text, name, browser) {
  const start = text.indexOf(`      - name: ${name}`);
  assert.notEqual(start, -1, `step ${name} is present`);
  const next = text.indexOf('\n      - name:', start + 1);
  const block = text.slice(start, next === -1 ? undefined : next);
  const marker = '        run: |\n';
  const body = block.slice(block.indexOf(marker) + marker.length);
  return body
    .split('\n')
    .map(line => (line.startsWith('          ') ? line.slice(10) : line))
    .join('\n')
    .split('${{ matrix.browser }}').join(browser)
    .split('${{ matrix.part }}').join('1');
}

// Runs the workflow's script with every external command it needs stubbed out. The stubs are
// prepended, so the extracted text is executed verbatim underneath them.
function runInstall({
  browser,
  aptLocked,
  failFirstAttempt = true,
  lockAfterFirstAttempt = false,
  releaseAfterWaits = 0,
}) {
  const dir = mkdtempSync(path.join(tmpdir(), 'ci-install-retry-'));
  const log = path.join(dir, 'install.log');
  const calls = path.join(dir, 'calls.log');
  const stubs = `
APT_LOCKED=${aptLocked ? 1 : 0}
FAIL_FIRST=${failFirstAttempt ? 1 : 0}
LOCK_AFTER_FIRST=${lockAfterFirstAttempt ? 1 : 0}
RELEASE_AFTER_WAITS=${releaseAfterWaits}
WAIT_SLEEPS=0
INSTALL_LOG=${JSON.stringify(log)}
CALLS=${JSON.stringify(calls)}
INSTALL_ATTEMPTS=2
INSTALL_ATTEMPT_SECONDS=135
INSTALL_WAIT_PROBES=3
INSTALL_RETRY_WAIT_PROBES=25
INSTALL_WAIT_SECONDS=0
sudo() { "$@"; }
fuser() { [ "$APT_LOCKED" = 1 ]; }
sleep() {
  if [ "$APT_LOCKED" = 1 ] && [ "$1" = "$INSTALL_WAIT_SECONDS" ]; then
    WAIT_SLEEPS=$((WAIT_SLEEPS + 1))
    if [ "$RELEASE_AFTER_WAITS" -gt 0 ] && [ "$WAIT_SLEEPS" -ge "$RELEASE_AFTER_WAITS" ]; then
      APT_LOCKED=0
    fi
  fi
}
date() { echo 2026-12-19T00:00:00Z; }
timeout() { shift 3; "$@"; }
NPX_COUNT=0
npx() {
  NPX_COUNT=$((NPX_COUNT + 1))
  echo "$*" >> "$CALLS"
  if [ "$FAIL_FIRST" = 1 ] && [ "$NPX_COUNT" -eq 1 ]; then
    if [ "$LOCK_AFTER_FIRST" = 1 ]; then APT_LOCKED=1; fi
    return 1
  fi
  return 0
}
`;
  const script = path.join(dir, 'install.sh');
  writeFileSync(script, stubs + runScript(workflow, INSTALL, browser), 'utf8');
  const result = spawnSync('bash', [script], { encoding: 'utf8' });
  return {
    status: result.status,
    stdout: result.stdout || '',
    stderr: result.stderr || '',
    log: exists(log) ? readFileSync(log, 'utf8') : '',
    calls: exists(calls) ? readFileSync(calls, 'utf8').trim().split('\n').filter(Boolean) : [],
  };
}

test('ci install: a first attempt that fails while apt is free retries with --with-deps', () => {
  const run = runInstall({ browser: 'webkit', aptLocked: false, failFirstAttempt: true });
  assert.equal(run.status, 0, `the second attempt must be allowed to run:\n${run.stdout}${run.stderr}`);
  assert.equal(run.calls.length, 2, 'both installer invocations happened');
  assert.match(run.log, /install attempt 2 started/, 'the retry actually started');
  assert.ok(run.calls[1].includes('--with-deps'),
    `the retry kept its system packages: ${run.calls[1]}`);
  assert.equal(run.log.includes('webkit needs its system packages'), false,
    'no apt-lock refusal for an apt that was never locked');
});

test('ci install: retry waits for the first timed-out apt operation before installing WebKit', () => {
  const run = runInstall({
    browser: 'webkit',
    aptLocked: false,
    failFirstAttempt: true,
    lockAfterFirstAttempt: true,
    releaseAfterWaits: 20,
  });
  assert.equal(run.status, 0, `the retry should wait for apt to clear:\n${run.stdout}${run.stderr}`);
  assert.equal(run.calls.length, 2, 'the retry ran after apt became available');
  assert.ok(run.calls[1].includes('--with-deps'),
    `WebKit must keep its system packages on retry: ${run.calls[1]}`);
  assert.match(run.log, /apt lock held, waiting/,
    'the retry waited for the lock rather than refusing immediately');
  assert.equal(run.log.includes('webkit needs its system packages'), false);
});

test('ci install: a genuinely locked apt still refuses webkit before the no-deps fallback', () => {
  // The other half of the same decision: the refusal has to survive the fix, and it has to fire
  // because of the probe rather than because of the attempt number.
  const run = runInstall({ browser: 'webkit', aptLocked: true, failFirstAttempt: true });
  assert.equal(run.status, 1, 'a webkit without its system packages is never handed to a suite');
  assert.match(run.stdout + run.stderr, /webkit needs its system packages/);
  assert.equal(run.calls.length, 0, 'nothing is installed once the refusal is reached');
});

test('ci install: a locked apt on chromium still falls back to a no-deps install', () => {
  const run = runInstall({ browser: 'chromium', aptLocked: true, failFirstAttempt: true });
  assert.equal(run.status, 0, `chromium does not need apt:\n${run.stdout}${run.stderr}`);
  assert.equal(run.calls.length, 2, 'both attempts ran');
  assert.ok(run.calls.every(line => !line.includes('--with-deps')),
    'the no-deps fallback is taken when, and only when, the probe reports a lock');
  assert.match(run.log, /apt unavailable or locked/);
});

test('ci install: the retry allows a longer bounded apt wait', () => {
  const script = runScript(workflow, INSTALL, 'webkit');
  const code = script.split('\n').filter(line => !line.trim().startsWith('#')).join('\n');
  assert.match(code, /if ! apt_free; then/, 'the branch is gated on the probe function');
  assert.match(code, /INSTALL_RETRY_WAIT_PROBES/,
    'the retry has a separately bounded wait for the prior apt operation');
  assert.match(code, /apt lock held, waiting for retry/,
    'the extended wait remains observable');
  assert.equal(code.includes('exit 1') && code.includes('webkit needs its system packages'), true,
    'the webkit refusal survives if apt does not clear');
});
