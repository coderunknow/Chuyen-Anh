// Phrase bank views: the phrase list (search, type and level filters, CEFR note)
// and the phrase practice screen (first look, options, typed recall, feedback,
// summary). Rendering and DOM binding only. Session transitions, grading,
// persistence and the CEFR message live in main.js and reach this module through
// `actions` and `format`, so the phrase bank's business rules stay where they were.
import { stateLabel } from '../core/constants.js';
import { escapeHtml } from '../core/state-and-storage.js';
import { filterPhrasesByCefr, selectedCefrLevels } from '../domain/cefr.js';
import { PHRASE_LEVELS, PHRASE_TYPES, needsPhraseFirstLook, phraseState, phraseStats, searchPhrases } from '../domain/phrases.js';
import { meaningConcealed, meaningPreviewEnabled } from '../domain/study-plan.js';
import { iconMarkup } from '../ui/icons.js';
import { miniStat } from './shell-view.js';

// live: getters for state that main.js reassigns; always read through them.
// data: values fixed for the life of the app (the phrase bank and its load error).
// format: presentation helpers owned by main.js (passive gloss, the CEFR empty message).
// actions: session transitions and filter writes, owned by main.js.
export function createPhraseView({ live, data, format, actions }) {
  function phraseTagOf(entry, namespace) {
    const prefix = `${namespace}:`;
    const tag = (entry?.tags || []).find(value => typeof value === 'string' && value.startsWith(prefix));
    return tag ? tag.slice(prefix.length) : '';
  }

  function phraseTypeLabel(type) {
    return PHRASE_TYPES[type] || type;
  }

  // The phrase bank keeps its own ids (P001…); its list rows obey the same
  // presentation rule as the word list and never touch word progress.
  function phraseMeaningSpan(entry) {
    return format.passiveGloss(entry);
  }

  function renderPhrases(container) {
    if (data.bankError) {
      container.innerHTML = `<div class="page-header"><div><h1>Cụm từ</h1><p>Kho cụm từ nằm trong chính tệp HTML này.</p></div></div>
        <div class="error" role="alert"><strong>Không thể đọc dữ liệu cụm từ</strong><span>${escapeHtml(data.bankError)}</span></div>`;
      return;
    }
    const phrases = data.phrases;
    const progress = live.progress;
    const filters = live.filters;
    const cefrSelection = live.cefrSelection;
    const language = live.language;
    const stats = phraseStats(progress, phrases);
    const types = Object.keys(PHRASE_TYPES).filter(type => phrases.some(entry => entry.type === type));
    const cefrPool = filterPhrasesByCefr(phrases, cefrSelection);
    const cefrHidden = phrases.length - cefrPool.length;
    const matches = searchPhrases(cefrPool, '', filters);
    container.innerHTML = `<div class="page-header"><div><h1>Cụm từ</h1><p>Phrasal verbs, thành ngữ, collocations, giới từ đi kèm, cụm nối ý và mẫu cấu trúc · ${phrases.length} cụm.</p></div></div>
      <div class="search-tools"><input class="search-input" id="phrase-field" placeholder="Tìm cụm từ hoặc nghĩa…" aria-label="Tìm kiếm cụm từ" value=""></div>
      <div class="filters"><select class="select" id="phrase-type" aria-label="Lọc loại cụm"><option value="all">Tất cả loại cụm</option>${types.map(type => `<option value="${escapeHtml(type)}" ${filters.type === type ? 'selected' : ''}>${escapeHtml(phraseTypeLabel(type))}</option>`).join('')}</select>
        <select class="select" id="phrase-level" aria-label="Lọc trình độ"><option value="all">Tất cả trình độ</option>${PHRASE_LEVELS.map(level => `<option value="${level}" ${filters.level === level ? 'selected' : ''}>${level}</option>`).join('')}</select>
        <button class="btn primary" id="phrase-practice-start">Luyện ${Math.min(10, matches.length) || 0} cụm</button>
        <button class="btn" id="phrase-listening-open">${iconMarkup('speaker', 'icon')} ${language === 'en' ? 'Practise listening' : 'Luyện nghe'}</button></div>
      <div class="panel"><div class="panel-body mini-stats">${miniStat(stats.total, 'Tổng cụm')}${miniStat(stats.practiced, 'Đã luyện')}${miniStat(`${stats.accuracy}%`, 'Chính xác')}</div></div>
      <p class="config-hint" id="phrase-cefr-note" role="status" aria-live="polite">${escapeHtml(selectedCefrLevels(cefrSelection).length
        ? (language === 'en'
          ? `CEFR filter: ${selectedCefrLevels(cefrSelection).join(', ')} · ${cefrPool.length}/${phrases.length} phrases in scope${cefrHidden ? ` · ${cefrHidden} hidden by the level filter` : ''}. Each phrase uses its own level, never the level of a word inside it.`
          : `Bộ lọc CEFR: ${selectedCefrLevels(cefrSelection).join(', ')} · ${cefrPool.length}/${phrases.length} cụm trong phạm vi${cefrHidden ? ` · ${cefrHidden} cụm bị bộ lọc mức ẩn` : ''}. Mỗi cụm dùng đúng mức của chính nó, không lấy mức của một từ bên trong.`)
        : format.phraseCefrEmptyMessage())}</p>
      <div id="phrase-results"></div>`;
    const field = container.querySelector('#phrase-field');
    const type = container.querySelector('#phrase-type');
    const level = container.querySelector('#phrase-level');
    const results = container.querySelector('#phrase-results');
    const startButton = container.querySelector('#phrase-practice-start');
    // draw() runs again on every input, so it reads the live filters and progress
    // at call time rather than the values captured above.
    const draw = () => {
      const found = searchPhrases(cefrPool, field.value, live.filters);
      startButton.textContent = `Luyện ${Math.min(10, found.length)} cụm`;
      // Nothing to practise means nothing to click; a disabled button is clearer
      // than a toast explaining that the filter matched zero phrases.
      startButton.disabled = !found.length;
      results.innerHTML = found.length
        ? `<p class="results-meta" role="status" aria-live="polite">${found.length} cụm${found.length > 80 ? ' · hiển thị 80 cụm đầu' : ''}</p><div class="vocab-list${meaningConcealed(live.presentation) ? ' vocab-list--no-gloss' : ''}">${found.slice(0, 80).map(entry => {
          const record = live.progress[entry.id];
          const state = phraseState(record);
          return `<div class="vocab-row${meaningConcealed(live.presentation) ? ' vocab-row--no-gloss' : ''}"><span class="vocab-word">${escapeHtml(entry.phrase)}</span><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span>${phraseMeaningSpan(entry)}<span class="state-pill state-${escapeHtml(state)}">${escapeHtml(stateLabel(state))}</span>${record ? `<span class="chip-count">${record.correct}/${record.attempts}</span>` : ''}</div>`;
        }).join('')}</div>`
        : `<div class="empty" role="status"><strong>${escapeHtml(live.language === 'en' ? 'No phrase found' : 'Không tìm thấy cụm từ')}</strong>${escapeHtml(cefrHidden && !field.value && live.filters.level === 'all' && live.filters.type === 'all' ? format.phraseCefrEmptyMessage() : (live.language === 'en' ? 'Try another keyword or remove a filter.' : 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.'))}</div>`;
    };
    field.addEventListener('input', draw);
    type.addEventListener('change', () => { actions.setFilters({ ...live.filters, type: type.value }); draw(); });
    level.addEventListener('change', () => { actions.setFilters({ ...live.filters, level: level.value }); draw(); });
    // Flow 8: the listening screen is a second entry point on the same list, not a practice
    // session — it neither grades nor writes progress, so it is a plain button beside the
    // session starter rather than part of it.
    container.querySelector('#phrase-listening-open')?.addEventListener('click', () => actions.openListening());
    startButton.addEventListener('click', event => {
      // A second click of a double-click must not restart the session that the
      // first click just opened.
      if (event.detail > 1) return;
      actions.startPractice();
    });
    draw();
  }

  function renderPhrasePractice(container) {
    const session = live.session;
    if (!session) {
      actions.exitPractice();
      return;
    }
    if (session.finished) {
      const asked = session.asked;
      const correct = session.correct;
      const accuracy = asked ? Math.round((correct / asked) * 100) : 0;
      container.innerHTML = `<div class="page-header"><div><h1>Kết thúc luyện cụm từ</h1><p>Chỉ tiến độ cụm từ thay đổi; lịch ôn của từ vựng giữ nguyên.</p></div></div>
        <div class="summary"><div class="summary-hero"><strong>${correct}/${asked}</strong><span>đúng ngay lần đầu</span></div>
        <div class="summary-grid">${miniStat(asked, 'Cụm đã luyện')}${miniStat(`${accuracy}%`, 'Chính xác')}${miniStat(phraseStats(live.progress, data.phrases).practiced, 'Cụm đã từng luyện')}</div>
        <div class="session-card-actions"><button class="btn primary" id="phrase-again">Luyện tiếp 10 cụm</button><button class="btn" id="phrase-back">Về danh sách cụm</button></div></div>`;
      container.querySelector('#phrase-again').addEventListener('click', () => actions.startPractice());
      container.querySelector('#phrase-back').addEventListener('click', () => actions.exitPractice());
      return;
    }
    const current = actions.currentPhrase();
    if (!current) { actions.exitPractice(); return; }
    const progress = live.progress;
    const presentation = live.presentation;
    const { entry, question } = current;
    const result = session.result;
    const position = `${session.index + 1}/${session.items.length}`;
    // rc5: this introduction exists only to print the gloss, so hiding meanings
    // skips it (and records the phrase as introduced for this visit).
    if (!session.answered && meaningPreviewEnabled(presentation)
      && needsPhraseFirstLook(entry, progress, session.taught)) {
      container.innerHTML = `<div class="page-header"><div><h1>Luyện cụm từ</h1><p><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span> · ${escapeHtml(phraseTagOf(entry, 'level'))} · ${position}</p></div><button class="btn" id="phrase-exit">Thoát</button></div>
        <div class="flashcard"><div class="flashcard-body">
          <div class="mode-label">Cụm mới · học trước khi kiểm tra</div>
          <div class="first-look">
            <p class="first-look-word"><span class="vocab-word">${escapeHtml(entry.phrase)}</span></p>
            <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(entry.meaning)}</strong></p>
            ${entry.usage ? `<p class="first-look-note vocab-meaning">${escapeHtml(entry.usage)}</p>` : ''}
            ${entry.pattern ? `<p class="first-look-note"><code class="code">${escapeHtml(entry.pattern)}</code></p>` : ''}
            <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi tiến độ cụm từ. Sau khi bấm nút, cụm sẽ được kiểm tra ngay.</p>
            <div class="actions"><button class="btn primary" id="phrase-start-quiz">Bắt đầu kiểm tra</button></div>
          </div>
        </div></div>`;
      container.querySelector('#phrase-exit').addEventListener('click', () => actions.exitPractice());
      // This introduction is the phrase bank's counterpart of the word first
      // look: the same preference decides whether it exists at all, and it never
      // writes the preference or the phrase's stored progress.
      const startButton = container.querySelector('#phrase-start-quiz');
      startButton.addEventListener('click', () => actions.introduce(entry.id));
      setTimeout(() => startButton.focus({ preventScroll: true }), 0);
      return;
    }
    if (!meaningPreviewEnabled(presentation)
      && needsPhraseFirstLook(entry, progress, session.taught)) {
      actions.markTaught(entry.id);
    }
    const options = question.options
      ? `<div class="options" role="group" aria-label="Chọn cụm từ đúng">${question.options.map((option, index) => `<button class="option ${result && option.correct ? 'correct' : ''} ${result && result.status === 'incorrect' && !option.correct && session.givenIds?.has(option.id) ? 'wrong' : ''}" data-phrase-option="${escapeHtml(option.id)}" ${session.answered ? 'disabled' : ''}><span class="option-index">${index + 1}</span><span>${escapeHtml(option.text)}</span></button>`).join('')}</div>`
      : `<div class="spelling"><input class="search-input" id="phrase-answer" placeholder="Gõ cụm từ tiếng Anh…" aria-label="Gõ cụm từ tiếng Anh" ${session.answered ? 'disabled' : ''}><button class="btn primary" id="phrase-submit" ${session.answered ? 'disabled' : ''}>Kiểm tra</button></div>`;
    const feedback = session.answered
      ? `<div class="feedback ${result.correct ? 'correct' : 'wrong'}" role="status" aria-live="polite">
          <p class="feedback-title">${result.correct ? 'Chính xác' : `Chưa đúng · đáp án: ${escapeHtml(question.answer)}`}</p>
          <div class="vocabulary-metadata"><dt>Cụm</dt><dd>${escapeHtml(entry.phrase)}</dd><dt>Nghĩa</dt><dd>${escapeHtml(entry.meaning)}</dd><dt>Cách dùng</dt><dd>${escapeHtml(entry.usage)}</dd><dt>Mẫu</dt><dd><code>${escapeHtml(entry.pattern)}</code></dd><dt>Nguồn</dt><dd>${entry.sources.map(source => escapeHtml(`${source.ref}${source.locator ? ` · ${source.locator}` : ''}`)).join('<br>')}</dd></div>
          <button class="btn primary" id="phrase-next">${session.index + 1 >= session.items.length ? 'Xem kết quả' : 'Cụm tiếp theo'}</button></div>`
      : '';
    container.innerHTML = `<div class="page-header"><div><h1>Luyện cụm từ</h1><p><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span> · ${escapeHtml(phraseTagOf(entry, 'level'))} · ${position}</p></div><button class="btn" id="phrase-exit">Thoát</button></div>
      <div class="flashcard"><div class="flashcard-body"><p class="prompt">${escapeHtml(question.prompt)}</p><p class="sub-prompt">${question.mode === 'recall' ? 'Viết cụm từ tiếng Anh tương ứng' : 'Chọn cụm từ tiếng Anh đúng'}</p>${options}</div></div>
      <div id="phrase-feedback">${feedback}</div>`;
    container.querySelector('#phrase-exit').addEventListener('click', () => actions.exitPractice());
    container.querySelectorAll('[data-phrase-option]').forEach(button => button.addEventListener('click', event => {
      if (event.detail > 1) return;
      actions.answerOption(button.dataset.phraseOption);
    }));
    const input = container.querySelector('#phrase-answer');
    if (input) {
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); actions.answer(input.value); } });
      container.querySelector('#phrase-submit').addEventListener('click', () => actions.answer(input.value));
      if (!session.answered) setTimeout(() => input.focus(), 0);
    }
    container.querySelector('#phrase-next')?.addEventListener('click', () => actions.next());
    if (session.answered) container.querySelector('#phrase-next')?.focus({ preventScroll: true });
  }

  return { renderPhrases, renderPhrasePractice };
}
