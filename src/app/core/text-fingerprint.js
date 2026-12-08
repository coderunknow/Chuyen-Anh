// A small deterministic fingerprint of a text, used as the displayed data version.
//
// It is a leaf module: nothing else is imported, so both the phrase loader (domain/phrases.js)
// and the learner-data store (storage/learner-data.js) can use it without importing each other.
// A generated build step is deliberately avoided; the hash is data-derived.
export function fingerprint(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length.toString(16)}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
