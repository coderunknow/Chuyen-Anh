// GM-02 recall-only XP (FR-6.5, answer 71). XP is one award per word, earned on the first correct,
// unassisted, first-pass recall of a word that is due for review. These tests pin the rule where it is
// decided (the scheduler and the XP derivation), the persistence paths that must not lose or double an
// award (reload, backup export and import, family folding), and the migration of records written before
// the award existed. The session wiring is pinned by source assertions, the way the rest of the suite
// pins grading paths that are not reachable from a unit test.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const ROOT = new URL('../', import.meta.url);
const load = rel => import(pathToFileURL(path.join(ROOT.pathname, rel)).href);

const scheduler = await load('src/app/domain/scheduler.js');
const timer = await load('src/app/domain/timer-and-progress.js');
const learner = await load('src/app/storage/learner-data.js');

const { earnsRecallXp, carryRecallAwards, createInitialProgress, updateProgress, sanitizeProgress,
  loadProgress, saveProgress, foldFamilyProgress, ensureProgress } = scheduler;
const { calculateXp, XP_RULES, xpLevel } = timer;

const NOW = 1_800_000_000_000;
const DAY = 86_400_000;

function memoryStorage() {
  const store = new Map();
  return {
    getItem: key => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: key => store.delete(key),
    _store: store
  };
}

// A word that has been reviewed before and is due now.
function dueWord(id, extra = {}) {
  return { ...createInitialProgress(id, 0), state: 'review', correctCount: 3, wrongCount: 0, streak: 2,
    interval: 3, ease: 2.5, lastReviewed: NOW - 3 * DAY, nextReview: NOW - DAY, ...extra };
}

// What the session does on a first-pass answer: read the record before grading, then award.
function gradeFirstPass(record, { correct, assisted = false, now = NOW }) {
  const awards = earnsRecallXp(record, { correct, assisted }, now);
  const updated = updateProgress(record, correct, 1000, now);
  if (awards) updated.xpAwards = (record?.xpAwards || 0) + 1;
  return updated;
}

test('the rule: a first correct unassisted recall of a due word earns exactly one award', () => {
  const word = dueWord('w1');
  assert.equal(earnsRecallXp(word, { correct: true, assisted: false }, NOW), true);
  const after = gradeFirstPass(word, { correct: true });
  assert.equal(after.xpAwards, 1);
  assert.equal(calculateXp({ progressMap: { w1: after } }), XP_RULES.recallAward);
  assert.equal(XP_RULES.recallAward, 10, 'one word award is worth 10 XP');
});

test('the rule: wrong, assisted, not-yet-due and new words never earn the award', () => {
  const word = dueWord('w2');
  assert.equal(earnsRecallXp(word, { correct: false }, NOW), false, 'wrong is not a recall');
  assert.equal(earnsRecallXp(word, { correct: true, assisted: true }, NOW), false, 'assisted is not unassisted');
  assert.equal(earnsRecallXp({ ...word, nextReview: NOW + DAY }, { correct: true }, NOW), false, 'not yet due');
  assert.equal(earnsRecallXp(createInitialProgress('w2', 0), { correct: true }, NOW), false, 'new word is not a due review');
  assert.equal(earnsRecallXp(undefined, { correct: true }, NOW), false, 'no record, no award');
});

test('the rule: a word earns once, and a wrong answer later never takes the award back', () => {
  let record = dueWord('w3');
  record = gradeFirstPass(record, { correct: true });
  assert.equal(record.xpAwards, 1);
  // Due again, correct again: no second award.
  const again = { ...record, nextReview: NOW - 1 };
  assert.equal(earnsRecallXp(again, { correct: true }, NOW), false);
  record = gradeFirstPass(again, { correct: true });
  assert.equal(record.xpAwards, 1, 'the award count does not grow');
  // Mastery is lost to a wrong answer: the award stays, so XP stays.
  const missed = updateProgress(record, false, 0, NOW + DAY);
  assert.equal(missed.xpAwards, 1, 'updateProgress keeps the award through a wrong answer');
  assert.equal(calculateXp({ progressMap: { w3: missed } }), XP_RULES.recallAward);
});

test('volume earns nothing: many answers, wrong or repeated, leave XP unchanged', () => {
  const progressMap = {};
  for (let index = 0; index < 40; index += 1) {
    const id = `spam-${index}`;
    progressMap[id] = gradeFirstPass(createInitialProgress(id, 0), { correct: false });
  }
  assert.equal(calculateXp({ progressMap }), 0, 'a burst of wrong answers earns no XP');
  // Thirty correct answers on one already-awarded word add nothing.
  let record = gradeFirstPass(dueWord('hot'), { correct: true });
  const before = calculateXp({ progressMap: { hot: record } });
  for (let index = 0; index < 30; index += 1) {
    record = gradeFirstPass({ ...record, nextReview: NOW - 1 }, { correct: true });
  }
  assert.equal(calculateXp({ progressMap: { hot: record } }), before, 'repeated correct answers add nothing');
});

test('levels: 50 awards fill exactly one level span', () => {
  const progressMap = {};
  for (let index = 0; index < 50; index += 1) progressMap[`w${index}`] = { ...createInitialProgress(`w${index}`, 0), xpAwards: 1 };
  assert.equal(calculateXp({ progressMap }), XP_RULES.levelStep);
  assert.equal(xpLevel(calculateXp({ progressMap })).level, 2);
  assert.equal(xpLevel(XP_RULES.levelStep - 1).level, 1);
});

test('reload: the award survives a save and a load of the progress map', () => {
  const storage = memoryStorage();
  const record = gradeFirstPass(dueWord('r1'), { correct: true });
  saveProgress({ r1: record }, storage);
  const reloaded = loadProgress(storage);
  assert.equal(reloaded.r1.xpAwards, 1, 'a reload keeps the award');
  assert.equal(calculateXp({ progressMap: reloaded }), XP_RULES.recallAward);
  // Reloading again changes nothing.
  saveProgress(reloaded, storage);
  assert.equal(calculateXp({ progressMap: loadProgress(storage) }), XP_RULES.recallAward);
});

test('backup: an exported award is restored by a valid import, not dropped or doubled', () => {
  const record = gradeFirstPass(dueWord('b1'), { correct: true });
  const bundle = learner.exportProgressBundle({
    progress: { b1: record }, prefs: {}, favorites: [], history: [], streak: { current: 0, longest: 0, lastDay: null }
  });
  const payload = JSON.parse(JSON.stringify(bundle));
  const imported = learner.validateImportPayload(payload, new Set(['b1']));
  assert.equal(imported.progress.b1.xpAwards, 1, 'the award survives export, validation and import');
  assert.equal(calculateXp({ progressMap: imported.progress }), XP_RULES.recallAward);
});

test('import: an older backup with no award cannot lower the XP already on the device', () => {
  const local = { w1: gradeFirstPass(dueWord('w1'), { correct: true }), w2: gradeFirstPass(dueWord('w2'), { correct: true }) };
  // An older backup of the same words, written before the award existed.
  const olderBackup = { w1: dueWord('w1'), w2: dueWord('w2') };
  const restored = carryRecallAwards(olderBackup, local);
  assert.equal(calculateXp({ progressMap: restored }), 2 * XP_RULES.recallAward, 'the local awards are kept');
  // Max, not sum: a backup that already carries the same award is not counted twice.
  const sameAward = carryRecallAwards({ w1: { ...dueWord('w1'), xpAwards: 1 } }, { w1: local.w1 });
  assert.equal(calculateXp({ progressMap: sameAward }), XP_RULES.recallAward);
  // A backup with more awards than the device keeps its higher count.
  const richer = carryRecallAwards({ w1: { ...dueWord('w1'), xpAwards: 3 } }, { w1: local.w1 });
  assert.equal(richer.w1.xpAwards, 3);
});

test('import: a row missing from the backup does not reset the award already on the device', () => {
  const local = { w1: gradeFirstPass(dueWord('w1'), { correct: true }) };
  const restored = carryRecallAwards({}, local);
  assert.equal(calculateXp({ progressMap: restored }), 0, 'a missing row is carried only if the map has it');
  // The import path builds every row from the vocabulary first, so the award is carried by id.
  const vocabulary = [{ id: 'w1' }];
  const filled = ensureProgress({}, vocabulary);
  assert.equal(calculateXp({ progressMap: carryRecallAwards(filled, local) }), XP_RULES.recallAward);
});

test('family folding: two awarded forms fold into one headword without losing either award', () => {
  const head = gradeFirstPass(dueWord('head'), { correct: true });
  const formA = gradeFirstPass(dueWord('formA'), { correct: true });
  const formB = gradeFirstPass(dueWord('formB'), { correct: true });
  const progress = { head, formA, formB };
  const before = calculateXp({ progressMap: progress });
  const familyHeadOf = new Map([['formA', 'head'], ['formB', 'head']]);
  const folded = foldFamilyProgress(progress, familyHeadOf);
  assert.equal(folded.head.xpAwards, 3, 'the award counts add when forms fold into the headword');
  assert.equal(calculateXp({ progressMap: folded }), before, 'folding never lowers XP');
});

test('migration: a record written before the award loads with no award and earns once on its next recall', () => {
  // The shape the previous version stored: correct answers counted, no award field.
  const legacy = { id: 'old', state: 'review', correctCount: 9, wrongCount: 0, streak: 4, interval: 9,
    ease: 2.5, lastReviewed: NOW - 9 * DAY, nextReview: NOW - DAY };
  const storage = memoryStorage();
  storage.setItem('chuyen-anh.progress.v1', JSON.stringify({ old: legacy }));
  const loaded = loadProgress(storage);
  assert.equal(loaded.old.xpAwards, undefined, 'a legacy record has no award');
  assert.equal(calculateXp({ progressMap: loaded }), 0, 'correct counts from the old rule are not converted into XP');
  // The next qualifying recall earns exactly one award.
  const next = gradeFirstPass(loaded.old, { correct: true });
  assert.equal(calculateXp({ progressMap: { old: next } }), XP_RULES.recallAward);
});

test('sanitize: a corrupt award count is clamped and an invalid one is refused', () => {
  const clean = sanitizeProgress({ ...dueWord('s1'), xpAwards: 2.9 }, 's1');
  assert.equal(clean.xpAwards, 2, 'fractions are floored');
  assert.equal(sanitizeProgress({ ...dueWord('s2'), xpAwards: -1 }, 's2'), null, 'a negative award is refused');
  assert.equal(sanitizeProgress({ ...dueWord('s3'), xpAwards: Number.NaN }, 's3'), null, 'a non-numeric award is refused');
  assert.equal(sanitizeProgress({ ...createInitialProgress('s4', 0), xpAwards: 0 }, 's4').xpAwards, undefined, 'zero is not stored');
});

test('wiring: the session reads the record before grading and excludes assisted and matching answers', async () => {
  const flow = await readFile(new URL('src/app/app/session-flow.js', ROOT), 'utf8');
  assert.match(flow, /const priorRecord = state\.progress\[item\.vocab\.id\];/, 'the record is read before grading');
  assert.match(flow, /earnsRecallXp\(priorRecord, \{ correct, assisted: state\.revealed \|\| forced !== null \}, Date\.now\(\)\)/,
    'a revealed or self-assessed answer is assisted');
  assert.match(flow, /if \(awardsXp\) updated\.xpAwards = \(priorRecord\?\.xpAwards \|\| 0\) \+ 1;/);
  const controller = await readFile(new URL('src/app/app/session-controller.js', ROOT), 'utf8');
  assert.doesNotMatch(controller, /earnsRecallXp/, 'matching tests recognition, so the board never awards XP');
  const fileActions = await readFile(new URL('src/app/app/file-actions.js', ROOT), 'utf8');
  assert.match(fileActions, /carryRecallAwards\(ensureProgress\(imported\.progress, vocabulary\), state\.progress\)/,
    'an import keeps the awards already on the device');
});

test('no per-answer or session term remains in the rule', async () => {
  assert.deepEqual(Object.keys(XP_RULES).sort(), ['levelStep', 'recallAward'], 'only the award and the level step');
  const source = await readFile(new URL('src/app/domain/timer-and-progress.js', ROOT), 'utf8');
  assert.doesNotMatch(source, /correctFirstPass|completedSession/, 'the old volume terms are gone, not renamed');
});
