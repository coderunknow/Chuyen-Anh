import { normalize } from '../core/state-and-storage.js';
import { normalizeTyped } from '../core/typed-text.js';
import { OPTION_COUNT } from './study-config.js';

/* ------------------------- session state helpers -------------------------- */

// Re-opens a skipped card at the front of the queue without changing its
// progress record. Returns false when the card is no longer queued.
export function bringSessionCardToFront(session, id) {
  if (!Array.isArray(session)) return false;
  const index = session.findIndex(item => !item?.consolidation && !item?.practice && item?.vocab?.id === id);
  if (index < 0) return false;
  if (index > 0) {
    const [item] = session.splice(index, 1);
    session.unshift(item);
  }
  return true;
}

export function sessionPendingCount(items) {
  return (Array.isArray(items) ? items : []).filter(item => !item?.consolidation && !item?.practice).length;
}

export function examplesFor(entry) {
  return Array.isArray(entry?.examples) ? entry.examples.filter(Boolean).map(example => {
    if (typeof example === 'string') return { en: example, vi: '' };
    return { en: example.en || '', vi: example.vi || '' };
  }).filter(example => example.en) : [];
}

// Part of speech is free text in the source table ('n', 'v/n', 'phrasal v', 'idiom', …),
// so two entries share one when their tokens overlap. The split ran once per
// candidate per question; the deck is immutable, so it is memoised per row.
export const posTokenCache = new WeakMap();
export function posTokens(entry) {
  if (!entry || typeof entry !== 'object') return [];
  let tokens = posTokenCache.get(entry);
  if (!tokens) {
    tokens = String(entry.pos ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
    posTokenCache.set(entry, tokens);
  }
  return tokens;
}

export function sharesPos(a, b) {
  const right = new Set(posTokens(b));
  return posTokens(a).some(token => right.has(token));
}

// THE candidate rule, shared by the availability count and the generator.
//
// Both used to spell the rule out separately, and the two spellings were not the same rule: the
// count keyed options on `normalize()` alone while the generator keys them on `optionKeys()` —
// `normalize()` *and* `normalizeTyped()`. Two rows whose glosses differ only by edge punctuation
// (ids 838/1505 in the bank are exactly that pair) are one option to the generator and two to the
// count, so the planner could call a multiple-choice turn available for a word the generator then
// refuses. The comment here claimed the two "cannot disagree"; nothing tested it.
//
// `accepts` is therefore the single definition, and `claim` records the keys a picked row removes
// from the pool. The keyed values come from the per-row `optionKeys` memo, so an availability sweep
// over the deck no longer re-normalises thousands of Vietnamese glosses on every call (that loop
// was ~10% of the page's boot-time JS and ~12% of a redraw's).
export function createDistractorRule(current, field, usable = DEFAULT_USABLE) {
  // `optionKeys` needs a real row: a missing or non-object subject has no answer text, which is
  // what `hasAnswer` reports, and the count must answer 0 rather than throw (the rule this
  // replaced read `current?.[field]` and returned 0 for exactly that input).
  const answerable = Boolean(current) && typeof current === 'object';
  const seen = new Set(answerable ? optionKeys(current, field) : []);
  // The answer's own gloss, folded for the typed-answer contract. The two forms
  // are read separately on purpose: `normalize()` can be empty while
  // `normalizeTyped()` is not, and the exclusion below is keyed on the plain
  // form being non-empty.
  const currentMeaning = answerable && field === 'word' ? normalize(current.meaning) : null;
  const currentMeaningTyped = answerable && field === 'word' ? normalizeTyped(current.meaning) : null;
  return {
    // False when the row being asked about carries no usable option text at all: no
    // question can be built from it, and nothing may be counted as a candidate.
    get hasAnswer() { return seen.size > 0; },
    accepts(entry) {
      if (!entry || entry.id === (answerable ? current.id : undefined) || !entry[field] || !usable(entry)) return false;
      const fieldKeys = optionKeys(entry, field);
      if (!fieldKeys[0] || fieldKeys.some(key => seen.has(key))) return false;
      if (currentMeaning) {
        const meaningKeys = optionKeys(entry, 'meaning');
        if (meaningKeys[0] === currentMeaning
          || (currentMeaningTyped && meaningKeys.includes(currentMeaningTyped))) return false;
      }
      return true;
    },
    claim(entry) {
      const fieldKeys = optionKeys(entry, field);
      // Every key of a picked row joins the exclusion set: a later row that differs from it
      // only in edge punctuation is the same option and must not be counted twice.
      fieldKeys.forEach(key => seen.add(key));
      return fieldKeys;
    }
  };
}

// Availability is asked for every word in the pool on each render, and
// building (and shuffling) the full distractor list there cost seconds of
// main-thread time on 913 entries, so the count short-circuits as soon as a
// full option set is provably available.
//
// The count is the number of rows `distractors()` could place on the board, so it
// consumes candidates through the same rule and the same exclusion set: distinct
// option keys, never the answer itself, and — for a word-field question, whose
// prompt is the gloss — never another headword recorded with that same gloss.
// It deliberately does not receive the generator's per-question `usable` filter
// (a cloze turn also excludes words printed in its sentence): availability is a
// property of the pool, and `distractors()` with the default predicate is the
// contract being counted.
export function countDistractorCandidates(vocabulary, current, field, limit = OPTION_COUNT - 1) {
  const cap = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : OPTION_COUNT - 1;
  if (cap === 0) return 0;
  const rule = createDistractorRule(current, field);
  if (!rule.hasAnswer) return 0;
  let count = 0;
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    if (count >= cap) break;
    if (!rule.accepts(entry)) continue;
    rule.claim(entry);
    count += 1;
  }
  return count;
}

export function hasDistractor(vocabulary, current, field) {
  return countDistractorCandidates(vocabulary, current, field) >= OPTION_COUNT - 1;
}

// Options are keyed two ways: normalize() for visual distinctness and
// normalizeTyped() — the typed-answer contract from README (edge punctuation
// folded) — so a gloss pair like "bao gồm, gồm có." / "bao gồm, gồm có"
// (ids 838/1505) never shows up twice or as a wrong option.
export function textKeys(value) {
  return [normalize(value), normalizeTyped(value)].filter(Boolean);
}

// Building one question keys the text of every candidate row, twice. Re-keying
// the same stored row for the following card was the dominant cost of a card
// (median 24 ms over the 5.852-row deck, measured), and the deck is immutable
// once loaded — nothing in the app assigns to `word` or `meaning` — so the keys
// are memoised per row and field. The candidate rules are untouched: the same
// keys, the same exclusions, the same shuffle.
export const optionKeyCache = new WeakMap();
export function optionKeys(entry, field) {
  let cache = optionKeyCache.get(entry);
  if (!cache) { cache = {}; optionKeyCache.set(entry, cache); }
  if (!cache[field]) cache[field] = textKeys(entry[field]);
  return cache[field];
}

export const DEFAULT_USABLE = () => true;
export const distractorPoolCache = new WeakMap();

export function getDistractorBuckets(vocabulary, field, current) {
  let byField = distractorPoolCache.get(vocabulary);
  if (!byField) {
    byField = new Map();
    distractorPoolCache.set(vocabulary, byField);
  }
  let index = byField.get(field);
  if (!index) {
    const deduped = [];
    const seenKeys = new Set();
    for (const entry of vocabulary) {
      if (!entry || !entry[field]) continue;
      const keys = optionKeys(entry, field);
      if (!keys[0] || keys.some(k => seenKeys.has(k))) continue;
      keys.forEach(k => seenKeys.add(k));
      deduped.push(entry);
    }
    index = { deduped, buckets: new Map() };
    byField.set(field, index);
  }
  const tokens = [...new Set(posTokens(current))].sort();
  const posKey = tokens.join('\u0002');
  let bucket = index.buckets.get(posKey);
  if (!bucket) {
    const tokenSet = new Set(tokens);
    const same = [];
    const other = [];
    for (const entry of index.deduped) {
      (posTokens(entry).some(t => tokenSet.has(t)) ? same : other).push(entry);
    }
    bucket = { same, other };
    index.buckets.set(posKey, bucket);
  }
  return bucket;
}

export function sampleRandom(items, count) {
  const take = Math.min(items.length, Math.max(0, count));
  if (!take) return [];
  const copy = items.slice();
  for (let i = 0; i < take; i += 1) {
    const j = i + Math.floor(Math.random() * (copy.length - i));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy.slice(0, take);
}

// Distractors come from the same part of speech whenever the dataset allows it: a gloss
// from another word class is usually eliminable on sight, which would turn the question
// into a free pick. Candidates whose text repeats the answer or another option are
// skipped, because the dataset really does contain entries sharing one gloss.
export function distractors(vocabulary, current, field, { usable = DEFAULT_USABLE } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const needed = OPTION_COUNT - 1;

  // Fast O(1) rejection-sampling path on cached immutable decks (>= 32 entries).
  // It runs its own rule instance on purpose: sampling accumulates the keys of what it has
  // picked, and when it comes up short it must fall through to a full scan that starts from an
  // untouched exclusion set. Sharing one rule between the two paths would carry the sampled
  // rows into the scan and silently drop the very candidates the fallback exists to find.
  if (usable === DEFAULT_USABLE && entries.length >= 32) {
    const fast = createDistractorRule(current, field, usable);
    const { same } = getDistractorBuckets(entries, field, current);
    if (same.length >= 24) {
      const picked = [];
      const pickedIdx = new Set();
      for (let attempts = 0; attempts < 32 && picked.length < needed; attempts += 1) {
        const idx = Math.floor(Math.random() * same.length);
        if (pickedIdx.has(idx)) continue;
        const cand = same[idx];
        if (!fast.accepts(cand)) continue;
        fast.claim(cand);
        pickedIdx.add(idx);
        picked.push(cand);
      }
      if (picked.length === needed) return picked;
    }
  }

  const rule = createDistractorRule(current, field, usable);
  const currentPos = new Set(posTokens(current));
  const samePos = [];
  const otherPos = [];
  for (const entry of entries) {
    if (!rule.accepts(entry)) continue;
    rule.claim(entry);
    (posTokens(entry).some(token => currentPos.has(token)) ? samePos : otherPos).push(entry);
  }
  const pickedSame = sampleRandom(samePos, needed);
  if (pickedSame.length >= needed) return pickedSame;
  return [...pickedSame, ...sampleRandom(otherPos, needed - pickedSame.length)];
}

// Words already printed in a cloze sentence cannot be distractors: seeing the word in
// the sentence would make a wrong option look right.
export function wordsIn(text) {
  const words = new Set();
  for (const raw of String(text ?? '').split(/[^A-Za-z']+/)) {
    const word = normalize(raw);
    if (!word) continue;
    words.add(word);
    if (word.length > 3 && word.endsWith('s')) words.add(word.slice(0, -1));
  }
  return words;
}
