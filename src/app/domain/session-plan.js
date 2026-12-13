import { MODES, STATES } from '../core/constants.js';
import { DEFAULT_PREFS } from '../core/state-and-storage.js';
import { EXERCISE_TO_MODE } from './masks.js';
import { SESSION_REVIEW_MODE } from './session-results.js';
import { isDue, shuffle } from './scheduler.js';
import { exerciseAvailability } from './study-plan.js';
import { EXERCISE_ORDER, EXERCISE_TYPES } from './study-config.js';

export function selectSession(vocabulary, progressMap, { size = 20, mode = 'due', favorites = new Set(), reviewIds = null, now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  // PERF: the id -> row map is filled with a loop, and the candidate list is
  // collected in one walk. `entries.map(...)` allocated one two-element array
  // per row, `Object.values(progressMap)` allocated one array of every stored
  // record and `.filter(valid)` a second one — for a deck of 3,020 rows and a
  // progress map of 8,112 records, on every session start.
  const byId = new Map();
  for (const entry of entries) byId.set(entry.id, entry);
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const all = [];
  const source = progressMap && typeof progressMap === 'object' ? progressMap : {};
  for (const id in source) {
    if (!Object.hasOwn(source, id)) continue;
    const progress = source[id];
    if (progress && byId.has(progress.id)) all.push(progress);
  }
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  const favoriteIds = favorites && typeof favorites.has === 'function' ? favorites : new Set(Array.isArray(favorites) ? favorites : []);
  let candidates;

  if (mode === 'new') {
    candidates = [];
    for (const progress of all) {
      if (progress.state === STATES.NEW) candidates.push(make(progress));
    }
  } else if (mode === 'weak') {
    const weak = [];
    for (const progress of all) {
      if (progress.state === STATES.WEAK) weak.push(progress);
    }
    weak.sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
    candidates = weak.map(make);
  } else if (mode === 'favorites') {
    candidates = [];
    for (const progress of all) {
      if (favoriteIds.has(progress.id)) candidates.push(make(progress));
    }
  } else if (mode === 'random') {
    candidates = shuffle(all).map(make);
  } else if (mode === SESSION_REVIEW_MODE) {
    // The re-practice session asks exactly the words the learner just missed,
    // in the order they were missed. Two rules decide what is in it:
    //   * the word must still be in the pool (`byId`), so a word whose CEFR
    //     level was switched off between the session and the button is not
    //     served from outside the filter;
    //   * the word must still have a stored record, so the session has a
    //     schedule to update.
    // The requested order is kept on purpose: the learner asked for these
    // words, in this order, and shuffling them would hide which one they
    // keep missing first.
    const requested = Array.isArray(reviewIds) ? reviewIds : [];
    candidates = [];
    for (const id of requested) {
      if (!Object.hasOwn(source, id)) continue;
      const progress = source[id];
      if (!progress || !byId.has(progress.id)) continue;
      candidates.push(make(progress));
    }
  } else {
    const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
    const due = [];
    for (const progress of all) {
      if (isDue(progress, now)) due.push(progress);
    }
    due.sort((a, b) => priority[a.state] - priority[b.state]
      || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
    if (mode === 'due') {
      // A targeted due session must not introduce not-yet-due cards merely to fill its size.
      candidates = due.map(make);
    } else {
      const selectedIds = new Set();
      for (const progress of due) selectedIds.add(progress.id);
      const fill = [];
      for (const progress of all) {
        if (!selectedIds.has(progress.id)) fill.push(progress);
      }
      fill.sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview);
      candidates = [];
      for (const progress of due) candidates.push(make(progress));
      for (const progress of fill) candidates.push(make(progress));
    }
  }

  // Interleave states for non-due sessions without losing weak-word priority.
  if (mode === 'new' || mode === 'favorites') {
    const buckets = new Map();
    candidates.forEach(item => {
      if (!buckets.has(item.progress.state)) buckets.set(item.progress.state, []);
      buckets.get(item.progress.state).push(item);
    });
    const interleaved = [];
    let index = 0;
    while (interleaved.length < candidates.length) {
      let added = false;
      for (const bucket of buckets.values()) {
        if (bucket[index]) { interleaved.push(bucket[index]); added = true; }
      }
      if (!added) break;
      index += 1;
    }
    candidates = interleaved;
  }
  return candidates.slice(0, limit);
}

// The words a re-practice request asked for, the ones the pool could serve,
// and how many of them were left out.
//
// A review session asks for named words. A word that left the CEFR pool, or
// lost its stored record, cannot be asked. The count of those words belongs
// to the plan, not to the caller: the learner asked for a set of words, and
// the session has to be able to say what that set became. The requested order
// is kept and a word asked for twice is one word, so the count is a count of
// words rather than of entries in an array.
//
// THE SAME EXERCISE AGAIN. A word is missed in a particular exercise, and
// being asked the same way again is the whole point of a re-practice session:
// the learner failed a recognition question, so a spelling question would
// measure something else. The exercise each word was missed in is therefore
// carried into the plan (`missedExercises`), and a word is asked again in
// that exercise whenever the exercise can still be built for it.
//
// WHEN IT CANNOT, THE WORD IS STILL ASKED. The exercise may have been
// switched off, or the word may no longer be buildable in it (the distractor
// pool moved, the gloss became the answer, the example sentence is gone). The
// word is then asked in another exercise rather than being dropped: the
// learner asked for the WORD, and a word that cannot be asked in one
// exercise can be asked in another. Such a word is counted as degraded, so
// the caller can tell the learner that the session asked the word in a
// different way.
//
// A word missed on a matching board is not degraded. A board asks four words
// at once, so one word can never be asked again as a board; such a word is
// asked in another single-card exercise, which is what it was asked before.
//
// WHEN NO EXERCISE IS LEFT, THE WORD IS LEFT OUT. The exercises the learner
// has switched on are the only ones a session may ask. When the learner has
// switched off every exercise that can be built for a word, there is no
// question to ask it in, and the word is left out of the review and named in
// the report. This is the same rule the priority session follows, and the
// same reason: a word that cannot be asked is not a word the session asked.
//
// The re-practice session promises that a word whose exercise can no longer
// be used is asked in a DIFFERENT exercise. Leaving the choice to the
// classic rotation does not keep that promise: the rotation can land on the
// very exercise the word was missed in (a spelling word is asked as a
// spelling question again), and the learner is asked the same question twice
// while the report says it changed.
//
// The alternative is named here, so it is a real choice: an exercise the
// learner has switched on, that the word can be built in. A matching board
// is not one of them - a board needs four words, and this session asks one
// word at a time.
function alternativeExercise(missedType, item, vocabulary, enabled) {
  for (const type of EXERCISE_ORDER) {
    if (type === missedType || type === EXERCISE_TYPES.MATCH) continue;
    if (enabled !== null && enabled[type] !== true) continue;
    if (!exerciseAvailability(type, item, vocabulary)) continue;
    return type;
  }
  return null;
}

// The exercises a word may be asked in: the ones the learner has switched
// on, that can be built for the word. A matching board is not one of them -
// a board needs four words, and this session asks one word at a time.
//
// The list is the answer to the question the classic rotation could not
// answer: the rotation picked a question type for itself and asked the word
// in it, whether the learner had that type switched on or not. A learner who
// had switched the spelling exercise off was asked a spelling question
// anyway, and the switch did nothing. The rotation is kept - a session of
// board misses is not a session of the same question - but it is restricted
// to this list.
function enabledExercises(item, vocabulary, enabled) {
  const types = [];
  for (const type of EXERCISE_ORDER) {
    if (type === EXERCISE_TYPES.MATCH) continue;
    if (enabled !== null && enabled[type] !== true) continue;
    if (!exerciseAvailability(type, item, vocabulary)) continue;
    types.push(type);
  }
  return types;
}

export function planReviewSession(vocabulary, progressMap, requestedIds, options = {}) {
  const requested = [...new Set((Array.isArray(requestedIds) ? requestedIds : [])
    .filter(id => typeof id === 'string' && id))];
  const pool = requested.length
    ? selectSession(vocabulary, progressMap, {
      size: requested.length,
      mode: SESSION_REVIEW_MODE,
      reviewIds: requested
    })
    : [];
  // The exercise each word was missed in, keyed by the word's id. A word that
  // was missed in an exercise the planner cannot rebuild has no entry here.
  const missed = options.missedExercises && typeof options.missedExercises === 'object'
    ? options.missedExercises : null;
  // The exercise types the learner has switched on. A re-practice session must
  // not ask an exercise the learner has turned off, even when that is the
  // exercise the word was missed in.
  const enabled = options.exercises && typeof options.exercises === 'object' ? options.exercises : null;
  const sameExercise = [];
  const degraded = [];
  const rotated = [];
  // The words that cannot be asked at all: the learner has switched off every
  // exercise that can be built for them.
  const dropped = [];
  for (const item of pool) {
    const id = item?.vocab?.id;
    const type = missed && id ? String(missed[id] ?? '') : '';
    // No single-card exercise was recorded for this word: it was missed on a
    // matching board (which asks four words at once and cannot be rebuilt
    // for one word), or the miss was not attributed to an exercise at all.
    // The classic rotation asks it, and the rotation rotates over the
    // recognition, recall and spelling questions whether the learner has
    // those switched on or not. The exercises it may be asked in are named
    // here instead, so the rotation cannot ask one that is switched off.
    if (!type || !Object.hasOwn(EXERCISE_TO_MODE, type)) {
      const allowed = enabledExercises(item, vocabulary, enabled);
      if (!allowed.length) {
        dropped.push({ id, word: item?.vocab?.word, entry: item?.vocab || item, reason: 'no-enabled-exercise' });
        continue;
      }
      item.allowedExercises = allowed;
      rotated.push(id);
      continue;
    }
    // The exercise the learner switched off, or the one the word can no
    // longer be built in.
    if ((enabled !== null && enabled[type] !== true)
      || !exerciseAvailability(type, item, vocabulary)) {
      // The word is asked in another exercise, and the report says so. The
      // alternative is named here when one can be built; when none can, the
      // learner has switched off every exercise this word can be asked in,
      // and there is nothing left to ask it in.
      const alternative = alternativeExercise(type, item, vocabulary, enabled);
      if (!alternative) {
        dropped.push({ id, word: item?.vocab?.word, entry: item?.vocab || item, reason: 'no-enabled-exercise' });
        continue;
      }
      item.exercise = alternative;
      item.exercisePlanned = true;
      degraded.push(id);
      continue;
    }
    item.exercise = type;
    item.exercisePlanned = true;
    sameExercise.push(id);
  }
  // The words the session can ask. A word left out is not in the session, and
  // the plan says which ones and why, so the report can name them.
  const droppedIds = new Set(dropped.map(entry => entry.id));
  const selected = droppedIds.size
    ? pool.filter(item => !droppedIds.has(item?.vocab?.id))
    : pool;
  return {
    requested,
    selected,
    // The words the pool could not serve: they left the CEFR levels. A word
    // left out because no exercise is left is counted apart, in `dropped`.
    omitted: requested.length - pool.length,
    sameExercise,
    degraded,
    rotated,
    dropped
  };
}

// "Học cấp tốc" is a pacing mode, not a shorter lesson. It fills the learner's
// configured session size (the same explicit target the other goal sessions use)
// from the whole eligible pool, so a sprint never queues fewer words merely
// because it is a sprint. The order is deterministic: due cards first (weak
// before review), then weak-but-not-due, learning, new, review, mastered.
// Speed comes from the interaction budget (one graded retrieval per card, a
// single bounded correction, and automatic advancing after a correct answer),
// never from silently dropping vocabulary.
export function selectSprintSession(vocabulary, progressMap, { size = DEFAULT_PREFS.sessionSize, now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  // PERF: one walk over the stored records, five buckets filled as it goes.
  // The previous version built the id map from `entries.map(...)` (one array per
  // row), materialised the progress map as an array, filtered it again, and
  // then filtered the remainder five more times — one array per state bucket.
  // This runs on every redraw of the study home, not only when a sprint starts.
  const byId = new Map();
  for (const entry of entries) byId.set(entry.id, entry);
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  if (limit === 0) return [];
  const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
  const due = [];
  const weak = [];
  const learning = [];
  const newCards = [];
  const review = [];
  const mastered = [];
  const source = progressMap && typeof progressMap === 'object' ? progressMap : {};
  for (const id in source) {
    if (!Object.hasOwn(source, id)) continue;
    const progress = source[id];
    if (!progress || !byId.has(progress.id)) continue;
    // A due card is listed once, in the due bucket: the state buckets hold the
    // cards that are not due yet, so a weak-but-due card is not counted twice.
    if (isDue(progress, now)) { due.push(progress); continue; }
    if (progress.state === STATES.WEAK) weak.push(progress);
    else if (progress.state === STATES.LEARNING) learning.push(progress);
    else if (progress.state === STATES.NEW) newCards.push(progress);
    else if (progress.state === STATES.REVIEW) review.push(progress);
    else if (progress.state === STATES.MASTERED) mastered.push(progress);
  }
  due.sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  weak.sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  learning.sort((a, b) => a.nextReview - b.nextReview);
  newCards.sort((a, b) => a.nextReview - b.nextReview);
  review.sort((a, b) => a.nextReview - b.nextReview);
  mastered.sort((a, b) => a.nextReview - b.nextReview);
  const ordered = [];
  for (const bucket of [due, weak, learning, newCards, review, mastered]) {
    for (const progress of bucket) ordered.push(progress);
  }
  const result = [];
  for (const progress of ordered) {
    if (result.length >= limit) break;
    result.push(make(progress));
  }
  return result;
}

// Total pool the sprint can draw from, independent of the session-size target.
export function sprintEligibleCount(vocabulary, progressMap) {
  // PERF: the count only asks "is this stored record's word in the deck?".
  // The previous version built a Set of every deck id and then looked every
  // stored record up in it; the set was rebuilt on every call. A Set of the
  // deck's ids is still the right shape (the deck is large and the records are
  // many), but it is only worth building when the deck is non-empty, and the
  // walk of the stored records now uses the map's own values, which is one
  // array instead of a `for...in` walk plus an own-property check per key.
  const deck = Array.isArray(vocabulary) ? vocabulary : [];
  if (deck.length === 0) return 0;
  const ids = new Set();
  for (const entry of deck) ids.add(entry?.id);
  let count = 0;
  const source = progressMap && typeof progressMap === 'object' ? progressMap : {};
  for (const progress of Object.values(source)) {
    if (progress && ids.has(progress.id)) count += 1;
  }
  return count;
}

// The sprint asks each word at a retrieval level the learner has actually earned,
// instead of rotating question types by attempt count. The levels form a difficulty
// ladder: recognition (choose the meaning) -> recall (choose the word) -> spelling
// (produce the word). `updateProgress` sets `weak` on every wrong answer, so the
// stored state is a reliable record of the last graded outcome and no new persisted
// field is needed. A `new` word keeps recognition: its first graded contact happens
// immediately after the introduction (entry #23), and a production-first attempt
// would record an unsupported guess as a failure.
export const RETRIEVAL_LADDER = Object.freeze([MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING]);
// How many other cards are answered between a first pass and its consolidation.
export const SPRINT_CONSOLIDATION_GAP = 3;

export function sprintRetrievalDemand(progress) {
  const state = progress?.state;
  const streak = Number(progress?.streak) || 0;
  if (state === STATES.MASTERED) return MODES.SPELLING;
  if (state === STATES.REVIEW) return streak >= 3 ? MODES.SPELLING : MODES.RECALL;
  if (state === STATES.LEARNING) return MODES.RECALL;
  // `weak` means the last graded answer was wrong: step back to the supported
  // level so the word can be rebuilt before production is asked for again.
  return MODES.RECOGNITION;
}

// A consolidation is the second, delayed retrieval of the same word. It is asked
// one level higher after a success, and never lower than recall after a miss, so
// the extra turn always asks for at least as much as the corrective retry does.
export function consolidationDemand({ correct, demand } = {}) {
  const index = RETRIEVAL_LADDER.indexOf(demand);
  const floor = RETRIEVAL_LADDER.indexOf(MODES.RECALL);
  if (index < 0) return RETRIEVAL_LADDER[floor];
  if (correct === true) return RETRIEVAL_LADDER[Math.min(RETRIEVAL_LADDER.length - 1, index + 1)];
  return RETRIEVAL_LADDER[Math.max(index, floor)];
}

// One delayed re-retrieval per sprint word, and only when the first pass was not
// already a produced answer: a correct spelling needs no reminder, while a word
// that was missed or merely recognised has not been recalled after a gap yet.
export function needsConsolidationTurn({ correct, demand, practice = false, consolidation = false } = {}) {
  if (practice || consolidation) return false;
  if (correct !== true) return true;
  return demand !== MODES.SPELLING;
}

export function consolidationTurnNote(actualGap = SPRINT_CONSOLIDATION_GAP) {
  const gap = Number.isFinite(actualGap) ? Math.max(0, Math.floor(actualGap)) : SPRINT_CONSOLIDATION_GAP;
  if (gap === 0) {
    return 'Lượt củng cố cuối phiên: kiểm tra lại từ này ngay ở mức khó hơn vì không còn thẻ nào khác phía sau. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.';
  }
  if (gap < SPRINT_CONSOLIDATION_GAP) {
    return `Lượt củng cố cuối phiên: nhắc lại từ này sau ${gap} thẻ còn lại ở mức khó hơn. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.`;
  }
  return 'Lượt củng cố: nhắc lại từ này sau vài thẻ khác ở mức khó hơn. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.';
}

export function consolidationResultNote(correct, actualGap = SPRINT_CONSOLIDATION_GAP) {
  if (!correct) {
    return 'Củng cố chưa đạt: lịch ôn vẫn theo lần trả lời đầu tiên; từ sẽ gặp lại khi đến hạn.';
  }
  const gap = Number.isFinite(actualGap) ? Math.max(0, Math.floor(actualGap)) : SPRINT_CONSOLIDATION_GAP;
  if (gap === 0) {
    return 'Củng cố đạt: bạn đã nhớ lại từ này ở lượt kiểm tra cuối phiên. Lịch ôn và độ chính xác lần đầu được giữ nguyên.';
  }
  if (gap < SPRINT_CONSOLIDATION_GAP) {
    return `Củng cố đạt: bạn đã nhớ lại từ này sau ${gap} thẻ còn lại cuối phiên. Lịch ôn và độ chính xác lần đầu được giữ nguyên.`;
  }
  return 'Củng cố đạt: bạn đã nhớ lại từ này sau vài thẻ khác. Lịch ôn và độ chính xác lần đầu được giữ nguyên.';
}

// Insert the re-retrieval behind `gap` other cards whenever the remaining unseen
// queue makes `gap` achievable, and at `nonPracticeEnd` near the end of the
// session so final unseen cards run ahead of trailing consolidations and inherit
// those consolidations as real spacing. Never drops a consolidation turn, even
// when 0, 1, or 2 cards remain, and always keeps corrective retries last.
export function queueConsolidation(session, item, demand, gap = SPRINT_CONSOLIDATION_GAP, firstPassTurn = null) {
  if (!Array.isArray(session) || !session.includes(item)) return false;
  if (item.practice || item.consolidation || item.consolidationQueued) return false;
  item.consolidationQueued = true;
  let nonPracticeEnd = session.length;
  while (nonPracticeEnd > 1 && session[nonPracticeEnd - 1]?.practice) nonPracticeEnd -= 1;
  let unseenRemaining = 0;
  for (let i = 1; i < nonPracticeEnd; i += 1) {
    if (!session[i]?.practice && !session[i]?.consolidation) unseenRemaining += 1;
  }
  const index = unseenRemaining > gap
    ? Math.min(gap + 1, nonPracticeEnd)
    : nonPracticeEnd;
  session.splice(index, 0, {
    vocab: item.vocab,
    progress: item.progress,
    consolidation: true,
    demand,
    firstPassTurn: Number.isInteger(firstPassTurn) ? firstPassTurn : null,
    scheduledAfter: Math.max(0, index - 1)
  });
  return true;
}

// Rotates a skipped non-consolidation card to the back of `session` while
// keeping any queued consolidation behind enough non-skipped cards to preserve
// its remaining required gap whenever enough other cards exist, without ever
// leaving `skipped` at index 0 when another card is available.
export function skipSessionCard(session, completedTurns = 0, gap = SPRINT_CONSOLIDATION_GAP) {
  const current = session?.[0];
  if (!current || current.consolidation) return false;
  if (session.length <= 1) return true;
  const skipped = session.shift();
  session.push(skipped);
  const consolidations = [];
  const rest = [];
  for (let i = 0; i < session.length; i += 1) {
    if (session[i]?.consolidation) consolidations.push(session[i]);
    else rest.push(session[i]);
  }
  if (!consolidations.length) return true;
  session.length = 0;
  session.push(...rest);
  for (const c of consolidations) {
    const elapsed = Number.isInteger(c.firstPassTurn)
      ? Math.max(0, completedTurns - c.firstPassTurn - 1)
      : Math.max(0, gap - (Number.isFinite(c.scheduledAfter) ? c.scheduledAfter : gap));
    const needed = Math.max(0, gap - elapsed);
    // Two-part rule (mirrored by the replay oracle in static-app.test.js):
    // `needed` decays with EVERY graded turn (elapsed uses sessionStats
    // .completedTurns — a graded practice retry of another word is real
    // retrieval evidence for the session, while a skipped card never grades
    // and never closes the gap), and the INSERTION POINT below counts only
    // REAL intervening first-pass retrievals so the consolidation is placed
    // behind at least `needed` real cards. An unsatisfied consolidation must
    // never jump ahead of a real first-pass card that is still queued — the
    // old absolute-position clamp put it at the front when skips dominated
    // the queue, collapsing the gap to 0.
    let realSeen = 0;
    let target = session.length;
    for (let i = 0; i < session.length; i += 1) {
      if (session[i]?.practice || session[i]?.consolidation) continue;
      realSeen += 1;
      if (realSeen >= needed) { target = i + 1; break; }
    }
    session.splice(target, 0, c);
  }
  return true;
}

// Worst case for a sprint: one first pass, one consolidation and one corrective
// retry per queued word. Tests assert the bound so no path can grow it silently.
export function sprintTurnBudget(size) {
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  return limit * 3;
}

export function queuePractice(session, item) {
  if (!Array.isArray(session) || !session.includes(item)) return false;
  if (item.practice || item.consolidation || item.practiceQueued) return false;
  item.practiceQueued = true;
  session.push({ vocab: item.vocab, progress: item.progress, practice: true });
  return true;
}

// The introduction rule lives in its own leaf module, because the study
// planner needs it too and the study planner is reachable from here. The
// session planner forwards it for the import sites that already used it.
export { matchFirstLookPairs, needsFirstLook, turnNeedsFirstLook } from './first-look.js';

// Only an unrevealed card whose answer is still hidden may be graded by picking
// an option or typing; a revealed card can only be graded by explicit
// self-assessment, so the reported result never comes from the shown answer.
export function canGradeBySelection({ answered = false, revealed = false, hasQuestion = false } = {}) {
  return Boolean(hasQuestion && !answered && !revealed);
}

// A spelling submission must contain typed text. A blank or whitespace-only
// submission is not an attempt: grading it wrong would inflate the error counters
// and queue corrective practice for a question the learner never answered.
export function hasSubmissionAnswer(question, answer) {
  if (!question) return false;
  if (question.mode === MODES.SPELLING || question.mode === MODES.FILL_VI) {
    return Boolean(String(answer ?? '').trim());
  }
  return typeof answer === 'string' && answer.length > 0;
}
