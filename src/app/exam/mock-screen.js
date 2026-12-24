// C5 — the learner-facing mock screen's markup and pool building (owner answer 60, DP-10;
// register rows EX-01 and C5).
//
// `mock-composition.js` is deliberately a pure function with no screen attached. This module is
// the other half: it turns a composed mock into the HTML a learner reads, and it turns the loaded
// archive into the `pools` array the composer takes. It writes markup and nothing else — no
// storage, no DOM, no clock — so the parts the acceptance criteria name ("provenance shown;
// mock label shown") can be asserted directly against the string the screen will render.
//
// Two rules this file exists to enforce in the view layer:
//
//   1. **The label is always on screen.** Every render carries `MOCK_LABEL`, and the copy says in
//      the same breath that the object is assembled from existing archive items rather than
//      published by an exam authority. `officialPaper` is false on the composed object and the
//      screen never renders a claim the object does not make.
//   2. **Provenance is shown, not summarised.** The composition parameters (mode, seed, pool
//      size, duplicates skipped), the scoring block (denominator and its basis), the difficulty
//      basis with `publishedByExamAuthority: false`, the distinct source records with their own
//      `source`/`quality`/`answers` copied through, and one row per item naming the question and
//      record it was cut from.

import { escapeHtml } from '../core/state-and-storage.js';
import { MOCK_DIFFICULTY_BASIS, MOCK_LABEL, MOCK_MODES } from './mock-composition.js';
import { EXAM_PROFILE_IDS, DEFAULT_EXAM_PROFILE_ID, getExamProfile } from './profiles.js';
import { sha256Hex } from '../core/sha256.js';
import { extractExamTranscript } from './answer-keys.js';

/** Human copy for the three modes owner answer 60 asked for, in the order the answer lists them. */
export const MOCK_MODE_COPY = Object.freeze({
  'random-across-papers': Object.freeze({
    vi: 'Ngẫu nhiên toàn kho',
    en: 'Random across papers',
    hintVi: 'Chọn câu ngẫu nhiên từ mọi bản chép trong kho, không trùng câu.',
    hintEn: 'Picks items at random from every paper in the archive, never repeating one.',
  }),
  'skill-and-difficulty': Object.freeze({
    vi: 'Theo kỹ năng và độ khó',
    en: 'By skill and difficulty',
    hintVi: 'Chia đều theo kỹ năng bạn chọn; độ khó là phân loại suy ra, không phải công bố.',
    hintEn: 'Splits the total across the skills you pick; difficulty is a derived band, not a published one.',
  }),
  'authentic-structure': Object.freeze({
    vi: 'Theo cấu trúc một đề mẫu',
    en: 'Authentic structure',
    hintVi: 'Giữ thứ tự và số câu theo một bản chép mẫu bạn chỉ định; tỷ lệ do mẫu quyết định.',
    hintEn: 'Keeps the section order and counts of a template paper you name; the template sets the ratios.',
  }),
});

/** The bands a learner can ask for, including the one that means "we refused to guess". */
export const MOCK_BAND_OPTIONS = Object.freeze(['basic', 'demanding', 'unknown']);

/**
 * Turn loaded archive records into the `pools` array `composeMock` takes.
 *
 * Questions and keys come from the caller's own lookups so this module never re-parses Markdown:
 * the exam view already caches both per record, and building the pool twice would be the same
 * work done twice.
 *
 * @param {{records: Array, questionsFor: Function, keysFor: Function}} input
 * @returns {Array} one pool per record, in archive order
 */
export function buildMockPools({ records, questionsFor, keysFor }) {
  if (!Array.isArray(records)) return [];
  const pools = [];
  for (const record of records) {
    if (!record || typeof record.id !== 'string' || !record.id) continue;
    const questions = questionsFor(record);
    if (!Array.isArray(questions) || questions.length === 0) continue;
    const keys = keysFor(record, questions);
    const keyMap = Object.create(null);
    for (const key of keys) {
      if (key && typeof key.questionId === 'string') keyMap[key.questionId] = key;
    }
    pools.push({
      recordId: record.id,
      // The source paper's own content hash. A mock built from this pool is identified by it, so
      // the mock's stored paper can only ever match the same source material again.
      contentSha256: /^[a-f0-9]{64}$/.test(record.contentSha256) ? record.contentSha256 : '',
      // Kept by reference (no copy) so each mock item can recover its own listening transcript.
      markdown: typeof record.markdown === 'string' ? record.markdown : '',
      source: typeof record.source === 'string' ? record.source : '',
      quality: typeof record.quality === 'string' ? record.quality : '',
      answers: typeof record.answers === 'string' ? record.answers : '',
      year: Number.isInteger(record.year) ? record.year : null,
      province: typeof record.province === 'string' ? record.province : '',
      unitLabel: typeof record.unitLabel === 'string' ? record.unitLabel : '',
      questions,
      keys: keyMap,
    });
  }
  return pools;
}

/**
 * A stable id for the composed mock, so the practice session it starts is keyed to the mock's
 * own parameters rather than to any archive record. Two different drafts never share a session.
 */
export function mockIdOf(composed) {
  if (!composed || typeof composed !== 'object') return '';
  const p = composed.compositionParameters || {};
  // The profile is part of the identity: the same mode, seed and count under two profiles are two
  // different papers with different scoring rules, and must never share a session or a stored key.
  return `mock:${composed.profileId || '-'}:${composed.mode}:${composed.seed}:${p.count ?? 0}:${p.templateRecordId || '-'}`;
}

/**
 * Canonical JSON: object keys sorted at every depth, so the same material always serialises to the
 * same text regardless of the order the objects were built in.
 */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter(k => value[k] !== undefined)
      .map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * SHA-256 identity of an assembled mock: its id, profile, composition parameters, and for every
 * item the source paper hash, the source question id and the key the item was graded with.
 * A mock whose sources or keys differ gets a different identity, so a stored paper can never be
 * silently reused for different material. Returns '' when a source paper has no valid hash, so
 * the caller refuses to create a result instead of inventing one.
 */
export function mockContentSha256(composed, pools = []) {
  if (!composed || typeof composed !== 'object' || !Array.isArray(composed.items)) return '';
  const byRecord = new Map((pools || []).map(pool => [pool.recordId, pool]));
  const items = [];
  for (const item of composed.items) {
    const pool = byRecord.get(item.sourceRecordId);
    if (!pool || !/^[a-f0-9]{64}$/.test(pool.contentSha256 || '')) return '';
    items.push({
      sourceRecordId: item.sourceRecordId,
      sourceContentSha256: pool.contentSha256,
      sourceQuestionId: item.sourceQuestionId,
      key: pool.keys?.[item.sourceQuestionId] ?? null,
    });
  }
  return sha256Hex(canonicalJson({
    schema: 'assembled-practice-v1',
    id: mockIdOf(composed),
    profileId: composed.profileId ?? null,
    parameters: composed.compositionParameters ?? null,
    items,
  }));
}

function modeCopy(mode, isEnglish) {
  const copy = MOCK_MODE_COPY[mode];
  if (!copy) return { vi: mode, en: mode, hintVi: '', hintEn: '' };
  return isEnglish ? { vi: copy.vi, en: copy.en, hintVi: copy.hintVi, hintEn: copy.hintEn } : copy;
}

/**
 * The whole page except the practice region, which `exam-view.js` appends because the practice
 * markup and its bindings already live there.
 *
 * @param {object} state see the fields read below
 * @param {{isEnglish: Function}} deps
 * @returns {string} HTML
 */
export function mockScreenMarkup(state, { isEnglish }) {
  const L = (vi, en) => (isEnglish() ? en : vi);
  const esc = value => escapeHtml(String(value ?? ''));
  const { draft, composed, error, poolError, recordsReady, templates } = state;
  const mode = draft.mode;
  const needsTemplate = mode === 'authentic-structure';
  // C4: which exam system this draft is assembling under. The options come from the profile
  // registry itself, so the screen can only ever offer a profile the build actually ships;
  // anything else is refused by `resolveScreenProfile` back in exam-view.js, and this select
  // is the screen consumer that makes the choice visible instead of implicit.
  const profileId = draft.profileId || DEFAULT_EXAM_PROFILE_ID;
  const profileOptions = EXAM_PROFILE_IDS.map(id => {
    const profile = getExamProfile(id);
    return `<option value="${esc(id)}"${id === profileId ? ' selected' : ''}>${esc(profile ? profile.label : id)}</option>`;
  }).join('');

  const header = `
    <div class="page-header"><div><span class="eyebrow">${L('C5 · Lắp đề luyện tập', 'C5 · Assemble a practice mock')}</span><h1>${L('Đề luyện tập lắp từ kho', 'Practice mock assembled from the archive')}</h1><p>${L(
      'Lắp một đề luyện tập từ những câu hỏi đã có trong kho. Đây là một lựa chọn lại câu hỏi, không phải một đề thi mới: mọi câu đều giữ mã câu và mã bản chép gốc.',
      'Assemble a practice mock from items the archive already holds. This is a re-selection of existing questions, not a new paper: every item keeps its source question id and source record id.'
    )}</p></div><button class="btn" id="mock-back">${L('← Về kho đề', '← Back to archive')}</button></div>`;

  const labelBanner = `
    <section class="exam-warning" role="note" id="mock-label"><span class="exam-warning-icon" aria-hidden="true">!</span><div>
      <h2>${L('Nhãn đề: assembled-practice-material', 'Mock label: assembled-practice-material')}</h2>
      <p>${L(
        'Đề này được lắp từ câu hỏi có sẵn trong kho và KHÔNG phải đề thi chính thức. Ứng dụng không tuyên bố đây là đề của Sở, của kỳ thi nào, hay một đề được công bố. Điểm do ứng dụng tính, không phải điểm chính thức.',
        'This mock is assembled from items already in the archive and is NOT an official paper. The app does not claim it belongs to a board, an exam, or any published paper. Scores are application-calculated, never official.'
      )}</p>
      <p><code id="mock-label-value">${esc(MOCK_LABEL)}</code> · <code>officialPaper: false</code></p>
    </div></section>`;

  const modeOptions = MOCK_MODES.map(value => {
    const copy = modeCopy(value, isEnglish());
    const hint = L(copy.hintVi, copy.hintEn);
    return `<option value="${esc(value)}"${value === mode ? ' selected' : ''}>${esc(L(copy.vi, copy.en))} — ${esc(hint)}</option>`;
  }).join('');

  const templateOptions = [`<option value="">${L('Chọn bản chép mẫu…', 'Choose a template paper…')}</option>`]
    .concat((templates || []).map(record =>
      `<option value="${esc(record.id)}"${record.id === draft.templateRecordId ? ' selected' : ''}>${esc(`${record.province} · ${record.year} · ${record.unitLabel}`)}</option>`))
    .join('');

  const form = `
    <section class="panel" aria-labelledby="mock-form-title"><h2 class="panel-heading" id="mock-form-title">${L('Thiết lập đề lắp', 'Mock setup')}</h2>
      <div class="panel-body">
        <div class="exam-filter-grid">
          <label class="exam-filter"><span>${L('Hồ sơ đề thi', 'Exam profile')}</span><select class="select" id="mock-profile">${profileOptions}</select></label>
          <label class="exam-filter"><span>${L('Chế độ', 'Mode')}</span><select class="select" id="mock-mode">${modeOptions}</select></label>
          <label class="exam-filter"><span>${L('Số câu', 'Item count')}</span><input class="search-input" id="mock-count" type="number" min="1" max="200" step="1" value="${esc(draft.count)}"></label>
          <label class="exam-filter"><span>${L('Hạt giống (lặp lại cùng đề)', 'Seed (replay the same mock)')}</span><input class="search-input" id="mock-seed" type="number" min="0" step="1" value="${esc(draft.seed)}"></label>
          ${needsTemplate ? `<label class="exam-filter"><span>${L('Bản chép mẫu (cấu trúc)', 'Template paper (structure)')}</span><select class="select" id="mock-template">${templateOptions}</select></label>` : ''}
        </div>
        <div class="exam-practice-actions">
          <span class="exam-practice-status" id="mock-status" role="status" aria-live="polite">${recordsReady ? '' : L('Đang mở kho đề…', 'Loading the archive…')}</span>
          <button class="btn primary" id="mock-compose"${recordsReady ? '' : ' disabled'}>${L('Lắp đề', 'Assemble mock')}</button>
        </div>
        ${poolError ? `<div class="exam-ocr-warning" role="alert"><strong>${L('Không mở được kho để lắp đề:', 'Could not open the archive to compose:')}</strong> <code>${esc(poolError.code || 'ERROR')}</code> ${esc(poolError.message || '')}</div>` : ''}
        ${error ? `<div class="exam-ocr-warning" role="alert"><strong>${L('Lắp đề thất bại:', 'Composition refused:')}</strong> <code>${esc(error.code || 'ERROR')}</code> ${esc(error.message || '')}</div>` : ''}
      </div>
    </section>`;

  if (!composed) {
    return `<div>${header}${labelBanner}${form}</div>`;
  }

  const p = composed.compositionParameters || {};
  const scoring = composed.scoring || {};
  const prov = composed.provenance || {};
  const difficulty = prov.difficulty || MOCK_DIFFICULTY_BASIS;

  const parameterRows = [
    ['profileId', composed.profileId],
    ['mode', composed.mode],
    ['seed', composed.seed],
    ['poolSize', p.poolSize],
    ['poolPapers', p.poolPapers],
    ['duplicatesSkipped', p.duplicatesSkipped],
    ['count', p.count],
    ['structureSource', p.structureSource],
    ['templateRecordId', p.templateRecordId],
    ['droppedSections', Array.isArray(p.droppedSections) ? p.droppedSections.join(', ') : ''],
  ].filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => `<tr><th scope="row"><code>${esc(key)}</code></th><td>${esc(value)}</td></tr>`).join('');

  const sources = (prov.sources || []).map(source => `
    <tr><td><code>${esc(source.recordId)}</code></td><td>${esc(source.quality)}</td><td>${esc(source.answers)}</td>
      <td>${source.source ? `<a href="${esc(source.source)}" target="_blank" rel="noopener noreferrer">${L('Mở nguồn', 'Open source')}</a>` : '—'}</td></tr>`).join('');

  const items = (composed.items || []).map((item, index) => `
    <tr><td>${index + 1}</td><td><code>${esc(item.sourceQuestionId)}</code></td><td><code>${esc(item.sourceRecordId)}</code></td>
      <td>${esc(item.sourceNumber ?? '—')}</td><td>${esc(item.skill || '—')}</td><td>${esc(item.difficulty || '—')}</td>
      <td>${item.scorable ? L('Có chấm', 'Scored') : L('Miễn chấm', 'Exempt')}</td>
      <td>${esc(item.provenance?.quality || '—')}</td></tr>`).join('');

  const result = `
    <section class="panel" aria-labelledby="mock-result-title" id="mock-result">
      <h2 class="panel-heading" id="mock-result-title">${L('Đề vừa lắp', 'The assembled mock')}</h2>
      <div class="panel-body data-info">
        <p><span class="state-pill">${esc(composed.label)}</span>
          <span class="state-pill exam-pill-neutral">${esc(composed.schemaVersion)}</span>
          <span class="state-pill exam-pill-neutral">${L('officialPaper: false', 'officialPaper: false')}</span></p>
        <h3>${L('Thông số lắp', 'Composition parameters')}</h3>
        <table class="data-table"><tbody>${parameterRows}</tbody></table>
        <h3>${L('Điểm và mẫu số', 'Scoring and denominator')}</h3>
        <table class="data-table"><tbody>
          <tr><th scope="row"><code>denominator</code></th><td>${esc(scoring.denominator)}</td></tr>
          <tr><th scope="row"><code>scorableCount</code></th><td>${esc(scoring.scorableCount)} / ${esc(scoring.total)}</td></tr>
          <tr><th scope="row"><code>exemptCount</code></th><td>${esc(scoring.exemptCount)}</td></tr>
        </tbody></table>
        <h3>${L('Cơ sở độ khó', 'Difficulty basis')}</h3>
        <table class="data-table"><tbody>
          <tr><th scope="row"><code>basis</code></th><td>${esc(difficulty.basis)}</td></tr>
          <tr><th scope="row"><code>label</code></th><td>${esc(difficulty.label)}</td></tr>
          <tr><th scope="row"><code>publishedByExamAuthority</code></th><td>${esc(String(difficulty.publishedByExamAuthority))}</td></tr>
        </tbody></table>
        <p>${L(
          'Độ khó là phân loại suy ra từ đặc điểm của câu, không phải thông tin do cơ quan thi cử công bố.',
          'Difficulty is derived from the features of each item; no exam authority published it.'
        )}</p>
        <h3>${L(`Nguồn cắt câu (${(prov.sources || []).length} bản chép)`, `Source papers (${(prov.sources || []).length})`)}</h3>
        <table class="data-table"><thead><tr><th>${L('Mã bản chép', 'Record')}</th><th>${L('Chất lượng nguồn', 'Source quality')}</th><th>${L('Khóa đáp án', 'Answer material')}</th><th>${L('Liên kết', 'Link')}</th></tr></thead><tbody>${sources}</tbody></table>
        <h3>${L(`Từng câu trong đề (${(composed.items || []).length} câu)`, `Every item in the mock (${(composed.items || []).length})`)}</h3>
        <table class="data-table"><thead><tr><th>#</th><th>${L('Mã câu gốc', 'Source question')}</th><th>${L('Mã bản chép', 'Source record')}</th><th>${L('Số câu', 'No.')}</th><th>${L('Kỹ năng', 'Skill')}</th><th>${L('Độ khó', 'Difficulty')}</th><th>${L('Chấm', 'Score')}</th><th>${L('Chất lượng nguồn', 'Source quality')}</th></tr></thead><tbody>${items}</tbody></table>
      </div>
    </section>`;

  return `<div>${header}${labelBanner}${form}${result}</div>`;
}

/**
 * The mock record the practice path is driven with. `exam-view.js`'s practice renderer reads only
 * `record.id` and `record.markdown`; the mock has no transcript of its own because its items come
 * from papers the archive already carries, so the markdown is empty on purpose rather than
 * assembled from parts of several papers.
 */
export function mockPracticeRecord(composed, pools = []) {
  return {
    id: mockIdOf(composed),
    contentSha256: mockContentSha256(composed, pools),
    markdown: '',
    province: '',
    year: null,
    unitLabel: 'assembled-practice-material',
    quality: composed?.provenance?.sources?.[0]?.quality || '',
    answers: '',
    source: '',
    assets: [],
    note: '',
  };
}

/**
 * Resolve a composed mock back to the archive questions and keys it was cut from, and to the source
 * transcript of each listening item. The composer records WHICH item it selected; the archive still
 * owns the prompt, options, key and transcript, so nothing is copied into the mock.
 *
 * Each item is looked up in the paper it names (`sourceRecordId`), never in a shared map, because a
 * mock may draw from many papers. Returns null when any composed item cannot be found in its source
 * paper: the mock and the archive disagree, and the screen refuses to practise on a guess.
 *
 * @returns {{questions: Array, keys: Array, stimulus: {owners: Map, transcripts: Map}}|null}
 *   `owners` maps question id -> source record id (corrections are matched to that paper);
 *   `transcripts` maps question id -> that paper's own transcript text ('' when it has none).
 */
export function resolveMockItemsFrom(composed, pools = []) {
  if (!composed || !Array.isArray(composed.items)) return null;
  const poolById = new Map((pools || []).map(pool => [pool.recordId, pool]));
  const questions = [];
  const keys = [];
  const owners = new Map();
  const transcripts = new Map();
  const transcriptByRecord = new Map();
  for (const item of composed.items) {
    const pool = poolById.get(item.sourceRecordId);
    const question = pool?.questions.find(q => q.id === item.sourceQuestionId);
    if (!question) return null;
    questions.push(question);
    owners.set(question.id, pool.recordId);
    if (!transcriptByRecord.has(pool.recordId)) transcriptByRecord.set(pool.recordId, extractExamTranscript(pool.markdown || ''));
    transcripts.set(question.id, transcriptByRecord.get(pool.recordId));
    const key = pool.keys?.[question.id] ?? null;
    if (key) keys.push(key);
  }
  return questions.length ? { questions, keys, stimulus: { owners, transcripts } } : null;
}
