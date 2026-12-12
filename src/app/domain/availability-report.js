// Why a word cannot be practised.
//
// WHY THIS EXISTS. The exercise planner drops a word when no ENABLED exercise
// type can be built for it, and it reports the count: "3 words are eligible
// but no exercise type fits". The learner is told a number and nothing else.
// The requirements are all knowable — a cloze needs an example sentence, a
// four-choice question needs three distractors, a typed answer needs a
// typable headword — so the interface can say WHICH requirement failed
// instead of leaving the learner to guess.
//
// WHY IT IS A SEPARATE MODULE. The availability rules live in study-plan.js
// (`exerciseAvailability`), which is about the study deck and the session
// plan. This module is about explaining a refusal, and it must be able to
// answer for EVERY exercise type, including the ones the learner has switched
// off: "no cloze example" is only useful if it is said about the exercise
// types that are ON, and "you have no exercise type enabled" is only useful
// if the per-type answers are computed independently of the enabled set.
//
// THE RULES ARE THE SAME RULES. Each reason below mirrors one clause of
// `exerciseAvailability`. They are deliberately NOT derived by re-running that
// function with the type disabled: a single boolean cannot say which clause
// failed, and a learner who is told "no distractor" when three exist and the
// word is simply not typable has been told something false.
//
// The report is a pure function of the entry, the vocabulary and the enabled
// set. It allocates one small array per word and reads nothing from the DOM,
// the clock or the network, so it can be tested on its own.

import { glossEqualsWord, glossPromptUsable, glossSegmentEqualsWord, usableClozeExample } from './masks.js';
import { countDistractorCandidates, hasDistractor } from './question-builder.js';
import { isTypableHeadword } from './typed-headword.js';
import { EXERCISE_TYPES, OPTION_COUNT } from './study-config.js';

// The reason codes. They are stable strings because they are stored on the
// planner's dropped list and compared in tests.
export const AVAILABILITY_REASONS = Object.freeze({
  NO_MEANING: 'no-meaning',
  NO_WORD: 'no-word',
  GLOSS_IS_THE_WORD: 'gloss-is-the-word',
  NO_DISTRACTOR: 'no-distractor',
  NOT_ENOUGH_DISTRACTORS: 'not-enough-distractors',
  NOT_TYPABLE: 'not-typable',
  NO_CLOZE_EXAMPLE: 'no-cloze-example'
});

// The reasons the PLANNER records, which are not per-word availability
// failures. A word that could have been matched but did not get a board is
// not a word that "no exercise type fits" -- the per-word check cannot see
// board space or board distinctness, so it would report the word as
// available and the summary would have nothing to say about it.
export const PLANNER_REASONS = Object.freeze({
  NO_BOARD_SPACE: 'no-board-space',
  DUPLICATE_BOARD_PAIR: 'duplicate-board-pair'
});

// Why one exercise type cannot be built for one entry, or null when it can.
//
// The order of the checks matters only for which reason is reported when more
// than one applies; the entry's own shape (word, meaning) is checked first
// because a missing field is the most fundamental reason and explains the
// others.
export function exerciseAvailabilityReason(type, entry, vocabulary = []) {
  const item = entry?.vocab || entry;
  if (!item || !item.word || !item.meaning) {
    // A word with no gloss cannot be asked in either direction. The missing
    // field is named so the learner knows which one.
    return item && !item.word ? AVAILABILITY_REASONS.NO_WORD : AVAILABILITY_REASONS.NO_MEANING;
  }
  if (type === EXERCISE_TYPES.MC_EN_VI) {
    if (glossEqualsWord(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    if (!hasDistractor(vocabulary, item, 'meaning')) return AVAILABILITY_REASONS.NO_DISTRACTOR;
    return null;
  }
  if (type === EXERCISE_TYPES.MC_VI_EN) {
    if (!glossPromptUsable(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    if (!hasDistractor(vocabulary, item, 'word')) return AVAILABILITY_REASONS.NO_DISTRACTOR;
    return null;
  }
  if (type === EXERCISE_TYPES.MC4) {
    if (glossEqualsWord(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    if (countDistractorCandidates(vocabulary, item, 'meaning') < OPTION_COUNT - 1) {
      return AVAILABILITY_REASONS.NOT_ENOUGH_DISTRACTORS;
    }
    return null;
  }
  if (type === EXERCISE_TYPES.FILL_VI) {
    if (!String(item.meaning).trim()) return AVAILABILITY_REASONS.NO_MEANING;
    if (glossSegmentEqualsWord(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    return null;
  }
  if (type === EXERCISE_TYPES.FILL_EN) {
    if (!isTypableHeadword(item.word)) return AVAILABILITY_REASONS.NOT_TYPABLE;
    if (!glossPromptUsable(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    return null;
  }
  if (type === EXERCISE_TYPES.CLOZE) {
    if (usableClozeExample(item) === null) return AVAILABILITY_REASONS.NO_CLOZE_EXAMPLE;
    return null;
  }
  if (type === EXERCISE_TYPES.MATCH) {
    if (!String(item.word).trim()) return AVAILABILITY_REASONS.NO_WORD;
    if (!String(item.meaning).trim()) return AVAILABILITY_REASONS.NO_MEANING;
    if (glossEqualsWord(item)) return AVAILABILITY_REASONS.GLOSS_IS_THE_WORD;
    return null;
  }
  // FLASHCARD needs nothing but the word and the gloss, which the guard above
  // has already checked.
  if (type === EXERCISE_TYPES.FLASHCARD) return null;
  return null;
}

/**
 * The reason codes that apply to one entry, one per enabled exercise type.
 *
 * `enabled` is the set of exercise types the learner has switched on. An
 * empty set is a legitimate state (every exercise type off) and is reported
 * as such rather than as "no reason": the word is not unusable, the session
 * has nothing to ask.
 *
 * The returned list is sorted by the exercise order the interface uses, so
 * the first entry is the type the learner is most likely to enable.
 */
export function availabilityReport(entry, vocabulary = [], enabled = []) {
  const types = Array.isArray(enabled) ? enabled : [];
  if (!types.length) {
    return { code: 'no-exercise-enabled', types: [], primary: 'no-exercise-enabled' };
  }
  const failures = [];
  for (const type of types) {
    const reason = exerciseAvailabilityReason(type, entry, vocabulary);
    if (reason) failures.push({ type, reason });
  }
  if (!failures.length) {
    return { code: 'available', types: [], primary: null };
  }
  // The primary reason is the one shared by the most enabled types: when the
  // learner turns on cloze and four-choice, "no example sentence" and "not
  // enough distractors" may both apply, and the most common one is the
  // better summary.
  const tally = new Map();
  for (const failure of failures) {
    tally.set(failure.reason, (tally.get(failure.reason) || 0) + 1);
  }
  let primary = failures[0].reason;
  let best = 0;
  for (const [reason, count] of tally) {
    if (count > best) {
      best = count;
      primary = reason;
    }
  }
  return { code: 'blocked', types: failures, primary };
}

/**
 * A summary of why a set of words cannot be practised, grouped by reason.
 *
 * The planner's dropped list is the input: each entry carries the word and
 * the enabled set that was in force. Grouping by reason is what makes the
 * report actionable — "11 words need an example sentence" is a data problem
 * the learner can go and fix, while "3 words have no exercise type" is not.
 */
export function summarizeAvailability(dropped = [], vocabulary = [], enabled = []) {
  const groups = new Map();
  for (const item of dropped) {
    // A planner reason is authoritative when it is one: the board allocator
    // knows why the word did not get a board, and the per-word check cannot
    // see that. The word is NOT unavailable, so it must not be reported as
    // such -- but it IS out of the session, and the learner is told why.
    const plannerReason = item?.reason;
    if (plannerReason && plannerReason !== 'no-enabled-exercise') {
      const types = item?.exercise ? [item.exercise] : [];
      const group = groups.get(plannerReason);
      if (group) {
        group.count += 1;
        for (const type of types) if (!group.types.includes(type)) group.types.push(type);
      } else {
        groups.set(plannerReason, { reason: plannerReason, count: 1, types: [...types] });
      }
      continue;
    }
    // The planner's dropped list wraps the vocabulary row (`{ id, word, entry }`),
    // so the wrapper is unwrapped here. A bare row is accepted too, because
    // the function is useful on its own.
    const entry = item?.entry || item?.vocab || item;
    const report = availabilityReport(entry, vocabulary, enabled);
    if (report.code !== 'blocked') continue;
    // Only the types that failed for THIS reason are listed. Listing every
    // failing type would put "the headword cannot be typed" next to the
    // cloze label, which failed for a different reason entirely.
    const types = report.types.filter(failure => failure.reason === report.primary).map(failure => failure.type);
    const group = groups.get(report.primary);
    if (group) {
      group.count += 1;
      for (const type of types) if (!group.types.includes(type)) group.types.push(type);
    } else {
      groups.set(report.primary, { reason: report.primary, count: 1, types: [...types] });
    }
  }
  return [...groups.values()].sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason));
}
