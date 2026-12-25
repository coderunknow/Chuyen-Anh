// Listening screen (v1.1.0 flow 8, prototype W).
//
// The prototype comparison for this flow chose W because the transcript sits behind a toggle:
// showing the transcript before listening gives the answer away. That is the behaviour this
// screen keeps — the English phrase and its Vietnamese meaning are revealed only when the
// learner asks for them, after they have tried to write what they heard.
//
// What this screen must never do is claim audio it does not have. There are no audio files in
// the artifact (`data/audio/` does not exist); playback is the device's own speech synthesis,
// and it only works when the learner has turned pronunciation on and the machine has an
// on-device English voice. Every one of those three conditions is checked before the screen
// says anything about playing, and a failure says so in the learner's language instead of
// offering a button that silently does nothing. That is the difference between "no audio is
// shipped" and "audio is unavailable" — the first is a fact about the artifact, the second is
// a state of this machine, and the screen reports both.
//
// Tests: tests/listening-view.test.mjs.

import { escapeHtml } from '../core/state-and-storage.js';
import { formatCount, translateUiText } from '../i18n/english-ui.js';
import { iconMarkup } from '../ui/icons.js';

// The speeds the screen offers, and what each means for `SpeechSynthesisUtterance.rate`.
// 1 is the engine's own fluent rate; the flow's prototype carried a speed control because a
// listening learner who missed a phrase needs it slower, not because any of these values is
// measured to be better.
export const LISTENING_RATES = Object.freeze([
  { value: '0.75', label: 'Chậm' },
  { value: '1', label: 'Bình thường' },
  { value: '1.25', label: 'Nhanh' }
]);

const RATES = new Set(LISTENING_RATES.map(option => option.value));

export function createListeningView({ live, data, actions }) {
  // The screen's own position in the bank and whether the transcript has been revealed for it.
  // Both live here rather than in main.js: they describe this screen and nothing else, and
  // neither survives leaving it — a learner who comes back starts at the top with the
  // transcript hidden, which is the state the flow is built around.
  let index = 0;
  let revealed = false;
  let rate = '1';

  const phrases = () => (Array.isArray(data.phrases) ? data.phrases : []);

  function availability() {
    // The order matters: an off preference is a decision the learner made, so it is reported
    // first and in its own words; only after it do we ask the machine whether it can speak.
    if (live.prefs?.speech !== true) return { state: 'opted-out' };
    const readiness = actions.speechReadiness ? actions.speechReadiness() : { state: 'unknown' };
    if (readiness && readiness.state !== 'ready') return { state: readiness.state };
    return { state: 'ready' };
  }

  function availabilityNotice(state) {
    const language = live.language;
    if (state === 'opted-out') {
      return translateUiText('Tính năng “Nghe phát âm” đang tắt nên chưa đọc được. Bật nó trong Cài đặt để dùng màn hình này.', language);
    }
    if (state === 'unavailable') {
      return translateUiText('Trình duyệt này không hỗ trợ đọc phát âm nên chưa nghe được.', language);
    }
    if (state === 'unknown') {
      return translateUiText('Danh sách giọng đọc đang được nạp. Thử lại sau giây lát.', language);
    }
    if (state === 'missing') {
      return translateUiText('Không tìm thấy giọng tiếng Anh trên máy nên chưa nghe được. Cài một giọng tiếng Anh trong cài đặt hệ điều hành rồi thử lại.', language);
    }
    return '';
  }

  function renderListening(container) {
    actions.recordTelemetry?.('listening-open', 'luyen-nghe', {});
    const bank = phrases();
    const back = `<button type="button" class="btn small" data-back="phrases">${iconMarkup('layers', 'icon')} ${translateUiText('Quay lại Cụm từ', live.language)}</button>`;

    // No phrase bank means no screen: an honest empty state, not a player pointed at nothing.
    if (!bank.length) {
      container.innerHTML = `<div class="page-header"><div>${back}<h1>${translateUiText('Luyện nghe', live.language)}</h1><p>${translateUiText('Kho cụm từ trống nên chưa có gì để nghe.', live.language)}</p></div></div>`;
      container.querySelector('[data-back]')?.addEventListener('click', () => actions.backToPhrases());
      return;
    }

    index = ((index % bank.length) + bank.length) % bank.length;
    const entry = bank[index];
    const ready = availability();
    const playable = ready.state === 'ready';

    const status = playable
      ? `<p class="listen-status" id="listen-status" role="status" aria-live="polite">${translateUiText('Sẵn sàng. Âm thanh đọc ra từ giọng của chính máy này, không phải tệp âm thanh trong ứng dụng.', live.language)}</p>`
      : `<p class="listen-status listen-status--blocked" id="listen-status" role="status" aria-live="polite">${escapeHtml(availabilityNotice(ready.state))}</p>`;

    // The answer never reaches the DOM before the learner opens it. The phrase element exists in both
    // states (so the screen's layout and the reveal target are stable), but its text is only the
    // phrase after reveal. Play still speaks `entry.phrase` from the data, not from the page.
    const phrase = revealed
      ? `<div class="listen-phrase" id="listen-phrase" lang="en">${escapeHtml(entry.phrase)}</div>`
      : `<div class="listen-phrase listen-phrase--hidden" id="listen-phrase">${translateUiText('Nghe rồi gõ lại. Cụm từ hiện sau khi bạn mở bản gốc.', live.language)}</div>`;
    // The transcript region is always present, so `aria-controls` names an element that exists; it is
    // hidden (and empty) until the learner opens it.
    const transcriptBody = revealed
      ? `
            <p class="listen-transcript-en">${escapeHtml(entry.phrase)}</p>
            <p class="listen-transcript-vi">${escapeHtml(entry.meaning || '')}</p>
            ${entry.usage ? `<p class="settings-copy">${escapeHtml(entry.usage)}</p>` : ''}
            <div class="listen-dictation-compare">
              <p class="settings-copy">${translateUiText('Bạn đã ghi:', live.language)}</p>
              <p class="listen-dictation-yours" id="listen-yours">${escapeHtml(container.querySelector('#listen-dictation')?.value || '')}</p>
            </div>`
      : '';
    const transcript = `<div class="listen-transcript" id="listen-transcript"${revealed ? '' : ' hidden'}>${transcriptBody}</div>${revealed ? '' : `<p class="settings-copy" id="listen-transcript-hidden">${translateUiText('Bản gốc đang ẩn. Nghe rồi gõ những gì bạn nghe được trước khi mở.', live.language)}</p>`}`;

    container.innerHTML = `<div class="page-header"><div>${back}
      <h1>${translateUiText('Luyện nghe', live.language)}</h1>
      <p>${translateUiText('Nghe một cụm, gõ lại những gì bạn nghe được, rồi mở bản gốc để đối chiếu.', live.language)} · ${formatCount(index + 1)}/${formatCount(bank.length)}</p>
    </div></div>
    <div class="player">
      ${phrase}
      <div class="listen-controls">
        <button type="button" class="btn primary" id="listen-play" ${playable ? '' : 'disabled aria-describedby="listen-status"'}>${iconMarkup('speaker', 'icon')} ${translateUiText('Phát', live.language)}</button>
        <label class="listen-rate" for="listen-rate">${translateUiText('Tốc độ', live.language)}
          <select class="select" id="listen-rate">${LISTENING_RATES.map(option => `<option value="${option.value}" ${rate === option.value ? 'selected' : ''}>${option.label}</option>`).join('')}</select>
        </label>
        <button type="button" class="btn" id="listen-reveal" aria-expanded="${revealed}" aria-controls="listen-transcript">${revealed ? translateUiText('Ẩn bản gốc', live.language) : translateUiText('Mở bản gốc', live.language)}</button>
      </div>
      ${status}
      <label class="listen-dictation-label" for="listen-dictation">${translateUiText('Gõ những gì bạn nghe được', live.language)}</label>
      <textarea class="listen-dictation" id="listen-dictation" rows="3" spellcheck="false" lang="en"></textarea>
      ${transcript}
      <div class="listen-nav">
        <button type="button" class="btn small" id="listen-prev" ${bank.length > 1 ? '' : 'disabled'}>${translateUiText('Cụm trước', live.language)}</button>
        <button type="button" class="btn small" id="listen-next" ${bank.length > 1 ? '' : 'disabled'}>${translateUiText('Cụm tiếp theo', live.language)}</button>
      </div>
    </div>`;

    container.querySelector('[data-back]')?.addEventListener('click', () => actions.backToPhrases());

    // Play is disabled rather than hidden when the machine cannot speak: the learner still
    // gets the rest of the screen (the phrase, the dictation box, the transcript), and the
    // status line says exactly why the one control is off. A disabled button with a reason is
    // honest; a button that pretends is not.
    const play = container.querySelector('#listen-play');
    play?.addEventListener('click', () => {
      if (!playable) return;
      const ok = actions.speak({ example: entry.phrase, rate: Number(rate) });
      const statusLine = container.querySelector('#listen-status');
      if (statusLine) {
        statusLine.textContent = ok
          ? translateUiText('Đang đọc.', live.language)
          : translateUiText('Chưa đọc được. Thử lại sau giây lát.', live.language);
      }
    });

    container.querySelector('#listen-rate')?.addEventListener('change', event => {
      rate = RATES.has(event.target.value) ? event.target.value : '1';
    });

    container.querySelector('#listen-reveal')?.addEventListener('click', () => {
      revealed = !revealed;
      const dictation = container.querySelector('#listen-dictation')?.value || '';
      renderListening(container);
      // The dictation the learner typed is part of what they came here to compare, so it
      // survives the redraw that the reveal causes; the box is refilled and re-focused.
      const box = container.querySelector('#listen-dictation');
      if (box) { box.value = dictation; box.focus({ preventScroll: true }); }
    });

    const step = delta => {
      index += delta;
      revealed = false;
      renderListening(container);
      container.querySelector('#listen-play')?.focus({ preventScroll: true });
    };
    container.querySelector('#listen-prev')?.addEventListener('click', () => step(-1));
    container.querySelector('#listen-next')?.addEventListener('click', () => step(1));
  }

  return { renderListening };
}
