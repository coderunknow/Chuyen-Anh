import { MODES } from '../core/constants.js';
import { maskAnswerInPrompt } from './masks.js';
import { meaningSegments, normalizeTyped } from '../core/typed-text.js';
import { isUnambiguousMatchGroup } from './study-plan.js';

/* --------------------------- matching selection --------------------------- */

// The matching board's selection contract, as one pure transition so the
// grading rule can be tested without a browser:
// - picking a tile in a column that already has a selection only moves (or,
//   for the same tile, clears) that selection; it never produces an
//   attempt, even when the opposite column also holds a selection;
// - an attempt exists only in the transition that fills the one empty
//   column while the other column is selected. The attempt carries both
//   ids and both selections are cleared in the same transition, so a
//   repeated, double or stale event cannot grade the same pair twice;
// - a state that somehow holds both selections is incomplete input, not an
//   attempt: the next pick restarts from that single selection;
// - an already-resolved tile cannot be selected again.
export function applyMatchSelection(state, side, id) {
  const current = state && typeof state === 'object' ? state : {};
  const resolved = current.resolvedIds instanceof Set ? current.resolvedIds
    : new Set(Array.isArray(current.resolvedIds) ? current.resolvedIds : []);
  const next = {
    selectedWord: typeof current.selectedWord === 'string' ? current.selectedWord : null,
    selectedMeaning: typeof current.selectedMeaning === 'string' ? current.selectedMeaning : null,
    attempt: null
  };
  if (typeof id !== 'string' || !id || resolved.has(id)) return next;
  if (next.selectedWord !== null && next.selectedMeaning !== null) {
    next.selectedWord = null;
    next.selectedMeaning = null;
  }
  if (side === 'word') {
    if (next.selectedWord === id) { next.selectedWord = null; return next; }
    if (next.selectedWord !== null) { next.selectedWord = id; return next; }
    next.selectedWord = id;
  } else if (side === 'meaning') {
    if (next.selectedMeaning === id) { next.selectedMeaning = null; return next; }
    if (next.selectedMeaning !== null) { next.selectedMeaning = id; return next; }
    next.selectedMeaning = id;
  } else {
    return next;
  }
  if (next.selectedWord !== null && next.selectedMeaning !== null) {
    next.attempt = { wordId: next.selectedWord, meaningId: next.selectedMeaning };
    next.selectedWord = null;
    next.selectedMeaning = null;
  }
  return next;
}

/* ------------------------------ typed grading ----------------------------- */

// The typed-answer text contract lives in core/typed-text.js so the question generator, the
// grading path and the leakage guards can share one copy without importing each other in a
// cycle. Re-exported here so every existing import site keeps the same name.
export { TYPED_TRIM_EDGES, normalizeTyped, meaningSegments } from '../core/typed-text.js';
// The matching-board invariant moved to domain/study-plan.js, which already owns the planner that
// enforces it; reaching it through question-builder.js closed a cycle. It is imported for the
// local use above and re-exported so the published surface is unchanged.
export { isUnambiguousMatchGroup } from './study-plan.js';

export function acceptedTypedAnswers(question) {
  if (!question) return [];
  const canonical = normalizeTyped(question.answer);
  const values = new Set([canonical].filter(Boolean));
  if (question.aliases !== undefined) {
    if (!Array.isArray(question.aliases)) return [canonical];
    for (const alias of question.aliases) {
      const normalized = normalizeTyped(alias);
      if (normalized) values.add(normalized);
    }
  }
  if (question.mode === MODES.FILL_VI) {
    for (const segment of meaningSegments(question.answer)) {
      const normalized = normalizeTyped(segment);
      if (normalized) values.add(normalized);
    }
  }
  return [...values];
}

export function typedAliases(question) {
  const canonical = normalizeTyped(question?.answer);
  return acceptedTypedAnswers(question).filter(value => value !== canonical);
}

// Returns one of: empty | correct | alias | ambiguous | incorrect.
// `ambiguous` means the answer is real evidence in the dataset but cannot be
// graded automatically, so the interface asks the learner to self-assess.
export function gradeTypedAnswer(question, answer, { vocabulary = [] } = {}) {
  const given = normalizeTyped(answer);
  const expected = String(question?.answer ?? '');
  if (!question) return { status: 'empty', correct: false, given: '', expected };
  if (!given) return { status: 'empty', correct: false, given: String(answer ?? ''), expected };
  const canonical = normalizeTyped(expected);
  if (given === canonical) return { status: 'correct', correct: true, given, expected };
  const aliases = typedAliases(question);
  if (aliases.includes(given)) return { status: 'alias', correct: true, given, expected };
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  if (question.mode === MODES.FILL_VI) {
    const ambiguous = entries.some(entry => entry && entry.id !== question.id
      && normalizeTyped(entry.word) !== given
      && normalizeTyped(entry.meaning) === given
      && normalizeTyped(entry.meaning) !== canonical);
    if (ambiguous) return { status: 'ambiguous', correct: false, given, expected, requiresSelfAssessment: true };
  }
  // Typing the English word is the spelling mode; MODES has no separate FILL_EN,
  // so an earlier version compared against undefined and this branch never ran.
  if (question.mode === MODES.SPELLING) {
    // Two entries may share one gloss; typing the other English word is a real
    // ambiguity rather than a plain mistake.
    // rc7: the displayed prompt has the answer masked out of it, so the raw
    // gloss this comparison needs comes from the target record itself when
    // the deck is available; without it, candidate glosses are masked the
    // same way before they are compared with the displayed prompt.
    const prompt = normalizeTyped(question.prompt);
    const target = entries.find(entry => entry && entry.id === question.id);
    const targetGloss = target ? normalizeTyped(target.meaning) : null;
    const ambiguous = entries.some(entry => entry && entry.id !== question.id
      && normalizeTyped(entry.word) === given
      && (targetGloss !== null
        ? normalizeTyped(entry.meaning) === targetGloss
        : normalizeTyped(maskAnswerInPrompt(entry.meaning, entry.word)) === prompt
          || normalizeTyped(entry.meaning) === prompt));
    if (ambiguous) return { status: 'ambiguous', correct: false, given, expected, requiresSelfAssessment: true };
  }
  return { status: 'incorrect', correct: false, given, expected, mismatch: describeMismatch(given, canonical) };
}

// One grading entry point for every mode, so the UI never re-implements the
// rules: option ids for the two multiple-choice modes and the matching board,
// normalized typed comparison for the two productive modes, self-assessment for
// flashcards and cloze-as-selection for the context mode.
export function gradeAnswer(question, answer, { vocabulary = [] } = {}) {
  if (!question) return { status: 'empty', correct: false, expected: '' };
  if (question.mode === MODES.SPELLING || question.mode === MODES.FILL_VI) {
    return gradeTypedAnswer(question, answer, { vocabulary });
  }
  if (question.mode === MODES.FLASHCARD) {
    if (answer === null || answer === undefined) return { status: 'empty', correct: false, expected: question.answer };
    return {
      status: answer === true ? 'correct' : 'incorrect',
      correct: answer === true,
      expected: question.answer,
      selfAssessed: true
    };
  }
  const option = question.options?.find(candidate => candidate.id === answer);
  return {
    status: option?.correct ? 'correct' : 'incorrect',
    correct: Boolean(option?.correct),
    expected: question.answer
  };
}

export function checkAnswer(question, answer) {
  return gradeAnswer(question, answer).correct;
}

export function describeMismatch(given, expected) {
  const a = normalizeTyped(given);
  const b = normalizeTyped(expected);
  if (!b) return null;
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  return { matchedPrefix: index, expectedLength: b.length, givenLength: a.length };
}

export function aliasNote(question, answer) {
  const result = gradeTypedAnswer(question, answer);
  if (result.status !== 'alias') return '';
  return 'Đáp án của bạn khớp một cách diễn đạt khác đã được chấp nhận cho từ này.';
}

// README: "Chuỗi ngày vẫn chỉ tính lượt trả lời đúng ở lần đầu." The day
// streak moves only for a first-pass correct answer: a wrong first attempt,
// the queued practice/consolidation turns, re-grades and a match resolution
// after a missed claim never extend it.
export function streakCountsAnswer({ firstPass = false, correct = false } = {}) {
  return Boolean(firstPass && correct);
}
