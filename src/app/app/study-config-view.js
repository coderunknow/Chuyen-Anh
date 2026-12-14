// Study configuration and priority summary (the Learn panel and Settings).
//
// Moved out of createApp: the priority pool and its counts, the exercise availability chips,
// the CEFR level filter panel, the study source (scope) chips, the study configuration panel, the
// effective-configuration chips, the priority summary, and their bindings. Behaviour is unchanged.
//
// What this module owns: rendering and binding of the panel. It never owns the state. Every value it
// reads or writes goes through `state` (accessors over the live bindings in createApp) or `data`
// (values createApp already derives), and every side effect it needs goes through `actions`.
// createApp keeps setStudyScope, because a scope change also ends a running phrase session.
//
// Tests: tests/study-config-view.test.mjs (rendering, bindings, CEFR and exercise availability,
// priority summary states) and the source guards in tests/rc10-cefr.test.js and tests/static-app.test.js.

import { STATES } from '../core/constants.js';
import { escapeHtml } from '../core/state-and-storage.js';
import { CEFR_LABELS, CEFR_LABELS_EN, CEFR_SELECTOR_OPTIONS, CEFR_UNCLASSIFIED, filterPhrasesByCefr, filterVocabularyByCefr, saveCefrSelection, selectedCefrLevels, toggleCefrLevel } from '../domain/cefr.js';
import { DAILY_GOAL_CHOICES, EXERCISE_ORDER, EXERCISE_SHORT_LABELS, EXERCISE_TYPES, MATCH_PAIRS_PER_BOARD, SESSION_SIZES, STUDY_GROUP_LABELS, STUDY_GROUP_ORDER } from '../domain/study-config.js';
import { buildExercisePlan, countStudyGroups, enabledStudyGroups, exercisePoolAvailability, selectPrioritySession, studyGroupCandidates } from '../domain/study-plan.js';
import { summarizeAvailability } from '../domain/availability-report.js';
import { sanitizeDailyGoal } from '../domain/study-goal.js';
import { formatClock, sessionTimeLimit } from '../domain/timer-and-progress.js';
import { availabilityReasonLabel, formatCount, translateUiText } from '../i18n/english-ui.js';
import { sanitizeStudyConfig, saveStudyConfig } from '../storage/study-settings.js';

export function createStudyConfigView({ storage, state, data, actions }) {
  const isEnglish = () => state.language === 'en';

  function priorityPool(poolIds = null) {
    const config = state.studyConfig;
    // The enabled groups are a four-item answer. They used to be learned by
    // starting a whole priority session — a full scan of the deck — and reading
    // its result, on every redraw of the study panel.
    const enabled = enabledStudyGroups(config.groups);
    // The full union is what the interface reports as eligible, so it is
    // counted from the same buckets the session draws from.
    const buckets = studyGroupCandidates(data.cefrDeck(), state.progress);
    if (poolIds) {
      for (const group of STUDY_GROUP_ORDER) {
        buckets[group] = buckets[group].filter(item => poolIds.has(item.progress.id));
      }
    }
    // Counts describe the current filter: a group that is switched off reports no
    // eligible words, so the panel can never promise words a session will not use.
    const activeBuckets = {};
    for (const group of STUDY_GROUP_ORDER) {
      activeBuckets[group] = enabled.includes(group) ? buckets[group] : [];
    }
    const counts = countStudyGroups(activeBuckets);
    const uniqueItems = [];
    const seen = new Set();
    for (const group of enabled) {
      for (const item of buckets[group]) {
        if (seen.has(item.progress.id)) continue;
        seen.add(item.progress.id);
        uniqueItems.push(item);
      }
    }
    return { counts, enabled, items: uniqueItems };
  }

  function exerciseAvailabilityMarkup(pool) {
    return EXERCISE_ORDER.map(type => {
      const available = exercisePoolAvailability(pool.items, data.cefrDeck(), type);
      const enabled = state.studyConfig.exercises[type];
      const usable = type === EXERCISE_TYPES.MATCH
        ? Math.floor(available / MATCH_PAIRS_PER_BOARD)
        : available;
      const unit = type === EXERCISE_TYPES.MATCH ? 'cặp' : 'từ';
      const unavailable = available === 0;
      // Same reasoning as the CEFR chips: an exercise type with no eligible cards
      // is still pressable and still records the choice, so it is not disabled.
      return `<button type="button" class="chip chip--exercise ${enabled ? 'is-on' : ''} ${unavailable ? 'is-unavailable' : ''}" data-exercise="${type}" aria-pressed="${enabled}">
        <span class="chip-label">${escapeHtml(EXERCISE_SHORT_LABELS[type])}</span>
        <span class="chip-count">${available} ${unit}${type === EXERCISE_TYPES.MATCH ? ` · ${usable} bàn` : ''}</span>
      </button>`;
    }).join('');
  }

  // The learner's level choice is read from one place so the panel, the session
  // and the empty states can never disagree about which words are in scope.
  function cefrSummary() {
    const counts = data.cefrLevelCounts();
    const senseCounts = data.cefrSenseCounts();
    const selected = selectedCefrLevels(state.cefrSelection);
    // Eligible headwords are counted with the same authoritative filter the
    // sessions use; senses are counted separately because a multi-sense
    // headword contributes one sense per level it has a sense in.
    const eligible = filterVocabularyByCefr(data.deck, state.cefrSelection).length;
    const eligibleSenses = selected.reduce((total, level) => total + (senseCounts[level] || 0), 0);
    return { counts, senseCounts, selected, eligible, eligibleSenses, total: data.deck.length };
  }

  // The CEFR panel is rendered in the learner's language directly: its counts and
  // the "x/y eligible" line are dynamic, so the post-render translator cannot map
  // them string-by-string.
  function cefrText(vi, en) {
    return isEnglish() ? en : vi;
  }

  function cefrLevelLabel(level) {
    if (level === CEFR_UNCLASSIFIED) return cefrText('Chưa phân loại', 'Unclassified');
    return cefrText(CEFR_LABELS[level] || level, CEFR_LABELS_EN[level] || level);
  }

  function cefrEmptyMessage() {
    const { selected, eligible } = cefrSummary();
    if (!selected.length) return cefrText(
      'Bạn đang tắt tất cả mức CEFR nên không có từ nào vào phiên. Hãy bật lại một mức.',
      'Every CEFR level is switched off, so no word can enter a session. Switch one back on.');
    if (!eligible) return cefrText(
      'Không có từ nào ở các mức CEFR đang chọn. Hãy mở thêm một mức (A1–C2 hoặc Chưa phân loại).',
      'No word belongs to the CEFR levels you selected. Open one more level (A1–C2 or Unclassified).');
    return cefrText(
      'Không có từ nào thuộc nhóm đang bật trong các mức CEFR đã chọn. Hãy bật thêm nhóm từ, đổi trọng tâm hoặc mở thêm mức CEFR.',
      'No word of the enabled groups falls inside the selected CEFR levels. Enable another group, change the focus, or open one more level.');
  }

  function cefrChipMarkup({ prefix = 'priority' } = {}) {
    const { counts, senseCounts, selected, eligible, eligibleSenses, total } = cefrSummary();
    // The filter narrows the deck, so it must say how much it is hiding. Both
    // numbers come from the same populations the session uses.
    const hidden = Math.max(0, total - eligible);
    const chips = CEFR_SELECTOR_OPTIONS.map(level => {
      const pressed = level === CEFR_UNCLASSIFIED ? state.cefrSelection.unclassified : state.cefrSelection.levels.includes(level);
      const label = cefrLevelLabel(level);
      const count = counts[level] || 0;
      // No aria-disabled here. A zero word count does not make this chip
      // inoperable - pressing it still changes the selection and persists - so
      // announcing it as disabled told assistive technology the opposite of the
      // truth. The dashed border and the "0 từ" count carry that meaning visually,
      // and they always had it; this attribute added nothing but a false claim.
      return `<button type="button" class="chip ${pressed ? 'is-on' : ''} ${count ? '' : 'is-unavailable'}" data-cefr="${level}" aria-pressed="${pressed}">
        <span class="chip-label">${escapeHtml(label)}</span>
        <span class="chip-count">${count} ${cefrText('từ', 'words')} · ${senseCounts[level] || 0} ${cefrText('nghĩa', 'senses')}</span>
      </button>`;
    }).join('');
    const selectedLabel = selected.length
      ? selected.map(level => cefrLevelLabel(level)).join(', ')
      : cefrText('không mức nào', 'none');
    const emptyHint = selected.length ? '' : `<p class="config-hint">${cefrText(
      'Đang tắt hết mức nên không phiên học nào có từ. Ứng dụng không tự bật lại mức bạn đã tắt.',
      'Every level is off, so no session can draw a word. The app will not switch a level back on for you.')}</p>`;
    return `<fieldset class="config-block">
        <legend>${cefrText('Mức CEFR được học', 'CEFR levels to study')}</legend>
        <div class="chip-row chip-row--wrap" id="${prefix}-cefr">${chips}</div>
        <p class="config-hint">${cefrText(
          'Bộ lọc chỉ thu hẹp tập từ được rút ra cho phiên học. Lịch ôn, trạng thái từ và tiến độ không đổi: từ bị ẩn vẫn ở đúng trạng thái và quay lại ngay khi bạn bật lại mức của nó.',
          'The filter only narrows the words drawn for a session. Review schedule, word state and progress do not change: a hidden word keeps its state and comes back as soon as you switch its level on again.')} ${cefrText(
          'Từ bạn tự đánh dấu <strong>Yêu thích</strong> luôn học được, kể cả khi nằm ngoài các mức đang chọn.',
          'A word you starred as a <strong>favourite</strong> always stays studyable, even outside the selected levels.')}</p>
        <p class="config-hint" id="${prefix}-cefr-help" role="status" aria-live="polite">${cefrText(
          `Đang chọn: ${escapeHtml(selectedLabel)} · ${formatCount(eligible)}/${formatCount(total)} từ trọng tâm đủ điều kiện · ${formatCount(eligibleSenses)} nghĩa.`,
          `Selected: ${escapeHtml(selectedLabel)} · ${formatCount(eligible)}/${formatCount(total)} focus words eligible · ${formatCount(eligibleSenses)} senses.`)}${hidden > 0 ? (isEnglish()
          ? ` ${formatCount(hidden)} words are hidden by this level filter; their progress and review dates are untouched.`
          : ` ${formatCount(hidden)} từ đang bị bộ lọc mức ẩn khỏi phiên học; tiến độ và lịch ôn của chúng không đổi.`) : ''}</p>
        ${emptyHint}
      </fieldset>`;
  }

  function studyConfigMarkup({ prefix = 'priority', compact = false } = {}) {
    const pool = priorityPool();
    const counts = pool.counts;
    const groups = STUDY_GROUP_ORDER.map(group => {
      const enabled = state.studyConfig.groups[group];
      return `<button type="button" class="chip chip--group ${enabled ? 'is-on' : ''}" data-group="${group}" aria-pressed="${enabled}">
        <span class="chip-label">${escapeHtml(STUDY_GROUP_LABELS[group])}</span>
        <span class="chip-count">${counts[group]} từ</span>
      </button>`;
    }).join('');
    const focus = STUDY_GROUP_ORDER.map(group => {
      const enabled = state.studyConfig.groups[group];
      const active = state.studyConfig.focus === group && enabled;
      return `<button type="button" class="seg ${active ? 'is-on' : ''}" data-focus="${group}" aria-pressed="${active}" aria-describedby="${prefix}-focus-help" title="${enabled ? '' : (isEnglish() ? 'Enable this group and make it the focus' : 'Bật nhóm này và chọn làm trọng tâm')}">${escapeHtml(STUDY_GROUP_LABELS[group])}</button>`;
    }).join('');
    const minutes = [0, 10, 15, 20, 30].map(value => `<option value="${value}" ${state.studyConfig.timerMinutes === value ? 'selected' : ''}>${value === 0 ? 'Tự động' : `${value} phút`}</option>`).join('');
    return `
      <fieldset class="config-block">
        <legend>Nhóm từ được phép tham gia</legend>
        <div class="chip-row" id="${prefix}-groups">${groups}</div>
        <p class="config-hint">Tắt một nhóm thì từ của nhóm đó không xuất hiện trong phiên.</p><p class="config-hint">Nhóm có thể giao nhau; mỗi từ chỉ được xếp một lần.</p>
      </fieldset>
      ${cefrChipMarkup({ prefix })}
      <fieldset class="config-block">
        <legend>Nguồn từ của phiên học</legend>
        ${scopeChipsMarkup({ id: `${prefix}-scope` })}
        <p class="config-hint" id="${prefix}-scope-help">${scopeHelpText()}</p>
      </fieldset>
      <fieldset class="config-block">
        <legend>Trọng tâm phiên học</legend>
        <div class="segmented" id="${prefix}-focus" role="group" aria-label="Trọng tâm phiên học">${focus}</div>
        <p class="config-hint" id="${prefix}-focus-help">Trọng tâm chỉ đổi cách phân bổ từ trong tập đã chọn; lịch ôn, độ khó và trạng thái từ không đổi. Chọn trọng tâm của nhóm đang tắt sẽ bật nhóm đó.</p>
      </fieldset>
      <fieldset class="config-block">
        <legend>Dạng bài được phép</legend>
        <div class="chip-row chip-row--wrap" id="${prefix}-exercises">${exerciseAvailabilityMarkup(pool)}</div>
        <p class="config-hint">Bật nhiều dạng bài thì chúng được trộn trong cùng một phiên.</p><p class="config-hint">Dạng bài thiếu dữ liệu sẽ báo rõ số từ phù hợp.</p>
      </fieldset>
      <div class="config-row">
        <label class="config-field" for="${prefix}-size"><span>Số từ mỗi phiên</span>
          <select id="${prefix}-size" class="select">${SESSION_SIZES.map(size => `<option value="${size}" ${state.studyConfig.size === size ? 'selected' : ''}>${size} từ</option>`).join('')}</select>
        </label>
        <label class="config-field" for="${prefix}-goal"><span>${translateUiText('Mục tiêu học mỗi ngày', state.language)}</span>
          <select id="${prefix}-goal" class="select">${DAILY_GOAL_CHOICES.map(value => `<option value="${value}" ${sanitizeDailyGoal(state.studyConfig.dailyGoal) === value ? 'selected' : ''}>${value === 0 ? translateUiText('Không đặt mục tiêu', state.language) : `${value} ${translateUiText('từ / ngày', state.language)}`}</option>`).join('')}</select>
        </label>
        <div class="config-field">
          <label class="switch-row" for="${prefix}-timed"><span>Bấm giờ như bài kiểm tra</span>
            <span class="switch"><input type="checkbox" id="${prefix}-timed" ${state.studyConfig.timed ? 'checked' : ''} aria-describedby="${prefix}-timer-help"><span aria-hidden="true"></span></span>
          </label>
          <label class="config-field config-field--inline" for="${prefix}-minutes"><span>Thời lượng</span>
            <select id="${prefix}-minutes" class="select" ${state.studyConfig.timed ? '' : 'disabled'}>${minutes}</select>
          </label>
          <p class="config-hint" id="${prefix}-timer-help">Hết giờ, câu chưa trả lời được tính là bỏ trống, không bị chấm sai và không đổi lịch ôn.</p>
        </div>
      </div>${compact ? '' : ''}`;
  }

  function prioritySummaryMarkup() {
    const config = state.studyConfig;
    const selection = selectPrioritySession(data.cefrDeck(), state.progress, {
      groups: config.groups,
      focus: config.focus,
      size: config.size
    });
    const plan = buildExercisePlan(selection.items, { exercises: config.exercises, vocabulary: data.cefrDeck() });
    const words = plan.turns.reduce((total, turn) => total + (turn.type === EXERCISE_TYPES.MATCH ? turn.items.length : 1), 0);
    const plannedTurns = plan.turns.length;
    const limit = sessionTimeLimit(words, config);
    const eligible = selection.uniqueTotal;
    if (!eligible) {
      return {
        html: `<div class="priority-empty" role="status"><strong>Không có từ nào để học với bộ lọc hiện tại</strong><span>${escapeHtml(cefrEmptyMessage())}</span><span>Ứng dụng không tự chọn mức CEFR hay nhóm khác thay bạn.</span></div>`,
        disabled: true,
        words: 0,
        turns: 0
      };
    }
    // WHY THESE WORDS ARE OUT. The planner drops a word when no enabled
    // exercise can be built for it, and it also drops a word that could have
    // been matched but did not get a board. Saying only the count leaves the
    // learner with nothing to act on, so the summary names the missing
    // requirement, grouped: "3 words need an example sentence" is a data
    // problem the learner can see; "3 words have no exercise type" is not.
    //
    // The heading is deliberately neutral. The groups below mix two kinds of
    // drop -- a word with no usable exercise, and a word the board had no
    // room for -- so a heading that said "no usable exercise" would be false
    // for the second kind, where the exercise type IS usable. Each line
    // names its own reason instead.
    //
    // The reason is computed from the same rules the planner used, so the
    // explanation cannot disagree with the drop.
    const blockedGroups = summarizeAvailability(
      plan.dropped,
      data.cefrDeck(),
      EXERCISE_ORDER.filter(type => config.exercises?.[type] === true)
    );
    const blockedNote = blockedGroups.length
      ? `<div class="priority-blocked" role="note"><span>${escapeHtml(isEnglish()
        ? 'These eligible words were left out of this session:'
        : 'Các từ đủ điều kiện sau không vào phiên này:')}</span><ul>${blockedGroups.map(group => {
        // Each label is translated on its own, BEFORE the join and the
        // parentheses. The shell localises a text node as a whole, so a node
        // reading "(Điền câu)" has no dictionary entry and the Vietnamese
        // label survives on an English page.
        const types = group.types
          .map(type => translateUiText(EXERCISE_SHORT_LABELS[type], state.language))
          .filter(Boolean)
          .join(', ');
        return `<li>${escapeHtml(formatCount(group.count))} ${escapeHtml(isEnglish() ? 'word(s) — ' : 'từ — ')}${escapeHtml(availabilityReasonLabel(group.reason, state.language))}${types ? ` <small>(${escapeHtml(types)})</small>` : ''}</li>`;
      }).join('')}</ul></div>`
      : '';

    if (!plannedTurns) {
      return {
        html: `<div class="priority-empty" role="status"><strong>Dạng bài đang bật chưa có dữ liệu phù hợp</strong><span>${plan.dropped.length} từ đủ điều kiện nhưng không dạng bài nào dùng được.</span><span>Ví dụ: “Điền từ vào câu” cần câu ví dụ có sẵn cho đúng từ đó.</span>${blockedNote}</div>`,
        disabled: true,
        words: 0,
        turns: 0
      };
    }
    const newWords = selection.items.filter(item => item.progress.state === STATES.NEW).length;
    return {
      html: `<div class="priority-summary" role="status" aria-live="polite">
        <span>${eligible} từ đủ điều kiện</span>
        <span>${words} từ trong phiên</span>
        <span>${plannedTurns} lượt</span>
        ${newWords ? `<span>${newWords} từ mới</span>` : ''}
        ${plan.dropped.length ? `<span class="is-warning">${plan.dropped.length} từ không có dạng bài phù hợp</span>` : ''}
        ${config.timed ? `<span>Giới hạn ${formatClock(limit)}</span>` : ''}
      </div>
      ${blockedNote}`,
      disabled: false,
      words,
      turns: plannedTurns
    };
  }

  function configEffectiveMarkup() {
    const groups = STUDY_GROUP_ORDER.filter(group => state.studyConfig.groups[group]);
    const exercises = EXERCISE_ORDER.filter(type => state.studyConfig.exercises[type]);
    const focusLabel = STUDY_GROUP_LABELS[state.studyConfig.focus];
    return `<div class="effective-chip" data-effective="focus">Trọng tâm: ${escapeHtml(focusLabel)}</div>
      <div class="effective-chip" data-effective="groups">${groups.length} nhóm · ${groups.map(group => escapeHtml(STUDY_GROUP_LABELS[group])).join(' · ')}</div>
      <div class="effective-chip" data-effective="exercises">${exercises.length} dạng bài đang bật</div>
      <div class="effective-chip" data-effective="size">${state.studyConfig.size} từ / phiên</div>
      <div class="effective-chip" data-effective="timer">${state.studyConfig.timed ? `Bấm giờ · ${formatClock(sessionTimeLimit(state.studyConfig.size, state.studyConfig))}` : 'Không bấm giờ'}</div>`;
  }

  // The study scope is a study source, not a study filter: words-only stops the
  // phrase bank from entering a session, and it must be reachable without
  // opening the advanced panel, because a learner who never opens it would keep
  // a setting they cannot see. It is exposed on the study home and in Settings.
  function scopeChipsMarkup({ id = 'scope', label = 'Nguồn từ của phiên học' } = {}) {
    const wordCount = formatCount(data.cefrDeck().length);
    const phraseCount = formatCount(filterPhrasesByCefr(data.phrases, state.cefrSelection).length);
    return `<div class="chip-row" id="${id}" role="group" aria-label="${escapeHtml(label)}">
      ${[['words-phrases', 'Từ + cụm từ', `${wordCount} từ · ${phraseCount} cụm`, 'Phiên học gồm từ vựng và kho cụm từ (mặc định).'],
         ['words', 'Chỉ từ vựng', `${wordCount} từ`, 'Phiên học chỉ dùng từ vựng; kho cụm từ được giữ nguyên nhưng không vào phiên.']]
        .map(([value, text, count, hint]) => `<button type="button" class="chip ${state.studyConfig.scope === value ? 'is-on' : ''}" data-scope="${value}" aria-pressed="${state.studyConfig.scope === value}" title="${escapeHtml(hint)}">
          <span class="chip-label">${escapeHtml(text)}</span>
          <span class="chip-count">${escapeHtml(count)}</span>
        </button>`).join('')}
    </div>`;
  }

  function scopeHelpText() {
    return state.studyConfig.scope === 'words'
      ? 'Đang chỉ học từ vựng. Kho cụm từ vẫn còn nguyên trong mục Cụm từ, kèm tiến độ riêng; đổi lại lựa chọn này để học cùng lúc.'
      : 'Phiên học dùng cả từ vựng và cụm từ. Mỗi cụm từ vẫn theo đúng mức CEFR của chính nó và bộ lọc mức ở trên.';
  }

  function bindStudyScope(container, { onChanged = null } = {}) {
    container.querySelectorAll('[data-scope]').forEach(button => {
      button.addEventListener('click', () => {
        const scope = button.dataset.scope;
        if (!actions.setStudyScope(scope)) return;
        if (onChanged) onChanged();
        container.querySelectorAll(`[data-scope="${scope}"]`).forEach(node => node.focus({ preventScroll: true }));
      });
    });
  }

  function bindStudyConfig(container, { prefix = 'priority', onRefresh = null } = {}) {
    const redraw = () => {
      if (onRefresh) { onRefresh(); return; }
      const configHost = container.querySelector(`#${prefix}-config`);
      const summaryHost = container.querySelector('#priority-summary');
      const effectiveHost = container.querySelector('#priority-effective');
      if (configHost) configHost.innerHTML = studyConfigMarkup({ prefix });
      if (effectiveHost) effectiveHost.innerHTML = configEffectiveMarkup();
      if (summaryHost) {
        const summary = prioritySummaryMarkup();
        summaryHost.innerHTML = summary.html;
        container.querySelectorAll('[data-session="priority"]').forEach(button => {
          // Kept operable on purpose: a disabled button gives a click that does
          // nothing, which reads as a broken app. The reason is attached through
          // aria-describedby and is also stated when the button is activated.
          if (summary.disabled) button.dataset.blocked = 'true';
          else delete button.dataset.blocked;
        });
      }
      bindStudyConfig(container, { prefix, onRefresh });
    };
    container.querySelectorAll('[data-group]').forEach(button => {
      button.addEventListener('click', () => {
        const group = button.dataset.group;
        const next = { ...state.studyConfig.groups, [group]: !state.studyConfig.groups[group] };
        if (!STUDY_GROUP_ORDER.some(key => next[key])) {
          actions.toast('Cần giữ ít nhất một nhóm từ trong phiên.');
          return;
        }
        state.studyConfig = sanitizeStudyConfig({ ...state.studyConfig, groups: next });
        if (!state.studyConfig.groups[state.studyConfig.focus]) {
          state.studyConfig.focus = STUDY_GROUP_ORDER.find(key => state.studyConfig.groups[key]);
        }
        if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-group="${group}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-focus]').forEach(button => {
      button.addEventListener('click', () => {
        const group = button.dataset.focus;
        const wasEnabled = state.studyConfig.groups[group];
        state.studyConfig = sanitizeStudyConfig({ ...state.studyConfig, groups: { ...state.studyConfig.groups, [group]: true }, focus: group });
        if (!wasEnabled) actions.toast(isEnglish() ? 'Enabled this word group and made it the session focus.' : 'Đã bật nhóm từ và chọn làm trọng tâm phiên học.');
        if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-focus="${state.studyConfig.focus}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-cefr]').forEach(button => {
      button.addEventListener('click', () => {
        const level = button.dataset.cefr;
        state.cefrSelection = toggleCefrLevel(state.cefrSelection, level);
        if (!saveCefrSelection(state.cefrSelection, storage)) actions.toast('Không thể lưu bộ lọc CEFR.', 'error');
        redraw();
        container.querySelector(`[data-cefr="${level}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-scope]').forEach(button => {
      button.addEventListener('click', () => {
        if (!actions.setStudyScope(button.dataset.scope)) return;
        redraw();
        container.querySelector(`[data-scope="${button.dataset.scope}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-exercise]').forEach(button => {
      button.addEventListener('click', () => {
        const type = button.dataset.exercise;
        const next = { ...state.studyConfig.exercises, [type]: !state.studyConfig.exercises[type] };
        if (!EXERCISE_ORDER.some(key => next[key])) {
          actions.toast('Cần giữ ít nhất một dạng bài.');
          return;
        }
        state.studyConfig = sanitizeStudyConfig({ ...state.studyConfig, exercises: next });
        if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-exercise="${type}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelector(`#${prefix}-size`)?.addEventListener('change', event => {
      state.studyConfig.size = Number(event.target.value);
      if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
    container.querySelector(`#${prefix}-goal`)?.addEventListener('change', event => {
      // The goal is a stored study-config field: sanitize on the way in so a
      // clamped or non-numeric choice can never produce an invalid config.
      const goal = sanitizeDailyGoal(Number(event.target.value));
      state.studyConfig = sanitizeStudyConfig({ ...state.studyConfig, dailyGoal: goal });
      if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
      container.querySelector(`#${prefix}-goal`)?.focus({ preventScroll: true });
    });
    container.querySelector(`#${prefix}-timed`)?.addEventListener('change', event => {
      state.studyConfig.timed = event.target.checked;
      if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
    container.querySelector(`#${prefix}-minutes`)?.addEventListener('change', event => {
      state.studyConfig.timerMinutes = Number(event.target.value);
      if (!saveStudyConfig(state.studyConfig, storage)) actions.toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
  }


  return {
    bindStudyConfig,
    bindStudyScope,
    cefrEmptyMessage,
    configEffectiveMarkup,
    prioritySummaryMarkup,
    scopeChipsMarkup,
    scopeHelpText,
    studyConfigMarkup
  };
}
