// PR #121 plan P0-01 / P0-02 / P2-03 (owner answers 2026-12-24): the statuses in the register, the matrix, the
// roadmap and the checklist agree with each other and with the owner decisions. This pins the statements
// that were wrong before the audit, so they cannot quietly return.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => readFileSync(path.join(root, rel), 'utf8');
const rows = (text, prefix) => text.split('\n').filter(line => line.startsWith(prefix));

const matrix = read('docs/v1.1.0/PHASE_ACCEPTANCE_MATRIX.md');
const decisions = read('docs/v1.1.0/DECISIONS_PENDING.md');
const roadmap = read('docs/v1.1.0/ROADMAP_V1.1.0.md');
const checklist = read('audit/v100/FINAL_READINESS_CHECKLIST.md');
const privacy = read('PRIVACY.md');

test('the reopened items are not DONE in the matrix (C5, C6, B2, D1)', () => {
  for (const id of ['C5', 'C6', 'B2', 'D1']) {
    const row = rows(matrix, `| **${id}**`)[0] || rows(matrix, `| ${id} `)[0];
    assert.ok(row, `matrix row for ${id} exists`);
    const status = row.split(' | ')[1] || '';
    assert.doesNotMatch(status, /^\*\*DONE\b|^DONE\b/, `${id} is not DONE: ${status.slice(0, 60)}`);
    assert.match(status, /PARTIAL/, `${id} is PARTIAL`);
  }
});

test('GM-02 is reopened in the matrix and in the roadmap', () => {
  assert.match(matrix, /\| \*{0,2}GM-02\*{0,2} \|[^\n]*PARTIAL/);
  assert.match(roadmap, /GM-02[^\n]*reopened 2026-12-24/);
});

test('DP-34 is decided KEEP in the register (summary row and section), not OPEN', () => {
  const row = rows(decisions, '| DP-34 |')[0];
  assert.ok(row, 'DP-34 row exists');
  assert.match(row, /DECIDED — KEEP/);
  assert.doesNotMatch(row, /\bOPEN\b/);
  assert.match(decisions, /## DP-34 .*DECIDED — KEEP/);
});

test('DP-04 records the 4 GB RAM and leaves the API level unknown', () => {
  const row = rows(decisions, '| DP-04 |')[0];
  assert.match(row, /Redmi 13C/);
  assert.match(row, /4 GB RAM/);
  assert.match(row, /API level .*unknown/i);
});

test('A8 is retired and no roadmap phase item names it', () => {
  assert.match(matrix, /\| A8 \| \*\*RETIRED\*\*/);
  assert.doesNotMatch(roadmap, /\bA8\b(?! is retired)/);
});

test('the privacy copy states the write-triggered mechanism, not an automatic 90-day deletion', () => {
  assert.doesNotMatch(privacy, /Records expire after \*\*90 days\*\*\./);
  assert.match(privacy, /There is no scheduled cleanup/);
});

test('the checklist carries the PR #121 reconciliation section outside the generated block', () => {
  const start = checklist.indexOf('## PR #121 status reconciliation (2026-12-24)');
  assert.ok(start > 0, 'section present');
  const end = checklist.indexOf('<!-- readiness-counts:end -->');
  assert.ok(end < start, 'the section sits after the generated markers, so the generator does not overwrite it');
});

test('the owner deferrals are named as deferrals, not passes, in the matrix', () => {
  for (const token of ['OWNER-1a', 'OWNER-2b', 'OWNER-5b', 'OWNER-6', 'DP-39']) {
    assert.match(matrix, new RegExp(token.replace('-', '-')), `${token} recorded`);
  }
  assert.match(matrix, /A2\.4[^\n]*DEFERRED/);
  assert.match(matrix, /F1[^\n]*DEFERRED/);
});
