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
// first render. So `speechReadiness` distinguishes `unknown` (no list yet — still speak, the
// engine picks a default voice for the language tag) from `missing` (a non-empty list that
// contains no voice for the language — say so, because a silent button is worse than an
// absent one).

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
 * Can this engine speak at all, and does it have a voice for the accent?
 * `state` is `ready` | `unknown` | `unavailable`, and only `unavailable` may hide the
 * control; `unknown` still speaks (see the voice-list timing note above).
 */
export function speechReadiness(env, accent = DEFAULT_SPEECH_ACCENT) {
  const synthesis = env?.speechSynthesis;
  if (!synthesis || typeof synthesis.speak !== 'function' || typeof env?.SpeechSynthesisUtterance !== 'function') {
    return { state: 'unavailable', voices: 0, matched: 0 };
  }
  let voices = [];
  try {
    voices = Array.isArray(synthesis.getVoices ? synthesis.getVoices() : []) ? synthesis.getVoices() : [];
  } catch {
    // A privacy mode or a blocked engine: report unknown rather than throwing in a render.
    return { state: 'unknown', voices: 0, matched: 0 };
  }
  if (!voices.length) return { state: 'unknown', voices: 0, matched: 0 };
  const base = accentBase(accent);
  const matched = voices.filter(voice => String(voice?.lang || '').toLowerCase().startsWith(base));
  // Counted separately from `matched`, because the settings panel has to be able to tell the learner the
  // difference between "four voices for this accent" and "the only voice for this accent leaves the device".
  const remote = matched.filter(voice => !voiceIsOnDevice(voice)).length;
  return {
    state: matched.length ? 'ready' : 'missing',
    voices: voices.length,
    matched: matched.length,
    onDevice: matched.length - remote,
    remote,
  };
}

/**
 * Whether a voice can be counted on to synthesise without the text leaving the device.
 *
 * `SpeechSynthesisVoice.localService` is `false` exactly for the voices a browser backs with a network
 * service — Chrome's "Google …" voices, which is why they are missing offline. Engines that do not
 * implement the property report `undefined`, and those voices ARE on-device, so an absent flag must not
 * silence a learner's pronunciation: only an explicit `false` counts as remote.
 */
export function voiceIsOnDevice(voice) {
  return Boolean(voice) && voice.localService !== false;
}

/**
 * The voice to use for an accent. Exact tag first (`en-GB`), then any voice of the same
 * language, then nothing — and "nothing" is a valid answer, because the engine will still
 * pick its own default when an utterance carries a language tag.
 */
export function pickVoice(voices, accent = DEFAULT_SPEECH_ACCENT) {
  const list = Array.isArray(voices) ? voices : [];
  const wanted = String(accent || '').toLowerCase();
  const base = accentBase(accent);
  const matches = [
    voice => String(voice?.lang || '').toLowerCase() === wanted,
    voice => String(voice?.lang || '').toLowerCase().startsWith(`${base}-`) || String(voice?.lang || '').toLowerCase() === base,
  ];
  // On-device first. The settings screen promises "the app never downloads audio — it uses the voices
  // already on your device", and the voice list is engine-ordered, which in Chrome puts the network-backed
  // Google voices at the top: selecting one of those sends the headword and the example sentence to a
  // synthesis service, so a pronunciation button quietly became a text-exfiltration path. An exact-match
  // local voice therefore beats an exact-match remote one.
  //
  // The fallback to a remote voice is deliberate and is the whole reason this is a preference rather than a
  // filter. A device whose only English voice is network-backed (Chrome with no local voices installed)
  // would otherwise stop speaking, and a learner who cannot hear a word gets no pronunciation at all —
  // worse than the disclosure the settings panel now makes for that case. Refusing to select is also not a
  // privacy boundary the app controls: leaving `utterance.voice` unset lets the engine resolve `lang`
  // itself, and that default can be the same remote voice.
  for (const test of matches) {
    const local = list.find(voice => voiceIsOnDevice(voice) && test(voice));
    if (local) return local;
  }
  for (const test of matches) {
    const any = list.find(test);
    if (any) return any;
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
