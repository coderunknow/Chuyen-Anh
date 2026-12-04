import { STATES } from './constants.js';

export const VALID_STATES = new Set(Object.values(STATES));
// Some records keep a previous-app gloss in `notes` behind this internal marker.
// It is historical metadata, not the current definition, so it must never be
// printed as ordinary learner-facing text.
export const PREVIOUS_APP_DEFINITION_PREFIX = 'Previous app definition (data/vocabulary.json): ';
export const STORAGE_KEYS = Object.freeze({
  progress: 'chuyen-anh.progress.v1',
  prefs: 'chuyen-anh.prefs.v1',
  favorites: 'chuyen-anh.favorites.v1',
  history: 'chuyen-anh.history.v1',
  streak: 'chuyen-anh.streak.v1'
});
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
  lookupCefrNarrow: false
});

// Precomputed once: the ASCII test is the hot path, because every English
// headword is ASCII and NFD + mark stripping costs ~15 µs per call.
export const ASCII_ONLY_RE = /^[\x00-\x7F]*$/;

export function normalize(value) {
  const text = String(value ?? '');
  if (ASCII_ONLY_RE.test(text)) return text.toLowerCase().trim().replace(/\s+/g, ' ');
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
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
export function highlightMatch(text, query) {
  const source = String(text ?? '');
  const needle = String(query ?? '').trim();
  if (!needle) return escapeHtml(source);
  // Each segment is escaped on its own and the markers are added between the
  // escaped segments. No sentinel character is used, so stored text containing
  // control characters cannot create a stray <mark> or </mark>.
  try {
    const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    let out = '';
    let last = 0;
    let found = false;
    // V8 compiles a RegExp body lazily, so the constructor can succeed and the
    // first use still throw: a query with tens of thousands of atoms (the search
    // field has no length cap) overflows the engine's own matcher. The catch
    // below is the constructor-failure contract: plain escaped text, no <mark>.
    for (const match of source.matchAll(pattern)) {
      if (!match[0]) continue;
      found = true;
      out += escapeHtml(source.slice(last, match.index)) + '<mark>' + escapeHtml(match[0]) + '</mark>';
      last = match.index + match[0].length;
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

export function writeJson(storage, key, value) {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

// Staged all-or-nothing writes for the importer: the save functions run against
// a recording proxy first, so the exact payloads are known before a single real
// key changes (RT-07). commit() preflights the quota, writes the shrinking keys
// first and rolls every key back to its snapshot if any write still fails, so a
// failed import never leaves a half-written store behind and a successful one
// never reports success with a block missing.
export function createWriteStaging(realStorage) {
  const writes = new Map();
  const stagedStorage = {
    getItem: key => (realStorage ? realStorage.getItem(key) : null),
    setItem: (key, value) => { writes.set(key, String(value)); },
    removeItem: key => { writes.set(key, null); }
  };
  return {
    storage: stagedStorage,
    writes,
    commit: () => commitStagedWrites(realStorage, writes)
  };
}

export function commitStagedWrites(realStorage, writes) {
  if (!realStorage) return false;
  if (!writes || writes.size === 0) return true;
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
    const probeKey = '__chuyen-anh.import.probe';
    const probeSize = netNeed + 4096 + Math.ceil(netNeed / 2);
    let fits = false;
    // The probe key is a fixed, documented name, so a pre-existing value under
    // it belongs to whoever stored it — the preflight must overwrite it only
    // for the duration of the probe and put it back afterwards, on success and
    // on failure alike (a collision must never destroy user data or leave the
    // probe string behind).
    let probePrevious = null;
    let probePreviousKnown = true;
    try { probePrevious = realStorage.getItem(probeKey); } catch { probePreviousKnown = false; }
    if (!probePreviousKnown) {
      // The pre-read failed: whether the key holds a value is unknown, so the
      // probe must not run at all — overwriting it could destroy a value we
      // could never put back. Refuse the commit; nothing has been touched.
      return false;
    }
    try {
      realStorage.setItem(probeKey, 'x'.repeat(probeSize));
      fits = true;
    } catch {
      // The probe value never landed; the store refused the write itself.
    } finally {
      try {
        if (probePrevious === null || probePrevious === undefined) realStorage.removeItem(probeKey);
        else realStorage.setItem(probeKey, probePrevious);
      } catch {
        // Restoring the pre-existing value failed even though the (larger)
        // probe write had fit — the store shrank underneath us. Best effort:
        // never leave the probe string behind; fall back to removing the key.
        try { realStorage.removeItem(probeKey); } catch { /* give up quietly */ }
      }
    }
    if (!fits) return false;
  }
  try {
    for (const entry of entries) {
      if (entry.value === null) realStorage.removeItem(entry.key);
      else realStorage.setItem(entry.key, entry.value);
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
