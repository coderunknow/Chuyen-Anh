// File-actions controller (src/app/app/file-actions.js), tested as a unit.
//
// The controller owns the five file-facing actions: the progress backup export and
// import, the device-settings export and import, and the progress reset. These tests
// drive it with a map-backed storage that can refuse writes, the real learner-store
// persist and reload underneath, and spies for every side effect main.js owns.
//
// Groups:
//   * success: each action writes what it reports, updates memory, and says so;
//   * invalid files: a bad or oversized file is refused before any stored value or
//     in-memory value changes, and the file input is cleared either way;
//   * failed operations: a refused write leaves stored values as they were, memory is
//     brought back from storage, and the learner is told the operation did not happen;
//   * reset: a declined confirmation changes nothing; a failed reset is never reported
//     as a success.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(SRC, rel)).href;

const { createFileActionsController } = await import(url('app/file-actions.js'));
const { createLearnerStores } = await import(url('app/learner-stores.js'));
const { DEFAULT_PREFS, loadLanguage } = await import(url('core/state-and-storage.js'));
const { ensureProgress, createInitialProgress, loadProgress } = await import(url('domain/scheduler.js'));
const { loadCefrSelection } = await import(url('domain/cefr.js'));
const { loadPhraseProgress } = await import(url('domain/phrases.js'));
const { DEVICE_SETTINGS_FORMAT, exportDeviceSettings } = await import(url('storage/device-settings.js'));
const { validateImportPayload } = await import(url('storage/learner-data.js'));
const { loadPresentation, loadTheme } = await import(url('storage/study-settings.js'));
const { todayKey } = await import(url('ui/format.js'));


// ---------------------------------------------------------------------------------------------------------------
// Fixtures.
const VOCAB = [{ id: '1', word: 'alpha' }, { id: '2', word: 'beta' }];
const VALID_IDS = new Set(VOCAB.map(entry => entry.id));
const PHRASES = [{ id: 'P001' }];
const BIG_FILE_BYTES = 5 * 1024 * 1024;

// Map-backed storage. `refuse(key)` makes setItem throw for that key (quota-like failure).
function fakeStorage({ refuse = () => false, seed = {} } = {}) {
  const map = new Map(Object.entries(seed));
  return {
    map,
    getItem: key => (map.has(key) ? map.get(key) : null),
    setItem: (key, value) => {
      if (refuse(key)) throw new Error('QuotaExceededError');
      map.set(key, String(value));
    },
    removeItem: key => { map.delete(key); },
  };
}

const snapshot = map => Object.fromEntries([...map.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));

const STATE_NAMES = [
  'progress', 'prefs', 'favorites', 'history', 'streak', 'studyConfig', 'cefrSelection',
  'flagged', 'theme', 'seenBadges', 'presentation', 'phraseProgress', 'language'
];

// A file as the browser hands it to the import handlers.
const fileOf = (text, size = new TextEncoder().encode(text).length) => ({ size, text: async () => text });
const eventWith = file => ({ target: { files: file ? [file] : [], value: 'picked.json' } });

function makeHarness({ seed = {}, refuse = () => false, confirmAnswer = true, onConfirm = null } = {}) {
  const storage = fakeStorage({ seed, refuse });
  const values = Object.fromEntries(STATE_NAMES.map(name => [name, null]));
  const state = {};
  for (const name of STATE_NAMES) {
    Object.defineProperty(state, name, { get: () => values[name], set: value => { values[name] = value; }, enumerable: true });
  }
  const log = {
    toasts: [], renders: 0, telemetry: [], reloads: 0, enforce: 0, themeApplied: 0, interfaceApplied: 0,
    clearedSessions: 0, resetPhrase: 0, downloads: [], confirms: []
  };
  const learnerStores = createLearnerStores({
    storage,
    state,
    derived: { familyHeadOf: new Map(), vocabulary: VOCAB, validIds: VALID_IDS },
    reloadExams: () => {},
    notifyFailure: message => log.toasts.push({ message, type: 'error' }),
  });
  // Boot state, read from storage the same way main.js does at start-up.
  learnerStores.reload();
  const controller = createFileActionsController({
    storage,
    state,
    derived: { validIds: VALID_IDS, vocabulary: VOCAB, phrases: PHRASES },
    actions: {
      toast: (message, type = 'info') => log.toasts.push({ message, type }),
      renderShell: () => { log.renders += 1; },
      recordTelemetry: (kind, name, counters = null, note = '') => log.telemetry.push({ kind, name, counters, note }),
      reloadLearnerStores: () => { log.reloads += 1; learnerStores.reload(); },
      enforceStudyPool: () => { log.enforce += 1; },
      noteProgressChange: () => { log.progressChanges = (log.progressChanges || 0) + 1; },
      applyTheme: () => { log.themeApplied += 1; },
      applyInterface: () => { log.interfaceApplied += 1; },
      clearActiveSession: () => { log.clearedSessions += 1; },
      resetPhraseSession: () => { log.resetPhrase += 1; },
      persist: () => learnerStores.persist(),
    },
    download: (filename, text, mimeType) => { log.downloads.push({ filename, text, mimeType }); },
    // `onConfirm` runs while the (simulated) native confirmation dialog is open — the window in which
    // another tab keeps writing. That is how the conflict path is reached deterministically.
    confirm: message => { log.confirms.push(message); onConfirm?.(storage); return confirmAnswer; },
  });
  return { storage, state, values, log, controller, learnerStores };
}

const lastToast = log => log.toasts[log.toasts.length - 1];

// A valid v1 progress backup. Row '1' carries a graded attempt; row '2' stays new.
function backupText(overrides = {}) {
  const progress = ensureProgress({}, VOCAB);
  progress['1'] = { ...createInitialProgress('1', 1700000000000), state: 'learning', correctCount: 3 };
  return JSON.stringify({
    app: 'chuyen-anh-flashcard', version: 1, progress, favorites: ['1'],
    history: [], streak: { current: 2, longest: 4, lastDate: '2026-12-01' },
    prefs: { ...DEFAULT_PREFS, theme: 'dark' },
    ...overrides,
  });
}

// A device-settings file exported from a source device that uses English and the dark theme.
function deviceSettingsText({ theme = 'dark', language = 'en' } = {}) {
  const source = fakeStorage();
  return JSON.stringify(exportDeviceSettings({
    cefrSelection: loadCefrSelection(source), theme, language, presentation: loadPresentation(source)
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// Success.

test('export: the progress backup downloads as dated JSON and records only the row count', async () => {
  const h = makeHarness();
  h.controller.exportDownload();
  assert.equal(h.log.downloads.length, 1, 'one download');
  const [file] = h.log.downloads;
  assert.equal(file.filename, `chuyen-anh-progress-${todayKey()}.json`);
  assert.equal(file.mimeType, 'application/json');
  const bundle = JSON.parse(file.text);
  assert.deepEqual(Object.keys(bundle.progress).sort(), ['1', '2']);
  assert.deepEqual(h.log.telemetry, [{ kind: 'backup', name: 'export-ok', counters: { progressRows: 2 }, note: '' }],
    'telemetry counts rows and never records contents');
  assert.deepEqual(lastToast(h.log), { message: 'Đã xuất bản sao JSON.', type: 'success' });
});

test('export: what is exported imports back cleanly through the validator (round trip)', async () => {
  const h = makeHarness();
  h.values.progress = ensureProgress({ 1: { ...createInitialProgress('1', 1700000000000), state: 'learning', correctCount: 3 } }, VOCAB);
  h.values.favorites = new Set(['2']);
  h.controller.exportDownload();
  const parsed = JSON.parse(h.log.downloads[0].text);
  const imported = validateImportPayload(parsed, VALID_IDS);
  assert.equal(imported.progress['1'].state, 'learning');
  assert.equal(imported.progress['1'].correctCount, 3);
  assert.deepEqual([...imported.favorites], ['2']);
});

test('export: device settings download with the device-settings format and no learner data', () => {
  const h = makeHarness();
  h.values.theme = 'dark'; h.values.language = 'en'; // the values the export reads, as set by the page
  h.controller.exportDeviceSettingsFile();
  const [file] = h.log.downloads;
  assert.equal(file.filename, `chuyen-anh-device-settings-${todayKey()}.json`);
  assert.equal(file.mimeType, 'application/json;charset=utf-8');
  const payload = JSON.parse(file.text);
  assert.equal(payload.app, DEVICE_SETTINGS_FORMAT);
  assert.equal(payload.settings.theme, 'dark');
  assert.equal(payload.settings.language, 'en');
  assert.equal('progress' in payload, false, 'learner progress is not in the settings file');
  assert.deepEqual(lastToast(h.log), { message: 'Đã xuất cài đặt thiết bị.', type: 'success' });
});

test('import backup: a valid file restores progress, writes it, reports success and clears the old session', async () => {
  const h = makeHarness();
  const event = eventWith(fileOf(backupText()));
  await h.controller.importFile(event);
  assert.equal(h.values.progress['1'].correctCount, 3, 'memory holds the restored progress');
  assert.equal(h.log.clearedSessions, 1, 'the old session is cleared before the restore');
  assert.deepEqual([...h.values.favorites], ['1']);
  assert.equal(h.values.streak.longest, 4);
  assert.equal(h.log.reloads, 0, 'a clean import does not reload from storage');
  // The restored progress reached storage: reading the store back gives the same row.
  assert.equal(loadProgress(h.storage)['1'].correctCount, 3, 'storage holds the restored progress');
  // Which success text is shown depends on the blocks in the file; both are tested below.
  assert.equal(lastToast(h.log).type, 'success');
  assert.match(lastToast(h.log).message, /^Đã khôi phục tiến độ/);
  assert.equal(h.log.telemetry.at(-1).name, 'import-ok');
  assert.equal(h.log.renders, 1);
  assert.equal(event.target.value, '', 'the file input is cleared after the import');
});

test('import backup: a v1 file (no study, flag, badge or phrase blocks) keeps this device\'s own copies and says so', async () => {
  const h = makeHarness();
  h.values.flagged = new Set(['2']);
  h.values.seenBadges = new Set(['first-session']);
  await h.controller.importFile(eventWith(fileOf(backupText())));
  assert.deepEqual([...h.values.flagged], ['2'], 'the device keeps its hard-word list');
  assert.deepEqual([...h.values.seenBadges], ['first-session'], 'the device keeps its unlocked badges');
  assert.deepEqual(lastToast(h.log), {
    message: 'Đã khôi phục tiến độ từ bản sao lưu cũ; cấu hình phiên học và danh sách từ khó trên thiết bị được giữ nguyên.',
    type: 'success'
  });
});

test('import backup: a full backup restores the hard-word list and the badges as well as progress', async () => {
  const h = makeHarness();
  h.values.flagged = new Set(['2']);
  const full = backupText({ study: {}, flagged: ['1'], achievements: { seenBadges: ['first-session'] }, phrases: {} });
  await h.controller.importFile(eventWith(fileOf(full)));
  assert.deepEqual([...h.values.flagged], ['1'], 'the backup replaces the hard-word list');
  assert.deepEqual([...h.values.seenBadges], ['first-session']);
  assert.deepEqual(lastToast(h.log), { message: 'Đã khôi phục tiến độ từ bản sao lưu.', type: 'success' });
});

// --- the backup preview gate (src/app/storage/backup-preview.js) -------------------------------
// Importing a backup overwrites everything the learner has. These four tests are the difference between
// "the file was valid" and "the learner meant this": the prompt carries both sides' numbers, declining
// leaves the device byte-identical, and an empty device is not interrupted at all.
const studiedDevice = (overrides = {}) => ({
  1: { ...createInitialProgress('1', 1700000000000), state: 'learning', correctCount: 40, wrongCount: 9, ...overrides },
  2: { ...createInitialProgress('2', 1700000000000), state: 'mastered', correctCount: 25, wrongCount: 0 },
});

test('backup import: a device with studied work is shown both sides before anything is overwritten', async () => {
  const h = makeHarness({ confirmAnswer: false });
  h.values.progress = studiedDevice();
  const before = { ...snapshot(h.storage.map) };
  const event = eventWith(fileOf(backupText()));
  await h.controller.importFile(event);

  assert.equal(h.log.confirms.length, 1, 'the learner was asked');
  const message = h.log.confirms[0];
  assert.match(message, /2 từ đã học sẽ bị thay thế/, 'this device\'s loss is stated: ' + message);
  assert.match(message, /1 từ đã học/, 'the file\'s contents are stated too: ' + message);
  assert.match(message, /Tiếp tục\?$/, 'and it is a question');

  // Declining must be a true no-op, not a partial apply.
  assert.deepEqual(snapshot(h.storage.map), before, 'no stored value changed');
  assert.deepEqual([...h.values.flagged], [], 'nothing else in memory moved either');
  assert.equal(h.log.clearedSessions, 0, 'the running session was not touched');
  assert.equal(h.log.reloads, 0, 'no reload was needed, because nothing was written');
  assert.equal(h.log.renders, 0);
  assert.deepEqual(lastToast(h.log), { message: 'Đã hủy nhập — không có gì thay đổi.', type: 'info' });
  assert.equal(event.target.value, '', 'the file input is cleared so the same file can be picked again');
  assert.equal(h.values.progress.correctCount, undefined);
  assert.equal(h.values.progress[1].correctCount, 40, 'the device keeps the work the file would have replaced');
});

test('backup import: confirming the preview lets the import through unchanged', async () => {
  const h = makeHarness({ confirmAnswer: true });
  h.values.progress = studiedDevice();
  await h.controller.importFile(eventWith(fileOf(backupText())));
  assert.equal(h.log.confirms.length, 1);
  assert.equal(h.log.clearedSessions, 1, 'the accepted import does what it always did');
  assert.equal(h.values.progress[1].correctCount, 3, 'the backup\'s progress landed');
  // The file names no study config, flags or badges, so this is the "kept what the device had" variant of
  // the success toast — proof the accepted import still runs the same path it ran before the gate existed.
  assert.match(lastToast(h.log).message, /^Đã khôi phục tiến độ từ bản sao lưu/, lastToast(h.log).message);
  assert.equal(lastToast(h.log).type, 'success');
});

test('backup import: a phrase-only device is asked, because the commit replaces phrase practice too', async () => {
  // The hole this closes: the local loss check walked `state.progress` alone, so a learner who had only ever
  // practised phrases saw no prompt, and the message told them "nothing will be lost" before deleting that
  // practice. The commit below the gate writes progress, favourites, history, flags, badges AND phrases.
  const h = makeHarness({ confirmAnswer: false });
  h.values.progress = ensureProgress({}, VOCAB);            // no word has been studied on this device
  h.values.phraseProgress = { P001: { attempts: 6, correct: 4, wrong: 2, lastPracticed: 1700000000000 } };
  const before = { ...snapshot(h.storage.map) };

  await h.controller.importFile(eventWith(fileOf(backupText({
    phrases: { P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 1700000000000 } },
  }))));

  assert.equal(h.log.confirms.length, 1, 'the phrase work counts as something to lose');
  const message = h.log.confirms[0];
  assert.match(message, /1 cụm từ sẽ bị thay thế/, 'the sentence names the phrase store, not only words: ' + message);
  assert.ok(!/không mất gì/.test(message), `the message cannot promise nothing is lost: ${message}`);

  // Declining is still a true no-op.
  assert.deepEqual(snapshot(h.storage.map), before, 'no stored value changed');
  assert.equal(h.values.phraseProgress.P001.attempts, 6, 'the local phrase record survived the declined import');
  assert.equal(h.log.clearedSessions, 0);
  assert.deepEqual(lastToast(h.log), { message: 'Đã hủy nhập — không có gì thay đổi.', type: 'info' });
});

test('backup import: an empty device is not interrupted', async () => {
  // The prompt is about loss. Asking on a fresh device, where there is nothing to lose, is the kind of
  // friction that trains people to click through the prompt that matters.
  const h = makeHarness({ confirmAnswer: false });
  await h.controller.importFile(eventWith(fileOf(backupText())));
  assert.equal(h.log.confirms.length, 0, 'no question was asked');
  assert.equal(h.values.progress[1].correctCount, 3, 'and the import ran anyway');
});

test('backup import: ids the current deck does not know are warned about before committing', async () => {
  const h = makeHarness({ confirmAnswer: false });
  const foreign = JSON.parse(backupText());
  foreign.progress.ghost = { ...createInitialProgress('ghost', 1700000000000), state: 'learning', correctCount: 5 };
  await h.controller.importFile(eventWith(fileOf(JSON.stringify(foreign))));
  assert.equal(h.log.confirms.length, 1, 'a deck mismatch is a question even on an empty device');
  assert.match(h.log.confirms[0], /1 mã không có trong bộ từ hiện tại sẽ bị bỏ qua/);
});

test('import device settings: a valid file applies theme and language to storage and memory, then refreshes the page', async () => {
  const h = makeHarness();
  assert.notEqual(h.values.theme, 'dark', 'precondition: the device starts on another theme');
  const event = eventWith(fileOf(deviceSettingsText({ theme: 'dark', language: 'en' })));
  await h.controller.importDeviceSettingsFile(event);
  assert.equal(h.values.theme, 'dark');
  assert.equal(h.values.language, 'en');
  assert.equal(loadTheme(h.storage, h.values.prefs), 'dark', 'the theme is stored, not only in memory');
  assert.equal(loadLanguage(h.storage), 'en', 'the language is stored, not only in memory');
  assert.equal(h.log.enforce, 1);
  assert.equal(h.log.themeApplied, 1);
  assert.equal(h.log.interfaceApplied, 1);
  assert.deepEqual(lastToast(h.log), { message: 'Đã nhập cài đặt thiết bị.', type: 'success' });
  assert.equal(h.log.renders, 1);
  assert.equal(event.target.value, '');
});

test('reset: a confirmed reset clears every learner store and the phrase session, then reports success', () => {
  const h = makeHarness({ seed: { 'chuyen-anh.phrases.v1': JSON.stringify({ P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 1700000000000 } }) } });
  h.values.favorites = new Set(['1']);
  h.values.history = [{ id: '1' }];
  h.values.flagged = new Set(['2']);
  h.values.progress = ensureProgress({ 1: { ...createInitialProgress('1', 1), correctCount: 5 } }, VOCAB);
  h.values.phraseProgress = loadPhraseProgress(h.storage);
  assert.equal(Object.keys(h.values.phraseProgress).length, 1, 'precondition: a phrase record exists');
  h.controller.resetProgress();
  assert.equal(h.log.confirms.length, 1);
  assert.match(h.log.confirms[0], /Xóa toàn bộ tiến độ/, 'the learner is asked before anything is erased');
  assert.equal(h.log.clearedSessions, 1);
  assert.equal(h.log.resetPhrase, 1);
  assert.equal(h.values.progress['1'].correctCount, 0);
  assert.equal(h.values.favorites.size, 0);
  assert.deepEqual(h.values.history, []);
  assert.deepEqual(h.values.streak, { current: 0, longest: 0, lastDate: null });
  assert.equal(h.values.flagged.size, 0);
  assert.deepEqual(loadPhraseProgress(h.storage), {}, 'the stored phrase progress is cleared too');
  assert.deepEqual(lastToast(h.log), { message: 'Đã xóa dữ liệu học.', type: 'success' });
  assert.equal(h.log.renders, 1);
});

// ---------------------------------------------------------------------------------------------------------------
// Invalid files: refused before anything changes.

test('import backup: invalid JSON is refused, nothing is cleared or written, and the reason is recorded', async () => {
  const h = makeHarness({ seed: { keep: '1' } });
  const before = snapshot(h.storage.map);
  const favoritesBefore = [...h.values.favorites];
  const event = eventWith(fileOf('{not json'));
  await h.controller.importFile(event);
  assert.equal(h.log.clearedSessions, 0, 'validation runs before the session is cleared');
  assert.deepEqual(snapshot(h.storage.map), before, 'stored values are unchanged');
  assert.deepEqual([...h.values.favorites], favoritesBefore, 'memory is unchanged');
  assert.equal(h.log.telemetry.at(-1).name, 'import-error');
  assert.ok(h.log.telemetry.at(-1).note.length > 0, 'the error text is kept for diagnostics');
  assert.equal(lastToast(h.log).type, 'error');
  assert.match(lastToast(h.log).message, /^Import thất bại: /);
  assert.equal(event.target.value, '', 'the file input is cleared after a refusal');
});

test('import backup: a file from another app is refused before any state changes', async () => {
  const h = makeHarness();
  const before = snapshot(h.storage.map);
  await h.controller.importFile(eventWith(fileOf(backupText({ app: 'some-other-app' }))));
  assert.equal(h.log.clearedSessions, 0);
  assert.deepEqual(snapshot(h.storage.map), before);
  assert.match(lastToast(h.log).message, /không đúng phiên bản của Chuyên Anh/);
});

test('import backup: an oversized file is refused by size before it is read', async () => {
  const h = makeHarness();
  let read = false;
  const file = { size: BIG_FILE_BYTES, text: async () => { read = true; return '{}'; } };
  await h.controller.importFile(eventWith(file));
  assert.equal(read, false, 'file.text() is never called for an oversized file');
  assert.deepEqual(lastToast(h.log), { message: 'Tệp sao lưu quá lớn (giới hạn 4 MiB).', type: 'error' });
});

test('import device settings: invalid JSON reports the reason and writes nothing', async () => {
  const h = makeHarness({ seed: { keep: '1' } });
  const before = snapshot(h.storage.map);
  const themeBefore = h.values.theme;
  const event = eventWith(fileOf('{"app":'));
  await h.controller.importDeviceSettingsFile(event);
  assert.deepEqual(snapshot(h.storage.map), before);
  assert.equal(h.values.theme, themeBefore, 'memory is unchanged');
  assert.equal(h.log.renders, 0);
  assert.deepEqual(lastToast(h.log), { message: 'Nhập cài đặt thiết bị thất bại: Tệp cài đặt không phải JSON hợp lệ.', type: 'error' });
  assert.equal(event.target.value, '');
});

test('import device settings: a file with the wrong format is refused with the validator message', async () => {
  const h = makeHarness({ seed: { keep: '1' } });
  const before = snapshot(h.storage.map);
  await h.controller.importDeviceSettingsFile(eventWith(fileOf(JSON.stringify({ app: 'other', version: 1, settings: {} }))));
  assert.deepEqual(snapshot(h.storage.map), before);
  assert.equal(lastToast(h.log).type, 'error');
  assert.match(lastToast(h.log).message, /^Nhập cài đặt thiết bị thất bại: /);
  assert.equal(h.log.enforce, 0);
});

test('import device settings: an oversized file is refused by size before it is read', async () => {
  const h = makeHarness();
  let read = false;
  await h.controller.importDeviceSettingsFile(eventWith({ size: 65 * 1024, text: async () => { read = true; return '{}'; } }));
  assert.equal(read, false);
  assert.deepEqual(lastToast(h.log), { message: 'Tệp cài đặt quá lớn.', type: 'error' });
});

test('import with no file chosen does nothing at all', async () => {
  const h = makeHarness();
  await h.controller.importFile(eventWith(null));
  await h.controller.importDeviceSettingsFile(eventWith(null));
  assert.equal(h.log.toasts.length, 0);
  assert.equal(h.log.clearedSessions, 0);
  assert.equal(h.log.renders, 0);
});

// ---------------------------------------------------------------------------------------------------------------
// Failed operations: a refused write must not look like a success.

test('import backup: a refused write leaves stored values unchanged, reloads memory and reports the failure', async () => {
  const seed = { keep: '1' };
  const h = makeHarness({ seed, refuse: () => true });
  const before = snapshot(h.storage.map);
  await h.controller.importFile(eventWith(fileOf(backupText())));
  assert.deepEqual(snapshot(h.storage.map), before, 'no stored key changed after a refused commit');
  assert.equal(h.log.reloads, 1, 'memory is brought back to what storage holds');
  assert.equal(h.values.progress['1'].correctCount, 0, 'the refused restore is not left in memory');
  const messages = h.log.toasts.map(entry => entry.message);
  assert.ok(messages.includes('Không thể lưu dữ liệu vừa nhập; tải lại trang sẽ khôi phục dữ liệu cũ.'));
  assert.ok(!messages.some(text => text.startsWith('Đã khôi phục')), 'no success message follows a failure');
  assert.equal(h.log.telemetry.some(entry => entry.name === 'import-ok'), false, 'a failed import is not recorded as ok');
});

// PR #121: `clearActiveSession()` and the whole in-memory swap ran BEFORE `commitLearnerImport()`.
// A commit that then refused — a quota refusal, a conflict with another tab, a rollback that could not
// finish — left the OLD stores on the device and the learner's active session already destroyed in
// memory: the import failed, and the queue was gone anyway. Memory now follows the stores; it never
// leads them. The positive control for the other direction is
// "a valid file restores progress, writes it, reports success and clears the old session" above:
// on a successful commit the session is still cleared exactly once.
test('import backup: a quota refusal leaves the running session and memory as they were', async () => {
  const h = makeHarness({ refuse: () => true });
  const before = snapshot(h.storage.map);

  await h.controller.importFile(eventWith(fileOf(backupText())));

  assert.equal(h.log.clearedSessions, 0,
    'the active session must survive an import that never committed');
  assert.equal(h.log.progressChanges ?? 0, 0,
    'no progress-change note is recorded for a restore that did not happen');
  assert.deepEqual(snapshot(h.storage.map), before, 'storage was not touched either');
  assert.ok(h.log.toasts.some(entry => entry.type === 'error'), 'the failure is still reported');
  assert.ok(!h.log.toasts.some(entry => entry.type === 'success'), 'and never as a success');
});

test('import backup: a conflict found at commit time never clears the session it failed to replace', async () => {
  // The conflict only exists because the baseline is captured BEFORE the confirmation dialog: another
  // tab writes the progress store while the dialog is open, the commit refuses, and nothing is written.
  // The snapshot has to be taken at that moment — the other tab's write IS the state the import must
  // leave behind, and it did not exist when the test started.
  let afterOtherTabWrite = null;
  const h = makeHarness({
    confirmAnswer: true,
    onConfirm: store => {
      store.setItem('chuyen-anh.progress.v1', '{"written-by":"another-tab"}');
      afterOtherTabWrite = snapshot(store.map);
    },
  });
  h.values.progress = studiedDevice();

  await h.controller.importFile(eventWith(fileOf(backupText())));

  assert.equal(h.log.clearedSessions, 0,
    'a conflict must not cost the learner the session they were in the middle of');
  assert.deepEqual(snapshot(h.storage.map), afterOtherTabWrite,
    'the other tab\'s write is left exactly as it was: nothing is committed over it');
  assert.ok(h.log.toasts.some(entry => /tab khác|thay đổi/.test(entry.message)),
    'the learner is told the data changed elsewhere rather than that the file was bad');
  assert.ok(!h.log.toasts.some(entry => entry.type === 'success'), 'a conflict is never a success');
  assert.equal(h.log.telemetry.some(entry => entry.name === 'import-ok'), false);
});

test('import backup: the first routine save after a successful import is not read as a conflict', async () => {
  // The import commits through its own staging map, but the learner-store controller keeps a
  // SEPARATE baseline registered against the live storage. Advancing only the staging map left
  // that record at the pre-import values, so the very next save compared imported data against
  // stale reads, reported 'conflict', reloaded — and threw away the answer that triggered it.
  const h = makeHarness();
  await h.controller.importFile(eventWith(fileOf(backupText())));
  assert.equal(h.log.clearedSessions, 1, 'the import committed, so memory followed it');
  assert.equal(h.log.reloads, 0, 'a successful import reloads nothing');

  // One graded answer, then the routine persist that has to reach the device.
  h.state.progress = {
    ...h.state.progress,
    '2': { ...createInitialProgress('2', 1700000000000), state: 'learning', correctCount: 1 },
  };
  assert.equal(h.learnerStores.persist(), true,
    'the import is this tab\'s own write, not another tab\'s change');
  assert.equal(h.log.reloads, 0, 'no conflict means no reload, so the answer is still in memory');
  assert.ok(loadProgress(h.storage)['2'], 'and the answer is on the device');
  assert.equal(h.log.toasts.some(entry => entry.type === 'error'), false,
    'the learner is not told a successful save failed');
});

test('import device settings: a refused write keeps the old settings, reloads memory and says so', async () => {
  const h = makeHarness({ refuse: () => true });
  const themeBefore = h.values.theme;
  const languageBefore = h.values.language;
  const before = snapshot(h.storage.map);
  await h.controller.importDeviceSettingsFile(eventWith(fileOf(deviceSettingsText({ theme: 'dark', language: 'en' }))));
  assert.deepEqual(snapshot(h.storage.map), before);
  assert.equal(h.log.reloads, 1);
  assert.equal(h.values.theme, themeBefore, 'memory still holds the old theme');
  assert.equal(h.values.language, languageBefore);
  assert.equal(h.log.enforce, 0, 'nothing is applied to the page');
  assert.deepEqual(lastToast(h.log), { message: 'Không thể lưu cài đặt vừa nhập; cài đặt cũ trên máy được giữ nguyên.', type: 'error' });
  assert.equal(h.log.renders, 1);
});

test('reset: a refused write is reported as a failure, never as a success', () => {
  const h = makeHarness({ refuse: () => true });
  h.values.favorites = new Set(['1']);
  h.controller.resetProgress();
  assert.ok(h.log.toasts.every(entry => entry.message !== 'Đã xóa dữ liệu học.'), 'the success message is never shown');
  assert.ok(h.log.toasts.some(entry => entry.type === 'error'), 'the refusal is reported as an error');
  // The learner-store persist reports its own refusal first (notifyFailure), then resetProgress reports the
  // reset as incomplete. Either way the learner is told the data was not deleted.
  assert.match(h.log.toasts.map(entry => entry.message).join('\n'),
    /Không thể (xóa toàn bộ dữ liệu|lưu dữ liệu)/);
  assert.equal(h.log.renders, 1);
});

test('reset: a declined confirmation changes nothing and writes nothing', () => {
  const h = makeHarness({ confirmAnswer: false });
  h.values.favorites = new Set(['1']);
  h.values.history = [{ id: '1' }];
  const before = snapshot(h.storage.map);
  h.controller.resetProgress();
  assert.equal(h.log.confirms.length, 1);
  assert.equal(h.log.clearedSessions, 0, 'the session is kept');
  assert.equal(h.log.resetPhrase, 0);
  assert.deepEqual([...h.values.favorites], ['1']);
  assert.equal(h.values.history.length, 1);
  assert.deepEqual(snapshot(h.storage.map), before);
  assert.equal(h.log.toasts.length, 0);
  assert.equal(h.log.renders, 0);
});

// ---------------------------------------------------------------------------------------------------------------
// Regression: importFile merges the imported preferences over DEFAULT_PREFS. The module used that name without
// importing it (a ReferenceError in the module source, hidden by the single-file build). It is now imported.
test('regression: a backup with partial prefs is completed from DEFAULT_PREFS, with no global name needed', async () => {
  const h = makeHarness();
  await h.controller.importFile(eventWith(fileOf(backupText({ prefs: { theme: 'dark', sessionSize: 10 } }))));
  assert.equal(lastToast(h.log).type, 'success');
  assert.equal(h.values.prefs.sessionSize, 10, 'a known preference keeps the imported value');
  assert.equal(h.values.prefs.keyboardShortcuts, DEFAULT_PREFS.keyboardShortcuts, 'a missing preference takes its default');
  // The whitelist, not the spread: `{ ...DEFAULT_PREFS, ...prefs }` used to carry any
  // key a backup named into the profile store, where it was written back on every
  // save and never read. A key this version does not know is dropped at the boundary.
  assert.equal(Object.hasOwn(h.values.prefs, 'theme'), false, 'an unknown key is not persisted');
  assert.deepEqual(Object.keys(h.values.prefs).sort(), Object.keys(DEFAULT_PREFS).sort());
});

test('regression: file-actions.js imports DEFAULT_PREFS from its owning module', async () => {
  const source = await (await import('node:fs/promises')).readFile(path.join(SRC, 'app', 'file-actions.js'), 'utf8');
  assert.match(source, /import \{[^}]*\bDEFAULT_PREFS\b[^}]*\} from '\.\.\/core\/state-and-storage\.js';/);
});

// ---------------------------------------------------------------------------------------------------------------
// Regression: resetProgress ignored the result of three of its four writes.
//
// saveFlagged, saveSeenBadges and savePhraseProgress were called without looking at what they returned, and only
// persist() decided the message. A quota refusal affecting one of those three stores therefore produced
// "Đã xóa dữ liệu học." (data deleted) while the hard-word list, the badges or the phrase progress were still in
// storage - the failure mode the reset message exists to rule out. The fix checks all four results and reports
// the partial failure; these tests pin both directions.
test('reset: a refused hard-word/badge/phrase write is never reported as success', () => {
  // Only the auxiliary stores refuse; the five learner stores write normally, so persist() succeeds and the old
  // code would have shown the success toast.
  const refusing = new Set(['chuyen-anh.flagged.v1', 'chuyen-anh.badges.v1', 'chuyen-anh.phrases.v1']);
  for (const key of refusing) {
    const h = makeHarness({ refuse: k => k === key });
    h.values.flagged = new Set(['1']);
    h.values.seenBadges = new Set(['badge']);
    h.values.phraseProgress = { 'p1': { seen: 1 } };
    h.controller.resetProgress();
    assert.ok(
      h.log.toasts.every(entry => entry.message !== 'Đã xóa dữ liệu học.'),
      `a refused write to ${key} must never show the success message`
    );
    assert.equal(lastToast(h.log).type, 'error', `a refused write to ${key} is reported as an error`);
  }
});

test('reset: a partial failure names the stores that were not cleared', () => {
  const h = makeHarness({ refuse: k => k === 'chuyen-anh.flagged.v1' });
  h.values.flagged = new Set(['1']);
  h.controller.resetProgress();
  const message = lastToast(h.log).message;
  assert.equal(lastToast(h.log).type, 'error');
  assert.match(message, /^Không thể xóa dữ liệu trên thiết bị này/);
  assert.match(message, /danh sách từ khó/, 'the message says which stores survived');
  // The two failure shapes must stay distinguishable. The store list appears only when an auxiliary
  // store refused; a learner- store refusal (persist) leaves the three auxiliary writes intact, so the
  // reset reports the plain sentence and names no survivors.
  const plain = makeHarness({ refuse: key => !['chuyen-anh.flagged.v1', 'chuyen-anh.badges.v1', 'chuyen-anh.phrases.v1'].includes(key) });
  plain.values.flagged = new Set(['1']);
  plain.controller.resetProgress();
  const plainFailure = plain.log.toasts.map(e => e.message).find(m => m.startsWith('Không thể xóa dữ liệu'));
  assert.ok(plainFailure, 'a failure is still reported when only the learner stores refuse');
  assert.ok(!/Không xóa được/.test(plainFailure), 'no survivors are named when the auxiliary stores all wrote');
  assert.ok(!/toàn bộ dữ liệu học đã được xóa/.test(message), 'a partial reset is never described as complete');
});

test('reset: when every store accepts the write the success message still appears once', () => {
  const h = makeHarness();
  h.values.flagged = new Set(['1']);
  h.controller.resetProgress();
  assert.deepEqual(h.log.toasts, [{ message: 'Đã xóa dữ liệu học.', type: 'success' }]);
});
