// Pronunciation requests (v1.1.0 E-feature: "hear the word").
//
// WHY A DOMAIN MODULE FOR A BROWSER API. Everything that decides — is speech available,
// which voice matches the chosen accent, what text and language an utterance should carry,
// and what the learner should be told when it cannot happen — is a pure function over an
// environment object here. `ui/speech.js` is the only place that touches
// `window.speechSynthesis`, so the decision table is testable without a browser and the
// browser-side fake stays small.
//
// WHAT THIS MODULE DOES NOT DO. It never synthesises audio by itself, never fetches a
// recording (the app is offline-first: there is no network call in this file and none may
// be added), and never queues more than the current request — a learner who taps "Nghe"
// four times wants the last one, not a four-word chorus.
//
// THE VOICE-LIST TIMING TRAP. Chromium (and Safari) return an EMPTY `getVoices()` array at
// first call and populate it asynchronously, firing `voiceschanged`. Treating an empty list
// as "no English voice available" would disable pronunciation on every real browser on the
// first render. So `speechReadiness` distinguishes `unknown` (the list has not arrived yet)
// from `missing` (a non-empty list that contains no *on-device* voice for the language —
// say so, because a silent button is worse than an absent one).
//
// LOCAL VOICES ONLY (owner decision DP-34, 2026-12-18: "retain pronunciation; local voices
// only, default off"). The button may only ever be driven by a voice the browser reports as
// on-device. Two consequences that used to be trade-offs and are now refusals:
//   * `pickVoice` no longer falls back to a matching voice just because no local one exists.
//     A device whose only English voice is network-backed gets `missing`, not a silent
//     text-exfiltration path behind a settings screen that promises the opposite.
//   * `unknown` (the list has not arrived) no longer speaks. With an empty list there is no
//     evidence that any voice is on-device, so "the engine picks a default for the language
//     tag" is exactly the remote-default path this decision closes. The button waits for
//     `voiceschanged` instead.
// The one thing this cannot prove is an engine that omits `localService` entirely; see
// `voiceIsOnDevice` for why an absent flag is treated as NOT on-device.

export const SPEECH_ACCENTS = Object.freeze(['en-GB', 'en-US', 'en-AU']);
export const DEFAULT_SPEECH_ACCENT = 'en-GB';
// Display names for the accent picker. They are names of accents, not UI copy, so they are
// identical in both interface languages and never need translation.
export const SPEECH_ACCENT_LABELS = Object.freeze({
  'en-GB': 'British (en-GB)',
  'en-US': 'American (en-US)',
  'en-AU': 'Australian (en-AU)'
});
// Slightly slower than the engine default (1). A learner hearing a word for the first time
// needs the syllable boundary, and the engines' own rate 1 is tuned for fluent listening.
export const SPEECH_RATE = 0.85;
// A request longer than this is not a word or a phrase, it is a paragraph the learner never
// asked to hear; refuse it rather than talking for a minute.
export const SPEECH_MAX_CHARS = 240;

/**
 * Is this text something an English voice should be asked to read?
 *
 * Vietnamese is written in the Latin alphabet, so "no non-ASCII letters" is not a test that
 * separates the two — and the graded card shows BOTH: the prompt of a recall or spelling
 * question is the Vietnamese meaning, while the prompt of a flashcard is the English headword.
 * Reading "cái bàn" with an `en-GB` voice is not a slower accent, it is nonsense, so the
 * Vietnamese tone and vowel letters decide. English loanwords that keep their diacritics
 * (`café`, `résumé`) are refused too — the safe direction, because the promise of the button
 * is "hear the English", and a silently-wrong pronunciation is worse than no button.
 */
const VIETNAMESE_ONLY = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]/i;

export function speaksEnglish(text) {
  const value = String(text || '');
  return Boolean(value.trim()) && !VIETNAMESE_ONLY.test(value);
}

export function isSpeechAccent(value) {
  return SPEECH_ACCENTS.includes(value);
}

/** The accent a stored preference means, or the default when it names something else. */
export function resolveSpeechAccent(value) {
  return isSpeechAccent(value) ? value : DEFAULT_SPEECH_ACCENT;
}

/** The language base of a BCP-47 accent tag: 'en-GB' -> 'en'. */
export function accentBase(accent) {
  return String(accent || '').split('-')[0].toLowerCase();
}

/**
 * Can this engine speak at all, and does it have an ON-DEVICE voice for the accent?
 * `state` is `ready` | `unknown` | `missing` | `unavailable`.
 *
 * `ready` now means "at least one on-device voice matches" — DP-34 makes a network-backed
 * voice a non-answer, so `matched` (which still counts remote voices) is reported for the
 * settings disclosure and never used to decide that the button works.
 * `unknown` means the list has not arrived; it may not speak (see the module header).
 */
export function speechReadiness(env, accent = DEFAULT_SPEECH_ACCENT) {
  const synthesis = env?.speechSynthesis;
  if (!synthesis || typeof synthesis.speak !== 'function' || typeof env?.SpeechSynthesisUtterance !== 'function') {
    return { state: 'unavailable', voices: 0, matched: 0, onDevice: 0, remote: 0 };
  }
  let voices = [];
  try {
    voices = Array.isArray(synthesis.getVoices ? synthesis.getVoices() : []) ? synthesis.getVoices() : [];
  } catch {
    // A privacy mode or a blocked engine: report unknown rather than throwing in a render.
    return { state: 'unknown', voices: 0, matched: 0, onDevice: 0, remote: 0 };
  }
  if (!voices.length) return { state: 'unknown', voices: 0, matched: 0, onDevice: 0, remote: 0 };
  const base = accentBase(accent);
  const matched = voices.filter(voice => String(voice?.lang || '').toLowerCase().startsWith(base));
  // Counted separately from `matched`, because the settings panel has to be able to tell the learner the
  // difference between "four voices for this accent" and "the only voice for this accent leaves the device".
  const onDevice = matched.filter(voiceIsOnDevice).length;
  return {
    state: onDevice ? 'ready' : 'missing',
    voices: voices.length,
    matched: matched.length,
    onDevice,
    remote: matched.length - onDevice,
  };
}

/**
 * Whether a voice can be counted on to synthesise without the text leaving the device.
 *
 * The promise this backs is DP-34's — "local voices only" — so the test is an attestation, not the
 * absence of a denial: `localService` must be the literal `true`. It is `false` exactly for the voices a
 * browser backs with a network service (Chrome's "Google …" voices, which is why they are missing
 * offline), and it is `undefined` on an engine that does not implement the property at all.
 *
 * An absent flag used to be read as "on-device", which meant the app asserted a locality it had no
 * evidence for and could ship a headword to a synthesis service behind a settings screen that says it
 * does not. Unknown now FAILS CLOSED: a voice that cannot attest that it stays on the device is not
 * offered. The cost is real and visible — an engine that never reports the property shows "no on-device
 * voice for this accent" instead of speaking — and it is the only reading that keeps the promise, because
 * "probably local" is not locality.
 */
export function voiceIsOnDevice(voice) {
  return Boolean(voice) && voice.localService === true;
}

/**
 * The ON-DEVICE voice to use for an accent: exact tag first (`en-GB`), then any on-device
 * voice of the same language, then `null`.
 *
 * `null` is a real answer and the caller must honour it (DP-34): it means "no confirmed
 * on-device voice for this accent", and `ui/speech.js` refuses to speak rather than
 * leaving `utterance.voice` unset. Leaving it unset is not a neutral choice — the engine
 * then resolves `lang` itself and picks its own default, which on Chrome is a network
 * voice. Refusing is the only option that keeps the promise the settings screen makes.
 */
export function pickVoice(voices, accent = DEFAULT_SPEECH_ACCENT) {
  const list = Array.isArray(voices) ? voices : [];
  const wanted = String(accent || '').toLowerCase();
  const base = accentBase(accent);
  const matches = [
    voice => String(voice?.lang || '').toLowerCase() === wanted,
    voice => String(voice?.lang || '').toLowerCase().startsWith(`${base}-`) || String(voice?.lang || '').toLowerCase() === base,
  ];
  // The voice list is engine-ordered and Chrome puts the network-backed Google voices at the
  // top, so the filter is `voiceIsOnDevice` and nothing else. Before DP-34 there was a second
  // loop here that accepted any matching voice when no local one existed; that loop is gone,
  // and with it the case where enabling the switch silently sent the headword to a synthesis
  // service while the settings copy said the opposite.
  for (const test of matches) {
    const local = list.find(voice => voiceIsOnDevice(voice) && test(voice));
    if (local) return local;
  }
  return null;
}

/**
 * What to say, in order: the headword, then one example sentence if there is one.
 * Text is trimmed and length-capped; an empty or oversized request yields no utterances
 * rather than a truncated word, because a half-spoken word teaches the wrong sound.
 */
export function speechRequests({ word = '', example = '', accent = DEFAULT_SPEECH_ACCENT, rate = SPEECH_RATE,
  voices = [] } = {}) {
  const chosen = pickVoice(voices, accent);
  // DP-34: no confirmed on-device voice means no request at all. Returning a request with a
  // null voice would hand the decision back to `ui/speech.js`, and the only thing that file
  // could then do is speak it — which is the remote-default path this module exists to stop.
  if (!chosen) return [];
  const items = [String(word || '').trim(), String(example || '').trim()].filter(Boolean)
    // Whatever a view draws, the engine is only ever asked to speak English.
    .filter(speaksEnglish);
  const requests = [];
  for (const text of items) {
    if (!text || text.length > SPEECH_MAX_CHARS) continue;
    requests.push({ text, lang: accent, rate, voice: chosen, voiceURI: chosen?.voiceURI || null });
  }
  return requests;
}

/**
 * The one message a learner needs when the engine cannot speak the accent they picked.
 * Returns null when speaking is plausible (ready or unknown) so callers stay silent.
 */
export function speechUnavailabilityMessage(readiness, labels) {
  if (!readiness || readiness.state !== 'missing') return null;
  return labels?.missing ?? null;
}
