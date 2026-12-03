import { STATES } from '../core/constants.js';
import { VALID_STATES, normalize } from '../core/state-and-storage.js';
import { searchText } from './answer-guards.js';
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

export function searchVocabulary(index = [], query = '', filters = {}, now = Date.now()) {
  const normalizedQuery = normalize(query);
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
    return !normalizedQuery || item.searchLower.includes(normalizedQuery);
  });
  if (normalizedQuery) {
    results = results.map(item => ({ ...item, score: item.wordLower === normalizedQuery ? 100 : item.wordLower.startsWith(normalizedQuery) ? 80 : item.searchLower.includes(normalizedQuery) ? 50 : 0 }))
      .sort((a, b) => b.score - a.score || compareWordKey(a, b));
  } else {
    results = sortResults(results, sort);
  }
  return results;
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
