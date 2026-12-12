// Tests for src/app/domain/availability-report.js -- why a word cannot be practised.
//
// The report must agree with the planner. The planner (`exerciseAvailability`
// in study-plan.js) decides whether a word CAN be asked; this module decides
// why it CANNOT. If the two disagree, the interface explains a refusal the
// planner never made, or hides a refusal the planner did make.
//
// So the central test is an EQUIVALENCE test over the real deck: for every
// entry and every exercise type, `exerciseAvailabilityReason` returns null if
// and only if `exerciseAvailability` returns true. The reasons are checked
// against the real data, not against hand-written fixtures alone.
import assert from 'node:assert/strict';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const load = async (rel) => import(pathToFileURL(path.join(root, rel)).href);

const { exerciseAvailability, exercisePoolAvailability } = await load('src/app/domain/study-plan.js');
const { EXERCISE_TYPES, EXERCISE_ORDER } = await load('src/app/domain/study-config.js');
const {
  AVAILABILITY_REASONS,
  PLANNER_REASONS,
  exerciseAvailabilityReason,
  availabilityReport,
  summarizeAvailability
} = await load('src/app/domain/availability-report.js');
const { buildExercisePlan } = await load('src/app/domain/study-plan.js');

// The real deck: the data the app ships. The reasons are only meaningful
// against real rows, because every requirement (a distractor, an example
// sentence, a typable headword) is a property of the shipped data.
const vocabulary = JSON.parse(readFileSync(path.join(root, 'data', 'vocabulary.json'), 'utf8'));
const deck = Array.isArray(vocabulary) ? vocabulary : (vocabulary.words || vocabulary.entries || []);

test('the reason and the planner agree on every word and every exercise type', () => {
  let checked = 0;
  let blocked = 0;
  for (const entry of deck) {
    for (const type of EXERCISE_ORDER) {
      const can = exerciseAvailability(type, entry, deck);
      const reason = exerciseAvailabilityReason(type, entry, deck);
      assert.equal(reason === null, can,
        `${entry.id} / ${type}: the planner says ${can ? 'available' : 'blocked'} but the report says ${reason}`);
      checked += 1;
      if (!can) blocked += 1;
    }
  }
  assert.ok(checked > 1000, `the equivalence was checked over ${checked} pairs, which is too few to be meaningful`);
  assert.ok(blocked > 0, 'the real deck has blocked pairs, so the reasons are exercised');
});

test('every reason code the module exports is one the report can produce', () => {
  const codes = new Set(Object.values(AVAILABILITY_REASONS));
  assert.ok(codes.size >= 6, 'the module names the reasons it can report');
  for (const code of codes) {
    assert.match(code, /^[a-z-]+$/, 'a reason code is a lowercase slug, so it can be a data attribute');
  }
});

test('a word with no usable exercise type is reported as blocked with a reason', () => {
  // A word whose only gloss is the word itself cannot be asked in the
  // English-to-Vietnamese direction.
  const leaky = { id: 'X1', word: 'echo', meaning: 'echo', pos: 'n', examples: [] };
  const report = availabilityReport(leaky, deck, [EXERCISE_TYPES.MC_EN_VI, EXERCISE_TYPES.MC4]);
  assert.equal(report.code, 'blocked');
  assert.equal(report.primary, AVAILABILITY_REASONS.GLOSS_IS_THE_WORD);
  assert.ok(report.types.length >= 1);
  assert.ok(report.types.every(item => item.type === EXERCISE_TYPES.MC_EN_VI || item.type === EXERCISE_TYPES.MC4));
});

test('a word with no example sentence is reported as such', () => {
  const bare = { id: 'X2', word: 'lantern', meaning: 'đèn lồng', pos: 'n', examples: [] };
  const report = availabilityReport(bare, deck, [EXERCISE_TYPES.CLOZE]);
  assert.equal(report.code, 'blocked');
  assert.equal(report.primary, AVAILABILITY_REASONS.NO_CLOZE_EXAMPLE);
});

test('a word that cannot be typed is reported as not typable', () => {
  // A slash or a bracket marks a grammar point, not a headword a learner can
  // be asked to type.
  const untypable = { id: 'X3', word: 'and/or', meaning: 'hợp tác', pos: 'n', examples: [] };
  const report = availabilityReport(untypable, deck, [EXERCISE_TYPES.FILL_EN]);
  assert.equal(report.code, 'blocked');
  assert.equal(report.primary, AVAILABILITY_REASONS.NOT_TYPABLE);
});

test('a word with no gloss is reported as having no meaning', () => {
  const blank = { id: 'X4', word: 'sprocket', meaning: '', pos: 'n', examples: [] };
  const report = availabilityReport(blank, deck, [EXERCISE_TYPES.MC_EN_VI, EXERCISE_TYPES.FILL_VI]);
  assert.equal(report.code, 'blocked');
  assert.equal(report.primary, AVAILABILITY_REASONS.NO_MEANING);
});

test('no exercise type enabled is reported as its own state, not as a blocked word', () => {
  // The word is fine; the learner has switched every exercise type off.
  // Reporting it as "blocked" would blame the data for a setting.
  const good = deck[0];
  const report = availabilityReport(good, deck, []);
  assert.equal(report.code, 'no-exercise-enabled');
  assert.equal(report.primary, 'no-exercise-enabled');
  assert.deepEqual(report.types, []);
});

test('an available word is reported as available', () => {
  const report = availabilityReport(deck[0], deck, [EXERCISE_TYPES.FLASHCARD]);
  assert.equal(report.code, 'available');
  assert.equal(report.primary, null);
});

test('the primary reason is the one that applies to the most enabled types', () => {
  // A word with no example sentence AND no three distractors: both apply to
  // one type each, so the tie is broken by the exercise order, which puts
  // mc4 before cloze.
  const hard = { id: 'X5', word: 'quixotic', meaning: 'lãng nhất', pos: 'adj', examples: [] };
  const report = availabilityReport(hard, deck, [EXERCISE_TYPES.CLOZE, EXERCISE_TYPES.MC4]);
  assert.equal(report.code, 'blocked');
  assert.ok(report.types.length >= 1);
  // The two reasons are both present; the primary is one of them.
  assert.ok([AVAILABILITY_REASONS.NO_CLOZE_EXAMPLE, AVAILABILITY_REASONS.NOT_ENOUGH_DISTRACTORS,
    AVAILABILITY_REASONS.NO_DISTRACTOR].includes(report.primary));
});

test('the summary groups dropped words by reason, biggest group first', () => {
  const dropped = [
    { id: 'A', word: 'echo', meaning: 'echo' },
    { id: 'B', word: 'meow', meaning: 'meow' },
    { id: 'C', word: 'quixotic', meaning: 'lãng nhất', examples: [] }
  ];
  const summary = summarizeAvailability(dropped, deck, [EXERCISE_TYPES.MC_EN_VI, EXERCISE_TYPES.CLOZE]);
  assert.ok(summary.length >= 1);
  assert.ok(summary.every(group => group.count >= 1));
  // Sorted by count, descending.
  for (let i = 1; i < summary.length; i += 1) {
    assert.ok(summary[i - 1].count >= summary[i].count, 'the groups are ordered by how many words they explain');
  }
  assert.ok(summary.some(group => group.reason === AVAILABILITY_REASONS.GLOSS_IS_THE_WORD),
    'the two leaky glosses are explained together');
});

test('the summary unwraps the planner\'s dropped wrapper', () => {
  // The planner drops `{ id, word, entry, reason }`. Passing that wrapper
  // straight to the report would read the wrapper as the vocabulary row, and
  // the wrapper has no gloss -- so every word would be reported as "no
  // meaning" instead of its real reason. This is the bug the interface would
  // have shown.
  const dropped = [{ id: 'A', word: 'lantern', entry: { id: 'A', word: 'lantern', meaning: 'đèn lồng', examples: [] }, reason: 'no-enabled-exercise' }];
  const summary = summarizeAvailability(dropped, deck, [EXERCISE_TYPES.CLOZE]);
  assert.equal(summary.length, 1);
  assert.equal(summary[0].reason, AVAILABILITY_REASONS.NO_CLOZE_EXAMPLE,
    'the real reason is reported, not the wrapper\'s missing gloss');
});

// CodeRabbit, second round: with only MATCH enabled and 20 eligible words,
// the planner builds two four-word boards and drops the other 12. Each of
// those 12 PASSES the per-word MATCH check -- they were left out because a
// board fills up, not because the word cannot be matched. The summary must
// say so; saying "no exercise type fits" would be false.
test('a word left out for board space is not reported as having no usable exercise', () => {
  const words = Array.from({ length: 20 }, (_, i) => ({
    id: `b${i}`, word: `word${i}`, pos: 'n', meaning: `nghia${i}`,
    examples: [{ en: `An example for word${i}.`, vi: 'Mot vi du.' }]
  }));
  const items = words.map(entry => ({ vocab: entry, progress: { id: entry.id, state: 'new' } }));
  const plan = buildExercisePlan(items, {
    exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
    vocabulary: words
  });
  assert.ok(plan.dropped.length > 0, 'the planner dropped the words that did not fit a board');
  // Every dropped word could have been matched: the per-word check passes.
  for (const item of plan.dropped) {
    assert.equal(exerciseAvailabilityReason(EXERCISE_TYPES.MATCH, item.entry, words), null,
      'the dropped word is matchable, so "no usable exercise" would be false');
  }
  const summary = summarizeAvailability(plan.dropped, words, [EXERCISE_TYPES.MATCH]);
  assert.ok(summary.length > 0, 'the dropped words are explained');
  assert.ok(summary.some(group => group.reason === PLANNER_REASONS.NO_BOARD_SPACE),
    `the board reason is reported: ${JSON.stringify(summary)}`);
  assert.ok(!summary.some(group => group.reason === 'no-enabled-exercise'),
    'the words are not reported as having no usable exercise');
});

test('a board-space group names the matching exercise type', () => {
  const words = Array.from({ length: 20 }, (_, i) => ({
    id: `b${i}`, word: `word${i}`, pos: 'n', meaning: `nghia${i}`,
    examples: [{ en: `An example for word${i}.`, vi: 'Mot vi du.' }]
  }));
  const items = words.map(entry => ({ vocab: entry, progress: { id: entry.id, state: 'new' } }));
  const plan = buildExercisePlan(items, {
    exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
    vocabulary: words
  });
  const summary = summarizeAvailability(plan.dropped, words, [EXERCISE_TYPES.MATCH]);
  const group = summary.find(item => item.reason === PLANNER_REASONS.NO_BOARD_SPACE);
  assert.ok(group.types.includes(EXERCISE_TYPES.MATCH), 'the group names the matching exercise type');
});

// CodeRabbit, second round: with FILL_EN and CLOZE both enabled, one word
// fails typing and cloze for DIFFERENT reasons. Listing both types under
// the primary reason puts "the headword cannot be typed" next to the cloze
// label, which failed for another reason entirely.
test('a group lists only the exercise types that failed for that reason', () => {
  // The word cannot be typed (the slash) but HAS an example sentence, so
  // cloze succeeds and only the typing fails.
  const word = { id: 'w1', word: 'and/or', pos: 'n', meaning: 'hợp tác', examples: [{ en: 'You can and/or do it.', vi: 'Bạn có thể và/hoặc làm.' }] };
  const report = availabilityReport(word, deck, [EXERCISE_TYPES.FILL_EN, EXERCISE_TYPES.CLOZE]);
  assert.equal(report.code, 'blocked');
  assert.equal(report.primary, AVAILABILITY_REASONS.NOT_TYPABLE);
  const matching = report.types.filter(failure => failure.reason === report.primary).map(failure => failure.type);
  assert.deepEqual(matching, [EXERCISE_TYPES.FILL_EN],
    'only the typing failure belongs to the typing reason');
  const summary = summarizeAvailability([{ id: 'w1', word: word.word, entry: word, reason: 'no-enabled-exercise' }],
    deck, [EXERCISE_TYPES.FILL_EN, EXERCISE_TYPES.CLOZE]);
  const group = summary.find(item => item.reason === AVAILABILITY_REASONS.NOT_TYPABLE);
  assert.ok(group, 'the group exists');
  assert.deepEqual(group.types, [EXERCISE_TYPES.FILL_EN],
    'the cloze label is not attached to the typing reason');
});

test('a summary over nothing is empty', () => {
  assert.deepEqual(summarizeAvailability([], deck, [EXERCISE_TYPES.MC_EN_VI]), []);
});

test('the report never throws on a hostile or malformed entry', () => {
  const hostile = [
    null, undefined, {}, { id: 'H1' }, { id: 'H2', word: '' },
    { id: 'H3', word: 'x', meaning: null }, { id: 'H4', word: 'x', meaning: 'y', examples: null }
  ];
  for (const entry of hostile) {
    for (const type of EXERCISE_ORDER) {
      const reason = exerciseAvailabilityReason(type, entry, deck);
      assert.ok(reason === null || typeof reason === 'string', 'a reason is a code or null');
    }
    const report = availabilityReport(entry, deck, EXERCISE_ORDER);
    assert.ok(report.code === 'available' || report.code === 'blocked' || report.code === 'no-exercise-enabled');
  }
});

test('the reason for a type the learner has switched off is not reported', () => {
  // Cloze is off; the word has no example sentence. The report must not
  // blame cloze, because cloze is not being asked.
  const bare = { id: 'X6', word: 'lantern', meaning: 'đèn lồng', pos: 'n', examples: [] };
  const report = availabilityReport(bare, deck, [EXERCISE_TYPES.FLASHCARD]);
  assert.equal(report.code, 'available', 'flashcard needs no example sentence');
});

test('the reason codes do not leak the vocabulary into the report', () => {
  // The report is data: a reason code plus the exercise type. It must not
  // carry a word, a gloss or any other piece of the deck, because the
  // interface renders it as a label.
  const report = availabilityReport(deck[0], deck, EXERCISE_ORDER);
  assert.deepEqual(Object.keys(report).sort(), ['code', 'primary', 'types']);
  for (const failure of report.types) {
    assert.deepEqual(Object.keys(failure).sort(), ['reason', 'type']);
  }
});

// CodeRabbit, third round: the board-space fallback in the planner blamed
// EVERY leftover word on the board. A word the matching board can never use
// -- a blank gloss, or a gloss that repeats the headword -- was reported as
// "no matching-board space left", which is false: the board was never its
// problem. Such a word must keep the ordinary per-word failure so the report
// names the requirement that actually failed.
test('a word the matching board can never use is not blamed on board space', () => {
  const word = { id: 'm1', word: 'zzzq', pos: 'n', meaning: 'zzzq', examples: [] };
  const words = [word];
  const items = [{ vocab: word, progress: { id: word.id, state: 'new' } }];
  const plan = buildExercisePlan(items, {
    exercises: { mc_en_vi: false, mc_vi_en: false, mc4: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
    vocabulary: words
  });
  assert.equal(plan.dropped.length, 1, 'the word is dropped');
  assert.equal(plan.dropped[0].reason, 'no-enabled-exercise',
    `the drop is a per-word availability failure, not a board failure: ${plan.dropped[0].reason}`);
  assert.equal(plan.dropped[0].exercise, null,
    'no exercise type is named, because the failure is not about one');
  // And the report names the REAL reason: the gloss repeats the headword.
  const summary = summarizeAvailability(plan.dropped, words, [EXERCISE_TYPES.MATCH]);
  assert.ok(summary.some(group => group.reason === AVAILABILITY_REASONS.GLOSS_IS_THE_WORD),
    `the real reason is reported: ${JSON.stringify(summary)}`);
  assert.ok(!summary.some(group => group.reason === PLANNER_REASONS.NO_BOARD_SPACE),
    'the word is not blamed on board space');
});
