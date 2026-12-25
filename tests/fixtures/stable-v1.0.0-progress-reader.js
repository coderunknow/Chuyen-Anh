// The progress reader shipped in the stable build (root index.html on `main`, git blob
// 0f2b3a49f1e4aa6bbddb7800031e987d30ded46a). Copied verbatim, with the STATES constants it needs.
// It is the code a learner's stable browser runs on every progress load and save, so the
// preview-to-stable round trip is tested against it rather than against a paraphrase.
// Do not edit: a change here is a claim about the shipped stable build, not about this branch.

const STATES = Object.freeze({
  NEW: 'new',
  LEARNING: 'learning',
  WEAK: 'weak',
  REVIEW: 'review',
  MASTERED: 'mastered'
});
const VALID_STATES = new Set(Object.values(STATES));

function deriveStudiedState({ correctCount, wrongCount, streak, interval }) {
  if (wrongCount > 0 && streak === 0) return STATES.WEAK;
  if (interval >= 21 && correctCount >= 5 && streak >= 3) return STATES.MASTERED;
  if (streak >= 2 && (correctCount >= 3 || interval >= 2)) return STATES.REVIEW;
  return STATES.LEARNING;
}

export function sanitizeProgress(value, id, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numeric = ['correctCount', 'wrongCount', 'streak', 'nextReview', 'interval', 'ease', 'difficulty'];
  if (numeric.some(key => value[key] !== undefined && (!Number.isFinite(value[key]) || value[key] < 0))) return null;
  const correctCount = Math.floor(value.correctCount || 0);
  const wrongCount = Math.floor(value.wrongCount || 0);
  const streak = Math.floor(value.streak || 0);
  const lastReviewed = Number.isFinite(value.lastReviewed) ? value.lastReviewed : null;
  const nextReview = Number.isFinite(value.nextReview) ? value.nextReview : now;
  const interval = Math.min(180, value.interval || 0);
  const ease = Math.min(2.8, Math.max(1.3, value.ease || 2.5));
  const difficulty = Math.min(1, Math.max(0, value.difficulty || 0));
  const hasGradedHistory = correctCount > 0 || wrongCount > 0;
  const hasScheduleEvidence = hasGradedHistory || lastReviewed !== null || interval > 0 || streak > 0;

  
  
  if (!hasScheduleEvidence || (value.state === STATES.NEW && !hasGradedHistory)) {
    return {
      id: String(id),
      state: STATES.NEW,
      correctCount: 0,
      wrongCount: 0,
      streak: 0,
      lastReviewed: null,
      nextReview,
      interval: 0,
      ease: 2.5,
      difficulty: 0
    };
  }

  
  
  const state = VALID_STATES.has(value.state) && value.state !== STATES.NEW
    ? value.state
    : deriveStudiedState({ correctCount, wrongCount, streak, interval });

  return {
    id: String(id),
    state,
    correctCount,
    wrongCount,
    streak,
    lastReviewed,
    nextReview,
    interval,
    ease,
    difficulty
  };
}
