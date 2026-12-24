// T-06 (PR #121, P2): the clock's default duration and the section split must be sized from the SAME
// corrected scorable population the setup screen advertises. The earlier fix covered the setup hint and
// the pacing, but the count-up (elapsed) start path still sized its default from `questions.length`,
// the raw population, so a corrected paper started with a different default than the one advertised.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const source = readFileSync(path.join(here, '..', 'src', 'app', 'exam', 'exam-view.js'), 'utf8');

// The start handler is the one place a duration is chosen from a population; every size read there must
// come from the corrected `scorableIds`, never from the raw question list.
function startHandler() {
  const start = source.indexOf('const startPractice = () => {');
  const end = source.indexOf('region.querySelector(\'#exam-practice-restart\')', start);
  assert.ok(start >= 0 && end > start, 'the start handler must be locatable');
  return source.slice(start, end);
}

test('T-06: the count-up default is sized from the corrected scorable set, not the raw question list', () => {
  const handler = startHandler();
  assert.match(handler, /examAuthenticMinutes\(scorableIds\.size\)/, 'count-up must use the corrected scorable count');
  assert.doesNotMatch(handler, /examAuthenticMinutes\(questions\.length\)/, 'the raw population must not size the default');
});

test('T-06: the setup hint and the start handler read the same corrected population', () => {
  assert.match(source, /const scorableIds = new Set\(\s*examApplyCorrections\(keys, examResults\.corrections/, 'bind side applies corrections');
  assert.match(source, /const scorableCount = effectiveKeys\.filter\(k => k\.scorable !== false\)\.length;/, 'render side counts the corrected keys');
  assert.match(source, /\$\{examTimerSetupMarkup\(L, scorableCount\)\}/, 'the setup hint is sized from scorableCount');
});
