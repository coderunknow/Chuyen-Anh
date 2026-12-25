// T-07 (PR #121, P3): the exam copy must describe the practice clock the way DP-37 decided it:
// the duration is DERIVED (60 s per scorable item, not an official duration), section budgets are
// derived pacing, the ticking readout is silent, and hiding the clock still lets it expire.
// The stale "no clock" wording (written before the clock existed) must not come back in either language.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const { EN_UI_TRANSLATIONS } = await import(pathToFileURL(path.join(root, 'src/app/i18n/english-ui.js')).href);
const examSource = readFileSync(path.join(root, 'src/app/exam/exam-view.js'), 'utf8');
const shellSource = readFileSync(path.join(root, 'src/app/app/shell-view.js'), 'utf8');

// Stale wording that DP-37 superseded. Checked against the source (both languages) and the English map.
const STALE = [/không có đồng hồ/i, /\bno clock\b/i, /không có thời gian làm bài/i, /without a clock/i];

// The Vietnamese DP-37 claims, each of which the shipped copy must make, with the English it maps to.
const DP37 = [
  { vi: 'đồng hồ dẫn xuất', en: 'derived clock' },
  { vi: 'không phải thời lượng chính thức', en: 'not an official duration' },
  { vi: 'vẫn tự nộp khi hết giờ', en: 'still auto-submits at the deadline' },
];

test('T-07: the exam copy states the derived clock (not an official duration) in Vietnamese', () => {
  assert.match(examSource, /KHÔNG phải thời lượng thi chính thức/, 'the setup hint must say the duration is not official');
  assert.match(examSource, /Mặc định được suy từ số câu chấm được của đề \(60 giây\/câu\)/, 'the default is derived from scorable items');
  assert.match(examSource, /Chế độ ẩn đồng hồ vẫn tự nộp khi hết giờ/, 'hidden mode still expires');
  assert.match(shellSource, /Phạm vi kho đề/, 'the shell scope panel is still present');
});

test('T-07: every DP-37 claim has an English translation that says the same thing', () => {
  const pairs = Object.entries(EN_UI_TRANSLATIONS);
  for (const claim of DP37) {
    const hit = pairs.find(([vi, en]) => vi.toLowerCase().includes(claim.vi) && en.toLowerCase().includes(claim.en));
    assert.ok(hit, `no English key pairs the Vietnamese "${claim.vi}" with "${claim.en}"`);
  }
});

test('T-07: the stale "no clock" wording is absent from the exam copy in both languages', () => {
  for (const pattern of STALE) {
    assert.doesNotMatch(examSource, pattern, `exam-view.js still carries stale wording ${pattern}`);
    assert.doesNotMatch(shellSource, pattern, `shell-view.js still carries stale wording ${pattern}`);
    for (const [vi, en] of Object.entries(EN_UI_TRANSLATIONS)) {
      assert.doesNotMatch(vi, pattern, `a Vietnamese key carries stale wording: ${vi.slice(0, 60)}`);
      assert.doesNotMatch(en, pattern, `an English value carries stale wording: ${en.slice(0, 60)}`);
    }
  }
});

test('T-07 negative control: a reintroduced "no clock" claim is caught by the stale-wording check', () => {
  const planted = 'Bản này không có đồng hồ và không có giờ làm bài.';
  assert.ok(STALE.some(pattern => pattern.test(planted)), 'the stale-wording pattern set must catch the old claim');
});
