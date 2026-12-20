// C4 — the Exam Engine profiles are data, they describe the code that already ships, and they
// cannot reach the grader (owner answer 59, DP-16).
//
// Three properties are worth a test, and each one has a failure mode that would be silent otherwise:
//
//   1. **Fails closed.** `getExamProfile('chuyen-anh')` must be `null`, not the Chuyên Anh profile.
//      A silent fallback would time and score a paper under a system the caller never chose.
//   2. **Describes, does not prescribe.** Every constant in the profile is checked against the
//      module that actually enforces it. A profile that drifted from `exam-clock.js` would still
//      validate — it would just describe a timer nobody runs.
//   3. **Cannot change grading.** The module imports nothing, and `rubric-grading.js` does not
//      import it. A profile that could reach the grader would make answer 59's "separate per
//      profile" mean "different answers for the same work".

import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import {
  DEFAULT_EXAM_PROFILE_ID,
  EXAM_PROFILE_IDS,
  EXAM_PROFILES,
  getExamProfile,
  resolveExamProfile,
  validateExamProfile,
} from '../src/app/exam/profiles.js';
import {
  EXAM_DURATION_MAX_MINUTES,
  EXAM_DURATION_MIN_MINUTES,
  EXAM_SECONDS_PER_ITEM,
  EXAM_TIMER_MODES,
} from '../src/app/exam/exam-clock.js';
import { examMajorSkill } from '../src/app/exam/answer-keys.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const PROFILES_SRC = path.join(ROOT, 'src/app/exam/profiles.js');
const GRADER_SRC = path.join(ROOT, 'src/app/exam/rubric-grading.js');

test('every declared id resolves to a profile whose id agrees', () => {
  assert.ok(EXAM_PROFILE_IDS.length > 0, 'at least one profile must exist');
  for (const id of EXAM_PROFILE_IDS) {
    const profile = getExamProfile(id);
    assert.ok(profile, `declared id ${id} must resolve`);
    assert.equal(profile.id, id, `profile ${id} must carry its own id`);
    assert.deepEqual(validateExamProfile(profile), [], `profile ${id} must validate`);
  }
  assert.equal(DEFAULT_EXAM_PROFILE_ID, 'chuyen-anh-grade10',
    'the default must be a declared id');
  assert.ok(EXAM_PROFILE_IDS.includes(DEFAULT_EXAM_PROFILE_ID),
    'the default must be one of the declared ids');
});

test('an unknown profile id fails closed instead of falling back', () => {
  // The whole point: a typo must not silently become the default system's rules.
  for (const typo of ['chuyen-anh', 'CHUYEN-ANH-GRADE10', 'ielts-academic', 'vstep', ' ']) {
    assert.equal(getExamProfile(typo), null, `${JSON.stringify(typo)} must not resolve`);
  }
  assert.equal(getExamProfile(undefined), null, 'undefined is not a preference, it is an absence');
  assert.equal(getExamProfile(null), null);
  assert.equal(getExamProfile(''), null);
  assert.equal(getExamProfile(42), null, 'a non-string id must not resolve');
  assert.equal(getExamProfile({ id: 'chuyen-anh-grade10' }), null, 'an object id must not resolve');
});

test('only an expressed absence earns the default profile', () => {
  const fallback = EXAM_PROFILES[DEFAULT_EXAM_PROFILE_ID];
  assert.equal(resolveExamProfile(undefined), fallback, 'no preference -> default');
  assert.equal(resolveExamProfile(null), fallback);
  assert.equal(resolveExamProfile(''), fallback);
  // ...and a wrong answer stays wrong.
  assert.equal(resolveExamProfile('chuyen-anh'), null, 'a typo must not become the default');
  assert.equal(resolveExamProfile('ielts-academic'), null,
    'a profile this build does not ship must not resolve');
});

test('the Chuyên Anh profile validates with no problems', () => {
  const profile = getExamProfile('chuyen-anh-grade10');
  assert.deepEqual(validateExamProfile(profile), []);
});

test('the timer policy is the clock the app actually runs', () => {
  // Anti-drift: if exam-clock.js changes, this fails rather than leaving a profile that
  // describes a timer nobody runs.
  const { timerPolicy } = getExamProfile('chuyen-anh-grade10');
  assert.deepEqual([...timerPolicy.modes], [...EXAM_TIMER_MODES]);
  assert.equal(timerPolicy.authenticDuration.secondsPerItem, EXAM_SECONDS_PER_ITEM);
  assert.equal(timerPolicy.authenticDuration.minMinutes, EXAM_DURATION_MIN_MINUTES);
  assert.equal(timerPolicy.authenticDuration.maxMinutes, EXAM_DURATION_MAX_MINUTES);
  // DP-37: the derived duration must never be presented as an exam authority's published figure.
  assert.equal(timerPolicy.authenticDuration.publishedByExamAuthority, false);
  assert.equal(timerPolicy.authenticDuration.label, 'derived');
});

test('the sections are only skills examMajorSkill can actually return', () => {
  const { sections } = getExamProfile('chuyen-anh-grade10');
  const declared = new Set(sections);
  const samples = [
    'LISTENING SECTION A', 'PHONETICS', 'LEXICO-GRAMMAR', 'Reading comprehension',
    'Writing: an essay', 'Speaking test', 'bài viết', 'you will hear the recording',
    'Use of English', 'Pronunciation', 'nothing recognisable here',
    '', null, undefined, 42,
  ];
  for (const sample of samples) {
    const skill = examMajorSkill(sample);
    assert.ok(declared.has(skill),
      `examMajorSkill(${JSON.stringify(sample)}) returned ${JSON.stringify(skill)}, ` +
      'which the profile does not declare');
  }
  assert.ok(declared.has(''), 'an unclassifiable section must be declared, not omitted');
});

test('every exemption category in the profile exists in the engine, and vice versa', () => {
  // Read the source rather than trusting a hand-typed list: a category the code can emit but the
  // profile forgets would leave an exemption the profile does not know it has.
  const profile = getExamProfile('chuyen-anh-grade10');
  const declared = new Set(profile.exemptionRules.categories);
  const sources = ['answer-keys.js', 'rubric-grading.js']
    .map((file) => readFileSync(path.join(ROOT, 'src/app/exam', file), 'utf8'))
    .join('\n');

  const emitted = [...sources.matchAll(
    /exemptionCategory\s*(?:=|\?\?|\|\|)\s*['"]([a-z][a-z0-9_-]*)['"]/g,
  )].map((match) => match[1]);
  assert.ok(emitted.length > 0, 'the engine must actually emit exemption categories');
  for (const category of emitted) {
    assert.ok(declared.has(category),
      `the engine emits ${category}, which the profile does not declare`);
  }
  // ...and nothing declared may be invented: each must appear in the engine's source.
  for (const category of declared) {
    assert.ok(sources.includes(`'${category}'`) || sources.includes(`"${category}"`),
      `the profile declares ${category}, which appears nowhere in the engine source`);
  }
});

test('the provenance requirements name a schema this repository actually ships', () => {
  const { provenanceRequirements } = getExamProfile('chuyen-anh-grade10');
  const schemaPath = path.join(ROOT, provenanceRequirements.schema);
  assert.ok(existsSync(schemaPath),
    `C1 froze ${provenanceRequirements.schema}; a profile must not point at a file that is not there`);
  assert.equal(provenanceRequirements.repostedDescribes, 'provenance-only',
    'a repost describes where a copy came from, never permission to redistribute it');
  assert.deepEqual([...provenanceRequirements.requiredBlocks],
    ['provenance', 'verification', 'copyright'],
    'C1 keeps these three separate; a profile may not merge them');
});

test('the profiles module cannot reach the grader', () => {
  const source = readFileSync(PROFILES_SRC, 'utf8');
  const imports = [...source.matchAll(/^\s*import\s[^;]*?from\s+['"]([^'"]+)['"]/gm)]
    .map((match) => match[1]);
  assert.deepEqual(imports, [],
    `profiles.js must import nothing, but it imports: ${imports.join(', ')}`);

  const grader = readFileSync(GRADER_SRC, 'utf8');
  assert.ok(!grader.includes('profiles.js'),
    'rubric-grading.js must not import the profiles: grading may not depend on which system is selected');
});

test('the registry is frozen at every level a caller can reach', () => {
  assert.ok(Object.isFrozen(EXAM_PROFILES));
  assert.ok(Object.isFrozen(EXAM_PROFILES['chuyen-anh-grade10']));
  const profile = EXAM_PROFILES['chuyen-anh-grade10'];
  for (const field of ['sections', 'questionTypes', 'timerPolicy', 'scoringPolicy',
    'exemptionRules', 'provenanceRequirements']) {
    assert.ok(Object.isFrozen(profile[field]), `${field} must be frozen`);
  }
  assert.throws(() => { 'use strict'; EXAM_PROFILES['chuyen-anh-grade10'].label = 'x'; },
    TypeError, 'mutating a profile must fail rather than silently change scoring rules');
});

test('validateExamProfile refuses a profile that would weaken the guarantees', () => {
  const base = JSON.parse(JSON.stringify(getExamProfile('chuyen-anh-grade10')));

  // Not `true` — another exam system may genuinely publish its durations, so the validator
  // accepts a boolean either way. What it must refuse is a value that is not a truth claim at all,
  // because "was this published?" is exactly the question DP-37 exists to keep answered honestly.
  const unofficial = JSON.parse(JSON.stringify(base));
  unofficial.timerPolicy.authenticDuration.publishedByExamAuthority = 'yes';
  assert.ok(validateExamProfile(unofficial).some((e) => e.includes('publishedByExamAuthority')),
    'publishedByExamAuthority must be a boolean, not a string that reads as yes');
  // And the Chuyên Anh profile itself must stay on the derived side of that line.
  assert.equal(base.timerPolicy.authenticDuration.publishedByExamAuthority, false,
    'Chuyên Anh timings are derived from item count (DP-37), not published by any authority');

  const unlabelled = JSON.parse(JSON.stringify(base));
  unlabelled.scoringPolicy.provisionalLabelRequired = false;
  assert.ok(validateExamProfile(unlabelled).some((e) => e.includes('provisionalLabelRequired')),
    'an app score must keep its provisional label');

  const merged = JSON.parse(JSON.stringify(base));
  merged.provenanceRequirements.repostedDescribes = 'permission';
  assert.ok(validateExamProfile(merged).some((e) => e.includes('repostedDescribes')),
    'reposted must keep describing provenance only');

  const wrongDenominator = JSON.parse(JSON.stringify(base));
  wrongDenominator.scoringPolicy.denominator = 'total-items';
  assert.ok(validateExamProfile(wrongDenominator).some((e) => e.includes('denominator')),
    'the denominator must stay the scorable count');

  assert.ok(validateExamProfile(null).length > 0, 'null must not validate');
  assert.ok(validateExamProfile('chuyen-anh-grade10').length > 0, 'a string must not validate');
  const undeclared = JSON.parse(JSON.stringify(base));
  undeclared.id = 'toefl';
  assert.ok(validateExamProfile(undeclared).some((e) => e.includes('not a declared profile id')),
    'a profile this build does not ship must not validate');
});
