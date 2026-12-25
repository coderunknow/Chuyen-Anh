import { STATES } from './constants.js';

export const VALID_STATES = new Set(Object.values(STATES));
// Some records keep a previous-app gloss in `notes` behind this internal marker.
// It is historical metadata, not the current definition, so it must never be
// printed as ordinary learner-facing text.
export const PREVIOUS_APP_DEFINITION_PREFIX = 'Previous app definition (data/vocabulary.json): ';
// The preference keys that gate a dashboard or celebration component (v1.1.0 E1).
// Declared once, next to the defaults they select between: the settings page builds
// its rows from this list, the action that writes a switch validates against it, and a
// new switch is therefore unusable until it appears here — which is what keeps the
// whitelist in `sanitizePrefs`, the Settings markup and the view's gates from drifting
// into three different lists of keys.
export const COMPONENT_PREF_KEYS = Object.freeze(['panelSignals', 'panelActivity', 'panelWeakSpotlight',
  'panelXp', 'panelLevels', 'panelBadges', 'panelStreaks', 'celebrations', 'speech']);

export const STORAGE_KEYS = Object.freeze({
  progress: 'chuyen-anh.progress.v1',
  prefs: 'chuyen-anh.prefs.v1',
  favorites: 'chuyen-anh.favorites.v1',
  history: 'chuyen-anh.history.v1',
  streak: 'chuyen-anh.streak.v1'
});
// GM-02 award markers, mirrored outside the progress record. The stable build (v1.0.0) shares the
// progress key and rewrites every record through a sanitizer that does not know `xpAwards`; a
// separate key is the only place a marker survives that round trip. It is NOT in STORAGE_KEYS: the
// markers already travel inside the progress records of a backup, and the v1 backup contract lists
// exactly STORAGE_KEYS. See scheduler.js and docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md.
export const XP_AWARD_STORAGE_KEY = 'chuyen-anh.xp-awards.v1';
// UI language is intentionally stored outside prefs and the v1 backup contract.
export const LANGUAGE_STORAGE_KEY = 'chuyen-anh.language.v1';

// Session history retention. Memory, storage, the exported backup and the importer
// all keep the same last-N window: otherwise a session could hold more entries
// than the importer accepts and a backup/restore round trip would drop the oldest
// sessions without telling anyone.
export const HISTORY_LIMIT = 50;

export const DEFAULT_PREFS = Object.freeze({
  sessionSize: 20,
  keyboardShortcuts: true,
  darkMode: false,
  lookupCefrNarrow: false,
  // 'stable' is the released build; 'preview' opts into the preview channel.
  // Default 'stable' keeps every existing device's behaviour unchanged.
  channel: 'stable',
  // v1.1.0 E1 — the personalisation and celebration components are individually
  // switchable (roadmap §9 Phase E). The rule is "defaults off unless evidence
  // supports on" for anything NEW, and "unchanged" for anything already shipped:
  // switching the heatmap or the celebrations off by default would take features
  // away from existing learners without any evidence that they are unwanted, which
  // the roadmap lists as a change that needs proof. `panelSignals` is the only
  // default-off entry because the panel it gates does not exist before this release.
  //
  // `panelLevels` and `panelStreaks` (GM-01, owner answer 72) gate components that already
  // ship visible — the level figure inside the XP panel and the study-streak metric — so
  // they follow the same "unchanged for anything already shipped" rule and default to
  // `true`. Turning them off by default would hide numbers learners can already see, which
  // is exactly the evidence-free behaviour change the rule above refuses. Both switches
  // only hide: like XP, the level and the streak keep being computed either way.
  panelSignals: false,
  panelActivity: true,
  panelXp: true,
  panelLevels: true,
  panelBadges: true,
  panelStreaks: true,
  speech: false,
  // Not a switch: an accent choice, validated against SPEECH_ACCENTS rather than coerced
  // to a boolean, so it must never enter COMPONENT_PREF_KEYS.
  speechAccent: 'en-GB',
  panelWeakSpotlight: true,
  celebrations: true
});

// Precomputed once: the ASCII test is the hot path, because every English
// headword is ASCII and NFD + mark stripping costs ~15 µs per call.
export const ASCII_ONLY_RE = /^[\x00-\x7F]*$/;

// The result is a pure function of the stringified input, so re-normalising
// the same headword or gloss on every availability sweep repeats NFD work and
// allocates a fresh string each time. The memo is bounded (FIFO eviction):
// learner-influenced text must never make the cache grow without limit, and a
// cache hit reuses the previously computed string instead of re-allocating it.
const NORMALIZE_CACHE_LIMIT = 384;
const normalizeCache = new Map();

export function normalize(value) {
  const text = String(value ?? '');
  const cached = normalizeCache.get(text);
  if (cached !== undefined) return cached;
  let result;
  if (ASCII_ONLY_RE.test(text)) {
    result = text.toLowerCase().trim().replace(/\s+/g, ' ');
  } else {
    result = text
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .trim()
      .replace(/\s+/g, ' ');
  }
  if (normalizeCache.size >= NORMALIZE_CACHE_LIMIT) normalizeCache.delete(normalizeCache.keys().next().value);
  normalizeCache.set(text, result);
  return result;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);
}

// The search view marks the matches in a row and then inserts the row as HTML.
// Marking the *escaped* string matches entity names ("amp", "lt", "#39") and
// splits the entity, so the raw text is marked first and every piece is escaped
// afterwards. Highlighting therefore never changes the text the learner reads.
// Compiled once per distinct query, not once per cell: a keystroke highlights every word and every
// gloss on the page against the same query, and building the same RegExp fifty times was pure cost.
// Bounded, because the field is free text — a cleared cache is a recompile, nothing more.
const highlightPatterns = new Map();

/**
 * One character reduced exactly the way `normalize()` reduces it: NFD, combining marks dropped,
 * `đ`/`Đ` → `d`, lowercased. Written per character rather than by calling `normalize()` because
 * `normalize()` owns a bounded memo that a page of rows would thrash, and because its trim and
 * whitespace collapse move offsets without helping a term match (no term contains whitespace).
 *
 * The combining-mark test is a code-point range rather than a regular expression so that this file
 * gains no new escape sequences to get wrong; it is the same range `normalize()` strips.
 */
function normalizeHighlightPiece(ch) {
  let decomposed = '';
  for (const part of ch.normalize('NFD')) {
    const code = part.codePointAt(0);
    if (code >= 0x300 && code <= 0x36f) continue;
    decomposed += part;
  }
  return decomposed.replace(/[đĐ]/g, 'd').toLowerCase();
}

/**
 * `normalize()`'s text for `text`, plus the map that puts any match back on the original string.
 *
 * The search filter matches against normalised text, so the highlighter has to as well: a query typed
 * as `nghich` (or with combining marks, or with `d` where the row says `đ`) filters the row in and used
 * to mark nothing, because the RegExp was built from the raw query and run over the raw row. Two
 * parallel arrays do the translation — `starts[i]` is the offset of the source character that produced
 * normalised character `i`, `ends[i]` is the offset just past it — so a match becomes a slice of the
 * ORIGINAL text and the learner always reads exactly what was stored.
 *
 * A source character that normalises to nothing (a lone combining mark) contributes no normalised
 * character, so it is folded into the previous character's `end`: a match that ends on `e` still
 * covers `é`'s accent, and highlighting never drops a code point the row displays.
 */
function normalizeWithMap(text) {
  const starts = [];
  const ends = [];
  let out = '';
  let i = 0;
  for (const ch of text) {
    const start = i;
    i += ch.length;
    const piece = normalizeHighlightPiece(ch);
    if (!piece) {
      if (ends.length) ends[ends.length - 1] = i;
      continue;
    }
    out += piece;
    for (let k = 0; k < piece.length; k += 1) { starts.push(start); ends.push(i); }
  }
  return { text: out, starts, ends };
}

/**
 * The pattern that marks a query in displayed text.
 *
 * `query` arrives already normalised (see `highlightMatch`), so the terms this builds are the same
 * terms `queryTerms()` hands the filter, and the two can no longer disagree about what matched. The
 * terms are split on whitespace and alternated, because that is the rule the search filter itself
 * uses: every term must occur somewhere, in any order. Marking the raw query as one contiguous phrase
 * marked nothing at all for `work menial` on a row reading "menial work" — a row the filter had
 * already matched and ranked. Alternating longest-first means a short term cannot claim the inside of a
 * longer one at the same position (`ad` must not eat `adversity` when `adversity` was typed).
 *
 * Returns null when the pattern cannot be built or used: a query with tens of thousands of atoms (the
 * search field has no length cap) overflows the engine's own matcher, and the caller then falls back to
 * plain escaped text rather than to an unescaped one.
 */
function highlightPattern(query) {
  const cached = highlightPatterns.get(query);
  if (cached !== undefined) return cached;
  let pattern = null;
  try {
    const terms = [...new Set(query.split(/\s+/).filter(Boolean))]
      .sort((a, b) => b.length - a.length);
    if (terms.length) {
      // V8 compiles a RegExp body lazily, so the constructor can succeed and the first use still
      // throw; `matchAll` is what would throw, and the caller's try/catch covers it.
      pattern = new RegExp(terms.map(term => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    }
  } catch {
    pattern = null;
  }
  if (highlightPatterns.size > 32) highlightPatterns.clear();
  highlightPatterns.set(query, pattern);
  return pattern;
}

export function highlightMatch(text, query) {
  const source = String(text ?? '');
  const needle = String(query ?? '').trim();
  if (!needle) return escapeHtml(source);
  // Each segment is escaped on its own and the markers are added between the
  // escaped segments. No sentinel character is used, so stored text containing
  // control characters cannot create a stray <mark> or </mark>.
  try {
    // The pattern is built from the NORMALISED query, which is what the filter matched on, so a query
    // without diacritics (or with `d` for `đ`) marks the row it just ranked instead of highlighting
    // nothing. The cache key is that normalised form, so `nghịch` and `nghich` share one RegExp.
    const pattern = highlightPattern(normalize(needle));
    if (!pattern) return escapeHtml(source);
    // ASCII rows keep the identity mapping: NFD, mark stripping and `đ` are all no-ops there, so the
    // offsets of a match in the source are the offsets of the match in the row — which is every
    // English headword, and the reason this path stays allocation-free.
    const mapped = ASCII_ONLY_RE.test(source) ? null : normalizeWithMap(source);
    const haystack = mapped ? mapped.text : source;
    let out = '';
    let last = 0;
    let found = false;
    for (const match of haystack.matchAll(pattern)) {
      if (!match[0]) continue;
      const from = mapped ? mapped.starts[match.index] : match.index;
      const to = mapped ? mapped.ends[match.index + match[0].length - 1] : match.index + match[0].length;
      // The map is monotonic, so these guards are belt-and-braces: they exist so that a malformed
      // match can only ever lose a highlight, never reorder or overlap one.
      if (from === undefined || to === undefined || to <= from || from < last) continue;
      found = true;
      out += escapeHtml(source.slice(last, from)) + '<mark>' + escapeHtml(source.slice(from, to)) + '</mark>';
      last = to;
    }
    if (!found) return escapeHtml(source);
    return out + escapeHtml(source.slice(last));
  } catch {
    return escapeHtml(source);
  }
}

export function memorySafeStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function readJson(storage, key, fallback) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

// Baselines belong to a browser tab's live store, so they are registered against the storage object
// once, wherever the storage came from (a test's memory store or the page's localStorage). A write
// then advances the record without every save function having to take an extra parameter.
const storageBaselines = new WeakMap();

export function registerStorageBaseline(storage, base) {
  if (storage && base) storageBaselines.set(storage, base);
  return storage;
}

export function writeJson(storage, key, value) {
  if (!storage) return false;
  let text;
  try {
    text = JSON.stringify(value);
    storage.setItem(key, text);
  } catch {
    return false;
  }
  // Keep a live tab's concurrency record current: a direct single-store write must not make the
  // next staged save look like another tab's change (see registerStorageBaseline).
  const base = storageBaselines.get(storage);
  if (base) base.set(key, text);
  return true;
}

// Staged all-or-nothing writes for the importer: the save functions run against
// a recording proxy first, so the exact payloads are known before a single real
// key changes (RT-07). commit() preflights the quota, writes the shrinking keys
// first and rolls every key back to its snapshot if any write still fails, so a
// failed import never leaves a half-written store behind and a successful one
// never reports success with a block missing.
//
// `base` is the original snapshot: the stored value of each key at the moment it
// was first staged. Another tab can change a key after that point. commit()
// compares every staged key with its base and refuses ('conflict') if any of
// them changed, so a newer value written by another tab is never overwritten
// silently. This is an optimistic conflict check, not an atomic compare-and-set:
// localStorage has no such primitive, so a change landing between the check and
// the first write is not excluded. The check narrows that window; it does not
// close it.
// Applies a preference change so that "the setting is on" means "the setting is stored".
//
// Reported on PR #120 as [P2]: `learnerStores.persist()` returns false when storage is unavailable, the quota
// is exceeded, or another tab changed a store since this tab read it. The Settings setters ignored that
// result and returned true after mutating `prefs`, so the handler took its success path and redrew a value
// that existed only in memory — and after a reload the switch was back where it started, with no explanation.
//
// On failure this adopts the value the STORE holds rather than restoring the value this call replaced. Those
// differ: a conflict means the other tab's newer data was just reloaded into memory, and putting this tab's
// rejected choice back on top of it would overwrite that tab's accepted state in the UI the learner is
// looking at. `readStored` returns the persisted prefs object (or null when there is none).
export function applyPreference({ prefs, key, value, persist, readStored }) {
  if (!prefs || typeof key !== 'string') return false;
  const previous = prefs[key];
  prefs[key] = value;
  if (persist() !== false) return true;
  let stored = null;
  try { stored = readStored(); } catch { stored = null; }
  prefs[key] = stored && Object.prototype.hasOwnProperty.call(stored, key) ? stored[key] : previous;
  return false;
}

export function createWriteStaging(realStorage) {
  const writes = new Map();
  const base = new Map();
  const capture = key => {
    if (base.has(key)) return;
    try { base.set(key, realStorage ? realStorage.getItem(key) : null); }
    catch { base.set(key, UNREADABLE_BASE); }
  };
  const stagedStorage = {
    getItem: key => (realStorage ? realStorage.getItem(key) : null),
    setItem: (key, value) => { capture(key); writes.set(key, String(value)); },
    removeItem: key => { capture(key); writes.set(key, null); }
  };
  return {
    storage: stagedStorage,
    writes,
    base,
    // Snapshot the baseline for keys this staging has not written yet.
    //
    // `capture` above runs on the first write of a key, which is correct for an ordinary persist and wrong
    // for an import that asks the learner to confirm first: the confirmation dialog is a native, blocking
    // call, and another tab keeps running while it is open. If the baseline is taken after the learner
    // answers, the other tab's just-written value IS the baseline, the comparison finds nothing, and the
    // import commits a stale snapshot over newer data — a successful-looking overwrite of work this tab never
    // saw. Preloading before the dialog turns the existing `conflict` path into one that can actually fire.
    preload(keys) { for (const key of keys || []) capture(key); return this; },
    commit: () => commitStagedWrites(realStorage, writes, base)
  };
}

// Marks a key whose snapshot could not be read. Such a key cannot be checked for
// conflicts, so the commit refuses rather than write blind.
const UNREADABLE_BASE = Symbol('unreadable-base');

const IMPORT_PROBE_KEY = '__chuyen-anh.import.probe';

// First probe name that is empty, or null when none is usable. A failed read
// refuses the probe: whether the key holds a value is then unknown.
function chooseEmptyProbeKey(realStorage) {
  for (let i = 0; i < 8; i += 1) {
    const key = i === 0 ? IMPORT_PROBE_KEY : `${IMPORT_PROBE_KEY}.${i}`;
    let existing;
    try { existing = realStorage.getItem(key); } catch { return null; }
    if (existing === null || existing === undefined) return key;
  }
  return null;
}

// Returns true (committed), false (refused, store unchanged), 'conflict' (a staged
// key changed after its snapshot; nothing written) or 'rollback-failed'.
// `base` is optional: without it the commit behaves as it always has. With it, `base` is the caller's record of the values it last read (see learner-stores.js). When it is
// supplied this is an OPTIMISTIC-CONCURRENCY check: a key whose stored text no longer equals what
// the caller last saw belongs to another tab, and the commit refuses instead of overwriting it.
//
// On success the caller owns the new values, so the same `base` is advanced here rather than left
// stale. That matters because a caller persists through more than one path (the learner store's
// routine save, a single-store write, an import); if only one of those refreshed the record, the
// next routine save would compare against an old value, see its own earlier write as a foreign
// change, and refuse a save the learner just made. That was a real data-loss bug: the graded
// answer was dropped and the learner was told the write failed.
export function commitStagedWrites(realStorage, writes, base = null) {
  if (!realStorage) return false;
  if (!writes || writes.size === 0) return true;
  if (base) {
    for (const key of writes.keys()) {
      const seen = base.get(key);
      if (seen === undefined || seen === UNREADABLE_BASE) return false;
      let now;
      try { now = realStorage.getItem(key); } catch { return false; }
      if ((now ?? null) !== (seen ?? null)) return 'conflict';
    }
  }
  const snapshot = new Map();
  try {
    for (const key of writes.keys()) snapshot.set(key, realStorage.getItem(key));
  } catch {
    return false;
  }
  const byteLength = value => new TextEncoder().encode(String(value)).length;
  const restore = order => {
    let ok = true;
    for (const key of order) {
      const value = snapshot.get(key);
      try {
        if (value === null || value === undefined) realStorage.removeItem(key);
        else realStorage.setItem(key, value);
      } catch {
        ok = false;
      }
    }
    return ok;
  };
  // Byte deltas, shrinking keys first: while the whole set fits, every prefix
  // of this order also fits, so progress can free its space before phrases
  // consumes theirs.
  const entries = [...writes.entries()].map(([key, value]) => {
    const before = snapshot.get(key);
    const delta = (value === null ? 0 : byteLength(value))
      - (before === null || before === undefined ? 0 : byteLength(before));
    return { key, value, delta };
  }).sort((a, b) => a.delta - b.delta);
  const netNeed = entries.reduce((sum, entry) => sum + entry.delta, 0);
  if (netNeed > 0) {
    // Probe with the net growth plus a safety margin before touching any real
    // key; a short store must fail cleanly, not halfway through the set.
    // The probe never writes onto a key that already holds a value: a value
    // under the documented probe name belongs to whoever stored it, and no
    // restore path can be trusted to put it back once the store has shrunk.
    // Each candidate is read first and used only when it is empty, so the
    // probe's own cleanup can only ever remove a key the probe created.
    const probeKey = chooseEmptyProbeKey(realStorage);
    if (!probeKey) return false;
    const probeSize = netNeed + 4096 + Math.ceil(netNeed / 2);
    let fits = false;
    try {
      realStorage.setItem(probeKey, 'x'.repeat(probeSize));
      fits = true;
    } catch {
      // The probe value never landed; the store refused the write itself.
    } finally {
      // The key was empty before the probe, so removing it restores the
      // pre-probe state exactly. If even that removal fails, only app-owned
      // scratch text remains under the probe name; no user value is touched.
      try { realStorage.removeItem(probeKey); } catch { /* app-owned residue */ }
    }
    if (!fits) return false;
  }
  try {
    for (const entry of entries) {
      if (entry.value === null) realStorage.removeItem(entry.key);
      else realStorage.setItem(entry.key, entry.value);
    }
    // This caller now owns these values: record them as what it last read, so its next commit
    // compares against reality instead of flagging its own write as another tab's change.
    if (base) for (const entry of entries) base.set(entry.key, entry.value);
    // So does every OTHER record registered against this same storage. A staged commit is often
    // not the only writer: an import commits through its own staging map while the learner-store
    // controller keeps a separate baseline registered here (see registerStorageBaseline), and
    // leaving that one at the pre-import values made the first save after a successful import
    // see the import itself as another tab's change — persist() reported a conflict, reload()
    // adopted the imported stores, and the answer that triggered the save was discarded.
    const registered = storageBaselines.get(realStorage);
    if (registered && registered !== base) {
      for (const entry of entries) registered.set(entry.key, entry.value);
    }
    return true;
  } catch {
    // Roll back in reverse commit order: keys that grew give their space back
    // first (they return to their smaller originals), so a shrunken key can put
    // its larger original back without tripping the quota again. Either way the
    // commit itself failed — but if the rollback also fails the store is half
    // written, so report that distinctly instead of a plain false.
    const rolledBack = restore(entries.map(entry => entry.key).reverse());
    return rolledBack ? false : 'rollback-failed';
  }
}

export function loadLanguage(storage = memorySafeStorage()) {
  try { return storage?.getItem(LANGUAGE_STORAGE_KEY) === 'en' ? 'en' : 'vi'; }
  catch { return 'vi'; }
}

export function saveLanguage(language, storage = memorySafeStorage()) {
  if (!['vi', 'en'].includes(language) || !storage) return false;
  try {
    storage.setItem(LANGUAGE_STORAGE_KEY, language);
    return true;
  } catch {
    return false;
  }
}
