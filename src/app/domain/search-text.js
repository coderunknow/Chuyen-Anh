import { examplesFor } from './question-builder.js';
import { normalize } from '../core/state-and-storage.js';

export function searchText(entry) {
  const examples = examplesFor(entry).flatMap(example => [example.en, example.vi]);
  const metadata = ['wordFamily', 'synonyms', 'antonyms', 'collocations', 'register', 'connotation', 'notes']
    .flatMap(field => Array.isArray(entry[field]) ? entry[field] : [entry[field]])
    .filter(value => typeof value === 'string');
  return normalize([entry.word, entry.meaning, entry.pos, ...(entry.tags || []), ...metadata, ...examples].join(' '));
}

// Curation travels as data: `docs/vocabulary-curation.json` gives a reviewed
// row the tag `curation:archived`. The row keeps its ID, its meaning and its
// stored progress, but it is outside the learning deck: no session, no count,
// no distractor. Search still finds it, marked, so a learner looking a word up
// is never left with an empty screen and no explanation.
