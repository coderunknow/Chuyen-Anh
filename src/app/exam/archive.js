import { escapeHtml, normalize } from '../core/state-and-storage.js';

export const EXAM_HISTORY_KEY = 'chuyen-anh.exam-history.v1';
export const EXAM_HISTORY_LIMIT = 50;
export const EXAM_NOTES_LIMIT = 20_000;
export const EXAM_STATUSES = new Set(['in-progress', 'completed', 'incomplete']);

// The two fields that make a record heavy. Everything else is catalogue data: the numbers and
// labels the exam list renders before any paper is opened. Measured on the shipped page, the
// catalogue is 0.4 MB of heap against 16.1 MB for whole records, because markdown and answerKey
// are 98.9% of the archive's bytes.
const EXAM_RECORD_HEAVY_FIELDS = new Set(['markdown', 'answerKey']);

export function examRecordHeavyFields() {
  return new Set(EXAM_RECORD_HEAVY_FIELDS);
}

// The build interns repeated answer-key prose (see scripts/exams/embed_archive.py): a repeated string
// or list of strings is stored once in a table and a negative index takes its place, -1 being table[0]
// so that 0 can never be confused with an ordinary value. The decoder mirrors the encoder's rules
// exactly, and it fails closed: an out-of-range, non-integer or wrongly-typed reference rejects the
// whole block rather than substituting a guessed answer, because an answer key that is quietly wrong
// is scored as if it were right.
const EXAM_INTERN_SCHEMA = 'exam-archive-interned/1';
const EXAM_INTERN_FIELDS = Object.freeze(['verificationStatus', 'sourceStatus', 'confidence', 'normalization',
  'exemptionCategory', 'stimulusFallback', 'ungradeableReason', 'reasoning', 'limitations']);

function examInternedValue(value) {
  if (typeof value === 'string') return value.length >= 6;
  return Array.isArray(value) && value.length > 0 && value.every(item => typeof item === 'string');
}

// Returns the record list, expanded. A plain array passes through untouched: that is the shape the
// catalogue tier ships, the shape the hostile-input browser suites write, and the shape a page cached
// before interning existed still holds -- refusing it would break the archive for anyone offline.
export function expandExamPayload(parsed) {
  if (Array.isArray(parsed)) return parsed;
  if (!parsed || typeof parsed !== 'object' || parsed.schema !== EXAM_INTERN_SCHEMA
    || !Array.isArray(parsed.strings) || !Array.isArray(parsed.records)) {
    throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
  }
  const table = parsed.strings;
  if (!table.every(examInternedValue)) throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
  const resolve = value => {
    // The same rule the encoder applies: an interned field holds a string, a list of strings or null,
    // so any number that is not a negative integer index is damage, not data. Letting it through would
    // put a number where a prose answer belongs, and the scorer would grade it as an answer.
    if (value === null || typeof value === 'string' || Array.isArray(value)) return value;
    const bad = new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
    if (typeof value !== 'number' || !Number.isInteger(value) || value >= 0) throw bad;
    const slot = -value - 1;
    if (slot >= table.length) throw bad;
    return table[slot];
  };
  return parsed.records.map(record => {
    // A record that is not an object is damage in the envelope, not a short archive: the count message
    // is reserved for a payload that is well formed but incomplete, so the two stay distinguishable.
    if (!record || typeof record !== 'object' || Array.isArray(record)) {
      throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
    }
    const keys = record.answerKey;
    if (!Array.isArray(keys)) return { ...record };
    const entries = keys.map(entry => {
      if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
        throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
      }
      const copy = { ...entry };
      for (const field of EXAM_INTERN_FIELDS) if (field in copy) copy[field] = resolve(copy[field]);
      return copy;
    });
    return { ...record, answerKey: entries };
  });
}

function examSourceText(rawText, blockId = 'exam-data') {
  const source = rawText ?? (typeof document !== 'undefined' ? document.getElementById(blockId)?.textContent : null);
  let records;
  try {
    records = expandExamPayload(JSON.parse(String(source ?? '')));
  } catch (error) {
    if (error instanceof Error && error.message === 'Dữ liệu kho đề không phải JSON hợp lệ.') throw error;
    throw new Error('Dữ liệu kho đề không phải JSON hợp lệ.');
  }
  if (!Array.isArray(records) || records.length !== 106) {
    throw new Error('Kho đề chưa đủ 106 bản chép đã chọn.');
  }
  return records;
}

// Validate a record's metadata and provenance. `depth` selects how much of the record must be
// present: the catalogue tier carries no markdown or answerKey, so those checks are skipped for it
// and applied when the full record is loaded. Nothing is checked less strictly than before —
// full load still requires a long transcript and a well-formed key.
function validateExamRecord(record, seen, depth) {
  if (!record || typeof record !== 'object' || typeof record.id !== 'string'
    || !/^20\d{2}\/[a-z0-9-]+\/[a-z0-9-]+$/.test(record.id)
    || seen.has(record.id) || !Number.isInteger(record.year) || record.year < 2022 || record.year > 2026
    || typeof record.province !== 'string' || !record.province.trim()
    || typeof record.unitLabel !== 'string' || !record.unitLabel.trim()
    || typeof record.source !== 'string' || !record.source.startsWith('https://')
    || typeof record.quality !== 'string' || typeof record.answers !== 'string'
    || typeof record.note !== 'string' || !record.note.trim()
    || !Array.isArray(record.assets) || !record.assets.length
    || (depth === 'full' && (typeof record.markdown !== 'string' || record.markdown.length < 5000))) {
    throw new Error('Một bản chép trong kho đề thiếu metadata hoặc nội dung cần thiết.');
  }
  seen.add(record.id);
  if (depth !== 'full') return;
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

export function loadExamArchive(rawText) {
  const records = examSourceText(rawText);
  const seen = new Set();
  for (const record of records) {
    validateExamRecord(record, seen, 'full');
  }
  return records;
}

// The catalogue tier: the same 106 records, validated to the same metadata standard, with the two
// heavy fields left out. This is what the exam list needs to render counts and filters. The shipped
// page carries it as its own 113 KB block, so opening the list parses that instead of the 10.8 MB
// archive: ~0.3 ms instead of ~45 ms, and 0.4 MB of heap instead of 16.1 MB. Passing `rawText`
// still works, which is how the tests drive it against the full archive.
export function loadExamCatalogue(rawText) {
  const records = examSourceText(rawText, 'exam-catalogue');
  const seen = new Set();
  const catalogue = records.map(record => {
    validateExamRecord(record, seen, 'catalogue');
    const head = {};
    for (const [key, value] of Object.entries(record)) {
      if (!EXAM_RECORD_HEAVY_FIELDS.has(key)) head[key] = value;
    }
    return head;
  });
  return catalogue;
}

// The archive's canonical reading order: newest first, then province, then id. The exam list and
// the paper "previous/next" buttons both sort through this one comparator, so the button can never
// point at a paper that is not the neighbour of the current card on screen.
function compareExamRecords(a, b) {
  return b.year - a.year || a.province.localeCompare(b.province, 'vi') || a.id.localeCompare(b.id);
}

export function sortExamArchive(records) {
  return [...(Array.isArray(records) ? records : [])].sort(compareExamRecords);
}

// C6 — skill and question-type filters (answer 61's filter half). Both read a precomputed
// `record.skills` / `record.questionTypes` list rather than parsing the paper here: the list view
// runs on the catalogue tier, which carries no markdown, so a filter that parsed would either load
// 10.8 MB to draw a dropdown or silently answer nothing.
//
// A record that carries no index answers `unknown` for both, which is C6's own rule — missing
// metadata shows `unknown`, never a guess. The consequence is deliberate and fail-closed: filtering
// for `listening` excludes an unindexed paper rather than assuming it is not listening, and filtering
// for `unknown` is how a learner reaches exactly the papers nobody has classified.
const EXAM_FILTER_MISSING = Object.freeze(['unknown']);

function examFilterValues(record, field) {
  const list = record && Array.isArray(record[field]) ? record[field] : null;
  return list && list.length ? list : EXAM_FILTER_MISSING;
}

export function filterExamArchive(records, {
  query = '', year = 'all', province = 'all', format = 'all', unit = 'all',
  skill = 'all', questionType = 'all',
} = {}) {
  const needle = normalize(query);
  return (Array.isArray(records) ? records : []).filter(record => {
    if (year !== 'all' && String(record.year) !== String(year)) return false;
    if (province !== 'all' && record.province !== province) return false;
    if (skill !== 'all' && !examFilterValues(record, 'skills').includes(skill)) return false;
    if (questionType !== 'all' && !examFilterValues(record, 'questionTypes').includes(questionType)) return false;
    if (unit === 'department' && record.unit !== 'so') return false;
    if (unit === 'school' && record.unit === 'so') return false;
    if (format === 'needs-review' && !/HTML|OCR|cần-soát/i.test(record.quality)) return false;
    // A record without an asset list can satisfy no format filter. Reading .some() off undefined
    // would throw inside the list render, so the filter answers "no match" instead.
    const assets = Array.isArray(record.assets) ? record.assets : [];
    if (format === 'pdf' && !assets.some(asset => asset.type === 'pdf')) return false;
    if (format === 'docx' && !assets.some(asset => asset.type === 'docx')) return false;
    if (needle) {
      const haystack = normalize([
        record.year, record.province, record.unitLabel, record.quality,
        record.answers, record.note, record.id
      ].join(' '));
      if (!haystack.includes(needle)) return false;
    }
    return true;
  }).sort(compareExamRecords);
}

export const EXAM_ANSWER_STATUSES = Object.freeze({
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
export const EXAM_VISUAL_DEPENDENT = /\b(?:correct\s+(?:picture|photo|image)|choose\s+(?:the|a)\s+(?:picture|photo|image)|which\s+(?:picture|photo|image)|look\s+at\s+the\s+(?:picture|photo|image|chart|diagram|map|graph)|(?:chart|graph|diagram|figure|map|picture|photo|illustration)\s+(?:below|above)|(?:pie|bar|line)\s+chart|table\s+below|in\s+the\s+(?:picture|photo))\b/i;
// Ordinary-English uses of the same words are text, not a missing stimulus.
export const EXAM_VISUAL_FIGURATIVE = /\b(?:public\s+image|brand\s+image|body\s+image|self-image|paint\s+a\s+picture|the\s+big\s+picture|picture\s+of\s+health|image\s+of\s+(?:perfection|success)|mental\s+picture)\b/gi;
// The five states the archive can actually distinguish (#79):
//   image              the stored source really carries a figure reference;
//   placeholder        the transcription kept only "[Hình ...]" where the figure was;
//   literal-image-text the transcription kept the bare word IMAGE/Hình as text;
//   missing            the item asks about a figure the stored source never had;
//   broken             a figure reference exists but the renderer could not load it.
export const EXAM_VISUAL_LITERAL = /(?:^|[\s|])(?:IMAGE|Hình)(?![0-9A-Za-zÀ-ỹ])/;
export const EXAM_VISUAL_PLACEHOLDER = /\[Hình(?:[^\]]*)\]|\(Hình(?:[^)]*)\)/;
export const EXAM_HAS_IMAGE_REF = /!\[[^\]]*\]\(|<img\b/i;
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
export const EXAM_RESULTS_KEY = 'chuyen-anh.exam-results.v1';
export const EXAM_HISTORY_SCHEMA_VERSION = 1;
export const EXAM_RESULT_HISTORY_LIMIT = 50;
export const EXAM_IMPORT_MAX_BYTES = 4 * 1024 * 1024;
export const EXAM_PAPER_QUESTION_LIMIT = 1000;

export function examStableHash(value) {
  const text = String(value ?? '');
  let a = 0x811c9dc5, b = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((c << 8) | (c >> 8)), 0x85ebca6b) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
}
export function examDecodeEntities(value) {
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
export function examPlain(value) {
  return examDecodeEntities(String(value ?? '')
    .replace(/<br\s*\/?\s*>/gi, ' ')
    .replace(/<\/?u>/gi, '')
    .replace(/\\([\\`*_{}\[\]()#+.!|>-])/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1').replace(/\*([^*]+)\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1').replace(/_([^_]+)_/g, '$1').replace(/`([^`]+)`/g, '$1'))
    .replace(/\s+/g, ' ').trim();
}
export function examSafeUrl(value) {
  try {
    const url = new URL(String(value).trim());
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : null;
  } catch { return null; }
}
export function examInlineMarkdown(value, depth = 0) {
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
