// Dashboard (Tổng quan) rendering.
//
// Moved out of createApp: the overview of study progress. It shows the five metrics (words due, accuracy,
// mastery, weak words, study streak), the XP panel with its level bar, the badge grid, the weak-word
// spotlight, the state-distribution bar with its legend, and the session history. Behaviour is unchanged
// for every value the app can store. Values read from stored state are escaped when rendered, so a
// malformed stored value can change a number on screen but can never create markup.
//
// What this module owns: the markup and the one binding of the dashboard (the weak-session button). It
// owns no state. Stored values come through `state` (accessors over the live bindings in createApp), the
// study-pool and deck figures through `data`, the formatting helpers through `format`, and the one
// transition through `actions`. The scoring (XP, level, badges) is pure and is imported directly.
//
// Tests: tests/dashboard-view.test.mjs (every metric, the spotlight, the history, the badges, the
// formatting inputs, and hostile stored values).

import { STATES } from '../core/constants.js';
import { translateUiText } from '../i18n/english-ui.js';
import { XP_RULES, calculateXp, evaluateBadges, xpLevel } from '../domain/timer-and-progress.js';

// The deck never changes during a session, so its id -> row map is built once
// and reused. The weak-word spotlight used to call `deck.find(...)` for every
// weak record it found: a linear scan of 6,841 rows per record, on every
// redraw of the dashboard.
const deckIndexCache = new WeakMap();
function deckById(deck) {
  let index = deckIndexCache.get(deck);
  if (!index) {
    index = new Map();
    for (const entry of deck) index.set(entry.id, entry);
    deckIndexCache.set(deck, index);
  }
  return index;
}

export function createDashboardView({ state, data, format, actions }) {
  // Escaping for every value written into the markup. Numbers and dates are escaped too, so the output does
  // not depend on the stored value being well-formed.
  const esc = value => format.escapeHtml(value);

  // The mode label comes from a fixed table. A stored mode such as "constructor" or "__proto__" reads an
  // inherited property (a function or an object) from that table, so only a string label is accepted.
  function modeText(mode) {
    const label = format.sessionModeLabel(mode);
    return typeof label === 'string' ? label : 'Phiên học';
  }

  // The study-activity heatmap panel.
  //
  // The grid is rendered oldest-week-first, Monday columns, so it reads as a
  // calendar. Each cell's colour is its intensity level (0 = empty, 4 = the
  // window's busiest day); the palette is relative to the window's own maximum,
  // so it always uses its full range. The date in the tooltip is the cell's
  // `YYYY-MM-DD` key, and the count is the distinct words studied that day —
  // escaped, so a malformed stored value can change a number but not create
  // markup. The summary line reports the consistency figures from the same
  // window so the grid and the numbers cannot disagree.
  function renderActivityPanel(activity, state, format, esc) {
    const en = state.language === 'en';
    const { heatmap, summary } = activity;
    // Weekday column labels for a Monday-first grid.
    const dowLabels = en ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] : ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
    // The grid is decoration: an empty span per day, coloured by count. Its data
    // reaches assistive technology through the hidden table below, not through 91
    // unnamed squares. The per-cell `title` stays for the mouse pointer, and the
    // cells are `aria-hidden` because a descendant of a labelled group with no text
    // of its own is noise — axe 4.14 reports exactly that (aria-prohibited-attr)
    // while the container still carried role="img".
    const cellsHtml = heatmap.weeks.map(row =>
      `<div class="heat-week">${row.map(cell => {
        const tip = `${cell.key} · ${format.formatCount(cell.count)} ${en ? 'words' : 'từ'}`;
        return `<span class="heat-cell heat-l${cell.level}" aria-hidden="true" title="${esc(tip)}"></span>`;
      }).join('')}</div>`).join('');
    const days = heatmap.weeks.flat().filter(cell => cell.count > 0);
    const activityTable = days.length
      ? `<table class="visually-hidden"><caption>${en ? 'Study activity by day' : 'Hoạt động học tập theo ngày'}</caption>`
        + `<thead><tr><th scope="col">${en ? 'Date' : 'Ngày'}</th><th scope="col">${en ? 'Words practised' : 'Số từ đã luyện'}</th></tr></thead><tbody>`
        + days.map(cell => `<tr><th scope="row">${esc(cell.key)}</th><td>${format.formatCount(cell.count)}</td></tr>`).join('')
        + '</tbody></table>'
      : `<p class="visually-hidden">${en ? 'No study recorded in the days shown.' : 'Không có ngày nào được ghi nhận trong khoảng hiển thị.'}</p>`;
    const summaryText = en
      ? `${summary.activeDays} active day${summary.activeDays === 1 ? '' : 's'} · streak ${summary.currentStreak} · best ${format.formatCount(summary.best)}`
      : `${summary.activeDays} ngày học · chuỗi ${summary.currentStreak} ngày · cao nhất ${format.formatCount(summary.best)} từ`;
    return `<section class="panel"><div class="panel-heading">Nhiệt độ học tập</div><div class="panel-body activity-panel">
      <div class="heat-grid" role="group" aria-label="${esc(en ? 'Study activity over the last weeks' : 'Hoạt động học tập trong các tuần gần đây')}">
      ${activityTable}
        <div class="heat-dow">${dowLabels.map(d => `<span>${esc(d)}</span>`).join('')}</div>
        ${cellsHtml}
      </div>
      <p class="metric-hint">${esc(summaryText)}. ${esc(en ? 'One square is one day; colour is how many distinct words were practised.' : 'Mỗi ô là một ngày; màu sắc là số từ khác nhau đã luyện.')}</p>
    </div></section>`;
  }

  // The v1.1.0 E3 panel. One row per signal: the word, the kind, and the numbers
  // the claim rests on, with a dismiss button that silences exactly that evidence
  // (see domain/study-signals.js — the fingerprint, not the word).
  //
  // The rows are ordered by the module, so the view never re-sorts: a view that
  // re-ordered them would disagree with the tests and with the dismiss semantics.
  function renderSignalsPanel(signals) {
    const en = state.language === 'en';
    if (!signals.length) {
      return `<section class="panel"><div class="panel-heading" id="signals-heading" tabindex="-1">${translateUiText('Tín hiệu học tập', state.language)}</div><div class="panel-body">
        <div class="empty" role="status"><strong>${translateUiText('Chưa có tín hiệu nào', state.language)}</strong>${translateUiText('Cần ít nhất vài lượt chấm để ứng dụng nhận ra một pattern đáng nói tới.', state.language)}</div>
      </div></section>`;
    }
    const rows = signals.map((signal, index) => `<div class="signal-row">
        <span class="signal-copy"><b>${esc(signal.word)}</b>
          <span class="signal-kind signal-kind--${esc(signal.kind)}">${esc(signal.label)}</span>
          <small class="signal-evidence">${esc(signal.evidence)}</small></span>
        <button class="btn small" id="signal-dismiss-${index}" data-signal-dismiss="${esc(signal.dismissKey)}" data-signal-evidence="${esc(signal.fingerprint || '')}">${translateUiText('Ẩn gợi ý này', state.language)}</button>
      </div>`).join('');
    return `<section class="panel"><div class="panel-heading" id="signals-heading" tabindex="-1">${translateUiText('Tín hiệu học tập', state.language)}</div><div class="panel-body signal-panel">
      ${rows}
      <p class="metric-hint">${translateUiText('Mỗi dòng là một con số đã ghi lại, không phải dự đoán. Ẩn chỉ ẩn đúng bằng chứng đó; nếu số liệu thay đổi, gợi ý quay lại.', state.language)}</p>
    </div></section>`;
  }

  function renderDashboard(container) {
    // Active-pool metrics come from the filtered pool; accuracy, streak, XP and
    // badges are lifetime figures and keep the whole-deck population.
    const currentStats = data.studyStats();
    const lifetime = data.lifetimeStats();
    const xp = calculateXp({ progressMap: state.progress, history: state.history });
    const level = xpLevel(xp);
    const goal = data.dailyGoalProgress(state.progress, state.studyConfig?.dailyGoal ?? 0);
    const forecast = data.dueForecast(state.progress, data.studyPoolIds());
    const activity = data.studyActivity();
    const mastery = currentStats.total ? Math.round(currentStats.mastered / currentStats.total * 100) : 0;
    const badges = evaluateBadges({ stats: currentStats, streak: state.streak, xp, seen: state.seenBadges });
    // E1: every optional panel is individually switchable, and the switch is read
    // here rather than at the call site so a hidden panel costs no computation.
    const prefs = state.prefs || {};
    const signals = prefs.panelSignals ? data.studySignals() : [];
    const colors = {
      new: 'var(--chart-new)', learning: 'var(--chart-learning)', weak: 'var(--chart-weak)',
      review: 'var(--chart-review)', mastered: 'var(--chart-mastered)'
    };
    const totalForBar = Math.max(1, currentStats.total);
    const recent = [...state.history].reverse().slice(0, 8);
    const distributionLabel = Object.keys(colors).map(state => `${format.stateLabel(state)} ${esc(currentStats[state])}`).join(', ');
    // Weak spotlight: the words with the most recorded misses, inside the pool
    // the learner is actually studying.
    //
    // PERF: one walk over the stored records, then a lookup in the deck's id
    // map. The previous version materialised every stored record as an array
    // (`Object.values`) on every redraw and then searched the deck linearly
    // for each weak record it had found.
    const dashboardPool = data.studyPoolIds();
    const weakRecords = [];
    const progress = state.progress && typeof state.progress === 'object' ? state.progress : {};
    for (const id in progress) {
      if (!Object.hasOwn(progress, id)) continue;
      const record = progress[id];
      if (!record || record.state !== STATES.WEAK || !dashboardPool.has(record.id)) continue;
      weakRecords.push(record);
    }
    weakRecords.sort((a, b) => b.wrongCount - a.wrongCount);
    const deckIndex = deckById(data.deck);
    const weakList = weakRecords.slice(0, 5).map(record => {
      const entry = deckIndex.get(record.id);
      return entry ? { entry, progress: record } : null;
    }).filter(Boolean);
    const weakSpotlight = prefs.panelWeakSpotlight !== false && weakList.length
      ? `<section class="panel"><div class="panel-heading">Từ yếu cần cải thiện</div><div class="panel-body weak-spotlight">${weakList.map(item => `<div class="weak-row"><span><b class="vocab-word">${esc(item.entry.word)}</b> · ${format.passiveGlossSegment(item.entry, { className: 'vocab-meaning weak-row-meaning', content: `<small>${esc(item.entry.meaning)}</small>` })}</span><span style="color:var(--danger);font-weight:700">${esc(item.progress.wrongCount)} lần sai</span></div>`).join('')}<button class="btn small" data-session="weak" style="margin-top:8px">Ôn từ yếu</button></div></section>`
      : '';
    const metric = (value, label, hint) => `<div class="metric-card"><strong>${esc(value)}</strong><span class="metric-label">${esc(label)}</span><span class="metric-hint">${esc(hint)}</span></div>`;
    // Flow 6 (prototype Q): one recommended session, first on the page. Q beat P by three key
    // presses on "start the recommended session" because P's start control was the fourth tile
    // in tab order; here the button is the first control the page offers, so a keyboard learner
    // reaches it with one Tab and starts it with Enter. The recommendation is read from the
    // pool figures already on the page — due first, then weak, then new — so the card can never
    // recommend a session the scheduler would not run, and when none of the three applies the
    // card says so instead of offering a button that would start nothing.
    const recommendationLabel = (mode, count) => {
      if (state.language === 'en') {
        const words = `${format.formatCount(count, 'en')} ${count === 1 ? 'word' : 'words'}`;
        if (mode === 'due') return `Start due review (${words})`;
        if (mode === 'weak') return `Review weak words (${words})`;
        return `Study new words (${words})`;
      }
      if (mode === 'due') return `Bắt đầu phiên đến hạn (${format.formatCount(count)} từ)`;
      if (mode === 'weak') return `Ôn từ yếu (${format.formatCount(count)} từ)`;
      return `Học từ mới (${format.formatCount(count)} từ)`;
    };
    const recommendation = currentStats.due > 0
      ? { mode: 'due', count: currentStats.due, label: recommendationLabel('due', currentStats.due), reason: state.language === 'en' ? `${format.formatCount(currentStats.due)} words are due for review right now.` : `${format.formatCount(currentStats.due)} từ đang đến hạn ôn.` }
      : currentStats.weak > 0
        ? { mode: 'weak', count: currentStats.weak, label: recommendationLabel('weak', currentStats.weak), reason: state.language === 'en' ? `Nothing is due; ${format.formatCount(currentStats.weak)} weak words still need work.` : `Chưa có lượt ôn nào đến hạn; ${format.formatCount(currentStats.weak)} từ yếu vẫn cần ôn.` }
        : currentStats.new > 0
          ? { mode: 'new', count: currentStats.new, label: recommendationLabel('new', currentStats.new), reason: state.language === 'en' ? `Nothing is due and no word is weak; ${format.formatCount(currentStats.new)} new words are waiting.` : `Không có lượt ôn đến hạn và không có từ yếu; ${format.formatCount(currentStats.new)} từ mới đang chờ.` }
          : null;
    const recommendCard = `<section class="panel dash-recommend" aria-labelledby="dash-recommend-title">
        <div class="panel-heading" id="dash-recommend-title">${state.language === 'en' ? "Today's recommended session" : 'Phiên nên làm hôm nay'}</div>
        <div class="panel-body">
          <p class="dash-recommend-reason" id="dash-recommend-reason">${recommendation ? esc(recommendation.reason) : esc(state.language === 'en' ? 'Nothing is due, no word is weak and no new word is waiting. Any session you start is a review of what you already know.' : 'Không có lượt ôn đến hạn, không có từ yếu và không có từ mới nào chờ. Bất kỳ phiên nào bạn bắt đầu lúc này cũng chỉ là ôn lại những gì đã biết.')}</p>
          <div class="dash-recommend-actions">
            ${recommendation ? `<button type="button" class="btn primary" id="dash-start-recommended" data-session-mode="${esc(recommendation.mode)}">${esc(recommendation.label)}</button>` : ''}
            <div class="insight-links">
              <button type="button" class="btn small" data-goto="stats">${state.language === 'en' ? 'Statistics' : 'Thống kê'}</button>
              <button type="button" class="btn small" data-goto="progress">${state.language === 'en' ? 'Progress' : 'Tiến độ'}</button>
              <button type="button" class="btn small" data-goto="search">${state.language === 'en' ? 'Look up a word' : 'Tra cứu từ'}</button>
              <button type="button" class="btn small" data-goto="exams">${state.language === 'en' ? 'Practise an exam' : 'Luyện đề'}</button>
            </div>
          </div>
        </div>
      </section>`;
    container.innerHTML = `<div class="page-header"><div><h1>Tổng quan</h1><p>Tiến độ học trên thiết bị này. Dữ liệu không rời khỏi trình duyệt.</p></div></div>
      <p class="config-hint" id="dashboard-pool-note">${esc(state.language === 'en'
        ? `Due, weak and mastery figures count the ${format.formatCount(data.studyPoolIds().size)}/${format.formatCount(data.deck.length)} words inside the selected CEFR levels; accuracy, streak, XP and badges count the whole learning history.`
        : `Chỉ số đến hạn, từ yếu và thành thạo tính trên ${format.formatCount(data.studyPoolIds().size)}/${format.formatCount(data.deck.length)} từ thuộc mức CEFR đang chọn; độ chính xác, chuỗi ngày, XP và huy hiệu tính trên toàn bộ lịch sử học.`)}</p>
      ${recommendCard}
      <section class="metric-grid" aria-label="Năm chỉ số học tập">
        ${metric(currentStats.due, 'Từ đến hạn ôn', 'Trong phạm vi mức CEFR đang chọn')}
        ${metric(`${lifetime.accuracy}%`, 'Độ chính xác', `Trên ${lifetime.correct + lifetime.wrong} lượt chấm lần đầu, toàn bộ lịch sử`)}
        ${metric(`${mastery}%`, 'Mức độ thành thạo', `${currentStats.mastered}/${currentStats.total} từ đạt thành thạo`)}
        ${metric(currentStats.weak, 'Từ yếu cần cải thiện', 'Trong phạm vi mức CEFR đang chọn')}
        ${prefs.panelStreaks !== false ? metric(state.streak.current, 'Chuỗi ngày học', `Dài nhất ${state.streak.longest} ngày`) : ''}
      </section>
      ${(() => {
        // The daily-goal ring. A learner with no goal (the default) sees an
        // empty ring rather than a full one: `ratio` is 0 when the goal is off,
        // so the ring cannot claim a goal the learner never set.
        const RING_R = 34;
        const RING_C = 2 * Math.PI * RING_R;
        const dash = goal.active ? Math.round(goal.ratio * RING_C) : 0;
        const goalCaption = goal.active
          ? `${format.formatCount(goal.studied)}/${format.formatCount(goal.goal)} ${state.language === 'en' ? 'words' : 'từ'}${goal.done ? (state.language === 'en' ? ' · goal met' : ' · đã đạt mục tiêu') : ''}`
          : (state.language === 'en' ? 'No goal set' : 'Chưa đặt mục tiêu');
        return `<div class="two-col">
        <section class="panel"><div class="panel-heading">Mục tiêu học tập hôm nay</div><div class="panel-body goal-panel">
          <div class="goal-ring-wrap">
            <svg viewBox="0 0 90 90" class="goal-ring" role="img" aria-label="${esc(state.language === 'en' ? `Daily goal progress ${format.formatCount(goal.studied)} of ${format.formatCount(goal.goal)}` : `Tiến độ mục tiêu hôm nay ${format.formatCount(goal.studied)} trên ${format.formatCount(goal.goal)}`)}">
              <circle cx="45" cy="45" r="${RING_R}" fill="none" stroke="var(--surface-soft)" stroke-width="9"></circle>
              <circle cx="45" cy="45" r="${RING_R}" fill="none" stroke="var(--primary)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${dash} ${RING_C}" transform="rotate(-90 45 45)"></circle>
              <text x="45" y="51" text-anchor="middle" class="goal-ring-text">${goal.active ? esc(format.formatCount(goal.studied)) : '—'}</text>
            </svg>
            <div class="goal-ring-caption">${esc(goalCaption)}</div>
          </div>
          <p class="metric-hint">${esc(state.language === 'en' ? 'Distinct words practised today. Set a goal in Study settings.' : 'Số từ khác nhau đã luyện hôm nay. Cài mục tiêu ở phần Cài đặt phiên học.')}</p>
        </div></section>
        <section class="panel"><div class="panel-heading">Dự báo lượt ôn</div><div class="panel-body forecast-panel">
          ${[['Đang đến hạn', forecast.dueNow], ['Trong hôm nay', forecast.laterToday], ['3 ngày tới', forecast.due3Days], ['7 ngày tới', forecast.due7Days], ['Sau 7 ngày', forecast.dueLater]].map(([label, value]) => `<div class="forecast-row"><span>${esc(label)}</span><strong>${esc(format.formatCount(value))}</strong></div>`).join('')}
          <p class="metric-hint">${esc(state.language === 'en' ? `${format.formatCount(forecast.scheduled)} of ${format.formatCount(forecast.total)} pool words carry a review time.` : `${format.formatCount(forecast.scheduled)} trong ${format.formatCount(forecast.total)} từ thuộc mức đang chọn có lịch ôn.`)}</p>
        </div></section>
      </div>`;
      })()}
      ${prefs.panelActivity !== false ? renderActivityPanel(activity, state, format, esc) : ''}
      ${prefs.panelSignals ? renderSignalsPanel(signals) : ''}
      ${(prefs.panelXp !== false || prefs.panelLevels !== false || prefs.panelBadges !== false) ? `<div class="two-col">
        ${(prefs.panelXp !== false || prefs.panelLevels !== false) ? `<section class="panel"><div class="panel-heading">${prefs.panelXp !== false ? 'Điểm kinh nghiệm' : 'Cấp độ'}</div><div class="panel-body ${prefs.panelXp !== false ? 'xp-panel' : 'level-panel'}">
          ${prefs.panelXp !== false ? `<div class="xp-amount"><strong>${esc(xp)}</strong>${prefs.panelLevels !== false ? `<span>XP · cấp ${esc(level.level)}</span>` : '<span>XP</span>'}</div>` : `<div class="xp-amount"><span>Cấp ${esc(level.level)}</span></div>`}
          ${prefs.panelLevels !== false ? `<div class="xp-track" role="progressbar" aria-valuenow="${esc(level.into)}" aria-valuemin="0" aria-valuemax="${esc(level.span)}" aria-label="Tiến độ tới cấp tiếp theo"><span style="width:${Math.round(level.into / level.span * 100)}%"></span></div>` : ''}
          ${prefs.panelXp !== false ? `<p class="metric-hint">+${XP_RULES.correctFirstPass} XP mỗi câu đúng lần đầu · +${XP_RULES.completedSession} XP mỗi phiên hoàn tất khi có câu đúng. Phiên không có câu đúng nào, lượt luyện lại và củng cố không tạo XP.</p>` : ''}
        </div></section>` : ''}
        ${prefs.panelBadges !== false ? `<section class="panel"><div class="panel-heading">Huy hiệu</div><div class="panel-body badge-grid">
          ${badges.map(badge => `<div class="badge ${badge.earned ? 'badge--earned' : 'badge--locked'}" title="${esc(badge.description)}"><strong>${esc(badge.label)}</strong><span>${esc(badge.description)}</span></div>`).join('')}
        </div></section>` : ''}
      </div>` : ''}
      ${weakSpotlight}
      <div class="two-col">
        <section class="panel"><div class="section-header"><h2 class="section-title">Phân bố trạng thái</h2><span style="color:var(--muted);font-size:.73rem">${esc(currentStats.learned)} đã học</span></div><div class="panel-body"><div class="bar" role="img" aria-label="${esc(distributionLabel)}">${Object.keys(colors).map(state => `<i aria-hidden="true" style="flex:${Math.max(.001, currentStats[state] / totalForBar)};background:${colors[state]}" title="${esc(format.stateLabel(state))}: ${esc(currentStats[state])}"></i>`).join('')}</div><div class="legend">${Object.keys(colors).map(state => `<span><i aria-hidden="true" style="background:${colors[state]}"></i>${esc(format.stateLabel(state))} · ${esc(currentStats[state])}</span>`).join('')}</div></div></section>
        <section class="panel"><div class="section-header"><h2 class="section-title">Lịch sử phiên học</h2><span style="color:var(--muted);font-size:.73rem">${state.history.length} phiên</span></div><div class="history">${recent.length ? recent.map(item => `<div class="history-row"><div><b>${esc(modeText(item.mode))}</b><small>${format.formatDate(item.date, state.language)} · ${esc(item.total)} thẻ</small></div><strong>${esc(item.accuracy)}%</strong></div>`).join('') : '<div class="empty" style="padding:20px;border:0">Chưa có phiên học.</div>'}</div></section>
      </div>`;
    container.querySelectorAll('[data-session="weak"]').forEach(button => button.addEventListener('click', () => actions.startSession('weak')));
    // Flow 6: the recommended session and the two shortcuts beside it. Both are plain native
    // buttons; neither invents a destination — they move to views the shell already has.
    const recommendButton = container.querySelector('#dash-start-recommended');
    recommendButton?.addEventListener('click', () => actions.startSession(recommendButton.dataset.sessionMode));
    container.querySelectorAll('[data-goto]').forEach(button => button.addEventListener('click', () => actions.goto?.(button.dataset.goto)));
    // Hiding a row removes the control the learner is standing on, so the redraw has to
    // say where focus goes next: the row that slid into this position, or the panel
    // heading when the dismissed row was the last one. Leaving it on `#content` strands
    // a keyboard learner at the top of the dashboard mid-list.
    const dismissButtons = [...container.querySelectorAll('[data-signal-dismiss]')];
    dismissButtons.forEach((button, index) => button.addEventListener('click', () => {
      // The fingerprint travels with the click so `dismissSignal` can refuse to hide
      // evidence the learner never saw (see `main.js`); either way the panel is redrawn.
      actions.dismissSignal(button.dataset.signalDismiss, button.dataset.signalEvidence);
      // The target is the row that NOW occupies this position, not the row that used to.
      // Two things the old arithmetic got wrong: with six candidates a fifth dismissal
      // promotes the sixth onto position `index`, so `Math.min(index, remaining-1)` landed
      // one row too high; and if the dismissal was refused the list did not shrink at all,
      // so subtracting one from a length that did not change was simply wrong. Recompute the
      // length after the dismissal and clamp to it — that expression is correct for the
      // promoting case, the shrinking case, the refused case and the empty panel.
      const after = typeof data.studySignals === 'function' ? data.studySignals().length : 0;
      const fallback = after > 0 ? `#signal-dismiss-${Math.min(index, after - 1)}` : '#signals-heading';
      actions.rerenderKeepingFocus(fallback);
    }));
  }
  return { renderDashboard };
}
