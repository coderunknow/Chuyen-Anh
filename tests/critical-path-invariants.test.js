// Behavioural invariants for the critical paths that the mutation matrix
// (scripts/mutation_critical_paths.mjs) attacks and that the pre-existing suites
// did not pin. Each test asserts an exact value or state transition, so a single
// changed constant, comparison or rollback step fails it. Keep these
// deterministic: fixed clocks, in-memory storage, no network, no timers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { Readable } from 'node:stream';

const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);
const require = createRequire(import.meta.url);

const T0 = 1_800_000_000_000;
const DAY = 86_400_000;

// ---- Scheduler -------------------------------------------------------------

test('scheduler M05: learning graduates to review only after three correct answers, not two', () => {
  let p = app.createInitialProgress('w', T0);
  p = app.updateProgress(p, true, 1000, T0);           // new -> learning, correct 1, streak 1
  p = app.updateProgress(p, true, 1000, T0 + DAY);     // correct 2, streak 2
  assert.equal(p.state, app.STATES.LEARNING, 'two correct answers keep the card in learning');
  assert.equal(p.interval, 3, 'second consecutive learning answer schedules 3 days');
  p = app.updateProgress(p, true, 1000, T0 + 2 * DAY); // correct 3, streak 3
  assert.equal(p.state, app.STATES.REVIEW, 'the third correct answer graduates to review');
});

test('scheduler M07: review does not master an item whose next interval is below 21 days', () => {
  // ease 2.5 + 0.1 (fast answer) = 2.6; round(7 * 2.6) = 18 days: still review.
  const p = app.updateProgress({ id: 'w', state: app.STATES.REVIEW, interval: 7, ease: 2.5, correctCount: 5, wrongCount: 0, streak: 2, nextReview: T0 }, true, 1000, T0);
  assert.equal(p.interval, 18);
  assert.equal(p.state, app.STATES.REVIEW, 'an 18-day interval must not reach mastery (21-day gate)');
});

test('scheduler M09: a card is due at exactly its nextReview instant, not one millisecond later', () => {
  const card = { state: app.STATES.REVIEW, nextReview: T0 };
  assert.equal(app.isDue(card, T0), true, 'due at the boundary instant');
  assert.equal(app.isDue(card, T0 - 1), false, 'not due one millisecond early');
  assert.equal(app.isDue(card, T0 + 1), true, 'due after the boundary');
});

test('scheduler M10: a never-studied (NEW) card is not due, even when its timestamp has passed', () => {
  assert.equal(app.isDue({ state: app.STATES.NEW, nextReview: T0 - DAY }, T0), false);
});

test('scheduler M11: an answer at or above 3000 ms earns the smaller ease bonus (0.08), below it 0.1', () => {
  const base = { id: 'w', state: app.STATES.LEARNING, ease: 2.5, correctCount: 1, wrongCount: 0, streak: 1, nextReview: T0 };
  assert.ok(Math.abs(app.updateProgress(base, true, 2999, T0).ease - 2.6) < 1e-9, 'under 3000 ms: +0.1');
  assert.ok(Math.abs(app.updateProgress(base, true, 3000, T0).ease - 2.58) < 1e-9, 'at 3000 ms: +0.08');
  assert.ok(Math.abs(app.updateProgress(base, true, 3500, T0).ease - 2.58) < 1e-9, 'at 3500 ms: +0.08');
});

test('scheduler M12: difficulty blends 0.7 x error rate and 0.3 x ease pressure, exactly', () => {
  // One wrong answer from a fresh card: error rate 1, ease 2.3 -> (2.8 - 2.3) / 1.5 = 1/3.
  // 0.7 * 1 + 0.3 * (1/3) = 0.8
  const p = app.updateProgress(app.createInitialProgress('w', T0), false, 0, T0);
  assert.ok(Math.abs(p.difficulty - 0.8) < 1e-9, `difficulty ${p.difficulty}`);
});

// ---- Exam scoring, exemptions and the scorable denominator ------------------

const choice = (id, label, text) => ({ id, label, text });
const question = (overrides = {}) => ({
  id: 'q-1-test', number: 1, prompt: 'Choose the best answer.', instruction: '', responseType: 'choice',
  options: [choice('choice-A', 'A', 'go'), choice('choice-B', 'B', 'goes'), choice('choice-C', 'C', 'going')],
  flags: [], ...overrides
});
const keyFor = (overrides = {}) => ({
  questionId: 'q-1-test', verificationStatus: 'source_transcription_unverified',
  candidates: ['choice-A'], acceptedAlternatives: [], normalization: 'choice-id',
  sources: [{ kind: 'transcription', locator: 'answer section', url: null }], limitations: [], ...overrides
});

test('scoring M24: a multi-select response containing any value that is not an option is refused', () => {
  const multi = question({ id: 'm', responseType: 'multiple' });
  const graded = app.gradeExamQuestion(multi, ['choice-A', 'choice-Z'], keyFor({ questionId: 'm', candidates: ['choice-A'] }));
  assert.equal(graded.result, 'ungraded');
  assert.equal(graded.reason, 'invalid-response', 'a partly invalid multi-select is malformed, not scored');
});

test('scoring M21: an unanswered essay is ungraded with reason unanswered, never scored incorrect', () => {
  const essay = question({ id: 'e', number: 5, responseType: 'essay', options: [], prompt: 'Write an essay of about 150-200 words.' });
  const essayKey = keyFor({ questionId: 'e', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference', confidence: 'LOW', candidates: ['[150-200 words rubric]'], normalization: 'essay-rubric' });
  for (const blank of ['', '   ', undefined]) {
    const graded = app.gradeExamQuestion(essay, blank, essayKey);
    assert.equal(graded.result, 'ungraded', `blank response ${JSON.stringify(blank)}`);
    assert.equal(graded.reason, 'unanswered');
    assert.equal(graded.earnedCredit, 0);
  }
});

test('scoring M23: a gibberish essay is graded incorrect with the rubric reason, not as a provisional essay score', () => {
  const essay = question({ id: 'e', number: 5, responseType: 'essay', options: [], prompt: 'Write an essay of about 150-200 words.' });
  const essayKey = keyFor({ questionId: 'e', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference', confidence: 'LOW', candidates: ['[150-200 words rubric]'], normalization: 'essay-rubric' });
  const gibberish = 'ha '.repeat(30); // repeated filler: the gate flags uniqueRatio < 0.2 (12 unique random words are not flagged; see A1 notes)
  const graded = app.gradeExamQuestion(essay, gibberish, essayKey);
  assert.equal(graded.result, 'incorrect');
  assert.equal(graded.reason, 'not-prose');
});

// Tightened gibberish gate (2026-12-03). Twelve or more unique random words used to
// be scored as a provisional essay. They are now not-prose. Real English still passes.
test('scoring M23b: twelve unique random words (no function word) are graded not-prose', () => {
  const essay = question({ id: 'e', number: 5, responseType: 'essay', options: [], prompt: 'Write an essay of about 150-200 words.' });
  const essayKey = keyFor({ questionId: 'e', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference', confidence: 'LOW', candidates: ['[150-200 words rubric]'], normalization: 'essay-rubric' });
  const words = 'lantern orbit velvet quarry signal basket harbor violin meadow pistol cobalt tunnel';
  assert.equal(words.split(' ').length, 12);
  const graded = app.gradeExamQuestion(essay, words, essayKey);
  assert.equal(graded.result, 'incorrect');
  assert.equal(graded.reason, 'not-prose');
});

test('scoring M23c: a hundred distinct tokens are not-prose even with one function word', () => {
  const essay = question({ id: 'e', number: 5, responseType: 'essay', options: [], prompt: 'Write an essay of about 150-200 words.' });
  const essayKey = keyFor({ questionId: 'e', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference', confidence: 'LOW', candidates: ['[150-200 words rubric]'], normalization: 'essay-rubric' });
  const distinct = Array.from({ length: 99 }, (_, i) => 'bz' + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + Math.floor(i / 26)) + 'x');
  const text = ['the', ...distinct].join(' ');
  const graded = app.gradeExamQuestion(essay, text, essayKey);
  assert.equal(graded.result, 'incorrect');
  assert.equal(graded.reason, 'not-prose');
});

test('scoring M23d: ordinary English prose and a non-ASCII answer are not flagged by the tightened gate', () => {
  const essay = question({ id: 'e', number: 5, responseType: 'essay', options: [], prompt: 'Write an essay about public transport.' });
  const essayKey = keyFor({ questionId: 'e', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference', confidence: 'LOW', candidates: ['[20-40 words rubric]'], normalization: 'essay-rubric' });
  const english = 'Cities should invest in public transport because it reduces traffic and pollution. In my view, buses and trains give everyone a fair way to reach work.';
  const vietnamese = 'Học tiếng Anh mỗi ngày giúp tôi tự tin hơn khi nói chuyện với bạn bè và giáo viên.';
  assert.notEqual(app.gradeExamQuestion(essay, english, essayKey).reason, 'not-prose');
  assert.notEqual(app.gradeExamQuestion(essay, vietnamese, essayKey).reason, 'not-prose');
});

// ---- Persistence, storage failure and staged writes -------------------------

// An in-memory store with a byte quota and an optional key whose write fails.
class QuotaStorage {
  constructor(quota, initial = {}, failKey = null) {
    this.quota = quota;
    this.map = new Map(Object.entries(initial));
    this.failKey = failKey;
  }
  bytes(map = this.map) { let n = 0; for (const [k, v] of map) n += Buffer.byteLength(k) + Buffer.byteLength(v); return n; }
  getItem(key) { return this.map.has(key) ? this.map.get(key) : null; }
  setItem(key, value) {
    if (key === this.failKey) throw new Error('simulated write failure');
    const next = new Map(this.map);
    next.set(key, String(value));
    if (this.bytes(next) > this.quota) throw new Error('QuotaExceededError');
    this.map = next;
  }
  removeItem(key) { this.map.delete(key); }
}

test('persistence M32: a commit whose net growth fits but whose safety margin does not is refused before any key changes', () => {
  const key = 'chuyen-anh.progress.v1';
  const current = 'x'.repeat(100);
  const next = 'y'.repeat(200);                 // net growth 100 bytes
  const storage = new QuotaStorage(0, { [key]: current });
  storage.quota = storage.bytes() + 100 + 60;   // room for the growth, not for the 4096-byte margin
  const staged = app.createWriteStaging(storage);
  staged.storage.setItem(key, next);
  assert.equal(staged.commit(), false, 'preflight refuses the commit');
  assert.equal(storage.getItem(key), current, 'no key changed');
});

test('persistence M33: when a write fails mid-commit, every key already written is restored to its original value', () => {
  const before = { 'chuyen-anh.theme.v1': 'light', 'chuyen-anh.language.v1': 'vi' };
  const storage = new QuotaStorage(1_000_000, before, 'chuyen-anh.language.v1');
  const staged = app.createWriteStaging(storage);
  staged.storage.setItem('chuyen-anh.theme.v1', 'dark');
  staged.storage.setItem('chuyen-anh.language.v1', 'en');
  const result = staged.commit();
  assert.equal(result === true, false, 'a failed commit is never reported as success');
  assert.equal(storage.getItem('chuyen-anh.theme.v1'), 'light', 'the key written before the failure is rolled back');
  assert.equal(storage.getItem('chuyen-anh.language.v1'), 'vi', 'the failed key keeps its original value');
});

test('persistence M13: a non-numeric stored counter drops that record instead of loading it', () => {
  const storage = new QuotaStorage(1_000_000, {
    'chuyen-anh.progress.v1': JSON.stringify({
      bad: { id: 'bad', state: 'learning', correctCount: 'NaN', wrongCount: 0, streak: 0, nextReview: T0, interval: 3, ease: 2.5, difficulty: 0 },
      good: { id: 'good', state: 'learning', correctCount: 1, wrongCount: 0, streak: 1, nextReview: T0, interval: 3, ease: 2.5, difficulty: 0 }
    })
  });
  const loaded = app.loadProgress(storage);
  assert.equal(loaded.bad, undefined, 'a non-finite counter is not accepted as progress');
  assert.ok(loaded.good, 'a valid neighbour record is kept');
});

// ---- Telemetry: client filter and server contract ---------------------------

test('telemetry M41: the client redacts an e-mail address from a note before anything is stored', () => {
  const event = app.sanitizeTelemetryEvent({ at: new Date(T0).toISOString(), kind: 'error', note: 'contact alice@example.com about it' });
  assert.ok(event, 'a valid event is kept');
  assert.equal(event.note.includes('@'), false, `note kept an address: ${event.note}`);
  assert.equal(event.note.includes('alice'), false);
});

test('telemetry M46: the server stops pulling a streamed body once it passes 16 KB, and answers 413', async () => {
  // The cap bounds work, not just the stored result: a 1000 x 1 KB stream must be
  // abandoned after a few chunks, not read to the end.
  const handler = require('../api/telemetry.js');
  let pulled = 0;
  function* chunks() { for (let i = 0; i < 1000; i++) { pulled++; yield Buffer.alloc(1024, 'a'); } }
  const req = Readable.from(chunks());
  req.method = 'POST';
  req.headers = { 'content-type': 'application/json', origin: 'https://coderunknow.github.io' };
  const res = {
    statusCode: 200, headers: {}, body: '',
    setHeader(name, value) { this.headers[name.toLowerCase()] = value; },
    end(chunk) { this.body = chunk || ''; }
  };
  await handler(req, res);
  assert.equal(res.statusCode, 413, `status ${res.statusCode}`);
  assert.equal(JSON.parse(res.body).error, 'payload-too-large');
  assert.ok(pulled < 100, `pulled ${pulled} of 1000 chunks: the stream was read past the cap`);
});

// ---- Documentation pinned to the telemetry retention that actually runs ------

test('privacy: the retention text matches the code, which has no scheduled purge', async () => {
  const privacy = await readFile(new URL('../PRIVACY.md', import.meta.url), 'utf8');
  const migrations = await readFile(new URL('../supabase/migrations/20261029_telemetry_ingest.sql', import.meta.url), 'utf8')
    + await readFile(new URL('../supabase/migrations/20261031_telemetry_hardening.sql', import.meta.url), 'utf8');
  const vercel = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8'));
  // The purge is triggered by an accepted report, at most once an hour.
  assert.match(migrations, /if v_purge_hits = 1 then\s+perform telemetry\.purge_expired\(\);/);
  // There is no scheduler anywhere in the repository for it.
  assert.doesNotMatch(migrations, /cron\.schedule|pg_cron/i);
  assert.equal(vercel.crons, undefined, 'vercel.json must not schedule the purge');
  // The privacy text must say so, and must not promise automatic deletion.
  assert.match(privacy, /There is no scheduled job/);
  assert.match(privacy, /first accepted report in each hour/);
  assert.match(privacy, /stays until an accepted report in a later hour/);
  // The false claim was the Vietnamese "deleted automatically" wording; it must not return.
  assert.doesNotMatch(privacy, /bị xóa tự động/);

  // PR #120 T23: the pronunciation paragraph used to say a selected *voice name* is stored.
  // It is not — `loadPrefs` reads `speechAccent` and nothing else — and a privacy document
  // that overstates what leaves the device is worse than one that says less. Both summaries
  // now name the accent as the only thing kept, and deny storing a voice name outright.
  assert.match(privacy, /chỉ accent bạn chọn được lưu/,
    'the Vietnamese summary says the accent is what is stored');
  assert.match(privacy, /không lưu tên của bất kỳ giọng đọc nào/,
    'and denies storing a voice name');
  assert.match(privacy, /stores only the accent you picked/,
    'the English summary says the same thing');
});

// ---- Import validation: invalid backups are refused before any write --------

test('import: non-object, wrong app and wrong version are refused with the documented message', () => {
  assert.throws(() => app.validateImportPayload(null), /phải là một đối tượng JSON/);
  assert.throws(() => app.validateImportPayload([]), /phải là một đối tượng JSON/);
  assert.throws(() => app.validateImportPayload({ app: 'other', version: 1, progress: {} }), /không đúng phiên bản/);
  assert.throws(() => app.validateImportPayload({ app: 'chuyen-anh-flashcard', version: 2, progress: {} }), /không đúng phiên bản/);
  assert.throws(() => app.validateImportPayload({ app: 'chuyen-anh-flashcard', version: 1 }), /thiếu tiến độ học hợp lệ/);
});

test('import: a progress entry with an unknown state is refused and names the item', () => {
  const payload = { app: 'chuyen-anh-flashcard', version: 1, progress: { 'syn-word-1': { state: 'bogus' } } };
  assert.throws(() => app.validateImportPayload(payload), /Tiến độ của từ syn-word-1 không hợp lệ/);
});

test('DEF-01: a malformed progress entry for a word outside the current deck is skipped and counted, not fatal', () => {
  const ids = new Set(['w1', 'w2']);
  const payload = { app: 'chuyen-anh-flashcard', version: 1, favorites: [], history: [], streak: { current: 0, longest: 0, lastDate: null },
    progress: { w1: { id: 'w1', state: 'review', interval: 3, ease: 2.5, correctCount: 1, wrongCount: 0, streak: 1, nextReview: T0 },
                 'removed-word-999': { state: 'bogus' } } };
  const r = app.validateImportPayload(payload, ids);
  assert.deepEqual(Object.keys(r.progress), ['w1'], 'the current word is restored');
  assert.equal(r.skippedUnknownIds, 1, 'the skipped entry is reported, not silently dropped');
});

test('DEF-01: a malformed progress entry for a CURRENT word is still refused (fail-closed kept)', () => {
  const ids = new Set(['w1']);
  const payload = { app: 'chuyen-anh-flashcard', version: 1, favorites: [], history: [], streak: { current: 0, longest: 0, lastDate: null },
    progress: { w1: { state: 'bogus' } } };
  assert.throws(() => app.validateImportPayload(payload, ids), /Tiến độ của từ w1 không hợp lệ/);
});

test('import: a payload over the 4 MiB bound is refused before per-word work', () => {
  const big = { app: 'chuyen-anh-flashcard', version: 1, progress: {}, pad: 'x'.repeat(4 * 1024 * 1024 + 10) };
  assert.throws(() => app.validateImportPayload(big), /quá lớn \(giới hạn 4 MiB\)/);
});

// ---- Telemetry: the client's event allowlist and the server's must be equal ---

test('telemetry: client TELEMETRY_KINDS and server KINDS are the same set (a kind is never accepted on one side only)', async () => {
  const require = createRequire(import.meta.url);
  const server = require('../api/telemetry.js');
  const clientKinds = app.TELEMETRY_KINDS;
  assert.ok(Array.isArray([...clientKinds]) && clientKinds.length > 0, 'the client exports its allowlist');
  assert.deepEqual([...clientKinds].sort(), [...server.KINDS].sort());
  // The client drops any kind outside the list, so a new kind must be added on both sides.
  assert.equal(app.sanitizeTelemetryEvent({ at: new Date(T0).toISOString(), kind: 'not-a-kind' }), null);
});
