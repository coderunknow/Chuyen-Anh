// C5 — mock-exam composition (owner answer 60, DP-10; register row EX-01).
//
// The register asks for three things beyond "a mock exists": duplicate prevention, source
// question ids, and a scoring denominator. Each gets a test that fails without it, and the three
// modes get a real-paper test that composes from the archive actually shipped in `index.html`
// rather than from a fixture that could agree with a broken composer.
//
// The controls that matter most here are the ones that refuse:
//   - an unknown mode, an unknown template, a missing profile, an empty pool;
//   - a request the pool cannot satisfy, per skill and per section, rather than a short mock;
//   - a profile whose scoring denominator this composer does not implement, rather than a
//     denominator invented on the spot.
// A composer that quietly returned fewer items, or scored against a rule the engine does not
// use, would be worse than no composer at all.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  MOCK_DIFFICULTY_BANDS,
  MOCK_DIFFICULTY_BASIS,
  MOCK_LABEL,
  MOCK_MODES,
  MOCK_SCHEMA_VERSION,
  composeMock,
  mockDifficultyOf,
  mockItemScorable,
  mockSkillOf,
} from '../src/app/exam/mock-composition.js';
import { getExamProfile } from '../src/app/exam/profiles.js';
import { parseExamQuestions } from '../src/app/exam/answer-keys.js';
import { extractExamAnswerKeys } from '../src/app/exam/rubric-grading.js';
import { expandExamPayload } from '../src/app/exam/archive.js';

const PROFILE = getExamProfile('chuyen-anh-grade10');

function question(id, section, responseType = 'choice', options = 4, flags = []) {
  const optionSet = responseType === 'text' || responseType === 'essay'
    ? []
    : Array.from({ length: options }, (_, index) => {
      const label = 'ABCDEFGH'[index];
      return { id: `choice-${label}`, label, text: `option ${label} for ${id}` };
    });
  return {
    id, number: 1, section, prompt: `prompt ${id}`, instruction: '',
    responseType, options: optionSet, sourceLine: 1, flags, extractionStatus: 'parsed',
  };
}

function pool(recordId, questions, keys = {}, extra = {}) {
  return {
    recordId,
    source: `https://example.test/${recordId}`,
    quality: 'curated-domain-verified',
    answers: 'curated',
    year: 2024,
    province: 'Hà Nội',
    questions,
    keys,
    ...extra,
  };
}

function scorableKey(questionId) {
  return { questionId, scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified' };
}

function exemptKey(questionId) {
  return { questionId, scorable: false, candidates: [], verificationStatus: 'exempt_open_ended' };
}

function codes(fn) {
  try {
    fn();
    return null;
  } catch (error) {
    return error.code ?? null;
  }
}

test('the three modes are exactly the ones owner answer 60 asked for', () => {
  assert.deepEqual([...MOCK_MODES], ['random-across-papers', 'skill-and-difficulty', 'authentic-structure']);
  assert.equal(MOCK_LABEL, 'assembled-practice-material');
  assert.deepEqual([...MOCK_DIFFICULTY_BANDS], ['basic', 'demanding', 'unknown']);
});

test('a question id can enter a mock once, however many papers repeat it', () => {
  const shared = question('q-shared', 'LEXICO');
  const pools = [
    pool('2024/a/x', [shared, question('q-a', 'LEXICO')]),
    pool('2024/b/y', [question('q-shared', 'LEXICO'), question('q-b', 'LEXICO')]),
  ];
  const mock = composeMock({
    mode: 'random-across-papers', seed: 7, profile: PROFILE,
    params: { count: 3 }, pools,
  });
  const ids = mock.items.map(item => item.sourceQuestionId);
  assert.equal(new Set(ids).size, ids.length, 'duplicate prevention must hold');
  assert.deepEqual(ids.sort(), ['q-a', 'q-b', 'q-shared']);
  assert.equal(mock.compositionParameters.duplicatesSkipped, 1, 'the dropped repeat must be counted');
  assert.equal(mock.compositionParameters.poolSize, 3, 'only unique questions count toward the pool');
});

test('every item records where it came from, and provenance is copied not invented', () => {
  const pools = [pool('2024/a/x', [question('q-1', 'READING'), question('q-2', 'READING')])];
  const mock = composeMock({
    mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 2 }, pools,
  });
  for (const item of mock.items) {
    assert.equal(typeof item.sourceQuestionId, 'string');
    assert.equal(item.sourceRecordId, '2024/a/x');
    assert.equal(item.provenance.source, 'https://example.test/2024/a/x');
    assert.equal(item.provenance.quality, 'curated-domain-verified');
    assert.equal(item.provenance.answers, 'curated');
  }
  assert.equal(mock.provenance.sources.length, 1);
  assert.equal(mock.provenance.sources[0].recordId, '2024/a/x');
});

test('the mock never claims to be an official paper', () => {
  const pools = [pool('2024/a/x', [question('q-1', 'LEXICO')])];
  const mock = composeMock({
    mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools,
  });
  assert.equal(mock.label, MOCK_LABEL);
  assert.equal(mock.officialPaper, false);
  assert.equal(mock.provenance.assembledPracticeMaterial, true);
  assert.equal(mock.provenance.officialPaper, false);
  assert.equal(mock.provenance.officialPaperClaim, false);
  assert.equal(mock.schemaVersion, MOCK_SCHEMA_VERSION);
});

test('the scoring denominator is the profile rule, counted the way exam-view counts it', () => {
  const pools = [pool('2024/a/x', [
    question('q-scorable', 'LEXICO'),
    question('q-scorable-2', 'LEXICO'),
    question('q-exempt', 'WRITING', 'essay', 0),
  ], {
    'q-scorable': scorableKey('q-scorable'),
    'q-scorable-2': exemptKey('q-scorable-2'),
    'q-exempt': exemptKey('q-exempt'),
  })];
  const mock = composeMock({
    mode: 'random-across-papers', seed: 3, profile: PROFILE, params: { count: 3 }, pools,
  });
  assert.equal(mock.scoring.denominator, PROFILE.scoringPolicy.denominator);
  assert.equal(mock.scoring.total, 3);
  assert.equal(mock.scoring.scorableCount, 1);
  assert.equal(mock.scoring.exemptCount, 2);
  assert.equal(mock.scoring.scorableCount + mock.scoring.exemptCount, mock.scoring.total);
  assert.equal(mockItemScorable({ scorable: false }), false);
  assert.equal(mockItemScorable({ scorable: true }), true);
  assert.equal(mockItemScorable(null), false, 'a missing key is not scorable');
});

test('a profile with a denominator this composer does not implement is refused', () => {
  const pools = [pool('2024/a/x', [question('q-1', 'LEXICO')])];
  const broken = { ...PROFILE, scoringPolicy: { ...PROFILE.scoringPolicy, denominator: 'raw-items' } };
  assert.equal(codes(() => composeMock({
    mode: 'random-across-papers', seed: 1, profile: broken, params: { count: 1 }, pools,
  })), 'MOCK_UNSUPPORTED_DENOMINATOR');
});

test('composition replays exactly from its recorded seed, and a different seed differs', () => {
  const pools = [pool('2024/a/x', Array.from({ length: 12 }, (_, i) => question(`q-${i}`, 'LEXICO')))];
  const params = { count: 5 };
  const first = composeMock({ mode: 'random-across-papers', seed: 42, profile: PROFILE, params, pools });
  const replay = composeMock({ mode: 'random-across-papers', seed: 42, profile: PROFILE, params, pools });
  const other = composeMock({ mode: 'random-across-papers', seed: 43, profile: PROFILE, params, pools });
  assert.deepEqual(first, replay, 'the same seed must replay the same mock');
  assert.notDeepEqual(first.items.map(i => i.sourceQuestionId),
    other.items.map(i => i.sourceQuestionId), 'a different seed must select differently');
  assert.equal(first.compositionParameters.seed, 42);
});

test('difficulty is derived, labelled derived, and never claims an authority', () => {
  assert.equal(mockDifficultyOf(question('a', 'LEXICO', 'choice', 4)), 'basic');
  assert.equal(mockDifficultyOf(question('b', 'LEXICO', 'true-false', 2)), 'basic');
  assert.equal(mockDifficultyOf(question('c', 'LEXICO', 'choice', 3)), 'unknown', 'a merged option set is not a band');
  assert.equal(mockDifficultyOf(question('d', 'WRITING', 'essay', 0)), 'demanding');
  assert.equal(mockDifficultyOf(question('e', 'LEXICO', 'text', 0)), 'demanding');
  assert.equal(mockDifficultyOf(question('f', 'LEXICO', 'multiple', 4)), 'demanding');
  assert.equal(mockDifficultyOf(question('g', 'LEXICO', 'choice', 4, ['ocr-structural-defect'])), 'unknown',
    'an item we refuse to score must not be banded as easy');
  assert.equal(mockDifficultyOf({}), 'unknown');
  assert.equal(mockDifficultyOf(null), 'unknown');
  assert.equal(MOCK_DIFFICULTY_BASIS.publishedByExamAuthority, false);
  assert.equal(MOCK_DIFFICULTY_BASIS.label, 'derived');
  assert.equal(MOCK_DIFFICULTY_BASIS.basis, 'derived-item-features');

  const pools = [pool('2024/a/x', [question('q-1', 'LEXICO')])];
  const mock = composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools });
  assert.deepEqual(mock.provenance.difficulty, MOCK_DIFFICULTY_BASIS);
});

test('an unknown difficulty band can be asked for, so "the ones we would not guess" are selectable', () => {
  const pools = [pool('2024/a/x', [
    question('q-basic', 'LEXICO', 'choice', 4),
    question('q-unknown', 'LEXICO', 'choice', 3),
  ])];
  const mock = composeMock({
    mode: 'random-across-papers', seed: 5, profile: PROFILE,
    params: { count: 1, difficultyBands: ['unknown'] }, pools,
  });
  assert.equal(mock.items[0].sourceQuestionId, 'q-unknown');
  assert.equal(mock.items[0].difficulty, 'unknown');
});

test('skill is derived from the section and an unclassified section stays unclassified', () => {
  assert.equal(mockSkillOf(question('a', 'LISTENING PART 1')), 'listening');
  assert.equal(mockSkillOf(question('b', 'SECTION C: READING')), 'reading');
  assert.equal(mockSkillOf(question('c', 'Some label nobody classified')), '');
  assert.equal(mockSkillOf(null), '');
});

test('skill-and-difficulty splits the request across the skills it was given', () => {
  const pools = [pool('2024/a/x', [
    question('l-1', 'LISTENING'), question('l-2', 'LISTENING'), question('l-3', 'LISTENING'),
    question('r-1', 'READING'), question('r-2', 'READING'), question('r-3', 'READING'),
  ])];
  const mock = composeMock({
    mode: 'skill-and-difficulty', seed: 11, profile: PROFILE,
    params: { count: 5, skills: ['listening', 'reading'] }, pools,
  });
  assert.equal(mock.items.length, 5);
  const bySkill = new Map();
  for (const item of mock.items) bySkill.set(item.skill, (bySkill.get(item.skill) || 0) + 1);
  assert.equal(bySkill.get('listening'), 3, 'the remainder goes to the earlier skill');
  assert.equal(bySkill.get('reading'), 2);
  assert.deepEqual(mock.compositionParameters.skills, ['listening', 'reading']);
  assert.equal(mock.compositionParameters.perSkill.length, 2);
});

test('skill-and-difficulty refuses rather than returning a short mock', () => {
  const pools = [pool('2024/a/x', [question('l-1', 'LISTENING'), question('r-1', 'READING')])];
  assert.equal(codes(() => composeMock({
    mode: 'skill-and-difficulty', seed: 1, profile: PROFILE,
    params: { count: 4, skills: ['listening', 'reading'] }, pools,
  })), 'MOCK_POOL_TOO_SMALL');
});

test('authentic-structure keeps the template paper order and ratios', () => {
  const templateQuestions = [
    question('t-1', 'LISTENING'), question('t-2', 'LISTENING'), question('t-3', 'LISTENING'),
    question('t-4', 'READING'), question('t-5', 'READING'),
    question('t-6', 'WRITING', 'essay', 0),
  ];
  const pools = [pool('2024/t/pl', templateQuestions)];
  const mock = composeMock({
    mode: 'authentic-structure', seed: 2, profile: PROFILE,
    params: { templateRecordId: '2024/t/pl' }, pools,
  });
  const sections = mock.items.map(item => item.sourceSection);
  const runs = sections.filter((value, index) => index === 0 || sections[index - 1] !== value);
  assert.deepEqual(runs, ['LISTENING', 'READING', 'WRITING'], 'section order must survive composition');
  assert.equal(mock.items.filter(item => item.sourceSection === 'LISTENING').length, 3);
  assert.equal(mock.items.filter(item => item.sourceSection === 'READING').length, 2);
  assert.equal(mock.items.filter(item => item.sourceSection === 'WRITING').length, 1);
  assert.equal(mock.compositionParameters.structureSource, 'template-paper');
  assert.equal(mock.compositionParameters.templateQuestionCount, 6);
  assert.equal(mock.compositionParameters.scaledFrom, 6);
  assert.deepEqual(mock.compositionParameters.droppedSections, []);
});

test('scaling a template keeps the ratios and records anything it had to drop', () => {
  const templateQuestions = [
    question('t-1', 'LISTENING'), question('t-2', 'LISTENING'), question('t-3', 'LISTENING'),
    question('t-4', 'READING'), question('t-5', 'READING'),
    question('t-6', 'WRITING', 'essay', 0),
    ...Array.from({ length: 14 }, (_, i) => question(`pad-${i}`, 'LEXICO')),
  ];
  const pools = [pool('2024/t/pl', templateQuestions)];
  const mock = composeMock({
    mode: 'authentic-structure', seed: 2, profile: PROFILE,
    params: { templateRecordId: '2024/t/pl', count: 4 }, pools,
  });
  assert.equal(mock.items.length, 4);
  assert.equal(mock.compositionParameters.scaledFrom, 20);
  assert.ok(Array.isArray(mock.compositionParameters.droppedSections));
  assert.ok(mock.compositionParameters.droppedSections.length > 0,
    'a count far below the template must record the sections it could not keep');
  for (const section of mock.compositionParameters.sections) {
    assert.equal(section.fillBasis, 'same-section-label');
  }
});

test('authentic-structure fills from the same section label and refuses to repeat one', () => {
  const templateQuestions = [question('t-1', 'LISTENING'), question('t-2', 'LISTENING')];
  const pools = [pool('2024/t/pl', templateQuestions)];
  // Scaling up past what the label can supply must fail with the section named, not return short.
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 2, profile: PROFILE,
    params: { templateRecordId: '2024/t/pl', count: 5 }, pools,
  })), 'MOCK_SECTION_SHORTFALL');
});

test('authentic-structure fails closed on a missing, unknown or empty template', () => {
  const pools = [pool('2024/a/x', [question('q-1', 'LEXICO')])];
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 1, profile: PROFILE, params: {}, pools,
  })), 'MOCK_TEMPLATE_REQUIRED');
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 1, profile: PROFILE,
    params: { templateRecordId: '2099/zz/none' }, pools,
  })), 'MOCK_TEMPLATE_UNKNOWN');
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 1, profile: PROFILE,
    params: { templateRecordId: '2024/a/x' }, pools: [pool('2024/a/x', [])],
  })), 'MOCK_EMPTY_POOL', 'a pool with nothing in it fails before any template is read');
  // The template itself being empty is a different failure, and only visible once the pool has
  // something else in it to compose from.
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 1, profile: PROFILE,
    params: { templateRecordId: '2024/empty/pl' },
    pools: [pool('2024/empty/pl', []), pool('2024/a/x', [question('q-1', 'LEXICO')])],
  })), 'MOCK_TEMPLATE_EMPTY');
});

test('a template section the profile does not declare is refused', () => {
  // The shipped profile declares every skill `examMajorSkill` can return, so the guard only
  // bites when a profile is narrower than the parser — which is exactly the drift a future
  // profile could introduce. The control narrows `sections` and requires the refusal.
  const narrowed = { ...PROFILE, sections: ['listening', 'phonetics', 'lexico', 'reading', 'writing', 'speaking'] };
  const pools = [pool('2024/t/pl', [question('t-1', 'Some label nobody classified')])];
  assert.equal(codes(() => composeMock({
    mode: 'authentic-structure', seed: 1, profile: narrowed,
    params: { templateRecordId: '2024/t/pl' }, pools,
  })), 'MOCK_SECTION_NOT_IN_PROFILE');
  // Positive control: the shipped profile accepts the same section, because it declares `''`.
  const accepted = composeMock({
    mode: 'authentic-structure', seed: 1, profile: PROFILE,
    params: { templateRecordId: '2024/t/pl' }, pools,
  });
  assert.equal(accepted.items.length, 1);
});

test('bad input fails closed with a stable code', () => {
  const pools = [pool('2024/a/x', [question('q-1', 'LEXICO')])];
  assert.equal(codes(() => composeMock({ mode: 'nonsense', profile: PROFILE, params: { count: 1 }, pools })),
    'MOCK_UNKNOWN_MODE');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1.5, profile: PROFILE, params: { count: 1 }, pools })),
    'MOCK_BAD_SEED');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: null, params: { count: 1 }, pools })),
    'MOCK_NO_PROFILE');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools: [] })),
    'MOCK_EMPTY_POOL');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools: [pool('2024/a/x', [])] })),
    'MOCK_EMPTY_POOL');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 0 }, pools })),
    'MOCK_BAD_COUNT');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1, skills: [] }, pools })),
    'MOCK_BAD_SKILLS');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1, difficultyBands: ['trivial'] }, pools })),
    'MOCK_BAD_BANDS');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 99 }, pools })),
    'MOCK_POOL_TOO_SMALL');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools: [{ recordId: '', questions: [] }] })),
    'MOCK_BAD_POOL');
  assert.equal(codes(() => composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools: [pool('2024/a/x', [{ prompt: 'no id' }])] })),
    'MOCK_BAD_QUESTION');
});

// --- real papers ----------------------------------------------------------------------------

function shippedPools() {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const match = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/i);
  assert.ok(match, 'index.html must carry the offline exam archive');
  const records = expandExamPayload(JSON.parse(match[1]));
  return records.map(record => {
    const questions = parseExamQuestions(record.markdown, record.id);
    const keys = Array.isArray(record.answerKey) && record.answerKey.length
      ? record.answerKey
      : extractExamAnswerKeys(record.markdown, questions, record);
    const keyMap = {};
    for (const key of keys) if (key && typeof key.questionId === 'string') keyMap[key.questionId] = key;
    return {
      recordId: record.id,
      source: record.source,
      quality: record.quality,
      answers: record.answers,
      year: record.year,
      province: record.province,
      questions,
      keys: keyMap,
    };
  });
}

test('all three modes compose from the papers actually shipped', () => {
  const pools = shippedPools();
  assert.ok(pools.length >= 100, `expected the shipped archive, got ${pools.length} papers`);

  const random = composeMock({
    mode: 'random-across-papers', seed: 20261218, profile: PROFILE,
    params: { count: 40 }, pools,
  });
  assert.equal(random.items.length, 40);
  assert.equal(new Set(random.items.map(i => i.sourceQuestionId)).size, 40);
  assert.ok(random.provenance.sources.length > 1, 'random-across-papers must actually cross papers');
  for (const source of random.provenance.sources) {
    assert.ok(source.source.startsWith('https://'), 'provenance URLs come from the records');
  }

  const bySkill = composeMock({
    mode: 'skill-and-difficulty', seed: 20261218, profile: PROFILE,
    params: { count: 24, skills: ['listening', 'reading', 'lexico'] }, pools,
  });
  assert.equal(bySkill.items.length, 24);
  const seenSkills = new Set(bySkill.items.map(item => item.skill));
  assert.deepEqual([...seenSkills].sort(), ['lexico', 'listening', 'reading']);

  const templateId = pools.find(entry => entry.questions.length >= 20)?.recordId;
  assert.ok(templateId, 'need a paper with enough items to be a structural template');
  const authentic = composeMock({
    mode: 'authentic-structure', seed: 20261218, profile: PROFILE,
    params: { templateRecordId: templateId }, pools,
  });
  assert.equal(authentic.compositionParameters.templateRecordId, templateId);
  assert.equal(authentic.items.length, authentic.compositionParameters.templateQuestionCount);
  assert.equal(new Set(authentic.items.map(i => i.sourceQuestionId)).size, authentic.items.length);
  assert.equal(authentic.provenance.officialPaper, false);

  for (const mock of [random, bySkill, authentic]) {
    assert.equal(mock.scoring.scorableCount + mock.scoring.exemptCount, mock.scoring.total);
    assert.equal(mock.scoring.total, mock.items.length);
    assert.equal(mock.scoring.denominator, 'scorable-items');
    assert.equal(mock.provenance.assembledPracticeMaterial, true);
    for (const item of mock.items) {
      assert.equal(typeof item.sourceQuestionId, 'string');
      assert.equal(typeof item.sourceRecordId, 'string');
      assert.ok(MOCK_DIFFICULTY_BANDS.includes(item.difficulty));
      assert.deepEqual(Object.keys(item.provenance).sort(),
        ['answers', 'province', 'quality', 'source', 'year'],
        'item provenance holds only what the source record recorded');
    }
  }
});
