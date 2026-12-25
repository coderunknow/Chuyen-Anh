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
const { generateQuestion, EXERCISE_TO_MODE } = await import(url('domain/masks.js'));
const { missedExerciseMap } = await import(url('domain/session-results.js'));
const { ensureProgress } = await import(url('domain/scheduler.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));
const { reviewExerciseNotice, reviewDroppedNotice, reviewStartNotice } = await import(url('i18n/english-ui.js'));

const VOCAB = [
  { id: 'w1', word: 'lantern', pos: 'noun', meaning: 'ngọn đèn' },
  { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' },
  { id: 'w3', word: 'pebble', pos: 'noun', meaning: 'sỏi' },
  { id: 'w4', word: 'anchor', pos: 'noun', meaning: 'neo' },
  // Two more words, so that a pool of four can offer the three distractors
  // a recognition question needs. A real deck has thousands of them.
  { id: 'w5', word: 'timetable', pos: 'noun', meaning: 'bảng giờ' },
  { id: 'w6', word: 'wharf', pos: 'noun', meaning: 'bến tàu' }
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
  const speechCancels = { count: 0 };
  const actions = {
    // PR #120, T16: the cancel lives at the TRANSITION boundary, not in the view wrappers,
    // because keyboard Enter/Space, sprint auto-advance and `returnToSkipped` all reach the
    // controller directly. The counter is how the test below proves it is reached.
    cancelSpeech: () => { speechCancels.count += 1; },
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
  return { flow, state, toasts, speechCancels };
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

test('a word with no exercise left is left out of the review', () => {
  // A deck of one word has no distractor, so the recognition exercise cannot
  // be built for it. The learner has that exercise switched on and every
  // other one off, so there is nothing left to ask the word in: it is left
  // out of the review, and the plan says which word it was and why.
  const alone = [VOCAB[0]];
  const plan = planReviewSession(alone, PROGRESS, ['w1'], {
    missedExercises: { w1: 'mc_en_vi' },
    exercises: { mc_en_vi: true }
  });
  assert.deepEqual(plan.degraded, [], 'the word was not degraded, it was left out');
  assert.deepEqual(plan.selected, [], 'the word is not in the session');
  assert.deepEqual(plan.dropped.map(entry => entry.id), ['w1'], 'the plan names the word');
  assert.equal(plan.dropped[0].reason, 'no-enabled-exercise');
});

test('an exercise the word can no longer be built in degrades, and the word is still asked', () => {
  // A deck of one word has no distractor, so no recognition question can be
  // built for it any more. The spelling exercise can be built for it, so the
  // word is asked there and the report says the exercise changed.
  const alone = [VOCAB[0]];
  const plan = planReviewSession(alone, PROGRESS, ['w1'], {
    missedExercises: { w1: 'mc_en_vi' },
    exercises: { mc_en_vi: true, fill_en: true }
  });
  assert.deepEqual(plan.sameExercise, []);
  assert.deepEqual(plan.degraded, ['w1']);
  assert.equal(plan.selected.length, 1, 'the word is still in the session');
  assert.equal(plan.selected[0].exercise, 'fill_en',
    'the word is asked in an exercise the learner has switched on');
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

test('a word that could not be asked at all is reported when the session starts', () => {
  // The word was left out of the session, so the summary says so - but the
  // summary is read at the END. The learner asked for the word by name, and
  // the session that starts is shorter than the request: the start notice
  // has to say it, or the request quietly became a different one.
  //
  // The deck holds a word whose gloss IS its headword, so the recognition
  // exercise cannot be built for it - and recognition is the only exercise
  // the learner has switched on. The other word is asked normally.
  const deck = VOCAB.map(entry => (entry.id === 'w2' ? { ...entry, meaning: entry.word } : entry));
  const h = harness({ deck, exercises: { mc_en_vi: true }, poolIds: ['w1', 'w2', 'w3', 'w4'] });
  h.flow.startReviewSession(['w1', 'w2']);
  assert.equal(h.toasts.length, 1, 'one toast carries the notice');
  assert.match(h.toasts[0].message, /không được hỏi/,
    'the learner is told the word was not asked at all');
  assert.equal(h.state.session.length, 1, 'the word that could be asked is still asked');
});

test('the "not asked at all" notice is written in the interface language', () => {
  assert.equal(reviewDroppedNotice(0), '');
  assert.equal(reviewDroppedNotice(-1), '');
  assert.equal(reviewDroppedNotice(null), '');
  assert.equal(reviewDroppedNotice('not a number'), '');
  assert.equal(reviewDroppedNotice(1, 'en'),
    '1 of the words you asked to review is not asked at all, because no exercise you have switched on can be built for it.');
  assert.equal(reviewDroppedNotice(3, 'en'),
    '3 of the words you asked to review are not asked at all, because no exercise you have switched on can be built for them.');
  assert.match(reviewDroppedNotice(1, 'vi'), /^1 từ đã yêu cầu ôn lại không được hỏi/);
});

test('every notice of the session start is in the same toast', () => {
  // Three things can happen to one request: a word leaves the CEFR levels,
  // a word is asked in another exercise, and a word cannot be asked at all.
  // The interface shows one toast at a time, so a notice that is not in
  // this toast is a notice the learner never sees.
  const notice = reviewStartNotice(1, 2, 'vi', 3);
  assert.match(notice, /không còn nằm trong mức CEFR/, 'the omission is in the toast');
  assert.match(notice, /hỏi lại bằng dạng bài khác/, 'the degradation is in the toast');
  assert.match(notice, /không được hỏi/, 'the dropped word is in the toast');
  assert.equal(reviewStartNotice(0, 0, 'vi', 0), '', 'nothing to report is no notice');
});

/* ----------------------------------------------------------- both notices at once */

test('a request that omits a word and degrades another reports both in one toast', () => {
  // The interface shows one toast at a time: a second toast replaces the
  // first. Two separate notices meant the learner heard about the exercise
  // and never heard about the word that was left out.
  const h = harness({ exercises: { mc_en_vi: true, fill_en: false }, poolIds: ['w1', 'w2', 'w5', 'w6'] });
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
  // another one. The only other exercise the learner has switched on is
  // the flash card, and that is the one it is asked in.
  const deck = [
    { id: 'w1', word: 'Rear its (ugly) head', pos: 'noun', meaning: 'ngẩng đầu lên' },
    { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' }
  ];
  const h = harness({ deck, exercises: { fill_en: true, flashcard: true } });
  h.flow.startReviewSession(['w1'], { w1: 'mc_vi_en' });
  assert.equal(h.state.session.length, 1);
  assert.notEqual(h.state.question.exercise, 'mc_vi_en',
    'the word is not asked in the exercise it was missed in');
  assert.equal(h.state.question.exercise, 'flashcard',
    'the word is asked in an exercise the learner has switched on');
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

test('a retry that expires does not count the word twice', () => {
  // The learner misses the only word of a timed session: the first pass is
  // recorded, and a practice retry is queued. The timer expires while the
  // retry is on screen. The word was asked once, so the breakdown counts it
  // once - the retry is extra work on a word the session already asked.
  const h = harness();
  h.flow.startReviewSession(['w1'], { w1: 'mc_en_vi' });
  h.flow.handleAnswer(null, false);   // the first pass, wrong
  h.flow.advanceCard();               // the retry is on screen
  assert.equal(h.state.session[0].practice, true, 'the retry is the word on screen');
  h.flow.finishSession({ expired: true });
  assert.deepEqual(h.state.sessionSummary.exerciseCounts, { mc_en_vi: 1 },
    'the word is counted once');
});

test('a review session never asks an exercise the learner has switched off', () => {
  // The learner has one exercise switched on. The rotation used to ask the
  // word in whichever of the recognition, recall and spelling questions it
  // liked, so a learner who had switched the spelling exercise off was
  // asked a spelling question anyway, and the switch did nothing.
  const h = harness({ exercises: { mc_en_vi: true } });
  h.flow.startReviewSession(['w1', 'w2'], { w1: 'fill_en' });
  const asked = [];
  for (let turn = 0; turn < 4 && (h.state.session?.length || 0); turn += 1) {
    if (h.state.question) asked.push(h.state.question.exercise);
    h.flow.handleAnswer(null, true);
    h.flow.advanceCard();
  }
  assert.equal(asked.length, 2, `the session asked both words (${asked.join(', ')})`);
  assert.deepEqual(asked.filter(exercise => exercise !== 'mc_en_vi'), [],
    'no question was asked in an exercise that is switched off');
});

test('a word with no exercise left is left out of the review, and the report says so', () => {
  // A deck of one word has no distractor, so the recognition exercise cannot
  // be built for it, and every other exercise is switched off. There is no
  // question to ask the word in: it is left out of the review, and the
  // learner is told that the exercise, not the CEFR level, is the problem.
  const alone = [VOCAB[0]];
  const h = harness({ deck: alone, exercises: { mc_en_vi: true } });
  h.flow.startReviewSession(['w1'], { w1: 'mc_en_vi' });
  assert.equal(h.state.session, null, 'no session was started');
  assert.equal(h.toasts.length, 1, 'the learner is told');
  assert.match(h.toasts[0].message, /Dạng bài đang bật/,
    'the report names the exercise, not the CEFR levels');
});

test('the rotation does not ask a word in a question it cannot be asked in', () => {
  // A headword that cannot be typed - "Rear its (ugly) head" - cannot be
  // asked as a spelling question. The rotation used to pick the spelling
  // question anyway and let the generator fall back to another one, so the
  // turn asked was not the turn the rotation chose, and the exercise it was
  // counted under was not the exercise it was asked in.
  const entry = { id: 'w1', word: 'Rear its (ugly) head', pos: 'noun', meaning: 'ngẩng đầu lên' };
  const vocab = [entry,
    { id: 'w2', word: 'harbour', pos: 'noun', meaning: 'cảng' },
    { id: 'w3', word: 'pebble', pos: 'noun', meaning: 'sỏi' }];
  // The counts that make the classic rotation land on the spelling question.
  const progress = { id: 'w1', correctCount: 2, wrongCount: 0 };
  const question = generateQuestion({ vocab: entry, progress }, vocab);
  assert.notEqual(question.exercise, 'fill_en',
    'the word is not asked in a question it cannot be asked in');
  assert.equal(question.unavailable, undefined, 'the word is still asked');
});

test('a turn carries the exercise it was actually asked in', () => {
  // The rotation names an exercise; the generator may have to fall back to
  // another question for it. The turn then belongs to the question that was
  // actually asked, not to the one the rotation chose: the summary counts
  // each turn under its exercise, and a turn counted under an exercise it
  // was not asked in moves the mistake off the report.
  //
  // The word here cannot be typed, so the spelling question the rotation
  // names cannot be built and the generator falls back to the recall
  // question: the turn is a recall question and has to be counted as one.
  const entry = { id: 'w1', word: 'Rear its (ugly) head', pos: 'noun', meaning: 'ngẩng đầu lên' };
  const vocab = [entry,
    { id: 'w2', word: 'pebble', pos: 'noun', meaning: 'sỏi' },
    { id: 'w3', word: 'anchor', pos: 'noun', meaning: 'neo' },
    { id: 'w4', word: 'lantern', pos: 'noun', meaning: 'ngọn đèn' }];
  const progress = { id: 'w1', correctCount: 0, wrongCount: 0 };
  // The plan names the exercises the word may be asked in. The spelling
  // exercise is in the list here on purpose: the generator has to cope with
  // a word it cannot ask in that exercise.
  const question = generateQuestion({ vocab: entry, progress, allowedExercises: ['fill_en'] }, vocab);
  assert.equal(EXERCISE_TO_MODE[question.exercise], question.mode,
    `the turn counted as ${question.exercise} was asked as ${question.mode}`);
});

test('the rotation reaches every question the word can be asked in', () => {
  // The rotation rotates over the recognition, recall and spelling
  // questions, and over the cloze question when the word carries an example
  // sentence. A mode the generator's own "can this be asked" test does not
  // know about is reported as impossible and is dropped from the rotation:
  // the cloze question was missing from that test for a while, and the words
  // that carry an example sentence were never asked a cloze question again.
  const entry = {
    id: 'w1',
    word: 'harbour',
    pos: 'noun',
    meaning: 'cảng',
    examples: [{ en: 'The harbour was quiet at dusk.', vi: 'Cảng vắng lúc hoàng hôn.' }]
  };
  const vocab = [entry,
    { id: 'w2', word: 'pebble', pos: 'noun', meaning: 'sỏi' },
    { id: 'w3', word: 'anchor', pos: 'noun', meaning: 'neo' },
    { id: 'w4', word: 'lantern', pos: 'noun', meaning: 'ngọn đèn' }];
  const asked = new Set();
  for (let count = 0; count < 8; count += 1) {
    const progress = { id: 'w1', correctCount: count, wrongCount: 0 };
    const question = generateQuestion({ vocab: entry, progress }, vocab);
    asked.add(question.exercise);
    assert.equal(EXERCISE_TO_MODE[question.exercise], question.mode,
      `the turn counted as ${question.exercise} was asked as ${question.mode}`);
  }
  assert.ok(asked.has('cloze'),
    `the word with an example sentence is asked a cloze question (asked ${[...asked].join(', ')})`);
});

// PR #120, T37: a recall or spelling prompt is Vietnamese gloss text. The generator used to
// leave the language to the view, and the view inferred it from whether the string contained
// diacritics — so a plain-ASCII Vietnamese meaning such as `chia` was drawn with an English
// voice button and read out by an `en-*` voice. The builder declares the language; no view may
// infer it from the shape of the text.
test('the question builder declares the language of its own prompt (T37)', () => {
  const entry = { id: 'w1', word: 'divide', pos: 'verb', meaning: 'chia' };
  const vocab = [entry, { id: 'w2', word: 'split', pos: 'verb', meaning: 'tách' },
    { id: 'w3', word: 'separate', pos: 'verb', meaning: 'tách ra' }];
  for (const mode of ['recall', 'spelling']) {
    const question = generateQuestion({ vocab: entry, progress: { id: 'w1', correctCount: 0, wrongCount: 3 } },
      vocab, mode);
    assert.equal(question.promptLang, 'vi', `${mode} prompts are Vietnamese and say so`);
  }
  const recognition = generateQuestion(
    { vocab: entry, progress: { id: 'w1', correctCount: 6, wrongCount: 0 } }, vocab, 'recognition');
  assert.equal(recognition.promptLang, 'en', 'an English option list stays English');
});

// PR #120, T16: only four view wrappers used to cancel, so keyboard Enter/Space, sprint
// auto-advance and `returnToSkipped` all let the previous card's example keep playing over
// the next question. The cancel now sits where the card actually changes, so a transition
// that forgets it is impossible.
test('every card transition stops the sentence the previous card started (T16)', () => {
  // `advanceCard` is the path keyboard Enter/Space and sprint auto-advance take.
  const advancing = harness();
  classicTurn(advancing, 'w2');
  assert.equal(advancing.speechCancels.count, 0, 'the question on screen keeps speaking');
  advancing.state.answered = true;
  advancing.flow.advanceCard();
  assert.ok(advancing.speechCancels.count >= 1, 'moving to the next card cancels');

  // `skipCard` had no wrapper at all before the boundary moved: a learner who skipped
  // heard the previous example read over the next question.
  const skipping = harness();
  classicTurn(skipping, 'w2');
  skipping.flow.skipCard();
  assert.ok(skipping.speechCancels.count >= 1, 'skipping cancels too');

  // A redraw that keeps the same card must NOT stop the sentence.
  const staying = harness();
  classicTurn(staying, 'w2');
  staying.flow.nextQuestion();
  assert.equal(staying.speechCancels.count, 0, 're-rendering the same card leaves it playing');
});
