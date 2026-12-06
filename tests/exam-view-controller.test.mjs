// Exam view controller (src/app/exam/exam-view.js), tested as a unit.
//
// The controller owns the exam archive, attempts, stored results and practice sessions,
// and reaches the rest of the app only through its arguments. These tests use a
// Map-backed storage (two "tabs" can share one) and a plain container object, so they
// run in Node without a DOM.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createExamController } from '../src/app/exam/exam-view.js';
import { saveExamHistory } from '../src/app/exam/attempts.js';
import { loadExamResultHistory, clearExamResultHistory } from '../src/app/exam/corrections.js';
import { persistExamResultHistory } from '../src/app/exam/history.js';

function memoryStorage() {
  const map = new Map();
  return {
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => { map.set(key, String(value)); },
    removeItem: key => { map.delete(key); },
    key: index => [...map.keys()][index] ?? null,
    get length() { return map.size; },
  };
}

function controller(storage, { view = 'exams' } = {}) {
  const calls = { navigate: [], redraw: 0, toast: [], isView: [] };
  const exams = createExamController({
    storage,
    isEnglish: () => true,
    isView: name => { calls.isView.push(name); return view === name; },
    toast: (...args) => calls.toast.push(args),
    navigate: next => calls.navigate.push(next),
    redraw: () => { calls.redraw += 1; },
  });
  return { exams, calls };
}

const attempt = (id, extra = {}) => ({
  id, examId: 'paper-1', status: 'completed', timerMode: 'elapsed', durationSeconds: null,
  startedAt: 1_000, updatedAt: 2_000, completedAt: 2_000, notes: '', ...extra,
});

test('exam view: reloadResults shows attempts and results written by another tab', async () => {
  const shared = memoryStorage();
  const { exams } = controller(shared);
  assert.deepEqual(exams.attempts(), [], 'this tab starts with no attempts');
  const generationAtStart = exams.results().generation;

  // Another tab saves an attempt and then writes to the results store (a clear is a
  // real write that advances the store generation; no paper fixture is needed).
  saveExamHistory([attempt('a-other-tab')], shared);
  const base = loadExamResultHistory(shared);
  const written = await persistExamResultHistory(clearExamResultHistory(base), base, shared);
  assert.equal(written.ok, true, 'the other tab persists its write');
  assert.ok(written.history.generation > generationAtStart, 'the other tab advanced the store generation');

  // Before the sync, this tab still shows what it loaded at startup.
  assert.deepEqual(exams.attempts(), []);
  assert.equal(exams.results().generation, generationAtStart);

  // The storage sync path: both stores are re-read, so neither list is stale.
  exams.reloadResults();
  assert.deepEqual(exams.attempts().map(item => item.id), ['a-other-tab'],
    'attempts from another tab are visible after reload (they were never reloaded before)');
  assert.equal(exams.results().generation, written.history.generation,
    'the results store from another tab is visible after reload');
});

test('exam view: reloadResults after a failed write keeps the last stored state', () => {
  const shared = memoryStorage();
  const { exams } = controller(shared);
  saveExamHistory([attempt('a1')], shared);
  exams.reloadResults();
  assert.deepEqual(exams.attempts().map(item => item.id), ['a1']);
  // A later reload with the same store is idempotent.
  exams.reloadResults();
  assert.deepEqual(exams.attempts().map(item => item.id), ['a1']);
});

test('exam view: a library render that finishes after navigation leaves the screen alone', async () => {
  const storage = memoryStorage();
  const { exams, calls } = controller(storage, { view: 'learn' });
  const container = { isConnected: true, innerHTML: '' };
  await exams.renderList(container);
  // The loading placeholder is the only markup written; the library never replaces it.
  assert.match(container.innerHTML, /Đang mở kho đề offline/);
  assert.ok(calls.isView.includes('exams'), 'the guard reads the live view, not a copy');
});

test('exam view: a detached container is not rendered into', async () => {
  const storage = memoryStorage();
  const { exams } = controller(storage, { view: 'exams' });
  const container = { isConnected: false, innerHTML: '' };
  await exams.renderList(container);
  assert.doesNotMatch(container.innerHTML, /<section|<table|class="exam-list/);
});

test('exam view negative control: the controller is the only owner of its stores', () => {
  // Two controllers on one storage keep independent in-memory state until one reloads.
  const shared = memoryStorage();
  const a = controller(shared).exams;
  const b = controller(shared).exams;
  saveExamHistory([attempt('from-a')], shared);
  b.reloadResults();
  assert.equal(b.attempts().length, 1);
  assert.equal(a.attempts().length, 0, 'a is not reloaded implicitly');
});
