// The speech engine boundary (v1.1.0: hear the word).
//
// This is the only module in the app that calls `speechSynthesis`. It owns the two things
// that cannot be unit-tested through the pure decision table in `domain/pronunciation.js`:
// the live voice list (which Chromium fills in asynchronously) and the imperative cancel →
// speak sequence. Everything else — whether to speak, what to say, and what to tell the
// learner when nothing can be said — is decided in the domain module and tested there.
//
// CANCEL BEFORE SPEAK. Tapping the button four times means the learner wants the word again,
// not four overlapping utterances; the engine's own queue would also outlive the card, so a
// turn change cancels as well.

import { speechReadiness, speechRequests, resolveSpeechAccent } from '../domain/pronunciation.js';
import { translateUiText } from '../i18n/english-ui.js';

export function createSpeechController({ env = globalThis, getPrefs = () => ({}), toast = () => {}, language = () => 'vi' } = {}) {
  let cachedVoices = [];
  let listening = false;

  function refreshVoices() {
    const synthesis = env?.speechSynthesis;
    if (!synthesis || typeof synthesis.getVoices !== 'function') return;
    try {
      const voices = synthesis.getVoices();
      if (Array.isArray(voices) && voices.length) cachedVoices = voices;
    } catch {
      cachedVoices = [];
    }
  }

  // `voiceschanged` is the documented signal that the list became non-empty; engines fire it
  // once at startup and again after a voice-pack change. Registering is best-effort: an
  // engine without the event still works, it just keeps an empty list and speaks with the
  // language tag alone (`state: 'unknown'`).
  const synthesisForEvents = env?.speechSynthesis;
  if (!listening && synthesisForEvents && typeof synthesisForEvents.addEventListener === 'function') {
    listening = true;
    try { synthesisForEvents.addEventListener('voiceschanged', refreshVoices); } catch { listening = false; }
  }
  refreshVoices();

  function readiness() {
    return speechReadiness(env, resolveSpeechAccent(getPrefs()?.speechAccent));
  }

  /**
   * Speak a headword and, when asked, its example. `payload.example` is the English
   * sentence only — the Vietnamese gloss is never read out, because the point of the button
   * is the English sound.
   */
  function speak(payload = {}) {
    const prefs = getPrefs() || {};
    if (prefs.speech !== true) return false;
    const state = readiness();
    if (state.state === 'unavailable') {
      toast(translateUiText('Máy này không hỗ trợ đọc phát âm.', language()), 'error');
      return false;
    }
    if (state.state === 'missing') {
      toast(translateUiText('Không tìm thấy giọng tiếng Anh nào trên máy. Hãy thêm giọng en trong cài đặt hệ điều hành, hoặc chọn giọng khác ở trên.', language()), 'error');
      return false;
    }
    const requests = speechRequests({
      word: payload.word, example: payload.example,
      accent: resolveSpeechAccent(prefs.speechAccent), voices: cachedVoices
    });
    if (!requests.length) return false;
    const synthesis = env.speechSynthesis;
    try {
      synthesis.cancel();
      for (const request of requests) {
        const utterance = new env.SpeechSynthesisUtterance(request.text);
        utterance.lang = request.lang;
        utterance.rate = request.rate;
        // Assigning a voice object is optional: without one the engine resolves `lang`
        // itself, which is the path Chromium takes before its voice list arrives.
        if (request.voice) utterance.voice = request.voice;
        synthesis.speak(utterance);
      }
      return true;
    } catch {
      // A blocked engine (autoplay policy, private mode) must not break the card.
      toast(translateUiText('Không thể đọc phát âm ngay bây giờ.', language()), 'error');
      return false;
    }
  }

  /** Bind `[data-speak]` controls in a rendered container. Idempotent per container. */
  function bind(container, resolve = () => null) {
    if (!container || typeof container.querySelectorAll !== 'function') return 0;
    const buttons = container.querySelectorAll('[data-speak]');
    let bound = 0;
    for (const button of buttons) {
      const handler = () => {
        const payload = resolve(button);
        if (payload) speak(payload);
      };
      if (typeof button.addEventListener === 'function') {
        button.addEventListener('click', handler);
        bound += 1;
      }
    }
    return bound;
  }

  function cancel() {
    try { env?.speechSynthesis?.cancel?.(); } catch { /* an engine that refuses to cancel still refused to speak */ }
  }

  return { speak, bind, cancel, readiness };
}
