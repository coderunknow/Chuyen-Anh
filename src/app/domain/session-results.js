// Which words a session got wrong, and the session that asks them again.
//
// WHY THIS IS ITS OWN MODULE. The session summary counted what happened
// (correct, wrong, skipped) but never said WHICH words were wrong. The
// dashboard can list the learner's five weakest words overall, which is a
// different list: a word the learner has just missed for the first time is
// not on it, and a word that was wrong three months ago may be irrelevant
// today. A learner who misses three words in a session sees "3 wrong" and
// no way to act on it.
//
// WHAT COUNTS AS MISSED. Only a first-pass answer changes the schedule, so
// only a first-pass answer is recorded here: a practice retry and a
// consolidation turn are deliberate extra work on a word the session already
// asked, and counting them would put the same word on the list twice and
// teach the wrong lesson ("you missed it" when the learner got it right on
// the retry). The match board grades one turn of several pairs; each pair is
// recorded on its own, so a board of four pairs with two mistakes lists two
// words.
//
// THE LIST IS NOT STORED. It is derived from the results of the session that
// just ended, and it is derived again from the summary when the summary is
// drawn. The results live in the session's own state and are cleared with
// it: nothing about which words a learner got wrong is written to storage.
//
// PRIVACY. The results are in-memory only. The telemetry event that closes a
// session still reports counters, never words.

// The session mode that re-asks the words the learner just missed.
export const SESSION_REVIEW_MODE = 'review';
// One graded first-pass turn.
//
// `exercise` is the exercise type the word was asked in; it is stored so the
// summary can name the kind of question the learner missed, and it is empty
// when the turn did not name one.
export function turnResult({ id, word, meaning, pos, exercise, correct }) {
  if (id === undefined || id === null || id === '') return null;
  return {
    id: String(id),
    word: String(word ?? ''),
    meaning: String(meaning ?? ''),
    pos: String(pos ?? ''),
    exercise: String(exercise ?? ''),
    correct: Boolean(correct)
  };
}

// Appends one turn result. The list is the session's own; the function returns
// it so a caller can use the return value without reaching into the state.
export function recordTurnResult(results, result) {
  if (!Array.isArray(results)) return results;
  const entry = turnResult(result || {});
  if (entry) results.push(entry);
  return results;
}

// The words the learner got wrong on the first pass, in the order they came
// up, each word once.
//
// A word can be asked twice in one session (a practice retry, or a
// consolidation turn), but only first-pass turns are recorded, so the
// duplicate can only come from a word that was asked twice for another
// reason: the same word in two different exercises. It is listed once: the
// learner needs the word, not the number of times it was wrong.
export function missedTurns(results) {
  const seen = new Set();
  const missed = [];
  for (const entry of Array.isArray(results) ? results : []) {
    if (!entry || entry.correct) continue;
    const id = String(entry.id ?? '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    missed.push(entry);
  }
  return missed;
}

// The ids of the missed words, in the same order. This is what the re-practice
// session is built from.
export function missedWordIds(results) {
  return missedTurns(results).map(entry => entry.id);
}

// The exercise each missed word was missed in, keyed by the word's id.
//
// A re-practice session asks the word again in the exercise the learner
// failed it in, so the identity has to survive the session that recorded it:
// the summary knows which words were missed, and the planner needs to know in
// which exercise. A word with no recorded exercise is not in the map: there is
// nothing to ask again in, and the planner falls back to the classic
// rotation for it.
export function missedExerciseMap(results) {
  const map = {};
  for (const entry of missedTurns(results)) {
    const exercise = String(entry.exercise ?? '');
    if (!exercise) continue;
    map[entry.id] = exercise;
  }
  return map;
}

// The exercises the session asked, and how many of those answers were right.
//
// Counted from the recorded turns: only first-pass turns are recorded, so a
// practice retry and a consolidation turn are not counted again, and a word
// asked twice is counted once. The counts are WORDS: a matching board of
// four pairs is four words, which is what the session's own total counts.
//
// The plan cannot say this. It can only name the exercise of the words it
// planned: a re-practice session also asks the words it could not plan - the
// ones with no recorded exercise, which fall back to the classic rotation -
// and the plan cannot name the exercise they get, because it is decided when
// the question is generated. A breakdown counted from the plan therefore
// leaves those words out, and says the session asked fewer words than it
// did.
//
// The right answers are counted with them, because a count of words is a
// count of questions, not of mistakes: "four spelling questions" says
// nothing about where the session went wrong, and "three of the four were
// right" does.
export function exerciseOutcomes(results) {
  const total = {};
  const correct = {};
  for (const entry of Array.isArray(results) ? results : []) {
    const exercise = String(entry?.exercise ?? '');
    if (!exercise) continue;
    total[exercise] = (total[exercise] || 0) + 1;
    // The exercise is recorded even when nothing was right in it: "0 of 3
    // right" is exactly the line the learner needs to see.
    correct[exercise] = (correct[exercise] || 0) + (entry.correct ? 1 : 0);
  }
  return { total, correct };
}

// How many results to show in the summary.
//
// The list is a report, not a wall: a session can miss twenty words, and
// twenty rows of text after the session ends is a document, not a summary.
// The count of the remainder is always shown next to the list, so nothing is
// hidden - the learner is told that there are more, and the re-practice
// button asks all of them regardless of how many are listed.
export const MISSED_TURNS_SHOWN = 8;

// The summary block: the missed words to show, and how many were left out.
export function missedTurnSummary(results, limit = MISSED_TURNS_SHOWN) {
  const missed = missedTurns(results);
  const shown = missed.slice(0, Math.max(0, limit));
  return { shown, count: missed.length, hidden: Math.max(0, missed.length - shown.length) };
}
