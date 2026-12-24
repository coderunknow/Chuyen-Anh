// Exam view controller: the exam library, paper detail, transcript practice and
// stored result history. It owns its own state (archive, attempts, results,
// practice sessions) and depends on the rest of the app only through the explicit
// arguments of createExamController: storage, the language, toast, navigate and
// redraw. Extracted from the createApp closure without behaviour change.
import { escapeHtml } from '../core/state-and-storage.js';
import { EXAM_CONTENT_SKILLS, EXAM_RESPONSE_TYPES, examEssayRubricSpec, examIsEssayItem, extractExamTranscript, parseExamQuestions, renderExamMarkdown } from './answer-keys.js';
import { filterExamArchive, loadExamArchive, loadExamCatalogue, sortExamArchive } from './archive.js';
import { loadExamHistory, saveExamHistory } from './attempts.js';
import { EXAM_DURATION_MAX_MINUTES, EXAM_DURATION_MIN_MINUTES, EXAM_TIMER_MODES, createClockRegistry, examAuthenticMinutes, examClockSeconds, examClockState, examSectionBudgets, examSectionState, pauseExamClock, resumeExamClock } from './exam-clock.js';
import { applyExamKeyCorrection, clearExamResultHistory, deleteExamResult, examCorrectionValidation, exportExamResultHistory, loadExamResultHistory } from './corrections.js';
import { importExamResultHistory, persistExamResultHistory } from './history.js';
import { MOCK_MODES, composeMock } from './mock-composition.js';
import { EXAM_PROFILE_IDS, DEFAULT_EXAM_PROFILE_ID, getExamProfile } from './profiles.js';
import { buildMockPools, mockIdOf, mockPracticeRecord, mockScreenMarkup, resolveMockItemsFrom } from './mock-screen.js';
import { EXAM_CORRECTION_CANDIDATE_LIMIT, addExamResult, buildExamResultJson, createExamPracticeSession, createExamResultRecord, examApplyCorrections, examCorrectionAcceptedInput, examCorrectionAnswerParts, examCorrectionLength, examCorrectionOverLimitPart, examCorrectionRestoreValue, examPracticeQuestionAnswered, examPracticeResponseLabel, examResultFilename, extractExamAnswerKeys, getQuestionVerification, recordExamPracticeResponse, scoreExamSession, submitExamPractice, summarizeExamPractice } from './rubric-grading.js';

export function downloadExamJson(filename, value) {
  const blob = new Blob([typeof value === 'string' ? value : JSON.stringify(value, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

const EXAM_TICK_MS = 1000;
// Injected like the session controller's timers (src/app/app/session-controller.js), so the countdown
// and the auto-submit can be driven on a fake clock: a test that waits a real second per tick is a test
// that never covers the boundary at 00:00.
const defaultExamTimers = {
  setInterval: (callback, ms) => setInterval(callback, ms),
  clearInterval: handle => clearInterval(handle)
};

export function createExamController({ storage, isEnglish, isView, toast, navigate, redraw,
  clock = () => Date.now(), timers = defaultExamTimers }) {
  // Two tiers. The catalogue is the 106 records minus markdown and answerKey: everything the list
  // renders, at 0.4 MB of heap instead of 16.1 MB, because those two fields are 98.9% of the
  // archive's bytes. Whole records are parsed only when a paper is opened, and the paper list keeps
  // using the catalogue so that opening a paper does not silently change what it navigates over.
  let examCatalogue = null;
  let examRecords = null;
  let examCataloguePromise = null;
  let examRecordsPromise = null;
  let examAttempts = loadExamHistory(storage);
  let examResults = loadExamResultHistory(storage);
  let selectedExamId = null;
  // These transcript-only responses exist in this in-memory Map only; they never
  // enter flashcard storage, the v1 backup, or the legacy graded-attempt history.
  const examPracticeSessions = new Map();
  // One interval for the whole controller, never one per render. bindExamPractice runs on every
  // redraw of the practice region; without a single owned handle each redraw would add a ticker, and
  // an exam page left open would accumulate them until each tick fired the auto-submit more than once.
  // One deadline callback per LIVE attempt, keyed by the session object. The registry lives in
  // src/app/exam/exam-clock.js so its contract is unit-tested in Node; a single controller-wide handle used
  // to mean that opening paper B cancelled paper A's auto-submit while A stayed `in-progress` forever.
  const examClocks = createClockRegistry({
    setInterval: (fn, ms) => timers.setInterval(fn, ms),
    clearInterval: handle => timers.clearInterval(handle),
    tickMs: EXAM_TICK_MS,
  });
  const examQuestionCache = new Map();

  // C5 — the screen that consumes `composeMock`. The draft survives a redraw so a learner who
  // composes, reads the provenance and goes back does not lose their settings; the composed mock
  // is kept too, because the practice region under it is bound to that exact object and its keys.
  // Pools are built once from the loaded archive and reused: composing is cheap, parsing 106
  // transcripts is not.
  // C4: the draft carries WHICH exam system it is assembling under, not just how. The profile
  // decides the section pool, the scoring denominator and whether a score must be labelled
  // provisional — so a draft without one was already silently the Chuyên Anh profile, by virtue
  // of the only place that read a profile hard-coding the default. Making it a field is what
  // lets the screen show it, change it, and refuse to compose when it names nothing.
  const mockDraft = { mode: 'random-across-papers', seed: 1, count: 20, templateRecordId: '', profileId: DEFAULT_EXAM_PROFILE_ID };

  /**
   * The screen's profile resolver: the ONLY path from a draft's `profileId` to a profile.
   * Fails closed — an unknown id resolves to `null`, never to the default, because a caller
   * that asked for a system this build does not have must not quietly be scored under the
   * Chuyên Anh rules instead.
   */
  function resolveScreenProfile(id) {
    return getExamProfile(id);
  }
  let mockComposed = null;
  let mockPools = null;
  let mockComposeError = null;
  let mockPoolError = null;
  let mockRecordsReady = false;

  function pruneExamAttempts(records) {
    const ids = new Set(records.map(record => record.id));
    const validAttempts = examAttempts.filter(attempt => ids.has(attempt.examId));
    if (validAttempts.length !== examAttempts.length) {
      examAttempts = validAttempts;
      saveExamHistory(examAttempts, storage);
    }
  }

  // The catalogue: metadata for all 106 papers. This is what the exam list renders.
  async function ensureExamCatalogue() {
    if (examCatalogue) return examCatalogue;
    if (!examCataloguePromise) {
      examCataloguePromise = Promise.resolve().then(() => {
        examCatalogue = loadExamCatalogue();
        pruneExamAttempts(examCatalogue);
        return examCatalogue;
      }).catch(error => {
        examCataloguePromise = null;
        throw error;
      });
    }
    return examCataloguePromise;
  }

  // Whole records, with transcripts and answer keys. Parsed on first need only; the list never
  // needs them, so opening the exam tab no longer pays for 10.7 MB it will not read.
  async function ensureExamRecords() {
    if (examRecords) return examRecords;
    if (!examRecordsPromise) {
      examRecordsPromise = Promise.resolve().then(() => {
        examRecords = loadExamArchive();
        pruneExamAttempts(examRecords);
        return examRecords;
      }).catch(error => {
        examRecordsPromise = null;
        throw error;
      });
    }
    return examRecordsPromise;
  }

  // Lookups use whichever tier is loaded; the catalogue has every id, so a paper can be found
  // before its transcript has been parsed.
  function findExam(id) {
    const records = examRecords || examCatalogue;
    return records?.find(record => record.id === id) || null;
  }

  function examAnswerLabel(record) {
    return record.answers.startsWith('Chưa')
      ? 'Không có đáp án riêng được lưu'
      : 'Có nội dung đáp án trong nguồn/bản chép · chưa xác minh';
  }

  // C6 — the two filter axes the catalogue now carries. Every value is one the profile
  // vocabulary declares (`EXAM_CONTENT_SKILLS` / `EXAM_RESPONSE_TYPES` plus `unknown`), and a
  // paper the parser could not index answers `unknown`, so a named filter never silently
  // includes a paper nobody classified — and never excludes one by guessing either.
  const EXAM_SKILL_LABELS = {
    listening: ['Nghe', 'Listening'],
    phonetics: ['Âm & phiên âm', 'Phonetics'],
    lexico: ['Từ vựng – ngữ pháp', 'Lexis & grammar'],
    reading: ['Đọc hiểu', 'Reading'],
    writing: ['Viết', 'Writing'],
    speaking: ['Nói', 'Speaking'],
    unknown: ['Chưa phân loại', 'Unknown'],
  };
  const EXAM_TYPE_LABELS = {
    choice: ['Một đáp án', 'Single choice'],
    multiple: ['Nhiều đáp án', 'Multiple choice'],
    'true-false': ['Đúng – sai', 'True–false'],
    text: ['Trả lời ngắn', 'Short answer'],
    essay: ['Tự luận', 'Essay'],
    unknown: ['Chưa phân loại', 'Unknown'],
  };
  function examSkillLabel(value, english) {
    const pair = EXAM_SKILL_LABELS[value];
    return pair ? (english ? pair[1] : pair[0]) : value;
  }
  function examTypeLabel(value, english) {
    const pair = EXAM_TYPE_LABELS[value];
    return pair ? (english ? pair[1] : pair[0]) : value;
  }

  async function renderExams(container) {
    container.innerHTML = '<div class="loading" role="status" aria-live="polite"><p>Đang mở kho đề offline…</p></div>';
    let records;
    try {
      records = await ensureExamCatalogue();
    } catch (error) {
      if (container.isConnected && isView('exams')) container.innerHTML = `<section class="exam-warning" role="alert"><h1>Không thể mở kho đề</h1><p>${escapeHtml(error.message)}</p><p>Dữ liệu từ vựng vẫn hoạt động bình thường. Hãy kiểm tra lại tệp HTML độc lập.</p></section>`;
      return;
    }
    if (!container.isConnected || !isView('exams')) return;

    const years = [...new Set(records.map(record => record.year))].sort((a, b) => b - a);
    const provinces = [...new Set(records.map(record => record.province))].sort((a, b) => a.localeCompare(b, 'vi'));
    // Counted from the records themselves so the catalogue copy can never drift
    // from the numbers the papers actually carry (issue #75: honest stats).
    const questionTotal = records.reduce((sum, record) => sum + (record.questionCount || 0), 0);
    const scorableTotal = records.reduce((sum, record) => sum + (record.scoredCount || 0), 0);
    container.innerHTML = `
      <div class="page-header"><div><span class="eyebrow">Kho đề offline · 2022–2026</span><h1>Kho đề Chuyên Anh</h1><p>Tra cứu 106 bản chép theo năm, địa phương và dạng nguồn. Mở từng bản để đọc phần văn bản hiện có; tính đầy đủ so với nguồn gốc chưa được xác minh.</p></div></div>
      <section class="exam-warning" aria-labelledby="exam-warning-title"><span class="exam-warning-icon" aria-hidden="true">!</span><div><h2 id="exam-warning-title">${isEnglish() ? 'Reference transcription; the completeness of the source is not verified' : 'Bản chép tham khảo; tính đầy đủ của nguồn chưa được xác minh'}</h2><p>${isEnglish()
        ? `The app embeds all available Markdown; the reader does not cut text, which still does not prove the original has every page or question. All 106 records (including the 22 HTML/OCR records with low-confidence warnings) open interactive practice, but only the items whose stored key can actually answer them are graded — ${scorableTotal}/${questionTotal} items across the archive (${Math.round(scorableTotal / Math.max(1, questionTotal) * 1000) / 10}%). Listening items use the source transcript fallback where one exists, writing items use the 4-criterion rubric, all with HIGH / MEDIUM / LOW / VERY_LOW confidence labels. Items with no usable key, no picture or no audio/transcript are reported as "not scored" with a reason and are never graded on a guess. Scores are application-calculated, not official; listening audio is not embedded.`
        : `Ứng dụng nhúng toàn bộ Markdown hiện có; trang đọc không cắt nội dung. Điều đó không chứng minh bản gốc đủ mọi trang/câu. Tất cả 106 đề (gồm cả 22 bản HTML/OCR kèm cảnh báo độ tin cậy thấp) đều mở chế độ luyện tập, nhưng chỉ chấm những câu có khóa đáp án dùng được trong bản chép — toàn kho hiện có ${scorableTotal}/${questionTotal} câu chấm được (${Math.round(scorableTotal / Math.max(1, questionTotal) * 1000) / 10}%); câu nghe dùng transcript fallback khi bản chép có, câu viết/nói chấm theo rubric 4 tiêu chí kèm nhãn độ tin cậy HIGH / MEDIUM / LOW / VERY_LOW. Câu không có đáp án dùng được, thiếu hình hoặc thiếu audio/transcript được báo "không chấm" kèm lý do và không bao giờ bị chấm bằng khóa đoán. Điểm do ứng dụng tính, không phải điểm chính thức; audio nghe không được nhúng.`}</p><p>Có thể bắt đầu luyện có chấm điểm minh bạch từ mục trích xuất; xem trạng thái từng câu sau khi nộp và hiệu chỉnh đáp án nếu cần. Đồng hồ luyện tập chỉ là dẫn xuất: 60 giây cho mỗi câu chấm được, không phải thời lượng chính thức; số có thể ẩn, và chế độ ẩn vẫn tự nộp khi hết giờ. Thời lượng in trong nguồn chỉ là văn bản chép lại.</p></div></section>
      <section class="panel" aria-labelledby="mock-entry-title"><div class="panel-body data-info">
        <h2 id="mock-entry-title">${isEnglish() ? 'Assemble a practice mock (C5)' : 'Lắp đề luyện tập (C5)'}</h2>
        <p>${isEnglish()
          ? 'Pick items across papers into one practice set. Every item keeps its source question id and source record id, the mock is labelled assembled-practice-material, and it is never presented as an official paper.'
          : 'Chọn câu từ nhiều bản chép thành một bộ luyện tập. Mọi câu giữ mã câu gốc và mã bản chép gốc, đề được gắn nhãn assembled-practice-material và không bao giờ bị trình bày như đề thi chính thức.'}</p>
        <button class="btn primary" id="exam-mock-open">${isEnglish() ? 'Open the mock assembler' : 'Mở trang lắp đề'}</button>
      </div></section>
      <section class="exam-filter-panel panel" aria-label="Lọc kho đề"><div class="exam-filter-grid">
        <label class="exam-filter exam-search-filter"><span>Tìm địa phương, trường hoặc năm</span><input class="search-input" id="exam-search" type="search" autocomplete="off" placeholder="Ví dụ: Hà Nội, 2026…"></label>
        <label class="exam-filter"><span>Năm thi</span><select class="select" id="exam-year"><option value="all">Tất cả năm</option>${years.map(year => `<option value="${year}">${year}–${year + 1}</option>`).join('')}</select></label>
        <label class="exam-filter"><span>Tỉnh/thành</span><select class="select" id="exam-province"><option value="all">Tất cả địa phương</option>${provinces.map(province => `<option value="${escapeHtml(province)}">${escapeHtml(province)}</option>`).join('')}</select></label>
        <label class="exam-filter"><span>Dạng nguồn</span><select class="select" id="exam-format"><option value="all">Tất cả dạng nguồn</option><option value="needs-review">HTML/OCR cần soát</option><option value="pdf">Có PDF-text</option><option value="docx">Có DOCX</option></select></label>
        <label class="exam-filter"><span>Đơn vị</span><select class="select" id="exam-unit"><option value="all">Tất cả đơn vị</option><option value="department">Sở GD&amp;ĐT</option><option value="school">Trường/kỳ thi riêng</option></select></label>
        <label class="exam-filter"><span>${isEnglish() ? 'Skill' : 'Kỹ năng'}</span><select class="select" id="exam-skill"><option value="all">${isEnglish() ? 'All skills' : 'Tất cả kỹ năng'}</option>${EXAM_CONTENT_SKILLS.map(skill => `<option value="${escapeHtml(skill)}">${escapeHtml(examSkillLabel(skill, isEnglish()))}</option>`).join('')}</select></label>
        <label class="exam-filter"><span>${isEnglish() ? 'Question type' : 'Dạng câu hỏi'}</span><select class="select" id="exam-question-type"><option value="all">${isEnglish() ? 'All question types' : 'Tất cả dạng câu hỏi'}</option>${EXAM_RESPONSE_TYPES.concat(['unknown']).map(kind => `<option value="${escapeHtml(kind)}">${escapeHtml(examTypeLabel(kind, isEnglish()))}</option>`).join('')}</select></label>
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
    const skill = container.querySelector('#exam-skill');
    const questionType = container.querySelector('#exam-question-type');
    const count = container.querySelector('#exam-results-count');
    const list = container.querySelector('#exam-list');
    const pagination = container.querySelector('#exam-pagination');
    let page = 1;
    const pageSize = 24;
    const draw = () => {
      const matches = filterExamArchive(records, {
        query: search.value, year: year.value, province: province.value,
        format: format.value, unit: unit.value,
        skill: skill.value, questionType: questionType.value,
      });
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
    [year, province, format, unit, skill, questionType].forEach(select => select.addEventListener('change', () => { page = 1; draw(); }));
    container.querySelector('#exam-mock-open')?.addEventListener('click', () => navigate('exam-mock'));
    draw();
  }

  function openExamDetail(id) {
    // The practice region's "Restart" reopens the paper it belongs to. A mock's id names no
    // archive record, so restarting a mock returns to the mock screen instead of silently
    // doing nothing on an id `findExam` will never resolve.
    if (typeof id === 'string' && id.startsWith('mock:')) { navigate('exam-mock'); return; }
    if (!findExam(id)) return;
    selectedExamId = id;
    navigate('exam-detail');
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
      return isEnglish()
        ? `4-criterion rubric (${spec.minWords}–${spec.maxWords} words)`
        : `Rubric 4 tiêu chí (${spec.minWords}–${spec.maxWords} từ)`;
    }
    if (!key?.candidates?.length) return isEnglish() ? 'Provisional inference' : 'Suy luận tạm thời';
    const main = key.candidates.map(id => {
      const option = question.options?.find(o => o.id === id);
      return option ? `${option.label}. ${option.text}` : id;
    }).join('; ');
    const alts = (key.acceptedAlternatives || []).slice(0, 4).join('; ');
    return alts ? `${main} (${isEnglish() ? 'Also accepts' : 'Chấp nhận thêm'}: ${alts})` : main;
  }
  function examStatusLabel(status) {
    const vi = { official_verified: 'Đối chiếu nguồn chính thức', independently_cross_checked: 'Đối chiếu độc lập', curated_verified: 'Đáp án biên soạn & kiểm chứng chuyên môn', source_transcription_unverified: 'Bản chép đơn nguồn (tạm tính)', inferred_unverified: 'Suy luận ngôn ngữ học (tạm tính)', user_confirmed: 'Người học hiệu chỉnh', exempt_open_ended: 'Tự luận mở — miễn chấm điểm khách quan (có Rubric tham khảo)', missing_answer: 'Không có đáp án — không chấm', ambiguous_review: 'Lỗi cấu trúc OCR / mâu thuẫn nguồn — miễn chấm', invalid_key: 'Đáp án lưu trữ không dùng được — miễn chấm', incomplete_stimulus: 'Thiếu ngữ liệu gốc (hình/audio) — miễn chấm' };
    const en = { official_verified: 'Official source checked', independently_cross_checked: 'Independently cross-checked', curated_verified: 'Curated & domain-verified key', source_transcription_unverified: 'Single-source transcription (provisional)', inferred_unverified: 'Linguistic inference (provisional)', user_confirmed: 'User-confirmed', exempt_open_ended: 'Open-ended prompt — exempt from objective score (advisory rubric)', missing_answer: 'No answer key — not scored', ambiguous_review: 'OCR structural defect / ambiguous source — exempt', invalid_key: 'Stored key unusable — exempt', incomplete_stimulus: 'Stimulus missing (picture/audio) — exempt' };
    return (isEnglish() ? en : vi)[status] || status;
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
    return (isEnglish() ? en : vi)[sourceStatus] || sourceStatus || (isEnglish() ? 'Provisional' : 'Tạm tính');
  }
  function examConfidenceBadgeMarkup(confidence, sourceStatus) {
    const lvl = confidence || 'LOW';
    const srcLabel = examSourceStatusLabel(sourceStatus);
    const confText = isEnglish() ? `Confidence: ${lvl}` : `Độ tin cậy: ${lvl}`;
    return `<div class="exam-meta-badges"><span class="exam-confidence-badge exam-confidence-${escapeHtml(lvl)}">${escapeHtml(confText)}</span><span class="state-pill exam-pill-neutral">${escapeHtml(srcLabel)}</span></div>`;
  }
  function examGradeLabel(result, responseType = null, essayLike = false) {
    // `partial` covers both the essay rubric and a multi-select answer that found
    // only some of the correct options, so the label names the item type.
    const rubricItem = essayLike || responseType === 'essay';
    const partialVi = rubricItem ? 'Đạt một phần (Rubric)' : responseType === 'multiple' ? 'Đạt một phần (chọn thiếu)' : 'Đạt một phần';
    const partialEn = rubricItem ? 'Partial (rubric)' : responseType === 'multiple' ? 'Partial (incomplete selection)' : 'Partial';
    if (isEnglish()) return result === 'correct' ? 'Correct' : result === 'partial' ? partialEn : result === 'incorrect' ? 'Incorrect' : 'Unanswered (0 pt)';
    return result === 'correct' ? 'Đúng' : result === 'partial' ? partialVi : result === 'incorrect' ? 'Sai' : 'Bỏ trống (0đ)';
  }
  // A verdict computed against an inferred key is reported as provisional: the
  // learner may well be right and the machine guess wrong.
  function examVerdictLabel(grade, question) {
    if (grade?.scorable === false) {
      if (grade?.exempt && examIsEssayItem(question, grade)) {
        return isEnglish() ? 'Exempt (advisory rubric)' : 'Miễn chấm điểm (Rubric tham khảo)';
      }
      return isEnglish() ? 'Not scored (exempt)' : 'Không chấm (ngoài mẫu số)';
    }
    if (grade?.result === 'incorrect' && grade.answerKeyInferred) {
      return isEnglish() ? 'Differs from an unverified inferred key' : 'Khác đáp án suy luận (chưa xác minh)';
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
        ? (isEnglish()
          ? 'Saved exam history on this device cannot be read, so it was left untouched instead of overwritten.'
          : 'Lịch sử luyện đề đã lưu trên thiết bị này không đọc được, nên dữ liệu được giữ nguyên thay vì bị ghi đè.')
        : (isEnglish() ? 'Could not save the exam history on this device.' : 'Không thể lưu lịch sử luyện đề trên thiết bị này.'), 'error');
      return false;
    }
    // `history` is the merged history the store now holds, which can contain
    // attempts another tab wrote. Assigning `next` would drop them from the UI
    // until reload.
    examResults = result.history;
    return true;
  }
  /* ----------------------------------------------------------------------
   * Exam clock presentation.
   *
   * The ticking number is deliberately NOT in a live region: `role="timer"` with
   * aria-live off, because a screen reader announcing a new value every second makes the
   * paper unusable (WCAG 2.2 SC 4.1.3 does not require the passage of time to be announced
   * second by second — it requires the *events* to be). The events — the two-minute and
   * thirty-second warnings, the pause, the resume and the automatic submission — are what
   * `#exam-clock-status` announces, politely, once each (DP-37).
   */
  function examTimerSetupMarkup(L, itemCount) {
    const suggested = examAuthenticMinutes(itemCount);
    return `<div class="exam-clock-setup">
      <div class="exam-clock-field"><label for="exam-timer-mode">${L('Chế độ bấm giờ', 'Timer mode')}</label><select id="exam-timer-mode">
        <option value="countdown" selected>${L('Đếm ngược đến hạn nộp', 'Count down to the deadline')}</option>
        <option value="elapsed">${L('Đếm thời gian đã dùng', 'Count up (elapsed time)')}</option>
        <option value="off">${L('Ẩn đồng hồ (vẫn tự nộp khi hết giờ)', 'Hide the clock (still auto-submits at the deadline)')}</option>
      </select></div>
      <div class="exam-clock-field"><label for="exam-timer-minutes">${L('Thời lượng (phút)', 'Duration (minutes)')}</label>
      <input id="exam-timer-minutes" type="number" min="1" max="360" step="1" value="${suggested}" inputmode="numeric"></div>
      <p class="config-hint" id="exam-timer-hint">${L(`Mặc định ${suggested} phút là suy từ ${itemCount} câu chấm được của chính đề này (60 giây/câu), KHÔNG phải thời lượng thi chính thức — kho đề offline không lưu thời lượng đã xác minh. Bạn có thể chỉnh 1–360 phút.`, `The ${suggested}-minute default is derived from this paper's own ${itemCount} scorable items (60 seconds per item); it is NOT an official exam duration — the offline archive stores no verified duration. Adjustable from 1 to 360 minutes.`)}</p>
      <p class="exam-clock-setup-status" id="exam-clock-setup-status" role="status" aria-live="polite"></p>
    </div>`;
  }

  function examClockBarMarkup(session, L, questions, scorableIds = null) {
    if (!session?.clock) return '';
    const state = examClockState(session.clock, clock());
    const hidden = state.mode === 'off';
    const budgets = examSectionBudgets(session.clock, questions || [], scorableIds);
    const current = (questions || [])[session.currentIndex];
    const section = examSectionState(session.clock, budgets, current?.section || '—', clock());
    const countdown = state.mode !== 'elapsed';
    const readout = hidden ? '·:·' : state.label;
    // Hiding the clock hides the READOUT, never the control. `mode: 'off'` is the "no timer shown"
    // option, and the pause button was previously the one thing `off` also removed — which left a
    // learner who wanted the deadline invisible with no way to stop it, and no way to restart a
    // paused clock either. The bar keeps its pause/resume in every mode; only the number and the
    // section pacing are conditional on `hidden`.
    const ariaVi = hidden ? 'Đồng hồ đang ẩn' : countdown ? `Còn lại ${state.label}` : `Đã dùng ${state.label}`;
    const ariaEn = hidden ? 'Clock hidden' : countdown ? `${state.label} remaining` : `${state.label} elapsed`;
    return `<div class="exam-clock-bar">
      <span class="exam-clock-readout${state.paused ? ' is-paused' : ''}${!hidden && countdown && state.remaining <= 120 ? ' is-low' : ''}">
        <span class="exam-clock-title">${hidden ? L('Đồng hồ ẩn', 'Clock hidden') : countdown ? L('Còn lại', 'Remaining') : L('Đã dùng', 'Elapsed')}</span>
        <b id="exam-clock" role="timer" aria-live="off" aria-label="${L(ariaVi, ariaEn)}">${readout}</b>
      </span>${section && !hidden ? `<span class="exam-clock-section" id="exam-clock-section" aria-live="off"><small>${L('Mức thời gian phần', 'Section pacing')}</small> ${escapeHtml(section.section)} · <b id="exam-clock-section-value">${section.over ? L('Quá mức', 'Over budget') : section.label}</b></span>` : ''}
      <button class="btn small" id="exam-clock-pause" type="button">${state.paused ? L('Tiếp tục', 'Resume') : L('Tạm dừng', 'Pause')}</button>
      <span id="exam-clock-status" class="exam-clock-status" role="status" aria-live="polite"></span>
    </div>`;
  }

  // `keysOverride` exists for C5: a mock's items come from several papers, so there is no single
  // transcript to re-extract keys from and the composed keys are passed in instead. The paper path
  // never passes it and keeps deriving keys exactly as before.
  // `stimulus` is set only for a mock: `owners` maps each question to the archive paper it was cut from
  // (so corrections are matched to that paper), and `transcripts` maps each question to its own source
  // transcript (a mock mixes papers, so one record-level transcript is not enough).
  function renderExamPractice(record, questions, session, requiresManualReview, keysOverride = null, stimulus = null) {
    const L = (vi, en) => isEnglish() ? en : vi;
    const rawKeys = keysOverride ?? (questions.length ? examAnswerKeysFor(record, questions) : []);
    const owners = stimulus?.owners ?? null;
    const effectiveKeys = examApplyCorrections(rawKeys, examResults.corrections, record.id, owners);
    const keyMap = new Map(effectiveKeys.map(k => [k.questionId, k]));
    // The population the clock's default duration was sized from (the scorable items, after learner
    // corrections). The section split divides that same total over those same items — see
    // `examSectionBudgets`.
    const scorableIds = new Set(effectiveKeys.filter(key => key.scorable !== false).map(key => key.questionId));
    const transcript = extractExamTranscript(record.markdown);
    const transcriptOf = question => (stimulus?.transcripts?.has(question.id) ? stimulus.transcripts.get(question.id) : transcript);
    const hasMissingFigure = rawKeys.some(k => k.stimulusFallback === 'missing_diagram_or_figure' || k.stimulusFallback === 'visual_placeholder_only');
    const scored = session?.status === 'submitted' ? scoreExamSession(session, rawKeys, examResults.corrections, record.id, owners) : null;
    // The denominator shown to the learner and the clock's default duration are sized from the SAME
    // corrected population (see `scorableIds` above). A correction can restore a keyless item.
    const scorableCount = effectiveKeys.filter(k => k.scorable !== false).length;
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
      body = `<p class="exam-practice-copy"><b>${scorableCount}/${questions.length}</b> ${L('câu chấm được trên đề này (trắc nghiệm, tự luận ngắn, biến đổi câu và nghe qua transcript). ' + (ungradeableCount ? ungradeableCount + ' câu còn lại được miễn tính vào mẫu số điểm khách quan (tự luận mở kèm Rubric 4 tiêu chí tham khảo, thiếu hình/audio gốc hoặc khuyết cấu trúc OCR).' : ''), 'of this paper\'s items can be scored (choices, short answers, sentence transformations and transcript listening). ' + (ungradeableCount ? ungradeableCount + ' remaining items are formally exempt from the objective score denominator (open-ended essays with advisory 4-criterion rubrics, missing picture/audio or OCR structural defects).' : ''))}</p>${examTimerSetupMarkup(L, scorableCount)}<div class="exam-practice-actions"><span class="exam-practice-status">${L('Điểm ứng dụng tạm tính, không phải điểm chính thức', 'Provisional app score, not official')}</span><button class="btn primary" id="exam-practice-start">${L('Bắt đầu luyện có chấm điểm', 'Start scored practice')}</button></div>`;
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
      body = `<div>${examClockBarMarkup(session, L, questions, scorableIds)}<h3 tabindex="-1">${submitted ? L('Xem lại bài nộp & độ tin cậy từng câu', 'Review submission & item confidence') : L('Xem lại trước khi nộp', 'Review before submitting')}</h3><p>${L('Đáp án cụ thể chỉ hiển thị sau khi nộp bài.', 'Exact answer keys are shown only after submission.')}</p><div class="exam-practice-review-list">${rows}</div><div class="exam-practice-actions"><button class="btn" id="exam-practice-back">${submitted ? L('Về tóm tắt', 'Back to summary') : L('Về câu hỏi', 'Back to question')}</button>${submitted ? '' : `<button class="btn primary" id="exam-submit">${L('Nộp bài', 'Submit Exam')}</button>`}</div></div>`;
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
        ? (transcriptOf(question)
          ? `<details class="exam-transcript-fallback"><summary>${L('Mở Transcript bài nghe (Fallback thay thế tệp âm thanh gốc)', 'Open listening transcript (audio fallback)')}</summary><p class="config-hint">${L('Kho đề offline không kèm tệp âm thanh MP3 gốc; dùng transcript nguồn bên dưới để trả lời (độ tin cậy chấm điểm giảm xuống LOW).', 'Audio is not bundled offline; use the source transcript below (scoring confidence capped at LOW).')}</p><div class="exam-transcript-body">${escapeHtml(transcriptOf(question))}</div></details>`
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
        ? `<table class="exam-rubric-table"><thead><tr><th>${escapeHtml(L(`Tiêu chí Rubric (${grade.rubricEvaluation.wordCount} từ)`, `Rubric criterion (${grade.rubricEvaluation.wordCount} words)`))}</th><th>${escapeHtml(L('Điểm tạm tính', 'Provisional credit'))}</th></tr></thead><tbody>${grade.rubricEvaluation.criteriaScores.map(cs => `<tr><td>${escapeHtml(isEnglish() ? cs.labelEn : cs.labelVi)}</td><td>${cs.earned} / ${cs.max}</td></tr>`).join('')}</tbody></table>`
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
      body = `${examClockBarMarkup(session, L, questions, scorableIds)}<div class="exam-practice-status"><span><b id="exam-practice-answered-count">${summary.answered}</b> ${L('đã trả lời', 'answered')}</span><span><b id="exam-practice-unanswered-count">${summary.unanswered}</b> ${L('chưa trả lời', 'unanswered')}</span><span><b>${summary.total}</b> ${L('mục', 'items')}</span><span><b>${scorableCount}</b> ${L('chấm được (mẫu số)', 'scorable (denominator)')}</span><span><b>${ungradeableCount}</b> ${L('miễn chấm / ngoài mẫu số', 'exempt / not scorable')}</span></div><section class="exam-practice-question" aria-labelledby="exam-current-question-heading"><p class="exam-question-meta">${L('Câu nguồn', 'Source Q')} <strong>${question.number}</strong> · ${escapeHtml(question.section || '')} · ${index + 1}/${questions.length}</p>${examConfidenceBadgeMarkup(key?.confidence, key?.sourceStatus)}<h3 id="exam-current-question-heading" tabindex="-1"><span class="exam-question-source">${escapeHtml(question.prompt)}</span></h3>${question.instruction ? `<p class="exam-question-instruction">${escapeHtml(question.instruction)}</p>` : ''}${notScorableMarkup}${listeningFallbackMarkup}${rubricHintMarkup}${options}${feedback}</section><div class="exam-question-grid">${questionButtons}</div><div class="exam-practice-actions"><div><button class="btn" id="exam-question-prev" ${index === 0 ? 'disabled' : ''}>${L('Câu trước', 'Previous')}</button><button class="btn" id="exam-question-next" ${index >= questions.length - 1 ? 'disabled' : ''}>${L('Câu sau', 'Next')}</button></div><div>${submitted ? `<button class="btn" id="exam-practice-back">${L('Về tóm tắt', 'Back to summary')}</button>` : `<button class="btn" id="exam-review-answers">${L('Xem lại', 'Review')}</button><button class="btn primary" id="exam-submit">${L('Nộp bài', 'Submit Exam')}</button>`}</div></div>`;
    }
    return `<section class="exam-practice panel" aria-labelledby="exam-practice-title"><h2 class="panel-heading" id="exam-practice-title" tabindex="-1">${L('Luyện tập & chấm điểm toàn đề', 'Full-paper scored practice')}</h2><div class="panel-body">${ocrBanner}${figureBanner}${note}${body}</div></section>`;
  }

  async function renderExamDetail(container) {
    // A paper needs its transcript. The list has already told us the paper exists, so a failure
    // here is a data problem worth reporting rather than a silent empty page.
    if (!examRecords) {
      container.innerHTML = '<div class="loading" role="status" aria-live="polite"><p>Đang mở bản chép…</p></div>';
      try {
        await ensureExamRecords();
      } catch (error) {
        if (!container.isConnected || !isView('exam-detail')) return;
        container.innerHTML = `<section class="exam-warning" role="alert"><h1>Không thể mở bản chép</h1><p>${escapeHtml(error.message)}</p><p>Kho đề và dữ liệu từ vựng vẫn hoạt động bình thường.</p></section>`;
        return;
      }
      if (!container.isConnected || !isView('exam-detail')) return;
    }
    const record = findExam(selectedExamId);
    if (!record) {
      container.innerHTML = `<div class="empty"><strong>${isEnglish() ? 'Exam not found' : 'Không tìm thấy bản chép'}</strong><button class="btn primary" id="exam-detail-back">${isEnglish() ? 'Back to archive' : 'Về kho đề'}</button></div>`;
      container.querySelector('#exam-detail-back').addEventListener('click', () => { navigate('exams'); });
      return;
    }
    const rendered = renderExamMarkdown(record.markdown, record.id);
    const review = /HTML|OCR|cần-soát/i.test(record.quality);
    const questions = examQuestionsFor(record);
    const practiceSession = examPracticeSessions.get(record.id) || null;
    // Walk the same order the exam list shows. The archive block is stored oldest-first, so
    // indexing it directly used to make "Bài sau" jump to a paper that is not the neighbour of this
    // card in the list (10 of 212 buttons on the shipped data), and the last-opened card could even
    // get a dead "next". Sorting here keeps the buttons honest whatever order the block is in.
    const paperOrder = sortExamArchive(examRecords);
    const currentPaperIndex = paperOrder.findIndex(item => item.id === record.id);
    const previousPaper = currentPaperIndex > 0 ? paperOrder[currentPaperIndex - 1] : null;
    const nextPaper = currentPaperIndex >= 0 && currentPaperIndex < paperOrder.length - 1 ? paperOrder[currentPaperIndex + 1] : null;
    container.innerHTML = `
      <div class="page-header exam-page-header"><div><span class="eyebrow">${record.year}–${record.year + 1} · ${escapeHtml(record.province)}</span><h1>${escapeHtml(record.unitLabel)}</h1><p>${isEnglish() ? 'Stored transcription; completeness against the original is unverified.' : 'Bản chép hiện có; chưa xác minh tính đầy đủ so với nguồn gốc.'}</p></div><button class="btn" id="exam-detail-back">← ${isEnglish() ? 'Archive' : 'Về kho đề'}</button></div>
      <nav class="exam-paper-nav" aria-label="${isEnglish() ? 'Navigate between papers' : 'Điều hướng giữa các bản chép'}"><button class="btn" id="exam-paper-previous" data-paper-id="${escapeHtml(previousPaper?.id || '')}" ${previousPaper ? '' : 'disabled'}>← ${previousPaper ? `${escapeHtml(previousPaper.province)} · ${previousPaper.year}` : (isEnglish() ? 'Previous' : 'Bài trước')}</button><button class="btn" id="exam-paper-next" data-paper-id="${escapeHtml(nextPaper?.id || '')}" ${nextPaper ? '' : 'disabled'}>${nextPaper ? `${escapeHtml(nextPaper.province)} · ${nextPaper.year}` : (isEnglish() ? 'Next' : 'Bài sau')} →</button></nav>
      <section class="exam-warning" role="note"><span class="exam-warning-icon" aria-hidden="true">!</span><div><h2>${isEnglish() ? 'Transcription limitations' : 'Giới hạn của bản chép'}</h2><p>${escapeHtml(record.note)}</p><p>${isEnglish() ? 'The reader preserves the stored Markdown. Source answer material may be present. Listening audio is not embedded.' : 'Trang đọc giữ nguyên Markdown đã lưu. Nguồn có thể chứa đáp án. Audio nghe không được nhúng.'}</p></div></section>
      ${renderExamPractice(record, questions, practiceSession, review)}
      <section class="exam-source-metadata panel"><h2 class="panel-heading">${isEnglish() ? 'Source & data state' : 'Nguồn và trạng thái dữ liệu'}</h2><div class="panel-body data-info"><p><b>${record.year}–${record.year + 1}</b> · ${escapeHtml(record.province)} · ${escapeHtml(record.unitLabel)}</p><p><span class="state-pill ${review ? 'exam-pill-warning' : 'exam-pill-neutral'}">${escapeHtml(record.quality)}</span></p><p>${escapeHtml(record.answers)}</p><p><a href="${escapeHtml(record.source)}" target="_blank" rel="noopener noreferrer">${isEnglish() ? 'Open reposted source (network required)' : 'Mở trang đăng lại (cần kết nối mạng)'}</a></p><ul>${record.assets.map(asset => `<li>${escapeHtml(asset.label || asset.type.toUpperCase())} · SHA-256 <code>${escapeHtml(asset.sha256)}</code></li>`).join('')}</ul></div></section>
      <h2 class="exam-source-heading">${isEnglish() ? 'Full stored transcription (may contain source answers)' : 'Bản chép lưu trữ đầy đủ hiện có (có thể chứa đáp án nguồn)'}</h2>
      <article class="exam-markdown exam-document" aria-label="${isEnglish() ? 'Exam transcription' : 'Bản chép đề thi'}">${rendered.html}</article>`;
    container.querySelector('#exam-detail-back').addEventListener('click', () => { navigate('exams'); });
    container.querySelectorAll('.exam-paper-nav [data-paper-id]').forEach(button => { if (button.dataset.paperId) button.addEventListener('click', () => openExamDetail(button.dataset.paperId)); });
    bindExamPractice(container, record, questions, review);
  }
  function refreshExamPracticeRegion(container, record, questions, requiresManualReview, keysOverride = null, stimulus = null) {
    const current = container.querySelector('.exam-practice');
    if (!current) return;
    current.outerHTML = renderExamPractice(record, questions, examPracticeSessions.get(record.id) || null, requiresManualReview, keysOverride, stimulus);
    bindExamPractice(container, record, questions, requiresManualReview, keysOverride, stimulus);
  }
  function bindExamPractice(container, record, questions, requiresManualReview, keysOverride = null, stimulus = null) {
    const region = container.querySelector('.exam-practice');
    const session = examPracticeSessions.get(record.id) || null;
    if (!region) return;
    const L = (vi, en) => (isEnglish() ? en : vi);
    const keys = keysOverride ?? (questions.length ? examAnswerKeysFor(record, questions) : []);
    // Same population as the render side, so the ticking update and the painted bar agree.
    const scorableIds = new Set(
      examApplyCorrections(keys, examResults.corrections, record.id, stimulus?.owners ?? null)
        .filter(key => key.scorable !== false).map(key => key.questionId));
    const rerender = (selector = '#exam-practice-title') => { refreshExamPracticeRegion(container, record, questions, requiresManualReview, keysOverride, stimulus); container.querySelector(selector)?.focus({ preventScroll: true }); };
    /* ---- clock: setup, tick, pause, expiry ------------------------------------ */

    const clockMinutes = () => {
      const raw = region.querySelector('#exam-timer-minutes')?.value;
      const minutes = Number(raw);
      return { minutes, valid: raw !== '' && Number.isInteger(minutes)
        && minutes >= EXAM_DURATION_MIN_MINUTES && minutes <= EXAM_DURATION_MAX_MINUTES };
    };

    // An out-of-range duration is refused with a reason, never quietly clamped: a learner who typed
    // "900" and got 360 minutes would be submitting against a deadline they did not choose.
    const startPractice = () => {
      const chosen = region.querySelector('#exam-timer-mode')?.value;
      const mode = EXAM_TIMER_MODES.includes(chosen) ? chosen : 'countdown';
      // Count-up is the mode with no deadline, and entering it *disables* the duration field (see the mode
      // handler below). Validating that disabled field on Start was a trap: type 900 in countdown, switch to
      // elapsed, and the app refused the attempt with "Duration must be a whole number of minutes from 1 to
      // 360" — pointing at an input the learner cannot edit without switching modes back first. So the range
      // check applies only where a number was actually entered, and count-up takes the same derived default
      // the setup screen advertises, which is in bounds by construction and keeps the section budgets honest.
      const stopwatch = mode === 'elapsed';
      const { minutes, valid } = clockMinutes();
      if (!stopwatch && !valid) {
        const status = region.querySelector('#exam-clock-setup-status');
        const message = isEnglish()
          ? 'Duration must be a whole number of minutes from 1 to 360.'
          : 'Thời lượng phải là số nguyên phút từ 1 đến 360.';
        if (status) { status.textContent = message; } else { toast(message, 'error'); }
        return;
      }
      const built = examClockSeconds({
        mode, minutes: stopwatch ? examAuthenticMinutes(questions.length) : minutes, now: clock()
      });
      const created = createExamPracticeSession(record.id, questions, clock(), built);
      if (!created) {
        toast(isEnglish() ? 'The practice session could not be started.' : 'Không thể tạo phiên luyện đề.', 'error');
        return;
      }
      examPracticeSessions.set(record.id, created);
      rerender('#exam-current-question-heading');
    };

    region.querySelector('#exam-practice-start')?.addEventListener('click', startPractice);
    region.querySelector('#exam-practice-restart')?.addEventListener('click', () => {
      stopClockTicker(examPracticeSessions.get(record.id));
      examPracticeSessions.delete(record.id);
      openExamDetail(record.id);
      toast(L('Phiên mới chưa bắt đầu: chọn lại chế độ bấm giờ rồi bấm Bắt đầu.',
        'New attempt not started: choose the timer mode again, then press Start.'), 'info');
    });
    const modeSelect = region.querySelector('#exam-timer-mode');
    modeSelect?.addEventListener('change', () => {
      // The stopwatch mode has no deadline to display, so the duration field stops pretending it does.
      const field = region.querySelector('#exam-timer-minutes');
      const hint = region.querySelector('#exam-timer-hint');
      if (!field) return;
      const stopwatch = modeSelect.value === 'elapsed';
      field.disabled = stopwatch;
      if (hint) {
        hint.textContent = stopwatch
          ? L('Chế độ đếm ngược thời gian đã dùng không có hạn nộp và không tự nộp bài.',
            'Count-up mode has no deadline and never auto-submits.')
          : L('Mặc định được suy từ số câu chấm được của đề (60 giây/câu); chỉnh 1–360 phút. Chế độ ẩn đồng hồ vẫn tự nộp khi hết giờ.',
            'The default is derived from the paper\'s scorable items (60 seconds per item); adjust from 1 to 360 minutes. The hidden-clock mode still auto-submits at the deadline.');
      }
    });

    function updateClockDom(state, section) {
      const readout = region.querySelector('#exam-clock');
      if (!readout || !state) return;
      const hidden = state.mode === 'off';
      readout.textContent = hidden ? '·:·' : state.label;
      const countdown = state.mode === 'countdown';
      readout.setAttribute('aria-label', hidden
        ? (isEnglish() ? 'Clock hidden' : 'Đồng hồ đang ẩn')
        : countdown
          ? (isEnglish() ? `${state.label} remaining` : `Còn lại ${state.label}`)
          : (isEnglish() ? `${state.label} elapsed` : `Đã dùng ${state.label}`));
      const bar = region.querySelector('.exam-clock-bar');
      if (bar) bar.classList.toggle('is-paused', state.paused);
      const low = bar?.querySelector('.exam-clock-readout');
      if (low) low.classList.toggle('is-low', !hidden && countdown && state.remaining <= 120);
      const sectionValue = region.querySelector('#exam-clock-section-value');
      if (sectionValue && section) sectionValue.textContent = section.over
        ? (isEnglish() ? 'Over budget' : 'Quá mức') : section.label;
      const pauseButton = region.querySelector('#exam-clock-pause');
      if (pauseButton) pauseButton.textContent = state.paused
        ? (isEnglish() ? 'Resume' : 'Tiếp tục') : (isEnglish() ? 'Pause' : 'Tạm dừng');
    }

    function announce(message) {
      const status = region.querySelector('#exam-clock-status');
      if (status) status.textContent = message; else toast(message, 'info');
    }

    function stopClockTicker(target) { examClocks.stop(target); }

    // The deadline, expressed once. Two rules it has to hold at the same time:
    //  * **An answer recorded after the deadline must not be applied.** The ticker only runs while a paper
    //    is displayed, so without this check the last thing a learner does at 00:00 — click a choice, type
    //    in a box, press Pause — was accepted, and the freeze that follows submitted a paper whose last
    //    change arrived late. Pause was the worst case: freezing an expired clock stopped the tick that
    //    would have submitted the attempt, so the paper hung "in progress" until it was reopened.
    //  * **Freezing is not the same as finishing.** The tick that submits needs the paper on screen,
    //    because the result record is built from the rendered questions. When the region detaches (the
    //    learner left for the archive) the ticker stops *painting* but stays alive, so expiry still saves
    //    the attempt; it just does not yank a view the learner is no longer looking at.
    //    `session.status !== 'in-progress'` ends it after that submit, so no interval outlives the attempt.
    // `=== false`, not `!`: a hand-built container in a unit test leaves isConnected undefined, and there
    // the paint must still happen.
    // A predicate and nothing else: it is called from click handlers that are about to change session
    // state, and a check that also announced warnings would announce them on a page nobody is looking at.
    function deadlinePassed(now = clock()) {
      if (!session?.clock || session.status !== 'in-progress') return false;
      return Boolean(examClockState(session.clock, now)?.expired);
    }

    function submitAtDeadline() {
      stopClockTicker(session);
      if (region.isConnected !== false) {
        announce(isEnglish()
          ? 'Time is up — your answers were submitted automatically.'
          : 'Hết giờ — bài đã được nộp tự động.');
      }
      toast('Hết giờ — bài đã nộp tự động. · Time is up — your paper was submitted automatically.', 'info');
      finishPractice();
    }

    // "Exactly 120 seconds left" is a value a one-second interval walks straight past: at elapsed 179 the
    // remaining time is 121 and at 181 it is 119, so `state.remaining === 120` never fired and the warning
    // was never announced. Threshold *crossing* is what the once-only flags describe, and both thresholds
    // are checked in urgency order, and the warning that still describes the time left is the one that
    // lands: a tab that jumps from 130 to 20 marks both flags and says "thirty seconds", because a single
    // live region cannot show two messages and the older one would be a lie by then.
    function announceCrossingThresholds(state, owner) {
      if (state.mode === 'off' || state.remaining === null) return;
      const warned = owner.clockWarnings || (owner.clockWarnings = {});
      if (state.remaining <= 120 && !warned.twoMinutes) {
        warned.twoMinutes = true;
        if (state.remaining > 30 || warned.thirtySeconds) {
          announce(isEnglish() ? 'Two minutes remaining.' : 'Còn hai phút.');
        }
      }
      if (state.remaining <= 30 && !warned.thirtySeconds) {
        warned.thirtySeconds = true;
        announce(isEnglish() ? 'Thirty seconds remaining.' : 'Còn ba mươi giây.');
      }
    }

    // One ticker for the controller. `region.isConnected` is checked rather than assumed, because a
    // redraw replaces the node — but see `deadlinePassed`: leaving the paper stops the painting, it does
    // not stop the clock.
    function startClockTicker() {
      if (!session?.clock || session.status !== 'in-progress') { stopClockTicker(session); return; }
      if (session.clock.pausedAt !== null) { stopClockTicker(session); return; }
      // A live interval for THIS attempt already exists (the paper was re-rendered, or another view bound
      // it): point it at the current closures and leave the handle alone. Only a different session may add
      // an interval, which is exactly what the shared handle used to prevent from happening.
      examClocks.sync(session, tick);
    }

    // The body is a named function so a rebind can swap it into a live interval. It closes over `record`,
    // `region`, `questions` and `session` from the render that bound it, which is why `examPracticeSessions
    // .get(record.id) !== session` is the ownership test: a newer session for the same paper ends this tick.
    function tick() {
        // The interval belongs to an attempt, not to a rendering: it ends when the session is replaced or
        // when the attempt is over, so a paper that expired off-screen cannot leave a tick running forever.
        if (examPracticeSessions.get(record.id) !== session || session.status !== 'in-progress') {
          stopClockTicker(session);
          return;
        }
        const state = examClockState(session.clock, clock());
        if (!state) { stopClockTicker(session); return; }
        const visible = region.isConnected !== false;
        const now = clock();
        if (visible) {
          const budgets = examSectionBudgets(session.clock, questions, scorableIds);
          const current = questions[session.currentIndex];
          updateClockDom(state, examSectionState(session.clock, budgets, current?.section || '—', now));
        }
        // Thresholds are announced here and only here, and only while the paper is on screen: the live
        // region holds one message, and writing into a detached node is the bug this guard replaced.
        if (visible) announceCrossingThresholds(state, session);
        if (state.expired) submitAtDeadline();
    }

    region.querySelector('#exam-clock-pause')?.addEventListener('click', () => {
      if (!session?.clock) return;
      const now = clock();
      // Pausing an expired attempt would freeze the clock and cancel the tick that submits it, so the
      // deadline is checked before the state changes: at or after 00:00 the paper is finished, not paused.
      if (deadlinePassed(now)) { submitAtDeadline(); return; }
      const paused = session.clock.pausedAt === null;
      session.clock = paused ? pauseExamClock(session.clock, now) : resumeExamClock(session.clock, now);
      const state = examClockState(session.clock, now);
      const budgets = examSectionBudgets(session.clock, questions, scorableIds);
      const current = questions[session.currentIndex];
      updateClockDom(state, examSectionState(session.clock, budgets, current?.section || '—', now));
      announce(paused
        ? (isEnglish() ? 'Timer paused.' : 'Đã tạm dừng bấm giờ.')
        : (isEnglish() ? 'Timer resumed.' : 'Đã tiếp tục bấm giờ.'));
      startClockTicker();
    });

    startClockTicker();
    region.querySelectorAll('[data-question-index]').forEach(button => button.addEventListener('click', () => { if (!session) return; session.currentIndex = Number(button.dataset.questionIndex); session.view = 'question'; rerender('#exam-current-question-heading'); }));
    region.querySelectorAll('[data-review-question]').forEach(button => button.addEventListener('click', () => { if (!session) return; session.currentIndex = Number(button.dataset.reviewQuestion); session.view = 'question'; rerender('#exam-current-question-heading'); }));
    region.querySelectorAll('[data-practice-choice]').forEach(button => button.addEventListener('click', () => {
      const question = session?.questions[session.currentIndex]; if (!question) return;
      if (deadlinePassed()) { submitAtDeadline(); return; }
      let value = button.dataset.practiceChoice;
      if (question.responseType === 'multiple') { const set = new Set(Array.isArray(session.responses[question.id]) ? session.responses[question.id] : []); set.has(value) ? set.delete(value) : set.add(value); value = [...set]; }
      if (recordExamPracticeResponse(session, question.id, value)) rerender(`[data-practice-choice="${button.dataset.practiceChoice}"]`);
    }));
    // A typed answer is an answer: past the deadline it is refused and the paper is submitted, rather than
    // graded from text that arrived after time ran out.
    region.querySelector('#exam-practice-response')?.addEventListener('input', event => { const question = session?.questions[session.currentIndex]; if (question && deadlinePassed()) { submitAtDeadline(); return; } if (question && recordExamPracticeResponse(session, question.id, event.target.value)) { const sum = summarizeExamPractice(session); region.querySelector('#exam-practice-answered-count').textContent = sum.answered; region.querySelector('#exam-practice-unanswered-count').textContent = sum.unanswered; } });
    region.querySelector('#exam-question-prev')?.addEventListener('click', event => { if (event.detail > 1 || !session || session.currentIndex <= 0) return; session.currentIndex -= 1; session.view = 'question'; rerender('#exam-current-question-heading'); });
    region.querySelector('#exam-question-next')?.addEventListener('click', event => { if (event.detail > 1 || !session || session.currentIndex >= questions.length - 1) return; session.currentIndex += 1; session.view = 'question'; rerender('#exam-current-question-heading'); });
    region.querySelector('#exam-review-answers')?.addEventListener('click', () => { if (session) { session.view = 'review'; rerender(); } });
    region.querySelector('#exam-review-submitted')?.addEventListener('click', () => { if (session) { session.view = 'review'; rerender(); } });
    region.querySelector('#exam-practice-back')?.addEventListener('click', () => { if (session) { session.view = session.status === 'submitted' ? 'summary' : 'question'; rerender(); } });
    async function finishPractice() {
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
    }
    region.querySelector('#exam-submit')?.addEventListener('click', finishPractice);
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
        ? (isEnglish() ? `${longest}/${EXAM_CORRECTION_CANDIDATE_LIMIT} characters` : `${longest}/${EXAM_CORRECTION_CANDIDATE_LIMIT} ký tự`)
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
      toast(isEnglish()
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
          ? (isEnglish()
            ? `A corrected answer may be at most ${validation.limit} characters; this one is ${validation.length}.`
            : `Đáp án hiệu chỉnh tối đa ${validation.limit} ký tự; nội dung vừa nhập có ${validation.length} ký tự.`)
          : (isEnglish() ? 'The corrected answer does not match this question type.' : 'Đáp án hiệu chỉnh không hợp lệ với dạng câu hỏi.'), 'error');
        return;
      }
      const parsed = { candidates: validation.candidates, acceptedAlternatives: validation.acceptedAlternatives, normalization: validation.normalization };
      const result = applyExamKeyCorrection(examResults, { examId: record.id, questionId: question.id, ...parsed, note: region.querySelector('#exam-key-correct-note')?.value || '', replace: true });
      if (!result.ok) {
        toast(isEnglish() ? 'The correction could not be applied to this paper.' : 'Không thể áp dụng hiệu chỉnh cho bản đề này.', 'error');
        return;
      }
      if (!(await persistExamResults(result.history))) return;
      toast(isEnglish() ? 'Saved the learner correction and recalculated the result.' : 'Đã lưu hiệu chỉnh người học và tính lại kết quả.', 'success');
      rerender('#exam-current-question-heading');
    });
  }

  /* ------------------------------------------------------------------ *
   * C5 — the screen that consumes `composeMock` (owner answer 60; EX-01).
   *
   * The composer is a pure function with no screen attached; this is the consumer the register
   * row was waiting for. It builds the pools once from the loaded archive, composes on demand,
   * renders the label and the provenance through `mock-screen.js`, and then hands the composed
   * items to the *existing* practice path — same timer, same scoring, same review — with the
   * composed keys passed in, because a mock's items come from several papers and there is no
   * single transcript to re-derive them from.
   * ------------------------------------------------------------------ */

  async function ensureMockPools() {
    if (mockPools) return mockPools;
    const records = await ensureExamRecords();
    mockRecordsReady = true;
    mockPools = buildMockPools({ records, questionsFor: examQuestionsFor, keysFor: examAnswerKeysFor });
    if (!mockDraft.templateRecordId && records.length) {
      mockDraft.templateRecordId = sortExamArchive(records)[0]?.id || '';
    }
    return mockPools;
  }

  /**
   * Resolve the composed items back to the archive questions and keys they were cut from.
   * The composer records *which* item it selected; the archive still owns the prompt, the
   * options and the key, so the screen looks them up rather than copying them into the mock.
   * Returns null when a recorded source question is no longer in the pool — which would mean
   * the mock and the archive disagree, and practising on a guess is exactly what this app
   * refuses to do.
   */
  function resolveMockItems() {
    return mockComposed ? resolveMockItemsFrom(mockComposed, mockPools || []) : null;
  }

  function composeMockDraft() {
    mockComposeError = null;
    const profile = resolveScreenProfile(mockDraft.profileId);
    // Fail closed: no profile means no paper. Composing under the default would score a
    // learner under rules they were never shown, which is the exact mistake C4 exists to stop.
    if (!profile) {
      mockComposed = null;
      mockComposeError = {
        code: 'MOCK_PROFILE_UNAVAILABLE',
        message: isEnglish()
          ? `No exam profile named "${String(mockDraft.profileId ?? '')}" is installed, so this mock cannot be assembled.`
          : `Không có hồ sơ đề thi nào tên “${String(mockDraft.profileId ?? '')}” trong ứng dụng nên không thể lắp đề theo nó.`
      };
      return;
    }
    const params = { count: mockDraft.count };
    if (mockDraft.mode === 'skill-and-difficulty') {
      params.skills = (profile?.sections || []).filter(Boolean);
    }
    if (mockDraft.mode === 'authentic-structure') {
      params.templateRecordId = mockDraft.templateRecordId;
    }
    try {
      const previousId = mockComposed ? mockIdOf(mockComposed) : '';
      mockComposed = composeMock({ mode: mockDraft.mode, seed: mockDraft.seed, profile, params, pools: mockPools || [] });
      const nextId = mockIdOf(mockComposed);
      // A different draft is a different paper: the old attempt belongs to the old mock and must
      // not be resumed against new items.
      if (previousId && previousId !== nextId) {
        const stale = examPracticeSessions.get(previousId);
        if (stale) { examClocks.stop(stale); examPracticeSessions.delete(previousId); }
      }
    } catch (error) {
      mockComposed = null;
      mockComposeError = { code: error?.code || 'MOCK_COMPOSE_FAILED', message: error?.message || String(error) };
    }
  }

  async function renderExamMock(container) {
    container.innerHTML = '<div class="loading" role="status" aria-live="polite"><p>Đang mở kho để lắp đề…</p></div>';
    try {
      await ensureMockPools();
    } catch (error) {
      mockPoolError = { code: error?.code || 'MOCK_ARCHIVE_UNAVAILABLE', message: error?.message || String(error) };
    }
    if (!container.isConnected || !isView('exam-mock')) return;
    const resolution = resolveMockItems();
    const mockRecord = mockComposed ? mockPracticeRecord(mockComposed, mockPools || []) : null;
    const session = mockRecord ? (examPracticeSessions.get(mockRecord.id) || null) : null;
    const practice = resolution && mockRecord
      ? renderExamPractice(mockRecord, resolution.questions, session, false, resolution.keys, resolution.stimulus)
      : '';
    container.innerHTML = mockScreenMarkup({
      draft: mockDraft,
      composed: mockComposed,
      error: mockComposeError,
      poolError: mockPoolError,
      recordsReady: mockRecordsReady,
      templates: mockPools ? sortExamArchive(examRecords || []) : [],
    }, { isEnglish, escapeHtml }) + practice;
    bindExamMock(container);
    if (resolution && mockRecord) bindExamPractice(container, mockRecord, resolution.questions, false, resolution.keys, resolution.stimulus);
  }

  function bindExamMock(container) {
    container.querySelector('#mock-back')?.addEventListener('click', () => navigate('exams'));
    const compose = container.querySelector('#mock-compose');
    compose?.addEventListener('click', () => {
      const count = Number(container.querySelector('#mock-count')?.value);
      const seed = Number(container.querySelector('#mock-seed')?.value);
      const mode = container.querySelector('#mock-mode')?.value;
      const template = container.querySelector('#mock-template')?.value;
      if (Number.isInteger(count) && count >= 1) mockDraft.count = count;
      if (Number.isInteger(seed) && seed >= 0) mockDraft.seed = seed;
      if (MOCK_MODES.includes(mode)) mockDraft.mode = mode;
      if (typeof template === 'string') mockDraft.templateRecordId = template;
      composeMockDraft();
      redraw();
    });
    container.querySelector('#mock-mode')?.addEventListener('change', event => {
      mockDraft.mode = event.target.value;
      redraw();
    });
    // C4's screen consumer: the profile is chosen here, resolved by `resolveScreenProfile`
    // inside `composeMockDraft`, and the failure — if the id names nothing installed — is
    // rendered by the same error slot every other composition refusal uses.
    container.querySelector('#mock-profile')?.addEventListener('change', event => {
      if (typeof event.target.value !== 'string') return;
      mockDraft.profileId = event.target.value;
      composeMockDraft();
      redraw();
    });
  }

  function examHistoryMarkup() {
    const L = (vi, en) => isEnglish() ? en : vi;
    const rows = [...examResults.attempts].reverse().map(attempt => {
      const paper = examResults.papers[attempt.paperKey];
      const s = attempt.summary;
      return `<div class="history-row exam-history-row"><span><b>${escapeHtml(paper?.metadata?.province || attempt.examId)} · ${escapeHtml(paper?.metadata?.year ?? '')}</b><small>${new Date(attempt.submittedAt).toLocaleString(isEnglish() ? 'en-GB' : 'vi-VN')} · ${s.earnedPoints ?? s.correct}/${s.denominator ?? s.total} ${L('điểm trên phần chấm được', 'pts over scorable items')} (${s.percentage === null ? '—' : s.percentage + '%'}${s.scale10 != null ? ` · ${s.scale10}/10` : ''}) · ${L('Đã làm', 'Answered')} ${s.answered}/${s.total} ${s.provisional ? `· ${L('tạm tính', 'provisional')}` : ''}</small></span><span class="setting-actions"><button class="btn small" data-exam-history-open="${escapeHtml(attempt.id)}">${L('Xem', 'Inspect')}</button><button class="btn small danger" data-exam-history-delete="${escapeHtml(attempt.id)}">${L('Xóa', 'Delete')}</button></span></div>`;
    }).join('');
    return `<section class="panel" data-settings-section="history" data-settings-terms="lịch sử luyện đề bài thi hiệu chỉnh kết quả lịch sử đề thi" aria-labelledby="exam-history-title"><div class="panel-heading" id="exam-history-title">${L('Lịch sử luyện đề', 'Exam history')}</div><div class="panel-body"><p class="settings-copy">${L('Chỉ lưu trên thiết bị này; không gửi qua telemetry. Nhập/xuất tách biệt với bản sao flashcard v1.', 'Stored only on this device; never sent through telemetry. Import/export is separate from the v1 flashcard backup.')}</p><div class="setting-actions"><button class="btn" id="exam-history-export">${L('Xuất lịch sử đề', 'Export exam history')}</button><button type="button" class="btn" id="exam-history-import-button">${L('Nhập lịch sử đề', 'Import exam history')}</button><input id="exam-history-import" type="file" accept="application/json,.json" hidden><button class="btn danger" id="exam-history-clear" ${examResults.attempts.length ? '' : 'disabled'}>${L('Xóa tất cả', 'Clear all')}</button></div><div id="exam-history-list">${rows || `<div class="empty">${L('Chưa có kết quả luyện đề.', 'No exam results yet.')}</div>`}</div><p id="exam-history-status" role="status" aria-live="polite"></p></div></section>`;
  }
  function bindExamHistory(container) {
    container.querySelector('#exam-history-export')?.addEventListener('click', () => downloadExamJson('chuyen-anh-exam-history.json', exportExamResultHistory(examResults)));
    container.querySelector('#exam-history-import-button')?.addEventListener('click', () => container.querySelector('#exam-history-import').click());
    container.querySelector('#exam-history-import')?.addEventListener('change', async event => {
      const file = event.target.files?.[0]; if (!file) return;
      const result = await importExamResultHistory(await file.text(), storage);
      if (!result.ok) { toast(`Không thể nhập lịch sử đề: ${result.reason}`, 'error'); event.target.value = ''; return; }
      examResults = result.history; toast('Đã nhập lịch sử luyện đề hợp lệ.', 'success'); redraw();
    });
    container.querySelector('#exam-history-clear')?.addEventListener('click', async () => {
      if (!confirm(isEnglish() ? 'Delete all exam history and corrections on this device?' : 'Xóa toàn bộ lịch sử luyện đề và hiệu chỉnh trên thiết bị này?')) return;
      // Clear deletes exactly what this tab can see and tombstones those ids, so a
      // tab that still holds them cannot resurrect them while an attempt created
      // after this point survives.
      if (await persistExamResults(clearExamResultHistory(examResults))) redraw();
    });
    container.querySelectorAll('[data-exam-history-delete]').forEach(button => button.addEventListener('click', async () => {
      if (await persistExamResults(deleteExamResult(examResults, button.dataset.examHistoryDelete))) redraw();
    }));
    container.querySelectorAll('[data-exam-history-open]').forEach(button => button.addEventListener('click', async () => {
      const attempt = examResults.attempts.find(a => a.id === button.dataset.examHistoryOpen); const paper = examResults.papers[attempt?.paperKey];
      if (!attempt || !paper) return;
      try { await ensureExamCatalogue(); } catch { toast('Không thể mở kho đề để xem lịch sử.', 'error'); return; }
      if (!findExam(attempt.examId)) { toast('Bản đề của kết quả này không còn trong kho.', 'error'); return; }
      examPracticeSessions.set(attempt.examId, { id: attempt.examId, examId: attempt.examId, questions: paper.questions, responses: attempt.responses, status: 'submitted', view: 'summary', currentIndex: 0, submittedAt: attempt.submittedAt, startedAt: attempt.startedAt, attemptId: attempt.id, resultSaved: true });
      openExamDetail(attempt.examId);
    }));
  }

  return {
    ensureArchive: ensureExamCatalogue,
    ensureRecords: ensureExamRecords,
    findExam,
    // Cross-tab sync and restore: re-read both stores so the controller never shows
    // a stale attempt list next to fresh results.
    reloadResults() {
      examAttempts = loadExamHistory(storage);
      examResults = loadExamResultHistory(storage);
    },
    // Read-only views of the state this controller owns (tests and diagnostics).
    attempts: () => examAttempts,
    results: () => examResults,
    renderList: renderExams,
    renderDetail: renderExamDetail,
    renderMock: renderExamMock,
    // Read-only views of the C5 state (tests and diagnostics).
    mockDraft: () => ({ ...mockDraft }),
    // C4: read-only access to the resolved profile plus the setter the screen binds to. The
    // setter stores the id verbatim; resolution and the refusal stay in `composeMockDraft`, so
    // there is exactly one place that can decide a profile does not exist.
    mockProfile: () => resolveScreenProfile(mockDraft.profileId),
    selectMockProfile: id => {
      if (typeof id !== 'string') return false;
      mockDraft.profileId = id;
      composeMockDraft();
      return true;
    },
    resolveScreenProfile,
    examProfileIds: () => EXAM_PROFILE_IDS,
    mockComposed: () => mockComposed,
    mockPools: () => mockPools,
    mockComposeError: () => mockComposeError,
    composeMockDraft,
    ensureMockPools,
    resolveMockItems,
    historyMarkup: examHistoryMarkup,
    bindHistory: bindExamHistory,
  };
}
