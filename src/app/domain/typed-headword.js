// Which headwords a learner can be asked to type, as its own leaf module.
//
// The predicate was inside `domain/study-plan.js`. `answer-guards.js` needs it (a
// spelling turn is downgraded to recall when the headword cannot be typed) and
// `study-plan.js` imports `answer-guards.js`, so the predicate closed an import cycle. It
// depends on nothing, so it lives alone in `domain/` and both callers import it directly.
//
// `study-plan.js` re-exports it, so the existing import sites, the settings planner and the
// single-file build keep the same name and the same behaviour.

// A headword can be a typed answer only if it is made of the characters a keyboard
// can produce for an English word: letters, spaces, apostrophes and hyphens.
// Notation ("+", "(", ")", "/", digits) marks a grammar point or a dictionary
// pattern, which is taught with the retrieval modes that show options instead of
// demanding an impossible keystroke sequence.
export function isTypableHeadword(word) {
  return typeof word === 'string' && /^[A-Za-z][A-Za-z'’-]*( [A-Za-z][A-Za-z'’-]*)*$/.test(word.trim());
}
