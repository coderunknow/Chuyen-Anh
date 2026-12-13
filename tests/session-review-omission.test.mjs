// What a re-practice request became.
//
// The session summary offers to ask the words the learner just missed again.
// That request names words, and the pool can refuse some of them: a word
// that left the CEFR filter, or one whose stored record is gone, cannot be
// asked. The session flow promised to report how many were left out - in its
// own comment - and did not: the learner got a shorter session and no
// explanation. The re-practice session also had no name of its own, so the
// live header and the summary both fell back to the generic "Phiên học".
//
// These tests pin:
//   * the plan: the requested words, the ones the pool could serve, and the
//     count of those it could not;
//   * the report: the count is shown when the session starts and carried into
//     the summary, where it stays readable after the toast is gone;
//   * the label: the re-practice session has its own name, and the English
//     interface has a name for it too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createSessionFlow } = await import(url('app/session-flow.js'));
const { planReviewSession } = await import(url('domain/session-plan.js'));
const { sessionModeLabel } = await import(url('core/constants.js'));
const { ensureProgress } = await import(url('domain/scheduler.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));
const { reviewOmittedNotice, translateUiText } = await import(url('i18n/english-ui.js'));

/* ------------------------------------------------------------------- the plan */

const VOCAB = [
  { id: 'w1', word: 'lantern', pos: 'noun', meaning: 'ngọn đèn' },
  { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' },
  { id: 'w3', word: 'pebble', pos: 'noun', meaning: 'sỏi' },
  { id: 'w4', word: 'anchor', pos: 'noun', meaning: 'neo' }
];
const PROGRESS = {
  w1: { id: 'w1', state: 'review', correctCount: 2, wrongCount: 1, nextReview: 1, interval: 3, ease: 2.5, difficulty: 0.4 },
  w2: { id: 'w2', state: 'weak', correctCount: 0, wrongCount: 2, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.6 },
  w3: { id: 'w3', state: 'learning', correctCount: 1, wrongCount: 0, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.5 },
  w4: { id: 'w4', state: 'review', correctCount: 3, wrongCount: 0, nextReview: 1, interval: 5, ease: 2.5, difficulty: 0.3 }
};

test('the plan reports how many of the requested words the pool could not serve', () => {
  // w3 left the pool: it is still requested, but it is not there any more.
  const plan = planReviewSession(VOCAB.filter(entry => entry.id !== 'w3'), PROGRESS, ['w1', 'w3', 'w2']);
  assert.deepEqual(plan.requested, ['w1', 'w3', 'w2'], 'the request is kept as it was made');
  assert.deepEqual(plan.selected.map(item => item.vocab.id), ['w1', 'w2'], 'the session holds the words the pool can serve');
  assert.equal(plan.omitted, 1, 'the word that left the pool is counted as left out');
});

test('a word asked for twice is one word, so it is not counted as two omissions', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, ['w1', 'w1', 'w2']);
  assert.deepEqual(plan.requested, ['w1', 'w2']);
  assert.equal(plan.omitted, 0);
});

test('a request for nothing plans nothing and omits nothing', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, []);
  assert.deepEqual(plan.requested, []);
  assert.deepEqual(plan.selected, []);
  assert.equal(plan.omitted, 0);
});

/* -------------------------------------------------------------- the report */

function harness({ poolIds = null, language = 'vi' } = {}) {
  const progress = ensureProgress({}, VOCAB);
  for (const [id, record] of Object.entries(PROGRESS)) progress[id] = { ...progress[id], ...record };
  const toasts = [];
  const state = {
    session: null,
    sessionBadges: [],
    skippedIds: new Set(),
    sessionXpStart: 0,
    sessionStats: null,
    sessionSummary: null,
    view: 'learn',
    progress,
    favorites: new Set(),
    flagged: new Set(),
    history: [],
    streak: { current: 0, best: 0, lastDay: null },
    seenBadges: new Set(),
    prefs: { ...DEFAULT_PREFS },
    studyConfig: { timed: false, timerMinutes: 0, size: 20, groups: {}, focus: 'mixed', exercises: { mc_en_vi: true, mc_vi_en: true, fill_en: true } },
    presentation: { meanings: 'show' },
    language,
    question: null,
    answered: false,
    revealed: false,
    answerResult: null,
    firstLook: false,
    lastAnswer: null,
    questionStarted: 0
  };
  const pool = () => (poolIds ? VOCAB.filter(entry => poolIds.includes(entry.id)) : VOCAB);
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const actions = {
    toast: (message, type = 'info') => { toasts.push({ message, type }); },
    renderShell: () => {},
    renderFlashcard: () => {},
    updateStreak: () => {},
    persist: () => {},
    recordTelemetry: () => {},
    stats: () => ({ total: 0, eligible: 0, due: 0, new: 0, weak: 0, mastered: 0, accuracy: 0 }),
    cefrDeck: () => pool(),
    cefrEmptyMessage: () => '',
    studyPoolIds: () => new Set(pool().map(entry => entry.id)),
    noteProgressChange: () => {}
  };
  const flow = createSessionFlow({
    state,
    derived: { root: { querySelector: () => null }, deck: VOCAB, storage },
    actions
  });
  return { flow, state, toasts };
}

test('the learner is told how many requested words the session could not serve', () => {
  // w3 left the pool between the summary and the request.
  const h = harness({ poolIds: ['w1', 'w2', 'w4'] });
  h.flow.startReviewSession(['w1', 'w3', 'w2']);
  assert.equal(h.state.session.length, 2, 'the session holds the words the pool can serve');
  assert.equal(h.state.sessionStats.reviewOmitted, 1, 'the omitted count is kept with the session counters');
  const report = h.toasts.filter(entry => /từ đã yêu cầu ôn lại/.test(entry.message));
  assert.equal(report.length, 1, 'the omission is reported once');
  assert.match(report[0].message, /^1 từ/, 'the report names how many words were left out');
});

test('the omitted count reaches the summary, where it outlives the toast', () => {
  const h = harness({ poolIds: ['w1', 'w2', 'w4'] });
  h.flow.startReviewSession(['w1', 'w3', 'w2']);
  h.flow.finishSession();
  assert.equal(h.state.sessionSummary.reviewOmitted, 1,
    'the summary carries the count, so the report is still there after the toast is gone');
});

test('a request the pool can serve in full reports nothing', () => {
  const h = harness();
  h.flow.startReviewSession(['w1', 'w2']);
  assert.equal(h.state.session.length, 2);
  assert.equal(h.state.sessionStats.reviewOmitted, undefined, 'no counter is invented');
  assert.deepEqual(h.toasts, [], 'nothing is reported when nothing was left out');
});

test('a request no word can serve still refuses to start a session', () => {
  const h = harness({ poolIds: ['w4'] });
  h.flow.startReviewSession(['w1', 'w3']);
  assert.equal(h.state.session, null, 'no session is started');
  assert.ok(h.toasts.some(entry => /không còn nằm trong mức CEFR/.test(entry.message)),
    'the learner is told the words are gone, not that the session is shorter');
});

test('a request for nothing says so instead of starting an empty session', () => {
  const h = harness();
  h.flow.startReviewSession([]);
  assert.equal(h.state.session, null);
  assert.ok(h.toasts.some(entry => /Không có từ nào để ôn lại/.test(entry.message)));
});

test('the report is written in the language the learner is reading', () => {
  const h = harness({ poolIds: ['w1', 'w2', 'w4'], language: 'en' });
  h.flow.startReviewSession(['w1', 'w3', 'w2']);
  const report = h.toasts.find(entry => /no longer in the selected CEFR levels/.test(entry.message));
  assert.ok(report, `the report is in English: ${JSON.stringify(h.toasts)}`);
  assert.match(report.message, /^1 of the words you asked to review is no longer/);
});

/* ----------------------------------------------------------------- the label */

test('the re-practice session has a name of its own', () => {
  assert.equal(sessionModeLabel('review'), 'Ôn lại từ sai');
  assert.notEqual(sessionModeLabel('review'), 'Phiên học', 'it is not the generic fallback');
  assert.equal(sessionModeLabel('future-mode'), 'Phiên học', 'an unknown mode still falls back');
});

test('the English interface has a name for the re-practice session', () => {
  assert.equal(translateUiText('Ôn lại từ sai', 'en'), 'Review missed words');
});

/* ------------------------------------------------------------------ the notice */

test('the notice is empty when nothing was left out', () => {
  assert.equal(reviewOmittedNotice(0), '');
  assert.equal(reviewOmittedNotice(-1), '');
  assert.equal(reviewOmittedNotice(null), '');
  assert.equal(reviewOmittedNotice('not a number'), '');
});

test('the notice counts one word and several words differently', () => {
  assert.equal(reviewOmittedNotice(1, 'en'),
    '1 of the words you asked to review is no longer in the selected CEFR levels and did not enter this session.');
  assert.equal(reviewOmittedNotice(3, 'en'),
    '3 of the words you asked to review are no longer in the selected CEFR levels and did not enter this session.');
  assert.match(reviewOmittedNotice(1, 'vi'), /^1 từ đã yêu cầu ôn lại/);
  assert.match(reviewOmittedNotice(3, 'vi'), /^3 từ đã yêu cầu ôn lại/);
});
