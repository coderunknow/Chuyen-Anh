// Word detail screen (v1.1.0 flow 7, prototype S).
//
// Tra cứu lists one line per headword: word, part of speech, CEFR, gloss, state. A learner who
// wants the senses, the example, the word family, the notes or where the claim came from had no
// screen to open them on — the data was in the record and nowhere in the interface. This module
// is that screen. It renders one record from the vocabulary and nothing else: no search, no
// filters, no state writes beyond the favourite toggle it shares with the list.
//
// Two rules the tests pin:
//   * `safeHttpUrl` is the only thing allowed to turn record data into an href. escapeHtml stops
//     markup injection but not `javascript:` or `data:` schemes, so a source URL is accepted only
//     when it parses as http(s) and is dropped otherwise — a record carrying a hostile URL must
//     render as text, never as a link.
//   * every string that reaches the markup goes through escapeHtml first. The vocabulary is
//     authored data, and one hostile row must not become script on this page either.
//
// Tests: tests/word-detail-view.test.mjs.

import { STATES, stateLabel } from '../core/constants.js';
import { escapeHtml } from '../core/state-and-storage.js';
import { cefrBadgeHtml, entryCefrBadgesHtml, entrySenses } from '../domain/cefr.js';
import { formatCount, translateUiText } from '../i18n/english-ui.js';
import { iconMarkup } from '../ui/icons.js';

// The one place a record's URL becomes a link. Anything that is not a parseable http(s) URL —
// `javascript:`, `data:`, a bare host, a stray quote — returns null and the caller prints the
// value as plain text instead.
export function safeHttpUrl(value) {
  const raw = String(value ?? '').trim();
  if (!/^https?:\/\//i.test(raw)) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null;
}

// Structural tags (`family:merged`, `family-head:298`) describe how the record was built; they
// are not something a learner chose and would read as noise next to the real ones.
const DISPLAY_TAGS = tags => (Array.isArray(tags) ? tags : []).filter(tag => !/^family[:\-]/.test(String(tag)));

// Id -> first entry, built once per vocabulary array (thread 27). The array is the boot-time list, so the map is
// reused by every detail render. The first entry wins, as `Array#find` did.
const vocabularyIndexes = new WeakMap();
export function entryById(vocabulary, wordId) {
  let index = vocabularyIndexes.get(vocabulary);
  if (!index) {
    index = new Map();
    for (const item of vocabulary) if (!index.has(item.id)) index.set(item.id, item);
    vocabularyIndexes.set(vocabulary, index);
  }
  return index.get(wordId) || null;
}

export function createWordDetailView({ live, data, actions }) {
  function renderWordDetail(container, wordId) {
    actions.recordTelemetry?.('word-detail-open', 'tu-chi-tiet', {});
    const entry = entryById(data.vocabulary, wordId);
    const back = `<button type="button" class="btn small" data-back="search">${iconMarkup('search', 'icon')} ${translateUiText('Quay lại Tra cứu', live.language)}</button>`;

    // A word id that is not in the vocabulary — a stale link, a restore from an older backup, or
    // a crafted hash — fails closed: an honest "not found" with a way back, never an empty page
    // and never a partial render of whatever else happens to match.
    if (!entry) {
      container.innerHTML = `<div class="page-header"><div>${back}<h1>${translateUiText('Không tìm thấy từ này', live.language)}</h1><p>${translateUiText('Từ này không còn trong bảng từ vựng trên thiết bị.', live.language)}</p></div></div>`;
      bindBack(container);
      return;
    }

    const progress = live.progress?.[entry.id];
    const state = progress?.state || STATES.NEW;
    const favorite = live.favorites?.has(entry.id) === true;
    const senses = entrySenses(entry);
    const showGloss = live.presentation?.meanings !== 'hide';
    const tags = DISPLAY_TAGS(entry.tags);
    const archived = data.archivedIds?.has(entry.id) === true;

    // Three distinct states, and conflating any two of them would tell the learner something
    // untrue: meanings the record does not have, meanings the display setting is hiding, and
    // meanings that are on screen are not the same sentence.
    // `entrySenses` always yields at least one sense — a record with no `senses` array gets a
    // legacy one built from its own gloss — so "has senses" is not the test for "has a meaning".
    // An empty gloss must say so rather than draw a sense row with nothing in it.
    const shownSenses = senses.filter(sense => String(sense.meaning ?? '').trim());
    const senseList = !showGloss
      ? `<p class="settings-copy">${translateUiText('Nghĩa đang bị ẩn theo cài đặt hiển thị.', live.language)}</p>`
      : shownSenses.length
        ? `<ul class="word-senses">${shownSenses.map(sense => `<li class="word-sense"><span class="vocab-meaning">${escapeHtml(sense.meaning)}</span>${cefrBadgeHtml(sense, live.language)}</li>`).join('')}</ul>`
        : `<p class="settings-copy">${translateUiText('Bản ghi này chưa có nghĩa.', live.language)}</p>`;

    const examples = Array.isArray(entry.examples) && entry.examples.length
      ? `<ul class="word-examples">${entry.examples.map(example => typeof example === 'string'
          ? `<li>${escapeHtml(example)}</li>`
          : `<li><span class="word-example-en">${escapeHtml(example.en ?? '')}</span>${example.vi ? `<span class="word-example-vi">${escapeHtml(example.vi)}</span>` : ''}</li>`).join('')}</ul>`
      : `<p class="settings-copy">${translateUiText('Chưa có ví dụ cho từ này.', live.language)}</p>`;

    const family = entry.wordFamily
      ? `<p>${escapeHtml(entry.wordFamily)}</p>`
      : `<p class="settings-copy">${translateUiText('Không có họ từ ghi nhận.', live.language)}</p>`;

    const notes = [entry.notes, entry.register ? `${translateUiText('Thanh nghiêng', live.language)}: ${entry.register}` : '', entry.connotation ? `${translateUiText('Nghiệp vụ', live.language)}: ${entry.connotation}` : '']
      .filter(Boolean).map(note => `<p>${escapeHtml(note)}</p>`).join('')
      || `<p class="settings-copy">${translateUiText('Không có ghi chú.', live.language)}</p>`;

    // Provenance: every source the record carries, linked only when the URL is safe. A source
    // without a URL still prints — the reference is the evidence, the link is a convenience.
    const sources = (Array.isArray(entry.sources) ? entry.sources : []).map(source => {
      const url = safeHttpUrl(source.url);
      const label = url
        ? `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(source.ref)}</a>`
        : `<b>${escapeHtml(source.ref)}</b>`;
      const locator = source.locator ? ` · <code class="code">${escapeHtml(source.locator)}</code>` : '';
      const supports = source.supports ? `<span class="word-source-supports">${escapeHtml(source.supports)}</span>` : '';
      return `<li class="word-source">${label}${locator}${supports}</li>`;
    }).join('');
    const sourceList = sources
      ? `<ul class="word-sources">${sources}</ul>`
      : `<p class="settings-copy">${translateUiText('Không có nguồn tham khảo.', live.language)}</p>`;

    container.innerHTML = `<div class="page-header"><div>${back}
      <h1 id="word-detail-title">${escapeHtml(entry.word)}</h1>
      <p class="word-detail-meta"><span class="vocab-pos">${escapeHtml(entry.pos)}</span><span class="card-cefr">${entryCefrBadgesHtml(entry, null, live.language)}</span>${archived ? `<span class="state-pill state-archived">${translateUiText('Lưu trữ', live.language)}</span>` : `<span class="state-pill state-${escapeHtml(state)}">${escapeHtml(stateLabel(state))}</span>`}${tags.length ? `<span class="word-tags">${tags.map(tag => `<span class="word-tag">${escapeHtml(tag)}</span>`).join('')}</span>` : ''}</p>
      <div class="word-detail-actions">
        ${live.prefs?.speech ? `<button type="button" class="btn small speak-btn" data-speak="word" data-speak-text="${escapeHtml(entry.word)}" aria-label="${escapeHtml(live.language === 'en' ? `Hear: ${entry.word}` : `Nghe phát âm: ${entry.word}`)}">${iconMarkup('speaker', 'icon')}</button>` : ''}
        <button type="button" class="fav ${favorite ? 'active' : ''}" data-fav="${escapeHtml(entry.id)}" aria-pressed="${favorite ? 'true' : 'false'}"><span aria-hidden="true">${favorite ? '★' : '☆'}</span><span class="visually-hidden">${escapeHtml(`${translateUiText(favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích', live.language)}: ${entry.word}`)}</span></button>
      </div></div></div>
      <div class="word-detail">
        <section class="panel"><div class="panel-heading">${translateUiText('Nghĩa', live.language)}</div><div class="panel-body">${senseList}</div></section>
        <section class="panel"><div class="panel-heading">${translateUiText('Ví dụ', live.language)}</div><div class="panel-body">${examples}</div></section>
        <section class="panel"><div class="panel-heading">${translateUiText('Họ từ', live.language)}</div><div class="panel-body">${family}</div></section>
        <section class="panel"><div class="panel-heading">${translateUiText('Ghi chú', live.language)}</div><div class="panel-body">${notes}</div></section>
        <section class="panel"><div class="panel-heading">${translateUiText('Nguồn tham khảo', live.language)}</div><div class="panel-body">${sourceList}<p class="settings-copy">${translateUiText('Nguồn ghi trong dữ liệu của ứng dụng; ứng dụng không tải trang này khi bạn mở từ.', live.language)}</p></div></section>
      </div>`;

    bindBack(container);
    // The list keeps its own favourite handler; this screen writes through the same validating
    // action so the two can never disagree about whether a word is starred.
    container.querySelector('[data-fav]')?.addEventListener('click', event => {
      const button = event.currentTarget ?? event.target.closest?.('[data-fav]');
      const id = button?.dataset?.fav;
      if (!id) return;
      actions.toggleFavorite(id, false);
      renderWordDetail(container, id);
    });
    if (live.prefs?.speech) actions.bindSpeech?.(container, button => ({ word: button.dataset.speakText }));
  }

  function bindBack(container) {
    container.querySelector('[data-back]')?.addEventListener('click', () => actions.backToSearch());
  }

  return { renderWordDetail };
}
