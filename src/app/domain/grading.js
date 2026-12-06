import { MODES } from '../core/constants.js';
import { normalize } from '../core/state-and-storage.js';
import { maskAnswerInPrompt } from './answer-guards.js';

/* --------------------------- matching selection --------------------------- */

// A board is playable only when every word and every meaning on it is
// distinct after the app's answer-text normalization. The planner enforces
// this while grouping; the predicate states the invariant for tests.
export function isUnambiguousMatchGroup(items) {
  const words = new Set();
  const meanings = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const entry = item?.vocab || item;
    const wordKey = normalize(entry?.word);
    const meaningKey = normalize(entry ? maskAnswerInPrompt(entry.meaning, entry.word) : '');
    if (!wordKey || !meaningKey || words.has(wordKey) || meanings.has(meaningKey)) return false;
    words.add(wordKey);
    meanings.add(meaningKey);
  }
  return true;
}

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

export const TYPED_TRIM_EDGES = /^[\s"'“”‘’«»().,;:!?¡¿\-–—]+|[\s"'“”‘’«»().,;:!?¡¿\-–—]+$/gu;

// Case and whitespace are normalized; Vietnamese diacritics are NOT removed,
// because "mã" and "ma" are different answers.
export function normalizeTyped(value, { foldDiacritics = false } = {}) {
  let text = String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  text = text.replace(TYPED_TRIM_EDGES, '').trim();
  if (foldDiacritics) {
    text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd');
  }
  return text.toLowerCase();
}

// A Vietnamese gloss may list several senses ("tỉ mỉ, kỹ lưỡng"). Each sense is
// an accepted answer in its own right; this is a deterministic reading of the
// recorded gloss, not an invented synonym.
export function meaningSegments(meaning) {
  return String(meaning ?? '')
    .split(/[,;/|]/)
    .map(part => part.trim())
    .filter(Boolean);
}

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
