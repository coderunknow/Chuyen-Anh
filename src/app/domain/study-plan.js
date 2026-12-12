import { STATES } from '../core/constants.js';
import { normalize } from '../core/state-and-storage.js';
import { glossEqualsWord, glossPromptUsable, glossSegmentEqualsWord, maskAnswerInPrompt, usableClozeExample } from './masks.js';
import { countDistractorCandidates, hasDistractor } from './question-builder.js';
import { isDue } from './scheduler.js';
import { turnNeedsFirstLook } from './session-plan.js';
import { DEFAULT_EXERCISES, EXERCISE_ORDER, EXERCISE_TYPES, MATCH_PAIRS_PER_BOARD, OPTION_COUNT, PRIORITY_FOCUS_SHARE, STUDY_GROUPS, STUDY_GROUP_ORDER } from './study-config.js';
import { MEANING_MODES, sanitizePresentation } from '../storage/study-settings.js';
import { isTypableHeadword } from './typed-headword.js';

// True when a gloss must be withheld *before the learner has answered*. The
// stimulus of a question (the Vietnamese prompt of a recall card, the four
// glosses of a recognition card, the sentence of a cloze) is the exercise
// itself: hiding it would delete practice instead of protecting the answer, so
// callers pass `answered: true` there and the text is always printed.
export function meaningConcealed(presentation, { answered = false } = {}) {
  return sanitizePresentation(presentation).meanings === MEANING_MODES.HIDE && answered !== true;
}

// rc5: hiding meanings hides the *answer*, never the clues the exercise needs.
// The optional first-look introduction exists only to print the gloss before
// retrieval, so when glosses are hidden the stage is skipped outright: nothing
// in it is left that the learner may see, and a masked introduction would be a
// blank panel with a per-item "show meaning" button. Required stimuli stay
// visible — the Vietnamese prompt of a recall or spelling card, a cloze's own
// sentence, a Vietnamese definition inside a word-completion task.
export function meaningPreviewEnabled(presentation) {
  return sanitizePresentation(presentation).meanings === MEANING_MODES.SHOW;
}

// One decision point for "does this turn open with a preview?" so the word flow
// and the phrase flow cannot drift apart.
export function previewStageVisible(presentation, item) {
  return meaningPreviewEnabled(presentation) && turnNeedsFirstLook(item);
}

export const STATE_PRIORITY = Object.freeze({ weak: 0, learning: 1, review: 2, new: 3, mastered: 4 });

// The candidate pool of each approved group, using the app's existing state
// semantics: `due` is isDue(), `weak` is STATES.WEAK, `new` is STATES.NEW and
// `review` is STATES.REVIEW. No new vocabulary state is introduced.
//
// PERF: one pass over the stored records. The previous version materialised the
// whole progress map as an array (`Object.values`), filtered it into a second
// array and then filtered it four more times, once per group — five arrays of
// up to 8,112 records for every redraw of the study panel. The groups are
// disjoint except for `due`, which overlaps the state groups by design, so the
// buckets are filled in a single walk and sorted afterwards.
export function studyGroupCandidates(vocabulary, progressMap, now = Date.now()) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  // The id -> row map is filled with a loop: `entries.map(entry => [entry.id, entry])`
  // allocated one two-element array per row before the Map ever saw it.
  const byId = new Map();
  for (const entry of entries) byId.set(entry.id, entry);
  const due = [];
  const weak = [];
  const fresh = [];
  const review = [];
  const source = progressMap && typeof progressMap === 'object' ? progressMap : {};
  // One flat array of the stored records, walked in the map's own key order.
  // The previous version built that array with `Object.values` and then
  // filtered it into a second array, and filtered that one four more times.
  const records = Object.values(source);
  for (const progress of records) {
    if (!progress || !byId.has(progress.id)) continue;
    if (isDue(progress, now)) due.push(progress);
    if (progress.state === STATES.WEAK) weak.push(progress);
    if (progress.state === STATES.NEW) fresh.push(progress);
    if (progress.state === STATES.REVIEW) review.push(progress);
  }
  due.sort((a, b) => STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state]
    || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  weak.sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  fresh.sort((a, b) => a.nextReview - b.nextReview);
  review.sort((a, b) => a.nextReview - b.nextReview);
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  return { due: due.map(make), weak: weak.map(make), new: fresh.map(make), review: review.map(make) };
}

// The groups the learner has switched on. The study panel used to learn this
// list by starting a whole priority session and reading its result, which cost
// a full scan of the deck on every redraw to learn a four-item answer.
export function enabledStudyGroups(groups = null) {
  return STUDY_GROUP_ORDER.filter(group => (groups ? groups[group] !== false : true));
}

export function countStudyGroups(buckets) {
  const counts = {};
  const unique = new Set();
  for (const group of STUDY_GROUP_ORDER) {
    const items = Array.isArray(buckets?.[group]) ? buckets[group] : [];
    counts[group] = items.length;
    for (const item of items) unique.add(item.progress.id);
  }
  counts.unique = unique.size;
  return counts;
}

// Builds the priority session: enabled groups only, union by vocabulary id, a
// focus quota from the focus group, then a round-robin interleave of the rest.
// Selection is deterministic; the focus changes allocation, never scheduling.
export function selectPrioritySession(vocabulary, progressMap, {
  groups = null,
  focus = STUDY_GROUPS.DUE,
  size = 20,
  now = Date.now(),
  poolIds = null
} = {}) {
  const enabled = enabledStudyGroups(groups);
  const buckets = studyGroupCandidates(vocabulary, progressMap, now);
  const pool = poolIds && typeof poolIds.has === 'function' ? poolIds : null;
  if (pool) {
    for (const group of STUDY_GROUP_ORDER) {
      buckets[group] = buckets[group].filter(item => pool.has(item.progress.id));
    }
  }
  // Only enabled groups may contribute candidates; a disabled group is not a
  // silent fallback and its words are not counted as eligible.
  const activeBuckets = {};
  for (const group of STUDY_GROUP_ORDER) {
    activeBuckets[group] = enabled.includes(group) ? buckets[group] : [];
  }
  const counts = countStudyGroups(activeBuckets);
  const budget = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  const focusGroup = enabled.includes(focus) ? focus : enabled[0];
  const selected = [];
  const selectedIds = new Set();
  const take = item => {
    if (!item || selectedIds.has(item.progress.id) || selected.length >= budget) return false;
    selectedIds.add(item.progress.id);
    selected.push(item);
    return true;
  };

  const focusItems = activeBuckets[focusGroup] || [];
  const focusQuota = budget > 0
    ? Math.min(focusItems.length, Math.max(1, Math.ceil(budget * PRIORITY_FOCUS_SHARE)))
    : 0;
  let focusTaken = 0;
  for (const item of focusItems) {
    if (focusTaken >= focusQuota) break;
    if (take(item)) focusTaken += 1;
  }

  const queues = new Map(enabled.map(group => [group, [...(activeBuckets[group] || [])]]));
  const order = [...enabled];
  let cursor = 0;
  let advanced = true;
  while (selected.length < budget && advanced) {
    advanced = false;
    for (let step = 0; step < order.length && selected.length < budget; step += 1) {
      const group = order[(cursor + step) % order.length];
      const queue = queues.get(group);
      let candidate = null;
      while (queue.length) {
        const next = queue.shift();
        if (!selectedIds.has(next.progress.id)) { candidate = next; break; }
      }
      if (candidate) {
        take(candidate);
        advanced = true;
      }
    }
    cursor += 1;
  }

  return {
    items: selected,
    counts,
    uniqueTotal: counts.unique,
    groups: enabled,
    focus: focusGroup,
    size: budget,
    focusQuota,
    focusTaken,
    shortfall: Math.max(0, budget - selected.length),
    requestedFocus: focus
  };
}

// Which headwords can be typed lives in domain/typed-headword.js (a leaf module), because
// answer-guards.js needs it too and importing it from here closed an import cycle.
// Re-exported so every existing import site keeps the same name.
export { isTypableHeadword } from './typed-headword.js';

// Exercise availability is data-driven: cloze needs a real example sentence,
// matching needs four usable pairs, multiple choice needs a distinct distractor.
// A board is playable only when every word and every meaning on it is
// distinct after the app's answer-text normalization. The planner below enforces
// this while grouping; the predicate states the invariant for tests. It lives here,
// next to the planner, because grading.js is not allowed to import question-builder.js
// (that direction closed an import cycle); grading.js re-exports it.
//
// PERF: the availability of one row for one exercise type depends on the row and
// on the deck it is asked against — never on the learner's progress. The study
// panel asks it for every word of the pool on every redraw, and each question
// scans the deck for distinct options, so one redraw paid
// (pool x exercise types x deck) comparisons: it was the largest single cost of
// a Learn-home redraw. The deck is immutable, so the answer is remembered: the
// first redraw computes it, every later one reads it. The cache is keyed on the
// deck's identity as well, so a new CEFR selection (a new filtered deck) is
// answered again from scratch and never mixes two decks' answers.
const availabilityCache = new WeakMap();

function cachedAvailability(vocabulary, entry, type, compute) {
  if (!vocabulary || typeof vocabulary !== 'object' || !entry || typeof entry !== 'object') return compute();
  let byEntry = availabilityCache.get(vocabulary);
  if (!byEntry) {
    byEntry = new WeakMap();
    availabilityCache.set(vocabulary, byEntry);
  }
  let byType = byEntry.get(entry);
  if (!byType) {
    byType = new Map();
    byEntry.set(entry, byType);
  }
  if (byType.has(type)) return byType.get(type);
  const result = compute();
  byType.set(type, result);
  return result;
}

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

export function exerciseAvailability(type, item, vocabulary) {
  const entry = item?.vocab || item;
  if (!entry || !entry.word || !entry.meaning) return false;
  return cachedAvailability(vocabulary, entry, type, () => {
    // rc7: availability also applies the answer-leakage guards the generator
    // enforces, so the planner can never plan a turn the generator would have
    // to refuse. A gloss that is only the answer (or, for typed Vietnamese,
    // one recorded sense of it) cannot be asked in the direction that would
    // print stimulus and answer as the same text, and cloze needs an example
    // that can actually be blanked without leaving the answer in view.
    if (type === EXERCISE_TYPES.MC_EN_VI) {
      return !glossEqualsWord(entry) && hasDistractor(vocabulary, entry, 'meaning');
    }
    if (type === EXERCISE_TYPES.MC_VI_EN) {
      return glossPromptUsable(entry) && hasDistractor(vocabulary, entry, 'word');
    }
    if (type === EXERCISE_TYPES.MC4) {
      return !glossEqualsWord(entry) && countDistractorCandidates(vocabulary, entry, 'meaning') >= OPTION_COUNT - 1;
    }
    if (type === EXERCISE_TYPES.FILL_VI) return Boolean(String(entry.meaning).trim()) && !glossSegmentEqualsWord(entry);
    if (type === EXERCISE_TYPES.FILL_EN) return isTypableHeadword(entry.word) && glossPromptUsable(entry);
    if (type === EXERCISE_TYPES.CLOZE) return usableClozeExample(entry) !== null;
    if (type === EXERCISE_TYPES.MATCH) return Boolean(String(entry.word).trim() && String(entry.meaning).trim()) && !glossEqualsWord(entry);
    if (type === EXERCISE_TYPES.FLASHCARD) return true;
    return false;
  });
}

export function exercisePoolAvailability(items, vocabulary, type) {
  const list = Array.isArray(items) ? items : [];
  // A count, so it counts: the previous version built a filtered array of the
  // whole pool and read its length.
  let available = 0;
  for (const item of list) {
    if (exerciseAvailability(type, item, vocabulary)) available += 1;
  }
  return available;
}

export function nextBalancedType(allowed, counts, lastType) {
  const candidates = allowed.filter(type => type !== lastType);
  const pool = candidates.length ? candidates : allowed;
  return pool.reduce((best, type) => (counts[type] < counts[best] ? type : best), pool[0]);
}

// Turns the selected words into a mixed exercise plan. Order of the words is
// preserved; matching boards consume four consecutive words and are spread
// evenly among the single-card turns. A word that no enabled exercise can
// support is reported instead of being silently given an unsupported type.
export function buildExercisePlan(items, {
  exercises = DEFAULT_EXERCISES,
  vocabulary = [],
  matchPairs = MATCH_PAIRS_PER_BOARD
} = {}) {
  const list = Array.isArray(items) ? [...items] : [];
  const enabled = EXERCISE_ORDER.filter(type => exercises?.[type] === true);
  const boardSize = Math.max(2, Math.floor(Number(matchPairs) || MATCH_PAIRS_PER_BOARD));
  const boards = [];
  const singles = [];
  const dropped = [];
  const queue = [...list];

  // WHY A WORD DID NOT GET A BOARD. A word can be left out of a matching
  // board for reasons the per-word availability check cannot see: the board
  // was full, the session had no board space left, or the word's gloss
  // duplicates one already on the board (the board would be ambiguous). The
  // word itself is fine -- it CAN be matched -- so the drop must not be
  // reported as "no exercise type fits", which would be false.
  //
  // The reason is recorded only when the word could have been matched
  // (`exerciseAvailability` for MATCH holds). When the word cannot be
  // matched at all, the drop stays a per-word availability failure and the
  // availability report explains it properly.
  const boardFailure = new Map();

  if (enabled.includes(EXERCISE_TYPES.MATCH)) {
    const maxBoards = list.length >= boardSize
      ? Math.max(1, Math.min(Math.floor(list.length / boardSize), Math.floor(list.length / (boardSize * 2))))
      : 0;
    while (queue.length >= boardSize && boards.length < maxBoards) {
      // A board is built only from pairs whose words and meanings are all
      // distinct after normalization: the dataset records one gloss for
      // several headwords, and two identical meaning tiles would make the
      // board ambiguous however the learner plays it. Words that cannot
      // join this board stay queued for single-card turns, so no eligible
      // word is lost.
      const group = [];
      const rest = [];
      const usedWords = new Set();
      const usedMeanings = new Set();
      for (const item of queue) {
        const entry = item?.vocab || item;
        const wordKey = normalize(entry?.word);
        // The board prints each gloss with its own headword masked out, so
        // distinctness is judged on the text the learner will actually see.
        const meaningKey = normalize(entry ? maskAnswerInPrompt(entry.meaning, entry.word) : '');
        const canMatch = exerciseAvailability(EXERCISE_TYPES.MATCH, item, vocabulary);
        if (group.length < boardSize
          && wordKey && meaningKey && !usedWords.has(wordKey) && !usedMeanings.has(meaningKey)
          && canMatch) {
          group.push(item);
          usedWords.add(wordKey);
          usedMeanings.add(meaningKey);
        } else {
          if (canMatch) {
            // A full board is reported before a duplicate, because a full
            // board is the more accurate description of a word that was
            // never considered for a slot.
            if (group.length >= boardSize) boardFailure.set(item, 'no-board-space');
            else boardFailure.set(item, 'duplicate-board-pair');
          }
          rest.push(item);
        }
      }
      if (group.length < boardSize) break;
      boards.push({ type: EXERCISE_TYPES.MATCH, items: group });
      queue.length = 0;
      queue.push(...rest);
    }
    // Words still queued when the loop ended never found a board: the session
    // ran out of board space, or too few words remained for a whole board.
    //
    // Only a word that COULD have been matched is blamed on the board. A word
    // the matching board can never use -- a blank gloss, or a gloss that
    // repeats the headword -- would be told "no matching-board space left",
    // which is false: the board was never the problem. Such a word keeps the
    // ordinary per-word availability failure, and the report explains the
    // requirement that actually failed.
    for (const item of queue) {
      if (boardFailure.has(item)) continue;
      if (exerciseAvailability(EXERCISE_TYPES.MATCH, item, vocabulary)) {
        boardFailure.set(item, 'no-board-space');
      }
    }
  }
  singles.push(...queue);

  const singleTypes = enabled.filter(type => type !== EXERCISE_TYPES.MATCH);
  const counts = {};
  for (const type of EXERCISE_ORDER) counts[type] = 0;
  let lastType = null;
  const singleTurns = [];
  for (const item of singles) {
    const allowed = singleTypes.filter(type => exerciseAvailability(type, item, vocabulary));
    if (!allowed.length) {
      // The entry travels with the drop so the interface can say WHICH
      // requirement failed, not only that one did. `entry` is the vocabulary
      // row; `item.vocab` is the same row under the name the planner uses.
      // A board reason, when there is one, is the accurate description: the
      // word could have been matched, it simply did not get a board. Without
      // it the summary would claim the word supports no exercise at all,
      // which is false.
      const boardReason = boardFailure.get(item);
      dropped.push({
        id: item?.progress?.id,
        word: item?.vocab?.word,
        entry: item?.vocab || item,
        reason: boardReason || 'no-enabled-exercise',
        exercise: boardReason ? EXERCISE_TYPES.MATCH : null
      });
      continue;
    }
    const type = nextBalancedType(allowed, counts, lastType);
    counts[type] += 1;
    lastType = type;
    singleTurns.push({ type, item });
  }
  counts[EXERCISE_TYPES.MATCH] += boards.length;

  // Spread the boards through the single-card turns, never two boards in a row.
  const turns = [];
  const boardCount = boards.length;
  const singleCount = singleTurns.length;
  const spacing = boardCount ? Math.ceil((singleCount + 1) / (boardCount + 1)) : 0;
  let singleIndex = 0;
  let boardIndex = 0;
  while (singleIndex < singleCount || boardIndex < boardCount) {
    // The first board may open the session; every later one waits for its slot.
    // Without the `boardIndex === 0` guard both boards were placed back to back.
    if (boardIndex < boardCount && ((boardIndex === 0 && singleIndex === 0) || singleIndex >= (boardIndex + 1) * spacing)) {
      turns.push({ ...boards[boardIndex] });
      boardIndex += 1;
      continue;
    }
    if (singleIndex < singleCount) {
      turns.push(singleTurns[singleIndex]);
      singleIndex += 1;
    } else {
      turns.push({ ...boards[boardIndex] });
      boardIndex += 1;
    }
  }

  return { turns, counts, dropped, enabled };
}
