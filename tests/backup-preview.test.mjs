// The backup preview: what a progress file contains, and when the learner has to be asked before it lands.
//
// Importing a backup overwrites progress, prefs, favourites, history, streak, study settings, flags, badges
// and phrase progress. Before this module it did that with no summary and no confirmation, which left one
// way to lose months of work by doing nothing wrong: opening the backup taken from the other device. These
// tests pin the two decisions the feature rests on — that the numbers shown are the numbers that will be
// applied, and that the prompt fires on loss rather than on file size.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { describeProgressBackup, importNeedsConfirmation, buildConfirmMessage, describeLocalProgress } = await import(url('storage/backup-preview.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));
const { defaultStudyConfig } = await import(url('domain/study-config.js'));

const NOW = Date.parse('2026-12-16T12:00:00.000Z');
const DAY = 86400000;

function payloadWith(overrides = {}) {
  return {
    app: 'chuyen-anh-flashcard',
    version: 1,
    exportedAt: new Date(NOW - 2 * DAY).toISOString(),
    // The shape a v1 backup really carries: `sanitizeProgress` wants numeric nextReview/lastReviewed and
    // `correctCount`, and `sanitizeHistoryEntry` wants date + mode + all five numeric fields.
    progress: {
      w1: { state: 'mastered', correctCount: 6, wrongCount: 0, streak: 4, nextReview: NOW + 10 * DAY, lastReviewed: NOW - DAY, interval: 21, ease: 2.6, difficulty: 0.2 },
      w2: { state: 'learning', correctCount: 1, wrongCount: 2, streak: 0, nextReview: NOW - DAY, lastReviewed: NOW - 2 * DAY, interval: 1, ease: 2.2, difficulty: 0.5 },
      w3: { state: 'new', correctCount: 0, wrongCount: 0, streak: 0, nextReview: NOW, lastReviewed: null, interval: 0, ease: 2.5, difficulty: 0 },
    },
    prefs: {},
    favorites: ['w1', 'w2'],
    history: [{ date: new Date(NOW - DAY).toISOString(), mode: 'mixed', total: 10, correct: 8, wrong: 2, accuracy: 80, durationSec: 120 }],
    streak: { current: 5, longest: 12, lastDate: '2026-12-15' },
    ...overrides,
  };
}

const read = payload => () => (typeof payload === 'string' ? payload : JSON.stringify(payload));

test('the preview reports what the file actually holds', () => {
  const summary = describeProgressBackup({ readText: read(payloadWith()), now: NOW });
  assert.equal(summary.ok, true, summary.reason);
  assert.equal(summary.touched, 2, 'w3 has no study activity, so it must not be counted as studied');
  assert.equal(summary.mastered, 1);
  assert.equal(summary.due, 2, 'w2 is overdue and w3 has never been studied — a `new` row is due by definition');
  assert.equal(summary.favorites, 2);
  assert.equal(summary.history, 1);
  assert.equal(summary.streakCurrent, 5);
  assert.equal(summary.streakLongest, 12);
  assert.equal(summary.age.days, 2);
});

test('ids the current deck does not know are reported, not silently dropped', () => {
  const valid = new Set(['w1', 'w2', 'w3', 'w4']);
  assert.equal(describeProgressBackup({ readText: read(payloadWith()), validIds: valid, now: NOW }).droppedIds, 0);
  const foreign = new Set(['w1']);
  const summary = describeProgressBackup({ readText: read(payloadWith()), validIds: foreign, now: NOW });
  assert.equal(summary.droppedIds, 3, 'two unknown progress rows (w2, w3) + one unknown favourite (w2)');
  assert.equal(summary.touched, 1, 'the rows that would be dropped are also absent from the counts shown');
});

test('a file read without a deck reports nothing dropped, which is what actually happened', () => {
  // validateImportPayload only skips ids when it is *given* a deck to compare against; without one it keeps
  // every row. So 0 is the true figure for that import, and inventing `null` here would imply the preview
  // hid something. The real import path always passes the deck — this is the degenerate case.
  assert.equal(describeProgressBackup({ readText: read(payloadWith()), now: NOW }).droppedIds, 0);
});

test('a rejected file produces a reason and never a half summary', () => {
  for (const [label, payload] of [
    ['not JSON', '{'],
    ['wrong app', payloadWith({ app: 'something-else' })],
    ['wrong version', payloadWith({ version: 99 })],
    ['not an object', '[1,2,3]'],
    ['missing progress', payloadWith({ progress: undefined })],
  ]) {
    const summary = describeProgressBackup({ readText: read(payload), now: NOW });
    assert.equal(summary.ok, false, `${label} must be refused`);
    assert.equal(typeof summary.reason, 'string');
    assert.ok(summary.reason.length > 0, `${label} must explain itself`);
    assert.equal(summary.touched, undefined, `${label} must not report counts it cannot stand behind`);
  }
});

test('a future export date is surfaced as the anomaly it is', () => {
  const summary = describeProgressBackup({ readText: read(payloadWith({ exportedAt: new Date(NOW + 30 * DAY).toISOString() })), now: NOW });
  assert.equal(summary.age.future, true, 'a future timestamp must not read as "today"');
  assert.equal(summary.age.days, 30);
});

test('a future export date needs confirmation even when it is not yet stale', () => {
  // The day count alone let this through: two days into the future is far below `staleDays`, so on
  // an otherwise empty device nothing else would ever ask — and the one thing wrong with the file
  // (the exporting device's clock) is exactly what the learner needs to be told before it lands.
  const summary = describeProgressBackup({
    readText: read(payloadWith({ exportedAt: new Date(NOW + 2 * DAY).toISOString() })), now: NOW,
  });
  assert.equal(summary.age.future, true);
  assert.ok(summary.age.days < 7, 'control: this file is NOT stale by day count');
  assert.equal(importNeedsConfirmation({ summary, localTouched: 0 }), true,
    'a wrong clock makes every date in the file suspect, so the import must be asked about');
  // A current export on an empty device still imports without a prompt: only the future case moved.
  const current = describeProgressBackup({ readText: read(payloadWith()), now: NOW });
  assert.equal(importNeedsConfirmation({ summary: current, localTouched: 0 }), false);
});

test('confirmation is asked about loss, not about file size', () => {
  const summary = describeProgressBackup({ readText: read(payloadWith()), now: NOW });
  assert.equal(importNeedsConfirmation({ summary, localTouched: 4 }), true, 'studied work on this device can be overwritten');
  assert.equal(importNeedsConfirmation({ summary, localTouched: 0 }), false, 'a fresh device has nothing to lose');
  const fresh = describeProgressBackup({ readText: read(payloadWith({ exportedAt: new Date(NOW).toISOString() })), now: NOW });
  assert.equal(importNeedsConfirmation({ summary: fresh, localTouched: 0 }), false, 'a current backup on an empty device is not a risk');
  const stale = describeProgressBackup({ readText: read(payloadWith({ exportedAt: new Date(NOW - 400 * DAY).toISOString() })), now: NOW });
  assert.equal(importNeedsConfirmation({ summary: stale, localTouched: 0 }), true,
    'a file this old is a question about which device is the real one');
  const foreign = describeProgressBackup({ readText: read(payloadWith()), validIds: new Set(['w1']), now: NOW });
  assert.equal(importNeedsConfirmation({ summary: foreign, localTouched: 0 }), true, 'a deck mismatch must be shown before committing');
  assert.equal(importNeedsConfirmation({ summary: { ok: false, reason: 'junk' }, localTouched: 0 }), true,
    'an unreadable payload is never imported silently');
});

test('phrase practice is local work: an empty word list is not an empty device', () => {
  // The bug this pins: `localTouched` walked `state.progress` only, so a learner whose only study was
  // phrases (or favourites, flags, history) got NO prompt, and the message even promised "nothing will be
  // lost" — seconds before the import deleted that work. `describeLocalProgress` counts every store the
  // commit replaces, and the confirmation sentence names which ones.
  const summary = describeProgressBackup({
    readText: read(payloadWith({ phrases: { P001: { attempts: 4, correct: 3, wrong: 1, lastPracticed: NOW } } })),
    validIds: new Set(['w1', 'w2', 'w3']),
    now: NOW,
  });
  assert.equal(summary.phrases, 1, 'the file side already reported phrases; the local side did not');

  const phraseOnly = describeLocalProgress({
    progress: {},
    phraseProgress: { P001: { attempts: 9, correct: 6, wrong: 3, lastPracticed: NOW } },
    favorites: new Set(),
    flagged: new Set(),
    history: [],
  });
  assert.equal(phraseOnly.touched, 0);
  assert.equal(phraseOnly.phrases, 1);
  assert.equal(phraseOnly.affected, 1);
  assert.equal(importNeedsConfirmation({ summary, local: phraseOnly }), true,
    'a phrase-only device must be asked before its work is replaced');
  const en = buildConfirmMessage(summary, { local: phraseOnly, language: 'en' });
  assert.ok(en.includes('1 phrase(s)'), en);
  assert.ok(!en.includes('nothing will be lost'), `the message cannot promise safety it is about to break: ${en}`);

  const mixed = describeLocalProgress({
    progress: { w1: { correctCount: 2, wrongCount: 0 }, w2: { correctCount: 0, wrongCount: 0 } },
    phraseProgress: { P001: { attempts: 1, correct: 1, wrong: 0, lastPracticed: NOW } },
    favorites: new Set(['w1']),
    flagged: new Set(['w1', 'w2']),
    history: [{ date: new Date(NOW).toISOString(), mode: 'mixed' }],
  });
  assert.equal(mixed.touched, 1, 'an unstarted row is not studied work');
  assert.deepEqual([mixed.phrases, mixed.favorites, mixed.flagged, mixed.history, mixed.affected], [1, 1, 2, 1, 6]);
  const vi = buildConfirmMessage(summary, { local: mixed, language: 'vi' });
  for (const fragment of ['1 từ đã học', '1 cụm từ', '1 từ yêu thích', '2 từ đã đánh dấu', '1 lượt học', 'và']) {
    assert.ok(vi.includes(fragment), `vietnamese message missing "${fragment}": ${vi}`);
  }
  assert.ok(!/undefined|NaN/.test(vi), `no holes in the enumerated message: ${vi}`);

  // An genuinely empty device still gets no prompt: the rule is about loss, and prompting on nothing is
  // the friction that teaches learners to click through real warnings.
  const empty = describeLocalProgress({});
  assert.equal(empty.affected, 0);
  assert.equal(importNeedsConfirmation({ summary, local: empty }), false);
  assert.ok(buildConfirmMessage(summary, { local: empty, language: 'en' }).includes('nothing will be lost'));

  // The legacy shorthand keeps working, so no caller can quietly stop prompting by passing the old shape.
  assert.equal(importNeedsConfirmation({ summary, localTouched: 3 }), true);
});

test('the message states both sides in numbers the learner can compare', () => {
  // Full deck, so the message describes the file rather than a filtered import; the dropped-id sentence is
  // asserted on its own after it.
  const summary = describeProgressBackup({ readText: read(payloadWith()), validIds: new Set(['w1', 'w2', 'w3']), now: NOW });
  const vi = buildConfirmMessage(summary, { localTouched: 9 });
  for (const fragment of ['2 ngày trước', '2 từ đã học', '9 từ đã học sẽ bị thay thế', 'Tiếp tục?']) {
    assert.ok(vi.includes(fragment), `vietnamese message missing "${fragment}": ${vi}`);
  }
  assert.ok(!/undefined|NaN/.test(vi), `no holes in the vietnamese message: ${vi}`);
  const en = buildConfirmMessage(summary, { localTouched: 0, language: 'en' });
  assert.ok(en.includes('2 studied word(s)') && en.includes('no study data yet'), en);
  assert.ok(!/undefined|NaN/.test(en), `no holes in the english message: ${en}`);
  const foreign = describeProgressBackup({ readText: read(payloadWith()), validIds: new Set(['w1']), now: NOW });
  assert.ok(buildConfirmMessage(foreign, { localTouched: 0, language: 'en' }).includes('not in the current deck'),
    'the dropped-id warning belongs in the message');
  assert.ok(buildConfirmMessage(foreign, { localTouched: 0 }).includes('sẽ bị bỏ qua'),
    'and it is in the vietnamese message too');
});

test('negative control: the counts come from the file, not from defaults', () => {
  // An empty-but-valid backup must read as empty. If the summary defaulted to plausible numbers, this fails.
  const summary = describeProgressBackup({
    readText: read(payloadWith({ progress: { w9: { state: 'new', correctCount: 0, wrongCount: 0, streak: 0, nextReview: NOW, lastReviewed: null, interval: 0, ease: 2.5, difficulty: 0 } }, favorites: [], history: [{ date: new Date(NOW).toISOString(), mode: 'mixed', total: 0, correct: 0, wrong: 0, accuracy: 0, durationSec: 0 }], streak: { current: 0, longest: 0, lastDate: null } })),
    now: NOW,
  });
  assert.equal(summary.ok, true, summary.reason);
  // `due` is the one non-zero figure an empty file can produce: a row that has never been studied is due by
  // definition, which is the app's real behaviour rather than a counting mistake.
  assert.deepEqual([summary.touched, summary.mastered, summary.due, summary.favorites, summary.streakCurrent, summary.streakLongest], [0, 0, 1, 0, 0, 0]);
});

// The stores the commit replaces that the loss check used to ignore (src/app/storage/backup-preview.js).
//
// Reported on PR #120 as [P1]: `describeLocalProgress()` said it measured "every store the import replaces"
// while counting only studied words, phrases, favourites, flags and history. The commit also writes prefs,
// streak, study configuration and earned badges, so a learner who had only configured the app — or only
// built a streak — got no prompt and had those values overwritten.

test('a configured device is a device with something to lose', () => {
  const state = {
    progress: {},
    phraseProgress: {},
    favorites: new Set(),
    flagged: new Set(),
    history: [],
    // `sessionSize` defaults to 20 in this build, so a customisation has to be a value the defaults
  // do not already hold — asserting against the shipped defaults is the only way this test means anything.
    prefs: { ...DEFAULT_PREFS, darkMode: true },
    streak: { current: 0, longest: 0, lastDate: null },
    studyConfig: {},
    seenBadges: new Set(),
  };
  const fresh = describeLocalProgress({ ...state, prefs: { ...DEFAULT_PREFS } });
  assert.equal(fresh.settings, 0, 'defaults are not customisation: an untouched device stays prompt-free');
  assert.equal(fresh.affected, 0, 'and the no-confirmation path for a genuinely empty device is preserved');

  const configured = describeLocalProgress(state);
  assert.equal(configured.settings, 1, 'a non-default preference counts as local state');
  assert.ok(configured.affected > 0, 'and it is enough to require confirmation');

  // prefs back to defaults here, so the only contribution to `affected` can be the streak itself.
  const streakOnly = describeLocalProgress({ ...state, prefs: { ...DEFAULT_PREFS }, streak: { current: 7, longest: 9, lastDate: '2026-12-17' } });
  assert.equal(streakOnly.settings, 0);
  assert.equal(streakOnly.streak, 1, 'a streak is work even when nothing was studied today');
  const emptyStreak = describeLocalProgress({ ...state, prefs: { ...DEFAULT_PREFS }, streak: { current: 0, longest: 0, lastDate: null } });
  assert.equal(emptyStreak.streak, 0, 'the record a fresh device writes is not work');

  const badges = describeLocalProgress({ ...state, prefs: { ...DEFAULT_PREFS }, seenBadges: new Set(['first-ten', 'streak-7']), studyConfig: { dailyGoal: 30 } });
  assert.equal(badges.badges, 2, 'earned badges are named as a loss');
  assert.equal(badges.studyConfig, 1, 'and so is a study configuration');
});

test('a study configuration that is only the shipped defaults is not something to lose', () => {
  // A fresh boot already sanitises missing storage into a complete defaultStudyConfig() and
  // persists it, so `state.studyConfig` carries every key on a device where the learner has never
  // opened the study settings. Counting its size reported loss there and forced a confirmation on
  // every restore from an otherwise empty device — the friction that teaches learners to click
  // through the warning that matters.
  const base = {
    progress: {}, phraseProgress: {}, favorites: new Set(), flagged: new Set(), history: [],
    prefs: { ...DEFAULT_PREFS }, streak: { current: 0, longest: 0, lastDate: null },
    seenBadges: new Set(),
  };
  const bootstrapped = describeLocalProgress({ ...base, studyConfig: defaultStudyConfig() });
  assert.equal(bootstrapped.studyConfig, 0, 'the defaults a fresh boot wrote are not a customisation');
  assert.equal(bootstrapped.affected, 0, 'so an empty device stays prompt-free');

  const untouched = describeLocalProgress({ ...base, studyConfig: {} });
  assert.equal(untouched.studyConfig, 0, 'an empty config replaces nothing worth naming');

  const changed = describeLocalProgress({
    ...base, studyConfig: { ...defaultStudyConfig(), dailyGoal: 30 },
  });
  assert.equal(changed.studyConfig, 1, 'a setting the learner actually changed is still loss');
  assert.ok(changed.affected > 0, 'and still asks before it is overwritten');

  const groupChanged = describeLocalProgress({
    ...base, studyConfig: { ...defaultStudyConfig(), groups: { ...defaultStudyConfig().groups, new: false } },
  });
  assert.equal(groupChanged.studyConfig, 1, 'a nested group toggle counts too, not just a scalar');
});

test('a payload that does not carry a block does not threaten it', () => {
  // Older backups omit `study`, `flagged`, `seenBadges` and `phrases`; the commit leaves those stores alone,
  // so counting their local contents as loss would prompt on every restore from an old file — the friction
  // that teaches learners to click through the warning that matters.
  const state = {
    progress: {}, phraseProgress: { P001: { attempts: 4, correct: 2, wrong: 2, lastPracticed: NOW } },
    favorites: new Set(), flagged: new Set(['w1']), history: [],
    prefs: { ...DEFAULT_PREFS }, seenBadges: new Set(['first-ten']), studyConfig: { dailyGoal: 30 },
  };
  const withoutOptional = describeLocalProgress(state, {
    progress: {}, prefs: { ...DEFAULT_PREFS }, favorites: [], history: [], streak: {},
    study: null, flagged: null, seenBadges: null, phrases: null,
  });
  assert.equal(withoutOptional.phrases, 0, 'no phrase block means the stored phrase progress survives');
  assert.equal(withoutOptional.flagged, 0);
  assert.equal(withoutOptional.badges, 0);
  assert.equal(withoutOptional.studyConfig, 0);
  assert.equal(withoutOptional.affected, 0, 'and this restore genuinely cannot lose anything counted');

  const withOptional = describeLocalProgress(state, {
    progress: {}, prefs: { ...DEFAULT_PREFS }, favorites: [], history: [], streak: {},
    study: { dailyGoal: 10 }, flagged: ['w9'], seenBadges: ['x'], phrases: { P009: { attempts: 1 } },
  });
  assert.ok(withOptional.affected > 0, 'the same file WITH those blocks does overwrite them');
  assert.equal(withOptional.badges, 1);
  assert.equal(withOptional.phrases, 1, 'the device has phrase practice the payload will replace');
});

test('the confirmation sentence names what it is about to overwrite', () => {
  const summary = { ok: true, touched: 0, mastered: 0, favorites: 0, history: 0, phrases: 0, streakCurrent: 0, droppedIds: 0, age: null };
  const local = { touched: 0, mastered: 0, phrases: 0, favorites: 0, flagged: 0, history: 0, settings: 1, streak: 1, badges: 2, studyConfig: 1, affected: 5 };
  const english = buildConfirmMessage(summary, { local, language: 'en' });
  assert.match(english, /your saved settings/, 'the message has to say settings are going');
  assert.match(english, /your streak/);
  assert.match(english, /2 earned badge\(s\)/);
  assert.match(english, /your study configuration/);
  const vietnamese = buildConfirmMessage(summary, { local, language: 'vi' });
  assert.match(vietnamese, /cài đặt đã lưu/);
  assert.match(vietnamese, /chuỗi ngày/);
  assert.match(vietnamese, /huy hiệu đã đạt/);
});
