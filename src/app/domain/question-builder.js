import { normalize } from '../core/state-and-storage.js';
import { normalizeTyped } from './grading.js';
import { shuffle } from './scheduler.js';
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

// Availability is asked for every word in the pool on each render, and
// building (and shuffling) the full distractor list there cost seconds of
// main-thread time on 913 entries, so the count short-circuits as soon as a
// full option set is provably available. The candidate rules are the same
// ones distractors() applies, so availability and generation cannot
// disagree: distinct normalized texts, never the answer itself, and — for a
// word-field question, whose prompt is the gloss — never another headword
// recorded with that same gloss.
export function countDistractorCandidates(vocabulary, current, field, limit = OPTION_COUNT - 1) {
  const answer = normalize(current?.[field]);
  if (!answer) return 0;
  const cap = Number.isFinite(Number(limit)) ? Math.max(0, Math.floor(Number(limit))) : OPTION_COUNT - 1;
  const currentMeaning = field === 'word' ? normalize(current?.meaning) : null;
  const seen = new Set([answer]);
  let count = 0;
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    if (count >= cap) break;
    if (!entry || entry.id === current.id || !entry[field]) continue;
    const key = normalize(entry[field]);
    if (!key || seen.has(key)) continue;
    if (currentMeaning && normalize(entry.meaning) === currentMeaning) continue;
    seen.add(key);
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
  const seen = new Set(optionKeys(current, field));
  const currentMeaning = field === 'word' ? normalize(current.meaning) : null;
  const currentMeaningTyped = field === 'word' ? normalizeTyped(current.meaning) : null;
  const validCandidate = entry => {
    if (!entry || entry.id === current.id || !entry[field] || !usable(entry)) return false;
    const fieldKeys = optionKeys(entry, field);
    if (!fieldKeys[0] || fieldKeys.some(key => seen.has(key))) return false;
    if (currentMeaning) {
      const meaningKeys = optionKeys(entry, 'meaning');
      if (meaningKeys[0] === currentMeaning
        || (currentMeaningTyped && meaningKeys.includes(currentMeaningTyped))) return false;
    }
    return true;
  };

  // Fast O(1) rejection-sampling path on cached immutable decks (>= 32 entries).
  if (usable === DEFAULT_USABLE && entries.length >= 32) {
    const { same } = getDistractorBuckets(entries, field, current);
    if (same.length >= 24) {
      const picked = [];
      const pickedIdx = new Set();
      const fastSeen = new Set(seen);
      for (let attempts = 0; attempts < 32 && picked.length < needed; attempts += 1) {
        const idx = Math.floor(Math.random() * same.length);
        if (pickedIdx.has(idx)) continue;
        const cand = same[idx];
        if (!cand || cand.id === current.id) continue;
        const fKeys = optionKeys(cand, field);
        if (!fKeys[0] || fKeys.some(k => fastSeen.has(k))) continue;
        if (currentMeaning) {
          const mKeys = optionKeys(cand, 'meaning');
          if (mKeys[0] === currentMeaning || (currentMeaningTyped && mKeys.includes(currentMeaningTyped))) continue;
        }
        pickedIdx.add(idx);
        fKeys.forEach(k => fastSeen.add(k));
        picked.push(cand);
      }
      if (picked.length === needed) return picked;
    }
  }

  const currentPos = new Set(posTokens(current));
  const samePos = [];
  const otherPos = [];
  for (const entry of entries) {
    if (!validCandidate(entry)) continue;
    optionKeys(entry, field).forEach(key => seen.add(key));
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
