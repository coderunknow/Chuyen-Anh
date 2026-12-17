// Composition of createApp (src/app/app/main.js) after the A4 integration.
//
// createApp is meant to be a composition root: it builds the state accessors, creates each controller and
// view once, and wires them together. These tests hold that boundary in two ways:
//   1. Behaviour of the controller extracted in this step (telemetry-controller.js), driven on a fake
//      storage: consent gates recording, withdrawal erases the log, the log is bounded, and the report
//      carries counters and environment only.
//   2. Architecture of main.js: the card flow and the telemetry functions are not declared there, the
//      controllers are created exactly once, and the set of functions createApp still declares is an
//      explicit list. Adding a nested function to createApp therefore fails until the list is updated on
//      purpose, which is the review step: move the code into a controller, or justify the addition here.
//
// The module graph and the single-file build are checked by scripts/validate_module_graph.py and
// scripts/build_app.py; this file covers what those cannot see.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { createTelemetryController } from '../src/app/app/telemetry-controller.js';
import { TELEMETRY_CONSENT_KEY, TELEMETRY_LOG_KEY, TELEMETRY_MAX_EVENTS } from '../src/app/services/telemetry.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const read = file => fs.readFileSync(path.join(APP, file), 'utf8');

function memoryStorage() {
  const data = new Map();
  return {
    data,
    getItem: key => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: key => { data.delete(key); }
  };
}

// The live bindings createApp hands to the controller, as accessors over plain variables.
function liveState(initial = {}) {
  const values = {
    telemetryConsent: { enabled: false, decidedAt: null },
    telemetryLog: [],
    language: 'vi',
    theme: 'light',
    presentation: { interface: 'classic' },
    ...initial
  };
  const state = {};
  for (const name of Object.keys(values)) {
    Object.defineProperty(state, name, {
      get: () => values[name],
      set: value => { values[name] = value; },
      enumerable: true
    });
  }
  return { state, values };
}

// ------------------------------------------------------------------ telemetry controller behaviour

test('telemetry: nothing is recorded without consent, and nothing is written to storage', () => {
  const storage = memoryStorage();
  const { state, values } = liveState();
  const telemetry = createTelemetryController({ state, storage });
  telemetry.recordTelemetry('session-end', 'completed', { turns: 5 });
  assert.deepEqual(values.telemetryLog, []);
  assert.equal(storage.data.has(TELEMETRY_LOG_KEY), false, 'no log key is created without consent');
});

test('telemetry: consent turns recording on, stores the decision and records a settings event', () => {
  const storage = memoryStorage();
  const { state, values } = liveState();
  const telemetry = createTelemetryController({ state, storage });
  assert.equal(telemetry.setTelemetryConsent(true), true);
  assert.equal(values.telemetryConsent.enabled, true);
  assert.ok(storage.data.has(TELEMETRY_CONSENT_KEY), 'the consent decision is persisted');
  assert.deepEqual(values.telemetryLog.map(event => [event.kind, event.name]), [['settings', 'telemetry-enabled']]);

  telemetry.recordTelemetry('session-end', 'completed', { turns: 5, correct: 4, wrong: 1 });
  const last = values.telemetryLog.at(-1);
  assert.deepEqual([last.kind, last.name], ['session-end', 'completed']);
  assert.deepEqual(last.counters, { turns: 5, correct: 4, wrong: 1 }, 'counters are kept as given');
  assert.equal(JSON.parse(storage.data.get(TELEMETRY_LOG_KEY)).length, 2, 'the log is persisted with the new event');
});

test('telemetry: withdrawing consent erases the log and its stored copy, and stops recording', () => {
  const storage = memoryStorage();
  const { state, values } = liveState();
  const telemetry = createTelemetryController({ state, storage });
  telemetry.setTelemetryConsent(true);
  telemetry.recordTelemetry('error', 'uncaught', null, 'boom');
  assert.ok(values.telemetryLog.length >= 2);

  assert.equal(telemetry.setTelemetryConsent(false), true);
  assert.equal(values.telemetryConsent.enabled, false);
  assert.deepEqual(values.telemetryLog, [], 'withdrawal erases what was recorded');
  assert.equal(storage.data.has(TELEMETRY_LOG_KEY), false, 'the stored log is removed, not left behind under a flag');

  telemetry.recordTelemetry('error', 'uncaught');
  assert.deepEqual(values.telemetryLog, [], 'recording stays off after withdrawal');
});

test('telemetry: clearing diagnostics keeps consent and leaves one event that says the log was cleared', () => {
  const storage = memoryStorage();
  const { state, values } = liveState();
  const telemetry = createTelemetryController({ state, storage });
  telemetry.setTelemetryConsent(true);
  telemetry.recordTelemetry('boot', 'app-boot');
  telemetry.clearDiagnostics();
  assert.equal(values.telemetryConsent.enabled, true, 'clearing the log is not a withdrawal');
  assert.deepEqual(values.telemetryLog.map(event => event.name), ['log-cleared']);
});

test('telemetry: the log is bounded to the most recent events', () => {
  const storage = memoryStorage();
  const { state, values } = liveState({ telemetryConsent: { enabled: true, decidedAt: '2026-01-01T00:00:00.000Z' } });
  const telemetry = createTelemetryController({ state, storage });
  for (let i = 0; i < TELEMETRY_MAX_EVENTS + 25; i += 1) telemetry.recordTelemetry('boot', `run-${i}`);
  assert.equal(values.telemetryLog.length, TELEMETRY_MAX_EVENTS);
  assert.equal(values.telemetryLog.at(-1).name, `run-${TELEMETRY_MAX_EVENTS + 24}`, 'the newest event is kept');
  assert.equal(values.telemetryLog[0].name, 'run-25', 'the oldest events are dropped first');
});

test('telemetry: the report carries consent, version, counters and environment, and no free text', () => {
  const storage = memoryStorage();
  const { state } = liveState({ theme: 'dark', language: 'en', presentation: { interface: 'modern' } });
  const telemetry = createTelemetryController({ state, storage });
  telemetry.setTelemetryConsent(true);
  telemetry.recordTelemetry('session-end', 'completed', { turns: 3 });
  const report = telemetry.telemetryReport();
  assert.equal(report.consent.enabled, true);
  assert.equal(typeof report.appVersion, 'string');
  assert.equal(report.environment.language, 'en');
  assert.equal(report.environment.theme, 'dark');
  assert.equal(report.environment.interface, 'modern');
  assert.ok(report.events.some(event => event.name === 'completed' && event.counters.turns === 3));
});

// ------------------------------------------------------------------ architecture of createApp

const main = read('app/main.js');
const flow = read('app/session-flow.js');
const telemetryModule = read('app/telemetry-controller.js');

// Functions that now live in a controller. Declaring any of them in main.js would put a second copy of
// the behaviour back into the composition root.
const MOVED_TO_CONTROLLERS = [
  'startSession', 'startPrioritySession', 'nextQuestion', 'questionModeFor', 'markIntroduced', 'startFirstLookQuiz',
  'currentConsolidationGap', 'pendingTurnWords', 'handleAnswer', 'advanceCard', 'skipCard', 'returnToSkipped',
  'refreshCardToggles', 'repeatCurrent', 'finishSession', 'enforceStudyPool', 'clearActiveSession',
  'celebrateIfEarned', 'updateTimerDom',
  'recordTelemetry', 'setTelemetryConsent', 'clearDiagnostics', 'telemetryEnvironment', 'telemetryReport'
];

// Every function createApp still declares, by name. This is the ratchet: the list may shrink as more
// responsibilities move out, and it may grow only together with a reviewed change to this file.
const CREATE_APP_FUNCTIONS = [
  'reloadLearnerStores', 'renderLearn', 'renderFlashcard', 'meaningsHidden', 'passiveGloss', 'passiveGlossSegment',
  'redrawPreservingInput', 'rerenderKeepingFocus', 'setMeanings', 'applyInterface', 'setInterface', 'persist', 'updateStreak', 'toast',
  'applyTheme', 'noteProgressChange', 'poolStats', 'stats', 'studyPoolIds', 'studyStats', 'wordsOnlyStudy', 'renderShell',
  'meaningSwitchMarkup', 'renderView', 'cefrEmptyMessage', 'studyConfigMarkup', 'prioritySummaryMarkup',
  'bindStudyConfig', 'setStudyScope', 'toggleFlagged', 'toggleFavorite', 'renderDashboard', 'renderSearch',
  'phraseCefrEmptyMessage', 'startPhrasePractice', 'currentPhrase', 'answerPhrase', 'nextPhrase', 'renderPhrases',
  'renderPhrasePractice', 'renderSettings', 'readStored'
];

// `rerenderKeepingFocus` was added with PR #120 rather than moved into a controller: like
// the `redrawPreservingInput` beside it, it is a redraw policy over `renderShell` and the
// app root, and a controller would have to be handed both to do the same job.
//
// `readStored` was added on the same PR with the settings-propagation fix: a preference write that the
// store refused (quota, no storage, or a cross-tab conflict) has to be reconciled against what the store
// actually holds, and only `createApp` has the live `storage` and the preference key in scope together. It
// reads; it never writes, so it cannot be mistaken for a persistence path.

function declaredFunctions(source) {
  return [...source.matchAll(/^  (?:async )?function ([A-Za-z_$][\w$]*)\(/gm)].map(match => match[1]);
}

test('createApp declares none of the functions that moved into controllers', () => {
  const declared = new Set(declaredFunctions(main));
  for (const name of MOVED_TO_CONTROLLERS) {
    assert.equal(declared.has(name), false, `${name} must live in session-flow.js or telemetry-controller.js`);
  }
});

test('createApp declares exactly the reviewed set of functions (ratchet)', () => {
  const declared = declaredFunctions(main);
  const extra = declared.filter(name => !CREATE_APP_FUNCTIONS.includes(name));
  const gone = CREATE_APP_FUNCTIONS.filter(name => !declared.includes(name));
  assert.deepEqual(extra, [], 'a new nested function in createApp: move it into a controller, or add it to the list with a reason');
  assert.deepEqual(gone, [], 'a listed function no longer exists: remove it from CREATE_APP_FUNCTIONS');
});

test('the focus policy distinguishes the control the learner used from the app body', () => {
  // `#content` is both the fallback target of a redraw and, in practice, what holds focus when
  // a control was activated programmatically. If the policy counted it as the focused control,
  // every caller's `selector` argument would be silently ignored — the accent picker lost focus
  // exactly this way, and the DOM-shim tests could not see it because they only observe the
  // selector a view passes. The rule is asserted on the source because the behaviour needs a
  // real document; tests/browser-speech.cjs covers it in the browser.
  const start = main.indexOf('function rerenderKeepingFocus(');
  assert.ok(start > 0, 'the focus policy exists');
  const body = main.slice(start, main.indexOf('\n  }', start));
  assert.match(body, /active\.id !== 'content'/, 'the fallback container must never count as captured focus');
  assert.ok(body.indexOf("active.id !== 'content'") < body.indexOf('renderShell();'),
    'the capture has to happen before the redraw destroys the node');
  assert.deepEqual([...body.matchAll(/\.focus\(/g)].length, 2, 'restores, and falls back once');
});

test('createApp creates each controller once, and the flow and telemetry are created nowhere else', () => {
  const count = (source, pattern) => (source.match(pattern) || []).length;
  assert.equal(count(main, /createSessionFlow\(\{/g), 1, 'the card flow is composed once in main');
  assert.equal(count(main, /createTelemetryController\(\{/g), 1, 'telemetry is composed once in main');
  assert.equal(count(main, /createSessionController\(/g), 0, 'the countdown controller is created by the flow, not by createApp');
  assert.equal(count(main, /createLearnerStores\(\{/g), 1);
  assert.equal(count(main, /createFileActionsController\(\{/g), 1);
  assert.equal(count(main, /createStudyConfigView\(\{/g), 1);
  assert.equal(count(main, /createLearnView\(\{/g), 1);
});

test('the card flow and telemetry modules export their factories and do not import createApp', () => {
  assert.match(flow, /export function createSessionFlow\(\{ state, derived, actions \}\)/);
  assert.match(telemetryModule, /export function createTelemetryController\(\{ state, storage \}\)/);
  for (const source of [flow, telemetryModule]) {
    assert.doesNotMatch(source, /from '\.\/main\.js'/, 'a controller must not depend on the composition root');
    assert.doesNotMatch(source, /export function createApp\b/);
  }
});

test('the new controllers are listed in the module manifest before the composition root', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(APP, 'modules.json'), 'utf8'));
  const at = name => manifest.indexOf(name);
  assert.notEqual(at('app/session-flow.js'), -1, 'session-flow.js is in the manifest');
  assert.notEqual(at('app/telemetry-controller.js'), -1, 'telemetry-controller.js is in the manifest');
  assert.ok(at('app/session-flow.js') < at('app/main.js'), 'the card flow loads before createApp');
  assert.ok(at('app/telemetry-controller.js') < at('app/main.js'), 'telemetry loads before createApp');
  assert.ok(at('app/session-controller.js') < at('app/session-flow.js'), 'its countdown controller loads first');
});
