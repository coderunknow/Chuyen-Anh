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
// because "mã" and "ma" are different answers.
export function normalizeTyped(value, { foldDiacritics = false } = {}) {
  let text = String(value ?? '').normalize('NFC').trim().replace(/\s+/g, ' ');
  text = text.replace(TYPED_TRIM_EDGES, '').trim();
  if (foldDiacritics) {
    text = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd');
  }
  return text.toLowerCase();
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
