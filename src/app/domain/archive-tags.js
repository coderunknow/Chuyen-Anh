// Curation travels as data: `docs/vocabulary-curation.json` gives a reviewed
// row the tag `curation:archived`. The row keeps its ID, its meaning and its
// stored progress, but it is outside the learning deck: no session, no count,
// no distractor. Search still finds it, marked, so a learner looking a word up
// is never left with an empty screen and no explanation.
// A leaf module: nothing else in domain/ is needed to answer the question.

export const ARCHIVED_TAG = 'curation:archived';

export function isArchivedEntry(entry) {
  return Array.isArray(entry?.tags) && entry.tags.includes(ARCHIVED_TAG);
}
