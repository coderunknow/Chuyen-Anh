// Controls for tests/workflow-annotation.cjs — the channel that makes a hosted browser-suite
// failure readable when the Actions log itself cannot be downloaded.
//
// The suite failure that motivated this (WCAG gate, hosted chromium 140, 2026-12-15) produced exactly
// one API-readable annotation: "Process completed with exit code 1". Everything actionable was in a
// log behind a blob host outside the sandbox's network allowlist. A `::error::` workflow command
// becomes an annotation, so the suites now emit one — and this file pins the two ways that could
// silently stop working: the escaping (a raw newline or `%` breaks the command) and the gate on
// `GITHUB_ACTIONS` (local output must stay plain Node text).
import test from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { announceFailure, escapeWorkflowMessage, formatWorkflowError } from './helpers/workflow-annotation.cjs';

test('a browser suite registers its server cleanup before the navigation that can fail', () => {
  // `openPage` binds a listening server, then runs `newPage`, two init scripts, `goto` and a
  // 120 s boot wait. Only once all of that succeeded did it push a closer, so a throw anywhere
  // in between leaked the socket: the process never exits and CI reports a timeout on a run
  // whose assertions had already passed (T35). The order is the property; assert it as order.
  const source = readFileSync(new URL('./browser-speech.cjs', import.meta.url), 'utf8');
  const bound = source.indexOf('const server = await serve(html);');
  const registered = source.indexOf('open.push(closeServer);');
  const navigated = source.indexOf('await page.goto(');
  assert.ok(bound >= 0 && registered >= 0 && navigated >= 0,
    `anchors missing: bound=${bound} registered=${registered} navigated=${navigated}`);
  assert.ok(bound < registered && registered < navigated,
    'the server closer must be registered after the socket opens and before anything that can fail');
  assert.match(source, /let serverClosed = false;/,
    'the closer must be idempotent: the phase close and the finally sweep both reach it');
});

test('a workflow message cannot carry raw line breaks or percent signs', () => {
  // `%` first: escaping it last would re-encode the `%` of the sequences just written.
  assert.equal(escapeWorkflowMessage('a % b\nc\r\nd'), 'a %25 b%0Ac%0D%0Ad');
  assert.equal(escapeWorkflowMessage('plain'), 'plain');
});

test('the annotation names the suite, the assertion and the values that differed', () => {
  const error = Object.assign(new Error('axe could not decide label-content-name-mismatch in "reflow 320px settings"'), {
    expected: [], actual: ['label-content-name-mismatch']
  });
  const line = formatWorkflowError(error, { label: 'a11y-wcag22-gate' });
  assert.match(line, /^a11y-wcag22-gate: axe could not decide label-content-name-mismatch/);
  assert.match(line, /expected \[\], actual \["label-content-name-mismatch"\]/);
  assert.ok(!line.includes('\n'), 'one annotation is one line');
});

test('a long assertion message is truncated rather than dropped', () => {
  const line = formatWorkflowError(new Error('x'.repeat(4000)), { label: 'browser-learning' });
  assert.ok(line.length < 1000, line.length);
  assert.ok(line.startsWith('browser-learning: xxx'));
});

test('nothing is announced outside Actions, and everything is inside it', () => {
  const written = [];
  const error = new Error('a control that renders nothing is still a control');
  assert.equal(announceFailure(error, { label: 'browser-speech', env: {}, write: l => written.push(l) }), false);
  assert.deepEqual(written, [], 'a local run must not print workflow commands');
  assert.equal(announceFailure(error, { label: 'browser-speech', env: { GITHUB_ACTIONS: 'true' }, write: l => written.push(l) }), true);
  assert.deepEqual(written, [`::error::browser-speech: ${error.message}`]);
});

test('an undefined rejection still produces a readable annotation', () => {
  const written = [];
  announceFailure(undefined, { label: 'a11y-wcag22-gate', env: { GITHUB_ACTIONS: 'true' }, write: l => written.push(l) });
  assert.deepEqual(written, ['::error::a11y-wcag22-gate: undefined']);
});

test('the browser suites are wired to the channel', () => {
  // Reading the sources is the only way to check this without a runner: a suite that lost its call
  // would fail hosted with no diagnosable annotation and no test to say so.
  for (const file of ['a11y-wcag22-gate.cjs', 'browser-speech.cjs', 'browser-learning.cjs']) {
    const source = readFileSync(new URL(`./${file}`, import.meta.url), 'utf8');
    // The form matters, not just the load: `require('./x.cjs')` resolves against the *generated
    // shard's* directory, so a plain relative require breaks all fifteen browser jobs with
    // MODULE_NOT_FOUND while `--check` stays green (PR #107, and again on 2026-12-15 with this very
    // helper). Only `path.join(__dirname, 'helpers/…')` is rewritten by scripts/shard_browser_suite.mjs
    // and verified by its require-target check.
    assert.match(source, /require\(path\.join\(__dirname, 'helpers\/workflow-annotation\.cjs'\)\)/,
      `${file} does not load the announcer by a path the shard generator can rewrite`);
    assert.match(source, /announceFailure\(error, \{ label: '[^']+' \}\)/, `${file} does not announce its failure`);
  }
});
