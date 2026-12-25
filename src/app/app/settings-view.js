// Settings page: the learning options, study priority, flagged words, progress
// and device backups, the diagnostics log and the about panel. Rendering and DOM
// binding only. Every setting write, storage call and session start is owned by
// main.js and reaches this module through `actions`, so the settings contract
// (what each control stores and when it is saved) stays where it was.
import { APP_VERSION, LICENSE_COPYRIGHT, LICENSE_NAME, LICENSE_TEXT } from '../core/constants.js';
import { channelInfo, planChannelSwitch } from '../core/release-channels.js';
import { escapeHtml } from '../core/state-and-storage.js';
import { formatCount, translateUiText } from '../i18n/english-ui.js';
import { iconMarkup } from '../ui/icons.js';
import { TELEMETRY_CONTACT_URL, TELEMETRY_MAX_EVENTS, TELEMETRY_MAX_SEND_EVENTS, TELEMETRY_RETENTION_DAYS, buildTelemetryRequest, canSendTelemetry, telemetryReportFilename, telemetrySendMessage } from '../services/telemetry.js';
import { interfaceSwitchMarkup } from './shell-view.js';
import { SPEECH_ACCENTS, SPEECH_ACCENT_LABELS } from '../domain/pronunciation.js';

// The vocabulary never changes during a session, so its id -> row map is built
// once and reused. The flagged list used to resolve every flagged id with
// `deck.find(...)`: a linear scan of the deck per flagged word, and — worse —
// a word that is not in the study deck (an archived word) was dropped from the
// list entirely while the counter still counted it.
const vocabularyIndexCache = new WeakMap();
function vocabularyById(vocabulary) {
  if (!vocabulary || typeof vocabulary !== 'object') return new Map();
  let index = vocabularyIndexCache.get(vocabulary);
  if (!index) {
    index = new Map();
    for (const entry of vocabulary) index.set(entry.id, entry);
    vocabularyIndexCache.set(vocabulary, index);
  }
  return index;
}

// live: getters for state that main.js reassigns; always read through them.
// data: values fixed for the life of the app (the word deck, phrase bank and load info).
// format: markup helpers owned by main.js (meaning switch, passive gloss, study config, exam history).
// actions: every write and side effect, owned by main.js.
// The Settings switches for v1.1.0 E1, in display order, as [preference key, selector].
// The row list and the `switchRow` calls below must agree; `tests/study-signals.test.mjs`
// asserts that, and that every key here is in COMPONENT_PREF_KEYS — the list the write
// action validates against. Three hand-maintained copies of the same four names would be
// the kind of drift this repository pins rather than trusts.
const COMPONENT_SWITCH_ROWS = Object.freeze([
  ['panelSignals', '#signals-setting'],
  ['celebrations', '#celebrations-setting'],
  ['panelActivity', '#activity-setting'],
  ['panelWeakSpotlight', '#weak-spotlight-setting'],
  ['panelXp', '#xp-setting'],
  ['panelLevels', '#levels-setting'],
  ['panelBadges', '#badges-setting'],
  ['panelStreaks', '#streaks-setting'],
  ['speech', '#speech-setting']
]);

export function createSettingsView({ live, data, format, actions }) {
  // The accent list lives in the domain module; this is only the display name for it.
  const SPEECH_ACCENT_CHOICES = SPEECH_ACCENTS.map(value => [value, SPEECH_ACCENT_LABELS[value]]);
  // Read once per render, never at creation: `createSettingsView` must not touch `actions`
  // before a page is rendered, and the engine's voice list arrives asynchronously, so the
  // advice the learner reads has to be the advice that is true now.
  // Read once per render, never at creation: `createSettingsView` must not touch `actions`
  // before a page is rendered, and the engine's voice list arrives asynchronously, so the
  // advice the learner reads has to be the advice that is true now. The returned string is
  // Vietnamese and is translated by the caller — every branch, including the counted one,
  // which used to be interpolated raw and left an English Settings page with a Vietnamese
  // sentence in it (CodeRabbit + Codex, PR #120).
  //
  // The order follows the decision table in `domain/pronunciation.js` under DP-34: an
  // engine that cannot speak, a list that has not arrived, a list that arrived with no
  // usable voice (split into "only network voices" and "no English voice at all", because
  // the two need different fixes), and finally a working state that names how many
  // ON-DEVICE voices match — the number that decides whether the button speaks.
  function speechHint() {
    const readiness = actions.speechReadiness ? actions.speechReadiness() : { state: 'unknown' };
    if (readiness.state === 'unavailable') {
      return 'Máy hoặc trình duyệt này không cung cấp giọng đọc. Bật tùy chọn sẽ không có tác dụng cho tới khi bạn chọn một giọng trong hệ điều hành.';
    }
    if (readiness.state === 'unknown') return 'Các giọng đọc đang được nạp. Nếu không nghe thấy gì, hãy chọn giọng khác trong cài đặt hệ điều hành.';
    if (readiness.state === 'missing') {
      // The disclosure the promise needs: this accent can only be spoken by a voice the browser
      // backs with a network service, and DP-34 says the app will not use it.
      return readiness.remote > 0 && !readiness.onDevice
        ? 'Giọng duy nhất khớp accent này là giọng trực tuyến của trình duyệt nên ứng dụng không dùng. Cài một giọng tiếng Anh trong hệ điều hành để mọi nội dung ở lại trên máy.'
        : 'Không tìm thấy giọng tiếng Anh nào trên máy. Hãy thêm giọng en trong cài đặt hệ điều hành, hoặc chọn giọng khác ở trên.';
    }
    return `Có ${readiness.onDevice || 0} giọng trên máy khớp với accent bạn chọn.`;
  }
  // One row shape for every switch, so a new component toggle cannot drift away from
  // the accessible naming the existing switches use (label + description wired to the
  // input through aria-labelledby / aria-describedby).
  function switchRow(id, labelId, helpId, label, help, checked) {
    return `<div class="setting-row"><div><b id="${labelId}">${translateUiText(label, live.language)}</b><small id="${helpId}">${translateUiText(help, live.language)}</small></div><label class="switch"><input type="checkbox" id="${id}" aria-labelledby="${labelId}" aria-describedby="${helpId}" ${checked ? 'checked' : ''}><span aria-hidden="true"></span></label></div>`;
  }
  // The channel row is the only place a learner can see what the two channels actually are, so it
  // names a version per channel instead of an adjective. `href`s come from core/release-channels.js
  // and are relative by construction: this page must be able to describe the other build without
  // ever assuming a hostname or making a request.
  function channelRowMarkup(language, channel) {
    const info = channelInfo(typeof location === 'undefined' ? '' : location.pathname);
    const row = (label, entry) => {
      const version = `<code class=\"code\">${escapeHtml(entry.version)}</code>`;
      // One row per channel. The row for the channel this page is NOT is where the learner acts: the
      // control is a real anchor to the relative path `core/release-channels.js` derives, so switching
      // channels works with JavaScript disabled and with middle-click, and never needs a hostname.
      // The click handler below only refuses a navigation that would land on a browser error page.
      const switching = info.serving !== entry.id;
      const tail = !switching
        ? ` · ${translateUiText('đang chạy trên thiết bị này', language)}`
        : ` · <a class=\"btn btn-small channel-switch\" href=\"${escapeHtml(entry.href)}\" data-channel-switch=\"${escapeHtml(entry.id)}\">${translateUiText(label === 'Xem trước' ? 'Chuyển sang bản xem trước' : 'Chuyển về bản ổn định', language)}</a>`;
      return `<div><dt>${translateUiText(label, language)}</dt><dd>${version}${tail}</dd></div>`;
    };
    const servingNote = info.serving === 'preview'
      ? translateUiText('Bạn đang ở thư mục bản xem trước.', language)
      : translateUiText('Bạn đang ở bản gốc của trang.', language);
    return `<div class="setting-row"><div><b id="channel-label">${translateUiText('Kênh phiên bản', language)}</b><small id="channel-help">${translateUiText('Chọn kênh bạn muốn theo. Đây là thông tin: chọn kênh không đổi dữ liệu, không đổi lịch ôn, và không tải gì từ mạng.', language)}</small></div><select class="setting-select" id="channel-setting" aria-labelledby="channel-label" aria-describedby="channel-help channel-versions-help" style="width:150px;max-width:45%"><option value="stable" ${channel === 'stable' ? 'selected' : ''}>${translateUiText('Ổn định', language)}</option><option value="preview" ${channel === 'preview' ? 'selected' : ''}>${translateUiText('Xem trước', language)}</option></select><dl class="channel-versions" id="channel-versions">${row('Ổn định', info.channels.stable)}${row('Xem trước', info.channels.preview)}</dl><small id="channel-versions-help">${translateUiText('Hai bản chạy trên cùng một miền nên dùng chung bộ nhớ tiến độ trên thiết bị này.', language)} ${servingNote} ${channel !== info.serving ? translateUiText('Bạn đã chọn theo dõi một kênh khác với kênh đang chạy.', language) : ''}</small></div>`;
  }
  function renderSettings(container) {
    const flagged = live.flagged;
    const theme = live.theme;
    const language = live.language;
    const prefs = live.prefs;
    const channel = live.prefs.channel ?? 'stable';
    const presentation = live.presentation;
    const telemetryConsent = live.telemetryConsent;
    const telemetryLog = live.telemetryLog;
    const { deck, archivedIds, familyHeadOf, phrases, vocabulary, loaded } = data;
    // Every flagged word is listed, including the ones that are not in the study
    // deck. A flagged word outside the deck (an archived word, e.g. from a
    // backup written before the word was archived) used to vanish from this
    // list while "Học từ khó (N)" still counted it, and it could not be
    // unflagged from here at all.
    const flaggedWords = [...flagged].map(id => vocabularyById(vocabulary).get(id)).filter(Boolean);
    const sendable = canSendTelemetry(telemetryConsent, telemetryLog);
    const themeOptions = [['system', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']]
      .map(([value, label]) => `<option value="${value}" ${theme === value ? 'selected' : ''}>${label}</option>`).join('');
    container.innerHTML = `<div class="page-header"><div><h1>Cài đặt & dữ liệu</h1><p>Tiến độ được lưu trong bộ nhớ của trình duyệt. Bạn có thể sao lưu hoặc chuyển sang thiết bị khác bằng tệp JSON.</p></div></div><div class="settings-search">
        <label class="visually-hidden" for="settings-search">${translateUiText('Tìm trong cài đặt', language)}</label>
        <div class="settings-search-field">
          <input type="search" class="settings-search-input" id="settings-search" placeholder="${translateUiText('Tìm trong cài đặt…', language)}" autocomplete="off" spellcheck="false" aria-describedby="settings-search-status">
          <button type="button" class="btn small" id="settings-search-clear" hidden>${translateUiText('Xóa bộ lọc', language)}</button>
        </div>
        <p class="settings-search-status" id="settings-search-status" role="status" aria-live="polite"></p>
        <p class="settings-search-empty" id="settings-search-empty" hidden></p>
      </div><div class="settings" id="settings-page">
      <section class="panel" data-settings-section="learn" data-settings-terms="tùy chọn học ngôn ngữ giao diện phím tắt bàn phím thẻ nghĩa kênh"><div class="panel-heading">Tùy chọn học</div><div class="panel-body">
        <div class="setting-row"><div><b id="language-label">Ngôn ngữ giao diện</b><small id="language-help">Chọn ngôn ngữ giao diện. Nội dung từ vựng và bản chép đề giữ nguyên ngôn ngữ nguồn.</small></div><select class="setting-select" id="language-setting" aria-labelledby="language-label" aria-describedby="language-help" style="width:180px;max-width:45%"><option value="vi" ${language === 'vi' ? 'selected' : ''}>Tiếng Việt</option><option value="en" ${language === 'en' ? 'selected' : ''}>English</option></select></div>
        <div class="setting-row"><div><b id="theme-label">Giao diện</b><small id="theme-help">Theo hệ thống sẽ dùng cài đặt sáng/tối của thiết bị. Bạn vẫn có thể chọn cố định.</small></div><select class="setting-select" id="theme-setting" aria-labelledby="theme-label" aria-describedby="theme-help" style="width:180px;max-width:45%">${themeOptions}</select></div>
        <div class="setting-row"><div><b id="keys-label">Phím tắt bàn phím</b><small id="keys-help">Tắt nếu bạn thường gõ trên trang học.</small></div><label class="switch"><input type="checkbox" id="keys-setting" aria-labelledby="keys-label" aria-describedby="keys-help" ${prefs.keyboardShortcuts ? 'checked' : ''}><span aria-hidden="true"></span></label></div>
        <div class="setting-row"><div><div><b id="size-label">Số thẻ mặc định mỗi phiên</b></div><small id="size-help">Áp dụng cho phiên ưu tiên, Đến hạn, Từ yếu, Từ mới, Ngẫu nhiên, Yêu thích và Học cấp tốc. Phiên nhanh 10/20/30 giữ số thẻ ghi trên nút.</small></div><select class="setting-select" id="size-setting" aria-labelledby="size-label" aria-describedby="size-help" style="width:100px"><option ${prefs.sessionSize === 10 ? 'selected' : ''}>10</option><option ${prefs.sessionSize === 20 ? 'selected' : ''}>20</option><option ${prefs.sessionSize === 30 ? 'selected' : ''}>30</option><option ${prefs.sessionSize === 50 ? 'selected' : ''}>50</option></select></div>
        <div class="setting-row"><div><b id="meanings-label">Nghĩa tiếng Việt trước khi trả lời</b><small id="meanings-help">“Chỉ sau khi trả lời” bỏ qua phần giới thiệu từ mới/cụm từ và không in nghĩa trong các danh sách (Tra cứu, từ yếu, từ khó, cụm từ). Gợi ý bắt buộc của câu hỏi vẫn hiện — ví dụ nghĩa tiếng Việt trong câu hỏi Việt → Anh, hay định nghĩa trong bài điền từ. Nghĩa luôn hiện sau khi bạn trả lời, nên điểm, lịch ôn và số lượt luyện không đổi.</small></div>${format.meaningSwitchMarkup('setting-meanings')}</div>
        <div class="setting-row"><div><b id="interface-label">Kiểu giao diện</b><small id="interface-help">Classic là giao diện quen thuộc; Modern là bố cục mới với cùng dữ liệu và cùng luật học. Đổi kiểu không kết thúc phiên đang học và không đổi tiến độ.</small></div>${interfaceSwitchMarkup(presentation.interface, 'setting-interface', 'ui-switch ui-switch--settings')}</div>
        ${channelRowMarkup(language, channel)}
      </div></section>
      <section class="panel" data-settings-section="display" data-settings-terms="tùy chọn hiển thị tín hiệu hiệu ứng bản đồ nhiệt từ yếu điểm kinh nghiệm cấp độ danh hiệu chuỗi ngày phát âm" aria-labelledby="personalize-title"><div class="panel-heading" id="personalize-title">Tùy chọn hiển thị</div><div class="panel-body">
        <p class="settings-copy">Bật hoặc tắt từng thành phần một. Tắt chỉ ẩn hiển thị: không xóa tiến độ, không đổi lịch ôn, không đổi điểm. Những chuyển đổi này nằm trong khối cài đặt của tệp sao lưu tiến độ, nên chúng theo bạn sang thiết bị khác; còn gợi ý bạn đã ẩn thì chỉ lưu trên thiết bị này và không nằm trong tệp sao lưu.</p>
        ${switchRow('signals-setting', 'signals-label', 'signals-help', 'Tín hiệu học tập', 'Ứng dụng gợi ý những từ đáng quay lại kèm đúng con số đã ghi (sai nhiều lần, bỏ bê lâu, đang thành thạo nhưng vẫn sai). Mặc định tắt; mỗi gợi ý có nút Ẩn và sẽ quay lại nếu số liệu thay đổi.', prefs.panelSignals)}
        ${switchRow('celebrations-setting', 'celebrations-label', 'celebrations-help', 'Hiệu ứng ăn mừng', 'Hiệu ứng confetti khi mở huy hiệu hoặc phiên 5 từ điểm tuyệt đối. Máy đã bật “giảm chuyển động” thì không hiệu ứng nào chạy dù bật ở đây.', prefs.celebrations !== false)}
        ${switchRow('activity-setting', 'activity-label', 'activity-help', 'Bản đồ nhiệt học tập', 'Ô màu theo ngày trong những tuần gần đây ở trang Tổng quan.', prefs.panelActivity !== false)}
        ${switchRow('weak-spotlight-setting', 'weak-spotlight-label', 'weak-spotlight-help', 'Danh sách từ yếu cần cải thiện', 'Năm từ sai nhiều nhất hiện ngay trên trang Tổng quan.', prefs.panelWeakSpotlight !== false)}
        ${switchRow('xp-setting', 'xp-label', 'xp-help', 'Điểm kinh nghiệm', 'Tiền XP trên trang Tổng quan. Tắt chỉ ẩn số; điểm vẫn được cộng.', prefs.panelXp !== false)}
        ${switchRow('levels-setting', 'levels-label', 'levels-help', 'Cấp độ', 'Cấp hiện tại và thanh tiến độ tới cấp tiếp theo trên trang Tổng quan. Tắt chỉ ẩn hiển thị; cấp vẫn tăng khi bạn tích lũy XP.', prefs.panelLevels !== false)}
        ${switchRow('badges-setting', 'badges-label', 'badges-help', 'Danh hiệu', 'Ô danh hiệu đã mở và chưa mở trên trang Tổng quan. Tắt không xoá danh hiệu đã có.', prefs.panelBadges !== false)}
        ${switchRow('streaks-setting', 'streaks-label', 'streaks-help', 'Chuỗi ngày học', 'Số ngày học liên tiếp trong các chỉ số trên trang Tổng quan. Tắt chỉ ẩn số; chuỗi vẫn được tính và không gây áp lực phải học mỗi ngày.', prefs.panelStreaks !== false)}
        ${switchRow('speech-setting', 'speech-label', 'speech-help', 'Nghe phát âm', 'Nút Loa đọc từ hoặc câu đang hiện trên thẻ và trong danh sách tìm kiếm. Mặc định tắt; ứng dụng không tải âm thanh từ mạng — nó dùng giọng nói có sẵn trên máy bạn.', prefs.speech === true)}
        ${live.prefs.speech === true ? `<div class="setting-row"><div><b id="accent-label">${translateUiText('Giọng đọc', live.language)}</b><small id="accent-help">${translateUiText(speechHint(), live.language)}</small></div><select class="setting-select" id="accent-setting" aria-labelledby="accent-label" aria-describedby="accent-help" style="width:180px;max-width:45%">${SPEECH_ACCENT_CHOICES.map(([value, label]) => `<option value="${value}" ${String(prefs.speechAccent || 'en-GB') === value ? 'selected' : ''}>${label}</option>`).join('')}</select></div>` : ''}
      </div></section>
      <section class="panel" data-settings-section="priority" data-settings-terms="phiên ưu tiên cấu hình phiên bắt đầu phiên học từ khó"><div class="panel-heading">Phiên ưu tiên</div><div class="panel-body">
        <p class="settings-copy">Cấu hình này được dùng cho “Phiên ưu tiên” trên trang Học và được giữ sau khi tải lại.</p>
        <div id="settings-config">${format.studyConfigMarkup({ prefix: 'settings' })}</div>
        <div id="priority-summary" tabindex="-1">${format.prioritySummaryMarkup().html}</div>
        <div class="setting-actions"><button class="btn primary" data-session="priority">Bắt đầu phiên ưu tiên</button><button class="btn" data-session="flagged">Học từ khó (${flagged.size})</button></div>
      </div></section>
      <section class="panel" data-settings-section="flagged" data-settings-terms="từ khó danh sách từ đã đánh dấu" aria-labelledby="flagged-title"><div class="panel-heading" id="flagged-title" tabindex="-1">Từ khó</div><div class="panel-body">
        <p class="settings-copy">Đánh dấu từ khó trong phiên học hoặc ở trang Tra cứu. Danh sách này chỉ là ghi chú học tập: nó không đổi trạng thái, độ chính xác hay lịch ôn của từ.</p>
        ${flaggedWords.length ? `<div class="flagged-list">${flaggedWords.map((entry, index) => `<div class="flagged-row"><span><b class="vocab-word">${escapeHtml(entry.word)}</b> · <span class="vocab-pos">${escapeHtml(entry.pos)}</span>${format.passiveGlossSegment(entry, { className: 'vocab-meaning flagged-meaning', content: `<small>${escapeHtml(entry.meaning)}</small>` })}${archivedIds.has(entry.id) ? `<span class="state-pill state-archived" title="Từ này nằm ngoài bộ từ trọng tâm nên không vào phiên học; ghi chú từ khó của bạn vẫn được giữ.">Lưu trữ</span>` : ''}</span><button class="btn small" id="unflag-row-${index}" data-unflag="${escapeHtml(entry.id)}">Bỏ đánh dấu</button></div>`).join('')}</div>` : '<div class="empty" role="status"><strong>Chưa đánh dấu từ khó nào</strong>Bấm biểu tượng cờ trong phiên học hoặc ở kết quả tra cứu để thêm từ.</div>'}
      </div></section>
      <section class="panel" data-settings-section="backup" data-settings-terms="sao lưu tiến độ xuất nhập bản sao json tiến độ"><div class="panel-heading">Sao lưu tiến độ</div><div class="panel-body">
        <p class="settings-copy">Bản sao JSON v1 gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt. Từ khó, cấu hình phiên ưu tiên, huy hiệu đã đạt và tiến độ cụm từ là các khối tùy chọn; bản sao v1 cũ vẫn nhập được. Bộ lọc CEFR, giao diện sáng/tối và ngôn ngữ hiển thị là cài đặt của từng thiết bị. Kho đề offline nằm trong tệp HTML, không thuộc bản sao lưu.</p>
        <div class="setting-actions"><button class="btn primary" id="export-setting">${iconMarkup('download')}Xuất bản sao JSON</button><button type="button" class="btn" id="import-setting-button">${iconMarkup('overview')}Nhập bản sao JSON</button><input id="import-setting" type="file" accept="application/json,.json" hidden><button class="btn danger" id="reset-setting">Xóa dữ liệu học</button></div>
      </div></section>
      <section class="panel" data-settings-section="device" data-settings-terms="cài đặt thiết bị xuất nhập cài đặt thiết bị cefr giao diện ngôn ngữ" aria-labelledby="device-settings-title"><div class="panel-heading" id="device-settings-title">Cài đặt thiết bị</div><div class="panel-body">
        <p class="settings-copy">Bộ lọc CEFR, giao diện sáng/tối, kiểu hiển thị và ngôn ngữ không nằm trong bản sao tiến độ vì chúng thuộc về từng thiết bị. Tệp riêng này chỉ gồm bốn cài đặt đó. Nhập vào sẽ thay thế cả bốn, không gộp; tệp sai sẽ bị từ chối và cài đặt hiện tại giữ nguyên.</p>
        <div class="setting-actions"><button class="btn" id="export-device-settings">${iconMarkup('download')}Xuất cài đặt thiết bị</button><button type="button" class="btn" id="import-device-settings-button">${iconMarkup('overview')}Nhập cài đặt thiết bị</button><input id="import-device-settings" type="file" accept="application/json,.json" hidden></div>
      </div></section>
      ${format.examHistoryMarkup()}
      <section class="panel" data-settings-section="data" data-settings-terms="thông tin dữ liệu phiên bản dữ liệu ứng dụng số từ"><div class="panel-heading">Thông tin dữ liệu</div><div class="panel-body data-info"><p><b>${formatCount(deck.length)} từ trọng tâm</b> · <b>${formatCount(archivedIds.size)} từ lưu trữ</b> · <b>${formatCount(familyHeadOf.size)} dạng cùng gốc</b> · <b>${phrases.length} cụm từ</b> · phiên bản dữ liệu <code class="code">${escapeHtml(loaded.version)}</code> · phiên bản ứng dụng <code class="code" id="app-version">${escapeHtml(APP_VERSION)}</code> ${translateUiText('· kênh', language)} <code class="code" id="app-channel">${escapeHtml(channel)}</code></p><p>Từ vựng, kho cụm từ, 106 bản chép đề, giao diện và mã ứng dụng nằm trong chính tệp HTML này. Ứng dụng không tự tải dữ liệu/tài nguyên; chỉ tiến độ flashcard và tiến độ cụm từ được lưu riêng trên thiết bị.</p><p><b>Phạm vi ôn:</b> từ lưu trữ vẫn tra cứu được và giữ tiến độ cũ, nhưng không vào phiên học, bộ đếm hay phương án nhiễu. Danh sách và lý do từng mục nằm trong <code class="code">docs/vocabulary-curation.json</code>.</p><p><b>Quy tắc gốc từ:</b> mỗi gốc từ chỉ tính là một từ vựng. Các dạng cùng gốc (ví dụ số nhiều, thì, phái sinh) không phải mục riêng; chúng được ghi ở dòng “Họ từ” của từ gốc.</p></div></section>
      <section class="panel" data-settings-section="privacy" data-settings-terms="quyền riêng tư &amp; nhật ký chẩn đoán riêng tư chẩn đoán nhật ký gửi báo cáo" aria-labelledby="privacy-title"><div class="panel-heading" id="privacy-title">Quyền riêng tư &amp; nhật ký chẩn đoán</div><div class="panel-body">
        <p class="settings-copy">Mặc định tắt. Khi bạn bật, ứng dụng ghi trên chính thiết bị này những gì cần để tìm lỗi: phiên bản, ngôn ngữ, kiểu giao diện, cỡ màn hình, số lượt học và thông báo lỗi. Tối đa ${TELEMETRY_MAX_EVENTS} mục; mục cũ nhất bị bỏ khi đầy.</p>
        <p class="settings-copy">Không bao giờ ghi: đáp án, từ bạn tra, nội dung ô nhập, nội dung tệp sao lưu, mã thiết bị hay địa chỉ IP. Gửi đi là một hành động riêng: bấm “Gửi chẩn đoán” để gửi tối đa ${TELEMETRY_MAX_SEND_EVENTS} mục mới nhất tới máy chủ của chính ứng dụng, nơi gói tin được kiểm tra lại rồi xóa tự động sau ${TELEMETRY_RETENTION_DAYS} ngày. Không có mã theo dõi, không có bên thứ ba và không có khóa bí mật nào trong trang này.</p>
        <div class="setting-row"><div><b id="telemetry-label">Ghi nhật ký chẩn đoán</b><small id="telemetry-help">Tắt bất cứ lúc nào. Khi tắt, nhật ký đã ghi sẽ bị xóa ngay.</small></div><label class="switch"><input type="checkbox" id="telemetry-setting" aria-labelledby="telemetry-label" aria-describedby="telemetry-help" ${telemetryConsent.enabled ? 'checked' : ''}><span aria-hidden="true"></span></label></div>
        <p class="settings-copy" id="telemetry-state">${telemetryConsent.enabled ? `Đang ghi ${telemetryLog.length} mục.` : 'Đang tắt: không ghi gì.'}</p>
        <div class="setting-actions"><button class="btn primary" id="telemetry-send" ${sendable ? '' : 'disabled'}>Gửi chẩn đoán</button><button class="btn" id="telemetry-download" ${sendable ? '' : 'disabled'}>Tải nhật ký JSON</button><button class="btn danger" id="telemetry-clear" ${telemetryLog.length ? '' : 'disabled'}>Xóa nhật ký</button></div>
        <p class="settings-copy" id="telemetry-status" role="status" aria-live="polite"></p>
        <details class="about-license"><summary>Chính sách đầy đủ</summary><p class="settings-copy">Nhật ký là tùy chọn và chỉ nằm trong localStorage của chính trình duyệt này cho tới khi bạn bấm gửi. Bạn xem, tải hoặc xóa bất cứ lúc nào; tắt công tắc sẽ xóa toàn bộ nhật ký và không gửi gì thêm. Khi gửi, máy chủ ghi lại thời điểm nhận, phiên bản ứng dụng, danh sách mục và môi trường thô (ngôn ngữ, giao diện, cỡ màn hình, chế độ giảm chuyển động); địa chỉ IP chỉ được dùng để giới hạn tần suất dưới dạng băm có muối và không được lưu cùng nhật ký. Bản ghi bị xóa theo thời hạn ${TELEMETRY_RETENTION_DAYS} ngày. Tiến độ, yêu thích, chuỗi ngày và từ khó không nằm trong nhật ký.</p></details>
        <p class="settings-copy"><a href="${TELEMETRY_CONTACT_URL}" target="_blank" rel="noopener noreferrer">Mở trang vấn đề của dự án</a> nếu bạn muốn báo lỗi kèm ngữ cảnh do chính bạn viết.</p>
      </div></section>
      <section class="panel about-panel" data-settings-section="about" data-settings-terms="về ứng dụng giấy phép mã nguồn phiên bản kênh" aria-labelledby="about-title"><div class="panel-heading" id="about-title">Về ứng dụng</div><div class="panel-body about-body">
        <div class="about-logo" aria-hidden="true">CA</div>
        <div class="about-copy">
          <div class="about-heading"><h2 class="about-name">Chuyên Anh</h2><span class="about-version">${escapeHtml(APP_VERSION)}</span></div>
          <p class="about-tagline">Flashcard từ vựng &amp; kho đề offline</p>
          <p class="about-description">Ứng dụng giúp học sinh ôn từ vựng và luyện đọc bản chép đề thi chuyên Anh vào lớp 10. Toàn bộ dữ liệu nằm trong một tệp HTML; tiến độ học chỉ lưu trên thiết bị của bạn.</p>
          <dl class="about-meta"><div><dt>Phiên bản</dt><dd><code class="code">${escapeHtml(APP_VERSION)}</code></dd></div><div><dt>Giấy phép</dt><dd>${escapeHtml(LICENSE_NAME)} · ${escapeHtml(LICENSE_COPYRIGHT)} ${language === 'en' ? '(software code; exam transcriptions retain source provenance)' : '(mã nguồn; bản chép đề thuộc nguồn gốc tham khảo)'}</dd></div></dl>
          <details class="about-license"><summary>Văn bản giấy phép</summary><pre>${escapeHtml(LICENSE_TEXT)}</pre></details>
        </div>
      </div></section>
    </div>`;
    container.querySelector('#language-setting').addEventListener('change', event => {
      if (!actions.setLanguage(event.target.value)) {
        event.target.value = live.language;
        return;
      }
      actions.renderShell();
      data.root.querySelector('#language-setting')?.focus({ preventScroll: true });
      actions.toast('Ngôn ngữ giao diện đã được lưu.', 'success');
    });
    // Each switch writes exactly one preference key through the validating setter,
    // and a rejected write is rolled back in the DOM instead of leaving a switch
    // showing a state the store does not have.
    for (const [key, selector] of COMPONENT_SWITCH_ROWS) {
      const input = container.querySelector(selector);
      if (!input) continue;
      input.addEventListener('change', event => {
        if (!actions.setPreference(key, event.target.checked)) {
          event.target.checked = !event.target.checked;
          actions.toast('Không thể lưu tùy chọn này.', 'error');
          return;
        }
        // The switch itself is the focus target: turning the panel off must not throw a
        // keyboard learner to the top of the page while the component switches remain on screen.
        actions.rerenderKeepingFocus(selector);
      });
    }
    actions.bindStudyConfig(container, { prefix: 'settings' });
    actions.bindExamHistory(container);
    container.querySelectorAll('[data-unflag]').forEach((button, index, all) => button.addEventListener('click', () => {
      actions.unflag(button.dataset.unflag);
      // The row disappears, so focus follows the POSITION the list re-forms into. The ids are
      // positional (`unflag-row-0`, `unflag-row-1`, …) and they are renumbered by the redraw,
      // so the target must be derived from the position rather than copied from the removed
      // node: taking `all[index + 1].id` before the redraw focused the row AFTER the successor
      // once the ids shifted down (CodeRabbit, PR #120). Same policy as a dismissed signal —
      // the successor's position, the last row when the removed one was last, the heading when
      // the list empties.
      const remaining = all.length - 1;
      const target = remaining > 0 ? `#unflag-row-${Math.min(index, remaining - 1)}` : '#flagged-title';
      actions.rerenderKeepingFocus(target);
    }));
    container.querySelectorAll('[data-session="priority"]').forEach(button => button.addEventListener('click', () => actions.startPrioritySession()));
    container.querySelectorAll('[data-session="flagged"]').forEach(button => button.addEventListener('click', () => actions.startPrioritySession({ poolIds: live.flagged, mode: 'flagged' })));
    container.querySelector('#theme-setting').addEventListener('change', event => {
      if (!actions.setTheme(event.target.value)) {
        event.target.value = live.theme;
        return;
      }
      // DP-33 sweep: a select that re-rendered the page used to leave the learner at the top of
      // it. Every control the learner just operated has to still hold focus afterwards.
      actions.rerenderKeepingFocus('#theme-setting');
    });
    container.querySelector('#keys-setting').addEventListener('change', event => actions.setKeyboardShortcuts(event.target.checked));
    // The accent is a choice, not a switch: a rejected value must leave the select showing
    // what is actually stored, so a refused write cannot leave the UI lying.
    container.querySelector('#accent-setting')?.addEventListener('change', event => {
      if (actions.setSpeechAccent(event.target.value)) {
        actions.rerenderKeepingFocus('#accent-setting');
      } else {
        event.target.value = live.prefs.speechAccent || 'en-GB';
        actions.toast('Không thể lưu giọng đọc này.', 'error');
      }
    });
    container.querySelector('#size-setting').addEventListener('change', event => {
      actions.setSessionSize(Number(event.target.value));
      actions.rerenderKeepingFocus('#size-setting');
    });
    container.querySelector('#channel-setting').addEventListener('change', event => {
      if (!actions.setVersionChannel(event.target.value)) {
        event.target.value = channel;
        return;
      }
      actions.rerenderKeepingFocus('#channel-setting');
      // This select records which channel the learner wants to follow; it cannot change which build is
      // running. The old wording ('Đã chuyển kênh phiên bản' — 'channel switched') described an action this
      // control does not perform, which is exactly the kind of claim a learner would act on and be wrong.
      actions.toast('Đã ghi nhớ kênh bạn theo dõi.', 'success');
    });
    // Switching channel means leaving this document for the other build's document. The anchor does that
    // by itself; this listener only refuses the case where it would fail visibly — offline, and the other
    // build has never been opened on this device. Checked on click rather than at render time because
    // `caches` is asynchronous and Settings must still render where storage is blocked (file://).
    for (const anchor of container.querySelectorAll('[data-channel-switch]')) {
      anchor.addEventListener('click', event => {
        const online = typeof navigator === 'undefined' || navigator.onLine !== false;
        const plan = planChannelSwitch({
          pathname: typeof location === 'undefined' ? '' : location.pathname,
          target: anchor.getAttribute('data-channel-switch') || '',
          online,
        });
        if (plan.ok && online) return;                  // the anchor navigates on its own
        event.preventDefault();
        if (plan.reason === 'already-here') {
          actions.toast(translateUiText('Bạn đang ở bản này rồi.', live.language), 'info');
          return;
        }
        if (!plan.ok) {
          actions.toast(translateUiText('Kênh không hợp lệ.', live.language), 'warning');
          return;
        }
        let targetProbe;
        try {
          if (typeof caches === 'undefined' || !caches || typeof caches.match !== 'function') {
            targetProbe = Promise.resolve(false);
          } else {
            // Every key the plan lists is tried: the worker stores the preview document as
            // `/preview/index.html`, so asking only about the directory would report a cached build as
            // missing. A rejecting probe is "unknown", which is treated as not-cached here because this
            // branch only runs offline, where the navigation cannot succeed on its own.
            targetProbe = Promise.all((plan.cacheKeys || [plan.href]).map(key => caches
              .match(new URL(key, location.href).href)
              .then(response => Boolean(response), () => false)))
              .then(found => found.some(Boolean));
          }
        } catch {
          targetProbe = Promise.resolve(false);
        }
        const refuse = () => actions.toast(
          translateUiText('Bản kia chưa được tải về máy, và bạn đang offline.', live.language), 'warning');
        targetProbe.then(cached => {
          if (cached) { location.assign(plan.href); return; }
          refuse();
        }, refuse);
      });
    }
    container.querySelector('#export-setting').addEventListener('click', () => actions.exportDownload());
    container.querySelector('#import-setting').addEventListener('change', event => actions.importFile(event));
    // A `label` wrapping a hidden input is not focusable, so the old markup made
    // import unreachable by keyboard. The visible control is a real button now and
    // forwards its click to the input, which stays hidden but still announces.
    container.querySelector('#import-setting-button').addEventListener('click', () => container.querySelector('#import-setting').click());
    container.querySelector('#export-device-settings').addEventListener('click', () => actions.exportDeviceSettingsFile());
    container.querySelector('#import-device-settings').addEventListener('change', event => actions.importDeviceSettingsFile(event));
    container.querySelector('#import-device-settings-button').addEventListener('click', () => container.querySelector('#import-device-settings').click());
    container.querySelector('#reset-setting').addEventListener('click', () => actions.resetProgress());
    container.querySelector('#telemetry-setting').addEventListener('change', event => {
      const wanted = event.target.checked;
      if (!actions.setTelemetryConsent(wanted)) {
        event.target.checked = !wanted;
        actions.toast('Không thể lưu lựa chọn nhật ký trên thiết bị này.', 'error');
        return;
      }
      actions.rerenderKeepingFocus('#telemetry-setting');
      actions.toast(wanted ? 'Đã bật nhật ký chẩn đoán trên thiết bị này.' : 'Đã tắt và xóa nhật ký chẩn đoán.', 'success');
    });
    container.querySelector('#telemetry-download').addEventListener('click', () => {
      if (!canSendTelemetry(live.telemetryConsent, live.telemetryLog)) return;
      const report = actions.telemetryReport();
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = telemetryReportFilename(report.generatedAt); anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      actions.toast('Đã tải tệp nhật ký. Bạn tự gửi tệp này cho người duy trì nếu muốn.', 'success');
    });
    // Transmission is the learner's own click, never a timer: one POST, no
    // retry, no background queue. A failure leaves the local log untouched and
    // says what happened; the JSON download stays available underneath.
    container.querySelector('#telemetry-send').addEventListener('click', async event => {
      const button = event.currentTarget;
      const status = container.querySelector('#telemetry-status');
      if (!canSendTelemetry(live.telemetryConsent, live.telemetryLog)) return;
      const request = buildTelemetryRequest({
        log: live.telemetryLog,
        appVersion: APP_VERSION,
        environment: actions.telemetryEnvironment()
      });
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      if (status) status.textContent = 'Đang gửi chẩn đoán…';
      const result = await actions.sendTelemetryReport(request);
      const message = telemetrySendMessage(result);
      if (status) status.textContent = message;
      actions.toast(message, result.ok ? 'success' : 'error');
      actions.recordTelemetry('settings', result.ok ? 'report-sent' : 'report-failed',
        result.ok ? { events: request.events.length } : { httpStatus: Number(result.status) || 0 });
      if (button.isConnected) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
    });
    bindSettingsSearch(container);
    container.querySelector('#telemetry-clear').addEventListener('click', () => {
      actions.clearDiagnostics();
      actions.rerenderKeepingFocus('#telemetry-clear');
      actions.toast('Đã xóa nhật ký chẩn đoán.', 'success');
    });
  }

  // Flow 11 (prototype AI): the settings page has nine panels and dozens of controls, so a
  // keyboard learner had to tab through all of them to reach one switch. The search box
  // filters panels in place — no re-render, so focus, the open <details> state and the
  // current value of every switch survive a keystroke. Filtering reads only data the markup
  // already declares, so a new panel is searchable the moment it exists.
  function bindSettingsSearch(container) {
    const input = container.querySelector('#settings-search');
    const status = container.querySelector('#settings-search-status');
    const empty = container.querySelector('#settings-search-empty');
    const clear = container.querySelector('#settings-search-clear');
    if (!input) return;
    // The haystack is carried on the section itself: every panel above declares
    // `data-settings-terms` with its heading plus the words a learner would actually type.
    // Reading the rendered text instead would work in a browser and fail in the fake DOM the
    // unit tests drive, and a second hand-written index of the same panels would drift the
    // moment a setting is added — the markup is the index.
    const sections = container.querySelectorAll('[data-settings-section]');
    const apply = () => {
      const query = String(input.value || '').trim().toLocaleLowerCase('vi');
      let visible = 0;
      for (const section of sections) {
        const terms = String(section.dataset.settingsTerms || '').toLocaleLowerCase('vi');
        const match = !query || terms.includes(query);
        section.hidden = !match;
        if (match) visible += 1;
      }
      if (!query) {
        status.textContent = '';
        empty.hidden = true;
        empty.textContent = '';
      } else if (visible === 0) {
        status.textContent = '';
        empty.hidden = false;
        empty.textContent = translateUiText('Không có cài đặt nào khớp.', live.language);
      } else {
        empty.hidden = true;
        empty.textContent = '';
        status.textContent = translateUiText(`Khớp ${visible} mục.`, live.language);
      }
      if (clear) clear.hidden = !query;
    };
    input.addEventListener('input', apply);
    if (clear) clear.addEventListener('click', () => {
      input.value = '';
      apply();
      // `apply()` leaves the status empty for an empty query; the clear action is the one
      // moment worth announcing, because the panels that reappeared did so invisibly.
      status.textContent = translateUiText('Đã hiện toàn bộ cài đặt.', live.language);
      input.focus();
    });
    apply();
  }

  return { renderSettings };
}
