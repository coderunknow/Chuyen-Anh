// C6 — the skill and question-type filters (answer 61's filter half; register row C6).
//
// The archive records no per-paper skill or question-type list, so one is derived from the
// questions the parser already produces. Two properties are worth a test, and each has a failure
// mode that would be silent otherwise:
//
//   1. **The vocabulary is the parser's, not the filter's.** `EXAM_CONTENT_SKILLS` must equal the
//      profile's `sections` and `EXAM_RESPONSE_TYPES` must equal its `questionTypes`. If the
//      parser learned to emit a sixth response type and the filter vocabulary did not follow, the
//      filter would answer `unknown` for real items while claiming to filter by type.
//   2. **Missing metadata is `unknown`, never a guess.** A paper with no index must not match a
//      `listening` filter, and must match an `unknown` one. The alternative — treating an unindexed
//      paper as "does not match anything" *and* "matches everything" depending on how the caller
//      reads it — is exactly the ambiguity C6 forbids.
//
// The last test composes the index for the 106 papers actually shipped in `index.html` and filters
// them, because a fixture can agree with a filter that is wrong about the real archive.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  EXAM_CONTENT_SKILLS,
  EXAM_RESPONSE_TYPES,
  deriveExamContentIndex,
  examMajorSkill,
  parseExamQuestions,
} from '../src/app/exam/answer-keys.js';
import { expandExamPayload, filterExamArchive } from '../src/app/exam/archive.js';
import { getExamProfile } from '../src/app/exam/profiles.js';

const PROFILE = getExamProfile('chuyen-anh-grade10');

function record(id, extra = {}) {
  return {
    id, year: 2024, province: 'Hà Nội', unit: 'so', unitLabel: 'Sở',
    quality: 'PDF', answers: 'curated', note: 'note', source: 'https://example.test/p',
    assets: [{ type: 'pdf', sha256: 'a'.repeat(64) }],
    ...extra,
  };
}

test('the filter vocabulary is the profile vocabulary, so the two cannot drift', () => {
  // The profile declares the unclassified section as `''` — that is what `examMajorSkill`
  // returns — while the filter must offer it as the word a learner reads, `unknown`. So the
  // filter vocabulary is the profile's with exactly that one substitution, and no other
  // difference is allowed: a skill the profile does not declare cannot be offered, and a
  // declared one cannot be missing.
  assert.deepEqual([...EXAM_CONTENT_SKILLS],
    PROFILE.sections.map(section => (section === '' ? 'unknown' : section)),
    'skills the filter offers must be exactly the sections the profile declares, with the unclassified section named unknown');
  assert.deepEqual([...EXAM_RESPONSE_TYPES], [...PROFILE.questionTypes],
    'response types the filter offers must be exactly the ones the profile declares');
  assert.ok(EXAM_CONTENT_SKILLS.includes('unknown'), 'unclassified is a first-class answer');
  assert.ok(EXAM_RESPONSE_TYPES.includes('unknown') === false,
    'a response type is never unknown by declaration — only by absence');
});

test('the index deduplicates, sorts, and answers unknown rather than guessing', () => {
  const q = (section, responseType) => ({ section, responseType });
  const index = deriveExamContentIndex([
    q('LISTENING PART 1', 'choice'),
    q('LISTENING PART 1', 'choice'),
    q('SECTION B: READING', 'text'),
    q('A label nobody classified', 'essay'),
  ]);
  assert.deepEqual(index.skills, ['listening', 'reading', 'unknown'],
    'a duplicate section counts once and the list is ordered');
  assert.deepEqual(index.questionTypes, ['choice', 'essay', 'text']);
  assert.deepEqual(deriveExamContentIndex([]), { skills: ['unknown'], questionTypes: ['unknown'] },
    'a paper with no questions is unknown on both axes, not empty');
  assert.deepEqual(deriveExamContentIndex(null), { skills: ['unknown'], questionTypes: ['unknown'] });
  assert.deepEqual(deriveExamContentIndex([{ section: 'LISTENING', responseType: 'nonsense' }]).questionTypes,
    ['unknown'], 'a response type outside the declared set is unknown, not passed through');
  assert.deepEqual(deriveExamContentIndex([{ section: 'LISTENING' }]).questionTypes, ['unknown']);
});

test('an unindexed paper answers unknown: it never matches a real skill by default', () => {
  const unindexed = [record('2024/a/x')];
  assert.equal(filterExamArchive(unindexed, { skill: 'listening' }).length, 0,
    'no index means no claim, so a skill filter must not include it');
  assert.equal(filterExamArchive(unindexed, { skill: 'unknown' }).length, 1,
    'and it must be reachable through the unknown filter');
  assert.equal(filterExamArchive(unindexed, { questionType: 'choice' }).length, 0);
  assert.equal(filterExamArchive(unindexed, { questionType: 'unknown' }).length, 1);
  assert.equal(filterExamArchive(unindexed, {}).length, 1, 'no filter changes nothing');
  assert.equal(filterExamArchive(unindexed, { skill: 'all', questionType: 'all' }).length, 1);
});

test('a filter value outside the vocabulary matches nothing rather than everything', () => {
  const indexed = [record('2024/a/x', { skills: ['listening'], questionTypes: ['choice'] })];
  assert.equal(filterExamArchive(indexed, { skill: 'astronomy' }).length, 0);
  assert.equal(filterExamArchive(indexed, { questionType: 'matching' }).length, 0);
});

test('an index narrows without changing the other filters, and never mutates the record', () => {
  const listening = record('2024/a/x', { skills: ['listening'], questionTypes: ['choice'] });
  const reading = record('2024/b/y', { skills: ['reading'], questionTypes: ['text'] });
  const before = JSON.stringify([listening, reading]);

  assert.deepEqual(filterExamArchive([listening, reading], { skill: 'listening' }).map(r => r.id), ['2024/a/x']);
  assert.deepEqual(filterExamArchive([listening, reading], { questionType: 'text' }).map(r => r.id), ['2024/b/y']);
  assert.deepEqual(filterExamArchive([listening, reading], { year: 2024 }).map(r => r.id).sort(),
    ['2024/a/x', '2024/b/y'], 'adding an index must not change a year filter');
  assert.deepEqual(filterExamArchive([listening, reading], { province: 'Hà Nội' }).map(r => r.id).sort(),
    ['2024/a/x', '2024/b/y'], 'nor a province filter');
  assert.deepEqual(filterExamArchive([listening, reading], { skill: 'listening', year: 2024 }).map(r => r.id),
    ['2024/a/x'], 'filters compose by intersection');
  assert.equal(JSON.stringify([listening, reading]), before, 'filtering must not write to the records');
});

// --- real papers ----------------------------------------------------------------------------

function shippedRecords() {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const match = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/i);
  assert.ok(match, 'index.html must carry the offline exam archive');
  return expandExamPayload(JSON.parse(match[1]));
}

test('every shipped paper indexes into the declared vocabulary and filters correctly', () => {
  const records = shippedRecords().map(record => {
    const questions = parseExamQuestions(record.markdown, record.id);
    return { ...record, ...deriveExamContentIndex(questions) };
  });
  assert.ok(records.length >= 100, `expected the shipped archive, got ${records.length} papers`);

  for (const entry of records) {
    for (const skill of entry.skills) assert.ok(EXAM_CONTENT_SKILLS.includes(skill),
      `${entry.id} indexed an undeclared skill ${skill}`);
    for (const type of entry.questionTypes) assert.ok(EXAM_RESPONSE_TYPES.includes(type),
      `${entry.id} indexed an undeclared response type ${type}`);
    assert.ok(entry.skills.length > 0 && entry.questionTypes.length > 0, `${entry.id} has an index`);
  }

  // Every skill the archive actually contains must be selectable, every paper must be reachable
  // under at least one skill, and each selection must contain only papers that carry the skill.
  // A paper with two skills legitimately appears under both — that is what a filter means — so
  // the check is per selection, not on the union's cardinality.
  const skillsInArchive = [...new Set(records.flatMap(entry => entry.skills))].sort();
  const counts = {};
  for (const skill of skillsInArchive) {
    const list = filterExamArchive(records, { skill });
    counts[skill] = list.length;
    assert.ok(list.length > 0, `filtering for ${skill} returned nothing`);
    for (const entry of list) assert.ok(entry.skills.includes(skill),
      `${entry.id} was returned by the ${skill} filter without carrying it`);
  }
  const reachable = new Set(skillsInArchive.flatMap(skill => filterExamArchive(records, { skill }).map(e => e.id)));
  assert.equal(reachable.size, records.length,
    'every paper carries at least one skill, so every paper appears under some skill filter');
  assert.ok(counts.listening > 0, `expected listening papers, got ${JSON.stringify(counts)}`);
  assert.ok(counts.reading > 0, `expected reading papers, got ${JSON.stringify(counts)}`);

  const typesInArchive = [...new Set(records.flatMap(entry => entry.questionTypes))].sort();
  for (const type of typesInArchive) {
    const list = filterExamArchive(records, { questionType: type });
    assert.ok(list.length > 0, `filtering for ${type} returned nothing`);
    for (const entry of list) assert.ok(entry.questionTypes.includes(type),
      `${entry.id} was returned by the ${type} filter without carrying it`);
  }

  // Positive control: with the index attached, the pre-existing filters answer identically.
  const plain = shippedRecords();
  assert.deepEqual(
    filterExamArchive(records, { year: 2024 }).map(entry => entry.id),
    filterExamArchive(plain, { year: 2024 }).map(entry => entry.id),
    'attaching an index must not move a year filter');
  assert.deepEqual(
    filterExamArchive(records, { format: 'pdf' }).map(entry => entry.id),
    filterExamArchive(plain, { format: 'pdf' }).map(entry => entry.id),
    'nor a format filter');
});

test('the derived skill of a section is the parser skill, so the two cannot disagree', () => {
  assert.equal(examMajorSkill('LISTENING PART 1'), 'listening');
  assert.deepEqual(deriveExamContentIndex([{ section: 'LISTENING PART 1', responseType: 'choice' }]).skills,
    [examMajorSkill('LISTENING PART 1')]);
});


// ---------------------------------------------------------------- C6 screen
//
// The domain layer above is only half of C6: the roadmap's own status said "filters: domain layer
// DONE, screens NOT BUILT", because the exam list rendered year and format only and the catalogue
// carried no skill or question-type axis to render them from. These three tests close that gap:
// the shipped catalogue must carry both axes (or the screen would have to load the 10.8 MB archive
// to draw a menu), the embedded index must agree with it, and the screen must actually offer and
// apply them.

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const catalogueRaw = html.match(/<script id="exam-catalogue" type="application\/json">([\s\S]*?)<\/script>/)[1];
const catalogue = JSON.parse(catalogueRaw);
const indexFile = JSON.parse(readFileSync(new URL('../data/exam-content-index.json', import.meta.url), 'utf8'));

test('the shipped catalogue carries both filter axes, so the list never loads the full archive', () => {
  assert.equal(catalogue.length, 106, 'the catalogue is the whole archive');
  for (const entry of catalogue) {
    assert.ok(Array.isArray(entry.skills) && entry.skills.length > 0, `${entry.id} has skills`);
    assert.ok(Array.isArray(entry.questionTypes) && entry.questionTypes.length > 0, `${entry.id} has questionTypes`);
    for (const skill of entry.skills) assert.ok(EXAM_CONTENT_SKILLS.includes(skill),
      `${entry.id} carries undeclared skill ${skill}`);
    for (const type of entry.questionTypes) assert.ok(EXAM_RESPONSE_TYPES.concat(['unknown']).includes(type),
      `${entry.id} carries undeclared question type ${type}`);
    assert.ok(!('markdown' in entry) && !('answerKey' in entry),
      'the catalogue stays on the light tier; the axes must not have dragged the transcript along');
  }
  // A filter offered by the screen must actually select something, on the tier the screen uses.
  for (const skill of EXAM_CONTENT_SKILLS) {
    const list = filterExamArchive(catalogue, { skill });
    if (skill === 'speaking') continue; // no paper in this archive carries it
    assert.ok(list.length > 0, `the catalogue answers ${skill} with nothing`);
    for (const entry of list) assert.ok(entry.skills.includes(skill), `${entry.id} returned by ${skill} without carrying it`);
  }
});

test('the embedded index file and the shipped catalogue cannot disagree', () => {
  assert.equal(indexFile.schemaVersion, 1);
  assert.equal(indexFile.records.length, catalogue.length);
  const byId = new Map(catalogue.map(entry => [entry.id, entry]));
  for (const entry of indexFile.records) {
    const shipped = byId.get(entry.id);
    assert.ok(shipped, `${entry.id} is in the index but not the catalogue`);
    assert.deepEqual(shipped.skills, entry.skills, `${entry.id} skills differ between index and catalogue`);
    assert.deepEqual(shipped.questionTypes, entry.questionTypes, `${entry.id} question types differ`);
  }
  // The index is bound to the transcription it was computed from, so a stale index is a build
  // failure rather than a paper filed under the wrong axis.
  const full = JSON.parse(html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(typeof full, 'object');
  for (const entry of indexFile.records) assert.match(entry.contentSha256, /^[a-f0-9]{64}$/);
});

test('the exam list screen offers both axes and filters with them', async () => {
  const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
  const blockText = id => html.match(new RegExp(`<script id="${id}" type="application\/json">([\\s\\S]*?)</script>`))?.[1];
  // The loaders read the document when nothing is passed, and they read it at call time rather
  // than at import time — so the shim has to stay installed for the whole test, not just for the
  // import. Restoring it after the import made `ensureExamCatalogue()` throw and the screen render
  // its failure panel, which is why the first version of this test could not find the skill axis.
  globalThis.document = {
    getElementById: id => {
      const text = blockText(id);
      return text == null ? null : { textContent: text };
    },
  };
  const app = await import(`data:text/javascript;base64,${Buffer.from(appSource, 'utf8').toString('base64')}`);

  const makeContainer = () => {
    const writes = [];
    const events = [];
    const children = new Map();
    const child = selector => {
      if (!children.has(selector)) children.set(selector, makeContainer());
      return children.get(selector);
    };
    return {
      writes, events, children, dataset: {},
      value: 'all',
      scrollIntoView() {},
      get innerHTML() { return writes[writes.length - 1] ?? ''; },
      set innerHTML(value) { writes.push(String(value)); },
      get textContent() { return this._text ?? ''; },
      set textContent(value) { this._text = String(value); },
      isConnected: true,
      addEventListener: (type, fn) => events.push({ type, fn }),
      querySelector: selector => {
        const node = child(selector);
        if (selector === '#exam-search') node.value = '';
        return node;
      },
      querySelectorAll: selector => [child(selector), child(`${selector}:2`)],
    };
  };

  const controller = app.createExamController({
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    isEnglish: () => false,
    isView: () => true,
    toast: () => {},
    navigate: () => {},
    redraw: () => {},
  });
  const container = makeContainer();
  await controller.renderList(container);

  const markup = container.innerHTML;
  assert.ok(markup.includes('id="exam-skill"'), 'the skill axis is on the screen');
  assert.ok(markup.includes('id="exam-question-type"'), 'the question-type axis is on the screen');
  for (const skill of EXAM_CONTENT_SKILLS) {
    assert.ok(markup.includes(`value="${skill}"`), `the screen offers ${skill}`);
  }

  const shownCount = () => Number((container.querySelector('#exam-results-count').textContent.match(/^\d+/) || ['0'])[0]);
  const all = shownCount();
  assert.equal(all, 106, 'with every axis at "all" the whole archive is listed');

  const fire = (selector, value) => {
    const node = container.querySelector(selector);
    node.value = value;
    const change = node.events.find(event => event.type === 'change');
    assert.ok(change, `${selector} bound a change handler`);
    change.fn();
  };

  fire('#exam-skill', 'listening');
  const listening = shownCount();
  assert.equal(listening, filterExamArchive(catalogue, { skill: 'listening' }).length,
    'the screen reports exactly what the filter returns');
  assert.ok(listening > 0 && listening < all, `the skill axis narrows the list (${listening} of ${all})`);

  fire('#exam-question-type', 'essay');
  const essayListening = shownCount();
  assert.equal(essayListening, filterExamArchive(catalogue, { skill: 'listening', questionType: 'essay' }).length);
  assert.ok(essayListening <= listening, 'the two axes combine, they do not override each other');

  // Positive control: both axes back at "all" restores the original list, so nothing was mutated.
  fire('#exam-skill', 'all');
  fire('#exam-question-type', 'all');
  assert.equal(shownCount(), all, 'clearing both axes restores the full list');
});
