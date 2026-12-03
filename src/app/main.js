
/*
 * Chuyên Anh Flashcard
 * Single-file application: styles, logic, and vocabulary are embedded in index.html.
 * Progress and preferences stay in the browser; there is no API or server state.
 */

export const STATES = Object.freeze({
  NEW: 'new',
  LEARNING: 'learning',
  WEAK: 'weak',
  REVIEW: 'review',
  MASTERED: 'mastered'
});

export const MODES = Object.freeze({
  RECOGNITION: 'recognition',
  RECALL: 'recall',
  SPELLING: 'spelling',
  CLOZE: 'cloze',
  // Productive Vietnamese and self-assessed flashcards are first-class question
  // modes; the four original values keep their meaning for stored sessions and
  // for the sprint retrieval ladder.
  FILL_VI: 'fill_vi',
  FLASHCARD: 'flashcard'
});

export const APP_VERSION = 'v1.0.0';
export const LICENSE_NAME = 'MIT License';
export const LICENSE_COPYRIGHT = '© 2026 coderunknow';
export const LICENSE_TEXT = `MIT License

Copyright (c) 2026 coderunknow

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
`;
export const EXAM_RESULT_SCHEMA_VERSION = '2.0.0';
// Sprint hand-off: a correct first-pass answer moves straight to the next card
// with no dwell timer, and the answer just graded stays on screen as a compact
// strip on that next card. The 1.6 s wait this replaces was pure dead time: it
// made "Học cấp tốc" slower than the ordinary flow for an engaged learner while
// keeping the information on screen no longer than a fixed delay. A wrong answer
// still never advances itself, and practice turns still wait for the learner.
// Single decision point for the hand-off, exported so it can be tested without a
// browser. It intentionally covers the narrow case that is safe to skip a click
// on: a sprint turn that was answered correctly on the first pass.
export function shouldHandOffImmediately({ mode, correct, practice, consolidation = false, revealed = false } = {}) {
  return mode === 'sprint' && correct === true && practice !== true
    && consolidation !== true && revealed !== true;
}
export const SPRINT_LABEL = 'Học cấp tốc';

export const STATE_LABELS = Object.freeze({
  [STATES.NEW]: 'Chưa học',
  [STATES.LEARNING]: 'Đang học',
  [STATES.WEAK]: 'Từ yếu',
  [STATES.REVIEW]: 'Ôn tập',
  [STATES.MASTERED]: 'Thành thạo'
});

export function stateLabel(state) {
  return STATE_LABELS[state] || 'Trạng thái khác';
}

const SESSION_LABELS = Object.freeze({
  priority: 'Phiên ưu tiên',
  flagged: 'Từ khó',
  due: 'Ôn đến hạn',
  weak: 'Từ yếu',
  new: 'Từ mới',
  random: 'Ngẫu nhiên',
  favorites: 'Yêu thích',
  mixed: 'Phiên nhanh',
  sprint: 'Học cấp tốc',
  quick10: 'Nhanh 10 từ',
  quick20: '20 từ',
  quick30: '30 từ'
});

export function sessionModeLabel(mode) {
  return SESSION_LABELS[mode] || 'Phiên học';
}

// One inline icon set keeps the standalone file sharp and consistent without
// relying on platform emoji fonts, remote assets, or a runtime dependency.
const ICON_PATHS = Object.freeze({
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v17H6.5A2.5 2.5 0 0 0 4 22z"/><path d="M4 5.5V22M8 7h8M8 11h8"/>',
  exam: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5M10 12h6M10 16h6"/>',
  overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="m19.4 15 .1.1a1.7 1.7 0 0 1-2.4 2.4l-.1-.1a1.7 1.7 0 0 0-2.9 1.2v.2a1.7 1.7 0 0 1-3.4 0v-.2a1.7 1.7 0 0 0-2.9-1.2l-.1.1a1.7 1.7 0 0 1-2.4-2.4l.1-.1a1.7 1.7 0 0 0-1.2-2.9H4a1.7 1.7 0 0 1 0-3.4h.2a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a1.7 1.7 0 0 1 2.4-2.4l.1.1a1.7 1.7 0 0 0 2.9-1.2V4a1.7 1.7 0 0 1 3.4 0v.2a1.7 1.7 0 0 0 2.9 1.2l.1-.1a1.7 1.7 0 0 1 2.4 2.4l-.1.1a1.7 1.7 0 0 0 1.2 2.9h.2a1.7 1.7 0 0 1 0 3.4h-.2a1.7 1.7 0 0 0-1.2 2.9z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
  spark: '<path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-2-5.8L4 11l6-2.2z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  shuffle: '<path d="m16 3 5 4-5 4"/><path d="M4 7h3c5 0 5 10 10 10h4"/><path d="m16 13 5 4-5 4"/><path d="M4 17h3c1.6 0 2.7-1.4 3.7-3"/>',
  star: '<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  eye: '<path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>',
  eyeOff: '<path d="M10.7 6.2A9.9 9.9 0 0 1 12 6.1c6.4 0 10 5.9 10 5.9a17.6 17.6 0 0 1-2.6 3.2M6.3 8.3A17.2 17.2 0 0 0 2 12s3.6 6.5 10 6.5a9.7 9.7 0 0 0 3.5-.6"/><path d="m3 3 18 18"/>',
  palette: '<path d="M12 21a9 9 0 1 1 9-9c0 2.2-1.8 3.4-3.6 3.4H15a2 2 0 0 0-1.4 3.4A1.9 1.9 0 0 1 12 21z"/><circle cx="7.6" cy="12" r="1.1"/><circle cx="9.9" cy="8.2" r="1.1"/><circle cx="14.4" cy="7.8" r="1.1"/>',
  bolt: '<path d="m13 2-9 12h7l-1 8 10-13h-7z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12 9 5 9-5M3 16l9 5 9-5"/>',
  arrow: '<path d="M7 17 17 7M8 7h9v9"/>',
  brain: '<path d="M12 5.5A3.5 3.5 0 0 0 5.6 4a3.8 3.8 0 0 0-2.1 6.3A4.2 4.2 0 0 0 6 18.1 3.4 3.4 0 0 0 12 18z"/><path d="M12 5.5A3.5 3.5 0 0 1 18.4 4a3.8 3.8 0 0 1 2.1 6.3 4.2 4.2 0 0 1-2.5 7.8A3.4 3.4 0 0 1 12 18zM8 8.5c1.5 0 2.3 1 2.3 2.2M16 8.5c-1.5 0-2.3 1-2.3 2.2M8 14.5c1.5 0 2.3.8 2.3 1.8M16 14.5c-1.5 0-2.3.8-2.3 1.8M12 5.5v12.6"/>',
  repeat: '<path d="m17 2 4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/>',
  interleave: '<path d="M4 6h4c5 0 7 12 12 12h1M4 18h4c2 0 3.6-2 4.8-4.2M16 6h5M18 3l3 3-3 3M18 15l3 3-3 3"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20.8 14.1A8.5 8.5 0 0 1 9.9 3.2 8.5 8.5 0 1 0 20.8 14.1z"/>',
  download: '<path d="M12 3v12m0 0 4-4m-4 4-4-4"/><path d="M4 16v4h16v-4"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  flag: '<path d="M5 21V4"/><path d="M5 4h11l-1.6 3.5L16 11H5"/>',
  flame: '<path d="M12 22c4.4 0 7-2.9 7-6.7 0-3.4-2-5.8-5.1-9.3.2 2.1-.5 3.4-1.6 4.2C12 7.2 10.5 4.3 8.2 2 8.4 6 5 9.1 5 14.2 5 18.7 7.8 22 12 22z"/><path d="M12 22c-1.7-1-2.5-2.3-2.5-4 0-1.4.7-2.5 1.8-3.7.1 1.4.8 2.3 1.9 2.7"/>'
});

export function iconMarkup(name, className = 'icon') {
  const paths = ICON_PATHS[name] || ICON_PATHS.spark;
  return `<svg class="${className}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths}</svg>`;
}

export function recommendedSession(stats) {
  return Number(stats?.due) > 0 ? 'due' : 'quick10';
}

const VALID_STATES = new Set(Object.values(STATES));
// Some records keep a previous-app gloss in `notes` behind this internal marker.
// It is historical metadata, not the current definition, so it must never be
// printed as ordinary learner-facing text.
const PREVIOUS_APP_DEFINITION_PREFIX = 'Previous app definition (data/vocabulary.json): ';
const STORAGE_KEYS = Object.freeze({
  progress: 'chuyen-anh.progress.v1',
  prefs: 'chuyen-anh.prefs.v1',
  favorites: 'chuyen-anh.favorites.v1',
  history: 'chuyen-anh.history.v1',
  streak: 'chuyen-anh.streak.v1'
});
// UI language is intentionally stored outside prefs and the v1 backup contract.
const LANGUAGE_STORAGE_KEY = 'chuyen-anh.language.v1';

// Session history retention. Memory, storage, the exported backup and the importer
// all keep the same last-N window: otherwise a session could hold more entries
// than the importer accepts and a backup/restore round trip would drop the oldest
// sessions without telling anyone.
const HISTORY_LIMIT = 50;

export const DEFAULT_PREFS = Object.freeze({
  sessionSize: 20,
  keyboardShortcuts: true,
  darkMode: false,
  lookupCefrNarrow: false
});

// Precomputed once: the ASCII test is the hot path, because every English
// headword is ASCII and NFD + mark stripping costs ~15 µs per call.
const ASCII_ONLY_RE = /^[\x00-\x7F]*$/;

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
  let marked;
  try {
    const pattern = new RegExp(needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    // V8 compiles a RegExp body lazily, so the constructor can succeed and the
    // first use still throw: a query with tens of thousands of atoms (the search
    // field has no length cap) overflows the engine's own matcher. The fallback
    // is exactly the constructor-failure contract — plain escaped text, no <mark>.
    marked = source.replace(pattern, match => `\u0000${match}\u0001`);
  } catch {
    return escapeHtml(source);
  }
  if (!marked.includes('\u0000')) return escapeHtml(source);
  return escapeHtml(marked).replace(/\u0000/g, '<mark>').replace(/\u0001/g, '</mark>');
}

function memorySafeStorage() {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

function readJson(storage, key, fallback) {
  try {
    const raw = storage?.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(storage, key, value) {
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

const EN_UI_TRANSLATIONS = Object.freeze({
  'Về trang học': 'Go to Study',
  'Sao lưu': 'Backup',
  'Học': 'Study',
  'Tổng quan': 'Overview',
  'Tra cứu': 'Search',
  'Kho đề': 'Exam archive',
  'Cài đặt': 'Settings',
  'Cụm từ': 'Phrases',
  'Cụm động từ': 'Phrasal verb',
  'Thành ngữ': 'Idiom',
  'Kết hợp từ': 'Collocation',
  'Giới từ đi kèm': 'Dependent preposition',
  'Cụm nối ý': 'Linking phrase',
  'Mẫu cấu trúc': 'Structure pattern',
  'Cụm cố định': 'Fixed expression',
  'Tất cả loại cụm': 'All phrase types',
  'Tất cả trình độ': 'All levels',
  'Tìm cụm từ hoặc nghĩa…': 'Search phrases or meanings…',
  'Tìm kiếm cụm từ': 'Search phrases',
  'Lọc loại cụm': 'Filter by phrase type',
  'Lọc trình độ': 'Filter by level',
  'Tổng cụm': 'Total phrases',
  'Đã luyện': 'Practised',
  'Không tìm thấy cụm từ': 'No phrases found',
  'Thử từ khóa khác hoặc bỏ bớt bộ lọc.': 'Try another keyword or fewer filters.',
  'Kho cụm từ nằm trong chính tệp HTML này.': 'The phrase bank is embedded in this HTML file.',
  'Luyện cụm từ': 'Practise phrases',
  'Viết cụm từ tiếng Anh tương ứng': 'Type the matching English phrase',
  'Chọn cụm từ tiếng Anh đúng': 'Choose the correct English phrase',
  'Chọn cụm từ đúng': 'Choose the correct phrase',
  'Gõ cụm từ tiếng Anh…': 'Type the English phrase…',
  'Gõ cụm từ tiếng Anh': 'Type the English phrase',
  'Kiểm tra': 'Check',
  'Cụm tiếp theo': 'Next phrase',
  'Xem kết quả': 'See results',
  'Thoát': 'Exit',
  'Chính xác': 'Correct',
  'Cụm': 'Phrase',
  'Cách dùng': 'Usage',
  'Mẫu': 'Pattern',
  'Nguồn': 'Source',
  'Kết thúc luyện cụm từ': 'Phrase practice finished',
  'Chỉ tiến độ cụm từ thay đổi; lịch ôn của từ vựng giữ nguyên.': 'Only phrase progress changed; the word review schedule is untouched.',
  'đúng ngay lần đầu': 'correct on the first attempt',
  'Cụm đã luyện': 'Phrases practised',
  'Cụm đã từng luyện': 'Phrases ever practised',
  'Luyện tiếp 10 cụm': 'Practise 10 more phrases',
  'Về danh sách cụm': 'Back to the phrase list',
  'Không có cụm từ nào thuộc bộ lọc đang chọn.': 'No phrases belong to the selected filters.',
  'Không thể đọc dữ liệu cụm từ': 'Cannot read the phrase data',
  'Không thể lưu tiến độ cụm từ trên thiết bị này.': 'Cannot save phrase progress on this device.',
  'Hãy nhập câu trả lời trước khi chấm.': 'Type an answer before grading.',
  'Không tìm thấy dữ liệu cụm từ được nhúng trong HTML.': 'The phrase data embedded in the HTML was not found.',
  'Điều hướng chính': 'Main navigation',
  'Thông tin kho đề': 'Exam archive information',
  'Tiến độ và phím tắt': 'Progress and keyboard shortcuts',
  'Phạm vi kho đề': 'Archive scope',
  'Tiến độ': 'Progress',
  'Tổng': 'Total',
  'Thành thạo': 'Mastered',
  'Từ yếu': 'Weak words',
  'Chính xác': 'Accuracy',
  'Khó': 'Difficulty',
  'TỪ / PHIÊN': 'WORDS / SESSION',
  'lượt': 'turns',
  'Phím tắt': 'Keyboard shortcuts',
  'Chọn đáp án': 'Choose an answer',
  'Lật / tiếp': 'Reveal / next',
  'Xác nhận / tiếp': 'Submit / next',
  'Xếp lượt luyện': 'Queue a practice retry',
  'Ứng dụng chạy từ một tệp HTML độc lập · tiến độ flashcard được lưu riêng trên thiết bị này.': 'This app runs from a standalone HTML file · flashcard progress is stored on this device only.',
  'Dùng giao diện sáng': 'Use light theme',
  'Bật giao diện tối': 'Enable dark theme',
  'Xuất bản sao tiến độ học': 'Export study progress backup',
  'Học từ vựng Chuyên Anh': 'Study advanced English vocabulary',
  'Ôn chủ động, gặp lại đúng lúc. Từ chưa học được giới thiệu nghĩa trước khi kiểm tra.': 'Recall actively and review at the right time. New words are introduced with their meaning before testing.',
  'Gợi ý tiếp theo': 'Next suggestion',
  'Bắt đầu với một phiên ngắn': 'Start with a short session',
  'Phiên 10 thẻ ưu tiên mục cần củng cố, rồi chuyển sang các thẻ khác.': 'The 10-card session prioritizes words that need reinforcement, then fills with other words.',
  'Bắt đầu học 10 từ': 'Study 10 words',
  'Ôn từ đến hạn': 'Review due words',
  'Học theo mục tiêu': 'Study by goal',
  'Chọn nhóm từ bạn muốn tập trung hôm nay.': 'Choose a group of words to focus on today.',
  'Đến hạn hôm nay': 'Due today',
  'Ôn các từ đã đến lịch xem lại.': 'Review words that are scheduled for review.',
  'Tập trung vào những từ thường sai.': 'Focus on words you often miss.',
  'Từ mới': 'New words',
  'Xem nghĩa trước, rồi tự nhớ lại.': 'See the meaning first, then practise recalling it.',
  'Đánh dấu từ bằng ngôi sao trong Tra cứu để tạo danh sách.': 'Star words in Search to build a personal list.',
  'Khám phá & phiên nhanh': 'Explore & quick sessions',
  'Trộn cả kho từ hoặc chọn một phiên ngắn theo thời gian bạn có.': 'Mix words from the full collection or choose a short session that fits your time.',
  'Ngẫu nhiên': 'Random',
  'Trộn các trạng thái trong toàn bộ kho.': 'Mix words from all learning states.',
  'Trộn các trạng thái trong phạm vi mức đang chọn.': 'Mix learning states within the selected CEFR levels.',
  'Nguồn từ': 'Word source',
  'Trong phạm vi mức CEFR đang chọn': 'Within the selected CEFR levels',
  'Nguồn từ của phiên học': 'Session word source',
  'Từ + cụm từ': 'Words + phrases',
  'Chỉ từ vựng': 'Words only',
  'Phiên học gồm từ vựng và kho cụm từ (mặc định).': 'Sessions include vocabulary and the phrase bank (default).',
  'Phiên học chỉ dùng từ vựng; kho cụm từ được giữ nguyên nhưng không vào phiên.': 'Sessions use vocabulary only; the phrase bank is kept but never enters a session.',
  'Đang chỉ học từ vựng. Kho cụm từ vẫn còn nguyên trong mục Cụm từ, kèm tiến độ riêng; đổi lại lựa chọn này để học cùng lúc.': 'Words only is on. The phrase bank stays intact under Phrases with its own progress; switch back to study both at once.',
  'Phiên học dùng cả từ vựng và cụm từ. Mỗi cụm từ vẫn theo đúng mức CEFR của chính nó và bộ lọc mức ở trên.': 'Sessions use vocabulary and phrases. Every phrase follows its own CEFR level and the level filter above.',
  'Đã chuyển sang chỉ từ vựng: phiên cụm từ đang mở đã kết thúc, tiến độ cụm từ vẫn được giữ.': 'Switched to words only: the open phrase session ended and phrase progress is kept.',
  'Cấu hình đang là “Chỉ từ vựng” nên kho cụm từ không vào phiên học. Đổi lại thành “Từ + cụm từ” trong mục Học nếu bạn muốn luyện cụm từ.': 'The configuration is “Words only”, so the phrase bank never enters a study session. Switch back to “Words + phrases” under Study to practise phrases.',
  'Các từ yêu thích của bạn đều nằm ngoài mức CEFR đang chọn. Hãy bật lại mức của chúng trong mục Học.': 'All your favourite words are outside the selected CEFR levels. Re-enable their levels under Study.',
  'Nhanh 10 từ': 'Quick 10 words',
  'Một phiên ngắn để bắt đầu.': 'A short session to get started.',
  'Phiên vừa phải cho một lượt ôn.': 'A moderate review session.',
  'Phiên dài hơn để luyện tập trung.': 'A longer session for focused practice.',
  'HỌC CẤP TỐC': 'STUDY SPRINT',
  'Bắt đầu học cấp tốc': 'Start study sprint',
  'Ba nguyên tắc học': 'Three learning principles',
  'Gợi nhớ chủ động': 'Active recall',
  'Tự nhớ trước khi xem đáp án.': 'Try to recall the answer before revealing it.',
  'Ôn cách quãng': 'Spaced repetition',
  'Từ sai gặp lại sớm; từ đúng giãn dần.': 'Missed words return sooner; mastered words appear less often.',
  'Đan xen': 'Interleaving',
  'Đổi dạng câu hỏi để luyện linh hoạt.': 'Switch question types to practise flexibly.',
  'Phiên học': 'Study session',
  'Thoát phiên': 'Exit session',
  'Bỏ qua': 'Skip',
  'Từ mới · học trước khi kiểm tra': 'New word · learn before testing',
  'Từ mới · học trước khi nối cặp': 'New words · learn before matching',
  'Cụm mới · học trước khi kiểm tra': 'New phrase · learn before testing',
  'Trắc nghiệm 4 phương án': 'Four-option multiple choice',
  'Bắt đầu nối cặp': 'Start matching',
  'Nghĩa': 'Meaning',
  'Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, từ sẽ được kiểm tra ngay bằng một câu hỏi ngắn.': 'This introduction is not an answer and does not change your review schedule. Press the button to test this word with a short question.',
  'Bắt đầu kiểm tra': 'Start quiz',
  'Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, các từ trên sẽ xuất hiện trong bàn nối cặp.': 'This introduction is not an answer and does not change your review schedule. Press the button to match these words on the board.',
  'Lượt giới thiệu này không phải là câu trả lời và không thay đổi tiến độ cụm từ. Sau khi bấm nút, cụm sẽ được kiểm tra ngay.': 'This introduction is not an answer and does not change your phrase progress. Press the button to test this phrase now.',
  'Cặp vừa chọn chưa đúng. Hãy thử cặp khác.': 'That pair is not correct. Try another pair.',
  'Nhận diện': 'Recognition',
  'Gợi nhớ ngược': 'Reverse recall',
  'Chính tả': 'Spelling',
  'Điền vào ngữ cảnh': 'Context cloze',
  'Luyện lại': 'Retry',
  'Củng cố': 'Consolidation',
  'Lượt củng cố': 'Consolidation turn',
  'Lượt củng cố: nhắc lại từ này sau vài thẻ khác ở mức khó hơn. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.': 'Consolidation turn: this word returns after a few other cards at a harder level. It does not change the review schedule or first-pass accuracy.',
  'Củng cố đạt: bạn đã nhớ lại từ này sau vài thẻ khác. Lịch ôn và độ chính xác lần đầu được giữ nguyên.': 'Consolidation passed: you recalled this word after a few other cards. The review schedule and first-pass accuracy are unchanged.',
  'Củng cố chưa đạt: lịch ôn vẫn theo lần trả lời đầu tiên; từ sẽ gặp lại khi đến hạn.': 'Consolidation not passed: the schedule still follows your first answer, and the word returns when due.',
  'Tự gõ lại từ vừa ôn. Lượt luyện không thay đổi lịch ôn hay độ chính xác lần đầu.': 'Type the word you just reviewed. This practice retry does not change the schedule or first-pass accuracy.',
  'Bạn đã xem đáp án, nên các lựa chọn bên trên đã bị khóa. Hãy tự đánh giá trung thực.': 'You have revealed the answer, so the choices above are locked. Please self-assess honestly.',
  'Nhớ được': 'Remembered',
  'Chưa nhớ': 'Not remembered',
  'Nhập từ tiếng Anh': 'Type the English word',
  'Xác nhận': 'Submit',
  'Gợi ý:': 'Hint:',
  'Chọn nghĩa tiếng Việt': 'Choose the Vietnamese meaning',
  'Chọn từ tiếng Anh': 'Choose the English word',
  '✓ Chính xác!': '✓ Correct!',
  '✕ Chưa đúng · Đáp án:': '✕ Not quite · Answer:',
  'Bạn sai từ này': 'You have missed this word',
  'lần. Đã xếp một lượt gõ lại sau các thẻ còn lại; từ vẫn đến hạn ôn.': ' times. A typed retry is queued after the remaining cards; the word is still due for review.',
  'Lượt luyện đã hoàn tất. Lịch ôn và kết quả lần đầu được giữ nguyên; hãy ôn lại khi đến hạn.': 'Practice retry complete. The review schedule and first-pass result are unchanged; review again when due.',
  'Lượt này được chấm theo tự đánh giá vì bạn đã xem đáp án trước đó.': 'This result is self-assessed because you revealed the answer first.',
  'Lần ôn tiếp theo:': 'Next review:',
  'trạng thái:': 'state:',
  'Tiếp tục': 'Continue',
  'bắt đầu kiểm tra': 'start quiz',
  'lật ·': 'reveal ·',
  'tiếp': 'next',
  'Hoàn thành phiên học': 'Study session complete',
  'Chính xác lần đầu': 'First-pass accuracy',
  'Đúng': 'Correct',
  'Sai': 'Incorrect',
  'Luyện lại:': 'Practice retries:',
  'đúng ·': 'correct ·',
  'chưa đúng /': 'not correct /',
  'Không tính vào độ chính xác lần đầu hay lịch ôn.': 'Not included in first-pass accuracy or the review schedule.',
  'Học tiếp': 'Continue studying',
  'Xem tổng quan': 'View overview',
  'Tiến độ học trên thiết bị này. Dữ liệu không rời khỏi trình duyệt.': 'Study progress on this device. Your data stays in this browser.',
  'Tổng từ': 'Total words',
  'Chưa học': 'New',
  'Đang học': 'Learning',
  'Đến hạn': 'Due',
  'Ngày liên tiếp': 'Day streak',
  'Phân bố trạng thái': 'Learning-state distribution',
  'đã học': 'learned',
  'Ôn tập': 'Review',
  'Lịch sử phiên học': 'Study-session history',
  'Chưa có phiên học.': 'No study sessions yet.',
  'Từ yếu cần ôn': 'Weak words to review',
  'Xem JSON': 'View JSON',
  'Tải JSON': 'Download JSON',
  'Kết quả chi tiết (JSON)': 'Detailed result (JSON)',
  'Chấm điểm dựa trên đáp án đã xác minh': 'Scored from verified answers',
  'Chưa xác minh — không chấm điểm': 'Unverified — not scored',
  'Đã chấm': 'Graded',
  'Chưa chấm': 'Ungraded',
  'Đúng': 'Correct',
  'Sai': 'Incorrect',
  'Tiến độ': 'Progress',
  'Lượt đầu': 'First pass',
  'Lượt luyện': 'Practice retries',

  'Tra cứu từ vựng': 'Vocabulary search',
  'Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ ·': 'Search English, Vietnamese, part of speech, tags, or examples ·',
  'Tìm từ hoặc nghĩa…': 'Search for a word or meaning…',
  'Tìm kiếm từ vựng': 'Search vocabulary',
  'Xóa': 'Clear',
  'Lọc trạng thái': 'Filter by state',
  'Tất cả trạng thái': 'All states',
  'Yêu thích': 'Favorites',
  'Lọc từ loại': 'Filter by part of speech',
  'Tất cả từ loại': 'All parts of speech',
  'Sắp xếp': 'Sort',
  'Khó nhất': 'Most difficult',
  'Sai nhiều nhất': 'Most often missed',
  'Đến hạn sớm': 'Due soonest',
  'kết quả': 'results',
  'Không tìm thấy': 'No matches found',
  'Thử từ khóa khác hoặc bỏ bớt bộ lọc.': 'Try another search term or remove a filter.',
  'Trang kết quả': 'Results pages',
  'Thêm yêu thích': 'Add to favorites',
  'Bỏ yêu thích': 'Remove from favorites',
  'Kho đề offline · 2022–2026': 'Offline exam archive · 2022–2026',
  'Kho đề Chuyên Anh': 'Specialized English exam archive',
  'Bản chép tham khảo, chưa được xác minh từng câu': 'Reference transcriptions; questions have not been individually verified',
  'Bản chép tham khảo; tính đầy đủ của nguồn chưa được xác minh': 'Reference transcriptions; source completeness has not been verified',
  '← Về kho đề': '← Back to archive',
  'Phần audio không được nhúng; đề có thể chứa đáp án ngay trong bản chép.': 'Audio is not embedded; answers may appear in the transcription.',
  'Luyện theo bản chép — không chấm điểm': 'Transcript-based practice — ungraded',
  'Chỉ dùng văn bản đã có trong bản chép đang lưu. Ranh giới mục và lựa chọn được trích xuất tự động, chưa xác minh và có thể không đầy đủ. Phần luyện tập không nạp hay tiết lộ đáp án, không có đồng hồ, kiểm tra đúng/sai, điểm số hoặc xếp hạng. Audio nghe không được nhúng. Câu trả lời chỉ được giữ trong bộ nhớ của trang đang mở và mất khi tải lại hoặc đóng trang. Bản chép đầy đủ bên dưới vẫn có thể chứa nội dung đáp án như trong nguồn.': 'Only text already present in the stored transcription is used. Extracted item boundaries and choices are automatic, unverified, and may be incomplete. The practice interface does not load or disclose an answer key, and has no timer, correctness checks, grade, score, or ranking. Listening audio is not embedded. Responses stay in memory for this open page only and are cleared when it reloads or closes. The full transcription below may itself contain answer material from the source.',
  'Bản chép này chỉ đọc trong chế độ luyện tập': 'This record is read-only for question practice',
  'Bản này có nhãn HTML/OCR và cần soát thủ công. Để tránh trình bày cách ghép dòng chưa chắc là câu hỏi/lựa chọn, ứng dụng không tự trích mục tương tác. Bản chép lưu trữ vẫn đọc được bên dưới; không có nội dung nào được dựng lại.': 'This transcription is marked HTML/OCR and needs manual review. To avoid presenting uncertain line groupings as questions or choices, the app does not extract interactive items from it. The stored transcription remains readable below; nothing is reconstructed.',
  'Không phát hiện được cấu trúc câu hỏi đủ tin cậy': 'No reliable question sequence was detected',
  'Văn bản đã lưu vẫn đọc được bên dưới. Bài này chỉ đọc thay vì đoán ranh giới câu hỏi hoặc lựa chọn.': 'The stored text remains readable below. This paper stays read-only rather than guessing question boundaries or choices.',
  'mục được trích từ văn bản hiện có. Chưa xác minh từng mục với đề gốc; nội dung có thể thiếu.': ' items were extracted from the stored text. Individual items are unverified against the original and may be incomplete.',
  'mục trích xuất · không bấm giờ': ' extracted items · no timer',
  'Bắt đầu luyện không chấm điểm': 'Start ungraded practice',
  'Tóm tắt bài nộp · không chấm điểm': 'Submission summary · ungraded',
  'Câu trả lời đã được nộp trong phiên trình duyệt đang mở. Ứng dụng không kiểm tra đúng/sai hoặc tạo điểm.': 'Your responses were submitted for this open browser session. The app does not check correctness or produce a score.',
  'Đã trả lời': 'Answered',
  'Chưa trả lời': 'Unanswered',
  'Mục trích xuất': 'Extracted items',
  'Lựa chọn chỉ còn trong khi trang này mở; chúng không được ghi vào bộ nhớ trình duyệt, lịch sử học hoặc bản sao v1.': 'Selections are kept only while this page remains open; they are not written to browser storage, study history, or the v1 backup.',
  'Xem lại câu trả lời đã nộp': 'Review submitted answers',
  'Xem lại lựa chọn đã nộp': 'Review submitted selections',
  'Xem lại câu trả lời trước khi nộp': 'Review answers before submitting',
  'Đây chỉ là xem lại lựa chọn, không kiểm tra đúng/sai.': 'This is a response review only; it does not check correctness.',
  'Hãy nhập câu trả lời trước khi xác nhận.': 'Enter an answer before submitting.',
  'Về tóm tắt bài nộp': 'Back to submission summary',
  'Về câu hỏi': 'Back to questions',
  'Nộp bài': 'Submit Exam',
  'Lựa chọn chép từ bản đề': 'Choices copied from the transcription',
  'Câu trả lời do bạn nhập (không chấm điểm)': 'Your response (not graded)',
  'Câu số trong nguồn': 'Source question number',
  'Điều hướng các mục đã trích': 'Navigate extracted items',
  'Câu trước': 'Previous question',
  'Câu sau': 'Next question',
  'Xem lại câu trả lời': 'Review answers',
  'Luyện tập theo bản chép · không chấm điểm': 'Transcript-based practice · ungraded',
  'Bài trước': 'Previous paper',
  'Bài sau': 'Next paper',
  'Điều hướng giữa các bản chép': 'Navigate between papers',
  'Bản chép lưu trữ đầy đủ hiện có (nguồn; có thể chứa nội dung đáp án)': 'Full stored transcription currently available (source text; may include answers)',
  'Câu nguồn': 'Source question',
  'đã trả lời': 'answered',
  'chưa trả lời': 'unanswered',
  'đang mở': 'current',
  'Đang mở': 'Current',
  'Lựa chọn đã lưu:': 'Saved selection:',
  'Đã nộp · không chấm điểm': 'Submitted · ungraded',
  'mục trích xuất': 'extracted items',
  'Chuyên Anh · bản chép hiện có được lưu trong tệp HTML offline; chưa xác minh tính đầy đủ so với nguồn gốc.': 'Specialized English · the available transcription is stored in this offline HTML file; completeness against the original has not been verified.',
  'Luyện tập không bấm giờ; chấm tạm theo đáp án bản chép có cảnh báo, không hiển thị đáp án trước khi nộp.': 'Practice is untimed; provisional keys are used with warnings and are never shown before submission.',
  'Năm thi:': 'Exam year:',
  'Có, theo bản đăng lại': 'Yes, according to the reposted source',
  'Chưa lấy được đáp án riêng': 'A separate answer key was not obtained',
  'Có nội dung đáp án trong bản chép': 'Answer content is present in the transcription',
  'Đề thi và phần kèm theo trong nguồn': 'Exam and supplementary material in source',
  'Đáp án/hướng dẫn chấm trong nguồn': 'Answers/marking scheme in source',
  'Transcript trong nguồn': 'Transcript in source',
  'Đề thi nói trong nguồn': 'Speaking test in source',
  'không được dùng để chấm tự động.': 'not used for automatic grading.',
  'Đã giữ toàn bộ phần văn bản của tài liệu được chọn; chưa đối chiếu từng câu, hình, gạch chân và bố cục với bản gốc.': 'All text from the selected file was retained; individual questions, images, underlining, and layout have not been checked against the original.',
  'Transcript trong tệp DOCX được lưu kết thúc giữa câu bằng dấu ba chấm; phần transcript này không đầy đủ.': 'The transcript in the stored DOCX text ends mid-sentence with an ellipsis; this transcript is incomplete.',
  'Bản HTML/OCR cần soát: có thể sai ký tự, đảo cột, mất gạch chân hoặc có đáp án xen câu hỏi; chưa xác nhận đầy đủ số trang của bản gốc. Không phải bản chép sạch.': 'This HTML/OCR transcription needs review: characters may be wrong, columns reordered, underlining lost, or answers mixed into questions; the original page count is unconfirmed. It is not a clean transcript.',
  'Phần transcript cuối nguồn kết thúc bằng dấu ba chấm; không coi transcript là bản đầy đủ.': 'The transcript at the end of the source ends with an ellipsis; it should not be treated as complete.',
  'Bản chép từ nguồn đăng lại, không phải bản phát hành của Sở/trường.': 'Reposted transcription, not an original release from the Department or school.',
  'Tra cứu 106 bản chép theo năm, địa phương và dạng nguồn. Mở từng bản để đọc phần văn bản hiện có; tính đầy đủ so với nguồn gốc chưa được xác minh.': 'Browse 106 transcriptions by year, location, and source format. Open an item to read the text currently available; completeness against the original has not been verified.',
  'Ứng dụng nhúng toàn bộ Markdown hiện có; trang đọc không cắt nội dung. Điều đó không chứng minh bản gốc đủ mọi trang/câu. Tất cả 106 đề (gồm cả 22 bản HTML/OCR kèm cảnh báo độ tin cậy thấp) đều mở chế độ luyện tập, nhưng chỉ chấm những câu có khóa đáp án dùng được trong bản chép; câu nghe dùng transcript fallback khi bản chép có, câu viết/nói chấm theo rubric 4 tiêu chí kèm nhãn độ tin cậy HIGH / MEDIUM / LOW / VERY_LOW. Câu không có đáp án dùng được, thiếu hình hoặc thiếu audio/transcript được báo "không chấm" kèm lý do và không bao giờ bị chấm bằng khóa đoán. Điểm do ứng dụng tính, không phải điểm chính thức; audio nghe không được nhúng.': 'The app embeds all available Markdown; the reader does not cut text. That does not prove the original has every page/question. All 106 records (including the 22 HTML/OCR records with low-confidence warnings) open interactive practice and grade only the items whose stored key can actually answer them, using unverified transcription keys, transcript fallbacks where the source has one, and 4-criterion writing rubrics with HIGH / MEDIUM / LOW / VERY_LOW confidence labels. Items with no usable key, no picture or no audio/transcript are reported as "not scored" with a reason instead of being graded on a guess. Scores are application-calculated, not official; listening audio is not embedded.',
  'Có thể bắt đầu luyện có chấm điểm minh bạch từ mục trích xuất; xem trạng thái từng câu sau khi nộp và hiệu chỉnh đáp án nếu cần. Không có đồng hồ; thời lượng in trong nguồn chỉ là văn bản chép lại.': 'Transparent scored practice can start from extracted items; inspect each result after submission and correct a key when needed. There is no timer; durations printed in a source are copied text.',
  'Chuyên Anh · phần bản chép hiện có được lưu trong tệp HTML offline; tính đầy đủ so với nguồn gốc chưa được xác minh.': 'Specialized English · the available transcription is stored in this offline HTML file; completeness against the original has not been verified.',
  'Ứng dụng hiển thị nguyên vẹn phần Markdown hiện có cho bản này, nhưng chưa xác minh rằng nguồn gốc có đủ mọi trang/câu. Không thể dựng lại nội dung vắng mặt nếu thiếu PDF/DOCX đầy đủ.': 'The app displays all Markdown currently available for this record, but has not verified that the original contains every page or question. Missing content cannot be reconstructed without the complete PDF/DOCX.',
  'Tìm địa phương, trường hoặc năm': 'Search by location, school, or year',
  'Ví dụ: Hà Nội, 2026…': 'For example: Hanoi, 2026…',
  'Năm thi': 'Exam year',
  'Tất cả năm': 'All years',
  'Tỉnh/thành': 'Province/city',
  'Tất cả địa phương': 'All locations',
  'Dạng nguồn': 'Source format',
  'Tất cả dạng nguồn': 'All source formats',
  'HTML/OCR cần soát': 'HTML/OCR — needs review',
  'Có PDF-text': 'PDF text available',
  'Có DOCX': 'DOCX available',
  'Đơn vị': 'Exam provider',
  'Tất cả đơn vị': 'All providers',
  'Sở GD&ĐT': 'Department of Education',
  'Trường/kỳ thi riêng': 'School/separate exam',
  'Không tìm thấy đề': 'No exams found',
  'Hãy đổi từ khóa hoặc bộ lọc.': 'Change the search term or filters.',
  'lượt còn lại': 'turns left',
  'còn lại': 'left',
  'đến hạn': 'due',
  'Trang trước': 'Previous page',
  'Trang sau': 'Next page',
  'Phạm vi kho đề': 'Archive scope',
  'Giới hạn của bản chép': 'Transcription limitations',
  'Nguồn và trạng thái dữ liệu': 'Source and data status',
  'Bản chép đề thi': 'Exam transcription',
  'Mở bản chép': 'Open transcription',
  'Mở trang đăng lại (cần kết nối mạng)': 'Open reposted source (internet required)',
  'Không có đáp án riêng được lưu': 'No separate answer key is stored',
  'Có nội dung đáp án trong nguồn/bản chép · chưa xác minh': 'Answer content is present in the source/transcription · unverified',
  'năm thi:': 'exam year:',
  'Địa phương:': 'Location:',
  'Đơn vị:': 'Provider:',
  'Dạng lưu:': 'Stored as:',
  'Đáp án:': 'Answers:',
  'Nguồn trang:': 'Source page:',
  'Cài đặt & dữ liệu': 'Settings & data',
  'Tiến độ được lưu trong bộ nhớ của trình duyệt. Bạn có thể sao lưu hoặc chuyển sang thiết bị khác bằng tệp JSON.': 'Progress is saved in your browser. You can back it up or transfer it to another device with a JSON file.',
  'Tùy chọn học': 'Study preferences',
  'Ngôn ngữ giao diện': 'Interface language',
  'Chọn ngôn ngữ giao diện. Nội dung từ vựng và bản chép đề giữ nguyên ngôn ngữ nguồn.': 'Choose the interface language. Vocabulary and exam transcription content remain in their source language.',
  'Không thể lưu lựa chọn ngôn ngữ trên thiết bị này.': 'Could not save the language choice on this device.',
  'Ngôn ngữ giao diện đã được lưu.': 'Interface language saved.',
  'Giao diện tối': 'Dark theme',
  'Giảm chói khi học buổi tối.': 'Reduce glare when studying at night.',
  'Phím tắt bàn phím': 'Keyboard shortcuts',
  'Tắt nếu bạn thường gõ trên trang học.': 'Turn off if you often type while on the study screen.',
  'Số thẻ mặc định mỗi phiên': 'Default cards per session',
  'Áp dụng cho Đến hạn, Từ yếu, Từ mới, Ngẫu nhiên, Yêu thích và Học cấp tốc. Phiên nhanh 10/20/30 giữ số thẻ ghi trên nút.': 'Applies to Due, Weak, New, Random, Favorites, and Study sprint. Quick 10/20/30 sessions keep the size shown on their button.',
  'Sao lưu tiến độ': 'Progress backup',
  'Bản sao JSON v1 gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt. Từ khó, cấu hình phiên ưu tiên, huy hiệu đã đạt và tiến độ cụm từ là các khối tùy chọn; bản sao v1 cũ vẫn nhập được. Bộ lọc CEFR, giao diện sáng/tối và ngôn ngữ hiển thị là cài đặt của từng thiết bị. Kho đề offline nằm trong tệp HTML, không thuộc bản sao lưu.': 'The v1 JSON backup contains flashcard progress, favorites, streak, session history and settings. Hard words, priority-session settings, earned badges and phrase practice are optional blocks; an older v1 file still imports. The CEFR filter, light/dark theme and interface language are per-device settings. The offline exam archive is embedded in the HTML and is not part of the backup.',
  'Bản sao JSON v1 chỉ gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt. Kho đề offline được nhúng trong tệp HTML, không thuộc định dạng sao lưu tiến độ.': 'The v1 JSON backup contains flashcard progress, favorites, streak, study history, and preferences only. The offline exam archive is embedded in the HTML and is not part of the progress backup.',
  'Xuất bản sao JSON': 'Export JSON backup',
  'Nhập bản sao JSON': 'Import JSON backup',
  'Xóa dữ liệu học': 'Delete study data',
  'Thông tin dữ liệu': 'Data information',
  'Từ vựng, 106 bản chép đề, giao diện và mã ứng dụng nằm trong chính tệp HTML này. Ứng dụng không tự tải dữ liệu/tài nguyên; chỉ tiến độ flashcard được lưu riêng trên thiết bị.': 'Vocabulary, 106 exam transcriptions, the interface, and application code are all in this HTML file. The app does not download data or assets; only flashcard progress is stored separately on this device.',
  'Nguồn đăng lại; 22 bản HTML/OCR cần soát và chỉ đọc. Các mục trích xuất khác chưa được xác minh từng câu.': 'Republished sources; 22 HTML/OCR copies need review and are read-only. The other extracted items have not been verified line by line.',
  'Từ vựng, kho cụm từ, 106 bản chép đề, giao diện và mã ứng dụng nằm trong chính tệp HTML này. Ứng dụng không tự tải dữ liệu/tài nguyên; chỉ tiến độ flashcard và tiến độ cụm từ được lưu riêng trên thiết bị.': 'Vocabulary, the phrase bank, 106 exam transcriptions, the interface and application code are all in this HTML file. The app does not download data or assets; only flashcard progress and phrase progress are stored separately on this device.',
  'Quy tắc gốc từ:': 'Root rule:',
  'mỗi gốc từ chỉ tính là một từ vựng. Các dạng cùng gốc (ví dụ số nhiều, thì, phái sinh) không phải mục riêng; chúng được ghi ở dòng “Họ từ” của từ gốc.': 'each word root counts as one vocabulary item. Same-root forms (for example plurals, tenses and derivations) are not separate entries; they are recorded in the “Word family” line of the headword.',
  'phiên bản dữ liệu': 'data version',
  'Không thể đọc dữ liệu từ vựng': 'Could not load vocabulary data',
  'Tải lại trang': 'Reload page',
  'Dữ liệu nằm trong chính file HTML. Hãy tải lại trang; nếu lỗi vẫn còn, cần khôi phục bản HTML hợp lệ.': 'The data is embedded in this HTML file. Reload the page; if the error persists, restore a valid HTML file.',
  'Không thể lưu dữ liệu trên thiết bị này.': 'Could not save data on this device.',
  'Không thể lưu giao diện trên thiết bị này.': 'Could not save the theme on this device.',
  'Bạn chưa đánh dấu từ yêu thích nào.': 'You have not added any favorite words yet.',
  'Chưa có từ phù hợp cho phiên này. Hãy thử chế độ khác.': 'No words match this session. Try another mode.',
  'Đã xếp một lượt luyện sau các thẻ còn lại, không đổi lịch ôn.': 'A practice retry was queued after the remaining cards; the review schedule is unchanged.',
  'Đã bỏ yêu thích.': 'Removed from favorites.',
  'Đã thêm vào yêu thích.': 'Added to favorites.',
  'Không thể lưu danh sách yêu thích trên thiết bị này.': 'Could not save favorites on this device.',
  'Đã xuất bản sao JSON.': 'JSON backup exported.',
  'Không thể lưu dữ liệu vừa nhập; tải lại trang sẽ khôi phục dữ liệu cũ.': 'Could not save the imported data; reloading will restore the previous data.',
  'Không thể lưu dữ liệu vừa nhập và việc khôi phục có thể chưa hoàn tất; dữ liệu trên máy có thể chưa nhất quán.': 'Could not save the imported data and the rollback may be incomplete; data on this device may be inconsistent.',
  'Đã khôi phục tiến độ từ bản sao lưu.': 'Progress restored from backup.',
  'Xóa toàn bộ tiến độ flashcard, yêu thích, chuỗi ngày và lịch sử học trên thiết bị này? Lịch sử luyện đề đã lưu riêng (nếu có) sẽ không bị xóa.': 'Delete all flashcard progress, favorites, streak, and study history on this device? Separately stored exam practice history, if any, will not be deleted.',
  'Không thể xóa dữ liệu trên thiết bị này; dữ liệu cũ vẫn có thể còn trong bộ nhớ trình duyệt.': 'Could not delete data on this device; some previous data may remain in browser storage.',
  'Đã xóa dữ liệu học.': 'Study data deleted.',
  'Import thất bại:': 'Import failed:',
  'Tệp sao lưu phải là một đối tượng JSON.': 'The backup file must contain a JSON object.',
  'Tiến độ cụm từ không hợp lệ.': 'Invalid phrase progress.',
  'Huy hiệu đã đạt không hợp lệ.': 'Invalid achieved-badge data.',
  'Dữ liệu cụm từ phải là một mảng.': 'The phrase data must be an array.',
  'Cần phiên luyện đề đã nộp và bản đề để tạo kết quả.': 'A submitted exam attempt and its paper are required to build the result.',
  'Cài đặt phiên học không hợp lệ.': 'Invalid study-session settings.',
  'Danh sách từ khó không hợp lệ.': 'Invalid hard-word list.',
  'Tệp sao lưu không đúng phiên bản của Chuyên Anh.': 'This backup is not a supported Chuyên Anh version.',
  'Bản sao lưu thiếu tiến độ học hợp lệ.': 'The backup is missing valid study progress.',
  'Danh sách yêu thích phải là một mảng chuỗi.': 'Favorites must be an array of strings.',
  'Lịch sử phiên học không hợp lệ.': 'Study-session history is invalid.',
  'Chuỗi ngày học liên tiếp không hợp lệ.': 'The study streak is invalid.',
  'Cài đặt không hợp lệ.': 'Settings are invalid.',
  'Cài đặt chứa giá trị không hợp lệ.': 'Settings contain an invalid value.',
  'Không tìm thấy dữ liệu từ vựng được nhúng trong HTML.': 'Embedded vocabulary was not found in the HTML file.',
  'Dữ liệu kho đề không phải JSON hợp lệ.': 'The exam archive is not valid JSON.',
  'Kho đề chưa đủ 106 bản chép đã chọn.': 'The archive is missing one or more of the 106 selected transcriptions.',
  'Một bản chép trong kho đề thiếu metadata hoặc nội dung cần thiết.': 'An archive transcription is missing required metadata or content.',
  'Không thể tạo phiên luyện đề hợp lệ.': 'Could not create a valid exam practice session.',
  'Thời lượng luyện tập do bạn chọn phải từ 1 đến 360 phút.': 'The selected practice duration must be between 1 and 360 minutes.',
  'Vocabulary phải là một mảng không rỗng.': 'Vocabulary must be a non-empty array.',
  'Lỗi: ': 'Error: ',
  'Đã xong: ': 'Done: ',
  'Đang tải kho từ vựng…': 'Loading vocabulary…',
  'Đang mở kho đề offline…': 'Opening offline exam archive…',
  'Không thể mở kho đề': 'Could not open the exam archive',
  'Dữ liệu từ vựng vẫn hoạt động bình thường. Hãy kiểm tra lại tệp HTML độc lập.': 'Vocabulary remains available. Check the standalone HTML file.',
  'Trạng thái khác': 'Other state',
  'Ôn đến hạn': 'Due review',
  'Phiên nhanh': 'Quick session',
  'Học cấp tốc': 'Study sprint',
  'Phiên học': 'Study session',
  'Ví dụ': 'Example',
  'lật': 'reveal',
  'Lượt củng cố ·': 'Consolidation turn ·',
  'Lượt củng cố · Space lật': 'Consolidation turn · Space reveal',
  'Tiến độ phiên': 'Session progress',
  'Đã trả lời đúng': 'Answered correctly',
  'Chưa đúng': 'Incorrect',
  'Gõ từ tiếng Anh…': 'Type the English word…',
  'Việt → Anh': 'Vietnamese → English',
  'Ôn các thẻ đã đến lịch trước; phiên này không kéo thẻ tương lai lên sớm.': 'Review scheduled due cards first; future reviews are never pulled forward.',
  'Ôn lại những từ bạn đã đánh dấu.': 'Review the words you have starred.',
  'TỪ ĐẾN HẠN': 'WORDS DUE',
  'Ôn từ yếu': 'Review weak words',
  'phiên bản ứng dụng': 'app version',
  'Lọc kho đề': 'Filter exam archive',
  'Trang kho đề': 'Archive pagination',
  'Không tìm thấy bản chép': 'Transcription not found',
  'Về kho đề': 'Back to archive',
  'Chưa có từ phù hợp cho phiên cấp tốc. Hãy thử chế độ khác.': 'No eligible words for a study sprint. Try another mode.',
  'Có, bản tham khảo': 'Yes, reference key',
  'Hướng dẫn chấm thi nói trong nguồn': 'Speaking marking guide in source',
  ', đang mở': ', open',
  'Chính sách chấm:': 'Grading policy:',
  'Chính xác (đã chấm)': 'Accuracy (graded)',
  'Chưa': 'Not yet',
  'Chưa có câu được chấm — toàn bộ giữ trạng thái chưa xác minh.': 'No questions were graded — all remain unverified.',
  'Chưa xác minh · không chấm': 'Unverified · ungraded',
  'Flashcard từ vựng Chuyên Anh và kho bản chép đề offline 2022–2026': 'Chuyên Anh vocabulary flashcards and offline exam archive 2022–2026',
  'Hiện chưa có đáp án được xác minh cho bản này — toàn bộ câu giữ trạng thái chưa chấm; không chấm đoán.': 'No verified answer key is available for this transcription — all items remain ungraded; no answers are guessed.',
  'JSON hiển thị và tệp tải xuống được tạo từ cùng một object; có thể kiểm tra chéo nguồn/đáp án.': 'The displayed JSON and downloaded file come from the same object; source and answers can be cross-checked.',
  'Kết quả JSON': 'Result JSON',
  'Kết quả luyện đề': 'Practice results',
  'Kết quả:': 'Result:',
  'Luyện lại ·': 'Retry ·',
  'Luyện tập — chấm điểm khi có đáp án đã xác minh': 'Practice — graded when a verified answer key exists',
  'Lỗi:': 'Error:',
  'Lựa chọn chỉ còn trong khi trang này mở; không ghi vào localStorage hay bản sao v1.': 'Selections stay only while this page is open; nothing is written to localStorage or v1 backups.',
  'Một số câu có đáp án đã xác minh sẽ được chấm điểm; câu chưa xác minh giữ trạng thái chưa chấm.': 'Questions with a verified key are graded; unverified questions remain ungraded.',
  'Nguồn & xác minh:': 'Source & verification:',
  'Nguồn: bản chép': 'Source: transcription',
  'Tên tệp:': 'Filename:',
  'chưa trả lời ·': 'unanswered ·',
  'chỉ câu có đáp án đã xác minh mới được tính đúng/sai; câu chưa xác minh =': 'only questions with a verified key count as right/wrong; unverified items =',
  ', không tính vào mẫu số accuracy.': ', excluded from the accuracy denominator.',
  'dòng': 'line',
  'hiển thị trong JSON theo từng câu, có thể đối chiếu độc lập.': 'shown per item in JSON for independent verification.',
  'mục trích xuất': 'extracted items',
  'mục trích xuất. Đây chỉ là xem lại lựa chọn, không kiểm tra đúng/sai.': 'extracted items. This reviews your selections only and does not check correctness.',
  'Đáp án': 'Answer',
  'Đã nộp · hiển thị kết quả từng câu theo xác minh': 'Submitted · per-item results shown by verification status',
  'Đã xong:': 'Completed:',
  'Đã xác minh': 'Verified',
  'đã trả lời ·': 'answered ·',
  'Ẩn JSON': 'Hide JSON',
  'Họ từ': 'Word family',
  'Đồng nghĩa': 'Synonyms',
  'Trái nghĩa': 'Antonyms',
  'Kết hợp từ': 'Collocations',
  'Sắc thái': 'Register',
  'Hàm ý': 'Connotation',
  'Ghi chú': 'Notes',
  'Nghĩa của phiên bản ứng dụng trước (giữ lại để đối chiếu)': 'Previous app definition (retained for reference)',
  'Lượt củng cố cuối phiên: kiểm tra lại từ này ngay ở mức khó hơn vì không còn thẻ nào khác phía sau. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.': 'End-of-session consolidation turn: rechecks this word immediately at a harder level because no other cards remain. It does not change the review schedule or first-pass accuracy.',
  'Củng cố đạt: bạn đã nhớ lại từ này ở lượt kiểm tra cuối phiên. Lịch ôn và độ chính xác lần đầu được giữ nguyên.': 'Consolidation passed: you recalled this word in its end-of-session check. The review schedule and first-pass accuracy are unchanged.',
  // ---- beta5: priority configuration, hard words, timer, match boards, XP.
  'Đến hạn cần ôn': 'Due for review',
  'Từ yếu hoặc thường sai': 'Weak or often missed',
  'Từ cần ôn tập': 'Scheduled reviews',
  'Trắc nghiệm Anh → Việt': 'Multiple choice: English → Vietnamese',
  'Trắc nghiệm Việt → Anh': 'Multiple choice: Vietnamese → English',
  'Gõ nghĩa tiếng Việt': 'Type the Vietnamese meaning',
  'Gõ từ tiếng Anh': 'Type the English word',
  'Điền từ vào câu': 'Fill in the sentence',
  'Nối cặp': 'Match pairs',
  'Flashcard tự đánh giá': 'Self-assessed flashcard',
  'Anh → Việt': 'English → Vietnamese',
  'Gõ nghĩa': 'Type meaning',
  'Gõ từ': 'Type word',
  'Điền câu': 'Fill sentence',
  'Bấm giờ': 'Timed',
  'Không bấm giờ': 'No timer',
  'Bấm giờ như bài kiểm tra': 'Timed like a test',
  'Thời lượng': 'Duration',
  'Tự động': 'Automatic',
  'Phiên ưu tiên': 'Priority session',
  'Chọn nhóm từ, trọng tâm và dạng bài.': 'Choose word groups, focus and exercise types.',
  'Cấu hình bên dưới áp dụng đúng cho phiên bạn bắt đầu.': 'The configuration below applies to the session you start.',
  'Bắt đầu phiên ưu tiên': 'Start priority session',
  'Điều chỉnh nhóm từ, trọng tâm, dạng bài và thời gian': 'Adjust groups, focus, exercises and timing',
  'Mở trong Cài đặt': 'Open in Settings',
  'Trọng tâm chỉ đổi cách phân bổ từ trong phiên.': 'The focus only changes how words are allocated within the session.',
  'Nhóm có thể giao nhau nhưng mỗi từ chỉ vào phiên một lần; lịch ôn và trạng thái từ không đổi.': 'Groups can overlap, but each word enters the session once; review dates and word state do not change.',
  'Không có từ nào thuộc nhóm đang bật': 'No words belong to the enabled groups',
  'Không có từ nào thuộc nhóm đang bật. Hãy bật thêm nhóm từ hoặc đổi trọng tâm.': 'No words belong to the enabled groups. Turn on another group or change the focus.',
  'Dạng bài đang bật chưa có dữ liệu phù hợp với các từ đã chọn. Hãy bật thêm một dạng bài khác.': 'The enabled exercises have no matching data for these words. Turn on another exercise type.',
  'Chưa có từ khó nào được đánh dấu. Hãy đánh dấu từ bằng biểu tượng cờ trong phiên học.': 'No hard words are marked yet. Mark a word with the flag button during a session.',
  'Hãy bật thêm nhóm từ hoặc đổi trọng tâm.': 'Enable another group or choose a different focus.',
  'Ứng dụng không tự chọn một nhóm khác thay bạn.': 'The app will not pick another group for you.',
  'Dạng bài đang bật chưa có dữ liệu phù hợp': 'The enabled exercises have no matching data',
  'Ví dụ: “Điền từ vào câu” cần câu ví dụ có sẵn cho đúng từ đó.': 'For example, “Fill in the sentence” needs an existing example sentence for that word.',
  'Nhóm từ được phép tham gia': 'Groups allowed in the session',
  'Tắt một nhóm thì từ của nhóm đó không xuất hiện trong phiên.': 'Turning a group off keeps its words out of the session.',
  'Nhóm có thể giao nhau; mỗi từ chỉ được xếp một lần.': 'Groups can overlap; each word is queued once.',
  'Trọng tâm phiên học': 'Session focus',
  'Trọng tâm chỉ đổi cách phân bổ từ trong tập đã chọn; lịch ôn, độ khó và trạng thái từ không đổi. Chọn trọng tâm của nhóm đang tắt sẽ bật nhóm đó.': 'The focus only changes allocation within the selected pool; review dates, difficulty and word state do not change. Choosing an off group as focus enables that group.',
  'Dạng bài được phép': 'Allowed exercise types',
  'Bật nhiều dạng bài thì chúng được trộn trong cùng một phiên.': 'With several exercise types on, they are mixed in one session.',
  'Dạng bài thiếu dữ liệu sẽ báo rõ số từ phù hợp.': 'An exercise type without data reports how many words fit.',
  'Số từ mỗi phiên': 'Words per session',
  'Hết giờ, câu chưa trả lời được tính là bỏ trống, không bị chấm sai và không đổi lịch ôn.': 'When time runs out, unanswered questions count as blank: they are not marked wrong and do not change the review schedule.',
  'Cài đặt & dữ liệu': 'Settings & data',
  'Tiến độ được lưu trong bộ nhớ của trình duyệt.': 'Progress is stored in this browser.',
  'Bạn có thể sao lưu hoặc chuyển sang thiết bị khác bằng tệp JSON.': 'You can back it up or move it to another device with a JSON file.',
  'Tùy chọn học': 'Study options',
  'Ngôn ngữ giao diện': 'Interface language',
  'Chọn ngôn ngữ giao diện.': 'Choose the interface language.',
  'Nội dung từ vựng và bản chép đề giữ nguyên ngôn ngữ nguồn.': 'Vocabulary content and exam transcriptions keep their source language.',
  'Giao diện': 'Theme',
  'Theo hệ thống sẽ dùng cài đặt sáng/tối của thiết bị.': 'System follows your device light or dark setting.',
  'Bạn vẫn có thể chọn cố định.': 'You can still pin a theme.',
  'Theo hệ thống': 'System',
  'Sáng': 'Light',
  'Tối': 'Dark',
  'Phím tắt bàn phím': 'Keyboard shortcuts',
  'Tắt nếu bạn thường gõ trên trang học.': 'Turn off if you often type while studying.',
  'Số thẻ mặc định mỗi phiên': 'Default cards per session',
  'Áp dụng cho phiên ưu tiên, Đến hạn, Từ yếu, Từ mới, Ngẫu nhiên, Yêu thích và Học cấp tốc.': 'Applies to the priority session, Due, Weak, New, Random, Favorites and Study sprint.',
  'Phiên nhanh 10/20/30 giữ số thẻ ghi trên nút.': 'The quick 10/20/30 sessions keep the number on the button.',
  'Cấu hình này được dùng cho “Phiên ưu tiên” trên trang Học và được giữ sau khi tải lại.': 'This configuration drives the priority session on the Study page and is kept after a reload.',
  'Từ khó': 'Hard words',
  'Đánh dấu từ khó trong phiên học hoặc ở trang Tra cứu.': 'Mark hard words during a session or on the Search page.',
  'Danh sách này chỉ là ghi chú học tập: nó không đổi trạng thái, độ chính xác hay lịch ôn của từ.': 'The list is a study note only: it does not change a word state, accuracy or review schedule.',
  'Chưa đánh dấu từ khó nào': 'No hard words marked yet',
  'Bấm biểu tượng cờ trong phiên học hoặc ở kết quả tra cứu để thêm từ.': 'Use the flag button during a session or in search results to add one.',
  'Bỏ đánh dấu': 'Unmark',
  'Đánh dấu từ khó': 'Mark as hard word',
  'Bỏ đánh dấu từ khó': 'Remove hard-word mark',
  'Sao lưu tiến độ': 'Progress backup',
  'Bản sao JSON v1 gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt. Từ khó, cấu hình phiên ưu tiên, huy hiệu đã đạt và tiến độ cụm từ là các khối tùy chọn; bản sao v1 cũ vẫn nhập được. Bộ lọc CEFR, giao diện sáng/tối và ngôn ngữ hiển thị là cài đặt của từng thiết bị. Kho đề offline nằm trong tệp HTML, không thuộc bản sao lưu.': 'The v1 JSON backup contains flashcard progress, favorites, streak, session history and settings. Hard words, priority-session settings, earned badges and phrase practice are optional blocks; an older v1 file still imports. The CEFR filter, light/dark theme and interface language are per-device settings. The offline exam archive is embedded in the HTML and is not part of the backup.',
  'Bản sao JSON v1 gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt.': 'The v1 JSON backup contains flashcard progress, favorites, streak, session history and settings.',
  'Kho đề offline nằm trong tệp HTML, không thuộc bản sao lưu.': 'The offline exam archive lives in the HTML file and is not part of the backup.',
  'Xuất bản sao JSON': 'Export JSON backup',
  'Nhập bản sao JSON': 'Import JSON backup',
  'Xóa dữ liệu học': 'Delete study data',
  'Thông tin dữ liệu': 'Data information',
  'Bỏ qua tới nội dung': 'Skip to content',
  'Về ứng dụng': 'About',
  'Flashcard từ vựng & kho đề offline': 'Vocabulary flashcards & offline exam archive',
  'Ứng dụng giúp học sinh ôn từ vựng và luyện đọc bản chép đề thi chuyên Anh vào lớp 10. Toàn bộ dữ liệu nằm trong một tệp HTML; tiến độ học chỉ lưu trên thiết bị của bạn.': 'A flashcard app for revising vocabulary and reading transcribed specialised-English entrance exams. Everything ships in one HTML file; study progress stays on your device.',
  'Phiên bản': 'Version',
  'Giấy phép': 'License',
  'MIT License · © 2026 coderunknow (mã nguồn; bản chép đề thuộc nguồn gốc tham khảo)': 'MIT License · © 2026 coderunknow (software code; exam transcriptions retain source provenance)',
  'Văn bản giấy phép': 'License text',
  'từ lưu trữ': 'archived words',
  'từ trọng tâm': 'focus words',
  'Phạm vi ôn:': 'Study scope:',
  'từ lưu trữ vẫn tra cứu được và giữ tiến độ cũ, nhưng không vào phiên học, bộ đếm hay phương án nhiễu.': 'archived words stay searchable and keep their stored progress, but never enter a session, a count or a distractor option.',
  'Danh sách và lý do từng mục nằm trong': 'The list and the reason for each entry live in',
  'Lưu trữ': 'Archived',
  'Lưu trữ (ngoài phiên học)': 'Archived (outside study sessions)',
  'Mục này nằm ngoài bộ từ trọng tâm nên không vào phiên học; nghĩa và tiến độ cũ vẫn được giữ.': 'This entry is outside the focus deck, so it never enters a study session; its meaning and stored progress are kept.',
  'mục lưu trữ không vào phiên học': 'archived entries are outside study sessions',
  'Tiến độ học trên thiết bị này.': 'Study progress on this device.',
  'Dữ liệu không rời khỏi trình duyệt.': 'Data never leaves the browser.',
  'Từ đến hạn ôn': 'Words due for review',
  'Theo lịch ôn cách quãng hiện có': 'By the existing spaced-review schedule',
  'Độ chính xác': 'Accuracy',
  'Mức độ thành thạo': 'Mastery',
  'Từ yếu cần cải thiện': 'Weak words to improve',
  'Từ đang ở trạng thái yếu': 'Words currently marked weak',
  'Chuỗi ngày học': 'Study streak',
  'Điểm kinh nghiệm': 'Experience points',
  'Huy hiệu': 'Badges',
  'Huy hiệu đã đạt': 'Badges unlocked',
  'Phân bố trạng thái': 'State distribution',
  'Chưa có phiên học.': 'No sessions yet.',
  'Lịch sử phiên học': 'Session history',
  'Lượt luyện lại và củng cố không tạo XP.': 'Practice retries and consolidation turns earn no XP.',
  'Ôn từ yếu': 'Review weak words',
  'XP nhận trong phiên': 'XP earned this session',
  'Dạng bài trong phiên': 'Exercise types in this session',
  'Bước đầu tiên': 'First step',
  'Chấm xong lượt trả lời đầu tiên.': 'Grade your first answer.',
  'Ba ngày bền bỉ': 'Three-day run',
  'Học ba ngày liên tiếp.': 'Study three days in a row.',
  'Một tuần không nghỉ': 'A full week',
  'Học bảy ngày liên tiếp.': 'Study seven days in a row.',
  'Trăm từ': 'Hundred words',
  'Đã học 100 từ.': 'Study 100 words.',
  'Năm mươi từ vững': 'Fifty solid words',
  'Đưa 50 từ tới trạng thái thành thạo.': 'Bring 50 words to mastered.',
  'Chính xác 80%': '80% accuracy',
  'Đạt 80% chính xác sau 50 lượt chấm.': 'Reach 80% accuracy after 50 graded answers.',
  'Mốc 1000 XP': '1000 XP milestone',
  'Tích lũy 1000 XP từ các lượt học thật.': 'Earn 1000 XP from real study turns.',
  'Nhà sưu tập': 'Collector',
  'Đã học 500 từ.': 'Study 500 words.',
  'Đã bỏ qua': 'Skipped',
  'quay lại': 'reopen',
  'Câu đã bỏ qua': 'Skipped questions',
  'Bỏ qua': 'Skip',
  'Luyện lại': 'Practice retry',
  'Bắt đầu kiểm tra': 'Start the check',
  'Lật thẻ': 'Reveal card',
  'Nhớ được': 'Recalled',
  'Chưa nhớ': 'Not recalled',
  'Chọn một từ tiếng Anh rồi chọn nghĩa tiếng Việt tương ứng.': 'Pick an English word, then its Vietnamese meaning.',
  'Có thể dùng Tab và Enter thay cho chuột.': 'Tab and Enter work instead of the mouse.',
  'Cặp vừa chọn chưa đúng.': 'That pair is not correct.',
  'Hai thẻ đã được đánh dấu; hãy thử cặp khác.': 'Both tiles are marked; try another pair.',
  'Lượt này vẫn được tính là lần đầu cho hai từ đó.': 'This still counts as the first pass for those two words.',
  'Nối từ với nghĩa': 'Match words with meanings',
  'Từ tiếng Anh': 'English words',
  'Nghĩa tiếng Việt': 'Vietnamese meanings',
  'Đúng cả bàn': 'Whole board correct',
  'Nối đủ cặp để tiếp tục': 'Match every pair to continue',
  'Mỗi từ trong bàn được chấm đúng một lần.': 'Each word on the board is graded once.',
  'Từ nối sai được tính là chưa đúng ở lần đầu và vẫn đến hạn ôn theo thuật toán hiện có.': 'A word matched incorrectly counts as a first-pass miss and stays due under the existing algorithm.',
  'Chưa đủ căn cứ để chấm tự động': 'Not enough evidence to grade automatically',
  'Chuỗi này là nghĩa của một từ khác trong kho, nên ứng dụng không tự chấm đúng hay sai.': 'This string is the meaning of another word in the archive, so the app does not grade it automatically.',
  'Hãy tự đánh giá trung thực.': 'Please self-assess honestly.',
  'Tôi đã trả lời đúng': 'I answered correctly',
  'Đáp án của bạn khớp một cách diễn đạt khác đã được chấp nhận cho từ này.': 'Your answer matches another accepted wording recorded for this word.',
  'Đã đánh dấu từ khó.': 'Marked as a hard word.',
  'Đã bỏ đánh dấu từ khó.': 'Hard-word mark removed.',
  'Cần giữ ít nhất một nhóm từ trong phiên.': 'Keep at least one word group in the session.',
  'Cần giữ ít nhất một dạng bài.': 'Keep at least one exercise type.',
  'Không thể lưu cấu hình phiên học.': 'Could not save the study configuration on this device.',
  'Chưa có từ khó nào được đánh dấu.': 'No hard words are marked yet.',
  'Không có từ phù hợp với bộ lọc hiện tại.': 'No words match the current filter.',
  'Dạng bài đang bật không có dữ liệu phù hợp với các từ đã chọn.': 'The enabled exercises have no usable data for the selected words.',
  'Đã khôi phục tiến độ từ bản sao lưu cũ; cấu hình phiên học và danh sách từ khó trên thiết bị được giữ nguyên.': 'Restored progress from an older backup; this device study configuration and hard-word list were kept.',
  'Đã khôi phục tiến độ từ bản sao lưu.': 'Progress restored from the backup.',
  'Đã xuất bản sao JSON.': 'JSON backup exported.',
  'Đã xóa dữ liệu học.': 'Study data deleted.',
  'Ngôn ngữ giao diện đã được lưu.': 'Interface language saved.',
  'Không thể lưu danh sách từ khó trên thiết bị này.': 'Could not save the hard-word list on this device.',
  'Không thể lưu danh sách từ khó.': 'Could not save the hard-word list.',
  'Không thể lưu lựa chọn ngôn ngữ trên thiết bị này.': 'Could not save the interface language on this device.',
  'Đã xếp một lượt luyện sau các thẻ còn lại, không đổi lịch ôn.': 'A practice retry is queued after the remaining cards; the review schedule is unchanged.',
  'Chuyên Anh · ôn thi vào 10': 'Chuyên Anh · grade-10 exam prep',
  'Bỏ trống': 'Blank',
  'Chấp nhận cách viết đã ghi trong từ điển của ứng dụng, kể cả từng nghĩa khi mục có nhiều nghĩa.': 'Accepted wordings are the ones recorded in the app dictionary, including each sense when an entry has several.',
  'hoặc bấm nút để lật thẻ': 'or press the button to reveal',
  'lật thẻ': 'reveal',
  'Luyện lại · lượt này không thay đổi lịch ôn hay độ chính xác lần đầu.': 'Practice retry · this turn does not change the review schedule or first-pass accuracy.',
  'Học từ vựng theo trọng tâm của bạn': 'Study vocabulary around your focus',
  'Chọn nhóm từ, trọng tâm và dạng bài trước khi bắt đầu.': 'Choose groups, focus and exercises before you start.',
  'Lịch ôn cách quãng giữ nguyên quy tắc hiện có.': 'Spaced review keeps its existing rules.',
  'Tóm tắt tiến độ': 'Progress summary',
  'Năm chỉ số học tập': 'Five study metrics',
  'Tiến độ tới cấp tiếp theo': 'Progress to the next level',
  'Quyền riêng tư & nhật ký chẩn đoán': 'Privacy & diagnostics log',
  'Không bao giờ ghi: đáp án, từ bạn tra, nội dung ô nhập, nội dung tệp sao lưu, mã thiết bị hay địa chỉ IP. Ứng dụng không tự gửi dữ liệu đi đâu; bạn tải tệp rồi tự gửi cho người duy trì nếu muốn.': 'Never recorded: answers, the words you look up, what you type, the contents of a backup file, device identifiers or your IP address. The app sends nothing on its own; you download the file and forward it yourself if you want to.',
  'Ghi nhật ký chẩn đoán': 'Record a diagnostics log',
  'Tắt bất cứ lúc nào. Khi tắt, nhật ký đã ghi sẽ bị xóa ngay.': 'Turn it off at any time; switching it off erases the log immediately.',
  'Đang tắt: không ghi gì.': 'Off: nothing is recorded.',
  'Tải nhật ký JSON': 'Download the log (JSON)',
  'Gửi chẩn đoán': 'Send diagnostics',
  'Đang gửi chẩn đoán…': 'Sending diagnostics…',
  'Đã gửi chẩn đoán. Cảm ơn bạn.': 'Diagnostics sent. Thank you.',
  'Máy chủ đang giới hạn tần suất. Thử lại sau 10 phút.': 'The server is rate limiting. Try again in 10 minutes.',
  'Máy chủ từ chối gói tin này. Nhật ký vẫn còn trên thiết bị.': 'The server rejected this payload. The log is still on this device.',
  'Hết thời gian chờ. Nhật ký vẫn còn trên thiết bị.': 'The request timed out. The log is still on this device.',
  'Không kết nối được máy chủ. Nhật ký vẫn còn trên thiết bị.': 'The server could not be reached. The log is still on this device.',
  'Chưa có mục nào để gửi.': 'There is nothing to send yet.',
  'Máy chủ tạm thời không khả dụng. Nhật ký vẫn còn trên thiết bị.': 'The server is unavailable right now. The log is still on this device.',
  'Mở trang vấn đề của dự án': 'Open the project issue tracker',
  'nếu bạn muốn báo lỗi kèm ngữ cảnh do chính bạn viết.': 'if you would rather report a fault with context you write yourself.',
  'Xóa nhật ký': 'Delete the log',
  'Gửi cho người duy trì': 'Send it to the maintainer',
  'Chính sách đầy đủ': 'Full policy',
  'Nhật ký là tùy chọn và chỉ nằm trong localStorage của chính trình duyệt này. Bạn xem, tải hoặc xóa bất cứ lúc nào; tắt công tắc sẽ xóa toàn bộ nhật ký. Tệp tải về là JSON do chính bạn gửi: ứng dụng không có máy chủ, không có mã theo dõi và không có bên thứ ba. Tiến độ, yêu thích và chuỗi ngày không nằm trong nhật ký.': 'The log is optional and lives only in this browser\'s localStorage. You can view, download or delete it at any time; switching the toggle off erases it completely. The downloaded file is JSON that you send yourself: there is no server, no tracking script and no third party. Progress, favourites and streak are not part of the log.',
  'Đã bật nhật ký chẩn đoán trên thiết bị này.': 'The diagnostics log is now on for this device.',
  'Đã tắt và xóa nhật ký chẩn đoán.': 'The diagnostics log is off and has been deleted.',
  'Đã tải tệp nhật ký. Bạn tự gửi tệp này cho người duy trì nếu muốn.': 'The log file was downloaded. Send it to the maintainer yourself if you want to.',
  'Đã xóa nhật ký chẩn đoán.': 'The diagnostics log was deleted.',
  'Không thể lưu lựa chọn nhật ký trên thiết bị này.': 'This device cannot store the log preference.',
  // Meaning visibility and interface mode (rc4).
  'Kiểu giao diện': 'Interface style',
  'Nghĩa tiếng Việt trước khi trả lời': 'Vietnamese meanings before answering',
  '“Chỉ sau khi trả lời” bỏ qua phần giới thiệu từ mới/cụm từ và không in nghĩa trong các danh sách (Tra cứu, từ yếu, từ khó, cụm từ). Gợi ý bắt buộc của câu hỏi vẫn hiện — ví dụ nghĩa tiếng Việt trong câu hỏi Việt → Anh, hay định nghĩa trong bài điền từ. Nghĩa luôn hiện sau khi bạn trả lời, nên điểm, lịch ôn và số lượt luyện không đổi.': '“Only after answering” skips the new-word/new-phrase introduction and prints no gloss in the lists (search, weak words, hard words, phrases). Clues the question needs still appear — for example the Vietnamese meaning in a Vietnamese → English question, or a definition inside a word-completion task. The gloss always appears once you have answered, so scores, the review schedule and the number of practice turns do not change.',
  'Classic là giao diện quen thuộc; Modern là bố cục mới với cùng dữ liệu và cùng luật học. Đổi kiểu không kết thúc phiên đang học và không đổi tiến độ.': 'Classic is the familiar interface; Modern is a new layout with the same data and the same learning rules. Switching never ends the current session or changes progress.',
  'Giao diện Classic hoặc Modern': 'Classic or Modern interface',
  'Nghĩa tiếng Việt trước khi trả lời: hiện ngay hoặc chỉ sau khi trả lời': 'Vietnamese meanings before answering: show immediately or only after answering',
  'Hiện ngay': 'Show immediately',
  'Chỉ sau khi trả lời': 'Only after answering',
  'Hiện nghĩa': 'Show meaning',
  'Ẩn nghĩa': 'Hide meaning',
  'Nghĩa: hiện': 'Meanings: shown',
  'Nghĩa: ẩn': 'Meanings: hidden',
  'Đang ẩn nghĩa trước khi trả lời · bấm để hiện': 'Meanings are hidden before answering · press to show',
  'Đang hiện nghĩa trước khi trả lời · bấm để ẩn': 'Meanings are shown before answering · press to hide',
  'Đang ẩn nghĩa tiếng Việt — bật để hiện nghĩa': 'Vietnamese meanings are hidden — turn on to show them',
  'Đang hiện nghĩa tiếng Việt — bật để ẩn nghĩa': 'Vietnamese meanings are shown — turn on to hide them',
  'Đang ẩn nghĩa · bật để hiện': 'Meanings hidden · turn on to show',
  'Đang hiện nghĩa · bật để ẩn': 'Meanings shown · turn on to hide',
  'Đã ẩn nghĩa trước khi trả lời. Phần giới thiệu từ mới được bỏ qua.': 'Meanings are hidden before answering. The new-word introduction is skipped.',
  'Đã hiện nghĩa trước khi trả lời, gồm cả phần giới thiệu từ mới.': 'Meanings are shown before answering again, including the new-word introduction.',
  'Đã hiện nghĩa theo mạch học hiện tại.': 'Meanings are shown again in the current learning flow.',
  'Không thể lưu lựa chọn hiển thị nghĩa trên thiết bị này.': 'This device cannot store the meaning preference.',
  'Không thể lưu kiểu giao diện trên thiết bị này.': 'This device cannot store the interface style.',
  'Đã chuyển sang giao diện Modern.': 'Switched to the Modern interface.',
  'Đã chuyển sang giao diện Classic.': 'Switched to the Classic interface.',
  'Bản đề của kết quả này không còn trong kho.': 'The paper for this result is no longer in the archive.',
  'Không thể lưu bộ lọc CEFR.': 'The CEFR filter could not be saved.',
  'Không thể lưu lịch sử luyện đề trên thiết bị này.': 'The exam history could not be saved on this device.',
  'Lịch sử luyện đề đã lưu trên thiết bị này không đọc được, nên dữ liệu được giữ nguyên thay vì bị ghi đè.': 'The exam history stored on this device cannot be read, so it was left untouched instead of being overwritten.',
  'Đáp án hiệu chỉnh tối đa X ký tự; nội dung vừa nhập có X ký tự.': 'A corrected answer may be at most X characters; the text just entered has X characters.',
  'Mỗi đáp án hiệu chỉnh tối đa X ký tự; đáp án vừa nhập có X ký tự.': 'Each corrected answer may be at most X characters; the answer just entered has X characters.',
  'Không thể áp dụng hiệu chỉnh cho bản đề này.': 'The correction could not be applied to this paper.',
  'Không thể lưu lịch sử luyện đề; hãy tải kết quả JSON trước khi đóng trang.': 'The exam history could not be saved; download the JSON result before closing the page.',
  'Không thể mở kho đề để xem lịch sử.': 'The exam archive could not be opened to view this history.',
  'Đã nhập lịch sử luyện đề hợp lệ.': 'The exam history was imported.',
  'Cài đặt thiết bị': 'Device settings',
  'Bộ lọc CEFR, giao diện sáng/tối, kiểu hiển thị và ngôn ngữ không nằm trong bản sao tiến độ vì chúng thuộc về từng thiết bị. Tệp riêng này chỉ gồm bốn cài đặt đó. Nhập vào sẽ thay thế cả bốn, không gộp; tệp sai sẽ bị từ chối và cài đặt hiện tại giữ nguyên.': 'The CEFR filter, light/dark theme, display mode and language are not part of the progress backup because they belong to one device. This separate file carries only those four settings. Importing replaces all four rather than merging; an invalid file is refused and the current settings are kept.',
  'Xuất cài đặt thiết bị': 'Export device settings',
  'Nhập cài đặt thiết bị': 'Import device settings',
  'Đã xuất cài đặt thiết bị.': 'Device settings exported.',
  'Đã nhập cài đặt thiết bị.': 'Device settings imported.',
  'Không thể lưu cài đặt vừa nhập; cài đặt cũ trên máy được giữ nguyên.': 'The imported settings could not be saved; the previous settings on this device were kept.',
  'Không thể lưu cài đặt vừa nhập và việc khôi phục có thể chưa hoàn tất; hãy kiểm tra lại cài đặt trên máy.': 'The imported settings could not be saved and restoring them may not have completed; check the settings on this device.',
  'Tệp cài đặt phải là một đối tượng JSON.': 'The settings file must be a JSON object.',
  'Tệp này không phải bản sao cài đặt thiết bị của Chuyên Anh.': 'This is not a Chuyên Anh device-settings file.',
  'Tệp cài đặt có phiên bản không được hỗ trợ.': 'The settings file uses an unsupported version.',
  'Tệp cài đặt thiếu phần cài đặt.': 'The settings file is missing its settings section.',
  'Tệp cài đặt thiếu trường bắt buộc.': 'The settings file is missing a required field.',
  'Bộ lọc CEFR trong tệp không hợp lệ.': 'The CEFR filter in the file is invalid.',
  'Bộ lọc CEFR trong tệp có mức không hợp lệ.': 'The CEFR filter in the file contains an unsupported level.',
  'Bộ lọc CEFR trong tệp thiếu trạng thái "chưa phân loại".': 'The CEFR filter in the file is missing its "unclassified" state.',
  'Giao diện trong tệp không hợp lệ.': 'The theme in the file is invalid.',
  'Ngôn ngữ trong tệp không hợp lệ.': 'The language in the file is invalid.',
  'Kiểu hiển thị trong tệp không hợp lệ.': 'The display mode in the file is invalid.',
  'Tệp cài đặt không phải JSON hợp lệ.': 'The settings file is not valid JSON.',
  'Tệp cài đặt quá lớn.': 'The settings file is too large.',
  'Tệp sao lưu quá lớn (giới hạn 4 MiB).': 'The backup file is too large (4 MiB limit).',
  'Không thể lưu kết quả vì bản đề này đã được lưu với bộ câu hỏi khác; hãy mở lại đề từ kho và làm lại.': 'The result could not be saved because this paper was saved with a different set of questions. Reopen it from the archive and retake it.',
  'Bộ lọc CEFR vừa thay đổi: đã bỏ X thẻ nằm ngoài mức đang chọn khỏi phiên.': 'The CEFR filter just changed: X cards outside the selected level(s) were removed from the session.',
  'Đã bật nhóm từ và chọn làm trọng tâm phiên học.': 'Word family enabled and set as the focus of the study session.',
  'Chưa có từ khó nào được đánh dấu trong các mức CEFR đang chọn. Hãy đánh dấu từ hoặc mở thêm mức CEFR.': 'No hard words are marked within the selected CEFR levels. Mark a word or enable more CEFR levels.',
  'Bạn chưa đánh dấu từ yêu thích nào. Hãy bấm ngôi sao ở Tra cứu hoặc trong phiên học.': 'You have not starred any favourite words yet. Tap the star in Search or during a study session.',
  'Mọi mức CEFR đang tắt nên không cụm từ nào vào phiên. Hãy bật lại một mức trong mục Học.': 'Every CEFR level is off, so no phrases enter the session. Turn a level back on in the Study section.',
  'Không thể tạo bản ghi lịch sử luyện đề.': 'The exam history record could not be created.',
  'Đáp án hiệu chỉnh không hợp lệ với dạng câu hỏi.': 'The corrected answer is not valid for this question type.',
  'Đã lưu hiệu chỉnh người học và tính lại kết quả.': 'Your correction was saved and the result recalculated.',
  'Không thể nhập lịch sử đề: X': 'The exam history could not be imported: X',
  'Nhập cài đặt thiết bị thất bại: X': 'Device settings import failed: X',
});

const EN_UI_PATTERNS = [
  // rc5: the diagnostics panel explains what is stored locally, what a send
  // contains, and how long the server keeps it. The numbers are read from the
  // sentence so the text cannot drift away from the constants.
  [/^Không bao giờ ghi: đáp án, từ bạn tra, nội dung ô nhập, nội dung tệp sao lưu, mã thiết bị hay địa chỉ IP\. Gửi đi là một hành động riêng: bấm “Gửi chẩn đoán” để gửi tối đa (\d+) mục mới nhất tới máy chủ của chính ứng dụng, nơi gói tin được kiểm tra lại rồi xóa tự động sau (\d+) ngày\. Không có mã theo dõi, không có bên thứ ba và không có khóa bí mật nào trong trang này\.$/, (_match, events, days) => `Never recorded: answers, the words you look up, anything typed into an input, backup file contents, device identifiers or the IP address. Sending is a separate action: press “Send diagnostics” to send at most ${pluralCount(events, 'recent entry', 'recent entries')} to the app's own server, which validates the payload again and deletes it after ${pluralCount(days, 'day', 'days')}. There is no tracking script, no third party, and no secret key in this page.`],
  [/^Nhật ký là tùy chọn và chỉ nằm trong localStorage của chính trình duyệt này cho tới khi bạn bấm gửi\. Bạn xem, tải hoặc xóa bất cứ lúc nào; tắt công tắc sẽ xóa toàn bộ nhật ký và không gửi gì thêm\. Khi gửi, máy chủ ghi lại thời điểm nhận, phiên bản ứng dụng, danh sách mục và môi trường thô \(ngôn ngữ, giao diện, cỡ màn hình, chế độ giảm chuyển động\); địa chỉ IP chỉ được dùng để giới hạn tần suất dưới dạng băm có muối và không được lưu cùng nhật ký\. Bản ghi bị xóa theo thời hạn (\d+) ngày\. Tiến độ, yêu thích, chuỗi ngày và từ khó không nằm trong nhật ký\.$/, (_match, days) => `The log is optional and stays in this browser's localStorage until you press send. You can read, download or delete it at any time; turning the switch off wipes the log and sends nothing further. On send, the server stores the time it received the report, the app version, the entries, and the coarse environment (language, interface, viewport bucket, reduced-motion flag); the IP address is used only for rate limiting as a salted hash and is never stored with the report. Records are deleted after ${pluralCount(days, 'day', 'days')}. Progress, favourites, streaks and flagged words are never part of the log.`],
  [/^Hiện nghĩa của cụm (.+)$/, (_match, phrase) => `Show meaning of the phrase “${phrase}”`],
  [/^Hiện nghĩa của (.+)$/, (_match, word) => `Show meaning of “${word}”`],
  [/^Đang ghi (\d+) mục\.$/, (_match, count) => `Recording ${pluralCount(count, 'event', 'events')}.`],
  [/^Mặc định tắt\. Khi bạn bật, ứng dụng ghi trên chính thiết bị này những gì cần để tìm lỗi: phiên bản, ngôn ngữ, kiểu giao diện, cỡ màn hình, số lượt học và thông báo lỗi\. Tối đa (\d+) mục; mục cũ nhất bị bỏ khi đầy\.$/, (_match, limit) => `Off by default. When you turn it on, the app records on this device what is needed to find a fault: version, language, interface style, viewport size, number of turns studied and error messages. At most ${pluralCount(limit, 'entry', 'entries')}; the oldest is dropped when it fills up.`],
  [/^Flashcard · ([\d.,]+) từ · kho đề offline$/, (_match, count) => `Flashcards · ${pluralCount(formatCount(count, 'en'), 'word', 'words')} · offline exam archive`],
  // One headword per root: the counts shown to learners are headword counts.
  [/^Flashcard · ([\d.,]+) từ trọng tâm · kho đề offline$/, (_match, count) => `Flashcards · ${pluralCount(formatCount(count, 'en'), 'focus word', 'focus words')} · offline exam archive`],
  [/^([\d.,]+) từ trọng tâm$/, (_match, count) => `${formatCount(count, 'en')} ${countNumber(count) === 1 ? 'focus word' : 'focus words'}`],
  [/^([\d.,]+) từ lưu trữ$/, (_match, count) => `${formatCount(count, 'en')} ${countNumber(count) === 1 ? 'archived word' : 'archived words'}`],
  [/^Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · ([\d.,]+) từ trọng tâm · ([\d.,]+) từ lưu trữ\.$/, (_match, deck, archived) => `Search English, Vietnamese, part of speech, tags, or examples · ${pluralCount(formatCount(deck, 'en'), 'focus word', 'focus words')} · ${pluralCount(formatCount(archived, 'en'), 'archived word', 'archived words')}.`],
  [/^([\d.,]+) kết quả · trang (\d+)\/(\d+)(?: · mục lưu trữ không vào phiên học)?$/, (_m, total, page, pages) => `${pluralCount(formatCount(total, 'en'), 'result', 'results')} · page ${page} of ${pages}`],
  [/^([\d.,]+) dạng cùng gốc$/, (_match, count) => `${formatCount(count, 'en')} same-root ${countNumber(count) === 1 ? 'form' : 'forms'}`],
  [/^Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · ([\d.,]+) từ\.$/, (_match, count) => `Search English, Vietnamese, part of speech, tags, or examples · ${pluralCount(formatCount(count, 'en'), 'word', 'words')}.`],
  [/^(\d+) đến hạn$/, (_match, count) => `${count} due`],
  [/^(\d+) ngày liên tiếp$/, (_match, count) => `${count}-day streak`],
  [/^(\d+) bản chép(?: · trang (\d+)\/(\d+))?$/, (_match, count, page, pages) => `${pluralCount(count, 'transcription', 'transcriptions')}${page ? ` · page ${page} of ${pages}` : ''}`],
  [/^([\d.,]+) kết quả(?: · trang (\d+)\/(\d+))?$/, (_match, count, page, pages) => `${pluralCount(formatCount(count, 'en'), 'result', 'results')}${page ? ` · page ${page} of ${pages}` : ''}`],
  [/^(\d+) từ\.$/, (_match, count) => `${pluralCount(count, 'word', 'words')}.`],
  [/^([\d.,]+) từ$/, (_match, count) => pluralCount(formatCount(count, 'en'), 'word', 'words')],
  [/^Trên ([\d.,]+) lượt chấm lần đầu, toàn bộ lịch sử$/, (_m, count) => `Over ${pluralCount(formatCount(count, 'en'), 'first-attempt grade', 'first-attempt grades')}, all history`],
  [/^([\d.,]+) từ · ([\d.,]+) cụm$/, (_match, words, phrases) => `${pluralCount(formatCount(words, 'en'), 'word', 'words')} · ${pluralCount(formatCount(phrases, 'en'), 'phrase', 'phrases')}`],
  [/^(\d+) cụm$/, (_match, count) => pluralCount(count, 'phrase', 'phrases')],
  [/^(\d+) cụm từ$/, (_match, count) => pluralCount(count, 'phrase', 'phrases')],
  [/^(\d+) cụm từ · hiển thị (\d+) cụm đầu$/, (_match, count, shown) => `${pluralCount(count, 'phrase', 'phrases')} · first ${shown} shown`],
  [/^(\d+) cụm\.$/, (_match, count) => `${pluralCount(count, 'phrase', 'phrases')}.`],
  [/^(\d+) cụm · hiển thị (\d+) cụm đầu$/, (_match, count, shown) => `${pluralCount(count, 'phrase', 'phrases')} · first ${shown} shown`],
  [/^Phrasal verbs, thành ngữ, collocations, giới từ đi kèm, cụm nối ý và mẫu cấu trúc · (\d+) cụm\.$/, (_match, count) => `Phrasal verbs, idioms, collocations, dependent prepositions, linking phrases and structure patterns · ${pluralCount(count, 'phrase', 'phrases')}.`],
  [/^Luyện (\d+) cụm$/, (_match, count) => `Practise ${pluralCount(count, 'phrase', 'phrases')}`],
  [/^(\d+)\/(\d+)$/, (_match, a, b) => `${a}/${b}`],
  [/^(\d+) thẻ$/, (_match, count) => pluralCount(count, 'card', 'cards')],
  [/^(\d+) lượt$/, (_match, count) => pluralCount(count, 'turn', 'turns')],
  [/^(\d+) lượt còn lại$/, (_match, count) => `${pluralCount(count, 'turn', 'turns')} left`],
  [/^(\d{2}\/\d{2}\/\d{4}) · (\d+) thẻ$/, (_match, date, count) => `${date} · ${pluralCount(count, 'card', 'cards')}`],
  [/^Bỏ qua (\d+) mục không còn trong bộ từ hiện tại\.$/, (_match, count) => `Skipped ${count} ${Number(count) === 1 ? 'item' : 'items'} no longer in the current word set.`],
  [/^(\d+) từ · (.+) · (.+)$/, (_match, count, dur, mode) => `${pluralCount(count, 'word', 'words')} · ${translateUiText(dur, 'en')} · ${EN_UI_TRANSLATIONS[mode] || mode}`],
  [// Session header: "<mode> · N từ đã xếp · M lượt còn lại".
   /^(.+) · (\d+) từ đã xếp · (\d+) lượt còn lại$/, (_match, mode, queued, remaining) =>
    `${EN_UI_TRANSLATIONS[mode] || mode} · ${queued} ${Number(queued) === 1 ? 'word' : 'words'} queued · ${remaining} ${Number(remaining) === 1 ? 'turn' : 'turns'} left`],
  [/^(\d+) phiên$/, (_match, count) => pluralCount(count, 'session', 'sessions')],
  [/^(\d+) đã học$/, (_match, count) => `${count} learned`],
  [/^(\d+) từ đang đến hạn$/, (_match, count) => `${pluralCount(count, 'word', 'words')} ${Number(count) === 1 ? 'is' : 'are'} due`],
  [/^(\d+) lần sai$/, (_match, count) => `Missed ${pluralCount(count, 'time', 'times')}`],
  [/^Đúng (\d+)$/, (_match, count) => `Correct ${count}`],
  [/^Sai (\d+)$/, (_match, count) => `Incorrect ${count}`],
  [/^Khó (\d+)%$/, (_match, count) => `Difficulty ${count}%`],
  [/^(.+) · chọn nghĩa đúng$/, (_match, pos) => `${pos} · choose the correct meaning`],
  [/^(.+) · gõ từ tiếng Anh$/, (_match, pos) => `${pos} · type the English word`],
  [/^(.+) · chọn từ phù hợp$/, (_match, pos) => `${pos} · choose the fitting word`],
  [/^Luyện lại · (Nhận diện|Gợi nhớ ngược|Chính tả|Điền vào ngữ cảnh) · (.+)$/, (_match, mode, pos) => `Retry · ${EN_UI_TRANSLATIONS[mode] || mode} · ${pos}`],
  [/^Củng cố · (Nhận diện|Gợi nhớ ngược|Chính tả|Điền vào ngữ cảnh) · (.+)$/, (_match, mode, pos) => `Consolidation · ${EN_UI_TRANSLATIONS[mode] || mode} · ${pos}`],
  [/^(Nhận diện|Gợi nhớ ngược|Chính tả|Điền vào ngữ cảnh) · (.+)$/, (_match, mode, pos) => `${EN_UI_TRANSLATIONS[mode] || mode} · ${pos}`],
  [/^Trắc nghiệm 4 phương án · (.+)$/, (_match, pos) => `Four-option multiple choice · ${pos}`],
  [/^(.+) · (\d+)$/, (_match, label, count) => EN_UI_TRANSLATIONS[label] ? `${EN_UI_TRANSLATIONS[label]} · ${count}` : `${label} · ${count}`],
  [/^(Chưa học|Đang học|Từ yếu|Ôn tập|Thành thạo): (\d+)$/, (_match, label, count) => `${EN_UI_TRANSLATIONS[label]}: ${count}`],
  [/^Chưa học (\d+), Đang học (\d+), Từ yếu (\d+), Ôn tập (\d+), Thành thạo (\d+)$/, (_m, n, l, w, r, m) => `New ${n}, Learning ${l}, Weak ${w}, Review ${r}, Mastered ${m}`],
  [/^Luyện lại: (\d+) đúng · (\d+) chưa đúng \/ (\d+) lượt\. Không tính vào độ chính xác lần đầu hay lịch ôn\.$/, (_m, c, w, t) => `Practice retries: ${c} correct · ${w} not correct / ${pluralCount(t, 'turn', 'turns')}. Not included in first-pass accuracy or the review schedule.`],
  [/^Lần ôn tiếp theo: (.+) · trạng thái: (.+)$/, (_m, when, st) => `Next review: ${translateUiText(when, 'en')} · state: ${EN_UI_TRANSLATIONS[st] || st}`],
  [/^· phiên bản dữ liệu$/, () => '· data version'],
  [/^· phiên bản ứng dụng$/, () => '· app version'],
  [/^· không được dùng để chấm tự động\.$/, () => '· not used for automatic grading.'],
  [/^· (\d+) trang · SHA-256$/, (_m, pages) => `· ${pages} pages · SHA-256`],
  [/^← (.+) · (\d{4})$/, (_m, place, yr) => `← ${place} · ${yr}`],
  [/^(.+) · (\d{4}) →$/, (_m, place, yr) => `${place} · ${yr} →`],
  [/^(\d+) ngày nữa$/, (_match, count) => `in ${pluralCount(count, 'day', 'days')}`],
  [/^(\d+) giờ nữa$/, (_match, count) => `in ${pluralCount(count, 'hour', 'hours')}`],
  [/^(\d+) phút(?: (\d+) giây)?$/, (_match, minutes, seconds) => seconds ? `${minutes} min ${seconds} sec` : `${minutes} min`],
  [/^(\d+) giây$/, (_match, seconds) => `${seconds} sec`],
  [/^Tiến độ của từ (.+) không hợp lệ\.$/, (_match, id) => `Progress for word ${id} is invalid.`],
  [/^Thông tin nguồn của (.+) không hợp lệ\.$/, (_match, id) => `Source information for ${id} is invalid.`],
  [/^Dữ liệu từ vựng JSON không hợp lệ: (.+)$/, (_match, error) => `Vocabulary JSON is invalid: ${error}`],
  [/^Trùng ID trong dữ liệu: (.+)$/, (_match, id) => `Duplicate ID in data: ${id}`],
  [/^Trùng word trong dữ liệu: (.+)$/, (_match, word) => `Duplicate word in data: ${word}`],
  [/^Entry (\d+) phải là object\.$/, (_match, index) => `Entry ${index} must be an object.`],
  [/^Entry (\d+) có id không hợp lệ\.$/, (_match, index) => `Entry ${index} has an invalid ID.`],
  [/^Entry (\d+) thiếu (.+)\.$/, (_match, index, field) => `Entry ${index} is missing ${field}.`],
  [/^Entry (\d+) có (.+) không hợp lệ\.$/, (_match, index, field) => `Entry ${index} has invalid ${field}.`],
  [/^Trang (\d+)\s*\/\s*(\d+)$/, (_match, page, pages) => `Page ${page} of ${pages}`],
  [/^Trang (\d+)$/, (_match, page) => `Page ${page}`],
  [/^✕ Chưa đúng · Đáp án: (.+)$/, (_match, answer) => `✕ Not quite · Answer: ${answer}`],
  [/^Bạn sai từ này (\d+) lần\. Đã xếp một lượt gõ lại sau các thẻ còn lại; từ vẫn đến hạn ôn\.$/, (_match, count) => `You have missed this word ${pluralCount(count, 'time', 'times')}. A typed retry is queued after the remaining cards; the word is still due for review.`],
  [/^(\d+)\s*\/\s*(\d+) lượt · (\d+) còn lại$/, (_match, current, total, remaining) => `${current} / ${pluralCount(total, 'turn', 'turns')} · ${remaining} left`],
  [/^\/\s*(\d+) lượt · (\d+) còn lại$/, (_match, total, remaining) => `/ ${pluralCount(total, 'turn', 'turns')} · ${remaining} left`],
  [/^Câu nguồn (\d+)$/, (_match, n) => `Source item ${n}`],
  [/^mục trích xuất (.+)$/, (_match, rest) => `extracted items ${translateUiText(rest, 'en')}`],
  [/^(.+) · không được dùng để chấm tự động\.$/, (_match, status) => `${translateUiText(status, 'en')} · not used for automatic grading.`],
  [/^Đã xác minh: (.+)$/, (_match, val) => `Verified: ${val}`],
  [/^Đã chấm (\d+) câu · (\d+) đúng · (\d+) sai · Chính xác (\d+)% \(trên câu đã chấm\)$/, (_m, g, c, w, acc) => `Graded ${pluralCount(g, 'item', 'items')} · ${c} correct · ${w} incorrect · Accuracy ${acc}% (graded items)`],
  [/^Chỉ dùng văn bản đã có trong bản chép\. Ranh giới mục\/lựa chọn được trích xuất tự động, chưa xác minh và có thể không đầy đủ\. (.+) Câu trả lời chỉ lưu trong bộ nhớ phiên đang mở và mất khi tải lại hoặc đóng trang\. Bản chép đầy đủ bên dưới có thể chứa nội dung đáp án như trong nguồn\.$/, (_m, mid) => `Only text already present in the transcription is used. Extracted item and choice boundaries are automatic, unverified, and may be incomplete. ${translateUiText(mid, 'en')} Responses stay in memory for this open session only and are cleared when reloading or closing the page. The full transcription below may include reference answer content from the source.`],
  [/^Import thất bại: (.+)$/, (_match, msg) => `Import failed: ${translateUiText(msg, 'en')}`],
  [/^Bộ lọc CEFR vừa thay đổi và không còn thẻ nào trong phiên\. Hãy bắt đầu phiên mới trong mục Học\.$/, () => 'The CEFR filter just changed and no card in this session is left. Start a new session under Study.'],
  [/^Bộ lọc CEFR vừa thay đổi: đã bỏ ([\d.,]+) thẻ nằm ngoài mức đang chọn khỏi phiên\.$/, (_m, count) => `The CEFR filter just changed: ${pluralCount(formatCount(count, 'en'), 'card', 'cards')} outside the selected levels were removed from this session.`],
  // ---- beta5: counted phrases from the priority panel, timer, boards, XP.
  [/^([\d.,]+) từ đủ điều kiện$/, (_m, n) => `${pluralCount(formatCount(n, 'en'), 'word', 'words')} eligible`],
  [/^(\d+) từ trong phiên$/, (_m, n) => `${n} ${Number(n) === 1 ? 'word' : 'words'} in the session`],
  [/^(\d+) từ không có dạng bài phù hợp$/, (_m, n) => `${n} ${Number(n) === 1 ? 'word has' : 'words have'} no matching exercise`],
  [/^(\d+) từ mới$/, (_m, n) => `${pluralCount(n, 'new word', 'new words')}`],
  [/^(\d+) dạng bài đang bật$/, (_m, n) => `${n} exercise ${Number(n) === 1 ? 'type' : 'types'} on`],
  [/^(\d+) từ \/ phiên$/, (_m, n) => `${pluralCount(n, 'word', 'words')} / session`],
  [/^(\d+) nhóm · (.+)$/, (_m, n, labels) => `${n} ${Number(n) === 1 ? 'group' : 'groups'} · ${labels.split(' · ').map(label => EN_UI_TRANSLATIONS[label] || label).join(' · ')}`],
  [/^Trọng tâm: (.+)$/, (_m, label) => `Focus: ${EN_UI_TRANSLATIONS[label] || label}`],
  [/^Bấm giờ · (\d{2}:\d{2})$/, (_m, clock) => `Timed · ${clock}`],
  [/^Giới hạn (\d{2}:\d{2})$/, (_m, clock) => `Limit ${clock}`],
  [/^Giới hạn (\d{2}:\d{2}) · câu bỏ trống không bị chấm sai$/, (_m, clock) => `Limit ${clock} · blank answers are not marked wrong`],
  [/^Thời gian còn lại (\d{2}:\d{2})$/, (_m, clock) => `Time remaining ${clock}`],
  [/^Đã bỏ qua \((\d+)\)$/, (_m, n) => `Skipped (${n})`],
  [/^Nối cặp · (\d+)\/(\d+) cặp$/, (_m, done, total) => `Match pairs · ${done}/${pluralCount(total, 'pair', 'pairs')}`],
  [/^(\d+) bàn$/, (_m, n) => `${n} ${Number(n) === 1 ? 'board' : 'boards'}`],
  [/^(\d+) cặp$/, (_m, n) => `${n} ${Number(n) === 1 ? 'pair' : 'pairs'}`],
  [/^(Gõ nghĩa|Flashcard|Nối cặp) · (.+)$/, (_m, label, pos) => `${EN_UI_TRANSLATIONS[label] || label} · ${pos}`],
  [/^(.+) · gõ nghĩa tiếng Việt$/, (_m, pos) => `${pos} · type the Vietnamese meaning`],
  [/^(\d+) cặp · (\d+) bàn$/, (_m, pairs, boards) => `${pluralCount(pairs, 'pair', 'pairs')} · ${pluralCount(boards, 'board', 'boards')}`],
  [/^(\d+) từ · (\d+) bàn$/, (_m, words, boards) => `${pluralCount(words, 'word', 'words')} · ${pluralCount(boards, 'board', 'boards')}`],
  [/^Bạn nhập “(.+)”\.$/, (_m, typed) => `You typed “${typed}”.`],
  [/^Tổng (\d+) XP$/, (_m, xp) => `Total ${xp} XP`],
  [/^XP · cấp (\d+)$/, (_m, level) => `XP · level ${level}`],
  [/^Dài nhất (\d+) ngày$/, (_m, days) => `Longest ${pluralCount(days, 'day', 'days')}`],
  [/^Trên (\d+) lượt chấm lần đầu$/, (_m, n) => `Over ${n} first-pass ${Number(n) === 1 ? 'answer' : 'answers'}`],
  [/^(\d+)\/(\d+) từ đạt thành thạo$/, (_m, done, total) => `${done}/${pluralCount(total, 'word', 'words')} mastered`],
  [/^\+(\d+) XP mỗi câu đúng lần đầu · \+(\d+) XP mỗi câu sai lần đầu · \+(\d+) XP mỗi phiên hoàn tất\.$/, (_m, c, w, s) => `+${c} XP per correct first pass · +${w} XP per incorrect first pass · +${s} XP per completed session.`],
  [/^Học từ khó \((\d+)\)$/, (_m, n) => `Hard words (${n})`],
  [/^Huy hiệu mới: (.+)$/, (_m, labels) => `New ${labels.includes(' · ') ? 'badges' : 'badge'}: ${labels.split(' · ').map(label => EN_UI_TRANSLATIONS[label] || label).join(' · ')}`]
];

const EN_UI_SPRINT_PATTERNS = [
  [/^Học cấp tốc · (\d+) từ \/ phiên$/, (_m, queued) => `Study sprint · ${pluralCount(queued, 'word', 'words')} / session`],
  [/^Xếp (\d+) từ ưu tiên: đến hạn, từ yếu, rồi từ mới — mỗi từ được hỏi ở mức bạn đã chứng minh và nhắc lại một lượt sau vài thẻ nếu chưa vững\.$/, (_m, queued) => `Queues ${pluralCount(queued, 'prioritised word', 'prioritised words')}: due, then weak, then new — each word is asked at the level you have demonstrated and repeated once after a few cards if it is not yet solid.`],
  [/^Cấp tốc giữ nguyên khối lượng từ bạn đã chọn trong Cài đặt \((\d+) từ\/phiên\) và không cắt bớt kho từ\. Thay vì hỏi mọi từ theo cùng một kiểu, mỗi từ được hỏi ở mức phù hợp với những gì bạn đã nhớ \(nhận diện → gợi nhớ ngược → chính tả\); từ mới hoặc từ vừa sai được nhắc lại một lượt sau ít nhất ba thẻ khác\. Lượt nhắc lại không tính vào độ chính xác lần đầu hay lịch ôn\. Thoát giữa chừng vẫn giữ tiến độ đã lưu\.$/, (_m, target) => `The sprint keeps the session size you chose in Settings (${pluralCount(target, 'word', 'words')} per session) and never shrinks the word pool. Instead of asking every word the same way, each word is asked at the level it has earned (recognition → reverse recall → spelling); a new or recently missed word is repeated once after at least three other cards. The repeat is never counted as first-pass accuracy or added to the review schedule. Leaving mid-session keeps the progress already saved.`],
  [/^Củng cố: (\d+) đúng · (\d+) chưa đúng \/ (\d+) lượt, kiểm tra lại sau vài thẻ khác\. Không tính vào độ chính xác lần đầu hay lịch ôn\.$/, (_m, correct, wrong, total) => `Consolidation: ${correct} correct · ${wrong} not correct / ${pluralCount(total, 'turn', 'turns')}, checked after a few other cards. Not included in first-pass accuracy or the review schedule.`],
  [/^Lượt củng cố cuối phiên: nhắc lại từ này sau (\d+) thẻ còn lại ở mức khó hơn\. Lượt này không đổi lịch ôn hay độ chính xác lần đầu\.$/, (_m, gap) => `End-of-session consolidation turn: rechecks this word after ${gap} remaining ${Number(gap) === 1 ? 'card' : 'cards'} at a harder level. It does not change the review schedule or first-pass accuracy.`],
  [/^Củng cố đạt: bạn đã nhớ lại từ này sau (\d+) thẻ còn lại cuối phiên\. Lịch ôn và độ chính xác lần đầu được giữ nguyên\.$/, (_m, gap) => `Consolidation passed: you recalled this word after ${gap} remaining ${Number(gap) === 1 ? 'card' : 'cards'} at the end of the session. The review schedule and first-pass accuracy are unchanged.`],
  [/^(\d+) từ đủ điều kiện · xếp (\d+) · (\d+) đến hạn · (\d+) từ yếu$/, (_m, pool, queued, due, weak) => `${pluralCount(pool, 'eligible word', 'eligible words')} · ${queued} queued · ${due} due · ${weak} weak`],
];

function lookupSingleUiText(trimmed) {
  let translated = EN_UI_TRANSLATIONS[trimmed];
  if (translated !== undefined) return translated;
  for (const [pattern, render] of EN_UI_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return render(...match);
  }
  for (const [pattern, render] of EN_UI_SPRINT_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return render(...match);
  }
  return undefined;
}

export function countNumber(value) {
  const digits = String(value ?? '').replace(/[^0-9]/g, '');
  if (!digits) return null;
  const number = Number(digits);
  return Number.isFinite(number) ? number : null;
}

// Learner-facing totals are integers; group them the way each locale writes
// numbers (vi-VN "5.345", en-US "5,345") so a count reads the same way as the
// rest of the page in that language.
export function formatCount(value, language = 'vi') {
  const number = countNumber(value);
  if (number === null) return String(value ?? '');
  return new Intl.NumberFormat(language === 'en' ? 'en-US' : 'vi-VN').format(number);
}

// Flashcard shortcuts are single, unmodified keys. A chord belongs to the
// browser or the operating system: Ctrl/Cmd+F (find in page), Cmd+R (reload),
// Ctrl+1..4 (switch tab), Alt+Left (back). Letting the card handle those both
// blocks the browser action and silently mutates learner data (for example "f"
// flags the current word), so a modified key is never a shortcut.
export function acceptsShortcutKey(event) {
  if (!event || typeof event !== 'object') return false;
  // Shift belongs to the browser and the operating system as well: Shift+Space
  // scrolls a page up, and Shift+<letter> is how a capital letter is typed. A
  // chord must never reveal an answer or write learner state.
  if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
  if (event.isComposing) return false;
  return true;
}

// English UI strings that carry a count must agree with it: "1 turn", not
// "1 turns". One helper keeps every counted label consistent.
export function pluralCount(count, singular, plural) {
  const value = Number(count);
  return `${count} ${value === 1 ? singular : plural}`;
}

export function translateUiText(value, language = 'vi') {
  const source = String(value ?? '');
  if (language !== 'en') return source;
  const trimmed = source.trim();
  if (!trimmed) return source;
  let translated = lookupSingleUiText(trimmed);
  if (translated === undefined && trimmed.includes('. ')) {
    const sentences = trimmed.split(/(?<=\.)\s+/).filter(Boolean);
    if (sentences.length > 1) {
      const mapped = sentences.map(sentence => {
        const direct = lookupSingleUiText(sentence);
        if (direct !== undefined) return direct;
        if (sentence.endsWith('.')) {
          const withoutDot = lookupSingleUiText(sentence.slice(0, -1).trim());
          if (withoutDot !== undefined) return `${withoutDot}.`;
        }
        return undefined;
      });
      if (mapped.every(item => item !== undefined)) translated = mapped.join(' ');
    }
  }
  if (translated === undefined) return source;
  const leading = source.match(/^\s*/)?.[0] || '';
  const trailing = source.match(/\s*$/)?.[0] || '';
  return `${leading}${translated}${trailing}`;
}

export function createInitialProgress(id, now = Date.now()) {
  return {
    id: String(id),
    state: STATES.NEW,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastReviewed: null,
    nextReview: now,
    interval: 0,
    ease: 2.5,
    difficulty: 0
  };
}

function deriveStudiedState({ correctCount, wrongCount, streak, interval }) {
  if (wrongCount > 0 && streak === 0) return STATES.WEAK;
  if (interval >= 21 && correctCount >= 5 && streak >= 3) return STATES.MASTERED;
  if (streak >= 2 && (correctCount >= 3 || interval >= 2)) return STATES.REVIEW;
  return STATES.LEARNING;
}

function sanitizeProgress(value, id, now = Date.now()) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numeric = ['correctCount', 'wrongCount', 'streak', 'nextReview', 'interval', 'ease', 'difficulty'];
  if (numeric.some(key => value[key] !== undefined && (!Number.isFinite(value[key]) || value[key] < 0))) return null;
  const correctCount = Math.floor(value.correctCount || 0);
  const wrongCount = Math.floor(value.wrongCount || 0);
  const streak = Math.floor(value.streak || 0);
  const lastReviewed = Number.isFinite(value.lastReviewed) ? value.lastReviewed : null;
  const nextReview = Number.isFinite(value.nextReview) ? value.nextReview : now;
  const interval = Math.min(180, value.interval || 0);
  const ease = Math.min(2.8, Math.max(1.3, value.ease || 2.5));
  const difficulty = Math.min(1, Math.max(0, value.difficulty || 0));
  const hasGradedHistory = correctCount > 0 || wrongCount > 0;
  const hasScheduleEvidence = hasGradedHistory || lastReviewed !== null || interval > 0 || streak > 0;

  // Unstudied entries (or ungraded `new` entries carrying stale seed metadata)
  // always normalize cleanly to `new` so every session mode treats them identically.
  if (!hasScheduleEvidence || (value.state === STATES.NEW && !hasGradedHistory)) {
    return {
      id: String(id),
      state: STATES.NEW,
      correctCount: 0,
      wrongCount: 0,
      streak: 0,
      lastReviewed: null,
      nextReview,
      interval: 0,
      ease: 2.5,
      difficulty: 0
    };
  }

  // Legacy studied entries without a valid state (or stuck on `new` despite real
  // graded answers) derive their studied state instead of resetting to `new`.
  const state = VALID_STATES.has(value.state) && value.state !== STATES.NEW
    ? value.state
    : deriveStudiedState({ correctCount, wrongCount, streak, interval });

  return {
    id: String(id),
    state,
    correctCount,
    wrongCount,
    streak,
    lastReviewed,
    nextReview,
    interval,
    ease,
    difficulty
  };
}

export function loadProgress(storage = memorySafeStorage()) {
  const raw = readJson(storage, STORAGE_KEYS.progress, {});
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw)
    .map(([id, value]) => [id, sanitizeProgress(value, id)])
    .filter(([, value]) => value));
}

export function saveProgress(progress, storage = memorySafeStorage()) {
  return writeJson(storage, STORAGE_KEYS.progress, progress);
}

// One headword per root: rows that share a headword's root are merged into it.
// A learner who studied the merged form keeps that study under the headword
// instead of losing it when the merged row stops being a headword.
export function familyHeadMap(vocabulary) {
  const map = new Map();
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    if (entry && typeof entry.id === 'string' && typeof entry.familyHead === 'string' && entry.familyHead) {
      map.set(entry.id, entry.familyHead);
    }
  }
  return map;
}

export function foldFamilyIds(ids, familyHeadOf) {
  const folded = new Set();
  for (const id of ids || []) {
    const head = familyHeadOf?.get?.(id);
    folded.add(head || id);
  }
  return folded;
}

export function foldFamilyProgress(progress, familyHeadOf) {
  const source = progress && typeof progress === 'object' ? progress : {};
  const folded = {};
  const contributed = new Set();
  for (const [id, record] of Object.entries(source)) {
    const head = familyHeadOf?.get?.(id);
    const target = head || id;
    if (head) contributed.add(target);
    folded[target] = folded[target]
      ? mergeFamilyRecord(folded[target], { ...record, id: target })
      : { ...record, id: target };
  }
  // A merged form's answers are real evidence about the root, so the headword's
  // state is re-derived from the combined counts instead of inheriting a stale one.
  for (const target of contributed) {
    folded[target] = { ...folded[target], state: deriveStudiedState(folded[target]) };
  }
  return folded;
}

// Folding is order-independent: Object.keys sorts numeric ids, so either row may
// arrive first. Counts sum, streak/interval keep the furthest progress, and the
// earlier review date wins so merging never delays a review.
function mergeFamilyRecord(current, incoming) {
  if (!current) return incoming;
  if (!incoming) return current;
  const pick = (a, b, merge) => (Number.isFinite(a) && Number.isFinite(b) ? merge(a, b) : (Number.isFinite(a) ? a : b));
  const merged = {
    ...current,
    correctCount: (current.correctCount || 0) + (incoming.correctCount || 0),
    wrongCount: (current.wrongCount || 0) + (incoming.wrongCount || 0),
    streak: Math.max(current.streak || 0, incoming.streak || 0),
    interval: Math.max(current.interval || 0, incoming.interval || 0),
    lastReviewed: pick(current.lastReviewed, incoming.lastReviewed, Math.max),
    nextReview: pick(current.nextReview, incoming.nextReview, Math.min),
    ease: pick(current.ease, incoming.ease, Math.min),
    difficulty: Math.max(current.difficulty || 0, incoming.difficulty || 0)
  };
  if (!Number.isFinite(merged.ease)) delete merged.ease;
  return merged;
}

export function ensureProgress(progressMap, vocabulary, now = Date.now()) {
  const result = {};
  for (const entry of vocabulary) {
    result[entry.id] = sanitizeProgress(progressMap?.[entry.id], entry.id, now)
      || createInitialProgress(entry.id, now);
  }
  return result;
}

function intervalDue(days, now) {
  return now + days * 24 * 60 * 60 * 1000;
}

export function updateProgress(progress, correct, responseTimeMs = 0, now = Date.now()) {
  const current = sanitizeProgress(progress, progress?.id ?? 'unknown', now) || createInitialProgress(progress?.id ?? 'unknown', now);
  let next = { ...current, lastReviewed: now };

  if (!correct) {
    next.correctCount = current.correctCount;
    next.wrongCount = current.wrongCount + 1;
    next.streak = 0;
    next.state = STATES.WEAK;
    next.interval = 0;
    next.ease = Math.max(1.3, current.ease - 0.2);
    // The item is immediately due, but a session can still prioritise it first.
    next.nextReview = now;
  } else {
    next.correctCount = current.correctCount + 1;
    next.wrongCount = current.wrongCount;
    next.streak = current.streak + 1;
    next.ease = Math.min(2.8, current.ease + (responseTimeMs > 0 && responseTimeMs < 3000 ? 0.1 : 0.08));

    if (current.state === STATES.NEW) {
      next.state = STATES.LEARNING;
      next.interval = 1;
    } else if (current.state === STATES.LEARNING) {
      next.interval = next.streak >= 2 ? 3 : 1;
      next.state = next.streak >= 2 && next.correctCount >= 3 ? STATES.REVIEW : STATES.LEARNING;
    } else if (current.state === STATES.WEAK) {
      next.interval = next.streak >= 2 ? 2 : 1;
      next.state = next.streak >= 2 ? STATES.REVIEW : STATES.LEARNING;
    } else if (current.state === STATES.REVIEW) {
      next.interval = Math.max(2, Math.round(Math.max(1, current.interval) * next.ease));
      next.state = next.interval >= 21 && next.correctCount >= 5 && next.streak >= 3
        ? STATES.MASTERED : STATES.REVIEW;
    } else {
      next.interval = Math.min(180, Math.max(7, Math.round(Math.max(1, current.interval) * next.ease * 1.1)));
      next.state = STATES.MASTERED;
    }
    next.nextReview = intervalDue(Math.min(180, next.interval), now);
  }

  const total = next.correctCount + next.wrongCount;
  next.difficulty = Math.min(1, Math.max(0,
    (total ? next.wrongCount / total : 0) * 0.7 + ((2.8 - next.ease) / 1.5) * 0.3
  ));
  return next;
}

export function isDue(progress, now = Date.now()) {
  // New cards have never been scheduled. They belong in New (or mixed quick)
  // sessions, not in the review backlog simply because their seed timestamp is now.
  return Boolean(progress && progress.state !== STATES.NEW
    && Number.isFinite(progress.nextReview) && progress.nextReview <= now);
}

export function calculateStats(progressMap, now = Date.now()) {
  const stats = { total: 0, new: 0, learning: 0, weak: 0, review: 0, mastered: 0, due: 0, correct: 0, wrong: 0 };
  for (const progress of Object.values(progressMap || {})) {
    if (!progress || typeof progress !== 'object' || Array.isArray(progress)) continue;
    stats.total += 1;
    if (VALID_STATES.has(progress.state)) stats[progress.state] += 1;
    if (Number.isFinite(progress.correctCount) && progress.correctCount > 0) stats.correct += progress.correctCount;
    if (Number.isFinite(progress.wrongCount) && progress.wrongCount > 0) stats.wrong += progress.wrongCount;
    if (isDue(progress, now)) stats.due += 1;
  }
  stats.accuracy = stats.correct + stats.wrong
    ? Math.round(stats.correct / (stats.correct + stats.wrong) * 100) : 0;
  stats.learned = stats.total - stats.new;
  return stats;
}

function shuffle(items) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function selectSession(vocabulary, progressMap, { size = 20, mode = 'due', favorites = new Set(), now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const valid = progress => progress && byId.has(progress.id);
  const all = Object.values(progressMap || {}).filter(valid);
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  const favoriteIds = favorites && typeof favorites.has === 'function' ? favorites : new Set(Array.isArray(favorites) ? favorites : []);
  let candidates;

  if (mode === 'new') {
    candidates = all.filter(p => p.state === STATES.NEW).map(make);
  } else if (mode === 'weak') {
    candidates = all.filter(p => p.state === STATES.WEAK)
      .sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview).map(make);
  } else if (mode === 'favorites') {
    candidates = all.filter(p => favoriteIds.has(p.id)).map(make);
  } else if (mode === 'random') {
    candidates = shuffle(all).map(make);
  } else {
    const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
    const due = all.filter(p => isDue(p, now))
      .sort((a, b) => priority[a.state] - priority[b.state]
        || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
    if (mode === 'due') {
      // A targeted due session must not introduce not-yet-due cards merely to fill its size.
      candidates = due.map(make);
    } else {
      const selectedIds = new Set(due.map(p => p.id));
      const fill = all.filter(p => !selectedIds.has(p.id))
        .sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview);
      candidates = [...due, ...fill].map(make);
    }
  }

  // Interleave states for non-due sessions without losing weak-word priority.
  if (mode === 'new' || mode === 'favorites') {
    const buckets = new Map();
    candidates.forEach(item => {
      if (!buckets.has(item.progress.state)) buckets.set(item.progress.state, []);
      buckets.get(item.progress.state).push(item);
    });
    const interleaved = [];
    let index = 0;
    while (interleaved.length < candidates.length) {
      let added = false;
      for (const bucket of buckets.values()) {
        if (bucket[index]) { interleaved.push(bucket[index]); added = true; }
      }
      if (!added) break;
      index += 1;
    }
    candidates = interleaved;
  }
  return candidates.slice(0, limit);
}

// "Học cấp tốc" is a pacing mode, not a shorter lesson. It fills the learner's
// configured session size (the same explicit target the other goal sessions use)
// from the whole eligible pool, so a sprint never queues fewer words merely
// because it is a sprint. The order is deterministic: due cards first (weak
// before review), then weak-but-not-due, learning, new, review, mastered.
// Speed comes from the interaction budget (one graded retrieval per card, a
// single bounded correction, and automatic advancing after a correct answer),
// never from silently dropping vocabulary.
export function selectSprintSession(vocabulary, progressMap, { size = DEFAULT_PREFS.sessionSize, now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const valid = progress => progress && byId.has(progress.id);
  const all = Object.values(progressMap || {}).filter(valid);
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  if (limit === 0) return [];
  const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
  const due = all.filter(p => isDue(p, now))
    .sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  const dueIds = new Set(due.map(p => p.id));
  const rest = all.filter(p => !dueIds.has(p.id));
  const bucket = state => rest.filter(p => p.state === state);
  const weak = bucket(STATES.WEAK).sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  const learning = bucket(STATES.LEARNING).sort((a, b) => a.nextReview - b.nextReview);
  const newCards = bucket(STATES.NEW).sort((a, b) => a.nextReview - b.nextReview);
  const review = bucket(STATES.REVIEW).sort((a, b) => a.nextReview - b.nextReview);
  const mastered = bucket(STATES.MASTERED).sort((a, b) => a.nextReview - b.nextReview);
  const ordered = [...due, ...weak, ...learning, ...newCards, ...review, ...mastered];
  return ordered.map(make).slice(0, limit);
}

// Total pool the sprint can draw from, independent of the session-size target.
export function sprintEligibleCount(vocabulary, progressMap) {
  const ids = new Set((Array.isArray(vocabulary) ? vocabulary : []).map(entry => entry?.id));
  return Object.values(progressMap || {}).filter(progress => progress && ids.has(progress.id)).length;
}

// The sprint asks each word at a retrieval level the learner has actually earned,
// instead of rotating question types by attempt count. The levels form a difficulty
// ladder: recognition (choose the meaning) -> recall (choose the word) -> spelling
// (produce the word). `updateProgress` sets `weak` on every wrong answer, so the
// stored state is a reliable record of the last graded outcome and no new persisted
// field is needed. A `new` word keeps recognition: its first graded contact happens
// immediately after the introduction (entry #23), and a production-first attempt
// would record an unsupported guess as a failure.
export const RETRIEVAL_LADDER = Object.freeze([MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING]);
// How many other cards are answered between a first pass and its consolidation.
export const SPRINT_CONSOLIDATION_GAP = 3;

export function sprintRetrievalDemand(progress) {
  const state = progress?.state;
  const streak = Number(progress?.streak) || 0;
  if (state === STATES.MASTERED) return MODES.SPELLING;
  if (state === STATES.REVIEW) return streak >= 3 ? MODES.SPELLING : MODES.RECALL;
  if (state === STATES.LEARNING) return MODES.RECALL;
  // `weak` means the last graded answer was wrong: step back to the supported
  // level so the word can be rebuilt before production is asked for again.
  return MODES.RECOGNITION;
}

// A consolidation is the second, delayed retrieval of the same word. It is asked
// one level higher after a success, and never lower than recall after a miss, so
// the extra turn always asks for at least as much as the corrective retry does.
export function consolidationDemand({ correct, demand } = {}) {
  const index = RETRIEVAL_LADDER.indexOf(demand);
  const floor = RETRIEVAL_LADDER.indexOf(MODES.RECALL);
  if (index < 0) return RETRIEVAL_LADDER[floor];
  if (correct === true) return RETRIEVAL_LADDER[Math.min(RETRIEVAL_LADDER.length - 1, index + 1)];
  return RETRIEVAL_LADDER[Math.max(index, floor)];
}

// One delayed re-retrieval per sprint word, and only when the first pass was not
// already a produced answer: a correct spelling needs no reminder, while a word
// that was missed or merely recognised has not been recalled after a gap yet.
export function needsConsolidationTurn({ correct, demand, practice = false, consolidation = false } = {}) {
  if (practice || consolidation) return false;
  if (correct !== true) return true;
  return demand !== MODES.SPELLING;
}

export function consolidationTurnNote(actualGap = SPRINT_CONSOLIDATION_GAP) {
  const gap = Number.isFinite(actualGap) ? Math.max(0, Math.floor(actualGap)) : SPRINT_CONSOLIDATION_GAP;
  if (gap === 0) {
    return 'Lượt củng cố cuối phiên: kiểm tra lại từ này ngay ở mức khó hơn vì không còn thẻ nào khác phía sau. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.';
  }
  if (gap < SPRINT_CONSOLIDATION_GAP) {
    return `Lượt củng cố cuối phiên: nhắc lại từ này sau ${gap} thẻ còn lại ở mức khó hơn. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.`;
  }
  return 'Lượt củng cố: nhắc lại từ này sau vài thẻ khác ở mức khó hơn. Lượt này không đổi lịch ôn hay độ chính xác lần đầu.';
}

export function consolidationResultNote(correct, actualGap = SPRINT_CONSOLIDATION_GAP) {
  if (!correct) {
    return 'Củng cố chưa đạt: lịch ôn vẫn theo lần trả lời đầu tiên; từ sẽ gặp lại khi đến hạn.';
  }
  const gap = Number.isFinite(actualGap) ? Math.max(0, Math.floor(actualGap)) : SPRINT_CONSOLIDATION_GAP;
  if (gap === 0) {
    return 'Củng cố đạt: bạn đã nhớ lại từ này ở lượt kiểm tra cuối phiên. Lịch ôn và độ chính xác lần đầu được giữ nguyên.';
  }
  if (gap < SPRINT_CONSOLIDATION_GAP) {
    return `Củng cố đạt: bạn đã nhớ lại từ này sau ${gap} thẻ còn lại cuối phiên. Lịch ôn và độ chính xác lần đầu được giữ nguyên.`;
  }
  return 'Củng cố đạt: bạn đã nhớ lại từ này sau vài thẻ khác. Lịch ôn và độ chính xác lần đầu được giữ nguyên.';
}

// Insert the re-retrieval behind `gap` other cards whenever the remaining unseen
// queue makes `gap` achievable, and at `nonPracticeEnd` near the end of the
// session so final unseen cards run ahead of trailing consolidations and inherit
// those consolidations as real spacing. Never drops a consolidation turn, even
// when 0, 1, or 2 cards remain, and always keeps corrective retries last.
export function queueConsolidation(session, item, demand, gap = SPRINT_CONSOLIDATION_GAP, firstPassTurn = null) {
  if (!Array.isArray(session) || !session.includes(item)) return false;
  if (item.practice || item.consolidation || item.consolidationQueued) return false;
  item.consolidationQueued = true;
  let nonPracticeEnd = session.length;
  while (nonPracticeEnd > 1 && session[nonPracticeEnd - 1]?.practice) nonPracticeEnd -= 1;
  let unseenRemaining = 0;
  for (let i = 1; i < nonPracticeEnd; i += 1) {
    if (!session[i]?.practice && !session[i]?.consolidation) unseenRemaining += 1;
  }
  const index = unseenRemaining > gap
    ? Math.min(gap + 1, nonPracticeEnd)
    : nonPracticeEnd;
  session.splice(index, 0, {
    vocab: item.vocab,
    progress: item.progress,
    consolidation: true,
    demand,
    firstPassTurn: Number.isInteger(firstPassTurn) ? firstPassTurn : null,
    scheduledAfter: Math.max(0, index - 1)
  });
  return true;
}

// Rotates a skipped non-consolidation card to the back of `session` while
// keeping any queued consolidation behind enough non-skipped cards to preserve
// its remaining required gap whenever enough other cards exist, without ever
// leaving `skipped` at index 0 when another card is available.
export function skipSessionCard(session, completedTurns = 0, gap = SPRINT_CONSOLIDATION_GAP) {
  const current = session?.[0];
  if (!current || current.consolidation) return false;
  if (session.length <= 1) return true;
  const skipped = session.shift();
  session.push(skipped);
  const consolidations = [];
  const rest = [];
  for (let i = 0; i < session.length; i += 1) {
    if (session[i]?.consolidation) consolidations.push(session[i]);
    else rest.push(session[i]);
  }
  if (!consolidations.length) return true;
  session.length = 0;
  session.push(...rest);
  for (const c of consolidations) {
    const elapsed = Number.isInteger(c.firstPassTurn)
      ? Math.max(0, completedTurns - c.firstPassTurn - 1)
      : Math.max(0, gap - (Number.isFinite(c.scheduledAfter) ? c.scheduledAfter : gap));
    const needed = Math.max(0, gap - elapsed);
    // Two-part rule (mirrored by the replay oracle in static-app.test.js):
    // `needed` decays with EVERY graded turn (elapsed uses sessionStats
    // .completedTurns — a graded practice retry of another word is real
    // retrieval evidence for the session, while a skipped card never grades
    // and never closes the gap), and the INSERTION POINT below counts only
    // REAL intervening first-pass retrievals so the consolidation is placed
    // behind at least `needed` real cards. An unsatisfied consolidation must
    // never jump ahead of a real first-pass card that is still queued — the
    // old absolute-position clamp put it at the front when skips dominated
    // the queue, collapsing the gap to 0.
    let realSeen = 0;
    let target = session.length;
    for (let i = 0; i < session.length; i += 1) {
      if (session[i]?.practice || session[i]?.consolidation) continue;
      realSeen += 1;
      if (realSeen >= needed) { target = i + 1; break; }
    }
    session.splice(target, 0, c);
  }
  return true;
}

// Worst case for a sprint: one first pass, one consolidation and one corrective
// retry per queued word. Tests assert the bound so no path can grow it silently.
export function sprintTurnBudget(size) {
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  return limit * 3;
}

export function queuePractice(session, item) {
  if (!Array.isArray(session) || !session.includes(item)) return false;
  if (item.practice || item.consolidation || item.practiceQueued) return false;
  item.practiceQueued = true;
  session.push({ vocab: item.vocab, progress: item.progress, practice: true });
  return true;
}

// A never-studied card is introduced before it is graded. Without that step the
// first graded answer is a guess between four options, and a lucky guess would
// be recorded as a successful retrieval and move the review schedule forward.
export function needsFirstLook(item) {
  return Boolean(item && item.progress && !item.practice && !item.consolidation && !item.taught
    && item.progress.state === STATES.NEW);
}

// A matching board grades several words in one turn, so its introduction rule
// is per pair: every still-new pair is introduced before the board is played,
// exactly as a single new card is introduced before its question. Pairs that
// already carry graded history need no introduction.
export function matchFirstLookPairs(turn) {
  if (!turn?.match || !Array.isArray(turn.pairs)) return [];
  return turn.pairs.filter(pair => pair?.progress?.state === STATES.NEW && !pair.taught);
}

// One first-look contract for every turn shape: single cards delegate to
// needsFirstLook, matching boards to their still-new pairs.
export function turnNeedsFirstLook(item) {
  if (item?.match) return matchFirstLookPairs(item).length > 0;
  return needsFirstLook(item);
}

// Only an unrevealed card whose answer is still hidden may be graded by picking
// an option or typing; a revealed card can only be graded by explicit
// self-assessment, so the reported result never comes from the shown answer.
export function canGradeBySelection({ answered = false, revealed = false, hasQuestion = false } = {}) {
  return Boolean(hasQuestion && !answered && !revealed);
}

// A spelling submission must contain typed text. A blank or whitespace-only
// submission is not an attempt: grading it wrong would inflate the error counters
// and queue corrective practice for a question the learner never answered.
export function hasSubmissionAnswer(question, answer) {
  if (!question) return false;
  if (question.mode === MODES.SPELLING || question.mode === MODES.FILL_VI) {
    return Boolean(String(answer ?? '').trim());
  }
  return typeof answer === 'string' && answer.length > 0;
}

/* =====================================================================
 * Study priority, exercise planning, typed grading, session timer and
 * progress feedback (beta5).
 *
 * Everything in this block is a pure function or a namespaced storage
 * helper: the scheduling algorithm in updateProgress() is not touched,
 * and no function here writes progress, ease, interval or nextReview.
 * ===================================================================== */

export const STUDY_GROUPS = Object.freeze({
  DUE: 'due',
  WEAK: 'weak',
  NEW: 'new',
  REVIEW: 'review'
});

// The four approved groups, in the order they are shown and interleaved.
export const STUDY_GROUP_ORDER = Object.freeze([
  STUDY_GROUPS.DUE, STUDY_GROUPS.WEAK, STUDY_GROUPS.NEW, STUDY_GROUPS.REVIEW
]);

export const STUDY_GROUP_LABELS = Object.freeze({
  [STUDY_GROUPS.DUE]: 'Đến hạn cần ôn',
  [STUDY_GROUPS.WEAK]: 'Từ yếu hoặc thường sai',
  [STUDY_GROUPS.NEW]: 'Từ mới',
  [STUDY_GROUPS.REVIEW]: 'Từ cần ôn tập'
});

export const STUDY_GROUP_HINTS = Object.freeze({
  [STUDY_GROUPS.DUE]: 'Từ đã tới lịch ôn theo thuật toán hiện có.',
  [STUDY_GROUPS.WEAK]: 'Từ đang ở trạng thái yếu hoặc có nhiều lần sai.',
  [STUDY_GROUPS.NEW]: 'Từ chưa từng được chấm lần nào.',
  [STUDY_GROUPS.REVIEW]: 'Từ đã qua giai đoạn học và đang ở nhịp ôn tập.'
});

// How much of a session the focus group may claim before the other enabled
// groups are interleaved. A documented heuristic, not a scheduler rule: the
// focus only changes which eligible candidates are drawn, never their review
// schedule.
export const PRIORITY_FOCUS_SHARE = 0.6;

export const EXERCISE_TYPES = Object.freeze({
  MC_EN_VI: 'mc_en_vi',
  MC_VI_EN: 'mc_vi_en',
  MC4: 'mc4',
  FILL_VI: 'fill_vi',
  FILL_EN: 'fill_en',
  CLOZE: 'cloze',
  MATCH: 'match',
  FLASHCARD: 'flashcard'
});

export const EXERCISE_ORDER = Object.freeze([
  EXERCISE_TYPES.MC_EN_VI,
  EXERCISE_TYPES.MC_VI_EN,
  EXERCISE_TYPES.MC4,
  EXERCISE_TYPES.FILL_VI,
  EXERCISE_TYPES.FILL_EN,
  EXERCISE_TYPES.CLOZE,
  EXERCISE_TYPES.MATCH,
  EXERCISE_TYPES.FLASHCARD
]);

export const EXERCISE_LABELS = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: 'Trắc nghiệm Anh → Việt',
  [EXERCISE_TYPES.MC_VI_EN]: 'Trắc nghiệm Việt → Anh',
  [EXERCISE_TYPES.MC4]: 'Trắc nghiệm 4 phương án',
  [EXERCISE_TYPES.FILL_VI]: 'Gõ nghĩa tiếng Việt',
  [EXERCISE_TYPES.FILL_EN]: 'Gõ từ tiếng Anh',
  [EXERCISE_TYPES.CLOZE]: 'Điền từ vào câu',
  [EXERCISE_TYPES.MATCH]: 'Nối cặp',
  [EXERCISE_TYPES.FLASHCARD]: 'Flashcard tự đánh giá'
});

export const EXERCISE_SHORT_LABELS = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: 'Anh → Việt',
  [EXERCISE_TYPES.MC_VI_EN]: 'Việt → Anh',
  [EXERCISE_TYPES.MC4]: 'Trắc nghiệm 4 phương án',
  [EXERCISE_TYPES.FILL_VI]: 'Gõ nghĩa',
  [EXERCISE_TYPES.FILL_EN]: 'Gõ từ',
  [EXERCISE_TYPES.CLOZE]: 'Điền câu',
  [EXERCISE_TYPES.MATCH]: 'Nối cặp',
  [EXERCISE_TYPES.FLASHCARD]: 'Flashcard'
});

// Matching needs a full board of distinct pairs; the other exercises work per card.
export const MATCH_PAIRS_PER_BOARD = 4;

// A multiple-choice question offers exactly this many options. The explicit
// four-option exercise (`mc4`) refuses to build a question with fewer.
export const OPTION_COUNT = 4;

// Matching is off by default because it consumes four words per board and is
// only useful with a larger pool; cloze is off by default because the current
// dataset carries a usable example sentence for one word (rc7 audit). The explicit
// four-option exercise is off by default because the two directional
// multiple-choice types already cover recognition in a fresh profile; turning
// it on adds strictly-four-option recognition turns to the mix. All three are
// selectable, and all report their real availability before a session starts.
export const DEFAULT_EXERCISES = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: true,
  [EXERCISE_TYPES.MC_VI_EN]: true,
  [EXERCISE_TYPES.MC4]: false,
  [EXERCISE_TYPES.FILL_VI]: true,
  [EXERCISE_TYPES.FILL_EN]: true,
  [EXERCISE_TYPES.CLOZE]: false,
  [EXERCISE_TYPES.MATCH]: false,
  [EXERCISE_TYPES.FLASHCARD]: true
});

// What a study session may draw from. `words-phrases` is the default because it
// is the behaviour the app shipped with: the phrase bank is a study surface. It
// is a study-pool switch, never a data switch — no phrase row is removed, and
// switching back restores every phrase with its own progress untouched.
export const STUDY_SCOPES = Object.freeze(['words-phrases', 'words']);

export function defaultStudyConfig() {
  return {
    groups: { due: true, weak: true, new: true, review: true },
    focus: STUDY_GROUPS.DUE,
    exercises: { ...DEFAULT_EXERCISES },
    size: 20,
    scope: 'words-phrases',
    timed: false,
    timerMinutes: 0
  };
}

export const DEFAULT_STUDY_CONFIG = Object.freeze(defaultStudyConfig());

export const SESSION_SIZES = Object.freeze([10, 20, 30, 50]);

// Storage keys for the new, separately namespaced state. Progress, favourites,
// history and streak keep their existing v1 keys and shapes; none of the keys
// below is required for the app to boot.
export const STUDY_STORAGE_KEYS = Object.freeze({
  study: 'chuyen-anh.study.v1',
  flagged: 'chuyen-anh.flagged.v1',
  theme: 'chuyen-anh.theme.v1',
  badges: 'chuyen-anh.badges.v1',
  // The CEFR study filter is its own store: a damaged or older profile can
  // neither lose progress nor prevent a session, and the learner's level choice
  // survives reloads, mode changes and configuration resets.
  cefr: 'chuyen-anh.cefr.v1'
});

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
const entrySensesCache = new WeakMap();
const senseViewCache = new WeakMap();

export function entrySenses(entry) {
  if (entry && typeof entry === 'object') {
    const cached = entrySensesCache.get(entry);
    if (cached) return cached;
  }
  const senses = Array.isArray(entry?.senses) ? entry.senses.filter(sense => sense && typeof sense === 'object') : [];
  const built = senses.length
    ? senses.map((sense, index) => {
        const raw = String(sense.cefr ?? '').toUpperCase();
        return {
          senseId: typeof sense.senseId === 'string' && sense.senseId ? sense.senseId : `${entry?.id ?? '?'}-s${index + 1}`,
          label: typeof sense.label === 'string' ? sense.label : '',
          meaning: typeof sense.meaning === 'string' && sense.meaning ? sense.meaning : String(entry?.meaning ?? ''),
          pos: typeof sense.pos === 'string' && sense.pos ? sense.pos : String(entry?.pos ?? ''),
          cefr: CEFR_LEVELS.includes(raw) ? raw : CEFR_UNCLASSIFIED,
          evidence: typeof sense.evidence === 'string' ? sense.evidence : 'legacy_fallback',
          confidence: typeof sense.confidence === 'string' ? sense.confidence : ''
        };
      })
    : [{
        senseId: `${entry?.id ?? '?'}-s1`,
        label: '',
        meaning: String(entry?.meaning ?? ''),
        pos: String(entry?.pos ?? ''),
        cefr: entryCefrLevel(entry),
        evidence: 'legacy_fallback',
        confidence: ''
      }];
  if (entry && typeof entry === 'object') entrySensesCache.set(entry, built);
  return built;
}

export function senseMatchesCefr(sense, selection) {
  const normalized = sanitizeCefrSelection(selection);
  const level = sense && CEFR_LEVELS.includes(sense.cefr) ? sense.cefr : CEFR_UNCLASSIFIED;
  if (level === CEFR_UNCLASSIFIED) return normalized.unclassified === true;
  return normalized.levels.includes(level);
}

// The senses of an entry that fall inside the current selection. This is the
// single authoritative narrowing used by sessions, options, badges and counts.
export function sensesMatchingCefr(entry, selection) {
  return entrySenses(entry).filter(sense => senseMatchesCefr(sense, selection));
}

// v1.0.0: an entry is in scope when at least one of its senses is in scope.
// For legacy single-sense rows this is exactly the old headword-tag rule, so
// old data and old behaviour are preserved bit-for-bit.
export function entryMatchesCefr(entry, selection) {
  return sensesMatchingCefr(entry, selection).length > 0;
}

// The learning view of an entry: only the senses inside the current selection,
// each keeping its own CEFR level and atomic POS. The combined gloss (and POS
// when narrowed) is rebuilt from those senses, so a level the learner switched
// off can never leak into a prompt, an option, a distractor or an answer.
// Memoised per (entry, selectionKey) so WeakMap caches in distractors() hit.
export function senseViewEntry(entry, selection) {
  const normalized = sanitizeCefrSelection(selection);
  const cacheKey = `${normalized.levels.join(',')}|${normalized.unclassified ? 1 : 0}`;
  let bySelection = entry && typeof entry === 'object' ? senseViewCache.get(entry) : null;
  if (bySelection && bySelection.has(cacheKey)) return bySelection.get(cacheKey);
  const all = entrySenses(entry);
  const senses = all.filter(sense => senseMatchesCefr(sense, normalized));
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

// Filtering is a pure view over the deck: it never edits an entry, never
// touches `progress`, and never changes a learning state.
export function filterVocabularyByCefr(vocabulary, selection) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  // PERF: normalise the selection once for the whole pass. The result is the same
  // as normalising per sense because sanitizeCefrSelection is idempotent (tested),
  // and per-sense normalisation was the largest JS cost in the cold-start profile.
  const normalized = sanitizeCefrSelection(selection);
  return entries.filter(entry => entryMatchesCefr(entry, normalized));
}

// The sense-filtered view every learning consumer draws from: an in-scope
// entry plus only its in-scope senses and their glosses.
export function filterVocabularySensesByCefr(vocabulary, selection) {
  return filterVocabularyByCefr(vocabulary, selection).map(entry => senseViewEntry(entry, selection));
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
  for (const entry of Array.isArray(vocabulary) ? vocabulary : []) {
    for (const level of new Set(entrySenses(entry).map(sense => sense.cefr))) {
      counts[level] = (counts[level] || 0) + 1;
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
const CEFR_EVIDENCE_LABELS = {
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

export const THEMES = Object.freeze(['system', 'light', 'dark']);

export function sanitizeStudyConfig(value) {
  const base = defaultStudyConfig();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const groups = {};
  for (const group of STUDY_GROUP_ORDER) {
    groups[group] = value.groups && typeof value.groups === 'object' && !Array.isArray(value.groups)
      ? value.groups[group] !== false
      : base.groups[group];
  }
  // A configuration with every group switched off cannot build a session; it is
  // restored to the default rather than silently kept as an empty filter.
  const enabledGroups = STUDY_GROUP_ORDER.filter(group => groups[group]);
  const normalizedGroups = enabledGroups.length ? groups : base.groups;
  const focus = STUDY_GROUP_ORDER.includes(value.focus) ? value.focus : base.focus;
  const exercises = {};
  for (const type of EXERCISE_ORDER) {
    exercises[type] = value.exercises && typeof value.exercises === 'object' && !Array.isArray(value.exercises)
      ? value.exercises[type] === true
      : base.exercises[type];
  }
  if (!EXERCISE_ORDER.some(type => exercises[type])) Object.assign(exercises, base.exercises);
  const sizeValue = Number(value.size);
  const size = SESSION_SIZES.includes(sizeValue) ? sizeValue : base.size;
  const minutesValue = Number(value.timerMinutes);
  const timerMinutes = Number.isFinite(minutesValue)
    ? Math.min(60, Math.max(0, Math.floor(minutesValue))) : base.timerMinutes;
  // An unreadable or older value falls back to the default scope, so an
  // existing profile keeps the combined study it already had.
  const scope = STUDY_SCOPES.includes(value.scope) ? value.scope : base.scope;
  return {
    groups: normalizedGroups,
    focus,
    exercises,
    size,
    scope,
    timed: value.timed === true,
    timerMinutes
  };
}

export function loadStudyConfig(storage = memorySafeStorage()) {
  return sanitizeStudyConfig(readJson(storage, STUDY_STORAGE_KEYS.study, null));
}

export function saveStudyConfig(config, storage = memorySafeStorage()) {
  return writeJson(storage, STUDY_STORAGE_KEYS.study, sanitizeStudyConfig(config));
}

export function loadFlagged(storage = memorySafeStorage()) {
  const value = readJson(storage, STUDY_STORAGE_KEYS.flagged, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveFlagged(flagged, storage = memorySafeStorage()) {
  const values = flagged && typeof flagged[Symbol.iterator] === 'function' ? [...flagged] : [];
  return writeJson(storage, STUDY_STORAGE_KEYS.flagged, values.filter(id => typeof id === 'string'));
}

export function loadTheme(storage = memorySafeStorage(), prefs = null) {
  try {
    const stored = storage?.getItem(STUDY_STORAGE_KEYS.theme);
    if (THEMES.includes(stored)) return stored;
  } catch { /* a blocked storage keeps the documented default */ }
  // A v1 profile only knew a dark-mode boolean: honour it as an explicit choice
  // instead of overriding it with the system preference.
  return prefs?.darkMode === true ? 'dark' : 'system';
}

export function saveTheme(theme, storage = memorySafeStorage()) {
  if (!THEMES.includes(theme) || !storage) return false;
  try {
    storage.setItem(STUDY_STORAGE_KEYS.theme, theme);
    return true;
  } catch {
    return false;
  }
}

export function resolveTheme(theme, prefersDark = false) {
  if (theme === 'light' || theme === 'dark') return theme;
  return prefersDark ? 'dark' : 'light';
}

export function loadSeenBadges(storage = memorySafeStorage()) {
  const value = readJson(storage, STUDY_STORAGE_KEYS.badges, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveSeenBadges(seen, storage = memorySafeStorage()) {
  const values = seen && typeof seen[Symbol.iterator] === 'function' ? [...seen] : [];
  return writeJson(storage, STUDY_STORAGE_KEYS.badges, values.filter(id => typeof id === 'string'));
}

/* ---------------------------------------------------------------------------
 * Presentation preferences: how a meaning is shown, and which interface skin
 * is drawn. Both are display-only: neither is read by the scheduler, the
 * grading rules, the state transitions or the statistics, and neither is part
 * of the v1 progress/prefs backup contract (they travel with the theme).
 * ------------------------------------------------------------------------- */
export const PRESENTATION_STORAGE_KEY = 'chuyen-anh.presentation.v1';

export const MEANING_MODES = Object.freeze({ SHOW: 'show', HIDE: 'hide' });
export const INTERFACE_MODES = Object.freeze({ CLASSIC: 'classic', MODERN: 'modern' });

// Classic is the default on purpose: an existing profile must not have its
// interface (or the meaning it expects to see) changed under it by an upgrade.
// Modern is one click away, in the top bar and in Settings. `meanings: 'hide'`
// means "hide the answer before retrieval": the first-look stage is skipped and
// passive lists print no gloss, while every clue a question needs stays visible.
export const DEFAULT_PRESENTATION = Object.freeze({
  meanings: MEANING_MODES.SHOW,
  interface: INTERFACE_MODES.CLASSIC
});

export function sanitizePresentation(value) {
  const base = { ...DEFAULT_PRESENTATION };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  const meanings = Object.values(MEANING_MODES).includes(value.meanings) ? value.meanings : base.meanings;
  const skin = Object.values(INTERFACE_MODES).includes(value.interface) ? value.interface : base.interface;
  return { meanings, interface: skin };
}

export function loadPresentation(storage = memorySafeStorage()) {
  return sanitizePresentation(readJson(storage, PRESENTATION_STORAGE_KEY, null));
}

export function savePresentation(presentation, storage = memorySafeStorage()) {
  return writeJson(storage, PRESENTATION_STORAGE_KEY, sanitizePresentation(presentation));
}

/* ------------------- device-local settings export (v1) -------------------- */
// The progress backup deliberately does not carry the CEFR filter, the theme or
// the interface language: they describe *this device*, not the learner's study
// record, and folding them into a 674-byte study bundle would change the v1
// contract for everyone who ever wrote one. They still deserve a way to travel,
// so they get their own small, explicitly versioned file.
//
// Import semantics: **replace**, all-or-nothing. A device-settings file is a
// description of one device's interface, not a mergeable log - there is no
// meaningful union of "dark" and "light", and merging a CEFR list with another
// device's list would invent a filter neither device ever had. Replacement is
// also what makes the operation explainable in one sentence to the learner, and
// it is safe because every applied value was validated first and the previous
// values are restored if the write fails.
export const DEVICE_SETTINGS_FORMAT = 'chuyen-anh-device-settings';
export const DEVICE_SETTINGS_VERSION = 1;
// This file holds four small preferences, so anything approaching a megabyte is
// not one of ours. Refusing before reading matters: `file.text()` would load the
// whole selection into memory first and could hang the tab, which is why the size
// is checked on the File, not on the parsed result.
export const DEVICE_SETTINGS_MAX_BYTES = 64 * 1024;
// A progress backup is one JSON object (progress, prefs, favourites, session
// history, streak). 4 MiB is the same bound the exam-history importer uses and
// is far above any real backup; the point is that an oversized or malformed
// file is rejected by `file.size` BEFORE `file.text()` can allocate it on the
// main thread. The validator enforces the same bound for non-UI callers.
export const PROGRESS_BACKUP_MAX_BYTES = 4 * 1024 * 1024;

// The exact set this file may carry. Anything else in the object is ignored on
// read (a newer writer may add fields) and never written on export.
export function deviceSettingsSnapshot({ cefrSelection, theme, language, presentation } = {}) {
  const selection = sanitizeCefrSelection(cefrSelection);
  return {
    cefr: { levels: [...selection.levels], unclassified: selection.unclassified === true },
    theme: THEMES.includes(theme) ? theme : 'system',
    language: language === 'en' ? 'en' : 'vi',
    // `presentation` is device-local too (interface skin and whether meanings are
    // shown). It is included because leaving it out would make a restore produce a
    // device that looks like neither the old nor the new one.
    presentation: sanitizePresentation(presentation)
  };
}

export function exportDeviceSettings(input) {
  return {
    app: DEVICE_SETTINGS_FORMAT,
    version: DEVICE_SETTINGS_VERSION,
    exportedAt: new Date().toISOString(),
    settings: deviceSettingsSnapshot(input)
  };
}

// Throws with a translated message: the caller shows it verbatim, and a silent
// `{ok:false}` would leave the learner without a reason. Nothing here writes.
export function validateDeviceSettingsPayload(payload, translate = text => text) {
  // A caller holding raw text is capped the same way the UI caps the File, so the
  // limit cannot be bypassed by calling the validator directly.
  if (typeof payload === 'string' && new TextEncoder().encode(payload).length > DEVICE_SETTINGS_MAX_BYTES) {
    throw new Error(translate('Tệp cài đặt quá lớn.'));
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error(translate('Tệp cài đặt phải là một đối tượng JSON.'));
  }
  if (payload.app !== DEVICE_SETTINGS_FORMAT) {
    throw new Error(translate('Tệp này không phải bản sao cài đặt thiết bị của Chuyên Anh.'));
  }
  // An unknown version is refused rather than guessed at: a future file may mean
  // something different by the same field names, and applying it half-way is how
  // a restore silently produces a device nobody configured.
  if (payload.version !== DEVICE_SETTINGS_VERSION) {
    throw new Error(translate('Tệp cài đặt có phiên bản không được hỗ trợ.'));
  }
  const settings = payload.settings;
  if (!settings || typeof settings !== 'object' || Array.isArray(settings)) {
    throw new Error(translate('Tệp cài đặt thiếu phần cài đặt.'));
  }
  // Every field is required. This is deliberate: a file that omits `theme` is a
  // file written by something other than this exporter, and filling the gap with
  // a default would overwrite a real setting with a guess.
  for (const field of ['cefr', 'theme', 'language', 'presentation']) {
    if (!Object.hasOwn(settings, field)) throw new Error(translate('Tệp cài đặt thiếu trường bắt buộc.'));
  }
  const cefr = settings.cefr;
  if (!cefr || typeof cefr !== 'object' || Array.isArray(cefr) || !Array.isArray(cefr.levels)) {
    throw new Error(translate('Bộ lọc CEFR trong tệp không hợp lệ.'));
  }
  if (cefr.levels.some(level => typeof level !== 'string' || !CEFR_LEVELS.includes(level.toUpperCase()))) {
    throw new Error(translate('Bộ lọc CEFR trong tệp có mức không hợp lệ.'));
  }
  if (typeof cefr.unclassified !== 'boolean') {
    throw new Error(translate('Bộ lọc CEFR trong tệp thiếu trạng thái "chưa phân loại".'));
  }
  if (!THEMES.includes(settings.theme)) {
    throw new Error(translate('Giao diện trong tệp không hợp lệ.'));
  }
  if (!['vi', 'en'].includes(settings.language)) {
    throw new Error(translate('Ngôn ngữ trong tệp không hợp lệ.'));
  }
  const presentation = settings.presentation;
  if (!presentation || typeof presentation !== 'object' || Array.isArray(presentation)
    || !Object.values(MEANING_MODES).includes(presentation.meanings)
    || !Object.values(INTERFACE_MODES).includes(presentation.interface)) {
    throw new Error(translate('Kiểu hiển thị trong tệp không hợp lệ.'));
  }
  // Normalise so the caller applies exactly what was validated, not the raw object.
  return {
    cefrSelection: sanitizeCefrSelection({
      version: CEFR_SELECTION_VERSION,
      levels: [...new Set(cefr.levels.map(level => level.toUpperCase()))],
      unclassified: cefr.unclassified
    }),
    theme: settings.theme,
    language: settings.language,
    presentation: sanitizePresentation(presentation)
  };
}

// Applies validated settings atomically. Returns 'ok', 'write-failed' or
// 'rollback-failed'; the caller distinguishes a clean refusal from a store that
// may now be half written, because only the first can be retried safely.
export function applyDeviceSettings(settings, storage = memorySafeStorage()) {
  const expected = [
    STUDY_STORAGE_KEYS.cefr, STUDY_STORAGE_KEYS.theme, LANGUAGE_STORAGE_KEY, PRESENTATION_STORAGE_KEY
  ];
  const staged = createWriteStaging(storage);
  saveCefrSelection(settings.cefrSelection, staged.storage);
  saveTheme(settings.theme, staged.storage);
  saveLanguage(settings.language, staged.storage);
  savePresentation(settings.presentation, staged.storage);
  // A saver refuses an invalid value by not staging a write at all, and the
  // staging layer cannot tell "refused" from "nothing to change". Without this
  // check an invalid theme would report 'ok' after writing the other three
  // stores - a partial application dressed as a success. The UI validates first,
  // but this function is exported and its contract is all-or-nothing.
  if (!expected.every(key => staged.writes.has(key))) return 'write-failed';
  const committed = staged.commit();
  if (committed === true) return 'ok';
  return committed === 'rollback-failed' ? 'rollback-failed' : 'write-failed';
}

// True when a gloss must be withheld *before the learner has answered*. The
// stimulus of a question (the Vietnamese prompt of a recall card, the four
// glosses of a recognition card, the sentence of a cloze) is the exercise
// itself: hiding it would delete practice instead of protecting the answer, so
// callers pass `answered: true` there and the text is always printed.
export function meaningConcealed(presentation, { answered = false } = {}) {
  return sanitizePresentation(presentation).meanings === MEANING_MODES.HIDE && answered !== true;
}

// rc5: hiding meanings hides the *answer*, never the clues the exercise needs.
// The optional first-look introduction exists only to print the gloss before
// retrieval, so when glosses are hidden the stage is skipped outright: nothing
// in it is left that the learner may see, and a masked introduction would be a
// blank panel with a per-item "show meaning" button. Required stimuli stay
// visible — the Vietnamese prompt of a recall or spelling card, a cloze's own
// sentence, a Vietnamese definition inside a word-completion task.
export function meaningPreviewEnabled(presentation) {
  return sanitizePresentation(presentation).meanings === MEANING_MODES.SHOW;
}

// One decision point for "does this turn open with a preview?" so the word flow
// and the phrase flow cannot drift apart.
export function previewStageVisible(presentation, item) {
  return meaningPreviewEnabled(presentation) && turnNeedsFirstLook(item);
}

const STATE_PRIORITY = Object.freeze({ weak: 0, learning: 1, review: 2, new: 3, mastered: 4 });

// The candidate pool of each approved group, using the app's existing state
// semantics: `due` is isDue(), `weak` is STATES.WEAK, `new` is STATES.NEW and
// `review` is STATES.REVIEW. No new vocabulary state is introduced.
export function studyGroupCandidates(vocabulary, progressMap, now = Date.now()) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const all = Object.values(progressMap || {}).filter(progress => progress && byId.has(progress.id));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const due = all.filter(progress => isDue(progress, now))
    .sort((a, b) => STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state]
      || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  const weak = all.filter(progress => progress.state === STATES.WEAK)
    .sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  const fresh = all.filter(progress => progress.state === STATES.NEW)
    .sort((a, b) => a.nextReview - b.nextReview);
  const review = all.filter(progress => progress.state === STATES.REVIEW)
    .sort((a, b) => a.nextReview - b.nextReview);
  return { due: due.map(make), weak: weak.map(make), new: fresh.map(make), review: review.map(make) };
}

export function countStudyGroups(buckets) {
  const counts = {};
  const unique = new Set();
  for (const group of STUDY_GROUP_ORDER) {
    const items = Array.isArray(buckets?.[group]) ? buckets[group] : [];
    counts[group] = items.length;
    for (const item of items) unique.add(item.progress.id);
  }
  counts.unique = unique.size;
  return counts;
}

// Builds the priority session: enabled groups only, union by vocabulary id, a
// focus quota from the focus group, then a round-robin interleave of the rest.
// Selection is deterministic; the focus changes allocation, never scheduling.
export function selectPrioritySession(vocabulary, progressMap, {
  groups = null,
  focus = STUDY_GROUPS.DUE,
  size = 20,
  now = Date.now(),
  poolIds = null
} = {}) {
  const enabled = STUDY_GROUP_ORDER.filter(group => (groups ? groups[group] !== false : true));
  const buckets = studyGroupCandidates(vocabulary, progressMap, now);
  const pool = poolIds && typeof poolIds.has === 'function' ? poolIds : null;
  if (pool) {
    for (const group of STUDY_GROUP_ORDER) {
      buckets[group] = buckets[group].filter(item => pool.has(item.progress.id));
    }
  }
  // Only enabled groups may contribute candidates; a disabled group is not a
  // silent fallback and its words are not counted as eligible.
  const activeBuckets = {};
  for (const group of STUDY_GROUP_ORDER) {
    activeBuckets[group] = enabled.includes(group) ? buckets[group] : [];
  }
  const counts = countStudyGroups(activeBuckets);
  const budget = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  const focusGroup = enabled.includes(focus) ? focus : enabled[0];
  const selected = [];
  const selectedIds = new Set();
  const take = item => {
    if (!item || selectedIds.has(item.progress.id) || selected.length >= budget) return false;
    selectedIds.add(item.progress.id);
    selected.push(item);
    return true;
  };

  const focusItems = activeBuckets[focusGroup] || [];
  const focusQuota = budget > 0
    ? Math.min(focusItems.length, Math.max(1, Math.ceil(budget * PRIORITY_FOCUS_SHARE)))
    : 0;
  let focusTaken = 0;
  for (const item of focusItems) {
    if (focusTaken >= focusQuota) break;
    if (take(item)) focusTaken += 1;
  }

  const queues = new Map(enabled.map(group => [group, [...(activeBuckets[group] || [])]]));
  const order = [...enabled];
  let cursor = 0;
  let advanced = true;
  while (selected.length < budget && advanced) {
    advanced = false;
    for (let step = 0; step < order.length && selected.length < budget; step += 1) {
      const group = order[(cursor + step) % order.length];
      const queue = queues.get(group);
      let candidate = null;
      while (queue.length) {
        const next = queue.shift();
        if (!selectedIds.has(next.progress.id)) { candidate = next; break; }
      }
      if (candidate) {
        take(candidate);
        advanced = true;
      }
    }
    cursor += 1;
  }

  return {
    items: selected,
    counts,
    uniqueTotal: counts.unique,
    groups: enabled,
    focus: focusGroup,
    size: budget,
    focusQuota,
    focusTaken,
    shortfall: Math.max(0, budget - selected.length),
    requestedFocus: focus
  };
}

// Exercise availability is data-driven: cloze needs a real example sentence,
// matching needs four usable pairs, multiple choice needs a distinct distractor.
// A headword can be a typed answer only if it is made of the characters a
// keyboard can produce for an English word: letters, spaces, apostrophes and
// hyphens. Notation ("+", "(", ")", "/", digits) marks a grammar point or a
// dictionary pattern, which is taught with the retrieval modes that show
// options instead of demanding an impossible keystroke sequence.
export function isTypableHeadword(word) {
  return typeof word === 'string' && /^[A-Za-z][A-Za-z'’-]*( [A-Za-z][A-Za-z'’-]*)*$/.test(word.trim());
}

export function exerciseAvailability(type, item, vocabulary) {
  const entry = item?.vocab || item;
  if (!entry || !entry.word || !entry.meaning) return false;
  // rc7: availability also applies the answer-leakage guards the generator
  // enforces, so the planner can never plan a turn the generator would have
  // to refuse. A gloss that is only the answer (or, for typed Vietnamese,
  // one recorded sense of it) cannot be asked in the direction that would
  // print stimulus and answer as the same text, and cloze needs an example
  // that can actually be blanked without leaving the answer in view.
  if (type === EXERCISE_TYPES.MC_EN_VI) {
    return !glossEqualsWord(entry) && hasDistractor(vocabulary, entry, 'meaning');
  }
  if (type === EXERCISE_TYPES.MC_VI_EN) {
    return glossPromptUsable(entry) && hasDistractor(vocabulary, entry, 'word');
  }
  if (type === EXERCISE_TYPES.MC4) {
    return !glossEqualsWord(entry) && countDistractorCandidates(vocabulary, entry, 'meaning') >= OPTION_COUNT - 1;
  }
  if (type === EXERCISE_TYPES.FILL_VI) return Boolean(String(entry.meaning).trim()) && !glossSegmentEqualsWord(entry);
  if (type === EXERCISE_TYPES.FILL_EN) return isTypableHeadword(entry.word) && glossPromptUsable(entry);
  if (type === EXERCISE_TYPES.CLOZE) return usableClozeExample(entry) !== null;
  if (type === EXERCISE_TYPES.MATCH) return Boolean(String(entry.word).trim() && String(entry.meaning).trim()) && !glossEqualsWord(entry);
  if (type === EXERCISE_TYPES.FLASHCARD) return true;
  return false;
}

export function exercisePoolAvailability(items, vocabulary, type) {
  const list = Array.isArray(items) ? items : [];
  return list.filter(item => exerciseAvailability(type, item, vocabulary)).length;
}

function nextBalancedType(allowed, counts, lastType) {
  const candidates = allowed.filter(type => type !== lastType);
  const pool = candidates.length ? candidates : allowed;
  return pool.reduce((best, type) => (counts[type] < counts[best] ? type : best), pool[0]);
}

// Turns the selected words into a mixed exercise plan. Order of the words is
// preserved; matching boards consume four consecutive words and are spread
// evenly among the single-card turns. A word that no enabled exercise can
// support is reported instead of being silently given an unsupported type.
export function buildExercisePlan(items, {
  exercises = DEFAULT_EXERCISES,
  vocabulary = [],
  matchPairs = MATCH_PAIRS_PER_BOARD
} = {}) {
  const list = Array.isArray(items) ? [...items] : [];
  const enabled = EXERCISE_ORDER.filter(type => exercises?.[type] === true);
  const boardSize = Math.max(2, Math.floor(Number(matchPairs) || MATCH_PAIRS_PER_BOARD));
  const boards = [];
  const singles = [];
  const dropped = [];
  const queue = [...list];

  if (enabled.includes(EXERCISE_TYPES.MATCH)) {
    const maxBoards = list.length >= boardSize
      ? Math.max(1, Math.min(Math.floor(list.length / boardSize), Math.floor(list.length / (boardSize * 2))))
      : 0;
    while (queue.length >= boardSize && boards.length < maxBoards) {
      // A board is built only from pairs whose words and meanings are all
      // distinct after normalization: the dataset records one gloss for
      // several headwords, and two identical meaning tiles would make the
      // board ambiguous however the learner plays it. Words that cannot
      // join this board stay queued for single-card turns, so no eligible
      // word is lost.
      const group = [];
      const rest = [];
      const usedWords = new Set();
      const usedMeanings = new Set();
      for (const item of queue) {
        const entry = item?.vocab || item;
        const wordKey = normalize(entry?.word);
        // The board prints each gloss with its own headword masked out, so
        // distinctness is judged on the text the learner will actually see.
        const meaningKey = normalize(entry ? maskAnswerInPrompt(entry.meaning, entry.word) : '');
        if (group.length < boardSize
          && wordKey && meaningKey && !usedWords.has(wordKey) && !usedMeanings.has(meaningKey)
          && exerciseAvailability(EXERCISE_TYPES.MATCH, item, vocabulary)) {
          group.push(item);
          usedWords.add(wordKey);
          usedMeanings.add(meaningKey);
        } else {
          rest.push(item);
        }
      }
      if (group.length < boardSize) break;
      boards.push({ type: EXERCISE_TYPES.MATCH, items: group });
      queue.length = 0;
      queue.push(...rest);
    }
  }
  singles.push(...queue);

  const singleTypes = enabled.filter(type => type !== EXERCISE_TYPES.MATCH);
  const counts = {};
  for (const type of EXERCISE_ORDER) counts[type] = 0;
  let lastType = null;
  const singleTurns = [];
  for (const item of singles) {
    const allowed = singleTypes.filter(type => exerciseAvailability(type, item, vocabulary));
    if (!allowed.length) {
      dropped.push({ id: item?.progress?.id, word: item?.vocab?.word, reason: 'no-enabled-exercise' });
      continue;
    }
    const type = nextBalancedType(allowed, counts, lastType);
    counts[type] += 1;
    lastType = type;
    singleTurns.push({ type, item });
  }
  for (const board of boards) counts[EXERCISE_TYPES.MATCH] += 1;

  // Spread the boards through the single-card turns, never two boards in a row.
  const turns = [];
  const boardCount = boards.length;
  const singleCount = singleTurns.length;
  const spacing = boardCount ? Math.ceil((singleCount + 1) / (boardCount + 1)) : 0;
  let singleIndex = 0;
  let boardIndex = 0;
  while (singleIndex < singleCount || boardIndex < boardCount) {
    // The first board may open the session; every later one waits for its slot.
    // Without the `boardIndex === 0` guard both boards were placed back to back.
    if (boardIndex < boardCount && ((boardIndex === 0 && singleIndex === 0) || singleIndex >= (boardIndex + 1) * spacing)) {
      turns.push({ ...boards[boardIndex] });
      boardIndex += 1;
      continue;
    }
    if (singleIndex < singleCount) {
      turns.push(singleTurns[singleIndex]);
      singleIndex += 1;
    } else {
      turns.push({ ...boards[boardIndex] });
      boardIndex += 1;
    }
  }

  return { turns, counts, dropped, enabled };
}

/* --------------------------- matching selection --------------------------- */

// A board is playable only when every word and every meaning on it is
// distinct after the app's answer-text normalization. The planner enforces
// this while grouping; the predicate states the invariant for tests.
export function isUnambiguousMatchGroup(items) {
  const words = new Set();
  const meanings = new Set();
  for (const item of Array.isArray(items) ? items : []) {
    const entry = item?.vocab || item;
    const wordKey = normalize(entry?.word);
    const meaningKey = normalize(entry ? maskAnswerInPrompt(entry.meaning, entry.word) : '');
    if (!wordKey || !meaningKey || words.has(wordKey) || meanings.has(meaningKey)) return false;
    words.add(wordKey);
    meanings.add(meaningKey);
  }
  return true;
}

// The matching board's selection contract, as one pure transition so the
// grading rule can be tested without a browser:
// - picking a tile in a column that already has a selection only moves (or,
//   for the same tile, clears) that selection; it never produces an
//   attempt, even when the opposite column also holds a selection;
// - an attempt exists only in the transition that fills the one empty
//   column while the other column is selected. The attempt carries both
//   ids and both selections are cleared in the same transition, so a
//   repeated, double or stale event cannot grade the same pair twice;
// - a state that somehow holds both selections is incomplete input, not an
//   attempt: the next pick restarts from that single selection;
// - an already-resolved tile cannot be selected again.
export function applyMatchSelection(state, side, id) {
  const current = state && typeof state === 'object' ? state : {};
  const resolved = current.resolvedIds instanceof Set ? current.resolvedIds
    : new Set(Array.isArray(current.resolvedIds) ? current.resolvedIds : []);
  const next = {
    selectedWord: typeof current.selectedWord === 'string' ? current.selectedWord : null,
    selectedMeaning: typeof current.selectedMeaning === 'string' ? current.selectedMeaning : null,
    attempt: null
  };
  if (typeof id !== 'string' || !id || resolved.has(id)) return next;
  if (next.selectedWord !== null && next.selectedMeaning !== null) {
    next.selectedWord = null;
    next.selectedMeaning = null;
  }
  if (side === 'word') {
    if (next.selectedWord === id) { next.selectedWord = null; return next; }
    if (next.selectedWord !== null) { next.selectedWord = id; return next; }
    next.selectedWord = id;
  } else if (side === 'meaning') {
    if (next.selectedMeaning === id) { next.selectedMeaning = null; return next; }
    if (next.selectedMeaning !== null) { next.selectedMeaning = id; return next; }
    next.selectedMeaning = id;
  } else {
    return next;
  }
  if (next.selectedWord !== null && next.selectedMeaning !== null) {
    next.attempt = { wordId: next.selectedWord, meaningId: next.selectedMeaning };
    next.selectedWord = null;
    next.selectedMeaning = null;
  }
  return next;
}

/* ------------------------------ typed grading ----------------------------- */

const TYPED_TRIM_EDGES = /^[\s"'“”‘’«»().,;:!?¡¿\-–—]+|[\s"'“”‘’«»().,;:!?¡¿\-–—]+$/gu;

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

export function acceptedTypedAnswers(question) {
  if (!question) return [];
  const canonical = normalizeTyped(question.answer);
  const values = new Set([canonical].filter(Boolean));
  if (question.aliases !== undefined) {
    if (!Array.isArray(question.aliases)) return [canonical];
    for (const alias of question.aliases) {
      const normalized = normalizeTyped(alias);
      if (normalized) values.add(normalized);
    }
  }
  if (question.mode === MODES.FILL_VI) {
    for (const segment of meaningSegments(question.answer)) {
      const normalized = normalizeTyped(segment);
      if (normalized) values.add(normalized);
    }
  }
  return [...values];
}

export function typedAliases(question) {
  const canonical = normalizeTyped(question?.answer);
  return acceptedTypedAnswers(question).filter(value => value !== canonical);
}

// Returns one of: empty | correct | alias | ambiguous | incorrect.
// `ambiguous` means the answer is real evidence in the dataset but cannot be
// graded automatically, so the interface asks the learner to self-assess.
export function gradeTypedAnswer(question, answer, { vocabulary = [] } = {}) {
  const given = normalizeTyped(answer);
  const expected = String(question?.answer ?? '');
  if (!question) return { status: 'empty', correct: false, given: '', expected };
  if (!given) return { status: 'empty', correct: false, given: String(answer ?? ''), expected };
  const canonical = normalizeTyped(expected);
  if (given === canonical) return { status: 'correct', correct: true, given, expected };
  const aliases = typedAliases(question);
  if (aliases.includes(given)) return { status: 'alias', correct: true, given, expected };
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  if (question.mode === MODES.FILL_VI) {
    const ambiguous = entries.some(entry => entry && entry.id !== question.id
      && normalizeTyped(entry.word) !== given
      && normalizeTyped(entry.meaning) === given
      && normalizeTyped(entry.meaning) !== canonical);
    if (ambiguous) return { status: 'ambiguous', correct: false, given, expected, requiresSelfAssessment: true };
  }
  // Typing the English word is the spelling mode; MODES has no separate FILL_EN,
  // so an earlier version compared against undefined and this branch never ran.
  if (question.mode === MODES.SPELLING) {
    // Two entries may share one gloss; typing the other English word is a real
    // ambiguity rather than a plain mistake.
    // rc7: the displayed prompt has the answer masked out of it, so the raw
    // gloss this comparison needs comes from the target record itself when
    // the deck is available; without it, candidate glosses are masked the
    // same way before they are compared with the displayed prompt.
    const prompt = normalizeTyped(question.prompt);
    const target = entries.find(entry => entry && entry.id === question.id);
    const targetGloss = target ? normalizeTyped(target.meaning) : null;
    const ambiguous = entries.some(entry => entry && entry.id !== question.id
      && normalizeTyped(entry.word) === given
      && (targetGloss !== null
        ? normalizeTyped(entry.meaning) === targetGloss
        : normalizeTyped(maskAnswerInPrompt(entry.meaning, entry.word)) === prompt
          || normalizeTyped(entry.meaning) === prompt));
    if (ambiguous) return { status: 'ambiguous', correct: false, given, expected, requiresSelfAssessment: true };
  }
  return { status: 'incorrect', correct: false, given, expected, mismatch: describeMismatch(given, canonical) };
}

export function describeMismatch(given, expected) {
  const a = normalizeTyped(given);
  const b = normalizeTyped(expected);
  if (!b) return null;
  let index = 0;
  while (index < a.length && index < b.length && a[index] === b[index]) index += 1;
  return { matchedPrefix: index, expectedLength: b.length, givenLength: a.length };
}

export function aliasNote(question, answer) {
  const result = gradeTypedAnswer(question, answer);
  if (result.status !== 'alias') return '';
  return 'Đáp án của bạn khớp một cách diễn đạt khác đã được chấp nhận cho từ này.';
}

// README: "Chuỗi ngày vẫn chỉ tính lượt trả lời đúng ở lần đầu." The day
// streak moves only for a first-pass correct answer: a wrong first attempt,
// the queued practice/consolidation turns, re-grades and a match resolution
// after a missed claim never extend it.
export function streakCountsAnswer({ firstPass = false, correct = false } = {}) {
  return Boolean(firstPass && correct);
}

/* -------------------------------- timer ---------------------------------- */

// A timed session is bounded by an explicit minute choice, or by 20 seconds per
// queued word with a two-minute floor. The limit is fixed when the session
// starts so re-rendering a card cannot extend it.
export function sessionTimeLimit(size, { timed = false, timerMinutes = 0 } = {}) {
  if (!timed) return 0;
  const minutes = Number(timerMinutes);
  if (Number.isFinite(minutes) && minutes > 0) return Math.round(Math.min(60, Math.max(1, minutes)) * 60);
  const words = Math.max(1, Math.floor(Number(size) || 1));
  return Math.max(120, words * 20);
}

export function remainingSeconds(deadline, now = Date.now()) {
  if (!Number.isFinite(deadline)) return 0;
  return Math.max(0, Math.ceil((deadline - now) / 1000));
}

export function formatClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(total / 60);
  return `${String(minutes).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

/* --------------------------- progress feedback ---------------------------- */

export const XP_RULES = Object.freeze({
  correctFirstPass: 10,
  wrongFirstPass: 2,
  completedSession: 25,
  levelStep: 500
});

// XP is derived from the same records that already exist, so it cannot be
// awarded twice by a re-render, a retry, a reload or a restored backup: only
// updateProgress() increases correctCount/wrongCount, and only first-pass turns
// call it.
export function calculateXp({ progressMap, history } = {}) {
  let total = 0;
  for (const record of Object.values(progressMap || {})) {
    if (!record || typeof record !== 'object' || Array.isArray(record)) continue;
    const correct = Number.isFinite(record.correctCount) ? Math.max(0, Math.floor(record.correctCount)) : 0;
    const wrong = Number.isFinite(record.wrongCount) ? Math.max(0, Math.floor(record.wrongCount)) : 0;
    total += correct * XP_RULES.correctFirstPass + wrong * XP_RULES.wrongFirstPass;
  }
  const sessions = Array.isArray(history) ? history.length : 0;
  return total + sessions * XP_RULES.completedSession;
}

export function xpLevel(xp) {
  const value = Math.max(0, Math.floor(Number(xp) || 0));
  const level = Math.floor(value / XP_RULES.levelStep) + 1;
  const into = value % XP_RULES.levelStep;
  return { level, into, span: XP_RULES.levelStep, remaining: XP_RULES.levelStep - into };
}

export const BADGE_DEFINITIONS = Object.freeze([
  { id: 'first_steps', label: 'Bước đầu tiên', description: 'Chấm xong lượt trả lời đầu tiên.', test: ({ stats }) => stats.correct + stats.wrong > 0 },
  { id: 'streak_3', label: 'Ba ngày bền bỉ', description: 'Học ba ngày liên tiếp.', test: ({ streak }) => streak.current >= 3 },
  { id: 'streak_7', label: 'Một tuần không nghỉ', description: 'Học bảy ngày liên tiếp.', test: ({ streak }) => streak.current >= 7 },
  { id: 'words_100', label: 'Trăm từ', description: 'Đã học 100 từ.', test: ({ stats }) => stats.learned >= 100 },
  { id: 'mastered_50', label: 'Năm mươi từ vững', description: 'Đưa 50 từ tới trạng thái thành thạo.', test: ({ stats }) => stats.mastered >= 50 },
  { id: 'accuracy_80', label: 'Chính xác 80%', description: 'Đạt 80% chính xác sau 50 lượt chấm.', test: ({ stats }) => stats.correct + stats.wrong >= 50 && stats.accuracy >= 80 },
  { id: 'xp_1000', label: 'Mốc 1000 XP', description: 'Tích lũy 1000 XP từ các lượt học thật.', test: ({ xp }) => xp >= 1000 },
  { id: 'collector_500', label: 'Nhà sưu tập', description: 'Đã học 500 từ.', test: ({ stats }) => stats.learned >= 500 }
]);

// `seen` records what the learner has already been congratulated for, so an
// achievement whose condition is transient (accuracy, streak) stays earned and
// a badge is never announced twice.
export function evaluateBadges({ stats, streak, xp, seen = new Set() }) {
  const context = { stats, streak, xp };
  return BADGE_DEFINITIONS.map(definition => ({
    id: definition.id,
    label: definition.label,
    description: definition.description,
    earned: Boolean(definition.test(context)) || seen.has(definition.id),
    conditionMet: Boolean(definition.test(context))
  }));
}

export function unseenBadges(badges, seen = new Set()) {
  return (Array.isArray(badges) ? badges : [])
    .filter(badge => badge.earned && !seen.has(badge.id))
    .map(badge => badge.id);
}

/* ----------------------- diagnostics log (opt-in) ------------------------- */

// A diagnostic log the learner can send to the maintainer, and nothing else.
// Three rules make it defensible rather than a tracker:
//   1. Opt-in. Consent is off by default and stored with the moment it was given;
//      without consent nothing is written at all.
//   2. Local. The log lives in this browser's localStorage and the application
//      makes no network request to send it — the learner downloads the file and
//      sends it themselves. That is why there is no endpoint here to configure.
//   3. Narrow. Events carry a kind, a short machine name and at most six finite
//      counters. Free text is scrubbed of quoted fragments and e-mail addresses
//      and capped, so an answer, a search query or a word studied cannot ride
//      along inside an error message.
export const TELEMETRY_CONTRACT = 1;
export const TELEMETRY_CONSENT_KEY = 'chuyen-anh.telemetry-consent.v1';
export const TELEMETRY_LOG_KEY = 'chuyen-anh.telemetry.v1';
export const TELEMETRY_MAX_EVENTS = 200;
export const TELEMETRY_CONTACT_URL = 'https://github.com/coderunknow/Chuyen-Anh/issues';
// The only address the application ever posts to. It is the project's own
// ingestion function (api/telemetry.js in this repository, deployed on Vercel),
// which validates the report again and stores it in the project's Supabase
// database. No third-party analytics, no cookie, no client-side key.
export const TELEMETRY_ENDPOINT = 'https://chuyen-anh-telemetry.vercel.app/api/telemetry';
export const TELEMETRY_RETENTION_DAYS = 90;
export const TELEMETRY_MAX_SEND_EVENTS = 50;
export const TELEMETRY_REQUEST_TIMEOUT_MS = 12000;
export const TELEMETRY_KINDS = Object.freeze([
  'boot', 'session-start', 'session-end', 'search-open', 'backup', 'exam-practice', 'error', 'settings'
]);

const TELEMETRY_TOKEN = /^[a-z0-9][a-z0-9._-]{0,39}$/;
// Quoted fragments are where learner text arrives: a JSON.parse error quotes the
// offending snippet and a validation message quotes the field it rejected. Pairing
// quotes is not enough (nested quotes leave the inner text behind), so the note
// keeps only what precedes the first quote — the useful part is the error kind,
// not the content the learner typed.
const TELEMETRY_QUOTE = /["'`«»“”‘’]/;
const TELEMETRY_EMAIL = /[\w.+-]+@[\w-]+\.[\w.-]+/g;
// Secret-shaped strings an error message can quote verbatim (a failed fetch
// prints its own Authorization header, a request error can carry a token in a
// URL). Kept in sync with SECRET_SHAPES in api/telemetry.js, which re-scrubs
// every note server-side. Quoted fragments and e-mail addresses do not catch
// any of these, and a diagnostics note must never become the way a credential
// leaves a device.
const TELEMETRY_SECRET_SHAPES = [
  // Classic tokens plus GitHub's fine-grained personal access tokens
  // (github_pat_ + 22 + '_' + 59 characters).
  [/\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{16,}\b|\bgithub_pat_[A-Za-z0-9]{22}_[A-Za-z0-9]{59}\b/g, '…'],
  [/\bsk-(?:proj-)?[A-Za-z0-9_-]{16,}\b/g, '…'],
  // RFC 6750 b64token: 1*( ALPHA / DIGIT / "-" / "." / "_" / "~" / "+" / "/" ) *"=".
  // No minimum length: a short credential is still a credential.
  [/\bBearer\s+[A-Za-z0-9._~+/-]+=*/gi, '…'],
  // RFC 3986 user-info: everything between '://' and the LAST '@' of the
  // authority is the credential — the WHATWG URL parser treats earlier '@'
  // characters as credential DATA, so stopping at the first '@' would leave
  // the password of https://alice@team:secret@host intact. The scan still
  // stops at '/', '?', '#' and whitespace: user-info sits between the scheme
  // and the authority, so a query or fragment after the host — even one that
  // itself contains an '@' — is not a credential and must reach the log
  // intact (https://api.example.test?contact=alice@localhost keeps its host).
  [/([a-z][a-z0-9+.-]*:\/\/)[^\s/?#]*@/gi, '$1…@']
];

export function scrubTelemetryText(value, maxLength = 120) {
  let text = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ');
  // Secret patterns run before the quote split: an apostrophe inside URL
  // user-info (RFC 3986 allows it) would otherwise truncate the text before the
  // '@' is redacted, leaving the password prefix in the note.
  for (const [pattern, replacement] of TELEMETRY_SECRET_SHAPES) text = text.replace(pattern, replacement);
  text = text.split(TELEMETRY_QUOTE)[0];
  text = text.replace(TELEMETRY_EMAIL, '…').replace(/\s+/g, ' ').trim();
  const cap = Number.isFinite(Number(maxLength)) && Number(maxLength) > 0 ? Math.floor(Number(maxLength)) : 120;
  return text.length > cap ? `${text.slice(0, cap - 1)}…` : text;
}

export function sanitizeTelemetryConsent(value) {
  const source = value && typeof value === 'object' ? value : {};
  const decided = typeof source.decidedAt === 'string' && Number.isFinite(Date.parse(source.decidedAt))
    ? new Date(Date.parse(source.decidedAt)).toISOString() : null;
  // An "enabled" flag with no recorded decision is not consent.
  return { contract: TELEMETRY_CONTRACT, enabled: source.enabled === true && decided !== null, decidedAt: decided };
}

export function loadTelemetryConsent(storage = memorySafeStorage()) {
  const raw = readJson(storage, TELEMETRY_CONSENT_KEY, null);
  return sanitizeTelemetryConsent(raw);
}

export function saveTelemetryConsent(consent, storage = memorySafeStorage()) {
  const clean = sanitizeTelemetryConsent(consent);
  return writeJson(storage, TELEMETRY_CONSENT_KEY, clean);
}

export function telemetryConsentDecision(enabled, at = new Date().toISOString()) {
  return sanitizeTelemetryConsent({ enabled, decidedAt: at });
}

export function sanitizeTelemetryEvent(value) {
  if (!value || typeof value !== 'object') return null;
  const kind = String(value.kind ?? '');
  if (!TELEMETRY_KINDS.includes(kind)) return null;
  const at = typeof value.at === 'string' && Number.isFinite(Date.parse(value.at))
    ? new Date(Date.parse(value.at)).toISOString() : null;
  if (!at) return null;
  const event = { at, kind };
  if (TELEMETRY_TOKEN.test(String(value.name ?? ''))) event.name = String(value.name);
  const counters = value.counters && typeof value.counters === 'object' && !Array.isArray(value.counters)
    ? Object.entries(value.counters) : [];
  const kept = {};
  for (const [key, raw] of counters) {
    if (!TELEMETRY_TOKEN.test(key)) continue;
    const number = Number(raw);
    if (!Number.isFinite(number) || Math.abs(number) > 1e9) continue;
    kept[key] = Math.round(number * 100) / 100;
    if (Object.keys(kept).length >= 6) break;
  }
  if (Object.keys(kept).length) event.counters = kept;
  const note = scrubTelemetryText(value.note);
  if (note) event.note = note;
  return event;
}

export function appendTelemetryEvent(log, event, limit = TELEMETRY_MAX_EVENTS) {
  const clean = sanitizeTelemetryEvent(event);
  if (!clean) return Array.isArray(log) ? log.slice() : [];
  const cap = Number.isFinite(Number(limit)) && Number(limit) > 0 ? Math.floor(Number(limit)) : TELEMETRY_MAX_EVENTS;
  return [...(Array.isArray(log) ? log : []), clean].slice(-cap);
}

export function loadTelemetryLog(storage = memorySafeStorage()) {
  const parsed = readJson(storage, TELEMETRY_LOG_KEY, []);
  return Array.isArray(parsed) ? parsed.map(sanitizeTelemetryEvent).filter(Boolean).slice(-TELEMETRY_MAX_EVENTS) : [];
}

export function saveTelemetryLog(log, storage = memorySafeStorage()) {
  return writeJson(storage, TELEMETRY_LOG_KEY, Array.isArray(log) ? log.slice(-TELEMETRY_MAX_EVENTS) : []);
}

export function clearTelemetryLog(storage = memorySafeStorage()) {
  return removeStored(storage, TELEMETRY_LOG_KEY);
}

function removeStored(storage, key) {
  if (!storage) return false;
  try { storage.removeItem(key); return true; } catch { return false; }
}

// A report is the only thing the learner sends, so its shape is fixed here: the
// version, the consent decision, a coarse environment bucket and the events.
// Exact viewport width, user agent, device id, timezone and any learner content
// are deliberately absent, and the file says so.
export function buildTelemetryReport({ log = [], consent = null, appVersion = '', environment = {}, generatedAt = new Date().toISOString() } = {}) {
  const cleanConsent = sanitizeTelemetryConsent(consent);
  const events = (Array.isArray(log) ? log : []).map(sanitizeTelemetryEvent).filter(Boolean).slice(-TELEMETRY_MAX_EVENTS);
  const env = {};
  if (['vi', 'en'].includes(environment.language)) env.language = environment.language;
  if (['system', 'light', 'dark'].includes(environment.theme)) env.theme = environment.theme;
  const width = Number(environment.viewportWidth);
  if (Number.isFinite(width) && width > 0) env.viewport = width < 480 ? 'mobile' : width < 900 ? 'tablet' : 'desktop';
  if (typeof environment.reducedMotion === 'boolean') env.reducedMotion = environment.reducedMotion;
  if (['classic', 'modern'].includes(environment.interface)) env.interface = environment.interface;
  return {
    contract: TELEMETRY_CONTRACT,
    product: 'Chuyen-Anh',
    appVersion: scrubTelemetryText(appVersion, 40),
    generatedAt: typeof generatedAt === 'string' && Number.isFinite(Date.parse(generatedAt))
      ? new Date(Date.parse(generatedAt)).toISOString() : new Date().toISOString(),
    consent: { enabled: cleanConsent.enabled, decidedAt: cleanConsent.decidedAt },
    environment: env,
    eventCount: events.length,
    events,
    notCollected: [
      'answers or grades typed by the learner',
      'search queries',
      'vocabulary words studied',
      'backup file contents',
      'user agent, device identifiers, timezone or IP address',
      'exact viewport size'
    ]
  };
}

export function telemetryReportFilename(generatedAt = new Date().toISOString()) {
  const parsed = Number.isFinite(Date.parse(generatedAt)) ? new Date(Date.parse(generatedAt)) : new Date();
  return `chuyen-anh-diagnostics-${parsed.toISOString().slice(0, 10)}.json`;
}

// A report may be offered when the learner has opted in and something has been
// recorded. Transmission itself is still a separate, explicit action.
export function canSendTelemetry(consent, log) {
  return sanitizeTelemetryConsent(consent).enabled === true && Array.isArray(log) && log.length > 0;
}

// The request body is a strict subset of the downloadable report: no consent
// record, no generated timestamp, no free-text explanation. Only what the
// endpoint accepts and the database stores.
export function buildTelemetryRequest({ log = [], appVersion = '', environment = {} } = {}) {
  const report = buildTelemetryReport({ log, appVersion, environment });
  return {
    contract: TELEMETRY_CONTRACT,
    appVersion: report.appVersion,
    environment: report.environment,
    events: report.events.slice(-TELEMETRY_MAX_SEND_EVENTS)
  };
}

// One POST, with a timeout, that reports a machine reason instead of throwing:
// the caller shows a sentence and keeps the local log either way. Nothing here
// retries, so a learner cannot be turned into a retry loop.
export async function sendTelemetryReport(request, {
  fetchImpl = null,
  endpoint = TELEMETRY_ENDPOINT,
  timeoutMs = TELEMETRY_REQUEST_TIMEOUT_MS
} = {}) {
  const body = request && typeof request === 'object' ? request : null;
  const events = Array.isArray(body?.events) ? body.events : [];
  if (!body || events.length === 0) return { ok: false, status: 0, error: 'empty-report' };
  const transport = fetchImpl || (typeof fetch === 'function' ? fetch : null);
  if (typeof transport !== 'function') return { ok: false, status: 0, error: 'unsupported' };
  const limit = Number.isFinite(Number(timeoutMs)) && Number(timeoutMs) >= 1000
    ? Math.min(Number(timeoutMs), 60000)
    : TELEMETRY_REQUEST_TIMEOUT_MS;
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), limit) : null;
  try {
    const response = await transport(endpoint, {
      method: 'POST',
      mode: 'cors',
      credentials: 'omit',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller ? controller.signal : undefined
    });
    const status = Number(response?.status) || 0;
    if (status >= 200 && status < 300) return { ok: true, status, error: null };
    if (status === 429) return { ok: false, status, error: 'rate-limited' };
    if (status === 400 || status === 403 || status === 413 || status === 415) {
      return { ok: false, status, error: 'rejected' };
    }
    return { ok: false, status, error: 'unavailable' };
  } catch (error) {
    // A blocked request, a DNS failure and an aborted request are all "did not
    // arrive"; the learner gets the same sentence plus the local file fallback.
    return { ok: false, status: 0, error: error?.name === 'AbortError' ? 'timeout' : 'offline' };
  } finally {
    if (timer) clearTimeout(timer);
  }
}

// What the learner is told after a failed send, per machine reason.
export function telemetrySendMessage(result) {
  const reason = result && typeof result === 'object' ? result.error : null;
  if (result?.ok === true) return 'Đã gửi chẩn đoán. Cảm ơn bạn.';
  if (reason === 'rate-limited') return 'Máy chủ đang giới hạn tần suất. Thử lại sau 10 phút.';
  if (reason === 'rejected') return 'Máy chủ từ chối gói tin này. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'timeout') return 'Hết thời gian chờ. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'offline') return 'Không kết nối được máy chủ. Nhật ký vẫn còn trên thiết bị.';
  if (reason === 'empty-report') return 'Chưa có mục nào để gửi.';
  return 'Máy chủ tạm thời không khả dụng. Nhật ký vẫn còn trên thiết bị.';
}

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

function examplesFor(entry) {
  return Array.isArray(entry?.examples) ? entry.examples.filter(Boolean).map(example => {
    if (typeof example === 'string') return { en: example, vi: '' };
    return { en: example.en || '', vi: example.vi || '' };
  }).filter(example => example.en) : [];
}

// Part of speech is free text in the source table ('n', 'v/n', 'phrasal v', 'idiom', …),
// so two entries share one when their tokens overlap. The split ran once per
// candidate per question; the deck is immutable, so it is memoised per row.
const posTokenCache = new WeakMap();
function posTokens(entry) {
  if (!entry || typeof entry !== 'object') return [];
  let tokens = posTokenCache.get(entry);
  if (!tokens) {
    tokens = String(entry.pos ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
    posTokenCache.set(entry, tokens);
  }
  return tokens;
}

function sharesPos(a, b) {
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

function hasDistractor(vocabulary, current, field) {
  return countDistractorCandidates(vocabulary, current, field) >= OPTION_COUNT - 1;
}

// Options are keyed two ways: normalize() for visual distinctness and
// normalizeTyped() — the typed-answer contract from README (edge punctuation
// folded) — so a gloss pair like "bao gồm, gồm có." / "bao gồm, gồm có"
// (ids 838/1505) never shows up twice or as a wrong option.
function textKeys(value) {
  return [normalize(value), normalizeTyped(value)].filter(Boolean);
}

// Building one question keys the text of every candidate row, twice. Re-keying
// the same stored row for the following card was the dominant cost of a card
// (median 24 ms over the 5.852-row deck, measured), and the deck is immutable
// once loaded — nothing in the app assigns to `word` or `meaning` — so the keys
// are memoised per row and field. The candidate rules are untouched: the same
// keys, the same exclusions, the same shuffle.
const optionKeyCache = new WeakMap();
function optionKeys(entry, field) {
  let cache = optionKeyCache.get(entry);
  if (!cache) { cache = {}; optionKeyCache.set(entry, cache); }
  if (!cache[field]) cache[field] = textKeys(entry[field]);
  return cache[field];
}

const DEFAULT_USABLE = () => true;
const distractorPoolCache = new WeakMap();

function getDistractorBuckets(vocabulary, field, current) {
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

function sampleRandom(items, count) {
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
function distractors(vocabulary, current, field, { usable = DEFAULT_USABLE } = {}) {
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
function wordsIn(text) {
  const words = new Set();
  for (const raw of String(text ?? '').split(/[^A-Za-z']+/)) {
    const word = normalize(raw);
    if (!word) continue;
    words.add(word);
    if (word.length > 3 && word.endsWith('s')) words.add(word.slice(0, -1));
  }
  return words;
}

/* ------------------------- answer-leakage guards ------------------------- */

// rc7: the gloss recorded for a headword may itself quote the headword in an
// English usage pattern ("bắt nguồn từ (derive from)"). Whenever that gloss
// becomes part of a *question* — the Việt→Anh prompt, the spelling prompt, a
// recognition option or a matching tile — printing it verbatim prints the
// answer inside the question. The stored gloss is never edited; only the
// question surface is masked, token by token, so the Vietnamese stimulus
// survives ("bắt nguồn từ (_____ from)") while the English answer does not.
// Masking is token-aware: an unrelated word that merely contains the target
// as a substring ("art" inside "article") is left alone, and a Vietnamese
// token carrying diacritics is never mistaken for an English form, however
// its folded spelling looks. The answer stays in `question.answer` for
// grading and post-answer feedback; this guards the pre-answer surface a
// learner actually reads, which is the boundary a standalone client-side
// file can honestly promise.
export const ANSWER_MASK = '_____';

function promptTokenSpans(text) {
  const spans = [];
  const pattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  let match;
  while ((match = pattern.exec(String(text ?? ''))) !== null) {
    spans.push({ raw: match[0], folded: normalize(match[0]), start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

// The regular written forms of one English token, plus the irregular plural
// the recorded glosses actually use (stimulus → stimuli). Extra candidate
// forms are harmless: they can only mask a token that is really present.
function englishForms(token) {
  const base = String(token ?? '').toLowerCase();
  const forms = new Set([base]);
  if (!/^[a-z][a-z'’-]*$/.test(base)) return forms;
  forms.add(`${base}s`);
  forms.add(`${base}es`);
  forms.add(`${base}ed`);
  forms.add(`${base}ing`);
  forms.add(`${base}er`);
  forms.add(`${base}est`);
  forms.add(`${base}ly`);
  forms.add(`${base}'s`);
  forms.add(`${base}’s`);
  if (base.endsWith('e')) {
    forms.add(`${base}d`);
    forms.add(`${base.slice(0, -1)}ed`);
    forms.add(`${base.slice(0, -1)}ing`);
  }
  if (base.endsWith('y') && !/[aeiou]y$/.test(base)) {
    forms.add(`${base.slice(0, -1)}ies`);
    forms.add(`${base.slice(0, -1)}ied`);
  }
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(base)) {
    const doubled = `${base}${base.slice(-1)}`;
    forms.add(`${doubled}ed`);
    forms.add(`${doubled}ing`);
  }
  if (base.endsWith('us')) forms.add(`${base.slice(0, -2)}i`);
  if (base.endsWith('s') && base.length > 3) forms.add(base.slice(0, -1));
  return forms;
}

function isAsciiToken(raw) {
  return /^[\x00-\x7F]+$/.test(raw);
}

// A derivational relative ("photocopy" for "photocopier") shares a long stem
// with the answer without being one of its inflections. Five shared leading
// letters on tokens of at least five letters is the conservative line: short
// or vaguely similar words stay untouched ("summer" for "summary" shares
// only four).
function sharesLongStem(candidate, target) {
  if (candidate.length < 5 || target.length < 5 || candidate === target) return false;
  let shared = 0;
  while (shared < candidate.length && shared < target.length && candidate[shared] === target[shared]) shared += 1;
  return shared >= 5;
}

function promptStillUsable(text) {
  return promptTokenSpans(String(text ?? '').replace(/_+/g, ' ')).some(span => span.folded.length >= 2);
}

// Replaces each run of masked token indexes with one blank. The characters
// between tokens of a run belong to the quoted answer ("lest + S + ..."), so
// a run collapses instead of leaving the pattern's scaffolding behind.
function applySpanMask(source, spans, indexes) {
  if (!indexes.size) return source;
  const ordered = [...indexes].sort((a, b) => a - b);
  let out = '';
  let cursor = 0;
  let runStart = ordered[0];
  let previous = ordered[0];
  const flush = (from, to) => {
    out += source.slice(cursor, spans[from].start) + ANSWER_MASK;
    cursor = spans[to].end;
  };
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index] === previous + 1) { previous = ordered[index]; continue; }
    flush(runStart, previous);
    runStart = ordered[index];
    previous = ordered[index];
  }
  flush(runStart, previous);
  return out + source.slice(cursor);
}

// Finds every contiguous token sequence that spells the target tokens (each
// in any of its written forms) and returns the token indexes to mask.
function answerSequenceIndexes(spans, formSets, { asciiOnly = false } = {}) {
  const masked = new Set();
  const matches = (span, targetIndex) => (!asciiOnly || isAsciiToken(span.raw)) && formSets[targetIndex].has(span.folded);
  for (let start = 0; start + formSets.length <= spans.length; start += 1) {
    let ok = true;
    for (let offset = 0; offset < formSets.length; offset += 1) {
      if (!matches(spans[start + offset], offset)) { ok = false; break; }
    }
    if (ok) for (let offset = 0; offset < formSets.length; offset += 1) masked.add(start + offset);
  }
  return masked;
}

export function maskAnswerInPrompt(text, answerWord) {
  const source = String(text ?? '');
  const targets = promptTokenSpans(answerWord).map(span => span.folded).filter(Boolean);
  if (!source || !targets.length) return source;
  const formSets = targets.map(englishForms);
  const spans = promptTokenSpans(source);
  const masked = answerSequenceIndexes(spans, formSets, { asciiOnly: true });
  // A lone distinctive constituent of a multi-token answer ("bacon" inside
  // the gloss of "streaky bacon") leaks the same way; four letters or more,
  // so a phrase's function words ("in", "the", "of") are never masked alone.
  if (targets.length > 1) {
    spans.forEach((span, index) => {
      if (!isAsciiToken(span.raw)) return;
      if (targets.some((target, targetIndex) => target.length >= 4 && formSets[targetIndex].has(span.folded))) masked.add(index);
    });
  }
  let result = applySpanMask(source, spans, masked);
  // Stem-sharing relatives are masked only when a real stimulus remains: a
  // recorded Vietnamese loanword that *is* the whole gloss ("enzym" for
  // "enzyme") is the stimulus itself, not an English answer printed early.
  const family = new Set(masked);
  spans.forEach((span, index) => {
    if (isAsciiToken(span.raw) && targets.some(target => sharesLongStem(span.folded, target))) family.add(index);
  });
  if (family.size > masked.size) {
    const candidate = applySpanMask(source, spans, family);
    if (promptStillUsable(candidate)) result = candidate;
  }
  return result;
}

// The gloss as a question may print it: verbatim, except the answer itself.
// Memoised per row like the option keys: availability is asked for every
// word in a pool on each settings render, the deck is immutable once
// loaded, and re-masking the same gloss there was measurable (~100 ms over
// a full-deck sweep) while generation itself stayed at its old median.
const glossPromptCache = new WeakMap();
function glossPromptRecord(entry) {
  if (!entry || typeof entry !== 'object') {
    const text = maskAnswerInPrompt(entry?.meaning, entry?.word);
    return { text, usable: promptStillUsable(text) };
  }
  let record = glossPromptCache.get(entry);
  if (!record) {
    const text = maskAnswerInPrompt(entry.meaning, entry.word);
    record = { text, usable: promptStillUsable(text) };
    glossPromptCache.set(entry, record);
  }
  return record;
}

export function glossPrompt(entry) {
  return glossPromptRecord(entry).text;
}

export function glossPromptUsable(entry) {
  return glossPromptRecord(entry).usable;
}

// Recorded loanwords whose Vietnamese gloss is the headword itself ("proton"
// → "proton") make stimulus and answer the same text in both directions.
export function glossEqualsWord(entry) {
  const word = normalizeTyped(entry?.word);
  return Boolean(word) && word === normalizeTyped(entry?.meaning);
}

// One recorded sense may equal the headword even when the whole gloss does
// not; a typed-Vietnamese question accepts each sense, so that still lets
// the learner copy the prompt as the answer.
export function glossSegmentEqualsWord(entry) {
  const word = normalizeTyped(entry?.word);
  if (!word) return false;
  return meaningSegments(entry?.meaning).some(segment => normalizeTyped(segment) === word);
}

// A sentence can carry a cloze only when the answer is really in it (in any
// written form) and nothing answer-shaped survives the blank: a second
// occurrence, another inflection or a long-stem relative left in view would
// hand the learner the stem the blank was meant to test. Substring look-
// alikes are safe, because every comparison is between whole tokens.
function clozeBlankPrompt(sentence, entry) {
  const source = String(sentence ?? '');
  const targets = promptTokenSpans(entry?.word).map(span => span.folded).filter(Boolean);
  if (!source || !targets.length) return null;
  const formSets = targets.map(englishForms);
  const spans = promptTokenSpans(source);
  const masked = answerSequenceIndexes(spans, formSets);
  if (!masked.size) return null;
  for (let index = 0; index < spans.length; index += 1) {
    if (masked.has(index)) continue;
    const leaked = targets.some((target, targetIndex) => target.length >= 3
      && (formSets[targetIndex].has(spans[index].folded) || sharesLongStem(spans[index].folded, target)));
    if (leaked) return null;
  }
  return applySpanMask(source, spans, masked);
}

// The first recorded example that can honestly carry a cloze for this entry,
// with its blanked prompt; later examples are tried when an earlier one
// cannot be blanked without leaving the answer in view.
const clozeExampleCache = new WeakMap();
export function usableClozeExample(entry) {
  if (entry && typeof entry === 'object' && clozeExampleCache.has(entry)) return clozeExampleCache.get(entry);
  let found = null;
  for (const example of examplesFor(entry)) {
    const prompt = clozeBlankPrompt(example.en, entry);
    if (prompt) { found = { example, prompt }; break; }
  }
  if (entry && typeof entry === 'object') clozeExampleCache.set(entry, found);
  return found;
}

// The sprint hand-off strip repeats the previous card's word and gloss on the
// next card. When that text is also the current turn's answer — two recorded
// headwords can share one gloss — the strip would answer the card it sits
// on, so only the correctness mark survives.
export function handOffForDisplay(lastAnswer, currentEntries) {
  if (!lastAnswer) return null;
  const word = normalizeTyped(lastAnswer.word);
  const meaning = normalizeTyped(lastAnswer.meaning);
  const leaks = (Array.isArray(currentEntries) ? currentEntries : []).some(entry => {
    return (word && normalizeTyped(entry?.word) === word)
      || (meaning && normalizeTyped(entry?.meaning) === meaning);
  });
  return leaks ? { correct: lastAnswer.correct, word: '', meaning: '' } : lastAnswer;
}

// The exercises the interface offers, mapped onto the stored question
// modes. `match` is a board and has no single-card mode. `mc4` deliberately
// shares the recognition generation and grading path: it is the same
// question offered under an explicit strictly-four-option contract, not a
// second implementation.
export const EXERCISE_TO_MODE = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: MODES.RECOGNITION,
  [EXERCISE_TYPES.MC_VI_EN]: MODES.RECALL,
  [EXERCISE_TYPES.MC4]: MODES.RECOGNITION,
  [EXERCISE_TYPES.FILL_VI]: MODES.FILL_VI,
  [EXERCISE_TYPES.FILL_EN]: MODES.SPELLING,
  [EXERCISE_TYPES.CLOZE]: MODES.CLOZE,
  [EXERCISE_TYPES.FLASHCARD]: MODES.FLASHCARD
});

export const MODE_TO_EXERCISE = Object.freeze({
  [MODES.RECOGNITION]: EXERCISE_TYPES.MC_EN_VI,
  [MODES.RECALL]: EXERCISE_TYPES.MC_VI_EN,
  [MODES.SPELLING]: EXERCISE_TYPES.FILL_EN,
  [MODES.CLOZE]: EXERCISE_TYPES.CLOZE,
  [MODES.FILL_VI]: EXERCISE_TYPES.FILL_VI,
  [MODES.FLASHCARD]: EXERCISE_TYPES.FLASHCARD
});

// Only answers the dataset itself declares are accepted as alternatives; the
// synonym column is deliberately not used as a substitute answer.
function declaredAliases(entry) {
  const value = entry?.acceptedAnswers ?? entry?.aliases;
  return Array.isArray(value) ? value.filter(alias => typeof alias === 'string' && alias.trim()) : [];
}

export function generateQuestion(item, vocabulary, modeHint = null) {
  const entry = item.vocab || item;
  const progress = item.progress || createInitialProgress(entry.id);
  const examples = examplesFor(entry);
  const aliases = declaredAliases(entry);
  const exerciseHint = EXERCISE_ORDER.includes(modeHint) ? modeHint : null;
  // rc7 leakage guards, computed once: gloss-prompt modes display the gloss
  // with the answer masked out of it (the stored gloss and the graded answer
  // are untouched), and a gloss that is only the answer cannot be asked in
  // either direction because stimulus and answer would be the same text.
  const promptGloss = glossPrompt(entry);
  const usableGloss = promptStillUsable(promptGloss);
  const degenerateGloss = glossEqualsWord(entry);
  const cloze = usableClozeExample(entry);
  const unavailableQuestion = (forMode, reason) => ({
    id: entry.id, exercise: exerciseHint || MODE_TO_EXERCISE[forMode], mode: forMode,
    prompt: entry.word, subPrompt: entry.pos, options: [],
    answer: forMode === MODES.RECOGNITION || forMode === MODES.FILL_VI || forMode === MODES.FLASHCARD ? entry.meaning : entry.word,
    aliases, unavailable: true, unavailableReason: reason
  });
  let mode = Object.values(MODES).includes(modeHint) ? modeHint
    : exerciseHint && EXERCISE_TO_MODE[exerciseHint] ? EXERCISE_TO_MODE[exerciseHint] : null;
  if (!mode) {
    // The classic rotation is kept for the sessions that do not use the
    // mixed-exercise planner, so their verified behaviour does not change.
    const choices = cloze ? [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING, MODES.CLOZE] : [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING];
    mode = choices[(progress.correctCount + progress.wrongCount) % choices.length];
  }
  if (mode === MODES.CLOZE && !cloze) {
    // No recorded example at all keeps the documented recognition fallback.
    // An example exists but cannot be blanked without leaving the answer in
    // view: an explicitly requested cloze is refused (the caller skips it
    // ungraded, exactly like a short four-option question) instead of being
    // silently re-labelled, because a planned cloze turn must stay a cloze.
    if (examples.length && exerciseHint) return unavailableQuestion(MODES.CLOZE, 'no-usable-cloze-example');
    if (examples.length && modeHint === MODES.CLOZE) return unavailableQuestion(MODES.CLOZE, 'no-usable-cloze-example');
    mode = MODES.RECOGNITION;
  }
  // Grammar patterns and dictionary notation ("Lest + S + (should) V-bare")
  // cannot be typed by a learner, so they are never asked as a spelling card.
  // The same predicate gates the fill-en exercise, so the planner and the
  // generator cannot disagree about which words are typable.
  if (mode === MODES.SPELLING && !isTypableHeadword(entry.word)) mode = MODES.RECALL;
  if ((mode === MODES.RECALL || mode === MODES.SPELLING) && !usableGloss) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-prompt-is-the-answer');
    mode = degenerateGloss ? MODES.FLASHCARD : MODES.RECOGNITION;
  }
  if (mode === MODES.RECOGNITION && degenerateGloss) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-equals-word');
    mode = MODES.FLASHCARD;
  }
  if (mode === MODES.FILL_VI && glossSegmentEqualsWord(entry)) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-segment-equals-word');
    mode = degenerateGloss ? MODES.FLASHCARD : MODES.RECOGNITION;
  }
  // A planned turn keeps its own exercise identity (`mc4` generates through
  // the recognition path but is still an `mc4` turn for counts and labels).
  const base = { id: entry.id, exercise: exerciseHint || MODE_TO_EXERCISE[mode] };

  if (mode === MODES.RECOGNITION) {
    // Option glosses are masked with the *prompt* word: the correct gloss
    // may quote it in a usage pattern, and an option that literally contains
    // the prompt is a free pick. Grading is by option id, and the feedback
    // still prints the recorded gloss in full after answering.
    const options = shuffle([{ id: entry.id, text: maskAnswerInPrompt(entry.meaning, entry.word), correct: true }, ...distractors(vocabulary, entry, 'meaning').map(other => ({ id: other.id, text: maskAnswerInPrompt(other.meaning, entry.word), correct: false }))]);
    if (exerciseHint === EXERCISE_TYPES.MC4 && options.length !== OPTION_COUNT) {
      // A four-option question that cannot offer four distinct options is
      // not presented as one: the caller reports and skips it ungraded.
      return {
        ...base, mode, prompt: entry.word, subPrompt: entry.pos, options: [],
        answer: entry.meaning, aliases, unavailable: true,
        unavailableReason: 'insufficient-distractors', distractorCount: Math.max(0, options.length - 1)
      };
    }
    return { ...base, mode, prompt: entry.word, subPrompt: entry.pos, options, answer: entry.meaning, aliases };
  }
  if (mode === MODES.RECALL) {
    const options = shuffle([{ id: entry.id, text: entry.word, correct: true }, ...distractors(vocabulary, entry, 'word').map(other => ({ id: other.id, text: other.word, correct: false }))]);
    return { ...base, mode, prompt: promptGloss, subPrompt: `(${entry.pos}) · Việt → Anh`, options, answer: entry.word, aliases };
  }
  if (mode === MODES.SPELLING) {
    // The first-letter hint is deliberate scaffolding, but for a one-letter
    // answer it would be the whole answer, so it is withheld there.
    const spellingHint = String(entry.word).length > 1
      ? `${entry.word[0]}${'•'.repeat(Math.max(0, entry.word.length - 1))}`
      : '';
    return { ...base, mode, prompt: promptGloss, subPrompt: `${entry.pos} · gõ từ tiếng Anh`, options: null, answer: entry.word, aliases, hint: spellingHint };
  }
  if (mode === MODES.FILL_VI) {
    return { ...base, mode, prompt: entry.word, subPrompt: `${entry.pos} · gõ nghĩa tiếng Việt`, options: null, answer: entry.meaning, aliases };
  }
  if (mode === MODES.FLASHCARD) {
    return { ...base, mode, prompt: entry.word, subPrompt: entry.pos, options: null, answer: entry.meaning, aliases, selfAssess: true };
  }

  const { example, prompt: clozePrompt } = cloze;
  const sentenceWords = wordsIn(example.en);
  const options = shuffle([{ id: entry.id, text: entry.word, correct: true }, ...distractors(vocabulary, entry, 'word', {
    usable: other => !sentenceWords.has(normalize(other.word))
  }).map(other => ({ id: other.id, text: other.word, correct: false }))]);
  return { ...base, mode: MODES.CLOZE, prompt: clozePrompt, subPrompt: `${entry.pos} · chọn từ phù hợp`, options, answer: entry.word, aliases, example };
}

// One grading entry point for every mode, so the UI never re-implements the
// rules: option ids for the two multiple-choice modes and the matching board,
// normalized typed comparison for the two productive modes, self-assessment for
// flashcards and cloze-as-selection for the context mode.
export function gradeAnswer(question, answer, { vocabulary = [] } = {}) {
  if (!question) return { status: 'empty', correct: false, expected: '' };
  if (question.mode === MODES.SPELLING || question.mode === MODES.FILL_VI) {
    return gradeTypedAnswer(question, answer, { vocabulary });
  }
  if (question.mode === MODES.FLASHCARD) {
    if (answer === null || answer === undefined) return { status: 'empty', correct: false, expected: question.answer };
    return {
      status: answer === true ? 'correct' : 'incorrect',
      correct: answer === true,
      expected: question.answer,
      selfAssessed: true
    };
  }
  const option = question.options?.find(candidate => candidate.id === answer);
  return {
    status: option?.correct ? 'correct' : 'incorrect',
    correct: Boolean(option?.correct),
    expected: question.answer
  };
}

export function checkAnswer(question, answer) {
  return gradeAnswer(question, answer).correct;
}

function searchText(entry) {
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
export const ARCHIVED_TAG = 'curation:archived';

export function isArchivedEntry(entry) {
  return Array.isArray(entry?.tags) && entry.tags.includes(ARCHIVED_TAG);
}

// Whether the app may build the search index before the learner opens Tra cứu.
// The index is built on demand anyway; warming it during idle time only moves the
// cost (~60 ms on this data) off the first click. It is skipped where that trade is
// wrong: a hidden tab (nobody is waiting), a low-memory device (the index is the
// largest extra allocation the page makes) and a metered/save-data connection.
// `deviceMemory` is Chromium-only, so an absent value is treated as "unknown, go
// ahead" rather than "low".
export function shouldPrewarmSearchIndex({ visibility = 'visible', deviceMemory = undefined, saveData = false } = {}) {
  if (visibility !== 'visible') return false;
  if (saveData === true) return false;
  const memory = Number(deviceMemory);
  if (Number.isFinite(memory) && memory > 0 && memory <= 2) return false;
  return true;
}

export function createSearchIndex(vocabulary, progressMap = {}, favorites = new Set(), archivedIds = new Set()) {
  const favoriteIds = favorites && typeof favorites.has === 'function' ? favorites : new Set(Array.isArray(favorites) ? favorites : []);
  const archived = archivedIds && typeof archivedIds.has === 'function' ? archivedIds : new Set();
  return (Array.isArray(vocabulary) ? vocabulary : []).map(entry => ({
    entry,
    word: entry.word,
    wordLower: normalize(entry.word),
    searchLower: searchText(entry),
    posLower: normalize(entry.pos),
    state: progressMap?.[entry.id]?.state || STATES.NEW,
    progress: progressMap?.[entry.id],
    favorite: favoriteIds.has(entry.id),
    archived: archived.has(entry.id)
  }));
}

// Keeps the cached search index in step with a favorite toggle so a view can
// redraw its own results without rebuilding the shell and losing its query.
export function updateSearchFavorite(index, id, favorite) {
  const item = Array.isArray(index) ? index.find(candidate => candidate?.entry?.id === id) : null;
  if (!item) return false;
  item.favorite = Boolean(favorite);
  return true;
}

// Code-point comparison instead of localeCompare: the deck holds thousands of
// rows and a keystroke sorts the whole match set, where localeCompare cost ~10x
// more. Every headword is ASCII English, so the order learners see is unchanged.
function compareWordKey(a, b) {
  if (a.wordLower === b.wordLower) return 0;
  return a.wordLower < b.wordLower ? -1 : 1;
}

export function searchVocabulary(index = [], query = '', filters = {}, now = Date.now()) {
  const normalizedQuery = normalize(query);
  const safeFilters = filters && typeof filters === 'object' ? filters : {};
  const state = safeFilters.state || 'all';
  const pos = safeFilters.pos || 'all';
  const posLower = pos === 'all' ? 'all' : normalize(pos);
  const sort = safeFilters.sort || 'az';
  let results = (Array.isArray(index) ? index : []).filter(item => {
    if (!item || !item.entry) return false;
    if (state === 'due' && !isDue(item.progress, now)) return false;
    if (state === 'favorites' && !item.favorite) return false;
    if (state === 'archived' && !item.archived) return false;
    if (VALID_STATES.has(state) && item.state !== state) return false;
    if (pos !== 'all' && item.posLower !== posLower) return false;
    return !normalizedQuery || item.searchLower.includes(normalizedQuery);
  });
  if (normalizedQuery) {
    results = results.map(item => ({ ...item, score: item.wordLower === normalizedQuery ? 100 : item.wordLower.startsWith(normalizedQuery) ? 80 : item.searchLower.includes(normalizedQuery) ? 50 : 0 }))
      .sort((a, b) => b.score - a.score || compareWordKey(a, b));
  } else {
    results = sortResults(results, sort);
  }
  return results;
}

export function sortResults(results, sort = 'az') {
  const copy = [...results];
  const numeric = value => Number.isFinite(value) ? value : 0;
  if (sort === 'za') copy.sort((a, b) => compareWordKey(b, a));
  else if (sort === 'difficulty') copy.sort((a, b) => numeric(b.progress?.difficulty) - numeric(a.progress?.difficulty));
  else if (sort === 'mostWrong') copy.sort((a, b) => numeric(b.progress?.wrongCount) - numeric(a.progress?.wrongCount));
  else if (sort === 'dueSoon') copy.sort((a, b) => numeric(a.progress?.nextReview) - numeric(b.progress?.nextReview));
  else copy.sort(compareWordKey);
  return copy;
}

export function loadPrefs(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.prefs, {});
  return {
    ...DEFAULT_PREFS,
    ...(value && typeof value === 'object' ? value : {}),
    sessionSize: [10, 20, 30, 50].includes(Number(value?.sessionSize)) ? Number(value.sessionSize) : DEFAULT_PREFS.sessionSize,
    keyboardShortcuts: value?.keyboardShortcuts !== false,
    darkMode: value?.darkMode === true,
    lookupCefrNarrow: value?.lookupCefrNarrow === true
  };
}

export function savePrefs(prefs, storage = memorySafeStorage()) {
  return writeJson(storage, STORAGE_KEYS.prefs, { ...DEFAULT_PREFS, ...prefs });
}

export function loadFavorites(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.favorites, []);
  return new Set(Array.isArray(value) ? value.filter(id => typeof id === 'string') : []);
}

export function saveFavorites(favorites, storage = memorySafeStorage()) {
  const values = favorites && typeof favorites[Symbol.iterator] === 'function' ? [...favorites] : [];
  return writeJson(storage, STORAGE_KEYS.favorites, values.filter(id => typeof id === 'string'));
}

function sanitizeHistoryEntry(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const numericKeys = ['total', 'correct', 'wrong', 'accuracy', 'durationSec'];
  if (typeof value.date !== 'string' || !value.date || Number.isNaN(Date.parse(value.date))) return null;
  if (typeof value.mode !== 'string' || !value.mode || value.mode.length > 80) return null;
  if (numericKeys.some(key => !Number.isFinite(value[key]) || value[key] < 0)) return null;
  return {
    date: value.date,
    total: Math.floor(value.total),
    correct: Math.floor(value.correct),
    wrong: Math.floor(value.wrong),
    accuracy: Math.min(100, Math.floor(value.accuracy)),
    mode: value.mode,
    durationSec: Math.floor(value.durationSec)
  };
}

export function loadHistory(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.history, []);
  if (!Array.isArray(value)) return [];
  return value.map(sanitizeHistoryEntry).filter(Boolean).slice(-HISTORY_LIMIT);
}

export function saveHistory(history, storage = memorySafeStorage()) {
  const entries = Array.isArray(history) ? history.map(sanitizeHistoryEntry).filter(Boolean) : [];
  return writeJson(storage, STORAGE_KEYS.history, entries.slice(-HISTORY_LIMIT));
}

function sanitizeStreak(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (![value.current, value.longest].every(number => Number.isFinite(number) && number >= 0)) return null;
  const lastDate = value.lastDate ?? null;
  if (lastDate !== null && (typeof lastDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(lastDate))) return null;
  return {
    current: Math.floor(value.current),
    longest: Math.floor(value.longest),
    lastDate
  };
}

export function loadStreak(storage = memorySafeStorage()) {
  const value = readJson(storage, STORAGE_KEYS.streak, {});
  return sanitizeStreak(value) || { current: 0, longest: 0, lastDate: null };
}

export function saveStreak(streak, storage = memorySafeStorage()) {
  return writeJson(storage, STORAGE_KEYS.streak, sanitizeStreak(streak) || { current: 0, longest: 0, lastDate: null });
}

// The v1 shape is kept byte-compatible: every new field below is optional, so
// an older build can still import a new file and a v1 file still imports here.
// Progress, prefs, favorites, history and streak keep their exact meaning.
export function exportProgressBundle({
  progress, prefs, favorites, history, streak,
  study = null, flagged = null, achievements = null, phrases = null
}) {
  const bundle = {
    app: 'chuyen-anh-flashcard',
    version: 1,
    exportedAt: new Date().toISOString(),
    progress,
    prefs,
    favorites: [...favorites],
    history,
    streak,
    study: sanitizeStudyConfig(study),
    flagged: [...(flagged && typeof flagged[Symbol.iterator] === 'function' ? flagged : [])].filter(id => typeof id === 'string'),
    achievements: {
      seenBadges: [...(achievements?.seenBadges && typeof achievements.seenBadges[Symbol.iterator] === 'function'
        ? achievements.seenBadges : [])].filter(id => typeof id === 'string')
    }
  };
  // Phrase practice is an optional block so a v1 file written before the phrase
  // bank still validates, and an older app ignores it instead of failing. An
  // empty block is omitted: exporting must not invent a store the device never had.
  const phraseBlock = phrases && typeof phrases === 'object' ? sanitizePhraseProgress(phrases) : {};
  if (Object.keys(phraseBlock).length) bundle.phrases = phraseBlock;
  return bundle;
}

export function validateImportPayload(payload, validIds = null) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Tệp sao lưu phải là một đối tượng JSON.');
  // Same bound as the UI import path, enforced here for non-UI callers that
  // hand the validator an already-parsed (potentially huge) object: the payload
  // is rejected before any per-word validation work allocates on top of it.
  if (new TextEncoder().encode(JSON.stringify(payload)).length > PROGRESS_BACKUP_MAX_BYTES) {
    throw new Error('Tệp sao lưu quá lớn (giới hạn 4 MiB).');
  }
  if (payload.app !== 'chuyen-anh-flashcard' || payload.version !== 1) throw new Error('Tệp sao lưu không đúng phiên bản của Chuyên Anh.');
  if (!payload.progress || typeof payload.progress !== 'object' || Array.isArray(payload.progress)) throw new Error('Bản sao lưu thiếu tiến độ học hợp lệ.');
  // DEF-01: an entry for a word that is no longer in the deck is not part of
  // what will be restored, so it is skipped and counted before it is validated.
  // Entries for current words keep the full fail-closed check below.
  const progress = {};
  let skippedUnknownIds = 0;
  for (const [id, value] of Object.entries(payload.progress)) {
    if (validIds && !validIds.has(id)) { skippedUnknownIds += 1; continue; }
    if (!value || typeof value !== 'object' || !VALID_STATES.has(value.state)) throw new Error(`Tiến độ của từ ${id} không hợp lệ.`);
    const sanitized = sanitizeProgress(value, id);
    if (!sanitized) throw new Error(`Tiến độ của từ ${id} không hợp lệ.`);
    progress[id] = sanitized;
  }
  if (!Array.isArray(payload.favorites) || payload.favorites.some(id => typeof id !== 'string')) throw new Error('Danh sách yêu thích phải là một mảng chuỗi.');
  if (!Array.isArray(payload.history)) throw new Error('Lịch sử phiên học không hợp lệ.');
  const history = payload.history.map(sanitizeHistoryEntry);
  if (history.some(item => !item)) throw new Error('Lịch sử phiên học không hợp lệ.');
  if (!payload.streak || typeof payload.streak !== 'object' || Array.isArray(payload.streak)) throw new Error('Chuỗi ngày học liên tiếp không hợp lệ.');
  const streak = sanitizeStreak(payload.streak);
  if (!streak) throw new Error('Chuỗi ngày học liên tiếp không hợp lệ.');
  if (payload.prefs !== undefined && (!payload.prefs || typeof payload.prefs !== 'object' || Array.isArray(payload.prefs))) throw new Error('Cài đặt không hợp lệ.');
  const importedPrefs = { ...DEFAULT_PREFS, ...(payload.prefs || {}) };
  if (![10, 20, 30, 50].includes(Number(importedPrefs.sessionSize)) || typeof importedPrefs.keyboardShortcuts !== 'boolean' || typeof importedPrefs.darkMode !== 'boolean') {
    throw new Error('Cài đặt chứa giá trị không hợp lệ.');
  }
  if (payload.study !== undefined && (!payload.study || typeof payload.study !== 'object' || Array.isArray(payload.study))) {
    throw new Error('Cài đặt phiên học không hợp lệ.');
  }
  if (payload.flagged !== undefined && (!Array.isArray(payload.flagged) || payload.flagged.some(id => typeof id !== 'string'))) {
    throw new Error('Danh sách từ khó không hợp lệ.');
  }
  if (payload.phrases !== undefined && (!payload.phrases || typeof payload.phrases !== 'object' || Array.isArray(payload.phrases))) {
    throw new Error('Tiến độ cụm từ không hợp lệ.');
  }
  if (payload.achievements !== undefined && (!payload.achievements || typeof payload.achievements !== 'object'
    || Array.isArray(payload.achievements)
    || (payload.achievements.seenBadges !== undefined && (!Array.isArray(payload.achievements.seenBadges)
      || payload.achievements.seenBadges.some(id => typeof id !== 'string'))))) {
    throw new Error('Huy hiệu đã đạt không hợp lệ.');
  }
  const flaggedIds = Array.isArray(payload.flagged) ? payload.flagged : [];
  const seenBadges = Array.isArray(payload.achievements?.seenBadges) ? payload.achievements.seenBadges : [];
  // A v1 file cannot express the beta5 blocks. `null` means "this backup has no
  // opinion", so restoring it keeps the device's own hard-word list, study
  // configuration and unlocked badges instead of silently wiping them.
  return {
    progress,
    skippedUnknownIds,
    prefs: { ...importedPrefs, sessionSize: Number(importedPrefs.sessionSize) },
    favorites: new Set(validIds ? payload.favorites.filter(id => validIds.has(id)) : payload.favorites),
    history: history.slice(-HISTORY_LIMIT),
    streak,
    study: payload.study === undefined ? null : sanitizeStudyConfig(payload.study),
    flagged: payload.flagged === undefined ? null
      : new Set(validIds ? flaggedIds.filter(id => validIds.has(id)) : flaggedIds),
    seenBadges: payload.achievements?.seenBadges === undefined ? null : new Set(seenBadges),
    phrases: payload.phrases === undefined ? null : sanitizePhraseProgress(payload.phrases)
  };
}

function fingerprint(text) {
  // A small deterministic fingerprint avoids a generated build step while making the displayed version data-derived.
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `${text.length.toString(16)}-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function validateRuntimeEntry(entry, index) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return `Entry ${index + 1} phải là object.`;
  if (typeof entry.id !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(entry.id.trim())) return `Entry ${index + 1} có id không hợp lệ.`;
  for (const field of ['word', 'pos', 'meaning']) {
    if (typeof entry[field] !== 'string' || !entry[field].trim()) return `Entry ${index + 1} thiếu ${field}.`;
  }
  if (entry.examples !== undefined) {
    if (!Array.isArray(entry.examples)) return `Entry ${index + 1} có examples không hợp lệ.`;
    if (entry.examples.some(example => !example || typeof example !== 'object' || Array.isArray(example)
      || typeof example.en !== 'string' || !example.en.trim()
      || typeof example.vi !== 'string' || !example.vi.trim())) {
      return `Entry ${index + 1} có example không hợp lệ.`;
    }
  }
  if (entry.tags !== undefined && (!Array.isArray(entry.tags)
    || entry.tags.some(tag => typeof tag !== 'string' || !tag.trim()))) return `Entry ${index + 1} có tags không hợp lệ.`;
  for (const field of ['wordFamily', 'register', 'connotation', 'notes']) {
    if (typeof entry[field] !== 'string') return `Entry ${index + 1} có ${field} không hợp lệ.`;
  }
  if (entry.familyHead !== undefined && (typeof entry.familyHead !== 'string' || !entry.familyHead.trim())) {
    return `Entry ${index + 1} có familyHead không hợp lệ.`;
  }
  for (const field of ['synonyms', 'antonyms', 'collocations']) {
    if (!Array.isArray(entry[field]) || entry[field].some(value => typeof value !== 'string' || !value.trim())) {
      return `Entry ${index + 1} có ${field} không hợp lệ.`;
    }
  }
  if (entry.difficulty !== undefined && (typeof entry.difficulty !== 'number'
    || !Number.isFinite(entry.difficulty) || entry.difficulty < 0 || entry.difficulty > 5)) return `Entry ${index + 1} có difficulty không hợp lệ.`;
  return null;
}

export async function loadVocabulary(rawText) {
  let raw = rawText;
  if (raw === undefined) {
    raw = typeof document !== 'undefined'
      ? document.getElementById('vocabulary-data')?.textContent
      : undefined;
  }
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Không tìm thấy dữ liệu từ vựng được nhúng trong HTML.');
  raw = raw.trim();
  let data;
  try { data = JSON.parse(raw); } catch (error) { throw new Error(`Dữ liệu từ vựng JSON không hợp lệ: ${error.message}`); }
  if (!Array.isArray(data) || data.length === 0) throw new Error('Vocabulary phải là một mảng không rỗng.');
  const ids = new Set();
  const words = new Set();
  for (const [index, entry] of data.entries()) {
    const validationError = validateRuntimeEntry(entry, index);
    if (validationError) throw new Error(validationError);
    const id = entry.id.trim().toLowerCase();
    const word = normalize(entry.word);
    if (ids.has(id)) throw new Error(`Trùng ID trong dữ liệu: ${entry.id}`);
    if (words.has(word)) throw new Error(`Trùng word trong dữ liệu: ${entry.word}`);
    ids.add(id); words.add(word);
  }
  // The fingerprint walks every character of the embedded JSON (~35 ms on the
  // 5.5 MB vocabulary payload). Nothing before the Settings screen needs it, so
  // it is computed on first read and cached.
  let version = null;
  return {
    data,
    get version() {
      if (version === null) version = fingerprint(raw);
      return version;
    }
  };
}

/* ---------------------------------------------------------------------
 * Phrase bank
 * A separate data source with its own `P0xx` ids, its own storage key and its
 * own practice flow. Nothing here touches the word scheduler: learning a
 * phrase can never move a word's ease, interval, state or first-pass accuracy.
 * ------------------------------------------------------------------- */

export const PHRASE_TYPES = Object.freeze({
  'phrasal-verb': 'Cụm động từ',
  idiom: 'Thành ngữ',
  collocation: 'Kết hợp từ',
  'dependent-preposition': 'Giới từ đi kèm',
  'linker-phrase': 'Cụm nối ý',
  pattern: 'Mẫu cấu trúc',
  'fixed-expression': 'Cụm cố định'
});

export const PHRASE_STORAGE_KEY = 'chuyen-anh.phrases.v1';

// Every learner-owned key whose writers in another tab must be mirrored into
// this tab before the next persist(). A tab that keeps a boot-time snapshot of
// these stores would overwrite newer data written by the other tab (RT-01).
export const SYNCED_STORAGE_KEYS = Object.freeze([
  ...Object.values(STORAGE_KEYS),
  LANGUAGE_STORAGE_KEY,
  ...Object.values(STUDY_STORAGE_KEYS),
  PRESENTATION_STORAGE_KEY,
  PHRASE_STORAGE_KEY,
  'chuyen-anh.exam-results.v1'
]);

export function isSyncedStorageKey(key) {
  // key === null is the payload of the single event fired by localStorage.clear().
  return key === null || SYNCED_STORAGE_KEYS.includes(key);
}

const PHRASE_ID_RE = /^P\d{3,4}$/;
const PHRASE_LEVELS = ['B1', 'B2', 'C1', 'C2'];

// Comparison key for a typed phrase answer: Unicode-composed, case-folded, with
// typographic apostrophes and dash variants folded and punctuation dropped, so
// `well-being` and `wellbeing` are accepted for the same entry. Words are never
// stemmed and diacritics are never removed, so a different phrase stays wrong.
export function phraseKey(value) {
  return String(value ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015-]/g, '-')
    .replace(/[^\p{L}\p{N}' -]+/gu, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function phraseTag(entry, namespace, fallback = '') {
  const prefix = `${namespace}:`;
  const found = (entry?.tags || []).find(tag => typeof tag === 'string' && tag.startsWith(prefix));
  return found ? found.slice(prefix.length) : fallback;
}

export function validatePhraseEntry(entry, index) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return `Cụm từ ${index + 1} phải là object.`;
  if (typeof entry.id !== 'string' || !PHRASE_ID_RE.test(entry.id.trim())) return `Cụm từ ${index + 1} có id không hợp lệ.`;
  if (typeof entry.phrase !== 'string' || entry.phrase.trim().split(/\s+/).length < 2) {
    return `Cụm từ ${index + 1} phải có ít nhất hai từ.`;
  }
  for (const field of ['type', 'meaning', 'pattern']) {
    if (typeof entry[field] !== 'string' || !entry[field].trim()) return `Cụm từ ${index + 1} thiếu ${field}.`;
  }
  if (!Object.hasOwn(PHRASE_TYPES, entry.type)) return `Cụm từ ${index + 1} có loại không hợp lệ.`;
  if (typeof entry.usage !== 'string') return `Cụm từ ${index + 1} có usage không hợp lệ.`;
  if (!Array.isArray(entry.tags) || entry.tags.some(tag => typeof tag !== 'string' || !tag.trim())) {
    return `Cụm từ ${index + 1} có tags không hợp lệ.`;
  }
  if (!Array.isArray(entry.sources) || !entry.sources.length) return `Cụm từ ${index + 1} thiếu nguồn.`;
  if (entry.sources.some(source => !source || typeof source !== 'object'
    || typeof source.ref !== 'string' || !source.ref.trim()
    || typeof source.supports !== 'string' || !source.supports.trim())) {
    return `Cụm từ ${index + 1} có nguồn không hợp lệ.`;
  }
  return null;
}

export async function loadPhrases(rawText) {
  let raw = rawText;
  if (raw === undefined) {
    raw = typeof document !== 'undefined' ? document.getElementById('phrase-data')?.textContent : undefined;
  }
  if (typeof raw !== 'string' || !raw.trim()) throw new Error('Không tìm thấy dữ liệu cụm từ được nhúng trong HTML.');
  raw = raw.trim();
  let data;
  try { data = JSON.parse(raw); } catch (error) { throw new Error(`Dữ liệu cụm từ JSON không hợp lệ: ${error.message}`); }
  if (!Array.isArray(data)) throw new Error('Dữ liệu cụm từ phải là một mảng.');
  const ids = new Set();
  const forms = new Set();
  for (const [index, entry] of data.entries()) {
    const invalid = validatePhraseEntry(entry, index);
    if (invalid) throw new Error(invalid);
    const id = entry.id.trim();
    const form = phraseKey(entry.phrase);
    if (ids.has(id)) throw new Error(`Trùng ID cụm từ: ${id}`);
    if (forms.has(form)) throw new Error(`Trùng cụm từ: ${entry.phrase}`);
    ids.add(id); forms.add(form);
  }
  return { data, version: fingerprint(raw) };
}

export function phraseSearchText(entry) {
  return normalize([
    entry.phrase,
    entry.meaning,
    entry.usage,
    entry.pattern,
    PHRASE_TYPES[entry.type] || entry.type,
    ...(entry.tags || [])
  ].join(' '));
}

export function searchPhrases(phrases = [], query = '', { type = 'all', level = 'all' } = {}) {
  const needle = normalize(query);
  return (Array.isArray(phrases) ? phrases : []).filter(entry => {
    if (type !== 'all' && entry.type !== type) return false;
    if (level !== 'all' && phraseTag(entry, 'level') !== level) return false;
    if (!needle) return true;
    return phraseSearchText(entry).includes(needle);
  });
}

// Phrase progress is deliberately tiny and separate: counts and a timestamp.
// `state` is derived, never stored, so a corrupt file cannot invent mastery.
export function sanitizePhraseProgress(value) {
  const base = {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return base;
  for (const [id, record] of Object.entries(value)) {
    if (!PHRASE_ID_RE.test(id) || !record || typeof record !== 'object' || Array.isArray(record)) continue;
    const attempts = Math.max(0, Math.floor(Number(record.attempts) || 0));
    const correct = Math.min(attempts, Math.max(0, Math.floor(Number(record.correct) || 0)));
    const wrong = Math.min(attempts - correct, Math.max(0, Math.floor(Number(record.wrong) || 0)));
    const lastPracticed = Number.isFinite(Number(record.lastPracticed)) && Number(record.lastPracticed) > 0
      ? Number(record.lastPracticed) : null;
    if (!attempts) continue;
    base[id] = { attempts, correct, wrong, lastPracticed };
  }
  return base;
}

export function loadPhraseProgress(storage = memorySafeStorage()) {
  return sanitizePhraseProgress(readJson(storage, PHRASE_STORAGE_KEY, {}));
}

export function savePhraseProgress(progress, storage = memorySafeStorage()) {
  return writeJson(storage, PHRASE_STORAGE_KEY, sanitizePhraseProgress(progress));
}

// A phrase that has never been attempted is introduced before it is graded,
// under the same contract as a new word: viewing the introduction records
// nothing, and the first graded attempt happens only after it.
export function needsPhraseFirstLook(entry, phraseProgress = {}, taughtIds = null) {
  if (!entry?.id) return false;
  if (taughtIds && typeof taughtIds.has === 'function' && taughtIds.has(entry.id)) return false;
  return phraseState(phraseProgress?.[entry.id]) === STATES.NEW;
}

export function phraseState(record) {
  if (!record || !record.attempts) return STATES.NEW;
  const accuracy = record.correct / record.attempts;
  if (record.attempts >= 3 && accuracy >= 0.8) return STATES.REVIEW;
  if (accuracy < 0.5) return STATES.WEAK;
  return STATES.LEARNING;
}

export function phraseStats(phraseProgress = {}, phrases = []) {
  const ids = new Set((Array.isArray(phrases) ? phrases : []).map(entry => entry.id));
  let practiced = 0;
  let correct = 0;
  let attempts = 0;
  for (const [id, record] of Object.entries(phraseProgress || {})) {
    if (ids.size && !ids.has(id)) continue;
    attempts += record.attempts;
    correct += record.correct;
    practiced += 1;
  }
  return {
    total: Array.isArray(phrases) ? phrases.length : 0,
    practiced,
    attempts,
    correct,
    accuracy: attempts ? Math.round((correct / attempts) * 100) : 0
  };
}

// Deterministic priority: phrases never practised first, then the least accurate,
// then the least recently practised, then id order as a stable tiebreak.
export function selectPhraseSession(phrases = [], phraseProgress = {}, { size = 10, type = 'all', level = 'all', cefrSelection = null } = {}) {
  // `cefrSelection` narrows the pool exactly like the word deck: same levels, the
  // phrase's own level, and no silent fallback when nothing is selected.
  const base = searchPhrases(phrases, '', { type, level });
  const pool = cefrSelection ? filterPhrasesByCefr(base, cefrSelection) : base;
  const ranked = pool.map(entry => {
    const record = phraseProgress[entry.id];
    const accuracy = record && record.attempts ? record.correct / record.attempts : -1;
    return { entry, accuracy, lastPracticed: record?.lastPracticed || 0 };
  });
  ranked.sort((a, b) => (
    a.accuracy - b.accuracy
    || a.lastPracticed - b.lastPracticed
    || a.entry.id.localeCompare(b.entry.id)
  ));
  const limit = Math.max(1, Math.min(Number(size) || 10, ranked.length || 1));
  return ranked.slice(0, Math.min(limit, ranked.length)).map(item => item.entry);
}

// Unseen phrases are recognised (meaning → phrase); a phrase already answered
// correctly at least once is typed from its Vietnamese meaning, which is a
// harder retrieval step. This mirrors the word app's recognition → recall ladder
// without sharing its scheduler.
export function phraseExerciseFor(entry, phraseProgress = {}) {
  const record = phraseProgress[entry.id];
  return record && record.correct > 0 ? 'recall' : 'recognition';
}

export function buildPhraseQuestion(entry, phrases = [], { mode = null, phraseProgress = {} } = {}) {
  if (!entry) return null;
  const exercise = mode || phraseExerciseFor(entry, phraseProgress);
  const base = {
    id: entry.id,
    mode: exercise,
    // Same leakage guard as the word questions: a phrase gloss that quoted
    // the phrase would print the answer inside its own question.
    prompt: maskAnswerInPrompt(entry.meaning, entry.phrase),
    subPrompt: `${PHRASE_TYPES[entry.type] || entry.type} · ${phraseTag(entry, 'level', '')}`.trim(),
    answer: entry.phrase,
    entry
  };
  if (exercise === 'recall') return { ...base, options: null };
  // The prompt is the gloss, so a phrase recorded with the same gloss would
  // be an equally correct answer and can never be a distractor.
  const gloss = normalize(entry.meaning);
  const usableDistractor = other => other.id !== entry.id && other.phrase !== entry.phrase
    && normalize(other.meaning) !== gloss;
  const sameType = (Array.isArray(phrases) ? phrases : [])
    .filter(other => usableDistractor(other) && other.type === entry.type);
  const pool = sameType.length >= 3
    ? sameType
    : (Array.isArray(phrases) ? phrases : []).filter(usableDistractor);
  const picked = [];
  const used = new Set([phraseKey(entry.phrase)]);
  for (const other of pool) {
    const key = phraseKey(other.phrase);
    if (used.has(key)) continue;
    used.add(key);
    picked.push({ id: other.id, text: other.phrase, correct: false });
    if (picked.length === 3) break;
  }
  const options = [{ id: entry.id, text: entry.phrase, correct: true }, ...picked];
  return { ...base, options: shuffle(options) };
}

export function gradePhraseAnswer(question, answer) {
  if (!question) return { status: 'empty', correct: false, expected: '' };
  if (question.mode === 'recognition') {
    const option = question.options?.find(candidate => candidate.id === answer);
    return { status: option ? (option.correct ? 'correct' : 'incorrect') : 'empty', correct: Boolean(option?.correct), expected: question.answer };
  }
  const given = phraseKey(answer);
  if (!given) return { status: 'empty', correct: false, expected: question.answer };
  const expected = phraseKey(question.answer);
  return { status: given === expected ? 'correct' : 'incorrect', correct: given === expected, expected: question.answer };
}

export function recordPhraseAttempt(phraseProgress = {}, id, correct, now = Date.now()) {
  const base = sanitizePhraseProgress(phraseProgress);
  if (!PHRASE_ID_RE.test(String(id))) return base;
  const record = base[id] || { attempts: 0, correct: 0, wrong: 0, lastPracticed: null };
  record.attempts += 1;
  if (correct === true) record.correct += 1;
  else if (correct === false) record.wrong += 1;
  record.lastPracticed = now;
  base[id] = record;
  return base;
}

function formatDate(value, language = 'vi') {
  try { return new Date(value).toLocaleDateString(language === 'en' ? 'en-GB' : 'vi-VN'); } catch { return ''; }
}

export function formatDuration(seconds, language = 'vi') {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  if (language === 'en') {
    if (total < 60) return `${total} sec`;
    const minutes = Math.floor(total / 60);
    const remainder = total % 60;
    return remainder ? `${minutes} min ${remainder} sec` : `${minutes} min`;
  }
  if (total < 60) return `${total} giây`;
  const minutes = Math.floor(total / 60);
  const remainder = total % 60;
  return remainder ? `${minutes} phút ${remainder} giây` : `${minutes} phút`;
}

export function formatNextReview(timestamp, language = 'vi') {
  const diff = timestamp - Date.now();
  if (diff <= 0) return language === 'en' ? 'due now' : 'đến hạn';
  const hours = Math.max(1, Math.ceil(diff / 3600000));
  if (language === 'en') {
    if (hours < 24) return `in ${hours} ${hours === 1 ? 'hour' : 'hours'}`;
    const days = Math.ceil(hours / 24);
    return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return hours < 24 ? `${hours} giờ nữa` : `${Math.ceil(hours / 24)} ngày nữa`;
}

function exampleHtml(entry) {
  const example = examplesFor(entry)[0];
  if (!example) return '';
  return `<div class="example"><strong>Ví dụ</strong><br><em>${escapeHtml(example.en)}</em>${example.vi ? `<br><span>${escapeHtml(example.vi)}</span>` : ''}</div>`;
}

export function vocabularyMetadataHtml(entry) {
  const notes = entry?.notes;
  // A retained previous-app gloss is labelled as historical; the canonical
  // meaning is the one shown as the answer, so this text must not read like it.
  const previousMeaning = typeof notes === 'string' && notes.startsWith(PREVIOUS_APP_DEFINITION_PREFIX)
    ? notes.slice(PREVIOUS_APP_DEFINITION_PREFIX.length)
    : null;
  const noteField = previousMeaning === null
    ? ['Ghi chú / phân biệt / nguồn', notes]
    : ['Nghĩa của phiên bản ứng dụng trước (chỉ tham chiếu lịch sử; không phải nghĩa hiện tại)', previousMeaning];
  const fields = [
    ['Họ từ', entry?.wordFamily],
    ['Đồng nghĩa', entry?.synonyms],
    ['Trái nghĩa', entry?.antonyms],
    ['Cụm từ', entry?.collocations],
    ['Văn phong', entry?.register],
    ['Sắc thái', entry?.connotation],
    noteField
  ];
  const rows = fields.map(([label, value]) => {
    const text = (Array.isArray(value) ? value : [value])
      .filter(item => typeof item === 'string' && item.trim())
      .join(', ');
    return text ? `<div class="vocab-detail"><dt>${label}</dt><dd>${escapeHtml(text)}</dd></div>` : '';
  }).filter(Boolean);
  return rows.length ? `<dl class="vocabulary-metadata">${rows.join('')}</dl>` : '';
}

function dateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function todayKey() { return dateKey(); }

const EXAM_HISTORY_KEY = 'chuyen-anh.exam-history.v1';
const EXAM_HISTORY_LIMIT = 50;
const EXAM_NOTES_LIMIT = 20_000;
const EXAM_STATUSES = new Set(['in-progress', 'completed', 'incomplete']);

export function loadExamArchive(rawText) {
  const source = rawText ?? (typeof document !== 'undefined' ? document.getElementById('exam-data')?.textContent : null);
  let records;
  try {
    records = JSON.parse(String(source ?? ''));
  } catch {
    throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
  }
  if (!Array.isArray(records) || records.length !== 106) {
    throw new Error('Kho đề chưa đủ 106 bản chép đã chọn.');
  }
  const seen = new Set();
  for (const record of records) {
    if (!record || typeof record !== 'object' || typeof record.id !== 'string'
      || !/^20\d{2}\/[a-z0-9-]+\/[a-z0-9-]+$/.test(record.id)
      || seen.has(record.id) || !Number.isInteger(record.year) || record.year < 2022 || record.year > 2026
      || typeof record.province !== 'string' || !record.province.trim()
      || typeof record.unitLabel !== 'string' || !record.unitLabel.trim()
      || typeof record.source !== 'string' || !record.source.startsWith('https://')
      || typeof record.quality !== 'string' || typeof record.answers !== 'string'
      || typeof record.note !== 'string' || !record.note.trim()
      || !Array.isArray(record.assets) || !record.assets.length
      || typeof record.markdown !== 'string' || record.markdown.length < 5000) {
      throw new Error('Một bản chép trong kho đề thiếu metadata hoặc nội dung cần thiết.');
    }
    seen.add(record.id);
    if (record.answerKey !== undefined) {
      const validStatuses = new Set(Object.values(EXAM_ANSWER_STATUSES));
      if (record.answerKeySchemaVersion !== 1 || !Array.isArray(record.answerKey) || record.answerKey.length > 1000
        || new Set(record.answerKey.map(key => key?.questionId)).size !== record.answerKey.length
        || record.answerKey.some(key => !key || typeof key.questionId !== 'string' || !validStatuses.has(key.verificationStatus)
          || !Array.isArray(key.candidates) || !Array.isArray(key.sources) || !Array.isArray(key.limitations))) {
        throw new Error(`Dữ liệu đáp án của ${record.id} không hợp lệ.`);
      }
    }
    if (record.assets.some(asset => !asset || !['pdf', 'docx', 'html'].includes(asset.type)
      || typeof asset.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(asset.sha256))) {
      throw new Error(`Thông tin nguồn của ${record.id} không hợp lệ.`);
    }
  }
  return records;
}

export function filterExamArchive(records, { query = '', year = 'all', province = 'all', format = 'all', unit = 'all' } = {}) {
  const needle = normalize(query);
  return (Array.isArray(records) ? records : []).filter(record => {
    if (year !== 'all' && String(record.year) !== String(year)) return false;
    if (province !== 'all' && record.province !== province) return false;
    if (unit === 'department' && record.unit !== 'so') return false;
    if (unit === 'school' && record.unit === 'so') return false;
    if (format === 'needs-review' && !/HTML|OCR|cần-soát/i.test(record.quality)) return false;
    if (format === 'pdf' && !record.assets.some(asset => asset.type === 'pdf')) return false;
    if (format === 'docx' && !record.assets.some(asset => asset.type === 'docx')) return false;
    if (needle) {
      const haystack = normalize([
        record.year, record.province, record.unitLabel, record.quality,
        record.answers, record.note, record.id
      ].join(' '));
      if (!haystack.includes(needle)) return false;
    }
    return true;
  }).sort((a, b) => b.year - a.year || a.province.localeCompare(b.province, 'vi') || a.id.localeCompare(b.id));
}

const EXAM_ANSWER_STATUSES = Object.freeze({
  OFFICIAL: 'official_verified',
  CROSS_CHECKED: 'independently_cross_checked',
  CURATED: 'curated_verified',
  TRANSCRIPTION: 'source_transcription_unverified',
  INFERRED: 'inferred_unverified',
  USER: 'user_confirmed',
  EXEMPT_ESSAY: 'exempt_open_ended',
  MISSING: 'missing_answer',
  AMBIGUOUS: 'ambiguous_review',
  // The item needs a picture/diagram/audio that the archive does not contain.
  INCOMPLETE: 'incomplete_stimulus',
  // The stored answer exists but cannot be expressed in the question's own
  // response type (e.g. a rewritten sentence attached to a lettered choice
  // item). Keeping the record as `invalid_key` preserves the source evidence
  // while telling the learner that the item cannot be scored.
  INVALID: 'invalid_key'
});
export const EXAM_CONFIDENCE_LEVELS = Object.freeze({
  HIGH: 'HIGH',
  MEDIUM: 'MEDIUM',
  LOW: 'LOW',
  VERY_LOW: 'VERY_LOW'
});
export const EXAM_SOURCE_STATUSES = Object.freeze({
  OFFICIAL: 'official_verified',
  CROSS_CHECKED: 'independently_cross_checked',
  CURATED: 'curated_domain_verified',
  TRANSCRIPTION: 'single_source_transcription',
  INFERRED: 'reasoned_inference',
  EXEMPT_ESSAY: 'open_ended_exempt',
  AMBIGUOUS: 'ambiguous_source',
  RECONSTRUCTED: 'reconstructed',
  INCOMPLETE: 'incomplete_stimulus',
  USER: 'user_confirmed',
  // No answer could be derived from the stored material at all. This is a
  // distinct state from `reasoned_inference`: nothing was inferred, the item is
  // simply not scorable.
  INSUFFICIENT: 'insufficient_evidence',
  INVALID: 'invalid_key'
});
// Visual-stimulus detection is data-driven (issue #79). The archive stores no
// image files at all, so an item that asks about a picture/diagram is only
// scorable when the transcription really carries an image reference.
const EXAM_VISUAL_DEPENDENT = /\b(?:correct\s+(?:picture|photo|image)|choose\s+(?:the|a)\s+(?:picture|photo|image)|which\s+(?:picture|photo|image)|look\s+at\s+the\s+(?:picture|photo|image|chart|diagram|map|graph)|(?:chart|graph|diagram|figure|map|picture|photo|illustration)\s+(?:below|above)|(?:pie|bar|line)\s+chart|table\s+below|in\s+the\s+(?:picture|photo))\b/i;
// Ordinary-English uses of the same words are text, not a missing stimulus.
const EXAM_VISUAL_FIGURATIVE = /\b(?:public\s+image|brand\s+image|body\s+image|self-image|paint\s+a\s+picture|the\s+big\s+picture|picture\s+of\s+health|image\s+of\s+(?:perfection|success)|mental\s+picture)\b/gi;
// The five states the archive can actually distinguish (#79):
//   image              the stored source really carries a figure reference;
//   placeholder        the transcription kept only "[Hình ...]" where the figure was;
//   literal-image-text the transcription kept the bare word IMAGE/Hình as text;
//   missing            the item asks about a figure the stored source never had;
//   broken             a figure reference exists but the renderer could not load it.
const EXAM_VISUAL_LITERAL = /(?:^|[\s|])(?:IMAGE|Hình)(?![0-9A-Za-zÀ-ỹ])/;
const EXAM_VISUAL_PLACEHOLDER = /\[Hình(?:[^\]]*)\]|\(Hình(?:[^)]*)\)/;
const EXAM_HAS_IMAGE_REF = /!\[[^\]]*\]\(|<img\b/i;
export function examStimulusState(question, { hasImage = false, imageLoadFailed = false } = {}) {
  // The instruction that asks for a picture often sits on the part/section line
  // ("Part 1. Choose the correct picture"), so the section text is part of the
  // evidence. Section labels that never mention a visual simply do not match.
  const surface = `${question?.section || ''} ${question?.instruction || ''} ${question?.prompt || ''}`;
  if (!surface.trim()) return 'none';
  const placeholder = EXAM_VISUAL_PLACEHOLDER.test(surface);
  // A picture placeholder stands alone: the whole prompt, one of its lines, or
  // one option. "IMAGE" used inside a sentence is a task word (e.g. "write the
  // correct form ... IMAGE"), not a missing figure, so it must not make the item
  // unscorable.
  const standalone = text => /^(?:IMAGE|Hình)$/i.test(String(text ?? '').trim());
  const literalSlot = standalone(question?.prompt)
    || String(question?.prompt || '').split(/[\n|]/).some(part => standalone(part))
    || (Array.isArray(question?.options) && question.options.some(option => standalone(option?.text)));
  const text = surface.replace(EXAM_VISUAL_FIGURATIVE, ' ');
  const dependent = EXAM_VISUAL_DEPENDENT.test(text);
  // The bare token only counts when it fills a slot (a line of its own, an option)
  // or when the sentence around it asks about a figure. Inside a task sentence it
  // is a word to transform, not a missing picture.
  const literal = !placeholder && (literalSlot || dependent) && EXAM_VISUAL_LITERAL.test(surface);
  if (!placeholder && !literal && !dependent) return 'none';
  if (!hasImage) {
    if (placeholder || (literal && literalSlot)) return 'placeholder';
    if (literal) return 'literal-image-text';
    return 'missing';
  }
  return imageLoadFailed ? 'broken' : 'image';
}
export const EXAM_SCORING_RULE_VERSION = 'rc9-scorable-only-v1';
const EXAM_RESULTS_KEY = 'chuyen-anh.exam-results.v1';
const EXAM_HISTORY_SCHEMA_VERSION = 1;
const EXAM_RESULT_HISTORY_LIMIT = 50;
const EXAM_IMPORT_MAX_BYTES = 4 * 1024 * 1024;
const EXAM_PAPER_QUESTION_LIMIT = 1000;

function examStableHash(value) {
  const text = String(value ?? '');
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((c << 8) | (c >> 8)), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
function examDecodeEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
    const lower = code.toLowerCase();
    if (Object.hasOwn(named, lower)) return named[lower];
    if (lower[0] === '#') {
      const n = lower[1] === 'x' ? parseInt(lower.slice(2), 16) : parseInt(lower.slice(1), 10);
      if (Number.isFinite(n) && n >= 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff)) return String.fromCodePoint(n);
    }
    return all;
  });
}
function examPlain(value) {
  return examDecodeEntities(String(value ?? '')
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<\/?u>/gi, '')
    .replace(/\\([\\`*_{}\[\]()#+.!|>-])/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1').replace(/_([^_]+)_/g, '$1').replace(/`([^`]+)`/g, '$1'))
    .replace(/\s+/g, ' ').trim();
}
function examSafeUrl(value) {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}
function examInlineMarkdown(value, depth = 0) {
  const source = String(value ?? '');
  if (depth > 8) return escapeHtml(source);
  let out = '', i = 0;
  const inner = text => examInlineMarkdown(text, depth + 1);
  while (i < source.length) {
    const ch = source[i];
    const rest = source.slice(i);
    if (ch === '\\' && i + 1 < source.length && /[\\`*_{}\[\]()#+.!|>-]/.test(source[i + 1])) {
      out += escapeHtml(source[i + 1]); i += 2; continue;
    }
    if (ch === '&') {
      const m = rest.match(/^&(?:#x[0-9a-f]+|#\d+|[a-z]+);/i);
      if (m) { out += escapeHtml(examDecodeEntities(m[0])); i += m[0].length; continue; }
    }
    if (ch === '`') {
      const run = rest.match(/^`+/)[0];
      const end = source.indexOf(run, i + run.length);
      if (end !== -1) {
        out += `<code>${escapeHtml(source.slice(i + run.length, end).replace(/\n/g, ' '))}</code>`;
        i = end + run.length; continue;
      }
    }
    const br = rest.match(/^<br\s*\/?\s*>/i);
    if (br) { out += '<br>'; i += br[0].length; continue; }
    const underline = rest.match(/^<u>([\s\S]*?)<\/u>/i);
    if (underline) { out += `<u>${inner(underline[1])}</u>`; i += underline[0].length; continue; }
    const image = rest.match(/^!\[([^\]]*)\]\(([^)\s]+)\)/);
    if (image) { out += `<span class="exam-image-placeholder">[Hình: ${escapeHtml(examPlain(image[1]) || 'trong nguồn')}]</span>`; i += image[0].length; continue; }
    const link = rest.match(/^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/i);
    if (link) {
      const href = examSafeUrl(link[2]);
      out += href ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${inner(link[1])}</a>` : escapeHtml(link[0]);
      i += link[0].length; continue;
    }
    if (ch === '*' || ch === '_') {
      const double = ch + ch;
      if (rest.startsWith(double)) {
        const end = source.indexOf(double, i + 2);
        const content = end === -1 ? '' : source.slice(i + 2, end);
        if (end !== -1 && content.trim()) { out += `<strong>${inner(content)}</strong>`; i = end + 2; continue; }
      }
      const end = source.indexOf(ch, i + 1);
      const content = end === -1 ? '' : source.slice(i + 1, end);
      if (end !== -1 && content.trim() && !content.includes('\n')) { out += `<em>${inner(content)}</em>`; i = end + 1; continue; }
    }
    out += escapeHtml(ch); i += 1;
  }
  return out;
}

function splitExamTableRow(line) {
  const source = String(line ?? '').trim().replace(/^\|/, '').replace(/\|$/, '');
  const cells = []; let cell = '';
  for (let index = 0; index < source.length; index += 1) {
    if (source[index] === '\\' && source[index + 1] === '|') { cell += '|'; index += 1; }
    else if (source[index] === '|') { cells.push(cell.trim()); cell = ''; }
    else cell += source[index];
  }
  cells.push(cell.trim());
  return cells;
}
function examTableRule(line) {
  const cells = splitExamTableRow(line);
  return cells.length > 0 && cells.every(cell => /^:?-{3,}:?$/.test(cell.replace(/\s/g, '')));
}
function examTableAlign(line) {
  return splitExamTableRow(line).map(cell => {
    const c = cell.replace(/\s/g, '');
    return c.startsWith(':') && c.endsWith(':') ? 'center' : c.endsWith(':') ? 'right' : 'left';
  });
}
function examListInfo(line) {
  const m = String(line ?? '').match(/^(\s*)(?:(\d{1,3})\\?[.)]\s+|([-*])\s+)/);
  if (!m) return null;
  return { indent: m[1].length, ordered: Boolean(m[2]), number: m[2] ? Number(m[2]) : null, content: line.slice(m[0].length) };
}
function renderExamList(lines, start, baseIndent) {
  const first = examListInfo(lines[start]);
  const ordered = first.ordered;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const info = examListInfo(lines[i]);
    if (!info || info.indent !== baseIndent || info.ordered !== ordered) break;
    const content = [info.content];
    let nested = '';
    i += 1;
    while (i < lines.length) {
      const next = examListInfo(lines[i]);
      if (next && next.indent <= baseIndent) break;
      if (next && next.indent > baseIndent) {
        const child = renderExamList(lines, i, next.indent);
        nested += child.html; i = child.next; continue;
      }
      if (!lines[i].trim()) {
        let look = i + 1;
        while (look < lines.length && !lines[look].trim()) look += 1;
        const nextInfo = look < lines.length ? examListInfo(lines[look]) : null;
        if (look >= lines.length || (nextInfo && nextInfo.indent <= baseIndent) || !/^\s{2,}/.test(lines[look])) break;
        i = look; continue;
      }
      if (/^\s*```/.test(lines[i]) || /^#{1,6}\s/.test(lines[i]) || /^\s*>/.test(lines[i])) break;
      content.push(lines[i].trim()); i += 1;
    }
    const value = ordered && info.number !== null ? ` value="${info.number}"` : '';
    items.push(`<li${value}>${content.map(examInlineMarkdown).join('<br>')}${nested}</li>`);
  }
  const tag = ordered ? 'ol' : 'ul';
  const startAttr = ordered && first.number !== null && first.number !== 1 ? ` start="${first.number}"` : '';
  return { html: `<${tag}${startAttr}>${items.join('')}</${tag}>`, next: i };
}
export function renderExamMarkdown(markdown, namespace = 'exam') {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const safeNamespace = normalize(namespace).replace(/[^a-z0-9]+/g, '-') || 'exam';
  const html = [], headings = [];
  let headingIndex = 0, index = 0;
  const headingMatch = line => line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
  const isTable = line => /^\s*\|.*\|\s*$/.test(line);
  const isBlockStart = line => headingMatch(line) || isTable(line) || /^\s*```/.test(line) || /^\s*>/.test(line)
    || /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line) || Boolean(examListInfo(line));
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim()) { index += 1; continue; }
    if (/^\s*```/.test(line)) {
      index += 1; const code = [];
      while (index < lines.length && !/^\s*```/.test(lines[index])) code.push(lines[index++]);
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(code.join('\n'))}</code></pre>`); continue;
    }
    const heading = headingMatch(line);
    if (heading) {
      const label = examPlain(heading[2]);
      const level = Math.min(6, heading[1].length + 1);
      const id = `exam-${safeNamespace}-section-${++headingIndex}`;
      headings.push({ id, label, level: heading[1].length });
      html.push(`<h${level} id="${id}">${examInlineMarkdown(heading[2])}</h${level}>`);
      index += 1; continue;
    }
    if (isTable(line) && index + 1 < lines.length && examTableRule(lines[index + 1])) {
      const header = splitExamTableRow(line);
      const align = examTableAlign(lines[index + 1]);
      index += 2; const rows = [];
      while (index < lines.length && isTable(lines[index]) && !examTableRule(lines[index])) rows.push(splitExamTableRow(lines[index++]));
      const width = Math.max(header.length, ...rows.map(r => r.length), 1);
      // A body row wider than the markdown header row used to emit
      // `<th scope="col"></th>`, an empty header cell that axe reports as
      // `empty-table-header` (minor, WCAG 1.3.1) and that a screen reader
      // announces as a nameless column. Eight of the 106 papers do this
      // (17 cells), because their transcription has a shorter header row.
      //
      // The source document has no text for those columns, so inventing a
      // name ("Column 3") would put a claim in the accessibility tree that the
      // paper does not make. Instead the cell stops claiming to be a header:
      // an empty `<td>`. Rows keep their real headers, sighted users see the
      // same empty cell in the same place, and no nameless header is announced.
      const cell = (tag, value, col, scope) => {
        const text = examInlineMarkdown(value ?? '');
        const realTag = scope && !text.trim() ? 'td' : tag;
        const attrs = `${realTag === 'th' ? ' scope="col"' : ''} style="text-align:${align[col] || 'left'}"`;
        return `<${realTag}${attrs}>${text}</${realTag}>`;
      };
      html.push(`<div class="exam-table-scroll"><table class="exam-table"><thead><tr>${Array.from({ length: width }, (_, c) => cell('th', header[c], c, true)).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${Array.from({ length: width }, (_, c) => cell('td', row[c], c, false)).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if (/^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { html.push('<hr>'); index += 1; continue; }
    if (/^\s*>/.test(line)) {
      const quote = [];
      while (index < lines.length && /^\s*>/.test(lines[index])) quote.push(lines[index++].replace(/^\s*>\s?/, ''));
      html.push(`<blockquote>${renderExamMarkdown(quote.join('\n'), `${safeNamespace}-quote-${index}`).html}</blockquote>`); continue;
    }
    const list = examListInfo(line);
    if (list) { const rendered = renderExamList(lines, index, list.indent); html.push(rendered.html); index = rendered.next; continue; }
    const paragraph = [line]; index += 1;
    while (index < lines.length && lines[index].trim() && !isBlockStart(lines[index])) paragraph.push(lines[index++]);
    html.push(`<p>${paragraph.map((part, i) => {
      const hard = /(?: {2,}|\\)$/.test(part);
      return examInlineMarkdown(part.trim()) + (i < paragraph.length - 1 ? (hard ? '<br>' : ' ') : '');
    }).join('')}</p>`);
  }
  return { html: html.join('\n'), headings };
}

function examAnswerKeyHeading(line) {
  const title = examPlain(line).trim();
  return /^(?:answers?(?:\s+key)?|official\s+answers?|answer\s+key|solutions?|đáp\s*án|hướng\s*dẫn\s*chấm|marking\s*scheme)(?:\b|[\s/(:—-])/i.test(title);
}
function examQuestionMarker(line) {
  const source = examPlain(line).replace(/^\|\s*/, '').replace(/\s*\|\s*$/, '');
  const mId = source.match(/^(?:Question|Câu|Q\.?)\s*#?\s*(\d{1,3})\s*(?:\(\s*Question\s*ID\s*:[^)]*\)\s*|[.):-]\s*|\s+(?=[A-Z“"'(]))(.*)$/i);
  if (mId && Number(mId[1]) <= 200) {
    const prompt = mId[2].trim();
    if (prompt && /^[\d\s._\\\-–—*|]+$/.test(prompt)) return null;
    return { number: Number(mId[1]), prompt };
  }
  const match = source.match(/^(?:(?:Question|Q\.?|Câu)\s*#?\s*)?(\d{1,3})\s*[.):](?!\d)\s*(.*)$/i);
  if (!match || Number(match[1]) > 200) return null;
  const prompt = match[2].trim();
  if (prompt && /^[\d\s._\\\-–—*|]+$/.test(prompt)) return null;
  return { number: Number(match[1]), prompt };
}
function examNormalizeOptionHomoglyphs(text) {
  const map = { '\u0410': 'A', '\u0412': 'B', '\u0421': 'C', '\u0415': 'E', '\u041d': 'H', '\u041a': 'K', '\u041c': 'M', '\u041e': 'O', '\u0420': 'P', '\u0422': 'T', '\u0425': 'X' };
  return String(text ?? '').replace(/[\u0410\u0412\u0421\u0415\u041d\u041a\u041c\u041e\u0420\u0422\u0425](?=\s*[.):])/g, ch => map[ch] || ch);
}
function parseExamChoiceSegments(value) {
  let source = examNormalizeOptionHomoglyphs(String(value ?? '').replace(/<br\s*\/?\s*>/gi, '\n'));
  if (/\b(?:TRUE|YES)\s*\([TY]\)\s*,?\s*(?:FALSE|NO)\s*\([FN]\)/i.test(source)) return { prompt: source.trim(), options: [] };
  source = source.replace(/^(\s*)A[, ]\s+(.+?)(?=\s+(?:\*\*)?B[.):])/, '$1A. $2');
  const marker = /(^|[\s|])(?:\*\*)?(?:\(([A-JTFYN])\)(?=\s+[^,;.)\s])|([A-JTFYN])[.):])(?:\*\*)?\s*/g;
  const matches = []; let match;
  while ((match = marker.exec(source))) matches.push({ index: match.index, end: marker.lastIndex, label: match[2] || match[3] });
  if (!matches.length) return { prompt: source.trim(), options: [] };
  // Drop a stray middle initial (e.g. "J." in "J. Smith") before option "A." and
  // a trailing Roman numeral section marker "I." after option "D.".
  const firstA = matches.findIndex(m => m.label === 'A');
  const filtered = firstA > 0 && matches.length - firstA >= 3 ? matches.slice(firstA) : matches;
  if (filtered.length === 5 && filtered.slice(0, 4).map(m => m.label).join('') === 'ABCD' && filtered[4].label === 'I') {
    filtered.pop();
  }
  const prompt = source.slice(0, filtered[0].index).replace(/[|\s]+$/, '').trim();
  const options = filtered.map((item, index) => ({
    label: item.label.toUpperCase(),
    text: examPlain(source.slice(item.end, filtered[index + 1]?.index ?? source.length).replace(/^[|\s]+|[|\s]+$/g, ''))
  })).filter(item => item.text);
  return { prompt, options };
}
function parseExamOptionLine(line) {
  const source = String(line ?? '').trim();
  if (/^\s*\|.*\|\s*$/.test(source)) {
    if (examTableRule(source)) return [];
    return splitExamTableRow(source).flatMap(cell => parseExamChoiceSegments(cell).options);
  }
  return parseExamChoiceSegments(source).options;
}
function examQuestionInstruction(line) {
  const text = examPlain(line);
  return text.length <= 600 && /\b(?:choose|select|complete|fill|match|identify|decide|write your answers|write answers|for questions|read the following|listen to|supply the correct|give the correct|one word only|true\s*\(?t\)?\s*(?:\/|or)\s*false)\b/i.test(text);
}
function examMajorSkill(text) {
  const s = String(text ?? '');
  if (/\b(?:listening|nghe|you will hear|listen\s+(?:and|to|carefully|twice))\b/i.test(s)) return 'listening';
  if (/\b(?:phonetics|pronunciation)\b/i.test(s)) return 'phonetics';
  if (/\b(?:lexico|vocabulary|grammar|use of english|language in use|language functions)\b/i.test(s)) return 'lexico';
  if (/\b(?:reading|read the)\b/i.test(s)) return 'reading';
  if (/\b(?:writing|viết)\b/i.test(s)) return 'writing';
  if (/\b(?:speaking|nói)\b/i.test(s)) return 'speaking';
  return '';
}
function examSectionLabel(line) {
  const text = examPlain(line);
  if (/_{2,}/.test(text)) return '';
  if (/^(?:[A-E]|\d{1,2}|[IVX]{1,5})[.):]\s+(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE(?:\s+FOCUS|\s+IN\s+USE|\s+FUNCTIONS|\s*[-:(]|$))\b/.test(text)) return text.slice(0, 180);
  if (/^I\.\s+(?:However|Moreover|Furthermore|Therefore|Nevertheless|Instead|Meanwhile|For example|For instance|In addition|In fact|As a result|Consequently),/i.test(text)) return '';
  const m = text.match(/^(?:(?:SECTION|PART|Section|Part)\b\s*[A-Z0-9IVX.:-]+|[IVX]{1,5}[.:])\s*.{0,320}$/);
  return m && !/^\d/.test(text) ? text.slice(0, 180) : '';
}
function examIsInstructionOnly(prompt) {
  return !/[?_]/.test(prompt) && /^(?:choose|select|read|listen|write your answers|write answers|for questions|fill in|complete the|match|identify|use the|supply|give the correct|decide|look at|answer the questions)/i.test(prompt) && prompt.length > 30;
}
function examAssetSegments(markdown) {
  const lines = String(markdown ?? '').replace(/\r\n?/g, '\n').split('\n');
  const segments = []; let current = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const m = line.match(/^##\s+(.+)$/);
    if (m && /^(?:Đề thi|Nội dung|Đáp án|Hướng dẫn chấm|Transcript|Exam|Answer|Solutions|Marking)/i.test(m[1])) {
      const label = m[1];
      let kind = 'question';
      if (/^Transcript/i.test(label)) kind = 'transcript';
      else if (/thi nói/i.test(label) && /^(?:Đáp án|Hướng dẫn chấm)/i.test(label)) kind = 'speaking-answer';
      else if (/^Đề thi nói/i.test(label)) kind = 'speaking-question';
      else if (/^(?:Đáp án|Hướng dẫn chấm|Answer|Solutions|Marking)/i.test(label)) kind = 'answer';
      current = { kind, label, lines: [], start: i + 1 };
      segments.push(current); continue;
    }
    if (current) current.lines.push({ text: line, line: i + 1 });
  }
  if (!segments.length) segments.push({ kind: 'question', label: 'source', lines: lines.map((text, i) => ({ text, line: i + 1 })), start: 1 });
  return segments;
}
export function extractExamTranscript(markdown) {
  const chunks = [];
  for (const segment of examAssetSegments(markdown)) {
    if (segment.kind === 'transcript') {
      const text = segment.lines.filter(x => !/^\s*```/.test(x.text) && !/^#{1,6}\s+Trang\b/i.test(x.text)).map(x => examPlain(x.text)).filter(Boolean).join('\n');
      if (text) chunks.push(text);
    } else if (segment.kind === 'answer' || segment.kind === 'question') {
      const srcLines = segment.kind === 'answer' ? segment.lines : examInlineAnswerSplit(segment.lines).answerLines;
      let inScript = false;
      const buf = [];
      for (const item of srcLines) {
        if (/^\s*```/.test(item.text) || /^#{1,6}\s+Trang\b/i.test(item.text)) continue;
        const plain = examPlain(item.text);
        if (!inScript && /^(?:AUDIO\s*SCRIPT|TAPESCRIPT|TRANSCRIPT(?:\s*[-–:]|\s+Đề\b|\s*$))/i.test(plain)) {
          inScript = true; continue;
        }
        if (inScript && plain && !/TAILIEUDIEUKY/i.test(plain)) buf.push(plain);
      }
      if (buf.length >= 3) chunks.push(buf.join('\n'));
    }
  }
  return chunks.join('\n\n').trim();
}
function examInlineAnswerSplit(segmentLines) {
  const headText = segmentLines.slice(0, 18).map(x => examPlain(x.text)).join('\n');
  if (/ĐÁP ÁN CHÍNH THỨC/i.test(headText) && !/ĐỀ CHÍNH THỨC/i.test(headText)) {
    for (let i = 20; i < segmentLines.length; i += 1) {
      const t = examPlain(segmentLines[i].text);
      if (/^SỞ GIÁO DỤC VÀ ĐÀO TẠO/i.test(t) || /^KỲ THI TUYỂN SINH/i.test(t)) {
        return { questionLines: segmentLines.slice(i), answerLines: segmentLines.slice(0, i), answerStart: segmentLines[0].line };
      }
    }
  }
  for (let i = 4; i < segmentLines.length; i += 1) {
    const raw = segmentLines[i].text;
    const text = examPlain(raw).replace(/^#{1,6}\s*/, '');
    if (/^(?:\(?\s*ĐÁP ÁN|TRÍCH NỘI DUNG ĐÁP ÁN|HƯỚNG DẪN CHẤM|ANSWER KEY|MARKING SCHEME)(?:\s|,|:|–|-|\)|$)/i.test(text)
      || /^KEY\s*(?:TO\b|[:–-]|$)/.test(text)
      || (/ĐÁP ÁN (?:THAM KHẢO|CHÍNH THỨC)/.test(text) && /^\s*\|/.test(raw))) {
      return { questionLines: segmentLines.slice(0, i), answerLines: segmentLines.slice(i), answerStart: segmentLines[i].line };
    }
    if (/^(?:[-=*\s]*(?:THE END(?:\s+OF\s+THE\s+TEST)?|HẾT)[-=*.\s]*)$/i.test(text) && i > segmentLines.length * 0.35) {
      const lookahead = segmentLines.slice(i + 1, Math.min(segmentLines.length, i + 45)).map(x => examPlain(x.text)).join('\n');
      const fullTail = segmentLines.slice(i + 1).map(x => examPlain(x.text)).join('\n');
      if (/each correct answer:/i.test(lookahead) || /\(Đáp án\b/i.test(lookahead) || /TRÍCH NỘI DUNG ĐÁP ÁN/i.test(lookahead)
        || (/SỞ GIÁO DỤC VÀ ĐÀO TẠO/i.test(lookahead) && /Lưu ý nên xem trong đề vì đáp án/i.test(fullTail))) {
        return { questionLines: segmentLines.slice(0, i), answerLines: segmentLines.slice(i + 1), answerStart: segmentLines[i + 1]?.line || null };
      }
    }
  }
  return { questionLines: segmentLines, answerLines: [], answerStart: null };
}
function examFlowLines(segmentLines, mode = 'question') {
  const out = [];
  let multiCodeCols = false;
  let pendingHeaderNums = null;
  let pendingPlainNums = null;
  for (const item of segmentLines) {
    const raw = item.text;
    if (/^\s*```/.test(raw)) continue;
    if (!raw.trim()) continue;
    if (/^#{1,6}\s+Trang\b/i.test(raw)) continue;
    if (/TAILIEUDIEUKY|Biên tập và tổng hợp/i.test(raw) && raw.length < 220) continue;
    if (mode === 'answer') {
      const plain = examPlain(raw);
      if (/^(?:AUDIO\s*SCRIPT|TAPESCRIPT|TRANSCRIPT(?:\s*[-–:]|\s+Đề\b|\s*$))/i.test(plain)) break;
      if (!/^\s*\|/.test(raw)) {
        if (pendingPlainNums) {
          const ansTokens = plain.split(/\s+/).filter(Boolean);
          if (ansTokens.length === pendingPlainNums.length && ansTokens.every(tok => /^(?:[A-J]|TRUE|FALSE|T|F)$/i.test(tok))) {
            for (let c = 0; c < pendingPlainNums.length; c += 1) {
              out.push({ text: `${pendingPlainNums[c]}. ${ansTokens[c]}`, line: item.line });
            }
            pendingPlainNums = null;
            continue;
          }
          pendingPlainNums = null;
        }
        const numRow = plain.match(/^(?:Câu\s*)?(\d{1,3}(?:\s+\d{1,3}){2,})\s*$/i);
        if (numRow) {
          const nums = numRow[1].trim().split(/\s+/).map(Number);
          if (nums.every((n, idx) => n >= 1 && n <= 200 && (idx === 0 || n === nums[idx - 1] + 1))) {
            pendingPlainNums = nums;
            continue;
          }
        }
      } else {
        pendingPlainNums = null;
      }
      if (/^(?:Câu\s+)?(?:Mã\s*đề\s*)?\d{3}(?:\s+(?:Mã\s*đề\s*)?\d{3}){1,}\s*$/i.test(plain)) { multiCodeCols = true; continue; }
      if (multiCodeCols) {
        const cols = raw.replace(/\u00a0/g, ' ').trim().split(/\s{2,}/);
        if (cols.length >= 3 && /^\d{1,3}$/.test(cols[0])) { out.push({ text: `${cols[0]}. ${cols[1]}`, line: item.line }); continue; }
        const mGrid = plain.match(/^(\d{1,3})\s+([A-J])(?:\s+[A-J]){2,}\s*$/);
        if (mGrid) { out.push({ text: `${mGrid[1]}. ${mGrid[2]}`, line: item.line }); continue; }
        if (/^(?:PART|SECTION|[IVX]+\.)/i.test(plain)) multiCodeCols = false;
      }
      const spCols = raw.replace(/\u00a0/g, ' ').replace(/^\s*\d+[.,]\d+\s*point[^0-9]*?(?=\d{1,3}\s{2,})/i, '').trim().match(/^(\d{1,3})\s{2,}(\S.*)$/);
      if (spCols && Number(spCols[1]) <= 200 && !/\s{3,}\d{1,3}\s*[.):]/.test(spCols[2])) {
        out.push({ text: `${spCols[1]}. ${spCols[2].trim()}`, line: item.line });
        continue;
      }
    }
    if (/^\s*\|/.test(raw)) {
      if (examTableRule(raw)) continue;
      const rawCells = splitExamTableRow(raw);
      const nonEmpty = rawCells.filter(cell => cell.trim());
      if (!nonEmpty.length) continue;
      if (mode === 'answer' && rawCells.length >= 2) {
        const headerNums = rawCells.map(c => {
          const p = examPlain(c);
          const m = p.match(/^(?:Câu\s*|Question\s*|Q\.?\s*)?(\d{1,3})(?:\s*[.):-]\s*(?:Speaker|Section|Part|Item)?\s*\d*)?$/i);
          return m ? Number(m[1]) : null;
        });
        if (headerNums.every(n => n !== null)) {
          pendingHeaderNums = headerNums;
          continue;
        }
        if (pendingHeaderNums && pendingHeaderNums.length === rawCells.length) {
          for (let c = 0; c < rawCells.length; c += 1) {
            const val = examPlain(rawCells[c]);
            if (val) out.push({ text: `${pendingHeaderNums[c]}. ${val}`, line: item.line });
          }
          pendingHeaderNums = null;
          continue;
        }
        pendingHeaderNums = null;
      }
      if (mode === 'answer' && rawCells.length >= 3) {
        const c0 = examPlain(rawCells[0]), c1 = examPlain(rawCells[1]), c2 = examPlain(rawCells[2]);
        if (/^TỔNG\s*ĐIỂM/i.test(c0) || (/^Câu$/i.test(c0) && /^Ý$/i.test(c1))) continue;
        if (/^\d{1,3}$/.test(c1) && c2 && !/^\d+[.,]\d+$/.test(c2)) {
          out.push({ text: `${c1}. ${c2}`, line: item.line });
          continue;
        }
        if (rawCells.length >= 6 && /^\d{1,3}$/.test(c0) && c1 && /^\d{1,3}$/.test(c2) && c0 === c2) {
          out.push({ text: `${c0}. ${c1}`, line: item.line });
          continue;
        }
      }
      if (mode === 'question' && nonEmpty.length >= 3 && /^(?:\*\*)?\d{1,3}[.):]?(?:\*\*)?$/.test(nonEmpty[0].trim())) {
        const num = examPlain(nonEmpty[0]).replace(/\D+/g, '');
        const rest = nonEmpty.slice(1).join(' | ');
        if (parseExamChoiceSegments(rest).options.length >= 2) {
          out.push({ text: `${num}. ${rest}`, line: item.line, clozeBlank: true });
          continue;
        }
      }
      if (nonEmpty.length >= 2 && nonEmpty.length % 2 === 0 && nonEmpty.every((cell, i) => i % 2 === 0 ? /^\d{1,3}$/.test(examPlain(cell)) : true)) {
        for (let c = 0; c < nonEmpty.length; c += 2) out.push({ text: `${examPlain(nonEmpty[c])}. ${nonEmpty[c + 1]}`, line: item.line });
      } else {
        for (const cell of nonEmpty) {
          const parts = cell.split(/<br\s*\/?\s*>/gi).map(s => s.trim()).filter(Boolean);
          if (parts.length > 1 && parts.some(p => examQuestionMarker(p) || parseExamChoiceSegments(p).options.length)) {
            for (const p of parts) out.push({ text: p, line: item.line });
          } else {
            out.push({ text: cell, line: item.line });
          }
        }
      }
      continue;
    }
    out.push({ text: raw, line: item.line });
  }
  return out;
}
function examContextFlags(section, instruction) {
  const secSkill = examMajorSkill(section);
  const text = `${section} ${instruction}`.toLowerCase();
  const subSec = String(section ?? '').split('·').pop().trim().toLowerCase();
  const compText = `${subSec} ${instruction}`.toLowerCase();
  const isSentenceTask = /\b(?:rewrite|second sentence|similar meaning|word given|brackets|correct form|mistake|blank|fill|complete the|finish the)\b/.test(compText);
  const hasExplicitAudioCue = /\b(?:you will hear|listen\s+(?:and|to|carefully|twice)|recording|phần\s*(?:thi\s*)?nghe)\b/i.test(compText);
  const listening = secSkill ? (secSkill === 'listening' || hasExplicitAudioCue)
    : /\b(?:you will hear|listen\s+(?:and|to|carefully|twice)|listening|audio|recording|phần\s*(?:thi\s*)?nghe)\b/i.test(text);
  return {
    listening,
    writing: !isSentenceTask && /\b(?:writing|essay|paragraph|composition|viết|bài viết)\b/.test(compText),
    speaking: secSkill === 'speaking' || /\b(?:speaking|thi nói)\b/.test(compText)
  };
}
function examQuestionFromDraft(draft, examId, occurrence) {
  let prompt = examPlain(draft.parts.join(' '));
  if (!prompt && draft.options.length >= 2) {
    prompt = draft.clozeContext ? `(${draft.number}) ${draft.clozeContext}` : `Blank (${draft.number}) — ${examPlain(draft.instruction || draft.section || 'Choose the best option')}`;
  }
  const rawLabels = draft.options.map(o => o.label);
  const options = rawLabels.length === 4 && ['A', 'B', 'C', 'D'].every(l => rawLabels.includes(l))
    ? [...draft.options].sort((a, b) => a.label.localeCompare(b.label))
    : draft.options;
  const flagsContext = examContextFlags(draft.section, draft.instruction);
  const labels = options.map(o => o.label);
  let responseType = 'text';
  if (draft.speakingSegment) {
    responseType = 'essay';
  } else if (options.length >= 2) {
    if (/\b(?:choose|select|pick)\s+(?:two|three|four|five|2|3|4|5)\s+(?:answers|options|choices|letters|statements|correct)\b|\bselect\s+all\b/i.test(`${draft.instruction} ${prompt}`)) responseType = 'multiple';
    else if ((labels.includes('T') && labels.includes('F')) || /true\s*\(?t\)?\s*(?:\/|or)\s*false/i.test(draft.instruction)) responseType = 'true-false';
    else responseType = 'choice';
  } else if (flagsContext.speaking || flagsContext.writing || /\b(?:write a paragraph|write an essay|write about|write a letter|in about \d{2,3}(?:-\d{2,3})? words)\b/i.test(prompt)) {
    responseType = 'essay';
  }
  const flags = [];
  if (flagsContext.listening) flags.push('listening-audio-unavailable');
  if (flagsContext.speaking || draft.speakingSegment) flags.push('speaking-rubric-required');
  if (responseType === 'essay') flags.push('writing-rubric-required');
  // A choice item with one option or with more than six options is not a real
  // four-option question: the transcription merged a table row or a matching
  // block into it. The options are kept exactly as stored (never capped, never
  // re-lettered) and the item is reported as ungradable rather than scored.
  // Only a choice-like item can have an incomplete or overflowing option set.
  // A word-formation gap transcribed with a stray bullet is a text item; its
  // stored answer is still usable, so it must not be rejected here (a text item
  // scored as unscorable would lose a real key).
  const choiceLike = responseType === 'choice' || responseType === 'multiple' || responseType === 'true-false';
  if (choiceLike && options.length === 1) flags.push('incomplete-options');
  if (choiceLike && options.length > 6) flags.push('option-overflow');
  if (responseType === 'choice' && options.length >= 2 && options.length < 4) {
    const sortedSet = [...new Set(labels)].sort().join('');
    if (['AC', 'AD', 'BC', 'BD', 'CD', 'ABD', 'ACD', 'BCD'].includes(sortedSet)) {
      flags.push('ocr-structural-defect');
    }
  }
  if (responseType === 'text' && (
    /^(?:bị động|chủ động|cấu trúc)\s*:|^[a-z\s+()]{2,20}:\s*[^\x00-\x7F]/i.test(prompt)
    || /^(?:despite|whose)\s*\+\s*(?:[A-Z]\s*\+)?$/i.test(prompt)
  )) {
    flags.push('ocr-structural-defect');
  }
  const identity = [examId, draft.section, draft.number, prompt, options.map(o => `${o.label}:${o.text}`).join('|')].join('\u001f');
  const id = `q-${draft.number}-${examStableHash(identity)}${occurrence > 1 ? `-d${occurrence}` : ''}`;
  return {
    id, number: draft.number, section: draft.section, prompt, instruction: draft.instruction,
    options: responseType === 'text' || responseType === 'essay' ? [] : options,
    responseType, sourceLine: draft.sourceLine, flags, extractionStatus: options.length === 1 ? 'ambiguous' : 'parsed'
  };
}
export function parseExamQuestions(markdown, examId = 'exam') {
  const segments = examAssetSegments(markdown);
  const questions = []; const identityCounts = new Map();
  for (const segment of segments) {
    if (segment.kind !== 'question' && segment.kind !== 'speaking-question') continue;
    const isSpeakingSeg = segment.kind === 'speaking-question';
    const split = isSpeakingSeg ? { questionLines: segment.lines } : examInlineAnswerSplit(segment.lines);
    const rawFlow = examFlowLines(split.questionLines, 'question');
    const flow = rawFlow.map(x => ({ ...x }));
    const isBareDecimalOpt = idx => {
      if (idx < 0 || idx >= flow.length) return null;
      const m = examQuestionMarker(flow[idx].text);
      if (!m || !m.prompt || parseExamChoiceSegments(m.prompt).options.length || /_{2,}/.test(m.prompt)
        || examSectionLabel(flow[idx].text) || examIsInstructionOnly(m.prompt)) return null;
      return m;
    };
    for (let fi = 0; fi + 1 < flow.length; fi += 1) {
      const stem = examQuestionMarker(flow[fi].text);
      if (!stem || !stem.prompt || parseExamChoiceSegments(stem.prompt).options.length) continue;
      // DOCX converter artifact 1: "1. <option A>   B. <option B>" under question N > 1
      if (stem.number > 1) {
        const inline1B = flow[fi + 1].text.match(/^\s*1\\?\.\s+(.+?)\s+((?:\*\*)?B[.):][\s\S]*)$/);
        if (inline1B) {
          flow[fi + 1] = { ...flow[fi + 1], text: `A. ${inline1B[1]}   ${inline1B[2]}` };
          continue;
        }
      }
      // DOCX converter artifact 2: 4 consecutive optionless numbered items under optionless stem
      if (fi + 4 >= flow.length) continue;
      const o1 = isBareDecimalOpt(fi + 1), o2 = isBareDecimalOpt(fi + 2), o3 = isBareDecimalOpt(fi + 3), o4 = isBareDecimalOpt(fi + 4);
      if (!o1 || !o2 || !o3 || !o4) continue;
      const base = o1.number;
      if (o2.number !== base + 1 || o3.number !== base + 2 || o4.number !== base + 3) continue;
      let confirmed = ((base - 1) % 4 === 0 && base !== stem.number + 1) || (stem.number > 4 && base < stem.number);
      if (!confirmed && stem.number === 1 && base === 1 && fi + 9 < flow.length) {
        const nextStem = examQuestionMarker(flow[fi + 5].text);
        const n1 = isBareDecimalOpt(fi + 6), n2 = isBareDecimalOpt(fi + 7), n3 = isBareDecimalOpt(fi + 8), n4 = isBareDecimalOpt(fi + 9);
        if (nextStem && nextStem.number === 2 && n1?.number === 5 && n2?.number === 6 && n3?.number === 7 && n4?.number === 8) confirmed = true;
      }
      if (confirmed) {
        const letters = ['A', 'B', 'C', 'D'];
        [o1, o2, o3, o4].forEach((opt, k) => { flow[fi + 1 + k] = { ...flow[fi + 1 + k], text: `${letters[k]}. ${opt.prompt}` }; });
        fi += 4;
      }
    }
    let section = isSpeakingSeg ? 'Speaking' : '', majorSection = '', instruction = '', instructionParts = [], draft = null;
    let recentProse = [];
    const flush = () => {
      if (!draft) return;
      const rawPrompt = examPlain(draft.parts.join(' '));
      if (!draft.options.length && !draft.clozeBlank && /^(?:[A-H]|[_\s.]+|Answers?:?|Your answers?:?|(?:Shared by Angels of\s+)?Otto Channel)$/i.test(rawPrompt)) { draft = null; return; }
      const basePrompt = rawPrompt || (draft.options.length >= 2 ? (draft.clozeContext ? `(${draft.number}) ${draft.clozeContext}` : `Blank (${draft.number}) — ${examPlain(draft.instruction || draft.section || 'Choose the best option')}`) : '');
      const baseId = [examId, draft.section, draft.number, basePrompt, draft.options.map(o => `${o.label}:${o.text}`).join('|')].join('\u001f');
      const count = (identityCounts.get(baseId) || 0) + 1; identityCounts.set(baseId, count);
      const q = examQuestionFromDraft(draft, examId, count);
      if (q.prompt) questions.push(q);
      draft = null;
    };
    const addOptions = values => {
      if (!draft) return;
      for (const option of values) {
        if (!option.text || draft.options.some(o => o.label === option.label)) continue;
        draft.options.push({ id: `choice-${option.label}`, label: option.label, text: option.text });
      }
    };
    for (const item of flow) {
      const line = item.text;
      const sectionLabel = isSpeakingSeg ? '' : examSectionLabel(line);
      const isMajorHeading = sectionLabel && /^(?:SECTION\s+[A-Z0-9IVX]+|[A-E][.):]|\d{1,2}[.):]|[IVX]{1,5}[.:])\s*(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b/i.test(sectionLabel);
      if (isMajorHeading) { flush(); majorSection = sectionLabel; section = sectionLabel; instruction = ''; instructionParts = []; recentProse = []; continue; }
      const marker = examQuestionMarker(line);
      const earlyOptions = parseExamOptionLine(line);
      if (earlyOptions.length && draft && !marker && !sectionLabel) { addOptions(earlyOptions); continue; }
      if (sectionLabel && !marker) { flush(); if (examMajorSkill(sectionLabel)) majorSection = sectionLabel; section = majorSection && majorSection !== sectionLabel && !examMajorSkill(sectionLabel) ? `${majorSection} · ${sectionLabel}` : sectionLabel; instruction = ''; instructionParts = []; recentProse = []; continue; }
      if (examQuestionInstruction(line) && !marker) { instruction = examPlain(line).slice(0, 600); instructionParts = [instruction]; continue; }
      if (!marker) {
        const plain = examPlain(line);
        if (plain.length > 25 && !parseExamOptionLine(line).length) {
          recentProse.push(plain);
          if (recentProse.length > 8) recentProse.shift();
        }
        if (draft) {
          const opts = parseExamOptionLine(line);
          if (opts.length) addOptions(opts);
          else if (!draft.options.length && draft.parts.join(' ').length < 1800) {
            if (!/^\d{1,2}[.:]\d{2}\b/.test(plain)) {
              draft.parts = draft.parts.filter(p => !/^\(\s*Question\s*ID\s*:/i.test(p.trim()));
              draft.parts.push(line);
            }
          }
          else if (draft.options.length && /^[a-z(]/.test(plain) && plain.length < 160) draft.options[draft.options.length - 1].text += ' ' + plain;
        }
        else if (!draft && instruction && instructionParts.length < 3 && !/^\d{1,2}[.:]\d{2}\b/.test(plain)) { instructionParts.push(plain); instruction = instructionParts.join(' ').slice(0, 600); }
        continue;
      }
      if (marker.number === 0 || /^(?:example|ví dụ)\b/i.test(marker.prompt)) continue;
      if (examIsInstructionOnly(marker.prompt)) { instruction = marker.prompt.slice(0, 600); instructionParts = [instruction]; continue; }
      flush();
      const inline = parseExamChoiceSegments(marker.prompt);
      const prompt = inline.prompt || (inline.options.length && !item.clozeBlank ? instruction : inline.prompt);
      let clozeContext = '';
      if (item.clozeBlank && recentProse.length) {
        const needle = new RegExp(`\\(\\s*${marker.number}\\s*\\)`);
        const hit = recentProse.find(p => needle.test(p)) || recentProse[recentProse.length - 1];
        if (hit) clozeContext = hit.slice(0, 320);
      }
      draft = { number: marker.number, section, instruction, parts: prompt ? [prompt] : [], options: [], sourceLine: item.line, clozeBlank: Boolean(item.clozeBlank), clozeContext, speakingSegment: isSpeakingSeg };
      addOptions(inline.options);
    }
    flush();
  }
  const seen = new Set();
  return questions.filter(q => { if (seen.has(q.id)) return false; seen.add(q.id); return true; }).slice(0, EXAM_PAPER_QUESTION_LIMIT);
}

function examCleanAnswerValue(raw) {
  return examPlain(raw)
    .replace(/^[.…_|\s]+|[.…_|\s]+$/g, '')
    .replace(/\s*\(cho\s+[^)]*điểm\)\s*$/i, '')
    .replace(/\s*(?:Part|Section)\s*\d+\s*:?\s*Gồm\s+\d+\s+câu.*$/i, '')
    .replace(/\s+(?:PART|SECTION|WRITING|READING|LISTENING|LEXICO)\s*\(\d+[.,]?\d*\s*(?:pts?|points?|điểm)\).*$/i, '')
    .replace(/\s+0[.,]\d+\s*(?:pts?|points?|đ|điểm)?$/i, '')
    .replace(/^Speaker\s*\d+\s*[:.-]?\s*([A-J])$/i, '$1')
    .trim();
}
function examAnswerEntries(markdown) {
  const entries = [];
  for (const segment of examAssetSegments(markdown)) {
    let answerLines = [];
    if (segment.kind === 'answer') answerLines = segment.lines;
    else if (segment.kind === 'question') answerLines = examInlineAnswerSplit(segment.lines).answerLines;
    else continue;
    const flow = examFlowLines(answerLines, 'answer');
    let section = '', majorSection = '';
    let lastEntry = null;
    for (const item of flow) {
      let line = examPlain(item.text);
      if (!line) continue;
      if (/^(?:TỔNG\s*ĐIỂM|Page\s+\d+|Trang\s+\d+|Đề thi được tải|Để xem giải thích|Nhập question ID|\d+\.\s*Điền câu trả lời.*click Submit)/i.test(line)) continue;
      if (/_{3,}/.test(item.text) && !/(?:->||→)/.test(item.text)) continue;
      if (/\bA[.):]\s+\S+.*\bB[.):]\s+\S+.*\bC[.):]\s+\S+/.test(line)) { lastEntry = null; continue; }
      const preLabel = examSectionLabel(line);
      if (preLabel && !/^\d+\s*[.):]\s*(?!(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b)/i.test(line)) {
        if (examMajorSkill(preLabel)) { majorSection = preLabel; section = preLabel; }
        else section = majorSection ? `${majorSection} · ${preLabel}` : preLabel;
        lastEntry = null; continue;
      }
      line = line.replace(/^(?:(?:[IVX]{1,5}\.\s*(?:&\s*[IVX]{1,5}\.\s*)?)|(?:\d+[.,]\d+\s*(?:point|pts?|điểm)\s*(?:\/\s*1?\s*(?:correct\s*answer|câu(?:\s*đúng)?))?)|(?:điểm\/câu|đúng))\s+/gi, '').trim();
      line = line.replace(/^(?:(?:[IVX]{1,5}\.\s*(?:&\s*[IVX]{1,5}\.\s*)?)|(?:\d+[.,]\d+)|(?:điểm\/câu|đúng))\s+/gi, '').trim();
      line = line.replace(/\s+(?:[IVX]{1,5}\.|đúng|điểm\/câu)\s*$/gi, '').trim();
      const inlinePartPrefix = line.match(/^((?:Part|Section)\s*\d+[.:]?)\s+(\d{1,3}\b.*)$/i);
      if (inlinePartPrefix) {
        const sub = inlinePartPrefix[1].trim();
        section = majorSection ? `${majorSection} · ${sub}` : sub;
        line = inlinePartPrefix[2].trim();
      }
      const label = examSectionLabel(line);
      if (label && !/^\d/.test(line) && !/^(?:[TF]|[A-J])\b/.test(line)) {
        if (examMajorSkill(label)) { majorSection = label; section = label; }
        else section = majorSection ? `${majorSection} · ${label}` : label;
        lastEntry = null; continue;
      }
      const paired = line.match(/^(\d{1,3})\s*(?:&|and)\s*(\d{1,3})\s*[.):\s]\s*(.+)$/i);
      if (paired) {
        const val = examCleanAnswerValue(paired[3].replace(/\bIN EITHER ORDER\b/gi, ''));
        if (val) {
          entries.push({ number: Number(paired[1]), section, value: val, sourceLine: item.line });
          entries.push({ number: Number(paired[2]), section, value: val, sourceLine: item.line });
          lastEntry = null; continue;
        }
      }
      const subMatches = [...line.matchAll(/(?:^|\s{2,})(\d{1,3})\.1\s+(.+?)(?=\s{2,}\d{1,3}\.1\s+|$)/g)];
      if (subMatches.length) {
        for (const sm of subMatches) {
          const val = examCleanAnswerValue(sm[2]);
          if (val) entries.push({ number: Number(sm[1]), section, value: val, sourceLine: item.line });
        }
        lastEntry = entries[entries.length - 1] || null; continue;
      }
      const errRow = line.match(/^(\d{1,2})\.\s+\d{1,3}\s+(.+?)\s{2,}(.+)$/);
      if (errRow) {
        entries.push({ number: Number(errRow[1]), section, value: `${examCleanAnswerValue(errRow[2])} -> ${examCleanAnswerValue(errRow[3])} / ${examCleanAnswerValue(errRow[3])}`, sourceLine: item.line });
        lastEntry = null; continue;
      }
      if (/^\d{1,2}[.):]\s+(?:LISTENING|PHONETICS|PRONUNCIATION|LEXICO|VOCABULARY|GRAMMAR|READING|WRITING|USE OF ENGLISH|SPEAKING|LANGUAGE)\b/i.test(line)) {
        majorSection = line.slice(0, 180); section = majorSection; lastEntry = null; continue;
      }
      const marker = /(?:^|[\s|]|(?<=[A-Za-z)]))(?:\b(?:Câu|Question|Q\.?)\s*)?(\d{1,3})\s*(?:[.):]|…+|\.{2,})(?!\d)\s*/gi;
      const matches = []; let m;
      while ((m = marker.exec(line))) matches.push({ number: Number(m[1]), start: m.index, end: marker.lastIndex });
      if (matches.length) {
        for (let i = 0; i < matches.length; i += 1) {
          const value = examCleanAnswerValue(line.slice(matches[i].end, matches[i + 1]?.start ?? line.length));
          if (!value || /^[_\s.…]+$/.test(value) || /^Nội dung đang được cập nhật/i.test(value)) { lastEntry = null; continue; }
          const e = { number: matches[i].number, section, value, sourceLine: item.line };
          entries.push(e);
          lastEntry = matches.length === 1 ? e : null;
        }
        continue;
      }
      const spaceLine = line.replace(/^\d{1,3}\s*-\s*\d{1,3}\s+/, '');
      const multiSpacePairs = [...spaceLine.matchAll(/(?:^|\s{2,})(\d{1,3})\s+([A-J]|TRUE|FALSE|T|F|[A-Za-z0-9('"][^\t|]{0,90}?)(?=\s{2,}\d{1,3}\s+|$)/gi)];
      if (multiSpacePairs.length >= 2 && multiSpacePairs.every(p => Number(p[1]) >= 1 && Number(p[1]) <= 150)) {
        for (const p of multiSpacePairs) {
          const val = examCleanAnswerValue(p[2]);
          if (val && !/^(?:point|points|pts|trang|page)\b/i.test(val)) entries.push({ number: Number(p[1]), section, value: val, sourceLine: item.line });
        }
        lastEntry = null; continue;
      }
      const singleSpace = spaceLine.match(/^(\d{1,3})\s+([A-J]|TRUE|FALSE|T|F|[A-Za-z('"][A-Za-z0-9\s/(),'’\-–—]{0,120})$/i);
      if (singleSpace && Number(singleSpace[1]) >= 1 && Number(singleSpace[1]) <= 150) {
        const val = examCleanAnswerValue(singleSpace[2]);
        if (val && !/^(?:point|points|pts|điểm|trang|page|correct)\b/i.test(val)) {
          const e = { number: Number(singleSpace[1]), section, value: val, sourceLine: item.line };
          entries.push(e); lastEntry = e; continue;
        }
      }
      if (lastEntry && lastEntry.value.length > 3 && !/^[A-J]$/.test(lastEntry.value) && line.length < 140 && !/^\(/.test(line) && !/cho.*điểm/i.test(line) && !/\b[A-D][.):]\s+\S+/.test(line)) {
        lastEntry.value = `${lastEntry.value} ${line}`.replace(/\s+/g, ' ').trim();
      } else {
        lastEntry = null;
      }
    }
  }
  const deduped = [];
  for (const e of entries) {
    if (/\b[A-D][.):]\s+\S+.*\b[B-D][.):]\s+\S+/.test(e.value)) continue;
    if (/^speaker(?:\s*\d+)?$/i.test(e.value)) continue;
    const prev = deduped[deduped.length - 1];
    if (prev && prev.number === e.number && prev.section === e.section && prev.value === e.value) continue;
    deduped.push(e);
  }
  // Reassemble 2-column answer tables flattened row-by-row (e.g. 1, 6, 2, 7, ..., 5, 10)
  // when a contiguous slice with the same section holds distinct numbers spanning a tight range.
  const ordered = [];
  let idx = 0;
  while (idx < deduped.length) {
    let end = idx + 1;
    while (end < deduped.length && deduped[end].section === deduped[idx].section) end += 1;
    const slice = deduped.slice(idx, end);
    const nums = slice.map(x => x.number);
    if (slice.length >= 4 && new Set(nums).size === slice.length && Math.max(...nums) - Math.min(...nums) < slice.length + 4) {
      slice.sort((a, b) => a.number - b.number);
      ordered.push(...slice);
    } else {
      // Check local interleaved 2-column windows inside mixed-number sections
      let k = 0;
      while (k < slice.length) {
        let matchedWin = null;
        for (let w = Math.min(30, slice.length - k); w >= 4; w -= 1) {
          const sub = slice.slice(k, k + w);
          const sNums = sub.map(x => x.number);
          if (new Set(sNums).size === w && Math.max(...sNums) - Math.min(...sNums) === w - 1) {
            const sorted = [...sub].sort((a, b) => a.number - b.number);
            if (sub.some((x, si) => x.number !== sorted[si].number)) { matchedWin = sorted; break; }
          }
        }
        if (matchedWin) { ordered.push(...matchedWin); k += matchedWin.length; }
        else { ordered.push(slice[k]); k += 1; }
      }
    }
    idx = end;
  }
  return ordered;
}
function examExpandOptionalText(text) {
  const out = new Set();
  const clean = text.trim();
  if (!clean) return [];
  out.add(clean);
  if (/\([^)]+\)/.test(clean)) {
    out.add(clean.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim());
    out.add(clean.replace(/[()]/g, '').replace(/\s+/g, ' ').trim());
  }
  return [...out].filter(Boolean);
}
const EXAM_JUNK_ANSWER = /^(?:question|answer|answers?)$|nhập\s+question\s+id|question\s+id\s+vào\s+ô\s+search|^nội dung đang được cập nhật/i;
function examOptionTextKey(text) {
  return examNormalizeText(text, 'case-whitespace-punctuation');
}
// A stored answer line often repeats the option text (optionally with the letter
// in front) or truncates it; both are recoverable without inventing anything.
function examOptionMatchesText(optionText, storedText) {
  const option = examOptionTextKey(optionText);
  const stored = examOptionTextKey(storedText);
  if (!option || !stored) return false;
  if (option === stored) return true;
  if (option.length >= 5 && stored.endsWith(option)) return true;
  return stored.length >= 6 && (option.startsWith(stored) || stored.startsWith(option));
}
function examKeyCandidates(value, question) {
  const text = examCleanAnswerValue(value);
  if (!text || EXAM_JUNK_ANSWER.test(text)) {
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'junk-value' };
  }
  const choiceLike = question?.responseType === 'choice' || question?.responseType === 'true-false'
    || question?.responseType === 'multiple' || Boolean(question?.options?.length);
  const letterWithNote = text.match(/^([A-J])\s*\([^)]+\)$/);
  const effectiveText = letterWithNote ? letterWithNote[1] : text;
  const letters = effectiveText.match(/^[A-J](?:\s*[,;&/]\s*[A-J])*$/);
  if (letters && choiceLike) {
    const ids = [...new Set(effectiveText.match(/[A-J]/g).map(l => `choice-${l}`))];
    // A letter the question does not offer cannot key it: that was one of the
    // shapes behind the 161 unanswerable items (issue #75).
    const offered = new Set((question.options || []).map(option => option.id));
    if (offered.size && !ids.every(id => offered.has(id))) {
      return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'key-not-an-option' };
    }
    return { candidates: ids, acceptedAlternatives: [], normalization: ids.length > 1 || question?.responseType === 'multiple' ? 'choice-set' : 'choice-id' };
  }
  // Several letters for a single-answer item: the letters belong to different
  // items and the stored row does not say which, so no key can be derived.
  if (/^[A-J](?:\s+[A-J]){1,}$/.test(text) && question?.responseType !== 'multiple') {
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'multiple-letters-for-single-item' };
  }
  const tfMatch = text.match(/^(?:(true|t)(?:\s*\/\s*true)?|(false|f)(?:\s*\/\s*false)?)$/i);
  if (tfMatch) {
    const isTrue = Boolean(tfMatch[1]);
    if (question?.responseType === 'true-false' || !question?.options?.length) {
      return { candidates: [isTrue ? 'true' : 'false'], acceptedAlternatives: [], normalization: 'true-false' };
    }
    const tfOpt = (question.options || []).find(o => isTrue
      ? /^(?:t|true)$/i.test(o.label) || /^(?:true)$/i.test(o.text)
      : /^(?:f|false)$/i.test(o.label) || /^(?:false)$/i.test(o.text));
    if (tfOpt) return { candidates: [tfOpt.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'tf-pair' };
  }
  if (choiceLike) {
    const lettered = text.match(/^([A-J])\s*[.):-]\s*(.+)$/);
    if (lettered) {
      const option = (question.options || []).find(o => o.label === lettered[1].toUpperCase());
      if (option && examOptionMatchesText(option.text, lettered[2])) {
        return { candidates: [option.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'option-line' };
      }
      return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'letter-with-mismatched-text' };
    }
    const exact = (question.options || []).find(o => examOptionMatchesText(o.text, text));
    if (exact) {
      return { candidates: [exact.id], acceptedAlternatives: [], normalization: 'choice-id', recovered: 'option-text' };
    }
    return { candidates: [], acceptedAlternatives: [], normalization: 'none', rejected: 'key-not-an-option' };
  }
  const rawParts = text.split(/\s*\/\s*|\s+or\s+|\s*;\s*/i).map(s => s.trim()).filter(Boolean);
  const expanded = [...new Set(rawParts.flatMap(examExpandOptionalText))];
  return {
    candidates: [expanded[0] || text],
    acceptedAlternatives: expanded.slice(1),
    normalization: (expanded[0] || text).split(/\s+/).length >= 4 ? 'case-whitespace-punctuation' : 'case-whitespace'
  };
}
function examBuildRuns(items) {
  const runs = [];
  for (const item of items) {
    const prev = runs[runs.length - 1];
    if (!prev || item.number < prev.items[prev.items.length - 1].number) {
      runs.push({ section: item.section || '', items: [item] });
    } else if (item.number === prev.items[prev.items.length - 1].number && prev.items.length > 1) {
      runs.push({ section: item.section || '', items: [item] });
    } else {
      prev.items.push(item);
    }
  }
  return runs;
}
function examEntryCompatibility(entryVal, question) {
  const text = examCleanAnswerValue(entryVal);
  if (!text || EXAM_JUNK_ANSWER.test(text)) return -4;
  const isSingleLetter = /^[A-J]$/.test(text);
  const isMultiLetter = /^[A-J](?:\s*[,;&/]\s*[A-J])+$/.test(text);
  const isTF = /^(?:true|false|t|f|yes|no|not given|ng)$/i.test(text);
  if (question.responseType === 'choice') {
    const letterNote = text.match(/^([A-J])\s*\([^)]+\)$/);
    if (letterNote) return question.options.some(o => o.label === letterNote[1]) ? 3 : 0;
    if (/^(?:t\s*\/\s*true|f\s*\/\s*false)$/i.test(text)) {
      return question.options.some(o => /^(?:t|f|true|false)$/i.test(o.label) || /^(?:true|false)$/i.test(o.text)) ? 3 : 0;
    }
    // An option letter that the question does not offer is not evidence for this
    // question at all (issue #76): it must not make the run look compatible.
    if (isSingleLetter) return question.options.some(o => o.label === text) ? 3 : 0;
    if (isMultiLetter) return 1;
    if (/^[A-J]\s*[.):-]\s*.+$/.test(text)) return question.options.some(o => o.label === text[0]) ? 2 : 0;
    return 0;
  }
  if (question.responseType === 'true-false') return (isTF || isSingleLetter) ? 3 : -1;
  if (question.responseType === 'multiple') return (isMultiLetter || isSingleLetter) ? 3 : -1;
  if (question.responseType === 'essay') return -3;
  if (isSingleLetter && /^[B-D]$/.test(text) && /\b(?:rewrite|similar meaning|second sentence|finish each)\b/i.test(`${question.instruction} ${question.prompt}`)) return -4;
  return 2;
}
function examSectionAffinity(questionSection, answerSection) {
  const qSkill = examMajorSkill(questionSection);
  const aSkill = examMajorSkill(answerSection);
  if (qSkill && aSkill && qSkill !== aSkill) return -18;
  const qs = normalize(questionSection), as = normalize(answerSection);
  if (!qs || !as) return 0;
  if (qs.includes(as) || as.includes(qs)) return 8;
  const qt = new Set(qs.split(/\s+/).filter(token => token.length > 2 && token !== 'part' && token !== 'section'));
  const at = new Set(as.split(/\s+/).filter(token => token.length > 2 && token !== 'part' && token !== 'section'));
  let shared = 0;
  for (const token of qt) if (at.has(token)) shared += 1;
  if (qSkill && aSkill && qSkill === aSkill) shared += 2;
  const qPart = qs.match(/\b(?:part|section)\s*(\d+|[ivx]+)\b/);
  const aPart = as.match(/\b(?:part|section)\s*(\d+|[ivx]+)\b/);
  if (qPart && aPart) {
    if (qPart[1] === aPart[1]) shared += 2;
    else if (!qSkill || qSkill === aSkill) return -4;
  }
  return shared > 0 ? shared * 4 : 0;
}
function examAlignQuestionEntries(questions, entries) {
  const result = new Map();
  if (!entries.length || !questions.length) return result;
  const nonEssay = questions.filter(q => q.responseType !== 'essay');
  const qRuns = examBuildRuns(nonEssay);
  const aRuns = examBuildRuns(entries);
  const qNumCounts = new Map();
  for (const q of nonEssay) qNumCounts.set(q.number, (qNumCounts.get(q.number) || 0) + 1);
  const pairAll = (qr, ar) => {
    for (const q of qr.items) {
      const compat = ar.items.filter(e => e.number === q.number && examEntryCompatibility(e.value, q) > 0);
      if (compat.length >= 1) { result.set(q.id, { entry: compat[0], all: compat }); continue; }
      const rawMatches = ar.items.filter(e => e.number === q.number && /^[A-J]$/.test(examCleanAnswerValue(e.value)));
      if (rawMatches.length >= 1 && q.responseType === 'choice') result.set(q.id, { entry: rawMatches[0], all: rawMatches });
    }
  };
  if (qRuns.length === 1 && aRuns.length === 1) {
    pairAll(qRuns[0], aRuns[0]);
    return result;
  }

  const runScore = (qr, ar) => {
    let score = 0, shared = 0;
    const aByNum = new Map();
    for (const e of ar.items) {
      if (!aByNum.has(e.number)) aByNum.set(e.number, []);
      aByNum.get(e.number).push(e);
    }
    for (const q of qr.items) {
      const candidates = aByNum.get(q.number);
      if (!candidates) continue;
      const compatible = candidates.map(e => examEntryCompatibility(e.value, q)).sort((a, b) => b - a)[0] || 0;
      // Only entries that can actually answer the question count as shared
      // evidence. A rewritten sentence cannot key a lettered choice item.
      if (compatible <= 0) continue;
      shared += 1;
      score += 4 + compatible;
    }
    if (!shared) return -Infinity;
    return score + examSectionAffinity(qr.section, ar.section);
  };

  const M = qRuns.length, K = aRuns.length;
  const rawScores = Array.from({ length: M }, (_, qi) => aRuns.map(ar => runScore(qRuns[qi], ar)));
  const scores = Array.from({ length: M }, (_, qi) => aRuns.map((_, ai) => {
    const s = rawScores[qi][ai];
    if (!Number.isFinite(s) || s <= 0) return -Infinity;
    const qPos = M > 1 ? qi / (M - 1) : 0.5;
    const aPos = K > 1 ? ai / (K - 1) : 0.5;
    return s - Math.abs(qPos - aPos) * 0.5;
  }));
  const dp = Array.from({ length: M + 1 }, () => new Float64Array(K + 1));
  const bt = Array.from({ length: M + 1 }, () => Array(K + 1).fill(null));
  for (let i = 1; i <= M; i += 1) {
    for (let j = 1; j <= K; j += 1) {
      dp[i][j] = dp[i - 1][j]; bt[i][j] = ['up'];
      if (dp[i][j - 1] > dp[i][j]) { dp[i][j] = dp[i][j - 1]; bt[i][j] = ['left']; }
      const s = scores[i - 1][j - 1];
      if (Number.isFinite(s) && s > 0) {
        const total = dp[i - 1][j - 1] + s;
        if (total > dp[i][j]) { dp[i][j] = total; bt[i][j] = ['diag', i - 1, j - 1]; }
      }
    }
  }
  let ci = M, cj = K;
  const rawPairs = [];
  const usedQ = new Set(), usedA = new Set();
  while (ci > 0 && cj > 0) {
    const step = bt[ci][cj];
    if (!step) break;
    if (step[0] === 'diag') { rawPairs.push([step[1], step[2]]); usedQ.add(step[1]); usedA.add(step[2]); ci -= 1; cj -= 1; }
    else if (step[0] === 'up') ci -= 1;
    else cj -= 1;
  }
  rawPairs.reverse();
  // Reject any pairing where an unused answer run in the same monotonic interval
  // (prevAi, nextAi) scores identically on the same question run (#76).
  const pairs = rawPairs.filter(([qi, ai], idxInPairs) => {
    const prevAi = idxInPairs > 0 ? rawPairs[idxInPairs - 1][1] : -1;
    const nextAi = idxInPairs + 1 < rawPairs.length ? rawPairs[idxInPairs + 1][1] : K;
    const chosenRaw = rawScores[qi][ai];
    const hasSlotTie = rawScores[qi].some((s, idx) => idx !== ai && idx > prevAi && idx < nextAi && !usedA.has(idx) && s >= chosenRaw);
    if (hasSlotTie) { usedQ.delete(qi); usedA.delete(ai); return false; }
    return true;
  });
  const usedNumsByA = new Map();
  const markPaired = (qi, ai) => {
    const nums = usedNumsByA.get(ai) || new Set();
    const arSub = { section: aRuns[ai].section, items: aRuns[ai].items.filter(e => !nums.has(e.number)) };
    pairAll(qRuns[qi], arSub);
    for (const q of qRuns[qi].items) {
      if (result.has(q.id)) nums.add(q.number);
    }
    usedNumsByA.set(ai, nums);
  };
  for (const [qi, ai] of pairs) markPaired(qi, ai);
  for (let qi = 0; qi < M; qi += 1) {
    if (usedQ.has(qi)) continue;
    let best = -Infinity, second = -Infinity, bestAi = -1;
    for (let ai = 0; ai < K; ai += 1) {
      const taken = usedNumsByA.get(ai);
      const arRem = taken ? { section: aRuns[ai].section, items: aRuns[ai].items.filter(e => !taken.has(e.number)) } : aRuns[ai];
      if (!arRem.items.length) continue;
      const s = runScore(qRuns[qi], arRem);
      if (!Number.isFinite(s) || s <= 0) continue;
      if (s > best) { second = best; best = s; bestAi = ai; }
      else if (s > second) second = s;
    }
    if (bestAi !== -1 && (!Number.isFinite(second) || best - second >= 4)) {
      usedQ.add(qi);
      markPaired(qi, bestAi);
    }
  }

  // Last-resort exact-number match when the question number is globally unique
  // and all matching answer entries agree on one compatible value.
  for (const q of nonEssay) {
    if (result.has(q.id)) continue;
    if ((qNumCounts.get(q.number) || 0) !== 1) continue;
    const m = entries.filter(e => e.number === q.number);
    if (!m.length) continue;
    const distinctVals = new Set(m.map(e => examCleanAnswerValue(e.value)));
    if (distinctVals.size !== 1) continue;
    if (examEntryCompatibility(m[0].value, q) <= 0) continue;
    result.set(q.id, { entry: m[0], all: m });
  }
  return result;
}
// An item can be open-ended without the protected parser typing it `essay`:
// the curated exemption is the authority (`2022/ha-noi/so` Q51 is a 250-word
// essay prompt whose wording the parser does not recognise). Every surface that
// offers essay-format input or advisory rubric feedback keys off this helper,
// so a curated open-ended item never loses the feedback it was promised.
function examIsEssayItem(question, key = null) {
  if (question?.responseType === 'essay') return true;
  const record = key || question?.answerKey || null;
  // `essayLike` is what a verification record remembers about the curated
  // exemption once a learner correction has made the item scorable again.
  return record?.essayLike === true
    || record?.exemptionCategory === 'open_ended_writing_or_speaking'
    || record?.ungradeableReason === 'essay-open-ended-exempt';
}
function examEssayRubricSpec(question) {
  const surface = `${question?.instruction || ''} ${question?.prompt || ''}`;
  const rangeMatch = surface.match(/\b(\d{2,3})\s*(?:-|–|to)\s*(\d{2,3})\s*words?\b/i);
  const singleMatch = surface.match(/\b(?:about|approximately|around|at least|no more than|minimum of)?\s*(\d{2,3})\s*words?\b/i);
  const isSpeaking = Boolean(question?.flags?.includes('speaking-rubric-required'));
  let minWords = isSpeaking ? 80 : 120, maxWords = isSpeaking ? 220 : 280;
  if (rangeMatch) { minWords = Math.max(40, Number(rangeMatch[1])); maxWords = Math.max(minWords + 20, Number(rangeMatch[2])); }
  else if (singleMatch && Number(singleMatch[1]) >= 60) { const target = Number(singleMatch[1]); minWords = Math.round(target * 0.8); maxWords = Math.round(target * 1.25); }
  const stop = new Set(['write','essay','paragraph','letter','composition','words','about','following','statement','question','topic','give','reasons','answer','include','relevant','examples','knowledge','experience','opinion','agree','disagree','extent','discuss','views','your','should','least','more','than','from','with','that','this','have','will','what','when','where','which','their','there','people','think','some','others','many','today','nowadays']);
  const keywords = [...new Set((surface.toLowerCase().match(/[a-z]{4,}/g) || []).filter(w => !stop.has(w)))].slice(0, 10);
  return {
    type: isSpeaking ? 'speaking-4-criteria-v1' : 'writing-4-criteria-v1',
    minWords, maxWords, topicKeywords: keywords,
    criteria: [
      { id: 'task_fulfillment', labelVi: 'Đáp ứng yêu cầu đề', labelEn: 'Task fulfillment', max: 0.30 },
      { id: 'organization_coherence', labelVi: 'Bố cục & mạch lạc', labelEn: 'Organization & coherence', max: 0.25 },
      { id: 'lexical_resource', labelVi: 'Vốn từ vựng', labelEn: 'Lexical resource', max: 0.25 },
      { id: 'grammatical_range_accuracy', labelVi: 'Ngữ pháp & câu', labelEn: 'Grammatical range & accuracy', max: 0.20 }
    ]
  };
}
// The rubric reports three separate things — a provisional score, how much the
// app trusts it, and whether a human should review it — because a surface-feature
// heuristic cannot certify an essay as "correct" (issue #78).
// Common English function words. Used only by the essay gibberish gate (see
// gradeExamEssayRubric). Any one of them in a 12+ word ASCII response means prose.
export const EXAM_PROSE_FUNCTION_WORDS = new Set(('a an the and or but if of to in on at by for with from as is are was were be been being '
  + 'it its this that these those i you he she we they me him her us them my your our their not no so do does did have has had '
  + 'will would can could should may might must there here what which who whom when where why how all any some each more most '
  + 'other than then also just about into over after before up down out very').split(' '));
export const EXAM_ESSAY_RUBRIC_THRESHOLDS = Object.freeze({
  correct: 0.6,
  partial: 0.25,
  // Below this share of the prompt's own topic words the response is treated as
  // not addressing the task. One hit is enough to keep a response assessable, so
  // a correct answer worded differently is never punished for paraphrase.
  templateRepeatRatio: 0.35,
  underLengthShare: 0.6
});
function examRepeatedNgramRatio(tokens, size) {
  if (tokens.length < size * 2) return 0;
  const seen = new Map();
  let repeated = 0;
  for (let i = 0; i + size <= tokens.length; i += 1) {
    const key = tokens.slice(i, i + size).join(' ');
    const count = seen.get(key) || 0;
    if (count >= 1) repeated += 1;
    seen.set(key, count + 1);
  }
  return repeated / (tokens.length - size + 1);
}
export function gradeExamEssayRubric(question, responseText, keyRecord = null) {
  const spec = keyRecord?.rubric || examEssayRubricSpec(question);
  const raw = String(responseText ?? '').trim();
  const tokens = raw.match(/[A-Za-z]+(?:'[A-Za-z]+)*/g) || [];
  const wordCount = tokens.length;
  const zero = (verdict, reason) => ({
    earnedCredit: 0, wordCount, spec, verdict, reason,
    confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW, needsReview: true,
    criteriaScores: spec.criteria.map(c => ({ ...c, earned: 0 }))
  });
  if (wordCount === 0) return zero('empty', 'empty-response');
  const lowerTokens = tokens.map(t => t.toLowerCase());
  const uniqueRatio = new Set(lowerTokens).size / Math.max(1, wordCount);
  if (wordCount < 12 || uniqueRatio < 0.2) return zero('gibberish', 'not-prose');
  // Tightened (2026-12-03): real English prose almost always contains function words.
  // A 12+ word ASCII response with none of them is a word list, not prose. Long
  // responses whose words are almost all distinct are also not prose. Non-ASCII
  // responses (for example Vietnamese with diacritics) skip the function-word test.
  const proseFunctionWords = EXAM_PROSE_FUNCTION_WORDS;
  const asciiOnly = !/[^\x00-\x7F]/.test(raw);
  if (asciiOnly && !lowerTokens.some(t => proseFunctionWords.has(t))) return zero('gibberish', 'not-prose');
  if (wordCount >= 100 && uniqueRatio >= 0.95) return zero('gibberish', 'not-prose');

  const sentences = raw.split(/[.!?]+/).map(s => s.trim()).filter(Boolean);
  const repeatRatio = examRepeatedNgramRatio(lowerTokens, 6);
  const uniqueSentenceRatio = sentences.length ? new Set(sentences.map(s => s.toLowerCase().replace(/\W+/g, ' ').trim())).size / sentences.length : 1;
  const templateLike = repeatRatio > EXAM_ESSAY_RUBRIC_THRESHOLDS.templateRepeatRatio
    || (sentences.length >= 3 && uniqueSentenceRatio < 0.6);

  // Topic relevance is judged on the prompt's own content words, matched on word
  // stems so inflected forms still count. Zero hits on a task that names real
  // topic words means the response is about something else.
  const kwList = (spec.topicKeywords || []).filter(kw => kw.length >= 4);
  const kwHits = kwList.length
    ? kwList.filter(kw => lowerTokens.some(token => token.startsWith(kw.slice(0, Math.min(5, kw.length))))).length
    : 0;
  const offTopic = kwList.length >= 3 && kwHits === 0;

  const lengthRatio = wordCount / Math.max(1, spec.minWords);
  const lengthScore = lengthRatio >= 0.85
    ? (wordCount <= spec.maxWords * 1.25 ? 1 : Math.max(0.5, 1 - (wordCount - spec.maxWords) / spec.maxWords))
    : Math.max(0, lengthRatio / 0.85);
  const keywordShare = kwList.length ? Math.min(1, kwHits / Math.min(4, kwList.length)) : 1;
  const taskScore = offTopic || templateLike
    ? 0
    : Math.min(0.30, Math.round(0.30 * (0.55 * lengthScore + 0.45 * keywordShare) * 100) / 100);

  const linkers = ['however','moreover','furthermore','therefore','consequently','addition','conclusion','instance','example','although','despite','whereas','while','firstly','secondly','finally','besides','nevertheless','because','since'];
  const linkerHits = linkers.filter(l => lowerTokens.includes(l)).length;
  const paraCount = raw.split(/\n\s*\n/).filter(Boolean).length;
  const orgRatio = Math.min(1, (Math.min(1, sentences.length / 5) * 0.5) + (Math.min(1, linkerHits / 3) * 0.35) + (paraCount >= 2 ? 0.15 : 0.05));
  const orgScore = templateLike ? 0 : Math.min(0.25, Math.round(0.25 * orgRatio * 100) / 100);

  const windowSize = Math.min(40, wordCount);
  let windowUnique = 0;
  for (let i = 0; i <= wordCount - windowSize; i += Math.max(1, Math.floor(windowSize / 2))) {
    windowUnique = Math.max(windowUnique, new Set(lowerTokens.slice(i, i + windowSize)).size / windowSize);
  }
  const longWords = lowerTokens.filter(t => t.length >= 7).length / wordCount;
  const lexRatio = Math.min(1, (Math.min(1, windowUnique / 0.68) * 0.65) + (Math.min(1, longWords / 0.18) * 0.35));
  const lexScore = templateLike ? 0 : Math.min(0.25, Math.round(0.25 * lexRatio * 100) / 100);

  const capSentences = sentences.filter(s => /^[A-Z"“'(]/.test(s)).length / Math.max(1, sentences.length);
  const subord = ['which','that','who','whose','where','when','although','though','unless','whether','provided','if','because','while','whereas'];
  const clauseHits = subord.filter(w => lowerTokens.includes(w)).length;
  const punctEnd = /[.!?]["”')]?$/.test(raw) ? 1 : 0.5;
  const gramRatio = Math.min(1, capSentences * 0.4 + Math.min(1, clauseHits / 3) * 0.4 + punctEnd * 0.2);
  const gramScore = Math.min(0.20, Math.round(0.20 * gramRatio * 100) / 100);

  const lenient = Math.min(1, Math.round((taskScore + orgScore + lexScore + gramScore) * 100) / 100);
  // Repeated/template text is not an answer: it is capped below the "partial"
  // band. A response whose topic cannot be verified is capped at the "partial"
  // band instead of being declared wrong, because a paraphrase that shares no
  // stem with the prompt is not proof of an off-topic answer.
  const earnedCredit = templateLike ? Math.min(0.2, Math.round(lenient * 0.25 * 100) / 100)
    : offTopic ? Math.min(0.25, Math.round(lenient * 0.3 * 100) / 100)
    : lenient;
  const verdict = templateLike ? 'template_not_assessable'
    : offTopic ? 'topic_not_verified'
    : wordCount < spec.minWords * EXAM_ESSAY_RUBRIC_THRESHOLDS.underLengthShare ? 'under_length'
    : 'assessable';
  return {
    earnedCredit, wordCount, spec, verdict,
    reason: verdict === 'topic_not_verified' ? 'topic-relevance-not-verified'
      : verdict === 'template_not_assessable' ? 'repeated-or-template-text'
      : verdict === 'under_length' ? 'below-required-length'
      : 'provisional-surface-rubric',
    topicKeywordHits: kwHits, topicKeywordCount: kwList.length,
    repeatedNgramRatio: Math.round(repeatRatio * 1000) / 1000,
    lengthRatio: Math.round(lengthRatio * 100) / 100,
    confidence: verdict === 'assessable' ? EXAM_CONFIDENCE_LEVELS.LOW : EXAM_CONFIDENCE_LEVELS.VERY_LOW,
    needsReview: true,
    criteriaScores: [
      { ...spec.criteria[0], earned: taskScore },
      { ...spec.criteria[1], earned: orgScore },
      { ...spec.criteria[2], earned: lexScore },
      { ...spec.criteria[3], earned: gramScore }
    ]
  };
}
function examUnusableKeyRecord({ question, record, baseLimitations, stimulusFallback, verificationStatus, reason, rawValues = [], chosen = null, confidence = 'VERY_LOW' }) {
  const labels = {
    'key-not-an-option': 'The stored answer cannot be expressed as an option of this question (it is not one of the offered ids and does not match an option text).',
    'letter-with-mismatched-text': 'The stored answer names an option letter but the text after it does not match that option, so the answer cannot be trusted.',
    'multiple-letters-for-single-item': 'The stored answer row holds several letters but the item accepts one answer; the mapping between letters and items is not recoverable from the stored text.',
    'junk-value': 'The stored answer is hosting-platform boilerplate rather than an answer.',
    'no-source-answer': 'No answer entry in the stored transcription matches this item, and the app does not guess answers.',
    'stimulus-incomplete': 'The item depends on a picture/diagram/audio that the archive does not contain, so it cannot be answered from the material shown.',
    'option-overflow': 'The transcription merged more than six options into this item (typically a table row or a matching block), so the option set is not a real question and the item is not scored.',
    'incomplete-options': 'The transcription kept only one option for this item, so the question cannot be answered as a real choice item and is not scored.',
    'ocr-structural-defect': 'The stored OCR/transcription dropped option letters or truncated the question stem, so the item cannot be reliably answered as stored and is formally exempt from scoring.'
  };
  const detail = labels[reason] || labels['no-source-answer'];
  const verification = verificationStatus || (reason === 'stimulus-incomplete' ? EXAM_ANSWER_STATUSES.INCOMPLETE : EXAM_ANSWER_STATUSES.MISSING);
  const exempt = reason !== 'no-source-answer';
  const exemptionCategory = !exempt ? null
    : reason === 'stimulus-incomplete' ? 'missing_stimulus'
    : 'structural_transcription_defect';
  return {
    questionId: question.id, number: question.number,
    verificationStatus: verification,
    sourceStatus: reason === 'stimulus-incomplete' ? EXAM_SOURCE_STATUSES.INCOMPLETE : (reason === 'no-source-answer' ? EXAM_SOURCE_STATUSES.INSUFFICIENT : EXAM_SOURCE_STATUSES.INVALID),
    confidence: stimulusFallback === 'missing_diagram_or_figure' || stimulusFallback === 'listening_audio_and_transcript_missing' ? EXAM_CONFIDENCE_LEVELS.VERY_LOW : confidence,
    stimulusFallback,
    candidates: [], acceptedAlternatives: [], normalization: 'none',
    rawAnswer: chosen?.value || null,
    rejectedCandidates: rawValues.slice(0, 6),
    ungradeableReason: reason,
    scorable: false,
    exempt,
    exemptionCategory,
    reasoning: `${detail} The item is reported as ungraded instead of being scored against a guessed answer.`,
    sources: [{ kind: 'stored-answer-entry', url: record?.source || null, locator: chosen ? `answer section, source line ${chosen.sourceLine}` : `question context, source line ${question.sourceLine}` }],
    limitations: [...baseLimitations, detail],
    checkedAt: null
  };
}

// Standalone rubric fallback used only when grading an isolated essay question
// with no stored key record at all (unit rubric evaluation).
function examRuntimeFallbackInference(question) {
  if (question?.responseType !== 'essay') return null;
  const rubric = examEssayRubricSpec(question);
  return {
    candidates: [`[${rubric.minWords}-${rubric.maxWords} words rubric]`],
    acceptedAlternatives: [], normalization: 'essay-rubric', rubric,
    reasoning: 'Scored provisionally via 4-criterion writing/speaking rubric (Task, Coherence, Lexis, Grammar).'
  };
}
export function extractExamAnswerKeys(markdown, questions, record = {}) {
  const entries = examAnswerEntries(markdown);
  const aligned = examAlignQuestionEntries(questions, entries);
  const transcript = extractExamTranscript(markdown);
  const hasTranscript = transcript.length >= 60;
  const hasImage = EXAM_HAS_IMAGE_REF.test(String(markdown ?? ''));
  const isOcr = /HTML|OCR|cần-soát/i.test(record?.quality || '');

  return questions.map(question => {
    const isListening = Boolean(question.flags?.includes('listening-audio-unavailable'));
    const stimulus = examStimulusState(question, { hasImage });
    let stimulusFallback = null;
    if (stimulus === 'missing') stimulusFallback = 'missing_diagram_or_figure';
    else if (stimulus === 'placeholder') stimulusFallback = 'visual_placeholder_only';
    else if (stimulus === 'literal-image-text') stimulusFallback = 'literal_image_text';
    else if (stimulus === 'broken') stimulusFallback = 'broken_image_reference';
    else if (isListening) stimulusFallback = hasTranscript ? 'listening_transcript_fallback' : 'listening_audio_and_transcript_missing';
    const stimulusIncomplete = stimulusFallback === 'missing_diagram_or_figure'
      || stimulusFallback === 'visual_placeholder_only'
      || stimulusFallback === 'literal_image_text'
      || stimulusFallback === 'broken_image_reference'
      || stimulusFallback === 'listening_audio_and_transcript_missing';

    const baseLimitations = ['Reposted transcription; not checked against an official primary answer key.'];
    if (isOcr) baseLimitations.push('Extracted from HTML/OCR source requiring manual layout caution.');
    if (stimulusFallback === 'listening_transcript_fallback') baseLimitations.push('Audio file is not bundled; scored using the source listening transcript fallback.');
    else if (stimulusFallback === 'listening_audio_and_transcript_missing') baseLimitations.push('Neither audio nor full listening transcript is present in the stored source; stimulus is incomplete.');
    else if (stimulusFallback === 'missing_diagram_or_figure') baseLimitations.push('Referenced figure/chart/diagram is absent in the stored source; stimulus is incomplete.');
    else if (stimulusFallback === 'visual_placeholder_only') baseLimitations.push('The transcription kept only a [Hình ...] placeholder where the figure belongs; stimulus is incomplete.');
    else if (stimulusFallback === 'literal_image_text') baseLimitations.push('The transcription kept the bare word IMAGE where the figure belongs; stimulus is incomplete.');
    else if (stimulusFallback === 'broken_image_reference') baseLimitations.push('The figure reference exists in the source but could not be loaded; stimulus is incomplete.');

    const matchInfo = aligned.get(question.id);

    // Open-ended writing/speaking essays are formally exempt from objective
    // score denominators (v1.0.0 policy), while retaining their 4-criterion
    // advisory rubric specification for self-review and learner feedback.
    if (question.responseType === 'essay') {
      const rubric = examEssayRubricSpec(question);
      const answersMeta = String(record?.answers || '');
      const claimsNoAnswer = /chưa\s*(?:lấy|có|tìm)\s*(?:được\s*)?đáp\s*án|không\s*(?:có|tìm\s*thấy)\s*đáp\s*án|no\s+answer\s+key/i.test(answersMeta);
      const hasMarkingGuide = /hướng\s*dẫn\s*chấm|barem|thang\s*điểm|marking\s+(?:guide|scheme)/i.test(answersMeta);
      const hasSourceGuide = !claimsNoAnswer && (entries.length > 0 || hasMarkingGuide);
      const sourceStatus = stimulusIncomplete ? EXAM_SOURCE_STATUSES.INCOMPLETE : EXAM_SOURCE_STATUSES.EXEMPT_ESSAY;
      const confidence = stimulusIncomplete ? EXAM_CONFIDENCE_LEVELS.VERY_LOW : EXAM_CONFIDENCE_LEVELS.LOW;
      return {
        questionId: question.id, number: question.number,
        verificationStatus: stimulusIncomplete ? EXAM_ANSWER_STATUSES.INCOMPLETE : EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
        sourceStatus, confidence, stimulusFallback,
        candidates: [`[${rubric.minWords}-${rubric.maxWords} words rubric]`],
        acceptedAlternatives: [], normalization: 'essay-rubric', rawAnswer: null, rubric,
        scorable: false,
        exempt: true,
        exemptionCategory: stimulusIncomplete ? 'missing_stimulus' : 'open_ended_writing_or_speaking',
        ungradeableReason: stimulusIncomplete ? 'stimulus-incomplete' : 'essay-open-ended-exempt',
        reasoning: 'Open-ended writing/speaking prompt is formally exempt from automated objective scoring; an advisory 4-criterion rubric (Task fulfillment 30%, Organization & coherence 25%, Lexical resource 25%, Grammatical range & accuracy 20%) is provided for self-review.',
        sources: [{ kind: hasSourceGuide ? 'transcription-rubric' : 'provisional-rubric', url: record?.source || null, locator: `essay prompt, source line ${question.sourceLine}` }],
        limitations: [...baseLimitations, 'Formally exempt from objective score denominator; advisory 4-criterion heuristic rubric does not replace human examiner marking.'],
        checkedAt: null
      };
    }

    // A question whose stimulus is absent from the archive is not scorable, no
    // matter what the answer section says (issue #79).
    if (stimulusIncomplete) {
      const rejected = matchInfo ? [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))] : [];
      return examUnusableKeyRecord({
        question, record, baseLimitations, stimulusFallback,
        verificationStatus: EXAM_ANSWER_STATUSES.INCOMPLETE,
        reason: 'stimulus-incomplete',
        rawValues: rejected,
        chosen: matchInfo?.entry || null
      });
    }

    // Structural defects that make the item unanswerable are reported, never
    // silently repaired (task: classify leftover anomalies, never invent data).
    const ocrChoppedText = isOcr && question.responseType === 'text' && !matchInfo
      && question.prompt.trim().length < 15
      && !/_{2,}|\(\s*[A-Z]{3,}\s*\)|\?|^[A-Z]{4,}$/.test(question.prompt.trim());
    const structuralDefect = question.flags?.includes('option-overflow') ? 'option-overflow'
      : question.flags?.includes('incomplete-options') ? 'incomplete-options'
      : (question.flags?.includes('ocr-structural-defect') || ocrChoppedText) ? 'ocr-structural-defect'
      : null;
    if (structuralDefect) {
      const rejected = matchInfo ? [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))] : [];
      return examUnusableKeyRecord({
        question, record, baseLimitations, stimulusFallback,
        verificationStatus: EXAM_ANSWER_STATUSES.AMBIGUOUS,
        reason: structuralDefect,
        rawValues: rejected,
        chosen: matchInfo?.entry || null
      });
    }

    if (matchInfo) {
      const chosen = matchInfo.entry;
      const distinctVals = [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))];
      const parsed = examKeyCandidates(chosen.value, question);
      if (!parsed.candidates.length) {
        return examUnusableKeyRecord({
          question, record, baseLimitations, stimulusFallback,
          verificationStatus: EXAM_ANSWER_STATUSES.INVALID,
          reason: parsed.rejected || 'key-not-an-option',
          rawValues: distinctVals,
          chosen,
          confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW
        });
      }
      const extraAlts = distinctVals.slice(1).flatMap(v => examKeyCandidates(v, question).candidates);
      const ambiguousSource = distinctVals.length > 1;
      let sourceStatus = EXAM_SOURCE_STATUSES.TRANSCRIPTION;
      if (parsed.recovered) sourceStatus = EXAM_SOURCE_STATUSES.RECONSTRUCTED;
      else if (ambiguousSource) sourceStatus = EXAM_SOURCE_STATUSES.AMBIGUOUS;
      else if (isOcr) sourceStatus = EXAM_SOURCE_STATUSES.RECONSTRUCTED;

      let confidence = EXAM_CONFIDENCE_LEVELS.MEDIUM;
      if (isOcr || ambiguousSource || stimulusFallback === 'listening_transcript_fallback' || parsed.recovered) confidence = EXAM_CONFIDENCE_LEVELS.LOW;

      return {
        questionId: question.id, number: question.number,
        verificationStatus: EXAM_ANSWER_STATUSES.TRANSCRIPTION,
        sourceStatus, confidence, stimulusFallback,
        candidates: parsed.candidates,
        acceptedAlternatives: [...new Set([...(parsed.acceptedAlternatives || []), ...extraAlts])],
        normalization: parsed.normalization,
        rawAnswer: chosen.value,
        recoveredFrom: parsed.recovered || null,
        scorable: true,
        exempt: false,
        exemptionCategory: null,
        ungradeableReason: null,
        reasoning: parsed.recovered
          ? `Recovered the option the stored answer text names (${parsed.recovered}) from the source answer line ${chosen.sourceLine}.`
          : `Extracted from source transcription answer key (line ${chosen.sourceLine}).`,
        sources: [{ kind: 'transcription', url: record?.source || null, locator: `answer section, source line ${chosen.sourceLine}` }],
        limitations: ambiguousSource ? [...baseLimitations, 'Multiple source answer candidates were reconciled provisionally.'] : baseLimitations,
        checkedAt: null
      };
    }

    // No source answer: do not accept automatically inferred hints as evidence.
    return examUnusableKeyRecord({
      question, record, baseLimitations, stimulusFallback,
      verificationStatus: EXAM_ANSWER_STATUSES.MISSING,
      reason: 'no-source-answer', rawValues: [], chosen: null
    });
  });
}
export function extractExamAnswerEntries(markdown) { return examAnswerEntries(markdown); }

function examNormalizeText(value, contract) {
  let text = String(value ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
  if (contract === 'case-whitespace-punctuation') text = text.replace(/[.,;:!?'"“”‘’()\-–—]/g, '').replace(/\s+/g, ' ').trim();
  return text;
}
function examResponseValues(question, response) {
  if (question.responseType === 'multiple') return Array.isArray(response) ? response : [];
  return typeof response === 'string' ? [response] : [];
}
function examValidateKeyRecord(question, key) {
  const candidates = Array.isArray(key?.candidates) ? key.candidates.filter(c => typeof c === 'string' && c.trim()) : [];
  if (question?.responseType === 'essay') {
    return candidates.length || key?.rubric ? { ok: true } : { ok: false, reason: 'essay-without-rubric' };
  }
  if (!candidates.length) return { ok: false, reason: 'no-answer-key' };
  if (question?.responseType === 'choice' || question?.responseType === 'multiple') {
    const ids = new Set((question.options || []).map(option => option.id));
    if (!ids.size) return { ok: false, reason: 'question-without-options' };
    return candidates.every(candidate => ids.has(candidate)) ? { ok: true } : { ok: false, reason: 'answer-is-not-an-option' };
  }
  if (question?.responseType === 'true-false') {
    const ids = new Set((question.options || []).map(option => option.id));
    const literals = new Set(['true', 'false', 't', 'f']);
    return candidates.every(candidate => ids.has(candidate) || literals.has(String(candidate).toLowerCase()))
      ? { ok: true } : { ok: false, reason: 'answer-is-not-true-or-false' };
  }
  return { ok: true };
}
export function getQuestionVerification(question, keyRecord = null) {
  const key = keyRecord || question?.answerKey || null;
  const essayRubric = examIsEssayItem(question, key) ? examEssayRubricSpec(question) : null;
  if (!key || !Object.values(EXAM_ANSWER_STATUSES).includes(key.verificationStatus)) {
    return {
      status: question?.responseType === 'essay' ? EXAM_ANSWER_STATUSES.INFERRED : EXAM_ANSWER_STATUSES.MISSING,
      verificationStatus: question?.responseType === 'essay' ? EXAM_ANSWER_STATUSES.INFERRED : EXAM_ANSWER_STATUSES.MISSING,
      sourceStatus: EXAM_SOURCE_STATUSES.INSUFFICIENT,
      confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW,
      stimulusFallback: null,
      candidates: [], acceptedAlternatives: [], normalization: 'none',
      rubric: essayRubric,
      reasoning: 'No answer key record is stored for this item. It is reported as ungraded instead of being scored against a guessed answer.',
      sources: [], limitations: ['No answer key is stored for this item; the item is not scored.'],
      provisional: true, scorable: Boolean(essayRubric), ungradeableReason: essayRubric ? null : 'no-source-answer'
    };
  }
  const status = key.verificationStatus;
  let candidates = Array.isArray(key.candidates) ? key.candidates.filter(c => typeof c === 'string' && c.trim()) : [];
  let acceptedAlternatives = Array.isArray(key.acceptedAlternatives) ? key.acceptedAlternatives : [];
  let normalization = key.normalization || 'case-whitespace';
  let rubric = key.rubric || essayRubric;
  let sourceStatus = key.sourceStatus || (
    status === EXAM_ANSWER_STATUSES.OFFICIAL ? EXAM_SOURCE_STATUSES.OFFICIAL
    : status === EXAM_ANSWER_STATUSES.CROSS_CHECKED ? EXAM_SOURCE_STATUSES.CROSS_CHECKED
    : status === EXAM_ANSWER_STATUSES.CURATED ? EXAM_SOURCE_STATUSES.CURATED
    : status === EXAM_ANSWER_STATUSES.EXEMPT_ESSAY ? EXAM_SOURCE_STATUSES.EXEMPT_ESSAY
    : status === EXAM_ANSWER_STATUSES.USER ? EXAM_SOURCE_STATUSES.USER
    : status === EXAM_ANSWER_STATUSES.AMBIGUOUS ? EXAM_SOURCE_STATUSES.AMBIGUOUS
    : status === EXAM_ANSWER_STATUSES.TRANSCRIPTION ? EXAM_SOURCE_STATUSES.TRANSCRIPTION
    : status === EXAM_ANSWER_STATUSES.INVALID ? EXAM_SOURCE_STATUSES.INVALID
    : status === EXAM_ANSWER_STATUSES.MISSING ? EXAM_SOURCE_STATUSES.INSUFFICIENT
    : EXAM_SOURCE_STATUSES.INFERRED
  );
  let confidence = key.confidence || (
    status === EXAM_ANSWER_STATUSES.OFFICIAL || status === EXAM_ANSWER_STATUSES.CROSS_CHECKED ? EXAM_CONFIDENCE_LEVELS.HIGH
    : status === EXAM_ANSWER_STATUSES.CURATED || status === EXAM_ANSWER_STATUSES.TRANSCRIPTION || status === EXAM_ANSWER_STATUSES.USER ? EXAM_CONFIDENCE_LEVELS.MEDIUM
    : EXAM_CONFIDENCE_LEVELS.LOW
  );
  const hasMissingAudio = Array.isArray(question?.flags) && question.flags.includes('listening-audio-unavailable');
  const limitations = [...(Array.isArray(key.limitations) ? key.limitations : [])];
  if (hasMissingAudio && !limitations.includes('listening-audio-unavailable')) limitations.push('listening-audio-unavailable');
  if (hasMissingAudio && status !== EXAM_ANSWER_STATUSES.USER && key.stimulusFallback !== 'listening_transcript_fallback') {
    if (!key.confidence || confidence === EXAM_CONFIDENCE_LEVELS.HIGH || confidence === EXAM_CONFIDENCE_LEVELS.MEDIUM) {
      confidence = EXAM_CONFIDENCE_LEVELS.VERY_LOW;
    }
  }
  if (key.scorable === false && (status === EXAM_ANSWER_STATUSES.EXEMPT_ESSAY || key.ungradeableReason === 'essay-open-ended-exempt')) {
    return {
      ...key,
      status: EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
      verificationStatus: EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
      sourceStatus: key.sourceStatus || EXAM_SOURCE_STATUSES.EXEMPT_ESSAY,
      confidence: key.confidence || EXAM_CONFIDENCE_LEVELS.LOW,
      candidates,
      acceptedAlternatives: [],
      normalization: 'essay-rubric',
      rubric,
      reasoning: key.reasoning || 'Open-ended writing/speaking prompt is formally exempt from automated objective scoring.',
      limitations,
      sources: key.sources || [],
      provisional: true,
      scorable: false,
      exempt: true,
      exemptionCategory: key.exemptionCategory || 'open_ended_writing_or_speaking',
      ungradeableReason: 'essay-open-ended-exempt'
    };
  }
  // The stored record must be able to answer the question that carries it.
  // A stale manifest, an entry from another section, or a value that is not an
  // option is reported as unusable instead of grading every option as wrong.
  const validity = key.scorable === false
    ? { ok: false, reason: key.ungradeableReason || 'key-not-an-option' }
    : examValidateKeyRecord(question, { candidates, rubric });
  if (!validity.ok) {
    // Distinguish "the archive has no answer" from "the archive has an answer
    // that cannot be used": both are ungraded, but only the second one holds
    // evidence worth reviewing.
    const missingKey = status === EXAM_ANSWER_STATUSES.MISSING || (key.scorable === false && key.ungradeableReason === 'no-source-answer');
    const unresolvedStatus = status === EXAM_ANSWER_STATUSES.INCOMPLETE ? EXAM_ANSWER_STATUSES.INCOMPLETE
      : status === EXAM_ANSWER_STATUSES.AMBIGUOUS ? EXAM_ANSWER_STATUSES.AMBIGUOUS
      : missingKey ? EXAM_ANSWER_STATUSES.MISSING : EXAM_ANSWER_STATUSES.INVALID;
    const reason = missingKey ? 'no-source-answer' : (key.ungradeableReason || validity.reason);
    const exempt = key.exempt !== undefined ? Boolean(key.exempt) : reason !== 'no-source-answer';
    const exemptionCategory = !exempt ? null
      : key.exemptionCategory || (reason === 'stimulus-incomplete' ? 'missing_stimulus' : 'structural_transcription_defect');
    return {
      ...key,
      status: unresolvedStatus,
      verificationStatus: unresolvedStatus,
      sourceStatus: key.sourceStatus || (missingKey ? EXAM_SOURCE_STATUSES.INSUFFICIENT : EXAM_SOURCE_STATUSES.INVALID),
      confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW,
      candidates: [], acceptedAlternatives: [], normalization: 'none',
      rubric: examIsEssayItem(question, key) ? rubric : null,
      reasoning: `The stored answer cannot answer this item (${validity.reason}); the item is reported as ungraded instead of being scored.`,
      limitations: [...limitations, `Stored key rejected: ${validity.reason}.`],
      sources: key.sources || [],
      provisional: true, scorable: false,
      exempt,
      exemptionCategory,
      ungradeableReason: reason
    };
  }
  const provisional = status !== EXAM_ANSWER_STATUSES.OFFICIAL || hasMissingAudio;
  return { ...key, status, verificationStatus: status, sourceStatus, confidence, candidates, acceptedAlternatives, normalization, rubric, reasoning: key.reasoning || null, limitations, provisional, scorable: true, exempt: false, exemptionCategory: null, ungradeableReason: null, essayLike: examIsEssayItem(question, key) };
}
export function gradeExamQuestion(question, learnerAnswer, keyRecord = null) {
  const verification = getQuestionVerification(question, keyRecord);
  const base = {
    verificationStatus: verification.status,
    sourceStatus: verification.sourceStatus,
    confidence: verification.confidence,
    stimulusFallback: verification.stimulusFallback || null,
    reasoning: verification.reasoning || null,
    provisional: verification.provisional,
    sources: verification.sources || [],
    limitations: verification.limitations || [],
    candidateAnswer: verification.candidates || [],
    officialAnswer: verification.status === EXAM_ANSWER_STATUSES.OFFICIAL ? verification.candidates : null,
    scorable: verification.scorable !== false,
    exempt: Boolean(verification.exempt),
    exemptionCategory: verification.exemptionCategory || null,
    ungradeableReason: verification.ungradeableReason || null,
    maxCredit: 1
  };
  // A verdict computed against an inferred key is not the same statement as a
  // verdict computed against a transcribed or checked one; every graded result
  // carries that distinction so no surface can print a bare "wrong" for it.
  const answerKeyInferred = verification.status === 'inferred_unverified'
    || verification.sourceStatus === EXAM_SOURCE_STATUSES.INFERRED;
  const answerKeyVerified = verification.status === EXAM_ANSWER_STATUSES.OFFICIAL
    || verification.status === EXAM_ANSWER_STATUSES.CROSS_CHECKED;
  base.answerKeyInferred = answerKeyInferred;
  base.answerKeyVerified = answerKeyVerified;
  const ungraded = reason => ({ ...base, result: 'ungraded', earnedCredit: 0, reason });
  if (!question) return ungraded('invalid-question');
  // An item the app cannot score is reported as ungraded with its reason; it is
  // never scored `incorrect`, because "we cannot tell" and "you are wrong" are
  // different statements (issues #75/#76/#79). Exempt open-ended essays still
  // attach an advisory 4-criterion rubric breakdown when answered.
  if (verification.scorable === false) {
    const reason = verification.ungradeableReason || 'no-usable-key';
    if (examIsEssayItem(question, verification) && typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim())) {
      const evaluated = gradeExamEssayRubric(question, learnerAnswer, verification);
      return {
        ...base,
        result: 'ungraded',
        earnedCredit: 0,
        reason,
        essayVerdict: evaluated.verdict,
        needsReview: true,
        rubricEvaluation: evaluated,
        advisoryRubricEvaluation: evaluated
      };
    }
    return ungraded(reason);
  }
  if (examIsEssayItem(question, verification)) {
    const answered = typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim());
    if (!answered) return ungraded('unanswered');
    if (verification.status === EXAM_ANSWER_STATUSES.USER && verification.candidates?.length && !/^\[.*rubric\]$/i.test(verification.candidates[0])) {
      const numOverride = Number(verification.candidates[0]);
      if (Number.isFinite(numOverride) && numOverride >= 0 && numOverride <= 1) {
        const credit = Math.round(numOverride * 100) / 100;
        return { ...base, result: credit >= 0.6 ? 'correct' : credit >= 0.25 ? 'partial' : 'incorrect', earnedCredit: credit, reason: 'learner-rubric-override' };
      }
      // A number outside 0..1 is not a credit: say so instead of letting the
      // essay text be scored as a template answer against a bad override.
      if (Number.isFinite(numOverride)) return ungraded('invalid-rubric-credit');
    }
    const evaluated = gradeExamEssayRubric(question, learnerAnswer, verification);
    // Off-topic and template responses are never reported as a successful
    // answer, whatever their surface score (issue #78).
    const notAnAnswer = evaluated.verdict === 'template_not_assessable' || evaluated.verdict === 'gibberish' || evaluated.verdict === 'empty';
    const unverifiedTopic = evaluated.verdict === 'topic_not_verified';
    const result = notAnAnswer ? 'incorrect'
      : unverifiedTopic ? 'partial'
      : evaluated.earnedCredit >= EXAM_ESSAY_RUBRIC_THRESHOLDS.correct ? 'correct'
      : evaluated.earnedCredit >= EXAM_ESSAY_RUBRIC_THRESHOLDS.partial ? 'partial' : 'incorrect';
    return {
      ...base,
      result,
      earnedCredit: evaluated.earnedCredit,
      reason: notAnAnswer || unverifiedTopic ? evaluated.reason : 'provisional-essay-rubric',
      confidence: evaluated.confidence || base.confidence,
      essayVerdict: evaluated.verdict,
      needsReview: evaluated.needsReview === true,
      rubricEvaluation: evaluated
    };
  }
  const values = examResponseValues(question, learnerAnswer);
  const answered = question.responseType === 'multiple' ? values.length > 0 : typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim());
  if (!answered) {
    // A response of the wrong shape (an array for a single-answer item, a string
    // for a multi-select item) is malformed, not missing: the learner is told
    // the response could not be read instead of being told they left it blank.
    const malformed = question.responseType === 'multiple'
      ? learnerAnswer !== undefined && learnerAnswer !== null && !Array.isArray(learnerAnswer)
      : Array.isArray(learnerAnswer);
    return ungraded(malformed ? 'invalid-response' : 'unanswered');
  }
  let correct = false;
  if (question.responseType === 'choice' || question.responseType === 'true-false' || question.responseType === 'multiple') {
    const valid = values.every(v => question.options.some(o => o.id === v));
    if (!valid || new Set(values).size !== values.length) return ungraded('invalid-response');
    const expected = verification.candidates;
    if (question.responseType === 'true-false') {
      // A true/false item has exactly one answer, so a response that supplies
      // both is malformed; `.some()` would otherwise score it correct.
      if (values.length !== 1) return ungraded('invalid-response');
      const map = v => ({ 'choice-T': 'true', 'choice-F': 'false', T: 'true', F: 'false', true: 'true', false: 'false' }[v] || String(v).toLowerCase());
      correct = values.map(map).some(v => expected.map(map).includes(v));
    } else if (question.responseType === 'multiple') {
      if (verification.sourceStatus === EXAM_SOURCE_STATUSES.AMBIGUOUS && values.length === 1) {
        correct = expected.includes(values[0]);
      } else {
        // "Choose two" items carry two or more correct options, so an answer that
        // finds one of them is partly right, not wrong. Credit is the share of
        // the key the learner actually selected; picking a distractor as well
        // costs that share (it can never exceed 1) but is not treated as zero.
        const got = [...new Set(values)];
        const want = [...new Set(expected)];
        const matched = got.filter(value => want.includes(value)).length;
        let credit = want.length ? matched / want.length : 0;
        // Selecting every option must not earn full credit: when the response
        // carries more choices than the key, the share of the response that is
        // right caps the credit as well.
        if (got.length > want.length) credit = Math.min(credit, matched / got.length);
        credit = Math.round(credit * 100) / 100;
        if (matched === want.length && got.length === want.length) {
          return { ...base, result: 'correct', earnedCredit: 1, reason: 'matches-key' };
        }
        if (credit > 0) {
          return {
            ...base, result: 'partial', earnedCredit: credit,
            reason: `partial-multi-select ${matched}/${want.length}`
          };
        }
        return { ...base, result: 'incorrect', earnedCredit: 0, reason: 'does-not-match-key' };
      }
    } else {
      correct = expected.includes(values[0]);
    }
  } else {
    const contract = verification.normalization || 'case-whitespace';
    const got = examNormalizeText(learnerAnswer, contract);
    const accepted = [...verification.candidates, ...(verification.acceptedAlternatives || [])].map(v => examNormalizeText(v, contract));
    correct = Boolean(got) && accepted.includes(got);
  }
  return { ...base, result: correct ? 'correct' : 'incorrect', earnedCredit: correct ? 1 : 0, reason: correct ? 'matches-key' : 'does-not-match-key' };
}
function examApplyCorrections(keys, corrections, examId) {
  const map = new Map((keys || []).map(k => [k.questionId, k]));
  for (const correction of corrections || []) {
    if (correction.examId !== examId || !map.has(correction.questionId)) continue;
    const previous = map.get(correction.questionId);
    const supplied = Array.isArray(correction.candidates) && correction.candidates.some(candidate => typeof candidate === 'string' && candidate.trim());
    // A figure/audio the archive does not hold still blocks scoring: a correct
    // answer cannot be checked against a stimulus the learner cannot see. Any
    // other missing key becomes usable once the learner supplies the answer.
    const stimulusBlocked = Boolean(previous?.stimulusFallback) && previous.stimulusFallback !== 'listening_transcript_fallback';
    const restoresKey = Boolean(supplied) && !stimulusBlocked;
    map.set(correction.questionId, {
      ...previous, ...correction,
      scorable: restoresKey ? true : Boolean(previous?.scorable),
      // A correction cannot buy a stimulus the archive does not hold, so the
      // reason has to say so instead of blaming a missing answer.
      ungradeableReason: restoresKey ? null : (stimulusBlocked ? 'stimulus-incomplete' : previous?.ungradeableReason || null),
      verificationStatus: EXAM_ANSWER_STATUSES.USER,
      sourceStatus: EXAM_SOURCE_STATUSES.USER,
      confidence: EXAM_CONFIDENCE_LEVELS.MEDIUM,
      sources: [{ kind: 'user-correction', locator: correction.note || 'learner review', url: null }],
      limitations: ['User-provided correction; not official verification.']
    });
  }
  return [...map.values()];
}
export function scoreExamSession(session, keys = [], corrections = [], examId = session?.examId || '') {
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const keyMap = new Map(examApplyCorrections(keys, corrections, examId).map(k => [k.questionId, k]));
  const seen = new Set(); const results = [];
  const summary = {
    // Mutually consistent populations. `total` is every parsed item;
    // `scorableTotal` is the grading denominator; an answered item that cannot be
    // graded is counted as answered AND ungradeable, never as unanswered and
    // never as an incorrect answer.
    total: questions.length, answered: 0, answeredScorable: 0, answeredUngradeable: 0,
    unanswered: 0, unanswerable: 0, invalidResponses: 0, graded: 0, correct: 0, partial: 0, incorrect: 0,
    incorrectKeyed: 0, incorrectInferred: 0,
    // `denominator` counts only the items this app can actually score. Items
    // without a usable key or without their stimulus are reported separately as
    // `ungradeable`, never folded into a 100% denominator (issues #75/#76/#79).
    scorableTotal: 0, ungradeable: 0, stimulusIncomplete: 0, coveragePercentage: null,
    earnedPoints: 0, denominator: 0, percentage: null, scale10: null, completionPercentage: null,
    provisional: 0, ungraded: 0, needsReview: 0, officialScore: null, scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    verification: {}, confidence: { HIGH: 0, MEDIUM: 0, LOW: 0, VERY_LOW: 0 }, sourceStatus: {},
    exemptionCategories: { missing_stimulus: 0, open_ended_writing_or_speaking: 0, structural_transcription_defect: 0 }
  };
  let earnedSum = 0;
  for (const question of questions) {
    if (!question || seen.has(question.id)) { results.push({ questionId: question?.id || null, result: 'ungraded', earnedCredit: 0, reason: 'duplicate-or-invalid-question', scorable: false }); summary.ungraded += 1; summary.ungradeable += 1; continue; }
    seen.add(question.id);
    const response = session.responses?.[question.id];
    const keyRecord = keyMap.get(question.id);
    const grade = gradeExamQuestion(question, response, keyRecord);
    if (grade.scorable === false) {
      summary.ungradeable += 1;
      if (grade.stimulusFallback) summary.stimulusIncomplete += 1;
      const exCat = grade.exemptionCategory || keyRecord?.exemptionCategory;
      if (exCat && Object.prototype.hasOwnProperty.call(summary.exemptionCategories, exCat)) {
        summary.exemptionCategories[exCat] += 1;
      }
    } else {
      summary.scorableTotal += 1;
    }
    if (grade.needsReview) summary.needsReview += 1;
    const answered = question.responseType === 'multiple'
      ? Array.isArray(response) && response.length > 0 && response.every(v => question.options.some(o => o.id === v))
      : typeof response === 'string' && Boolean(response.trim()) && (question.responseType === 'text' || question.responseType === 'essay' || question.options.some(o => o.id === response));
    if (answered) {
      summary.answered += 1;
      if (grade.scorable === false) summary.answeredUngradeable += 1;
      else summary.answeredScorable += 1;
    }
    if (grade.result === 'ungraded' && grade.reason === 'invalid-response') summary.invalidResponses += 1;
    if (grade.provisional) summary.provisional += 1;
    if (grade.result === 'correct' || grade.result === 'partial' || grade.result === 'incorrect') {
      summary.graded += 1;
      summary[grade.result] += 1;
      if (grade.result === 'incorrect') {
        if (grade.answerKeyInferred) summary.incorrectInferred += 1; else summary.incorrectKeyed += 1;
      }
      earnedSum += Number(grade.earnedCredit || 0);
    } else {
      summary.ungraded += 1;
    }
    summary.verification[grade.verificationStatus] = (summary.verification[grade.verificationStatus] || 0) + 1;
    if (grade.confidence) summary.confidence[grade.confidence] = (summary.confidence[grade.confidence] || 0) + 1;
    if (grade.sourceStatus) summary.sourceStatus[grade.sourceStatus] = (summary.sourceStatus[grade.sourceStatus] || 0) + 1;
    results.push({ questionId: question.id, ...grade, answered });
  }
  summary.denominator = summary.scorableTotal;
  // "Unanswered" means a scorable item the learner left blank — the only blank
  // count they can act on. Items that can never be graded are reported as
  // `unanswerable` instead of inflating this number.
  summary.unanswered = Math.max(0, summary.scorableTotal - summary.answeredScorable);
  summary.unanswerable = Math.max(0, summary.ungradeable - summary.answeredUngradeable);
  summary.earnedPoints = Math.round(earnedSum * 100) / 100;
  summary.percentage = summary.scorableTotal > 0 ? Math.round((summary.earnedPoints / summary.scorableTotal) * 1000) / 10 : null;
  summary.scale10 = summary.scorableTotal > 0 ? Math.round((summary.earnedPoints / summary.scorableTotal) * 1000) / 100 : null;
  // Completion of the part that can be graded. It replaces the old
  // `answeredPercentage`, which divided earned points by *every* answer and so
  // printed 0 % for a learner who answered only ungradeable items.
  summary.completionPercentage = summary.scorableTotal > 0
    ? Math.round((summary.answeredScorable / summary.scorableTotal) * 1000) / 10 : null;
  // Accuracy over the responses that could actually be graded. An answered item
  // the archive cannot score is not a wrong answer, so it never lowers this.
  summary.gradedPercentage = summary.graded > 0 ? Math.round((summary.earnedPoints / summary.graded) * 1000) / 10 : null;
  summary.coveragePercentage = summary.total > 0 ? Math.round((summary.scorableTotal / summary.total) * 1000) / 10 : null;
  summary.provisionalResult = summary.provisional > 0;
  return { summary, results };
}
export function summarizeExamPractice(session) {
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const answered = questions.filter(q => examPracticeQuestionAnswered(session, q)).length;
  return { total: questions.length, answered, unanswered: questions.length - answered };
}
export function createExamPracticeSession(examId, questions, now = Date.now()) {
  if (!examId || !Array.isArray(questions) || !questions.length) return null;
  const ids = questions.map(q => q?.id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) return null;
  return { id: String(examId), examId: String(examId), schemaVersion: EXAM_RESULT_SCHEMA_VERSION,
    questions: questions.map(q => ({ ...q, options: [...(q.options || [])] })), responses: Object.create(null),
    status: 'in-progress', submittedAt: null, currentIndex: 0, view: 'question', createdAt: now, startedAt: now };
}
export function recordExamPracticeResponse(session, questionId, response) {
  if (!session || session.status !== 'in-progress') return false;
  const question = session.questions.find(item => item.id === questionId);
  if (!question) return false;
  if (question.responseType === 'multiple') {
    if (!Array.isArray(response) || response.length > question.options.length || response.some(v => typeof v !== 'string' || !question.options.some(o => o.id === v)) || new Set(response).size !== response.length) return false;
    session.responses[questionId] = [...response]; return true;
  }
  if (typeof response !== 'string' || response.length > 20000) return false;
  if (['choice', 'true-false'].includes(question.responseType) && !question.options.some(o => o.id === response)) return false;
  session.responses[questionId] = response; return true;
}
export function submitExamPractice(session, now = Date.now()) {
  if (!session || session.status !== 'in-progress' || !Number.isFinite(now) || now < 0) return null;
  session.status = 'submitted'; session.submittedAt = now;
  return summarizeExamPractice(session);
}
export function examPracticeQuestionAnswered(session, question) {
  if (!session || !question) return false;
  const response = session.responses?.[question.id];
  if (question.responseType === 'multiple') return Array.isArray(response) && response.length > 0 && response.every(v => question.options.some(o => o.id === v));
  if (question.responseType === 'choice' || question.responseType === 'true-false') return question.options.some(o => o.id === response);
  return typeof response === 'string' && Boolean(response.trim());
}
export function examPracticeResponseLabel(session, question) {
  const response = session.responses?.[question.id];
  if (question.responseType === 'multiple') return Array.isArray(response) ? response.map(id => question.options.find(o => o.id === id)).filter(Boolean).map(o => `${o.label}. ${o.text}`).join('; ') : '';
  if (question.responseType === 'choice' || question.responseType === 'true-false') {
    const opt = question.options.find(o => o.id === response);
    return opt ? `${opt.label}. ${opt.text}` : '';
  }
  return typeof response === 'string' ? response : '';
}
export function buildExamResultJson(session, record, keys = [], corrections = [], { now = Date.now(), appVersion = APP_VERSION, id = null } = {}) {
  if (!session || session.status !== 'submitted' || !record) throw new Error('Cần phiên luyện đề đã nộp và bản đề để tạo kết quả.');
  const scored = scoreExamSession(session, keys, corrections, record.id);
  return {
    app: 'Chuyên Anh', version: appVersion, schemaVersion: EXAM_RESULT_SCHEMA_VERSION,
    exam: { id: record.id, year: record.year, province: record.province, unit: record.unit, unitLabel: record.unitLabel, contentSha256: record.contentSha256 },
    attempt: { id: id || `attempt-${session.examId}-${session.submittedAt}`, startedAt: session.startedAt || session.createdAt || now, submittedAt: session.submittedAt || now, status: 'submitted', gradingPolicy: 'scorable-only-v2', officialScore: false },
    scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    summary: scored.summary,
    questions: session.questions.map(q => ({ id: q.id, number: Number.isInteger(q.number) ? q.number : null, section: typeof q.section === 'string' ? q.section : null, prompt: q.prompt, responseType: q.responseType, options: (q.options || []).map(o => ({ id: o.id, label: o.label, text: o.text })), flags: q.flags || [], response: session.responses?.[q.id] ?? null })),
    results: scored.results,
    answerKeys: examApplyCorrections(keys, corrections, record.id),
    provenance: { source: record.source, contentSha256: record.contentSha256, quality: record.quality, note: 'Application-calculated provisional practice score over the scorable items only; NOT an official exam score. Open-ended writing/speaking prompts (with advisory 4-criterion rubrics), items missing their original picture/audio, and OCR-damaged items are formally exempt from the objective score denominator. Unanswered scorable items count as 0. Source-transcribed keys, curated domain-verified keys, and transcript-fallback listening items carry explicit sourceStatus, confidence and review disclosures.' }
  };
}
export function examResultFilename(result) {
  const safe = String(result.exam?.id || 'exam').replace(/[^a-z0-9-]/gi, '-');
  const date = new Date(result.attempt.submittedAt).toISOString().slice(0, 10);
  return `ket-qua-${safe}-${date}.json`;
}

// The single definition of a storable paper key, shared by the writer and the
// validator so the two can never disagree about what is storable.
const EXAM_PAPER_KEY_RE = /^[^\s@]{1,300}@[a-f0-9]{64}$/;
function examPaperKey(examId, contentSha256) { return `${examId}@${contentSha256}`; }
// One definition of "how long a user correction may be", used by the input
// guard, the parser, the model and the stored-history validator. Length is
// counted in Unicode code points, not UTF-16 units: a Vietnamese or emoji answer
// of 1,000 visible characters is 1,000 characters, and a `maxlength` attribute
// (which counts UTF-16 units) would silently refuse a legitimate 600-emoji
// answer while accepting 1,000 characters of a text that renders twice as long.
const EXAM_CORRECTION_CANDIDATE_LIMIT = 1000;
export function examCorrectionLength(value) { return [...String(value ?? '')].length; }
export function examCorrectionExceedsLimit(value, limit = EXAM_CORRECTION_CANDIDATE_LIMIT) {
  return examCorrectionLength(value) > limit;
}
function examClone(value) { return JSON.parse(JSON.stringify(value)); }
// Snapshot equality must not depend on property order. A paper that was exported,
// re-saved by a tool or restored from another device can carry the same questions
// and keys in a different key order; `JSON.stringify` would call that a conflict
// and the learner's own attempt would be refused for being formatted differently.
function examCanonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(examCanonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${examCanonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
// Retention keeps the newest attempts, so it must act on submission time and not
// on array position: an imported history can put a record first (a device whose
// clock runs ahead writes a later `submittedAt`), and a positional trim then
// discards the newest attempt while keeping older ones. The sort is stable.
function examOrderAttempts(attempts) {
  return attempts
    .map((attempt, index) => ({ attempt, index }))
    .sort((a, b) => (a.attempt.submittedAt - b.attempt.submittedAt) || (a.index - b.index))
    .map(entry => entry.attempt);
}
// What makes two records "the same attempt" for a merge is what the learner did:
// the paper, the responses and when they were submitted. `summary` and
// `questionResults` are derived from the responses and the corrections in force,
// so they are the *result* of an attempt, not its identity. Comparing them made a
// corrected attempt and its uncorrected copy look like two attempts with one id,
// so a learner who corrected a key on one device could no longer import their
// history on another: `conflicting-attempt`.
function examAttemptIdentity(attempt) {
  return examCanonicalJson({
    id: attempt?.id, paperKey: attempt?.paperKey, examId: attempt?.examId,
    startedAt: attempt?.startedAt, submittedAt: attempt?.submittedAt, responses: attempt?.responses
  });
}
// Deleted records are remembered, not forgotten. A tab that booted before another
// tab deleted an attempt still holds that attempt in its in-memory history and
// would merge it back as "a record this tab has never seen". A tombstone is the
// only record that can distinguish "another tab added this" from "another tab
// removed this", because both look identical from the stale tab's snapshot.
// Tombstones are ids plus a timestamp, bounded so they cannot grow without limit;
// `generation` counts whole-history clears so a reader can tell that the store was
// deliberately emptied rather than never written.
const EXAM_TOMBSTONE_LIMIT = 500;
export function emptyExamResultHistory() {
  return { schemaVersion: EXAM_HISTORY_SCHEMA_VERSION, attempts: [], papers: {}, corrections: [], generation: 0, tombstones: { attempts: [], corrections: [] } };
}
function examTombstoneIds(list) {
  return new Set((Array.isArray(list) ? list : []).map(entry => (typeof entry === 'string' ? entry : entry?.id)).filter(id => typeof id === 'string'));
}
function examAddTombstones(history, { attempts = [], corrections = [], at = Date.now() } = {}) {
  const bag = history.tombstones || (history.tombstones = { attempts: [], corrections: [] });
  for (const [field, ids] of [['attempts', attempts], ['corrections', corrections]]) {
    const known = examTombstoneIds(bag[field]);
    for (const id of ids) if (typeof id === 'string' && !known.has(id)) { bag[field].push({ id, at }); known.add(id); }
    // Newest kept when the window overflows: an old tombstone only protects a
    // record nobody has held in memory for hundreds of deletions.
    if (bag[field].length > EXAM_TOMBSTONE_LIMIT) bag[field] = bag[field].slice(-EXAM_TOMBSTONE_LIMIT);
  }
  return history;
}
// Retention and tombstone compaction, in one place because three paths (add,
// merge, persist) all enforce the same window. Keeping 500 tombstones for 50
// retained attempts means the tombstone list would outgrow the history itself.
function examPruneRetention(history) {
  history.attempts = examOrderAttempts(history.attempts || []);
  if (history.attempts.length > EXAM_RESULT_HISTORY_LIMIT) history.attempts = history.attempts.slice(-EXAM_RESULT_HISTORY_LIMIT);
  const usedPapers = new Set(history.attempts.map(attempt => attempt.paperKey));
  for (const key of Object.keys(history.papers || {})) if (!usedPapers.has(key)) delete history.papers[key];
  examPruneCorrections(history);
  const limit = Math.max(EXAM_TOMBSTONE_LIMIT, history.attempts.length * 4);
  for (const field of ['attempts', 'corrections']) {
    const bag = history.tombstones?.[field];
    if (Array.isArray(bag) && bag.length > limit) history.tombstones[field] = bag.slice(-limit);
  }
  return history;
}
function examAbsorbTombstones(target, source) {
  const bag = source?.tombstones;
  if (!bag) return target;
  examAddTombstones(target, { attempts: [...examTombstoneIds(bag.attempts)], corrections: [...examTombstoneIds(bag.corrections)] });
  target.generation = Math.max(Number(target.generation) || 0, Number(source.generation) || 0);
  return target;
}
// A record another tab deleted is not re-added by a stale tab, and the deletions
// the caller itself intends are carried forward. This is applied to the caller's
// own `next` as well as to the unseen records: a tab that never saw the Clear
// still lists the cleared attempts in its in-memory history.
function examApplyTombstones(history, tombstones) {
  const goneAttempts = examTombstoneIds(tombstones?.attempts);
  const goneCorrections = examTombstoneIds(tombstones?.corrections);
  if (!goneAttempts.size && !goneCorrections.size) return history;
  history.attempts = (history.attempts || []).filter(attempt => !goneAttempts.has(attempt?.id));
  history.corrections = (history.corrections || []).filter(correction => !goneCorrections.has(correction?.id));
  return history;
}
function examPruneCorrections(history) {
  if (!history.papers) history.papers = {};
  if (!Array.isArray(history.corrections)) history.corrections = [];
  const targets = new Set();
  for (const paper of Object.values(history.papers)) for (const key of paper.baseKeys || []) targets.add(`${paper.examId}\u001f${key.questionId}`);
  history.corrections = (history.corrections || []).filter(correction => targets.has(`${correction.examId}\u001f${correction.questionId}`));
  return history;
}
function examStoredQuestionResults(results) {
  return results.map(r => ({
    questionId: r.questionId, result: r.result, earnedCredit: Number(r.earnedCredit || 0),
    provisional: Boolean(r.provisional), verificationStatus: r.verificationStatus,
    sourceStatus: r.sourceStatus || null, confidence: r.confidence || null
  }));
}
export function createExamResultRecord(session, record, keys = [], { now = Date.now(), id = null } = {}) {
  if (!session || session.status !== 'submitted' || !record?.contentSha256) throw new Error('Invalid submitted exam result.');
  const paperKey = examPaperKey(record.id, record.contentSha256);
  // The stored key must be one the importer will accept again. `examPaperKey`
  // joins id and hash with `@`, and the validator allows no `@` inside the id, so
  // an id that contains one produced a record that could never be saved or
  // re-imported - the learner was told to "download the JSON", and that file was
  // rejected too. Refusing it here fails at the only point where the promise is
  // still true: nothing has been reported as saved yet.
  if (!EXAM_PAPER_KEY_RE.test(paperKey)) throw new Error('Invalid exam paper key.');
  // Keep the snapshot self-consistent: a key for a question the session never
  // contained would be stored and then rejected by the import validator, which
  // would make the learner's own export unrestorable. Only the questions in this
  // session can be graded anyway.
  const sessionQuestions = session.questions || [];
  const snapshotKeys = keys.filter(key => sessionQuestions.some(q => q.id === key.questionId));
  const scored = scoreExamSession(session, keys, [], record.id);
  return {
    id: id || `attempt-${examStableHash(`${record.id}:${session.submittedAt}:${JSON.stringify(session.responses)}`)}`,
    paperKey, examId: record.id, startedAt: session.startedAt || session.createdAt || now, submittedAt: session.submittedAt || now,
    responses: examClone(session.responses), scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    summary: scored.summary, questionResults: examStoredQuestionResults(scored.results),
    paper: { id: paperKey, examId: record.id, contentSha256: record.contentSha256,
      metadata: { year: record.year, province: record.province, unit: record.unit, unitLabel: record.unitLabel, source: record.source, quality: record.quality },
      questions: examClone(sessionQuestions), baseKeys: examClone(snapshotKeys) }
  };
}
function examResultAttemptScore(history, attempt) {
  const paper = history.papers[attempt.paperKey];
  if (!paper) return null;
  return scoreExamSession({ examId: attempt.examId, questions: paper.questions, responses: attempt.responses }, paper.baseKeys, history.corrections, attempt.examId);
}
function examRecomputeResultHistory(history) {
  const next = examClone(history);
  for (const attempt of next.attempts) {
    const scored = examResultAttemptScore(next, attempt);
    if (!scored) throw new Error('Missing paper snapshot.');
    attempt.scoringRuleVersion = EXAM_SCORING_RULE_VERSION;
    attempt.summary = scored.summary;
    attempt.questionResults = examStoredQuestionResults(scored.results);
  }
  return next;
}
export function addExamResult(history, attempt) {
  const next = examClone(history || emptyExamResultHistory());
  if (!attempt?.paper || attempt.paper.id !== attempt.paperKey) throw new Error('Invalid exam paper snapshot.');
  // Same rule as `createExamResultRecord`: a history that holds a key the
  // importer cannot validate is a history whose own export cannot be read back.
  // Refusing here keeps the model's promise - anything the app can build, the app
  // can also import - instead of letting the failure surface only at re-import.
  if (!EXAM_PAPER_KEY_RE.test(attempt.paperKey)) throw new Error('Invalid exam paper key.');
  if (next.attempts.some(a => a.id === attempt.id)) return next;
  const { paper, ...stored } = examClone(attempt);
  // One paper key covers every attempt of the same archive, so the snapshot that
  // was registered first is the only one that can score its attempts. Replacing
  // it with a different question set leaves the earlier answers pointing at items
  // the paper no longer holds: the history then fails its own validator and the
  // save silently drops every attempt, so the conflict has to fail loudly here.
  const known = next.papers[paper.id];
  if (known && examCanonicalJson(known) !== examCanonicalJson(paper)) throw new Error('Conflicting exam paper snapshot.');
  next.papers[paper.id] = paper;
  next.attempts = [...next.attempts, stored];
  examPruneRetention(next);
  return examRecomputeResultHistory(next);
}
/**
 * Parse what the learner typed into the correction box.
 *
 * The item is "essay-like" when the curated exemption says so, not when the
 * protected parser happened to type it `essay`: `2022/ha-noi/so` Q51 is a
 * 250-word essay prompt typed `text`, and its correction box promises 0..1
 * rubric credit. Parsing it as free text stored "0.75" as an answer string and
 * the item was then graded `incorrect` against the learner's own essay.
 */
/**
 * The individual answers a correction input carries, before any length decision.
 *
 * The limit is per *answer*, not per field: a text item accepts
 * `answer; alternative; alternative`, and checking the whole field refused two
 * perfectly valid 700-character answers as one 1,401-character input (CodeRabbit,
 * PR #85). Splitting first is what makes the rule the same in the parser, the
 * validator and the stored-history check.
 */
export function examCorrectionAnswerParts(question, input, keyRecord = null) {
  const text = String(input ?? '').trim();
  if (!question || !text) return [];
  if (question.responseType === 'choice' || question.responseType === 'multiple') {
    return text.split(/[,;\s]+/).map(part => part.trim()).filter(Boolean);
  }
  if (question.responseType === 'true-false') return [text];
  if (examIsEssayItem(question, keyRecord || question.answerKey || null)) return [text];
  return text.split(/\s*;\s*/).map(part => part.trim()).filter(Boolean);
}
/** The first part of this input that breaks the per-answer limit, or `undefined`. */
export function examCorrectionOverLimitPart(question, input, keyRecord = null) {
  return examCorrectionAnswerParts(question, input, keyRecord).find(part => examCorrectionExceedsLimit(part));
}
/**
 * What the correction input should hold after an edit: the previous value when the
 * new one breaks the per-answer limit, the new value otherwise.
 *
 * This is the input boundary, expressed as a pure function so it can be tested
 * without a DOM. The previous handler removed trailing whitespace and kept the
 * over-limit text in the field, so typing or pasting past the limit left text the
 * save would refuse - the "the input enforces it" claim was not true of the code
 * (Copilot, PR #85). Returning the previous value is what makes the refusal a
 * refusal, and it keeps the last valid text instead of discarding the learner's
 * whole answer.
 */
export function examCorrectionAcceptedInput(question, nextValue, previousValue, keyRecord = null) {
  return examCorrectionOverLimitPart(question, nextValue, keyRecord) === undefined ? nextValue : previousValue;
}
/**
 * What a refused edit restores to.
 *
 * `lastValid` is only recorded for values that pass the limit, so a *preloaded*
 * legacy over-limit correction is never in it. Falling back to `''` erased the
 * learner's whole answer on the first over-limit keystroke; the rendered value
 * (`defaultValue`) is the honest fallback (CodeRabbit, PR #85, second review).
 */
export function examCorrectionRestoreValue(lastValid, renderedValue) {
  return lastValid ?? renderedValue ?? '';
}

export function examCorrectionCandidates(question, input, keyRecord = null) {
  const text = String(input || '').trim();
  if (!text || !question) return null;
  // The 1,000-character bound belongs at the parser, not only in the store
  // validator: an over-limit answer used to parse, apply and re-score, and only
  // failed on save with a generic storage error after the learner had already
  // been told the correction was understood. It is applied per answer.
  if (examCorrectionOverLimitPart(question, text, keyRecord) !== undefined) return null;
  if (examIsEssayItem(question, keyRecord || question.answerKey || null)) {
    const val = Number(text);
    if (!Number.isFinite(val) || val < 0 || val > 1) return null;
    return { candidates: [String(Math.round(val * 100) / 100)], acceptedAlternatives: [], normalization: 'essay-rubric' };
  }
  if (question.responseType === 'true-false') {
    const v = text.toLowerCase();
    if (['t', 'true'].includes(v)) return { candidates: ['true'], normalization: 'true-false' };
    if (['f', 'false'].includes(v)) return { candidates: ['false'], normalization: 'true-false' };
    return null;
  }
  if (question.responseType === 'choice' || question.responseType === 'multiple') {
    const labels = text.split(/[,;\s]+/).map(s => s.replace(/^choice-/i, '').toUpperCase()).filter(Boolean);
    const ids = labels.map(l => `choice-${l}`);
    if (!ids.length || ids.some(id => !question.options.some(o => o.id === id))) return null;
    return { candidates: [...new Set(ids)], normalization: question.responseType === 'multiple' ? 'choice-set' : 'choice-id' };
  }
  const parts = text.split(/\s*;\s*/).map(s => s.trim()).filter(Boolean);
  return { candidates: [parts[0]], acceptedAlternatives: parts.slice(1), normalization: 'case-whitespace' };
}
/**
 * Validate one correction input the way the UI must: a reason per rejection so
 * the learner is told *why* their answer was refused, and the 1,000-character
 * limit is reported with the length that was measured.
 */
export function examCorrectionValidation(question, input, keyRecord = null) {
  const text = String(input ?? '').trim();
  if (!question) return { ok: false, reason: 'unknown-question' };
  if (!text) return { ok: false, reason: 'empty' };
  // Report the length of the answer that actually broke the rule, not of the
  // whole field: two 700-character answers fit, and telling the learner "1,401
  // characters" would name a limit they cannot see.
  const overLimit = examCorrectionOverLimitPart(question, text, keyRecord);
  if (overLimit !== undefined) {
    return { ok: false, reason: 'too-long', length: examCorrectionLength(overLimit), limit: EXAM_CORRECTION_CANDIDATE_LIMIT };
  }
  const parsed = examCorrectionCandidates(question, text, keyRecord);
  if (!parsed) return { ok: false, reason: 'does-not-match-question-type', length: examCorrectionLength(text) };
  return { ok: true, ...parsed };
}

export function applyExamKeyCorrection(history, { examId, questionId, candidates, acceptedAlternatives = [], normalization = 'case-whitespace', note = '', now = Date.now(), replace = false } = {}) {
  const next = examClone(history || emptyExamResultHistory());
  if (!Array.isArray(candidates) || !candidates.length || candidates.some(c => typeof c !== 'string' || !c.trim()) || typeof questionId !== 'string') return { ok: false, reason: 'invalid-correction', history };
  // Same bound as the parser and the stored-history validator. Applying an
  // over-limit correction here built a history whose own save failed, so the
  // learner saw a storage error for input the model had accepted.
  if (candidates.some(c => examCorrectionExceedsLimit(c.trim()))
    || (Array.isArray(acceptedAlternatives) && acceptedAlternatives.some(a => examCorrectionExceedsLimit(String(a).trim())))) {
    return { ok: false, reason: 'correction-too-long', history, limit: EXAM_CORRECTION_CANDIDATE_LIMIT };
  }
  const targetExists = Object.values(next.papers).some(paper => paper.examId === examId && paper.questions.some(q => q.id === questionId) && paper.baseKeys.some(k => k.questionId === questionId));
  if (!targetExists) return { ok: false, reason: 'unknown-correction-target', history };
  const id = `corr-${examStableHash(`${examId}:${questionId}`)}`;
  const existing = next.corrections.find(c => c.id === id);
  const correction = { id, examId, questionId, verificationStatus: EXAM_ANSWER_STATUSES.USER, sourceStatus: EXAM_SOURCE_STATUSES.USER, confidence: EXAM_CONFIDENCE_LEVELS.MEDIUM, candidates: candidates.map(c => c.trim()), acceptedAlternatives, normalization, note: String(note).slice(0, 1000), createdAt: now, sources: [{ kind: 'user-correction', locator: String(note).slice(0, 1000) || 'learner review', url: null }] };
  if (existing) {
    const same = JSON.stringify({ ...existing, createdAt: 0 }) === JSON.stringify({ ...correction, createdAt: 0 });
    if (same) return { ok: true, history: next, correction: existing };
    if (!replace) return { ok: false, reason: 'conflicting-correction', history };
    next.corrections = next.corrections.filter(c => c.id !== id);
  }
  next.corrections.push(correction);
  return { ok: true, history: examRecomputeResultHistory(next), correction };
}
export function deleteExamResult(history, attemptId) {
  const base = history || emptyExamResultHistory();
  const next = examClone(base);
  const before = next.attempts.length;
  next.attempts = next.attempts.filter(a => a.id !== attemptId);
  const used = new Set(next.attempts.map(a => a.paperKey));
  for (const key of Object.keys(next.papers)) if (!used.has(key)) delete next.papers[key];
  examPruneCorrections(next);
  // Only record a deletion that really happened: tombstoning an id that was
  // never present would block a future record that legitimately reuses the id
  // (an attempt id is derived from paper + submission time, so a repeated id
  // means the same attempt, never a new one - but the invariant is worth keeping
  // honest rather than relying on that argument).
  if (next.attempts.length === before) return next;
  const keptCorrections = new Set((next.corrections || []).map(correction => correction.id));
  const droppedCorrections = (base.corrections || []).map(correction => correction.id).filter(id => !keptCorrections.has(id));
  // A delete is a *fact*, exactly like a Clear, and it must be detectable after the
  // fact when a stale tab overwrites the store between the write and the read-back.
  // A tombstone alone does not survive that overwrite (the overwrite carries the
  // pre-delete copy, tombstones and all), so verification would see nothing wrong
  // and report the delete as successful (Copilot, PR #85). The generation counter
  // is the same monotonic marker a Clear uses; it is not pruned with the tombstones.
  next.generation = (Number(base.generation) || 0) + 1;
  return examAddTombstones(next, { attempts: [attemptId], corrections: droppedCorrections });
}
/**
 * Clear every attempt and correction the calling tab can see.
 *
 * The semantics are deliberately "delete exactly what this tab observed": the ids
 * present in `history` are tombstoned, so another tab whose snapshot predates the
 * Clear cannot resurrect them, while an attempt created after the Clear (a new id
 * this tab never saw) is untouched by the tombstones and survives the merge.
 */
export function clearExamResultHistory(history) {
  const base = history || emptyExamResultHistory();
  const cleared = emptyExamResultHistory();
  cleared.generation = (Number(base.generation) || 0) + 1;
  cleared.tombstones = examClone(base.tombstones || { attempts: [], corrections: [] });
  return examAddTombstones(cleared, {
    attempts: (base.attempts || []).map(attempt => attempt.id),
    corrections: (base.corrections || []).map(correction => correction.id)
  });
}
export function exportExamResultHistory(history) { return JSON.stringify({ app: 'Chuyên Anh', format: 'exam-result-history', ...history }, null, 2); }
function examValidQuestion(q) {
  if (!(q && typeof q.id === 'string' && q.id.length <= 160 && Number.isInteger(q.number) && typeof q.prompt === 'string' && q.prompt.length <= 20000
    && ['choice', 'multiple', 'true-false', 'text', 'essay'].includes(q.responseType) && Array.isArray(q.options) && q.options.length <= 12
    && q.options.every(o => o && typeof o.id === 'string' && typeof o.label === 'string' && typeof o.text === 'string') && Array.isArray(q.flags || []))) return false;
  // Option ids are the graded value, so a duplicate makes the answer and the
  // feedback ambiguous: two rows would share one id and the review screen would
  // print whichever of them it found first.
  const optionIds = q.options.map(option => option.id);
  if (new Set(optionIds).size !== optionIds.length) return false;
  // A selectable item with fewer than two options cannot be answered at all; the
  // shipped archive never contains one (audited over all 6,708 questions).
  if (['choice', 'multiple', 'true-false'].includes(q.responseType) && optionIds.length < 2) return false;
  return true;
}
function examValidKey(k) {
  return k && typeof k.questionId === 'string' && Object.values(EXAM_ANSWER_STATUSES).includes(k.verificationStatus)
    && Array.isArray(k.candidates) && k.candidates.length <= 20 && k.candidates.every(c => typeof c === 'string' && c.length <= 2000)
    // Alternatives are graded exactly like candidates, so they carry the same
    // type contract (arrays of strings); anything else is untyped scored data.
    && Array.isArray(k.acceptedAlternatives || [])
    && (k.acceptedAlternatives || []).every(a => typeof a === 'string' && a.length <= 2000)
    && Array.isArray(k.sources || []) && Array.isArray(k.limitations || []);
}
// Imported history is untrusted input: it arrives as a file the learner was
// asked to open. `province` and `year` are printed in the history list, so the
// paper metadata is type-checked here instead of trusting the file, and the
// renderer escapes them as a second layer. Lengths are far above the real data
// (longest source URL 187 chars) so genuine exports keep round-tripping.
const EXAM_PAPER_METADATA_TEXT_LIMIT = 500;
const EXAM_PAPER_METADATA_TEXT_FIELDS = Object.freeze(['province', 'unit', 'unitLabel', 'source', 'quality', 'answers', 'note']);
function examPaperMetadataIsValid(metadata) {
  if (metadata === undefined || metadata === null) return true;
  if (typeof metadata !== 'object' || Array.isArray(metadata)) return false;
  if (metadata.year !== undefined && metadata.year !== null
    && !(Number.isInteger(metadata.year) && metadata.year >= 1900 && metadata.year <= 2200)) return false;
  return EXAM_PAPER_METADATA_TEXT_FIELDS.every(field => {
    const value = metadata[field];
    return value === undefined || value === null
      || (typeof value === 'string' && value.length <= EXAM_PAPER_METADATA_TEXT_LIMIT);
  });
}

// How the 1,000-character rule meets history that predates it.
//
// The rule bounds *new learner input*: what the correction box accepts, what the
// parser produces and what the model will apply. It must not delete a record that
// was created legitimately under the old, unbounded rule. `schemaVersion` did not
// change when the cap was added, so a stored candidate longer than the limit is
// indistinguishable from an edited file by shape alone. The policy chosen here is
// explicit rather than silent:
//
//   * a correction carrying `legacyOverLimit: true` is accepted as **history**;
//   * an untagged over-limit candidate is rejected, because that is what new
//     input looks like;
//   * the load and import paths retry once with `allowLegacyOverLongCorrections`
//     and tag the records they rescue, so an existing store is migrated instead of
//     being reported unreadable (which would let the next save overwrite it with
//     an empty store, the exact destructive outcome this policy exists to avoid);
//   * nothing is truncated: the stored text is preserved byte for byte.
export function validateExamResultHistory(payload, { migrateLegacy = false, allowLegacyOverLongCorrections = false } = {}) {
  try {
    if (!payload || typeof payload !== 'object' || payload.schemaVersion !== EXAM_HISTORY_SCHEMA_VERSION
      || !Array.isArray(payload.attempts) || payload.attempts.length > EXAM_RESULT_HISTORY_LIMIT
      || !payload.papers || typeof payload.papers !== 'object' || Array.isArray(payload.papers)
      || !Array.isArray(payload.corrections) || payload.corrections.length > 5000) return { ok: false, reason: 'invalid-schema' };
    const history = emptyExamResultHistory();
    // `generation`/`tombstones` are additive to schema v1. A file written by any
    // earlier build has neither, so a missing field is defaulted and a present one
    // is type-checked rather than dropped - dropping it would silently un-delete
    // records the tombstone exists to keep deleted.
    if (payload.generation !== undefined && !(Number.isInteger(payload.generation) && payload.generation >= 0)) return { ok: false, reason: 'invalid-schema' };
    history.generation = payload.generation || 0;
    if (payload.tombstones !== undefined) {
      const bags = payload.tombstones;
      if (!bags || typeof bags !== 'object' || Array.isArray(bags)) return { ok: false, reason: 'invalid-schema' };
      for (const field of ['attempts', 'corrections']) {
        const list = bags[field] === undefined ? [] : bags[field];
        if (!Array.isArray(list) || list.length > EXAM_TOMBSTONE_LIMIT
          || !list.every(entry => entry && typeof entry === 'object' && typeof entry.id === 'string'
            && (entry.at === undefined || Number.isFinite(entry.at)))) return { ok: false, reason: 'invalid-schema' };
        history.tombstones[field] = list.map(entry => ({ id: entry.id, at: Number.isFinite(entry.at) ? entry.at : 0 }));
      }
    }
    const paperIds = new Set();
    for (const [key, paper] of Object.entries(payload.papers)) {
      if (paperIds.has(key) || !EXAM_PAPER_KEY_RE.test(key) || !paper || !examPaperMetadataIsValid(paper.metadata) || paper.id !== key || typeof paper.examId !== 'string' || !/^[a-f0-9]{64}$/.test(paper.contentSha256)
        || !Array.isArray(paper.questions) || !paper.questions.length || paper.questions.length > EXAM_PAPER_QUESTION_LIMIT
        || !paper.questions.every(examValidQuestion) || new Set(paper.questions.map(q => q.id)).size !== paper.questions.length
        || !Array.isArray(paper.baseKeys) || !paper.baseKeys.every(examValidKey)
        || new Set(paper.baseKeys.map(k => k.questionId)).size !== paper.baseKeys.length
        || paper.baseKeys.some(k => !paper.questions.some(q => q.id === k.questionId))) return { ok: false, reason: 'invalid-paper' };
      paperIds.add(key); history.papers[key] = examClone(paper);
    }
    const attemptIds = new Set();
    const supportedRules = new Set(['rc6-equal-weight-v1', EXAM_SCORING_RULE_VERSION]);
    for (const attempt of payload.attempts) {
      if (!attempt || typeof attempt.id !== 'string' || attemptIds.has(attempt.id) || typeof attempt.examId !== 'string'
        || !paperIds.has(attempt.paperKey) || history.papers[attempt.paperKey].examId !== attempt.examId
        || !Number.isFinite(attempt.startedAt) || !Number.isFinite(attempt.submittedAt) || attempt.submittedAt < attempt.startedAt
        || !supportedRules.has(attempt.scoringRuleVersion) || !attempt.responses || typeof attempt.responses !== 'object' || Array.isArray(attempt.responses)
        || !attempt.summary || !Array.isArray(attempt.questionResults)) return { ok: false, reason: 'invalid-attempt' };
      const paper = history.papers[attempt.paperKey];
      for (const [qid, response] of Object.entries(attempt.responses)) {
        const q = paper.questions.find(item => item.id === qid);
        if (!q) return { ok: false, reason: 'unknown-question-response' };
        const valid = q.responseType === 'multiple' ? Array.isArray(response) && response.every(v => q.options.some(o => o.id === v))
          : typeof response === 'string' && response.length <= 20000 && (!['choice', 'true-false'].includes(q.responseType) || q.options.some(o => o.id === response));
        if (!valid) return { ok: false, reason: 'invalid-response' };
      }
      attemptIds.add(attempt.id); history.attempts.push(examClone(attempt));
    }
    const correctionIds = new Set();
    for (const correction of payload.corrections) {
      if (!correction || typeof correction.id !== 'string' || correctionIds.has(correction.id) || correction.verificationStatus !== EXAM_ANSWER_STATUSES.USER
        || !Array.isArray(correction.candidates) || !correction.candidates.length
        || !correction.candidates.every(candidate => typeof candidate === 'string' && candidate.length > 0
          && (!examCorrectionExceedsLimit(candidate) || correction.legacyOverLimit === true || allowLegacyOverLongCorrections))
        || !(correction.acceptedAlternatives === undefined || (Array.isArray(correction.acceptedAlternatives)
          && correction.acceptedAlternatives.every(a => typeof a === 'string'
            && (!examCorrectionExceedsLimit(a) || correction.legacyOverLimit === true || allowLegacyOverLongCorrections))))
        || typeof correction.questionId !== 'string' || typeof correction.examId !== 'string'
        || !Number.isFinite(correction.createdAt)) return { ok: false, reason: 'invalid-correction' };
      const targetPapers = Object.values(history.papers).filter(paper => paper.examId === correction.examId);
      if (!targetPapers.some(paper => paper.questions.some(q => q.id === correction.questionId) && paper.baseKeys.some(k => k.questionId === correction.questionId))) return { ok: false, reason: 'unknown-correction-target' };
      const stored = examClone(correction);
      // Tag what the compatibility path rescued so the next save keeps accepting
      // it without the flag, and so the record states why it is longer than the
      // current input rule.
      // Alternatives are tagged by the same rule as the primary candidate: an
      // over-limit alternative used to fail validation outright, so a history that
      // predates the limit could not be read or imported at all - the opposite of
      // the compatibility policy that says tag and keep.
      if (stored.legacyOverLimit !== true && [...stored.candidates, ...(stored.acceptedAlternatives || [])].some(part => examCorrectionExceedsLimit(part))) {
        stored.legacyOverLimit = true;
      }
      correctionIds.add(stored.id); history.corrections.push(stored);
    }
    // A tombstone and a live record with the same id is a contradiction: the
    // delete happened and the record is back. Refusing it keeps the store honest
    // instead of letting a patchwork file win by ordering.
    const deadAttempts = examTombstoneIds(history.tombstones.attempts);
    const deadCorrections = examTombstoneIds(history.tombstones.corrections);
    if (history.attempts.some(attempt => deadAttempts.has(attempt.id))
      || history.corrections.some(correction => deadCorrections.has(correction.id))) return { ok: false, reason: 'tombstoned-record-present' };
    const recomputed = examRecomputeResultHistory(history);
    for (let i = 0; i < recomputed.attempts.length; i += 1) {
      if (migrateLegacy && payload.attempts[i].scoringRuleVersion === 'rc6-equal-weight-v1') continue;
      if (JSON.stringify(recomputed.attempts[i].summary) !== JSON.stringify(history.attempts[i].summary)
        || JSON.stringify(recomputed.attempts[i].questionResults) !== JSON.stringify(history.attempts[i].questionResults)) return { ok: false, reason: 'score-mismatch' };
    }
    return { ok: true, value: recomputed };
  } catch { return { ok: false, reason: 'invalid-payload' }; }
}

export function mergeExamResultHistory(local, incoming, { scoreResult = true } = {}) {
  const valid = validateExamResultHistory(incoming);
  if (!valid.ok) return valid;
  const next = examClone(local || emptyExamResultHistory());
  // Deletions are facts, additions are claims. Absorb the incoming tombstones
  // before the union so a record the other side deleted cannot come back through
  // this merge, and apply the union to what this side already holds.
  examAbsorbTombstones(next, valid.value);
  examApplyTombstones(next, next.tombstones);
  const droppedByTombstone = examApplyTombstones(valid.value, next.tombstones);
  for (const [key, paper] of Object.entries(droppedByTombstone.papers)) {
    if (next.papers[key] && examCanonicalJson(next.papers[key]) !== examCanonicalJson(paper)) return { ok: false, reason: 'conflicting-paper' };
    next.papers[key] = paper;
  }
  for (const attempt of droppedByTombstone.attempts) {
    const existing = next.attempts.find(a => a.id === attempt.id);
    if (existing && examAttemptIdentity(existing) !== examAttemptIdentity(attempt)) return { ok: false, reason: 'conflicting-attempt' };
    if (!existing) next.attempts.push(attempt);
  }
  for (const correction of droppedByTombstone.corrections) {
    const existing = next.corrections.find(c => c.id === correction.id);
    if (existing && examCanonicalJson(existing) !== examCanonicalJson(correction)) return { ok: false, reason: 'conflicting-correction' };
    if (!existing) next.corrections.push(correction);
  }
  // A union of two valid histories can exceed the window every other path
  // enforces (memory, storage, backup, import). Without this trim the merged
  // history fails validation on save, and the caller reports `storage-failed`
  // for a storage that is perfectly healthy - the learner's other device is
  // simply refused. Keep the newest attempts by submission time, which is the
  // order the history screen already assumes, and drop the papers and
  // corrections that only the dropped attempts used.
  next.attempts = examOrderAttempts(next.attempts);
  examPruneRetention(next);
  // Scoring every attempt is the expensive step and it is pure: a caller that
  // already holds a fully scored history only needs the union. `scoreResult:
  // false` is used by the merge-before-write path, which validates the result
  // before storing it, so nothing unscored can reach disk.
  return { ok: true, history: scoreResult ? examRecomputeResultHistory(next) : next };
}
/**
 * What the store really holds, without interpreting a failure as emptiness.
 *
 * `loadExamResultHistory` answers "what can this tab use", which conflates three
 * very different states: no history yet, a history this build cannot read, and a
 * storage that threw. Every writer needs that distinction - the previous code
 * turned all three into an empty history and then *wrote that empty history back*,
 * so an unreadable key (an older field, a truncated write, a quota error during
 * read) was quietly replaced by nothing. That is the failure the round-7 review
 * called out and this function exists to make impossible.
 */
export function inspectExamResultStore(storage = memorySafeStorage()) {
  let raw;
  try {
    raw = storage?.getItem(EXAM_RESULTS_KEY) ?? null;
  } catch {
    return { status: 'unreadable', history: null, reason: 'storage-read-failed' };
  }
  // Only a missing key is an empty store. `''` is a *present but unreadable* value
  // (a truncated write, a store cleared to a blank string): treating it as empty
  // let the next save overwrite it instead of refusing, which is the exact failure
  // this function exists to prevent (CodeRabbit, PR #85).
  if (raw === null || raw === undefined) return { status: 'empty', history: emptyExamResultHistory(), reason: null };
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { status: 'unreadable', history: null, reason: 'invalid-json' };
  }
  let valid = validateExamResultHistory(parsed, { migrateLegacy: true });
  if (!valid.ok && valid.reason === 'invalid-correction') {
    // Compatibility retry: the store predates the 1,000-character input rule.
    // Rescued records are tagged, never truncated, and the retry is narrow - any
    // other defect still makes the store unreadable.
    valid = validateExamResultHistory(parsed, { migrateLegacy: true, allowLegacyOverLongCorrections: true });
  }
  if (!valid.ok) return { status: 'unreadable', history: null, reason: valid.reason };
  return { status: 'present', history: valid.value, reason: null, migrated: examCanonicalJson(parsed) !== examCanonicalJson(valid.value) };
}

export function loadExamResultHistory(storage = memorySafeStorage()) {
  const inspected = inspectExamResultStore(storage);
  // Reading is best-effort in the read-only sense: an unreadable store yields an
  // empty history for display, but every writer below re-inspects and refuses to
  // overwrite a store it cannot read.
  return inspected.history || emptyExamResultHistory();
}
/**
 * Legacy synchronous writer.
 *
 * Kept for callers that predate the async API, but it must not be a way around the
 * round-8 contract: it used to validate its argument and write straight over
 * whatever the key held, so a caller could replace an unreadable store with a
 * fresh history - exactly the "treat it as empty and save" failure the async path
 * exists to prevent (Copilot, PR #85). It now refuses to write over a store it
 * cannot read. It still cannot merge or serialise; new code should use
 * `persistExamResultHistory`.
 */
export function saveExamResultHistory(history, storage = memorySafeStorage()) {
  const valid = validateExamResultHistory(history);
  if (!valid.ok) return false;
  const inspected = inspectExamResultStore(storage);
  if (inspected.status === 'unreadable') return false;
  return writeJson(storage, EXAM_RESULTS_KEY, valid.value);
}
// ---------------------------------------------------------------------------
// Exam-history persistence, round 8.
//
// The round-7 design merged with whatever the key held and then read the key back
// to repair a lost write. That is not serialisation: two tabs can both read S0,
// both write S0+x, and both read back their own value successfully - the second
// read-back confirms the first writer's attempt is gone, but only the first
// writer ever looked. A read-back can prove "my write landed"; it cannot prove
// "nobody else's write landed after mine and before my read".
//
// The fix is an explicit operation model on top of three mechanisms:
//
//  1. **Deletions are facts, additions are claims.** A delete or a Clear writes a
//     tombstone (id + time, bounded) and bumps `generation`. A stale tab that
//     still lists a deleted attempt therefore cannot resurrect it: its copy is a
//     claim, the tombstone is a fact, and the fact wins in every merge direction.
//     A record created *after* the Clear has an id no tombstone names, so it
//     survives - which is exactly the case a blanket "discard everything a stale
//     tab wrote" would get wrong.
//  2. **The read-merge-write is serialised when the browser can do it.** Web
//     Locks (`navigator.locks`) give a real mutual-exclusion primitive across
//     same-origin tabs. Where it exists the whole read/merge/write runs inside one
//     exclusive lock, which makes the operation atomic across tabs and lets a
//     successful write be trusted instead of re-verified. Where it does not exist
//     - `file://` in several engines, older browsers, a sandboxed iframe - the
//     operation runs unlocked and the guarantee is explicitly weaker: the merge
//     and the verify-and-repair pass still run, so a lost write is repaired, but
//     two writes in the same instant can still interleave. This module never
//     claims linearizability it did not get a lock for; the caller records which
//     mode it got (`mode`) and the UI/docs state it.
//  3. **Nothing is written over a store this tab cannot read.** An unreadable key
//     (invalid JSON, a newer field, a partial write) is reported as a failure
//     instead of being treated as "empty" and overwritten.
//
// Because (1) and (2) are both asynchronous - a lock is awaited, and the storage
// API is interface-compatible with the async shape the tests drive - every caller
// awaits. The function still accepts the synchronous DOM `localStorage` object and
// uses `getItem`/`setItem` directly when no lock is needed.
// ---------------------------------------------------------------------------

/**
 * The advisory lock this app takes for exam-history writes.
 *
 * `navigator.locks.request` is the only cross-tab mutual exclusion the platform
 * offers for synchronous storage. It is optional: `file://` origins have no
 * `navigator.locks` in some engines and throw `SecurityError` in others, so a
 * missing or broken API is detected once and reported, never assumed.
 */
export function examHistoryLockSupport(scope = typeof navigator === 'undefined' ? null : navigator) {
  const locks = scope?.locks;
  if (!locks || typeof locks.request !== 'function') return { available: false, reason: 'web-locks-unavailable' };
  return { available: true, reason: null };
}
const EXAM_HISTORY_LOCK = 'chuyen-anh.exam-results.v1';
const EXAM_PERSIST_ATTEMPTS = 3;

async function withExamHistoryLock(storage, run) {
  // A store the tests drive is not the DOM; the lock is a property of the
  // *context*, not of the store, so it is taken from `navigator` regardless.
  const support = examHistoryLockSupport();
  if (!support.available) {
    const result = await run();
    // `mode` says what the caller actually got. Without a lock the write is
    // verified below; with one it is trusted. Recording the mode is what keeps a
    // stronger guarantee from being claimed than was obtained.
    return { ...result, mode: 'unserialized' };
  }
  try {
    return await navigator.locks.request(EXAM_HISTORY_LOCK, { mode: 'exclusive' }, async () => {
      const result = await run();
      return { ...result, mode: 'locked' };
    });
  } catch (error) {
    // A context that advertises Web Locks and then refuses the request (opaque
    // origin, storage partitioning) must fall back to the weaker mode, not fail
    // the save: offline `file://` use is a supported context.
    if (error?.name === 'SecurityError' || error?.name === 'NotSupportedError' || error?.name === 'InvalidStateError') {
      const result = await run();
      return { ...result, mode: 'unserialized', lockError: error.name };
    }
    throw error;
  }
}

/**
 * Score an unseen record the way the tab that wrote it scored it.
 *
 * This is the round-7 "unseen-attempt score mismatch" (CodeRabbit 4537334892).
 * When another tab submits an attempt, that attempt's stored `summary` was
 * computed with *all* the corrections that existed at that moment - including
 * corrections already in this tab's `base`. The merge below deliberately builds
 * the union's correction list from what each side actually holds, and the
 * validator re-scores every attempt from `history.corrections`. If the union's
 * correction list is the caller's `next` (which may have dropped a correction the
 * other tab used), the merged attempt no longer reproduces its own summary and the
 * whole save is refused as `score-mismatch`. That refusal is what the review
 * comment describes: a healthy save turned into a failure by a correction the
 * caller already knew about.
 *
 * The rule applied here: a candidate union is valid only if every attempt in it
 * re-scores to its stored summary. The correction set is grown - never shrunk -
 * until that holds, taking corrections from the union of both sides.
 */
function examConsistencyProblem(history) {
  // A merged history is stored only if it is self-consistent: every attempt must
  // re-score from the union's own papers and corrections. Round 7 refused healthy
  // saves because it validated a *partial* payload (an unseen attempt without a
  // correction it had been scored with) instead of the union. This function is
  // applied to the union, so a correction another tab used is always present.
  try {
    const recomputed = examRecomputeResultHistory(history);
    return recomputed ? null : 'recompute-failed';
  } catch (error) {
    return error?.message || 'recompute-failed';
  }
}

/** Union two already-validated histories without re-scoring either side. */
function examUnionHistories(local, incoming) {
  const next = examClone(local || emptyExamResultHistory());
  examAbsorbTombstones(next, incoming);
  examApplyTombstones(next, next.tombstones);
  const other = examApplyTombstones(examClone(incoming || emptyExamResultHistory()), next.tombstones);
  for (const [key, paper] of Object.entries(other.papers || {})) {
    if (next.papers[key] && examCanonicalJson(next.papers[key]) !== examCanonicalJson(paper)) return { ok: false, reason: 'conflicting-paper' };
    next.papers[key] = paper;
  }
  for (const attempt of other.attempts || []) {
    const existing = next.attempts.find(candidate => candidate.id === attempt.id);
    if (existing && examAttemptIdentity(existing) !== examAttemptIdentity(attempt)) return { ok: false, reason: 'conflicting-attempt' };
    if (!existing) next.attempts.push(attempt);
  }
  for (const correction of other.corrections || []) {
    const existing = next.corrections.find(candidate => candidate.id === correction.id);
    if (existing && examCanonicalJson(existing) !== examCanonicalJson(correction)) return { ok: false, reason: 'conflicting-correction' };
    if (!existing) next.corrections.push(correction);
  }
  examPruneRetention(next);
  return { ok: true, history: next };
}

/**
 * Merge `next` (the caller's intent) with `stored` (the truth on disk).
 *
 * `base` is what this tab last saw. It is needed to tell a *removal the caller
 * intends* from a *record the caller has never seen*: both are present in
 * `stored` and absent from `next`. Records in `base` but not in `next` are
 * deletions; records in `stored` but in neither are additions by another tab.
 */
function examMergeIntent(next, base, stored) {
  // Work on a copy whose `papers` map holds only snapshots a surviving attempt
  // still needs; a delete leaves the stale snapshot behind otherwise.
  const intent = { ...next, papers: { ...(next?.papers || {}) }, attempts: [...(next?.attempts || [])] };
  next = intent;
  const baseAttemptIds = new Set((base?.attempts || []).map(attempt => attempt?.id));
  const nextAttemptIds = new Set((next?.attempts || []).map(attempt => attempt?.id));
  const baseCorrectionIds = new Set((base?.corrections || []).map(correction => correction?.id));
  const nextCorrectionIds = new Set((next?.corrections || []).map(correction => correction?.id));
  // Another tab's records: present in the store, unknown to this tab's snapshot
  // and not written by this operation.
  const unseenAttempts = (stored.attempts || []).filter(attempt => !baseAttemptIds.has(attempt.id) && !nextAttemptIds.has(attempt.id));
  // An id this tab knows but the store has *changed* since the snapshot is not this
  // tab's to overwrite: a stale save of an unrelated attempt used to replace a newer
  // stored copy, and because both sides carried the same id the two copies never met
  // in the union, so no `conflicting-attempt` was raised (Copilot, PR #85). Keep the
  // stored copy when this tab did not edit it; if this tab edited it too, that is a
  // real conflict and it is reported rather than resolved by luck.
  const baseAttemptById = new Map((base?.attempts || []).map(attempt => [attempt?.id, attempt]));
  const storedAttemptById = new Map((stored.attempts || []).map(attempt => [attempt?.id, attempt]));
  // An unseen correction is carried only when some snapshot in the union really
  // backs it (matches `examId`, holds the `questionId` and its base key). Carrying
  // one that no snapshot backs would build a history that cannot validate.
  const paperPool = { ...(stored.papers || {}), ...(next?.papers || {}) };
  const unseenCorrections = (stored.corrections || []).filter(correction =>
    !baseCorrectionIds.has(correction.id) && !nextCorrectionIds.has(correction.id)
    && examCorrectionPaperKeys(paperPool, correction).length > 0);
  // This tab's deletions, which must be tombstoned so the other tab cannot undo
  // them: in `base`, not in `next`.
  const removedAttempts = [...baseAttemptIds].filter(id => !nextAttemptIds.has(id));
  const removedCorrections = [...baseCorrectionIds].filter(id => !nextCorrectionIds.has(id));

  // A record this tab intends to delete must not bring its paper back: the
  // tombstoned attempt's snapshot is dropped before the merge, so a deletion of
  // the last attempt of a paper leaves no orphan snapshot behind.
  const removedPaperCandidates = new Set((base?.attempts || []).filter(attempt => !nextAttemptIds.has(attempt?.id)).map(attempt => attempt?.paperKey));
  const keptPaperKeys = new Set((next?.attempts || []).map(attempt => attempt?.paperKey));
  const storedPapers = { ...(stored.papers || {}) };
  for (const key of removedPaperCandidates) if (!keptPaperKeys.has(key) && !unseenAttempts.some(attempt => attempt.paperKey === key)) delete storedPapers[key];
  // A correction another tab has *edited* since this tab's snapshot is newer than
  // this tab's copy. The union kept whichever copy the caller held and then
  // verified against that same copy, so the newer edit disappeared while the save
  // reported success (CodeRabbit, PR #85). Keep the stored version when this tab
  // did not change it, and report a conflict when both sides changed it.
  const storedCorrectionById = new Map((stored.corrections || []).map(correction => [correction?.id, correction]));
  const keptCorrections = [];
  for (const correction of next?.corrections || []) {
    const storedCopy = storedCorrectionById.get(correction?.id);
    const baseCopy = (base?.corrections || []).find(candidate => candidate?.id === correction?.id);
    // A correction id comes from exam+question, so two tabs correcting the same
    // question mint the same id. If this tab's base never held that correction there
    // is no base copy to compare against, and the previous condition simply fell
    // through: the stored (other tab's) correction was dropped and this tab's copy
    // written, with the save reporting success (CodeRabbit, PR #85). Differing
    // content under one id is a conflict regardless of whether this tab knew it.
    if (storedCopy && !baseCopy && examCanonicalJson(storedCopy) !== examCanonicalJson(correction)) {
      return { ok: false, reason: 'conflicting-correction' };
    }
    if (storedCopy && baseCopy && examCanonicalJson(storedCopy) !== examCanonicalJson(baseCopy)) {
      if (examCanonicalJson(correction) !== examCanonicalJson(baseCopy)) return { ok: false, reason: 'conflicting-correction' };
      keptCorrections.push(storedCopy);
      continue;
    }
    keptCorrections.push(correction);
  }
  const keptAttempts = [];
  for (const attempt of next?.attempts || []) {
    const baseCopy = baseAttemptById.get(attempt?.id);
    const storedCopy = storedAttemptById.get(attempt?.id);
    // Only a record this tab actually carries from its snapshot can be stale; a
    // record created by this operation has no base copy and is always this tab's.
    //
    // An attempt is immutable in its *identity* (paper, timestamps, responses):
    // re-scoring changes the derived summary, never the answers. So a stored copy
    // whose identity moved is not a newer edit to adopt and not something to
    // overwrite - it is a different record wearing the same id (a concurrent
    // import, a hand-edited store). Adopting it made the substituted attempt the
    // learner's own saved result; overwriting it lost the other writer's data.
    // Both are wrong, so it is reported.
    if (baseCopy && storedCopy && examAttemptIdentity(storedCopy) !== examAttemptIdentity(baseCopy)) {
      return { ok: false, reason: 'conflicting-attempt', id: attempt?.id };
    }
    keptAttempts.push(attempt);
  }
  const merged = examUnionHistories({ ...next, attempts: keptAttempts, corrections: keptCorrections }, { ...emptyExamResultHistory(), papers: storedPapers, attempts: unseenAttempts, corrections: unseenCorrections, generation: stored.generation, tombstones: stored.tombstones });
  if (!merged.ok) return merged;
  examAddTombstones(merged.history, { attempts: removedAttempts, corrections: removedCorrections });
  // Delete-wins is right for records this tab merely *carried* from its snapshot.
  // It is wrong for a claim this operation introduced or changed: if another tab
  // deleted the attempt while this tab was editing a correction, the tombstone
  // filtered the correction out and the call still returned success, so the UI
  // reported a saved correction that was never stored (Copilot, PR #85). Such a
  // filtered claim is a conflict to report, not a silent deletion to absorb.
  const tombstonedByOthers = {
    attempts: examTombstoneIds({ attempts: merged.history.tombstones.attempts }).size
      ? new Set((merged.history.tombstones.attempts || []).map(entry => entry.id)) : new Set(),
    corrections: new Set((merged.history.tombstones.corrections || []).map(entry => entry.id))
  };
  const claimLost = [...(next?.attempts || []), ...(next?.corrections || [])].find(record => {
    const isAttempt = Object.prototype.hasOwnProperty.call(record || {}, 'summary');
    const tombstoned = isAttempt ? tombstonedByOthers.attempts.has(record.id) : tombstonedByOthers.corrections.has(record.id);
    if (!tombstoned) return false;
    const baseCopy = isAttempt ? baseAttemptById.get(record.id) : (base?.corrections || []).find(c => c?.id === record.id);
    const same = isAttempt
      ? (baseCopy && examAttemptIdentity(baseCopy) === examAttemptIdentity(record))
      : (baseCopy && examCanonicalJson(baseCopy) === examCanonicalJson(record));
    // Carried unchanged from the snapshot => the delete legitimately wins. New or
    // edited here => this tab's claim is being discarded, which the caller must know.
    return !same;
  });
  if (claimLost) return { ok: false, reason: 'tombstoned-claim', id: claimLost.id };
  examApplyTombstones(merged.history, merged.history.tombstones);
  // The union keeps the newest 50 attempts; pruning can drop the paper a kept
  // correction targets, and the tombstone list can outgrow the data.
  examPruneRetention(merged.history);
  // Re-score from the union before it is ever validated or written: the union's
  // correction list can change an attempt's score (that is the whole point of
  // merging a correction), so the stored summaries are recomputed once here
  // rather than left to disagree with the record they belong to.
  const recomputed = examRecomputeResultHistory(merged.history);
  const consistent = validateExamResultHistory(recomputed);
  if (!consistent.ok) return { ok: false, reason: consistent.reason };
  return { ok: true, history: consistent.value };
}

/**
 * Write the store, verify it, and repair a lost write.
 *
 * Verification is not a substitute for a lock; it is a cheaper guarantee that
 * catches the unlocked case. It compares identity, corrections and paper
 * snapshots, because an id that survived while its content changed is a loss.
 */
async function examineHistoryWriteConflict(written, stored) {
  // A lost *Clear* writes no attempt and no correction, so every check below is
  // blind to it: a stale tab overwrites the cleared store with its pre-Clear copy,
  // the resurrection check finds no tombstones (the overwrite removed them) and the
  // call returns success while deleted attempts are visible again. The generation
  // counter is the one value such an overwrite cannot match, and it is not pruned
  // (CodeRabbit, PR #85).
  if ((Number(stored?.generation) || 0) !== (Number(written?.generation) || 0)) {
    return { reason: 'generation-mismatch', id: String(Number(stored?.generation) || 0) };
  }
  const storedById = new Map((stored.attempts || []).map(attempt => [attempt?.id, attempt]));
  const lostAttempt = (written.attempts || []).find(attempt => {
    const found = storedById.get(attempt?.id);
    if (!found) return true;
    if (examAttemptIdentity(found) !== examAttemptIdentity(attempt)) return true;
    return JSON.stringify(found.summary || {}) !== JSON.stringify(attempt.summary || {});
  });
  if (lostAttempt) return { reason: 'lost-attempt', id: lostAttempt.id };
  const storedCorrections = new Map((stored.corrections || []).map(correction => [correction?.id, correction]));
  const lostCorrection = (written.corrections || []).find(correction => {
    const found = storedCorrections.get(correction?.id);
    if (!found) return true;
    return JSON.stringify(found) !== JSON.stringify(correction);
  });
  if (lostCorrection) return { reason: 'lost-correction', id: lostCorrection.id };
  const lostPaper = Object.entries(written.papers || {}).find(([key, paper]) => {
    const found = stored.papers?.[key];
    if (!found) return true;
    return examCanonicalJson(found) !== examCanonicalJson(paper);
  });
  if (lostPaper) return { reason: 'lost-paper', id: lostPaper[0] };
  // The inverse conflict: a record this operation deleted came back. Without this
  // the repair loop happily adopted a resurrected attempt, because it only looked
  // for records that vanished.
  const resurrected = examTombstoneIds(stored.tombstones?.attempts).size
    ? [...examTombstoneIds(stored.tombstones.attempts)].find(id => (stored.attempts || []).some(attempt => attempt.id === id))
    : undefined;
  if (resurrected) return { reason: 'resurrected-attempt', id: resurrected };
  return null;
}

/**
 * Which paper snapshots actually back a correction?
 *
 * A paper key is `${examId}@${contentSha256}`, so one exam can have several
 * snapshots in the history once the archived content changes. A correction is
 * addressed by `examId`+`questionId`, and only a snapshot that *contains* the
 * question **and** its base key can make the correction meaningful. The round-7
 * code took the first snapshot with a matching `examId`, so when the first
 * snapshot predated the corrected question the correction was carried without its
 * snapshot and the partial history failed validation as
 * `unknown-correction-target` - a healthy save refused as a data error.
 *
 * This returns every backing key, never "the first plausible one": with two
 * content versions backing the same question the correction legitimately applies
 * to both, and both snapshots must be carried.
 */
export function examCorrectionPaperKeys(papers, correction) {
  return Object.entries(papers || {})
    .filter(([, paper]) => paper && paper.examId === correction?.examId
      && (paper.questions || []).some(question => question.id === correction?.questionId)
      && (paper.baseKeys || []).some(key => key.questionId === correction?.questionId))
    .map(([key]) => key);
}

/**
 * Persist an exam-history mutation.
 *
 * Resolves to the history the store holds on success, or `false` when the write
 * could not be made or confirmed. **Never** resolves to a history when the store
 * is known to be missing this operation's records: the caller marks a submission
 * saved on any truthy result, so a partial success is a lie.
 *
 * Returned object shape (see `persistExamHistory`): `{ ok, history, mode, reason }`.
 */
export async function persistExamResultHistory(next, base, storage = memorySafeStorage(), options = {}) {
  // `next` is this tab's intent and may be momentarily inconsistent with the
  // store in ways the merge resolves (a deleted attempt takes its paper with it).
  // Validating it standalone would refuse exactly the case the merge exists to
  // handle - a snapshot the caller holds differing from the one another tab wrote
  // is a conflict to report, not an invalid intent. The *union* is validated
  // before anything is written, which is what keeps partial data out of storage.
  if (!next || typeof next !== 'object') return { ok: false, history: null, reason: 'invalid-next', mode: 'none' };
  return withExamHistoryLock(storage, async () => {
    const inspected = inspectExamResultStore(storage);
    if (inspected.status === 'unreadable') {
      // Never write over a store this tab cannot read. A different tab (or a
      // future build) may hold records that would be destroyed by "treat it as
      // empty and save".
      return { ok: false, history: null, reason: `store-${inspected.reason}`, mode: 'none' };
    }
    const stored = inspected.history;
    const baseHistory = base || emptyExamResultHistory();
    let written = null;
    let lastReason = null;
    let current = stored;
    for (let attempt = 0; attempt < EXAM_PERSIST_ATTEMPTS; attempt += 1) {
      // A store whose generation is *older* than the one this tab already saw has
      // lost a Clear: a stale tab wrote its pre-Clear copy back, replacing the
      // cleared store (and, with it, the tombstones that would have blocked the
      // resurrection). No post-write check can see this - the overwrite happened
      // before this call - and merging would silently re-adopt the deleted
      // attempts. Report it instead; the learner can re-clear or re-import.
      if ((Number(current?.generation) || 0) < (Number(baseHistory?.generation) || 0)) {
        return { ok: false, history: null, reason: 'lost-clear', mode: 'none' };
      }
      const merged = examMergeIntent(next, baseHistory, current);
      if (!merged.ok) return { ok: false, history: null, reason: merged.reason, mode: 'none' };
      // The union must reproduce every stored summary from its own correction
      // list. Growing the correction set from the store (which is what the union
      // already does) is the fix for the unseen-attempt mismatch; this assertion
      // is what keeps a future refactor from silently reintroducing it.
      if (examConsistencyProblem(merged.history)) return { ok: false, history: null, reason: 'score-mismatch', mode: 'none' };
      written = merged.history;
      if (!writeJson(storage, EXAM_RESULTS_KEY, written)) return { ok: false, history: null, reason: 'storage-write-failed', mode: 'none' };
      const after = inspectExamResultStore(storage);
      if (after.status === 'unreadable') { lastReason = `store-${after.reason}`; break; }
      const conflict = await examineHistoryWriteConflict(written, after.history);
      if (!conflict) return { ok: true, history: after.history, mode: 'verified' };
      // Someone else wrote between our write and our read. Merge again from the
      // latest state and retry; the tombstones make the retry safe.
      lastReason = conflict.reason;
      current = after.history;
    }
    return { ok: false, history: null, reason: lastReason || 'unconfirmed', mode: 'unconfirmed' };
  });
}

export async function importExamResultHistory(rawText, storage = memorySafeStorage()) {
  if (typeof rawText !== 'string' || new TextEncoder().encode(rawText).length > EXAM_IMPORT_MAX_BYTES) return { ok: false, reason: 'too-large-or-invalid' };
  let payload; try { payload = JSON.parse(rawText); } catch { return { ok: false, reason: 'invalid-json' }; }
  let valid = validateExamResultHistory(payload);
  if (!valid.ok && valid.reason === 'invalid-correction') valid = validateExamResultHistory(payload, { allowLegacyOverLongCorrections: true });
  if (!valid.ok) return valid;
  // An import is a write like any other: it takes the same lock, refuses a store
  // it cannot read, and lets tombstones win so an old backup cannot resurrect a
  // record the learner deleted on this device.
  return withExamHistoryLock(storage, async () => {
    const inspected = inspectExamResultStore(storage);
    if (inspected.status === 'unreadable') return { ok: false, reason: `store-${inspected.reason}` };
    // An import is an explicit restore: the learner chose this file. Tombstones
    // keep a *stale tab* from resurrecting data, not the owner from restoring a
    // backup, so the records the file actually carries are un-tombstoned - and
    // nothing else is. Without this, "Clear all" followed by "Import" would
    // silently import nothing, which is a data-loss shaped bug in the opposite
    // direction.
    const restored = examClone(inspected.history);
    const incomingAttempts = new Set(valid.value.attempts.map(attempt => attempt.id));
    const incomingCorrections = new Set(valid.value.corrections.map(correction => correction.id));
    for (const field of ['attempts', 'corrections']) {
      const carried = field === 'attempts' ? incomingAttempts : incomingCorrections;
      restored.tombstones[field] = (restored.tombstones[field] || []).filter(entry => !carried.has(entry.id));
    }
    // Correction ids are derived from exam+question, so a backup and a later edit
    // share one. Keeping the stored copy made the union answer
    // `conflicting-correction` and the import fail, i.e. the backup the learner
    // chose could not be restored (CodeRabbit, PR #85). Only ids the file carries
    // are replaced; every other stored correction is left untouched.
    restored.corrections = (restored.corrections || []).filter(correction => !incomingCorrections.has(correction.id));
    const merged = examUnionHistories(restored, valid.value);
    if (!merged.ok) return merged;
    const recomputed = examRecomputeResultHistory(merged.history);
    const consistent = validateExamResultHistory(recomputed);
    if (!consistent.ok) return { ok: false, reason: consistent.reason };
    if (!writeJson(storage, EXAM_RESULTS_KEY, consistent.value)) return { ok: false, reason: 'storage-failed' };
    const after = inspectExamResultStore(storage);
    if (after.status === 'unreadable') return { ok: false, reason: `store-${after.reason}` };
    if (await examineHistoryWriteConflict(consistent.value, after.history)) return { ok: false, reason: 'unconfirmed' };
    return { ok: true, history: after.history };
  });
}

function sanitizeExamAttempt(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || typeof value.id !== 'string' || !value.id
    || typeof value.examId !== 'string' || !value.examId
    || !EXAM_STATUSES.has(value.status)
    || !['elapsed', 'countdown'].includes(value.timerMode)
    || !Number.isFinite(value.startedAt) || value.startedAt < 0
    || !Number.isFinite(value.updatedAt) || value.updatedAt < value.startedAt
    || typeof value.notes !== 'string') return null;
  if (value.timerMode === 'countdown'
    && (!Number.isInteger(value.durationSeconds) || value.durationSeconds < 60 || value.durationSeconds > 21_600)) return null;
  if (value.timerMode === 'elapsed' && value.durationSeconds !== null) return null;
  if (value.status === 'in-progress' && value.completedAt !== null) return null;
  if (value.status !== 'in-progress' && (!Number.isFinite(value.completedAt) || value.completedAt < value.startedAt)) return null;
  return {
    id: value.id.slice(0, 100),
    examId: value.examId,
    status: value.status,
    timerMode: value.timerMode,
    durationSeconds: value.timerMode === 'countdown' ? value.durationSeconds : null,
    startedAt: value.startedAt,
    updatedAt: value.updatedAt,
    completedAt: value.completedAt,
    notes: value.notes.slice(0, EXAM_NOTES_LIMIT)
  };
}

export function loadExamHistory(storage = memorySafeStorage()) {
  const raw = readJson(storage, EXAM_HISTORY_KEY, []);
  if (!Array.isArray(raw)) return [];
  return raw.slice(-EXAM_HISTORY_LIMIT).map(sanitizeExamAttempt).filter(Boolean);
}

export function saveExamHistory(attempts, storage = memorySafeStorage()) {
  if (!Array.isArray(attempts)) return false;
  const clean = attempts.slice(-EXAM_HISTORY_LIMIT).map(sanitizeExamAttempt);
  if (clean.some(attempt => !attempt)) return false;
  return writeJson(storage, EXAM_HISTORY_KEY, clean);
}

export function createExamAttempt(examId, timerMode = 'elapsed', durationMinutes = null, now = Date.now(), random = Math.random()) {
  if (typeof examId !== 'string' || !examId || !['elapsed', 'countdown'].includes(timerMode)
    || !Number.isFinite(now) || now < 0) throw new Error('Không thể tạo phiên luyện đề hợp lệ.');
  const durationSeconds = timerMode === 'countdown' ? Number(durationMinutes) * 60 : null;
  if (timerMode === 'countdown' && (!Number.isInteger(Number(durationMinutes)) || durationSeconds < 60 || durationSeconds > 21_600)) {
    throw new Error('Thời lượng luyện tập do bạn chọn phải từ 1 đến 360 phút.');
  }
  return {
    id: `exam-${Math.floor(now)}-${String(random).slice(2, 10)}`,
    examId,
    status: 'in-progress',
    timerMode,
    durationSeconds,
    startedAt: now,
    updatedAt: now,
    completedAt: null,
    notes: ''
  };
}

export function updateExamAttempt(attempts, id, changes, now = Date.now()) {
  if (!Array.isArray(attempts) || !changes || typeof changes !== 'object' || Array.isArray(changes)) return attempts;
  return attempts.map(attempt => {
    if (attempt.id !== id) return attempt;
    const next = { ...attempt, ...changes, updatedAt: now };
    return sanitizeExamAttempt(next) || attempt;
  });
}

export function examClockState(attempt, now = Date.now()) {
  const elapsed = Math.max(0, Math.floor((now - attempt.startedAt) / 1000));
  const countdown = attempt.timerMode === 'countdown';
  const remaining = countdown ? Math.max(0, attempt.durationSeconds - elapsed) : null;
  const displayed = countdown ? remaining : elapsed;
  const hours = Math.floor(displayed / 3600);
  const minutes = Math.floor((displayed % 3600) / 60);
  const seconds = displayed % 60;
  const label = hours > 0
    ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
    : `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
  return { elapsed, remaining, label, expired: countdown && remaining === 0 };
}


export async function createApp(root) {
  let loaded;
  try {
    loaded = await loadVocabulary();
  } catch (error) {
    root.innerHTML = `<main class="layout" style="display:block"><div class="error"><strong>Không thể đọc dữ liệu từ vựng</strong><span>${escapeHtml(error.message)}</span><br><button class="btn primary" id="retry" style="margin-top:14px">Tải lại trang</button><p style="margin:12px 0 0;font-size:.75rem">Dữ liệu nằm trong chính file HTML. Hãy tải lại trang; nếu lỗi vẫn còn, cần khôi phục bản HTML hợp lệ.</p></div></main>`;
    root.querySelector('#retry')?.addEventListener('click', () => location.reload());
    return;
  }

  // Rows that share another headword's root are kept in the data as an audit
  // record but are not headwords: the app shows and schedules only active rows.
  const familyHeadOf = familyHeadMap(loaded.data);
  const vocabulary = loaded.data.filter(entry => !entry.familyHead);
  // `vocabulary` stays the full headword list: IDs, stored progress, backups and
  // search must survive curation. `deck` is what the app teaches and counts.
  const archivedIds = new Set(vocabulary.filter(isArchivedEntry).map(entry => entry.id));
  const deck = vocabulary.filter(entry => !archivedIds.has(entry.id));
  const deckIds = new Set(deck.map(entry => entry.id));
  // Every learning consumer draws from this view. The CEFR filter only narrows
  // which rows a session may pick; it never edits a row, a progress record or a
  // schedule, so switching levels back restores exactly the previous pool.
  // v1.0.0: the view is sense-level — each in-scope entry carries only its
  // in-scope senses, so prompts, options, distractors, answers and badges all
  // use the sense-specific CEFR context and an excluded level cannot leak.
  const cefrDeck = () => filterVocabularySensesByCefr(deck, cefrSelection);
  const cefrLevelCounts = () => countVocabularyByCefr(deck);
  const cefrSenseCounts = () => countSensesByCefr(deck);
  // The phrase bank is a second, independent data source. A damaged phrase block
  // must not stop the flashcard app from booting; it is reported in its own view.
  let phraseBank = { data: [], version: '' };
  let phraseBankError = '';
  try {
    phraseBank = await loadPhrases();
  } catch (error) {
    phraseBankError = error.message;
  }
  const phrases = phraseBank.data;
  const validIds = new Set(vocabulary.map(entry => entry.id));
  const storage = memorySafeStorage();
  let language = loadLanguage(storage);
  let progress = ensureProgress(foldFamilyProgress(loadProgress(storage), familyHeadOf), vocabulary);
  let prefs = loadPrefs(storage);
  let favorites = new Set([...foldFamilyIds(loadFavorites(storage), familyHeadOf)].filter(id => validIds.has(id)));
  let history = loadHistory(storage);
  let streak = loadStreak(storage);
  // Separate, versioned stores: none of these can prevent the app from booting,
  // and none of them is part of the v1 progress/prefs contract.
  let studyConfig = loadStudyConfig(storage);
  // The CEFR study filter is loaded beside the study config and written back
  // once, so a reload restores exactly the levels the learner chose.
  let cefrSelection = loadCefrSelection(storage);
  if (storage?.getItem?.(STUDY_STORAGE_KEYS.cefr) === null) {
    saveCefrSelection(cefrSelection, storage);
  }
  if (!storage?.getItem?.(STUDY_STORAGE_KEYS.study) && SESSION_SIZES.includes(prefs.sessionSize)) {
    // A profile created before beta5 has only the v1 session-size preference;
    // adopt it instead of resetting the learner to the new default of 20.
    studyConfig = sanitizeStudyConfig({ ...studyConfig, size: prefs.sessionSize });
  }
  // Write the resolved configuration once, so a reload restores exactly what the
  // last session used and a wiped profile starts from an explicit stored value
  // instead of an implicit default. A storage failure must not block booting.
  if (storage?.getItem?.(STUDY_STORAGE_KEYS.study) !== JSON.stringify(studyConfig)) {
    saveStudyConfig(studyConfig, storage);
  }
  let flagged = new Set([...foldFamilyIds(loadFlagged(storage), familyHeadOf)].filter(id => validIds.has(id)));
  if (storage?.getItem?.(STUDY_STORAGE_KEYS.flagged) === null) {
    // An explicit empty list keeps "no hard words yet" distinguishable from
    // "this browser cannot store the list", and keeps a restored device's
    // storage shape identical to a device that never had one.
    saveFlagged(flagged, storage);
  }
  let theme = loadTheme(storage, prefs);
  let seenBadges = loadSeenBadges(storage);
  // Display-only preferences. A damaged record falls back to the documented
  // defaults instead of blocking the app, like the other versioned stores.
  let presentation = loadPresentation(storage);
  // A record that had to be sanitised is written back once, so the learner's
  // next reload does not re-derive the same fallback. Storage failure is not a
  // reason to block boot: the in-memory preference is already resolved.
  if (JSON.stringify(readJson(storage, PRESENTATION_STORAGE_KEY, null)) !== JSON.stringify(presentation)) {
    savePresentation(presentation, storage);
  }
  // Store the repaired record once, so a damaged value is corrected on disk
  // instead of being re-sanitised at every boot (the same rule the study
  // configuration follows). A storage failure must not block the app.
  if (storage?.getItem?.(PRESENTATION_STORAGE_KEY) !== JSON.stringify(presentation)) {
    savePresentation(presentation, storage);
  }
  // Opt-in diagnostics. Nothing is read, written or timed before consent, and a
  // storage failure degrades to "no log" rather than blocking the app.
  let telemetryConsent = loadTelemetryConsent(storage);
  let telemetryLog = telemetryConsent.enabled ? loadTelemetryLog(storage) : [];

  function recordTelemetry(kind, name, counters = null, note = '') {
    if (!telemetryConsent.enabled) return;
    telemetryLog = appendTelemetryEvent(telemetryLog, { at: new Date().toISOString(), kind, name, counters, note });
    saveTelemetryLog(telemetryLog, storage);
  }

  // Turning the switch off is a withdrawal of consent, so it erases what was
  // recorded instead of leaving the log behind under a "disabled" flag.
  function setTelemetryConsent(enabled) {
    const at = new Date().toISOString();
    const next = telemetryConsentDecision(enabled, at);
    if (!saveTelemetryConsent(next, storage)) return false;
    telemetryConsent = next;
    if (!enabled) {
      telemetryLog = [];
      clearTelemetryLog(storage);
    } else {
      telemetryLog = loadTelemetryLog(storage);
      recordTelemetry('settings', 'telemetry-enabled');
    }
    return true;
  }

  function clearDiagnostics() {
    telemetryLog = [];
    clearTelemetryLog(storage);
    if (telemetryConsent.enabled) recordTelemetry('settings', 'log-cleared');
  }

  function telemetryEnvironment() {
    return {
      language,
      theme,
      interface: presentation.interface,
      viewportWidth: typeof window !== 'undefined' ? window.innerWidth : 0,
      reducedMotion: typeof window !== 'undefined' && typeof window.matchMedia === 'function'
        ? window.matchMedia('(prefers-reduced-motion: reduce)').matches === true : false
    };
  }

  function telemetryReport() {
    return buildTelemetryReport({
      log: telemetryLog,
      consent: telemetryConsent,
      appVersion: APP_VERSION,
      environment: telemetryEnvironment()
    });
  }
  // Phrase practice state: its own key, its own counters. It never reads or
  // writes the word progress above.
  let phraseProgress = loadPhraseProgress(storage);
  let phraseSession = null;
  let phraseFilters = { type: 'all', level: 'all' };

  // Cross-tab safety (RT-01): these in-memory snapshots were taken at boot, and
  // persist() writes whole maps. When another tab grades, imports or resets, the
  // `storage` event fires here first, so the next write from this tab carries
  // the other tab's data instead of resurrecting this tab's stale snapshot.
  function reloadLearnerStores() {
    progress = ensureProgress(foldFamilyProgress(loadProgress(storage), familyHeadOf), vocabulary);
    prefs = loadPrefs(storage);
    favorites = new Set([...foldFamilyIds(loadFavorites(storage), familyHeadOf)].filter(id => validIds.has(id)));
    history = loadHistory(storage);
    streak = loadStreak(storage);
    studyConfig = loadStudyConfig(storage);
    cefrSelection = loadCefrSelection(storage);
    flagged = new Set([...foldFamilyIds(loadFlagged(storage), familyHeadOf)].filter(id => validIds.has(id)));
    theme = loadTheme(storage, prefs);
    seenBadges = loadSeenBadges(storage);
    presentation = loadPresentation(storage);
    phraseProgress = loadPhraseProgress(storage);
    examResults = loadExamResultHistory(storage);
    language = loadLanguage(storage);
  }

  window.addEventListener('storage', event => {
    if (event.storageArea && storage && event.storageArea !== storage) return;
    if (!isSyncedStorageKey(event.key)) return;
    reloadLearnerStores();
    // The selection can change in another tab while a session is open here.
    enforceStudyPool();
    applyTheme();
    applyInterface();
    renderShell();
  });

  // A queue is built once, under one CEFR selection. If that selection changes
  // while the queue is still open — a chip click, an import, a reset or another
  // tab — the remaining cards must be re-checked against the new pool instead of
  // being served because they were queued earlier.
  function enforceStudyPool({ silent = false } = {}) {
    if (!session?.length) return 0;
    const allowed = studyPoolIds();
    const before = session.length;
    const kept = session.filter(item => item?.vocab && allowed.has(item.vocab.id));
    const removed = before - kept.length;
    if (!removed) return 0;
    session = kept;
    if (sessionStats) sessionStats.total = Math.max(0, (sessionStats.total || 0) - removed);
    // A card that was mid-turn no longer exists, so its pending state is dropped.
    matchState = null;
    question = null;
    answered = false;
    revealed = false;
    answerResult = null;
    if (!session.length) {
      if (!silent) toast('Bộ lọc CEFR vừa thay đổi và không còn thẻ nào trong phiên. Hãy bắt đầu phiên mới trong mục Học.', 'error');
      finishSession();
      return removed;
    }
    if (!silent) toast(`Bộ lọc CEFR vừa thay đổi: đã bỏ ${removed} thẻ nằm ngoài mức đang chọn khỏi phiên.`, 'success');
    renderShell();
    return removed;
  }

  // Session-scoped timer and pending-question state. The timer interval is a
  // single module-level handle: re-rendering a card must not start a second one.
  let sessionTimer = null;
  let sessionDeadline = null;
  let sessionLimit = 0;
  let skippedIds = new Set();
  let matchState = null;
  let planInfo = null;
  let sessionXpStart = 0;
  let sessionBadges = [];
  let view = 'learn';
  let session = null;
  let question = null;
  let questionStarted = 0;
  let answered = false;
  let revealed = false;
  let answerResult = null;
  let sessionStats = null;
  let sessionSummary = null;
  let firstLook = false;
  // The answer shown as a strip on the card that replaced it (sprint hand-off).
  let lastAnswer = null;
  let examRecords = null;
  let examArchivePromise = null;
  let examAttempts = loadExamHistory(storage);
  let examResults = loadExamResultHistory(storage);
  let selectedExamId = null;
  // These transcript-only responses exist in this in-memory Map only; they never
  // enter flashcard storage, the v1 backup, or the legacy graded-attempt history.
  const examPracticeSessions = new Map();
  const examQuestionCache = new Map();

  function applyLanguageMetadata() {
    document.documentElement.lang = language;
    // The skip link sits outside the rendered app root so a screen change cannot
    // drop it, which also puts it outside the observer: translate it here.
    const skip = document.querySelector('.skip-link');
    if (skip) skip.textContent = translateUiText('Bỏ qua tới nội dung', language);
    document.title = language === 'en' ? 'Chuyên Anh · Flashcards & Exam Archive' : 'Chuyên Anh · Flashcard & kho đề';
    document.querySelector('meta[name="description"]')?.setAttribute('content', language === 'en'
      ? 'Advanced English flashcards and an offline archive of exam transcriptions, 2022–2026.'
      : 'Flashcard từ vựng Chuyên Anh và kho bản chép đề offline 2022–2026');
  }

  function localizeSubtree(node) {
    if (language !== 'en' || !node) return;
    // `.about-name` is the product name, which stays "Chuyên Anh" in both
    // interfaces, exactly like the brand in the top bar.
    const protectedSelectors = '.exam-document, .exam-question-source, .vocab-word, .vocab-meaning, .vocab-pos, .vocabulary-metadata dd, .prompt, .option, .example em, .example span, .code, .about-name';
    const visit = current => {
      if (current.nodeType === 3) {
        const blocked = current.parentElement?.closest(protectedSelectors);
        if (!blocked) current.nodeValue = translateUiText(current.nodeValue, language);
        return;
      }
      if (current.nodeType !== 1 && current.nodeType !== 9 && current.nodeType !== 11) return;
      if (current.nodeType === 1) {
        for (const name of ['aria-label', 'placeholder', 'title', 'alt']) {
          const value = current.getAttribute(name);
          if (value) current.setAttribute(name, value.split(' — ').map(part => translateUiText(part, language)).join(' — '));
        }
        if (current.matches(protectedSelectors)) return;
      }
      for (const child of [...current.childNodes]) visit(child);
    };
    visit(node);
  }

  applyLanguageMetadata();
  const languageObserver = new MutationObserver(records => {
    for (const record of records) for (const node of record.addedNodes) localizeSubtree(node);
  });
  languageObserver.observe(root, { childList: true, subtree: true });
  localizeSubtree(root);

  // Everything that belongs to a running session: the queue, the current question,
  // the first-look state, the answer/reveal state and the session statistics.
  // `session` owns the practice queue and each card's `practice`/`taught` marks.
  /* ---------------------------------------------------------------------
   * Meaning visibility: a presentation preference, never a scoring rule.
   * ------------------------------------------------------------------- */

  function meaningsHidden() {
    return presentation.meanings === MEANING_MODES.HIDE;
  }

  // A gloss on a *passive* surface — a list row, a search result, a phrase card.
  // It is printed while meanings are visible and omitted outright while they are
  // hidden: no mask, no placeholder, no per-row reveal control. The caller owns
  // the separator so a hidden gloss cannot leave a dangling "·" behind.
  function passiveGloss(entry, { className = 'vocab-meaning', content = null } = {}) {
    if (!entry || meaningConcealed(presentation)) return '';
    return `<span class="${className}">${content ?? escapeHtml(entry.meaning)}</span>`;
  }

  function passiveGlossSegment(entry, { className = 'vocab-meaning', content = null, separator = ' · ' } = {}) {
    const gloss = passiveGloss(entry, { className, content });
    return gloss ? `${separator}${gloss}` : '';
  }

  // A mode change must not discard what the learner has typed into a spelling
  // or meaning field, and must not drop them somewhere else in the page.
  function redrawPreservingInput() {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    const input = root.querySelector('#spelling-input');
    const typed = input ? { value: input.value, start: input.selectionStart, end: input.selectionEnd } : null;
    const focusedId = active && active.id && active.id !== 'spelling-input' ? active.id : null;
    renderShell();
    if (typed) {
      const next = root.querySelector('#spelling-input');
      if (next) {
        next.value = typed.value;
        try { next.setSelectionRange(typed.start, typed.end); } catch { /* type="email" and friends */ }
      }
    }
    if (focusedId && typeof CSS !== 'undefined' && CSS.escape) {
      root.querySelector(`#${CSS.escape(focusedId)}`)?.focus({ preventScroll: true });
    }
  }

  function setMeanings(next, { announce = true } = {}) {
    const wanted = next === MEANING_MODES.HIDE ? MEANING_MODES.HIDE : MEANING_MODES.SHOW;
    if (wanted === presentation.meanings) return true;
    const candidate = { ...presentation, meanings: wanted };
    if (!savePresentation(candidate, storage)) {
      toast('Không thể lưu lựa chọn hiển thị nghĩa trên thiết bị này.', 'error');
      return false;
    }
    presentation = candidate;
    if (announce) {
      toast(wanted === MEANING_MODES.HIDE
        ? 'Đã ẩn nghĩa trước khi trả lời. Phần giới thiệu từ mới được bỏ qua.'
        : 'Đã hiện nghĩa trước khi trả lời, gồm cả phần giới thiệu từ mới.', 'success');
    }
    // The session, its queue, its answers and its schedule are untouched: only
    // the surface is redrawn.
    redrawPreservingInput();
    return true;
  }

  function applyInterface() {
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.dataset.ui = presentation.interface;
    }
  }

  function setInterface(next) {
    const wanted = Object.values(INTERFACE_MODES).includes(next) ? next : INTERFACE_MODES.CLASSIC;
    if (wanted === presentation.interface) return true;
    const candidate = { ...presentation, interface: wanted };
    if (!savePresentation(candidate, storage)) {
      toast('Không thể lưu kiểu giao diện trên thiết bị này.', 'error');
      return false;
    }
    presentation = candidate;
    applyInterface();
    redrawPreservingInput();
    toast(wanted === INTERFACE_MODES.MODERN ? 'Đã chuyển sang giao diện Modern.' : 'Đã chuyển sang giao diện Classic.', 'success');
    return true;
  }

  function clearActiveSession() {
    stopSessionTimer();
    lastAnswer = null;
    session = null;
    question = null;
    questionStarted = 0;
    answered = false;
    revealed = false;
    answerResult = null;
    firstLook = false;
    sessionStats = null;
    sessionSummary = null;
    skippedIds = new Set();
    matchState = null;
    planInfo = null;
  }

  // Returns whether every store was written; callers that report success must
  // check it instead of assuming the write succeeded. `target` lets the importer
  // stage the same five writes into a transaction instead of the live store.
  function persist(target = storage) {
    const ok = [saveProgress(progress, target), savePrefs(prefs, target), saveFavorites(favorites, target), saveHistory(history, target), saveStreak(streak, target)].every(Boolean);
    if (!ok) toast('Không thể lưu dữ liệu trên thiết bị này.', 'error');
    return ok;
  }

  function updateStreak() {
    const today = todayKey();
    if (streak.lastDate === today) return;
    const yesterdayDate = new Date();
    yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterday = dateKey(yesterdayDate);
    streak.current = streak.lastDate === yesterday ? streak.current + 1 : 1;
    streak.longest = Math.max(streak.longest, streak.current);
    streak.lastDate = today;
    saveStreak(streak, storage);
  }

  function toast(message, type = 'info') {
    document.querySelector('.toast')?.remove();
    const node = document.createElement('div');
    node.className = `toast toast-${type}`;
    node.setAttribute('role', type === 'error' ? 'alert' : 'status');
    node.setAttribute('aria-live', type === 'error' ? 'assertive' : 'polite');
    node.setAttribute('aria-atomic', 'true');
    const prefix = type === 'error' ? (language === 'en' ? 'Error: ' : 'Lỗi: ')
      : type === 'success' ? (language === 'en' ? 'Done: ' : 'Đã xong: ') : '';
    node.textContent = `${prefix}${translateUiText(message, language)}`;
    document.body.append(node);
    setTimeout(() => node.remove(), 3200);
  }

  function systemPrefersDark() {
    try {
      return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  }

  function resolvedTheme() {
    return resolveTheme(theme, systemPrefersDark());
  }

  function applyTheme() {
    const resolved = resolvedTheme();
    document.documentElement.dataset.theme = resolved;
    document.documentElement.dataset.themeChoice = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', resolved === 'dark' ? '#101a18' : '#f4f7f5');
    // The v1 backup records a boolean; it follows the resolved theme so an
    // imported file still describes the interface the learner was using.
    prefs.darkMode = resolved === 'dark';
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0d1526' : '#f5f7fb');
  }

  try {
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
      if (theme === 'system') { applyTheme(); renderShell(); }
    });
  } catch { /* older browsers keep the initial choice */ }

  function poolStats(poolIds) {
    // Archived rows keep their progress record but never move a count.
    const visible = {};
    for (const [id, record] of Object.entries(progress)) {
      if (poolIds.has(id)) visible[id] = record;
    }
    return calculateStats(visible);
  }
  function stats() { return poolStats(deckIds); }

  // The active study pool is the single authoritative population for every
  // number a study surface promises (due, weak, new, mastery, session size).
  // Lifetime figures — XP, streak, first-pass accuracy, badges, history — stay
  // on `stats()`, because a level filter must never rewrite what already
  // happened. Before rc10 the cards, the header and the dashboard all read
  // `stats()`, so a C1-only learner was told "Từ mới 3,841 từ" while the
  // session could only ever draw 1,833.
  function studyPoolIds() { return new Set(cefrDeck().map(entry => entry.id)); }
  function studyStats() { return poolStats(studyPoolIds()); }
  function wordsOnlyStudy() { return studyConfig.scope === 'words'; }
  function phraseStudyEnabled() { return !wordsOnlyStudy(); }

  async function ensureExamArchive() {
    if (examRecords) return examRecords;
    if (!examArchivePromise) {
      examArchivePromise = Promise.resolve().then(() => {
        examRecords = loadExamArchive();
        const ids = new Set(examRecords.map(record => record.id));
        const validAttempts = examAttempts.filter(attempt => ids.has(attempt.examId));
        if (validAttempts.length !== examAttempts.length) {
          examAttempts = validAttempts;
          saveExamHistory(examAttempts, storage);
        }
        return examRecords;
      }).catch(error => {
        examArchivePromise = null;
        throw error;
      });
    }
    return examArchivePromise;
  }

  function findExam(id) {
    return examRecords?.find(record => record.id === id) || null;
  }

  function renderShell() {
    applyTheme();
    applyInterface();
    const currentStats = studyStats();
    const examView = view.startsWith('exam');
    root.innerHTML = `
      <header class="topbar">
        <div class="topbar-inner">
          <a class="brand" href="#learn" id="brand-link">
            <span class="brand-mark">CA</span>
            <span><span class="brand-name">Chuyên Anh</span><span class="brand-detail">Flashcard · ${formatCount(studyPoolIds().size)} từ trọng tâm · kho đề offline</span></span>
          </a>
          <div class="top-meta"><span class="top-stat">${iconMarkup('clock')}<span>${currentStats.due} đến hạn</span></span><i class="dot" aria-hidden="true"></i><span class="top-stat">${iconMarkup('flame')}<span>${streak.current} ngày liên tiếp</span></span></div>
          <div class="top-actions">${interfaceSwitchMarkup('interface')}<button class="btn subtle small" id="theme-button" aria-label="${prefs.darkMode ? 'Dùng giao diện sáng' : 'Bật giao diện tối'}" aria-pressed="${prefs.darkMode}">${iconMarkup(prefs.darkMode ? 'sun' : 'moon')}</button><button class="btn small" id="export-top" aria-label="Sao lưu — Xuất bản sao tiến độ học">${iconMarkup('download')}Sao lưu</button></div>
        </div>
      </header>
      <div class="layout">
        <aside class="sidebar">
          <div class="panel"><nav class="nav" aria-label="Điều hướng chính">
            ${navButton('learn', 'book', 'Học', currentStats.due)}
            ${navButton('dashboard', 'overview', 'Tổng quan')}
            ${navButton('search', 'search', 'Tra cứu')}
            ${navButton('phrases', 'layers', 'Cụm từ')}
            ${navButton('exams', 'exam', 'Kho đề')}
            ${navButton('settings', 'settings', 'Cài đặt')}
          </nav></div>
        </aside>
        <main class="content" id="content" tabindex="-1"></main>
        <aside class="support-sidebar" aria-label="${examView ? 'Thông tin kho đề' : 'Tiến độ và phím tắt'}">
          ${examView ? `<section class="panel"><h2 class="panel-heading">Phạm vi kho đề</h2><div class="panel-body data-info"><p><b>106 bản chép</b> · 2022–2026</p><p>Nguồn đăng lại; 22 bản HTML/OCR cần soát và chỉ đọc. Các mục trích xuất khác chưa được xác minh từng câu.</p><p>Luyện tập không bấm giờ; chấm tạm theo đáp án bản chép có cảnh báo, không hiển thị đáp án trước khi nộp.</p></div></section>` : `<section class="panel"><h2 class="panel-heading">Tiến độ</h2><div class="panel-body"><div class="mini-stats">
            ${miniStat(currentStats.total, 'Tổng')}${miniStat(currentStats.mastered, 'Thành thạo')}${miniStat(currentStats.weak, 'Từ yếu')}${miniStat(`${currentStats.accuracy}%`, 'Chính xác')}
          </div></div></section>
          <section class="panel"><h2 class="panel-heading">Phím tắt</h2><div class="panel-body shortcuts">
            <div class="shortcut"><span>Chọn đáp án</span><kbd>1–4</kbd></div><div class="shortcut"><span>Lật / tiếp</span><kbd>Space</kbd></div><div class="shortcut"><span>Xác nhận / tiếp</span><kbd>Enter</kbd></div><div class="shortcut"><span>Xếp lượt luyện</span><kbd>R</kbd></div>
          </div></section>`}
        </aside>
      </div>
      <footer class="footer">Ứng dụng chạy từ một tệp HTML độc lập · tiến độ flashcard được lưu riêng trên thiết bị này.</footer>
      <div id="confetti-layer" class="confetti-host" aria-hidden="true"></div>
    `;
    root.querySelectorAll('[data-view]').forEach(button => button.addEventListener('click', () => { view = button.dataset.view; sessionSummary = null; renderShell(); }));
    root.querySelector('#brand-link').addEventListener('click', event => { event.preventDefault(); view = 'learn'; sessionSummary = null; renderShell(); });
    root.querySelector('#theme-button').addEventListener('click', () => {
      const next = resolvedTheme() === 'dark' ? 'light' : 'dark';
      if (!saveTheme(next, storage)) toast('Không thể lưu giao diện trên thiết bị này.', 'error');
      theme = next;
      prefs.darkMode = next === 'dark';
      savePrefs(prefs, storage);
      applyTheme();
      renderShell();
    });
    root.querySelector('#export-top').addEventListener('click', exportDownload);
    renderView();
    // The two presentation controls exist in the top bar and in Settings; both
    // re-render the shell, which never touches the session, its queue or its
    // schedule. Binding here covers every view with one handler.
    root.querySelectorAll('[data-interface]').forEach(button => {
      button.addEventListener('click', () => setInterface(button.dataset.interface));
    });
    root.querySelectorAll('[data-meanings]').forEach(button => {
      button.addEventListener('click', () => setMeanings(button.dataset.meanings));
    });
  }

  // Shared so the top bar and Settings cannot drift apart in labels or state.
  function interfaceSwitchMarkup(prefix, className = 'ui-switch') {
    const classic = presentation.interface === INTERFACE_MODES.CLASSIC;
    const option = (mode, label) => `<button type="button" class="ui-switch-option ${(mode === INTERFACE_MODES.CLASSIC) === classic ? 'is-on' : ''}" id="${prefix}-${mode}" data-interface="${mode}" aria-pressed="${(mode === INTERFACE_MODES.CLASSIC) === classic}">${label}</button>`;
    return `<div class="${className}" role="group" aria-label="Giao diện Classic hoặc Modern">${option(INTERFACE_MODES.CLASSIC, 'Classic')}${option(INTERFACE_MODES.MODERN, 'Modern')}</div>`;
  }

  function meaningSwitchMarkup(prefix) {
    const hide = meaningsHidden();
    const option = (mode, label) => `<button type="button" class="seg ${(mode === MEANING_MODES.HIDE) === hide ? 'is-on' : ''}" id="${prefix}-${mode}" data-meanings="${mode}" aria-pressed="${(mode === MEANING_MODES.HIDE) === hide}">${label}</button>`;
    return `<div class="segmented segmented--setting" role="group" aria-label="Nghĩa tiếng Việt trước khi trả lời: hiện ngay hoặc chỉ sau khi trả lời">${option(MEANING_MODES.SHOW, 'Hiện ngay')}${option(MEANING_MODES.HIDE, 'Chỉ sau khi trả lời')}</div>`;
  }

  function navButton(id, iconName, label, count = null) {
    const activeView = view.startsWith('exam') ? 'exams' : view === 'phrase-practice' ? 'phrases' : view;
    const active = activeView === id;
    return `<button class="nav-button ${active ? 'active' : ''}" data-view="${id}" ${active ? 'aria-current="page"' : ''}><span class="nav-icon">${iconMarkup(iconName)}</span><span>${label}</span>${count === null ? '' : `<span class="nav-count">${count}</span>`}</button>`;
  }

  function miniStat(value, label) { return `<div class="mini-stat"><strong>${value}</strong><span>${label}</span></div>`; }

  function renderView() {
    const content = root.querySelector('#content');
    if (!content) return;
    if (view === 'learn') renderLearn(content);
    else if (view === 'dashboard') renderDashboard(content);
    else if (view === 'search') renderSearch(content);
    else if (view === 'phrases') renderPhrases(content);
    else if (view === 'phrase-practice') renderPhrasePractice(content);
    else if (view === 'exams') renderExams(content);
    else if (view === 'exam-detail') renderExamDetail(content);
    else renderSettings(content);
    content.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
   * Priority session: configuration, live eligibility, and start.
   * ------------------------------------------------------------------- */

  function currentStudyStats() {
    return stats();
  }

  function priorityPool(poolIds = null) {
    const config = studyConfig;
    const base = selectPrioritySession(cefrDeck(), progress, {
      groups: config.groups,
      focus: config.focus,
      size: 1,
      poolIds
    });
    // Size 1 keeps the counting cheap; the full union is what the interface
    // reports as eligible, so it is counted from the same buckets.
    const buckets = studyGroupCandidates(cefrDeck(), progress);
    if (poolIds) {
      for (const group of STUDY_GROUP_ORDER) {
        buckets[group] = buckets[group].filter(item => poolIds.has(item.progress.id));
      }
    }
    const enabled = base.groups;
    // Counts describe the current filter: a group that is switched off reports no
    // eligible words, so the panel can never promise words a session will not use.
    const activeBuckets = {};
    for (const group of STUDY_GROUP_ORDER) {
      activeBuckets[group] = enabled.includes(group) ? buckets[group] : [];
    }
    const counts = countStudyGroups(activeBuckets);
    const uniqueItems = [];
    const seen = new Set();
    for (const group of enabled) {
      for (const item of buckets[group]) {
        if (seen.has(item.progress.id)) continue;
        seen.add(item.progress.id);
        uniqueItems.push(item);
      }
    }
    return { counts, enabled, items: uniqueItems };
  }

  function exerciseAvailabilityMarkup(pool) {
    return EXERCISE_ORDER.map(type => {
      const available = exercisePoolAvailability(pool.items, cefrDeck(), type);
      const enabled = studyConfig.exercises[type];
      const usable = type === EXERCISE_TYPES.MATCH
        ? Math.floor(available / MATCH_PAIRS_PER_BOARD)
        : available;
      const unit = type === EXERCISE_TYPES.MATCH ? 'cặp' : 'từ';
      const unavailable = available === 0;
      // Same reasoning as the CEFR chips: an exercise type with no eligible cards
      // is still pressable and still records the choice, so it is not disabled.
      return `<button type="button" class="chip chip--exercise ${enabled ? 'is-on' : ''} ${unavailable ? 'is-unavailable' : ''}" data-exercise="${type}" aria-pressed="${enabled}">
        <span class="chip-label">${escapeHtml(EXERCISE_SHORT_LABELS[type])}</span>
        <span class="chip-count">${available} ${unit}${type === EXERCISE_TYPES.MATCH ? ` · ${usable} bàn` : ''}</span>
      </button>`;
    }).join('');
  }

  /* ------------------------------ CEFR filter UI ------------------------- */

  // The learner's level choice is read from one place so the panel, the session
  // and the empty states can never disagree about which words are in scope.
  function cefrSummary() {
    const counts = cefrLevelCounts();
    const senseCounts = cefrSenseCounts();
    const selected = selectedCefrLevels(cefrSelection);
    // Eligible headwords are counted with the same authoritative filter the
    // sessions use; senses are counted separately because a multi-sense
    // headword contributes one sense per level it has a sense in.
    const eligible = filterVocabularyByCefr(deck, cefrSelection).length;
    const eligibleSenses = selected.reduce((total, level) => total + (senseCounts[level] || 0), 0);
    return { counts, senseCounts, selected, eligible, eligibleSenses, total: deck.length };
  }

  // The CEFR panel is rendered in the learner's language directly: its counts and
  // the "x/y eligible" line are dynamic, so the post-render translator cannot map
  // them string-by-string.
  function cefrText(vi, en) {
    return language === 'en' ? en : vi;
  }

  function cefrLevelLabel(level) {
    if (level === CEFR_UNCLASSIFIED) return cefrText('Chưa phân loại', 'Unclassified');
    return cefrText(CEFR_LABELS[level] || level, CEFR_LABELS_EN[level] || level);
  }

  function cefrEmptyMessage() {
    const { selected, eligible } = cefrSummary();
    if (!selected.length) return cefrText(
      'Bạn đang tắt tất cả mức CEFR nên không có từ nào vào phiên. Hãy bật lại một mức.',
      'Every CEFR level is switched off, so no word can enter a session. Switch one back on.');
    if (!eligible) return cefrText(
      'Không có từ nào ở các mức CEFR đang chọn. Hãy mở thêm một mức (A1–C2 hoặc Chưa phân loại).',
      'No word belongs to the CEFR levels you selected. Open one more level (A1–C2 or Unclassified).');
    return cefrText(
      'Không có từ nào thuộc nhóm đang bật trong các mức CEFR đã chọn. Hãy bật thêm nhóm từ, đổi trọng tâm hoặc mở thêm mức CEFR.',
      'No word of the enabled groups falls inside the selected CEFR levels. Enable another group, change the focus, or open one more level.');
  }

  function cefrChipMarkup({ prefix = 'priority' } = {}) {
    const { counts, senseCounts, selected, eligible, eligibleSenses, total } = cefrSummary();
    // The filter narrows the deck, so it must say how much it is hiding. Both
    // numbers come from the same populations the session uses.
    const hidden = Math.max(0, total - eligible);
    const chips = CEFR_SELECTOR_OPTIONS.map(level => {
      const pressed = level === CEFR_UNCLASSIFIED ? cefrSelection.unclassified : cefrSelection.levels.includes(level);
      const label = cefrLevelLabel(level);
      const count = counts[level] || 0;
      // No aria-disabled here. A zero word count does not make this chip
      // inoperable - pressing it still changes the selection and persists - so
      // announcing it as disabled told assistive technology the opposite of the
      // truth. The dashed border and the "0 từ" count carry that meaning visually,
      // and they always had it; this attribute added nothing but a false claim.
      return `<button type="button" class="chip ${pressed ? 'is-on' : ''} ${count ? '' : 'is-unavailable'}" data-cefr="${level}" aria-pressed="${pressed}">
        <span class="chip-label">${escapeHtml(label)}</span>
        <span class="chip-count">${count} ${cefrText('từ', 'words')} · ${senseCounts[level] || 0} ${cefrText('nghĩa', 'senses')}</span>
      </button>`;
    }).join('');
    const selectedLabel = selected.length
      ? selected.map(level => cefrLevelLabel(level)).join(', ')
      : cefrText('không mức nào', 'none');
    const emptyHint = selected.length ? '' : `<p class="config-hint">${cefrText(
      'Đang tắt hết mức nên không phiên học nào có từ. Ứng dụng không tự bật lại mức bạn đã tắt.',
      'Every level is off, so no session can draw a word. The app will not switch a level back on for you.')}</p>`;
    return `<fieldset class="config-block">
        <legend>${cefrText('Mức CEFR được học', 'CEFR levels to study')}</legend>
        <div class="chip-row chip-row--wrap" id="${prefix}-cefr">${chips}</div>
        <p class="config-hint">${cefrText(
          'Bộ lọc chỉ thu hẹp tập từ được rút ra cho phiên học. Lịch ôn, trạng thái từ và tiến độ không đổi: từ bị ẩn vẫn ở đúng trạng thái và quay lại ngay khi bạn bật lại mức của nó.',
          'The filter only narrows the words drawn for a session. Review schedule, word state and progress do not change: a hidden word keeps its state and comes back as soon as you switch its level on again.')} ${cefrText(
          'Từ bạn tự đánh dấu <strong>Yêu thích</strong> luôn học được, kể cả khi nằm ngoài các mức đang chọn.',
          'A word you starred as a <strong>favourite</strong> always stays studyable, even outside the selected levels.')}</p>
        <p class="config-hint" id="${prefix}-cefr-help" role="status" aria-live="polite">${cefrText(
          `Đang chọn: ${escapeHtml(selectedLabel)} · ${formatCount(eligible)}/${formatCount(total)} từ trọng tâm đủ điều kiện · ${formatCount(eligibleSenses)} nghĩa.`,
          `Selected: ${escapeHtml(selectedLabel)} · ${formatCount(eligible)}/${formatCount(total)} focus words eligible · ${formatCount(eligibleSenses)} senses.`)}${hidden > 0 ? (language === 'en'
          ? ` ${formatCount(hidden)} words are hidden by this level filter; their progress and review dates are untouched.`
          : ` ${formatCount(hidden)} từ đang bị bộ lọc mức ẩn khỏi phiên học; tiến độ và lịch ôn của chúng không đổi.`) : ''}</p>
        ${emptyHint}
      </fieldset>`;
  }

  function studyConfigMarkup({ prefix = 'priority', compact = false } = {}) {
    const pool = priorityPool();
    const counts = pool.counts;
    const groups = STUDY_GROUP_ORDER.map(group => {
      const enabled = studyConfig.groups[group];
      return `<button type="button" class="chip chip--group ${enabled ? 'is-on' : ''}" data-group="${group}" aria-pressed="${enabled}">
        <span class="chip-label">${escapeHtml(STUDY_GROUP_LABELS[group])}</span>
        <span class="chip-count">${counts[group]} từ</span>
      </button>`;
    }).join('');
    const focus = STUDY_GROUP_ORDER.map(group => {
      const enabled = studyConfig.groups[group];
      const active = studyConfig.focus === group && enabled;
      return `<button type="button" class="seg ${active ? 'is-on' : ''}" data-focus="${group}" aria-pressed="${active}" aria-describedby="${prefix}-focus-help" title="${enabled ? '' : (language === 'en' ? 'Enable this group and make it the focus' : 'Bật nhóm này và chọn làm trọng tâm')}">${escapeHtml(STUDY_GROUP_LABELS[group])}</button>`;
    }).join('');
    const minutes = [0, 10, 15, 20, 30].map(value => `<option value="${value}" ${studyConfig.timerMinutes === value ? 'selected' : ''}>${value === 0 ? 'Tự động' : `${value} phút`}</option>`).join('');
    return `
      <fieldset class="config-block">
        <legend>Nhóm từ được phép tham gia</legend>
        <div class="chip-row" id="${prefix}-groups">${groups}</div>
        <p class="config-hint">Tắt một nhóm thì từ của nhóm đó không xuất hiện trong phiên.</p><p class="config-hint">Nhóm có thể giao nhau; mỗi từ chỉ được xếp một lần.</p>
      </fieldset>
      ${cefrChipMarkup({ prefix })}
      <fieldset class="config-block">
        <legend>Nguồn từ của phiên học</legend>
        ${scopeChipsMarkup({ id: `${prefix}-scope` })}
        <p class="config-hint" id="${prefix}-scope-help">${scopeHelpText()}</p>
      </fieldset>
      <fieldset class="config-block">
        <legend>Trọng tâm phiên học</legend>
        <div class="segmented" id="${prefix}-focus" role="group" aria-label="Trọng tâm phiên học">${focus}</div>
        <p class="config-hint" id="${prefix}-focus-help">Trọng tâm chỉ đổi cách phân bổ từ trong tập đã chọn; lịch ôn, độ khó và trạng thái từ không đổi. Chọn trọng tâm của nhóm đang tắt sẽ bật nhóm đó.</p>
      </fieldset>
      <fieldset class="config-block">
        <legend>Dạng bài được phép</legend>
        <div class="chip-row chip-row--wrap" id="${prefix}-exercises">${exerciseAvailabilityMarkup(pool)}</div>
        <p class="config-hint">Bật nhiều dạng bài thì chúng được trộn trong cùng một phiên.</p><p class="config-hint">Dạng bài thiếu dữ liệu sẽ báo rõ số từ phù hợp.</p>
      </fieldset>
      <div class="config-row">
        <label class="config-field" for="${prefix}-size"><span>Số từ mỗi phiên</span>
          <select id="${prefix}-size" class="select">${SESSION_SIZES.map(size => `<option value="${size}" ${studyConfig.size === size ? 'selected' : ''}>${size} từ</option>`).join('')}</select>
        </label>
        <div class="config-field">
          <label class="switch-row" for="${prefix}-timed"><span>Bấm giờ như bài kiểm tra</span>
            <span class="switch"><input type="checkbox" id="${prefix}-timed" ${studyConfig.timed ? 'checked' : ''} aria-describedby="${prefix}-timer-help"><span aria-hidden="true"></span></span>
          </label>
          <label class="config-field config-field--inline" for="${prefix}-minutes"><span>Thời lượng</span>
            <select id="${prefix}-minutes" class="select" ${studyConfig.timed ? '' : 'disabled'}>${minutes}</select>
          </label>
          <p class="config-hint" id="${prefix}-timer-help">Hết giờ, câu chưa trả lời được tính là bỏ trống, không bị chấm sai và không đổi lịch ôn.</p>
        </div>
      </div>${compact ? '' : ''}`;
  }

  function prioritySummaryMarkup() {
    const pool = priorityPool();
    const config = studyConfig;
    const selection = selectPrioritySession(cefrDeck(), progress, {
      groups: config.groups,
      focus: config.focus,
      size: config.size
    });
    const plan = buildExercisePlan(selection.items, { exercises: config.exercises, vocabulary: cefrDeck() });
    const words = plan.turns.reduce((total, turn) => total + (turn.type === EXERCISE_TYPES.MATCH ? turn.items.length : 1), 0);
    const plannedTurns = plan.turns.length;
    const limit = sessionTimeLimit(words, config);
    const eligible = selection.uniqueTotal;
    if (!eligible) {
      return {
        html: `<div class="priority-empty" role="status"><strong>Không có từ nào để học với bộ lọc hiện tại</strong><span>${escapeHtml(cefrEmptyMessage())}</span><span>Ứng dụng không tự chọn mức CEFR hay nhóm khác thay bạn.</span></div>`,
        disabled: true,
        words: 0,
        turns: 0
      };
    }
    if (!plannedTurns) {
      return {
        html: `<div class="priority-empty" role="status"><strong>Dạng bài đang bật chưa có dữ liệu phù hợp</strong><span>${plan.dropped.length} từ đủ điều kiện nhưng không dạng bài nào dùng được.</span><span>Ví dụ: “Điền từ vào câu” cần câu ví dụ có sẵn cho đúng từ đó.</span></div>`,
        disabled: true,
        words: 0,
        turns: 0
      };
    }
    const newWords = selection.items.filter(item => item.progress.state === STATES.NEW).length;
    return {
      html: `<div class="priority-summary" role="status" aria-live="polite">
        <span>${eligible} từ đủ điều kiện</span>
        <span>${words} từ trong phiên</span>
        <span>${plannedTurns} lượt</span>
        ${newWords ? `<span>${newWords} từ mới</span>` : ''}
        ${plan.dropped.length ? `<span class="is-warning">${plan.dropped.length} từ không có dạng bài phù hợp</span>` : ''}
        ${config.timed ? `<span>Giới hạn ${formatClock(limit)}</span>` : ''}
      </div>`,
      disabled: false,
      words,
      turns: plannedTurns
    };
  }

  function configEffectiveMarkup() {
    const groups = STUDY_GROUP_ORDER.filter(group => studyConfig.groups[group]);
    const exercises = EXERCISE_ORDER.filter(type => studyConfig.exercises[type]);
    const focusLabel = STUDY_GROUP_LABELS[studyConfig.focus];
    return `<div class="effective-chip" data-effective="focus">Trọng tâm: ${escapeHtml(focusLabel)}</div>
      <div class="effective-chip" data-effective="groups">${groups.length} nhóm · ${groups.map(group => escapeHtml(STUDY_GROUP_LABELS[group])).join(' · ')}</div>
      <div class="effective-chip" data-effective="exercises">${exercises.length} dạng bài đang bật</div>
      <div class="effective-chip" data-effective="size">${studyConfig.size} từ / phiên</div>
      <div class="effective-chip" data-effective="timer">${studyConfig.timed ? `Bấm giờ · ${formatClock(sessionTimeLimit(studyConfig.size, studyConfig))}` : 'Không bấm giờ'}</div>`;
  }

  // The study scope is a study source, not a study filter: words-only stops the
  // phrase bank from entering a session, and it must be reachable without
  // opening the advanced panel, because a learner who never opens it would keep
  // a setting they cannot see. It is exposed on the study home and in Settings.
  function scopeChipsMarkup({ id = 'scope', label = 'Nguồn từ của phiên học' } = {}) {
    const wordCount = formatCount(cefrDeck().length);
    const phraseCount = formatCount(filterPhrasesByCefr(phrases, cefrSelection).length);
    return `<div class="chip-row" id="${id}" role="group" aria-label="${escapeHtml(label)}">
      ${[['words-phrases', 'Từ + cụm từ', `${wordCount} từ · ${phraseCount} cụm`, 'Phiên học gồm từ vựng và kho cụm từ (mặc định).'],
         ['words', 'Chỉ từ vựng', `${wordCount} từ`, 'Phiên học chỉ dùng từ vựng; kho cụm từ được giữ nguyên nhưng không vào phiên.']]
        .map(([value, text, count, hint]) => `<button type="button" class="chip ${studyConfig.scope === value ? 'is-on' : ''}" data-scope="${value}" aria-pressed="${studyConfig.scope === value}" title="${escapeHtml(hint)}">
          <span class="chip-label">${escapeHtml(text)}</span>
          <span class="chip-count">${escapeHtml(count)}</span>
        </button>`).join('')}
    </div>`;
  }

  function scopeHelpText() {
    return studyConfig.scope === 'words'
      ? 'Đang chỉ học từ vựng. Kho cụm từ vẫn còn nguyên trong mục Cụm từ, kèm tiến độ riêng; đổi lại lựa chọn này để học cùng lúc.'
      : 'Phiên học dùng cả từ vựng và cụm từ. Mỗi cụm từ vẫn theo đúng mức CEFR của chính nó và bộ lọc mức ở trên.';
  }

  // Returns true when the scope actually changed, so callers can decide how much
  // to re-render and whether to move focus.
  function setStudyScope(scope) {
    if (!STUDY_SCOPES.includes(scope) || scope === studyConfig.scope) return false;
    studyConfig = sanitizeStudyConfig({ ...studyConfig, scope });
    if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
    // A running phrase session cannot survive a switch that removes its source.
    // Word and phrase progress are untouched in both directions.
    if (scope === 'words' && phraseSession) {
      phraseSession = null;
      toast('Đã chuyển sang chỉ từ vựng: phiên cụm từ đang mở đã kết thúc, tiến độ cụm từ vẫn được giữ.', 'success');
    }
    return true;
  }

  function bindStudyScope(container, { onChanged = null } = {}) {
    container.querySelectorAll('[data-scope]').forEach(button => {
      button.addEventListener('click', () => {
        const scope = button.dataset.scope;
        if (!setStudyScope(scope)) return;
        if (onChanged) onChanged();
        container.querySelectorAll(`[data-scope="${scope}"]`).forEach(node => node.focus({ preventScroll: true }));
      });
    });
  }

  function bindStudyConfig(container, { prefix = 'priority', onRefresh = null } = {}) {
    const redraw = () => {
      if (onRefresh) { onRefresh(); return; }
      const configHost = container.querySelector(`#${prefix}-config`);
      const summaryHost = container.querySelector('#priority-summary');
      const effectiveHost = container.querySelector('#priority-effective');
      if (configHost) configHost.innerHTML = studyConfigMarkup({ prefix });
      if (effectiveHost) effectiveHost.innerHTML = configEffectiveMarkup();
      if (summaryHost) {
        const summary = prioritySummaryMarkup();
        summaryHost.innerHTML = summary.html;
        container.querySelectorAll('[data-session="priority"]').forEach(button => {
          // Kept operable on purpose: a disabled button gives a click that does
          // nothing, which reads as a broken app. The reason is attached through
          // aria-describedby and is also stated when the button is activated.
          if (summary.disabled) button.dataset.blocked = 'true';
          else delete button.dataset.blocked;
        });
      }
      bindStudyConfig(container, { prefix, onRefresh });
    };
    container.querySelectorAll('[data-group]').forEach(button => {
      button.addEventListener('click', () => {
        const group = button.dataset.group;
        const next = { ...studyConfig.groups, [group]: !studyConfig.groups[group] };
        if (!STUDY_GROUP_ORDER.some(key => next[key])) {
          toast('Cần giữ ít nhất một nhóm từ trong phiên.');
          return;
        }
        studyConfig = sanitizeStudyConfig({ ...studyConfig, groups: next });
        if (!studyConfig.groups[studyConfig.focus]) {
          studyConfig.focus = STUDY_GROUP_ORDER.find(key => studyConfig.groups[key]);
        }
        if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-group="${group}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-focus]').forEach(button => {
      button.addEventListener('click', () => {
        const group = button.dataset.focus;
        const wasEnabled = studyConfig.groups[group];
        studyConfig = sanitizeStudyConfig({ ...studyConfig, groups: { ...studyConfig.groups, [group]: true }, focus: group });
        if (!wasEnabled) toast(language === 'en' ? 'Enabled this word group and made it the session focus.' : 'Đã bật nhóm từ và chọn làm trọng tâm phiên học.');
        if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-focus="${studyConfig.focus}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-cefr]').forEach(button => {
      button.addEventListener('click', () => {
        const level = button.dataset.cefr;
        cefrSelection = toggleCefrLevel(cefrSelection, level);
        if (!saveCefrSelection(cefrSelection, storage)) toast('Không thể lưu bộ lọc CEFR.', 'error');
        redraw();
        container.querySelector(`[data-cefr="${level}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-scope]').forEach(button => {
      button.addEventListener('click', () => {
        if (!setStudyScope(button.dataset.scope)) return;
        redraw();
        container.querySelector(`[data-scope="${button.dataset.scope}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelectorAll('[data-exercise]').forEach(button => {
      button.addEventListener('click', () => {
        const type = button.dataset.exercise;
        const next = { ...studyConfig.exercises, [type]: !studyConfig.exercises[type] };
        if (!EXERCISE_ORDER.some(key => next[key])) {
          toast('Cần giữ ít nhất một dạng bài.');
          return;
        }
        studyConfig = sanitizeStudyConfig({ ...studyConfig, exercises: next });
        if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
        redraw();
        container.querySelector(`[data-exercise="${type}"]`)?.focus({ preventScroll: true });
      });
    });
    container.querySelector(`#${prefix}-size`)?.addEventListener('change', event => {
      studyConfig.size = Number(event.target.value);
      if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
    container.querySelector(`#${prefix}-timed`)?.addEventListener('change', event => {
      studyConfig.timed = event.target.checked;
      if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
    container.querySelector(`#${prefix}-minutes`)?.addEventListener('change', event => {
      studyConfig.timerMinutes = Number(event.target.value);
      if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
      redraw();
    });
  }

  function startPrioritySession({ poolIds = null, mode = 'priority' } = {}) {
    const config = studyConfig;
    const selection = selectPrioritySession(cefrDeck(), progress, {
      groups: config.groups,
      focus: config.focus,
      size: config.size,
      poolIds
    });
    if (!selection.items.length) {
      toast(poolIds
        ? 'Chưa có từ khó nào được đánh dấu trong các mức CEFR đang chọn. Hãy đánh dấu từ hoặc mở thêm mức CEFR.'
        : cefrEmptyMessage());
      root.querySelector('#priority-summary')?.focus({ preventScroll: true });
      return;
    }
    const plan = buildExercisePlan(selection.items, { exercises: config.exercises, vocabulary: cefrDeck() });
    if (!plan.turns.length) {
      toast('Dạng bài đang bật chưa có dữ liệu phù hợp với các từ đã chọn. Hãy bật thêm một dạng bài khác.');
      return;
    }
    const turns = plan.turns.map(turn => {
      if (turn.type === EXERCISE_TYPES.MATCH) {
        const pairs = turn.items.map(item => ({
          vocab: item.vocab,
          progress: item.progress,
          resolved: false,
          missed: false
        }));
        return {
          vocab: pairs[0].vocab,
          progress: pairs[0].progress,
          match: true,
          exercise: EXERCISE_TYPES.MATCH,
          pairs,
          practice: false,
          consolidation: false,
          exercisePlanned: true
        };
      }
      return {
        vocab: turn.item.vocab,
        progress: turn.item.progress,
        exercise: turn.type,
        practice: false,
        consolidation: false,
        exercisePlanned: true
      };
    });
    const words = turns.reduce((total, turn) => total + (turn.match ? turn.pairs.length : 1), 0);
    session = turns;
    planInfo = { selection, plan, words };
    skippedIds = new Set();
    sessionBadges = [];
    matchState = null;
    sessionXpStart = calculateXp({ progressMap: progress, history });
    sessionStats = {
      total: words,
      correct: 0,
      wrong: 0,
      practiceTotal: 0,
      practiceCorrect: 0,
      practiceWrong: 0,
      consolidationTotal: 0,
      consolidationCorrect: 0,
      consolidationWrong: 0,
      completedTurns: 0,
      turnSeq: 0,
      startedAt: Date.now(),
      mode,
      queued: selection.items.length,
      plannedTurns: turns.length,
      exerciseCounts: plan.counts,
      dropped: plan.dropped.length,
      poolCounts: selection.counts,
      focus: selection.focus,
      groups: selection.groups,
      timed: config.timed,
      timeLimit: sessionTimeLimit(words, config)
    };
    sessionSummary = null;
    // A session is only useful where it is rendered: starting one from Settings
    // (or anywhere else) must move the learner to the study view instead of
    // leaving an invisible session and a hidden timer behind.
    view = 'learn';
    nextQuestion();
    startSessionTimer(sessionStats.timeLimit);
    renderShell();
  }

  /* ---------------------------------------------------------------------
   * Timed sessions: one interval for the whole session, cleared explicitly.
   * ------------------------------------------------------------------- */

  function stopSessionTimer() {
    if (sessionTimer !== null) {
      clearInterval(sessionTimer);
      sessionTimer = null;
    }
    sessionDeadline = null;
    sessionLimit = 0;
  }

  function updateTimerDom(secondsLeft) {
    const node = document.querySelector('#session-timer');
    if (!node) return;
    node.textContent = formatClock(secondsLeft);
    node.classList.toggle('is-low', secondsLeft <= 30);
    // The localizer only sees inserted nodes, and this label is rewritten every
    // tick, so it is translated where it is written.
    node.setAttribute('aria-label', translateUiText(`Thời gian còn lại ${formatClock(secondsLeft)}`, language));
    const bar = document.querySelector('#session-timer-bar');
    if (bar && sessionLimit > 0) {
      bar.style.width = `${Math.max(0, Math.min(100, secondsLeft / sessionLimit * 100))}%`;
    }
  }

  function tickSessionTimer() {
    if (!session) { stopSessionTimer(); return; }
    const left = remainingSeconds(sessionDeadline);
    updateTimerDom(left);
    if (left <= 0) expireSession();
  }

  function startSessionTimer(limit) {
    stopSessionTimer();
    if (!Number.isFinite(limit) || limit <= 0) return;
    sessionLimit = limit;
    sessionDeadline = Date.now() + limit * 1000;
    updateTimerDom(limit);
    sessionTimer = setInterval(tickSessionTimer, 1000);
  }

  function expireSession() {
    if (!session || !sessionStats) { stopSessionTimer(); return; }
    stopSessionTimer();
    // The learner may have opened another screen mid-session. A timed session
    // ends where its results are, so the view follows the clock instead of
    // finishing invisibly in the background.
    view = 'learn';
    const pendingWords = session.reduce((total, turn) => total + (turn.match
      ? turn.pairs.filter(pair => !pair.resolved).length
      : (turn.practice || turn.consolidation ? 0 : 1)), 0);
    sessionStats.expired = true;
    // Skipped cards never left the queue, so pendingWords already includes
    // each of them exactly once; adding skippedIds here counted them twice.
    sessionStats.unanswered = pendingWords;
    sessionStats.completedTurns = sessionStats.completedTurns || 0;
    answered = false;
    session = null;
    question = null;
    matchState = null;
    finishSession({ expired: true });
  }

  /* ---------------------------------------------------------------------
   * Match board
   * ------------------------------------------------------------------- */

  function createMatchState(turn) {
    turn.pairs.forEach(pair => { pair.progress = progress[pair.vocab.id] || pair.progress; });
    return {
      turn,
      words: shuffle(turn.pairs.map(pair => pair.vocab.id)),
      // A tile's gloss may quote its own headword in a usage pattern; masked,
      // the tile can no longer be paired by string matching alone.
      meanings: shuffle(turn.pairs.map(pair => ({ id: pair.vocab.id, text: maskAnswerInPrompt(pair.vocab.meaning, pair.vocab.word) }))),
      selectedWord: null,
      selectedMeaning: null,
      wrongSeq: 0,
      wrongAt: null
    };
  }

  function gradeMatchPair(pair, correct) {
    // One pair, one grade: a stale or repeated resolution stops here.
    if (!pair || pair.resolved) return;
    const id = pair.vocab.id;
    const updated = updateProgress(progress[id], correct, Date.now() - questionStarted);
    progress[id] = updated;
    pair.progress = updated;
    pair.resolved = true;
    sessionStats.completedTurns = (sessionStats.completedTurns || 0) + 1;
    if (correct) sessionStats.correct += 1; else sessionStats.wrong += 1;
    if (skippedIds.has(id)) skippedIds.delete(id);
  }

  // Only a completed attempt reaches this function: applyMatchSelection has
  // already decided that the click filled the empty column and has cleared
  // both selections, so nothing here can be triggered by merely changing a
  // selection, and the same attempt cannot be resolved twice.
  function resolveMatchAttempt(attempt) {
    if (!matchState || answered || !attempt) return;
    const wordPair = matchState.turn.pairs.find(pair => pair.vocab.id === attempt.wordId);
    const meaningPair = matchState.turn.pairs.find(pair => pair.vocab.id === attempt.meaningId);
    if (!wordPair || wordPair.resolved || !meaningPair || meaningPair.resolved) return;
    if (attempt.wordId === attempt.meaningId) {
      // A resolution after a missed claim is neither first-pass nor correct.
      const resolvedCorrectly = !wordPair.missed;
      gradeMatchPair(wordPair, resolvedCorrectly);
      if (streakCountsAnswer({ firstPass: resolvedCorrectly, correct: resolvedCorrectly })) updateStreak();
      persist();
      if (matchState.turn.pairs.every(pair => pair.resolved)) {
        answered = true;
        answerResult = {
          match: true,
          correct: matchState.turn.pairs.every(pair => !pair.missed),
          correctCount: matchState.turn.pairs.filter(pair => !pair.missed).length,
          total: matchState.turn.pairs.length
        };
      }
      renderFlashcard(root.querySelector('#content'));
      return;
    }
    // The learner claimed the selected word carries the selected meaning:
    // only that word's first pass is missed. The word that owns the meaning
    // tile made no claim and keeps its own first pass untouched.
    wordPair.missed = true;
    matchState.wrongSeq += 1;
    matchState.wrongAt = { word: attempt.wordId, meaning: attempt.meaningId, seq: matchState.wrongSeq };
    renderFlashcard(root.querySelector('#content'));
  }

  /* ---------------------------------------------------------------------
   * Milestone feedback: confetti only for achievements, never per click.
   * ------------------------------------------------------------------- */

  let confettiToken = 0;

  function prefersReducedMotion() {
    try {
      return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    } catch {
      return false;
    }
  }

  function launchConfetti() {
    if (typeof document === 'undefined' || prefersReducedMotion()) return;
    document.querySelector('.confetti-layer')?.remove();
    // Every launch invalidates the previous frame loop, so two milestones in a
    // row cannot leave an animation running against a detached canvas.
    const token = ++confettiToken;
    const canvas = document.createElement('canvas');
    canvas.className = 'confetti-layer';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const host = document.querySelector('#confetti-layer') || document.body;
    host.append(canvas);
    const context = canvas.getContext('2d');
    if (!context) { canvas.remove(); return; }
    const colors = ['#4f7cff', '#8b5cf6', '#22b8a6', '#f2c14e', '#e15a6d'];
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * canvas.width,
      y: -20 - Math.random() * canvas.height * 0.3,
      size: 5 + Math.random() * 7,
      speed: 2.2 + Math.random() * 3.4,
      drift: (Math.random() - 0.5) * 1.6,
      rotation: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.2,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));
    const started = performance.now();
    const frame = now => {
      if (token !== confettiToken) { canvas.remove(); return; }
      context.clearRect(0, 0, canvas.width, canvas.height);
      for (const piece of pieces) {
        piece.y += piece.speed;
        piece.x += piece.drift;
        piece.rotation += piece.spin;
        context.save();
        context.translate(piece.x, piece.y);
        context.rotate(piece.rotation);
        context.fillStyle = piece.color;
        context.fillRect(-piece.size / 2, -piece.size / 2, piece.size, piece.size * 0.6);
        context.restore();
      }
      if (now - started < 2200) requestAnimationFrame(frame);
      else canvas.remove();
    };
    requestAnimationFrame(frame);
  }

  function celebrateIfEarned() {
    const currentStats = stats();
    const xp = calculateXp({ progressMap: progress, history });
    const badges = evaluateBadges({ stats: currentStats, streak, xp, seen: seenBadges });
    const fresh = unseenBadges(badges, seenBadges);
    if (!fresh.length) return [];
    for (const id of fresh) seenBadges.add(id);
    saveSeenBadges(seenBadges, storage);
    const labels = badges.filter(badge => fresh.includes(badge.id)).map(badge => badge.label);
    for (const id of fresh) if (!sessionBadges.includes(id)) sessionBadges.push(id);
    toast(`Huy hiệu mới: ${labels.join(' · ')}`, 'success');
    launchConfetti();
    return fresh;
  }

  function renderLearn(container) {
    if (session?.length) { renderFlashcard(container); return; }
    if (sessionSummary) { renderSummary(container); return; }
    const currentStats = studyStats();
    const xp = calculateXp({ progressMap: progress, history });
    const level = xpLevel(xp);
    // The recommendation must describe the pool the button actually starts: if
    // every due card sits outside the selected levels, "due" would open an empty
    // session while eligible words exist.
    // The level filter narrows the deck, so every count that promises what a
    // session will contain is computed from that same narrowed pool.
    const cefrPoolIds = new Set(cefrDeck().map(entry => entry.id));
    const poolSummary = poolStats(cefrPoolIds);
    const suggestion = recommendedSession(poolSummary);
    const hasDue = suggestion === 'due';
    const suggestionTitle = hasDue ? `${poolSummary.due} từ đang đến hạn` : 'Bắt đầu với một phiên ngắn';
    const suggestionText = hasDue
      ? 'Ôn các thẻ đã đến lịch trước; phiên này không kéo thẻ tương lai lên sớm.'
      : 'Phiên 10 thẻ ưu tiên mục cần củng cố, rồi chuyển sang các thẻ khác.';
    // A starred word outside the selected levels stays starred but cannot enter
    // a session: the card counts the eligible ones and names the rest, instead
    // of promising a session it would refuse to open.
    const eligibleFavorites = [...favorites].filter(id => cefrPoolIds.has(id));
    const hiddenFavorites = favorites.size - eligibleFavorites.length;
    const favoritesDescription = favorites.size
      ? (hiddenFavorites
        ? `${formatCount(hiddenFavorites)} từ yêu thích nằm ngoài mức CEFR đang chọn nên không vào phiên.`
        : 'Ôn lại những từ bạn đã đánh dấu.')
      : 'Đánh dấu từ bằng ngôi sao trong Tra cứu để tạo danh sách.';
    // Sprint banner reports the real pool and the real queue: the eligible count is
    // the whole pool, and the queue is min(pool, the learner's configured size).
    const sprintTarget = prefs.sessionSize;
    const sprintPool = sprintEligibleCount(cefrDeck(), progress);
    const sprintCandidates = selectSprintSession(cefrDeck(), progress, { size: sprintTarget });
    const sprintQueued = sprintCandidates.length;
    const summary = prioritySummaryMarkup();
    // The priority panel is the primary entry point, so its summary is computed
    // once here and reused by the start button's disabled state.
    container.innerHTML = `
      <div class="page-header page-header--hero">
        <div>
          <span class="eyebrow eyebrow--brand">Chuyên Anh · ôn thi vào 10</span>
          <h1>Học từ vựng theo trọng tâm của bạn</h1>
          <p>Chọn nhóm từ, trọng tâm và dạng bài trước khi bắt đầu. Lịch ôn cách quãng giữ nguyên quy tắc hiện có.</p>
        </div>
        <div class="hero-metrics" role="group" aria-label="Tóm tắt tiến độ">
          <div class="hero-metric"><strong>${poolSummary.due}</strong><span>Đến hạn</span></div>
          <div class="hero-metric"><strong>${currentStats.accuracy}%</strong><span>Chính xác</span></div>
          <div class="hero-metric"><strong>${streak.current}</strong><span>Ngày liên tiếp</span></div>
          <div class="hero-metric"><strong>${xp}</strong><span>XP · cấp ${level.level}</span></div>
        </div>
      </div>

      <section class="priority-panel panel" aria-labelledby="priority-title">
        <div class="panel-head">
          <div>
            <h2 id="priority-title">Phiên ưu tiên</h2>
            <p class="panel-sub">Chọn nhóm từ, trọng tâm và dạng bài. Cấu hình bên dưới áp dụng đúng cho phiên bạn bắt đầu.</p>
          </div>
          <div class="priority-head-actions">
            <button class="btn primary" data-session="priority" aria-describedby="priority-summary" ${summary.disabled ? 'data-blocked="true"' : ''}>${iconMarkup('target')}Bắt đầu phiên ưu tiên</button>
            <button class="btn" data-session="flagged">${iconMarkup('flag')}Học từ khó (${flagged.size})</button>
          </div>
        </div>
        <div class="panel-body">
          <div id="priority-summary" tabindex="-1">${summary.html}</div>
          <div class="config-effective" id="priority-effective">${configEffectiveMarkup()}</div>
          <details class="config-details" id="priority-details">
            <summary>Điều chỉnh nhóm từ, trọng tâm, dạng bài và thời gian</summary>
            <div id="priority-config">${studyConfigMarkup({ prefix: 'priority' })}</div>
            <p class="config-note">Trọng tâm chỉ đổi cách phân bổ từ trong phiên.</p>
            <p class="config-note">Nhóm có thể giao nhau nhưng mỗi từ chỉ vào phiên một lần; lịch ôn và trạng thái từ không đổi.</p>
            <p class="config-note"><button class="btn subtle small" data-view-link="settings">Mở trong Cài đặt</button></p>
          </details>
        </div>
      </section>

      <section class="study-recommendation" aria-labelledby="recommendation-title">
        <div class="recommendation-copy">
          <span class="eyebrow">Gợi ý tiếp theo</span>
          <h2 id="recommendation-title">${suggestionTitle}</h2>
          <p>${suggestionText}</p>
          <button class="btn primary" data-session="${suggestion}">${iconMarkup('arrow')}${hasDue ? 'Ôn từ đến hạn' : 'Bắt đầu học 10 từ'}</button>
        </div>
        <div class="recommendation-mark" aria-hidden="true">
          ${iconMarkup(hasDue ? 'clock' : 'bolt')}<strong>${hasDue ? currentStats.due : 10}</strong><span>${hasDue ? 'TỪ ĐẾN HẠN' : 'TỪ / PHIÊN'}</span>
        </div>
      </section>
      <section class="sprint-banner" aria-labelledby="sprint-title">
        <div style="flex:1">
          <span class="sprint-badge">HỌC CẤP TỐC</span>
          <h2 id="sprint-title" style="margin:8px 0 4px">Học cấp tốc · ${sprintQueued} từ / phiên</h2>
          <p style="margin:0;color:var(--muted);font-size:.82rem">Xếp ${sprintQueued} từ ưu tiên: đến hạn, từ yếu, rồi từ mới — mỗi từ được hỏi ở mức bạn đã chứng minh và nhắc lại một lượt sau vài thẻ nếu chưa vững.</p>
          <p class="sprint-longdesc" style="margin:6px 0 0;font-size:.75rem;color:var(--faint)">Cấp tốc giữ nguyên khối lượng từ bạn đã chọn trong Cài đặt (${sprintTarget} từ/phiên) và không cắt bớt kho từ. Thay vì hỏi mọi từ theo cùng một kiểu, mỗi từ được hỏi ở mức phù hợp với những gì bạn đã nhớ (nhận diện → gợi nhớ ngược → chính tả); từ mới hoặc từ vừa sai được nhắc lại một lượt sau ít nhất ba thẻ khác. Lượt nhắc lại không tính vào độ chính xác lần đầu hay lịch ôn. Thoát giữa chừng vẫn giữ tiến độ đã lưu.</p>
          <div style="margin-top:10px;display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary" data-session="sprint">${iconMarkup('bolt')}Bắt đầu học cấp tốc</button>
            <span id="sprint-pool" style="align-self:center;font-size:.75rem;color:var(--muted)">${sprintPool} từ đủ điều kiện · xếp ${sprintQueued} · ${currentStats.due} đến hạn · ${currentStats.weak} từ yếu</span>
          </div>
        </div>
        <div class="recommendation-mark" aria-hidden="true" style="min-width:80px;text-align:center">
          ${iconMarkup('bolt')}<strong>${sprintQueued}</strong><span>TỪ / PHIÊN</span>
        </div>
      </section>
      <section class="study-section" aria-labelledby="study-goals-title">
        <div class="study-section-heading"><h2 id="study-goals-title">Học theo mục tiêu</h2><p>Chọn nhóm từ bạn muốn tập trung hôm nay.</p></div>
        <div class="scope-bar">
          <span class="scope-bar-label">Nguồn từ</span>
          ${scopeChipsMarkup({ id: 'learn-scope' })}
          <p class="config-hint" id="learn-scope-help">${scopeHelpText()}</p>
        </div>
        <div class="session-grid session-grid--focus">
          ${sessionCard('due', 'clock', 'Đến hạn hôm nay', 'Ôn các từ đã đến lịch xem lại.', `${currentStats.due} từ`)}
          ${sessionCard('weak', 'target', 'Từ yếu', 'Tập trung vào những từ thường sai.', `${currentStats.weak} từ`)}
          ${sessionCard('new', 'spark', 'Từ mới', 'Xem nghĩa trước, rồi tự nhớ lại.', `${currentStats.new} từ`)}
          ${sessionCard('favorites', 'star', 'Yêu thích', favoritesDescription, `${formatCount(eligibleFavorites.length)} từ`)}
        </div>
      </section>
      <section class="study-section" aria-labelledby="study-modes-title">
        <div class="study-section-heading"><div><h2 id="study-modes-title">Khám phá & phiên nhanh</h2><p>Trộn cả kho từ hoặc chọn một phiên ngắn theo thời gian bạn có.</p></div></div>
        <div class="session-grid session-grid--quick">
          ${sessionCard('random', 'shuffle', 'Ngẫu nhiên', 'Trộn các trạng thái trong phạm vi mức đang chọn.', `${formatCount(cefrDeck().length)} từ đủ điều kiện`)}
          ${sessionCard('quick10', 'bolt', 'Nhanh 10 từ', 'Một phiên ngắn để bắt đầu.', '10 từ')}
          ${sessionCard('quick20', 'layers', '20 từ', 'Phiên vừa phải cho một lượt ôn.', '20 từ')}
          ${sessionCard('quick30', 'arrow', '30 từ', 'Phiên dài hơn để luyện tập trung.', '30 từ')}
        </div>
      </section>
      <section class="panel learning-principles"><div class="panel-heading">Ba nguyên tắc học</div><div class="panel-body info-grid">
        <div class="info-item"><span class="info-icon">${iconMarkup('brain')}</span><div><b class="info-title">Gợi nhớ chủ động</b><span>Tự nhớ trước khi xem đáp án.</span></div></div>
        <div class="info-item"><span class="info-icon">${iconMarkup('repeat')}</span><div><b class="info-title">Ôn cách quãng</b><span>Từ sai gặp lại sớm; từ đúng giãn dần.</span></div></div>
        <div class="info-item"><span class="info-icon">${iconMarkup('interleave')}</span><div><b class="info-title">Đan xen</b><span>Đổi dạng câu hỏi để luyện linh hoạt.</span></div></div>
      </div></section>
    `;
    container.querySelectorAll('[data-session]').forEach(button => button.addEventListener('click', () => {
      if (button.dataset.session === 'priority') { startPrioritySession(); return; }
      if (button.dataset.session === 'flagged') { startPrioritySession({ poolIds: flagged, mode: 'flagged' }); return; }
      startSession(button.dataset.session);
    }));
    container.querySelectorAll('[data-view-link]').forEach(button => button.addEventListener('click', () => {
      view = button.dataset.viewLink;
      sessionSummary = null;
      renderShell();
    }));
    bindStudyConfig(container.querySelector('.priority-panel'), { prefix: 'priority' });
    bindStudyScope(container, { onChanged: () => renderShell() });
  }

  function sessionCard(id, iconName, title, description, count) {
    return `<button class="session-card" data-session="${id}"><span class="session-icon">${iconMarkup(iconName)}</span><span class="session-card-title">${escapeHtml(title)}</span><span class="session-card-description">${escapeHtml(description)}</span><span class="session-count">${escapeHtml(count)}</span></button>`;
  }

  function startSession(type) {
    lastAnswer = null;
    if (type === 'sprint') {
      // The sprint honours the configured session-size target and the whole pool;
      // it never falls back to a fixed, smaller lesson.
      const selected = selectSprintSession(cefrDeck(), progress, { size: prefs.sessionSize });
      if (!selected.length) { toast('Chưa có từ phù hợp cho phiên cấp tốc. Hãy thử chế độ khác.'); return; }
      session = selected;
      sessionBadges = [];
      // Session-scoped state from an earlier session must not leak into this one.
      skippedIds = new Set();
      matchState = null;
      sessionXpStart = calculateXp({ progressMap: progress, history });
      sessionStats = { total: selected.length, correct: 0, wrong: 0, practiceTotal: 0, practiceCorrect: 0, practiceWrong: 0, consolidationTotal: 0, consolidationCorrect: 0, consolidationWrong: 0, completedTurns: 0, turnSeq: 0, startedAt: Date.now(), mode: 'sprint', queued: selected.length, timed: studyConfig.timed, timeLimit: sessionTimeLimit(selected.length, studyConfig) };
      sessionSummary = null;
      view = 'learn';
      nextQuestion();
      startSessionTimer(sessionStats.timeLimit);
      renderShell();
      return;
    }
    const sizes = { quick10: 10, quick20: 20, quick30: 30 };
    // Quick sessions fill spare slots after due cards; the explicit due session never does.
    const mode = type.startsWith('quick') ? 'mixed' : type;
    const size = sizes[type] || prefs.sessionSize;
    // Every study session draws from the same filtered pool, favourites
    // included (rc10). A starred word outside the selected levels was the last
    // path that could put a deselected level in front of the learner.
    const pool = cefrDeck();
    const selected = selectSession(pool, progress, { size, mode, favorites });
    if (!selected.length) {
      toast(type === 'favorites'
        ? (favorites.size
          ? 'Các từ yêu thích của bạn đều nằm ngoài mức CEFR đang chọn. Hãy bật lại mức của chúng trong mục Học.'
          : 'Bạn chưa đánh dấu từ yêu thích nào. Hãy bấm ngôi sao ở Tra cứu hoặc trong phiên học.')
        : (type.startsWith('quick') || type === 'due' || type === 'new' || type === 'weak')
          ? cefrEmptyMessage()
          : 'Chưa có từ phù hợp cho phiên này. Hãy thử chế độ khác.');
      return;
    }
    session = selected;
    sessionBadges = [];
    skippedIds = new Set();
    matchState = null;
    // The XP baseline belongs to this session: without it the summary reports
    // the whole lifetime total as if it had been earned in this one session.
    sessionXpStart = calculateXp({ progressMap: progress, history });
    sessionStats = { total: selected.length, correct: 0, wrong: 0, practiceTotal: 0, practiceCorrect: 0, practiceWrong: 0, consolidationTotal: 0, consolidationCorrect: 0, consolidationWrong: 0, completedTurns: 0, turnSeq: 0, startedAt: Date.now(), mode, queued: selected.length, timed: studyConfig.timed, timeLimit: sessionTimeLimit(selected.length, studyConfig) };
    sessionSummary = null;
    view = 'learn';
    nextQuestion();
    startSessionTimer(sessionStats.timeLimit);
    renderShell();
  }

  function nextQuestion() {
    if (!session?.length) return finishSession();
    const item = session[0];
    item.progress = progress[item.vocab.id];
    if (sessionStats) sessionStats.turnSeq = (sessionStats.turnSeq || 0) + 1;
    answered = false;
    revealed = false;
    answerResult = null;
    matchState = null;
    // A matching board is one turn that grades four words; it is rebuilt only
    // when the turn starts, so re-rendering never resets a half-solved board.
    // A board holding never-studied words is introduced first, like any other
    // new card: the board is built only after the introduction is confirmed.
    if (item.match) {
      firstLook = previewStageVisible(presentation, item);
      question = null;
      // rc5: with meanings hidden the introduction is skipped, not masked, so
      // the board is playable at once. Its pairs still count as introduced.
      if (!firstLook) markIntroduced(item);
      matchState = firstLook ? null : createMatchState(item);
      questionStarted = Date.now();
      return;
    }
    // Never-studied words get an introduction first; the timer starts with the quiz.
    firstLook = previewStageVisible(presentation, item);
    if (!firstLook) markIntroduced(item);
    // Options and cloze blanks come from the same pool the session was drawn
    // from, so a level the learner excluded cannot reappear as a distractor.
    question = firstLook ? null : generateQuestion(item, cefrDeck(), questionModeFor(item));
    if (question?.unavailable) {
      // A question that cannot be built (for example a four-option turn
      // without three distinct distractors) is counted and skipped ungraded;
      // it is never shown short and never scored.
      if (sessionStats) {
        sessionStats.dropped = (sessionStats.dropped || 0) + 1;
        sessionStats.total = Math.max(0, (sessionStats.total || 0) - 1);
      }
      session.shift();
      return nextQuestion();
    }
    questionStarted = Date.now();
  }

  // Sprint turns take their retrieval level from the learner's own record, and a
  // consolidation keeps the level chosen when it was queued. Every other session
  // keeps the existing rotation, so their behaviour is unchanged.
  function questionModeFor(item) {
    if (item.match) return null;
    if (item.practice) return MODES.SPELLING;
    if (item.consolidation) return item.demand || MODES.RECALL;
    // A planned priority turn owns its exercise type; the classic sessions keep
    // the rotation they were verified with.
    if (item.exercisePlanned) return item.exercise;
    if (sessionStats?.mode === 'sprint') return sprintRetrievalDemand(item.progress);
    return null;
  }

  // The preference can change mid-session, so a card whose introduction was
  // skipped is marked introduced: switching "show meanings" back on must not
  // re-open an introduction for a card the learner has already been asked about.
  // Nothing here is persisted — `taught` lives on the session item.
  function markIntroduced(item) {
    if (!item) return;
    if (item.match) for (const pair of matchFirstLookPairs(item)) pair.taught = true;
    item.taught = true;
  }

  function startFirstLookQuiz() {
    if (!firstLook || !session?.length) return;
    const item = session[0];
    if (item.match) {
      for (const pair of matchFirstLookPairs(item)) pair.taught = true;
    }
    item.taught = true; // Introduction is shown once per card per session.
    nextQuestion();
    renderFlashcard(root.querySelector('#content'));
  }

  function matchFirstLookBody(item) {
    const pairs = matchFirstLookPairs(item);
    const rows = pairs.map(pair => `
              <div class="first-look-row">
                <p class="first-look-word"><span class="vocab-word">${escapeHtml(pair.vocab.word)}</span> <span class="vocab-pos">${escapeHtml(pair.vocab.pos)}</span></p>
                <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(pair.vocab.meaning)}</strong></p>
                ${vocabularyMetadataHtml(pair.vocab)}${exampleHtml(pair.vocab)}
              </div>`).join('');
    return `
            <div class="mode-label">Từ mới · học trước khi nối cặp</div>
            <div class="first-look first-look--board">
              ${rows}
              <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, các từ trên sẽ xuất hiện trong bàn nối cặp.</p>
              <div class="actions"><button class="btn primary" id="start-quiz">Bắt đầu nối cặp <kbd>Enter</kbd></button></div>
            </div>`;
  }

  function firstLookBody(item) {
    if (item.match) return matchFirstLookBody(item);
    return `
            <div class="mode-label">Từ mới · học trước khi kiểm tra</div>
            <div class="prompt"><span class="vocab-word">${escapeHtml(item.vocab.word)}</span></div><div class="sub-prompt"><span class="vocab-pos">${escapeHtml(item.vocab.pos)}</span></div>
            <div class="first-look">
              <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(item.vocab.meaning)}</strong></p>
              ${vocabularyMetadataHtml(item.vocab)}${exampleHtml(item.vocab)}
              <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi lịch ôn. Sau khi bấm nút, từ sẽ được kiểm tra ngay bằng một câu hỏi ngắn.</p>
              <div class="actions"><button class="btn primary" id="start-quiz">Bắt đầu kiểm tra <kbd>Enter</kbd></button></div>
            </div>`;
  }

  function currentConsolidationGap(item) {
    if (!item?.consolidation) return SPRINT_CONSOLIDATION_GAP;
    if (Number.isInteger(item.firstPassTurn) && Number.isInteger(sessionStats?.completedTurns)) {
      return Math.max(0, sessionStats.completedTurns - item.firstPassTurn - 1);
    }
    return Number.isFinite(item.scheduledAfter) ? item.scheduledAfter : SPRINT_CONSOLIDATION_GAP;
  }

  function pendingTurnWords(list) {
    return (list || []).reduce((total, turn) => total + (turn.match
      ? turn.pairs.filter(pair => !pair.resolved).length
      : 1), 0);
  }

  function renderTimerRow() {
    if (!sessionStats?.timed || !sessionLimit) return '';
    const left = remainingSeconds(sessionDeadline);
    return `<div class="session-timer-row">
      <span class="timer-chip ${left <= 30 ? 'is-low' : ''}" id="session-timer" role="timer" aria-live="off" aria-label="Thời gian còn lại ${formatClock(left)}">${formatClock(left)}</span>
      <span class="timer-track" aria-hidden="true"><span id="session-timer-bar" style="width:${Math.max(0, Math.min(100, left / sessionLimit * 100))}%"></span></span>
      <span class="timer-note">Giới hạn ${formatClock(sessionLimit)} · câu bỏ trống không bị chấm sai</span>
    </div>`;
  }

  function pendingChips() {
    if (!skippedIds.size) return '';
    const chips = [...skippedIds].map(id => {
      const entry = vocabulary.find(item => item.id === id);
      return `<button type="button" class="pending-chip" data-return-id="${escapeHtml(id)}"><span class="pending-dot" aria-hidden="true"></span>${escapeHtml(entry?.word || id)}<span class="pending-hint">quay lại</span></button>`;
    }).join('');
    return `<div class="pending-row" role="group" aria-label="Câu đã bỏ qua"><span class="pending-label">Đã bỏ qua (${skippedIds.size})</span>${chips}</div>`;
  }

  function exerciseNote(item) {
    if (item.practice) return '<p class="turn-note">Luyện lại · lượt này không thay đổi lịch ôn hay độ chính xác lần đầu.</p>';
    if (item.consolidation) return `<p class="turn-note">${escapeHtml(consolidationTurnNote(currentConsolidationGap(item)))}</p>`;
    return '';
  }

  function renderMatchBoard(item) {
    const state = matchState || (matchState = createMatchState(item));
    const resolvedIds = new Set(state.turn.pairs.filter(pair => pair.resolved).map(pair => pair.vocab.id));
    const wrong = state.wrongAt && state.wrongSeq ? state.wrongAt : null;
    const words = state.words.map(id => {
      const entry = vocabulary.find(candidate => candidate.id === id);
      const selected = state.selectedWord === id;
      const done = resolvedIds.has(id);
      // Only the two tiles of the completed wrong attempt are flashed: the
      // word that was picked and the meaning it was paired with.
      const flashed = wrong && wrong.seq === state.wrongSeq && wrong.word === id;
      return `<button type="button" class="match-tile match-tile--word ${selected ? 'is-selected' : ''} ${done ? 'is-done' : ''} ${flashed ? 'is-wrong' : ''}" data-match-word="${escapeHtml(id)}" aria-pressed="${selected}" ${done ? 'disabled' : ''}><span class="vocab-word">${escapeHtml(entry?.word || '')}</span></button>`;
    }).join('');
    const meanings = state.meanings.map(meaning => {
      const selected = state.selectedMeaning === meaning.id;
      const done = resolvedIds.has(meaning.id);
      const flashed = wrong && wrong.seq === state.wrongSeq && wrong.meaning === meaning.id;
      return `<button type="button" class="match-tile match-tile--meaning ${selected ? 'is-selected' : ''} ${done ? 'is-done' : ''} ${flashed ? 'is-wrong' : ''}" data-match-meaning="${escapeHtml(meaning.id)}" aria-pressed="${selected}" ${done ? 'disabled' : ''}><span class="vocab-meaning">${escapeHtml(meaning.text)}</span></button>`;
    }).join('');
    const progress = state.turn.pairs.filter(pair => pair.resolved).length;
    return `
      <div class="mode-label">Nối cặp · ${progress}/${state.turn.pairs.length} cặp</div>
      <p class="match-hint">Chọn một từ tiếng Anh rồi chọn nghĩa tiếng Việt tương ứng. Có thể dùng Tab và Enter thay cho chuột.</p>
      ${wrong && state.wrongSeq ? `<p class="match-error" role="status">Cặp vừa chọn chưa đúng. Hãy thử cặp khác.</p>` : ''}
      <div class="match-board" role="group" aria-label="Nối từ với nghĩa">
        <div class="match-column" aria-label="Từ tiếng Anh">${words}</div>
        <div class="match-column" aria-label="Nghĩa tiếng Việt">${meanings}</div>
      </div>`;
  }

  function renderFlashcard(container) {
    if (!session?.length) { renderLearn(container); return; }
    const item = session[0];
    const matchTurn = item.match === true;
    const consolidationTurn = item.consolidation === true;
    const actualGap = consolidationTurn ? currentConsolidationGap(item) : null;
    const totalAttempts = sessionStats.total + sessionStats.practiceTotal + sessionStats.consolidationTotal;
    const pending = pendingTurnWords(session);
    const done = Math.max(0, totalAttempts - pending);
    const percent = totalAttempts ? Math.round(done / totalAttempts * 100) : 0;
    // A revealed answer locks the answer controls; grading then comes from self-assessment.
    const locked = answered || revealed;
    // A consolidation turn exists to check that the word is retrievable after a
    // gap, so skipping it would silently drop the evidence the turn was queued for.
    const canSkip = !locked && !consolidationTurn && !matchTurn;
    const options = question?.options || [];
    const exerciseName = matchTurn ? EXERCISE_TYPES.MATCH : (question?.exercise || item.exercise);
    const modeText = matchTurn ? 'Nối cặp'
      : exerciseName === EXERCISE_TYPES.MC4 ? EXERCISE_LABELS[EXERCISE_TYPES.MC4]
        : modeLabel(question?.mode);
    const flaggedHere = favorites.has(item.vocab.id);
    const handOff = handOffForDisplay(lastAnswer, matchTurn ? (item.pairs || []).map(pair => pair.vocab) : [item.vocab]);
    container.innerHTML = `
      <div class="flashcard-wrap">
        <div class="page-header"><div><h1>Phiên học</h1><p>${escapeHtml(sessionModeLabel(sessionStats.mode))} · ${sessionStats.queued ?? sessionStats.total} từ đã xếp · ${session.length} lượt còn lại</p></div><button class="btn" id="exit-session">Thoát phiên</button></div>
        <div class="session-progress" aria-label="Tiến độ phiên" role="progressbar" aria-valuenow="${percent}" aria-valuemin="0" aria-valuemax="100"><span style="width:${percent}%"></span></div>
        ${renderTimerRow()}
        ${pendingChips()}
        <article class="flashcard" data-turn-seq="${sessionStats.turnSeq || 0}" data-exercise="${escapeHtml(exerciseName || '')}" ${consolidationTurn ? `data-scheduled-gap="${item.scheduledAfter ?? 0}" data-actual-gap="${actualGap}"` : ''}>
          <div class="flashcard-head">
            <span class="card-counter"><b>${Math.min(done + 1, totalAttempts)}</b> / ${totalAttempts} lượt · ${session.length} còn lại</span>
            <div class="flashcard-head-actions">
              <span class="card-cefr" role="group" aria-label="${language === 'en' ? 'CEFR level of the sense being studied' : 'Mức CEFR của nghĩa đang học'}">${entryCefrBadgesHtml(deck.find(entry => entry.id === item.vocab.id) || item.vocab, cefrSelection)}</span>
              <span class="state-pill state-${escapeHtml(item.progress.state)}">${escapeHtml(stateLabel(item.progress.state))}</span>
              <button class="fav ${flaggedHere ? 'active' : ''}" id="favorite-card" aria-label="${flaggedHere ? 'Bỏ yêu thích' : 'Thêm yêu thích'}" aria-pressed="${flaggedHere}"><span aria-hidden="true">${flaggedHere ? '★' : '☆'}</span></button>
              <button class="flag ${flagged.has(item.vocab.id) ? 'active' : ''}" id="flag-card" aria-label="${flagged.has(item.vocab.id) ? 'Bỏ đánh dấu từ khó' : 'Đánh dấu từ khó'}" aria-pressed="${flagged.has(item.vocab.id)}">${iconMarkup('flag')}</button>
              <button class="btn small meaning-toggle ${meaningsHidden() ? 'is-hiding' : ''}" id="meaning-toggle" aria-pressed="${meaningsHidden()}" title="${meaningsHidden() ? 'Đang ẩn nghĩa trước khi trả lời · bấm để hiện' : 'Đang hiện nghĩa trước khi trả lời · bấm để ẩn'}">${iconMarkup(meaningsHidden() ? 'eyeOff' : 'eye')}${meaningsHidden() ? 'Nghĩa: ẩn' : 'Nghĩa: hiện'}</button>
              <button class="btn small" id="skip-card" ${canSkip ? '' : 'disabled'}>Bỏ qua</button>
            </div>
          </div>
          <div class="flashcard-body">
            ${handOff ? `<div class="handoff-strip" role="status" aria-live="polite"><span class="handoff-mark" aria-hidden="true">${handOff.correct ? '✓' : '✕'}</span>${handOff.word ? `<span><strong class="vocab-word">${escapeHtml(handOff.word)}</strong> · <span class="vocab-meaning">${escapeHtml(handOff.meaning)}</span></span>` : ''}<span class="handoff-note">${handOff.correct ? 'Đã trả lời đúng' : 'Chưa đúng'}</span></div>` : ''}
            ${firstLook ? firstLookBody(item) : matchTurn ? `
              ${renderMatchBoard(item)}
              <div id="feedback-area"></div>`
            : `
            <div class="mode-label">${item.practice ? 'Luyện lại · ' : ''}${consolidationTurn ? 'Củng cố · ' : ''}${modeText} · ${escapeHtml(item.vocab.pos)}</div>
            <div class="prompt">${escapeHtml(question.prompt)}</div><div class="sub-prompt">${escapeHtml(question.subPrompt || '')}</div>
            ${exerciseNote(item)}
            <div id="question-area"></div>
            ${question.mode === MODES.FLASHCARD && !revealed ? `<div class="flip-hint"><span>Nhấn <kbd>Space</kbd> hoặc bấm nút để lật thẻ</span><button class="btn primary" id="flip-card">Lật thẻ</button></div>` : ''}
            ${revealed && !answered ? `<div class="reveal"><strong class="vocab-word">${escapeHtml(question.answer)}</strong><span>Bạn đã xem đáp án, nên các lựa chọn bên trên đã bị khóa. Hãy tự đánh giá trung thực.</span><div class="actions" style="justify-content:center;margin-top:10px"><button class="btn primary small" id="reveal-correct">Nhớ được</button><button class="btn danger small" id="reveal-wrong">Chưa nhớ</button></div></div>` : ''}
            <div id="feedback-area"></div>`}
          </div>
          <div class="card-footer"><span><span>Đúng ${item.progress.correctCount}</span><span>Sai ${item.progress.wrongCount}</span><span>Khó ${Math.round(item.progress.difficulty * 100)}%</span></span><span>${firstLook ? '<kbd>Enter</kbd> bắt đầu kiểm tra' : matchTurn ? 'Nối đủ cặp để tiếp tục' : question?.mode === MODES.FLASHCARD && !revealed ? '<kbd>Space</kbd> lật thẻ' : consolidationTurn ? 'Lượt củng cố · <kbd>Space</kbd> lật' : '<kbd>Space</kbd> lật · <kbd>Enter</kbd> tiếp'}</span></div>
        </article>
      </div>
    `;
    const meaningToggle = container.querySelector('#meaning-toggle');
    meaningToggle?.addEventListener('click', () => {
      setMeanings(meaningsHidden() ? MEANING_MODES.SHOW : MEANING_MODES.HIDE);
    });
    if (firstLook) {
      const startButton = container.querySelector('#start-quiz');
      startButton.addEventListener('click', startFirstLookQuiz);
      // Shell rendering focuses the view container; take focus back afterwards
      // so the keyboard can start the quiz without hunting for the button.
      setTimeout(() => startButton.focus({ preventScroll: true }), 0);
    } else if (matchTurn) {
      const board = container.querySelector('.match-board');
      const chooseMatchTile = (side, id) => {
        if (!matchState || answered) return;
        const resolvedIds = new Set(matchState.turn.pairs
          .filter(pair => pair.resolved).map(pair => pair.vocab.id));
        const next = applyMatchSelection({
          selectedWord: matchState.selectedWord,
          selectedMeaning: matchState.selectedMeaning,
          resolvedIds
        }, side, id);
        matchState.selectedWord = next.selectedWord;
        matchState.selectedMeaning = next.selectedMeaning;
        if (next.attempt) {
          resolveMatchAttempt(next.attempt);
        } else {
          // A fresh selection after a wrong pair clears that pair's flash:
          // the mark belongs to the completed attempt, not to this tile.
          matchState.wrongAt = null;
          renderFlashcard(container);
        }
        // The board was re-rendered; put focus back on the tile that was
        // activated (or the first open word) so keyboard play can continue.
        if (!answered) {
          const attr = side === 'word' ? 'data-match-word' : 'data-match-meaning';
          const tile = container.querySelector(`[${attr}="${CSS.escape(id)}"]:not(:disabled)`)
            || container.querySelector('[data-match-word]:not(:disabled)');
          tile?.focus({ preventScroll: true });
        }
      };
      board?.querySelectorAll('[data-match-word]').forEach(button => button.addEventListener('click', event => {
        if (event.detail > 1) return;
        chooseMatchTile('word', button.dataset.matchWord);
      }));
      board?.querySelectorAll('[data-match-meaning]').forEach(button => button.addEventListener('click', event => {
        if (event.detail > 1) return;
        chooseMatchTile('meaning', button.dataset.matchMeaning);
      }));
      if (answered) renderMatchFeedback(container);
    } else {
      if (question.mode === MODES.FLASHCARD) {
        const flipButton = container.querySelector('#flip-card');
        flipButton?.addEventListener('click', () => { revealed = true; renderFlashcard(container); });
      }
      const questionArea = container.querySelector('#question-area');
      if (question.mode === MODES.SPELLING || question.mode === MODES.FILL_VI) {
        const vietnamese = question.mode === MODES.FILL_VI;
        const label = vietnamese ? 'Nhập nghĩa tiếng Việt' : 'Nhập từ tiếng Anh';
        const placeholder = vietnamese ? 'Gõ nghĩa tiếng Việt…' : 'Gõ từ tiếng Anh…';
        questionArea.innerHTML = `<div class="spelling"><input id="spelling-input" data-input="${vietnamese ? 'vi' : 'en'}" aria-label="${label}" autocomplete="off" spellcheck="false" lang="${vietnamese ? 'vi' : 'en'}" placeholder="${placeholder}" ${locked ? 'disabled' : ''}><button class="btn primary" id="submit-answer" ${locked ? 'disabled' : ''}>Xác nhận</button></div>${vietnamese ? '<div class="input-note">Chấp nhận cách viết đã ghi trong từ điển của ứng dụng, kể cả từng nghĩa khi mục có nhiều nghĩa.</div>' : `<div style="margin-top:8px;color:var(--muted);font-size:.75rem">Gợi ý: <span class="code">${escapeHtml(question.hint)}</span></div>`}`;
        const input = questionArea.querySelector('#spelling-input');
        input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); handleAnswer(input.value); } });
        questionArea.querySelector('#submit-answer').addEventListener('click', () => handleAnswer(input.value));
        if (!locked) setTimeout(() => input.focus(), 0);
      } else if (question.mode === MODES.FLASHCARD) {
        questionArea.innerHTML = '';
      } else {
        // These controls are ordinary buttons in a named group: they implement no
        // radio semantics, no checked state and no arrow-key navigation, so the
        // group is labelled for what it actually contains.
        const optionsLabel = question.mode === MODES.RECOGNITION ? 'Chọn nghĩa tiếng Việt' : 'Chọn từ tiếng Anh';
        questionArea.innerHTML = `<div class="options" role="group" aria-label="${optionsLabel}">${options.map((option, index) => `<button class="option ${answerResult && option.correct ? 'correct' : ''} ${answerResult && answerResult.selected === option.id && !answerResult.correct ? 'wrong' : ''} ${revealed && !answered ? 'locked' : ''}" data-option="${escapeHtml(option.id)}" ${locked ? 'disabled' : ''}><span class="option-index">${index + 1}</span><span>${escapeHtml(option.text)}</span></button>`).join('')}</div>`;
        questionArea.querySelectorAll('[data-option]').forEach(button => button.addEventListener('click', event => {
          // The second click of a double-click must not grade the card that the
          // first click just replaced.
          if (event.detail > 1) return;
          handleAnswer(button.dataset.option);
        }));
      }
      if (revealed && !answered) container.querySelector('#reveal-correct')?.focus({ preventScroll: true });
    }
    container.querySelector('#favorite-card').addEventListener('click', () => toggleFavorite(item.vocab.id));
    container.querySelector('#flag-card').addEventListener('click', () => toggleFlagged(item.vocab.id));
    container.querySelector('#skip-card').addEventListener('click', event => {
      // The second click of a double-click must not rotate the queue twice.
      if (event.detail > 1) return;
      skipCard();
    });
    container.querySelectorAll('[data-return-id]').forEach(button => button.addEventListener('click', event => {
      if (event.detail > 1) return;
      returnToSkipped(button.dataset.returnId);
    }));
    container.querySelector('#exit-session').addEventListener('click', () => { clearActiveSession(); renderShell(); });
    container.querySelector('#reveal-correct')?.addEventListener('click', () => handleAnswer('__revealed_correct__', true));
    container.querySelector('#reveal-wrong')?.addEventListener('click', () => handleAnswer('__revealed_wrong__', false));
    if (answered && !matchTurn) renderFeedback(container);
    if (answerResult?.pendingSelfAssessment) {
      const area = container.querySelector('#feedback-area');
      area.innerHTML = ambiguousPanelMarkup(answerResult.given);
      area.querySelector('#ambiguous-correct').addEventListener('click', () => handleAnswer('__ambiguous__', true));
      area.querySelector('#ambiguous-wrong').addEventListener('click', () => handleAnswer('__ambiguous__', false));
      area.querySelector('#ambiguous-correct').focus({ preventScroll: true });
    }
    if (sessionTimer) updateTimerDom(remainingSeconds(sessionDeadline));
  }

  function modeLabel(mode) {
    return ({
      recognition: 'Nhận diện',
      recall: 'Gợi nhớ ngược',
      spelling: 'Chính tả',
      cloze: 'Điền vào ngữ cảnh',
      fill_vi: 'Gõ nghĩa',
      flashcard: 'Flashcard'
    })[mode] || mode;
  }

  function handleAnswer(answer, forced = null) {
    // A graded turn stays graded: re-activating a self-assessment button must not
    // grade the same answer twice or advance the schedule twice.
    if (answered) return;
    if (!canGradeBySelection({ answered, revealed, hasQuestion: Boolean(question) }) && forced === null) return;
    if (!session?.length) return;
    if (forced === null && !hasSubmissionAnswer(question, answer)) {
      toast('Hãy nhập câu trả lời trước khi xác nhận.');
      return;
    }
    const item = session[0];
    let grade = null;
    let correct;
    if (forced !== null) {
      correct = Boolean(forced);
    } else {
      grade = gradeAnswer(question, answer, { vocabulary: deck });
      if (grade.status === 'ambiguous') {
        // The dataset contains this answer for another word: it is evidence, not
        // a mistake, so nothing is graded until the learner decides.
        answerResult = { pendingSelfAssessment: true, ambiguous: true, given: String(answer ?? ''), grade };
        renderFlashcard(root.querySelector('#content'));
        root.querySelector('#ambiguous-correct')?.focus({ preventScroll: true });
        return;
      }
      correct = grade.correct;
    }
    const firstPass = !item.practice && !item.consolidation;
    // The demand this question was actually asked at, read before the answer
    // changes the stored state. A consolidation carries the level it was queued at.
    const demand = item.demand || (firstPass && sessionStats.mode === 'sprint'
      ? sprintRetrievalDemand(item.progress) : null);
    const turnIndex = sessionStats.completedTurns || 0;
    const actualGap = item.consolidation ? currentConsolidationGap(item) : null;
    // Immediate post-feedback retrieval and delayed consolidation are session
    // practice turns, not scheduled reviews: neither may alter progress or streak.
    if (firstPass) {
      const updated = updateProgress(progress[item.vocab.id], correct, Date.now() - questionStarted);
      progress[item.vocab.id] = updated;
      item.progress = updated;
      if (!correct && queuePractice(session, item)) sessionStats.practiceTotal += 1;
      if (sessionStats.mode === 'sprint'
        && needsConsolidationTurn({ correct, demand })
        && queueConsolidation(session, item, consolidationDemand({ correct, demand }), SPRINT_CONSOLIDATION_GAP, turnIndex)) {
        sessionStats.consolidationTotal += 1;
      }
      if (streakCountsAnswer({ firstPass, correct })) updateStreak();
      persist();
      celebrateIfEarned();
    }
    // Whatever kind of turn this was, it graded: the pending-skip marker (if a
    // practice retry was skipped while it waited) no longer describes the word.
    skippedIds.delete(item.vocab.id);
    sessionStats.completedTurns = turnIndex + 1;
    answered = true;
    answerResult = {
      correct,
      selected: answer,
      revealed,
      consolidation: item.consolidation === true,
      actualGap,
      grade,
      selfAssessed: forced !== null,
      alias: grade?.status === 'alias'
    };
    if (item.practice) {
      if (correct) sessionStats.practiceCorrect += 1; else sessionStats.practiceWrong += 1;
    } else if (item.consolidation) {
      if (correct) sessionStats.consolidationCorrect += 1; else sessionStats.consolidationWrong += 1;
    } else {
      if (correct) sessionStats.correct += 1; else sessionStats.wrong += 1;
    }
    if (shouldHandOffImmediately({
      mode: sessionStats.mode, correct, practice: item.practice,
      consolidation: item.consolidation, revealed
    })) {
      lastAnswer = { correct, word: item.vocab.word, meaning: item.vocab.meaning };
      advanceCard();
      return;
    }
    lastAnswer = null;
    renderFlashcard(root.querySelector('#content'));
  }

  function renderFeedback(container) {
    const item = session[0];
    const correct = answerResult.correct;
    const consolidation = answerResult.consolidation === true;
    const answerText = question.answer;
    const retryNote = !correct && !item.practice && !consolidation && item.practiceQueued
      ? `<p>Bạn sai từ này ${item.progress.wrongCount} lần. Đã xếp một lượt gõ lại sau các thẻ còn lại; từ vẫn đến hạn ôn.</p>` : '';
    const practiceNote = item.practice
      ? '<p>Lượt luyện đã hoàn tất. Lịch ôn và kết quả lần đầu được giữ nguyên; hãy ôn lại khi đến hạn.</p>' : '';
    const consolidationNote = consolidation
      ? `<p>${escapeHtml(consolidationResultNote(correct, answerResult.actualGap))}</p>` : '';
    container.querySelector('#feedback-area').innerHTML = `<div class="feedback ${correct ? 'correct' : 'wrong'}" role="alert"><div class="feedback-title">${correct ? '✓ Chính xác!' : `✕ Chưa đúng · Đáp án: ${escapeHtml(answerText)}`}</div><p><strong class="vocab-word">${escapeHtml(item.vocab.word)}</strong> ${entryCefrBadgesHtml(item.vocab, cefrSelection)} · <span class="vocab-meaning">${escapeHtml(item.vocab.meaning)}</span></p>${vocabularyMetadataHtml(item.vocab)}${retryNote}${practiceNote}${consolidationNote}${answerResult.revealed ? '<p>Lượt này được chấm theo tự đánh giá vì bạn đã xem đáp án trước đó.</p>' : ''}${exampleHtml(item.vocab)}<p style="color:var(--muted);font-size:.75rem">Lần ôn tiếp theo: ${formatNextReview(item.progress.nextReview, language)} · trạng thái: ${stateLabel(item.progress.state)}</p><div class="actions" style="margin-top:12px"><button class="btn primary full" id="next-card">Tiếp tục <kbd>Enter</kbd></button></div></div>`;
    const nextButton = container.querySelector('#next-card');
    nextButton.addEventListener('click', advanceCard);
    nextButton.focus({ preventScroll: true });
  }

  function advanceCard() {
    if (!answered || !session?.length) return;
    session.shift();
    if (!session.length) return finishSession();
    nextQuestion();
    renderShell();
  }

  function skipCard() {
    if (!session?.length || answered || revealed) return;
    if (session[0].consolidation || session[0].match) return;
    // A skipped card stays unanswered: it is remembered here so the summary can
    // count it as pending rather than as a wrong answer, and it can be reopened.
    skippedIds.add(session[0].vocab.id);
    lastAnswer = null;
    skipSessionCard(session, sessionStats?.completedTurns || 0, SPRINT_CONSOLIDATION_GAP);
    nextQuestion();
    renderFlashcard(root.querySelector('#content'));
  }

  function returnToSkipped(id) {
    if (!session?.length || !id) return;
    if (!bringSessionCardToFront(session, id)) return;
    skippedIds.delete(id);
    lastAnswer = null;
    answered = false;
    nextQuestion();
    renderFlashcard(root.querySelector('#content'));
    root.querySelector('#content')?.focus({ preventScroll: true });
  }

  // A full shell re-render loses whatever the learner already typed. When a card
  // is on screen the star/flag buttons are the only things that changed, so they
  // are refreshed in place.
  function refreshCardToggles(id = null) {
    // Only the card on screen can be refreshed in place; from any other view the
    // surrounding list is what changed.
    if (view !== 'learn') return false;
    const item = session?.[0];
    if (!item) return false;
    if (id !== null && item.vocab.id !== id) return false;
    const fav = document.querySelector('#favorite-card');
    if (fav) {
      const on = favorites.has(item.vocab.id);
      fav.classList.toggle('active', on);
      fav.textContent = on ? '★' : '☆';
      fav.setAttribute('aria-pressed', String(on));
      fav.setAttribute('aria-label', translateUiText(on ? 'Bỏ yêu thích' : 'Thêm yêu thích', language));
    }
    const flag = document.querySelector('#flag-card');
    if (flag) {
      const on = flagged.has(item.vocab.id);
      flag.classList.toggle('active', on);
      flag.setAttribute('aria-pressed', String(on));
      flag.setAttribute('aria-label', translateUiText(on ? 'Bỏ đánh dấu từ khó' : 'Đánh dấu từ khó', language));
    }
    return true;
  }

  function toggleFlagged(id) {
    if (!validIds.has(id)) return;
    const removing = flagged.has(id);
    if (removing) flagged.delete(id); else flagged.add(id);
    if (!saveFlagged(flagged, storage)) {
      if (removing) flagged.add(id); else flagged.delete(id);
      toast('Không thể lưu danh sách từ khó trên thiết bị này.', 'error');
      return;
    }
    toast(removing ? 'Đã bỏ đánh dấu từ khó.' : 'Đã đánh dấu từ khó.', removing ? 'info' : 'success');
    if (!refreshCardToggles(id)) renderShell();
  }

  function renderMatchFeedback(container) {
    const result = answerResult;
    const turn = matchState?.turn;
    if (!result?.match || !turn) return;
    const rows = turn.pairs.map(pair => `<div class="match-result-row ${pair.missed ? 'is-wrong' : 'is-correct'}"><span aria-hidden="true">${pair.missed ? '✕' : '✓'}</span><span><strong class="vocab-word">${escapeHtml(pair.vocab.word)}</strong> · <span class="vocab-meaning">${escapeHtml(pair.vocab.meaning)}</span></span></div>`).join('');
    container.querySelector('#feedback-area').innerHTML = `<div class="feedback ${result.correct ? 'correct' : 'wrong'}" role="alert">
      <div class="feedback-title">${result.correct ? '✓ Đúng cả bàn' : `✕ ${result.correctCount}/${result.total} cặp đúng ngay lần đầu`}</div>
      <div class="match-result">${rows}</div>
      <p>Mỗi từ trong bàn được chấm đúng một lần. Từ nối sai được tính là chưa đúng ở lần đầu và vẫn đến hạn ôn theo thuật toán hiện có.</p>
      <div class="actions" style="margin-top:12px"><button class="btn primary full" id="next-card">Tiếp tục <kbd>Enter</kbd></button></div></div>`;
    container.querySelector('#next-card').addEventListener('click', advanceCard);
    container.querySelector('#next-card').focus({ preventScroll: true });
  }

  function ambiguousPanelMarkup(given) {
    return `<div class="feedback ambiguous" role="status"><div class="feedback-title">Chưa đủ căn cứ để chấm tự động</div><p>Bạn nhập “${escapeHtml(given)}”. Chuỗi này là nghĩa của một từ khác trong kho, nên ứng dụng không tự chấm đúng hay sai. Hãy tự đánh giá trung thực.</p><div class="actions" style="margin-top:10px"><button class="btn primary small" id="ambiguous-correct">Tôi đã trả lời đúng</button><button class="btn danger small" id="ambiguous-wrong">Chưa đúng</button></div></div>`;
  }


  function repeatCurrent() {
    if (!answered || !session?.length) return;
    // A consolidation turn is already the second retrieval; it does not spawn a
    // third one, and it never becomes a first-pass practice retry.
    if (session[0].consolidation) return;
    if (queuePractice(session, session[0])) {
      sessionStats.practiceTotal += 1;
      toast('Đã xếp một lượt luyện sau các thẻ còn lại, không đổi lịch ôn.');
    }
    advanceCard();
  }

  // `rerender: false` lets the search view redraw only its own result list, which
  // keeps the active query, filters, sort order, page and visible results.
  function toggleFavorite(id, rerender = true) {
    const removing = favorites.has(id);
    if (removing) favorites.delete(id); else favorites.add(id);
    if (saveFavorites(favorites, storage)) {
      toast(removing ? 'Đã bỏ yêu thích.' : 'Đã thêm vào yêu thích.', removing ? 'info' : 'success');
    } else {
      toast('Không thể lưu danh sách yêu thích trên thiết bị này.', 'error');
    }
    if (rerender && !refreshCardToggles(id)) renderShell();
  }

  function finishSession({ expired = false } = {}) {
    if (!sessionStats) { renderShell(); return; }
    stopSessionTimer();
    const total = sessionStats.total;
    const accuracy = total ? Math.round(sessionStats.correct / total * 100) : 0;
    // A question that was skipped or ran out of time was never answered: it is
    // reported as pending, and it is not part of correct/wrong.
    const stillQueued = session ? pendingTurnWords(session) : 0;
    const unanswered = expired
      ? Math.max(sessionStats.unanswered || 0, stillQueued)
      : skippedIds.size;
    const duration = Math.max(1, Math.round((Date.now() - sessionStats.startedAt) / 1000));
    // Only a session with at least one graded answer is a learning event. An
    // all-skipped or timed-out session is reported in the summary, but it must
    // not enter the accuracy history or earn the completed-session XP bonus.
    const gradedAnswers = sessionStats.correct + sessionStats.wrong;
    if (gradedAnswers > 0) {
      history.push({
        date: new Date().toISOString(),
        total,
        correct: sessionStats.correct,
        wrong: sessionStats.wrong,
        accuracy,
        mode: sessionStats.mode,
        durationSec: duration
      });
      // Trim in memory too, so the dashboard count, what is stored and what an
      // export contains all describe the same retention window.
      history = history.slice(-HISTORY_LIMIT);
      saveHistory(history, storage);
    }
    const xpNow = calculateXp({ progressMap: progress, history });
    const badges = evaluateBadges({ stats: stats(), streak, xp: xpNow, seen: seenBadges });
    // A perfect session of at least five graded words is a real milestone; a
    // single answer or a reopened summary is not.
    if (!expired && total >= 5 && accuracy === 100) launchConfetti();
    sessionSummary = {
      ...sessionStats,
      accuracy,
      duration,
      unanswered,
      expired,
      xpGained: Math.max(0, xpNow - sessionXpStart),
      xpTotal: xpNow,
      badges: badges.filter(badge => badge.earned),
      newBadges: [...sessionBadges],
      dropped: sessionStats.dropped || 0,
      plannedTurns: sessionStats.plannedTurns || total
    };
    // Counters only: what was asked and how it went, never which words.
    recordTelemetry('session-end', expired ? 'expired' : 'completed', {
      turns: total, correct: sessionStats.correct, wrong: sessionStats.wrong,
      unanswered, graded: gradedAnswers
    });
    session = null;
    question = null;
    answered = false;
    firstLook = false;
    lastAnswer = null;
    matchState = null;
    skippedIds = new Set();
    renderShell();
  }

  function renderSummary(container) {
    const summary = sessionSummary;
    const exerciseRows = EXERCISE_ORDER
      .filter(type => (summary.exerciseCounts?.[type] || 0) > 0)
      .map(type => `<li><span>${escapeHtml(EXERCISE_LABELS[type])}</span><strong>${summary.exerciseCounts[type]}</strong></li>`)
      .join('');
    const earned = (summary.badges || []).filter(badge => badge.earned);
    const newBadges = (summary.newBadges || [])
      .map(id => earned.find(badge => badge.id === id) || BADGE_DEFINITIONS.find(badge => badge.id === id))
      .filter(Boolean);
    container.innerHTML = `<div class="summary">
      <section class="panel summary-hero">
        <div class="panel-body">
          <div class="summary-mark" aria-hidden="true">${iconMarkup(summary.expired ? 'clock' : 'check')}</div>
          <h2>${summary.expired ? 'Hết giờ · phiên đã kết thúc' : 'Hoàn thành phiên học'}</h2>
          <p>${summary.total} từ · ${formatDuration(summary.duration, language)} · ${escapeHtml(sessionModeLabel(summary.mode))}</p>
          <div class="summary-grid">
            <div><strong>${summary.accuracy}%</strong><span>Chính xác lần đầu</span></div>
            <div><strong style="color:var(--success)">${summary.correct}</strong><span>Đúng</span></div>
            <div><strong style="color:var(--danger)">${summary.wrong}</strong><span>Sai</span></div>
            <div><strong>${unansweredLabel(summary)}</strong><span>Bỏ trống</span></div>
          </div>
          ${summary.expired ? `<p class="summary-note">Hết giờ trước khi trả lời hết câu. ${summary.unanswered} câu chưa trả lời được tính là bỏ trống, không bị chấm sai và không thay đổi lịch ôn.</p>` : ''}
          ${summary.practiceTotal ? `<p>Luyện lại: ${summary.practiceCorrect} đúng · ${summary.practiceWrong} chưa đúng / ${summary.practiceTotal} lượt. Không tính vào độ chính xác lần đầu hay lịch ôn.</p>` : ''}
          ${summary.consolidationTotal ? `<p>Củng cố: ${summary.consolidationCorrect} đúng · ${summary.consolidationWrong} chưa đúng / ${summary.consolidationTotal} lượt, kiểm tra lại sau vài thẻ khác. Không tính vào độ chính xác lần đầu hay lịch ôn.</p>` : ''}
          ${summary.dropped ? `<p class="summary-note">${summary.dropped} từ đủ điều kiện không có dạng bài phù hợp nên không vào phiên này.</p>` : ''}
          <div class="summary-extra">
            <div class="summary-xp"><span>XP nhận trong phiên</span><strong>+${summary.xpGained}</strong><small>Tổng ${summary.xpTotal} XP</small></div>
            ${earned.length ? `<div class="summary-badges"><span>Huy hiệu đã đạt</span><div>${earned.map(badge => `<span class="badge ${newBadges.some(item => item.id === badge.id) ? 'badge--new' : ''}" title="${escapeHtml(badge.description)}">${escapeHtml(badge.label)}</span>`).join('')}</div></div>` : ''}
          </div>
          ${exerciseRows ? `<details class="summary-breakdown"><summary>Dạng bài trong phiên</summary><ul>${exerciseRows}</ul></details>` : ''}
          <div class="actions" style="justify-content:center"><button class="btn primary" id="again">Học tiếp</button><button class="btn" id="summary-dashboard">Xem tổng quan</button></div>
        </div>
      </section>
    </div>`;
    container.querySelector('#again').addEventListener('click', () => { sessionSummary = null; view = 'learn'; renderShell(); });
    container.querySelector('#summary-dashboard').addEventListener('click', () => { view = 'dashboard'; sessionSummary = null; renderShell(); });
  }

  function unansweredLabel(summary) {
    return summary.unanswered ? String(summary.unanswered) : '0';
  }

  function renderDashboard(container) {
    // Active-pool metrics come from the filtered pool; accuracy, streak, XP and
    // badges are lifetime figures and keep the whole-deck population.
    const currentStats = studyStats();
    const lifetime = stats();
    const xp = calculateXp({ progressMap: progress, history });
    const level = xpLevel(xp);
    const mastery = currentStats.total ? Math.round(currentStats.mastered / currentStats.total * 100) : 0;
    const badges = evaluateBadges({ stats: currentStats, streak, xp, seen: seenBadges });
    const colors = {
      new: 'var(--chart-new)', learning: 'var(--chart-learning)', weak: 'var(--chart-weak)',
      review: 'var(--chart-review)', mastered: 'var(--chart-mastered)'
    };
    const totalForBar = Math.max(1, currentStats.total);
    const recent = [...history].reverse().slice(0, 8);
    const distributionLabel = Object.keys(colors).map(state => `${stateLabel(state)} ${currentStats[state]}`).join(', ');
    // Weak spotlight: the words with the most recorded misses, inside the pool
    // the learner is actually studying.
    const dashboardPool = studyPoolIds();
    const weakList = Object.values(progress).filter(record => record.state === STATES.WEAK && dashboardPool.has(record.id))
      .sort((a, b) => b.wrongCount - a.wrongCount).slice(0, 5).map(record => {
        const entry = deck.find(candidate => candidate.id === record.id);
        return entry ? { entry, progress: record } : null;
      }).filter(Boolean);
    const weakSpotlight = weakList.length
      ? `<section class="panel"><div class="panel-heading">Từ yếu cần cải thiện</div><div class="panel-body weak-spotlight">${weakList.map(item => `<div class="weak-row"><span><b class="vocab-word">${escapeHtml(item.entry.word)}</b> · ${passiveGlossSegment(item.entry, { className: 'vocab-meaning weak-row-meaning', content: `<small>${escapeHtml(item.entry.meaning)}</small>` })}</span><span style="color:var(--danger);font-weight:700">${item.progress.wrongCount} lần sai</span></div>`).join('')}<button class="btn small" data-session="weak" style="margin-top:8px">Ôn từ yếu</button></div></section>`
      : '';
    const metric = (value, label, hint) => `<div class="metric-card"><strong>${value}</strong><span class="metric-label">${label}</span><span class="metric-hint">${hint}</span></div>`;
    container.innerHTML = `<div class="page-header"><div><h1>Tổng quan</h1><p>Tiến độ học trên thiết bị này. Dữ liệu không rời khỏi trình duyệt.</p></div></div>
      <p class="config-hint" id="dashboard-pool-note">${escapeHtml(language === 'en'
        ? `Due, weak and mastery figures count the ${formatCount(studyPoolIds().size)}/${formatCount(deck.length)} words inside the selected CEFR levels; accuracy, streak, XP and badges count the whole learning history.`
        : `Chỉ số đến hạn, từ yếu và thành thạo tính trên ${formatCount(studyPoolIds().size)}/${formatCount(deck.length)} từ thuộc mức CEFR đang chọn; độ chính xác, chuỗi ngày, XP và huy hiệu tính trên toàn bộ lịch sử học.`)}</p>
      <section class="metric-grid" aria-label="Năm chỉ số học tập">
        ${metric(currentStats.due, 'Từ đến hạn ôn', 'Trong phạm vi mức CEFR đang chọn')}
        ${metric(`${lifetime.accuracy}%`, 'Độ chính xác', `Trên ${lifetime.correct + lifetime.wrong} lượt chấm lần đầu, toàn bộ lịch sử`)}
        ${metric(`${mastery}%`, 'Mức độ thành thạo', `${currentStats.mastered}/${currentStats.total} từ đạt thành thạo`)}
        ${metric(currentStats.weak, 'Từ yếu cần cải thiện', 'Trong phạm vi mức CEFR đang chọn')}
        ${metric(streak.current, 'Chuỗi ngày học', `Dài nhất ${streak.longest} ngày`)}
      </section>
      <div class="two-col">
        <section class="panel"><div class="panel-heading">Điểm kinh nghiệm</div><div class="panel-body xp-panel">
          <div class="xp-amount"><strong>${xp}</strong><span>XP · cấp ${level.level}</span></div>
          <div class="xp-track" role="progressbar" aria-valuenow="${level.into}" aria-valuemin="0" aria-valuemax="${level.span}" aria-label="Tiến độ tới cấp tiếp theo"><span style="width:${Math.round(level.into / level.span * 100)}%"></span></div>
          <p class="metric-hint">+${XP_RULES.correctFirstPass} XP mỗi câu đúng lần đầu · +${XP_RULES.wrongFirstPass} XP mỗi câu sai lần đầu · +${XP_RULES.completedSession} XP mỗi phiên hoàn tất. Lượt luyện lại và củng cố không tạo XP.</p>
        </div></section>
        <section class="panel"><div class="panel-heading">Huy hiệu</div><div class="panel-body badge-grid">
          ${badges.map(badge => `<div class="badge ${badge.earned ? 'badge--earned' : 'badge--locked'}" title="${escapeHtml(badge.description)}"><strong>${escapeHtml(badge.label)}</strong><span>${escapeHtml(badge.description)}</span></div>`).join('')}
        </div></section>
      </div>
      ${weakSpotlight}
      <div class="two-col">
        <section class="panel"><div class="section-header"><h2 class="section-title">Phân bố trạng thái</h2><span style="color:var(--muted);font-size:.73rem">${currentStats.learned} đã học</span></div><div class="panel-body"><div class="bar" role="img" aria-label="${escapeHtml(distributionLabel)}">${Object.keys(colors).map(state => `<i aria-hidden="true" style="flex:${Math.max(.001, currentStats[state] / totalForBar)};background:${colors[state]}" title="${escapeHtml(stateLabel(state))}: ${currentStats[state]}"></i>`).join('')}</div><div class="legend">${Object.keys(colors).map(state => `<span><i aria-hidden="true" style="background:${colors[state]}"></i>${escapeHtml(stateLabel(state))} · ${currentStats[state]}</span>`).join('')}</div></div></section>
        <section class="panel"><div class="section-header"><h2 class="section-title">Lịch sử phiên học</h2><span style="color:var(--muted);font-size:.73rem">${history.length} phiên</span></div><div class="history">${recent.length ? recent.map(item => `<div class="history-row"><div><b>${escapeHtml(sessionModeLabel(item.mode))}</b><small>${formatDate(item.date, language)} · ${item.total} thẻ</small></div><strong>${item.accuracy}%</strong></div>`).join('') : '<div class="empty" style="padding:20px;border:0">Chưa có phiên học.</div>'}</div></section>
      </div>`;
    container.querySelectorAll('[data-session="weak"]').forEach(button => button.addEventListener('click', () => startSession('weak')));
  }

  function statCard(value, label) { return `<div class="stat-card"><strong>${value}</strong><span>${label}</span></div>`; }

  // Building the searchable text (NFD normalisation across meaning, notes, tags
  // and examples) is the expensive part of opening Tra cứu. The vocabulary never
  // changes during a session, so it is built once; only the live state and
  // favourite flags are refreshed per render.
  let searchIndexCache = null;
  function currentSearchIndex() {
    if (!searchIndexCache) searchIndexCache = createSearchIndex(vocabulary, {}, new Set(), archivedIds);
    for (const item of searchIndexCache) {
      item.progress = progress[item.entry.id];
      item.state = item.progress?.state || STATES.NEW;
      item.favorite = favorites.has(item.entry.id);
    }
    return searchIndexCache;
  }

  function renderSearch(container) {
    recordTelemetry('search-open', 'tra-cuu', { deck: deck.length });
    const index = currentSearchIndex();
    const positions = [...new Set(vocabulary.map(entry => entry.pos).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    // Lookup is a dictionary, not a study queue: it has to keep every word
    // reachable (a learner may look up a word they have not selected). It now
    // says so, and prints the study pool next to it, so the two populations can
    // never be mistaken for each other.
    container.innerHTML = `<div class="page-header"><div><h1>Tra cứu từ vựng</h1><p>Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · ${formatCount(deck.length)} từ trọng tâm · ${formatCount(archivedIds.size)} từ lưu trữ.</p>
      <p class="config-hint" id="search-pool-note">${escapeHtml(language === 'en'
        ? `Lookup keeps all ${formatCount(deck.length)} words so any word stays findable; study sessions only draw the ${formatCount(cefrDeck().length)} words inside the selected CEFR levels.`
        : `Tra cứu giữ toàn bộ ${formatCount(deck.length)} từ để bạn tìm được bất kỳ từ nào; phiên học chỉ dùng ${formatCount(cefrDeck().length)} từ thuộc các mức CEFR đang chọn.`)}</p></div></div><div class="search-tools"><input class="search-input" id="search-field" placeholder="Tìm từ hoặc nghĩa…" aria-label="Tìm kiếm từ vựng"><button class="btn" id="clear-search">Xóa</button></div><div class="filters"><select class="select" id="state-filter" aria-label="Lọc trạng thái"><option value="all">Tất cả trạng thái</option><option value="new">${stateLabel(STATES.NEW)}</option><option value="learning">${stateLabel(STATES.LEARNING)}</option><option value="weak">${stateLabel(STATES.WEAK)}</option><option value="review">${stateLabel(STATES.REVIEW)}</option><option value="mastered">${stateLabel(STATES.MASTERED)}</option><option value="due">Đến hạn</option><option value="favorites">Yêu thích</option><option value="archived">Lưu trữ (ngoài phiên học)</option></select><select class="select" id="pos-filter" aria-label="Lọc từ loại"><option value="all">Tất cả từ loại</option>${positions.map(pos => `<option value="${escapeHtml(pos)}">${escapeHtml(pos)}</option>`).join('')}</select><select class="select" id="sort-filter" aria-label="Sắp xếp"><option value="az">A → Z</option><option value="za">Z → A</option><option value="difficulty">Khó nhất</option><option value="mostWrong">Sai nhiều nhất</option><option value="dueSoon">Đến hạn sớm</option></select><label class="cefr-narrow-toggle" for="cefr-narrow"><input type="checkbox" id="cefr-narrow" ${prefs.lookupCefrNarrow ? 'checked' : ''}> <span>${language === 'en' ? 'Narrow to selected CEFR levels' : 'Chỉ hiện các mức CEFR đang chọn'}</span></label></div><div id="results"></div>`;
    const field = container.querySelector('#search-field');
    const state = container.querySelector('#state-filter');
    const pos = container.querySelector('#pos-filter');
    const sort = container.querySelector('#sort-filter');
    const results = container.querySelector('#results');
    let page = 1;
    const pageSize = 50;
    const draw = () => {
      let matches = searchVocabulary(index, field.value, { state: state.value, pos: pos.value, sort: sort.value });
      // Lookup is comprehensive by default; the learner can optionally narrow it
      // to the selected CEFR levels without hiding dictionary information by default.
      const narrow = container.querySelector('#cefr-narrow')?.checked === true;
      if (narrow) matches = matches.filter(item => entryMatchesCefr(item.entry, cefrSelection));
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      page = Math.min(page, pages);
      const visible = matches.slice((page - 1) * pageSize, page * pageSize);
      // highlight helper
      const q = field.value.trim();
      const hi = (text) => highlightMatch(text, q);
      // The scope note is its own element: it then translates on its own, and the
      // count/pattern line never has to carry a second, unrelated sentence.
      // The separator is its own aria-hidden element: the count node and the scope node
      // each translate on their own, and copied/announced text still reads as one line.
      const scopeNote = state.value === 'archived' ? '<span class="results-sep" aria-hidden="true"> · </span><span class="results-scope">mục lưu trữ không vào phiên học</span>' : '';
      // With meanings hidden the gloss column is removed from the layout rather
      // than filled with empty placeholders: the row keeps the headword, part of
      // speech, state and favourite, which is what a lookup without the gloss is
      // still good for.
      const showGloss = !meaningConcealed(presentation);
      // Each sense of a multi-sense headword is shown with its own CEFR badge;
      // a single-sense row keeps the plain gloss plus its badge.
      const glossCell = item => {
        if (!showGloss) return '';
        const senses = entrySenses(item.entry);
        if (senses.length > 1) {
          return `<span class="vocab-meaning" title="${escapeHtml(item.entry.meaning)}">${senses.map(sense => `<span class="sense-line">${hi(sense.meaning)}${cefrBadgeHtml(sense)}</span>`).join(' ')}</span>`;
        }
        return `<span class="vocab-meaning" title="${escapeHtml(item.entry.meaning)}">${hi(item.entry.meaning)}</span>`;
      };
      results.innerHTML = matches.length ? `<p class="results-meta" role="status" aria-live="polite">${formatCount(matches.length)} kết quả · trang ${page}/${pages}${scopeNote}</p><div class="vocab-list${showGloss ? '' : ' vocab-list--no-gloss'}">${visible.map(item => `<div class="vocab-row${item.archived ? ' vocab-row--archived' : ''}"><span class="vocab-word">${hi(item.entry.word)}</span><span class="card-cefr">${entryCefrBadgesHtml(item.entry)}</span><span class="vocab-pos">${escapeHtml(item.entry.pos)}</span>${glossCell(item)}${item.archived ? `<span class="state-pill state-archived" title="Mục này nằm ngoài bộ từ trọng tâm nên không vào phiên học; nghĩa và tiến độ cũ vẫn được giữ.">Lưu trữ</span>` : `<span class="state-pill state-${escapeHtml(item.state)}">${escapeHtml(stateLabel(item.state))}</span><button class="fav ${item.favorite ? 'active' : ''}" data-fav="${escapeHtml(item.entry.id)}" aria-label="${item.favorite ? 'Bỏ yêu thích' : 'Thêm yêu thích'}: ${escapeHtml(item.entry.word)}" aria-pressed="${item.favorite ? 'true' : 'false'}">${item.favorite ? '★' : '☆'}</button>`}</div>`).join('')}</div>${pages > 1 ? `<div class="pagination" role="group" aria-label="Trang kết quả">${Array.from({ length: pages }, (_, i) => `<button class="btn small ${i + 1 === page ? 'primary' : ''}" data-page="${i + 1}" aria-label="Trang ${i + 1}" ${i + 1 === page ? 'aria-current="page"' : ''}>${i + 1}</button>`).join('')}</div>` : ''}` : '<div class="empty" role="status"><strong>Không tìm thấy</strong>Thử từ khóa khác hoặc bỏ bớt bộ lọc.</div>';
      results.querySelectorAll('[data-fav]').forEach(button => button.addEventListener('click', () => {
        const id = button.dataset.fav;
        toggleFavorite(id, false); // No shell rerender: the search state must survive.
        updateSearchFavorite(index, id, favorites.has(id)); // Keep the cached index truthful.
        draw();
      }));
      results.querySelectorAll('[data-page]').forEach(button => button.addEventListener('click', () => { page = Number(button.dataset.page); draw(); }));
    };
    [field, state, pos, sort].forEach(element => element.addEventListener('input', () => { page = 1; draw(); }));
    [state, pos, sort].forEach(element => element.addEventListener('change', () => { page = 1; draw(); }));
    container.querySelector('#cefr-narrow')?.addEventListener('change', event => {
      prefs.lookupCefrNarrow = event.target.checked === true;
      savePrefs(prefs, storage);
      page = 1; draw();
    });
    container.querySelector('#clear-search').addEventListener('click', () => { field.value = ''; page = 1; draw(); field.focus(); });
    draw();
  }

  /* ---------------------------------------------------------------------
   * Phrase bank views
   * ------------------------------------------------------------------- */

  function phraseTagOf(entry, namespace) {
    const prefix = `${namespace}:`;
    const tag = (entry?.tags || []).find(value => typeof value === 'string' && value.startsWith(prefix));
    return tag ? tag.slice(prefix.length) : '';
  }

  function phraseTypeLabel(type) {
    return PHRASE_TYPES[type] || type;
  }

  // The phrase bank keeps its own ids (P001…); its list rows obey the same
  // presentation rule as the word list and never touch word progress.
  function phraseMeaningSpan(entry) {
    return passiveGloss(entry);
  }

  // Why the phrase list/practice queue can be empty, without ever changing the
  // learner's level choice for them.
  function phraseCefrEmptyMessage() {
    const selected = selectedCefrLevels(cefrSelection);
    if (!selected.length) {
      return language === 'en'
        ? 'Every CEFR level is switched off, so no phrase can enter a session. Switch one back on in Study.'
        : 'Mọi mức CEFR đang tắt nên không cụm từ nào vào phiên. Hãy bật lại một mức trong mục Học.';
    }
    return language === 'en'
      ? `No phrase belongs to the CEFR levels you selected (${selected.join(', ')}). Open one more level in Study; each phrase keeps its own level.`
      : `Không cụm từ nào thuộc các mức CEFR đang chọn (${selected.join(', ')}). Hãy mở thêm một mức trong mục Học; mỗi cụm giữ đúng mức của chính nó.`;
  }

  function startPhrasePractice() {
    if (wordsOnlyStudy()) {
      toast('Cấu hình đang là “Chỉ từ vựng” nên kho cụm từ không vào phiên học. Đổi lại thành “Từ + cụm từ” trong mục Học nếu bạn muốn luyện cụm từ.', 'error');
      return;
    }
    const items = selectPhraseSession(phrases, phraseProgress, {
      size: 10,
      type: phraseFilters.type,
      level: phraseFilters.level,
      cefrSelection
    });
    if (!items.length) {
      // The message names the level filter when that is the reason, so the
      // learner is never told only that "no phrase matches".
      toast(selectedCefrLevels(cefrSelection).length
        ? phraseCefrEmptyMessage()
        : 'Mọi mức CEFR đang tắt nên không cụm từ nào vào phiên. Hãy bật lại một mức trong mục Học.', 'error');
      return;
    }
    phraseSession = { items, index: 0, asked: 0, correct: 0, answered: false, result: null, finished: false, taught: new Set() };
    view = 'phrase-practice';
    renderShell();
  }

  function currentPhrase() {
    if (!phraseSession || phraseSession.finished) return null;
    const entry = phraseSession.items[phraseSession.index];
    if (!entry) return null;
    return { entry, question: buildPhraseQuestion(entry, phrases, { phraseProgress }) };
  }

  function answerPhrase(value) {
    const current = currentPhrase();
    if (!current || phraseSession.answered) return;
    // An unseen phrase is introduced before it can be graded.
    if (needsPhraseFirstLook(current.entry, phraseProgress, phraseSession.taught)) return;
    const result = gradePhraseAnswer(current.question, value);
    if (result.status === 'empty') {
      toast('Hãy nhập câu trả lời trước khi chấm.', 'error');
      return;
    }
    phraseSession.answered = true;
    phraseSession.asked += 1;
    phraseSession.result = result;
    if (result.correct) phraseSession.correct += 1;
    phraseProgress = recordPhraseAttempt(phraseProgress, current.entry.id, result.correct);
    if (!savePhraseProgress(phraseProgress, storage)) toast('Không thể lưu tiến độ cụm từ trên thiết bị này.', 'error');
    renderShell();
  }

  function nextPhrase() {
    if (!phraseSession?.answered) return;
    if (phraseSession.index + 1 >= phraseSession.items.length) {
      phraseSession.finished = true;
      phraseSession.answered = false;
      phraseSession.result = null;
      renderShell();
      return;
    }
    phraseSession.index += 1;
    phraseSession.answered = false;
    phraseSession.result = null;
    renderShell();
  }

  function renderPhrases(container) {
    if (phraseBankError) {
      container.innerHTML = `<div class="page-header"><div><h1>Cụm từ</h1><p>Kho cụm từ nằm trong chính tệp HTML này.</p></div></div>
        <div class="error" role="alert"><strong>Không thể đọc dữ liệu cụm từ</strong><span>${escapeHtml(phraseBankError)}</span></div>`;
      return;
    }
    const stats = phraseStats(phraseProgress, phrases);
    const types = Object.keys(PHRASE_TYPES).filter(type => phrases.some(entry => entry.type === type));
    const cefrPool = filterPhrasesByCefr(phrases, cefrSelection);
    const cefrHidden = phrases.length - cefrPool.length;
    const matches = searchPhrases(cefrPool, '', phraseFilters);
    const visible = matches.slice(0, 80);
    container.innerHTML = `<div class="page-header"><div><h1>Cụm từ</h1><p>Phrasal verbs, thành ngữ, collocations, giới từ đi kèm, cụm nối ý và mẫu cấu trúc · ${phrases.length} cụm.</p></div></div>
      <div class="search-tools"><input class="search-input" id="phrase-field" placeholder="Tìm cụm từ hoặc nghĩa…" aria-label="Tìm kiếm cụm từ" value=""></div>
      <div class="filters"><select class="select" id="phrase-type" aria-label="Lọc loại cụm"><option value="all">Tất cả loại cụm</option>${types.map(type => `<option value="${escapeHtml(type)}" ${phraseFilters.type === type ? 'selected' : ''}>${escapeHtml(phraseTypeLabel(type))}</option>`).join('')}</select>
        <select class="select" id="phrase-level" aria-label="Lọc trình độ"><option value="all">Tất cả trình độ</option>${PHRASE_LEVELS.map(level => `<option value="${level}" ${phraseFilters.level === level ? 'selected' : ''}>${level}</option>`).join('')}</select>
        <button class="btn primary" id="phrase-practice-start">Luyện ${Math.min(10, matches.length) || 0} cụm</button></div>
      <div class="panel"><div class="panel-body mini-stats">${miniStat(stats.total, 'Tổng cụm')}${miniStat(stats.practiced, 'Đã luyện')}${miniStat(`${stats.accuracy}%`, 'Chính xác')}</div></div>
      <p class="config-hint" id="phrase-cefr-note" role="status" aria-live="polite">${escapeHtml(selectedCefrLevels(cefrSelection).length
        ? (language === 'en'
          ? `CEFR filter: ${selectedCefrLevels(cefrSelection).join(', ')} · ${cefrPool.length}/${phrases.length} phrases in scope${cefrHidden ? ` · ${cefrHidden} hidden by the level filter` : ''}. Each phrase uses its own level, never the level of a word inside it.`
          : `Bộ lọc CEFR: ${selectedCefrLevels(cefrSelection).join(', ')} · ${cefrPool.length}/${phrases.length} cụm trong phạm vi${cefrHidden ? ` · ${cefrHidden} cụm bị bộ lọc mức ẩn` : ''}. Mỗi cụm dùng đúng mức của chính nó, không lấy mức của một từ bên trong.`)
        : phraseCefrEmptyMessage())}</p>
      <div id="phrase-results"></div>`;
    const field = container.querySelector('#phrase-field');
    const type = container.querySelector('#phrase-type');
    const level = container.querySelector('#phrase-level');
    const results = container.querySelector('#phrase-results');
    const startButton = container.querySelector('#phrase-practice-start');
    const draw = () => {
      const found = searchPhrases(cefrPool, field.value, phraseFilters);
      startButton.textContent = `Luyện ${Math.min(10, found.length)} cụm`;
      // Nothing to practise means nothing to click; a disabled button is clearer
      // than a toast explaining that the filter matched zero phrases.
      startButton.disabled = !found.length;
      results.innerHTML = found.length
        ? `<p class="results-meta" role="status" aria-live="polite">${found.length} cụm${found.length > 80 ? ' · hiển thị 80 cụm đầu' : ''}</p><div class="vocab-list${meaningConcealed(presentation) ? ' vocab-list--no-gloss' : ''}">${found.slice(0, 80).map(entry => {
          const record = phraseProgress[entry.id];
          const state = phraseState(record);
          return `<div class="vocab-row${meaningConcealed(presentation) ? ' vocab-row--no-gloss' : ''}"><span class="vocab-word">${escapeHtml(entry.phrase)}</span><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span>${phraseMeaningSpan(entry)}<span class="state-pill state-${escapeHtml(state)}">${escapeHtml(stateLabel(state))}</span>${record ? `<span class="chip-count">${record.correct}/${record.attempts}</span>` : ''}</div>`;
        }).join('')}</div>`
        : `<div class="empty" role="status"><strong>${escapeHtml(language === 'en' ? 'No phrase found' : 'Không tìm thấy cụm từ')}</strong>${escapeHtml(cefrHidden && !field.value && phraseFilters.level === 'all' && phraseFilters.type === 'all' ? phraseCefrEmptyMessage() : (language === 'en' ? 'Try another keyword or remove a filter.' : 'Thử từ khóa khác hoặc bỏ bớt bộ lọc.'))}</div>`;
    };
    field.addEventListener('input', draw);
    type.addEventListener('change', () => { phraseFilters = { ...phraseFilters, type: type.value }; draw(); });
    level.addEventListener('change', () => { phraseFilters = { ...phraseFilters, level: level.value }; draw(); });
    startButton.addEventListener('click', event => {
      // A second click of a double-click must not restart the session that the
      // first click just opened.
      if (event.detail > 1) return;
      startPhrasePractice();
    });
    draw();
  }

  function renderPhrasePractice(container) {
    if (!phraseSession) {
      view = 'phrases';
      renderShell();
      return;
    }
    if (phraseSession.finished) {
      const asked = phraseSession.asked;
      const correct = phraseSession.correct;
      const accuracy = asked ? Math.round((correct / asked) * 100) : 0;
      container.innerHTML = `<div class="page-header"><div><h1>Kết thúc luyện cụm từ</h1><p>Chỉ tiến độ cụm từ thay đổi; lịch ôn của từ vựng giữ nguyên.</p></div></div>
        <div class="summary"><div class="summary-hero"><strong>${correct}/${asked}</strong><span>đúng ngay lần đầu</span></div>
        <div class="summary-grid">${miniStat(asked, 'Cụm đã luyện')}${miniStat(`${accuracy}%`, 'Chính xác')}${miniStat(phraseStats(phraseProgress, phrases).practiced, 'Cụm đã từng luyện')}</div>
        <div class="session-card-actions"><button class="btn primary" id="phrase-again">Luyện tiếp 10 cụm</button><button class="btn" id="phrase-back">Về danh sách cụm</button></div></div>`;
      container.querySelector('#phrase-again').addEventListener('click', () => startPhrasePractice());
      container.querySelector('#phrase-back').addEventListener('click', () => { phraseSession = null; view = 'phrases'; renderShell(); });
      return;
    }
    const current = currentPhrase();
    if (!current) { phraseSession = null; view = 'phrases'; renderShell(); return; }
    const { entry, question } = current;
    const result = phraseSession.result;
    const position = `${phraseSession.index + 1}/${phraseSession.items.length}`;
    // rc5: this introduction exists only to print the gloss, so hiding meanings
    // skips it (and records the phrase as introduced for this visit).
    if (!phraseSession.answered && meaningPreviewEnabled(presentation)
      && needsPhraseFirstLook(entry, phraseProgress, phraseSession.taught)) {
      container.innerHTML = `<div class="page-header"><div><h1>Luyện cụm từ</h1><p><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span> · ${escapeHtml(phraseTagOf(entry, 'level'))} · ${position}</p></div><button class="btn" id="phrase-exit">Thoát</button></div>
        <div class="flashcard"><div class="flashcard-body">
          <div class="mode-label">Cụm mới · học trước khi kiểm tra</div>
          <div class="first-look">
            <p class="first-look-word"><span class="vocab-word">${escapeHtml(entry.phrase)}</span></p>
            <p class="first-look-meaning"><span>Nghĩa</span><strong class="vocab-meaning">${escapeHtml(entry.meaning)}</strong></p>
            ${entry.usage ? `<p class="first-look-note vocab-meaning">${escapeHtml(entry.usage)}</p>` : ''}
            ${entry.pattern ? `<p class="first-look-note"><code class="code">${escapeHtml(entry.pattern)}</code></p>` : ''}
            <p class="first-look-note">Lượt giới thiệu này không phải là câu trả lời và không thay đổi tiến độ cụm từ. Sau khi bấm nút, cụm sẽ được kiểm tra ngay.</p>
            <div class="actions"><button class="btn primary" id="phrase-start-quiz">Bắt đầu kiểm tra</button></div>
          </div>
        </div></div>`;
      container.querySelector('#phrase-exit').addEventListener('click', () => { phraseSession = null; view = 'phrases'; renderShell(); });
      // This introduction is the phrase bank's counterpart of the word first
      // look: the same preference decides whether it exists at all, and it never
      // writes the preference or the phrase's stored progress.
      const startButton = container.querySelector('#phrase-start-quiz');
      startButton.addEventListener('click', () => {
        phraseSession.taught.add(entry.id);
        renderShell();
      });
      setTimeout(() => startButton.focus({ preventScroll: true }), 0);
      return;
    }
    if (!meaningPreviewEnabled(presentation)
      && needsPhraseFirstLook(entry, phraseProgress, phraseSession.taught)) {
      phraseSession.taught.add(entry.id);
    }
    const options = question.options
      ? `<div class="options" role="group" aria-label="Chọn cụm từ đúng">${question.options.map((option, index) => `<button class="option ${result && option.correct ? 'correct' : ''} ${result && result.status === 'incorrect' && !option.correct && phraseSession.givenIds?.has(option.id) ? 'wrong' : ''}" data-phrase-option="${escapeHtml(option.id)}" ${phraseSession.answered ? 'disabled' : ''}><span class="option-index">${index + 1}</span><span>${escapeHtml(option.text)}</span></button>`).join('')}</div>`
      : `<div class="spelling"><input class="search-input" id="phrase-answer" placeholder="Gõ cụm từ tiếng Anh…" aria-label="Gõ cụm từ tiếng Anh" ${phraseSession.answered ? 'disabled' : ''}><button class="btn primary" id="phrase-submit" ${phraseSession.answered ? 'disabled' : ''}>Kiểm tra</button></div>`;
    const feedback = phraseSession.answered
      ? `<div class="feedback ${result.correct ? 'correct' : 'wrong'}" role="status" aria-live="polite">
          <p class="feedback-title">${result.correct ? 'Chính xác' : `Chưa đúng · đáp án: ${escapeHtml(question.answer)}`}</p>
          <div class="vocabulary-metadata"><dt>Cụm</dt><dd>${escapeHtml(entry.phrase)}</dd><dt>Nghĩa</dt><dd>${escapeHtml(entry.meaning)}</dd><dt>Cách dùng</dt><dd>${escapeHtml(entry.usage)}</dd><dt>Mẫu</dt><dd><code>${escapeHtml(entry.pattern)}</code></dd><dt>Nguồn</dt><dd>${entry.sources.map(source => escapeHtml(`${source.ref}${source.locator ? ` · ${source.locator}` : ''}`)).join('<br>')}</dd></div>
          <button class="btn primary" id="phrase-next">${phraseSession.index + 1 >= phraseSession.items.length ? 'Xem kết quả' : 'Cụm tiếp theo'}</button></div>`
      : '';
    container.innerHTML = `<div class="page-header"><div><h1>Luyện cụm từ</h1><p><span class="phrase-type">${escapeHtml(phraseTypeLabel(entry.type))}</span> · ${escapeHtml(phraseTagOf(entry, 'level'))} · ${position}</p></div><button class="btn" id="phrase-exit">Thoát</button></div>
      <div class="flashcard"><div class="flashcard-body"><p class="prompt">${escapeHtml(question.prompt)}</p><p class="sub-prompt">${question.mode === 'recall' ? 'Viết cụm từ tiếng Anh tương ứng' : 'Chọn cụm từ tiếng Anh đúng'}</p>${options}</div></div>
      <div id="phrase-feedback">${feedback}</div>`;
    container.querySelector('#phrase-exit').addEventListener('click', () => { phraseSession = null; view = 'phrases'; renderShell(); });
    container.querySelectorAll('[data-phrase-option]').forEach(button => button.addEventListener('click', event => {
      if (event.detail > 1) return;
      phraseSession.givenIds = new Set([button.dataset.phraseOption]);
      answerPhrase(button.dataset.phraseOption);
    }));
    const input = container.querySelector('#phrase-answer');
    if (input) {
      input.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); answerPhrase(input.value); } });
      container.querySelector('#phrase-submit').addEventListener('click', () => answerPhrase(input.value));
      if (!phraseSession.answered) setTimeout(() => input.focus(), 0);
    }
    container.querySelector('#phrase-next')?.addEventListener('click', nextPhrase);
    if (phraseSession.answered) container.querySelector('#phrase-next')?.focus({ preventScroll: true });
  }

  function examAnswerLabel(record) {
    return record.answers.startsWith('Chưa')
      ? 'Không có đáp án riêng được lưu'
      : 'Có nội dung đáp án trong nguồn/bản chép · chưa xác minh';
  }

  async function renderExams(container) {
    container.innerHTML = '<div class="loading" role="status" aria-live="polite"><p>Đang mở kho đề offline…</p></div>';
    let records;
    try {
      records = await ensureExamArchive();
    } catch (error) {
      if (container.isConnected && view === 'exams') container.innerHTML = `<section class="exam-warning" role="alert"><h1>Không thể mở kho đề</h1><p>${escapeHtml(error.message)}</p><p>Dữ liệu từ vựng vẫn hoạt động bình thường. Hãy kiểm tra lại tệp HTML độc lập.</p></section>`;
      return;
    }
    if (!container.isConnected || view !== 'exams') return;

    const years = [...new Set(records.map(record => record.year))].sort((a, b) => b - a);
    const provinces = [...new Set(records.map(record => record.province))].sort((a, b) => a.localeCompare(b, 'vi'));
    // Counted from the records themselves so the catalogue copy can never drift
    // from the numbers the papers actually carry (issue #75: honest stats).
    const questionTotal = records.reduce((sum, record) => sum + (record.questionCount || 0), 0);
    const scorableTotal = records.reduce((sum, record) => sum + (record.scoredCount || 0), 0);
    container.innerHTML = `
      <div class="page-header"><div><span class="eyebrow">Kho đề offline · 2022–2026</span><h1>Kho đề Chuyên Anh</h1><p>Tra cứu 106 bản chép theo năm, địa phương và dạng nguồn. Mở từng bản để đọc phần văn bản hiện có; tính đầy đủ so với nguồn gốc chưa được xác minh.</p></div></div>
      <section class="exam-warning" aria-labelledby="exam-warning-title"><span class="exam-warning-icon" aria-hidden="true">!</span><div><h2 id="exam-warning-title">${language === 'en' ? 'Reference transcription; the completeness of the source is not verified' : 'Bản chép tham khảo; tính đầy đủ của nguồn chưa được xác minh'}</h2><p>${language === 'en'
        ? `The app embeds all available Markdown; the reader does not cut text, which still does not prove the original has every page or question. All 106 records (including the 22 HTML/OCR records with low-confidence warnings) open interactive practice, but only the items whose stored key can actually answer them are graded — ${scorableTotal}/${questionTotal} items across the archive (${Math.round(scorableTotal / Math.max(1, questionTotal) * 1000) / 10}%). Listening items use the source transcript fallback where one exists, writing items use the 4-criterion rubric, all with HIGH / MEDIUM / LOW / VERY_LOW confidence labels. Items with no usable key, no picture or no audio/transcript are reported as "not scored" with a reason and are never graded on a guess. Scores are application-calculated, not official; listening audio is not embedded.`
        : `Ứng dụng nhúng toàn bộ Markdown hiện có; trang đọc không cắt nội dung. Điều đó không chứng minh bản gốc đủ mọi trang/câu. Tất cả 106 đề (gồm cả 22 bản HTML/OCR kèm cảnh báo độ tin cậy thấp) đều mở chế độ luyện tập, nhưng chỉ chấm những câu có khóa đáp án dùng được trong bản chép — toàn kho hiện có ${scorableTotal}/${questionTotal} câu chấm được (${Math.round(scorableTotal / Math.max(1, questionTotal) * 1000) / 10}%); câu nghe dùng transcript fallback khi bản chép có, câu viết/nói chấm theo rubric 4 tiêu chí kèm nhãn độ tin cậy HIGH / MEDIUM / LOW / VERY_LOW. Câu không có đáp án dùng được, thiếu hình hoặc thiếu audio/transcript được báo "không chấm" kèm lý do và không bao giờ bị chấm bằng khóa đoán. Điểm do ứng dụng tính, không phải điểm chính thức; audio nghe không được nhúng.`}</p><p>Có thể bắt đầu luyện có chấm điểm minh bạch từ mục trích xuất; xem trạng thái từng câu sau khi nộp và hiệu chỉnh đáp án nếu cần. Không có đồng hồ; thời lượng in trong nguồn chỉ là văn bản chép lại.</p></div></section>
      <section class="exam-filter-panel panel" aria-label="Lọc kho đề"><div class="exam-filter-grid">
        <label class="exam-filter exam-search-filter"><span>Tìm địa phương, trường hoặc năm</span><input class="search-input" id="exam-search" type="search" autocomplete="off" placeholder="Ví dụ: Hà Nội, 2026…"></label>
        <label class="exam-filter"><span>Năm thi</span><select class="select" id="exam-year"><option value="all">Tất cả năm</option>${years.map(year => `<option value="${year}">${year}–${year + 1}</option>`).join('')}</select></label>
        <label class="exam-filter"><span>Tỉnh/thành</span><select class="select" id="exam-province"><option value="all">Tất cả địa phương</option>${provinces.map(province => `<option value="${escapeHtml(province)}">${escapeHtml(province)}</option>`).join('')}</select></label>
        <label class="exam-filter"><span>Dạng nguồn</span><select class="select" id="exam-format"><option value="all">Tất cả dạng nguồn</option><option value="needs-review">HTML/OCR cần soát</option><option value="pdf">Có PDF-text</option><option value="docx">Có DOCX</option></select></label>
        <label class="exam-filter"><span>Đơn vị</span><select class="select" id="exam-unit"><option value="all">Tất cả đơn vị</option><option value="department">Sở GD&amp;ĐT</option><option value="school">Trường/kỳ thi riêng</option></select></label>
      </div></section>
      <p class="exam-results-count" id="exam-results-count" role="status" aria-live="polite"></p>
      <div class="exam-list" id="exam-list"></div>
      <nav class="exam-pagination" id="exam-pagination" aria-label="Trang kho đề"></nav>
    `;
    const search = container.querySelector('#exam-search');
    const year = container.querySelector('#exam-year');
    const province = container.querySelector('#exam-province');
    const format = container.querySelector('#exam-format');
    const unit = container.querySelector('#exam-unit');
    const count = container.querySelector('#exam-results-count');
    const list = container.querySelector('#exam-list');
    const pagination = container.querySelector('#exam-pagination');
    let page = 1;
    const pageSize = 24;
    const draw = () => {
      const matches = filterExamArchive(records, { query: search.value, year: year.value, province: province.value, format: format.value, unit: unit.value });
      const pages = Math.max(1, Math.ceil(matches.length / pageSize));
      page = Math.min(page, pages);
      const visible = matches.slice((page - 1) * pageSize, page * pageSize);
      count.textContent = `${matches.length} bản chép${matches.length ? ` · trang ${page}/${pages}` : ''}`;
      list.innerHTML = visible.length ? visible.map(record => {
        const review = /HTML|OCR|cần-soát/i.test(record.quality);
        return `<article class="exam-card"><div class="exam-card-copy"><div class="exam-card-tags"><span class="state-pill">${record.year}–${record.year + 1}</span><span class="state-pill ${review ? 'exam-pill-warning' : 'exam-pill-neutral'}">${escapeHtml(record.quality)}</span></div><h2>${escapeHtml(record.province)} <span>· ${escapeHtml(record.unitLabel)}</span></h2><p>${escapeHtml(examAnswerLabel(record))}</p></div><div class="exam-card-actions"><button class="btn primary" data-exam-open="${escapeHtml(record.id)}">Mở bản chép</button></div></article>`;
      }).join('') : '<div class="empty" role="status"><strong>Không tìm thấy đề</strong>Hãy đổi từ khóa hoặc bộ lọc.</div>';
      pagination.innerHTML = pages > 1 ? `<button class="btn small" data-exam-page="${page - 1}" ${page <= 1 ? 'disabled' : ''}>Trang trước</button><span>Trang ${page} / ${pages}</span><button class="btn small" data-exam-page="${page + 1}" ${page >= pages ? 'disabled' : ''}>Trang sau</button>` : '';
      list.querySelectorAll('[data-exam-open]').forEach(button => button.addEventListener('click', () => openExamDetail(button.dataset.examOpen)));
      pagination.querySelectorAll('[data-exam-page]').forEach(button => button.addEventListener('click', () => { page = Number(button.dataset.examPage); draw(); container.querySelector('.exam-filter-panel').scrollIntoView({ block: 'start' }); }));
    };
    search.addEventListener('input', () => { page = 1; draw(); });
    [year, province, format, unit].forEach(select => select.addEventListener('change', () => { page = 1; draw(); }));
    draw();
  }

  function openExamDetail(id) {
    if (!findExam(id)) return;
    selectedExamId = id;
    view = 'exam-detail';
    renderShell();
  }

  function examQuestionsFor(record) {
    if (!examQuestionCache.has(record.id)) examQuestionCache.set(record.id, parseExamQuestions(record.markdown, record.id));
    return examQuestionCache.get(record.id);
  }
  function examAnswerKeysFor(record, questions) {
    if (Array.isArray(record.answerKey) && record.answerKey.length === questions.length
      && record.answerKey.every((k, i) => k.questionId === questions[i]?.id)) return record.answerKey;
    return extractExamAnswerKeys(record.markdown, questions, record);
  }
  function examCandidateLabel(question, key) {
    if (examIsEssayItem(question, key) && (!key?.candidates?.length || /^\[.*rubric\]$/i.test(key.candidates[0]))) {
      const spec = key?.rubric || examEssayRubricSpec(question);
      return language === 'en'
        ? `4-criterion rubric (${spec.minWords}–${spec.maxWords} words)`
        : `Rubric 4 tiêu chí (${spec.minWords}–${spec.maxWords} từ)`;
    }
    if (!key?.candidates?.length) return language === 'en' ? 'Provisional inference' : 'Suy luận tạm thời';
    const main = key.candidates.map(id => {
      const option = question.options?.find(o => o.id === id);
      return option ? `${option.label}. ${option.text}` : id;
    }).join('; ');
    const alts = (key.acceptedAlternatives || []).slice(0, 4).join('; ');
    return alts ? `${main} (${language === 'en' ? 'Also accepts' : 'Chấp nhận thêm'}: ${alts})` : main;
  }
  function examStatusLabel(status) {
    const vi = { official_verified: 'Đối chiếu nguồn chính thức', independently_cross_checked: 'Đối chiếu độc lập', curated_verified: 'Đáp án biên soạn & kiểm chứng chuyên môn', source_transcription_unverified: 'Bản chép đơn nguồn (tạm tính)', inferred_unverified: 'Suy luận ngôn ngữ học (tạm tính)', user_confirmed: 'Người học hiệu chỉnh', exempt_open_ended: 'Tự luận mở — miễn chấm điểm khách quan (có Rubric tham khảo)', missing_answer: 'Không có đáp án — không chấm', ambiguous_review: 'Lỗi cấu trúc OCR / mâu thuẫn nguồn — miễn chấm', invalid_key: 'Đáp án lưu trữ không dùng được — miễn chấm', incomplete_stimulus: 'Thiếu ngữ liệu gốc (hình/audio) — miễn chấm' };
    const en = { official_verified: 'Official source checked', independently_cross_checked: 'Independently cross-checked', curated_verified: 'Curated & domain-verified key', source_transcription_unverified: 'Single-source transcription (provisional)', inferred_unverified: 'Linguistic inference (provisional)', user_confirmed: 'User-confirmed', exempt_open_ended: 'Open-ended prompt — exempt from objective score (advisory rubric)', missing_answer: 'No answer key — not scored', ambiguous_review: 'OCR structural defect / ambiguous source — exempt', invalid_key: 'Stored key unusable — exempt', incomplete_stimulus: 'Stimulus missing (picture/audio) — exempt' };
    return (language === 'en' ? en : vi)[status] || status;
  }
  function examSourceStatusLabel(sourceStatus) {
    const vi = {
      official_verified: 'Khóa chính thức',
      independently_cross_checked: 'Đối chiếu độc lập',
      curated_domain_verified: 'Biên soạn & kiểm chứng chuyên môn',
      single_source_transcription: 'Bản chép đơn nguồn',
      reasoned_inference: 'Suy luận ngôn ngữ học',
      open_ended_exempt: 'Tự luận mở (miễn mẫu số)',
      ambiguous_source: 'Lỗi cấu trúc / mâu thuẫn nguồn',
      reconstructed: 'Phục dựng từ HTML/OCR',
      incomplete_stimulus: 'Thiếu ngữ liệu gốc (hình/audio)',
      user_confirmed: 'Người học hiệu chỉnh',
      insufficient_evidence: 'Không có dữ liệu đáp án',
      invalid_key: 'Đáp án lưu trữ không dùng được'
    };
    const en = {
      official_verified: 'Official key',
      independently_cross_checked: 'Independently cross-checked',
      curated_domain_verified: 'Curated & domain-verified',
      single_source_transcription: 'Single-source transcription',
      reasoned_inference: 'Reasoned inference',
      open_ended_exempt: 'Open-ended (exempt)',
      ambiguous_source: 'Structural defect / ambiguous',
      reconstructed: 'HTML/OCR reconstructed',
      incomplete_stimulus: 'Incomplete stimulus',
      user_confirmed: 'User-confirmed',
      insufficient_evidence: 'No answer evidence',
      invalid_key: 'Unusable stored key'
    };
    return (language === 'en' ? en : vi)[sourceStatus] || sourceStatus || (language === 'en' ? 'Provisional' : 'Tạm tính');
  }
  function examConfidenceBadgeMarkup(confidence, sourceStatus) {
    const lvl = confidence || 'LOW';
    const srcLabel = examSourceStatusLabel(sourceStatus);
    const confText = language === 'en' ? `Confidence: ${lvl}` : `Độ tin cậy: ${lvl}`;
    return `<div class="exam-meta-badges"><span class="exam-confidence-badge exam-confidence-${escapeHtml(lvl)}">${escapeHtml(confText)}</span><span class="state-pill exam-pill-neutral">${escapeHtml(srcLabel)}</span></div>`;
  }
  function examGradeLabel(result, responseType = null, essayLike = false) {
    // `partial` covers both the essay rubric and a multi-select answer that found
    // only some of the correct options, so the label names the item type.
    const rubricItem = essayLike || responseType === 'essay';
    const partialVi = rubricItem ? 'Đạt một phần (Rubric)' : responseType === 'multiple' ? 'Đạt một phần (chọn thiếu)' : 'Đạt một phần';
    const partialEn = rubricItem ? 'Partial (rubric)' : responseType === 'multiple' ? 'Partial (incomplete selection)' : 'Partial';
    if (language === 'en') return result === 'correct' ? 'Correct' : result === 'partial' ? partialEn : result === 'incorrect' ? 'Incorrect' : 'Unanswered (0 pt)';
    return result === 'correct' ? 'Đúng' : result === 'partial' ? partialVi : result === 'incorrect' ? 'Sai' : 'Bỏ trống (0đ)';
  }
  // A verdict computed against an inferred key is reported as provisional: the
  // learner may well be right and the machine guess wrong.
  function examVerdictLabel(grade, question) {
    if (grade?.scorable === false) {
      if (grade?.exempt && examIsEssayItem(question, grade)) {
        return language === 'en' ? 'Exempt (advisory rubric)' : 'Miễn chấm điểm (Rubric tham khảo)';
      }
      return language === 'en' ? 'Not scored (exempt)' : 'Không chấm (ngoài mẫu số)';
    }
    if (grade?.result === 'incorrect' && grade.answerKeyInferred) {
      return language === 'en' ? 'Differs from an unverified inferred key' : 'Khác đáp án suy luận (chưa xác minh)';
    }
    return examGradeLabel(grade?.result, question?.responseType, examIsEssayItem(question, grade));
  }
  // Every mutation awaits. Persistence takes the cross-tab lock and verifies the
  // write, which cannot be done synchronously; a caller that ignored the promise
  // would render a stale history and report a save that had not happened yet.
  async function persistExamResults(next, base = examResults) {
    let result;
    try { result = await persistExamResultHistory(next, base, storage); } catch { result = { ok: false, reason: 'unexpected-error' }; }
    if (!result?.ok) {
      // A store this tab cannot read is not a device failure, and telling the
      // learner "this device cannot save" hid data that is sitting right there.
      const unreadable = String(result?.reason || '').startsWith('store-');
      toast(unreadable
        ? (language === 'en'
          ? 'Saved exam history on this device cannot be read, so it was left untouched instead of overwritten.'
          : 'Lịch sử luyện đề đã lưu trên thiết bị này không đọc được, nên dữ liệu được giữ nguyên thay vì bị ghi đè.')
        : (language === 'en' ? 'Could not save the exam history on this device.' : 'Không thể lưu lịch sử luyện đề trên thiết bị này.'), 'error');
      return false;
    }
    // `history` is the merged history the store now holds, which can contain
    // attempts another tab wrote. Assigning `next` would drop them from the UI
    // until reload.
    examResults = result.history;
    return true;
  }
  function downloadExamJson(filename, value) {
    const blob = new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = filename; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  function renderExamPractice(record, questions, session, requiresManualReview) {
    const L = (vi, en) => language === 'en' ? en : vi;
    const rawKeys = questions.length ? examAnswerKeysFor(record, questions) : [];
    const effectiveKeys = examApplyCorrections(rawKeys, examResults.corrections, record.id);
    const keyMap = new Map(effectiveKeys.map(k => [k.questionId, k]));
    const transcript = extractExamTranscript(record.markdown);
    const hasMissingFigure = rawKeys.some(k => k.stimulusFallback === 'missing_diagram_or_figure' || k.stimulusFallback === 'visual_placeholder_only');
    const scored = session?.status === 'submitted' ? scoreExamSession(session, rawKeys, examResults.corrections, record.id) : null;
    const scorableCount = rawKeys.filter(k => k.scorable !== false).length;
    const ungradeableCount = rawKeys.length - scorableCount;
    const noteVi = 'Điểm do ứng dụng tạm tính trên ' + scorableCount + '/' + rawKeys.length + ' câu chấm được (câu bỏ trống tính 0 điểm), tuyệt đối không phải điểm thi chính thức. ' + ungradeableCount + ' câu được miễn tính vào mẫu số điểm khách quan (tự luận mở có Rubric 4 tiêu chí tham khảo, câu thiếu hình/audio gốc, hoặc câu khuyết cấu trúc OCR) và được báo rõ lý do thay vì bị chấm sai. Đáp án từ bản chép, khóa biên soạn kiểm chứng chuyên môn và câu nghe qua transcript đều hiển thị rõ nguồn khóa và độ tin cậy (HIGH / MEDIUM / LOW / VERY_LOW).';
    const noteEn = 'Application-calculated provisional score over the ' + scorableCount + '/' + rawKeys.length + ' items that can actually be scored (unanswered items count as 0); NEVER an official exam score. ' + ungradeableCount + ' items are formally exempt from the objective score denominator (open-ended essays with advisory 4-criterion rubrics, items missing their original picture/audio, or OCR-damaged items) and are reported with an explicit reason instead of being marked wrong. Transcription keys, curated domain-verified keys, and transcript-based listening items all display explicit source status and confidence (HIGH / MEDIUM / LOW / VERY_LOW).';
    const note = `<div class="exam-practice-note" role="note"><strong>${L('Chỉ chấm những câu thực sự chấm được', 'Only items that can actually be scored are scored')}</strong><span>${L(noteVi, noteEn)}</span></div>`;
    const ocrBanner = requiresManualReview
      ? `<div class="exam-ocr-warning" role="note"><strong>${L('Cảnh báo nguồn HTML/OCR:', 'HTML/OCR source caution:')}</strong> ${L('Đề này được phục dựng từ nguồn HTML/OCR nên có thể còn nhiễu định dạng; các câu có khóa dùng được vẫn chấm được kèm nhãn độ tin cậy LOW / VERY_LOW, các câu còn lại chỉ đọc và tự đánh giá.', 'Reconstructed from HTML/OCR source with potential layout noise; items with a usable key are still scored with LOW / VERY_LOW confidence, the rest are read-and-self-assess only.')}</div>`
      : '';
    const figureBanner = hasMissingFigure
      ? `<div class="exam-stimulus-banner" role="note"><strong>${L('Lưu ý thiếu hình/biểu đồ gốc:', 'Missing original figure/diagram:')}</strong> ${L('Bản lưu trữ không có tệp hình nào. Các câu cần hình/biểu đồ được gắn nhãn "không chấm" kèm lý do và không bị chấm đoán.', 'The archive holds no image files. Items that need a picture/diagram are labelled "not scored" with the reason and are never graded by guessing.')}</div>`
      : '';
    let body = '';
    if (!questions.length) {
      body = `<div class="empty exam-practice-readonly"><strong>${L('Không phát hiện cấu trúc câu hỏi đủ tin cậy', 'No reliable question structure detected')}</strong><p>${L('Văn bản đã lưu vẫn đọc được bên dưới; không đoán ranh giới câu hỏi.', 'The stored text remains readable below; question boundaries are not guessed.')}</p></div>`;
    } else if (!session) {
      body = `<p class="exam-practice-copy"><b>${scorableCount}/${questions.length}</b> ${L('câu chấm được trên đề này (trắc nghiệm, tự luận ngắn, biến đổi câu và nghe qua transcript). ' + (ungradeableCount ? ungradeableCount + ' câu còn lại được miễn tính vào mẫu số điểm khách quan (tự luận mở kèm Rubric 4 tiêu chí tham khảo, thiếu hình/audio gốc hoặc khuyết cấu trúc OCR).' : ''), 'of this paper\'s items can be scored (choices, short answers, sentence transformations and transcript listening). ' + (ungradeableCount ? ungradeableCount + ' remaining items are formally exempt from the objective score denominator (open-ended essays with advisory 4-criterion rubrics, missing picture/audio or OCR structural defects).' : ''))}</p><div class="exam-practice-actions"><span class="exam-practice-status">${L('Không bấm giờ · Điểm ứng dụng tạm tính, không phải điểm chính thức', 'Untimed · Provisional app score, not official')}</span><button class="btn primary" id="exam-practice-start">${L('Bắt đầu luyện có chấm điểm', 'Start scored practice')}</button></div>`;
    } else if (session.status === 'submitted' && session.view === 'summary') {
      const s = scored.summary;
      const pct = s.percentage === null ? '—' : `${s.percentage}%`;
      const scale10 = s.scale10 === null ? '—' : `${s.scale10}/10`;
      const ansPct = s.gradedPercentage === null ? '—' : `${s.gradedPercentage}%`;
      const status = s.provisional > 0 ? L('Kết quả tạm tính (chưa có khóa chính thức từ Sở)', 'Provisional result (no official primary key)') : s.verification.user_confirmed ? L('Có hiệu chỉnh người học', 'Includes user corrections') : L('Đã chấm theo phần chấm được', 'Graded over the scorable items only');
      body = `<div id="exam-submission-summary" role="status" aria-live="polite"><h3 tabindex="-1">${L('Kết quả luyện đề (tạm tính)', 'Provisional practice result')}</h3>
        <p><b>${s.earnedPoints}/${s.denominator}</b> ${L(`điểm trên ${s.denominator} câu chấm được — <b>${pct}</b> (${L('Thang 10', 'Scale 10')}: <b>${scale10}</b>)`, `points over ${s.denominator} scorable items — <b>${pct}</b> (scale 10: <b>${scale10}</b>)`)}.
        ${L(`Tỷ lệ chấm được của đề: ${s.scorableTotal}/${s.total} câu (${s.coveragePercentage === null ? '—' : s.coveragePercentage + '%'}); ${s.ungradeable} câu không chấm được.`, `Paper scorable rate: ${s.scorableTotal}/${s.total} items (${s.coveragePercentage === null ? '—' : s.coveragePercentage + '%'}); ${s.ungradeable} items cannot be scored.`)}
        ${L(`Đã trả lời ${s.answered} câu (${s.answeredScorable} câu chấm được · ${s.answeredUngradeable} câu không chấm được); đã hoàn thành ${s.answeredScorable}/${s.scorableTotal} câu chấm được (${s.completionPercentage === null ? '—' : s.completionPercentage + '%'}).`, `Answered ${s.answered} items (${s.answeredScorable} scorable · ${s.answeredUngradeable} not scorable); completed ${s.answeredScorable}/${s.scorableTotal} scorable items (${s.completionPercentage === null ? '—' : s.completionPercentage + '%'}).`)}
        ${s.invalidResponses ? L(`${s.invalidResponses} phản hồi không đọc được (sai dạng dữ liệu) nên không được chấm; hãy chọn lại đáp án cho câu đó. `, `${s.invalidResponses} responses could not be read (wrong data shape) and were not graded; re-select those answers. `) : ''}${L(`Chấm điểm trên ${s.graded} câu đã chấm: ${s.earnedPoints}/${s.graded} — ${ansPct} (đúng ${s.correct} · đạt một phần ${s.partial} · sai ${s.incorrect}, trong đó ${s.incorrectInferred} câu chỉ khác đáp án suy luận).`, `Graded ${s.graded} items: ${s.earnedPoints}/${s.graded} — ${ansPct} (${s.correct} correct · ${s.partial} partial · ${s.incorrect} incorrect, ${s.incorrectInferred} of them differing from an inferred key only).`)}</p>
        <p class="exam-practice-note"><strong>${status}</strong> · ${L('Điểm ứng dụng tạm tính, KHÔNG phải điểm thi chính thức.', 'Provisional application score, NOT an official exam score.')} ${session.resultSaved === false ? L('Chưa lưu được vào thiết bị; hãy xuất kết quả trước khi đóng trang.', 'Could not save to this device; export before closing.') : L('Đã lưu trong lịch sử luyện đề trên thiết bị.', 'Saved in on-device exam history.')}</p>
        <div class="exam-practice-summary-grid">
          ${[[s.denominator, L('Mẫu số (câu chấm được)', 'Denominator (scorable)'), 'exam-practice-denominator-count'], [s.total, L('Tổng mục', 'Total items'), 'exam-practice-total-count'], [s.ungradeable, L('Không chấm được', 'Not scorable'), 'exam-practice-ungradeable-count'], [s.answered, L('Đã trả lời', 'Answered'), 'exam-practice-answered-count'], [s.answeredScorable, L('Trả lời câu chấm được', 'Answered scorable'), 'exam-practice-answered-scorable-count'], [s.answeredUngradeable, L('Trả lời câu không chấm được', 'Answered ungradeable'), 'exam-practice-answered-ungradeable-count'], [s.graded, L('Đã chấm phản hồi', 'Graded responses'), 'exam-practice-graded-count'], [s.correct, L('Đúng', 'Correct'), 'exam-practice-correct-count'], [s.partial, L('Đạt một phần', 'Partial'), 'exam-practice-partial-count'], [s.incorrect, L('Sai', 'Incorrect'), 'exam-practice-incorrect-count'], [s.incorrectInferred, L('Sai so với đáp án suy luận', 'Incorrect vs inferred key'), 'exam-practice-incorrect-inferred-count'], [s.provisional, L('Tạm tính', 'Provisional'), 'exam-practice-provisional-count'], [s.unanswered, L('Chưa trả lời (câu chấm được)', 'Unanswered (scorable)'), 'exam-practice-unanswered-count'], [s.unanswerable, L('Không thể trả lời (thiếu ngữ liệu/khóa)', 'Not answerable (no stimulus/key)'), 'exam-practice-unanswerable-count']].map(([v, label, id]) => `<div class="exam-practice-summary-card"><strong id="${id}">${v}</strong><span>${label}</span></div>`).join('')}
        </div>
        <div class="exam-breakdown-strip" id="exam-confidence-breakdown">
          <span class="exam-confidence-badge exam-confidence-HIGH">HIGH: ${s.confidence?.HIGH || 0}</span>
          <span class="exam-confidence-badge exam-confidence-MEDIUM">MEDIUM: ${s.confidence?.MEDIUM || 0}</span>
          <span class="exam-confidence-badge exam-confidence-LOW">LOW: ${s.confidence?.LOW || 0}</span>
          <span class="exam-confidence-badge exam-confidence-VERY_LOW">VERY_LOW: ${s.confidence?.VERY_LOW || 0}</span>
        </div>
        ${s.ungradeable > 0 ? `<div class="exam-breakdown-strip" id="exam-exemption-breakdown"><span class="exam-confidence-badge exam-confidence-LOW">${L('Miễn chấm — Tự luận mở', 'Exempt — Open-ended essay')}: ${s.exemptionCategories?.open_ended_writing_or_speaking || 0}</span><span class="exam-confidence-badge exam-confidence-LOW">${L('Miễn chấm — Thiếu hình/audio', 'Exempt — Missing stimulus')}: ${s.exemptionCategories?.missing_stimulus || 0}</span><span class="exam-confidence-badge exam-confidence-VERY_LOW">${L('Miễn chấm — Khuyết cấu trúc OCR', 'Exempt — OCR structural defect')}: ${s.exemptionCategories?.structural_transcription_defect || 0}</span></div>` : ''}
        <div class="exam-practice-actions"><button class="btn primary" id="exam-review-submitted">${L('Xem lại từng câu & độ tin cậy', 'Review items & confidence')}</button><button class="btn" id="exam-download-json">${L('Tải kết quả JSON', 'Download result JSON')}</button><button class="btn" id="exam-practice-restart">${L('Làm lại', 'Restart')}</button></div></div>`;
    } else if (session.view === 'review') {
      const submitted = session.status === 'submitted';
      const rows = questions.map((question, index) => {
        const answered = examPracticeQuestionAnswered(session, question);
        const response = examPracticeResponseLabel(session, question) || '—';
        const grade = submitted ? scored.results.find(r => r.questionId === question.id) : null;
        const key = keyMap.get(question.id) || getQuestionVerification(question);
        const inferredMismatch = Boolean(grade && grade.result === 'incorrect' && grade.answerKeyInferred);
        const pill = inferredMismatch ? 'provisional' : grade ? grade.result : answered ? 'answered' : 'unanswered';
        const pillText = grade ? `${examVerdictLabel(grade, question)} (${grade.earnedCredit}/1)` : answered ? L('Đã trả lời', 'Answered') : L('Bỏ trống', 'Unanswered');
        const prov = submitted ? `[${grade.confidence}] ${examSourceStatusLabel(grade.sourceStatus)} · ${examCandidateLabel(question, key)}` : `[${key.confidence || 'LOW'}] ${examSourceStatusLabel(key.sourceStatus)}`;
        return `<button class="exam-practice-review-item" data-review-question="${index}"><span><b>${L('Câu', 'Q')} ${question.number}</b><small>${escapeHtml(question.section || '')}</small></span><small class="exam-question-source">${escapeHtml(response)}</small><small class="exam-question-provenance">${escapeHtml(prov)}</small><span class="state-pill ${pill === 'correct' ? 'exam-pill-success' : pill === 'partial' || pill === 'provisional' ? 'exam-pill-warning' : pill === 'incorrect' ? 'exam-pill-danger' : 'exam-pill-neutral'}">${escapeHtml(pillText)}</span></button>`;
      }).join('');
      body = `<div><h3 tabindex="-1">${submitted ? L('Xem lại bài nộp & độ tin cậy từng câu', 'Review submission & item confidence') : L('Xem lại trước khi nộp', 'Review before submitting')}</h3><p>${L('Đáp án cụ thể chỉ hiển thị sau khi nộp bài.', 'Exact answer keys are shown only after submission.')}</p><div class="exam-practice-review-list">${rows}</div><div class="exam-practice-actions"><button class="btn" id="exam-practice-back">${submitted ? L('Về tóm tắt', 'Back to summary') : L('Về câu hỏi', 'Back to question')}</button>${submitted ? '' : `<button class="btn primary" id="exam-submit">${L('Nộp bài', 'Submit Exam')}</button>`}</div></div>`;
    } else {
      const index = Math.min(Math.max(0, session.currentIndex || 0), questions.length - 1);
      session.currentIndex = index;
      const question = questions[index];
      const submitted = session.status === 'submitted';
      const response = session.responses?.[question.id];
      const summary = summarizeExamPractice(session);
      const grade = submitted ? scored.results.find(r => r.questionId === question.id) : null;
      const key = keyMap.get(question.id) || getQuestionVerification(question);
      const listeningFallbackMarkup = question.flags?.includes('listening-audio-unavailable')
        ? (transcript
          ? `<details class="exam-transcript-fallback"><summary>${L('Mở Transcript bài nghe (Fallback thay thế tệp âm thanh gốc)', 'Open listening transcript (audio fallback)')}</summary><p class="config-hint">${L('Kho đề offline không kèm tệp âm thanh MP3 gốc; dùng transcript nguồn bên dưới để trả lời (độ tin cậy chấm điểm giảm xuống LOW).', 'Audio is not bundled offline; use the source transcript below (scoring confidence capped at LOW).')}</p><div class="exam-transcript-body">${escapeHtml(transcript)}</div></details>`
          : `<div class="exam-stimulus-banner" role="note">${L('Đề gốc không kèm tệp âm thanh lẫn transcript gỡ băng. Câu này gắn nhãn incomplete_stimulus (VERY_LOW) và được miễn chấm điểm khách quan (không đoán đáp án).', 'Neither audio nor transcript is bundled. Labeled incomplete_stimulus (VERY_LOW) and formally exempt from objective scoring (no answer is guessed).')}</div>`)
        : '';
      const ungradeableReasons = {
        'no-source-answer': L('Bản lưu trữ không có đáp án cho câu này (đề không kèm phần đáp án hoặc không khớp được), nên câu này KHÔNG được chấm — không đoán đáp án.', 'The archive holds no answer for this item (the paper has no answer section, or none matches), so it is NOT scored — no answer is guessed.'),
        'essay-open-ended-exempt': L('Câu tự luận mở / nói được miễn tính vào mẫu số điểm khách quan; bạn vẫn nhận được bảng phân tích Rubric 4 tiêu chí tham khảo sau khi nộp bài (hoặc tự nhập điểm hiệu chỉnh).', 'Open-ended writing/speaking prompts are formally exempt from the objective score denominator; you still receive an advisory 4-criterion rubric breakdown after submission (or can enter a self-graded override).'),
        'option-overflow': L('Bản chép gộp quá 6 phương án vào cùng một mục (thường do bảng/ghép cột), nên mục này được miễn chấm tự động.', 'The transcription merged more than six options into a single item (table/matching block), so this item is formally exempt from automated scoring.'),
        'incomplete-options': L('Bản chép chỉ giữ lại một phương án nên không đủ dữ liệu câu trắc nghiệm và được miễn chấm tự động.', 'The transcription retained only one option, so this item is formally exempt from automated scoring.'),
        'ocr-structural-defect': L('Bản chép HTML/OCR bị khuyết phương án hoặc cụt câu gốc nên được miễn chấm tự động (không đoán câu hỏi hay đáp án).', 'The HTML/OCR transcription dropped options or truncated the prompt, so this item is formally exempt from automated scoring.'),
        'key-not-an-option': L('Đáp án lưu trữ không phải một phương án hiển thị của câu hỏi (do khuyết phương án trong OCR) nên được miễn chấm.', 'The stored answer is not one of this question\'s displayed options (due to OCR option loss), so it is formally exempt from scoring.'),
        'letter-with-mismatched-text': L('Đáp án lưu trữ ghi một chữ cái nhưng nội dung theo sau không khớp phương án đó.', 'The stored answer names a letter but the text after it does not match that option.'),
        'multiple-letters-for-single-item': L('Dòng đáp án lưu trữ chứa nhiều chữ cái cho một câu chỉ nhận một đáp án; không thể tách chắc chắn nên câu này không chấm.', 'The stored answer row holds several letters for a single-answer item; the mapping cannot be recovered, so the item is not scored.'),
        'stimulus-incomplete': L('Câu này cần hình/biểu đồ hoặc audio gốc mà bản lưu trữ không có, nên được miễn chấm điểm khách quan — không chấm đoán.', 'This item needs a picture/diagram or the original audio that the archive does not contain, so it is formally exempt from objective scoring.'),
        'answer-is-not-an-option': L('Đáp án lưu trữ không khớp phương án nào của câu hỏi nên không dùng để chấm được.', 'The stored answer matches no option of this question, so it cannot be used for scoring.')
      };
      const notScorableMarkup = key?.scorable === false || (grade && grade.scorable === false)
        ? `<div class="exam-stimulus-banner" role="note"><strong>${L('Không tính vào mẫu số điểm:', 'Excluded from score denominator:')}</strong> ${escapeHtml(ungradeableReasons[key?.ungradeableReason || grade?.ungradeableReason] || L('Không có đáp án dùng được cho câu này.', 'No usable answer for this item.'))}</div>`
        : '';
      const rubricHintMarkup = examIsEssayItem(question, key)
        ? (() => {
          const spec = key?.rubric || examEssayRubricSpec(question);
          return `<p class="exam-question-instruction">${L(`Miễn tính vào mẫu số điểm khách quan · Bảng tự đánh giá tham khảo theo Rubric 4 tiêu chí (${spec.minWords}–${spec.maxWords} từ): Đáp ứng yêu cầu đề (30%) · Bố cục & mạch lạc (25%) · Từ vựng (25%) · Ngữ pháp (20%).`, `Formally exempt from objective score denominator · Advisory 4-criterion self-review rubric (${spec.minWords}–${spec.maxWords} words): Task (30%) · Coherence (25%) · Lexis (25%) · Grammar (20%).`)}</p>`;
        })()
        : '';
      const options = question.responseType === 'choice' || question.responseType === 'true-false' || question.responseType === 'multiple'
        ? `<div class="exam-practice-options" role="group" aria-label="${L('Lựa chọn từ bản chép', 'Choices from the transcription')}">${question.options.map(option => {
          const selected = question.responseType === 'multiple' ? Array.isArray(response) && response.includes(option.id) : response === option.id;
          return `<button class="exam-practice-option" data-practice-choice="${escapeHtml(option.id)}" aria-pressed="${selected}" ${submitted ? 'disabled' : ''}><span class="exam-practice-option-label">${escapeHtml(option.label)}.</span><span class="exam-question-source">${escapeHtml(option.text)}</span></button>`;
        }).join('')}</div>`
        : `<label for="exam-practice-response">${L('Câu trả lời của bạn', 'Your answer')}</label><textarea class="exam-practice-response" id="exam-practice-response" rows="${examIsEssayItem(question, key) ? 7 : 3}" maxlength="20000" ${submitted ? 'disabled' : ''}>${escapeHtml(typeof response === 'string' ? response : '')}</textarea>`;
      const rubricTable = submitted && grade?.rubricEvaluation
        ? `<table class="exam-rubric-table"><thead><tr><th>${escapeHtml(L(`Tiêu chí Rubric (${grade.rubricEvaluation.wordCount} từ)`, `Rubric criterion (${grade.rubricEvaluation.wordCount} words)`))}</th><th>${escapeHtml(L('Điểm tạm tính', 'Provisional credit'))}</th></tr></thead><tbody>${grade.rubricEvaluation.criteriaScores.map(cs => `<tr><td>${escapeHtml(language === 'en' ? cs.labelEn : cs.labelVi)}</td><td>${cs.earned} / ${cs.max}</td></tr>`).join('')}</tbody></table>`
        : '';
      const corrInputVal = examIsEssayItem(question, key)
        ? (key?.verificationStatus === 'user_confirmed' ? (key.candidates?.[0] || '') : '')
        : (key?.candidates?.map(id => question.options?.find(o => o.id === id)?.label || id).join(', ') || '');
      const corrLabel = examIsEssayItem(question, key)
        ? L('Điểm tự chấm hiệu chỉnh (từ 0 đến 1, ví dụ 0.75)', 'Override rubric credit (0 to 1, e.g. 0.75)')
        : L('Đáp án đúng (nhãn lựa chọn hoặc văn bản; dùng ; cho phương án phụ)', 'Correct answer (choice label or text; use ; for alternatives)');
      const inferredNote = submitted && grade?.result === 'incorrect' && grade.answerKeyInferred
        ? `<p class="exam-practice-note">${L('Đáp án tham chiếu của câu này là <strong>suy luận</strong>, chưa đối chiếu nguồn chính thức. Câu trả lời khác đáp án suy luận nên <strong>không được coi là sai chắc chắn</strong>; hãy dùng ô hiệu chỉnh bên dưới nếu bạn có căn cứ khác.', 'This item\'s reference answer is an <strong>inference</strong> with no official cross-check. A response that differs from it is <strong>not a proven mistake</strong>; use the override field below if you have better evidence.')}</p>`
        : '';
      const feedback = submitted ? `${inferredNote}<div class="exam-result-summary"><p><b>${examVerdictLabel(grade, question)} (${grade.earnedCredit}/1)</b> · ${examStatusLabel(grade.verificationStatus)}${grade.provisional ? ` · ${L('Tạm tính — không phải khóa chính thức', 'Provisional — not an official key')}` : ''}${grade.needsReview ? ` · ${L('cần người chấm xem lại', 'needs human review')}` : ''}</p>${examConfidenceBadgeMarkup(grade.confidence, grade.sourceStatus)}<p>${L('Đáp án / Rubric đối chiếu', 'Key / Rubric')}: <span class="exam-question-source">${escapeHtml(examCandidateLabel(question, key))}</span></p>${grade.reasoning ? `<p>${L('Cơ sở & suy luận', 'Reasoning basis')}: ${escapeHtml(grade.reasoning)}</p>` : ''}${rubricTable}<p>${L('Nguồn định vị', 'Source locator')}: ${escapeHtml(key?.sources?.[0]?.locator || record.id)} · ${L('dòng', 'line')} ${question.sourceLine}</p>${(key?.limitations || []).map(x => `<p class="config-hint">${escapeHtml(x)}</p>`).join('')}
        <details class="exam-key-correction"><summary>${L('Xác nhận hoặc hiệu chỉnh đáp án / điểm câu này', 'Confirm or override key / credit')}</summary><label for="exam-key-correct-input">${corrLabel}</label><input class="search-input" id="exam-key-correct-input" value="${escapeHtml(corrInputVal)}" aria-describedby="exam-key-correct-hint" data-correction-length aria-live="off"><span class="config-hint" id="exam-key-correct-hint">${L('Tối đa 1000 ký tự cho mỗi đáp án hiệu chỉnh.', 'At most 1000 characters per corrected answer.')}</span><span class="config-hint" id="exam-key-correct-length" role="status"></span><label for="exam-key-correct-note">${L('Ghi chú nguồn/lý do', 'Source/reason note')}</label><input class="search-input" id="exam-key-correct-note" maxlength="1000"><p class="config-hint">${L('Hiệu chỉnh là do người học cung cấp trên máy này, không phải xác minh chính thức.', 'A correction is user-provided on this device, not official verification.')}</p><button class="btn primary" id="exam-key-correct-save" data-question-id="${escapeHtml(question.id)}">${L('Lưu hiệu chỉnh & tính lại', 'Save correction & recalculate')}</button></details></div>` : `<p class="exam-question-instruction">${L('Đáp án và đúng/sai chỉ hiển thị sau khi nộp.', 'Key and correctness feedback appear only after submission.')}</p>`;
      const questionButtons = questions.map((item, i) => `<button class="exam-question-nav ${i === index ? 'is-current' : ''} ${examPracticeQuestionAnswered(session, item) ? 'is-answered' : ''}" data-question-index="${i}" aria-label="${L('Câu', 'Q')} ${item.number}" ${i === index ? 'aria-current="step"' : ''}><span>${item.number}</span></button>`).join('');
      body = `<div class="exam-practice-status"><span><b id="exam-practice-answered-count">${summary.answered}</b> ${L('đã trả lời', 'answered')}</span><span><b id="exam-practice-unanswered-count">${summary.unanswered}</b> ${L('chưa trả lời', 'unanswered')}</span><span><b>${summary.total}</b> ${L('mục', 'items')}</span><span><b>${scorableCount}</b> ${L('chấm được (mẫu số)', 'scorable (denominator)')}</span><span><b>${ungradeableCount}</b> ${L('miễn chấm / ngoài mẫu số', 'exempt / not scorable')}</span></div><section class="exam-practice-question" aria-labelledby="exam-current-question-heading"><p class="exam-question-meta">${L('Câu nguồn', 'Source Q')} <strong>${question.number}</strong> · ${escapeHtml(question.section || '')} · ${index + 1}/${questions.length}</p>${examConfidenceBadgeMarkup(key?.confidence, key?.sourceStatus)}<h3 id="exam-current-question-heading" tabindex="-1"><span class="exam-question-source">${escapeHtml(question.prompt)}</span></h3>${question.instruction ? `<p class="exam-question-instruction">${escapeHtml(question.instruction)}</p>` : ''}${notScorableMarkup}${listeningFallbackMarkup}${rubricHintMarkup}${options}${feedback}</section><div class="exam-question-grid">${questionButtons}</div><div class="exam-practice-actions"><div><button class="btn" id="exam-question-prev" ${index === 0 ? 'disabled' : ''}>${L('Câu trước', 'Previous')}</button><button class="btn" id="exam-question-next" ${index >= questions.length - 1 ? 'disabled' : ''}>${L('Câu sau', 'Next')}</button></div><div>${submitted ? `<button class="btn" id="exam-practice-back">${L('Về tóm tắt', 'Back to summary')}</button>` : `<button class="btn" id="exam-review-answers">${L('Xem lại', 'Review')}</button><button class="btn primary" id="exam-submit">${L('Nộp bài', 'Submit Exam')}</button>`}</div></div>`;
    }
    return `<section class="exam-practice panel" aria-labelledby="exam-practice-title"><h2 class="panel-heading" id="exam-practice-title" tabindex="-1">${L('Luyện tập & chấm điểm toàn đề', 'Full-paper scored practice')}</h2><div class="panel-body">${ocrBanner}${figureBanner}${note}${body}</div></section>`;
  }

  function renderExamDetail(container) {
    const record = findExam(selectedExamId);
    if (!record) {
      container.innerHTML = `<div class="empty"><strong>${language === 'en' ? 'Exam not found' : 'Không tìm thấy bản chép'}</strong><button class="btn primary" id="exam-detail-back">${language === 'en' ? 'Back to archive' : 'Về kho đề'}</button></div>`;
      container.querySelector('#exam-detail-back').addEventListener('click', () => { view = 'exams'; renderShell(); });
      return;
    }
    const rendered = renderExamMarkdown(record.markdown, record.id);
    const review = /HTML|OCR|cần-soát/i.test(record.quality);
    const questions = examQuestionsFor(record);
    const practiceSession = examPracticeSessions.get(record.id) || null;
    const currentPaperIndex = examRecords.findIndex(item => item.id === record.id);
    const previousPaper = currentPaperIndex > 0 ? examRecords[currentPaperIndex - 1] : null;
    const nextPaper = currentPaperIndex >= 0 && currentPaperIndex < examRecords.length - 1 ? examRecords[currentPaperIndex + 1] : null;
    container.innerHTML = `
      <div class="page-header exam-page-header"><div><span class="eyebrow">${record.year}–${record.year + 1} · ${escapeHtml(record.province)}</span><h1>${escapeHtml(record.unitLabel)}</h1><p>${language === 'en' ? 'Stored transcription; completeness against the original is unverified.' : 'Bản chép hiện có; chưa xác minh tính đầy đủ so với nguồn gốc.'}</p></div><button class="btn" id="exam-detail-back">← ${language === 'en' ? 'Archive' : 'Về kho đề'}</button></div>
      <nav class="exam-paper-nav" aria-label="${language === 'en' ? 'Navigate between papers' : 'Điều hướng giữa các bản chép'}"><button class="btn" id="exam-paper-previous" data-paper-id="${escapeHtml(previousPaper?.id || '')}" ${previousPaper ? '' : 'disabled'}>← ${previousPaper ? `${escapeHtml(previousPaper.province)} · ${previousPaper.year}` : (language === 'en' ? 'Previous' : 'Bài trước')}</button><button class="btn" id="exam-paper-next" data-paper-id="${escapeHtml(nextPaper?.id || '')}" ${nextPaper ? '' : 'disabled'}>${nextPaper ? `${escapeHtml(nextPaper.province)} · ${nextPaper.year}` : (language === 'en' ? 'Next' : 'Bài sau')} →</button></nav>
      <section class="exam-warning" role="note"><span class="exam-warning-icon" aria-hidden="true">!</span><div><h2>${language === 'en' ? 'Transcription limitations' : 'Giới hạn của bản chép'}</h2><p>${escapeHtml(record.note)}</p><p>${language === 'en' ? 'The reader preserves the stored Markdown. Source answer material may be present. Listening audio is not embedded.' : 'Trang đọc giữ nguyên Markdown đã lưu. Nguồn có thể chứa đáp án. Audio nghe không được nhúng.'}</p></div></section>
      ${renderExamPractice(record, questions, practiceSession, review)}
      <section class="exam-source-metadata panel"><h2 class="panel-heading">${language === 'en' ? 'Source & data state' : 'Nguồn và trạng thái dữ liệu'}</h2><div class="panel-body data-info"><p><b>${record.year}–${record.year + 1}</b> · ${escapeHtml(record.province)} · ${escapeHtml(record.unitLabel)}</p><p><span class="state-pill ${review ? 'exam-pill-warning' : 'exam-pill-neutral'}">${escapeHtml(record.quality)}</span></p><p>${escapeHtml(record.answers)}</p><p><a href="${escapeHtml(record.source)}" target="_blank" rel="noopener noreferrer">${language === 'en' ? 'Open reposted source (network required)' : 'Mở trang đăng lại (cần kết nối mạng)'}</a></p><ul>${record.assets.map(asset => `<li>${escapeHtml(asset.label || asset.type.toUpperCase())} · SHA-256 <code>${escapeHtml(asset.sha256)}</code></li>`).join('')}</ul></div></section>
      <h2 class="exam-source-heading">${language === 'en' ? 'Full stored transcription (may contain source answers)' : 'Bản chép lưu trữ đầy đủ hiện có (có thể chứa đáp án nguồn)'}</h2>
      <article class="exam-markdown exam-document" aria-label="${language === 'en' ? 'Exam transcription' : 'Bản chép đề thi'}">${rendered.html}</article>`;
    container.querySelector('#exam-detail-back').addEventListener('click', () => { view = 'exams'; renderShell(); });
    container.querySelectorAll('.exam-paper-nav [data-paper-id]').forEach(button => { if (button.dataset.paperId) button.addEventListener('click', () => openExamDetail(button.dataset.paperId)); });
    bindExamPractice(container, record, questions, review);
  }
  function refreshExamPracticeRegion(container, record, questions, requiresManualReview) {
    const current = container.querySelector('.exam-practice');
    if (!current) return;
    current.outerHTML = renderExamPractice(record, questions, examPracticeSessions.get(record.id) || null, requiresManualReview);
    bindExamPractice(container, record, questions, requiresManualReview);
  }
  function bindExamPractice(container, record, questions, requiresManualReview) {
    const region = container.querySelector('.exam-practice');
    const session = examPracticeSessions.get(record.id) || null;
    if (!region) return;
    const keys = questions.length ? examAnswerKeysFor(record, questions) : [];
    const rerender = (selector = '#exam-practice-title') => { refreshExamPracticeRegion(container, record, questions, requiresManualReview); container.querySelector(selector)?.focus({ preventScroll: true }); };
    region.querySelector('#exam-practice-start')?.addEventListener('click', () => { const created = createExamPracticeSession(record.id, questions); if (created) { examPracticeSessions.set(record.id, created); rerender('#exam-current-question-heading'); } });
    region.querySelector('#exam-practice-restart')?.addEventListener('click', () => { const created = createExamPracticeSession(record.id, questions); if (created) { examPracticeSessions.set(record.id, created); rerender('#exam-current-question-heading'); } });
    region.querySelectorAll('[data-question-index]').forEach(button => button.addEventListener('click', () => { if (!session) return; session.currentIndex = Number(button.dataset.questionIndex); session.view = 'question'; rerender('#exam-current-question-heading'); }));
    region.querySelectorAll('[data-review-question]').forEach(button => button.addEventListener('click', () => { if (!session) return; session.currentIndex = Number(button.dataset.reviewQuestion); session.view = 'question'; rerender('#exam-current-question-heading'); }));
    region.querySelectorAll('[data-practice-choice]').forEach(button => button.addEventListener('click', () => {
      const question = session?.questions[session.currentIndex]; if (!question) return;
      let value = button.dataset.practiceChoice;
      if (question.responseType === 'multiple') { const set = new Set(Array.isArray(session.responses[question.id]) ? session.responses[question.id] : []); set.has(value) ? set.delete(value) : set.add(value); value = [...set]; }
      if (recordExamPracticeResponse(session, question.id, value)) rerender(`[data-practice-choice="${button.dataset.practiceChoice}"]`);
    }));
    region.querySelector('#exam-practice-response')?.addEventListener('input', event => { const question = session?.questions[session.currentIndex]; if (question && recordExamPracticeResponse(session, question.id, event.target.value)) { const sum = summarizeExamPractice(session); region.querySelector('#exam-practice-answered-count').textContent = sum.answered; region.querySelector('#exam-practice-unanswered-count').textContent = sum.unanswered; } });
    region.querySelector('#exam-question-prev')?.addEventListener('click', event => { if (event.detail > 1 || !session || session.currentIndex <= 0) return; session.currentIndex -= 1; session.view = 'question'; rerender('#exam-current-question-heading'); });
    region.querySelector('#exam-question-next')?.addEventListener('click', event => { if (event.detail > 1 || !session || session.currentIndex >= questions.length - 1) return; session.currentIndex += 1; session.view = 'question'; rerender('#exam-current-question-heading'); });
    region.querySelector('#exam-review-answers')?.addEventListener('click', () => { if (session) { session.view = 'review'; rerender(); } });
    region.querySelector('#exam-review-submitted')?.addEventListener('click', () => { if (session) { session.view = 'review'; rerender(); } });
    region.querySelector('#exam-practice-back')?.addEventListener('click', () => { if (session) { session.view = session.status === 'submitted' ? 'summary' : 'question'; rerender(); } });
    region.querySelector('#exam-submit')?.addEventListener('click', async () => {
      if (!session || !submitExamPractice(session)) return;
      session.view = 'summary';
      try {
        const attempt = createExamResultRecord(session, record, keys);
        const next = addExamResult(examResults, attempt);
        session.attemptId = attempt.id;
        session.resultSaved = await persistExamResults(next);
        if (!session.resultSaved) toast('Không thể lưu lịch sử luyện đề; hãy tải kết quả JSON trước khi đóng trang.', 'error');
      } catch (error) {
        session.resultSaved = false;
        // A conflicting snapshot is the learner's own archive being read
        // differently (a different question set under the same paper key). It is
        // actionable - re-open the paper from the archive and retake it - so it
        // gets its own message instead of the generic "could not create" one.
        toast(error?.message === 'Conflicting exam paper snapshot.'
          ? 'Không thể lưu kết quả vì bản đề này đã được lưu với bộ câu hỏi khác; hãy mở lại đề từ kho và làm lại.'
          : 'Không thể tạo bản ghi lịch sử luyện đề.', 'error');
      }
      rerender('#exam-submission-summary h3');
    });
    region.querySelector('#exam-download-json')?.addEventListener('click', () => { if (session?.status === 'submitted') downloadExamJson(examResultFilename(buildExamResultJson(session, record, keys, examResults.corrections)), buildExamResultJson(session, record, keys, examResults.corrections)); });
    // The limit is counted in code points per answer, so `maxlength` (UTF-16
    // units, whole field) cannot express it: it refused a legitimate 600-emoji
    // answer while accepting input the save would reject. The rule is enforced
    // here with the same two functions the save uses, and the learner is told the
    // measured length instead of silently losing a character.
    const correctionInput = region.querySelector('#exam-key-correct-input');
    const correctionLengthHint = region.querySelector('#exam-key-correct-length');
    const describeCorrectionLength = () => {
      if (!correctionInput || !correctionLengthHint) return;
      const question = questions.find(q => q.id === region.querySelector('#exam-key-correct-save')?.dataset.questionId);
      const key = question ? keys.find(k => k.questionId === question.id) || null : null;
      const parts = examCorrectionAnswerParts(question, correctionInput.value, key);
      const longest = parts.reduce((max, part) => Math.max(max, examCorrectionLength(part)), 0);
      correctionLengthHint.textContent = longest
        ? (language === 'en' ? `${longest}/${EXAM_CORRECTION_CANDIDATE_LIMIT} characters` : `${longest}/${EXAM_CORRECTION_CANDIDATE_LIMIT} ký tự`)
        : '';
      correctionLengthHint.dataset.overLimit = examCorrectionOverLimitPart(question, correctionInput.value, key) !== undefined ? 'true' : 'false';
      if (correctionLengthHint.dataset.overLimit === 'false') correctionInput.dataset.lastValid = correctionInput.value;
    };
    correctionInput?.addEventListener('input', () => {
      const question = questions.find(q => q.id === region.querySelector('#exam-key-correct-save')?.dataset.questionId);
      const key = question ? keys.find(k => k.questionId === question.id) || null : null;
      const overLimit = examCorrectionOverLimitPart(question, correctionInput.value, key);
      if (overLimit === undefined) { describeCorrectionLength(); return; }
      // Refuse the edit rather than keep text the save would reject: restore the
      // last valid value (the rule is `examCorrectionAcceptedInput`, which is what
      // the test drives). The caret is restored to where it was so typing past the
      // limit visibly does nothing instead of silently moving the cursor.
      const caret = correctionInput.selectionStart;
      const previous = examCorrectionRestoreValue(correctionInput.dataset.lastValid, correctionInput.defaultValue);
      correctionInput.value = examCorrectionAcceptedInput(question, correctionInput.value, previous, key);
      if (typeof caret === 'number') correctionInput.setSelectionRange(Math.min(caret, correctionInput.value.length), Math.min(caret, correctionInput.value.length));
      describeCorrectionLength();
      toast(language === 'en'
        ? `Each corrected answer may be at most ${EXAM_CORRECTION_CANDIDATE_LIMIT} characters; that answer would be ${examCorrectionLength(overLimit)}.`
        : `Mỗi đáp án hiệu chỉnh tối đa ${EXAM_CORRECTION_CANDIDATE_LIMIT} ký tự; đáp án vừa nhập có ${examCorrectionLength(overLimit)} ký tự.`, 'error');
    });
    correctionInput && describeCorrectionLength();
    region.querySelector('#exam-key-correct-save')?.addEventListener('click', async event => {
      const question = questions.find(q => q.id === event.currentTarget.dataset.questionId);
      const validation = examCorrectionValidation(question, region.querySelector('#exam-key-correct-input')?.value,
        keys.find(k => k.questionId === question.id) || null);
      if (!validation.ok) {
        // A refusal has to say *why*: over-limit input used to parse, recalculate
        // and then fail at storage with a message about the device.
        toast(validation.reason === 'too-long'
          ? (language === 'en'
            ? `A corrected answer may be at most ${validation.limit} characters; this one is ${validation.length}.`
            : `Đáp án hiệu chỉnh tối đa ${validation.limit} ký tự; nội dung vừa nhập có ${validation.length} ký tự.`)
          : (language === 'en' ? 'The corrected answer does not match this question type.' : 'Đáp án hiệu chỉnh không hợp lệ với dạng câu hỏi.'), 'error');
        return;
      }
      const { ok: _valid, ...parsed } = validation;
      const result = applyExamKeyCorrection(examResults, { examId: record.id, questionId: question.id, ...parsed, note: region.querySelector('#exam-key-correct-note')?.value || '', replace: true });
      if (!result.ok) {
        toast(language === 'en' ? 'The correction could not be applied to this paper.' : 'Không thể áp dụng hiệu chỉnh cho bản đề này.', 'error');
        return;
      }
      if (!(await persistExamResults(result.history))) return;
      toast(language === 'en' ? 'Saved the learner correction and recalculated the result.' : 'Đã lưu hiệu chỉnh người học và tính lại kết quả.', 'success');
      rerender('#exam-current-question-heading');
    });
  }

  function examHistoryMarkup() {
    const L = (vi, en) => language === 'en' ? en : vi;
    const rows = [...examResults.attempts].reverse().map(attempt => {
      const paper = examResults.papers[attempt.paperKey];
      const s = attempt.summary;
      return `<div class="history-row exam-history-row"><span><b>${escapeHtml(paper?.metadata?.province || attempt.examId)} · ${escapeHtml(paper?.metadata?.year ?? '')}</b><small>${new Date(attempt.submittedAt).toLocaleString(language === 'en' ? 'en-GB' : 'vi-VN')} · ${s.earnedPoints ?? s.correct}/${s.denominator ?? s.total} ${L('điểm trên phần chấm được', 'pts over scorable items')} (${s.percentage === null ? '—' : s.percentage + '%'}${s.scale10 != null ? ` · ${s.scale10}/10` : ''}) · ${L('Đã làm', 'Answered')} ${s.answered}/${s.total} ${s.provisional ? `· ${L('tạm tính', 'provisional')}` : ''}</small></span><span class="setting-actions"><button class="btn small" data-exam-history-open="${escapeHtml(attempt.id)}">${L('Xem', 'Inspect')}</button><button class="btn small danger" data-exam-history-delete="${escapeHtml(attempt.id)}">${L('Xóa', 'Delete')}</button></span></div>`;
    }).join('');
    return `<section class="panel" aria-labelledby="exam-history-title"><div class="panel-heading" id="exam-history-title">${L('Lịch sử luyện đề', 'Exam history')}</div><div class="panel-body"><p class="settings-copy">${L('Chỉ lưu trên thiết bị này; không gửi qua telemetry. Nhập/xuất tách biệt với bản sao flashcard v1.', 'Stored only on this device; never sent through telemetry. Import/export is separate from the v1 flashcard backup.')}</p><div class="setting-actions"><button class="btn" id="exam-history-export">${L('Xuất lịch sử đề', 'Export exam history')}</button><button type="button" class="btn" id="exam-history-import-button">${L('Nhập lịch sử đề', 'Import exam history')}</button><input id="exam-history-import" type="file" accept="application/json,.json" hidden><button class="btn danger" id="exam-history-clear" ${examResults.attempts.length ? '' : 'disabled'}>${L('Xóa tất cả', 'Clear all')}</button></div><div id="exam-history-list">${rows || `<div class="empty">${L('Chưa có kết quả luyện đề.', 'No exam results yet.')}</div>`}</div><p id="exam-history-status" role="status" aria-live="polite"></p></div></section>`;
  }
  function bindExamHistory(container) {
    container.querySelector('#exam-history-export')?.addEventListener('click', () => downloadExamJson('chuyen-anh-exam-history.json', exportExamResultHistory(examResults)));
    container.querySelector('#exam-history-import-button')?.addEventListener('click', () => container.querySelector('#exam-history-import').click());
    container.querySelector('#exam-history-import')?.addEventListener('change', async event => {
      const file = event.target.files?.[0]; if (!file) return;
      const result = await importExamResultHistory(await file.text(), storage);
      if (!result.ok) { toast(`Không thể nhập lịch sử đề: ${result.reason}`, 'error'); event.target.value = ''; return; }
      examResults = result.history; toast('Đã nhập lịch sử luyện đề hợp lệ.', 'success'); renderShell();
    });
    container.querySelector('#exam-history-clear')?.addEventListener('click', async () => {
      if (!confirm(language === 'en' ? 'Delete all exam history and corrections on this device?' : 'Xóa toàn bộ lịch sử luyện đề và hiệu chỉnh trên thiết bị này?')) return;
      // Clear deletes exactly what this tab can see and tombstones those ids, so a
      // tab that still holds them cannot resurrect them while an attempt created
      // after this point survives.
      if (await persistExamResults(clearExamResultHistory(examResults))) renderShell();
    });
    container.querySelectorAll('[data-exam-history-delete]').forEach(button => button.addEventListener('click', async () => {
      if (await persistExamResults(deleteExamResult(examResults, button.dataset.examHistoryDelete))) renderShell();
    }));
    container.querySelectorAll('[data-exam-history-open]').forEach(button => button.addEventListener('click', async () => {
      const attempt = examResults.attempts.find(a => a.id === button.dataset.examHistoryOpen); const paper = examResults.papers[attempt?.paperKey];
      if (!attempt || !paper) return;
      try { await ensureExamArchive(); } catch { toast('Không thể mở kho đề để xem lịch sử.', 'error'); return; }
      if (!findExam(attempt.examId)) { toast('Bản đề của kết quả này không còn trong kho.', 'error'); return; }
      examPracticeSessions.set(attempt.examId, { id: attempt.examId, examId: attempt.examId, questions: paper.questions, responses: attempt.responses, status: 'submitted', view: 'summary', currentIndex: 0, submittedAt: attempt.submittedAt, startedAt: attempt.startedAt, attemptId: attempt.id, resultSaved: true });
      openExamDetail(attempt.examId);
    }));
  }

  function renderSettings(container) {
    const flaggedWords = [...flagged].map(id => deck.find(entry => entry.id === id)).filter(Boolean);
    const sendable = canSendTelemetry(telemetryConsent, telemetryLog);
    const themeOptions = [['system', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']]
      .map(([value, label]) => `<option value="${value}" ${theme === value ? 'selected' : ''}>${label}</option>`).join('');
    container.innerHTML = `<div class="page-header"><div><h1>Cài đặt & dữ liệu</h1><p>Tiến độ được lưu trong bộ nhớ của trình duyệt. Bạn có thể sao lưu hoặc chuyển sang thiết bị khác bằng tệp JSON.</p></div></div><div class="settings">
      <section class="panel"><div class="panel-heading">Tùy chọn học</div><div class="panel-body">
        <div class="setting-row"><div><b id="language-label">Ngôn ngữ giao diện</b><small id="language-help">Chọn ngôn ngữ giao diện. Nội dung từ vựng và bản chép đề giữ nguyên ngôn ngữ nguồn.</small></div><select class="setting-select" id="language-setting" aria-labelledby="language-label" aria-describedby="language-help" style="width:180px;max-width:45%"><option value="vi" ${language === 'vi' ? 'selected' : ''}>Tiếng Việt</option><option value="en" ${language === 'en' ? 'selected' : ''}>English</option></select></div>
        <div class="setting-row"><div><b id="theme-label">Giao diện</b><small id="theme-help">Theo hệ thống sẽ dùng cài đặt sáng/tối của thiết bị. Bạn vẫn có thể chọn cố định.</small></div><select class="setting-select" id="theme-setting" aria-labelledby="theme-label" aria-describedby="theme-help" style="width:180px;max-width:45%">${themeOptions}</select></div>
        <div class="setting-row"><div><b id="keys-label">Phím tắt bàn phím</b><small id="keys-help">Tắt nếu bạn thường gõ trên trang học.</small></div><label class="switch"><input type="checkbox" id="keys-setting" aria-labelledby="keys-label" aria-describedby="keys-help" ${prefs.keyboardShortcuts ? 'checked' : ''}><span aria-hidden="true"></span></label></div>
        <div class="setting-row"><div><div><b id="size-label">Số thẻ mặc định mỗi phiên</b></div><small id="size-help">Áp dụng cho phiên ưu tiên, Đến hạn, Từ yếu, Từ mới, Ngẫu nhiên, Yêu thích và Học cấp tốc. Phiên nhanh 10/20/30 giữ số thẻ ghi trên nút.</small></div><select class="setting-select" id="size-setting" aria-labelledby="size-label" aria-describedby="size-help" style="width:100px"><option ${prefs.sessionSize === 10 ? 'selected' : ''}>10</option><option ${prefs.sessionSize === 20 ? 'selected' : ''}>20</option><option ${prefs.sessionSize === 30 ? 'selected' : ''}>30</option><option ${prefs.sessionSize === 50 ? 'selected' : ''}>50</option></select></div>
        <div class="setting-row"><div><b id="meanings-label">Nghĩa tiếng Việt trước khi trả lời</b><small id="meanings-help">“Chỉ sau khi trả lời” bỏ qua phần giới thiệu từ mới/cụm từ và không in nghĩa trong các danh sách (Tra cứu, từ yếu, từ khó, cụm từ). Gợi ý bắt buộc của câu hỏi vẫn hiện — ví dụ nghĩa tiếng Việt trong câu hỏi Việt → Anh, hay định nghĩa trong bài điền từ. Nghĩa luôn hiện sau khi bạn trả lời, nên điểm, lịch ôn và số lượt luyện không đổi.</small></div>${meaningSwitchMarkup('setting-meanings')}</div>
        <div class="setting-row"><div><b id="interface-label">Kiểu giao diện</b><small id="interface-help">Classic là giao diện quen thuộc; Modern là bố cục mới với cùng dữ liệu và cùng luật học. Đổi kiểu không kết thúc phiên đang học và không đổi tiến độ.</small></div>${interfaceSwitchMarkup('setting-interface', 'ui-switch ui-switch--settings')}</div>
      </div></section>
      <section class="panel"><div class="panel-heading">Phiên ưu tiên</div><div class="panel-body">
        <p class="settings-copy">Cấu hình này được dùng cho “Phiên ưu tiên” trên trang Học và được giữ sau khi tải lại.</p>
        <div id="settings-config">${studyConfigMarkup({ prefix: 'settings' })}</div>
        <div id="priority-summary" tabindex="-1">${prioritySummaryMarkup().html}</div>
        <div class="setting-actions"><button class="btn primary" data-session="priority">Bắt đầu phiên ưu tiên</button><button class="btn" data-session="flagged">Học từ khó (${flagged.size})</button></div>
      </div></section>
      <section class="panel"><div class="panel-heading">Từ khó</div><div class="panel-body">
        <p class="settings-copy">Đánh dấu từ khó trong phiên học hoặc ở trang Tra cứu. Danh sách này chỉ là ghi chú học tập: nó không đổi trạng thái, độ chính xác hay lịch ôn của từ.</p>
        ${flaggedWords.length ? `<div class="flagged-list">${flaggedWords.map(entry => `<div class="flagged-row"><span><b class="vocab-word">${escapeHtml(entry.word)}</b> · <span class="vocab-pos">${escapeHtml(entry.pos)}</span>${passiveGlossSegment(entry, { className: 'vocab-meaning flagged-meaning', content: `<small>${escapeHtml(entry.meaning)}</small>` })}</span><button class="btn small" data-unflag="${escapeHtml(entry.id)}">Bỏ đánh dấu</button></div>`).join('')}</div>` : '<div class="empty" role="status"><strong>Chưa đánh dấu từ khó nào</strong>Bấm biểu tượng cờ trong phiên học hoặc ở kết quả tra cứu để thêm từ.</div>'}
      </div></section>
      <section class="panel"><div class="panel-heading">Sao lưu tiến độ</div><div class="panel-body">
        <p class="settings-copy">Bản sao JSON v1 gồm tiến độ flashcard, từ yêu thích, chuỗi ngày, lịch sử học và cài đặt. Từ khó, cấu hình phiên ưu tiên, huy hiệu đã đạt và tiến độ cụm từ là các khối tùy chọn; bản sao v1 cũ vẫn nhập được. Bộ lọc CEFR, giao diện sáng/tối và ngôn ngữ hiển thị là cài đặt của từng thiết bị. Kho đề offline nằm trong tệp HTML, không thuộc bản sao lưu.</p>
        <div class="setting-actions"><button class="btn primary" id="export-setting">${iconMarkup('download')}Xuất bản sao JSON</button><button type="button" class="btn" id="import-setting-button">${iconMarkup('overview')}Nhập bản sao JSON</button><input id="import-setting" type="file" accept="application/json,.json" hidden><button class="btn danger" id="reset-setting">Xóa dữ liệu học</button></div>
      </div></section>
      <section class="panel" aria-labelledby="device-settings-title"><div class="panel-heading" id="device-settings-title">Cài đặt thiết bị</div><div class="panel-body">
        <p class="settings-copy">Bộ lọc CEFR, giao diện sáng/tối, kiểu hiển thị và ngôn ngữ không nằm trong bản sao tiến độ vì chúng thuộc về từng thiết bị. Tệp riêng này chỉ gồm bốn cài đặt đó. Nhập vào sẽ thay thế cả bốn, không gộp; tệp sai sẽ bị từ chối và cài đặt hiện tại giữ nguyên.</p>
        <div class="setting-actions"><button class="btn" id="export-device-settings">${iconMarkup('download')}Xuất cài đặt thiết bị</button><button type="button" class="btn" id="import-device-settings-button">${iconMarkup('overview')}Nhập cài đặt thiết bị</button><input id="import-device-settings" type="file" accept="application/json,.json" hidden></div>
      </div></section>
      ${examHistoryMarkup()}
      <section class="panel"><div class="panel-heading">Thông tin dữ liệu</div><div class="panel-body data-info"><p><b>${formatCount(deck.length)} từ trọng tâm</b> · <b>${formatCount(archivedIds.size)} từ lưu trữ</b> · <b>${formatCount(familyHeadOf.size)} dạng cùng gốc</b> · <b>${phrases.length} cụm từ</b> · phiên bản dữ liệu <code class="code">${escapeHtml(loaded.version)}</code> · phiên bản ứng dụng <code class="code" id="app-version">${escapeHtml(APP_VERSION)}</code></p><p>Từ vựng, kho cụm từ, 106 bản chép đề, giao diện và mã ứng dụng nằm trong chính tệp HTML này. Ứng dụng không tự tải dữ liệu/tài nguyên; chỉ tiến độ flashcard và tiến độ cụm từ được lưu riêng trên thiết bị.</p><p><b>Phạm vi ôn:</b> từ lưu trữ vẫn tra cứu được và giữ tiến độ cũ, nhưng không vào phiên học, bộ đếm hay phương án nhiễu. Danh sách và lý do từng mục nằm trong <code class="code">docs/vocabulary-curation.json</code>.</p><p><b>Quy tắc gốc từ:</b> mỗi gốc từ chỉ tính là một từ vựng. Các dạng cùng gốc (ví dụ số nhiều, thì, phái sinh) không phải mục riêng; chúng được ghi ở dòng “Họ từ” của từ gốc.</p></div></section>
      <section class="panel" aria-labelledby="privacy-title"><div class="panel-heading" id="privacy-title">Quyền riêng tư &amp; nhật ký chẩn đoán</div><div class="panel-body">
        <p class="settings-copy">Mặc định tắt. Khi bạn bật, ứng dụng ghi trên chính thiết bị này những gì cần để tìm lỗi: phiên bản, ngôn ngữ, kiểu giao diện, cỡ màn hình, số lượt học và thông báo lỗi. Tối đa ${TELEMETRY_MAX_EVENTS} mục; mục cũ nhất bị bỏ khi đầy.</p>
        <p class="settings-copy">Không bao giờ ghi: đáp án, từ bạn tra, nội dung ô nhập, nội dung tệp sao lưu, mã thiết bị hay địa chỉ IP. Gửi đi là một hành động riêng: bấm “Gửi chẩn đoán” để gửi tối đa ${TELEMETRY_MAX_SEND_EVENTS} mục mới nhất tới máy chủ của chính ứng dụng, nơi gói tin được kiểm tra lại rồi xóa tự động sau ${TELEMETRY_RETENTION_DAYS} ngày. Không có mã theo dõi, không có bên thứ ba và không có khóa bí mật nào trong trang này.</p>
        <div class="setting-row"><div><b id="telemetry-label">Ghi nhật ký chẩn đoán</b><small id="telemetry-help">Tắt bất cứ lúc nào. Khi tắt, nhật ký đã ghi sẽ bị xóa ngay.</small></div><label class="switch"><input type="checkbox" id="telemetry-setting" aria-labelledby="telemetry-label" aria-describedby="telemetry-help" ${telemetryConsent.enabled ? 'checked' : ''}><span aria-hidden="true"></span></label></div>
        <p class="settings-copy" id="telemetry-state">${telemetryConsent.enabled ? `Đang ghi ${telemetryLog.length} mục.` : 'Đang tắt: không ghi gì.'}</p>
        <div class="setting-actions"><button class="btn primary" id="telemetry-send" ${sendable ? '' : 'disabled'}>Gửi chẩn đoán</button><button class="btn" id="telemetry-download" ${sendable ? '' : 'disabled'}>Tải nhật ký JSON</button><button class="btn danger" id="telemetry-clear" ${telemetryLog.length ? '' : 'disabled'}>Xóa nhật ký</button></div>
        <p class="settings-copy" id="telemetry-status" role="status" aria-live="polite"></p>
        <details class="about-license"><summary>Chính sách đầy đủ</summary><p class="settings-copy">Nhật ký là tùy chọn và chỉ nằm trong localStorage của chính trình duyệt này cho tới khi bạn bấm gửi. Bạn xem, tải hoặc xóa bất cứ lúc nào; tắt công tắc sẽ xóa toàn bộ nhật ký và không gửi gì thêm. Khi gửi, máy chủ ghi lại thời điểm nhận, phiên bản ứng dụng, danh sách mục và môi trường thô (ngôn ngữ, giao diện, cỡ màn hình, chế độ giảm chuyển động); địa chỉ IP chỉ được dùng để giới hạn tần suất dưới dạng băm có muối và không được lưu cùng nhật ký. Bản ghi bị xóa theo thời hạn ${TELEMETRY_RETENTION_DAYS} ngày. Tiến độ, yêu thích, chuỗi ngày và từ khó không nằm trong nhật ký.</p></details>
        <p class="settings-copy"><a href="${TELEMETRY_CONTACT_URL}" target="_blank" rel="noopener noreferrer">Mở trang vấn đề của dự án</a> nếu bạn muốn báo lỗi kèm ngữ cảnh do chính bạn viết.</p>
      </div></section>
      <section class="panel about-panel" aria-labelledby="about-title"><div class="panel-heading" id="about-title">Về ứng dụng</div><div class="panel-body about-body">
        <div class="about-logo" aria-hidden="true">CA</div>
        <div class="about-copy">
          <div class="about-heading"><h2 class="about-name">Chuyên Anh</h2><span class="about-version">${escapeHtml(APP_VERSION)}</span></div>
          <p class="about-tagline">Flashcard từ vựng &amp; kho đề offline</p>
          <p class="about-description">Ứng dụng giúp học sinh ôn từ vựng và luyện đọc bản chép đề thi chuyên Anh vào lớp 10. Toàn bộ dữ liệu nằm trong một tệp HTML; tiến độ học chỉ lưu trên thiết bị của bạn.</p>
          <dl class="about-meta"><div><dt>Phiên bản</dt><dd><code class="code">${escapeHtml(APP_VERSION)}</code></dd></div><div><dt>Giấy phép</dt><dd>${escapeHtml(LICENSE_NAME)} · ${escapeHtml(LICENSE_COPYRIGHT)} ${language === 'en' ? '(software code; exam transcriptions retain source provenance)' : '(mã nguồn; bản chép đề thuộc nguồn gốc tham khảo)'}</dd></div></dl>
          <details class="about-license"><summary>Văn bản giấy phép</summary><pre>${escapeHtml(LICENSE_TEXT)}</pre></details>
        </div>
      </div></section>
    </div>`;
    container.querySelector('#language-setting').addEventListener('change', event => {
      const nextLanguage = event.target.value;
      if (!saveLanguage(nextLanguage, storage)) {
        event.target.value = language;
        toast('Không thể lưu lựa chọn ngôn ngữ trên thiết bị này.', 'error');
        return;
      }
      language = nextLanguage;
      applyLanguageMetadata();
      renderShell();
      root.querySelector('#language-setting')?.focus({ preventScroll: true });
      toast('Ngôn ngữ giao diện đã được lưu.', 'success');
    });
    bindStudyConfig(container, { prefix: 'settings' });
    bindExamHistory(container);
    container.querySelectorAll('[data-unflag]').forEach(button => button.addEventListener('click', () => {
      flagged.delete(button.dataset.unflag);
      if (!saveFlagged(flagged, storage)) toast('Không thể lưu danh sách từ khó.', 'error');
      renderShell();
    }));
    container.querySelectorAll('[data-session="priority"]').forEach(button => button.addEventListener('click', () => startPrioritySession()));
    container.querySelectorAll('[data-session="flagged"]').forEach(button => button.addEventListener('click', () => startPrioritySession({ poolIds: flagged, mode: 'flagged' })));
    container.querySelector('#theme-setting').addEventListener('change', event => {
      const next = event.target.value;
      if (!saveTheme(next, storage)) {
        event.target.value = theme;
        toast('Không thể lưu giao diện trên thiết bị này.', 'error');
        return;
      }
      theme = next;
      applyTheme();
      if (!savePrefs(prefs, storage)) toast('Không thể lưu giao diện trên thiết bị này.', 'error');
      renderShell();
    });
    container.querySelector('#keys-setting').addEventListener('change', event => { prefs.keyboardShortcuts = event.target.checked; persist(); });
    container.querySelector('#size-setting').addEventListener('change', event => {
      const size = Number(event.target.value);
      prefs.sessionSize = size;
      studyConfig = sanitizeStudyConfig({ ...studyConfig, size });
      if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
      persist();
      renderShell();
    });
    container.querySelector('#export-setting').addEventListener('click', exportDownload);
    container.querySelector('#import-setting').addEventListener('change', importFile);
    // A `label` wrapping a hidden input is not focusable, so the old markup made
    // import unreachable by keyboard. The visible control is a real button now and
    // forwards its click to the input, which stays hidden but still announces.
    container.querySelector('#import-setting-button').addEventListener('click', () => container.querySelector('#import-setting').click());
    container.querySelector('#export-device-settings').addEventListener('click', exportDeviceSettingsFile);
    container.querySelector('#import-device-settings').addEventListener('change', importDeviceSettingsFile);
    container.querySelector('#import-device-settings-button').addEventListener('click', () => container.querySelector('#import-device-settings').click());
    container.querySelector('#reset-setting').addEventListener('click', resetProgress);
    container.querySelector('#telemetry-setting').addEventListener('change', event => {
      const wanted = event.target.checked;
      if (!setTelemetryConsent(wanted)) {
        event.target.checked = !wanted;
        toast('Không thể lưu lựa chọn nhật ký trên thiết bị này.', 'error');
        return;
      }
      renderShell();
      toast(wanted ? 'Đã bật nhật ký chẩn đoán trên thiết bị này.' : 'Đã tắt và xóa nhật ký chẩn đoán.', 'success');
    });
    container.querySelector('#telemetry-download').addEventListener('click', () => {
      if (!canSendTelemetry(telemetryConsent, telemetryLog)) return;
      const report = telemetryReport();
      const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url; anchor.download = telemetryReportFilename(report.generatedAt); anchor.click();
      setTimeout(() => URL.revokeObjectURL(url), 0);
      toast('Đã tải tệp nhật ký. Bạn tự gửi tệp này cho người duy trì nếu muốn.', 'success');
    });
    // Transmission is the learner's own click, never a timer: one POST, no
    // retry, no background queue. A failure leaves the local log untouched and
    // says what happened; the JSON download stays available underneath.
    container.querySelector('#telemetry-send').addEventListener('click', async event => {
      const button = event.currentTarget;
      const status = container.querySelector('#telemetry-status');
      if (!canSendTelemetry(telemetryConsent, telemetryLog)) return;
      const request = buildTelemetryRequest({
        log: telemetryLog,
        appVersion: APP_VERSION,
        environment: telemetryEnvironment()
      });
      button.disabled = true;
      button.setAttribute('aria-busy', 'true');
      if (status) status.textContent = 'Đang gửi chẩn đoán…';
      const result = await sendTelemetryReport(request);
      const message = telemetrySendMessage(result);
      if (status) status.textContent = message;
      toast(message, result.ok ? 'success' : 'error');
      recordTelemetry('settings', result.ok ? 'report-sent' : 'report-failed',
        result.ok ? { events: request.events.length } : { httpStatus: Number(result.status) || 0 });
      if (button.isConnected) {
        button.disabled = false;
        button.removeAttribute('aria-busy');
      }
    });
    container.querySelector('#telemetry-clear').addEventListener('click', () => {
      clearDiagnostics();
      renderShell();
      toast('Đã xóa nhật ký chẩn đoán.', 'success');
    });
  }

  function exportDownload() {
    const bundle = exportProgressBundle({
      progress, prefs, favorites, history, streak,
      study: studyConfig, flagged, achievements: { seenBadges }, phrases: phraseProgress
    });
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url; anchor.download = `chuyen-anh-progress-${todayKey()}.json`; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    // Only the shape of the backup is counted, never its contents.
    recordTelemetry('backup', 'export-ok', { progressRows: Object.keys(bundle.progress || {}).length });
    toast('Đã xuất bản sao JSON.', 'success');
  }

  // A device-settings file is small by construction, so it is written with the
  // same Blob download the progress backup uses.
  function exportDeviceSettingsFile() {
    const payload = exportDeviceSettings({ cefrSelection, theme, language, presentation });
    downloadExamJson(`chuyen-anh-device-settings-${todayKey()}.json`, JSON.stringify(payload, null, 2));
    toast('Đã xuất cài đặt thiết bị.', 'success');
  }

  async function importDeviceSettingsFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > DEVICE_SETTINGS_MAX_BYTES) {
        // Never call file.text() for a file this size: reading it is the part
        // that would stall the tab.
        toast('Tệp cài đặt quá lớn.', 'error');
        event.target.value = '';
        return;
      }
      // Parse, validate and apply are three separate steps and nothing writes
      // before the second finishes, so a malformed file cannot leave the device
      // half configured.
      const parsed = JSON.parse(await file.text());
      const settings = validateDeviceSettingsPayload(parsed, text => translateUiText(text, language));
      const result = applyDeviceSettings(settings, storage);
      if (result !== 'ok') {
        reloadLearnerStores();
        toast(result === 'rollback-failed'
          ? 'Không thể lưu cài đặt vừa nhập và việc khôi phục có thể chưa hoàn tất; hãy kiểm tra lại cài đặt trên máy.'
          : 'Không thể lưu cài đặt vừa nhập; cài đặt cũ trên máy được giữ nguyên.', 'error');
        renderShell();
        return;
      }
      // The in-memory copies must follow storage, or the interface would show the
      // old theme until the next reload.
      cefrSelection = settings.cefrSelection;
      theme = settings.theme;
      language = settings.language;
      presentation = settings.presentation;
      enforceStudyPool();
      applyTheme();
      applyInterface();
      toast('Đã nhập cài đặt thiết bị.', 'success');
      renderShell();
    } catch (error) {
      // `validateDeviceSettingsPayload` already throws translated text; a JSON
      // parse error does not, so it gets its own sentence instead of a raw
      // engine message quoting the learner's file.
      const message = error instanceof SyntaxError
        ? (language === 'en' ? 'The settings file is not valid JSON.' : 'Tệp cài đặt không phải JSON hợp lệ.')
        : error.message;
      toast(language === 'en' ? `Device settings import failed: ${message}` : `Nhập cài đặt thiết bị thất bại: ${message}`, 'error');
    } finally {
      event.target.value = '';
    }
  }

  async function importFile(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > PROGRESS_BACKUP_MAX_BYTES) {
        // Never call file.text() for a file this size: reading and parsing it
        // is exactly the main-thread stall an oversized file would cause.
        toast('Tệp sao lưu quá lớn (giới hạn 4 MiB).', 'error');
        event.target.value = '';
        return;
      }
      const parsed = JSON.parse(await file.text());
      const imported = validateImportPayload(parsed, validIds); // no storage mutation before this completes
      // The imported scheduler state must not continue an in-memory queue that no
      // longer matches it; the practice/first-look marks belong to the old session.
      clearActiveSession();
      progress = ensureProgress(imported.progress, vocabulary);
      prefs = { ...DEFAULT_PREFS, ...imported.prefs };
      favorites = imported.favorites;
      history = imported.history;
      streak = imported.streak;
      if (imported.study) studyConfig = imported.study;
      if (imported.flagged) flagged = new Set([...imported.flagged].filter(id => validIds.has(id)));
      if (imported.seenBadges) seenBadges = new Set(imported.seenBadges);
      if (imported.phrases) {
        const phraseIds = new Set(phrases.map(entry => entry.id));
        phraseProgress = sanitizePhraseProgress(Object.fromEntries(
          Object.entries(imported.phrases).filter(([id]) => phraseIds.has(id))
        ));
      }
      const keptBlocks = [imported.study, imported.flagged, imported.seenBadges, imported.phrases].filter(value => value === null).length;
      // Every write is staged first and committed as one all-or-nothing step
      // (RT-07): a near-quota restore frees the big stores before the phrase
      // block is written, and a genuinely short store fails before any key
      // changes — no success toast with a block missing, no half-written state.
      const staged = createWriteStaging(storage);
      if (imported.phrases) savePhraseProgress(phraseProgress, staged.storage);
      saveStudyConfig(studyConfig, staged.storage);
      saveFlagged(flagged, staged.storage);
      saveSeenBadges(seenBadges, staged.storage);
      const persisted = persist(staged.storage);
      const commitResult = persisted ? staged.commit() : false;
      if (!persisted || commitResult !== true) {
        // Bring memory back to whatever storage really holds, and report the
        // failure honestly: the "reloading restores the old data" reassurance
        // is only true when the rollback completed ('rollback-failed' means
        // the store may be half written).
        reloadLearnerStores();
        toast(commitResult === 'rollback-failed'
          ? 'Không thể lưu dữ liệu vừa nhập và việc khôi phục có thể chưa hoàn tất; dữ liệu trên máy có thể chưa nhất quán.'
          : 'Không thể lưu dữ liệu vừa nhập; tải lại trang sẽ khôi phục dữ liệu cũ.', 'error');
        renderShell();
        return;
      }
      const skippedNote = imported.skippedUnknownIds
        ? ` Bỏ qua ${imported.skippedUnknownIds} mục không còn trong bộ từ hiện tại.`
        : '';
      toast((keptBlocks
        ? 'Đã khôi phục tiến độ từ bản sao lưu cũ; cấu hình phiên học và danh sách từ khó trên thiết bị được giữ nguyên.'
        : 'Đã khôi phục tiến độ từ bản sao lưu.') + skippedNote, 'success');
      recordTelemetry('backup', 'import-ok', { progressRows: Object.keys(imported.progress || {}).length });
      renderShell();
    } catch (error) {
      // The message is scrubbed before it is stored: a JSON error quotes the
      // offending snippet of the learner's own file.
      recordTelemetry('backup', 'import-error', null, error.message);
      toast(`Import thất bại: ${error.message}`, 'error');
    } finally {
      event.target.value = '';
    }
  }

  function resetProgress() {
    if (!confirm('Xóa toàn bộ tiến độ flashcard, tiến độ cụm từ, yêu thích, chuỗi ngày, lịch sử học và danh sách từ khó trên thiết bị này? Lịch sử luyện đề đã lưu riêng (nếu có) sẽ không bị xóa.')) return;
    clearActiveSession(); // A cleared profile must not leave a running session behind.
    progress = ensureProgress({}, vocabulary);
    favorites = new Set(); history = []; streak = { current: 0, longest: 0, lastDate: null };
    flagged = new Set(); seenBadges = new Set();
    phraseProgress = {};
    phraseSession = null;
    saveFlagged(flagged, storage);
    saveSeenBadges(seenBadges, storage);
    savePhraseProgress(phraseProgress, storage);
    if (!persist()) {
      // Writes are attempted store by store and may partially succeed, so the old
      // values can still be in storage: report the failure instead of a success.
      toast('Không thể xóa dữ liệu trên thiết bị này; dữ liệu cũ vẫn có thể còn trong bộ nhớ trình duyệt.', 'error');
      renderShell();
      return;
    }
    toast('Đã xóa dữ liệu học.', 'success');
    renderShell();
  }

  document.addEventListener('keydown', event => {
    // Shortcuts belong to the visible flashcard: from another view they would grade
    // or replace the hidden session (and wipe, for example, an active search).
    if (!prefs.keyboardShortcuts || view !== 'learn' || !session?.length) return;
    if (!acceptsShortcutKey(event)) return;
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || event.target?.isContentEditable) return;
    if (event.defaultPrevented || (tag === 'BUTTON' && [' ', 'Enter'].includes(event.key))) return;
    if (event.key >= '1' && event.key <= '4' && !answered && !revealed && question?.options) {
      event.preventDefault();
      const button = root.querySelectorAll('[data-option]')[Number(event.key) - 1];
      button?.click();
    } else if (event.key === ' ') {
      event.preventDefault();
      if (answered) advanceCard();
      else if (firstLook) startFirstLookQuiz();
      else if (!revealed) { revealed = true; renderFlashcard(root.querySelector('#content')); }
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (answered) advanceCard();
      else if (firstLook) startFirstLookQuiz();
      else root.querySelector('#submit-answer')?.click();
    } else if (event.key.toLowerCase() === 'r') {
      event.preventDefault();
      repeatCurrent();
    } else if (event.key.toLowerCase() === 'f') {
      event.preventDefault();
      if (session[0] && !session[0].match) toggleFlagged(session[0].vocab.id);
    }
  });

  applyInterface();
  renderShell();
  recordTelemetry('boot', 'app-boot', { focusWords: deck.length, archived: archivedIds.size, phrases: phrases.length });

  // Uncaught failures are the reason the log exists. The message is reduced to
  // its kind by scrubTelemetryText, so a learner's text cannot be captured.
  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('error', event => recordTelemetry('error', 'uncaught', null, event?.message));
    window.addEventListener('unhandledrejection', event => recordTelemetry('error', 'unhandled-rejection', null,
      event?.reason && (event.reason.message || String(event.reason))));
  }

  // Tra cứu owns the only expensive cold path left (a search index over every
  // row, ~60 ms). Building it while the browser is idle moves that cost off the
  // first click on the nav entry; a failure here is irrelevant, because
  // renderSearch rebuilds the cache lazily if it is still missing.
  if (searchIndexCache === null) {
    const prewarm = () => { try { currentSearchIndex(); } catch { /* rebuilt on demand */ } };
    const eligible = shouldPrewarmSearchIndex({
      visibility: document.visibilityState,
      deviceMemory: navigator.deviceMemory,
      saveData: navigator.connection?.saveData === true
    });
    // Not eligible: the index is simply built on the first visit to Tra cứu.
    if (eligible && typeof requestIdleCallback === 'function') requestIdleCallback(prewarm, { timeout: 3000 });
    else if (eligible) setTimeout(prewarm, 1200);
  }
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('app');
  if (root) createApp(root).catch(error => console.error(error));
}
  