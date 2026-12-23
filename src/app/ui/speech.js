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
// turn change cancels as well. The cancel itself now lives at the card-transition boundary
// in `app/session-flow.js`, because the view wrappers were only four of the paths that
// change a card (keyboard Enter/Space, sprint auto-advance and "return to skipped" all
// bypassed them).
//
// LOCAL VOICES ONLY (DP-34). Two refusals live here rather than in the domain module,
// because both are about the engine rather than about the text:
//   * an `unknown` voice list never speaks — the list may still arrive with only remote
//     voices, and speaking anyway would let the engine pick its own default;
//   * an utterance is only submitted when it carries a confirmed on-device voice, so
//     `utterance.voice` is never left for the engine to resolve from `lang` alone.
// Failures that arrive *after* submission (the Web Speech API reports them on the
// utterance's `error` event, not as a thrown exception) are surfaced too: a swallowed
// `not-allowed` looks exactly like success to the learner.

import { speechReadiness, speechRequests, resolveSpeechAccent } from '../domain/pronunciation.js';
import { translateUiText } from '../i18n/english-ui.js';

export function createSpeechController({ env = globalThis, getPrefs = () => ({}), toast = () => {}, language = () => 'vi' } = {}) {
  let cachedVoices = [];
  let listening = false;
  const boundButtons = new WeakSet();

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
  // engine without the event still works, it just keeps an empty list, which under DP-34
  // means `unknown` — the button waits instead of guessing at a remote default.
  // One listener, so Settings can redraw the readiness sentence the moment the list lands
  // instead of leaving the learner on "voices are loading" until they touch something else.
  // The listener is a single slot, replaced by each render of the view that cares: a set of
  // per-render callbacks would outlive the DOM nodes they close over.
  let voiceListListener = null;
  const synthesisForEvents = env?.speechSynthesis;
  if (!listening && synthesisForEvents && typeof synthesisForEvents.addEventListener === 'function') {
    listening = true;
    try {
      synthesisForEvents.addEventListener('voiceschanged', () => {
        refreshVoices();
        try { voiceListListener?.(); } catch { /* a redraw that failed must not break the engine */ }
      });
    } catch { listening = false; }
  }
  refreshVoices();

  /** Subscribe to the voice list arriving. Returns an unsubscribe function. */
  function onVoiceListChange(listener) {
    voiceListListener = listener;
    return () => { if (voiceListListener === listener) voiceListListener = null; };
  }

  function readiness() {
    return speechReadiness(env, resolveSpeechAccent(getPrefs()?.speechAccent));
  }

  function say(message, type = 'error') {
    toast(translateUiText(message, language()), type);
  }

  /**
   * Speak a headword and, when asked, its example. `payload.example` is the English
   * sentence only — the Vietnamese gloss is never read out, because the point of the button
   * is the English sound.
   */
  function speak(payload = {}) {
    const prefs = getPrefs() || {};
    if (prefs.speech !== true) return false;
    // The list may have arrived since the last render; `readiness()` reads it from the
    // engine, and `speechRequests` reads it from here, so refresh before either.
    refreshVoices();
    const state = readiness();
    if (state.state === 'unavailable') {
      say('Máy này không hỗ trợ đọc phát âm.');
      return false;
    }
    if (state.state === 'unknown') {
      // Not an error: the list is on its way. Saying so beats a button that silently does
      // nothing, and it is the honest answer under "local voices only".
      say('Danh sách giọng đọc đang được nạp. Thử lại sau giây lát.');
      return false;
    }
    if (state.state === 'missing') {
      say(state.remote > 0 && !state.onDevice
        ? 'Giọng duy nhất khớp accent này là giọng trực tuyến của trình duyệt nên ứng dụng không dùng. Cài một giọng tiếng Anh trong cài đặt hệ điều hành để nghe phát âm.'
        : 'Không tìm thấy giọng tiếng Anh nào trên máy. Hãy thêm giọng en trong cài đặt hệ điều hành, hoặc chọn giọng khác ở trên.');
      return false;
    }
    const requests = speechRequests({
      word: payload.word, example: payload.example,
      accent: resolveSpeechAccent(prefs.speechAccent), voices: cachedVoices,
      // The listening screen offers a speed control; every other caller keeps the domain
      // default by not sending a rate at all.
      ...(Number.isFinite(payload.rate) && payload.rate > 0 ? { rate: payload.rate } : {})
    });
    // Empty means one of two refusals already decided by the domain module: the text is not
    // English, or there is no confirmed on-device voice. Neither is worth a second message.
    if (!requests.length) return false;
    const synthesis = env.speechSynthesis;
    try {
      synthesis.cancel();
      for (const request of requests) {
        // DP-34: never submit without a voice. Leaving `voice` unset lets the engine resolve
        // `lang` itself, and its default is a network voice on Chrome.
        if (!request.voice) return false;
        const utterance = new env.SpeechSynthesisUtterance(request.text);
        utterance.lang = request.lang;
        utterance.rate = request.rate;
        utterance.voice = request.voice;
        attachErrorReport(utterance);
        synthesis.speak(utterance);
      }
      return true;
    } catch {
      // A blocked engine (autoplay policy, private mode) must not break the card.
      say('Không thể đọc phát âm ngay bây giờ.');
      return false;
    }
  }

  /**
   * The Web Speech API reports synthesis failures on the utterance, not by throwing, so a
   * `try/catch` around `speak()` cannot see them. `canceled` and `interrupted` are the
   * consequences of our own `cancel()` and of queue replacement — reporting those would
   * toast an error every time the learner taps the button twice.
   */
  function attachErrorReport(utterance) {
    const report = event => {
      const reason = event?.error;
      if (reason === 'canceled' || reason === 'interrupted' || reason === 'done') return;
      say('Không thể đọc phát âm ngay bây giờ.');
    };
    if (typeof utterance.addEventListener === 'function') utterance.addEventListener('error', report);
    else utterance.onerror = report;
  }

  /**
   * Bind `[data-speak]` controls in a rendered container. Idempotent per button: a feedback
   * panel is written into a container that is bound again moments later, and two handlers on
   * one button run two cancel-and-speak sequences for a single tap.
   */
  function bind(container, resolve = () => null) {
    if (!container || typeof container.querySelectorAll !== 'function') return 0;
    const buttons = container.querySelectorAll('[data-speak]');
    let bound = 0;
    for (const button of buttons) {
      if (boundButtons.has(button)) continue;
      const handler = () => {
        const payload = resolve(button);
        if (payload) speak(payload);
      };
      if (typeof button.addEventListener === 'function') {
        button.addEventListener('click', handler);
        boundButtons.add(button);
        bound += 1;
      }
    }
    return bound;
  }

  function cancel() {
    try { env?.speechSynthesis?.cancel?.(); } catch { /* an engine that refuses to cancel still refused to speak */ }
  }

  return { speak, bind, cancel, readiness, onVoiceListChange };
}
