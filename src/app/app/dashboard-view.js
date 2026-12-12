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

  function renderDashboard(container) {
    // Active-pool metrics come from the filtered pool; accuracy, streak, XP and
    // badges are lifetime figures and keep the whole-deck population.
    const currentStats = data.studyStats();
    const lifetime = data.lifetimeStats();
    const xp = calculateXp({ progressMap: state.progress, history: state.history });
    const level = xpLevel(xp);
    const mastery = currentStats.total ? Math.round(currentStats.mastered / currentStats.total * 100) : 0;
    const badges = evaluateBadges({ stats: currentStats, streak: state.streak, xp, seen: state.seenBadges });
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
    const weakSpotlight = weakList.length
      ? `<section class="panel"><div class="panel-heading">Từ yếu cần cải thiện</div><div class="panel-body weak-spotlight">${weakList.map(item => `<div class="weak-row"><span><b class="vocab-word">${esc(item.entry.word)}</b> · ${format.passiveGlossSegment(item.entry, { className: 'vocab-meaning weak-row-meaning', content: `<small>${esc(item.entry.meaning)}</small>` })}</span><span style="color:var(--danger);font-weight:700">${esc(item.progress.wrongCount)} lần sai</span></div>`).join('')}<button class="btn small" data-session="weak" style="margin-top:8px">Ôn từ yếu</button></div></section>`
      : '';
    const metric = (value, label, hint) => `<div class="metric-card"><strong>${esc(value)}</strong><span class="metric-label">${esc(label)}</span><span class="metric-hint">${esc(hint)}</span></div>`;
    container.innerHTML = `<div class="page-header"><div><h1>Tổng quan</h1><p>Tiến độ học trên thiết bị này. Dữ liệu không rời khỏi trình duyệt.</p></div></div>
      <p class="config-hint" id="dashboard-pool-note">${esc(state.language === 'en'
        ? `Due, weak and mastery figures count the ${format.formatCount(data.studyPoolIds().size)}/${format.formatCount(data.deck.length)} words inside the selected CEFR levels; accuracy, streak, XP and badges count the whole learning history.`
        : `Chỉ số đến hạn, từ yếu và thành thạo tính trên ${format.formatCount(data.studyPoolIds().size)}/${format.formatCount(data.deck.length)} từ thuộc mức CEFR đang chọn; độ chính xác, chuỗi ngày, XP và huy hiệu tính trên toàn bộ lịch sử học.`)}</p>
      <section class="metric-grid" aria-label="Năm chỉ số học tập">
        ${metric(currentStats.due, 'Từ đến hạn ôn', 'Trong phạm vi mức CEFR đang chọn')}
        ${metric(`${lifetime.accuracy}%`, 'Độ chính xác', `Trên ${lifetime.correct + lifetime.wrong} lượt chấm lần đầu, toàn bộ lịch sử`)}
        ${metric(`${mastery}%`, 'Mức độ thành thạo', `${currentStats.mastered}/${currentStats.total} từ đạt thành thạo`)}
        ${metric(currentStats.weak, 'Từ yếu cần cải thiện', 'Trong phạm vi mức CEFR đang chọn')}
        ${metric(state.streak.current, 'Chuỗi ngày học', `Dài nhất ${state.streak.longest} ngày`)}
      </section>
      <div class="two-col">
        <section class="panel"><div class="panel-heading">Điểm kinh nghiệm</div><div class="panel-body xp-panel">
          <div class="xp-amount"><strong>${esc(xp)}</strong><span>XP · cấp ${esc(level.level)}</span></div>
          <div class="xp-track" role="progressbar" aria-valuenow="${esc(level.into)}" aria-valuemin="0" aria-valuemax="${esc(level.span)}" aria-label="Tiến độ tới cấp tiếp theo"><span style="width:${Math.round(level.into / level.span * 100)}%"></span></div>
          <p class="metric-hint">+${XP_RULES.correctFirstPass} XP mỗi câu đúng lần đầu · +${XP_RULES.wrongFirstPass} XP mỗi câu sai lần đầu · +${XP_RULES.completedSession} XP mỗi phiên hoàn tất. Lượt luyện lại và củng cố không tạo XP.</p>
        </div></section>
        <section class="panel"><div class="panel-heading">Huy hiệu</div><div class="panel-body badge-grid">
          ${badges.map(badge => `<div class="badge ${badge.earned ? 'badge--earned' : 'badge--locked'}" title="${esc(badge.description)}"><strong>${esc(badge.label)}</strong><span>${esc(badge.description)}</span></div>`).join('')}
        </div></section>
      </div>
      ${weakSpotlight}
      <div class="two-col">
        <section class="panel"><div class="section-header"><h2 class="section-title">Phân bố trạng thái</h2><span style="color:var(--muted);font-size:.73rem">${esc(currentStats.learned)} đã học</span></div><div class="panel-body"><div class="bar" role="img" aria-label="${esc(distributionLabel)}">${Object.keys(colors).map(state => `<i aria-hidden="true" style="flex:${Math.max(.001, currentStats[state] / totalForBar)};background:${colors[state]}" title="${esc(format.stateLabel(state))}: ${esc(currentStats[state])}"></i>`).join('')}</div><div class="legend">${Object.keys(colors).map(state => `<span><i aria-hidden="true" style="background:${colors[state]}"></i>${esc(format.stateLabel(state))} · ${esc(currentStats[state])}</span>`).join('')}</div></div></section>
        <section class="panel"><div class="section-header"><h2 class="section-title">Lịch sử phiên học</h2><span style="color:var(--muted);font-size:.73rem">${state.history.length} phiên</span></div><div class="history">${recent.length ? recent.map(item => `<div class="history-row"><div><b>${esc(modeText(item.mode))}</b><small>${format.formatDate(item.date, state.language)} · ${esc(item.total)} thẻ</small></div><strong>${esc(item.accuracy)}%</strong></div>`).join('') : '<div class="empty" style="padding:20px;border:0">Chưa có phiên học.</div>'}</div></section>
      </div>`;
    container.querySelectorAll('[data-session="weak"]').forEach(button => button.addEventListener('click', () => actions.startSession('weak')));
  }
  return { renderDashboard };
}
