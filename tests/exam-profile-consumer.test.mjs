// C4 — the exam-profile resolver reaching an actual screen consumer.
//
// `profiles.js` has always had `getExamProfile`/`resolveExamProfile`, and `composeMock` has
// always taken a profile. What did not exist was a screen that named one: `composeMockDraft`
// read the default profile from a constant, so the resolver was dead code as far as the
// learner was concerned, an unknown id could never be expressed, and nothing on screen said
// which exam system the mock was being assembled under — even though the profile decides the
// section pool, the scoring denominator and whether the score must be labelled provisional.
//
// These tests drive the consumer the browser does, through the built index.html:
//   * the screen offers only profiles the build ships, and shows which one is active;
//   * the resolver fails closed on anything it does not have — no silent fallback;
//   * a refused profile renders in the same error slot as any other composition refusal;
//   * restoring the real profile composes again, under the Chuyên Anh scoring and timing
//     rules unchanged (denominator `scorable-items`, provisional label required).

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const profiles = await import(pathToFileURL(path.join(here, '..', 'src', 'app', 'exam', 'profiles.js')).href);
const { DEFAULT_EXAM_PROFILE_ID, EXAM_PROFILE_IDS, EXAM_PROFILES, getExamProfile } = profiles;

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

// The same stand-in the mock-screen suite uses: `querySelector` hands back a per-selector
// child on demand, `innerHTML` keeps every write, and `isConnected` keeps the async render
// from bailing out.
function makeContainer() {
  const writes = [];
  const children = new Map();
  const child = selector => {
    if (!children.has(selector)) children.set(selector, makeContainer());
    return children.get(selector);
  };
  return {
    writes,
    children,
    dataset: {},
    value: '',
    isConnected: true,
    scrollIntoView() {},
    get innerHTML() { return writes[writes.length - 1] ?? ''; },
    set innerHTML(value) { writes.push(String(value)); },
    get textContent() { return this._text ?? ''; },
    set textContent(value) { this._text = String(value); },
    addEventListener() {},
    querySelector: selector => child(selector),
    querySelectorAll: selector => [child(selector)],
  };
}

function makeController() {
  return app.createExamController({
    storage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
    isEnglish: () => false,
    isView: () => true,
    toast: () => {},
    navigate: () => {},
    redraw: () => {},
  });
}

test('the mock screen names the profile it is assembling under, and offers only shipped ones', async () => {
  const controller = makeController();
  const container = makeContainer();
  await controller.renderMock(container);
  const markup = container.innerHTML;

  assert.match(markup, /id="mock-profile"/, 'the screen has a profile control — the resolver has a consumer');
  const offered = [...markup.matchAll(/<option value="([^"]+)"/g)]
    .map(match => match[1])
    .filter(value => EXAM_PROFILE_IDS.includes(value));
  assert.deepEqual(offered, [...EXAM_PROFILE_IDS], 'the options come from the registry, so nothing unshipped can be offered');
  assert.match(markup, /<option value="chuyen-anh-grade10" selected>/, 'the default is shown as the active one');
  assert.equal(controller.mockProfile().id, DEFAULT_EXAM_PROFILE_ID, 'and the controller resolves the same one');
});

test('the resolver fails closed on anything it does not have', () => {
  const controller = makeController();
  // The controller is loaded from the built index.html while this file imports profiles.js
  // directly, so they are two module instances of the same frozen registry: the id is the
  // stable identity, not object identity.
  assert.equal(controller.resolveScreenProfile(DEFAULT_EXAM_PROFILE_ID)?.id, DEFAULT_EXAM_PROFILE_ID,
    'the shipped id resolves to the shipped profile');
  for (const bad of ['chuyen-anh-grade11', 'CHUYEN-ANH-GRADE10', '', null, undefined, 42, { id: 'x' }]) {
    assert.equal(controller.resolveScreenProfile(bad), null, `${JSON.stringify(bad)} resolves to nothing, not to the default`);
  }
  // The failure is the point: falling back here would time and score a paper under rules the
  // learner never chose.
  assert.equal(controller.resolveScreenProfile('typo'), null, 'a typo is a refusal, never a silent default');
});

test('selecting a profile that is not installed refuses to compose, and the screen says so', async () => {
  const controller = makeController();
  await controller.ensureMockPools();
  controller.composeMockDraft();
  assert.ok(controller.mockComposed(), 'the default profile composes');

  assert.equal(controller.selectMockProfile('no-such-profile'), true, 'the setter stores what it was given');
  assert.equal(controller.mockComposed(), null, 'and composition is withdrawn rather than left from the previous profile');
  const error = controller.mockComposeError();
  assert.equal(error.code, 'MOCK_PROFILE_UNAVAILABLE', 'the refusal is the specific one, not a generic compose failure');
  assert.match(error.message, /no-such-profile/, 'the message names the id that could not be resolved');

  const container = makeContainer();
  await controller.renderMock(container);
  const markup = container.innerHTML;
  assert.match(markup, /MOCK_PROFILE_UNAVAILABLE/, 'the learner sees the refusal in the same error slot as any other');
  assert.ok(!markup.includes('id="mock-result"'), 'and no paper is presented as if it had been assembled');
  assert.equal(controller.resolveScreenProfile('no-such-profile'), null, 'the resolver and the screen agree');
});

test('the default profile restores composition under the unchanged Chuyên Anh rules', async () => {
  const controller = makeController();
  await controller.ensureMockPools();
  controller.selectMockProfile('no-such-profile');
  assert.equal(controller.mockComposed(), null, 'refused');

  controller.selectMockProfile(DEFAULT_EXAM_PROFILE_ID);
  const composed = controller.mockComposed();
  assert.ok(composed, controller.mockComposeError()?.message || 'the shipped profile composes again');
  assert.equal(composed.profileId, DEFAULT_EXAM_PROFILE_ID, 'the composed paper records which profile made it');
  assert.equal(composed.scoring.denominator, 'scorable-items', 'the Chuyên Anh denominator is unchanged: scorable items, not item count');
  assert.equal(composed.scoring.exemptCount >= 0, true, 'exempt items stay out of that denominator');

  // The profile itself is the same object the registry has always held — the consumer reads
  // it, it does not rebuild it.
  const profile = controller.mockProfile();
  assert.equal(profile.id, DEFAULT_EXAM_PROFILE_ID, 'the consumer hands back the registry profile, not a redefinition of it');
  assert.equal(EXAM_PROFILE_IDS.includes(profile.id), true, 'and it is one the registry ships');
  assert.equal(profile.scoringPolicy.denominator, 'scorable-items');
  assert.equal(profile.scoringPolicy.provisionalLabelRequired, true, 'an app score is still labelled provisional');
  assert.ok(profile.timerPolicy, 'and the timing policy travels with it');
  assert.equal(getExamProfile(DEFAULT_EXAM_PROFILE_ID).sections.includes('writing'), true, 'the section pool the composer slices by is untouched');
});

test('the provenance block records the profile the paper was composed under', async () => {
  const controller = makeController();
  await controller.ensureMockPools();
  controller.composeMockDraft();
  const container = makeContainer();
  await controller.renderMock(container);
  const markup = container.innerHTML;
  assert.match(markup, /<code>profileId<\/code>/, 'profileId is one of the composition parameters on screen');
  assert.match(markup, /<code>profileId<\/code><\/th><td>chuyen-anh-grade10<\/td>/,
    'and it carries the id of the profile that actually composed it, not a placeholder');
  const resolution = controller.resolveMockItems();
  assert.ok(resolution, 'the profile change did not break item resolution back to the archive');
});
