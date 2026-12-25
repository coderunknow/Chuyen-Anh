// C5 — the screen that consumes `composeMock` (owner answer 60, DP-10; register row EX-01).
//
// The composer was shipped 2026-12-21 as a pure function with no screen attached, and EX-01's
// acceptance says "provenance shown; mock label shown". That clause was open for exactly that
// reason: a test that calls `composeMock` proves the object is right, not that a learner ever
// sees it. These tests cover the two halves the register names, plus the wiring that makes the
// screen reachable:
//
//   * the label and the "not an official paper" statement are on every render;
//   * the provenance block, the scoring block, the difficulty basis, the source papers and one
//     row per item are all rendered from the composed object, not from a summary of it;
//   * archive text is escaped on the way out (a province name is stored text);
//   * `buildMockPools` asks the caller's own lookups, so the screen never re-parses Markdown;
//   * the controller exposes the screen, composes against the real embedded archive, and the
//     practice region it appends is bound with the composed keys.
//
// Part A imports the module directly (it is pure markup and pool building). Part B drives the
// controller the way the browser does, through the built `index.html`.

import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SCREEN = pathToFileURL(path.join(here, '..', 'src', 'app', 'exam', 'mock-screen.js')).href;
const { MOCK_MODE_COPY, buildMockPools, mockIdOf, mockPracticeRecord, mockScreenMarkup } = await import(SCREEN);
const { MOCK_LABEL, MOCK_MODES, composeMock } = await import(pathToFileURL(path.join(here, '..', 'src', 'app', 'exam', 'mock-composition.js')).href);
const { getExamProfile } = await import(pathToFileURL(path.join(here, '..', 'src', 'app', 'exam', 'profiles.js')).href);

const PROFILE = getExamProfile('chuyen-anh-grade10');
const esc = value => String(value ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

function question(id, section = 'LEXICO') {
  return {
    id, number: 1, section, prompt: `prompt ${id}`, instruction: '',
    responseType: 'choice',
    options: ['A', 'B', 'C', 'D'].map(letter => ({ id: `choice-${letter}`, label: letter, text: `option ${letter}` })),
    sourceLine: 1, flags: [], extractionStatus: 'parsed',
  };
}

function pool(recordId, questions, extra = {}) {
  const keys = Object.create(null);
  for (const item of questions) {
    keys[item.id] = { questionId: item.id, scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified' };
  }
  return {
    recordId,
    source: `https://example.test/${recordId}`,
    quality: 'curated-domain-verified',
    answers: 'curated',
    year: 2024,
    province: 'Hà Nội',
    unitLabel: 'Trường chuyên',
    questions,
    keys,
    ...extra,
  };
}

function render(state, english = false) {
  return mockScreenMarkup(state, { isEnglish: () => english });
}

function baseState(overrides = {}) {
  return {
    draft: { mode: 'random-across-papers', seed: 7, count: 4, templateRecordId: '' },
    composed: null,
    error: null,
    poolError: null,
    recordsReady: true,
    templates: [],
    ...overrides,
  };
}

/* ------------------------------------------------------------------ part A */

test('the mock screen always shows the label and states the mock is not an official paper', () => {
  const before = render(baseState());
  assert.ok(before.includes('mock-label'), 'the label section exists before anything is composed');
  assert.ok(before.includes(MOCK_LABEL));
  assert.ok(before.includes('officialPaper: false'));
  assert.match(before, /NOT an official paper|KHÔNG phải đề thi chính thức/);

  const pools = [pool('2024/a/x', [question('q-1'), question('q-2')])];
  const composed = composeMock({ mode: 'random-across-papers', seed: 7, profile: PROFILE, params: { count: 2 }, pools });
  const after = render(baseState({ composed }));
  assert.ok(after.includes('mock-label'), 'the label section survives a successful composition');
  assert.ok(after.includes(MOCK_LABEL));
  assert.ok(after.includes('officialPaper: false'));
  assert.equal(composed.officialPaper, false);
  assert.equal(composed.label, MOCK_LABEL);
});

test('provenance is rendered from the composed object: parameters, scoring, difficulty basis, sources, items', () => {
  const pools = [
    pool('2024/a/x', [question('q-1'), question('q-2')]),
    pool('2025/b/y', [question('q-3')]),
  ];
  const composed = composeMock({ mode: 'random-across-papers', seed: 3, profile: PROFILE, params: { count: 3 }, pools });
  const html = render(baseState({ composed }));

  // composition parameters, taken from the object rather than restated
  assert.ok(html.includes('duplicatesSkipped'));
  assert.ok(html.includes('poolSize'));
  assert.ok(html.includes(`>3</td>`) || html.includes('>3<'), 'the requested count is shown');
  // scoring block: the denominator the engine will actually use
  assert.ok(html.includes('denominator'));
  assert.ok(html.includes('scorable-items'));
  // difficulty basis, with the authority flag spelled out
  assert.ok(html.includes('derived-item-features'));
  assert.ok(html.includes('publishedByExamAuthority'));
  assert.ok(html.includes('false'));
  // every source paper
  assert.ok(html.includes('2024/a/x'));
  assert.ok(html.includes('2025/b/y'));
  assert.ok(html.includes('curated-domain-verified'));
  // every item, by the ids that tie it back to the archive
  assert.equal(composed.items.length, 3);
  for (const item of composed.items) {
    assert.ok(html.includes(item.sourceQuestionId), `item ${item.sourceQuestionId} is listed`);
    assert.ok(html.includes(item.sourceRecordId), `record ${item.sourceRecordId} is listed`);
  }
});

test('stored archive text is escaped on the way into the mock screen', () => {
  const hostile = '<script>alert(1)</script>';
  const pools = [pool('2024/a/x', [question('q-1')], { province: hostile, quality: hostile })];
  const composed = composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 1 }, pools });
  const html = render(baseState({ composed, templates: [{ id: '2024/a/x', province: hostile, year: 2024, unitLabel: hostile }] }));
  assert.ok(!html.includes('<script>alert(1)</script>'), 'the payload must never reach the markup raw');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'), 'and must appear escaped instead');
});

test('a composition error is reported with its stable code instead of an empty page', () => {
  const html = render(baseState({ error: { code: 'MOCK_POOL_TOO_SMALL', message: 'only 1 matches' } }));
  assert.ok(html.includes('MOCK_POOL_TOO_SMALL'));
  assert.ok(html.includes('only 1 matches'));
  assert.ok(html.includes('mock-compose'), 'the learner can correct the request and try again');
});

test('buildMockPools asks the caller lookups and skips papers with no questions', () => {
  const seen = [];
  const records = [
    { id: 'a', source: 's', quality: 'q', answers: 'ans', year: 2024, province: 'p', unitLabel: 'u' },
    { id: 'empty', source: 's', quality: 'q', answers: 'ans', year: 2023, province: 'p', unitLabel: 'u' },
    { id: '', source: 's' },
    null,
  ];
  const questionsFor = record => {
    seen.push(record.id);
    return record.id === 'empty' ? [] : [question(`q-${record.id}`)];
  };
  const keysFor = (record, questions) => questions.map(item => ({
    questionId: item.id, scorable: true, candidates: ['choice-A'], verificationStatus: 'curated_verified',
  }));
  const pools = buildMockPools({ records, questionsFor, keysFor });
  assert.deepEqual(seen, ['a', 'empty'], 'every real record is asked for, and only real records');
  assert.equal(pools.length, 1);
  assert.equal(pools[0].recordId, 'a');
  assert.equal(pools[0].keys['q-a'].verificationStatus, 'curated_verified');
  assert.deepEqual(buildMockPools({}), [], 'no records is an empty pool, not a crash');
});

test('a mock gets its own session id, and its practice record carries no transcript of its own', () => {
  const pools = [pool('2024/a/x', [question('q-1'), question('q-2')])];
  const one = composeMock({ mode: 'random-across-papers', seed: 1, profile: PROFILE, params: { count: 2 }, pools });
  const two = composeMock({ mode: 'random-across-papers', seed: 2, profile: PROFILE, params: { count: 2 }, pools });
  assert.notEqual(mockIdOf(one), mockIdOf(two), 'different drafts must not share a practice session');
  assert.ok(mockIdOf(one).startsWith('mock:'));
  const record = mockPracticeRecord(one);
  assert.equal(record.id, mockIdOf(one));
  assert.equal(record.markdown, '', 'a mock has no single transcript to quote');
  assert.equal(record.unitLabel, MOCK_LABEL);
  assert.equal(mockIdOf(null), '');
});

test('the three modes and their copy are the ones owner answer 60 asked for', () => {
  assert.deepEqual([...MOCK_MODES], ['random-across-papers', 'skill-and-difficulty', 'authentic-structure']);
  for (const mode of MOCK_MODES) {
    assert.ok(MOCK_MODE_COPY[mode], `${mode} has learner-facing copy`);
    assert.ok(MOCK_MODE_COPY[mode].hintVi && MOCK_MODE_COPY[mode].hintEn);
  }
});

/* ------------------------------------------------------------------ part B */

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const blockText = id => html.match(new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`))?.[1];
globalThis.document = {
  getElementById: id => {
    const text = blockText(id);
    return text == null ? null : { textContent: text };
  },
};
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

function makeContainer() {
  const writes = [];
  const events = [];
  const children = new Map();
  const child = selector => {
    if (!children.has(selector)) children.set(selector, makeContainer());
    return children.get(selector);
  };
  return {
    writes,
    events,
    children,
    dataset: {},
    value: '',
    scrollIntoView() {},
    get innerHTML() { return writes[writes.length - 1] ?? ''; },
    set innerHTML(value) { writes.push(String(value)); },
    get textContent() { return this._text ?? ''; },
    set textContent(value) { this._text = String(value); },
    isConnected: true,
    addEventListener: (type, fn) => events.push({ type, fn }),
    querySelector: selector => child(selector),
    querySelectorAll: selector => [child(selector), child(`${selector}:2`)],
  };
}

function makeController({ navigate = () => {} } = {}) {
  return app.createExamController({
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    isEnglish: () => false,
    isView: () => true,
    toast: () => {},
    navigate,
    redraw: () => {},
  });
}

test('the exam controller exposes the mock screen and composes a mock from the real archive', async () => {
  const controller = makeController();
  assert.equal(typeof controller.renderMock, 'function', 'the screen is wired into the controller');
  const container = makeContainer();
  await controller.renderMock(container);
  const markup = container.innerHTML;
  assert.ok(markup.includes(MOCK_LABEL), 'the label reaches the rendered page');
  assert.ok(markup.includes('officialPaper: false'));
  assert.ok(markup.includes('mock-compose'), 'the compose control is on the page');

  await controller.ensureMockPools();
  const pools = controller.mockPools();
  assert.ok(pools.length > 50, `the pool is the archive, not a sample (${pools.length} papers)`);
  controller.composeMockDraft();
  const composed = controller.mockComposed();
  assert.ok(composed, controller.mockComposeError()?.message || 'composition succeeded');
  assert.equal(composed.label, MOCK_LABEL);
  assert.equal(composed.officialPaper, false);
  assert.ok(composed.items.length >= 1);
  const resolution = controller.resolveMockItems();
  assert.ok(resolution, 'every composed item resolves back to an archive question');
  assert.equal(resolution.questions.length, composed.items.length);
  assert.ok(resolution.keys.length > 0, 'the composed keys travel with the resolution');
});

test('the practice region the screen appends is bound with the composed keys, not re-derived', async () => {
  const controller = makeController();
  const container = makeContainer();
  await controller.renderMock(container);
  await controller.ensureMockPools();
  controller.composeMockDraft();
  assert.ok(controller.mockComposed(), 'compose succeeded');
  // Re-render now that a mock exists: the page must append the practice region.
  await controller.renderMock(container);
  const markup = container.innerHTML;
  assert.ok(markup.includes('id="exam-practice-start"'), 'the existing practice path is appended to the mock screen');
  assert.ok(markup.includes(MOCK_LABEL), 'and the label is still on the page with it');

  // The keys are passed in, not re-derived from the mock record's (deliberately empty)
  // markdown. Re-deriving would find nothing to grade and paint 0/n on the setup panel; the
  // count below is the composed keys' own scorable count.
  const resolution = controller.resolveMockItems();
  const composed = controller.mockComposed();
  const scorable = resolution.keys.filter(key => key.scorable !== false).length;
  assert.ok(scorable > 0, 'the composed mock has something to grade');
  assert.equal(scorable, composed.scoring.scorableCount, 'the setup panel and the composer agree on the denominator');
  assert.ok(markup.includes(`<b>${scorable}/${resolution.questions.length}</b>`),
    'the practice panel reports the composed denominator, not an empty one');
});

test('restarting a mock returns to the mock screen instead of an unresolvable paper id', async () => {
  const navigated = [];
  const controller = makeController({ navigate: view => navigated.push(view) });
  const container = makeContainer();
  await controller.renderMock(container);
  await controller.ensureMockPools();
  controller.composeMockDraft();
  assert.ok(controller.mockComposed(), 'compose succeeded');
  await controller.renderMock(container);

  // The practice region's Restart reopens the paper it belongs to. For a paper that is
  // exam-detail; for a mock the id names no archive record, so it must come back here.
  const region = container.querySelector('.exam-practice');
  const restart = region.querySelector('#exam-practice-restart');
  const click = restart.events.find(event => event.type === 'click');
  assert.ok(click, 'the practice region bound its Restart control');
  click.fn();
  assert.deepEqual(navigated, ['exam-mock'], 'Restart on a mock routes to the mock screen, not to a dead paper id');
});

test('a controller that has never composed renders the screen with no practice region', async () => {
  const controller = makeController();
  const container = makeContainer();
  await controller.renderMock(container);
  const markup = container.innerHTML;
  assert.ok(markup.includes('mock-compose'));
  assert.ok(!markup.includes('id="exam-practice-start"'),
    'there is nothing to practise until something is composed (the form borrows exam-practice-* classes, the region does not)');
  assert.equal(controller.mockComposed(), null);
});
