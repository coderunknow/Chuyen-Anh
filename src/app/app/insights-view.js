// Statistics and progress screens (v1.1.0 flows 9 and 10, prototypes AC and AF).
//
// Flow 9 (AC) is one chart with a switcher: the six headline figures a progress screen exists
// to answer, and a chart the learner can switch between the two series this app actually
// records per day — words practised and active days. Flow 10 (AF) is the summary the prototype
// won on: this week, last week, first-pass accuracy, then the most recent days in full and the
// next XP milestone.
//
// What neither screen may do is draw a number the app does not record. There is no per-week
// accuracy history, so the accuracy figure is labelled as the lifetime figure it is; there is
// no per-day XP history, so the chart never offers XP as a series. The prototype's six figures
// and the data this build holds are not the same set, and the screens say which is which
// instead of inventing the difference away.
//
// Both screens are reached from the dashboard (their shell nav entry stays on Tổng quan) and
// write nothing.
//
// Tests: tests/insights-view.test.mjs.

import { translateUiText } from '../i18n/english-ui.js';
import { calculateXp, xpLevel } from '../domain/timer-and-progress.js';

// The two series the activity heatmap records. Anything else would have to be invented.
const CHART_SERIES = Object.freeze([
  { id: 'words', label: 'Từ đã luyện', labelEn: 'Words practised', value: cell => cell.count },
  { id: 'days', label: 'Ngày học', labelEn: 'Active days', value: cell => (cell.count > 0 ? 1 : 0) }
]);

const DAY_NAMES = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

// A week's label is its first and last day ("dd/mm–dd/mm"), read from the heatmap's own date keys.
// A row without usable keys keeps the ordinal label rather than a guessed date.
export function weekRangeLabel(row, index) {
  const first = row?.[0]?.key, last = row?.[row.length - 1]?.key;
  const short = key => (/^\d{4}-\d{2}-\d{2}$/.test(key || '') ? `${key.slice(8, 10)}/${key.slice(5, 7)}` : null);
  const a = short(first), b = short(last);
  return a && b ? `${a}–${b}` : `Tuần ${index + 1}`;
}

function dayLabel(key, language) {
  // `key` is a YYYY-MM-DD string written by the activity module.
  const [y, m, d] = String(key).split('-').map(Number);
  if (!y || !m || !d) return String(key);
  const name = DAY_NAMES[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  const pad = value => String(value).padStart(2, '0');
  return language === 'en' ? `${name} ${pad(d)}/${pad(m)}` : `${pad(d)}/${pad(m)} (${name})`;
}

export function createInsightsView({ state, data, format, actions }) {
  const esc = value => format.escapeHtml(value);
  // Which series the chart is showing. It lives here, not in main.js: it is a property of this
  // screen, it survives a redraw of the same screen, and it resets when the learner leaves.
  let series = 'words';

  function activity() {
    return data.studyActivity();
  }

  function weeklyBuckets(weeks) {
    // The heatmap is oldest-week-first, Monday columns. One bucket per week.
    return weeks.map(row => ({
      cells: row,
      words: row.reduce((sum, cell) => sum + (cell.count || 0), 0),
      days: row.reduce((sum, cell) => sum + (cell.count > 0 ? 1 : 0), 0)
    }));
  }

  // The chart body (bars, the same numbers as a table, and the note). Shared by the full render and
  // by the series change, which replaces only this body so the series select keeps keyboard focus.
  function insightsChartBody(buckets, active) {
    const totals = buckets.map(bucket => bucket[active.id]);
    const peak = Math.max(1, ...totals);
    const bars = buckets.map((bucket, index) => {
      const value = totals[index];
      const height = Math.round((value / peak) * 100);
      return `<div class="chart-col"><div class="chart-bar" style="height:${height}%" title="${esc(`${weekRangeLabel(bucket.cells, index)}: ${value}`)}"></div><span class="chart-x">${esc(weekRangeLabel(bucket.cells, index))}</span></div>`;
    }).join('');
    const tableRows = buckets.map((bucket, index) => `<tr><th scope="row">${esc(weekRangeLabel(bucket.cells, index))}</th><td>${esc(String(totals[index]))}</td></tr>`).join('');
    return `<div class="chart" role="img" aria-label="${esc(`${active.label}: ${totals.join(', ')}`)}">${bars}</div>
        <table class="chart-table"><caption>${esc(active.label)} — ${translateUiText('theo tuần', state.language)}</caption>
          <thead><tr><th scope="col">${translateUiText('Tuần', state.language)}</th><th scope="col">${esc(active.label)}</th></tr></thead>
          <tbody>${tableRows}</tbody></table>
        <p class="metric-hint">${translateUiText('Biểu đồ chỉ vẽ hai chuỗi ứng dụng thực sự ghi lại theo ngày: số từ đã luyện và số ngày có học. Không có chuỗi điểm theo tuần nên biểu đồ không vẽ một.', state.language)}</p>`;
  }

  // ------------------------------------------------------------------ flow 9: statistics (prototype AC)
  function renderStats(container) {
    actions.recordTelemetry?.('stats-open', 'thong-ke', {});
    const stats = data.studyStats();
    const lifetime = data.lifetimeStats();
    const xp = calculateXp({ progressMap: state.progress });
    const level = xpLevel(xp);
    const { heatmap } = activity();
    const buckets = weeklyBuckets(heatmap.weeks);
    const active = CHART_SERIES.find(item => item.id === series) || CHART_SERIES[0];
    const back = `<button type="button" class="btn small" data-back="dashboard">${translateUiText('Quay lại Tổng quan', state.language)}</button>`;

    const figure = (value, label, hint) => `<div class="metric-card"><strong>${esc(value)}</strong><span class="metric-label">${esc(label)}</span><span class="metric-hint">${esc(hint)}</span></div>`;

    // The chart is a labelled group of bars plus the same numbers as a real table: the bars are
    // decoration for a sighted reader, the table is what a screen reader and a learner who
    // cannot see the bar heights actually read. Every value is a count this build recorded.
    container.innerHTML = `<div class="page-header"><div>${back}
      <h1>${translateUiText('Thống kê', state.language)}</h1>
      <p>${translateUiText('Những con số này ghi lại từ lịch sử học trên thiết bị này; không có con nào là dự đoán.', state.language)}</p>
    </div></div>
    <section class="metric-grid insights-figures" aria-label="${translateUiText('Sáu chỉ số học tập', state.language)}">
      ${figure(stats.due, 'Từ đến hạn ôn', 'Trong phạm vi mức CEFR đang chọn')}
      ${figure(`${lifetime.accuracy}%`, 'Độ chính xác', `Trên ${lifetime.correct + lifetime.wrong} lượt chấm đầu, toàn bộ lịch sử`)}
      ${figure(`${stats.total ? Math.round(stats.mastered / stats.total * 100) : 0}%`, 'Thành thạo', `${stats.mastered}/${stats.total} từ`)}
      ${figure(stats.weak, 'Từ yếu', 'Trong phạm vi mức CEFR đang chọn')}
      ${figure(state.streak.current, 'Chuỗi ngày', `Dài nhất ${state.streak.longest} ngày`)}
      ${figure(xp, 'Điểm kinh nghiệm', `Cấp ${level.level}`)}
    </section>
    <section class="panel insights-chart" aria-labelledby="insights-chart-title">
      <div class="section-header">
        <h2 class="section-title" id="insights-chart-title">${translateUiText('Theo tuần', state.language)}</h2>
        <label class="listen-rate" for="insights-series">${translateUiText('Chuỗi số', state.language)}
          <select class="select" id="insights-series">${CHART_SERIES.map(item => `<option value="${item.id}" ${item.id === series ? 'selected' : ''}>${state.language === 'en' ? item.labelEn : item.label}</option>`).join('')}</select>
        </label>
      </div>
      <div class="panel-body" data-chart-body="1">${insightsChartBody(buckets, active)}</div>
    </section>`;

    container.querySelector('[data-back]')?.addEventListener('click', () => actions.backToDashboard?.());
    container.querySelector('#insights-series')?.addEventListener('change', event => {
      const next = CHART_SERIES.find(item => item.id === event.target.value);
      series = next ? next.id : 'words';
      // The same telemetry event a full render records, so the counts do not change.
      actions.recordTelemetry?.('stats-open', 'thong-ke', {});
      const body = container.querySelector('[data-chart-body="1"]');
      if (!body) { renderStats(container); return; }
      // Only the chart body is rebuilt. Replacing the whole page dropped keyboard focus from the
      // select on every change (focus fell to the document body).
      const { heatmap } = activity();
      const active = CHART_SERIES.find(item => item.id === series) || CHART_SERIES[0];
      body.innerHTML = insightsChartBody(weeklyBuckets(heatmap.weeks), active);
    });
  }

  // ------------------------------------------------------------------ flow 10: progress (prototype AF)
  function renderProgress(container) {
    actions.recordTelemetry?.('progress-open', 'tien-do', {});
    const { heatmap } = activity();
    const lifetime = data.lifetimeStats();
    const xp = calculateXp({ progressMap: state.progress });
    const level = xpLevel(xp);
    const back = `<button type="button" class="btn small" data-back="dashboard">${translateUiText('Quay lại Tổng quan', state.language)}</button>`;

    // Week buckets from the heatmap: the last bucket is this week, the one before it last week.
    const buckets = weeklyBuckets(heatmap.weeks);
    const thisWeek = buckets.length ? buckets[buckets.length - 1] : null;
    const lastWeek = buckets.length > 1 ? buckets[buckets.length - 2] : null;

    // The five most recent days that have a record, newest first.
    const days = heatmap.weeks.flat().slice().reverse().filter(cell => cell.count > 0).slice(0, 5);

    // `xpLevel` reports how far into the current level the learner is; the milestone is the
    // remainder of that span, and the level after it. No arithmetic against a level table the
    // screen does not hold.
    const toNext = level.remaining;
    const nextLevelNumber = level.level + 1;

    const card = (value, label, hint) => `<div class="metric-card"><strong>${esc(value)}</strong><span class="metric-label">${esc(label)}</span><span class="metric-hint">${esc(hint)}</span></div>`;

    container.innerHTML = `<div class="page-header"><div>${back}
      <h1>${translateUiText('Tiến độ', state.language)}</h1>
      <p>${translateUiText('Tổng hợp những gì thiết bị này đã ghi lại, không phải dự báo.', state.language)}</p>
    </div></div>
    <section class="metric-grid" aria-label="${translateUiText('Ba tổng hợp chính', state.language)}">
      ${card(thisWeek ? thisWeek.words : 0, 'Tuần này', thisWeek ? `${thisWeek.days} ngày học` : 'Chưa có dữ liệu tuần này')}
      ${card(lastWeek ? lastWeek.words : 0, 'Tuần trước', lastWeek ? `${lastWeek.days} ngày học` : 'Không có tuần trước trong cửa sổ hiển thị')}
      ${card(`${lifetime.accuracy}%`, 'Độ chính xác lượt chấm đầu', `Toàn bộ lịch sử: ${lifetime.correct + lifetime.wrong} lượt`)}
    </section>
    <section class="panel" aria-labelledby="progress-days-title">
      <div class="section-header"><h2 class="section-title" id="progress-days-title">${translateUiText('Những ngày gần đây', state.language)}</h2>
        <span class="metric-hint">${translateUiText('Năm ngày có học gần nhất', state.language)}</span></div>
      <div class="panel-body">
        ${days.length ? `<ul class="word-senses progress-days">${days.map(cell => `<li class="progress-day"><span>${esc(dayLabel(cell.key, state.language))}</span><strong>${format.formatCount(cell.count)} ${state.language === 'en' ? 'words' : 'từ'}</strong></li>`).join('')}</ul>`
          : `<p class="settings-copy">${translateUiText('Chưa có ngày nào được ghi nhận.', state.language)}</p>`}
      </div>
    </section>
    <section class="panel" aria-labelledby="progress-milestone-title">
      <div class="section-header"><h2 class="section-title" id="progress-milestone-title">${translateUiText('Cột mốc tiếp theo', state.language)}</h2></div>
      <div class="panel-body">
        <p class="dash-recommend-reason">${esc(state.language === 'en'
          ? `Level ${level.level} · ${xp} XP · ${toNext} XP to level ${nextLevelNumber}`
          : `Cấp ${level.level} · ${xp} XP · còn ${toNext} XP nữa tới cấp ${nextLevelNumber}`)}</p>
        <p class="metric-hint">${translateUiText('XP chỉ được cộng một lần cho mỗi từ, khi lần đầu nhớ đúng một từ đã đến hạn ôn; gợi ý, đáp án đã hiện, tự đánh giá, luyện lại, củng cố và nối cặp không tạo XP.', state.language)}</p>
      </div>
    </section>`;

    container.querySelector('[data-back]')?.addEventListener('click', () => actions.backToDashboard?.());
  }

  return { renderStats, renderProgress };
}
