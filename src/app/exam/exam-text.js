// The exam answer-text contract, as a leaf module.
//
// `examNormalizeText` used to live in exam/rubric-grading.js, which imports exam/answer-keys.js,
// which imported the function back: a real import cycle. The rule itself depends on nothing, so it
// lives here and both callers import it directly. rubric-grading.js re-exports it, so the existing
// import sites and the single-file build keep the same name.
export function examNormalizeText(value, contract) {
  let text = String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (contract === 'case-whitespace-punctuation') text = text.replace(/[.,;:!?'"“”‘’()\-–—]/g, '').replace(/\s+/g, ' ').trim();
  return text;
}
