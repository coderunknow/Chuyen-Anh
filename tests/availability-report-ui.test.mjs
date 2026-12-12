// Tests for the availability diagnostic as the interface renders it.
//
// Two surfaces show it:
//   1. The priority summary (before a session starts): WHY these eligible
//      words are not in the session, grouped by the missing requirement.
//   2. The session summary (after one ends): WHICH words were left out, and
//      the reason for each.
//
// The tests here are about the RENDERING, not about the rules (those are
// pinned by tests/availability-report.test.mjs). What matters here is that
// the explanation reaches the learner, is in the learner's language, and does
// not appear when there is nothing to explain.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const load = async (rel) => import(pathToFileURL(path.join(root, rel)).href);

const { availabilityReasonLabel, AVAILABILITY_REASON_LABELS } = await load('src/app/i18n/english-ui.js');

test('every reason code has a label in both languages', () => {
  const codes = Object.keys(AVAILABILITY_REASON_LABELS.vi);
  assert.ok(codes.length >= 6, 'there is a label per reason the report can produce');
  assert.deepEqual(Object.keys(AVAILABILITY_REASON_LABELS.en).sort(), codes.sort(),
    'the two languages describe the same set of reasons');
  for (const code of codes) {
    assert.ok(AVAILABILITY_REASON_LABELS.vi[code], `the Vietnamese label for ${code} is not empty`);
    assert.ok(AVAILABILITY_REASON_LABELS.en[code], `the English label for ${code} is not empty`);
  }
});

test('the label is written in the requested language', () => {
  assert.equal(availabilityReasonLabel('no-cloze-example', 'vi'), 'thiếu câu ví dụ');
  assert.equal(availabilityReasonLabel('no-cloze-example', 'en'), 'no example sentence');
});

test('an unknown reason code still renders as text, not as undefined', () => {
  const label = availabilityReasonLabel('a-code-that-does-not-exist', 'en');
  assert.ok(label && label !== 'undefined' && label !== 'null', `the fallback rendered as ${label}`);
  assert.equal(label, 'a-code-that-does-not-exist');
});

test('the Vietnamese and English labels never collide', () => {
  const vi = Object.values(AVAILABILITY_REASON_LABELS.vi);
  const en = Object.values(AVAILABILITY_REASON_LABELS.en);
  assert.equal(new Set([...vi, ...en]).size, vi.length + en.length,
    'no label is used for two different reasons');
});
