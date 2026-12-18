// Learn and session rendering.
//
// Moved out of createApp: the Learn home (the priority panel, the recommendation, the sprint banner, the
// study-goal cards and the quick sessions), the flashcard for every turn kind (the first-look introduction,
// the choice, spelling and flashcard questions, the matching board, the answer feedback and the
// hand-off strip), the matching feedback, the session timer row, the pending-skip chips, and the session
// summary. Behaviour is unchanged.
//
// What this module owns: markup and the DOM bindings of these views. It never owns the state. Every
// value it reads or writes goes through `state` (accessors over the live bindings in createApp), every
// derived value through `data`, and every transition (start, answer, skip, finish, navigate) through
// `actions`. The grading, scheduling and session transitions stay in createApp (main.js), and the timer and
// matching state stay in the session controller (session-controller.js).
//
// Tests: tests/learn-view.test.mjs (flashcards, feedback, matching, summaries, timer row and bindings).

import { MODES, sessionModeLabel, stateLabel } from '../core/constants.js';
import { escapeHtml } from '../core/state-and-storage.js';
import { handOffForDisplay } from '../domain/masks.js';
import { entryCefrBadgesHtml } from '../domain/cefr.js';
import { examplesFor } from '../domain/question-builder.js';
import { consolidationResultNote, consolidationTurnNote, matchFirstLookPairs, selectSprintSession, sprintEligibleCount } from '../domain/session-plan.js';
import { missedExerciseMap, missedTurnSummary, missedWordIds } from '../domain/session-results.js';
import { EXERCISE_LABELS, EXERCISE_ORDER, EXERCISE_TYPES } from '../domain/study-config.js';
import { BADGE_DEFINITIONS, calculateXp, formatClock, xpLevel } from '../domain/timer-and-progress.js';
import { availabilityReasonLabel, formatCount, reviewExerciseNotice, reviewOmittedNotice } from '../i18n/english-ui.js';
import { MEANING_MODES } from '../storage/study-settings.js';
import { exampleHtml, formatDuration, formatNextReview, vocabularyMetadataHtml } from '../ui/format.js';
import { iconMarkup, recommendedSession } from '../ui/icons.js';
import { speaksEnglish } from '../domain/pronunciation.js';

export function createLearnView({ state, data, actions }) {
  function renderLearn(container) {
    if (state.session?.length) { renderFlashcard(container); return; }
    if (state.sessionSummary) { renderSummary(container); return; }
    const currentStats = data.studyStats();
    const xp = calculateXp({ progressMap: state.progress, history: state.history });
    const level = xpLevel(xp);
    // The recommendation must describe the pool the button actually starts: if
    // every due card sits outside the selected levels, "due" would open an empty
    // session while eligible words exist.
    // The level filter narrows the deck, so every count that promises what a
    // session will contain is computed from that same narrowed pool.
    const cefrPoolIds = data.studyPoolIds();
    const poolSummary = data.poolStats(cefrPoolIds);
    const suggestion = recommendedSession(poolSummary);
    const hasDue = suggestion === 'due';
    const suggestionTitle = hasDue ? `${poolSummary.due} từ đang đến hạn` : 'Bắt đầu với một phiên ngắn';
    const suggestionText = hasDue
      ? 'Ôn các thẻ đã đến lịch trước; phiên này không kéo thẻ tương lai lên sớm.'
      : 'Phiên 10 thẻ ưu tiên mục cần củng cố, rồi chuyển sang các thẻ khác.';
    // A starred word outside the selected levels stays starred but cannot enter
    // a session: the card counts the eligible ones and names the rest, instead
    // of promising a session it would refuse to open.
    const eligibleFavorites = [...state.favorites].filter(id => cefrPoolIds.has(id));
    const hiddenFavorites = state.favorites.size - eligibleFavorites.length;
    const favoritesDescription = state.favorites.size
      ? (hiddenFavorites
        ? `${formatCount(hiddenFavorites)} từ yêu thích nằm ngoài mức CEFR đang chọn nên không vào phiên.`
        : 'Ôn lại những từ bạn đã đánh dấu.')
      : 'Đánh dấu từ bằng ngôi sao trong Tra cứu để tạo danh sách.';
    // Sprint banner reports the real pool and the real queue: the eligible count is
    // the whole pool, and the queue is min(pool, the learner's configured size).
    const sprintTarget = state.prefs.sessionSize;
    const sprintPool = sprintEligibleCount(data.cefrDeck(), state.progress);
    const sprintCandidates = selectSprintSession(data.cefrDeck(), state.progress, { size: sprintTarget });
    const sprintQueued = sprintCandidates.length;
    const summary = data.studyPanel.prioritySummaryMarkup();
    // The priority panel is the primary entry point, so its summary is computed
    // once here and reused by the start button's disabled state.
    container.innerHTML = `
      <div class="page-header page-header--hero">
        <div>
          <span class="eyebrow eyebrow--brand">Chuyên Anh · ôn thi vào 10</span>
          <h1>Học từ vựng theo trọng tâm của bạn</h1>
          <p>Chọn nhóm từ, trọng tâm và dạng bài trước khi bắt đầu. Lịch ôn cách quãng giữ nguyên quy tắc hiện có.</p>
        </div>
        <div class="hero-metrics" role="group" aria-label="Tóm tắt tiến độ">
          <div class="hero-metric"><strong>${poolSummary.due}</strong><span>Đến hạn</span></div>
          <div class="hero-metric"><strong>${currentStats.accuracy}%</strong><span>Chính xác</span></div>
          <div class="hero-metric"><strong>${state.streak.current}</strong><span>Ngày liên tiếp</span></div>
          <div class="hero-metric"><strong>${xp}</strong><span>XP · cấp ${level.level}</span></div>
        </div>
      </div>

      <section class="priority-panel panel" aria-labelledby="priority-title">
        <div class="panel-head">
          <div>
            <h2 id="priority-title">Phiên ưu tiên</h2>
            <p class="panel-sub">Chọn nhóm từ, trọng tâm và dạng bài. Cấu hình bên dưới áp dụng đúng cho phiên bạn bắt đầu.</p>
          </div>
          <div class="priority-head-actions">
            <button class="btn primary" data-session="priority" aria-describedby="priority-summary" ${summary.disabled ? 'data-blocked="true"' : ''}>${iconMarkup('target')}Bắt đầu phiên ưu tiên</button>
            <button class="btn" data-session="flagged">${iconMarkup('flag')}Học từ khó (${state.flagged.size})</button>
          </div>
        </div>
        <div class="panel-body">
          <div id="priority-summary" tabindex="-1">${summary.html}</div>
          <div class="config-effective" id="priority-effective">${data.studyPanel.configEffectiveMarkup()}</div>
          <details class="config-details" id="priority-details">
            <summary>Điều chỉnh nhóm từ, trọng tâm, dạng bài và thời gian</summary>
            <div id="priority-config">${data.studyPanel.studyConfigMarkup({ prefix: 'priority' })}</div>
            <p class="config-note">Trọng tâm chỉ đổi cách phân bổ từ trong phiên.</p>
            <p class="config-note">Nhóm có thể giao nhau nhưng mỗi từ chỉ vào phiên một lần; lịch ôn và trạng thái từ không đổi.</p>
            <p class="config-note"><button class="btn subtle small" data-view-link="settings">Mở trong Cài đặt</button></p>
          </details>
        </div>
      </section>

      <section class="study-recommendation" aria-labelledby="recommendation-title">
        <div class="recommendation-copy">
          <span class="eyebrow">Gợi ý tiếp theo</span>
          <h2 id="recommendation-title">${suggestionTitle}</h2>
          <p>${suggestionText}</p>
          <button class="btn primary" data-session="${suggestion}">${iconMarkup('arrow')}${hasDue ? 'Ôn từ đến hạn' : 'Bắt đầu học 10 từ'}</button>
        </div>
        <div class="recommendation-mark" aria-hidden="true">
          ${iconMarkup(hasDue ? 'clock' : 'bolt')}<strong>${hasDue ? currentStats.due : 10}</strong><span>${hasDue ? 'TỪ ĐẾN HẠN' : 'TỪ / PHIÊN'}</span>
        </div>
      </section>
      <section class="sprint-banner" aria-labelledby="sprint-title">
        <div style="flex:1">
          <span class="sprint-badge">HỌC CẤP TỐC</span>
          <h2 id="sprint-title" style="margin:8px 0 4px">Học cấp tốc · ${sprintQueued} từ / phiên</h2>
          <p style="margin:0;color:var(--muted);font-size:.82rem">Xếp ${sprintQueued} từ ưu tiên: đến hạn, từ yếu, rồi từ mới — mỗi từ được hỏi ở mức bạn đã chứng minh và nhắc lại một lượt sau vài thẻ nếu chưa vững.</p>
          <p class="sprint-longdesc" style="margin:6px 0 0;font-size:.75rem;color:var(--faint)">Cấp tốc giữ nguyên khối lượng từ bạn đã chọn trong Cài đặt (${sprintTarget} từ/phiên) và không cắt bớt kho từ. Thay vì hỏi mọi từ theo cùng một kiểu, mỗi từ được hỏi ở mức phù hợp với những gì bạn đã nhớ (nhận diện → gợi nhớ ngược → chính tả); từ mới hoặc từ vừa sai được nhắc lại một lượt sau ít nhất ba thẻ khác. Lượt nhắc lại không tính vào độ chính xác lần đầu hay lịch ôn. Thoát giữa chừng vẫn giữ tiến độ đã lưu.</p>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" data-session="sprint">${iconMarkup('bolt')}Bắt đầu học cấp tốc</button>
            <span id="sprint-pool" style="align-self:center;font-size:.75rem;color:var(--muted)">${sprintPool} từ đủ điều kiện · xếp ${sprintQueued} · ${currentStats.due} đến hạn · ${currentStats.weak} từ yếu</span>
          </div>
        </div>
        <div class="recommendation-mark" aria-hidden="true" style="min-width:80px;text-align:center">
          ${iconMarkup('bolt')}<strong>${sprintQueued}</strong><span>TỪ / PHIÊN</span>
        </div>
      </section>
      <section class="study-section" aria-labelledby="study-goals-title">
        <div class="study-section-heading"><h2 id="study-goals-title">Học theo mục tiêu</h2><p>Chọn nhóm từ bạn muốn tập trung hôm nay.</p></div>
        <div class="scope-bar">
          <span class="scope-bar-label">Nguồn từ</span>
          ${data.studyPanel.scopeChipsMarkup({ id: 'learn-scope' })}
          <p class="config-hint" id="learn-scope-help">${data.studyPanel.scopeHelpText()}</p>
        </div>
        <div class="session-grid session-grid--focus">
          ${sessionCard('due', 'clock', 'Đến hạn hôm nay', 'Ôn các từ đã đến lịch xem lại.', `${currentStats.due} từ`)}
          ${sessionCard('weak', 'target', 'Từ yếu', 'Tập trung vào những từ thường sai.', `${currentStats.weak} từ`)}
          ${sessionCard('new', 'spark', 'Từ mới', 'Xem nghĩa trước, rồi tự nhớ lại.', `${currentStats.new} từ`)}
          ${sessionCard('favorites', 'star', 'Yêu thích', favoritesDescription, `${formatCount(eligibleFavorites.length)} từ`)}
        </div>
      </section>
      <section class="study-section" aria-labelledby="study-modes-title">
        <div class="study-section-heading"><div><h2 id="study-modes-title">Khám phá & phiên nhanh</h2><p>Trộn cả kho từ hoặc chọn một phiên ngắn theo thời gian bạn có.</p></div></div>
        <div class="session-grid session-grid--quick">
          ${sessionCard('random', 'shuffle', 'Ngẫu nhiên', 'Trộn các trạng thái trong phạm vi mức đang chọn.', `${formatCount(data.cefrDeck().length)} từ đủ điều kiện`)}
          ${sessionCard('quick10', 'bolt', 'Nhanh 10 từ', 'Một phiên ngắn để bắt đầu.', '10 từ')}
          ${sessionCard('quick20', 'layers', '20 từ', 'Phiên vừa phải cho một lượt ôn.', '20 từ')}
          ${sessionCard('quick30', 'arrow', '30 từ', 'Phiên dài hơn để luyện tập trung.', '30 từ')}
        </div>
      </section>
      <section class="panel learning-principles"><div class="panel-heading">Ba nguyên tắc học</div><div class="panel-body info-grid">
        <div class="info-item"><span class="info-icon">${iconMarkup('brain')}</span><div><b class="info-title">Gợi nhớ chủ động</b><span>Tự nhớ trước khi xem đáp án.</span></div></div>
        <div class="info-item"><span class="info-icon">${iconMarkup('repeat')}</span><div><b class="info-title">Ôn cách quãng</b><span>Từ sai gặp lại sớm; từ đúng giãn dần.</span></div></div>
        <div class="info-item"><span class="info-icon">${iconMarkup('interleave')}</span><div><b class="info-title">Đan xen</b><span>Đổi dạng câu hỏi để luyện linh hoạt.</span></div></div>
      </div></section>
    `;
    container.querySelectorAll('[data-session]').forEach(button => button.addEventListener('click', () => {
      if (button.dataset.session === 'priority') { actions.startPrioritySession(); return; }
      if (button.dataset.session === 'flagged') { actions.startPrioritySession({ poolIds: state.flagged, mode: 'flagged' }); return; }
      actions.startSession(button.dataset.session);
    }));
    container.querySelectorAll('[data-view-link]').forEach(button => button.addEventListener('click', () => {
      state.view = button.dataset.viewLink;
      state.sessionSummary = null;
      actions.renderShell();
    }));
    data.studyPanel.bindStudyConfig(container.querySelector('.priority-panel'), { prefix: 'priority' });
    data.studyPanel.bindStudyScope(container, { onChanged: () => actions.renderShell() });
  }

  function sessionCard(id, iconName, title, description, count) {
    return `<button class="session-card" data-session="${id}"><span class="session-icon">${iconMarkup(iconName)}</span><span class="session-card-title">${escapeHtml(title)}</span><span class="session-card-description">${escapeHtml(description)}</span><span class="session-count">${escapeHtml(count)}</span></button>`;
  }

  function matchFirstLookBody(item) {
    const pairs = matchFirstLookPairs(item);
    const rows = pairs.map(pair => `
              <div class="first-look-row">
                <p class="first-look-word"><span class="vocab-word">${escapeHtml(pair.vocab.word)}</span> <span class="vocab-pos">${escapeHtml(pair.vocab.pos)}</span></p>
                <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(pair.vocab.meaning)}</strong></p>
                ${vocabularyMetadataHtml(pair.vocab)}${exampleHtml(pair.vocab)}
              </div>`).join('');
    return `
            <div class="mode-label">Từ mới · học trước khi nối cặp</div>
            <div class="first-look first-look--board">
              ${rows}
              <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, các từ trên sẽ xuất hiện trong bàn nối cặp.</p>
              <div class="actions"><button class="btn primary" id="start-quiz">Bắt đầu nối cặp <kbd>Enter</kbd></button></div>
            </div>`;
  }

  // The pronunciation control. It is drawn only when the learner turned pronunciation on, and
  // its label names the word it will say, because a row of identical "Hear" buttons in a list
  // tells a screen-reader user nothing about which word each one speaks.
  // The sentence the card prints is the sentence the button speaks: one accessor, so a change
  // to what is displayed can never leave the audio describing a different string.
  function exampleSentence(vocab) {
    return examplesFor(vocab)[0]?.en || '';
  }

  // A feedback panel is written into a container that was already bound, so its buttons are
  // brand-new nodes: binding has to happen at the panel, not only during the card render that
  // ran before the answer. Scoping to the panel also keeps this idempotent — the card's own
  // button, bound once above, is not given a second handler.
  function bindSpeak(scope) {
    if (!state.prefs?.speech || !scope) return 0;
    return actions.bindSpeech?.(scope, button => ({
      word: button.dataset.speakText,
      example: button.dataset.speakExample || ''
    })) || 0;
  }

  function speakButton(text, { example = '', kind = 'word', lang = 'en' } = {}) {
    // `lang` is declared by the question builder (`promptLang` in `domain/masks.js`), not
    // inferred here. Inferring it with `speaksEnglish(text)` tested only for Vietnamese
    // diacritics, and the shipped entry `divide → chia` is a plain-ASCII Vietnamese meaning:
    // a recall prompt of `chia` was therefore drawn as an English-voice button and read out
    // by an `en-*` voice. Absence of a diacritic is not evidence of a language.
    if (!state.prefs?.speech || lang !== 'en' || !speaksEnglish(text)) return '';
    const en = state.language === 'en';
    const label = en ? `Hear: ${text}` : `Nghe phát âm: ${text}`;
    return `<button type="button" class="btn small speak-btn" data-speak="${kind}" data-speak-text="${escapeHtml(text)}"${example ? ` data-speak-example="${escapeHtml(example)}"` : ''} aria-label="${escapeHtml(label)}">${iconMarkup('speaker', 'icon')}<span>${en ? 'Hear' : 'Nghe'}</span></button>`;
  }

  function firstLookBody(item) {
    if (item.match) return matchFirstLookBody(item);
    return `
            <div class="mode-label">Từ mới · học trước khi kiểm tra</div>
            <div class="prompt"><span class="vocab-word">${escapeHtml(item.vocab.word)}</span> ${speakButton(item.vocab.word, { example: exampleSentence(item.vocab) })}</div><div class="sub-prompt"><span class="vocab-pos">${escapeHtml(item.vocab.pos)}</span></div>
            <div class="first-look">
              <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(item.vocab.meaning)}</strong></p>
              ${vocabularyMetadataHtml(item.vocab)}${exampleHtml(item.vocab)}
              <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, từ sẽ được kiểm tra ngay bằng một câu hỏi ngắn.</p>
              <div class="actions"><button class="btn primary" id="start-quiz">Bắt đầu kiểm tra <kbd>Enter</kbd></button></div>
            </div>`;
  }

  function renderTimerRow() {
    const limit = data.sessionControl.limit();
    if (!state.sessionStats?.timed || !limit) return '';
    const left = data.sessionControl.remaining();
    return `<div class="session-timer-row">
      <span class="timer-chip ${left <= 30 ? 'is-low' : ''}" id="session-timer" role="timer" aria-live="off" aria-label="Thời gian còn lại ${formatClock(left)}">${formatClock(left)}</span>
      <span class="timer-track" aria-hidden="true"><span id="session-timer-bar" style="width:${Math.max(0, Math.min(100, left / limit * 100))}%"></span></span>
      <span class="timer-note">Giới hạn ${formatClock(limit)} · câu bỏ trống không bị chấm sai</span>
    </div>`;
  }

  function pendingChips() {
    if (!state.skippedIds.size) return '';
    const chips = [...state.skippedIds].map(id => {
      const entry = data.vocabulary.find(item => item.id === id);
      return `<button type="button" class="pending-chip" data-return-id="${escapeHtml(id)}"><span class="pending-dot" aria-hidden="true"></span>${escapeHtml(entry?.word || id)}<span class="pending-hint">quay lại</span></button>`;
    }).join('');
    return `<div class="pending-row" role="group" aria-label="Câu đã bỏ qua"><span class="pending-label">Đã bỏ qua (${state.skippedIds.size})</span>${chips}</div>`;
  }

  function exerciseNote(item) {
    if (item.practice) return '<p class="turn-note">Luyện lại · lượt này không thay đổi lịch ôn hay độ chính xác lần đầu.</p>';
    if (item.consolidation) return `<p class="turn-note">${escapeHtml(consolidationTurnNote(data.consolidationGap(item)))}</p>`;
    return '';
  }

  function renderMatchBoard(item) {
    const board = data.sessionControl.ensureMatch(item);
    const resolvedIds = new Set(board.turn.pairs.filter(pair => pair.resolved).map(pair => pair.vocab.id));
    const wrong = board.wrongAt && board.wrongSeq ? board.wrongAt : null;
    const words = board.words.map(id => {
      const entry = data.vocabulary.find(candidate => candidate.id === id);
      const selected = board.selectedWord === id;
      const done = resolvedIds.has(id);
      // Only the two tiles of the completed wrong attempt are flashed: the
      // word that was picked and the meaning it was paired with.
      const flashed = wrong && wrong.seq === board.wrongSeq && wrong.word === id;
      return `<button type="button" class="match-tile match-tile--word ${selected ? 'is-selected' : ''} ${done ? 'is-done' : ''} ${flashed ? 'is-wrong' : ''}" data-match-word="${escapeHtml(id)}" aria-pressed="${selected}" ${done ? 'disabled' : ''}><span class="vocab-word">${escapeHtml(entry?.word || '')}</span></button>`;
    }).join('');
    const meanings = board.meanings.map(meaning => {
      const selected = board.selectedMeaning === meaning.id;
      const done = resolvedIds.has(meaning.id);
      const flashed = wrong && wrong.seq === board.wrongSeq && wrong.meaning === meaning.id;
      return `<button type="button" class="match-tile match-tile--meaning ${selected ? 'is-selected' : ''} ${done ? 'is-done' : ''} ${flashed ? 'is-wrong' : ''}" data-match-meaning="${escapeHtml(meaning.id)}" aria-pressed="${selected}" ${done ? 'disabled' : ''}><span class="vocab-meaning">${escapeHtml(meaning.text)}</span></button>`;
    }).join('');
    const solved = board.turn.pairs.filter(pair => pair.resolved).length;
    return `
      <div class="mode-label">Nối cặp · ${solved}/${board.turn.pairs.length} cặp</div>
      <p class="match-hint">Chọn một từ tiếng Anh rồi chọn nghĩa tiếng Việt tương ứng. Có thể dùng Tab và Enter thay cho chuột.</p>
      ${wrong && board.wrongSeq ? `<p class="match-error" role="status">Cặp vừa chọn chưa đúng. Hãy thử cặp khác.</p>` : ''}
      <div class="match-board" role="group" aria-label="Nối từ với nghĩa">
        <div class="match-column" aria-label="Từ tiếng Anh">${words}</div>
        <div class="match-column" aria-label="Nghĩa tiếng Việt">${meanings}</div>
      </div>`;
  }

  function renderFlashcard(container) {
    if (!state.session?.length) { renderLearn(container); return; }
    const item = state.session[0];
    const matchTurn = item.match === true;
    const consolidationTurn = item.consolidation === true;
    const actualGap = consolidationTurn ? data.consolidationGap(item) : null;
    const totalAttempts = state.sessionStats.total + state.sessionStats.practiceTotal + state.sessionStats.consolidationTotal;
    const pending = data.pendingTurnWords(state.session);
    const done = Math.max(0, totalAttempts - pending);
    const percent = totalAttempts ? Math.round(done / totalAttempts * 100) : 0;
    // A revealed answer locks the answer controls; grading then comes from self-assessment.
    const locked = state.answered || state.revealed;
    // A consolidation turn exists to check that the word is retrievable after a
    // gap, so skipping it would silently drop the evidence the turn was queued for.
    const canSkip = !locked && !consolidationTurn && !matchTurn;
    const options = state.question?.options || [];
    const exerciseName = matchTurn ? EXERCISE_TYPES.MATCH : (state.question?.exercise || item.exercise);
    const modeText = matchTurn ? 'Nối cặp'
      : exerciseName === EXERCISE_TYPES.MC4 ? EXERCISE_LABELS[EXERCISE_TYPES.MC4]
        : modeLabel(state.question?.mode);
    const flaggedHere = state.favorites.has(item.vocab.id);
    const handOff = handOffForDisplay(state.lastAnswer, matchTurn ? (item.pairs || []).map(pair => pair.vocab) : [item.vocab]);
    container.innerHTML = `
      <div class="flashcard-wrap">
        <div class="page-header"><div><h1>Phiên học</h1><p>${escapeHtml(sessionModeLabel(state.sessionStats.mode))} · ${state.sessionStats.queued ?? state.sessionStats.total} từ đã xếp · ${state.session.length} lượt còn lại</p></div><button class="btn" id="exit-session">Thoát phiên</button></div>
        <div class="session-progress" aria-label="Tiến độ phiên" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div>
        ${renderTimerRow()}
        ${pendingChips()}
        <article class="flashcard" data-turn-seq="${state.sessionStats.turnSeq || 0}" data-exercise="${escapeHtml(exerciseName || '')}" ${consolidationTurn ? `data-scheduled-gap="${item.scheduledAfter ?? 0}" data-actual-gap="${actualGap}"` : ''}>
          <div class="flashcard-head">
            <span class="card-counter"><b>${Math.min(done + 1, totalAttempts)}</b> / ${totalAttempts} lượt · ${state.session.length} còn lại</span>
            <div class="flashcard-head-actions">
              <span class="card-cefr" role="group" aria-label="${state.language === 'en' ? 'CEFR level of the sense being studied' : 'Mức CEFR của nghĩa đang học'}">${entryCefrBadgesHtml(data.deck.find(entry => entry.id === item.vocab.id) || item.vocab, state.cefrSelection)}</span>
              <span class="state-pill state-${escapeHtml(item.progress.state)}">${escapeHtml(stateLabel(item.progress.state))}</span>
              <button class="fav ${flaggedHere ? 'active' : ''}" id="favorite-card" aria-pressed="${flaggedHere}"><span aria-hidden="true">${flaggedHere ? '★' : '☆'}</span><span class="visually-hidden">${flaggedHere ? 'Bỏ yêu thích' : 'Thêm yêu thích'}</span></button>
              <button class="flag ${state.flagged.has(item.vocab.id) ? 'active' : ''}" id="flag-card" aria-label="${state.flagged.has(item.vocab.id) ? 'Bỏ đánh dấu từ khó' : 'Đánh dấu từ khó'}" aria-pressed="${state.flagged.has(item.vocab.id)}">${iconMarkup('flag')}</button>
              <button class="btn small meaning-toggle ${data.meaningsHidden() ? 'is-hiding' : ''}" id="meaning-toggle" aria-pressed="${data.meaningsHidden()}" title="${data.meaningsHidden() ? 'Đang ẩn nghĩa trước khi trả lời · bấm để hiện' : 'Đang hiện nghĩa trước khi trả lời · bấm để ẩn'}">${iconMarkup(data.meaningsHidden() ? 'eyeOff' : 'eye')}${data.meaningsHidden() ? 'Nghĩa: ẩn' : 'Nghĩa: hiện'}</button>
              <button class="btn small" id="skip-card" ${canSkip ? '' : 'disabled'}>Bỏ qua</button>
            </div>
          </div>
          <div class="flashcard-body">
            ${handOff ? `<div class="handoff-strip" role="status" aria-live="polite"><span class="handoff-mark" aria-hidden="true">${handOff.correct ? '✓' : '✕'}</span>${handOff.word ? `<span><strong class="vocab-word">${escapeHtml(handOff.word)}</strong> · <span class="vocab-meaning">${escapeHtml(handOff.meaning)}</span></span>` : ''}<span class="handoff-note">${handOff.correct ? 'Đã trả lời đúng' : 'Chưa đúng'}</span></div>` : ''}
            ${state.firstLook ? firstLookBody(item) : matchTurn ? `
              ${renderMatchBoard(item)}
              <div id="feedback-area"></div>`
            : `
            <div class="mode-label">${item.practice ? 'Luyện lại · ' : ''}${consolidationTurn ? 'Củng cố · ' : ''}${modeText} · ${escapeHtml(item.vocab.pos)}</div>
            <div class="prompt">${escapeHtml(state.question.prompt)} ${speakButton(String(state.question.prompt || ''), { kind: 'prompt', lang: state.question.promptLang || 'en' })}</div><div class="sub-prompt">${escapeHtml(state.question.subPrompt || '')}</div>
            ${exerciseNote(item)}
            <div id="question-area"></div>
            ${state.question.mode === MODES.FLASHCARD && !state.revealed ? `<div class="flip-hint"><span>Nhấn <kbd>Space</kbd> hoặc bấm nút để lật thẻ</span><button class="btn primary" id="flip-card">Lật thẻ</button></div>` : ''}
            ${state.revealed && !state.answered ? `<div class="reveal"><strong class="vocab-word">${escapeHtml(state.question.answer)}</strong><span>Bạn đã xem đáp án, nên các lựa chọn bên trên đã bị khóa. Hãy tự đánh giá trung thực.</span><div class="actions" style="justify-content:center;margin-top:10px"><button class="btn primary small" id="reveal-correct">Nhớ được</button><button class="btn danger small" id="reveal-wrong">Chưa nhớ</button></div></div>` : ''}
            <div id="feedback-area"></div>`}
          </div>
          <div class="card-footer"><span><span>Đúng ${item.progress.correctCount}</span><span>Sai ${item.progress.wrongCount}</span><span>Khó ${Math.round(item.progress.difficulty * 100)}%</span></span><span>${state.firstLook ? '<kbd>Enter</kbd> bắt đầu kiểm tra' : matchTurn ? 'Nối đủ cặp để tiếp tục' : state.question?.mode === MODES.FLASHCARD && !state.revealed ? '<kbd>Space</kbd> lật thẻ' : consolidationTurn ? 'Lượt củng cố · <kbd>Space</kbd> lật' : '<kbd>Space</kbd> lật · <kbd>Enter</kbd> tiếp'}</span></div>
        </article>
      </div>
    `;
    const meaningToggle = container.querySelector('#meaning-toggle');
    meaningToggle?.addEventListener('click', () => {
      actions.setMeanings(data.meaningsHidden() ? MEANING_MODES.SHOW : MEANING_MODES.HIDE);
    });
    if (state.firstLook) {
      const startButton = container.querySelector('#start-quiz');
      startButton.addEventListener('click', actions.startFirstLookQuiz);
      // Shell rendering focuses the view container; take focus back afterwards
      // so the keyboard can start the quiz without hunting for the button.
      setTimeout(() => startButton.focus({ preventScroll: true }), 0);
    } else if (matchTurn) {
      const board = container.querySelector('.match-board');
      const chooseMatchTile = (side, id) => {
        // The controller applies the selection and any resolution; it reports whether a board was open.
        if (!data.sessionControl.choose(side, id, container)) return;
        // The board was re-rendered; put focus back on the tile that was
        // activated (or the first open word) so keyboard play can continue.
        if (!state.answered) {
          const attr = side === 'word' ? 'data-match-word' : 'data-match-meaning';
          const tile = container.querySelector(`[${attr}="${CSS.escape(id)}"]:not(:disabled)`)
            || container.querySelector('[data-match-word]:not(:disabled)');
          tile?.focus({ preventScroll: true });
        }
      };
      board?.querySelectorAll('[data-match-word]').forEach(button => button.addEventListener('click', event => {
        if (event.detail > 1) return;
        chooseMatchTile('word', button.dataset.matchWord);
      }));
      board?.querySelectorAll('[data-match-meaning]').forEach(button => button.addEventListener('click', event => {
        if (event.detail > 1) return;
        chooseMatchTile('meaning', button.dataset.matchMeaning);
      }));
      if (state.answered) renderMatchFeedback(container);
    } else {
      if (state.question.mode === MODES.FLASHCARD) {
        const flipButton = container.querySelector('#flip-card');
        flipButton?.addEventListener('click', () => { state.revealed = true; renderFlashcard(container); });
      }
      const questionArea = container.querySelector('#question-area');
      if (state.question.mode === MODES.SPELLING || state.question.mode === MODES.FILL_VI) {
        const vietnamese = state.question.mode === MODES.FILL_VI;
        const label = vietnamese ? 'Nhập nghĩa tiếng Việt' : 'Nhập từ tiếng Anh';
        const placeholder = vietnamese ? 'Gõ nghĩa tiếng Việt…' : 'Gõ từ tiếng Anh…';
        questionArea.innerHTML = `<div class="spelling"><input id="spelling-input" data-input="${vietnamese ? 'vi' : 'en'}" aria-label="${label}" autocomplete="off" spellcheck="false" lang="${vietnamese ? 'vi' : 'en'}" placeholder="${placeholder}" ${locked ? 'disabled' : ''}><button class="btn primary" id="submit-answer" ${locked ? 'disabled' : ''}>Xác nhận</button></div>${vietnamese ? '<div class="input-note">Chấp nhận cách viết đã ghi trong từ điển của ứng dụng, kể cả từng nghĩa khi mục có nhiều nghĩa.</div>' : `<div style="margin-top:8px;color:var(--muted);font-size:.75rem">Gợi ý: <span class="code">${escapeHtml(state.question.hint)}</span></div>`}`;
        const input = questionArea.querySelector('#spelling-input');
        input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); actions.handleAnswer(input.value); } });
        questionArea.querySelector('#submit-answer').addEventListener('click', () => actions.handleAnswer(input.value));
        if (!locked) setTimeout(() => input.focus(), 0);
      } else if (state.question.mode === MODES.FLASHCARD) {
        questionArea.innerHTML = '';
      } else {
        // These controls are ordinary buttons in a named group: they implement no
        // radio semantics, no checked state and no arrow-key navigation, so the
        // group is labelled for what it actually contains.
        const optionsLabel = state.question.mode === MODES.RECOGNITION ? 'Chọn nghĩa tiếng Việt' : 'Chọn từ tiếng Anh';
        questionArea.innerHTML = `<div class="options" role="group" aria-label="${optionsLabel}">${options.map((option, index) => `<button class="option ${state.answerResult && option.correct ? 'correct' : ''} ${state.answerResult && state.answerResult.selected === option.id && !state.answerResult.correct ? 'wrong' : ''} ${state.revealed && !state.answered ? 'locked' : ''}" data-option="${escapeHtml(option.id)}" ${locked ? 'disabled' : ''}><span class="option-index">${index + 1}</span><span>${escapeHtml(option.text)}</span></button>`).join('')}</div>`;
        questionArea.querySelectorAll('[data-option]').forEach(button => button.addEventListener('click', event => {
          // The second click of a double-click must not grade the card that the
          // first click just replaced.
          if (event.detail > 1) return;
          actions.handleAnswer(button.dataset.option);
        }));
      }
      if (state.revealed && !state.answered) container.querySelector('#reveal-correct')?.focus({ preventScroll: true });
    }
    container.querySelector('#favorite-card').addEventListener('click', () => actions.toggleFavorite(item.vocab.id));
    container.querySelector('#flag-card').addEventListener('click', () => actions.toggleFlagged(item.vocab.id));
    container.querySelector('#skip-card').addEventListener('click', event => {
      // The second click of a double-click must not rotate the queue twice.
      if (event.detail > 1) return;
      actions.skipCard();
    });
    container.querySelectorAll('[data-return-id]').forEach(button => button.addEventListener('click', event => {
      if (event.detail > 1) return;
      actions.returnToSkipped(button.dataset.returnId);
    }));
    container.querySelector('#exit-session').addEventListener('click', () => { actions.clearActiveSession(); actions.renderShell(); });
    // Whatever the button's label names is what it says: for a flashcard that is the
    // headword, for a cloze it is the sentence on screen. Nothing here can speak text the
    // learner cannot already read, which is the same rule `sec01-stem-leakage` enforces.
    bindSpeak(container);
    container.querySelector('#reveal-correct')?.addEventListener('click', () => actions.handleAnswer('__revealed_correct__', true));
    container.querySelector('#reveal-wrong')?.addEventListener('click', () => actions.handleAnswer('__revealed_wrong__', false));
    if (state.answered && !matchTurn) renderFeedback(container);
    if (state.answerResult?.pendingSelfAssessment) {
      const area = container.querySelector('#feedback-area');
      area.innerHTML = ambiguousPanelMarkup(state.answerResult.given);
      area.querySelector('#ambiguous-correct').addEventListener('click', () => actions.handleAnswer('__ambiguous__', true));
      area.querySelector('#ambiguous-wrong').addEventListener('click', () => actions.handleAnswer('__ambiguous__', false));
      area.querySelector('#ambiguous-correct').focus({ preventScroll: true });
    }
    if (data.sessionControl.isRunning()) actions.updateTimerDom(data.sessionControl.remaining(), data.sessionControl.limit());
  }

  function modeLabel(mode) {
    return ({
      recognition: 'Nhận diện',
      recall: 'Gợi nhớ ngược',
      spelling: 'Chính tả',
      cloze: 'Điền vào ngữ cảnh',
      fill_vi: 'Gõ nghĩa',
      flashcard: 'Flashcard'
    })[mode] || mode;
  }

  function renderFeedback(container) {
    const item = state.session[0];
    const correct = state.answerResult.correct;
    const consolidation = state.answerResult.consolidation === true;
    const answerText = state.question.answer;
    const retryNote = !correct && !item.practice && !consolidation && item.practiceQueued
      ? `<p>Bạn sai từ này ${item.progress.wrongCount} lần. Đã xếp một lượt gõ lại sau các thẻ còn lại; từ vẫn đến hạn ôn.</p>` : '';
    const practiceNote = item.practice
      ? '<p>Lượt luyện đã hoàn tất. Lịch ôn và kết quả lần đầu được giữ nguyên; hãy ôn lại khi đến hạn.</p>' : '';
    const consolidationNote = consolidation
      ? `<p>${escapeHtml(consolidationResultNote(correct, state.answerResult.actualGap))}</p>` : '';
    container.querySelector('#feedback-area').innerHTML = `<div class="feedback ${correct ? 'correct' : 'wrong'}" role="alert"><div class="feedback-title">${correct ? '✓ Chính xác!' : `✕ Chưa đúng · Đáp án: ${escapeHtml(answerText)}`}</div><p><strong class="vocab-word">${escapeHtml(item.vocab.word)}</strong> ${speakButton(item.vocab.word, { example: exampleSentence(item.vocab) })} ${entryCefrBadgesHtml(item.vocab, state.cefrSelection)} · <span class="vocab-meaning">${escapeHtml(item.vocab.meaning)}</span></p>${vocabularyMetadataHtml(item.vocab)}${retryNote}${practiceNote}${consolidationNote}${state.answerResult.revealed ? '<p>Lượt này được chấm theo tự đánh giá vì bạn đã xem đáp án trước đó.</p>' : ''}${exampleHtml(item.vocab)}<p style="color:var(--muted);font-size:.75rem">Lần ôn tiếp theo: ${formatNextReview(item.progress.nextReview, state.language)} · trạng thái: ${stateLabel(item.progress.state)}</p><div class="actions" style="margin-top:12px"><button class="btn primary full" id="next-card">Tiếp tục <kbd>Enter</kbd></button></div></div>`;
    bindSpeak(container.querySelector('#feedback-area'));
    const nextButton = container.querySelector('#next-card');
    nextButton.addEventListener('click', actions.advanceCard);
    nextButton.focus({ preventScroll: true });
  }

  function renderMatchFeedback(container) {
    const result = state.answerResult;
    const turn = data.sessionControl.match()?.turn;
    if (!result?.match || !turn) return;
    // The row prints the word and its meaning and nothing else, so the button reads the word
    // and nothing else. Passing the example here used to make the control read a sentence the
    // learner could not see — "the button's label names what it says" is the same rule the
    // card and the ordinary feedback already follow.
    const rows = turn.pairs.map(pair => `<div class="match-result-row ${pair.missed ? 'is-wrong' : 'is-correct'}"><span aria-hidden="true">${pair.missed ? '✕' : '✓'}</span><span><strong class="vocab-word">${escapeHtml(pair.vocab.word)}</strong> ${speakButton(pair.vocab.word)}· <span class="vocab-meaning">${escapeHtml(pair.vocab.meaning)}</span></span></div>`).join('');
    container.querySelector('#feedback-area').innerHTML = `<div class="feedback ${result.correct ? 'correct' : 'wrong'}" role="alert">
      <div class="feedback-title">${result.correct ? '✓ Đúng cả bàn' : `✕ ${result.correctCount}/${result.total} cặp đúng ngay lần đầu`}</div>
      <div class="match-result">${rows}</div>
      <p>Mỗi từ trong bàn được chấm đúng một lần. Từ nối sai được tính là chưa đúng ở lần đầu và vẫn đến hạn ôn theo thuật toán hiện có.</p>
      <div class="actions" style="margin-top:12px"><button class="btn primary full" id="next-card">Tiếp tục <kbd>Enter</kbd></button></div></div>`;
    bindSpeak(container.querySelector('#feedback-area'));
    container.querySelector('#next-card').addEventListener('click', actions.advanceCard);
    container.querySelector('#next-card').focus({ preventScroll: true });
  }

  function ambiguousPanelMarkup(given) {
    return `<div class="feedback ambiguous" role="status"><div class="feedback-title">Chưa đủ căn cứ để chấm tự động</div><p>Bạn nhập “${escapeHtml(given)}”. Chuỗi này là nghĩa của một từ khác trong kho, nên ứng dụng không tự chấm đúng hay sai. Hãy tự đánh giá trung thực.</p><div class="actions" style="margin-top:10px"><button class="btn primary small" id="ambiguous-correct">Tôi đã trả lời đúng</button><button class="btn danger small" id="ambiguous-wrong">Chưa đúng</button></div></div>`;
  }

  function renderSummary(container) {
    const summary = state.sessionSummary;
    // The breakdown of the session: how many words each exercise asked, and
    // how many of those were right. The count alone says what the session
    // did; the pair says where the mistakes were.
    const exerciseRows = EXERCISE_ORDER
      .filter(type => (summary.exerciseCounts?.[type] || 0) > 0)
      .map(type => {
        const asked = summary.exerciseCounts[type];
        const right = summary.exerciseCorrect?.[type];
        const detail = Number.isFinite(right) && right < asked
          ? `<small class="summary-breakdown-detail">${escapeHtml(state.language === 'en'
            ? `${right} of ${asked} right`
            : `${right}/${asked} đúng`)}</small>`
          : '';
        return `<li><span>${escapeHtml(EXERCISE_LABELS[type])}</span><strong>${asked}</strong>${detail}</li>`;
      })
      .join('');
    // The words that were eligible but could not be asked, with the reason.
    // The list is capped: a session can drop many words at once (a whole
    // exercise type switched off), and a wall of text is not a report. The
    // count of the remainder is still shown, so nothing is hidden.
    const droppedList = Array.isArray(summary.droppedWords) ? summary.droppedWords : [];
    const droppedShown = droppedList.slice(0, 8);
    const droppedRows = droppedShown.length
      ? `<details class="summary-dropped"><summary>${escapeHtml(state.language === 'en'
        ? 'Words left out of this session'
        : 'Các từ không vào phiên này')}</summary><ul>${droppedShown.map(item => `<li><span>${escapeHtml(item.word || '')}</span><small>${escapeHtml(availabilityReasonLabel(item.reason, state.language))}</small></li>`).join('')}</ul>${droppedList.length > droppedShown.length ? `<p class="summary-note">${escapeHtml(formatCount(droppedList.length - droppedShown.length))} ${escapeHtml(state.language === 'en' ? 'more' : 'từ nữa')}</p>` : ''}</details>`
      : '';
    const earned = (summary.badges || []).filter(badge => badge.earned);
    // A re-practice session asked for words by name. The ones the pool could
    // not serve are counted here, so the report says what the request became
    // instead of only what it did not.
    const omittedNotice = reviewOmittedNotice(summary.reviewOmitted, state.language);
    const omittedRows = omittedNotice ? `<p class="summary-note">${escapeHtml(omittedNotice)}</p>` : '';
    // The words of a re-practice session that had to be asked in a different
    // exercise than the one they were missed in. They were asked, so the
    // session is not shorter than it promised - but the learner is told that
    // the exercise changed rather than finding out from the question.
    const exerciseNotice = reviewExerciseNotice(summary.reviewFallback, state.language);
    const reviewExerciseRows = exerciseNotice ? `<p class="summary-note">${escapeHtml(exerciseNotice)}</p>` : '';
    // The words the learner got wrong in this session, with the means to act
    // on them. A count ("3 wrong") says what happened; this says which words
    // it happened to, and asks them again on request.
    //
    // The exercise each word was missed in is named next to it: "you missed it
    // in a four-option question" is a different problem from "you missed it
    // in a spelling question", and the re-practice session asks the word
    // again in that same exercise.
    const missed = missedTurnSummary(summary.results);
    // Every missed word carries its own button. The learner often wants to
    // go back to ONE word - the one they have just read the definition of -
    // and not to the whole set, and the button asks exactly that word, in
    // the exercise it was missed in.
    const missedRows = missed.shown.length
      ? `<details class="summary-missed" open><summary>${escapeHtml(state.language === 'en'
        ? `Words you missed (${missed.count})`
        : `Từ bạn trả lời sai (${missed.count})`)}</summary><ul>${missed.shown.map(entry => `<li><span class="vocab-word">${escapeHtml(entry.word || '')}</span>${entry.meaning ? `<span class="vocab-meaning">${escapeHtml(entry.meaning)}</span>` : ''}${entry.exercise ? `<small class="summary-exercise">${escapeHtml(EXERCISE_LABELS[entry.exercise] || entry.exercise)}</small>` : ''}<button type="button" class="btn subtle small summary-word-action" data-review-word="${escapeHtml(entry.id || '')}" aria-label="${escapeHtml(state.language === 'en'
          ? `Practise ${entry.word || 'this word'} again`
          : `Ôn lại từ ${entry.word || 'này'}`)}">${escapeHtml(state.language === 'en' ? 'Practise again' : 'Ôn lại từ này')}</button></li>`).join('')}</ul>${missed.hidden ? `<p class="summary-note">${escapeHtml(formatCount(missed.hidden))} ${escapeHtml(state.language === 'en' ? 'more' : 'từ nữa')}</p>` : ''}<div class="actions"><button class="btn primary small" id="review-missed">${escapeHtml(state.language === 'en' ? 'Practise these words again' : 'Ôn lại các từ này')}</button></div></details>`
      : '';
    const newBadges = (summary.newBadges || [])
      .map(id => earned.find(badge => badge.id === id) || BADGE_DEFINITIONS.find(badge => badge.id === id))
      .filter(Boolean);
    container.innerHTML = `<div class="summary">
      <section class="panel summary-hero">
        <div class="panel-body">
          <div class="summary-mark" aria-hidden="true">${iconMarkup(summary.expired ? 'clock' : 'check')}</div>
          <h2>${summary.expired ? 'Hết giờ · phiên đã kết thúc' : 'Hoàn thành phiên học'}</h2>
          <p>${summary.total} từ · ${formatDuration(summary.duration, state.language)} · ${escapeHtml(sessionModeLabel(summary.mode))}</p>
          <div class="summary-grid">
            <div><strong>${summary.accuracy}%</strong><span>Chính xác lần đầu</span></div>
            <div><strong style="color:var(--success)">${summary.correct}</strong><span>Đúng</span></div>
            <div><strong style="color:var(--danger)">${summary.wrong}</strong><span>Sai</span></div>
            <div><strong>${unansweredLabel(summary)}</strong><span>Bỏ trống</span></div>
          </div>
          ${summary.expired ? `<p class="summary-note">Hết giờ trước khi trả lời hết câu. ${summary.unanswered} câu chưa trả lời được tính là bỏ trống, không bị chấm sai và không thay đổi lịch ôn.</p>` : ''}
          ${summary.practiceTotal ? `<p>Luyện lại: ${summary.practiceCorrect} đúng · ${summary.practiceWrong} chưa đúng / ${summary.practiceTotal} lượt. Không tính vào độ chính xác lần đầu hay lịch ôn.</p>` : ''}
          ${summary.consolidationTotal ? `<p>Củng cố: ${summary.consolidationCorrect} đúng · ${summary.consolidationWrong} chưa đúng / ${summary.consolidationTotal} lượt, kiểm tra lại sau vài thẻ khác. Không tính vào độ chính xác lần đầu hay lịch ôn.</p>` : ''}
          ${summary.dropped ? `<p class="summary-note">${summary.dropped} từ đủ điều kiện không có dạng bài phù hợp nên không vào phiên này.</p>${droppedRows}` : ''}
          ${omittedRows}
          ${reviewExerciseRows}
          ${missedRows}
          <div class="summary-extra">
            <div class="summary-xp"><span>XP nhận trong phiên</span><strong>+${summary.xpGained}</strong><small>Tổng ${summary.xpTotal} XP</small></div>
            ${earned.length ? `<div class="summary-badges"><span>Huy hiệu đã đạt</span><div>${earned.map(badge => `<span class="badge ${newBadges.some(item => item.id === badge.id) ? 'badge--new' : ''}" title="${escapeHtml(badge.description)}">${escapeHtml(badge.label)}</span>`).join('')}</div></div>` : ''}
          </div>
          ${exerciseRows ? `<details class="summary-breakdown"><summary>Dạng bài trong phiên</summary><ul>${exerciseRows}</ul></details>` : ''}
          <div class="actions" style="justify-content:center"><button class="btn primary" id="again">Học tiếp</button><button class="btn" id="summary-dashboard">Xem tổng quan</button></div>
        </div>
      </section>
    </div>`;
    container.querySelector('#again').addEventListener('click', () => { state.sessionSummary = null; state.view = 'learn'; actions.renderShell(); });
    container.querySelector('#summary-dashboard').addEventListener('click', () => { state.view = 'dashboard'; state.sessionSummary = null; actions.renderShell(); });
    // The re-practice button asks exactly the words that were missed, in the
    // order they were missed. It is a session like any other: the same queue,
    // the same grading, the same schedule.
    // The per-word button asks exactly that word, in the exercise it was
    // missed in. The exercise travels with the request, the way it does for
    // the whole set.
    for (const button of container.querySelectorAll('[data-review-word]')) {
      button.addEventListener('click', () => {
        const id = button.dataset?.reviewWord || button.getAttribute?.('data-review-word') || '';
        const entry = missed.shown.find(item => String(item.id) === String(id));
        if (!entry) return;
        const exercises = {};
        if (entry.exercise) exercises[entry.id] = entry.exercise;
        actions.startReviewSession([entry.id], exercises);
      });
    }
    container.querySelector('#review-missed')?.addEventListener('click', () => {
      const ids = missedWordIds(summary.results);
      // The exercise each word was missed in travels with the request, so the
      // re-practice session can ask the word again the same way.
      const missedExercises = missedExerciseMap(summary.results);
      // The summary is NOT cleared here. `openSession` clears it when a
      // session actually starts, so a request the pool cannot serve at all
      // (every missed word left the CEFR filter in another tab) leaves the
      // summary on screen and the learner can try again once the filter is
      // restored.
      actions.startReviewSession(ids, missedExercises);
    });
  }

  function unansweredLabel(summary) {
    return summary.unanswered ? String(summary.unanswered) : '0';
  }

  return { renderLearn, renderFlashcard, renderSummary };
}
