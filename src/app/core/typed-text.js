// The typed-answer text contract, in its own leaf module.
//
// `normalizeTyped` used to live in `domain/grading.js`, which imports
// `domain/answer-guards.js`, which imported `normalizeTyped` back: a real import cycle. It
// is a pure string rule (README: case and internal whitespace collapse, edge punctuation is
// trimmed, Vietnamese diacritics are kept unless explicitly folded), used by the question
// generator, the grading path and the leakage guards alike. Moving it to `core/` — the layer
// every domain module may import — removes the cycle at its cause instead of reordering the
// build, and leaves exactly one copy of the rule.
//
// `grading.js` re-exports both names, so every existing import site and the single-file
// build keep the same identifier and the same behaviour.

export const TYPED_TRIM_EDGES = /^[\s"'“”‘’«»().,;:!?¡¿\-–—]+|[\s"'“”‘’«»().,;:!?¡¿\-–—]+$/gu;

// Case and whitespace are normalized; Vietnamese diacritics are NOT removed,
// because "mã" and "ma" are different answers. The result is a pure function
// of (input, foldDiacritics), and a single grade re-normalises the same
// answer, canonical text and aliases several times, so the memo reuses the
// previous string instead of re-running NFC, the edge trim and the fold. The
// cache is bounded (FIFO eviction): learner-typed strings are unbounded input,
// so the cache must never grow with the number of distinct answers.
const NORMALIZE_TYPED_CACHE_LIMIT = 256;
const normalizeTypedCache = new Map();

export function normalizeTyped(value, { foldDiacritics = false } = {}) {
  const text = String(value ?? '');
  const key = foldDiacritics ? `${text}\0fold` : text;
  const cached = normalizeTypedCache.get(key);
  if (cached !== undefined) return cached;
  let result = text.normalize('NFC').trim().replace(/\s+/g, ' ');
  result = result.replace(TYPED_TRIM_EDGES, '').trim();
  if (foldDiacritics) {
    result = result.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd');
  }
  result = result.toLowerCase();
  if (normalizeTypedCache.size >= NORMALIZE_TYPED_CACHE_LIMIT) normalizeTypedCache.delete(normalizeTypedCache.keys().next().value);
  normalizeTypedCache.set(key, result);
  return result;
}

// A Vietnamese gloss may list several senses ("tỉ mỉ, kỹ lưỡng"). Each sense is
// an accepted answer in its own right; this is a deterministic reading of the
// recorded gloss, not an invented synonym.
export function meaningSegments(meaning) {
  return String(meaning ?? '')
    .split(/[,;/|]/)
    .map(part => part.trim())
    .filter(Boolean);
}
