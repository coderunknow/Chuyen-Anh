// The exercise a word was missed in, and the exercise it is asked again in.
//
// A re-practice session exists to practise what went wrong. Asking a word
// that was missed in a spelling question as a multiple-choice question
// measures something else, so the exercise identity has to survive the
// session that recorded it. It did not: the generated question knew its own
// exercise, but the recorded turn took the exercise from the queue item,
// which a classic session never fills in - so every classic turn was
// recorded as "no exercise", the summary could not name what kind of
// question the learner got wrong, and the re-practice session fell back to
// the classic rotation for every word.
//
// These tests pin:
//   * the attribution: the exercise of the question that was actually asked
//     reaches the recorded turn, for a classic session and for a planned
//     one;
//   * the re-practice: a word is asked again in the exercise it was missed
//     in, when that exercise is still switched on and can still be built;
//   * the degradation: a word whose exercise can no longer be used is still
//     asked, in another exercise, and the learner is told;
//   * the board: a word missed on a matching board cannot be asked again as
//     a board, and that is not a degradation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { createSessionFlow } = await import(url('app/session-flow.js'));
const { planReviewSession } = await import(url('domain/session-plan.js'));
const { missedExerciseMap } = await import(url('domain/session-results.js'));
const { ensureProgress } = await import(url('domain/scheduler.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));
const { reviewExerciseNotice } = await import(url('i18n/english-ui.js'));

const VOCAB = [
  { id: 'w1', word: 'lantern', pos: 'noun', meaning: 'ngọn đèn' },
  { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' },
  { id: 'w3', word: 'pebble', pos: 'noun', meaning: 'sỏi' },
  { id: 'w4', word: 'anchor', pos: 'noun', meaning: 'neo' }
];
// The counts decide the classic rotation: w1 is asked a recognition question,
// w2 a spelling question (0 + 2 = 2), w3 a recall question (1 + 0 = 1).
const PROGRESS = {
  w1: { id: 'w1', state: 'review', correctCount: 2, wrongCount: 1, nextReview: 1, interval: 3, ease: 2.5, difficulty: 0.4 },
  w2: { id: 'w2', state: 'weak', correctCount: 0, wrongCount: 2, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.6 },
  w3: { id: 'w3', state: 'learning', correctCount: 1, wrongCount: 0, nextReview: 1, interval: 1, ease: 2.5, difficulty: 0.5 },
  w4: { id: 'w4', state: 'review', correctCount: 3, wrongCount: 0, nextReview: 1, interval: 5, ease: 2.5, difficulty: 0.3 }
};

function harness({ language = 'vi', exercises = { mc_en_vi: true, mc_vi_en: true, fill_en: true }, poolIds = null, deck = null } = {}) {
  // The deck the session is asked from. A word that left the CEFR filter is
  // not in the pool any more, and the re-practice request may still name it.
  const vocab = deck || VOCAB;
  const pool = poolIds ? vocab.filter(entry => poolIds.includes(entry.id)) : vocab;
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
    studyConfig: { timed: false, timerMinutes: 0, size: 20, groups: {}, focus: 'mixed', exercises },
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
  const storage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
  const actions = {
    toast: (message, type = 'info') => { toasts.push({ message, type }); },
    renderShell: () => {},
    renderFlashcard: () => {},
    updateStreak: () => {},
    persist: () => {},
    recordTelemetry: () => {},
    stats: () => ({ total: 0, eligible: 0, due: 0, new: 0, weak: 0, mastered: 0, accuracy: 0 }),
    cefrDeck: () => pool,
    cefrEmptyMessage: () => '',
    studyPoolIds: () => new Set(pool.map(entry => entry.id)),
    deck: vocab,
    noteProgressChange: () => {}
  };
  const flow = createSessionFlow({
    state,
    derived: { root: { querySelector: () => null }, deck: vocab, storage },
    actions
  });
  return { flow, state, toasts };
}

// A classic session: one word in the queue, no exercise planned for it.
function classicTurn(h, id) {
  const progress = h.state.progress[id];
  h.state.session = [{ vocab: VOCAB.find(entry => entry.id === id), progress }];
  h.state.sessionStats = {
    total: 1, correct: 0, wrong: 0, practiceTotal: 0, practiceCorrect: 0, practiceWrong: 0,
    consolidationTotal: 0, consolidationCorrect: 0, consolidationWrong: 0,
    completedTurns: 0, turnSeq: 0, startedAt: Date.now(), mode: 'due', queued: 1,
    timed: false, timeLimit: 0, results: []
  };
  h.flow.nextQuestion();
  return h.state.question;
}

/* ------------------------------------------------------------- the attribution */

test('a classic turn records the exercise of the question that was asked', () => {
  const h = harness();
  const question = classicTurn(h, 'w2');
  assert.equal(question.exercise, 'fill_en', 'the classic rotation asked w2 as a spelling question');
  h.flow.handleAnswer(null, true);
  const results = h.state.sessionStats.results;
  assert.equal(results.length, 1);
  assert.equal(results[0].exercise, 'fill_en',
    'the recorded turn carries the exercise the learner actually met');
  assert.notEqual(results[0].exercise, '', 'the exercise is never empty for a generated question');
});

test('every classic exercise reaches the record, not just one of them', () => {
  // w1 is asked a recognition question, w3 a recall question, w2 a spelling one.
  for (const [id, exercise] of [['w1', 'mc_en_vi'], ['w3', 'mc_vi_en'], ['w2', 'fill_en']]) {
    const h = harness();
    const question = classicTurn(h, id);
    assert.equal(question.exercise, exercise, `${id} is asked as ${exercise}`);
    h.flow.handleAnswer(null, false);
    assert.equal(h.state.sessionStats.results[0].exercise, exercise,
      `${id} is recorded as ${exercise}`);
  }
});

test('a word with no recorded exercise is not in the missed-exercise map', () => {
  const results = [
    { id: 'w1', word: 'lantern', meaning: 'ngọn đèn', pos: 'noun', exercise: 'fill_en', correct: false },
    { id: 'w2', word: 'harbour', meaning: 'cảng', pos: 'noun', exercise: '', correct: false },
    { id: 'w3', word: 'pebble', meaning: 'sỏi', pos: 'noun', exercise: 'mc_en_vi', correct: true }
  ];
  assert.deepEqual(missedExerciseMap(results), { w1: 'fill_en' },
    'only the missed words that carry an exercise are in the map');
});

/* -------------------------------------------------------------- the re-practice */

test('a word is asked again in the exercise it was missed in', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, ['w1', 'w2'], {
    missedExercises: { w1: 'fill_en', w2: 'mc_en_vi' },
    exercises: { mc_en_vi: true, fill_en: true }
  });
  assert.deepEqual(plan.sameExercise, ['w1', 'w2']);
  assert.deepEqual(plan.degraded, [], 'nothing had to be degraded');
  assert.equal(plan.selected[0].exercise, 'fill_en');
  assert.equal(plan.selected[0].exercisePlanned, true);
  assert.equal(plan.selected[1].exercise, 'mc_en_vi');
});

test('the re-practice session really asks the question in that exercise', () => {
  const h = harness();
  h.flow.startReviewSession(['w2'], { w2: 'fill_en' });
  assert.equal(h.state.session.length, 1);
  assert.equal(h.state.session[0].exercise, 'fill_en');
  assert.equal(h.state.question.exercise, 'fill_en',
    'the question on screen is the exercise the word was missed in');
  assert.deepEqual(h.state.sessionStats.exerciseCounts, { fill_en: 1 });
});

test('an exercise the learner switched off is not asked again', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, ['w1'], {
    missedExercises: { w1: 'fill_en' },
    exercises: { mc_en_vi: true, fill_en: false }
  });
  assert.deepEqual(plan.sameExercise, []);
  assert.deepEqual(plan.degraded, ['w1'], 'the word is degraded, not dropped');
  assert.equal(plan.selected.length, 1, 'the word is still asked');
  assert.equal(plan.selected[0].exercise, 'mc_en_vi',
    'it is asked in another exercise, not the one it was missed in');
  assert.equal(plan.selected[0].exercisePlanned, true);
});

test('a degraded word is really asked in a different exercise', () => {
  // The word was missed in a spelling question and the learner has switched
  // that exercise off. The question on screen must be a different exercise:
  // the classic rotation can land on the spelling question again, and the
  // report says the exercise changed.
  //
  // w3 is asked a recall question by the classic rotation (1 + 0 = 1), so a
  // word that is only asked "in another exercise" by the rotation would be
  // asked in mc_vi_en. The planner names the exercise instead: one the
  // learner has switched on and the word can be built in.
  const h = harness({ exercises: { mc_en_vi: true, fill_en: false } });
  h.flow.startReviewSession(['w3'], { w3: 'fill_en' });
  assert.equal(h.state.session.length, 1);
  assert.notEqual(h.state.question.exercise, 'fill_en',
    'the word is not asked in the exercise it was missed in');
  assert.equal(h.state.question.exercise, 'mc_en_vi',
    'the word is asked in the exercise the planner named');
});

test('a word whose exercise cannot be built is asked in another exercise too', () => {
  // A deck of one word has no distractor, so the recognition exercise cannot
  // be built for it. The rotation must not ask it in that exercise again.
  const alone = [VOCAB[0]];
  const plan = planReviewSession(alone, PROGRESS, ['w1'], {
    missedExercises: { w1: 'mc_en_vi' },
    exercises: { mc_en_vi: true }
  });
  assert.deepEqual(plan.degraded, ['w1']);
  assert.equal(plan.selected.length, 1, 'the word is still in the session');
  assert.equal(plan.selected[0].exercise, undefined,
    'no other exercise can be built for the word');
  assert.equal(plan.selected[0].exerciseAvoid, 'mc_en_vi',
    'the rotation is told to skip the exercise the word was missed in');
});

test('an exercise the word can no longer be built in degrades, and the word is still asked', () => {
  // A deck of one word has no distractor, so no recognition question can be
  // built for it any more.
  const alone = [VOCAB[0]];
  const plan = planReviewSession(alone, PROGRESS, ['w1'], {
    missedExercises: { w1: 'mc_en_vi' },
    exercises: { mc_en_vi: true }
  });
  assert.deepEqual(plan.sameExercise, []);
  assert.deepEqual(plan.degraded, ['w1']);
  assert.equal(plan.selected.length, 1, 'the word is still in the session');
});

test('a word missed on a matching board is asked again, and that is not a degradation', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, ['w1'], {
    missedExercises: { w1: 'match' },
    exercises: { mc_en_vi: true, match: true }
  });
  assert.deepEqual(plan.degraded, [], 'a board cannot be rebuilt for one word, so nothing is degraded');
  assert.deepEqual(plan.rotated, ['w1']);
  assert.equal(plan.selected[0].exercise, undefined);
});

test('a word with no recorded exercise is asked in the classic rotation', () => {
  const plan = planReviewSession(VOCAB, PROGRESS, ['w1'], { exercises: { mc_en_vi: true } });
  assert.deepEqual(plan.sameExercise, []);
  assert.deepEqual(plan.degraded, []);
  assert.deepEqual(plan.rotated, ['w1']);
});

/* ---------------------------------------------------------------- the report */

test('the learner is told when a word had to be asked in another exercise', () => {
  const h = harness({ exercises: { mc_en_vi: true, fill_en: false } });
  h.flow.startReviewSession(['w2'], { w2: 'fill_en' });
  const report = h.toasts.find(entry => /dạng bài khác/.test(entry.message));
  assert.ok(report, `the change of exercise is reported: ${JSON.stringify(h.toasts)}`);
  assert.match(report.message, /^1 từ/);
  assert.equal(h.state.sessionStats.reviewFallback, 1, 'the count is kept with the session counters');
});

test('nothing is reported when every word is asked in the same exercise', () => {
  const h = harness();
  h.flow.startReviewSession(['w2'], { w2: 'fill_en' });
  assert.deepEqual(h.toasts, [], 'no notice is invented');
  assert.equal(h.state.sessionStats.reviewFallback, undefined);
  assert.equal(h.state.sessionStats.reviewSameExercise, 1);
});

test('the notice is empty when nothing was degraded', () => {
  assert.equal(reviewExerciseNotice(0), '');
  assert.equal(reviewExerciseNotice(-1), '');
  assert.equal(reviewExerciseNotice(null), '');
  assert.equal(reviewExerciseNotice('not a number'), '');
});

test('the notice is written in the language the learner is reading', () => {
  assert.equal(reviewExerciseNotice(1, 'en'),
    '1 of the words you asked to review is asked again in a different exercise, because the one you missed is no longer available.');
  assert.equal(reviewExerciseNotice(3, 'en'),
    '3 of the words you asked to review are asked again in a different exercise, because the one you missed is no longer available.');
  assert.match(reviewExerciseNotice(1, 'vi'), /^1 từ được hỏi lại bằng dạng bài khác/);
});

/* ----------------------------------------------------------- both notices at once */

test('a request that omits a word and degrades another reports both in one toast', () => {
  // The interface shows one toast at a time: a second toast replaces the
  // first. Two separate notices meant the learner heard about the exercise
  // and never heard about the word that was left out.
  const h = harness({ exercises: { mc_en_vi: true, fill_en: false }, poolIds: ['w1', 'w2'] });
  h.flow.startReviewSession(['w1', 'w3'], { w1: 'fill_en' });
  assert.equal(h.toasts.length, 1, 'one toast carries both notices');
  const message = h.toasts[0].message;
  assert.match(message, /từ đã yêu cầu ôn lại/, 'the omission is reported');
  assert.match(message, /dạng bài khác/, 'the change of exercise is reported');
  assert.equal(h.state.sessionStats.reviewOmitted, 1);
  assert.equal(h.state.sessionStats.reviewFallback, 1);
});

test('a request that only degrades reports one notice', () => {
  const h = harness({ exercises: { mc_en_vi: true, fill_en: false } });
  h.flow.startReviewSession(['w1'], { w1: 'fill_en' });
  assert.equal(h.toasts.length, 1);
  assert.match(h.toasts[0].message, /dạng bài khác/);
  assert.doesNotMatch(h.toasts[0].message, /từ đã yêu cầu ôn lại/);
});

/* ------------------------------------------------------------- the breakdown */

test('the exercise breakdown counts every word the session asked', () => {
  // w1 has no recorded exercise, so it is asked by the classic rotation. The
  // plan cannot name the exercise it gets, so the breakdown is counted from
  // the turns that were actually asked.
  const h = harness();
  h.flow.startReviewSession(['w1']);
  h.flow.handleAnswer(null, false);
  h.flow.finishSession();
  assert.deepEqual(h.state.sessionSummary.exerciseCounts, { mc_en_vi: 1 },
    'the word the plan could not name is counted in the breakdown');
});

test('the breakdown counts a planned word in the exercise it was asked in', () => {
  const h = harness();
  h.flow.startReviewSession(['w2'], { w2: 'fill_en' });
  h.flow.handleAnswer(null, true);
  h.flow.finishSession();
  assert.deepEqual(h.state.sessionSummary.exerciseCounts, { fill_en: 1 });
});

test('a word that cannot be typed is not asked in the missed exercise through a fallback', () => {
  // The headword cannot be typed, so the spelling card falls back to the
  // recall card - and the recall card is the exercise the word was missed
  // in. The report says the exercise changed, so the word must be asked in
  // another one.
  const deck = [
    { id: 'w1', word: 'Rear its (ugly) head', pos: 'noun', meaning: 'ngẩng đầu lên' },
    { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' }
  ];
  const h = harness({ deck, exercises: { fill_en: true } });
  h.flow.startReviewSession(['w1'], { w1: 'mc_vi_en' });
  assert.equal(h.state.session.length, 1);
  assert.notEqual(h.state.question.exercise, 'mc_vi_en',
    'the word is not asked in the exercise it was missed in');
});

test('the breakdown counts a question that was displayed and never graded', () => {
  // The timed session expires while the question is on screen. The word is
  // part of the session, so the breakdown must count the exercise it was
  // displayed in.
  const h = harness();
  h.flow.startReviewSession(['w2'], { w2: 'fill_en' });
  h.flow.finishSession({ expired: true });
  assert.deepEqual(h.state.sessionSummary.exerciseCounts, { fill_en: 1 },
    'the displayed question is counted in the breakdown');
});

test('the summary counts how many of each exercise were right', () => {
  const h = harness();
  h.flow.startReviewSession(['w1', 'w2']);
  h.flow.handleAnswer(null, false);   // w1 is wrong
  h.flow.nextQuestion();
  h.flow.handleAnswer(null, true);    // w2 is right
  h.flow.finishSession();
  const summary = h.state.sessionSummary;
  assert.deepEqual(summary.exerciseCounts, { mc_en_vi: 1, mc_vi_en: 1 },
    'each word is counted in the exercise it was asked in');
  assert.deepEqual(summary.exerciseCorrect, { mc_en_vi: 0, mc_vi_en: 1 },
    'the right answers are counted with them');
});
