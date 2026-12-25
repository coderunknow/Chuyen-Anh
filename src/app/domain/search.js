import { STATES } from '../core/constants.js';
import { VALID_STATES, normalize } from '../core/state-and-storage.js';
import { searchText } from './search-text.js';
import { isDue } from './scheduler.js';

// Whether the app may build the search index before the learner opens Tra cứu.
// The index is built on demand anyway; warming it during idle time only moves the
// cost (~60 ms on this data) off the first click. It is skipped where that trade is
// wrong: a hidden tab (nobody is waiting), a low-memory device (the index is the
// largest extra allocation the page makes) and a metered/save-data connection.
// `deviceMemory` is Chromium-only, so an absent value is treated as "unknown, go
// ahead" rather than "low".
export function shouldPrewarmSearchIndex({ visibility = 'visible', deviceMemory = undefined, saveData = false } = {}) {
  if (visibility !== 'visible') return false;
  if (saveData === true) return false;
  const memory = Number(deviceMemory);
  if (Number.isFinite(memory) && memory > 0 && memory <= 2) return false;
  return true;
}

export function createSearchIndex(vocabulary, progressMap = {}, favorites = new Set(), archivedIds = new Set()) {
  const favoriteIds = favorites && typeof favorites.has === 'function' ? favorites : new Set(Array.isArray(favorites) ? favorites : []);
  const archived = archivedIds && typeof archivedIds.has === 'function' ? archivedIds : new Set();
  return (Array.isArray(vocabulary) ? vocabulary : []).map(entry => ({
    entry,
    word: entry.word,
    wordLower: normalize(entry.word),
    searchLower: searchText(entry),
    posLower: normalize(entry.pos),
    state: progressMap?.[entry.id]?.state || STATES.NEW,
    progress: progressMap?.[entry.id],
    favorite: favoriteIds.has(entry.id),
    archived: archived.has(entry.id)
  }));
}

// Keeps the cached search index in step with a favorite toggle so a view can
// redraw its own results without rebuilding the shell and losing its query.
export function updateSearchFavorite(index, id, favorite) {
  const item = Array.isArray(index) ? index.find(candidate => candidate?.entry?.id === id) : null;
  if (!item) return false;
  item.favorite = Boolean(favorite);
  return true;
}

// Code-point comparison instead of localeCompare: the deck holds thousands of
// rows and a keystroke sorts the whole match set, where localeCompare cost ~10x
// more. Every headword is ASCII English, so the order learners see is unchanged.
export function compareWordKey(a, b) {
  if (a.wordLower === b.wordLower) return 0;
  return a.wordLower < b.wordLower ? -1 : 1;
}

// How a query is turned into a match. Two rules, both deliberate:
//
//   * **Every term must appear, in any order.** `searchText` concatenates headword, meaning, notes,
//     tags and examples into one normalised blob, and the shipped rule asked that the *whole query*
//     occur in it as a contiguous substring. That is why `work menial` used to find nothing while
//     `menial work` found the entry: the blob contains one order only. Requiring each term somewhere in
//     the same blob keeps every existing hit (a contiguous phrase is the special case where the terms
//     happen to be adjacent) and adds the reordered ones.
//   * **A typo is only considered when nothing else matched.** `challenging` typed as
//     `challengng` should still find the word, but a fuzzy rule that runs alongside the exact one
//     demotes real matches below near-misses. So the tolerant pass is a fallback, its ceiling is
//     strictly below the lowest exact score, and it only compares against *headword tokens* — the
//     searchable blob holds sentences, where one edit from a common word matches far too much to be a
//     useful signal.
const MIN_FUZZY_TERM_LENGTH = 5;   // shorter than this, one edit reaches too many words
const MAX_FUZZY_DISTANCE = 2;      // and two edits is already a different word more often than not

/**
 * The query split into the terms the index must contain, in normalised form. Memoised on the raw string:
 * a learner typing one word re-queries the same prefixes on every keystroke, and the split itself is
 * allocation the filter loop cannot use. Bounded because the field is free text.
 */
const queryTermsCache = new Map();
export function queryTerms(query) {
  const key = typeof query === 'string' ? query : String(query ?? '');
  const cached = queryTermsCache.get(key);
  if (cached !== undefined) return cached;
  const normalized = normalize(key);
  const terms = normalized ? normalized.split(' ').filter(Boolean) : [];
  if (queryTermsCache.size > 128) queryTermsCache.clear();
  queryTermsCache.set(key, terms);
  return terms;
}

/**
 * Every term occurs somewhere in the entry's searchable text, in any order. A contiguous query is the
 * special case where the terms happen to be adjacent, so this never loses a hit the old rule found.
 * Written as a loop rather than `terms.every(...)` because it runs once per row per keystroke over the
 * whole deck: allocating a closure per row measured ~25 % of the query cost at this size.
 */
function matchesAllTerms(item, terms) {
  for (let i = 0; i < terms.length; i += 1) if (!item.searchLower.includes(terms[i])) return false;
  return true;
}

/**
 * Bounded Levenshtein: the exact distance when it is within `max`, otherwise `max + 1`. The bound is the
 * point — callers ask "close enough?", and an unbounded matrix costs the same for a near-miss as for a
 * completely different word, on a path that runs once per row per keystroke.
 */
// Two module-level scratch rows, resized on demand. The fallback pass calls this once per headword token
// per row per query — tens of thousands of times over the deck — and allocating a row array per call was
// most of its cost. Safe to share because the function never re-enters itself.
let rowA = [0];
let rowB = [0];

export function editDistanceWithin(a, b, max = MAX_FUZZY_DISTANCE) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  if (max < 1) return a === b ? 0 : 1;
  const width = b.length + 1;
  if (rowA.length < width) { rowA = new Int32Array(width); rowB = new Int32Array(width); }
  for (let j = 0; j < width; j += 1) rowA[j] = j;
  for (let i = 1; i <= a.length; i += 1) {
    rowB[0] = i;
    let rowMin = i;
    const char = a.charCodeAt(i - 1);
    for (let j = 1; j < width; j += 1) {
      const cost = char === b.charCodeAt(j - 1) ? 0 : 1;
      const value = Math.min(rowA[j] + 1, rowB[j - 1] + 1, rowA[j - 1] + cost);
      rowB[j] = value;
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return max + 1;          // no cell in this row can still make it
    const swap = rowA; rowA = rowB; rowB = swap;
  }
  return rowA[b.length] > max ? max + 1 : rowA[b.length];
}

/** Distance from `term` to the closest token of a headword, capped at `max + 1`. */
function termDistanceToWord(tokens, term, max) {
  let best = max + 1;
  for (const token of tokens) {
    const distance = editDistanceWithin(token, term, best - 1 < max ? best - 1 : max);
    if (distance < best) best = distance;
    if (best === 0) break;
  }
  return best;
}

export function searchVocabulary(index = [], query = '', filters = {}, now = Date.now()) {
  const normalizedQuery = normalize(query);
  const terms = queryTerms(query);
  const safeFilters = filters && typeof filters === 'object' ? filters : {};
  const state = safeFilters.state || 'all';
  const pos = safeFilters.pos || 'all';
  const posLower = pos === 'all' ? 'all' : normalize(pos);
  const sort = safeFilters.sort || 'az';
  let results = (Array.isArray(index) ? index : []).filter(item => {
    if (!item || !item.entry) return false;
    if (state === 'due' && !isDue(item.progress, now)) return false;
    if (state === 'favorites' && !item.favorite) return false;
    if (state === 'archived' && !item.archived) return false;
    if (VALID_STATES.has(state) && item.state !== state) return false;
    if (pos !== 'all' && item.posLower !== posLower) return false;
    if (!normalizedQuery) return true;
    return matchesAllTerms(item, terms);
  });
  if (normalizedQuery) {
    if (results.length === 0) {
      // Nothing matched exactly. Fall back to the tolerant pass, which scores its own rows, and return it
      // straight away: mixing the two ladders would let a near-miss outrank nothing at all only here, and
      // anywhere else it would be noise.
      return fuzzySearch(index, terms, safeFilters, now).sort((a, b) => b.score - a.score || compareWordKey(a, b));
    }
    results = results.map(item => ({ ...item, score: matchScore(item, terms, normalizedQuery) }))
      .sort((a, b) => b.score - a.score || compareWordKey(a, b));
  } else {
    results = sortResults(results, sort);
  }
  return results;
}

/**
 * Why a row matched, as one number. The ladder is the order a learner expects, and it is exported so the
 * ranking can be tested directly instead of being inferred from result order.
 *   100 the headword *is* the query · 80 the headword starts with the query · 60 the headword starts with
 * every term (`fast car` and `car fast` both outrank a row that merely mentions them) · 50 the whole
 * phrase occurs in the entry's text, as the contiguous rule used to require · 40 every term occurs
 * somewhere · 0 no signal.
 * A tolerant (edit-distance) match is scored by `fuzzyScore`, which is always below every exact score, so
 * a near-miss can never push a real match down.
 */
export function matchScore(item, terms, normalizedQuery = '') {
  if (!terms.length) return 0;
  const joined = terms.join(' ');
  if (item.wordLower === joined) return 100;
  if (item.wordLower.startsWith(joined)) return 80;
  // Every term begins some token of the headword: `car fast` must put `Fast car` first, which a plain
  // `wordLower.startsWith(joined)` cannot see because the terms arrive in the other order.
  // Split the headword once for all terms (review thread 19), not once per term inside the callback.
  if (terms.length > 1) {
    const tokens = item.wordLower.split(' ');
    if (terms.every(term => tokens.some(token => token.startsWith(term)))) return 60;
  }
  if (item.searchLower.includes(normalizedQuery)) return 50;
  if (terms.every(term => item.searchLower.includes(term))) return 40;
  return 0;
}

/** A tolerant match: 20 minus the total edit distance, so one typo outranks two. Never reaches 20. */
export function fuzzyScore(distance) {
  return 20 - Math.max(0, Math.min(MAX_FUZZY_DISTANCE * 4, distance));
}

/**
 * The fallback pass, reached only when the exact pass found nothing.
 *
 * It re-applies the same filters as the exact pass — a search for due words must not start answering with
 * unrelated words just because the spelling was off — and it only compares terms against *headword
 * tokens*: `searchText` concatenates meanings, notes and example sentences, where a word one edit away
 * from a common English word is a coincidence rather than a signal.
 *
 * Terms shorter than `MIN_FUZZY_TERM_LENGTH` are never guessed at. They still have to be present exactly,
 * in the headword or the text, or a two-letter query would turn half the deck into near-misses.
 */
function fuzzySearch(index, terms, filters, now) {
  const state = filters.state || 'all';
  const pos = filters.pos || 'all';
  const posLower = pos === 'all' ? 'all' : normalize(pos);
  const guessable = terms.filter(term => term.length >= MIN_FUZZY_TERM_LENGTH);
  if (guessable.length === 0) return [];
  const out = [];
  for (const item of Array.isArray(index) ? index : []) {
    if (!item || !item.entry) continue;
    if (state === 'due' && !isDue(item.progress, now)) continue;
    if (state === 'favorites' && !item.favorite) continue;
    if (state === 'archived' && !item.archived) continue;
    if (VALID_STATES.has(state) && item.state !== state) continue;
    if (pos !== 'all' && item.posLower !== posLower) continue;
    // The headword is split once per row, not once per term.
    const tokens = item.wordLower.split(' ');
    let total = 0;
    let accepted = true;
    for (const term of guessable) {
      const distance = termDistanceToWord(tokens, term, MAX_FUZZY_DISTANCE);
      if (distance > MAX_FUZZY_DISTANCE) { accepted = false; break; }
      total += distance;
    }
    if (!accepted) continue;
    for (const term of terms) {
      if (term.length >= MIN_FUZZY_TERM_LENGTH) continue;
      if (!item.wordLower.includes(term) && !item.searchLower.includes(term)) { accepted = false; break; }
    }
    if (!accepted) continue;
    out.push({ ...item, score: fuzzyScore(total), fuzzy: true });
  }
  return out;
}

export function sortResults(results, sort = 'az') {
  const copy = [...results];
  const numeric = value => Number.isFinite(value) ? value : 0;
  if (sort === 'za') copy.sort((a, b) => compareWordKey(b, a));
  else if (sort === 'difficulty') copy.sort((a, b) => numeric(b.progress?.difficulty) - numeric(a.progress?.difficulty));
  else if (sort === 'mostWrong') copy.sort((a, b) => numeric(b.progress?.wrongCount) - numeric(a.progress?.wrongCount));
  else if (sort === 'dueSoon') copy.sort((a, b) => numeric(a.progress?.nextReview) - numeric(b.progress?.nextReview));
  else copy.sort(compareWordKey);
  return copy;
}
