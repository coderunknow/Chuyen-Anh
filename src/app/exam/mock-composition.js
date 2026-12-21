// C5 — mock-exam composition (owner answer 60, DP-10; register row EX-01).
//
// The owner asked for three modes and this module implements exactly those three, as data
// transformations with no screen attached: `random-across-papers`, `skill-and-difficulty` and
// `authentic-structure`. A mock is never a paper. It is a *selection* of items that already
// exist in the archive, so every item carries the id of the question it came from and the record
// it came from, and the whole object says in its own first field that it is assembled practice
// material rather than an official paper. Nothing here invents a question, an answer, a score or
// a provenance field: `source`, `quality` and `answers` are copied verbatim from the record the
// item was taken from.
//
// Three rules the register (EX-01) asks for and the tests pin:
//
//   1. **Duplicate prevention.** One question id can enter a mock at most once, across every
//      mode and every pool. The first pool that claims an id keeps it, and how many were
//      dropped is recorded rather than silently deduplicated.
//   2. **Source question ids.** Every item records `sourceQuestionId` and `sourceRecordId`, so a
//      mock can always be traced back to the papers it was cut from.
//   3. **Scoring denominators.** The denominator is the profile's own
//      (`scoringPolicy.denominator`, `scorable-items` for Chuyên Anh), counted with the same
//      rule `exam-view.js` uses — a key counts when `key.scorable !== false` — so a mock cannot
//      present a larger denominator than the engine that grades it will.
//
// Difficulty deserves its own paragraph because the archive does not record one. There is no
// official difficulty field on any of the 106 records, and inventing one would be exactly the
// fabricated metadata the content rules forbid. `mockDifficultyOf` therefore publishes a
// *derived* band over features that are recorded in the transcript — the response type and the
// option set — and returns `unknown` for anything it cannot tell, including every item carrying
// an ungradable flag. The derivation travels with the result as
// `MOCK_DIFFICULTY_BASIS { basis: 'derived-item-features', label: 'derived',
// publishedByExamAuthority: false }`, the same shape `profiles.js` uses for the derived exam
// duration under DP-37. It is never presented as an official difficulty, and a filter that
// asks for `unknown` is asking for the items we refused to guess about.

import { examMajorSkill } from './answer-keys.js';

export const MOCK_SCHEMA_VERSION = 'mock-compose/1';

/** Owner answer 60's three modes, in the order the answer lists them. */
export const MOCK_MODES = Object.freeze([
  'random-across-papers',
  'skill-and-difficulty',
  'authentic-structure',
]);

/** The label every mock carries. Never "official", never "real paper". */
export const MOCK_LABEL = 'assembled-practice-material';

export const MOCK_DIFFICULTY_BANDS = Object.freeze(['basic', 'demanding', 'unknown']);

/** How difficulty was obtained. Recorded on every mock so a reader can see it is derived. */
export const MOCK_DIFFICULTY_BASIS = Object.freeze({
  basis: 'derived-item-features',
  label: 'derived',
  publishedByExamAuthority: false,
});

// The flags that make an item ungradable. An item carrying one of these is not a "hard" item —
// it is an item the engine refuses to score, so refusing to band it is the honest answer.
const MOCK_UNGRADABLE_FLAGS = Object.freeze([
  'incomplete-options',
  'option-overflow',
  'ocr-structural-defect',
  'incomplete_stimulus',
  'missing-answer',
  'invalid-key',
  'ambiguous-review',
]);

function mockError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

/**
 * The skill an item belongs to, or `''` when its section cannot be classified. `''` is a real
 * member of the profile's `sections` list — an unclassified section exists and must not be
 * silently folded into one that does not.
 */
export function mockSkillOf(question) {
  return examMajorSkill(question?.section) || '';
}

/**
 * A *derived* difficulty band. Published rule, no official claim, `unknown` when unsure:
 *
 *   - any ungradable flag            -> `unknown` (we refuse to band what we refuse to score)
 *   - `essay`, `text`, `multiple`    -> `demanding` (constructed response, or every option needed)
 *   - `choice` with 4+ options       -> `basic`
 *   - `true-false`                   -> `basic`
 *   - anything else                  -> `unknown`
 */
export function mockDifficultyOf(question) {
  const flags = Array.isArray(question?.flags) ? question.flags : [];
  if (flags.some(flag => MOCK_UNGRADABLE_FLAGS.includes(flag))) return 'unknown';
  const responseType = question?.responseType;
  if (responseType === 'essay' || responseType === 'text' || responseType === 'multiple') {
    return 'demanding';
  }
  if (responseType === 'true-false') return 'basic';
  if (responseType === 'choice') {
    const options = Array.isArray(question?.options) ? question.options.length : 0;
    return options >= 4 ? 'basic' : 'unknown';
  }
  return 'unknown';
}

/**
 * Whether an item counts toward the mock's scoring denominator. This mirrors
 * `exam-view.js`'s own rule (`key.scorable !== false`) on purpose: a mock that used a stricter
 * or looser rule than the engine that grades it would publish a denominator the score cannot
 * match.
 */
export function mockItemScorable(key) {
  return Boolean(key) && key.scorable !== false;
}

// Deterministic PRNG so a mock is reproducible from its recorded parameters. A mock whose
// composition cannot be replayed from `compositionParameters` could not be audited after the
// fact, which is the whole point of recording the seed.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mockShuffle(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function requirePositiveCount(value, where) {
  if (!Number.isInteger(value) || value < 1) {
    throw mockError('MOCK_BAD_COUNT', `${where} must be a positive integer, received ${String(value)}.`);
  }
  return value;
}

function normaliseSkills(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw mockError('MOCK_BAD_SKILLS', 'skill-and-difficulty needs a non-empty skills list.');
  }
  const skills = [];
  for (const skill of value) {
    if (typeof skill !== 'string' || !skill.trim()) {
      throw mockError('MOCK_BAD_SKILLS', 'every requested skill must be a non-empty string.');
    }
    if (!skills.includes(skill)) skills.push(skill);
  }
  return skills;
}

function normaliseBands(value) {
  if (value === undefined || value === null) return [...MOCK_DIFFICULTY_BANDS];
  if (!Array.isArray(value) || value.length === 0) {
    throw mockError('MOCK_BAD_BANDS', 'difficultyBands must be a non-empty array when given.');
  }
  for (const band of value) {
    if (!MOCK_DIFFICULTY_BANDS.includes(band)) {
      throw mockError('MOCK_BAD_BANDS', `unknown difficulty band ${JSON.stringify(band)}.`);
    }
  }
  return [...new Set(value)];
}

/**
 * Flatten every pool into unique candidates. Duplicate ids are dropped here — once, for every
 * mode — and counted so the mock can say how many it saw.
 */
function buildCandidates(pools) {
  if (!Array.isArray(pools) || pools.length === 0) {
    throw mockError('MOCK_EMPTY_POOL', 'composition needs at least one paper in the pool.');
  }
  const seen = new Set();
  const candidates = [];
  let duplicatesSkipped = 0;
  for (const pool of pools) {
    if (!pool || typeof pool !== 'object' || typeof pool.recordId !== 'string' || !pool.recordId) {
      throw mockError('MOCK_BAD_POOL', 'every pool needs a string recordId.');
    }
    if (!Array.isArray(pool.questions)) {
      throw mockError('MOCK_BAD_POOL', `pool ${pool.recordId} has no questions array.`);
    }
    const keys = pool.keys && typeof pool.keys === 'object' ? pool.keys : {};
    for (const question of pool.questions) {
      if (!question || typeof question !== 'object' || typeof question.id !== 'string' || !question.id) {
        throw mockError('MOCK_BAD_QUESTION', `pool ${pool.recordId} holds a question without an id.`);
      }
      if (seen.has(question.id)) {
        duplicatesSkipped += 1;
        continue;
      }
      seen.add(question.id);
      candidates.push({
        question,
        record: pool,
        skill: mockSkillOf(question),
        difficulty: mockDifficultyOf(question),
        key: Object.prototype.hasOwnProperty.call(keys, question.id) ? keys[question.id] : null,
      });
    }
  }
  if (candidates.length === 0) {
    throw mockError('MOCK_EMPTY_POOL', 'the pool holds no usable questions.');
  }
  return { candidates, duplicatesSkipped };
}

function itemFrom(candidate, extra = {}) {
  const { question, record, skill, difficulty, key } = candidate;
  return {
    sourceQuestionId: question.id,
    sourceRecordId: record.recordId,
    sourceNumber: Number.isInteger(question.number) ? question.number : null,
    sourceSection: typeof question.section === 'string' ? question.section : '',
    skill,
    difficulty,
    responseType: question.responseType,
    scorable: mockItemScorable(key),
    provenance: {
      source: typeof record.source === 'string' ? record.source : '',
      quality: typeof record.quality === 'string' ? record.quality : '',
      answers: typeof record.answers === 'string' ? record.answers : '',
      year: Number.isInteger(record.year) ? record.year : null,
      province: typeof record.province === 'string' ? record.province : '',
    },
    ...extra,
  };
}

function assertUniqueItems(items) {
  const seen = new Set();
  for (const item of items) {
    if (seen.has(item.sourceQuestionId)) {
      throw mockError('MOCK_DUPLICATE_ITEM', `question ${item.sourceQuestionId} would enter the mock twice.`);
    }
    seen.add(item.sourceQuestionId);
  }
}

function scoreBlock(items, profile) {
  const denominator = profile?.scoringPolicy?.denominator;
  if (denominator !== 'scorable-items') {
    // A profile whose denominator this module does not understand would produce a number the
    // engine cannot reproduce. Refuse rather than guess at a different rule.
    throw mockError('MOCK_UNSUPPORTED_DENOMINATOR',
      `profile ${String(profile?.id)} declares denominator ${JSON.stringify(denominator)}, which this composer does not implement.`);
  }
  const scorableCount = items.filter(item => item.scorable).length;
  return {
    denominator,
    total: items.length,
    scorableCount,
    exemptCount: items.length - scorableCount,
  };
}

function provenanceBlock(candidates) {
  const sources = [];
  const seen = new Set();
  for (const candidate of candidates) {
    const { record } = candidate;
    if (seen.has(record.recordId)) continue;
    seen.add(record.recordId);
    sources.push({
      recordId: record.recordId,
      source: typeof record.source === 'string' ? record.source : '',
      quality: typeof record.quality === 'string' ? record.quality : '',
      answers: typeof record.answers === 'string' ? record.answers : '',
    });
  }
  return {
    label: MOCK_LABEL,
    assembledPracticeMaterial: true,
    officialPaper: false,
    officialPaperClaim: false,
    difficulty: MOCK_DIFFICULTY_BASIS,
    sources,
  };
}

function composeRandom(candidates, params, random) {
  const count = requirePositiveCount(params.count, 'params.count');
  const skills = params.skills === undefined ? null : normaliseSkills(params.skills);
  const bands = normaliseBands(params.difficultyBands);
  const eligible = candidates.filter(candidate =>
    (skills === null || skills.includes(candidate.skill)) && bands.includes(candidate.difficulty));
  if (eligible.length < count) {
    throw mockError('MOCK_POOL_TOO_SMALL',
      `random-across-papers needs ${count} items but only ${eligible.length} match the request.`);
  }
  return {
    items: mockShuffle(eligible, random).slice(0, count),
    parameters: {
      count,
      skills: skills === null ? 'all' : skills,
      difficultyBands: bands,
    },
  };
}

function composeSkillAndDifficulty(candidates, params, random) {
  const count = requirePositiveCount(params.count, 'params.count');
  const skills = normaliseSkills(params.skills);
  const bands = normaliseBands(params.difficultyBands);

  // Split the requested total across the requested skills as evenly as integers allow, giving
  // the remainder to the earlier skills so the split is deterministic and replayable.
  const base = Math.floor(count / skills.length);
  const remainder = count - base * skills.length;
  const shares = skills.map((skill, index) => ({ skill, share: base + (index < remainder ? 1 : 0) }));

  const chosen = [];
  const perSkill = [];
  for (const { skill, share } of shares) {
    const eligible = candidates.filter(candidate =>
      candidate.skill === skill && bands.includes(candidate.difficulty));
    if (eligible.length < share) {
      throw mockError('MOCK_POOL_TOO_SMALL',
        `skill-and-difficulty needs ${share} ${skill} items but only ${eligible.length} match the request.`);
    }
    const picked = mockShuffle(eligible, random).slice(0, share);
    chosen.push(...picked);
    perSkill.push({ skill, requested: share, available: eligible.length });
  }
  if (chosen.length !== count) {
    throw mockError('MOCK_BAD_COUNT', `composition produced ${chosen.length} items for a request of ${count}.`);
  }
  return {
    items: chosen,
    parameters: { count, skills, difficultyBands: bands, perSkill },
  };
}

function sectionPlan(questions) {
  // Consecutive runs of the same section label, in the order the paper presents them. A paper
  // that returns to a label later starts a new run, because that is how the learner experiences
  // the structure.
  const plan = [];
  for (const question of questions) {
    const label = typeof question.section === 'string' ? question.section : '';
    const last = plan[plan.length - 1];
    if (last && last.section === label) last.sourceCount += 1;
    else plan.push({ section: label, sourceCount: 1 });
  }
  return plan;
}

function scalePlan(plan, count) {
  const total = plan.reduce((sum, entry) => sum + entry.sourceCount, 0);
  if (count === total) return { plan: plan.map(entry => ({ ...entry })), droppedSections: [], scaledFrom: total };
  const exact = plan.map(entry => ({ ...entry, exact: (entry.sourceCount / total) * count }));
  const floored = exact.map(entry => ({ ...entry, target: Math.floor(entry.exact) }));
  let assigned = floored.reduce((sum, entry) => sum + entry.target, 0);
  // Largest remainder, so the rounding error is spread by fractional part rather than by list
  // order — a paper whose listening section carries the biggest fraction keeps it.
  const byRemainder = [...floored].sort((a, b) => (b.exact - b.target) - (a.exact - a.target));
  for (const entry of byRemainder) {
    if (assigned >= count) break;
    entry.target += 1;
    assigned += 1;
  }
  const kept = floored.filter(entry => entry.target > 0);
  const droppedSections = floored.filter(entry => entry.target === 0).map(entry => entry.section);
  if (kept.length === 0) {
    throw mockError('MOCK_BAD_COUNT', `a count of ${count} leaves no section of the template paper.`);
  }
  return { plan: kept.map(({ section, target }) => ({ section, sourceCount: target })), droppedSections, scaledFrom: total };
}

function composeAuthentic(candidates, params, profile, random, pools) {
  if (typeof params.templateRecordId !== 'string' || !params.templateRecordId) {
    throw mockError('MOCK_TEMPLATE_REQUIRED',
      'authentic-structure needs params.templateRecordId — a structure has to come from somewhere.');
  }
  // The template is looked up among the *papers*, not among the deduplicated candidates: a paper
  // whose questions were all duplicates of another paper's still exists as a template, and a
  // paper with no questions at all must report that rather than "unknown".
  const template = pools.find(entry => entry && entry.recordId === params.templateRecordId);
  if (!template) {
    throw mockError('MOCK_TEMPLATE_UNKNOWN', `no paper with id ${JSON.stringify(params.templateRecordId)} is in the pool.`);
  }
  const templateQuestions = template.questions;
  if (!Array.isArray(templateQuestions) || templateQuestions.length === 0) {
    throw mockError('MOCK_TEMPLATE_EMPTY', `paper ${params.templateRecordId} holds no questions to take a structure from.`);
  }

  const profileSections = Array.isArray(profile?.sections) ? profile.sections : null;
  if (!profileSections) {
    throw mockError('MOCK_NO_PROFILE', 'authentic-structure needs a profile that declares its sections.');
  }

  const rawPlan = sectionPlan(templateQuestions);
  // Every section of the template must belong to the profile's vocabulary. A section the
  // profile does not know would be a structure the engine cannot run.
  for (const entry of rawPlan) {
    const skill = examMajorSkill(entry.section) || '';
    if (!profileSections.includes(skill)) {
      throw mockError('MOCK_SECTION_NOT_IN_PROFILE',
        `template section ${JSON.stringify(entry.section)} maps to ${JSON.stringify(skill)}, which the profile does not declare.`);
    }
  }

  let plan = rawPlan;
  let droppedSections = [];
  let scaledFrom = rawPlan.reduce((sum, entry) => sum + entry.sourceCount, 0);
  if (params.count !== undefined) {
    const count = requirePositiveCount(params.count, 'params.count');
    const scaled = scalePlan(rawPlan, count);
    plan = scaled.plan;
    droppedSections = scaled.droppedSections;
    scaledFrom = scaled.scaledFrom;
  }

  const used = new Set();
  const items = [];
  const sections = [];
  for (const entry of plan) {
    const eligible = candidates.filter(candidate =>
      !used.has(candidate.question.id)
      && (typeof candidate.question.section === 'string' ? candidate.question.section : '') === entry.section);
    if (eligible.length < entry.sourceCount) {
      throw mockError('MOCK_SECTION_SHORTFALL',
        `section ${JSON.stringify(entry.section)} needs ${entry.sourceCount} items but only ${eligible.length} are available without repeating one.`);
    }
    const picked = mockShuffle(eligible, random).slice(0, entry.sourceCount);
    for (const candidate of picked) used.add(candidate.question.id);
    items.push(...picked);
    sections.push({
      section: entry.section,
      requested: entry.sourceCount,
      available: eligible.length,
      fillBasis: 'same-section-label',
    });
  }

  return {
    items,
    parameters: {
      templateRecordId: params.templateRecordId,
      templateQuestionCount: templateQuestions.length,
      structureSource: 'template-paper',
      scaledFrom,
      droppedSections,
      sections,
      count: items.length,
    },
  };
}

/**
 * Compose one mock. Pure: the same arguments always produce the same object, and nothing is
 * read from storage, the DOM or the clock.
 *
 * @param {{mode: string, seed?: number, profile: object, params?: object, pools: Array}} input
 * @returns {object} the mock, or it throws with a stable `error.code`.
 */
export function composeMock({ mode, seed = 0, profile, params = {}, pools } = {}) {
  if (!MOCK_MODES.includes(mode)) {
    throw mockError('MOCK_UNKNOWN_MODE', `unknown mock mode ${JSON.stringify(mode)}.`);
  }
  if (!Number.isInteger(seed)) {
    throw mockError('MOCK_BAD_SEED', `seed must be an integer, received ${String(seed)}.`);
  }
  if (!profile || typeof profile !== 'object' || typeof profile.id !== 'string' || !profile.id) {
    throw mockError('MOCK_NO_PROFILE', 'composition needs the exam profile it is composing for.');
  }

  const { candidates, duplicatesSkipped } = buildCandidates(pools);
  const random = mulberry32(seed);

  let composed;
  if (mode === 'random-across-papers') composed = composeRandom(candidates, params, random);
  else if (mode === 'skill-and-difficulty') composed = composeSkillAndDifficulty(candidates, params, random);
  else composed = composeAuthentic(candidates, params, profile, random, pools);

  const items = composed.items.map(candidate => itemFrom(candidate));
  assertUniqueItems(items);
  if (items.length === 0) {
    throw mockError('MOCK_EMPTY_RESULT', 'composition produced no items.');
  }

  const chosenCandidates = composed.items;
  const scoring = scoreBlock(items, profile);

  return {
    schemaVersion: MOCK_SCHEMA_VERSION,
    mode,
    label: MOCK_LABEL,
    profileId: profile.id,
    seed,
    officialPaper: false,
    compositionParameters: {
      mode,
      seed,
      ...composed.parameters,
      duplicatesSkipped,
      poolSize: candidates.length,
      poolPapers: pools.length,
    },
    provenance: provenanceBlock(chosenCandidates),
    scoring,
    items,
  };
}
