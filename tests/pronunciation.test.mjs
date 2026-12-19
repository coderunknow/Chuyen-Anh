// Pronunciation ("hear the word"): the decision table, the engine boundary, and the markup.
//
// WHY THESE TESTS EXIST. The feature talks to a browser API that this repository's CI
// runners do not have working voices for, so the only way to know the wiring is right is to
// hand the controller a recording fake and assert exactly what it would have said. The
// decisions that decide *whether* to speak (availability, accent matching, what text is safe
// to read out) are pure and are tested against the real module, not a copy.
//
// THE CASE THAT MOTIVATES THE SPLIT. Chromium returns an empty `getVoices()` on the first
// call and fills the list asynchronously. A readiness check that read an empty list as "no
// English voice" would disable pronunciation in every real browser on first paint, while a
// test that only ever used a populated fake would never notice. `state: 'unknown'` is the
// distinction, and it is asserted below from both sides.

import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const {
  SPEECH_ACCENTS, DEFAULT_SPEECH_ACCENT, SPEECH_MAX_CHARS, SPEECH_RATE,
  isSpeechAccent, resolveSpeechAccent, accentBase, speechReadiness, pickVoice, speechRequests, speaksEnglish, voiceIsOnDevice
} = await import(url('domain/pronunciation.js'));
const { createSpeechController } = await import(url('ui/speech.js'));
const { sanitizePrefs, loadPrefs } = await import(url('storage/learner-data.js'));
const { DEFAULT_PREFS } = await import(url('core/state-and-storage.js'));


// Every entry carries `localService`, because DP-34's "local voices only" is an ATTESTATION: a voice
// that does not say `localService: true` is not offered. The list therefore models an engine that
// reports the property the way Chrome, Edge and Firefox do, with one network-backed voice mixed in.
const VOICES = [
  { name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel', localService: true },
  { name: 'Google UK English Female', lang: 'en-GB', voiceURI: 'Google+UK+Female', localService: false },
  { name: 'Samantha', lang: 'en-US', voiceURI: 'en-US+Samantha', localService: true },
  { name: 'Karen', lang: 'en-AU', voiceURI: 'en-AU+Karen', localService: true },
  { name: 'Lexi', lang: 'vi-VN', voiceURI: 'vi-VN+Lexi', localService: true }
];

function fakeEngine({ voices = VOICES, throwOnSpeak = false, noApi = false, throwOnList = false } = {}) {
  const spoken = [];
  const calls = [];
  const utterances = [];
  class Utterance {
    constructor(text) { this.text = text; this.lang = null; this.rate = 1; this.voice = null; utterances.push(this); }
  }
  if (noApi) return { env: {}, spoken, calls };
  const synthesis = {
    speak(utterance) { calls.push('speak'); if (throwOnSpeak) throw new Error('blocked'); spoken.push({ ...utterance }); },
    cancel() { calls.push('cancel'); },
    getVoices() { if (throwOnList) throw new Error('private mode'); return voices; },
    addEventListener() { calls.push('listen'); }
  };
  return { env: { speechSynthesis: synthesis, SpeechSynthesisUtterance: Utterance }, spoken, calls, utterances };
}

// ------------------------------------------------------------------ the decision table

test('accents: only the listed accents are accepted, and the default is British', () => {
  assert.deepEqual([...SPEECH_ACCENTS], ['en-GB', 'en-US', 'en-AU']);
  assert.equal(DEFAULT_SPEECH_ACCENT, 'en-GB');
  assert.equal(isSpeechAccent('en-US'), true);
  for (const value of ['vi-VN', 'en', '', 'EN-GB', null, undefined, 0, {}, 'en-GB ']) {
    assert.equal(isSpeechAccent(value), false, `${JSON.stringify(value)} is not a supported accent`);
  }
  assert.equal(resolveSpeechAccent('en-AU'), 'en-AU');
  assert.equal(resolveSpeechAccent('nightly'), DEFAULT_SPEECH_ACCENT, 'an unknown accent falls back, it never reaches the engine');
  assert.equal(resolveSpeechAccent(undefined), DEFAULT_SPEECH_ACCENT);
  assert.equal(accentBase('en-AU'), 'en');
});

test('readiness: an engine without the API is unavailable, and an empty voice list is NOT', () => {
  assert.equal(speechReadiness({}, 'en-GB').state, 'unavailable');
  assert.equal(speechReadiness(undefined, 'en-GB').state, 'unavailable');
  assert.equal(speechReadiness({ speechSynthesis: {} }, 'en-GB').state, 'unavailable',
    'a speechSynthesis object without speak() cannot speak');
  assert.equal(speechReadiness({ SpeechSynthesisUtterance: function () {} }, 'en-GB').state, 'unavailable');

  const emptyList = { speechSynthesis: { speak() {}, getVoices: () => [] }, SpeechSynthesisUtterance: function () {} };
  assert.equal(speechReadiness(emptyList, 'en-GB').state, 'unknown',
    'Chromium fills getVoices() asynchronously; an empty list on first paint must not disable the feature');

  const throwingList = { speechSynthesis: { speak() {}, getVoices() { throw new Error('blocked'); } }, SpeechSynthesisUtterance: function () {} };
  assert.equal(speechReadiness(throwingList, 'en-GB').state, 'unknown', 'a throwing voice list is degraded, not a crash');

  const { env } = fakeEngine();
  assert.equal(speechReadiness(env, 'en-GB').state, 'ready');
  assert.equal(speechReadiness(env, 'en-GB').matched, 4,
    'matching counts every en voice: en-GB, en-US and en-AU all pronounce an English word');
  assert.equal(speechReadiness(env, 'vi-VN').matched, 1,
    'matching is by base language, so a Vietnamese voice counts for a vi accent (the app never offers one)');
  assert.equal(speechReadiness(env, 'de-DE').state, 'missing', 'no German voice in this list');
});

test('readiness: a populated list with no voice for the accent says so', () => {
  const { env } = fakeEngine({ voices: [{ name: 'Lexi', lang: 'vi-VN' }] });
  const state = speechReadiness(env, 'en-GB');
  assert.equal(state.state, 'missing', 'the learner must be told, not left with a silent button');
  assert.equal(state.voices, 1);
  assert.equal(state.matched, 0);
});

test('a network-backed voice is never chosen while an on-device voice can speak', () => {
  // Chrome orders its voice list with the Google voices first, and those are `localService: false`: they
  // synthesise on a server. Selecting one sent the headword and the example sentence off the device, while
  // the settings screen promised the opposite — so the *order* the engine reports must not decide.
  const remoteFirst = [
    { name: 'Google UK English Female', lang: 'en-GB', voiceURI: 'Google+UK+Female', localService: false },
    { name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel', localService: true },
  ];
  assert.equal(pickVoice(remoteFirst, 'en-GB').voiceURI, 'en-GB+Daniel', 'on-device wins an exact tie');
  assert.equal(pickVoice([
    { name: 'Google US English', lang: 'en-US', voiceURI: 'Google+US', localService: false },
    { name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel', localService: true },
  ], 'en-GB').voiceURI, 'en-GB+Daniel', 'the language fallback also prefers the local voice');

  // An engine that does not implement the flag reports `undefined`. That is an ABSENCE of evidence
  // about where the synthesis happens, and DP-34 is a promise about where the text goes: unknown now
  // FAILS CLOSED. These four lines are the contract — `true` is the only attestation that counts —
  // and the test below adds the case that used to be pinned the other way round.
  assert.equal(voiceIsOnDevice({ name: 'x', lang: 'en-GB', localService: true }), true);
  assert.equal(voiceIsOnDevice({ name: 'x', lang: 'en-GB', localService: false }), false);
  assert.equal(voiceIsOnDevice({ name: 'x', lang: 'en-GB' }), false,
    'an absent localService is not an attestation; the app must not assert locality it cannot prove');
  assert.equal(voiceIsOnDevice(null), false, 'a missing voice is not on-device, it is absent');
  assert.equal(voiceIsOnDevice({ name: 'x', lang: 'en-GB', localService: 'true' }), false,
    'only the literal boolean true is an attestation; a string is not evidence');
  // And the choice follows the predicate: an unattested voice is never selected, so a device whose
  // voices all omit the property gets `null` (no request) rather than an off-device utterance.
  const unattested = [{ name: 'Daniel', lang: 'en-GB', voiceURI: 'en-GB+Daniel' }];
  assert.equal(pickVoice(unattested, 'en-GB'), null,
    'a voice that cannot attest locality is not offered, even though it is the only match');
  assert.equal(pickVoice(VOICES, 'en-GB').voiceURI, 'en-GB+Daniel',
    'with an attested on-device voice available, the attested one wins');

  // DP-34 (owner, 2026-12-18: "local voices only"): there is NO remote fallback any more. A learner
  // whose device offers only a network voice gets `null` and hears nothing, because the alternative
  // is sending the headword to a synthesis service behind a settings screen that says it does not.
  // The old assertion here pinned exactly that exfiltration path as intended behaviour; it is
  // replaced rather than deleted so the decision has a test that fails if the fallback returns.
  const onlyRemote = [{ name: 'Google UK English Male', lang: 'en-GB', voiceURI: 'Google+UK+Male', localService: false }];
  assert.equal(pickVoice(onlyRemote, 'en-GB'), null,
    'DP-34: a remote-only accent selects nothing instead of exfiltrating the word');
  assert.deepEqual(speechRequests({ word: 'parkour', accent: 'en-GB', voices: onlyRemote }), [],
    'DP-34: with no on-device voice there is no request to submit at all');
  assert.equal(pickVoice([], 'en-GB'), null);

  // And the request the view builds carries the chosen voice, so the preference reaches the utterance.
  const requests = speechRequests({ word: 'parkour', example: '', accent: 'en-GB', voices: remoteFirst });
  assert.equal(requests.length, 1);
  assert.equal(requests[0].voice.voiceURI, 'en-GB+Daniel', 'the spoken utterance uses the on-device voice');
});

test('readiness counts on-device and network voices separately, because the advice differs', () => {
  const mixed = [
    { name: 'Google UK English Female', lang: 'en-GB', localService: false },
    { name: 'Daniel', lang: 'en-GB', localService: true },
    { name: 'Samantha', lang: 'en-US' },
    { name: 'Lexi', lang: 'vi-VN', localService: true },
  ];
  const { env } = fakeEngine({ voices: mixed });
  const state = speechReadiness(env, 'en-GB');
  assert.equal(state.matched, 3, 'matching is by language base, so the en-US voice counts too');
  assert.equal(state.onDevice, 1, 'only Daniel attests `localService: true`; Samantha cannot, so it is not claimed');
  assert.equal(state.remote, 2, 'the Google voice is network-backed and Samantha never said otherwise — both are unavailable to DP-34');
  const remoteOnly = speechReadiness(fakeEngine({ voices: [mixed[0]] }).env, 'en-GB');
  assert.equal(remoteOnly.state, 'missing',
    'DP-34: a remote-only accent is `missing`, not `ready` — the button must not claim it works');
  assert.equal(remoteOnly.onDevice, 0);
  assert.equal(remoteOnly.remote, 1, 'and the panel must be able to say why');
  // An empty list is still `unknown` (the list has not arrived) rather than `missing` (it arrived
  // and has nothing usable): the two say different things to the learner and are handled apart.
  assert.equal(speechReadiness(fakeEngine({ voices: [] }).env, 'en-GB').state, 'unknown');
});

test('voices: the exact accent wins, then any voice of the same language, then nothing', () => {
  assert.equal(pickVoice(VOICES, 'en-GB').voiceURI, 'en-GB+Daniel', 'the first exact match is stable');
  assert.equal(pickVoice(VOICES, 'en-AU').voiceURI, 'en-AU+Karen');
  assert.equal(pickVoice([{ name: 'X', lang: 'en-US', voiceURI: 'en-US-X', localService: true }], 'en-GB').voiceURI, 'en-US-X',
    'same language beats nothing: an en-US voice still pronounces an English word');
  assert.equal(pickVoice([{ name: 'X', lang: 'EN-us', voiceURI: 'en-US-X', localService: true }], 'en-GB').voiceURI, 'en-US-X',
    'language tags are case-insensitive');
  assert.equal(pickVoice(VOICES, 'de-DE'), null, 'a German accent has no voice here');
  assert.equal(pickVoice(null, 'en-GB'), null);
  assert.equal(pickVoice(undefined, 'en-GB'), null);
});

test('requests: the word first, then the example; nothing empty, nothing endless', () => {
  const requests = speechRequests({ word: 'reluctant', example: 'She was reluctant to go.', accent: 'en-GB', voices: VOICES });
  assert.deepEqual(requests.map(r => r.text), ['reluctant', 'She was reluctant to go.']);
  assert.equal(requests[0].lang, 'en-GB');
  assert.equal(requests[0].rate, SPEECH_RATE);
  assert.equal(requests[0].rate < 1, true, 'the default is slower than the engine default on purpose');
  assert.equal(requests[0].voiceURI, 'en-GB+Daniel');

  assert.deepEqual(speechRequests({ word: '   ', voices: VOICES }), [], 'whitespace is not a word');
  assert.deepEqual(speechRequests({ voices: VOICES }), []);
  assert.deepEqual(speechRequests({ word: 'x'.repeat(SPEECH_MAX_CHARS + 1), voices: VOICES }), [],
    'an oversized request is refused rather than truncated: half a word spoken is a wrong word');
  assert.equal(speechRequests({ word: 'x'.repeat(SPEECH_MAX_CHARS), voices: VOICES }).length, 1);
  // DP-34: an empty voice list yields NO request. The previous assertion here expected a request
  // with `voice: null`, i.e. one that `ui/speech.js` could only fulfil by letting the engine
  // resolve `lang` itself — which on Chrome is the network voice this decision removes.
  assert.deepEqual(speechRequests({ word: 'abandon', voices: [] }), [],
    'no confirmed on-device voice means nothing is submitted');
});

test('language guard: only Latin-without-Vietnamese-diacritics text may be spoken', () => {
  // The graded prompt is sometimes Vietnamese (recall, spelling) and sometimes English
  // (flashcard, recognition); the app must never ask an en-* voice to read the first one.
  assert.equal(speaksEnglish('river'), true);
  assert.equal(speaksEnglish('The river is wide.'), true);
  assert.equal(speaksEnglish('dòng sông'), false);
  assert.equal(speaksEnglish('quả táo'), false);
  assert.equal(speaksEnglish('Đắk Lắk'), false, 'đ and ă are Vietnamese-only letters');
  assert.equal(speaksEnglish(''), false, 'nothing to say is not English');
  assert.equal(speaksEnglish('   '), false);
  // The filter also protects a caller that builds requests directly.
  assert.deepEqual(speechRequests({ word: 'dòng sông', voices: VOICES }), [],
    'a Vietnamese word never reaches the engine even if a view draws a button for it');
  assert.equal(speechRequests({ word: 'river', example: 'dòng sông', voices: VOICES }).length, 1,
    'the English half of a bilingual pair is still spoken');
});

// ------------------------------------------------------------------ the engine boundary

test('controller: a learner who never turned pronunciation on triggers no engine call at all', () => {
  const { env, calls, spoken } = fakeEngine();
  const toasts = [];
  const speech = createSpeechController({ env, getPrefs: () => ({ ...DEFAULT_PREFS, speech: false }),
    toast: (message, type) => toasts.push([message, type]) });
  assert.equal(speech.speak({ word: 'abandon' }), false);
  assert.ok(!calls.includes('speak') && !calls.includes('cancel'),
    'a disabled feature must not touch the engine queue, not even to clear it');
  assert.deepEqual(calls, ['listen'], 'the only engine contact is the voice-list subscription made at creation');
  assert.deepEqual(spoken, []);
  assert.deepEqual(toasts, []);
});

test('controller: speech carries the accent, the rate and the chosen voice', () => {
  const { env, calls, spoken } = fakeEngine();
  const speech = createSpeechController({ env, getPrefs: () => ({ speech: true, speechAccent: 'en-AU' }) });
  assert.equal(speech.speak({ word: 'reluctant', example: 'She was reluctant to go.' }), true);
  assert.deepEqual(calls, ['listen', 'cancel', 'speak', 'speak'], 'the queue is cleared before a new request');
  assert.deepEqual(spoken.map(u => u.text), ['reluctant', 'She was reluctant to go.']);
  assert.equal(spoken[0].lang, 'en-AU');
  assert.equal(spoken[0].voice.voiceURI, 'en-AU+Karen');
  assert.equal(spoken[0].rate, SPEECH_RATE);
});

test('controller: an unavailable or English-less engine says so instead of going quiet', () => {
  const toasts = [];
  const missing = createSpeechController({ env: {}, getPrefs: () => ({ speech: true }),
    toast: (message, type) => toasts.push([message, type]), language: () => 'en' });
  assert.equal(missing.speak({ word: 'x' }), false);
  assert.deepEqual(toasts, [['This device cannot read pronunciation aloud.', 'error']]);

  const noEnglish = fakeEngine({ voices: [{ name: 'Lexi', lang: 'vi-VN' }] });
  const toasts2 = [];
  const controller = createSpeechController({ env: noEnglish.env, getPrefs: () => ({ speech: true }),
    toast: (message, type) => toasts2.push([message, type]), language: () => 'en' });
  assert.equal(controller.speak({ word: 'x' }), false);
  assert.equal(toasts2.length, 1);
  assert.match(toasts2[0][0], /No English voice was found/, 'the message names the fix, not just the failure');
  assert.deepEqual(noEnglish.spoken, []);
});

test('controller: an engine that throws during speak is reported, not propagated', () => {
  const { env, calls } = fakeEngine({ throwOnSpeak: true });
  const toasts = [];
  const speech = createSpeechController({ env, getPrefs: () => ({ speech: true }),
    toast: (message, type) => toasts.push([message, type]), language: () => 'en' });
  assert.equal(speech.speak({ word: 'abandon' }), false, 'a click must never break the card');
  assert.equal(toasts[0][1], 'error');
  assert.ok(calls.includes('speak'), 'the attempt was made, and refused by the engine');
});

test('controller: bind hands every speaker button its own text', () => {
  const { env, spoken } = fakeEngine();
  const speech = createSpeechController({ env, getPrefs: () => ({ speech: true, speechAccent: 'en-US' }) });
  const handlers = [];
  const buttons = [
    { dataset: { speakText: 'abandon', speakExample: '' }, addEventListener: (type, fn) => handlers.push([type, fn]) },
    { dataset: { speakText: 'benefit', speakExample: 'A benefit of the doubt.' }, addEventListener: (type, fn) => handlers.push([type, fn]) }
  ];
  const bound = speech.bind({ querySelectorAll: selector => (selector === '[data-speak]' ? buttons : []) },
    button => ({ word: button.dataset.speakText, example: button.dataset.speakExample || '' }));
  assert.equal(bound, 2);
  handlers[0][1]();
  handlers[1][1]();
  assert.deepEqual(spoken.map(u => u.text), ['abandon', 'benefit', 'A benefit of the doubt.']);
  assert.equal(speech.bind(null), 0, 'a missing container binds nothing instead of throwing');
});

// ------------------------------------------------------------------ storage boundary

test('storage: a wrong-typed speech preference falls back and an unknown accent is refused', () => {
  const prefs = sanitizePrefs({ speech: 'yes', speechAccent: 'nightly' });
  assert.equal(prefs.speech, DEFAULT_PREFS.speech, 'the feature stays opt-in; a truthy string is not consent');
  assert.equal(prefs.speechAccent, DEFAULT_SPEECH_ACCENT);
  assert.equal(sanitizePrefs({ speech: true, speechAccent: 'en-AU' }).speechAccent, 'en-AU');
  assert.equal(loadPrefs({ getItem: () => null }).speech, false, 'a stored profile from before this version reads as off');
});

// PR #120, T34: `speak()` returns true the moment the engine accepts the request. A refusal
// arrives later, on the utterance's `error` event, and is not an exception anybody throws —
// so without a listener the click looked successful and the learner heard nothing, with no
// message explaining why. The listener has to be attached to the utterance itself, because
// that is the only object that knows.
test('an engine that refuses after speak() returned true is still reported (T34)', () => {
  const utterances = [];
  class Utterance {
    constructor(text) {
      this.text = text; this.lang = null; this.rate = 1; this.voice = null;
      this.handlers = Object.create(null);
      utterances.push(this);
    }
    addEventListener(type, handler) { this.handlers[type] = handler; }
  }
  const env = {
    SpeechSynthesisUtterance: Utterance,
    speechSynthesis: {
      speak() {}, cancel() {},
      getVoices() { return VOICES; },
      addEventListener() {}
    }
  };
  const toasts = [];
  const speech = createSpeechController({ env, getPrefs: () => ({ speech: true, speechAccent: 'en-GB' }),
    toast: (message, type) => toasts.push([message, type]), language: () => 'en' });
  assert.equal(speech.speak({ word: 'abandon' }), true,
    'the click is accepted: the refusal has not happened yet');
  assert.equal(toasts.length, 0, 'nothing is reported before the engine answers');
  assert.equal(typeof utterances[0].handlers.error, 'function',
    'the utterance itself is listened to, which is the only place the failure appears');
  utterances[0].handlers.error();
  assert.equal(toasts.length, 1, 'the async refusal reaches the learner');
  assert.equal(toasts[0][1], 'error', 'it is reported as an error, not as success');
});

// PR #120, T26: the learn view binds the panel again after the answer, and the card's own
// button was already bound during the render. Without a per-button guard one click ran two
// cancel-and-speak sequences — the second cancel cut the first utterance off mid-word.
test('controller: binding the same scope twice adds no second handler (T26)', () => {
  const { env, spoken } = fakeEngine();
  const speech = createSpeechController({ env, getPrefs: () => ({ speech: true, speechAccent: 'en-US' }) });
  const handlers = [];
  const button = { dataset: { speakText: 'abandon', speakExample: '' },
    addEventListener: (type, fn) => handlers.push([type, fn]) };
  const scope = { querySelectorAll: selector => (selector === '[data-speak]' ? [button] : []) };
  const resolve = b => ({ word: b.dataset.speakText, example: b.dataset.speakExample || '' });
  assert.equal(speech.bind(scope, resolve), 1, 'the first pass binds the button');
  assert.equal(speech.bind(scope, resolve), 0, 'the second pass binds nothing new');
  assert.equal(handlers.length, 1, 'exactly one handler is attached');
  handlers[0][1]();
  assert.equal(spoken.length, 1, 'one click speaks once, not twice');
});
