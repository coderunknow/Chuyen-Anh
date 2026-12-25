// Tra cứu (search view) rendering, extracted from createApp.
//
// The module owns the search index cache and draws the lookup page: the text field, the state, part-of-speech
// and sort filters, the optional CEFR narrowing, the paged result list, the highlighted matches and the
// favourite toggle. It owns no learner state. Stored values are read through `live` (accessors over the live
// bindings in createApp, because the import and reset paths reassign them), the stable collections and the
// CEFR selector through `data`, and the three transitions (telemetry, favourite toggle, prefs save) through
// `actions`. The search algorithm, the index shape and the CEFR matcher are imported directly.
//
// The index is built once (the vocabulary never changes during a session) and only its live fields (progress,
// state, favourite) are refreshed per render. createApp's idle prewarm uses `isSearchIndexBuilt` and
// `currentSearchIndex`; nothing else reads the cache.
//
// Tests: tests/search-view.test.mjs (caching, filtering, paging, keyboard and change handlers, highlighting,
// favourite updates keeping the index, narrowing and its prefs write, and the prewarm query). The real-browser
// counterpart is tests/browser-learning.cjs and tests/browser-hostile-input.cjs.

import { STATES, stateLabel } from '../core/constants.js';
import { escapeHtml, highlightMatch } from '../core/state-and-storage.js';
import { cefrBadgeHtml, entryCefrBadgesHtml, entryMatchesCefr, entrySenses } from '../domain/cefr.js';
import { createSearchIndex, searchVocabulary, updateSearchFavorite } from '../domain/search.js';
import { meaningConcealed } from '../domain/study-plan.js';
import { formatCount, translateUiText } from '../i18n/english-ui.js';
import { iconMarkup } from '../ui/icons.js';

export function createSearchView({ live, data, actions }) {
  // Building the searchable text (NFD normalisation across meaning, notes, tags
  // and examples) is the expensive part of opening Tra cứu. The vocabulary never
  // changes during a session, so it is built once; only the live state and
  // favourite flags are refreshed per render.
  let searchIndexCache = null;
  function currentSearchIndex() {
    if (!searchIndexCache) searchIndexCache = createSearchIndex(data.vocabulary, {}, new Set(), data.archivedIds);
    for (const item of searchIndexCache) {
      item.progress = live.progress[item.entry.id];
      item.state = item.progress?.state || STATES.NEW;
      item.favorite = live.favorites.has(item.entry.id);
    }
    return searchIndexCache;
  }

  function renderSearch(container) {
    actions.recordTelemetry('search-open', 'tra-cuu', { deck: data.deck.length });
    const index = currentSearchIndex();
    const positions = [...new Set(data.vocabulary.map(entry => entry.pos).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    // Lookup is a dictionary, not a study queue: it has to keep every word
    // reachable (a learner may look up a word they have not selected). It now
    // says so, and prints the study pool next to it, so the two populations can
    // never be mistaken for each other.
    container.innerHTML = `<div class="page-header"><div><h1>Tra cứu từ vựng</h1><p>Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · ${formatCount(data.deck.length)} từ trọng tâm · ${formatCount(data.archivedIds.size)} từ lưu trữ.</p>
      <p class="config-hint" id="search-pool-note">${escapeHtml(live.language === 'en'
        ? `Lookup keeps all ${formatCount(data.deck.length)} words so any word stays findable; study sessions only draw the ${formatCount(data.cefrDeck().length)} words inside the selected CEFR levels.`
        : `Tra cứu giữ toàn bộ ${formatCount(data.deck.length)} từ để bạn tìm được bất kỳ từ nào; phiên học chỉ dùng ${formatCount(data.cefrDeck().length)} từ thuộc các mức CEFR đang chọn.`)}</p></div></div><div class="search-tools"><input class="search-input" id="search-field" placeholder="Tìm từ hoặc nghĩa…" aria-label="Tìm kiếm từ vựng"><button class="btn" id="clear-search">Xóa</button></div><div class="filters"><select class="select" id="state-filter" aria-label="Lọc trạng thái"><option value="all">Tất cả trạng thái</option><option value="new">${stateLabel(STATES.NEW)}</option><option value="learning">${stateLabel(STATES.LEARNING)}</option><option value="weak">${stateLabel(STATES.WEAK)}</option><option value="review">${stateLabel(STATES.REVIEW)}</option><option value="mastered">${stateLabel(STATES.MASTERED)}</option><option value="due">Đến hạn</option><option value="favorites">Yêu thích</option><option value="archived">Lưu trữ (ngoài phiên học)</option></select><select class="select" id="pos-filter" aria-label="Lọc từ loại"><option value="all">Tất cả từ loại</option>${positions.map(pos => `<option value="${escapeHtml(pos)}">${escapeHtml(pos)}</option>`).join('')}</select><select class="select" id="sort-filter" aria-label="Sắp xếp"><option value="az">A → Z</option><option value="za">Z → A</option><option value="difficulty">Khó nhất</option><option value="mostWrong">Sai nhiều nhất</option><option value="dueSoon">Đến hạn sớm</option></select><label class="cefr-narrow-toggle" for="cefr-narrow"><input type="checkbox" id="cefr-narrow" ${live.prefs.lookupCefrNarrow ? 'checked' : ''}> <span>${live.language === 'en' ? 'Narrow to selected CEFR levels' : 'Chỉ hiện các mức CEFR đang chọn'}</span></label></div><div id="results"></div>`;
    const field = container.querySelector('#search-field');
    const state = container.querySelector('#state-filter');
    const pos = container.querySelector('#pos-filter');
    const sort = container.querySelector('#sort-filter');
    const results = container.querySelector('#results');
    let page = 1;
    const pageSize = 50;
    const draw = () => {
      let matches = searchVocabulary(index, field.value, { state: state.value, pos: pos.value, sort: sort.value });
      // Lookup is comprehensive by default; the learner can optionally narrow it
      // to the selected CEFR levels without hiding dictionary information by default.
      const narrow = container.querySelector('#cefr-narrow')?.checked === true;
      if (narrow) matches = matches.filter(item => entryMatchesCefr(item.entry, live.cefrSelection));
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      page = Math.min(page, pages);
      const visible = matches.slice((page - 1) * pageSize, page * pageSize);
      // highlight helper
      const q = field.value.trim();
      const hi = (text) => highlightMatch(text, q);
      // The tolerant pass only runs when the exact pass found nothing, so its rows are near-misses rather
      // than answers. Saying so is the difference between a dictionary that helps and a dictionary that
      // quietly guesses: the learner can see the word they meant was not there and fix the spelling.
      // The query itself is escaped because it is whatever was typed.
      // No query echo: the sentence is fixed, so nothing the learner typed reaches the markup, and a
      // translated fragment stitched around user text would be unreadable in the other language anyway.
      const tolerantNote = matches.length && matches.every(item => item.fuzzy)
        ? `<p class="config-hint" id="search-fuzzy-note">${translateUiText('Không có kết quả chính xác — đây là những từ gần giống.', live.language)}</p>`
        : '';
      // The scope note is its own element: it then translates on its own, and the
      // count/pattern line never has to carry a second, unrelated sentence.
      // The separator is its own aria-hidden element: the count node and the scope node
      // each translate on their own, and copied/announced text still reads as one line.
      const scopeNote = state.value === 'archived' ? '<span class="results-sep" aria-hidden="true"> · </span><span class="results-scope">mục lưu trữ không vào phiên học</span>' : '';
      // With meanings hidden the gloss column is removed from the layout rather
      // than filled with empty placeholders: the row keeps the headword, part of
      // speech, state and favourite, which is what a lookup without the gloss is
      // still good for.
      const showGloss = !meaningConcealed(live.presentation);
      // The tolerant notice is a separate element rather than a suffix on the count line: the count
      // paragraph is a live region, and appending a sentence to it would re-announce the total on every
      // keystroke.
      // Each sense of a multi-sense headword is shown with its own CEFR badge;
      // a single-sense row keeps the plain gloss plus its badge.
      const glossCell = item => {
        if (!showGloss) return '';
        const senses = entrySenses(item.entry);
        if (senses.length > 1) {
          return `<span class="vocab-meaning" title="${escapeHtml(item.entry.meaning)}">${senses.map(sense => `<span class="sense-line">${hi(sense.meaning)}${cefrBadgeHtml(sense)}</span>`).join(' ')}</span>`;
        }
        return `<span class="vocab-meaning" title="${escapeHtml(item.entry.meaning)}">${hi(item.entry.meaning)}</span>`;
      };
      results.innerHTML = matches.length ? `<p class="results-meta" role="status" aria-live="polite">${formatCount(matches.length)} kết quả · trang ${page}/${pages}${scopeNote}</p>${tolerantNote}<div class="vocab-list${showGloss ? '' : ' vocab-list--no-gloss'}">${visible.map(item => `<div class="vocab-row${item.archived ? ' vocab-row--archived' : ''}"><span class="vocab-word"><button type="button" class="vocab-open" data-open-word="${escapeHtml(item.entry.id)}">${hi(item.entry.word)}</button>${live.prefs?.speech ? `<button type="button" class="btn small speak-btn" data-speak="word" data-speak-text="${escapeHtml(item.entry.word)}" aria-label="${escapeHtml(live.language === 'en' ? `Hear: ${item.entry.word}` : `Nghe phát âm: ${item.entry.word}`)}">${iconMarkup('speaker', 'icon')}</button>` : ''}</span><span class="card-cefr">${entryCefrBadgesHtml(item.entry)}</span><span class="vocab-pos">${escapeHtml(item.entry.pos)}</span>${glossCell(item)}${item.archived ? `<span class="state-pill state-archived" title="Mục này nằm ngoài bộ từ trọng tâm nên không vào phiên học; nghĩa và tiến độ cũ vẫn được giữ.">Lưu trữ</span>` : `<span class="state-pill state-${escapeHtml(item.state)}">${escapeHtml(stateLabel(item.state))}</span><button class="fav ${item.favorite ? 'active' : ''}" data-fav="${escapeHtml(item.entry.id)}" aria-pressed="${item.favorite ? 'true' : 'false'}"><span aria-hidden="true">${item.favorite ? '★' : '☆'}</span><span class="visually-hidden">${escapeHtml(`${translateUiText(item.favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích', live.language)}: ${item.entry.word}`)}</span></button>`}</div>`).join('')}</div>${pages > 1 ? `<div class="pagination" role="group" aria-label="Trang kết quả">${Array.from({ length: pages }, (_, i) => `<button class="btn small ${i + 1 === page ? 'primary' : ''}" data-page="${i + 1}" aria-label="Trang ${i + 1}" ${i + 1 === page ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('')}</div>` : ''}` : '<div class="empty" role="status"><strong>Không tìm thấy</strong>Thử từ khóa khác hoặc bỏ bớt bộ lọc.</div>';
      // Same rule as the study card: the button says the word the row already shows. Guarded
      // by the switch so a learner who never turned pronunciation on pays nothing per draw.
      if (live.prefs?.speech) actions.bindSpeech?.(results, button => ({ word: button.dataset.speakText }));
      // Flow 7: the headword opens the record behind it. The button lives inside the existing
      // `.vocab-word` cell rather than adding a column, so the row keeps the layout — and the
      // mobile grid — it had, and the control is a real <button>: reachable by Tab, operable
      // by Enter, and named by the word it opens.
    };
    // One delegated listener on the stable #results container, instead of three selector scans and new
    // listeners on every keystroke's redraw (review thread 20). Clicks resolve to the nearest control.
    results.addEventListener('click', event => {
      const target = event.target;
      const fav = target.closest?.('[data-fav]');
      if (fav && results.contains(fav)) {
        const id = fav.dataset.fav;
        actions.toggleFavorite(id, false); // No shell rerender: the search state must survive.
        updateSearchFavorite(index, id, live.favorites.has(id)); // Keep the cached index truthful.
        draw();
        return;
      }
      const open = target.closest?.('[data-open-word]');
      if (open && results.contains(open)) { actions.openWord(open.dataset.openWord); return; }
      const pageButton = target.closest?.('[data-page]');
      if (pageButton && results.contains(pageButton)) { page = Number(pageButton.dataset.page); draw(); }
    });
    [field, state, pos, sort].forEach(element => element.addEventListener('input', () => { page = 1; draw(); }));
    [state, pos, sort].forEach(element => element.addEventListener('change', () => { page = 1; draw(); }));
    container.querySelector('#cefr-narrow')?.addEventListener('change', event => {
      live.prefs.lookupCefrNarrow = event.target.checked === true;
      actions.savePrefs(live.prefs);
      page = 1; draw();
    });
    container.querySelector('#clear-search').addEventListener('click', () => { field.value = ''; page = 1; draw(); field.focus(); });
    draw();
  }

  return { renderSearch, currentSearchIndex, isSearchIndexBuilt: () => searchIndexCache !== null };
}
