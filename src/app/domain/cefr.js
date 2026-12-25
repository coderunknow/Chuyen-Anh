import { escapeHtml, memorySafeStorage, readJson, writeJson } from '../core/state-and-storage.js';
import { STUDY_STORAGE_KEYS } from './study-config.js';

/* ------------------------------ CEFR filter ------------------------------- */
// CEFR is a study filter, never a deletion rule: every row stays in the bank and
// keeps its own label. A1 and A2 exist as selectable levels even though the
// current data has no row labelled A1/A2, and untagged rows are their own
// `Unclassified` bucket so they are never silently promoted or hidden inside a
// guessed level.
export const CEFR_LEVELS = Object.freeze(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);
export const CEFR_UNCLASSIFIED = 'UNCLASSIFIED';
export const CEFR_SELECTOR_OPTIONS = Object.freeze([...CEFR_LEVELS, CEFR_UNCLASSIFIED]);
export const CEFR_SELECTION_VERSION = 1;
export const CEFR_LABELS = Object.freeze({
  A1: 'A1 — Sơ cấp', A2: 'A2 — Sơ trung cấp', B1: 'B1 — Trung cấp',
  B2: 'B2 — Trung cao cấp', C1: 'C1 — Cao cấp', C2: 'C2 — Thành thạo',
  [CEFR_UNCLASSIFIED]: 'Chưa phân loại / không đủ căn cứ'
});
export const CEFR_LABELS_EN = Object.freeze({
  A1: 'A1 — Beginner', A2: 'A2 — Elementary', B1: 'B1 — Intermediate',
  B2: 'B2 — Upper intermediate', C1: 'C1 — Advanced', C2: 'C2 — Proficient',
  [CEFR_UNCLASSIFIED]: 'Unclassified / not enough evidence'
});
// New learners start at B2+C1: the band the exam actually tests. C2 stays off
// until the learner asks for it, A1–B1 are always one click away, and
// Unclassified is never switched on automatically.
export const DEFAULT_CEFR_LEVELS = Object.freeze(['B2', 'C1']);

export function defaultCefrSelection() {
  return { version: CEFR_SELECTION_VERSION, levels: [...DEFAULT_CEFR_LEVELS], unclassified: false };
}

// The stored level of a row is read from its `level:*` tag. Only a real tag is
// trusted; anything else is `Unclassified`. The app never infers a level from a
// word's spelling, frequency or the phrase it appears in.
export function entryCefrLevel(entry) {
  const tags = Array.isArray(entry?.tags) ? entry.tags : [];
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const match = tag.match(/^level:(A1|A2|B1|B2|C1|C2)$/i);
    if (match) return match[1].toUpperCase();
  }
  return CEFR_UNCLASSIFIED;
}

// Phrases are judged by their own recorded level only: a B2 idiom is not a B1
// phrase because one constituent word is B1.
export function phraseCefrLevel(phrase) {
  const tags = Array.isArray(phrase?.tags) ? phrase.tags : [];
  for (const tag of tags) {
    if (typeof tag === 'string') {
      const match = tag.match(/^level:(A1|A2|B1|B2|C1|C2)$/i);
      if (match) return match[1].toUpperCase();
    }
  }
  const direct = typeof phrase?.level === 'string' ? phrase.level.toUpperCase() : '';
  return CEFR_LEVELS.includes(direct) ? direct : CEFR_UNCLASSIFIED;
}

// A phrase is in scope when its *own* recorded level is selected. A phrase with
// no defensible level stays Unclassified: it is never given the level of a
// constituent word, and it only appears when the learner opens Unclassified.
export function phraseMatchesCefrSelection(entry, selection) {
  const normalized = sanitizeCefrSelection(selection);
  const level = phraseCefrLevel(entry);
  if (level === CEFR_UNCLASSIFIED) return normalized.unclassified === true;
  return normalized.levels.includes(level);
}

export function filterPhrasesByCefr(phrases, selection) {
  return (Array.isArray(phrases) ? phrases : []).filter(entry => phraseMatchesCefrSelection(entry, selection));
}

export function countPhrasesByCefr(phrases) {
  const counts = {};
  for (const level of CEFR_SELECTOR_OPTIONS) counts[level] = 0;
  for (const entry of Array.isArray(phrases) ? phrases : []) counts[phraseCefrLevel(entry)] += 1;
  return counts;
}

export function selectedCefrLevels(selection) {
  const normalized = sanitizeCefrSelection(selection);
  const levels = [...normalized.levels];
  if (normalized.unclassified) levels.push(CEFR_UNCLASSIFIED);
  return levels;
}

// The membership identity of a selection, in a form that can be compared with `===`.
//
// `sanitizeCefrSelection` keeps the learner's own order in `levels`, so two records that select
// the same set of levels can serialise differently (`B2,C1` and `C1,B2`). Membership is all any
// consumer of the filter actually uses — every rule below tests `includes`, never position — so an
// order-sensitive key produces cache misses and duplicate cached views for one and the same deck.
// Emitting the levels in `CEFR_LEVELS` order makes the key a function of membership alone.
// It is a key, not a display order: nothing here changes the order `selectedCefrLevels` returns.
function signatureOfNormalized(normalized) {
  return `${CEFR_LEVELS.filter(level => normalized.levels.includes(level)).join(',')}|${normalized.unclassified ? 1 : 0}`;
}

export function cefrSelectionSignature(selection) {
  return signatureOfNormalized(sanitizeCefrSelection(selection));
}

export function cefrSelectionIsActive(selection) {
  return selectedCefrLevels(selection).length > 0;
}

// ---- Sense-level CEFR model (v1.0.0) ---------------------------------------
// A headword's CEFR level belongs to an individual lexical sense, not to the
// headword as a whole. Rows built by scripts/build_senses.py carry a normalized
// `senses` array; older embedded builds, old exports and old backups have only
// the headword-level `level:*` tag, so the fallback wraps the legacy fields in
// a single sense. Every consumer therefore works with senses and stored user
// data needs no migration (progress stays keyed by entry id).
export const entrySensesCache = new WeakMap();
export const senseViewCache = new WeakMap();

// ---- sense fields carried only when they say something ---------------------
// Every sense in the generated vocabulary repeats its headword's part of speech and gloss, and its
// provenance repeats a value shared by thousands of senses. Carried in full, those repetitions are
// 7.4 MB of the 23.9 MB page - 31% of the payload, and 7.4 MB of JSON the browser must parse before
// the first card appears. Measured breakdown of the vocabulary block: `senses` 6.27 MB, of which
// `sources` 3.21 MB, `rationale` 1.18 MB and `evidence` 0.14 MB.
//
// The build therefore emits a sense field only when it differs from its default, and this table
// restores the default on the way in. The rule is a fallback, not a rewrite: an absent or empty field
// resolves to exactly what the full form carried.
//
// Two defaults are not the empty string:
//   * `meaning` falls back to the headword's gloss and `pos` to the headword's part of speech.
//   * `confidence` is fully determined by `evidence` for every generated sense except 39 editorial
//     estimates, which say LOW. Those keep the field; the other 8,889 senses omit it.
export const SENSE_EVIDENCE_CONFIDENCE = {
  source_supported: 'HIGH',
  cross_validated: 'HIGH',
  disputed: 'MEDIUM',
  editorial_estimate: 'MEDIUM',
};

// `evidence` is a whole-document default when one value covers an entire payload; otherwise the build
// cannot omit it and every sense keeps its own. The loader sets this before anything reads a sense,
// and `null` means "no document default".
export const senseFieldDefaults = { evidence: null };

// Restores the derived fields a stripped sense left out. The input is the object entrySenses() is
// already building, so this adds a string property at most once per sense and never copies a sense.
function restoreSenseDefaults(sense) {
  if (sense.evidence === 'legacy_fallback' && senseFieldDefaults.evidence) {
    sense.evidence = senseFieldDefaults.evidence;
  }
  if (sense.confidence === '' && sense.evidence !== 'legacy_fallback') {
    const derived = SENSE_EVIDENCE_CONFIDENCE[sense.evidence];
    if (derived) sense.confidence = derived;
  }
  return sense;
}

export function entrySenses(entry) {
  if (entry && typeof entry === 'object') {
    const cached = entrySensesCache.get(entry);
    if (cached) return cached;
  }
  const senses = Array.isArray(entry?.senses) ? entry.senses.filter(sense => sense && typeof sense === 'object') : [];
  const built = senses.length
    ? senses.map((sense, index) => {
        const raw = String(sense.cefr ?? '').toUpperCase();
        return restoreSenseDefaults({
          senseId: typeof sense.senseId === 'string' && sense.senseId ? sense.senseId : `${entry?.id ?? '?'}-s${index + 1}`,
          label: typeof sense.label === 'string' ? sense.label : '',
          meaning: typeof sense.meaning === 'string' && sense.meaning ? sense.meaning : String(entry?.meaning ?? ''),
          pos: typeof sense.pos === 'string' && sense.pos ? sense.pos : String(entry?.pos ?? ''),
          cefr: CEFR_LEVELS.includes(raw) ? raw : CEFR_UNCLASSIFIED,
          evidence: typeof sense.evidence === 'string' ? sense.evidence : 'legacy_fallback',
          confidence: typeof sense.confidence === 'string' ? sense.confidence : '',
          // C2 (owner decision 2026-12-20): definitions ship in the artifact, so the
          // restore rule has to carry them or the document would hold fields the
          // runtime drops. Empty means "this sense has none", which is the honest
          // value for the senses WordNet has no lemma for. No view renders them yet;
          // that is C3.
          definition: typeof sense.definition === 'string' ? sense.definition : '',
          definitionSource: typeof sense.definitionSource === 'string' ? sense.definitionSource : '',
          definitionLocator: typeof sense.definitionLocator === 'string' ? sense.definitionLocator : ''
        });
      })
    : [{
        senseId: `${entry?.id ?? '?'}-s1`,
        label: '',
        meaning: String(entry?.meaning ?? ''),
        pos: String(entry?.pos ?? ''),
        cefr: entryCefrLevel(entry),
        evidence: 'legacy_fallback',
        confidence: '',
        definition: '',
        definitionSource: '',
        definitionLocator: ''
      }];
  if (entry && typeof entry === 'object') entrySensesCache.set(entry, built);
  return built;
}

// The membership rule, on an already-sanitised selection.
//
// `senseMatchesCefr` used to sanitise per sense, which meant rebuilding the
// normalised level list once for every sense of every entry on every render
// (the profile of a full redraw put 43 ms there). The rule below is the same
// comparison; only the normalisation moved out of the loop.
function senseMatchesNormalized(sense, normalized) {
  const level = sense && CEFR_LEVELS.includes(sense.cefr) ? sense.cefr : CEFR_UNCLASSIFIED;
  if (level === CEFR_UNCLASSIFIED) return normalized.unclassified === true;
  return normalized.levels.includes(level);
}

export function senseMatchesCefr(sense, selection) {
  return senseMatchesNormalized(sense, sanitizeCefrSelection(selection));
}

// The senses of an entry that fall inside the current selection. This is the
// single authoritative narrowing used by sessions, options, badges and counts.
// The selection is normalised once, not once per sense.
export function sensesMatchingCefr(entry, selection) {
  const normalized = sanitizeCefrSelection(selection);
  return entrySenses(entry).filter(sense => senseMatchesNormalized(sense, normalized));
}

// v1.0.0: an entry is in scope when at least one of its senses is in scope.
// For legacy single-sense rows this is exactly the old headword-tag rule, so
// old data and old behaviour are preserved bit-for-bit.
function entryMatchesNormalized(entry, normalized) {
  return entrySenses(entry).some(sense => senseMatchesNormalized(sense, normalized));
}

export function entryMatchesCefr(entry, selection) {
  return entryMatchesNormalized(entry, sanitizeCefrSelection(selection));
}

// The learning view of an entry: only the senses inside the current selection,
// each keeping its own CEFR level and atomic POS. The combined gloss (and POS
// when narrowed) is rebuilt from those senses, so a level the learner switched
// off can never leak into a prompt, an option, a distractor or an answer.
// Memoised per (entry, selectionKey) so WeakMap caches in distractors() hit.
//
// The cache key is the selection's *membership* signature (see cefrSelectionSignature), not the
// raw level order: the same deck asked for as `C1,B2` and as `B2,C1` is the same deck, and the
// per-entry key is built once per filtered pass by the callers below rather than once per entry.
function senseViewEntryNormalized(entry, normalized, cacheKey) {
  let bySelection = entry && typeof entry === 'object' ? senseViewCache.get(entry) : null;
  if (bySelection && bySelection.has(cacheKey)) return bySelection.get(cacheKey);
  const all = entrySenses(entry);
  const senses = all.filter(sense => senseMatchesNormalized(sense, normalized));
  const narrowedPos = senses.length ? [...new Set(senses.map(s => s.pos).filter(Boolean))].join('/') : '';
  const view = senses.length === all.length
    ? { ...entry, senses: all }
    : {
        ...entry,
        pos: narrowedPos || entry?.pos || '',
        senses,
        meaning: senses.map(sense => sense.meaning).filter(Boolean).join('; ')
      };
  if (entry && typeof entry === 'object') {
    if (!bySelection) {
      bySelection = new Map();
      senseViewCache.set(entry, bySelection);
    }
    bySelection.set(cacheKey, view);
  }
  return view;
}

export function senseViewEntry(entry, selection) {
  const normalized = sanitizeCefrSelection(selection);
  return senseViewEntryNormalized(entry, normalized, signatureOfNormalized(normalized));
}

// Filtering is a pure view over the deck: it never edits an entry, never
// touches `progress`, and never changes a learning state.
export function filterVocabularyByCefr(vocabulary, selection) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  // PERF: normalise the selection once for the whole pass. The result is the same
  // as normalising per sense because sanitizeCefrSelection is idempotent (tested),
  // and per-sense normalisation was the largest JS cost in the cold-start profile.
  const normalized = sanitizeCefrSelection(selection);
  // The per-entry call used to normalise the same selection again for every entry (3215 times per
  // redraw); the normalised value is passed straight to the membership test instead.
  return entries.filter(entry => entryMatchesNormalized(entry, normalized));
}

// The sense-filtered view every learning consumer draws from: an in-scope
// entry plus only its in-scope senses and their glosses.
//
// PERF: the selection is normalised once for the pass and the membership signature is
// computed once, not per entry. The call below used to route through `senseViewEntry`,
// which re-ran `sanitizeCefrSelection` (allocating a fresh record and a copied level list)
// for every one of the ~6,800 rows on every call to this function.
export function filterVocabularySensesByCefr(vocabulary, selection) {
  const normalized = sanitizeCefrSelection(selection);
  const signature = signatureOfNormalized(normalized);
  // One pass, one array. The previous version filtered the deck into one array
  // and mapped it into a second one; the filter is inlined here so the pass
  // allocates a single array of the in-scope rows.
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const view = [];
  for (const entry of entries) {
    if (!entryMatchesNormalized(entry, normalized)) continue;
    view.push(senseViewEntryNormalized(entry, normalized, signature));
  }
  return view;
}

export function cefrEligibleIds(vocabulary, selection) {
  return new Set(filterVocabularyByCefr(vocabulary, selection).map(entry => entry.id));
}

// Headword counts and sense counts are distinguished: a multi-sense headword is
// counted once per level in which it has at least one sense (chips), while
// countSensesByCefr counts the senses themselves.
export function countVocabularyByCefr(vocabulary) {
  const counts = {};
  for (const level of CEFR_SELECTOR_OPTIONS) counts[level] = 0;
  // PERF: a headword is counted once per level in which it has a sense. The
  // previous version built a `Set` (and the array it was made from) for every
  // one of the 8,852 rows, at boot, to deduplicate two or three level strings.
  // A stamp array over the seven known levels does the same job without
  // allocating per row: `stamps[index] === stamp` means "already counted in
  // this row".
  const levelIndex = new Map(CEFR_SELECTOR_OPTIONS.map((level, index) => [level, index]));
  const stamps = new Int32Array(CEFR_SELECTOR_OPTIONS.length);
  let stamp = 0;
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    stamp += 1;
    for (const sense of entrySenses(entry)) {
      const index = levelIndex.get(sense.cefr);
      // A level outside the known set cannot occur (`entrySenses` maps it to
      // UNCLASSIFIED), but the counter stays open for it rather than dropping
      // the row silently.
      if (index === undefined) { counts[sense.cefr] = (counts[sense.cefr] || 0) + 1; continue; }
      if (stamps[index] === stamp) continue;
      stamps[index] = stamp;
      counts[sense.cefr] += 1;
    }
  }
  return counts;
}

export function countSensesByCefr(vocabulary) {
  const counts = {};
  for (const level of CEFR_SELECTOR_OPTIONS) counts[level] = 0;
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    for (const sense of entrySenses(entry)) counts[sense.cefr] = (counts[sense.cefr] || 0) + 1;
  }
  return counts;
}

// The CEFR badge shown during learning, tied to the specific sense being
// studied. It never contains the definition, so it cannot reveal the answer;
// with meanings hidden the badge stays visible while the gloss stays hidden.
export const CEFR_EVIDENCE_LABELS = {
  vi: {
    cross_validated: 'đối chiếu độc lập',
    source_supported: 'theo nguồn chuẩn',
    disputed: 'nguồn khác nhau (đã phân giải)',
    editorial_estimate: 'ước lượng biên tập',
    unresolved: 'chưa xác định'
  },
  en: {
    cross_validated: 'cross-validated',
    source_supported: 'source-supported',
    disputed: 'disputed (hierarchy-resolved)',
    editorial_estimate: 'editorial estimate',
    unresolved: 'unresolved'
  }
};

export function cefrBadgeHtml(sense, lang = null) {
  const activeLang = lang === 'en' || (lang === null && typeof document !== 'undefined' && document.documentElement?.lang === 'en') ? 'en' : 'vi';
  const level = sense && CEFR_LEVELS.includes(sense.cefr) ? sense.cefr : CEFR_UNCLASSIFIED;
  const unclassifiedText = activeLang === 'en' ? 'unclassified' : 'chưa phân loại';
  const parts = [`CEFR ${level === CEFR_UNCLASSIFIED ? unclassifiedText : level}`];
  if (sense?.label) parts.push(`${activeLang === 'en' ? 'sense' : 'nghĩa'}: ${sense.label}`);
  if (sense?.evidence && sense.evidence !== 'legacy_fallback') {
    const evLabel = CEFR_EVIDENCE_LABELS[activeLang][sense.evidence] || sense.evidence;
    parts.push(`${activeLang === 'en' ? 'evidence' : 'bằng chứng'}: ${evLabel}${sense.confidence ? ` · ${sense.confidence}` : ''}`);
  }
  const estimateClass = sense?.evidence === 'editorial_estimate' ? ' cefr-estimate' : '';
  const dataEvidence = sense?.evidence ? ` data-evidence="${escapeHtml(sense.evidence)}"` : '';
  return `<span class="cefr-badge cefr-badge-${escapeHtml(level)}${estimateClass}"${dataEvidence} title="${escapeHtml(parts.join(' · '))}">${escapeHtml(level === CEFR_UNCLASSIFIED ? '—' : level)}</span>`;
}

export function entryCefrBadgesHtml(entry, selection = null, lang = null) {
  const senses = selection ? sensesMatchingCefr(entry, selection) : entrySenses(entry);
  return senses.map(sense => cefrBadgeHtml(sense, lang)).join('');
}

export function sanitizeCefrSelection(value) {
  // Anything that is not a versioned selection object is corrupt storage: fall
  // back to the documented default instead of silently showing no words.
  if (!value || typeof value !== 'object' || Array.isArray(value) || value.version !== CEFR_SELECTION_VERSION) {
    return defaultCefrSelection();
  }
  // A missing or non-array `levels` field is a structurally broken record, not a
  // learner choice: falling through to `[]` would empty the whole deck without
  // telling anyone, which is exactly what the default fallback exists to avoid.
  if (!Array.isArray(value.levels)) return defaultCefrSelection();
  const rawLevels = value.levels;
  const levels = [...new Set(rawLevels
    .filter(level => typeof level === 'string')
    .map(level => level.toUpperCase())
    .filter(level => CEFR_LEVELS.includes(level)))];
  // An explicit empty selection is a real choice (the learner may switch every
  // level off) and is preserved. A non-empty list in which nothing survived
  // normalisation is garbage from another shape, so it is reset too.
  if (rawLevels.length > 0 && levels.length === 0) return defaultCefrSelection();
  return { version: CEFR_SELECTION_VERSION, levels, unclassified: value.unclassified === true };
}

// One reducer for one click: the UI only binds this to the chip, so the toggle
// rules are testable without a browser.
export function toggleCefrLevel(selection, level) {
  const base = sanitizeCefrSelection(selection);
  const key = String(level || '').toUpperCase();
  if (key === CEFR_UNCLASSIFIED) {
    return sanitizeCefrSelection({ ...base, unclassified: !base.unclassified });
  }
  if (!CEFR_LEVELS.includes(key)) return base;
  const levels = base.levels.includes(key)
    ? base.levels.filter(item => item !== key)
    : CEFR_LEVELS.filter(item => item === key || base.levels.includes(item));
  return sanitizeCefrSelection({ ...base, levels });
}

export function loadCefrSelection(storage = memorySafeStorage()) {
  return sanitizeCefrSelection(readJson(storage, STUDY_STORAGE_KEYS.cefr, null));
}

export function saveCefrSelection(selection, storage = memorySafeStorage()) {
  // Callers may pass a partial object; the stored record always carries the
  // schema version so a future shape change can migrate instead of guessing.
  const payload = selection && typeof selection === 'object' && !Array.isArray(selection) && selection.version === undefined
    ? { ...selection, version: CEFR_SELECTION_VERSION }
    : selection;
  return writeJson(storage, STUDY_STORAGE_KEYS.cefr, sanitizeCefrSelection(payload));
}
