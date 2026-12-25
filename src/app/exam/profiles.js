// C4 — the Exam Engine's declarative profiles (owner answer 59, DP-16).
//
// One engine serves several exam systems, and a profile is what makes "several" honest: scoring,
// timer, question types and grading policy are declared per profile rather than shared and then
// special-cased. This module is data plus a lookup. It deliberately imports nothing — not the
// grader, not the clock, not the parser — because a profile must not be able to change how an
// answer is graded. The tests in `tests/exam-profiles.test.mjs` assert that separation from the
// outside, and they check the constants below against the modules that actually enforce them, so
// a profile cannot drift away from the behaviour it claims to describe.
//
// The Chuyên Anh profile is a *description of what already ships*, not a proposal. Every value
// here was read out of `exam-clock.js`, `answer-keys.js` and `rubric-grading.js`. Changing one of
// them to match a profile would be the wrong direction: the profile follows the code.
//
// Not in this module, and not started by it: any screen (Phase B owns layout, and DP-17 only
// released the exam-setup screen on prototype A), any second profile (C5/C7/C8 own those, and a
// profile for an exam system we have not verified must not be written), and any change to the
// grading path.

/** Every profile id this build knows. Adding one is a content decision, not a layout decision. */
export const EXAM_PROFILE_IDS = Object.freeze(['chuyen-anh-grade10']);

/** Used only when the caller expresses no preference at all — never as a fallback for a typo. */
export const DEFAULT_EXAM_PROFILE_ID = 'chuyen-anh-grade10';

const CHUYEN_ANH = Object.freeze({
  id: 'chuyen-anh-grade10',
  label: 'Chuyên Anh grade 10',
  examSystem: 'Vietnamese grade-10 specialised English entrance exam',

  // `examMajorSkill()` is the only thing that assigns a skill to a section, and these are exactly
  // the values it can return plus the empty string for a section it cannot classify. A profile that
  // listed a skill the parser never produces would be describing a paper that does not exist.
  sections: Object.freeze([
    'listening',
    'phonetics',
    'lexico',
    'reading',
    'writing',
    'speaking',
    '',
  ]),

  // The values `parseExamQuestions()` assigns to `responseType`. `text` covers short answers and
  // transformations; `essay` is the rubric path.
  questionTypes: Object.freeze(['choice', 'multiple', 'true-false', 'text', 'essay']),

  timerPolicy: Object.freeze({
    // `EXAM_TIMER_MODES`. `off` still carries a deadline — answer 61 wants auto-submit to work with
    // the clock hidden, and hiding the clock is not the same as abandoning the deadline.
    modes: Object.freeze(['countdown', 'elapsed', 'off']),
    // Authentic duration is *derived*, not published: DP-37. The archive carries no verified
    // official per-section or per-paper timing, so the profile records the derivation and labels it.
    authenticDuration: Object.freeze({
      basis: 'scorable-items',
      secondsPerItem: 60,
      minMinutes: 1,
      maxMinutes: 360,
      publishedByExamAuthority: false,
      label: 'derived',
    }),
    pauseResume: true,
    autoSubmitOnExpiry: true,
    autoSubmitCanBeTurnedOff: true,
    // Section budgets are proportional to scorable items and are labelled derived (DP-37).
    sectionBudgets: 'derived-proportional',
  }),

  scoringPolicy: Object.freeze({
    // The denominator is the scorable count, not the item count — the exam-practice copy states
    // this to the learner on every paper.
    denominator: 'scorable-items',
    ungradeable: 'exempt-from-objective-denominator',
    // Essays are graded through an advisory 4-criterion rubric, never as a right/wrong pair.
    essay: 'advisory-4-criterion-rubric',
    // An app-calculated score must be labelled provisional; it is never presented as official.
    provisionalLabelRequired: true,
    // A key with no official cross-check is an inference: a different answer is not a proven mistake.
    inferredKeys: 'flagged-not-certain',
  }),

  exemptionRules: Object.freeze({
    // Exactly the categories `answer-keys.js` and `rubric-grading.js` can emit.
    categories: Object.freeze([
      'open_ended_writing_or_speaking',
      'missing_stimulus',
      'ocr-structural-defect',
      'no-source-answer',
      'essay-open-ended-exempt',
    ]),
    // A learner correction can make an exempt item scorable again; the curated key is the authority
    // until then.
    authority: 'curated-key-then-learner-correction',
  }),

  provenanceRequirements: Object.freeze({
    // C1 shipped this schema and froze it for the phase; a profile may require it, never relax it.
    schema: 'docs/v1.1.0/exam-provenance.schema.json',
    requiredBlocks: Object.freeze(['provenance', 'verification', 'copyright']),
    curatedKeys: 'sha256-bound',
    // `reposted` describes where a copy came from, never whether redistributing it is allowed.
    repostedDescribes: 'provenance-only',
  }),
});

/** The registry. Frozen at every level a caller could reach, so a profile cannot be edited in place. */
export const EXAM_PROFILES = Object.freeze({
  'chuyen-anh-grade10': CHUYEN_ANH,
});

/**
 * Look a profile up, failing closed.
 *
 * Returns `null` for anything unknown — including an id that is merely misspelled. There is no
 * silent fallback here on purpose: a caller that passes a typo must not quietly receive the
 * Chuyên Anh profile and then time or score a paper under the wrong system's rules.
 */
export function getExamProfile(id) {
  if (typeof id !== 'string' || !id) return null;
  const profile = EXAM_PROFILES[id];
  return profile ?? null;
}

/**
 * Resolve a caller's preference, where "no preference" is the only thing that earns the default.
 *
 * `undefined`/`null`/`''` mean the caller did not choose, so the default applies. A non-empty
 * string that is not a known profile is a mistake, and a mistake resolves to `null` rather than to
 * a profile the caller did not ask for.
 */
export function resolveExamProfile(id) {
  if (id === undefined || id === null || id === '') {
    return EXAM_PROFILES[DEFAULT_EXAM_PROFILE_ID] ?? null;
  }
  return getExamProfile(id);
}

/**
 * Structural validation. Returns a list of problems; an empty list means the profile is usable.
 *
 * This checks shape and cross-module agreement, not whether an exam system was described
 * correctly — only a human who has that exam system's specification can answer that, and this
 * function must not pretend otherwise.
 */
export function validateExamProfile(profile) {
  const errors = [];
  // Named `problem`, not `push`: the module-graph validator refuses an identifier that another
  // module declares at top level (`domain/study-signals.js` declares `push`) unless this module
  // imports it, and importing a signal pusher into a pure-data profile module would be exactly
  // the coupling this file exists to avoid.
  const problem = (message) => errors.push(message);

  if (!profile || typeof profile !== 'object') {
    return ['profile must be an object'];
  }
  if (typeof profile.id !== 'string' || !profile.id) problem('id must be a non-empty string');
  if (typeof profile.label !== 'string' || !profile.label) problem('label must be a non-empty string');
  if (profile.id && EXAM_PROFILE_IDS.includes(profile.id) === false) {
    problem(`id ${profile.id} is not a declared profile id`);
  }

  for (const field of ['sections', 'questionTypes']) {
    const value = profile[field];
    if (!Array.isArray(value) || value.length === 0) {
      problem(`${field} must be a non-empty array`);
      continue;
    }
    if (value.some((entry) => typeof entry !== 'string')) {
      problem(`${field} entries must be strings`);
    }
    if (new Set(value).size !== value.length) problem(`${field} must not repeat an entry`);
  }

  const timer = profile.timerPolicy;
  if (!timer || typeof timer !== 'object') {
    problem('timerPolicy must be an object');
  } else {
    if (!Array.isArray(timer.modes) || timer.modes.length === 0) {
      problem('timerPolicy.modes must be a non-empty array');
    } else if (new Set(timer.modes).size !== timer.modes.length) {
      problem('timerPolicy.modes must not repeat a mode');
    }
    const derived = timer.authenticDuration;
    if (!derived || typeof derived !== 'object') {
      problem('timerPolicy.authenticDuration must be an object');
    } else {
      if (!Number.isFinite(derived.secondsPerItem) || derived.secondsPerItem <= 0) {
        problem('timerPolicy.authenticDuration.secondsPerItem must be a positive number');
      }
      if (!Number.isFinite(derived.minMinutes) || !Number.isFinite(derived.maxMinutes)) {
        problem('timerPolicy.authenticDuration bounds must be finite numbers');
      } else if (derived.minMinutes > derived.maxMinutes) {
        problem('timerPolicy.authenticDuration.minMinutes must not exceed maxMinutes');
      }
      // A duration an exam authority published would be a claim about someone else's paper.
      if (derived.publishedByExamAuthority !== false && derived.publishedByExamAuthority !== true) {
        problem('timerPolicy.authenticDuration.publishedByExamAuthority must be a boolean');
      }
    }
  }

  const scoring = profile.scoringPolicy;
  if (!scoring || typeof scoring !== 'object') {
    problem('scoringPolicy must be an object');
  } else {
    if (scoring.provisionalLabelRequired !== true) {
      problem('scoringPolicy.provisionalLabelRequired must be true: an app score is never official');
    }
    if (scoring.denominator !== 'scorable-items') {
      problem('scoringPolicy.denominator must be scorable-items');
    }
  }

  const exemptions = profile.exemptionRules;
  if (!exemptions || typeof exemptions !== 'object') {
    problem('exemptionRules must be an object');
  } else if (!Array.isArray(exemptions.categories) || exemptions.categories.length === 0) {
    problem('exemptionRules.categories must be a non-empty array');
  }

  const provenance = profile.provenanceRequirements;
  if (!provenance || typeof provenance !== 'object') {
    problem('provenanceRequirements must be an object');
  } else {
    if (!Array.isArray(provenance.requiredBlocks) || provenance.requiredBlocks.length === 0) {
      problem('provenanceRequirements.requiredBlocks must be a non-empty array');
    }
    if (provenance.repostedDescribes !== 'provenance-only') {
      problem('provenanceRequirements.repostedDescribes must be provenance-only');
    }
  }

  return errors;
}
