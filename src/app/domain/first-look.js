// The introduction rule for a never-studied card.
//
// WHY IT IS ITS OWN MODULE. Two modules need this rule: the session planner
// asks whether a turn still owes the learner its introduction, and the study
// planner asks the same question when it decides whether the introduction
// stage is visible at all. The session planner also needs the availability
// rules, and those live with the study planner -- so if this rule stayed in
// the session planner, the two planners would import each other and the
// application graph would carry a cycle again.
//
// The rule itself is unchanged. It lives here, both former participants import
// this leaf instead of each other, and the session planner forwards it for
// the import sites that already used it.

import { STATES } from '../core/constants.js';

// A never-studied card is introduced before it is graded. Without that step the
// first graded answer is a guess between four options, and a lucky guess would
// be recorded as a successful retrieval and move the review schedule forward.
export function needsFirstLook(item) {
  return Boolean(item && item.progress && !item.practice && !item.consolidation && !item.taught
    && item.progress.state === STATES.NEW);
}

// A matching board grades several words in one turn, so its introduction rule
// is per pair: every still-new pair is introduced before the board is played,
// exactly as a single new card is introduced before its question. Pairs that
// already carry graded history need no introduction.
export function matchFirstLookPairs(turn) {
  if (!turn?.match || !Array.isArray(turn.pairs)) return [];
  return turn.pairs.filter(pair => pair?.progress?.state === STATES.NEW && !pair.taught);
}

// One first-look contract for every turn shape: single cards delegate to
// needsFirstLook, matching boards to their still-new pairs.
export function turnNeedsFirstLook(item) {
  if (item?.match) return matchFirstLookPairs(item).length > 0;
  return needsFirstLook(item);
}
