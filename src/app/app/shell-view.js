import { iconMarkup } from '../ui/icons.js';
import { formatCount } from '../i18n/english-ui.js';
import { INTERFACE_MODES } from '../storage/study-settings.js';

// Shell view: the top bar, the navigation, the support sidebar and the footer that frame
// every view. The markup and the bindings are the ones createApp used to build inline.
// Everything the shell reads is passed in (renderShellView), and every action it triggers
// is a callback (handlers), so controller state stays in createApp.
// Selectors, ids, aria attributes and data-* hooks are part of the app contract (the tests
// and the browser suites use them); do not rename them here.

// Shared so the top bar and Settings cannot drift apart in labels or state.
export function interfaceSwitchMarkup(interfaceMode, prefix, className = 'ui-switch') {
  const classic = interfaceMode === INTERFACE_MODES.CLASSIC;
  const option = (mode, label) => `<button type="button" class="ui-switch-option ${(mode === INTERFACE_MODES.CLASSIC) === classic ? 'is-on' : ''}" id="${prefix}-${mode}" data-interface="${mode}" aria-pressed="${(mode === INTERFACE_MODES.CLASSIC) === classic}">${label}</button>`;
  return `<div class="${className}" role="group" aria-label="Giao diện Classic hoặc Modern">${option(INTERFACE_MODES.CLASSIC, 'Classic')}${option(INTERFACE_MODES.MODERN, 'Modern')}</div>`;
}

export function miniStat(value, label) { return `<div class="mini-stat"><strong>${value}</strong><span>${label}</span></div>`; }

// Renders the shell into `root`, then binds its controls. The binding order is the order
// createApp used: view navigation, brand, theme, export, the view itself (renderView), then
// the presentation controls, which also live inside the view.
export function renderShellView({ root, view, prefs, streak, presentation, stats: currentStats, deckSize, renderView, handlers }) {
  const examView = view.startsWith('exam');
    function navButton(id, iconName, label, count = null) {
      // Word detail is a screen inside Tra cứu, not a nav destination of its own: the learner
      // arrived from the list and returns to it, so the entry they pressed stays current.
      // Statistics and progress are screens inside Tổng quan, word detail is inside Tra cứu,
      // and listening is inside Cụm from: none of them is a nav destination, so the entry the
      // learner came from stays current instead of leaving no highlight at all.
      const activeView = view.startsWith('exam') ? 'exams'
        : (view === 'phrase-practice' || view === 'listening') ? 'phrases'
          : view === 'word-detail' ? 'search'
            : (view === 'stats' || view === 'progress') ? 'dashboard' : view;
      const active = activeView === id;
      return `<button class="nav-button ${active ? 'active' : ''}" data-view="${id}" ${active ? 'aria-current="page"' : ''}><span class="nav-icon">${iconMarkup(iconName)}</span><span>${label}</span>${count === null ? '' : `<span class="nav-count">${count}</span>`}</button>`;
    }
  root.innerHTML = `
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" href="#learn" id="brand-link">
            <span class="brand-mark">CA</span>
            <span><span class="brand-name">Chuyên Anh</span><span class="brand-detail">Flashcard · ${formatCount(deckSize)} từ trọng tâm · kho đề offline</span></span>
          </a>
          <div class="top-meta"><span class="top-stat">${iconMarkup('clock')}<span>${currentStats.due} đến hạn</span></span><i class="dot" aria-hidden="true"></i><span class="top-stat">${iconMarkup('flame')}<span>${streak.current} ngày liên tiếp</span></span></div>
          <div class="top-actions">${interfaceSwitchMarkup(presentation.interface, 'interface')}<button class="btn subtle small" id="theme-button" aria-label="${prefs.darkMode ? 'Dùng giao diện sáng' : 'Bật giao diện tối'}" aria-pressed="${prefs.darkMode}">${iconMarkup(prefs.darkMode ? 'sun' : 'moon')}</button><button class="btn small" id="export-top" aria-label="Sao lưu — Xuất bản sao tiến độ học">${iconMarkup('download')}Sao lưu</button></div>
        </div>
      </header>
      <div class="layout">
        <aside class="sidebar">
          <div class="panel"><nav class="nav" aria-label="Điều hướng chính">
            ${navButton('learn', 'book', 'Học', currentStats.due)}
            ${navButton('dashboard', 'overview', 'Tổng quan')}
            ${navButton('search', 'search', 'Tra cứu')}
            ${navButton('phrases', 'layers', 'Cụm từ')}
            ${navButton('exams', 'exam', 'Kho đề')}
            ${navButton('settings', 'settings', 'Cài đặt')}
          </nav></div>
        </aside>
        <main class="content" id="content" tabindex="-1"></main>
        <aside class="support-sidebar" aria-label="${examView ? 'Thông tin kho đề' : 'Tiến độ và phím tắt'}">
          ${examView ? `<section class="panel"><h2 class="panel-heading">Phạm vi kho đề</h2><div class="panel-body data-info"><p><b>106 bản chép</b> · 2022–2026</p><p>Nguồn đăng lại; 22 bản HTML/OCR cần soát, vẫn mở luyện tập có chấm với khóa đáp án độ tin cậy thấp. Các mục trích xuất khác chưa được xác minh từng câu.</p><p>Luyện tập có đồng hồ dẫn xuất (60 giây mỗi câu chấm được, không phải thời lượng chính thức); chấm tạm theo đáp án bản chép có cảnh báo, không hiển thị đáp án trước khi nộp.</p></div></section>` : `<section class="panel"><h2 class="panel-heading">Tiến độ</h2><div class="panel-body"><div class="mini-stats">
            ${miniStat(currentStats.total, 'Tổng')}${miniStat(currentStats.mastered, 'Thành thạo')}${miniStat(currentStats.weak, 'Từ yếu')}${miniStat(`${currentStats.accuracy}%`, 'Chính xác')}
          </div></div></section>
          <section class="panel"><h2 class="panel-heading">Phím tắt</h2><div class="panel-body shortcuts">
            <div class="shortcut"><span>Chọn đáp án</span><kbd>1–4</kbd></div><div class="shortcut"><span>Lật / tiếp</span><kbd>Space</kbd></div><div class="shortcut"><span>Xác nhận / tiếp</span><kbd>Enter</kbd></div><div class="shortcut"><span>Xếp lượt luyện</span><kbd>R</kbd></div>
          </div></section>`}
        </aside>
      </div>
      <footer class="footer">Ứng dụng chạy từ một tệp HTML độc lập · tiến độ flashcard được lưu riêng trên thiết bị này.</footer>
      <div id="confetti-layer" class="confetti-host" aria-hidden="true"></div>
    `;
  root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => handlers.onNavigate(button.dataset.view)));
  root.querySelector('#brand-link').addEventListener('click', event => { event.preventDefault(); handlers.onHome(); });
  root.querySelector('#theme-button').addEventListener('click', () => handlers.onToggleTheme());
  root.querySelector('#export-top').addEventListener('click', handlers.onExport);
  renderView();
  // The two presentation controls exist in the top bar and in Settings; both re-render the
  // shell, which never touches the session, its queue or its schedule. Binding here covers
  // every view with one handler.
  root.querySelectorAll('[data-interface]').forEach(button => {
    button.addEventListener('click', () => handlers.onInterface(button.dataset.interface));
  });
  root.querySelectorAll('[data-meanings]').forEach(button => {
    button.addEventListener('click', () => handlers.onMeanings(button.dataset.meanings));
  });
}
