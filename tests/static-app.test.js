import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
// The release identity is read from the source that declares it, not typed here.
// Imported as a CommonJS helper (default interop) because the module already binds
// the name `createRequire` further down.
import releaseVersion from './helpers/release_version.cjs';
const { declaredVersion } = releaseVersion;

const root = new URL('../', import.meta.url);
const html = await readFile(new URL('index.html', root), 'utf8');
const vocabularyScript = html.match(/<script id="vocabulary-data" type="application\/json">([\s\S]*?)<\/script>/i);
const examScript = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/i);
const phraseScript = html.match(/<script id="phrase-data" type="application\/json">([\s\S]*?)<\/script>/i);
const styleBlock = html.match(/<style>([\s\S]*?)<\/style>/i);
const appScript = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/i);
assert.ok(vocabularyScript, 'index.html must contain its vocabulary JSON');
assert.ok(examScript, 'index.html must contain the offline exam archive JSON');
assert.ok(phraseScript, 'index.html must contain its phrase bank JSON');
assert.ok(appScript, 'index.html must contain its application module');
const embeddedRaw = vocabularyScript[1].trim();
const embeddedVocabulary = JSON.parse(embeddedRaw);
const embeddedExamRaw = examScript[1].trim();
const embeddedPhraseRaw = phraseScript[1].trim();
const embeddedPhrases = JSON.parse(embeddedPhraseRaw);
const app = await import(`data:text/javascript;base64,${Buffer.from(appScript[1], 'utf8').toString('base64')}`)

// #exam-data is the interned envelope since F-05, so this file decodes it through the shipped loader
// instead of re-implementing the format: the records below then come from the same expansion a browser
// runs, which is the behaviour a static-app assertion is supposed to be about.
const embeddedExamRecords = app.expandExamPayload(JSON.parse(embeddedExamRaw));;

const {
  STATES,
  MODES,
  STATE_LABELS,
  stateLabel,
  sessionModeLabel,
  recommendedSession,
  formatDuration,
  iconMarkup,
  generateQuestion,
  createInitialProgress,
  updateProgress,
  calculateStats,
  isDue,
  selectSession,
  needsFirstLook,
  canGradeBySelection,
  hasSubmissionAnswer,
  createSearchIndex,
  searchVocabulary,
  updateSearchFavorite,
  validateImportPayload,
  exportProgressBundle,
  saveProgress,
  loadPrefs,
  savePrefs,
  saveFavorites,
  saveHistory,
  saveStreak,
  loadLanguage,
  saveLanguage,
  translateUiText,
  countNumber,
  formatCount,
  loadHistory,
  ensureProgress,
  loadProgress,
  loadVocabulary,
  familyHeadMap,
  foldFamilyIds,
  foldFamilyProgress,
  vocabularyMetadataHtml,
  normalize,
  loadExamArchive,
  filterExamArchive,
  renderExamMarkdown,
  parseExamQuestions,
  createExamPracticeSession,
  recordExamPracticeResponse,
  summarizeExamPractice,
  submitExamPractice,
  buildExamResultJson,
  gradeExamQuestion,
  getQuestionVerification,
  examResultFilename,
  selectSprintSession,
  sprintEligibleCount,
  sprintRetrievalDemand,
  consolidationDemand,
  needsConsolidationTurn,
  queueConsolidation,
  sprintTurnBudget,
  RETRIEVAL_LADDER,
  SPRINT_CONSOLIDATION_GAP,
  shouldHandOffImmediately,
  APP_VERSION,
  LICENSE_TEXT,
  isArchivedEntry,
  shouldPrewarmSearchIndex,
  DEFAULT_PREFS,
  loadExamHistory,
  saveExamHistory,
  createExamAttempt,
  updateExamAttempt,
  examClockState,
  PHRASE_TYPES,
  PHRASE_STORAGE_KEY,
  loadPhrases,
  phraseKey,
  searchPhrases,
  sanitizePhraseProgress,
  loadPhraseProgress,
  savePhraseProgress,
  phraseState,
  phraseStats,
  selectPhraseSession,
  phraseExerciseFor,
  buildPhraseQuestion,
  gradePhraseAnswer,
  recordPhraseAttempt,
  validatePhraseEntry,
  highlightMatch,
  formatNextReview,
  isTypableHeadword,
  exerciseAvailability,
  EXERCISE_TYPES,
  acceptsShortcutKey,
  pluralCount,
  TELEMETRY_CONTRACT,
  TELEMETRY_MAX_EVENTS,
  TELEMETRY_CONTACT_URL,
  TELEMETRY_CONSENT_KEY,
  TELEMETRY_LOG_KEY,
  sanitizeTelemetryConsent,
  telemetryConsentDecision,
  scrubTelemetryText,
  sanitizeTelemetryEvent,
  appendTelemetryEvent,
  loadTelemetryConsent,
  saveTelemetryConsent,
  loadTelemetryLog,
  saveTelemetryLog,
  clearTelemetryLog,
  buildTelemetryReport,
  telemetryReportFilename,
  canSendTelemetry,
  TELEMETRY_ENDPOINT,
  TELEMETRY_MAX_SEND_EVENTS,
  TELEMETRY_RETENTION_DAYS,
  buildTelemetryRequest,
  sendTelemetryReport,
  telemetrySendMessage,
  PRESENTATION_STORAGE_KEY,
  MEANING_MODES,
  INTERFACE_MODES,
  DEFAULT_PRESENTATION,
  sanitizePresentation,
  loadPresentation,
  savePresentation,
  meaningConcealed,
  meaningPreviewEnabled,
  previewStageVisible,
  turnNeedsFirstLook,
  ANSWER_MASK,
  maskAnswerInPrompt,
  glossPromptUsable,
  glossEqualsWord,
  glossSegmentEqualsWord,
  usableClozeExample,
  handOffForDisplay
} = app;

const vocab = [
  { id: '1', word: 'Adversity', pos: 'n', meaning: 'nghịch cảnh', examples: [], tags: [] },
  { id: '2', word: 'Meticulous', pos: 'adj', meaning: 'tỉ mỉ, kỹ lưỡng', examples: [], tags: ['work'] },
  { id: '3', word: 'Menial task', pos: 'phrase', meaning: 'công việc tay chân', examples: [{ en: 'A menial task.', vi: 'Việc tay chân.' }], tags: ['work'], synonyms: ['laborious work'] }
];

function store() {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
}

// Every write throws, the way a full or blocked localStorage behaves at runtime.
function failingStore() {
  return {
    getItem() { throw new Error('blocked'); },
    setItem() { throw new Error('quota exceeded'); }
  };
}

test('the app stays self-contained; only the explicit PWA manifest is linked', async () => {
  assert.equal(embeddedVocabulary.length, 8852);
  assert.equal(embeddedVocabulary.slice(0, 913).length, 913, 'the legacy block keeps IDs 1-913');
  assert.match(html, /<style>[\s\S]*?<\/style>/i);
  // Exactly one link: the web-app manifest. Service worker, icon and page are
  // separate deploy assets, but nothing may inject further external documents
  // into the runtime (the offline guarantee and CSP surface stay unchanged).
  assert.equal((html.match(/<link\b/gi) || []).length, 1,
    'the manifest is the sole external link allowed by the single-file runtime contract');
  assert.match(html, /<link rel="manifest" href="\.\/manifest\.webmanifest">/);
  assert.doesNotMatch(html, /<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(appScript[1], /^\s*import\s/m);
  assert.doesNotMatch(appScript[1], /\bfetch\s*\(/);
});

test('the embedded exam archive preserves all 106 selected transcription bodies and provenance', async () => {
  const plan = JSON.parse(await readFile(new URL('scripts/exams/selection.json', root), 'utf8'));
  const records = loadExamArchive(embeddedExamRaw);
  assert.equal(records.length, 106);
  assert.deepEqual(records.map(record => record.id), plan.map(record => record.key));
  assert.equal(records.filter(record => /HTML|OCR|cần-soát/i.test(record.quality)).length, 22);
  assert.equal(records.filter(record => record.answers.startsWith('Chưa')).length, 32);
  assert.equal(records.filter(record => record.answers.startsWith('Có')).length, 74);
  assert.doesNotMatch(embeddedExamRaw, /<\/script/i, 'source text cannot terminate its JSON script block');

  for (let index = 0; index < records.length; index += 1) {
    const record = records[index];
    const source = await readFile(new URL(`De-chuyen-Anh-vao-10/${record.id}.md`, root), 'utf8');
    const body = source.replace(/^---\n[\s\S]*?\n---\n/, '');
    assert.equal(record.markdown, body, `${record.id} transcription body must be embedded without edits`);
    assert.equal(record.contentSha256, createHash('sha256').update(body, 'utf8').digest('hex'));
    assert.equal(record.source, plan[index].source);
    assert.equal(record.province, plan[index].province);
    assert.equal(record.year, plan[index].year);
  }

  const incompleteTranscripts = ['2026/an-giang/so', '2026/bac-ninh/so', '2026/hue/chuyen-khoa-hoc-hue'];
  for (const id of incompleteTranscripts) {
    const record = records.find(item => item.id === id);
    assert.match(record.note, /transcript.*không đầy đủ/i, `${id} explicitly warns that its stored transcript is incomplete`);
    assert.match(record.markdown.trimEnd(), /(?:…|\.\.\.)$/, `${id} retains the source's visible ellipsis instead of silently filling it in`);
  }
  assert.match(records.find(item => item.id === '2023/dak-lak/so').note, /không coi transcript là bản đầy đủ/i);
});

test('interface language is stored independently and is not added to prefs or the v1 backup', () => {
  const storage = store();
  assert.equal(loadLanguage(storage), 'vi', 'Vietnamese is the default');
  assert.equal(saveLanguage('en', storage), true);
  assert.equal(storage.getItem('chuyen-anh.language.v1'), 'en');
  assert.equal(loadLanguage(storage), 'en');
  // The default profile shape, listed literally: a switch added to DEFAULT_PREFS must
  // be a deliberate act here too, because the settings page, PRIVACY.md and the import
  // validator all have to know about it before it may exist.
  assert.deepEqual(loadPrefs(storage), {
    sessionSize: 20, keyboardShortcuts: true, darkMode: false, lookupCefrNarrow: false, channel: 'stable',
    panelSignals: false, panelActivity: true, panelWeakSpotlight: true,
    panelXp: true, panelLevels: true, panelBadges: true, panelStreaks: true, celebrations: true,
    speech: false, speechAccent: 'en-GB'
  });
  assert.deepEqual(loadPrefs(storage), { ...DEFAULT_PREFS }, 'an empty store reads as the declared defaults');
  assert.equal(Object.hasOwn(loadPrefs(storage), 'language'), false,
    'the interface language is a separate store, never a preference');
  assert.equal(saveLanguage('fr', storage), false, 'unsupported locales are rejected');
  assert.equal(loadLanguage(storage), 'en', 'an invalid choice must not overwrite the saved locale');
  assert.equal(loadLanguage({ getItem() { throw new Error('blocked'); } }), 'vi');
  assert.equal(saveLanguage('vi', { setItem() { throw new Error('blocked'); } }), false);

  const bundle = exportProgressBundle({
    progress: {}, prefs: loadPrefs(storage), favorites: new Set(), history: [],
    streak: { current: 0, longest: 0, lastDate: null }
  });
  assert.equal(bundle.version, 1);
  assert.equal(Object.hasOwn(bundle, 'language'), false);
});

test('English interface labels are localized while unknown source text and Vietnamese mode remain unchanged', () => {
  assert.equal(translateUiText('Kho đề Chuyên Anh', 'en'), 'Specialized English exam archive');
  assert.equal(translateUiText('106 bản chép · trang 1/5', 'en'), '106 transcriptions · page 1 of 5');
  assert.equal(translateUiText('913 từ.', 'en'), '913 words.');
  assert.equal(translateUiText('Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · 913 từ.', 'en'), 'Search English, Vietnamese, part of speech, tags, or examples · 913 words.');
  assert.equal(translateUiText('13/10/2026 · 4 thẻ', 'en'), '13/10/2026 · 4 cards');
  assert.equal(translateUiText('4 từ · 3 lượt · Ôn đến hạn', 'en'), '4 words · 3 turns · Due review');
  assert.equal(translateUiText('TỪ / PHIÊN', 'en'), 'WORDS / SESSION');
  assert.equal(translateUiText('Khó 0%', 'en'), 'Difficulty 0%');
  assert.equal(translateUiText('lượt còn lại', 'en'), 'turns left');
  assert.equal(translateUiText('Tiến độ của từ 17 không hợp lệ.', 'en'), 'Progress for word 17 is invalid.');
  assert.equal(translateUiText('Tệp sao lưu phải là một đối tượng JSON.', 'en'), 'The backup file must contain a JSON object.');
  // Round-10 (N-8): every user-reachable backup/import error message must have an
  // EN entry — the import toast prints error.message raw for EN users otherwise.
  assert.equal(translateUiText('Tiến độ cụm từ không hợp lệ.', 'en'), 'Invalid phrase progress.');
  assert.equal(translateUiText('Huy hiệu đã đạt không hợp lệ.', 'en'), 'Invalid achieved-badge data.');
  assert.equal(translateUiText('Dữ liệu cụm từ phải là một mảng.', 'en'), 'The phrase data must be an array.');
  assert.equal(translateUiText('Cần phiên luyện đề đã nộp và bản đề để tạo kết quả.', 'en'), 'A submitted exam attempt and its paper are required to build the result.');
  // Round-10 (N-10): the whole-app throw sweep found two single-quoted
  // import-validation literals still missing EN entries.
  assert.equal(translateUiText('Cài đặt phiên học không hợp lệ.', 'en'), 'Invalid study-session settings.');
  assert.equal(translateUiText('Danh sách từ khó không hợp lệ.', 'en'), 'Invalid hard-word list.');
  assert.equal(translateUiText('Import thất bại: Tiến độ cụm từ không hợp lệ.', 'en'), 'Import failed: Invalid phrase progress.');
  assert.equal(translateUiText('Tất cả năm', 'en'), 'All years');
  assert.equal(translateUiText('  Tất cả năm  ', 'en'), '  All years  ');
  assert.equal(translateUiText('Kho đề Chuyên Anh', 'vi'), 'Kho đề Chuyên Anh');
  assert.equal(translateUiText('What are Parkour athletes expected to do?', 'en'), 'What are Parkour athletes expected to do?');
});

test('every sentence in the privacy panel translates in the English interface', () => {
  // The panel is the one Settings section whose copy mentions constants (the
  // log cap, the send cap, the retention window). Browser CI walks the rendered
  // Settings screen for leftover Vietnamese, and rc5 shipped two sentences that
  // matched no pattern: the consent paragraph had drifted from its regex and
  // the clause after the issue-tracker link had no entry at all. This test
  // renders the same sentences from the markup so the two cannot drift again.
  // Flow 11 gave every settings section `data-settings-section` / `data-settings-terms`, so the
  // panel's opening tag is no longer `<section class="panel" aria-labelledby=…>` verbatim. The
  // anchor is now a pattern over the same two facts the assertion has always relied on: a panel
  // whose accessible name is `privacy-title`, followed by the about panel.
  const startMatch = html.match(/<section class="panel"[^>]*aria-labelledby="privacy-title">/);
  const start = startMatch ? startMatch.index : -1;
  const end = html.indexOf('<section class="panel about-panel"', start);
  assert.ok(start > 0 && end > start, 'the privacy section is still part of Settings');
  const section = html.slice(start, end);
  const values = { TELEMETRY_MAX_EVENTS, TELEMETRY_MAX_SEND_EVENTS, TELEMETRY_RETENTION_DAYS };
  const vietnamese = /[àáảãạăâđêôơưèéẻẽẹìíỉĩịòóỏõọùúủũụỳýỷỹỵ]/i;
  const sentences = [...section.matchAll(/<p class="settings-copy"[^>]*>([^<]+)<\/p>/g)].map(match => match[1]);
  assert.ok(sentences.length >= 4, 'the panel still explains consent, stored fields, retention and contact');
  let checked = 0;
  for (const template of sentences) {
    const rendered = template.replace(/\$\{([A-Z_]+)\}/g, (whole, name) => name in values ? String(values[name]) : whole).trim();
    if (!rendered || rendered.includes('${')) continue; // runtime-formatted state line
    const translated = translateUiText(rendered, 'en').trim();
    assert.equal(vietnamese.test(translated), false, `the English panel still prints Vietnamese: ${rendered.slice(0, 70)}`);
    assert.notEqual(translateUiText(rendered, 'vi').trim(), translated, 'the Vietnamese interface keeps its own copy');
    checked += 1;
  }
  assert.ok(checked >= 3, 'at least three static sentences are translated end to end');
  assert.equal(
    translateUiText('nếu bạn muốn báo lỗi kèm ngữ cảnh do chính bạn viết.', 'en').trim(),
    'if you would rather report a fault with context you write yourself.'
  );
});

test('embedded vocabulary loads without fetch and passes runtime validation', async () => {
  const loaded = await loadVocabulary(embeddedRaw);
  assert.equal(loaded.data.length, 8852);
  assert.equal(loaded.data[0].word, 'Adversity');
  assert.equal(loaded.data[912].word, 'Virtually');
  assert.match(loaded.version, /^[0-9a-f]+-[0-9a-f]{8}$/);
  await assert.rejects(() => loadVocabulary('not json'), /JSON không hợp lệ/);

  const previousDocument = globalThis.document;
  globalThis.document = {
    getElementById(id) {
      assert.equal(id, 'vocabulary-data');
      return { textContent: embeddedRaw };
    }
  };
  try {
    const fromPage = await loadVocabulary();
    assert.equal(fromPage.data.length, 8852);
  } finally {
    if (previousDocument === undefined) delete globalThis.document;
    else globalThis.document = previousDocument;
  }
});

test('same-root forms are folded into their headword, never counted as words', async () => {
  const loaded = await loadVocabulary(embeddedRaw);
  const familyHeadOf = familyHeadMap(loaded.data);
  const headwords = loaded.data.filter(entry => !entry.familyHead);

  // The dataset keeps every audited row, but only one row per root is a word.
  assert.equal(loaded.data.length, 8852);
  assert.equal(headwords.length, 8112);
  assert.equal(familyHeadOf.size, 740);
  assert.equal(headwords.length + familyHeadOf.size, loaded.data.length);

  // A merged row names a real headword and that headword's note lists the form.
  const byId = new Map(loaded.data.map(entry => [entry.id, entry]));
  for (const [memberId, headId] of familyHeadOf) {
    const head = byId.get(headId);
    assert.ok(head, `headword ${headId} missing for merged row ${memberId}`);
    assert.equal(head.familyHead, undefined, `${headId} is itself merged`);
    assert.match(head.wordFamily, /Cùng gốc: /, `${headId} does not list its family`);
    assert.ok(head.wordFamily.toLowerCase().includes(byId.get(memberId).word.toLowerCase()),
      `${headId} does not name ${byId.get(memberId).word}`);
  }

  // Studying a merged form keeps the evidence under the headword rather than
  // losing it when the merged row stops being a schedulable word.
  const [memberId, headId] = [...familyHeadOf].find(([, head]) => !familyHeadOf.has(head));
  const progress = {
    [headId]: { id: headId, correctCount: 2, wrongCount: 1, streak: 2, interval: 3, lastReviewed: Date.now(), nextReview: Date.now() + 86400000 },
    [memberId]: { id: memberId, correctCount: 1, wrongCount: 0, streak: 1, interval: 7, lastReviewed: Date.now() - 1000, nextReview: Date.now() + 7 * 86400000 }
  };
  const folded = foldFamilyProgress(progress, familyHeadOf);
  assert.equal(Object.hasOwn(folded, memberId), false, 'a merged form must not keep its own schedule');
  assert.equal(folded[headId].correctCount, 3);
  assert.equal(folded[headId].wrongCount, 1);
  assert.equal(folded[headId].streak, 2);
  assert.equal(folded[headId].interval, 7);
  assert.equal(folded[headId].nextReview, progress[headId].nextReview, 'the earlier review date wins');
  assert.equal(folded[headId].id, headId);

  // Progress for a merged form and no headword progress still lands on the head.
  const onlyMember = foldFamilyProgress({ [memberId]: progress[memberId] }, familyHeadOf);
  assert.deepEqual(Object.keys(onlyMember), [headId]);
  assert.equal(onlyMember[headId].correctCount, 1);

  // Favorites/flags follow the same rule and never duplicate the headword.
  const ids = foldFamilyIds([headId, memberId], familyHeadOf);
  assert.deepEqual([...ids], [headId]);
  const otherHead = loaded.data.find(entry => !entry.familyHead && !familyHeadOf.has(entry.id) && entry.id !== headId).id;
  assert.deepEqual([...foldFamilyIds([otherHead], familyHeadOf)], [otherHead]);

  // Search still reaches a merged form — through its headword's family note.
  const index = createSearchIndex(headwords);
  const adversity = searchVocabulary(index, 'adversity');
  assert.ok(adversity.length >= 1, 'searching a merged form must not dead-end');
  assert.equal(adversity[0].word, 'Adverse');
  assert.equal(adversity[0].entry.id, '298');
  for (const item of adversity) assert.equal(item.entry.familyHead, undefined);
});

// The About panel is the only place the app states what it is, what version it
// is and under which licence it ships. Each of those is read from a real source
// (LICENSE, APP_VERSION) instead of being retyped in the markup, and this test
// fails if the embedded licence ever drifts from the file.
test('the About panel states the real name, version, licence and purpose', async () => {
  const licenceFile = await readFile(new URL('../LICENSE', import.meta.url), 'utf8');
  assert.equal(LICENSE_TEXT.trim(), licenceFile.trim(), 'the embedded licence must equal LICENSE');
  assert.match(LICENSE_TEXT, /^MIT License/);
  assert.match(LICENSE_TEXT, /Copyright \(c\) 2026 coderunknow/);
  assert.match(appScript[1], /class="panel about-panel"/, 'About lives in its own panel');
  assert.match(appScript[1], /about-version">\$\{escapeHtml\(APP_VERSION\)\}/);
  assert.match(appScript[1], /LICENSE_NAME/);
  assert.match(appScript[1], /LICENSE_COPYRIGHT/);
  // The product name is the product name in both interfaces: the About heading
  // carries `.about-name`, which the English localiser leaves alone.
  assert.match(appScript[1], /<h2 class="about-name">Chuyên Anh<\/h2>/);
  assert.match(appScript[1], /\.code, \.about-name'/);
  assert.match(appScript[1], /about-tagline/);
  // Purpose is one short paragraph, not documentation: the panel keeps a tagline,
  // one description and the licence-details toggle.
  assert.match(appScript[1], /about-description/);
  assert.match(appScript[1], /<details class="about-license">/);
  // Per-word "Info" is v1.1.0 scope: this panel must not render per-word metadata.
  assert.ok(!/about-(entry|word)-info/.test(appScript[1]), 'per-word Info must stay out of this release');
});

// The search-index prewarm is a latency trade with a memory cost, so it is gated
// by a pure predicate that can be tested without a browser. The default (unknown
// device memory, a visible tab, no save-data signal) warms; the three cases where
// that trade is wrong do not.
test('the search index is only warmed where warming is free', () => {
  assert.equal(shouldPrewarmSearchIndex({}), true, 'the default case warms');
  assert.equal(shouldPrewarmSearchIndex({ visibility: 'visible', deviceMemory: 8 }), true);
  assert.equal(shouldPrewarmSearchIndex({ visibility: 'hidden' }), false, 'a hidden tab has nobody waiting');
  assert.equal(shouldPrewarmSearchIndex({ saveData: true }), false, 'save-data connections are respected');
  assert.equal(shouldPrewarmSearchIndex({ deviceMemory: 2 }), false, 'a 2 GB device keeps the cold path');
  assert.equal(shouldPrewarmSearchIndex({ deviceMemory: 0.5 }), false);
  assert.equal(shouldPrewarmSearchIndex({ deviceMemory: undefined }), true, 'unknown memory is not "low"');
  assert.equal(shouldPrewarmSearchIndex({ deviceMemory: '4' }), true, 'the reported value is a string in some builds');
  assert.equal(shouldPrewarmSearchIndex({ deviceMemory: 'bogus' }), true);
  // The app wires the real signals into it instead of hard-coding a decision.
  assert.match(appScript[1], /shouldPrewarmSearchIndex\(\{\s*visibility: document\.visibilityState/);
  assert.match(appScript[1], /navigator\.connection\?\.saveData/);
});

test('the learner-facing word count is the focus deck, not every stored row', async () => {
  const loaded = await loadVocabulary(embeddedRaw);
  const active = loaded.data.filter(entry => !entry.familyHead);
  assert.equal(active.length, 8112);
  const archived = active.filter(entry => isArchivedEntry(entry));
  assert.equal(archived.length, 1271);
  assert.equal(active.length - archived.length, 6841);
  // Every archived headword names a reviewed category, and no legacy row (the
  // maintainer's own list, IDs 1-913) is ever archived.
  for (const entry of archived) {
    const category = entry.tags.find(tag => tag.startsWith('curation-category:'));
    assert.ok(category, `${entry.word} carries an archived tag without a category`);
    assert.ok(Number(entry.id) > 913, `${entry.word} is a legacy row`);
  }
  // The table and the JSON keep the merged rows for audit; the UI count is the
  // focus deck, and the data panel states both counts and the family rule.
  assert.match(appScript[1], /formatCount\(deck\.length\)/);
  assert.match(appScript[1], /formatCount\(archivedIds\.size\)/);
  assert.match(appScript[1], /formatCount\(familyHeadOf\.size\)/);
  assert.match(appScript[1], /Quy tắc gốc từ/);

  // Counts are grouped for the reader's locale (vi-VN dot, en-US comma) and
  // every headword label interpolates the live total instead of a literal.
  assert.equal(countNumber('5.345'), 5345);
  assert.equal(countNumber('5,345'), 5345);
  assert.equal(formatCount(5112), '5.112');
  assert.equal(formatCount(5112, 'en'), '5,112');
  assert.equal(formatCount(0), '0');
  assert.equal(translateUiText('3.841 từ trọng tâm', 'en'), '3,841 focus words');
  assert.equal(translateUiText('3841 từ trọng tâm', 'en'), '3,841 focus words');
  assert.equal(translateUiText('1 từ trọng tâm', 'en'), '1 focus word');
  assert.equal(translateUiText('1.271 từ lưu trữ', 'en'), '1,271 archived words');
  assert.equal(translateUiText('Flashcard · 3.841 từ trọng tâm · kho đề offline', 'en'),
    'Flashcards · 3,841 focus words · offline exam archive');
  assert.equal(translateUiText('740 dạng cùng gốc', 'en'), '740 same-root forms');
  assert.equal(translateUiText('Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · 3.841 từ trọng tâm · 1.271 từ lưu trữ.', 'en'),
    'Search English, Vietnamese, part of speech, tags, or examples · 3,841 focus words · 1,271 archived words.');
  // Merged forms are explained as notes in both languages, not as words.
  assert.equal(translateUiText('Quy tắc gốc từ:', 'en'), 'Root rule:');
  assert.equal(translateUiText('mỗi gốc từ chỉ tính là một từ vựng. Các dạng cùng gốc (ví dụ số nhiều, thì, phái sinh) không phải mục riêng; chúng được ghi ở dòng “Họ từ” của từ gốc.', 'en'),
    'each word root counts as one vocabulary item. Same-root forms (for example plurals, tenses and derivations) are not separate entries; they are recorded in the “Word family” line of the headword.');
  // The phrase bank keeps its own count and is not folded into the word count.
  assert.equal(translateUiText('1094 cụm từ', 'en'), '1094 phrases');
  assert.equal(translateUiText('3.841 từ trọng tâm', 'vi'), '3.841 từ trọng tâm');
});

test('exam archive filters by year, location, format and unit', () => {
  const records = loadExamArchive(embeddedExamRaw);
  const papers2026 = filterExamArchive(records, { year: 2026 });
  assert.equal(papers2026.length, records.filter(record => record.year === 2026).length);
  assert.equal(filterExamArchive(records, { year: 2026, province: 'Vĩnh Long' }).length, 1);
  assert.equal(filterExamArchive(records, { query: 'vinh long' })[0].id, '2026/vinh-long/so');
  assert.equal(filterExamArchive(records, { format: 'needs-review' }).length, 22);
  assert.ok(filterExamArchive(records, { format: 'pdf' }).every(record => record.assets.some(asset => asset.type === 'pdf')));
  assert.ok(filterExamArchive(records, { unit: 'school' }).every(record => record.unit !== 'so'));
  assert.ok(filterExamArchive(records, { unit: 'department' }).every(record => record.unit === 'so'));
});

test('unreviewed corpus uses conservative transcript-only parsing and unlocks OCR records with explicit low-confidence warnings', () => {
  const records = loadExamArchive(embeddedExamRaw);
  assert.equal(embeddedExamRecords.length, 106);
  assert.equal(embeddedExamRecords.filter(record => record.review?.status === 'reviewed').length, 0);
  assert.equal(records.filter(record => /HTML|OCR|cần-soát/i.test(record.quality)).length, 22);
  assert.match(appScript[1], /exam-ocr-warning/);
  assert.match(appScript[1], /unverified.{0,20}may be incomplete/i);
  assert.match(appScript[1], /có đồng hồ dẫn xuất \(không phải thời lượng chính thức\), kiểm tra đúng\/sai, điểm số hoặc xếp hạng/);
  const examUiStart = appScript[1].indexOf('async function renderExams(container)');
  // Bound the exam controller by the end of its returned surface, not by one line of it: the
  // controller's internals were split into two archive tiers and the exact line moved with it.
  const examUiEnd = appScript[1].indexOf('    renderDetail: renderExamDetail,', examUiStart);
  assert.ok(examUiStart >= 0 && examUiEnd > examUiStart, 'the exam reader must be locatable');
  // DEF-02 closed: this pin used to require that the exam view carry NO clock, because the clock model
  // existed while the shipped practice view ran untimed. Ungraded is still true — the app score is
  // provisional — but timed is now the feature, so the requirement is inverted: a live region may
  // announce clock EVENTS, never the ticking seconds, and the view still must not claim an official
  // duration or a session timer it does not have.
  const examUiSource = appScript[1].slice(examUiStart, examUiEnd);
  assert.match(examUiSource, /role="timer" aria-live="off"/, 'exam practice now runs a real clock');
  assert.match(examUiSource, /id="exam-clock-status"[^>]*aria-live="polite"/, 'events are announced, seconds are not');
  assert.doesNotMatch(examUiSource, /role="timer" aria-live="(polite|assertive)"/,
    'a once-per-second live region would be a WCAG 4.1.3 violation');
  assert.doesNotMatch(examUiSource, /id="exam-start"|id="exam-duration"|class="exam-outline"/);
  assert.match(appScript[1], /examPracticeSessions = new Map\(\)/);
  assert.doesNotMatch(appScript[1], /examPracticeSessions[^;]*localStorage|localStorage[^;]*examPracticeSessions/);
});

test('transcript parser groups only present choices, marks items unverified, and stops before answer-key sections', () => {
  const source = [
    '# source title',
    '## Exam paper',
    'Choose the best option.',
    '**1.** Which drink do you prefer?',
    '| **A.** Tea | **B.** Coffee |',
    '| --- | --- |',
    '| **C.** Water | **D.** Juice |',
    '**2.** She moved to _______.',
    '10.00 a.m.: check in at the station.',
    '## Answer key',
    '**1.** B. This must never become a practice choice.',
    '**3.** A fabricated-after-cutoff prompt?'
  ].join('\n');
  const questions = parseExamQuestions(source);
  assert.equal(questions.length, 2);
  assert.deepEqual(questions[0].options.map(option => [option.label, option.text]), [
    ['A', 'Tea'], ['B', 'Coffee'], ['C', 'Water'], ['D', 'Juice']
  ]);
  assert.equal(questions[0].prompt, 'Which drink do you prefer?');
  assert.equal(questions[0].responseType, 'choice');
  assert.equal(questions[1].responseType, 'text');
  assert.equal(questions.every(question => question.answerKey === undefined && Array.isArray(question.flags)), true);
  assert.doesNotMatch(JSON.stringify(questions), /This must never become|fabricated-after-cutoff/);

  const tablePrompt = parseExamQuestions([
    '## Exam paper',
    '1. Choose A, B, C or D to identify the item.',
    'Continue the instruction from the source.',
    '1. A. first B. second C. third D. fourth',
    '## Đáp án/hướng dẫn chấm trong nguồn',
    '1. correct answer is present here'
  ].join('\n'));
  assert.equal(tablePrompt.length, 1);
  assert.match(tablePrompt[0].prompt, /Choose A, B, C or D/);
  assert.match(tablePrompt[0].prompt, /Continue the instruction/);
  assert.equal(tablePrompt[0].options.length, 4);
});

test('corpus parsing stops before explicit answer and marking-scheme headings', () => {
  const records = loadExamArchive(embeddedExamRaw);
  let recordsWithKeyHeadings = 0;
  for (const record of records) {
    const lines = record.markdown.split(/\r?\n/);
    const keyHeadingIndex = lines.findIndex(line => /^\s*#{1,6}\s+/.test(line)
      && /(?:answers?(?:\s+key)?|marking\s*scheme|solutions?|đáp\s*án|hướng\s*dẫn\s*chấm)/i.test(line));
    if (keyHeadingIndex < 0) continue;
    recordsWithKeyHeadings += 1;
    const questions = parseExamQuestions(record.markdown);
    assert.ok(questions.every(question => question.sourceLine < keyHeadingIndex + 1), `${record.id} exposes no items from an answer/marking section`);
  }
  assert.ok(recordsWithKeyHeadings >= 50, 'the regression covers the majority of the corpus records that carry answer-key headings');
});

test('transcript practice supports selection, changes, incomplete submissions and in-session review without grading', () => {
  const questions = parseExamQuestions([
    '## Exam paper',
    '**1.** Which letter is printed: ___?',
    '**A.** First',
    '**B.** Second',
    '**2.** What is your response: _______?',
    '## Answer key',
    '**1.** A'
  ].join('\n'));
  const session = createExamPracticeSession('2026/demo/so', questions);
  assert.equal(session.status, 'in-progress');
  assert.equal(session.currentIndex, 0);
  assert.deepEqual(summarizeExamPractice(session), { total: 2, answered: 0, unanswered: 2 });
  assert.equal(recordExamPracticeResponse(session, questions[0].id, 'choice-Z'), false);
  assert.equal(recordExamPracticeResponse(session, questions[0].id, 'choice-A'), true);
  assert.deepEqual(summarizeExamPractice(session), { total: 2, answered: 1, unanswered: 1 });
  assert.equal(recordExamPracticeResponse(session, questions[0].id, 'choice-B'), true, 'a choice can be changed before submission');
  assert.equal(recordExamPracticeResponse(session, questions[1].id, '   '), true);
  assert.deepEqual(summarizeExamPractice(session), { total: 2, answered: 1, unanswered: 1 });
  assert.equal(recordExamPracticeResponse(session, questions[1].id, 'My answer'), true);
  assert.deepEqual(summarizeExamPractice(session), { total: 2, answered: 2, unanswered: 0 });
  assert.deepEqual(submitExamPractice(session, 1_800_000_000_000), { total: 2, answered: 2, unanswered: 0 });
  assert.equal(session.status, 'submitted');
  assert.equal(session.submittedAt, 1_800_000_000_000);
  assert.equal(recordExamPracticeResponse(session, questions[0].id, 'choice-A'), false, 'submitted selections are immutable');
  assert.equal(submitExamPractice(session, 1_800_000_000_001), null, 'a submission cannot be graded or re-submitted');
  assert.equal('score' in session, false);
  assert.equal('correct' in session, false);
  assert.equal('answerKey' in session, false);
  assert.deepEqual({ ...session.responses }, { [questions[0].id]: 'choice-B', [questions[1].id]: 'My answer' });
});

test('transcription rendering keeps source structure and escapes untrusted HTML', () => {
  const rendered = renderExamMarkdown([
    '# Paper title', '', '## Listening', '', '> **Instructions**', '',
    '| **A.** Choice |', '| --- |', '| B. Other choice |', '',
    '<u>Underlined</u><br>Next line', '',
    '[Source](https://example.test/paper?a=1&b=2)',
    '[Unsafe](javascript:alert(1))', '',
    '<img src=x onerror=alert(1)>', '',
    '```text', '<script>alert(1)</script>', '```'
  ].join('\n'), '2026/demo/so');
  assert.deepEqual(rendered.headings.map(heading => heading.label), ['Paper title', 'Listening']);
  assert.match(rendered.html, /<h3 id="exam-2026-demo-so-section-2">Listening<\/h3>/);
  assert.match(rendered.html, /<table class="exam-table">/);
  assert.match(rendered.html, /<u>Underlined<\/u><br>Next line/);
  assert.match(rendered.html, /href="https:\/\/example.test\/paper\?a=1&amp;b=2"/);
  assert.doesNotMatch(rendered.html, /href="javascript:/i);
  assert.doesNotMatch(rendered.html, /<img\b|<script\b/i);
  assert.match(rendered.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
});

test('exam attempts use a separate local-only history and never extend the v1 flashcard backup', () => {
  const storage = store();
  const active = createExamAttempt('2026/vinh-long/so', 'countdown', 60, 1_000, 0.5);
  assert.equal(active.durationSeconds, 3_600);
  assert.equal(active.status, 'in-progress');
  // Field-by-field, with the two fields the pause-aware model added: exam/attempts.js used to own a
  // second copy of this arithmetic, and one shared build scope can hold only one `examClockState`. The
  // richer model now serves both stored attempts and live clocks, so the shape it returns grew — the
  // original four values are still asserted exactly, and `paused`/`mode` are asserted rather than
  // ignored, which a whole-object deepEqual of the old shape could not do.
  const atThirty = examClockState(active, 31_000);
  assert.equal(atThirty.elapsed, 30);
  assert.equal(atThirty.remaining, 3_570);
  assert.equal(atThirty.label, '59:30');
  assert.equal(atThirty.expired, false);
  assert.equal(atThirty.paused, false);
  assert.equal(atThirty.mode, 'countdown');
  assert.equal(examClockState(active, 3_601_000).expired, true);
  assert.throws(() => createExamAttempt('2026/vinh-long/so', 'countdown', 0, 1_000), /1 đến 360 phút/);

  let attempts = updateExamAttempt([active], active.id, { notes: '1. B\n2. C' }, 2_000);
  attempts = updateExamAttempt(attempts, active.id, { status: 'completed', completedAt: 3_000 }, 3_000);
  assert.equal(saveExamHistory(attempts, storage), true);
  assert.deepEqual(loadExamHistory(storage), attempts);
  assert.equal(storage.getItem('chuyen-anh.exam-history.v1') !== null, true);
  assert.equal(storage.getItem('chuyen-anh.progress.v1'), null);

  const bundle = exportProgressBundle({
    progress: {}, prefs: {}, favorites: new Set(), history: [], streak: { current: 0, longest: 0, lastDate: null }
  });
  assert.deepEqual(Object.keys(bundle).sort(), ['achievements', 'app', 'exportedAt', 'favorites', 'flagged', 'history', 'prefs', 'progress', 'streak', 'study', 'version']);
  assert.equal('examAttempts' in bundle, false, 'exam attempts never enter the flashcard backup');
  assert.deepEqual(Object.keys(bundle.achievements), ['seenBadges']);
});

test('learner-facing labels stay local while persisted scheduler keys remain stable', () => {
  assert.deepEqual(STATE_LABELS, {
    new: 'Chưa học', learning: 'Đang học', weak: 'Từ yếu', review: 'Ôn tập', mastered: 'Thành thạo'
  });
  assert.deepEqual(Object.values(STATES), ['new', 'learning', 'weak', 'review', 'mastered']);
  assert.deepEqual(['due', 'weak', 'new', 'random', 'favorites', 'mixed'].map(sessionModeLabel), [
    'Ôn đến hạn', 'Từ yếu', 'Từ mới', 'Ngẫu nhiên', 'Yêu thích', 'Phiên nhanh'
  ]);
  assert.equal(stateLabel('future-state'), 'Trạng thái khác');
  assert.equal(sessionModeLabel('future-mode'), 'Phiên học');
  assert.equal(recommendedSession({ due: 0 }), 'quick10');
  assert.equal(recommendedSession({ due: 3 }), 'due');
  assert.equal(formatDuration(1), '1 giây');
  assert.equal(formatDuration(61), '1 phút 1 giây');
  assert.equal(formatDuration(120), '2 phút');
  assert.equal(formatDuration(61, 'en'), '1 min 1 sec');
  assert.equal(formatDuration(120, 'en'), '2 min');
  assert.match(iconMarkup('book'), /<svg[\s\S]*aria-hidden="true"[\s\S]*<\/svg>/);
  assert.doesNotMatch(iconMarkup('search'), /<(?:img|use)\b|\bsrc=/i);
});

test('new progress transitions to learning, and wrong answers become weak and due', () => {
  const initial = createInitialProgress('1', 1000);
  const learned = updateProgress(initial, true, 1000, 1000);
  assert.equal(learned.state, STATES.LEARNING);
  assert.equal(learned.correctCount, 1);
  const weak = updateProgress(learned, false, 0, 2000);
  assert.equal(weak.state, STATES.WEAK);
  assert.equal(weak.wrongCount, 1);
  assert.equal(weak.nextReview, 2000);
});

test('repeated correct review answers can reach mastered', () => {
  let progress = createInitialProgress('1', 0);
  progress = { ...progress, state: STATES.REVIEW, interval: 20, correctCount: 4, streak: 2 };
  progress = updateProgress(progress, true, 1000, 1000);
  assert.equal(progress.state, STATES.MASTERED);
  assert.ok(progress.interval >= 21);
});

test('untouched new words are not misreported as overdue reviews', () => {
  const now = 1_000_000;
  const fresh = Object.fromEntries(vocab.map(entry => [entry.id, createInitialProgress(entry.id, now)]));
  assert.equal(calculateStats(fresh, now).new, 3);
  assert.equal(calculateStats(fresh, now).due, 0);
  assert.equal(isDue(fresh['1'], now), false);
  assert.deepEqual(selectSession(vocab, fresh, { size: 20, mode: 'due', now }), []);
  assert.equal(selectSession(vocab, fresh, { size: 20, mode: 'new', now }).length, 3);
  assert.equal(selectSession(vocab, fresh, { size: 20, mode: 'mixed', now }).length, 3);
});

test('due sessions never pull reviews forward while quick mixed sessions may fill', () => {
  const now = 1_000_000;
  const progress = {
    '1': { ...createInitialProgress('1', now), state: STATES.REVIEW, nextReview: now - 20 },
    '2': { ...createInitialProgress('2', now), state: STATES.WEAK, wrongCount: 2, nextReview: now - 10 },
    '3': { ...createInitialProgress('3', now), state: STATES.LEARNING, nextReview: now + 86_400_000 }
  };

  const due = selectSession(vocab, progress, { size: 20, mode: 'due', now });
  assert.deepEqual(due.map(item => item.vocab.id), ['2', '1']);
  assert.ok(due.every(item => item.progress.nextReview <= now));

  const mixed = selectSession(vocab, progress, { size: 20, mode: 'mixed', now });
  assert.deepEqual(mixed.map(item => item.vocab.id), ['2', '1', '3']);
  assert.deepEqual(selectSession(vocab, progress, { size: 20, mode: 'due', now: 0 }), []);
});

test('due selection respects size boundaries and deterministic overdue order', () => {
  const now = 10_000;
  const progress = {
    '1': { ...createInitialProgress('1', now), state: STATES.REVIEW, nextReview: now - 1 },
    '2': { ...createInitialProgress('2', now), state: STATES.REVIEW, nextReview: now - 100 },
    '3': { ...createInitialProgress('3', now), state: STATES.REVIEW, nextReview: now - 50 }
  };
  assert.deepEqual(
    selectSession(vocab, progress, { size: 2, mode: 'due', now }).map(item => item.vocab.id),
    ['2', '3']
  );
  assert.deepEqual(selectSession(vocab, progress, { size: 0, mode: 'due', now }), []);
});

test('stats and search include structured vocabulary metadata', () => {
  const progress = {
    '1': { ...createInitialProgress('1', 0), state: STATES.NEW },
    '2': { ...createInitialProgress('2', 0), state: STATES.WEAK, wrongCount: 3 },
    '3': { ...createInitialProgress('3', 0), state: STATES.MASTERED, correctCount: 5, nextReview: 9999999999999 }
  };
  const stats = calculateStats(progress, 10);
  assert.equal(stats.total, 3);
  assert.equal(stats.weak, 1);
  const index = createSearchIndex(vocab, progress, new Set(['2']));
  assert.equal(searchVocabulary(index, 'METIC', { state: 'favorites' })[0].entry.word, 'Meticulous');
  assert.equal(searchVocabulary(index, 'tay chan')[0].entry.word, 'Menial task');
  assert.equal(searchVocabulary(index, 'laborious work')[0].entry.word, 'Menial task');
  assert.equal(searchVocabulary(index, '', { state: 'weak' })[0].entry.word, 'Meticulous');
  assert.equal(normalize('Đúng đắn'), 'dung dan');
});

test('a search favorite toggle updates the cached index without dropping the result set', () => {
  const index = createSearchIndex(vocab, {}, new Set());
  assert.equal(searchVocabulary(index, 'METIC').length, 1);
  assert.equal(searchVocabulary(index, 'advers').length, 1);

  assert.equal(updateSearchFavorite(index, '2', true), true);
  // The same in-memory index now answers the favorite filter with no rebuild.
  assert.equal(searchVocabulary(index, 'METIC', { state: 'favorites' })[0].entry.word, 'Meticulous');
  // A favorite toggle must not change what an unrelated query matches.
  assert.equal(searchVocabulary(index, 'advers').length, 1);
  assert.equal(searchVocabulary(index, 'advers')[0].entry.word, 'Adversity');
  assert.equal(searchVocabulary(index, 'METIC')[0].entry.word, 'Meticulous');

  assert.equal(updateSearchFavorite(index, '2', false), true);
  assert.deepEqual(searchVocabulary(index, '', { state: 'favorites' }), []);
  assert.equal(updateSearchFavorite(index, 'missing', true), false);
  assert.equal(updateSearchFavorite(null, '2', true), false);
});

test('ID 448 renders its canonical meaning and labels the retained old wording', () => {
  const entry = embeddedVocabulary.find(item => item.id === '448');
  // The canonical vocabulary data is unchanged.
  assert.equal(entry.meaning, 'công việc tay chân tầm thường, ít được coi trọng');
  assert.equal(entry.notes, 'Previous app definition (data/vocabulary.json): công việc lao dịch, tay chân vất vả, ít được coi trọng');

  const rendered = vocabularyMetadataHtml(entry);
  assert.match(rendered, /Nghĩa của phiên bản ứng dụng trước/);
  assert.match(rendered, /chỉ tham chiếu lịch sử; không phải nghĩa hiện tại/);
  assert.match(rendered, /công việc lao dịch, tay chân vất vả, ít được coi trọng/);
  // The internal metadata marker and the generic notes label are not learner-facing.
  assert.doesNotMatch(rendered, /Previous app definition/);
  assert.doesNotMatch(rendered, /data\/vocabulary\.json/);
  assert.doesNotMatch(rendered, /<dt>Ghi chú \/ phân biệt \/ nguồn<\/dt>/);

  // Ordinary notes keep the ordinary label.
  const plain = vocabularyMetadataHtml({ notes: '**Phân biệt:** acquire là có được.' });
  assert.match(plain, /<dt>Ghi chú \/ phân biệt \/ nguồn<\/dt>/);
  assert.doesNotMatch(plain, /Nghĩa của phiên bản ứng dụng trước/);
});

test('answer choices are a named button group rather than a radio group', () => {
  // The controls are ordinary buttons: they implement no radio roles, no
  // aria-checked and no arrow-key navigation.
  assert.match(appScript[1], /class="options" role="group" aria-label="\$\{optionsLabel\}"/);
  assert.match(appScript[1], /const optionsLabel = state\.question\.mode === MODES\.RECOGNITION \? 'Chọn nghĩa tiếng Việt' : 'Chọn từ tiếng Anh';/);
  assert.doesNotMatch(appScript[1], /role="radiogroup"/);
  assert.doesNotMatch(appScript[1], /aria-checked/);
  const optionRendererStart = appScript[1].indexOf('const optionsLabel =');
  const optionRendererEnd = appScript[1].indexOf("container.querySelector('#favorite-card')", optionRendererStart);
  assert.ok(optionRendererStart >= 0 && optionRendererEnd > optionRendererStart);
  assert.doesNotMatch(appScript[1].slice(optionRendererStart, optionRendererEnd), /type="radio"/);
  // Transcript-derived practice is ungraded; OCR-only records retain a read-only fallback.
  const examViewStart = appScript[1].indexOf('async function renderExams(container)');
  const examViewEnd = appScript[1].indexOf('    renderDetail: renderExamDetail,', examViewStart);
  const examViewSource = appScript[1].slice(examViewStart, examViewEnd);
  // DEF-02 was the gap between a claimed session timer and an exam view that ran untimed, and this
  // file pinned the gap by asserting the timer markup was ABSENT. Closing it inverts the assertion:
  // the clock must exist, it must be announced on events rather than every second (a live region that
  // ticks once a second is itself a WCAG 4.1.3 violation), and it must not claim an official duration.
  assert.match(examViewSource, /role="timer" aria-live="off"/, 'a practice clock must exist and stay silent while ticking');
  assert.match(examViewSource, /id="exam-clock-status"[^>]*aria-live="polite"/, 'clock events are announced politely');
  assert.match(examViewSource, /id="exam-timer-mode"/, 'countdown, count-up and hidden must all be offered (answer 61)');
  assert.match(examViewSource, /id="exam-timer-minutes"/, 'the duration must be adjustable (answer 61)');
  assert.match(examViewSource, /examAuthenticMinutes\(itemCount\)/, 'the default duration is derived from the paper');
  // The last two minutes are styled, but the style is never the only cue: the pause button changes
  // its own label and the events are spoken, so a learner who cannot see the colour still learns the
  // clock is paused and that time is running short.
  assert.match(examViewSource, /classList\.toggle\('is-low'/, 'low time is styled');
  assert.match(examViewSource, /classList\.toggle\('is-paused'/, 'the paused bar is styled');
  assert.match(examViewSource, /state\.paused[\s\S]{0,120}Tiếp tục/, 'the pause control renames itself, so paused is not colour-only');
  assert.doesNotMatch(examViewSource, /role="timer" aria-live="(polite|assertive)"/);
  assert.doesNotMatch(examViewSource, /Không bấm giờ · Untimed/);
  assert.doesNotMatch(examViewSource, /id="exam-start"|id="exam-duration"|class="exam-outline"/);
  assert.match(appScript[1], /id="exam-submit"/);
  assert.match(appScript[1], /function parseExamQuestions\(markdown, examId/);
  assert.match(appScript[1], /Cảnh báo nguồn HTML\/OCR:/);
  assert.doesNotMatch(appScript[1], /exam-practice-locked/);
});

test('resetting or importing progress clears the whole running session', () => {
  const start = appScript[1].indexOf('function clearActiveSession()');
  // persist() gained its staging parameter but still sits after clearActiveSession.
  const end = appScript[1].indexOf('function persist(target = storage)', start);
  assert.ok(start >= 0 && end > start, 'clearActiveSession must be defined before persist');
  const clearBody = appScript[1].slice(start, end);
  for (const reset of [
    'session = null;', 'question = null;', 'questionStarted = 0;',
    'answered = false;', 'revealed = false;', 'answerResult = null;',
    'firstLook = false;', 'sessionStats = null;', 'sessionSummary = null;'
  ]) {
    assert.ok(clearBody.includes(reset), `clearActiveSession must clear ${reset}`);
  }

  const importStart = appScript[1].indexOf('async function importFile(event)');
  const resetStart = appScript[1].indexOf('function resetProgress()');
  assert.ok(importStart >= 0 && resetStart > importStart, 'the settings flows must exist');
  assert.match(appScript[1].slice(importStart, resetStart), /clearActiveSession\(\);/);
  const resetBody = appScript[1].slice(resetStart, appScript[1].indexOf("document.addEventListener('keydown'", resetStart));
  assert.match(resetBody, /clearActiveSession\(\);/);
  // Exiting a session uses the same clearing, and the summary is not wiped by it.
  assert.match(appScript[1], /'#exit-session'\).addEventListener\('click', \(\) => \{ actions\.clearActiveSession\(\); actions\.renderShell\(\); \}\)/);
  assert.doesNotMatch(appScript[1], /function finishSession\(\)[\s\S]{0,400}?clearActiveSession\(\)/);
});

test('a failed write is reported instead of being followed by a success message', () => {
  // Persistence itself returns the outcome and never claims success.
  assert.match(appScript[1], /function persist\(target = storage\)[\s\S]*?return ok;/);
  const storage = failingStore();
  assert.equal(saveProgress({ '1': createInitialProgress('1', 0) }, storage), false);
  assert.equal(savePrefs({}, storage), false);
  assert.equal(saveFavorites(new Set(['1']), storage), false);
  assert.equal(saveHistory([], storage), false);
  assert.equal(saveStreak({ current: 0 }, storage), false);
  assert.equal(saveProgress({}, null), false);

  const importStart = appScript[1].indexOf('async function importFile(event)');
  const resetStart = appScript[1].indexOf('function resetProgress()');
  const importBody = appScript[1].slice(importStart, resetStart);
  const resetBody = appScript[1].slice(resetStart, appScript[1].indexOf("document.addEventListener('keydown'", resetStart));
  // The import tells a v1 restore apart from a full restore, so only the shared
  // prefix of the success message is pinned; both variants come after the guard.
  for (const [name, body, successToast, guardNeedle] of [
    ['import', importBody, 'Đã khôi phục tiến độ', 'if (!importSucceeded(outcome))'],
    // The reset guard covers two things: the five learner stores (persist) and the three
    // auxiliary stores (hard words, badges, phrase progress), whose results used to be dropped.
    ['reset', resetBody, "toast('Đã xóa dữ liệu học.', 'success')", 'if (!learnerStoresSaved || survivors.length)']
  ]) {
    const guard = body.indexOf(guardNeedle);
    assert.ok(guard >= 0, `${name} must check the persistence result`);
    if (name === 'import') {
      assert.ok(body.indexOf('commitLearnerImport(storage, {') >= 0
        && body.indexOf('importSucceeded(outcome)') >= 0,
        'import must consult the commit outcome (persisted and committed) before reporting');
    }
    assert.ok(body.indexOf(successToast) > guard, `${name} must not toast success before the write is confirmed`);
  }
  // Regression: the three auxiliary saves in a reset must be checked. They were called for their side
  // effect alone, so a per-key quota refusal still ended in the success toast (see the file-actions suite).
  assert.match(resetBody, /const cleared = \{/, 'every auxiliary save result is captured');
  for (const save of ['saveFlagged(state.flagged, storage)', 'saveSeenBadges(state.seenBadges, storage)', 'savePhraseProgress(state.phraseProgress, storage)']) {
    assert.match(resetBody, new RegExp(`: ${save.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`), `${save} must feed the reset outcome`);
  }
  assert.match(resetBody, /const survivors = Object\.keys\(cleared\)\.filter\(name => !cleared\[name\]\)/);
  assert.match(resetBody, /Không xóa được:/, 'a partial reset names the stores that survived');
  assert.match(resetBody, /Không thể xóa dữ liệu trên thiết bị này/, 'the failure sentence is the one the browser suite expects');
  // The theme is its own namespaced store; a failed write is reported, never
  // followed by a success message.
  // The header toggle and the settings control live in the presentation controller and
  // report through its message constant; the wording is pinned here and in its suite.
  assert.match(appScript[1], /if \(!saveTheme\(next, storage\)\) notify\(PRESENTATION_MESSAGES\.themeSaveFailed, 'error'\);/);
  assert.match(appScript[1], /themeSaveFailed: 'Không thể lưu giao diện trên thiết bị này\.'/);
  assert.match(appScript[1], /if \(saveFavorites\(favorites, storage\)\) \{/);
});

test('programmatic page focus stays visually quiet while settings switches have names and focus', () => {
  assert.ok(styleBlock);
  assert.match(styleBlock[1], /\.content:focus \{ outline: none; \}/);
  assert.match(appScript[1], /aria-labelledby=\"theme-label\" aria-describedby=\"theme-help\"/);
  assert.match(appScript[1], /aria-labelledby=\"keys-label\" aria-describedby=\"keys-help\"/);
  assert.match(styleBlock[1], /\.switch input:focus-visible \+ span \{ outline: 3px solid/);
  assert.match(appScript[1], /aria-labelledby=\"size-label\" aria-describedby=\"size-help\"/);
});

test('global shortcuts only act on the session that is actually on screen', () => {
  // The visible flashcard lives in the learn view; another view must not be
  // replaced or graded by Space/Enter/1-4/R.
  assert.match(appScript[1], /if \(!prefs\.keyboardShortcuts \|\| view !== 'learn' \|\| !session\?\.length\) return;/);
});

test('an exported backup round-trips through the importer without loss or mutation', () => {
  const ids = new Set(vocab.map(entry => entry.id));
  // Progress as the scheduler actually produces it, so clamping cannot silently rewrite it.
  let scheduled = createInitialProgress('1', 0);
  for (const correct of [true, true, true, true, true, true, false, true]) scheduled = updateProgress(scheduled, correct, 1200, 1_700_000_000_000);
  const progress = { ...Object.fromEntries(vocab.map(entry => [entry.id, createInitialProgress(entry.id, 0)])), '1': scheduled };
  const streak = { current: 3, longest: 5, lastDate: '2026-10-13' };
  // A v1.0.0-shaped profile: the five keys that release stored, and none of the
  // v1.1.0 switches. It must import without loss — the five values survive and the
  // switches arrive as the defaults, because a backup is allowed to be silent about a
  // preference its release did not know.
  const prefs = { sessionSize: 20, keyboardShortcuts: true, darkMode: false, lookupCefrNarrow: false, channel: 'stable' };
  const history = [
    { date: '2026-10-12T00:00:00.000Z', total: 10, correct: 8, wrong: 2, accuracy: 80, mode: 'yêu thích', durationSec: 120 },
    { date: '2026-10-13T00:00:00.000Z', total: 5, correct: 5, wrong: 0, accuracy: 100, mode: 'mixed', durationSec: 45 }
  ];
  const first = exportProgressBundle({ progress, prefs, favorites: new Set(['2']), history, streak });
  assert.equal(first.app, 'chuyen-anh-flashcard');
  assert.equal(first.version, 1);
  assert.ok(typeof first.exportedAt === 'string');

  const imported = validateImportPayload(JSON.parse(JSON.stringify(first)), ids);
  // The scheduler's own output must survive the importer byte for byte.
  assert.deepEqual(imported.progress['1'], scheduled);
  assert.deepEqual(imported.streak, streak);
  assert.deepEqual(imported.prefs, { ...DEFAULT_PREFS, ...prefs },
    'a legacy profile keeps its five values and gains the new switches at their defaults');
  assert.deepEqual(Object.keys(imported.prefs).sort(), Object.keys(DEFAULT_PREFS).sort(),
    'import cannot install a prefs key the loader would never produce');
  assert.deepEqual(imported.history, history);
  assert.deepEqual([...imported.favorites], ['2']);
  // Vietnamese text in user data survives the round trip.
  assert.equal(imported.history[0].mode, 'yêu thích');

  // Exporting the imported state again must reproduce the same logical bundle.
  const second = exportProgressBundle({
    progress: ensureProgress(imported.progress, vocab, 0),
    prefs: imported.prefs,
    favorites: imported.favorites,
    history: imported.history,
    streak: imported.streak
  });
  const stripVolatile = ({ exportedAt, ...rest }) => rest;
  // The first pass normalises a legacy profile: every block but prefs is byte-identical,
  // and prefs gains exactly the switches the new release knows about at their defaults.
  assert.deepEqual(stripVolatile(second), { ...stripVolatile(first), prefs: { ...DEFAULT_PREFS, ...prefs } },
    'a legacy backup loses nothing and gains only the documented defaults');
  // From there the bundle is a fixed point: exporting what the importer produced must
  // reproduce it, or the round trip would drift a little on every device.
  const third = exportProgressBundle({
    progress: ensureProgress(imported.progress, vocab, 0),
    prefs: imported.prefs, favorites: imported.favorites, history: imported.history, streak: imported.streak
  });
  assert.deepEqual(stripVolatile(third), stripVolatile(second), 'a repeated import/export must not mutate the bundle');
  // Only the volatile timestamp may differ between two exports.
  assert.notEqual(second.exportedAt, undefined);

  // Unknown fields are dropped by the fixed record shapes instead of being carried around.
  const extras = validateImportPayload(JSON.parse(JSON.stringify({
    ...first,
    progress: { '1': { ...scheduled, unknownField: 'x' } },
    history: [{ ...history[0], unknownField: 'x' }],
    streak: { ...streak, unknownField: 'x' }
  })), new Set(['1']));
  assert.equal('unknownField' in extras.progress['1'], false);
  assert.equal('unknownField' in extras.history[0], false);
  assert.equal('unknownField' in extras.streak, false);
});

test('misidentified and malformed backups are rejected with an accurate message', () => {
  const bundle = exportProgressBundle({ progress: { '1': createInitialProgress('1', 0) }, prefs: {}, favorites: new Set(['1']), history: [], streak: { current: 0, longest: 0, lastDate: null } });
  const cases = [
    ['not an object', [], /đối tượng JSON/],
    ['wrong application id', { ...bundle, app: 'other-app' }, /không đúng phiên bản/],
    ['unsupported version', { ...bundle, version: 2 }, /không đúng phiên bản/],
    ['missing progress', { ...bundle, progress: undefined }, /thiếu tiến độ học/],
    ['invalid state', { ...bundle, progress: { '1': { state: 'nope' } } }, /không hợp lệ/],
    ['negative counters', { ...bundle, progress: { '1': { state: 'new', correctCount: -1 } } }, /không hợp lệ/],
    ['history is not an array', { ...bundle, history: 'nope' }, /Lịch sử phiên học không hợp lệ/],
    ['history entry without a real date', { ...bundle, history: [{ date: 'not-a-date', total: 1, correct: 0, wrong: 1, accuracy: 0, durationSec: 1, mode: 'x' }] }, /Lịch sử phiên học không hợp lệ/],
    ['streak is not numeric', { ...bundle, streak: { current: -1, longest: 0 } }, /Chuỗi ngày học liên tiếp không hợp lệ/],
    ['unsupported session size', { ...bundle, prefs: { sessionSize: 7, keyboardShortcuts: true, darkMode: false } }, /Cài đặt chứa giá trị không hợp lệ/]
  ];
  for (const [label, payload, pattern] of cases) {
    assert.throws(() => validateImportPayload(payload, new Set(['1'])), pattern, label);
  }
  // Validation happens before any write, so a rejected file cannot touch stored data.
  const storage = store();
  saveProgress({ '1': createInitialProgress('1', 0) }, storage);
  const before = JSON.stringify(loadProgress(storage));
  assert.throws(() => validateImportPayload({ ...bundle, app: 'other-app' }, new Set(['1'])));
  assert.equal(JSON.stringify(loadProgress(storage)), before);
});

test('session history keeps one retention window across storage, export and import', () => {
  const entries = Array.from({ length: 60 }, (_, index) => ({
    date: new Date(1_700_000_000_000 + index * 60_000).toISOString(),
    total: 1, correct: 1, wrong: 0, accuracy: 100, mode: 'due', durationSec: 10
  }));
  const storage = store();
  assert.equal(saveHistory(entries, storage), true);
  const stored = loadHistory(storage);
  assert.equal(stored.length, 50, 'storage keeps the last 50 sessions');
  assert.deepEqual(stored.map(entry => entry.date), entries.slice(-50).map(entry => entry.date));

  // A bundle built from the retained window round-trips unchanged: the oldest
  // sessions are already gone before the export, so import cannot drop any.
  const bundle = exportProgressBundle({
    progress: { '1': createInitialProgress('1', 0) }, prefs: {}, favorites: new Set(['1']), history: stored, streak: { current: 0, longest: 0, lastDate: null }
  });
  assert.equal(bundle.history.length, 50);
  const imported = validateImportPayload(JSON.parse(JSON.stringify(bundle)), new Set(['1']));
  assert.deepEqual(imported.history, stored, 'an exported backup must import without losing sessions');

  // The in-memory window is trimmed with the same constant, so an export can never
  // contain more rows than the importer keeps.
  const finishStart = appScript[1].indexOf('function finishSession(');
  const finishBody = appScript[1].slice(finishStart, appScript[1].indexOf('function renderSummary', finishStart));
  assert.match(finishBody, /state\.history = state\.history\.slice\(-HISTORY_LIMIT\);/);
  assert.match(appScript[1], /const HISTORY_LIMIT = 50;/);
  assert.equal((appScript[1].match(/-HISTORY_LIMIT\)/g) || []).length, 4, 'memory, load, save and import share the window');
  assert.doesNotMatch(appScript[1], /slice\(-50\)/, 'no bare retention literal may bypass the shared constant');
});

test('expanded metadata is rendered safely on answer feedback', () => {
  const rendered = vocabularyMetadataHtml({
    wordFamily: 'laborious (adj)',
    synonyms: ['strenuous work'],
    notes: '<img src=x onerror=alert(1)>'
  });
  assert.match(rendered, /Họ từ/);
  assert.match(rendered, /strenuous work/);
  assert.match(rendered, /&lt;img/);
  assert.doesNotMatch(rendered, /<img/);
});

test('progress save/load and import validation are atomic at the boundary', () => {
  const storage = store();
  const progress = { '1': createInitialProgress('1', 0) };
  assert.equal(saveProgress(progress, storage), true);
  assert.deepEqual(loadProgress(storage), progress);
  const bundle = exportProgressBundle({ progress, prefs: {}, favorites: new Set(['1']), history: [], streak: { current: 1, longest: 1, lastDate: '2026-09-22' } });
  const imported = validateImportPayload(bundle, new Set(['1']));
  assert.equal(imported.favorites.has('1'), true);
  assert.throws(() => validateImportPayload({ ...bundle, progress: { '1': { state: 'bad' } } }, new Set(['1'])));
  assert.deepEqual(loadProgress(storage), progress);
});

test('question mode constants remain available and cloze handles a regular plural', () => {
  assert.equal(MODES.RECOGNITION, 'recognition');
  assert.equal(STATES.MASTERED, 'mastered');
  const question = generateQuestion({ vocab: vocab[2], progress: createInitialProgress('3') }, vocab, MODES.CLOZE);
  assert.match(question.prompt, /_____/);
  assert.doesNotMatch(question.prompt, /menial tasks/);
});

test('corrective practice follows remaining cards without mutating their progress', () => {
  const first = { vocab: vocab[0], progress: updateProgress(createInitialProgress('1', 0), false, 0, 1000) };
  const second = { vocab: vocab[1], progress: createInitialProgress('2', 0) };
  const queue = [first, second];
  const before = structuredClone(first.progress);
  assert.equal(app.queuePractice(queue, first), true);
  assert.equal(queue.length, 3);
  assert.equal(queue[1], second);
  assert.equal(queue[2].vocab, first.vocab);
  assert.equal(queue[2].practice, true);
  assert.deepEqual(first.progress, before);
  assert.equal(isDue(first.progress, 1000), true);
  assert.equal(generateQuestion(queue[2], vocab, MODES.SPELLING).mode, MODES.SPELLING);
});

test('practice is bounded to one retry per card, including the last card', () => {
  const item = { vocab: vocab[0], progress: createInitialProgress('1', 0) };
  const queue = [item];
  assert.equal(app.queuePractice(queue, item), true);
  assert.equal(app.queuePractice(queue, item), false);
  queue.shift();
  assert.equal(app.queuePractice(queue, queue[0]), false);
  assert.equal(queue.length, 1);
  assert.equal(app.queuePractice([], item), false);
  assert.equal(app.queuePractice(null, item), false);
});

test('only a never-studied card is introduced before it is graded', () => {
  const item = (state, extra = {}) => ({
    vocab: vocab[0],
    progress: { ...createInitialProgress('1', 0), state },
    ...extra
  });
  assert.equal(needsFirstLook(item(STATES.NEW)), true);
  assert.equal(needsFirstLook(item(STATES.LEARNING)), false);
  assert.equal(needsFirstLook(item(STATES.WEAK)), false);
  assert.equal(needsFirstLook(item(STATES.REVIEW)), false);
  assert.equal(needsFirstLook(item(STATES.MASTERED)), false);
  // The introduction is shown once per card per session, and never for practice.
  assert.equal(needsFirstLook(item(STATES.NEW, { taught: true })), false);
  assert.equal(needsFirstLook(item(STATES.NEW, { practice: true })), false);
  assert.equal(needsFirstLook({ vocab: vocab[0] }), false);
  assert.equal(needsFirstLook(null), false);
  assert.equal(needsFirstLook(undefined), false);
  // The introduction itself is not an answer: deciding to show it must leave the
  // record untouched so the first graded retrieval is the one that is stored.
  const fresh = { vocab: vocab[0], progress: createInitialProgress('1', 0) };
  const snapshot = structuredClone(fresh.progress);
  assert.equal(needsFirstLook(fresh), true);
  assert.deepEqual(fresh.progress, snapshot);
  assert.equal(fresh.progress.state, STATES.NEW);
  assert.equal(fresh.progress.correctCount, 0);
  assert.equal(fresh.progress.wrongCount, 0);
});

test('a revealed answer can only be graded by explicit self-assessment', () => {
  assert.equal(canGradeBySelection({ answered: false, revealed: false, hasQuestion: true }), true);
  assert.equal(canGradeBySelection({ answered: true, revealed: false, hasQuestion: true }), false);
  assert.equal(canGradeBySelection({ answered: false, revealed: true, hasQuestion: true }), false);
  assert.equal(canGradeBySelection({ answered: false, revealed: false, hasQuestion: false }), false);
  assert.equal(canGradeBySelection({}), false, 'no question means nothing can be graded');
});

test('a blank spelling submission is not an attempt that can be graded', () => {
  const spelling = { mode: MODES.SPELLING, answer: 'Adversity' };
  const choice = { mode: MODES.RECOGNITION, options: [{ id: '1', text: 'a', correct: true }] };
  assert.equal(hasSubmissionAnswer(spelling, ''), false);
  assert.equal(hasSubmissionAnswer(spelling, '   '), false);
  assert.equal(hasSubmissionAnswer(spelling, '\t\n'), false);
  assert.equal(hasSubmissionAnswer(spelling, null), false);
  assert.equal(hasSubmissionAnswer(spelling, undefined), false);
  assert.equal(hasSubmissionAnswer(spelling, 'Adversity'), true);
  assert.equal(hasSubmissionAnswer(spelling, '  adversity  '), true);
  assert.equal(hasSubmissionAnswer(choice, '1'), true);
  assert.equal(hasSubmissionAnswer(choice, ''), false);
  assert.equal(hasSubmissionAnswer(null, 'x'), false, 'without a question there is nothing to submit');
});

// The diagnostics log is the only thing in this app that could plausibly be
// called telemetry, so its contract is pinned: consent first, local only, no
// free text, bounded, and the app itself never transmits.
test('the diagnostics log is opt-in, local, bounded and free of learner content', () => {
  const at = '2026-10-28T12:00:00.000Z';
  // ---- Consent -----------------------------------------------------------------
  assert.equal(sanitizeTelemetryConsent(null).enabled, false, 'a fresh profile has not consented');
  assert.equal(loadTelemetryConsent(store()).enabled, false, 'an empty device has not consented');
  assert.equal(sanitizeTelemetryConsent({ enabled: true }).enabled, false,
    'an enabled flag with no recorded decision is not consent');
  assert.equal(telemetryConsentDecision(true, at).enabled, true);
  assert.equal(telemetryConsentDecision(true, at).decidedAt, at);
  const consentStore = store();
  assert.equal(saveTelemetryConsent(telemetryConsentDecision(true, at), consentStore), true);
  assert.equal(loadTelemetryConsent(consentStore).enabled, true, 'consent survives a reload');
  assert.equal(consentStore.getItem(TELEMETRY_CONSENT_KEY).includes('2026-10-28'), true, 'the decision time is stored');
  assert.equal(loadTelemetryConsent(failingStore()).enabled, false, 'an unreadable store is not consent');

  // ---- Nothing is written before consent ---------------------------------------
  const before = store();
  assert.deepEqual(loadTelemetryLog(before), []);
  assert.equal(before.getItem(TELEMETRY_LOG_KEY), null, 'no log exists on a device that never consented');

  // ---- Event shape: whitelisted, numeric, scrubbed ------------------------------
  assert.equal(sanitizeTelemetryEvent({ at, kind: 'not-a-kind' }), null, 'unknown kinds are dropped');
  assert.equal(sanitizeTelemetryEvent({ kind: 'boot', name: 'app-boot' }), null, 'an undated event is dropped');
  const event = sanitizeTelemetryEvent({
    at, kind: 'backup', name: 'import-error', note: 'Import thất bại: "từ \\"bí mật\\" của tôi" x@y.com',
    word: 'secret', query: 'secret query', answer: 'secret answer',
    counters: { rows: 12, ratio: 0.5, bad: 'x', huge: 1e12, a: 1, b: 2, c: 3, d: 4 }
  });
  assert.deepEqual(Object.keys(event).sort(), ['at', 'counters', 'kind', 'name', 'note']);
  assert.equal(event.note, 'Import thất bại:', 'the note keeps only the text before the first quote');
  assert.equal(JSON.stringify(event).includes('secret'), false, 'learner text is never stored');
  assert.equal(Object.keys(event.counters).length <= 6, true, 'at most six counters survive');
  assert.equal(event.counters.huge, undefined, 'an out-of-range counter is dropped');
  assert.equal(event.counters.bad, undefined, 'a non-numeric counter is dropped');
  assert.equal(scrubTelemetryText('a'.repeat(400)).length, 120, 'a note is capped');
  assert.equal(scrubTelemetryText('line\u0000break\nx'), 'line break x', 'control characters never enter the log');
  // A credential quoted by an error message must never travel in a note: the
  // scrubber removes secret-shaped strings in addition to quoted fragments and
  // e-mail addresses (kept in sync with SECRET_SHAPES in api/telemetry.js).
  assert.equal(
    scrubTelemetryText('request failed with token ghp_0123456789abcdefghijklmnopqrstuvwxyz in headers'),
    'request failed with token … in headers',
    'a GitHub token inside a note is redacted'
  );
  assert.equal(
    scrubTelemetryText('upload failed using sk-proj-9f8e7d6c5b4a3210feedcba9876543210 at retry 2'),
    'upload failed using … at retry 2',
    'an OpenAI-style key inside a note is redacted'
  );
  assert.equal(
    scrubTelemetryText('network error: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.disallowed'),
    'network error: …',
    'a bearer credential inside a note is redacted'
  );
  assert.equal(
    scrubTelemetryText('could not reach https://learner:s3cretpass@private.example.com/api'),
    'could not reach https://…@private.example.com/api',
    'credentials inside a URL are redacted but the host stays readable'
  );
  assert.equal(
    scrubTelemetryText('plain failure at retry 2 keeps its words'),
    'plain failure at retry 2 keeps its words',
    'an ordinary message without a secret shape is untouched'
  );

  // ---- Bounded, immutable ------------------------------------------------------
  let log = [];
  for (let index = 0; index < TELEMETRY_MAX_EVENTS + 25; index += 1) {
    log = appendTelemetryEvent(log, { at, kind: 'boot', name: `e${index}` });
  }
  assert.equal(log.length, TELEMETRY_MAX_EVENTS, 'the log is bounded');
  assert.equal(log[log.length - 1].name, `e${TELEMETRY_MAX_EVENTS + 24}`, 'the newest event is kept');
  const frozen = log.slice();
  appendTelemetryEvent(frozen, { at, kind: 'boot', name: 'extra' });
  assert.equal(frozen.length, TELEMETRY_MAX_EVENTS, 'appending does not mutate the caller array');

  // ---- Storage round-trip and erasure ------------------------------------------
  // Erasure is `removeItem`, so the store here is the full three-method API of a
  // real localStorage rather than the two-method fixture used above.
  const logStore = (() => {
    const data = new Map();
    return {
      getItem: key => data.get(key) ?? null,
      setItem: (key, value) => data.set(key, value),
      removeItem: key => data.delete(key)
    };
  })();
  assert.equal(saveTelemetryLog(log.slice(0, 3), logStore), true);
  assert.equal(loadTelemetryLog(logStore).length, 3);
  assert.equal(clearTelemetryLog(logStore), true);
  assert.equal(logStore.getItem(TELEMETRY_LOG_KEY), null, 'erasure removes the key, not just its contents');

  // ---- The report is the only thing sent, and it says what it leaves out --------
  const report = buildTelemetryReport({
    log: [{ at, kind: 'session-end', name: 'completed', counters: { turns: 20, correct: 17 } }],
    consent: telemetryConsentDecision(true, at),
    appVersion: APP_VERSION,
    environment: { language: 'vi', theme: 'dark', viewportWidth: 375, reducedMotion: true, userAgent: 'should not appear' },
    generatedAt: at
  });
  assert.equal(report.contract, TELEMETRY_CONTRACT);
  assert.equal(report.appVersion, APP_VERSION);
  assert.equal(report.consent.enabled, true);
  assert.equal(report.consent.decidedAt, at);
  assert.deepEqual(report.environment, { language: 'vi', theme: 'dark', viewport: 'mobile', reducedMotion: true },
    'the environment is bucketed and drops anything not whitelisted, such as the user agent');
  assert.equal(buildTelemetryReport({ environment: { viewportWidth: 1280 } }).environment.viewport, 'desktop');
  assert.equal(report.eventCount, 1);
  assert.equal(JSON.stringify(report).includes('should not appear'), false);
  assert.equal(report.notCollected.some(item => /IP address/.test(item)), true, 'the file states what it omits');
  assert.equal(report.notCollected.some(item => /timezone/.test(item)), true);
  assert.match(telemetryReportFilename(at), /^chuyen-anh-diagnostics-2026-10-28\.json$/);
  assert.equal(canSendTelemetry(sanitizeTelemetryConsent(null), report.events), false, 'no sending without consent');
  assert.equal(canSendTelemetry(telemetryConsentDecision(true, at), []), false, 'an empty log is not a report');
  assert.equal(canSendTelemetry(telemetryConsentDecision(true, at), report.events), true);

  // ---- Transmission exists in rc5, but only behind a click ----------------------
  assert.match(appScript[1], /id="telemetry-setting"/, 'the switch exists in Settings');
  assert.match(appScript[1], /if \(!state\.telemetryConsent\.enabled\) return;/, 'recording stops without consent');
  assert.equal((appScript[1].match(/await transport\(/g) || []).length, 1,
    'exactly one transport call site exists');
  // Three occurrences, each with one role: the definition in telemetry.js, the single action wrapper in main.js
  // that hands the report to the sender, and the Settings view's send button calling that action.
  assert.equal((appScript[1].match(/sendTelemetryReport\(/g) || []).length, 3,
    'the sender is reached from one place: the Settings send button, through its single action (plus the definition)');
  assert.equal(/setInterval\([^)]*sendTelemetryReport/.test(appScript[1]), false,
    'nothing sends on a timer');
  assert.match(appScript[1], /addEventListener\('click', async event => \{/, 'sending is a click handler');
  assert.match(appScript[1], /credentials: 'omit'/, 'no cookie or credential travels with the report');
  assert.match(TELEMETRY_ENDPOINT, /^https:\/\/[a-z0-9.-]+\/api\/telemetry$/);
  assert.equal(TELEMETRY_MAX_SEND_EVENTS, 50, 'the client cap matches the endpoint cap');
  assert.equal(TELEMETRY_RETENTION_DAYS, 90, 'the stated retention matches the database policy');
  assert.match(appScript[1], /clearTelemetryLog\(storage\)/, 'withdrawing consent erases the log');
  assert.match(TELEMETRY_CONTACT_URL, /^https:\/\/github\.com\/coderunknow\/Chuyen-Anh\/issues$/);
});

test('rc5 round 2: the client scrubber covers fine-grained GitHub tokens, the full Bearer alphabet, every URL user-info form and the redaction order', () => {
  const fineGrained = `github_pat_${'1'.repeat(22)}_${'A'.repeat(59)}`;
  assert.equal(
    scrubTelemetryText(`upload failed for ${fineGrained}`),
    'upload failed for …',
    'a fine-grained GitHub token is redacted'
  );
  assert.equal(
    scrubTelemetryText('Authorization: Bearer +ab~/cdEF9='),
    'Authorization: …',
    'a Bearer credential using the RFC 6750 alphabet (+ / ~ and trailing =) is redacted'
  );
  assert.equal(
    scrubTelemetryText('Authorization: Bearer abc123'),
    'Authorization: …',
    'a Bearer credential shorter than twelve characters is redacted'
  );
  assert.equal(
    scrubTelemetryText('Authorization: Bearer -LeadingHyphen0123'),
    'Authorization: …',
    'a Bearer credential starting with a hyphen is redacted'
  );
  assert.equal(
    scrubTelemetryText('Authorization: Bearer abc-def-ghi'),
    'Authorization: …',
    'a Bearer credential with embedded hyphens is redacted'
  );
  assert.equal(
    scrubTelemetryText('could not reach https://:s3cr3tcredential@localhost/path'),
    'could not reach https://…@localhost/path',
    'URL user-info with an empty username is redacted'
  );
  assert.equal(
    scrubTelemetryText(`fetch failed https://alice:SecretPrefix'***@example.test/`),
    'fetch failed https://…@example.test/',
    'an apostrophe inside URL user-info cannot hide the credential: the secret patterns run before the quote split'
  );
  assert.equal(
    scrubTelemetryText('request failed https://alice-secret@localhost/api'),
    'request failed https://…@localhost/api',
    'URL user-info carrying only a username is redacted'
  );
  assert.equal(
    scrubTelemetryText('request failed https://alice-secret:@localhost/api'),
    'request failed https://…@localhost/api',
    'URL user-info with an empty password is redacted'
  );
  assert.equal(
    scrubTelemetryText('could not reach https://user@[2001:db8::1]:8443/api'),
    'could not reach https://…@[2001:db8::1]:8443/api',
    'URL user-info before an IPv6 authority is redacted'
  );
  assert.equal(
    scrubTelemetryText('path is fine https://example.com/@user'),
    'path is fine https://example.com/@user',
    'an @ in a URL path is not user-info and must not be redacted'
  );
  assert.equal(
    scrubTelemetryText('could not reach https://api.example.test?contact=alice@localhost/path'),
    'could not reach https://api.example.test?contact=alice@localhost/path',
    'an @ in a URL query is not user-info: the real host and query survive intact'
  );
  assert.equal(
    scrubTelemetryText('report https://api.example.test/page#signed-off-by-alice@localhost'),
    'report https://api.example.test/page#signed-off-by-alice@localhost',
    'an @ in a URL fragment is not user-info: the fragment survives intact'
  );
  assert.equal(
    scrubTelemetryText('fetch failed https://alice@team:secret-pass@localhost/api'),
    'fetch failed https://…@localhost/api',
    'nested user-info: the credential runs through the LAST @ (WHATWG URL treats earlier @ as credential data), so the password is redacted too'
  );
  assert.equal(
    scrubTelemetryText('fetch failed https://alice@team:secret-pass@localhost/api?contact=bob@host'),
    'fetch failed https://…@localhost/api?contact=bob@host',
    'nested user-info is redacted while a query email after the authority survives'
  );
});

test('rc5: the diagnostics report is sent once, bounded, and explained when it fails', async () => {
  const at = '2026-10-28T09:00:00.000Z';
  const log = Array.from({ length: 80 }, (_, index) => ({
    at, kind: 'boot', name: `item-${index}`
  }));
  const request = buildTelemetryRequest({
    log,
    appVersion: APP_VERSION,
    environment: { language: 'en', theme: 'dark', viewportWidth: 390, reducedMotion: true, interface: 'modern', userAgent: 'no' }
  });
  assert.equal(request.contract, TELEMETRY_CONTRACT);
  assert.equal(request.events.length, TELEMETRY_MAX_SEND_EVENTS, 'the newest entries only, never the whole log');
  assert.deepEqual(request.environment,
    { language: 'en', theme: 'dark', viewport: 'mobile', reducedMotion: true, interface: 'modern' });
  for (const forbidden of ['consent', 'generatedAt', 'notCollected', 'product']) {
    assert.equal(forbidden in request, false, `${forbidden} is not part of the request`);
  }

  const seen = [];
  const okFetch = async (url, init) => { seen.push({ url, init }); return { status: 202 }; };
  assert.deepEqual(await sendTelemetryReport(request, { fetchImpl: okFetch }),
    { ok: true, status: 202, error: null });
  assert.equal(seen.length, 1, 'one POST per click, no retry');
  assert.equal(seen[0].url, TELEMETRY_ENDPOINT);
  assert.equal(seen[0].init.method, 'POST');
  assert.equal(seen[0].init.credentials, 'omit');
  assert.equal(seen[0].init.cache, 'no-store');
  assert.deepEqual(seen[0].init.headers, { 'Content-Type': 'application/json' });
  const sent = JSON.parse(seen[0].init.body);
  assert.equal(sent.events.length, TELEMETRY_MAX_SEND_EVENTS);
  assert.equal(sent.events.some(item => item.name === 'item-0'), false, 'old entries fall off the front');

  const status = async code => (await sendTelemetryReport(request, { fetchImpl: async () => ({ status: code }) })).error;
  assert.equal(await status(429), 'rate-limited');
  assert.equal(await status(400), 'rejected');
  assert.equal(await status(403), 'rejected');
  assert.equal(await status(413), 'rejected');
  assert.equal(await status(503), 'unavailable');
  assert.equal(await status(0), 'unavailable');
  const thrower = async () => { throw new Error('blocked by the browser'); };
  assert.equal((await sendTelemetryReport(request, { fetchImpl: thrower })).error, 'offline');
  const aborted = async () => { const error = new Error('aborted'); error.name = 'AbortError'; throw error; };
  assert.equal((await sendTelemetryReport(request, { fetchImpl: aborted })).error, 'timeout');
  assert.equal((await sendTelemetryReport({ events: [] }, { fetchImpl: okFetch })).error, 'empty-report');
  assert.equal((await sendTelemetryReport(null, { fetchImpl: okFetch })).ok, false);

  assert.match(telemetrySendMessage({ ok: true }), /Cảm ơn/);
  assert.match(telemetrySendMessage({ ok: false, error: 'rate-limited' }), /10 phút/);
  const offline = telemetrySendMessage({ ok: false, error: 'offline' });
  assert.match(offline, /Nhật ký vẫn còn trên thiết bị/, 'a failed send never claims the log was sent');
  assert.equal(/eyJhbGciOi/.test(html), false, 'the page ships no JWT');
  assert.equal(html.includes('service_role'), false, 'the page names no privileged role');
});

test('every multiple-choice question offers plausible, distinct options', () => {
  const vocabulary = embeddedVocabulary;
  const posTokens = entry => String(entry?.pos ?? '').toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const sharesPos = (a, b) => {
    const right = new Set(posTokens(b));
    return posTokens(a).some(token => right.has(token));
  };
  const field = mode => (mode === MODES.RECOGNITION ? 'meaning' : 'word');
  // Index once: the assertion needs the number of *distinct* same-part-of-speech
  // option texts the implementation can pick from, not the number of entries.
  // The distinct texts are collected per part-of-speech token and per field, and
  // the union for a token set is memoised, because walking every peer of every
  // entry cost ~28 s of the ~7 min this test took on 5.852 rows. The two
  // formulations were compared on all 17.556 entry/mode pairs before the change
  // and agreed on every pair.
  const textsByToken = new Map();
  for (const entry of vocabulary) {
    for (const token of new Set(posTokens(entry))) {
      let bucket = textsByToken.get(token);
      if (!bucket) {
        bucket = { meaning: new Set(), word: new Set() };
        textsByToken.set(token, bucket);
      }
      if (entry.meaning) bucket.meaning.add(normalize(entry.meaning));
      if (entry.word) bucket.word.add(normalize(entry.word));
    }
  }
  const peerTextUnions = new Map();
  const peerTexts = (entry, mode) => {
    const tokens = [...new Set(posTokens(entry))].sort();
    const cacheKey = `${field(mode)}\u0001${tokens.join('\u0002')}`;
    let texts = peerTextUnions.get(cacheKey);
    if (!texts) {
      texts = new Set();
      for (const token of tokens) {
        for (const text of textsByToken.get(token)?.[field(mode)] ?? []) texts.add(text);
      }
      peerTextUnions.set(cacheKey, texts);
    }
    // The answer's own text is in that union, whether it comes from this entry
    // or from a peer that shares the gloss.
    return texts.has(normalize(entry[field(mode)])) ? texts.size - 1 : texts.size;
  };

  // `vocabulary.find` per option scanned the whole deck for every option of every
  // question (~2,4 s of the same run); an id index answers the same question.
  const byId = new Map(vocabulary.map(entry => [entry.id, entry]));
  let statements = 0;
  let clozeStatements = 0;
  for (const entry of vocabulary) {
    const progress = createInitialProgress(entry.id, 0);
    for (const mode of [MODES.RECOGNITION, MODES.RECALL, MODES.CLOZE]) {
      const question = generateQuestion({ vocab: entry, progress, taught: true }, vocabulary, mode);
      if (question.mode !== mode) continue; // cloze needs an example sentence
      if (mode === MODES.CLOZE) clozeStatements += 1;
      statements += 1;
      assert.equal(question.options.length, 4, `${entry.word} must offer four options`);
      assert.equal(question.options.filter(option => option.correct).length, 1);
      assert.equal(question.options.filter(option => option.id === entry.id).length, 1);

      const texts = question.options.map(option => normalize(option.text));
      assert.equal(new Set(texts).size, 4, `${entry.word} repeated an option text`);
      // The dataset holds entries that share one gloss; none of them may become the answer.
      // rc7: a recognition option prints the gloss with the prompt word
      // masked out of it; every other mode's correct option is the raw field.
      assert.equal(question.options.find(option => option.id === entry.id).text,
        mode === MODES.RECOGNITION ? maskAnswerInPrompt(entry.meaning, entry.word) : entry[field(mode)]);

      const options = question.options.filter(option => option.id !== entry.id)
        .map(option => byId.get(option.id));
      // Same part of speech whenever the dataset has enough peers; otherwise the
      // remaining slots fall back instead of leaving the question short.
      const expectedSamePos = Math.min(3, peerTexts(entry, mode));
      const actualSamePos = options.filter(option => sharesPos(option, entry)).length;
      assert.equal(actualSamePos, expectedSamePos,
        `${entry.word} (${entry.pos}, ${mode}) used ${actualSamePos} same-POS distractors, expected ${expectedSamePos}`);
    }
  }
  // rc7: the recorded loanword glosses that are their own headword keep only
  // the flashcard path, so recognition/recall are generated for every other word.
  const unaskable = vocabulary.filter(entry => glossEqualsWord(entry) || !glossPromptUsable(entry)).length;
  assert.ok(statements >= (vocabulary.length - unaskable) * 2, `expected recognition and recall for every askable word, generated ${statements}`);
  assert.ok(clozeStatements >= 1, 'the record that has an example sentence must still be asked as cloze');
});

test('every generated mode keeps prompt, answer and options bound to its own record', () => {
  // 5,852 records x 6 requested learning modes. This
  // checks application/data association; it is not a dictionary review.
  let generated = 0;
  let cloze = 0;
  for (const entry of embeddedVocabulary) {
    const snapshot = structuredClone(entry);
    const progress = createInitialProgress(entry.id, 0);
    for (const requested of Object.values(MODES)) {
      const question = generateQuestion({ vocab: entry, progress }, embeddedVocabulary, requested);
      generated += 1;
      const correct = question.options === null ? [] : question.options.filter(option => option.correct).map(option => [option.id, option.text]);
      if (requested === MODES.CLOZE && !entry.examples?.length) {
        // Documented fallback: cloze needs an example sentence.
        assert.equal(question.mode, MODES.RECOGNITION, `${entry.id} cloze fallback`);
      }
      if (question.unavailable) {
        // rc7: a directly requested mode may be refused ungraded (a degenerate
        // or unblankable record); it is bound to its record and offers nothing.
        assert.equal(question.id, entry.id, `${entry.id} unavailable id`);
        assert.deepEqual(question.options, [], `${entry.id} unavailable options`);
        assert.ok(question.unavailableReason, `${entry.id} unavailable reason`);
      } else if (question.mode === MODES.RECOGNITION) {
        assert.equal(question.prompt, entry.word, `${entry.id} recognition prompt`);
        assert.equal(question.answer, entry.meaning, `${entry.id} recognition answer`);
        // rc7: the printed correct option is the gloss with the prompt word
        // masked out; `answer` above keeps the recorded gloss for feedback.
        assert.deepEqual(correct, [[entry.id, maskAnswerInPrompt(entry.meaning, entry.word)]], `${entry.id} recognition option`);
      } else if (question.mode === MODES.RECALL) {
        assert.equal(question.prompt, maskAnswerInPrompt(entry.meaning, entry.word), `${entry.id} recall prompt`);
        assert.equal(question.answer, entry.word, `${entry.id} recall answer`);
        assert.deepEqual(correct, [[entry.id, entry.word]], `${entry.id} recall option`);
      } else if (question.mode === MODES.SPELLING) {
        assert.equal(question.prompt, maskAnswerInPrompt(entry.meaning, entry.word), `${entry.id} spelling prompt`);
        assert.equal(question.answer, entry.word, `${entry.id} spelling answer`);
        assert.equal(question.options, null, `${entry.id} spelling options`);
      } else if (question.mode === MODES.CLOZE) {
        assert.equal(question.answer, entry.word, `${entry.id} cloze answer`);
        assert.deepEqual(question.example, entry.examples[0], `${entry.id} cloze example`);
        assert.deepEqual(correct, [[entry.id, entry.word]], `${entry.id} cloze option`);
        cloze += 1;
      } else if (question.mode === MODES.FILL_VI) {
        assert.equal(question.prompt, entry.word, `${entry.id} fill-vi prompt`);
        assert.equal(question.answer, entry.meaning, `${entry.id} fill-vi answer`);
        assert.equal(question.options, null, `${entry.id} fill-vi options`);
        assert.equal(question.exercise, 'fill_vi', `${entry.id} fill-vi exercise id`);
      } else {
        assert.equal(question.mode, MODES.FLASHCARD, `${entry.id} mode`);
        assert.equal(question.prompt, entry.word, `${entry.id} flashcard prompt`);
        assert.equal(question.answer, entry.meaning, `${entry.id} flashcard answer`);
        assert.equal(question.selfAssess, true, `${entry.id} flashcard self-assessment`);
      }
    }
    assert.deepEqual(entry, snapshot, `${entry.id} was mutated while generating questions`);
  }
  assert.equal(generated, embeddedVocabulary.length * 6);
  assert.equal(cloze, 1, 'only the record with an example sentence is asked as cloze');
});

test('cloze options never repeat a word already printed in the sentence', () => {
  const fixture = [
    { id: 'a', word: 'Menial', pos: 'adj', meaning: 'tầm thường', examples: [{ en: 'He was tired of doing menial work all day.', vi: '' }] },
    { id: 'b', word: 'Tired', pos: 'adj', meaning: 'mệt mỏi' },
    { id: 'c', word: 'Work', pos: 'n', meaning: 'công việc' },
    { id: 'd', word: 'Day', pos: 'n', meaning: 'ngày' },
    { id: 'e', word: 'Lucid', pos: 'adj', meaning: 'rõ ràng' },
    { id: 'f', word: 'Gauge', pos: 'v', meaning: 'đo lường' },
    { id: 'g', word: 'Opaque', pos: 'adj', meaning: 'mờ đục' }
  ];
  for (let attempt = 0; attempt < 40; attempt += 1) {
    const question = generateQuestion({ vocab: fixture[0], progress: createInitialProgress('a', 0), taught: true }, fixture, MODES.CLOZE);
    assert.match(question.prompt, /_____/);
    const texts = question.options.map(option => normalize(option.text));
    assert.equal(texts.includes('tired'), false, '"tired" is printed in the sentence');
    assert.equal(texts.includes('work'), false, '"work" is printed in the sentence');
    assert.equal(texts.includes('day'), false, '"day" is printed in the sentence');
    assert.equal(texts.includes('menial'), true);
    assert.equal(new Set(texts).size, question.options.length);
  }
});

test('each failed card gets its own retry, retaining the original queue order', () => {
  const queue = vocab.map(entry => ({ vocab: entry, progress: createInitialProgress(entry.id, 0) }));
  const originals = [...queue];
  originals.forEach(item => assert.equal(app.queuePractice(queue, item), true));
  assert.deepEqual(queue.map(item => item.vocab.id), ['1', '2', '3', '1', '2', '3']);
  assert.ok(queue.slice(3).every(item => item.practice));
  assert.ok(originals.every(item => !item.practice));
});

// ---------------------------------------------------------------------------
// "Học cấp tốc" — the sprint must learn the requested vocabulary volume faster,
// never by quietly teaching fewer words. These tests fail if a hidden cap such
// as the historical SPRINT_SIZE = 7 returns.
// ---------------------------------------------------------------------------

const sprintPool = Array.from({ length: 30 }, (_, index) => ({
  id: String(index + 1),
  word: `Word ${index + 1}`,
  pos: index % 2 ? 'adj' : 'n',
  meaning: `nghĩa ${index + 1}`,
  examples: []
}));

function sprintProgress(entries, now, nextReviewFor = index => now + index * 1000) {
  const progress = {};
  entries.forEach((entry, index) => {
    progress[entry.id] = createInitialProgress(entry.id, nextReviewFor(index));
  });
  return progress;
}

test('a study sprint queues the configured session size instead of a hidden seven-word cap', () => {
  const now = Date.parse('2026-10-20T00:00:00Z');
  const progress = sprintProgress(sprintPool, now);

  const sprint = selectSprintSession(sprintPool, progress, { size: 20, now });
  assert.equal(sprint.length, 20, '20 requested words over a 30-word pool must queue 20, not 7');
  assert.deepEqual(sprint.map(item => item.vocab.id), sprintPool.slice(0, 20).map(entry => entry.id),
    'the deterministic priority order is preserved');
  assert.equal(new Set(sprint.map(item => item.vocab.id)).size, 20, 'no word is queued twice');

  // The same settings must not produce a smaller lesson just because it is a sprint.
  const mixed = selectSession(sprintPool, progress, { size: 20, mode: 'mixed', now });
  assert.equal(sprint.length, mixed.length,
    'a sprint and a mixed session with the same settings queue the same volume');

  // The size is a real parameter, not a constant with a 7 baked in.
  assert.equal(selectSprintSession(sprintPool, progress, { size: 7, now }).length, 7,
    'an explicitly requested 7-word session is still 7');
  assert.equal(selectSprintSession(sprintPool, progress, { size: 10, now }).length, 10);
  assert.equal(selectSprintSession(sprintPool, progress, { size: 50, now }).length, 30,
    'a target larger than the pool queues the whole pool');
  assert.equal(selectSprintSession(sprintPool, progress, { now }).length, DEFAULT_PREFS.sessionSize,
    'the default target is the learner-configured session size');
  assert.equal(sprintEligibleCount(sprintPool, progress), 30);
});

test('a study sprint ranks due, weak, learning, new, review and mastered cards deterministically', () => {
  const now = Date.parse('2026-10-20T00:00:00Z');
  const entries = [
    { id: 'w1', word: 'W1', pos: 'adj', meaning: 'm1' },
    { id: 'w2', word: 'W2', pos: 'adj', meaning: 'm2' },
    { id: 'l1', word: 'L1', pos: 'v', meaning: 'm3' },
    { id: 'w3', word: 'W3', pos: 'adj', meaning: 'm4' },
    { id: 'n1', word: 'N1', pos: 'n', meaning: 'm5' },
    { id: 'n2', word: 'N2', pos: 'n', meaning: 'm6' },
    { id: 'r1', word: 'R1', pos: 'n', meaning: 'm7' },
    { id: 'm1', word: 'M1', pos: 'n', meaning: 'm8' }
  ];
  const progress = {
    w1: { ...createInitialProgress('w1'), state: STATES.WEAK, wrongCount: 1, nextReview: now - 500 },
    w2: { ...createInitialProgress('w2'), state: STATES.WEAK, wrongCount: 9, nextReview: now - 400 },
    l1: { ...createInitialProgress('l1'), state: STATES.LEARNING, correctCount: 1, nextReview: now - 300 },
    w3: { ...createInitialProgress('w3'), state: STATES.WEAK, wrongCount: 7, nextReview: now + 5000 },
    n1: { ...createInitialProgress('n1'), nextReview: now + 100 },
    n2: { ...createInitialProgress('n2'), nextReview: now + 200 },
    r1: { ...createInitialProgress('r1'), state: STATES.REVIEW, correctCount: 4, nextReview: now + 1000 },
    m1: { ...createInitialProgress('m1'), state: STATES.MASTERED, correctCount: 9, nextReview: now + 2000 }
  };

  const order = selectSprintSession(entries, progress, { size: 8, now }).map(item => item.vocab.id);
  assert.deepEqual(order, ['w1', 'w2', 'l1', 'w3', 'n1', 'n2', 'r1', 'm1'],
    'due cards come first (weak before learning), then weak, new, review and mastered');
  assert.deepEqual(selectSprintSession(entries, progress, { size: 3, now }).map(item => item.vocab.id),
    ['w1', 'w2', 'l1'], 'a small target keeps the same priority prefix');
  assert.deepEqual(selectSprintSession(entries, progress, { size: 8, now }), selectSprintSession(entries, progress, { size: 8, now }),
    'the sprint order is deterministic across calls');

  const masteredOnly = { m1: { ...createInitialProgress('m1'), state: STATES.MASTERED, correctCount: 9, nextReview: now + 2000 } };
  assert.deepEqual(selectSprintSession(entries, masteredOnly, { size: 5, now }).map(item => item.vocab.id), ['m1'],
    'mastered cards are still reachable instead of producing an empty session');
});

test('a study sprint handles small pools, unknown ids and an empty pool without inventing words', () => {
  const now = Date.parse('2026-10-20T00:00:00Z');
  const small = sprintPool.slice(0, 5);
  const progress = sprintProgress(small, now);
  const queued = selectSprintSession(small, progress, { size: 20, now });
  assert.equal(queued.length, 5, 'a pool smaller than the target queues exactly the pool');
  assert.deepEqual(queued.map(item => item.vocab.id), ['1', '2', '3', '4', '5']);

  const stale = { ...progress, gone: { ...createInitialProgress('gone'), state: STATES.WEAK, wrongCount: 3, nextReview: now - 1 } };
  assert.equal(selectSprintSession(small, stale, { size: 20, now }).length, 5,
    'progress for an id that is no longer in the vocabulary is ignored');
  assert.equal(sprintEligibleCount(small, stale), 5);

  assert.deepEqual(selectSprintSession(small, progress, { size: 0, now }), [], 'a zero target queues nothing');
  assert.deepEqual(selectSprintSession([], {}, { size: 20, now }), [], 'an empty pool queues nothing');
  assert.deepEqual(selectSprintSession(small, {}, { size: 20, now }), [], 'no stored progress means no eligible card');
  assert.equal(selectSprintSession(small, progress, { size: Number.NaN, now }).length, 0,
    'an invalid target is not treated as "unlimited"');
});

test('exam grading never turns an unverified answer key into a confident grade', () => {
  const choice = {
    id: 'q1', prompt: 'Choose the correct option', responseType: 'choice', sourceLine: 1,
    options: [{ id: 'choice-A', label: 'A', text: 'alpha' }, { id: 'choice-B', label: 'B', text: 'beta' }], flags: []
  };
  const blank = { id: 'q2', prompt: 'Fill in blank 2', responseType: 'text', options: [], sourceLine: 2, flags: [] };
  const key = (overrides = {}) => ({ questionId: 'q1', verificationStatus: 'source_transcription_unverified', candidates: ['choice-A'], acceptedAlternatives: [], normalization: 'choice-id', sources: [{ kind: 'transcription', locator: 'answer line 1' }], limitations: [], ...overrides });

  // A question without a stored key is ungraded and says why. It is never
  // scored against a runtime guess (issues #75/#77).
  assert.equal(getQuestionVerification(choice).status, 'missing_answer');
  assert.equal(getQuestionVerification(choice).confidence, 'VERY_LOW');
  assert.equal(getQuestionVerification(choice).scorable, false);
  const fallbackGraded = gradeExamQuestion(choice, 'choice-A');
  assert.equal(fallbackGraded.result, 'ungraded');
  assert.equal(fallbackGraded.reason, 'no-source-answer');
  assert.equal(fallbackGraded.provisional, true);
  assert.equal(fallbackGraded.confidence, 'VERY_LOW');
  assert.equal(fallbackGraded.officialAnswer, null, 'an unknown key is never echoed as an official answer');
  const unanswered = gradeExamQuestion(choice, '');
  assert.equal(unanswered.result, 'ungraded');
  assert.equal(unanswered.reason, 'no-source-answer', 'an ungraded item reports why before it reports an empty answer');
  assert.equal(gradeExamQuestion(choice, '', key()).reason, 'unanswered');

  const provisional = gradeExamQuestion(choice, 'choice-A', key());
  assert.equal(provisional.result, 'correct');
  assert.equal(provisional.provisional, true, 'a reposted transcription remains provisional');
  assert.equal(gradeExamQuestion(choice, 'choice-B', key()).result, 'incorrect');
  const official = gradeExamQuestion(choice, 'choice-A', key({ verificationStatus: 'official_verified' }));
  assert.equal(official.result, 'correct');
  assert.equal(official.provisional, false);
  assert.equal(getQuestionVerification(choice, key({ verificationStatus: 'pending' })).status, 'missing_answer',
    'an undefined status is treated as no usable key, never as verified or inferred');
  const listeningFallback = gradeExamQuestion({ ...choice, flags: ['listening-audio-unavailable'] }, 'choice-A', key());
  assert.equal(listeningFallback.result, 'correct',
    'listening without audio uses provisional key/transcript fallback in rc8');
  assert.equal(listeningFallback.provisional, true);
  assert.equal(listeningFallback.confidence, 'VERY_LOW');
  assert.ok(listeningFallback.limitations.includes('listening-audio-unavailable'));
});

test('exported exam results report exactly what the learner did and what could be graded', () => {
  const record = {
    id: '2023/dak-lak/so', year: 2023, province: 'Đắk Lắk', unit: 'so',
    unitLabel: 'Sở GD&ĐT Đắk Lắk', source: 'https://example.test/de-thi',
    assets: [{ type: 'pdf', sha256: 'a'.repeat(64) }], contentSha256: 'b'.repeat(64),
    quality: 'PDF-text', note: 'Bản chép tham khảo, chưa đối chiếu từng câu.',
    answers: 'Chưa lấy được đáp án riêng', markdown: 'x'.repeat(6000)
  };
  const questions = [
    { id: 'q1', prompt: 'Choose the correct option', responseType: 'choice', sourceLine: 1, options: [{ id: 'choice-A', label: 'A', text: 'alpha' }, { id: 'choice-B', label: 'B', text: 'beta' }], flags: [] },
    { id: 'q2', prompt: 'Fill in blank 2', responseType: 'text', options: [], sourceLine: 2, flags: [] },
    { id: 'q3', prompt: 'Fill in blank 3', responseType: 'text', options: [], sourceLine: 3, flags: [] }
  ];
  const session = createExamPracticeSession(record.id, questions, 4000);
  assert.equal(recordExamPracticeResponse(session, 'q1', 'choice-B'), true);
  assert.equal(recordExamPracticeResponse(session, 'q1', 'Z'), false, 'an option that does not exist is rejected');
  assert.equal(recordExamPracticeResponse(session, 'q2', '  resilient  '), true);
  const submitted = submitExamPractice(session, 5000);
  assert.deepEqual(submitted, { total: 3, answered: 2, unanswered: 1 });

  const keys = [
    { questionId: 'q1', verificationStatus: 'source_transcription_unverified', candidates: ['choice-B'], acceptedAlternatives: [], normalization: 'choice-id', sources: [{ kind: 'transcription', locator: 'answer line 1' }], limitations: [] },
    { questionId: 'q2', verificationStatus: 'user_confirmed', candidates: ['resilient'], acceptedAlternatives: [], normalization: 'case-whitespace', sources: [{ kind: 'user-correction', locator: 'checked by learner' }], limitations: [] }
  ];
  const result = buildExamResultJson(session, record, keys, [], { now: 6000 });
  assert.equal(result.app, 'Chuyên Anh');
  assert.equal(result.version, APP_VERSION, 'the result carries the application version');
  // Not a typed release literal: that made every version bump a test edit and passed
  // either way. The binding that can actually break is page-vs-sources, so that is
  // what is checked (a stale index.html after a bump in src/ is the real failure).
  assert.equal(APP_VERSION, declaredVersion(),
    'the built page reports the version src/app/core/constants.js declares');
  assert.equal(result.schemaVersion, '2.0.0');
  assert.equal(result.summary.total, 3);
  // q3 has no stored answer key, so it is excluded from the denominator instead
  // of being counted as a wrong answer (issue #75).
  assert.equal(result.summary.scorableTotal, 2);
  assert.equal(result.summary.denominator, 2);
  assert.equal(result.summary.ungradeable, 1);
  assert.equal(result.summary.coveragePercentage, 66.7);
  assert.equal(result.summary.answered, 2);
  assert.equal(result.summary.graded, 2);
  assert.equal(result.summary.correct, 2);
  assert.equal(result.summary.earnedPoints, 2);
  assert.equal(result.summary.ungraded, 1);
  assert.equal(result.summary.percentage, 100);
  // rc9 fix round (DA-06): an answered-versus-graded ratio no longer shares a
  // payload with the paper percentage; completion and accuracy are separate.
  assert.equal('answeredPercentage' in result.summary, false);
  assert.equal(result.summary.completionPercentage, 100, 'every scorable item was answered');
  assert.equal(result.summary.gradedPercentage, 100, 'both graded items were right');
  assert.equal(result.summary.officialScore, null, 'an application-calculated score is never labelled official');
  assert.equal(result.questions[0].response, 'choice-B');
  assert.equal(result.questions[1].response, '  resilient  ', 'the stored response is unchanged');
  assert.deepEqual(result.results.map(item => item.result), ['correct', 'correct', 'ungraded']);
  assert.equal(result.provenance.source, record.source);
  assert.equal(result.attempt.gradingPolicy, 'scorable-only-v2');
  assert.deepEqual(JSON.parse(JSON.stringify(result)), result, 'the result survives a JSON round trip');

  assert.equal(examResultFilename(result), 'ket-qua-2023-dak-lak-so-1970-01-01.json');
  const unicodeRecord = { ...record, id: '2026/hue/chuyên-khoa-học-huế' };
  const unicodeName = examResultFilename({ ...result, exam: { ...result.exam, id: unicodeRecord.id } });
  assert.match(unicodeName, /^ket-qua-2026-hue-[a-z0-9-]+-1970-01-01\.json$/,
    'a Vietnamese source id becomes a stable ASCII-safe download name');
  assert.equal(/[^a-z0-9.-]/.test(unicodeName), false, 'no separator, accent or space can reach the filename');
});

test('a sprint hand-off happens only after a correct first-pass answer', () => {
  // The hand-off replaces a fixed 1.6 s dwell timer. It must stay narrow: the
  // learner is never carried past a mistake, a corrective retry or a
  // self-assessment, and no other flow gains the behaviour.
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, practice: false }), true);
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, practice: true }), false,
    'a corrective retry keeps its own feedback on screen');
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: false, practice: false }), false,
    'a wrong answer must never advance itself');
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, practice: false, revealed: true }), false,
    'a self-assessed turn keeps its panel');
  for (const mode of ['mixed', 'due', 'weak', 'new', 'favorites', 'random', undefined, null]) {
    assert.equal(shouldHandOffImmediately({ mode, correct: true, practice: false }), false,
      `only the sprint hands off immediately, not ${mode}`);
  }
  assert.equal(shouldHandOffImmediately({}), false, 'an empty call decides nothing');
  assert.equal(shouldHandOffImmediately(), false);
});

test('a sprint asks each word at the retrieval level the learner has demonstrated', () => {
  // The ladder replaces the attempt-count rotation inside the sprint only. A new
  // word keeps recognition because it is introduced immediately before this
  // question; a weak word steps back because its last graded answer was wrong.
  const state = (name, extra = {}) => ({ ...createInitialProgress('x', 0), state: name, ...extra });
  assert.deepEqual(RETRIEVAL_LADDER, [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING]);
  assert.equal(sprintRetrievalDemand(state(STATES.NEW)), MODES.RECOGNITION);
  assert.equal(sprintRetrievalDemand(state(STATES.WEAK, { wrongCount: 4 })), MODES.RECOGNITION,
    'a word whose last answer was wrong gets the supported level back');
  assert.equal(sprintRetrievalDemand(state(STATES.LEARNING, { correctCount: 1, streak: 1 })), MODES.RECALL,
    'a word answered correctly once must be produced, not merely recognised');
  assert.equal(sprintRetrievalDemand(state(STATES.REVIEW, { streak: 2 })), MODES.RECALL);
  assert.equal(sprintRetrievalDemand(state(STATES.REVIEW, { streak: 3 })), MODES.SPELLING);
  assert.equal(sprintRetrievalDemand(state(STATES.MASTERED)), MODES.SPELLING);
  assert.equal(sprintRetrievalDemand(null), MODES.RECOGNITION, 'a missing record is treated as unsupported');
  assert.equal(sprintRetrievalDemand(state(STATES.LEARNING)), sprintRetrievalDemand(state(STATES.LEARNING)),
    'the demand is deterministic for the same record');
});

test('a consolidation is required only when the first pass was not a produced answer', () => {
  assert.equal(needsConsolidationTurn({ correct: true, demand: MODES.RECOGNITION }), true);
  assert.equal(needsConsolidationTurn({ correct: true, demand: MODES.RECALL }), true);
  assert.equal(needsConsolidationTurn({ correct: true, demand: MODES.SPELLING }), false,
    'a word already produced correctly needs no reminder');
  assert.equal(needsConsolidationTurn({ correct: false, demand: MODES.SPELLING }), true,
    'a miss always needs the delayed retrieval, even at the hardest level');
  assert.equal(needsConsolidationTurn({ correct: false, demand: MODES.RECOGNITION }), true);
  assert.equal(needsConsolidationTurn({ correct: true, demand: MODES.RECOGNITION, practice: true }), false,
    'a corrective retry never spawns another turn');
  assert.equal(needsConsolidationTurn({ correct: true, demand: MODES.RECOGNITION, consolidation: true }), false,
    'a consolidation cannot re-queue itself');

  assert.equal(consolidationDemand({ correct: true, demand: MODES.RECOGNITION }), MODES.RECALL,
    'a recognised word is checked by recall next time');
  assert.equal(consolidationDemand({ correct: true, demand: MODES.RECALL }), MODES.SPELLING);
  assert.equal(consolidationDemand({ correct: true, demand: MODES.SPELLING }), MODES.SPELLING,
    'the ladder has a ceiling instead of inventing a harder format');
  assert.equal(consolidationDemand({ correct: false, demand: MODES.RECOGNITION }), MODES.RECALL);
  assert.equal(consolidationDemand({ correct: false, demand: MODES.RECALL }), MODES.RECALL);
  assert.equal(consolidationDemand({ correct: false, demand: MODES.SPELLING }), MODES.SPELLING,
    'a miss is never re-checked at an easier level than the one that failed');
  assert.equal(consolidationDemand(), MODES.RECALL, 'an unknown demand falls back to recall');
});

test('a consolidation is inserted after the gap, bounded to once per word and never practice', () => {
  const items = Array.from({ length: 6 }, (_, index) => ({
    vocab: sprintPool[index],
    progress: createInitialProgress(sprintPool[index].id, 0)
  }));
  const session = [...items];
  assert.equal(SPRINT_CONSOLIDATION_GAP, 3);
  assert.equal(queueConsolidation(session, items[0], MODES.RECALL), true);
  assert.equal(session.length, 7);
  assert.deepEqual(session.slice(1, 4).map(item => item.vocab.id), ['2', '3', '4'],
    'three other cards sit between the first pass and its consolidation');
  assert.equal(session[4].consolidation, true);
  assert.equal(session[4].demand, MODES.RECALL);
  assert.equal(session[4].scheduledAfter, 3);
  assert.equal(session[0], items[0], 'the current card is not moved');
  assert.equal(queueConsolidation(session, items[0], MODES.RECALL), false, 'one consolidation per word');
  assert.equal(app.queuePractice(session, session[4]), false, 'a consolidation is never turned into practice');
  assert.equal(queueConsolidation(session, { vocab: sprintPool[6], progress: createInitialProgress('7', 0) }, MODES.RECALL), false,
    'an item that is not in the queue cannot schedule a turn');

  const shortItem = { vocab: sprintPool[7], progress: createInitialProgress('8', 0) };
  const short = [shortItem, items[1]];
  assert.equal(queueConsolidation(short, shortItem, MODES.SPELLING), true);
  assert.equal(short[2].scheduledAfter, 1, 'a short queue waits until the end instead of dropping the check');
  assert.equal(short[2].demand, MODES.SPELLING);

  const retryItem = { vocab: sprintPool[9], progress: createInitialProgress('10', 0) };
  const withRetry = [retryItem, { vocab: sprintPool[1], progress: createInitialProgress('2', 0) },
    { vocab: sprintPool[0], progress: createInitialProgress('1', 0), practice: true }];
  assert.equal(queueConsolidation(withRetry, retryItem, MODES.RECALL), true);
  assert.equal(withRetry[2].consolidation, true, 'the check goes ahead of the trailing retry');
  assert.equal(withRetry[3].practice, true, 'the retry keeps its promise to come after the other cards');

  assert.equal(sprintTurnBudget(20), 60);
  assert.equal(sprintTurnBudget('10'), 30);
  assert.equal(sprintTurnBudget(Number.NaN), 0);
  assert.equal(sprintTurnBudget(0), 0);
});

test('a sprint cannot exceed three turns per word, however badly it goes', () => {
  // Worst case: every first pass is missed, so every word queues both a corrective
  // retry and a delayed check. The queue model must still stop at three turns per
  // word - the hard cap that keeps "more turns" from becoming "endless session".
  const size = 5;
  const items = Array.from({ length: size }, (_, index) => ({
    vocab: sprintPool[index],
    progress: createInitialProgress(sprintPool[index].id, 0)
  }));
  const session = [...items];
  const perWord = new Map();
  let turns = 0;
  while (session.length) {
    assert.ok(turns < 100, 'the queue drained without repeating a word');
    const item = session[0];
    turns += 1;
    perWord.set(item.vocab.id, (perWord.get(item.vocab.id) || 0) + 1);
    if (!item.practice && !item.consolidation) {
      const demand = MODES.RECOGNITION;
      assert.equal(app.queuePractice(session, item), true, 'a miss still queues its retry');
      assert.equal(needsConsolidationTurn({ correct: false, demand }), true);
      assert.equal(queueConsolidation(session, item, consolidationDemand({ correct: false, demand })), true);
    } else {
      // A retry or a check is terminal: it cannot add another turn for the word.
      assert.equal(app.queuePractice(session, item), false);
      assert.equal(queueConsolidation(session, item, MODES.SPELLING), false);
    }
    session.shift();
  }
  assert.equal(turns, size * 3);
  assert.equal(turns <= sprintTurnBudget(size), true);
  assert.deepEqual([...perWord.values()], Array(size).fill(3), 'each word is asked exactly three times');
});

test('a sprint hand-off never skips a consolidation, a retry or a self-assessment', () => {
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, practice: false, consolidation: false }), true);
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, consolidation: true }), false,
    'a consolidation keeps its panel so the delayed recall is actually shown');
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, practice: true }), false);
  assert.equal(shouldHandOffImmediately({ mode: 'sprint', correct: true, revealed: true }), false);
  assert.equal(shouldHandOffImmediately({ mode: 'mixed', correct: true }), false);
});

test('a sprint consolidation never mutates the record or the first-look decision', () => {
  const record = { ...createInitialProgress('1', 0), state: STATES.NEW };
  const snapshot = JSON.stringify(record);
  const item = { vocab: sprintPool[0], progress: record, consolidation: true, demand: MODES.RECALL, taught: true };
  assert.equal(needsFirstLook(item), false, 'a consolidation is not re-introduced');
  assert.equal(JSON.stringify(record), snapshot, 'deciding what to ask writes nothing');
  const practiceItem = { vocab: sprintPool[0], progress: record, practice: true, taught: true };
  assert.equal(needsFirstLook(practiceItem), false);
});

test('the consolidation summary and sprint banner are translated without leftover Vietnamese', () => {
  assert.equal(translateUiText('Củng cố: 9 đúng · 1 chưa đúng / 10 lượt, kiểm tra lại sau vài thẻ khác. Không tính vào độ chính xác lần đầu hay lịch ôn.', 'en'),
    'Consolidation: 9 correct · 1 not correct / 10 turns, checked after a few other cards. Not included in first-pass accuracy or the review schedule.');
  assert.equal(translateUiText('Củng cố · Gợi nhớ ngược · adj', 'en'), 'Consolidation · Reverse recall · adj');
  assert.equal(translateUiText('Củng cố đạt: bạn đã nhớ lại từ này sau vài thẻ khác. Lịch ôn và độ chính xác lần đầu được giữ nguyên.', 'en'),
    'Consolidation passed: you recalled this word after a few other cards. The review schedule and first-pass accuracy are unchanged.');
  assert.equal(translateUiText('Củng cố chưa đạt: lịch ôn vẫn theo lần trả lời đầu tiên; từ sẽ gặp lại khi đến hạn.', 'en'),
    'Consolidation not passed: the schedule still follows your first answer, and the word returns when due.');
});

test('the retired dwell timer is gone rather than re-tuned', async () => {
  const app = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.equal(app.includes('SPRINT_AUTO_ADVANCE_MS'), false, 'no fixed dwell constant may return');
  assert.equal(/setTimeout\(\s*\(\)\s*=>\s*\{?\s*advanceCard/.test(app), false,
    'the card change must not be scheduled on a timer');
  assert.equal(app.includes('handoff-strip'), true, 'the answer is carried onto the next card');
});

test('the sprint and session headers translate without leaking Vietnamese fragments', () => {
  assert.equal(translateUiText('Phiên nhanh · 10 từ đã xếp · 3 lượt còn lại', 'en'),
    'Quick session · 10 words queued · 3 turns left');
  assert.equal(translateUiText('Học cấp tốc · 10 từ đã xếp · 10 lượt còn lại', 'en'),
    'Study sprint · 10 words queued · 10 turns left');
  assert.equal(translateUiText('Học cấp tốc · 10 từ / phiên', 'en'), 'Study sprint · 10 words / session');
  assert.equal(translateUiText('913 từ đủ điều kiện · xếp 10 · 10 đến hạn · 2 từ yếu', 'en'),
    '913 eligible words · 10 queued · 10 due · 2 weak');
  assert.equal(translateUiText('Phiên nhanh · 1 từ đã xếp · 1 lượt còn lại', 'en'),
    'Quick session · 1 word queued · 1 turn left', 'counts agree in the singular');
  assert.equal(translateUiText('Học cấp tốc · 10 từ / phiên', 'vi'), 'Học cấp tốc · 10 từ / phiên');
});

// The speed benchmark only means something if both builds really did the same
// work. Those invariants live in a dependency-free module so CI can assert them
// without Playwright or a browser; a run that breaks one must fail loudly.
const { createRequire } = await import('node:module');
const benchRequire = createRequire(import.meta.url);
const { validateResult, BenchmarkContractError, median } = benchRequire('./benchmark-contract.cjs');

const benchmarkWords = ['Adversity', 'tỉ mỉ, kỹ lưỡng', 'sự mơ hồ, tính đa nghĩa', 'Deteriorate',
  'làm trầm trọng thêm', 'sự chênh lệch, bất nhất', 'Constraint', 'Scrutinize', 'Pervasive', 'Eloquent'];

function benchmarkResult(overrides = {}) {
  // Each flow has its own valid workload: the sprint adds one delayed retrieval per
  // word, so a standard fixture must not inherit the sprint's counts.
  const sprint = (overrides.flow || 'sprint') !== 'standard';
  return {
    app: 'index.html',
    flow: 'sprint',
    thinkMs: 600,
    reactionMs: 450,
    rounds: 3,
    elapsedMs: 9000,
    elapsedMsAllRounds: [9000, 9000, 9000],
    gradedTurns: 10,
    practiceTurns: 1,
    consolidationTurns: sprint ? 10 : 0,
    wordsCompleted: 10,
    wrongAt: 3,
    wordOrder: [...benchmarkWords],
    consolidationOrder: sprint ? [...benchmarkWords] : [],
    handoffSamples: sprint ? 9 : 0,
    continueSamples: sprint ? 12 : 11,
    meanFeedbackLatencyMs: 5,
    meanHandoffLatencyMs: sprint ? 11 : null,
    meanContinueLatencyMs: 7,
    pageErrors: [],
    ...overrides
  };
}

function rejectsBenchmark(result, options, pattern) {
  assert.throws(() => validateResult(result, options), (error) => {
    assert.ok(error instanceof BenchmarkContractError, `expected a contract error, got ${error}`);
    assert.match(error.message, pattern);
    return true;
  });
}

test('the benchmark accepts a complete, valid run and reports the median of its rounds', () => {
  const result = benchmarkResult({ elapsedMs: 9000, elapsedMsAllRounds: [9500, 9000, 8750] });
  assert.equal(median(result.elapsedMsAllRounds), 9000);
  assert.equal(validateResult(result, { flow: 'sprint', thinkMs: 600, reactionMs: 450, rounds: 3 }), result);
});

test('the benchmark rejects runs that did less work than the fixed workload', () => {
  rejectsBenchmark(benchmarkResult({ gradedTurns: 9, wordOrder: benchmarkWords.slice(0, 9), wordsCompleted: 9 }),
    { rounds: 3 }, /gradedTurns was 9, expected 10/);
  rejectsBenchmark(benchmarkResult({ practiceTurns: 0 }), { rounds: 3 }, /practiceTurns was 0, expected 1/);
  rejectsBenchmark(benchmarkResult({ practiceTurns: 2 }), { rounds: 3 }, /practiceTurns was 2, expected 1/);
  rejectsBenchmark(benchmarkResult({ consolidationTurns: 9, consolidationOrder: benchmarkWords.slice(0, 9) }),
    { rounds: 3 }, /consolidationTurns was 9, expected 10/);
  rejectsBenchmark(benchmarkResult({ consolidationOrder: [...benchmarkWords.slice(0, 9), benchmarkWords[0]] }),
    { rounds: 3 }, /a word was consolidated twice/);
  rejectsBenchmark(benchmarkResult({ consolidationOrder: [...benchmarkWords.slice(0, 9), 'not a planned word'] }),
    { rounds: 3 }, /not a planned word was consolidated without being graded on the first pass/);
  rejectsBenchmark(benchmarkResult({ consolidationOrder: undefined }), { rounds: 3 },
    /consolidationOrder is missing/);
  rejectsBenchmark(benchmarkResult({ wordsCompleted: 9 }), { rounds: 3 }, /wordsCompleted was 9, expected 10/);
  rejectsBenchmark(benchmarkResult({ wrongAt: -1 }), { rounds: 3 }, /wrongAt was -1, expected 3/);
  rejectsBenchmark(benchmarkResult({ wordOrder: [...benchmarkWords.slice(0, 9), benchmarkWords[0]] }),
    { rounds: 3 }, /wordOrder repeats a word/);
});

test('the benchmark validates each flow against its own workload', () => {
  // The standard flow has no consolidation and no hand-off; claiming one is a
  // contract violation, not extra evidence.
  const standard = benchmarkResult({ flow: 'standard' });
  assert.equal(validateResult(standard, { flow: 'standard', rounds: 3 }), standard);
  rejectsBenchmark(benchmarkResult({ flow: 'standard', consolidationTurns: 10, consolidationOrder: [...benchmarkWords] }),
    { rounds: 3 }, /consolidationTurns was 10, expected 0/);
  rejectsBenchmark(benchmarkResult({ flow: 'standard', handoffSamples: 9 }),
    { rounds: 3 }, /9 hand-off\(s\) measured, expected 0/);
});

test('the benchmark rejects a different word order, missing rounds and non-median totals', () => {
  const reordered = [...benchmarkWords];
  reordered.reverse();
  rejectsBenchmark(benchmarkResult(), { rounds: 3, expectedOrder: reordered }, /graded a different word order/);
  rejectsBenchmark(benchmarkResult({ elapsedMsAllRounds: [9000, 9000] }), { rounds: 3 },
    /2 rounds were recorded, expected 3/);
  rejectsBenchmark(benchmarkResult({ elapsedMsAllRounds: [9000, 10000, 12000] }), { rounds: 3 },
    /elapsedMs is not the median of the recorded rounds/);
  rejectsBenchmark(benchmarkResult({ elapsedMsAllRounds: [0, 9000, 9000] }), { rounds: 3 },
    /invalid elapsed time/);
});

test('the benchmark rejects page errors and impossible hand-off counters', () => {
  rejectsBenchmark(benchmarkResult({ pageErrors: ['TypeError: boom'] }), { rounds: 3 },
    /page error\(s\) occurred: TypeError: boom/);
  rejectsBenchmark(benchmarkResult({ handoffSamples: 8 }), { rounds: 3 },
    /8 hand-off\(s\) measured, expected 9/);
  rejectsBenchmark(benchmarkResult({ flow: 'standard', handoffSamples: 9, continueSamples: 11 }), { rounds: 3 },
    /9 hand-off\(s\) measured, expected 0/);
  rejectsBenchmark(benchmarkResult({ flow: 'standard', continueSamples: 11, handoffSamples: 0, meanHandoffLatencyMs: 11 }),
    { rounds: 3 }, /hand-off latency was reported without any hand-off/);
  rejectsBenchmark(benchmarkResult({ meanHandoffLatencyMs: null }), { rounds: 3 },
    /hand-offs were measured without a latency/);
  // A valid standard run stays valid: eleven manual continues, no hand-off.
  assert.equal(validateResult(benchmarkResult({ flow: 'standard', continueSamples: 11, handoffSamples: 0, meanHandoffLatencyMs: null }),
    { rounds: 3, flow: 'standard' }).continueSamples, 11);
  rejectsBenchmark(benchmarkResult({ flow: 'standard', continueSamples: 11, handoffSamples: 2 }), { rounds: 3 },
    /2 hand-off\(s\) measured, expected 0/);
});

test('the benchmark rejects a scenario whose recorded settings do not match the request', () => {
  rejectsBenchmark(benchmarkResult({ thinkMs: 1200 }), { rounds: 3, thinkMs: 600 }, /thinkMs was 1200, expected 600/);
  rejectsBenchmark(benchmarkResult({ flow: 'sprint' }), { rounds: 3, flow: 'standard' },
    /flow was sprint, expected standard/);
  rejectsBenchmark(benchmarkResult({ meanHandoffLatencyMs: -1 }), { rounds: 3 }, /meanHandoffLatencyMs is invalid/);
  // A flow the contract does not know must not borrow another flow's workload.
  rejectsBenchmark(benchmarkResult({ flow: 'turbo' }), { rounds: 3 },
    /unknown flow "turbo"; expected one of standard, sprint/);
  rejectsBenchmark(null, { rounds: 3 }, /no result object was produced/);
});

// ============================================================================
// beta4 fail-first regression tests (Scopes A, B, C, E, F)
// ============================================================================

test('Scope A: English UI localization translates all shortcut hints and UI chrome without corrupting any vocabulary or exam text', async () => {
  // 1. Shortcut & card-footer UI strings (including consolidation Space flip hint) translate cleanly
  assert.equal(translateUiText('Lượt củng cố · Space lật', 'en'), 'Consolidation turn · Space reveal');
  assert.equal(translateUiText('lật', 'en'), 'reveal');
  assert.equal(translateUiText('Tiến độ phiên', 'en'), 'Session progress');
  assert.equal(translateUiText('Đã trả lời đúng', 'en'), 'Answered correctly');
  assert.equal(translateUiText('Chưa đúng', 'en'), 'Incorrect');
  assert.equal(translateUiText('Gõ từ tiếng Anh…', 'en'), 'Type the English word…');
  assert.equal(translateUiText('Việt → Anh', 'en'), 'Vietnamese → English');
  assert.equal(translateUiText('n · chọn nghĩa đúng', 'en'), 'n · choose the correct meaning');
  assert.equal(translateUiText('v · gõ từ tiếng Anh', 'en'), 'v · type the English word');
  assert.equal(translateUiText('adj · chọn từ phù hợp', 'en'), 'adj · choose the fitting word');
  assert.equal(translateUiText('3 lần sai', 'en'), 'Missed 3 times');
  assert.equal(translateUiText('Ôn từ yếu', 'en'), 'Review weak words');
  assert.equal(translateUiText('TỪ ĐẾN HẠN', 'en'), 'WORDS DUE');
  assert.equal(translateUiText('Lọc kho đề', 'en'), 'Filter exam archive');
  assert.equal(translateUiText('Trang kho đề', 'en'), 'Archive pagination');
  assert.equal(translateUiText('/ 10 lượt · 10 còn lại', 'en'), '/ 10 turns · 10 left');
  // Preserve Vietnamese untouched in default 'vi' mode
  assert.equal(translateUiText('Lượt củng cố · Space lật', 'vi'), 'Lượt củng cố · Space lật');

  // Verify localizeSubtree translates accessible attributes on protected containers before stopping recursion
  const localizeBlock = html.slice(
    html.indexOf('function localizeSubtree('),
    html.indexOf('function renderShell(')
  );
  const attrLoopIdx = localizeBlock.indexOf("for (const name of ['aria-label', 'placeholder', 'title', 'alt'])");
  const stopMatchIdx = localizeBlock.indexOf('if (current.matches(protectedSelectors)) return;');
  assert.ok(attrLoopIdx > -1 && stopMatchIdx > attrLoopIdx, 'localizeSubtree must translate ARIA attributes before returning on protected elements');
  // rc5: the concealed-gloss cell no longer exists (a hidden gloss is simply not
  // printed), so the translator needs no exception list. Its absence is the
  // contract: every protected node — gloss cells included — stays untouched.
  assert.equal(localizeBlock.includes('translatorExceptions'), false,
    'no translation exception is carved out of the protected selectors');

  // 2. Zero corruption of any of the 5,852 vocabulary headwords, meanings, examples, or notes
  for (const entry of embeddedVocabulary) {
    assert.equal(
      translateUiText(entry.meaning, 'en'),
      entry.meaning,
      `Vocabulary ID ${entry.id} (${entry.word}) meaning was corrupted by translateUiText`
    );
    assert.equal(
      translateUiText(entry.word, 'en'),
      entry.word,
      `Vocabulary ID ${entry.id} headword was corrupted by translateUiText`
    );
  }

  // 3. Zero corruption across multi-word lines of all 106 embedded exam transcriptions
  const uiExactKeys = new Set(['Đúng', 'Sai', 'Nghĩa', 'Ví dụ', 'Củng cố', 'Tiếp tục', 'Xóa']);
  for (const paper of embeddedExamRecords) {
    for (const line of paper.markdown.split('\n')) {
      const trimmed = line.trim();
      if (!trimmed || uiExactKeys.has(trimmed)) continue;
      if (/^\d+\s+(?:từ|thẻ|lượt|phiên)\.?$/.test(trimmed)) continue;
      if (/^Trang\s+\d+(?:\s*\/\s*\d+)?$/.test(trimmed)) continue;
      assert.equal(
        translateUiText(line, 'en'),
        line,
        `Exam ${paper.id} line mutated by translateUiText: ${line.slice(0, 80)}`
      );
    }
  }
});

test('Scope B.1: queueConsolidation maintains gap >= min(3, N-1) for every session size N = 1..25 and never drops or loops across skips and retries', () => {
  const simulateSprint = (size, { wrongIds = new Set(), spellingIds = new Set(), skipTurns = new Set() } = {}) => {
    const session = Array.from({ length: size }, (_, i) => ({
      vocab: embeddedVocabulary[i],
      progress: createInitialProgress(embeddedVocabulary[i].id, 0)
    }));
    const log = [];
    let guard = 0;
    while (session.length) {
      guard += 1;
      assert.ok(guard < 500, `Queue failed to drain within bound for N=${size}`);
      const cur = session[0];
      const kind = cur.consolidation ? 'consolidation' : cur.practice ? 'practice' : 'first';
      if (skipTurns.has(guard) && kind !== 'consolidation') {
        assert.equal(typeof app.skipSessionCard, 'function', 'skipSessionCard helper must be exported');
        app.skipSessionCard(session, log.length, SPRINT_CONSOLIDATION_GAP);
        continue;
      }
      const turnIndex = log.length;
      log.push({ id: cur.vocab.id, kind, scheduledAfter: cur.scheduledAfter, firstPassTurn: cur.firstPassTurn });
      if (kind === 'first') {
        const idxNum = Number(cur.vocab.id);
        const correct = !wrongIds.has(idxNum);
        const demand = spellingIds.has(idxNum) ? MODES.SPELLING : MODES.RECOGNITION;
        if (!correct) app.queuePractice(session, cur);
        if (app.needsConsolidationTurn({ correct, demand })) {
          assert.equal(
            app.queueConsolidation(session, cur, app.consolidationDemand({ correct, demand }), SPRINT_CONSOLIDATION_GAP, turnIndex),
            true,
            `Consolidation was dropped for word ${cur.vocab.id} in N=${size}`
          );
        }
      }
      session.shift();
    }
    return log;
  };

  // Every consolidated session N = 1..25 achieves the exact mathematical bound min(3, N - 1)
  for (let n = 1; n <= 25; n += 1) {
    const log = simulateSprint(n);
    const distinctFirst = new Set(log.filter(x => x.kind === 'first').map(x => x.id));
    assert.equal(distinctFirst.size, n, `All ${n} distinct words completed`);
    assert.ok(log.length <= app.sprintTurnBudget(n), `Turn count ${log.length} stays within budget ${app.sprintTurnBudget(n)}`);
    const expectedMinGap = Math.min(SPRINT_CONSOLIDATION_GAP, n - 1);
    for (let i = 0; i < n; i += 1) {
      const id = embeddedVocabulary[i].id;
      const turnsForWord = log.filter(x => x.id === id);
      assert.ok(turnsForWord.length <= 3, `At most 3 turns per word for ${id}`);
      const firstIdx = log.findIndex(x => x.id === id && x.kind === 'first');
      const consolIdx = log.findIndex(x => x.id === id && x.kind === 'consolidation');
      assert.ok(consolIdx > firstIdx, `Consolidation preserved for ${id} at N=${n}`);
      const actualGap = consolIdx - firstIdx - 1;
      assert.ok(
        actualGap >= expectedMinGap,
        `Expected actualGap >= ${expectedMinGap} at N=${n} for word ${id}, got ${actualGap}`
      );
    }
  }

  // All-wrong 5-word sprint still preserves minGap >= 3 and <= 3 turns/word (total 15 turns)
  const allWrong5 = simulateSprint(5, { wrongIds: new Set([1, 2, 3, 4, 5]) });
  assert.equal(allWrong5.length, 15);
  for (let i = 0; i < 5; i += 1) {
    const id = embeddedVocabulary[i].id;
    const f = allWrong5.findIndex(x => x.id === id && x.kind === 'first');
    const c = allWrong5.findIndex(x => x.id === id && x.kind === 'consolidation');
    assert.ok(c - f - 1 >= 3, `All-wrong 5-word sprint keeps gap >= 3 for word ${id}`);
  }

  // Skipping 3 unseen cards right after queueing a consolidation still keeps gap >= 3 when >= 3 other cards exist
  const skipped6 = simulateSprint(6, { skipTurns: new Set([2, 3, 4]) });
  const first1 = skipped6.findIndex(x => x.id === embeddedVocabulary[0].id && x.kind === 'first');
  const consol1 = skipped6.findIndex(x => x.id === embeddedVocabulary[0].id && x.kind === 'consolidation');
  assert.ok(consol1 - first1 - 1 >= 3, `Repeated skips did not collapse consolidation spacing (${consol1 - first1 - 1})`);

  // Honest short-gap consolidation messaging when actualGap is 0, 1, or 2
  assert.equal(typeof app.consolidationTurnNote, 'function');
  assert.doesNotMatch(app.consolidationTurnNote(0), /vài thẻ khác|ba thẻ khác/);
  assert.doesNotMatch(app.consolidationTurnNote(1), /ba thẻ khác/);
  assert.match(app.consolidationTurnNote(3), /ba thẻ khác|vài thẻ khác/);
});

test('Scope B.1b: continuous skipping never lets an unsatisfied consolidation jump ahead of a real first-pass card', () => {
  // Owner-reported bug (session 7): skipping continuously collapsed the
  // consolidation gap — the old skipSessionCard clamp counted absolute queue
  // positions and walked down past practice cards only, so once skips and
  // corrective retries dominated the queue the consolidation was clamped to
  // index 0 and answered immediately after its own first pass (gap 0) while a
  // real first-pass card was still queued behind it.
  const simulate = (size, actions) => {
    const session = Array.from({ length: size }, (_, i) => ({
      vocab: embeddedVocabulary[i],
      progress: createInitialProgress(embeddedVocabulary[i].id, 0)
    }));
    const log = [];
    let guard = 0;
    let step = 0;
    while (session.length) {
      guard += 1;
      assert.ok(guard < 4000, `Queue failed to drain within bound for N=${size}`);
      const cur = session[0];
      const kind = cur.consolidation ? 'consolidation' : cur.practice ? 'practice' : 'first';
      let act = actions({ kind, step, completed: log.length });
      step += 1;
      if (act === 'skip') {
        if (cur.consolidation) { act = 'correct'; } else {
          assert.equal(app.skipSessionCard(session, log.length, SPRINT_CONSOLIDATION_GAP), true);
          const seen = new Set(session.map(t => `${t.vocab.id}:${t.consolidation ? 'c' : t.practice ? 'p' : 'f'}`));
          assert.equal(seen.size, session.length, 'a skip never duplicates or drops a queued turn');
          continue;
        }
      }
      const firstPass = !cur.practice && !cur.consolidation;
      const correct = act === 'correct';
      const demand = cur.demand || (firstPass ? sprintRetrievalDemand(cur.progress) : null);
      const turnIndex = log.length;
      if (cur.consolidation) {
        // The contract (two-part rule, matching skipSessionCard): the REQUIRED
        // gap decays with every GRADED turn (`elapsed` uses the same
        // completedTurns measure as the app — practice turns are graded
        // retrievals, so they count; skips never grade, so they never close
        // the gap), while PLACEMENT additionally guarantees the consolidation
        // sits behind the `needed` real first-pass retrievals its remaining
        // gap demands. Hence: an unsatisfied consolidation (neededNow > 0)
        // must never be graded while a real first-pass card is still queued
        // behind it. When neededNow has decayed to 0 the placement still
        // defers to the first queued real card, and grading it is correct.
        const elapsed = Number.isInteger(cur.firstPassTurn) ? Math.max(0, turnIndex - cur.firstPassTurn - 1) : 0;
        const neededNow = Math.max(0, SPRINT_CONSOLIDATION_GAP - elapsed);
        const realBehind = session.slice(1).some(t => !t.practice && !t.consolidation);
        assert.ok(neededNow === 0 || !realBehind,
          `Consolidation for ${cur.vocab.id} jumped the queue: needed=${neededNow} but a real first-pass card is still queued`);
      }
      if (firstPass) {
        cur.progress = updateProgress(cur.progress, correct, 100);
        if (!correct) app.queuePractice(session, cur);
        if (needsConsolidationTurn({ correct, demand })) {
          app.queueConsolidation(session, cur, consolidationDemand({ correct, demand }), SPRINT_CONSOLIDATION_GAP, turnIndex);
        }
      }
      log.push({ id: cur.vocab.id, kind });
      session.shift();
    }
    return log;
  };

  // Deterministic replay of the reported pattern: every third turn graded
  // (wrong, so corrective retries pile up), everything else skipped.
  for (const phase of [0, 1, 2]) {
    const log = simulate(7, ctx => (ctx.step % 3 === phase)
      ? (ctx.kind === 'consolidation' ? 'correct' : 'wrong') : 'skip');
    assert.equal(new Set(log.filter(t => t.kind === 'first').map(t => t.id)).size, 7,
      `All 7 words completed their first pass (phase ${phase})`);
  }

  // Skip-heavy with wrong answers on larger sessions.
  for (const size of [10, 15]) {
    simulate(size, ctx => (ctx.step % 2 === 0)
      ? 'skip'
      : (ctx.kind === 'consolidation' ? 'wrong' : 'wrong'));
  }

  // The consolidation spacing contract itself, at the queue level: with a
  // queue dominated by a practice retry and a skipped card, an unsatisfied
  // consolidation must land AFTER the remaining real first-pass card, never
  // in front of it.
  {
    const session = [
      { vocab: embeddedVocabulary[0], progress: createInitialProgress(embeddedVocabulary[0].id, 0) },
      { vocab: embeddedVocabulary[1], progress: createInitialProgress(embeddedVocabulary[1].id, 0), practice: true },
      { vocab: embeddedVocabulary[2], progress: createInitialProgress(embeddedVocabulary[2].id, 0) },
      { vocab: embeddedVocabulary[0], progress: createInitialProgress(embeddedVocabulary[0].id, 0), consolidation: true, demand: MODES.RECALL, firstPassTurn: 0, scheduledAfter: 1 }
    ];
    // skipSessionCard(session, completedTurns=1, gap=3): elapsed = 0, needed = 3,
    // only one real first-pass card remains -> consolidation goes after it.
    assert.equal(app.skipSessionCard(session, 1, SPRINT_CONSOLIDATION_GAP), true);
    const kinds = session.map(t => `${t.vocab.id}${t.consolidation ? 'c' : t.practice ? 'p' : ''}`);
    // The front card (word 0's real first pass) is the one being skipped, so it
    // rotates to the back; with two real cards ('3' and the rotated '1') and
    // needed = 3, the unsatisfied consolidation must land AFTER both of them.
    assert.equal(kinds[kinds.length - 1], `${embeddedVocabulary[0].id}c`,
      'the unsatisfied consolidation is last, never at the front');
    assert.deepEqual(kinds.slice(0, kinds.length - 1).sort(),
      [`${embeddedVocabulary[0].id}`, `${embeddedVocabulary[1].id}p`, `${embeddedVocabulary[2].id}`].sort(),
      'both real first-pass cards sit in front of the unsatisfied consolidation');
    assert.equal(kinds[0], `${embeddedVocabulary[1].id}p`,
      'the practice retry keeps its relative position');
  }
});

test('Scope B.2: handleAnswer strictly isolates updateStreak and progress writes to firstPass turns only', () => {
  const handleStart = appScript[1].indexOf('function handleAnswer(');
  const handleEnd = appScript[1].indexOf('function advanceCard(', handleStart);
  const handleBody = appScript[1].slice(handleStart, handleEnd);
  // Every streak update must occur strictly inside the firstPass branch, never unconditionally.
  const firstPassBlockMatch = handleBody.match(/if\s*\(firstPass\)\s*\{([\s\S]*?)\n    \}/);
  assert.ok(firstPassBlockMatch, 'handleAnswer must have an explicit if (firstPass) block');
  const outsideFirstPass = handleBody.replace(firstPassBlockMatch[0], '');
  assert.doesNotMatch(outsideFirstPass, /\bupdateStreak\s*\(/,
    'updateStreak() must never execute outside if (firstPass)');
  assert.doesNotMatch(outsideFirstPass, /\bupdateProgress\s*\(/,
    'updateProgress() must never execute outside if (firstPass)');
});

test('Scope C: benchmark contract rejects under-spaced sprint consolidations, dropped outliers, and malformed turnTimingsByClass', async () => {
  const { createRequire } = await import('node:module');
  const req = createRequire(import.meta.url);
  const { validateResult } = req('./benchmark-contract.cjs');
  assert.throws(
    () => validateResult({ ...benchmarkResult(), consolidationGaps: [3, 3, 3, 3, 3, 3, 3, 3, 1, 1] }, { rounds: 3 }),
    /minConsolidationGap was 1, expected at least 3/
  );
  assert.throws(
    () => validateResult({ ...benchmarkResult(), outliersDropped: 1 }, { rounds: 3 }),
    /outliersDropped was 1/
  );
  assert.throws(
    () => validateResult({ ...benchmarkResult(), turnTimingsByClass: { firstPass: { samples: 1, medianMs: -5, meanMs: 1 } } }, { rounds: 3 }),
    /turnTimingsByClass\.firstPass\.medianMs is invalid/
  );
});

test('Scope E: unstudied vocabulary items normalize to new across all modes while preserving valid/legacy studied progress', async () => {
  const md = await readFile(new URL('Learned_Vocabulary_List.md', root), 'utf8');
  assert.doesNotMatch(md.split('\n')[0] + '\n' + md.split('\n').slice(0, 15).join('\n'),
    /\|\s*(?:state|progress|lastReviewed|nextReview|correctCount|wrongCount|streak|ease|interval)\s*\|/i,
    'Learned_Vocabulary_List.md must never store personal learner progress');

  const now = 1_760_000_000_000;
  const storage = store();
  saveProgress({
    // Unstudied entries mistakenly tagged with non-new states and zero history must normalize to 'new'
    '1': { id: '1', state: 'learning', correctCount: 0, wrongCount: 0, streak: 0, lastReviewed: null, nextReview: now, interval: 0, ease: 2.5, difficulty: 0 },
    '2': { id: '2', state: 'weak', correctCount: 0, wrongCount: 0, streak: 0, lastReviewed: null, nextReview: now, interval: 0, ease: 2.5, difficulty: 0 },
    // Polluted 'new' entry with stale scheduling fields and zero answers resets scheduling metadata cleanly
    '3': { id: '3', state: 'new', correctCount: 0, wrongCount: 0, streak: 0, lastReviewed: now - 86_400_000, nextReview: now, interval: 4, ease: 2.1, difficulty: 0.5 },
    // Legacy studied entries without valid state or stuck on 'new' despite real answers preserve studied state!
    '4': { id: '4', correctCount: 4, wrongCount: 0, streak: 3, lastReviewed: now - 10_000, nextReview: now + 86_400_000, interval: 3, ease: 2.6, difficulty: 0.1 },
    '5': { id: '5', state: 'new', correctCount: 0, wrongCount: 2, streak: 0, lastReviewed: now - 5_000, nextReview: now, interval: 0, ease: 2.1, difficulty: 0.7 }
  }, storage);

  const loaded = ensureProgress(loadProgress(storage), embeddedVocabulary.slice(0, 8), now);
  assert.equal(loaded['1'].state, STATES.NEW, 'unstudied learning-tagged item normalized to new');
  assert.equal(loaded['2'].state, STATES.NEW, 'unstudied weak-tagged item normalized to new');
  assert.equal(loaded['3'].state, STATES.NEW, 'polluted new item remains new');
  assert.equal(loaded['3'].lastReviewed, null, 'polluted new item clears stale lastReviewed');
  assert.equal(loaded['3'].interval, 0, 'polluted new item clears stale interval');
  assert.equal(loaded['4'].state, STATES.REVIEW, 'legacy studied item without state derives review instead of resetting to new');
  assert.equal(loaded['5'].state, STATES.WEAK, 'studied missed item stuck on new derives weak');

  // Verify every session mode treats genuinely unstudied items consistently
  const favs = new Set(['1', '2', '4', '5']);
  for (const mode of ['new', 'random', 'favorites', 'mixed']) {
    const picked = selectSession(embeddedVocabulary.slice(0, 8), loaded, { size: 8, mode, favorites: favs, now });
    for (const item of picked) {
      if (['1', '2', '3', '6', '7', '8'].includes(item.vocab.id)) {
        assert.equal(item.progress.state, STATES.NEW, `Unstudied word ${item.vocab.id} must have state 'new' in ${mode}`);
        assert.equal(needsFirstLook(item), true, `Unstudied word ${item.vocab.id} must require first-look in ${mode}`);
      } else {
        assert.notEqual(item.progress.state, STATES.NEW, `Studied word ${item.vocab.id} keeps studied state in ${mode}`);
        assert.equal(needsFirstLook(item), false, `Studied word ${item.vocab.id} skips first-look in ${mode}`);
      }
    }
  }
  assert.deepEqual(selectSession(embeddedVocabulary.slice(0, 8), loaded, { size: 8, mode: 'due', now }).map(x => x.vocab.id), ['5'],
    'due mode includes only genuinely studied due items, never unstudied new items');
  assert.deepEqual(selectSession(embeddedVocabulary.slice(0, 8), loaded, { size: 8, mode: 'weak', now }).map(x => x.vocab.id), ['5'],
    'weak mode includes only genuinely studied weak items');
  const sprintPicked = app.selectSprintSession(embeddedVocabulary.slice(0, 8), loaded, { size: 8, now });
  for (const item of sprintPicked) {
    if (['1', '2', '3', '6', '7', '8'].includes(item.vocab.id)) {
      assert.equal(item.progress.state, STATES.NEW);
      assert.equal(needsFirstLook(item), true);
    }
  }
});

/* ---------------------------------------------------------------------------
 * beta5: exercise types, priority selection, typed grading, timer, XP/badges,
 * study configuration persistence and the v1 ↔ beta5 backup contract.
 * ------------------------------------------------------------------------- */

// The first 60 records plus the one entry that carries a vetted example sentence:
// cloze availability is data-driven, so the fixture has to include real cloze data.
const modeItems = [...embeddedVocabulary.slice(0, 60), ...embeddedVocabulary.filter(entry => entry.examples?.length)]
  .map(vocab => ({ vocab, progress: createInitialProgress(vocab.id, 0) }));

test('every one of the eight exercise types is generated from its own record and grades once', () => {
  assert.deepEqual([...app.EXERCISE_ORDER], ['mc_en_vi', 'mc_vi_en', 'mc4', 'fill_vi', 'fill_en', 'cloze', 'match', 'flashcard']);
  assert.equal(Object.keys(app.EXERCISE_LABELS).length, 8);
  assert.equal(app.EXERCISE_LABELS[app.EXERCISE_TYPES.MC4], 'Trắc nghiệm 4 phương án');
  assert.equal(app.translateUiText('Trắc nghiệm 4 phương án', 'en'), 'Four-option multiple choice');
  const seenModes = new Set();
  for (const type of app.EXERCISE_ORDER) {
    if (type === app.EXERCISE_TYPES.MATCH) {
      // A matching board is built by the plan, never by generateQuestion.
      assert.equal(app.EXERCISE_TO_MODE[type], undefined);
      const plan = app.buildExercisePlan(modeItems.slice(0, 8), {
        exercises: { ...app.DEFAULT_EXERCISES, match: true }, vocabulary: embeddedVocabulary
      });
      const board = plan.turns.find(turn => turn.type === app.EXERCISE_TYPES.MATCH);
      assert.ok(board, 'a four-word pool builds one matching board');
      assert.equal(board.items.length, app.MATCH_PAIRS_PER_BOARD);
      assert.equal(new Set(board.items.map(item => item.vocab.id)).size, app.MATCH_PAIRS_PER_BOARD);
      continue;
    }
    const usable = modeItems.filter(item => app.exerciseAvailability(type, item, embeddedVocabulary));
    assert.ok(usable.length > 0, `${type} is available for real data`);
    for (const item of usable.slice(0, 6)) {
      const question = generateQuestion(item, embeddedVocabulary, type);
      assert.equal(question.exercise, type, `${type} keeps its own exercise label`);
      assert.equal(question.id, item.vocab.id);
      seenModes.add(question.mode);
      assert.equal(question.prompt.length > 0, true);
      // Asking for the meaning keeps the English headword as the answer, and a
      // cloze asks for the word that fills its recorded sentence.
      const asksForWord = ['mc_vi_en', 'fill_en', 'cloze'].includes(type);
      assert.equal(question.answer, asksForWord ? item.vocab.word : item.vocab.meaning);
      if (question.options) {
        assert.equal(question.options.filter(option => option.correct).length, 1, `${type} has exactly one correct option`);
        assert.equal(new Set(question.options.map(option => option.text)).size, question.options.length,
          `${type} never repeats an option text`);
      }
      if (question.mode === 'flashcard') {
        // The card reveals its own answer and is graded by self-assessment only.
        assert.equal(app.gradeAnswer(question, true).correct, true);
        assert.equal(app.gradeAnswer(question, false).correct, false);
        assert.equal(app.gradeAnswer(question, null).status, 'empty');
      } else if (question.options) {
        const right = question.options.find(option => option.correct);
        const wrong = question.options.find(option => !option.correct);
        assert.equal(app.gradeAnswer(question, right.id).correct, true);
        assert.equal(app.gradeAnswer(question, wrong.id).correct, false);
        assert.equal(app.gradeAnswer(question, '').correct, false);
      } else {
        assert.equal(app.gradeAnswer(question, question.answer).status, 'correct');
        assert.equal(app.gradeAnswer(question, 'zzzz').status, 'incorrect');
        assert.equal(app.gradeAnswer(question, '   ').status, 'empty');
      }
    }
  }
  // Six card modes exist; matching is a board and deliberately has none.
  assert.equal(seenModes.size, 6);
});

test('a typed answer accepts the canonical wording and recorded senses, never a synonym column', () => {
  const multi = embeddedVocabulary.find(entry => app.meaningSegments(entry.meaning).length > 1);
  assert.ok(multi, 'the dataset contains a multi-sense gloss');
  const item = { vocab: multi, progress: createInitialProgress(multi.id, 0) };
  const question = generateQuestion(item, embeddedVocabulary, 'fill_vi');
  const [, second] = app.meaningSegments(multi.meaning);
  assert.equal(app.gradeAnswer(question, multi.meaning).status, 'correct');
  assert.equal(app.gradeAnswer(question, second).status, 'alias');
  assert.equal(app.gradeAnswer(question, second).correct, true);
  // Unicode/case/whitespace normalisation, without touching Vietnamese marks.
  const spaced = `  ${multi.meaning.toUpperCase().replace(/\s+/g, '   ')}  `;
  assert.equal(app.gradeAnswer(question, spaced).status, 'correct');
  assert.equal(app.normalizeTyped('Nghịch cảnh'), app.normalizeTyped('  nghịch   cảnh '));
  assert.notEqual(app.normalizeTyped('nghich canh'), app.normalizeTyped('nghịch cảnh'));
  assert.equal(app.gradeAnswer(question, 'nghich canh').correct, false);
  // An answer that is another entry's gloss is evidence, not a mistake. A
  // two-entry fixture states the contract without depending on dataset wording.
  const fixture = [
    { id: 'a', word: 'alpha', meaning: 'một' },
    { id: 'b', word: 'beta', meaning: 'một' },
    { id: 'c', word: 'gamma', meaning: 'hai' }
  ];
  const typedVi = { id: 'a', mode: app.MODES.FILL_VI, prompt: 'alpha', answer: 'một' };
  const ambiguous = app.gradeAnswer(typedVi, 'hai', { vocabulary: fixture });
  assert.equal(ambiguous.status, 'ambiguous');
  assert.equal(ambiguous.correct, false, 'an ambiguous answer is never silently accepted');
  assert.equal(ambiguous.requiresSelfAssessment, true);
  const typedEn = { id: 'a', mode: app.MODES.SPELLING, prompt: 'một', answer: 'alpha' };
  assert.equal(app.gradeAnswer(typedEn, 'beta', { vocabulary: fixture }).status, 'ambiguous',
    'typing the word that owns the prompt gloss is ambiguous, not wrong');
  assert.equal(app.gradeAnswer(typedEn, 'gamma', { vocabulary: fixture }).status, 'incorrect',
    'an unrelated word that owns another gloss is a plain mistake');
  assert.equal(app.gradeAnswer(typedVi, 'một', { vocabulary: fixture }).status, 'correct');
  // A declared alias is accepted; the synonym column is not consulted.
  const withAlias = { ...question, aliases: ['một cách khác'] };
  assert.equal(app.gradeAnswer(withAlias, 'một cách khác').status, 'alias');
  assert.equal(app.typedAliases(withAlias).includes('một cách khác'), true);
  const synonymEntry = embeddedVocabulary.find(entry => Array.isArray(entry.synonyms) && entry.synonyms.length);
  if (synonymEntry) {
    const synonymQuestion = generateQuestion({ vocab: synonymEntry, progress: createInitialProgress(synonymEntry.id, 0) }, embeddedVocabulary, 'fill_vi');
    assert.equal(app.gradeAnswer(synonymQuestion, synonymEntry.synonyms[0]).correct, false,
      'a synonym is not accepted as the recorded meaning');
  }
});

test('a mixed plan interleaves modes, spaces matching boards and reports unusable words', () => {
  const pool = modeItems.slice(0, 20);
  const plan = app.buildExercisePlan(pool, {
    exercises: { ...app.DEFAULT_EXERCISES, match: true }, vocabulary: embeddedVocabulary
  });
  const cards = plan.turns.reduce((total, turn) => total + (turn.type === app.EXERCISE_TYPES.MATCH ? turn.items.length : 1), 0);
  assert.equal(cards, 20, 'no eligible word is dropped when its modes have data');
  const boards = plan.turns.filter(turn => turn.type === app.EXERCISE_TYPES.MATCH);
  assert.equal(boards.length, 2, 'a 20-word pool spends at most half its words on boards');
  assert.equal(new Set(plan.turns.map(turn => turn.type)).size >= 4, true, 'the plan mixes several modes');
  const singles = plan.turns.filter(turn => turn.type !== app.EXERCISE_TYPES.MATCH);
  for (let index = 1; index < singles.length; index += 1) {
    assert.notEqual(singles[index].type, singles[index - 1].type, 'two single-card turns never repeat the same mode');
  }
  const boardIndexes = plan.turns.map((turn, index) => (turn.type === app.EXERCISE_TYPES.MATCH ? index : -1)).filter(index => index >= 0);
  for (let index = 1; index < boardIndexes.length; index += 1) {
    assert.ok(boardIndexes[index] - boardIndexes[index - 1] > 1, 'two matching boards never sit next to each other');
  }
  // Cloze only ships where a vetted example sentence exists.
  const clozeOnly = app.buildExercisePlan(pool, { exercises: { cloze: true }, vocabulary: embeddedVocabulary });
  assert.equal(clozeOnly.turns.length, 0, 'a cloze-only plan refuses words without examples');
  assert.equal(clozeOnly.dropped.length > 0, true);
  const lucky = app.buildExercisePlan(pool, { exercises: { cloze: true, flashcard: true }, vocabulary: embeddedVocabulary });
  assert.ok(lucky.turns.every(turn => turn.type === app.EXERCISE_TYPES.FLASHCARD),
    'a word without cloze data is offered the mode that can use it, not a broken cloze');
  assert.deepEqual(plan.enabled.includes(app.EXERCISE_TYPES.CLOZE), false, 'disabled modes stay out of the plan');
});

test('the priority selection deduplicates overlapping groups and honours focus without touching progress', () => {
  const now = Date.UTC(2026, 9, 20, 12);
  const vocab = embeddedVocabulary.slice(0, 30);
  const progressMap = {};
  vocab.forEach((entry, index) => {
    progressMap[entry.id] = {
      ...createInitialProgress(entry.id, now - 86400000 * 3),
      state: ['due', 'weak', 'new', 'review'][index % 4] === 'new' ? 'new' : ['learning', 'weak', 'review', 'mastered'][index % 4],
      nextReview: index % 2 ? now - 3600000 : now + 86400000 * 5,
      wrongCount: index % 5,
      correctCount: index % 3
    };
  });
  const snapshot = JSON.stringify(progressMap);
  const all = app.selectPrioritySession(vocab, progressMap, { size: 10, now });
  const ids = all.items.map(item => item.progress.id);
  assert.equal(new Set(ids).size, ids.length, 'each word enters the session once');
  assert.equal(all.items.length <= 10, true);
  assert.equal(all.counts.unique >= all.items.length, true, 'the reported eligible count is the unique union');
  assert.equal(all.shortfall, 0, 'a large enough pool fills the session');
  for (const group of app.STUDY_GROUP_ORDER) {
    assert.equal(Array.isArray(app.studyGroupCandidates(vocab, progressMap, now)[group]), true);
  }
  // Focus changes the allocation while the scheduler records stay byte-identical.
  const weakFocus = app.selectPrioritySession(vocab, progressMap, { size: 10, now, focus: 'weak' });
  const newFocus = app.selectPrioritySession(vocab, progressMap, { size: 10, now, focus: 'new' });
  assert.ok(weakFocus.focusTaken >= 1, 'the focus group is represented');
  assert.notDeepEqual(weakFocus.items.map(item => item.progress.id), newFocus.items.map(item => item.progress.id));
  for (const item of [...all.items, ...weakFocus.items, ...newFocus.items]) {
    assert.equal(snapshot.includes(item.progress.id), true);
  }
  assert.equal(JSON.stringify(progressMap), snapshot, 'selection never mutates a progress record');
  // A disabled group only leaves its words out; the remaining pool still builds.
  const onlyWeak = app.selectPrioritySession(vocab, progressMap, {
    size: 10, now, groups: { due: false, weak: true, new: false, review: false }
  });
  assert.deepEqual(onlyWeak.groups, ['weak']);
  assert.equal(onlyWeak.items.every(item => item.progress.state === 'weak'), true);
  // An empty filter set reports zero candidates instead of silently falling back.
  const empty = app.selectPrioritySession(vocab, progressMap, {
    size: 10, now, groups: { due: false, weak: false, new: false, review: false }
  });
  assert.equal(empty.items.length, 0);
  assert.equal(empty.counts.unique, 0);
  // A hard-word pool is intersected with the enabled groups and keeps its own size.
  const flagged = new Set([vocab[0].id, vocab[1].id, 'not-a-word']);
  const pool = app.selectPrioritySession(vocab, progressMap, { size: 10, now, poolIds: flagged });
  assert.equal(pool.items.every(item => flagged.has(item.progress.id)), true);
});

test('study configuration survives storage, rejects impossible states and never blocks boot', () => {
  const store = () => {
    const map = new Map();
    return { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), map };
  };
  const storage = store();
  assert.deepEqual(app.loadStudyConfig(storage), app.DEFAULT_STUDY_CONFIG, 'a fresh device gets the defaults');
  const custom = app.sanitizeStudyConfig({
    groups: { due: false, weak: true, new: false, review: true },
    focus: 'review',
    exercises: { mc_en_vi: false, mc_vi_en: false, fill_vi: false, fill_en: false, cloze: false, match: true, flashcard: false },
    size: 30, timed: true, timerMinutes: 15
  });
  assert.equal(app.saveStudyConfig(custom, storage), true);
  assert.deepEqual(app.loadStudyConfig(storage), custom, 'the saved configuration round-trips');
  // Impossible or hostile values fall back to a usable configuration.
  storage.setItem(app.STUDY_STORAGE_KEYS.study, '{not json');
  assert.deepEqual(app.loadStudyConfig(storage), app.DEFAULT_STUDY_CONFIG, 'a corrupt value falls back instead of throwing');
  storage.setItem(app.STUDY_STORAGE_KEYS.study, JSON.stringify({ groups: {}, exercises: {}, size: 7, focus: 'nope', timed: 'yes', timerMinutes: 999 }));
  const repaired = app.loadStudyConfig(storage);
  assert.equal(app.SESSION_SIZES.includes(repaired.size), true);
  assert.equal(app.STUDY_GROUP_ORDER.some(group => repaired.groups[group]), true, 'at least one group stays enabled');
  assert.equal(app.EXERCISE_ORDER.some(type => repaired.exercises[type]), true, 'at least one exercise stays enabled');
  assert.equal(app.STUDY_GROUP_ORDER.includes(repaired.focus), true);
  assert.equal(repaired.timed, false);
  assert.equal(repaired.timerMinutes, 60);
  // Hard words are stored apart from the vocabulary and survive a bad value.
  assert.equal(app.saveFlagged(new Set(['1', '2']), storage), true);
  assert.deepEqual([...app.loadFlagged(storage)], ['1', '2']);
  storage.setItem(app.STUDY_STORAGE_KEYS.flagged, '{}');
  assert.deepEqual([...app.loadFlagged(storage)], []);
  const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  assert.deepEqual(app.loadStudyConfig(broken), app.DEFAULT_STUDY_CONFIG);
  assert.deepEqual([...app.loadFlagged(broken)], []);
  assert.equal(app.saveStudyConfig(custom, broken), false);
  assert.deepEqual(app.THEMES, ['system', 'light', 'dark']);
  assert.equal(app.resolveTheme('system', true), 'dark');
  assert.equal(app.resolveTheme('system', false), 'light');
  assert.equal(app.resolveTheme('light', true), 'light');
  assert.equal(app.resolveTheme('dark', false), 'dark');
});

test('a v1 backup still imports and an absent block keeps the device list instead of wiping it', () => {
  const v1 = {
    app: 'chuyen-anh-flashcard',
    version: 1,
    exportedAt: '2026-10-01T00:00:00.000Z',
    progress: { 1: createInitialProgress('1', 0) },
    prefs: { sessionSize: 20, keyboardShortcuts: true, darkMode: false },
    favorites: ['1'],
    history: [],
    streak: { current: 0, longest: 0, lastDate: null }
  };
  const imported = validateImportPayload(v1, new Set(['1']));
  assert.equal(imported.study, null, 'a v1 file has no opinion about the study configuration');
  assert.equal(imported.flagged, null, 'a v1 file has no opinion about the hard-word list');
  assert.equal(imported.seenBadges, null, 'a v1 file has no opinion about unlocked badges');
  assert.deepEqual([...imported.favorites], ['1']);
  assert.equal(imported.version, undefined);

  const full = exportProgressBundle({
    progress: v1.progress,
    prefs: v1.prefs,
    favorites: new Set(['1']),
    history: [],
    streak: v1.streak,
    study: { ...app.DEFAULT_STUDY_CONFIG, size: 30, focus: 'weak' },
    flagged: new Set(['2']),
    achievements: { seenBadges: ['first_steps'] }
  });
  assert.equal(full.version, 1, 'the export schema stays v1 until a new version is defined');
  assert.deepEqual(Object.keys(full).sort(), ['achievements', 'app', 'exportedAt', 'favorites', 'flagged', 'history', 'prefs', 'progress', 'streak', 'study', 'version']);
  assert.deepEqual(full.flagged, ['2']);
  assert.deepEqual(full.achievements.seenBadges, ['first_steps']);
  assert.equal(full.study.size, 30);
  const roundTrip = validateImportPayload(JSON.parse(JSON.stringify(full)), new Set(['1', '2']));
  assert.equal(roundTrip.study.size, 30);
  assert.deepEqual([...roundTrip.flagged], ['2']);
  assert.deepEqual([...roundTrip.seenBadges], ['first_steps']);
  // Malformed optional blocks are refused instead of being half-applied.
  assert.throws(() => validateImportPayload({ ...v1, study: [] }), /Cài đặt phiên học/);
  assert.throws(() => validateImportPayload({ ...v1, flagged: [1] }), /từ khó/);
  assert.throws(() => validateImportPayload({ ...v1, achievements: { seenBadges: [1] } }), /Huy hiệu/);
  // This build always writes the optional blocks, explicitly empty when the caller
  // has none; a file produced by an older build simply lacks them.
  const explicit = exportProgressBundle({ ...v1, favorites: new Set(['1']), study: null, flagged: null, achievements: null });
  assert.deepEqual(explicit.flagged, []);
  assert.deepEqual(explicit.achievements.seenBadges, []);
  assert.deepEqual(validateImportPayload(JSON.parse(JSON.stringify(explicit))).flagged, new Set(),
    'an empty hard-word list in the file is a real value, not "no opinion"');
  const older = JSON.parse(JSON.stringify(explicit));
  delete older.study; delete older.flagged; delete older.achievements;
  const olderImport = validateImportPayload(older);
  assert.equal(olderImport.study, null);
  assert.equal(olderImport.flagged, null);
  assert.equal(olderImport.seenBadges, null);
});

// The text of a top-level `function <name>(...) { ... }` in the bundled script, braces counted so nested
// functions stay inside the result. Returns '' when the function is not found.
function balancedFunctionBody(script, name) {
  const at = script.indexOf(`function ${name}(`);
  if (at < 0) return '';
  const open = script.indexOf('{', at);
  if (open < 0) return '';
  let depth = 0;
  for (let i = open; i < script.length; i += 1) {
    if (script[i] === '{') depth += 1;
    else if (script[i] === '}') {
      depth -= 1;
      if (depth === 0) return script.slice(at, i + 1);
    }
  }
  return '';
}

test('remediation: a settings change is only reported when the store accepted it', () => {
  // PR #120 [P2]: `setSpeechAccent()` and `setPreference()` mutated `prefs`, called `persist()`, and returned
  // `true` whatever happened. `learnerStores.persist()` returns false for an unavailable store, a quota refusal
  // or a cross-tab conflict, so the Settings handler took its success path and redrew a value that existed only
  // in memory - and after a reload the switch was back where it started.
  const setAccent = /setSpeechAccent\(value\) \{[\s\S]{0,240}return applyPreference\(\{ prefs, key: 'speechAccent'/;
  const setPref = /setPreference\(key, value\) \{[\s\S]{0,300}return applyPreference\(\{ prefs, key, value/;
  assert.match(appScript[1], setAccent, 'the accent setter returns the persistence result');
  assert.match(appScript[1], setPref, 'the component switch setter returns the persistence result');
  assert.match(appScript[1], /function readStored\(\) \{[\s\S]{0,240}readJson\(storage, STORAGE_KEYS\.prefs, null\)/,
    'a refused write is reconciled against what the store actually holds, not against this tab\u2019s memory');
  assert.doesNotMatch(appScript[1], /prefs\.speechAccent = value;\s*persist\(\);\s*return true;/,
    'the ignored-result shape must not come back');
});

test('timed practice is bounded, formatted and never negative', () => {
  assert.equal(app.sessionTimeLimit(10, { timed: false, timerMinutes: 15 }), 0, 'an untimed session has no limit');
  assert.equal(app.sessionTimeLimit(10, { timed: true, timerMinutes: 0 }), 200);
  assert.equal(app.sessionTimeLimit(1, { timed: true, timerMinutes: 0 }), 120, 'the automatic limit has a two-minute floor');
  assert.equal(app.sessionTimeLimit(200, { timed: true, timerMinutes: 0 }), 4000);
  assert.equal(app.sessionTimeLimit(10, { timed: true, timerMinutes: 15 }), 900);
  assert.equal(app.sessionTimeLimit(10, { timed: true, timerMinutes: 999 }), 3600, 'an explicit limit is capped at one hour');
  assert.equal(app.sessionTimeLimit(10, { timed: true, timerMinutes: -5 }), 200, 'a negative choice falls back to the automatic limit');
  assert.equal(app.remainingSeconds(1000, 0), 1);
  assert.equal(app.remainingSeconds(1000, 1000), 0);
  assert.equal(app.remainingSeconds(1000, 5000), 0, 'elapsed time never becomes negative');
  assert.equal(app.remainingSeconds(Number.NaN), 0);
  assert.equal(app.formatClock(0), '00:00');
  assert.equal(app.formatClock(75), '01:15');
  assert.equal(app.formatClock(3599), '59:59');
  assert.equal(app.formatClock(-4), '00:00');
  // The session timer is a single interval owned by startTimer in session-controller.js (bundled here).
  //
  // The body is extracted by balanced braces rather than by slicing between two function names: the bundle's
  // module order is a topological sort that shifts whenever an import is added, and a slice whose end marker
  // moves before its start marker silently becomes an empty string — which reads as "no setInterval here"
  // and fails a test that was never about the timer.
  const timerBody = balancedFunctionBody(appScript[1], 'startTimer');
  assert.ok(timerBody.length > 0, 'startTimer is present in the bundled script');
  assert.equal((timerBody.match(/setInterval/g) || []).length, 1, 'one interval owns the session countdown');
  assert.match(timerBody, /stopTimer\(\);/);
  assert.match(appScript[1], /function tick\(\)[\s\S]{0,400}expire\(\);/);
  assert.match(appScript[1], /if \(token !== confettiToken\) \{ canvas\.remove\(\); return; \}/, 'a stale confetti frame loop stops itself');
});

test('XP and badges are derived from recall-only word awards and are announced once', () => {
  // GM-02 / FR-6.5 (answer 71), recall-only. XP is one award per word, earned on the first
  // correct, unassisted, first-pass recall of a word that is due for review. Answer volume,
  // sessions, wrong answers and assisted answers earn nothing.
  const NOW = 1_700_000_000_000;
  const DAY = 86_400_000;
  const id = embeddedVocabulary[0].id;
  const due = { ...createInitialProgress(id, 0), state: 'review', correctCount: 3, wrongCount: 0,
    streak: 2, interval: 3, ease: 2.5, lastReviewed: NOW - 3 * DAY, nextReview: NOW - DAY };
  const progressMap = { [id]: due };
  assert.equal(app.calculateXp({ progressMap }), 0, 'correct counts alone earn no XP');

  // The first qualifying recall earns exactly one award.
  assert.equal(app.earnsRecallXp(due, { correct: true, assisted: false }, NOW), true);
  const awarded = updateProgress(due, true, 1000, NOW);
  awarded.xpAwards = (due.xpAwards || 0) + 1;
  progressMap[id] = awarded;
  assert.equal(app.calculateXp({ progressMap }), app.XP_RULES.recallAward);

  // Once awarded, the word never earns again.
  assert.equal(app.earnsRecallXp(awarded, { correct: true, assisted: false }, NOW + DAY), false);
  // A later wrong answer does not take the award back: the count lives on the record.
  const missed = updateProgress(awarded, false, 0, NOW + DAY);
  assert.equal(missed.xpAwards, 1, 'updateProgress keeps the award through a wrong answer');
  progressMap[id] = missed;
  assert.equal(app.calculateXp({ progressMap }), app.XP_RULES.recallAward, 'mastery loss keeps XP');

  // Ineligible answers never earn: wrong, assisted, not yet due, or a new word.
  assert.equal(app.earnsRecallXp(due, { correct: false }, NOW), false, 'a wrong answer is not a recall');
  assert.equal(app.earnsRecallXp(due, { correct: true, assisted: true }, NOW), false, 'an assisted answer is not unassisted recall');
  assert.equal(app.earnsRecallXp({ ...due, nextReview: NOW + DAY }, { correct: true }, NOW), false, 'a word not yet due is not a due review');
  assert.equal(app.earnsRecallXp(createInitialProgress(id, 0), { correct: true }, NOW), false, 'a new word is not a due review');

  // Volume earns nothing: forty wrong answers leave XP at zero, and a session adds nothing.
  const spamMap = {};
  for (let index = 0; index < 40; index += 1) {
    const spamId = `spam-${index}`;
    spamMap[spamId] = updateProgress(createInitialProgress(spamId, 0), false, 40, 0);
    assert.equal(spamMap[spamId].wrongCount, 1, 'the spam record really was graded wrong');
  }
  assert.equal(app.calculateXp({ progressMap: spamMap }), 0, 'a burst of wrong answers earns no XP');
  assert.equal(app.calculateXp({ progressMap: spamMap, history: [{ date: '2026-10-01T00:00:00.000Z', total: 40, correct: 40, wrong: 0, accuracy: 100, mode: 'due', durationSec: 60 }] }), 0,
    'history no longer pays a session bonus');

  // A queued retry or consolidation turn never calls updateProgress, so XP is unchanged.
  const session = [{ vocab: embeddedVocabulary[0], progress: awarded }];
  app.queuePractice(session, session[0]);
  assert.equal(app.calculateXp({ progressMap: { [id]: awarded } }), app.XP_RULES.recallAward, 'a queued retry earns no XP');

  // Levels: 50 awards fill one level span exactly.
  const many = {};
  for (let index = 0; index < 50; index += 1) {
    const wordId = `w${index}`;
    many[wordId] = { ...createInitialProgress(wordId, 0), correctCount: 1, xpAwards: 1 };
  }
  assert.equal(app.calculateXp({ progressMap: many }), app.XP_RULES.levelStep);
  assert.equal(app.xpLevel(app.XP_RULES.levelStep).level, 2);
  assert.equal(app.xpLevel(app.XP_RULES.levelStep - 1).level, 1);

  // Badges are deterministic and stay earned once unlocked, even if the
  // underlying condition is transient.
  const stats = calculateStats(progressMap, 0);
  const badges = app.evaluateBadges({ stats, streak: { current: 0 }, xp: 0 });
  assert.equal(badges.length, app.BADGE_DEFINITIONS.length);
  assert.equal(badges.find(badge => badge.id === 'first_steps').earned, true);
  const seen = new Set(app.unseenBadges(badges, new Set()));
  assert.ok(seen.size >= 1);
  assert.deepEqual(app.unseenBadges(badges, seen), [], 'an announced badge is not announced again');
  const later = app.evaluateBadges({ stats: { ...stats, correct: 0, wrong: 0 }, streak: { current: 0 }, xp: 0, seen });
  assert.equal(later.find(badge => badge.id === 'first_steps').earned, true, 'a seen badge stays earned');
  assert.equal(later.find(badge => badge.id === 'first_steps').conditionMet, false);
  // The dashboard's five metrics keep their existing statistical meaning.
  const dashboardStats = calculateStats({
    [id]: { ...awarded, state: 'weak' },
    [embeddedVocabulary[1].id]: { ...createInitialProgress(embeddedVocabulary[1].id, 0), state: 'new' }
  }, 0);
  assert.equal(dashboardStats.accuracy, 100, 'accuracy is correct/(correct+wrong)');
  const mastery = Math.round(dashboardStats.mastered / dashboardStats.total * 100);
  assert.equal(mastery, 0, 'mastery counts mastered records, not XP');
  assert.equal(app.BADGE_DEFINITIONS.some(badge => JSON.stringify(badge.test({ stats: dashboardStats, streak: { current: 0 }, xp: 0 })) === 'true'
    && badge.id === 'xp_1000'), false, 'XP alone never sets mastery');
});

test('skipped questions stay pending and can be reopened without being graded', () => {
  const session = embeddedVocabulary.slice(0, 3).map(vocab => ({ vocab, progress: createInitialProgress(vocab.id, 0) }));
  const skipped = session[0];
  const before = JSON.stringify(session.map(item => item.progress));
  assert.equal(app.skipSessionCard(session, 0, 3), true);
  assert.equal(session.length, 3, 'a skip rotates the queue, it never removes a word');
  assert.equal(session[2].vocab.id, skipped.vocab.id);
  assert.equal(app.bringSessionCardToFront(session, skipped.vocab.id), true);
  assert.equal(session[0].vocab.id, skipped.vocab.id);
  assert.equal(app.bringSessionCardToFront(session, 'not-queued'), false);
  assert.equal(JSON.stringify(session.map(item => item.progress)), before, 'rotating and reopening grade nothing');
  assert.equal(app.sessionPendingCount(session), 3);
  assert.equal(app.sessionPendingCount([{ practice: true }, ...session]), 3, 'a practice retry is not a pending first pass');
});

test('the new interface copy exists in both languages and keeps dataset text intact', () => {
  const samples = [
    ['Phiên ưu tiên', 'Priority session'],
    ['Bắt đầu phiên ưu tiên', 'Start priority session'],
    ['Số từ mỗi phiên', 'Words per session'],
    ['Học từ khó (3)', 'Hard words (3)'],
    ['913 từ đủ điều kiện', '913 words eligible'],
    ['4 nhóm · Đến hạn cần ôn · Từ mới', '4 groups · Due for review · New words'],
    ['Trọng tâm: Từ yếu hoặc thường sai', 'Focus: Weak or often missed'],
    ['Giới hạn 03:20 · câu bỏ trống không bị chấm sai', 'Limit 03:20 · blank answers are not marked wrong'],
    ['Đã bỏ qua (2)', 'Skipped (2)'],
    ['Nối cặp · 2/4 cặp', 'Match pairs · 2/4 pairs'],
    ['Dài nhất 5 ngày', 'Longest 5 days'],
    ['Tổng 830 XP', 'Total 830 XP'],
    ['Trăm từ', 'Hundred words'],
    ['Huy hiệu mới: Trăm từ', 'New badge: Hundred words']
  ];
  for (const [source, english] of samples) {
    assert.equal(translateUiText(source, 'en'), english, `${source} is translated`);
    assert.equal(translateUiText(source, 'vi'), source, `${source} stays Vietnamese in the Vietnamese interface`);
  }
  for (const entry of embeddedVocabulary) {
    assert.equal(translateUiText(entry.meaning, 'en'), entry.meaning);
    assert.equal(translateUiText(entry.notes || '', 'en'), entry.notes || '');
    assert.equal(translateUiText(entry.collocations?.[0] || '', 'en'), entry.collocations?.[0] || '');
  }
  // The new strings are rendered inside localizable elements, not protected ones.
  const settingsSlice = appScript[1].slice(appScript[1].indexOf('function renderSettings('), appScript[1].indexOf('return { renderSettings };'));
  assert.doesNotMatch(settingsSlice, /<span class="vocab-meaning">\$\{escapeHtml\(STUDY_GROUP_LABELS/);
  assert.match(appScript[1], /node\.setAttribute\('aria-label', translateUiText\(`Thời gian còn lại \$\{formatClock\(secondsLeft\)\}`, state\.language\)\)/, 'the ticking timer label is translated where it is written');
});

/* -------------------------------------------------------------------------
 * beta6: every session starter owns the same three things — the view it lands
 * on, the XP baseline its summary measures against, and a clean session state.
 * These are the differences between "the button works" and "the button looks
 * like it works", so they are pinned on the shipped module, not on a helper.
 * ------------------------------------------------------------------------- */

// The shipped module source, used only for the structural guards below: the
// behaviour itself is asserted in the browser suite.
const appSource = appScript[1];

function sessionStarterBody(name) {
  const start = appSource.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `${name} exists in the shipped module`);
  // Slice to the next top-level function: the starters are small and flat.
  const rest = appSource.slice(start + 10);
  const end = rest.search(/\n  function [a-zA-Z]/);
  return end === -1 ? rest : rest.slice(0, end);
}

test('starting a session always lands on the study view', () => {
  // The classic starters share one helper, `openSession`, which is where the
  // view switch lives. The contract is unchanged: a session is rendered on the
  // study view, whichever starter opened it.
  const open = sessionStarterBody('openSession');
  assert.match(open, /view = 'learn'/, 'openSession switches to the study view before rendering');
  for (const name of ['startPrioritySession', 'startSession', 'startReviewSession']) {
    const body = sessionStarterBody(name);
    assert.match(body, /openSession\(/, `${name} opens its session through the shared helper`);
  }
  // A start from another screen must render the study view, not the old one.
  assert.match(open, /view = 'learn';[\s\S]*renderShell\(\)/,
    'the view switch happens before the render that shows the session');
});

test('every session starter captures its own XP baseline and resets session state', () => {
  // Every starter delegates to `openSession`, which is where the baseline and
  // the reset live. The priority session adds its own counters, but it must
  // not open a second, parallel path: a session that skipped the shared
  // setup would report the wrong XP and inherit the previous session's skips.
  const open = sessionStarterBody('openSession');
  assert.match(open, /sessionXpStart = calculateXp\(/, 'openSession records the XP baseline for its summary');
  assert.match(open, /skippedIds = new Set\(\)/, 'openSession starts with no inherited skipped questions');
  for (const name of ['startSession', 'startReviewSession', 'startPrioritySession']) {
    const body = sessionStarterBody(name);
    assert.match(body, /openSession\(/, `${name} goes through the shared helper`);
  }
  // The sprint is the early-return branch inside startSession and needs them too.
  const classic = sessionStarterBody('startSession');
  const sprintBranch = classic.slice(classic.indexOf("if (type === 'sprint')"), classic.indexOf('const sizes'));
  assert.match(sprintBranch, /openSession\(selected, 'sprint'\)/,
    'the sprint branch opens its session through the shared helper');
  assert.match(open, /timed: state\.studyConfig\.timed/,
    'the sprint honours the timed-practice toggle');
  assert.match(open, /sessionCtl\.startTimer\(/, 'the sprint starts the countdown it configured');
});

test('a start that cannot run explains itself instead of being a dead click', () => {
  // The blocked button stays operable and carries its reason, because a disabled
  // button is exactly the "nothing happens" experience this guard exists for.
  assert.match(appSource, /data-session="priority" aria-describedby="priority-summary"[\s\S]{0,120}data-blocked="true"/,
    'the start button links to the explanation and marks itself blocked');
  assert.doesNotMatch(appSource, /button\.disabled = summary\.disabled/,
    'the blocked start is not silently disabled');
  assert.match(appSource, /Không có từ nào thuộc nhóm đang bật\. Hãy bật thêm nhóm từ hoặc đổi trọng tâm\./,
    'the reason names the fix');
  assert.match(appSource, /'Không có từ nào thuộc nhóm đang bật\. Hãy bật thêm nhóm từ hoặc đổi trọng tâm\.':/,
    'the reason is translated in the English interface');
});

test('card toggles update in place so a typed answer is never discarded', () => {
  assert.match(appSource, /function refreshCardToggles\(/, 'the in-place refresh exists');
  assert.match(appSource, /if \(rerender && !refreshCardToggles\(id\)\) renderShell\(\);/,
    'the favourite toggle refreshes the card instead of re-rendering the shell');
  assert.match(appSource, /if \(!refreshCardToggles\(id\)\) renderShell\(\);/,
    'the hard-word toggle refreshes the card instead of re-rendering the shell');
  assert.match(appSource, /translateUiText\(on \? 'Bỏ đánh dấu từ khó' : 'Đánh dấu từ khó', state\.language\)/,
    'the refreshed accessible name is translated where it is written');
});

/* -------------------------------------------------------------------------
 * beta7: the phrase bank is a second data source with its own IDs, its own
 * storage key and its own practice flow. These tests pin the separation: a
 * phrase can never be counted, stored or graded as a vocabulary word.
 * ---------------------------------------------------------------------- */

test('the embedded phrase bank loads, validates and stays separate from the vocabulary', async () => {
  assert.equal(embeddedPhrases.length, 1094);
  assert.equal(embeddedPhrases[0].id, 'P001');
  assert.equal(embeddedPhrases.at(-1).id, 'P1094');
  assert.match(embeddedPhraseRaw, /^\[/);
  assert.doesNotMatch(embeddedPhraseRaw, /<\/script/i);
  assert.ok(Object.keys(PHRASE_TYPES).includes('phrasal-verb'));
  assert.equal(PHRASE_STORAGE_KEY, 'chuyen-anh.phrases.v1');
  assert.notEqual(PHRASE_STORAGE_KEY, 'chuyen-anh.progress.v1');

  const loaded = await loadPhrases(embeddedPhraseRaw);
  assert.equal(loaded.data.length, embeddedPhrases.length);
  assert.match(loaded.version, /^[0-9a-f]+-[0-9a-f]{8}$/);

  const vocabularyKeys = new Set(embeddedVocabulary.map(entry => normalize(entry.word)));
  for (const entry of loaded.data) {
    assert.ok(entry.phrase.trim().split(/\s+/).length >= 2, `${entry.id} is a phrase`);
    assert.ok(Object.hasOwn(PHRASE_TYPES, entry.type), `${entry.id} has a known type`);
    assert.ok(entry.sources.length > 0, `${entry.id} carries provenance`);
    assert.ok(!vocabularyKeys.has(normalize(entry.phrase)), `${entry.id} is not a vocabulary headword`);
    assert.equal(validatePhraseEntry(entry, 0), null);
  }

  await assert.rejects(() => loadPhrases('not json'), /JSON không hợp lệ/);
  await assert.rejects(() => loadPhrases(''), /Không tìm thấy dữ liệu cụm từ/);
  await assert.rejects(() => loadPhrases(JSON.stringify([{ ...embeddedPhrases[0], phrase: 'single' }])),
    /ít nhất hai từ/);
  await assert.rejects(() => loadPhrases(JSON.stringify([embeddedPhrases[0], { ...embeddedPhrases[1], phrase: embeddedPhrases[0].phrase }])),
    /Trùng cụm từ/);
  await assert.rejects(() => loadPhrases(JSON.stringify([embeddedPhrases[0], { ...embeddedPhrases[1], id: embeddedPhrases[0].id }])),
    /Trùng ID cụm từ/);

  const previousDocument = globalThis.document;
  globalThis.document = { getElementById: id => (id === 'phrase-data' ? { textContent: embeddedPhraseRaw } : null) };
  try {
    assert.equal((await loadPhrases()).data.length, embeddedPhrases.length);
  } finally {
    globalThis.document = previousDocument;
  }
});

test('phrase search covers type, level and Vietnamese meaning without touching word search', () => {
  const byType = searchPhrases(embeddedPhrases, '', { type: 'phrasal-verb' });
  assert.ok(byType.length > 0);
  assert.ok(byType.every(entry => entry.type === 'phrasal-verb'));

  const byLevel = searchPhrases(embeddedPhrases, '', { level: 'C1' });
  assert.ok(byLevel.length > 0);
  assert.ok(byLevel.every(entry => entry.tags.includes('level:C1')));

  const sample = embeddedPhrases.find(entry => entry.type === 'idiom');
  const hit = searchPhrases(embeddedPhrases, sample.phrase.split(' ')[0], { type: 'idiom' });
  assert.ok(hit.some(entry => entry.id === sample.id), 'the English phrase is searchable');
  const vietnamese = searchPhrases(embeddedPhrases, sample.meaning.split(',')[0].slice(0, 6));
  assert.ok(vietnamese.length > 0, 'the Vietnamese meaning is searchable');
  assert.equal(searchPhrases(embeddedPhrases, 'zzzz-not-a-phrase').length, 0);
  assert.equal(searchPhrases(embeddedPhrases, '', { type: 'all', level: 'all' }).length, embeddedPhrases.length);
});

test('a phrase question is generated from its own record and graded once', () => {
  const entry = embeddedPhrases.find(candidate => candidate.type === 'collocation');
  const unseen = buildPhraseQuestion(entry, embeddedPhrases, { phraseProgress: {} });
  assert.equal(unseen.mode, 'recognition', 'an unseen phrase is recognised first');
  assert.equal(unseen.answer, entry.phrase);
  assert.equal(unseen.prompt, entry.meaning);
  assert.equal(unseen.options.length, 4);
  assert.equal(unseen.options.filter(option => option.correct).length, 1);
  assert.equal(new Set(unseen.options.map(option => phraseKey(option.text))).size, 4, 'distractors are distinct');
  assert.ok(unseen.options.every(option => option.correct ? option.text === entry.phrase : embeddedPhrases.some(other => other.phrase === option.text)));

  const correctId = unseen.options.find(option => option.correct).id;
  assert.deepEqual(gradePhraseAnswer(unseen, correctId), { status: 'correct', correct: true, expected: entry.phrase });
  const wrongId = unseen.options.find(option => !option.correct).id;
  assert.equal(gradePhraseAnswer(unseen, wrongId).status, 'incorrect');
  assert.equal(gradePhraseAnswer(unseen, 'missing-option').status, 'empty');

  const practised = { [entry.id]: { attempts: 2, correct: 2, wrong: 0, lastPracticed: 1 } };
  assert.equal(phraseExerciseFor(entry, practised), 'recall');
  const recall = buildPhraseQuestion(entry, embeddedPhrases, { phraseProgress: practised });
  assert.equal(recall.mode, 'recall');
  assert.equal(recall.options, null);
  assert.equal(gradePhraseAnswer(recall, entry.phrase.toUpperCase()).status, 'correct', 'case is ignored');
  assert.equal(gradePhraseAnswer(recall, entry.phrase.replace(/ /g, '  ')).status, 'correct', 'spacing is ignored');
  assert.equal(gradePhraseAnswer(recall, '').status, 'empty');
  assert.equal(gradePhraseAnswer(recall, `${entry.phrase}zz`).status, 'incorrect');

  const withDash = embeddedPhrases.find(candidate => candidate.phrase.includes(' '));
  assert.equal(phraseKey('  Well—being '), phraseKey('well being'), 'dash and spacing fold');
  assert.equal(phraseKey('put  OFF'), phraseKey('put off'));
  assert.notEqual(phraseKey('give up'), phraseKey('give in'));
  assert.ok(withDash);
});

test('phrase progress has its own store and sanitises whatever it is given', () => {
  const sanitised = sanitizePhraseProgress({
    P001: { attempts: 3, correct: 2, wrong: 5, lastPracticed: 10 },
    P002: { attempts: 0, correct: 0, wrong: 0 },
    'not-an-id': { attempts: 2, correct: 1, wrong: 1 },
    P003: 'nonsense',
    P004: { attempts: '2', correct: '9', wrong: '-3', lastPracticed: 'soon' }
  });
  assert.deepEqual(Object.keys(sanitised), ['P001', 'P004']);
  assert.deepEqual(sanitised.P001, { attempts: 3, correct: 2, wrong: 1, lastPracticed: 10 });
  assert.deepEqual(sanitised.P004, { attempts: 2, correct: 2, wrong: 0, lastPracticed: null });
  assert.deepEqual(sanitizePhraseProgress(null), {});

  const storage = store();
  assert.equal(savePhraseProgress({ P001: { attempts: 1, correct: 1, wrong: 0, lastPracticed: 5 } }, storage), true);
  assert.equal(storage.getItem('chuyen-anh.phrases.v1'), JSON.stringify({ P001: { attempts: 1, correct: 1, wrong: 0, lastPracticed: 5 } }));
  assert.equal(storage.getItem('chuyen-anh.progress.v1'), null, 'phrase progress never writes the word store');
  assert.deepEqual(loadPhraseProgress(storage), { P001: { attempts: 1, correct: 1, wrong: 0, lastPracticed: 5 } });
  assert.equal(savePhraseProgress({}, failingStore()), false);

  const recorded = recordPhraseAttempt({}, 'P001', true, 1234);
  assert.deepEqual(recorded.P001, { attempts: 1, correct: 1, wrong: 0, lastPracticed: 1234 });
  assert.deepEqual(recordPhraseAttempt(recorded, 'bad-id', true), recorded, 'an unknown id is ignored');
  assert.equal(recordPhraseAttempt(recorded, 'P001', false).P001.wrong, 1);
  assert.equal(phraseState(recorded.P001), STATES.LEARNING);
  assert.equal(phraseState({ attempts: 3, correct: 3, wrong: 0 }), STATES.REVIEW);
  assert.equal(phraseState({ attempts: 2, correct: 0, wrong: 2 }), STATES.WEAK);
  assert.equal(phraseState(undefined), STATES.NEW);
  assert.deepEqual(phraseStats({ P001: { attempts: 2, correct: 1, wrong: 1 } }, [{ id: 'P001' }, { id: 'P002' }]),
    { total: 2, practiced: 1, attempts: 2, correct: 1, accuracy: 50 });
});

test('a phrase session prefers unseen and weak phrases and honours the filters', () => {
  const pool = embeddedPhrases.slice(0, 4);
  const progress = {
    [pool[0].id]: { attempts: 4, correct: 4, wrong: 0, lastPracticed: 99 }, // mastered
    [pool[1].id]: { attempts: 2, correct: 0, wrong: 2, lastPracticed: 50 }, // weakest
    [pool[2].id]: { attempts: 1, correct: 1, wrong: 0, lastPracticed: 10 }  // learned once
  };
  const session = selectPhraseSession(pool, progress, { size: 4 });
  assert.deepEqual(session.map(entry => entry.id), [pool[3].id, pool[1].id, pool[2].id, pool[0].id],
    'never practised first, then the least accurate, then the stalest');
  assert.equal(selectPhraseSession(pool, progress, { size: 2 }).length, 2);
  assert.equal(selectPhraseSession([], {}, { size: 10 }).length, 0);

  const typed = selectPhraseSession(embeddedPhrases, {}, { size: 6, type: 'idiom', level: 'C1' });
  assert.ok(typed.length > 0);
  assert.ok(typed.every(entry => entry.type === 'idiom' && entry.tags.includes('level:C1')));
  assert.equal(selectPhraseSession(embeddedPhrases, {}, { size: 9999 }).length, embeddedPhrases.length);
});

test('phrase progress rides along in the backup without breaking v1 files', () => {
  const full = createInitialProgress('1', 0);
  const base = {
    progress: { '1': full },
    prefs: { ...DEFAULT_PREFS },
    favorites: new Set(['1']),
    history: [],
    streak: { current: 0, longest: 0, lastDate: null }
  };
  const withoutPhrases = exportProgressBundle(base);
  assert.equal('phrases' in withoutPhrases, false, 'a file exported without phrase data carries no phrase block');
  const withPhrases = exportProgressBundle({ ...base, phrases: { P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 7 } } });
  assert.deepEqual(withPhrases.phrases, { P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 7 } });

  assert.equal(validateImportPayload(withoutPhrases).phrases, null, 'an older file says nothing about phrases');
  const imported = validateImportPayload(withPhrases);
  assert.deepEqual(imported.phrases, { P001: { attempts: 2, correct: 1, wrong: 1, lastPracticed: 7 } });
  assert.throws(() => validateImportPayload({ ...withPhrases, phrases: 'nope' }), /Tiến độ cụm từ không hợp lệ/);
  assert.throws(() => validateImportPayload({ ...withPhrases, phrases: ['P001'] }), /Tiến độ cụm từ không hợp lệ/);
  assert.throws(() => validateImportPayload({ ...withPhrases, phrases: null }), /Tiến độ cụm từ không hợp lệ/);
});

test('the phrase bank is wired into the shell, reset and localisation', () => {
  assert.match(appSource, /navButton\('phrases', 'layers', 'Cụm từ'\)/, 'the phrase view has a navigation entry');
  assert.match(appSource, /else if \(view === 'phrases'\) renderPhrases\(content\)/);
  assert.match(appSource, /else if \(view === 'phrase-practice'\) renderPhrasePractice\(content\)/);
  assert.match(appSource, /phraseProgress = loadPhraseProgress\(storage\)/);
  assert.match(appSource, /phrases: state\.phraseProgress/, 'the backup exports phrase progress');
  // Order-based, not proximity-based: the old form allowed exactly 120 characters between the two,
  // so adding a comment inside the reset broke a test that was not about formatting.
  {
    const resetAt = appSource.indexOf('function resetProgress()');
    assert.ok(resetAt >= 0, 'the reset must exist');
    const resetBody = appSource.slice(resetAt, appSource.indexOf('document.addEventListener(', resetAt));
    const clear = resetBody.indexOf('state.phraseProgress = {};');
    const save = resetBody.indexOf('savePhraseProgress(state.phraseProgress, storage)');
    assert.ok(clear >= 0 && save > clear, 'resetting the profile clears the phrase store too, after emptying it in memory');
  }
  assert.match(appSource, /if \(!savePhraseProgress\(phraseProgress, storage\)\) toast\('Không thể lưu tiến độ cụm từ trên thiết bị này\.', 'error'\)/,
    'a failed phrase write is reported, never followed by a success toast');
  assert.match(appSource, /await loadPhrases\(\)[\s\S]{0,200}phraseBankError/,
    'a broken phrase block is reported instead of stopping the word app');
  // Dataset text stays untranslated in both interfaces.
  for (const entry of embeddedPhrases.slice(0, 60)) {
    assert.equal(translateUiText(entry.meaning, 'en'), entry.meaning);
    assert.equal(translateUiText(entry.phrase, 'en'), entry.phrase);
  }
  assert.equal(translateUiText('Cụm từ', 'en'), 'Phrases');
  assert.equal(translateUiText('Luyện 10 cụm', 'en'), 'Practise 10 phrases');
  assert.equal(translateUiText('4 cụm · hiển thị 4 cụm đầu', 'en'), '4 phrases · first 4 shown');
});

test('search highlighting never breaks the text it escapes', () => {
  // Highlighting used to run on the escaped string, so a query that matched an
  // entity name split the entity and the learner saw "A &amp; B".
  assert.equal(highlightMatch('A & B', '&'), 'A <mark>&amp;</mark> B');
  assert.equal(highlightMatch('A & B', 'amp'), 'A &amp; B');
  assert.equal(highlightMatch("don't", '#39'), 'don&#39;t');
  assert.equal(highlightMatch('A < B', 'lt'), 'A &lt; B');
  assert.equal(highlightMatch('Adverse conditions', 'vers'), 'Ad<mark>vers</mark>e conditions');
  assert.equal(highlightMatch('<script>', 'SCRIPT'), '&lt;<mark>script</mark>&gt;');
  assert.equal(highlightMatch('a+b', 'a+b'), '<mark>a+b</mark>');
  assert.equal(highlightMatch('anything', '   '), 'anything');
  assert.equal(highlightMatch(undefined, 'x'), '');
  // V8 compiles a RegExp body lazily, so the constructor can succeed and the
  // first replace() can still throw: a query with tens of thousands of atoms
  // (the search field has no length cap) overflows the engine's matcher. The
  // function must degrade to its documented no-highlight contract instead of
  // crashing the search draw path (regression: 2026-11-27 audit, CR-SR6-1).
  assert.equal(highlightMatch('searchable text', '*'.repeat(40_000)), 'searchable text');
  assert.equal(highlightMatch('searchable text', '?'.repeat(60_000)), 'searchable text');
  assert.equal(highlightMatch('a b', '+'.repeat(40_000)), 'a b');
  // A huge source with a normal query still highlights every match.
  assert.equal(
    highlightMatch('word '.repeat(20_000).trim(), 'word').split('<mark>word</mark>').length - 1,
    20_000
  );
});

test('relative review times are plural-correct in both languages', () => {
  const now = Date.now();
  assert.equal(formatNextReview(now - 1000, 'en'), 'due now');
  assert.equal(formatNextReview(now - 1000, 'vi'), 'đến hạn');
  assert.equal(formatNextReview(now + 30 * 60000, 'en'), 'in 1 hour');
  assert.equal(formatNextReview(now + 30 * 60000, 'vi'), '1 giờ nữa');
  assert.equal(formatNextReview(now + 3 * 3600000, 'en'), 'in 3 hours');
  assert.equal(formatNextReview(now + 25 * 3600000, 'en'), 'in 2 days');
  assert.equal(formatNextReview(now + 5 * 86400000, 'en'), 'in 5 days');
  assert.equal(formatNextReview(now + 5 * 86400000, 'vi'), '5 ngày nữa');
});

test('a headword a learner cannot type is never asked as a typed exercise', () => {
  // "Lest + S + (should) V-bare" and the two idiom rows carry dictionary
  // notation. A spelling card for them asks for an impossible answer, so the
  // planner must not offer fill-en and the generator must fall back to a mode
  // that shows options.
  assert.equal(isTypableHeadword('Adverse'), true);
  assert.equal(isTypableHeadword('give up'), true);
  assert.equal(isTypableHeadword("burn one's bridges/boats"), false);
  assert.equal(isTypableHeadword('Lest + S + (should) V-bare'), false);
  assert.equal(isTypableHeadword('Rear its (ugly) head'), false);
  const untypable = embeddedVocabulary.filter(entry => !isTypableHeadword(entry.word));
  assert.ok(untypable.length >= 3, 'the dataset still contains notation headwords');
  for (const entry of untypable) {
    const item = { vocab: entry, progress: createInitialProgress(entry.id, 0) };
    assert.equal(exerciseAvailability(EXERCISE_TYPES.FILL_EN, item, embeddedVocabulary), false,
      `${entry.word} must not be offered as fill-en`);
    assert.notEqual(generateQuestion(item, embeddedVocabulary, 'spelling').mode, 'spelling',
      `${entry.word} must not be asked as a spelling card`);
  }
  assert.ok(embeddedVocabulary.some(entry => isTypableHeadword(entry.word)), 'typable words still get spelling');
});

/* ---------------------------------------------------------------------------
 * RC1 regressions.
 * ------------------------------------------------------------------------- */

// RC1 finding: while a session was open, a *modified* key pressed the flashcard
// shortcut. Ctrl+F added the current word to the hard-word list and blocked the
// browser's Find; Ctrl+R would have queued a practice retry instead of reloading.
test('a modified key is never a flashcard shortcut', () => {
  assert.equal(acceptsShortcutKey({ key: 'f' }), true, 'the documented shortcut still works');
  assert.equal(acceptsShortcutKey({ key: '1', ctrlKey: true }), false, 'Ctrl+1 switches browser tabs');
  assert.equal(acceptsShortcutKey({ key: 'f', ctrlKey: true }), false, 'Ctrl+F is find in page');
  assert.equal(acceptsShortcutKey({ key: 'r', metaKey: true }), false, 'Cmd+R reloads the page');
  assert.equal(acceptsShortcutKey({ key: 'f', ctrlKey: true, metaKey: true }), false);
  assert.equal(acceptsShortcutKey({ key: ' ', altKey: true }), false);
  // RC1 follow-up (review round 2): Shift is a browser/OS modifier too. Shift+Space
  // scrolls a page up, and Shift+<letter> is simply how a capital letter is typed;
  // before this was rejected, Shift+F wrote the hard-word list and Shift+Space
  // revealed the answer.
  assert.equal(acceptsShortcutKey({ key: 'F', shiftKey: true }), false, 'Shift+F is a capital letter, not a shortcut');
  assert.equal(acceptsShortcutKey({ key: ' ', shiftKey: true }), false, 'Shift+Space scrolls back up');
  assert.equal(acceptsShortcutKey({ key: 'R', shiftKey: true }), false);
  assert.equal(acceptsShortcutKey({ key: 'Enter', shiftKey: true }), false);
  assert.equal(acceptsShortcutKey({ key: 'f', isComposing: true }), false, 'IME composition is not a shortcut');
  assert.equal(acceptsShortcutKey(null), false, 'no event is not a shortcut');
});

// RC1 finding: English counted labels did not agree with their count
// ("1 turns", "Longest 1 days", "1 pairs · 1 board", "1 results").
test('English counted labels use singular and plural forms', () => {
  assert.equal(pluralCount(1, 'turn', 'turns'), '1 turn');
  assert.equal(pluralCount(2, 'turn', 'turns'), '2 turns');
  const singularCases = [
    ['1 lượt', '1 turn'],
    ['1 lượt còn lại', '1 turn left'],
    ['Dài nhất 1 ngày', 'Longest 1 day'],
    ['1 cặp · 1 bàn', '1 pair · 1 board'],
    ['1 từ · 1 bàn', '1 word · 1 board'],
    ['1 từ / phiên', '1 word / session'],
    ['1 kết quả', '1 result'],
    ['1 thẻ', '1 card'],
    ['1 phiên', '1 session'],
    ['1 từ mới', '1 new word'],
    // RC1 follow-up: counted labels the first pass left plural-only. Each one is
    // reachable with ordinary data: a one-card session, one practice retry, the
    // first wrong answer on a word, and a next review one day away.
    ['1 / 1 lượt · 1 còn lại', '1 / 1 turn · 1 left'],
    ['Luyện lại: 1 đúng · 0 chưa đúng / 1 lượt. Không tính vào độ chính xác lần đầu hay lịch ôn.',
      'Practice retries: 1 correct · 0 not correct / 1 turn. Not included in first-pass accuracy or the review schedule.'],
    ['Củng cố: 1 đúng · 0 chưa đúng / 1 lượt, kiểm tra lại sau vài thẻ khác. Không tính vào độ chính xác lần đầu hay lịch ôn.',
      'Consolidation: 1 correct · 0 not correct / 1 turn, checked after a few other cards. Not included in first-pass accuracy or the review schedule.'],
    ['Bạn sai từ này 1 lần. Đã xếp một lượt gõ lại sau các thẻ còn lại; từ vẫn đến hạn ôn.',
      'You have missed this word 1 time. A typed retry is queued after the remaining cards; the word is still due for review.'],
    ['1 ngày nữa', 'in 1 day'],
    ['1 giờ nữa', 'in 1 hour'],
    ['1 cụm từ', '1 phrase'],
    ['1 cụm từ · hiển thị 1 cụm đầu', '1 phrase · first 1 shown'],
    ['1 cụm.', '1 phrase.'],
    ['Học cấp tốc · 1 từ / phiên', 'Study sprint · 1 word / session'],
    ['Xếp 1 từ ưu tiên: đến hạn, từ yếu, rồi từ mới — mỗi từ được hỏi ở mức bạn đã chứng minh và nhắc lại một lượt sau vài thẻ nếu chưa vững.',
      'Queues 1 prioritised word: due, then weak, then new — each word is asked at the level you have demonstrated and repeated once after a few cards if it is not yet solid.'],
    // These two labels carry an adjective between the count and the noun, so the
    // count-of-one sweep in the next test cannot inspect them; they are pinned here.
    ['1 từ đủ điều kiện · xếp 1 · 1 đến hạn · 1 từ yếu', '1 eligible word · 1 queued · 1 due · 1 weak']
  ];
  for (const [source, expected] of singularCases) {
    assert.equal(translateUiText(source, 'en'), expected, `singular form for "${source}"`);
  }
  const pluralCases = [
    ['4 lượt', '4 turns'],
    ['Dài nhất 3 ngày', 'Longest 3 days'],
    ['2 cặp · 2 bàn', '2 pairs · 2 boards'],
    ['20 từ mới', '20 new words'],
    ['13/10/2026 · 4 thẻ', '13/10/2026 · 4 cards']
  ];
  for (const [source, expected] of pluralCases) {
    assert.equal(translateUiText(source, 'en'), expected, `plural form for "${source}"`);
  }
});

// RC1 review round 3: the search-count pattern handed the raw Vietnamese number to
// pluralCount. pluralCount decides with Number(count), so Vietnamese "1.000" (one
// thousand) read as the decimal 1.0 and produced "1.000 word" — singular, *and*
// still grouped the Vietnamese way inside the English interface. The count is now
// normalised with the same formatCount helper the sibling "từ gốc" pattern and the
// real page header already use, so the noun and the digits cannot disagree.
test('the search count is normalised before its noun is chosen', () => {
  const header = count => `Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · ${count} từ.`;
  const english = count => translateUiText(header(count), 'en');
  const prefix = 'Search English, Vietnamese, part of speech, tags, or examples · ';
  assert.equal(english('1'), `${prefix}1 word.`, 'a count of one must stay singular');
  assert.equal(english('0'), `${prefix}0 words.`, 'zero takes the plural');
  assert.equal(english('5'), `${prefix}5 words.`);
  assert.equal(english('1.000'), `${prefix}1,000 words.`,
    'a Vietnamese-grouped thousand is grouped the English way and stays plural');
  assert.equal(english('1.001'), `${prefix}1,001 words.`);
  assert.equal(english('5.112'), `${prefix}5,112 words.`);
  assert.equal(english('10.000'), `${prefix}10,000 words.`);
  // The Tra cứu result line groups its count the same way, in both languages, and
  // the archived scope note survives translation.
  assert.equal(translateUiText('1271 kết quả · trang 1/26', 'en'), '1,271 results · page 1 of 26');
  assert.equal(translateUiText('1 kết quả · trang 1/1', 'en'), '1 result · page 1 of 1');
  // The archived scope note is rendered as its own element, so each text node
  // translates by itself; the separator between them is its own aria-hidden
  // element, so neither translatable node carries it. A single node carrying both
  // used to come out half-translated (English count, Vietnamese tail).
  assert.equal(translateUiText('mục lưu trữ không vào phiên học', 'en'), 'archived entries are outside study sessions');
  assert.equal(translateUiText('1.271 kết quả · trang 1/26', 'en'), '1,271 results · page 1 of 26');
  assert.match(appScript[1], /<span class="results-scope">mục lưu trữ không vào phiên học<\/span>/);
  assert.match(appScript[1], /<span class="results-sep" aria-hidden="true"> · <\/span><span class="results-scope">/,
    'the count and the scope note stay separate text nodes, so each translates on its own');
  assert.doesNotMatch(styleBlock[1], /\.results-scope::before/,
    'the separator is markup, not CSS content: copy-paste and assistive tech must see it');
  assert.match(styleBlock[1], /\.results-scope \{ color: var\(--muted\)/,
    'the scope note keeps the muted emphasis it had inside the count line');
  // The sibling pattern behind the real page header keeps the same behaviour.
  assert.equal(translateUiText('Tìm theo tiếng Anh, tiếng Việt, từ loại, tag hoặc ví dụ · 5.112 từ trọng tâm · 944 từ lưu trữ.', 'en'),
    `${prefix}5,112 focus words · 944 archived words.`);
  // Vietnamese rendering is untouched.
  assert.equal(translateUiText(header('1.000'), 'vi'), header('1.000'));
});

// RC1 follow-up (review round 2): the first pass fixed the labels it had found, and
// its report then claimed the helper backed "every counted pattern". A sweep of the
// translation table proved that claim too strong: 22 translation sites (21 pattern
// entries plus one inline summary line) still hard-coded the plural, yielding 20
// distinct English labels on the pre-fix build; three of them were reproduced in
// Chromium (a one-card session, one practice retry, the first wrong answer on a word).
// Instead of adding one assertion per string found, this test derives a count-of-one
// sample from every counted pattern in the shipped table, so a *new* pattern that
// forgets the singular fails here instead of reaching a learner.
//
// Known limits of the sweep, stated so they are not mistaken for coverage: it only
// inspects the token immediately after a count, so a plural that follows an adjective
// ("1 eligible words") escapes it and has to be pinned explicitly above; and it only
// exercises a count of one, so a grouping-separator bug ("1.000 words") is covered by
// the search-count test instead.
test('every counted English pattern agrees with a count of one', () => {
  const pluralNouns = new Set(['words', 'turns', 'phrases', 'cards', 'days', 'hours', 'times', 'pairs',
    'boards', 'results', 'sessions', 'items', 'headwords', 'questions']);
  const blocks = [
    html.match(/EN_UI_PATTERNS = \[([\s\S]*?)\n\];/),
    html.match(/EN_UI_SPRINT_PATTERNS = \[([\s\S]*?)\n\];/)
  ];
  assert.ok(blocks[0] && blocks[1], 'both translation pattern tables must be present');
  const patterns = [];
  for (const block of blocks) {
    for (const line of block[1].split('\n')) {
      const found = line.match(/^\s*\[\/\^(.*?)\$\/,\s*\(_m/);
      if (found) patterns.push(found[1]);
    }
  }
  assert.ok(patterns.length > 90, `the sweep must cover the shipped table (found ${patterns.length})`);

  // Turn one Vietnamese pattern into a sample sentence whose counts are all 1.
  // Non-capturing optional groups are dropped with a paren scan so nested counts
  // (for example "(?: · trang 1/1)?") do not survive as regex syntax.
  const sample = source => {
    let text = '';
    for (let index = 0; index < source.length; index += 1) {
      if (!source.startsWith('(?:', index)) { text += source[index]; continue; }
      let depth = 0;
      let close = index;
      for (; close < source.length; close += 1) {
        if (source[close] === '(') depth += 1;
        else if (source[close] === ')') { depth -= 1; if (depth === 0) break; }
      }
      if (source[close + 1] === '?') { index = close + 1; continue; }
      text += source.slice(index + 3, close);
      index = close;
    }
    const swap = (from, to) => { text = text.split(from).join(to); };
    swap('(\\d{2}:\\d{2})', '00:00');
    swap('(\\d{2}\\/\\d{2}\\/\\d{4})', '01/01/2026');
    swap('(\\d{4})', '2026');
    swap('([\\d.,]+)', '1');
    swap('(\\d+)', '1');
    swap('(.+)', 'x');
    text = text.replace(/\(([^|()]+)\|[^()]*\)/g, '$1');
    swap('\\s*', ' ');
    swap('\\s', ' ');
    swap('\\/', '/');
    swap('\\.', '.');
    return text.replace(/\\(.)/g, '$1');
  };

  const checked = [];
  for (const source of patterns) {
    const vietnamese = sample(source);
    const english = translateUiText(vietnamese, 'en');
    if (english === vietnamese) continue; // the generated sample does not match this pattern
    checked.push(english);
    // Review round 3: a full stop used to stay glued to the noun ("1 phrases."), so a
    // plural at the end of a sentence was invisible to this check.
    const words = english.split(/[\s·,;:/().]+/);
    for (let index = 0; index < words.length - 1; index += 1) {
      if (words[index] !== '1') continue;
      assert.equal(pluralNouns.has(words[index + 1]), false,
        `"${vietnamese}" became "${english}", which puts a plural after 1`);
    }
  }
  assert.ok(checked.length > 90, `the sweep must actually translate samples (translated ${checked.length})`);
});

// RC1 finding: two strings in the exam screen stayed Vietnamese in English mode.
test('the exam archive scope panel is localised in English', () => {
  assert.equal(translateUiText('1 từ mới', 'en'), '1 new word');
  const scope = 'Nguồn đăng lại; 22 bản HTML/OCR cần soát, vẫn mở luyện tập có chấm với khóa đáp án độ tin cậy thấp. Các mục trích xuất khác chưa được xác minh từng câu.';
  const translated = translateUiText(scope, 'en');
  assert.notEqual(translated, scope, 'the archive scope sentence must not stay Vietnamese');
  assert.match(translated, /Republished sources/);
  assert.doesNotMatch(translated, /[ăâđêôơưàáảãạ]/, 'no Vietnamese diacritics are left behind');
  // Vietnamese mode is untouched.
  assert.equal(translateUiText(scope, 'vi'), scope);
});


/* ------------------------------------------------------------------ *
 * RC2 regressions: four-option contract, matching selection machine,
 * first-look coverage and vocabulary reconciliation.
 * ------------------------------------------------------------------ */

const rc2Heads = embeddedVocabulary.filter(entry => !entry.familyHead);
const rc2Item = entry => ({ vocab: entry, progress: createInitialProgress(entry.id, 0), taught: true });

test('rc2: a four-option question offers exactly four distinct options or is explicitly unavailable', () => {
  // Real data: a deterministic stride across the whole headword inventory.
  let generated = 0;
  for (let index = 0; index < rc2Heads.length; index += 211) {
    const entry = rc2Heads[index];
    const question = generateQuestion(rc2Item(entry), rc2Heads, 'mc4');
    generated += 1;
    assert.equal(question.exercise, 'mc4', `${entry.word}: the turn keeps its mc4 identity`);
    assert.equal(question.mode, MODES.RECOGNITION, 'mc4 shares the recognition generation path');
    assert.equal(question.options.length, 4, `${entry.word}: exactly four options`);
    assert.equal(question.options.filter(option => option.correct).length, 1, 'exactly one correct option');
    const correct = question.options.find(option => option.correct);
    assert.equal(correct.id, entry.id, 'the correct key stays attached to the answer option after shuffling');
    assert.equal(correct.text, entry.meaning);
    assert.equal(new Set(question.options.map(option => normalize(option.text))).size, 4,
      `${entry.word}: no duplicated answer text after normalization`);
    assert.equal(question.options.filter(option => option.id === entry.id).length, 1, 'the answer appears once');
    assert.equal(app.gradeAnswer(question, correct.id).correct, true);
    const wrong = question.options.find(option => !option.correct);
    assert.equal(app.gradeAnswer(question, wrong.id).correct, false);
  }
  assert.ok(generated >= 20, 'the stride really sampled the inventory');
  // Insufficient candidate pool: the exercise is unavailable and a generated
  // question says so instead of silently offering fewer than four options.
  const tiny = rc2Heads.slice(0, 3);
  assert.equal(app.exerciseAvailability('mc4', rc2Item(tiny[0]), tiny), false);
  assert.equal(app.countDistractorCandidates(tiny, tiny[0], 'meaning'), 2);
  const unavailable = generateQuestion(rc2Item(tiny[0]), tiny, 'mc4');
  assert.equal(unavailable.unavailable, true);
  assert.equal(unavailable.unavailableReason, 'insufficient-distractors');
  assert.equal(unavailable.options.length, 0, 'an unavailable question exposes no short option list');
  // The directional multiple-choice types share the same full-pool rule.
  assert.equal(app.exerciseAvailability('mc_en_vi', rc2Item(tiny[0]), tiny), false,
    'a two-option set is not presented as an available multiple-choice exercise');
});

test('rc2: four-option configuration round-trips and older configurations stay usable', () => {
  const map = new Map();
  const storage = { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)) };
  const enabledOnly = app.sanitizeStudyConfig({
    exercises: { mc_en_vi: false, mc_vi_en: false, mc4: true, fill_vi: false, fill_en: false, cloze: false, match: false, flashcard: false }
  });
  assert.equal(app.saveStudyConfig(enabledOnly, storage), true);
  assert.deepEqual(app.loadStudyConfig(storage).exercises, enabledOnly.exercises,
    'an mc4-only configuration survives save/load');
  // A stored rc1 configuration has no mc4 key: its own choices keep their
  // meaning and the new type simply starts off.
  const rc1Shape = app.sanitizeStudyConfig({
    exercises: { mc_en_vi: true, mc_vi_en: false, fill_vi: true, fill_en: false, cloze: false, match: true, flashcard: false }
  });
  assert.equal(rc1Shape.exercises.mc4, false);
  assert.equal(rc1Shape.exercises.mc_en_vi, true);
  assert.equal(rc1Shape.exercises.match, true);
  // A backup whose study block predates mc4 still imports; one carrying mc4
  // keeps it. The v1 schema itself is unchanged.
  const bundle = exportProgressBundle({
    progress: {}, prefs: DEFAULT_PREFS, favorites: new Set(), history: [],
    streak: { current: 0, longest: 0, lastDate: null }, study: enabledOnly
  });
  assert.equal(bundle.version, 1);
  assert.equal(validateImportPayload(JSON.parse(JSON.stringify(bundle))).study.exercises.mc4, true);
});

test('rc2: changing a matching selection never grades; only completing a pair does', () => {
  const empty = { selectedWord: null, selectedMeaning: null, resolvedIds: new Set() };
  // Left-column changes are pure selection moves, however often they repeat.
  let state = app.applyMatchSelection(empty, 'word', 'A');
  assert.equal(state.attempt, null);
  assert.equal(state.selectedWord, 'A');
  state = app.applyMatchSelection(state, 'word', 'B');
  assert.equal(state.attempt, null, 'picking a different word is not an attempt');
  assert.equal(state.selectedWord, 'B');
  state = app.applyMatchSelection(state, 'word', 'C');
  assert.equal(state.attempt, null);
  // The click that fills the empty column completes the one attempt.
  state = app.applyMatchSelection(state, 'meaning', 'M');
  assert.deepEqual(state.attempt, { wordId: 'C', meaningId: 'M' });
  assert.equal(state.selectedWord, null, 'selections clear with the attempt');
  assert.equal(state.selectedMeaning, null);
  // Replaying either half after the attempt cannot grade it twice.
  const replay = app.applyMatchSelection(state, 'meaning', 'M');
  assert.equal(replay.attempt, null);
  assert.equal(replay.selectedMeaning, 'M');
  // Meaning-first play is symmetric, and re-picking a meaning only moves it.
  let mirror = app.applyMatchSelection(empty, 'meaning', 'M');
  mirror = app.applyMatchSelection(mirror, 'meaning', 'N');
  assert.equal(mirror.attempt, null, 'picking a different meaning is not an attempt');
  mirror = app.applyMatchSelection(mirror, 'word', 'A');
  assert.deepEqual(mirror.attempt, { wordId: 'A', meaningId: 'N' });
  // Picking the selected tile again deselects it, ungraded.
  const toggled = app.applyMatchSelection(app.applyMatchSelection(empty, 'word', 'A'), 'word', 'A');
  assert.equal(toggled.selectedWord, null);
  assert.equal(toggled.attempt, null);
  // A stale both-selected state restarts from the new pick, never an attempt.
  const stale = app.applyMatchSelection({ selectedWord: 'A', selectedMeaning: 'M' }, 'word', 'B');
  assert.equal(stale.attempt, null);
  assert.equal(stale.selectedWord, 'B');
  assert.equal(stale.selectedMeaning, null);
  // Resolved tiles and malformed input are ignored.
  assert.equal(app.applyMatchSelection({ ...empty, resolvedIds: new Set(['A']) }, 'word', 'A').selectedWord, null);
  assert.equal(app.applyMatchSelection(empty, 'middle', 'A').attempt, null);
  assert.equal(app.applyMatchSelection(null, 'word', 'A').selectedWord, 'A');
  assert.equal(app.applyMatchSelection(empty, 'word', '').selectedWord, null);
});

test('rc2: a matching board never repeats a word or a meaning', () => {
  const mk = (id, word, meaning) => ({
    id, word, pos: 'v', meaning, examples: [], tags: [], synonyms: [], antonyms: [],
    collocations: [], wordFamily: '', register: '', connotation: '', notes: ''
  });
  const fixture = [
    mk('1', 'allow', 'cho phép'), mk('2', 'permit', 'cho phép'), mk('3', 'deny', 'từ chối'),
    mk('4', 'refuse', 'khước từ'), mk('5', 'accept', 'chấp nhận'), mk('6', 'offer', 'đề nghị'),
    mk('7', 'ask', 'hỏi'), mk('8', 'tell', 'nói')
  ];
  assert.equal(app.isUnambiguousMatchGroup(fixture.slice(0, 4)), false,
    'the first four entries repeat one gloss, so they cannot share a board');
  const plan = app.buildExercisePlan(fixture.map(rc2Item), {
    exercises: { ...app.DEFAULT_EXERCISES, match: true }, vocabulary: fixture
  });
  const boards = plan.turns.filter(turn => turn.type === 'match');
  assert.ok(boards.length >= 1, 'a board is still built from the unambiguous subset');
  for (const board of boards) assert.equal(app.isUnambiguousMatchGroup(board.items), true);
  const cards = plan.turns.reduce((total, turn) => total + (turn.type === 'match' ? turn.items.length : 1), 0);
  assert.equal(cards, fixture.length, 'no eligible word is lost when a board skips a duplicate gloss');
  // Real data: every board in a large mixed plan is unambiguous.
  const realPlan = app.buildExercisePlan(rc2Heads.slice(0, 60).map(rc2Item), {
    exercises: { ...app.DEFAULT_EXERCISES, match: true }, vocabulary: rc2Heads
  });
  for (const turn of realPlan.turns) {
    if (turn.type === 'match') assert.equal(app.isUnambiguousMatchGroup(turn.items), true);
  }
});

test('rc2: recall distractors never repeat the prompt gloss', () => {
  const mk = (id, word, meaning) => ({
    id, word, pos: 'v', meaning, examples: [], tags: [], synonyms: [], antonyms: [],
    collocations: [], wordFamily: '', register: '', connotation: '', notes: ''
  });
  const fixture = [
    mk('1', 'allow', 'cho phép'), mk('2', 'permit', 'cho phép'), mk('3', 'deny', 'từ chối'),
    mk('4', 'refuse', 'khước từ'), mk('5', 'accept', 'chấp nhận')
  ];
  for (let attempt = 0; attempt < 25; attempt += 1) {
    const question = generateQuestion(rc2Item(fixture[0]), fixture, MODES.RECALL);
    assert.equal(question.options.some(option => option.text === 'permit'), false,
      'another headword with the same recorded gloss is not a wrong option');
  }
  // Real data: for every headword sharing its gloss, a generated recall
  // question offers no distractor that owns that gloss.
  const byMeaning = new Map();
  for (const entry of rc2Heads) {
    const key = normalize(entry.meaning);
    if (!byMeaning.has(key)) byMeaning.set(key, []);
    byMeaning.get(key).push(entry);
  }
  const shared = [...byMeaning.values()].filter(group => group.length > 1);
  assert.ok(shared.length > 100, 'the shipped data really contains shared glosses');
  const byId = new Map(rc2Heads.map(entry => [entry.id, entry]));
  let checked = 0;
  for (const group of shared.slice(0, 40)) {
    const entry = group[0];
    const question = generateQuestion(rc2Item(entry), rc2Heads, MODES.RECALL);
    checked += 1;
    for (const option of question.options) {
      if (option.id === entry.id) continue;
      assert.notEqual(normalize(byId.get(option.id).meaning), normalize(entry.meaning),
        `${entry.word}: distractor ${option.text} shares the prompt gloss`);
    }
  }
  assert.equal(checked, 40);
});

test('rc2: every turn shape introduces a new word before grading it', () => {
  const fresh = entry => ({ vocab: entry, progress: createInitialProgress(entry.id, 0) });
  const studied = entry => ({
    vocab: entry,
    progress: { ...createInitialProgress(entry.id, 0), state: STATES.LEARNING, correctCount: 1 }
  });
  // Single cards keep the established rule, whatever the exercise.
  assert.equal(app.turnNeedsFirstLook(fresh(rc2Heads[0])), true);
  assert.equal(app.turnNeedsFirstLook(studied(rc2Heads[0])), false);
  // A board needs an introduction while any pair is new; only those pairs
  // are introduced, and marking them taught ends the introduction.
  const board = {
    match: true,
    pairs: [fresh(rc2Heads[0]), studied(rc2Heads[1]), fresh(rc2Heads[2]), studied(rc2Heads[3])]
      .map(item => ({ vocab: item.vocab, progress: item.progress, resolved: false, missed: false }))
  };
  assert.equal(app.turnNeedsFirstLook(board), true);
  assert.deepEqual(app.matchFirstLookPairs(board).map(pair => pair.vocab.id),
    [rc2Heads[0].id, rc2Heads[2].id]);
  const before = structuredClone(board.pairs.map(pair => pair.progress));
  for (const pair of app.matchFirstLookPairs(board)) pair.taught = true;
  assert.equal(app.turnNeedsFirstLook(board), false, 'the introduction is shown once per board per session');
  assert.deepEqual(board.pairs.map(pair => pair.progress), before,
    'introducing a pair changes no counter, state or schedule');
  // The shipped wiring uses the shared predicate for boards too.
  assert.match(appScript[1], /state\.firstLook = previewStageVisible\(state\.presentation, item\);/);
  assert.equal(/item\.match\) \{\s*firstLook = false;/.test(appScript[1]), false,
    'a matching turn must not bypass the introduction');
  assert.match(appScript[1], /if \(!state\.firstLook\) markIntroduced\(item\);/,
    'a turn that skips the introduction is still marked as introduced');
  // Phrases follow the same contract in their own store.
  const phrase = embeddedPhrases[0];
  assert.equal(app.needsPhraseFirstLook(phrase, {}), true);
  assert.equal(app.needsPhraseFirstLook(phrase, {}, new Set([phrase.id])), false);
  assert.equal(app.needsPhraseFirstLook(phrase, {
    [phrase.id]: { attempts: 1, correct: 0, wrong: 1, lastPracticed: 1 }
  }), false, 'a phrase with graded history is tested directly');
});

test('rc2: vocabulary coverage reconciles the full headword inventory', () => {
  assert.equal(rc2Heads.length, 8112, 'active headwords');
  assert.equal(embeddedVocabulary.filter(entry => entry.familyHead).length, 740, 'merged same-root forms');
  // Every headword is reachable through lookup and through a new-word session.
  const progress = ensureProgress({}, rc2Heads);
  assert.equal(Object.keys(progress).length, 8112);
  assert.ok(Object.values(progress).every(record => record.state === STATES.NEW),
    'an untouched profile normalises every headword to new');
  const allNew = selectSession(rc2Heads, progress, { size: rc2Heads.length, mode: 'new' });
  assert.equal(new Set(allNew.map(item => item.vocab.id)).size, 8112,
    'a new-word session can queue every headword exactly once');
  const index = createSearchIndex(rc2Heads, progress, new Set());
  assert.equal(new Set(searchVocabulary(index, '', {}).map(item => item.entry.id)).size, 8112,
    'lookup reaches every headword');
  // No merged form is a schedulable card or a lookup row of its own.
  const headIds = new Set(rc2Heads.map(entry => entry.id));
  const familyHeadOf = familyHeadMap(embeddedVocabulary);
  assert.equal(familyHeadOf.size, 740);
  for (const mergedId of familyHeadOf.keys()) assert.equal(headIds.has(mergedId), false);
  // Per-exercise availability reconciles against independently stated data
  // requirements; a word missing one mode always keeps another path.
  const availability = {};
  for (const type of app.EXERCISE_ORDER) {
    availability[type] = rc2Heads.filter(entry => app.exerciseAvailability(type, entry, rc2Heads)).length;
  }
  assert.equal(availability.flashcard, rc2Heads.length);
  // rc7: recorded loanword glosses that *are* the headword ("proton" →
  // "proton") — or contain it as one recorded sense — cannot be asked in a
  // direction where stimulus and answer would be the same text. They keep
  // the flashcard path, so coverage below still reconciles per headword.
  const degenerateHeads = rc2Heads.filter(entry => glossEqualsWord(entry)).length;
  const segmentHeads = rc2Heads.filter(entry => glossSegmentEqualsWord(entry)).length;
  assert.equal(availability.fill_vi, rc2Heads.length - segmentHeads,
    'typed Vietnamese refuses a gloss sense that copies the prompt word');
  assert.equal(availability.match, rc2Heads.length - degenerateHeads);
  assert.equal(availability.mc4, rc2Heads.length - degenerateHeads, 'every askable headword has three distinct meaning distractors');
  assert.equal(availability.cloze, rc2Heads.filter(entry => usableClozeExample(entry)).length,
    'cloze reaches exactly the headwords with a blankable recorded example');
  assert.equal(availability.fill_en, rc2Heads.filter(entry => isTypableHeadword(entry.word) && glossPromptUsable(entry)).length,
    'typed English reaches exactly the typable headwords whose gloss prompt is not the answer itself');
  for (const entry of rc2Heads) {
    assert.ok(app.EXERCISE_ORDER.some(type => app.exerciseAvailability(type, entry, rc2Heads)),
      `${entry.word} keeps at least one learning path`);
  }
});

// ---------------------------------------------------------------------------
// RC2 remediation regressions (red-team RT-01 / RT-07).
// ---------------------------------------------------------------------------

test('remediation: every learner store is synced across tabs and the listener is wired', () => {
  const expected = [
    'chuyen-anh.progress.v1',
    'chuyen-anh.prefs.v1',
    'chuyen-anh.favorites.v1',
    'chuyen-anh.history.v1',
    'chuyen-anh.streak.v1',
    'chuyen-anh.language.v1',
    'chuyen-anh.study.v1',
    'chuyen-anh.flagged.v1',
    'chuyen-anh.theme.v1',
    'chuyen-anh.badges.v1',
    'chuyen-anh.cefr.v1',
    'chuyen-anh.presentation.v1',
    'chuyen-anh.phrases.v1',
    'chuyen-anh.exam-results.v1'
  ];
  for (const key of expected) assert.equal(app.isSyncedStorageKey(key), true, key);
  assert.equal(app.SYNCED_STORAGE_KEYS.length, expected.length, 'the sync set covers each store exactly once');
  assert.equal(app.isSyncedStorageKey('chuyen-anh.unrelated.v1'), false, 'unknown keys do not trigger a reload');
  assert.equal(app.isSyncedStorageKey(null), true, 'localStorage.clear() reports key null and must reload everything');
  assert.match(appScript[1], /addEventListener\('storage'/, 'the app listens for writes from other tabs');
  assert.match(appScript[1], /isSyncedStorageKey\(event\.key\)/, 'the listener filters through the synced-key contract');
  assert.match(appScript[1], /reloadLearnerStores\(\);/, 'a synced event reloads the in-memory snapshots');
});

test('remediation: the importer commits staged writes as one all-or-nothing step', async () => {
  // The commit lives in src/app/storage/learner-import.js; its behaviour is tested in
  // tests/learner-import.test.mjs. These checks pin the wiring: the closure calls the commit,
  // reloads memory on failure, and the module stages every write before committing.
  const learnerImport = await readFile(new URL('src/app/storage/learner-import.js', root), 'utf8');
  assert.match(appScript[1], /commitLearnerImport\(storage, \{/, 'importFile commits through the single transaction');
  assert.match(appScript[1], /async function importFile([\s\S]{0,6000})reloadLearnerStores\(\);/,
    'a failed import brings memory back to the untouched store before reporting');
  assert.match(learnerImport, /const staged = prebuiltStaging \|\| createWriteStaging\(realStorage\);/,
    'the commit stages every write before touching storage, and honours a staging the caller built earlier');
  assert.match(appScript[1], /staging\.preload\(/,
    'the importer snapshots the stored values BEFORE the blocking confirmation dialog (cross-tab conflict check)');
  assert.match(appScript[1], /describeLocalProgress\(state, imported\)/,
    'the loss check is measured against the blocks the incoming file actually replaces');
  assert.match(learnerImport, /if \(state\.writePhrases\) savePhraseProgress\(state\.phraseProgress, staged\.storage\);/,
    'the phrase block flows through the same transaction');
  assert.match(learnerImport, /const committed = staged\.commit\(\);/, 'the staged set is committed explicitly');
});

test('remediation: staged writes are all-or-nothing (shrink first, preflight, rollback)', () => {
  const makeStorage = budget => {
    const data = new Map();
    let writes = 0;
    let faultAt = null;
    const bytes = s => Buffer.byteLength(String(s), 'utf8');
    const used = () => [...data.values()].reduce((n, v) => n + bytes(v), 0);
    return {
      data,
      get writeCount() { return writes; },
      setFault(n) { faultAt = n; },
      getItem: key => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => {
        writes += 1;
        if (faultAt !== null && writes === faultAt) throw new Error('injected write failure');
        const before = data.has(key) ? bytes(data.get(key)) : 0;
        if (used() - before + bytes(value) > budget) {
          const err = new Error('QuotaExceededError');
          err.name = 'QuotaExceededError';
          throw err;
        }
        data.set(key, String(value));
      },
      removeItem: key => { writes += 1; data.delete(key); }
    };
  };

  // Shrink-first ordering is what makes a tight budget feasible: freeing k1
  // before growing k2 keeps every prefix inside the budget.
  const store = makeStorage(1000);
  store.setItem('k1', 'x'.repeat(900));
  const staged = app.createWriteStaging(store);
  staged.storage.setItem('k1', 'y'.repeat(100));   // frees 800
  staged.storage.setItem('k2', 'z'.repeat(500));   // needs 500
  assert.equal(store.data.get('k1'), 'x'.repeat(900), 'nothing is written before commit');
  assert.equal(staged.commit(), true, 'net-shrinking commit fits and succeeds');
  assert.equal(store.data.get('k1'), 'y'.repeat(100));
  assert.equal(store.data.get('k2'), 'z'.repeat(500));

  // A genuinely short store fails the preflight WITHOUT touching any real key.
  const short = makeStorage(1500);
  const staged2 = app.createWriteStaging(short);
  staged2.storage.setItem('growth', 'g'.repeat(2000));
  assert.equal(staged2.commit(), false, 'infeasible net growth is refused');
  assert.equal(short.data.size, 0, 'no key was written and no probe remains');

  // A failure halfway through the real writes rolls every key back.
  const rollback = makeStorage(1000);
  rollback.setItem('a', 'x'.repeat(600));
  rollback.setItem('b', 'q');
  rollback.setFault(rollback.writeCount + 2);  // the SECOND commit write fails
  const staged3 = app.createWriteStaging(rollback);
  staged3.storage.setItem('a', 'y'.repeat(100));   // shrink first
  staged3.storage.setItem('b', 'w'.repeat(400));   // then grow b (write #2 fails)
  staged3.storage.setItem('c', 'n'.repeat(50));
  assert.equal(staged3.commit(), false, 'an injected write failure fails the commit');
  assert.equal(rollback.data.get('a'), 'x'.repeat(600), 'a restored');
  assert.equal(rollback.data.get('b'), 'q', 'b restored');
  assert.equal(rollback.data.has('c'), false, 'c never landed');

  // Defence in depth for environments without storage.
  assert.equal(app.commitStagedWrites(null, new Map()), false, 'no storage => commit refuses');
  const idle = makeStorage(100);
  assert.equal(app.commitStagedWrites(idle, new Map()), true, 'an empty transaction is a no-op');
});

test('remediation: the 838/1505 punctuation gloss pair never becomes a wrong option', () => {
  const byId = new Map(embeddedVocabulary.map(entry => [String(entry.id), entry]));
  const e838 = byId.get('838');
  const e1505 = byId.get('1505');
  assert.ok(e838 && e1505, 'the punctuation pair exists in the dataset');
  // The two glosses differ only by a trailing period — exactly the edge
  // punctuation the typed-answer contract folds (README "dấu câu hai đầu").
  assert.equal(e838.meaning, 'bao gồm, gồm có.');
  assert.equal(e1505.meaning, 'bao gồm, gồm có');
  const heads = embeddedVocabulary.filter(entry => !entry.familyHead);
  const fillers = heads.filter(entry => !['838', '1505'].includes(String(entry.id))).slice(0, 4);
  const mini = [e838, e1505, ...fillers];
  for (let run = 0; run < 8; run += 1) {
    for (const [subject, twinId, label] of [
      [e838, '1505', 'recognition(838)'],
      [e1505, '838', 'recognition(1505)']
    ]) {
      const recognition = generateQuestion({ vocab: subject }, mini, 'mc_en_vi');
      assert.equal(recognition.options.length, 4, `${label} keeps four options`);
      assert.equal(recognition.options.some(option => String(option.id) === twinId), false,
        `${label}: the punctuation twin ${twinId} must not be offered as a wrong option`);
    }
    for (const [subject, twinId, label] of [
      [e838, '1505', 'recall(838)'],
      [e1505, '838', 'recall(1505)']
    ]) {
      const recall = generateQuestion({ vocab: subject }, mini, 'mc_vi_en');
      assert.equal(recall.options.length, 4, `${label} keeps four options`);
      assert.equal(recall.options.some(option => String(option.id) === twinId), false,
        `${label}: another headword with the same gloss (${twinId}) must not be a wrong option`);
    }
  }
  // Whole-dataset guard: a typed-equivalent gloss cluster can never eat the
  // distractor pool below the four-option contract (3 distractors).
  const edgeStrip = value => String(value ?? '').normalize('NFC').trim()
    .replace(/^[\s"'“”‘’«»().,;:!?¡¿\-–—]+|[\s"'“”‘’«»().,;:!?¡¿\-–—]+$/gu, '')
    .trim().toLowerCase();
  const clusters = new Map();
  for (const entry of heads) {
    const key = edgeStrip(entry.meaning);
    clusters.set(key, (clusters.get(key) || 0) + 1);
  }
  const largestCluster = Math.max(...clusters.values());
  assert.ok(heads.length - largestCluster >= 3,
    `every head keeps at least three typed-distinct distractors (largest gloss cluster ${largestCluster})`);
});

test('remediation: the day streak only counts first-pass correct answers (README)', () => {
  assert.equal(app.streakCountsAnswer({ firstPass: true, correct: true }), true);
  assert.equal(app.streakCountsAnswer({ firstPass: true, correct: false }), false,
    'a wrong first answer never extends the streak');
  assert.equal(app.streakCountsAnswer({ firstPass: false, correct: true }), false,
    'practice, consolidation and re-grade turns never extend the streak');
  assert.equal(app.streakCountsAnswer({ firstPass: false, correct: false }), false);
  assert.equal(app.streakCountsAnswer(), false);
  assert.equal(app.streakCountsAnswer(undefined), false);
  // Both real call sites run through the predicate — no ungated updateStreak.
  assert.match(appScript[1], /if \(streakCountsAnswer\(\{ firstPass, correct \}\)\) actions\.updateStreak\(\);/,
    'card grading gates the streak on first-pass correctness');
  assert.match(appScript[1], /if \(streakCountsAnswer\(\{ firstPass: resolvedCorrectly, correct: resolvedCorrectly \}\)\) actions\.updateStreak\(\);/,
    'match resolutions gate the streak the same way (session-controller.js)');
  // Count bare calls only: `learnerStores.updateStreak();` is the controller's method
  // (learner-stores.js), reached through the one-line delegate, not an ungated call site.
  // The match path reaches the delegate through `actions.updateStreak()`, gated above.
  assert.equal((appScript[1].match(/(?<![.\w])updateStreak\(\);/g) || []).length, 0,
    'no bare call site: the card and the match path both reach the action');
  assert.equal((appScript[1].match(/actions\.updateStreak\(\);/g) || []).length, 2,
    'exactly two action call sites: the card path and the match path, each gated above');
  assert.match(appScript[1], /function updateStreak\(\) \{\s*learnerStores\.updateStreak\(\);\s*\}/,
    'the delegate forwards to the learner-store controller');
});

test('remediation: a skipped card is counted exactly once (RT-08)', () => {
  // Expiry counts every still-queued word; skipped cards never left the queue.
  assert.match(appScript[1], /stats\.unanswered = pendingWords;/);
  assert.doesNotMatch(appScript[1], /pendingWords \+ skippedIds\.size/,
    'expiry must not add skipped ids on top of the queued words they belong to');
  assert.doesNotMatch(appScript[1], /stillQueued \+ skippedIds\.size/,
    'the finished summary must not re-add skipped ids either');
  // Any graded turn — first pass or practice retry — clears its skip marker.
  assert.match(appScript[1], /state\.skippedIds\.delete\(item\.vocab\.id\);\s*state\.sessionStats\.completedTurns/,
    'the marker clears when the turn finally grades, outside the first-pass-only branch');
});

test('remediation: a failed commit rolls back in reverse order and reports a failed rollback', () => {
  // Commit grows A and shrinks B (so B is written first, A last); A's grow
  // write throws. The rollback must put A back BEFORE B — reverse commit
  // order — so freed space is available for B's larger original.
  const small = 'x'.repeat(10);
  const big = 'y'.repeat(500);
  const grown = 'z'.repeat(200);
  const makeStorage = ({ failGrow, failRestoreBig } = {}) => {
    const state = new Map([['A', small], ['B', big]]);
    const successfulOps = [];
    return {
      state, successfulOps,
      getItem: key => (state.has(key) ? state.get(key) : null),
      setItem: (key, value) => {
        if (key === 'A' && value === grown && failGrow) throw new Error('quota');
        if (key === 'B' && value === big && failRestoreBig) throw new Error('quota');
        state.set(key, String(value));
        successfulOps.push(key);
      },
      removeItem: key => { state.delete(key); successfulOps.push('rm:' + key); }
    };
  };

  const clean = makeStorage({ failGrow: true });
  const cleanResult = app.commitStagedWrites(clean, new Map([['A', grown], ['B', small]]));
  assert.equal(cleanResult, false, 'a commit with a completed rollback reports false, not a rollback failure');
  assert.deepEqual(clean.successfulOps.slice(-2), ['A', 'B'],
    'rollback must restore in reverse commit order: the grown key returns to its smaller original first');

  const broken = makeStorage({ failGrow: true, failRestoreBig: true });
  const brokenResult = app.commitStagedWrites(broken, new Map([['A', grown], ['B', small]]));
  assert.equal(brokenResult, 'rollback-failed',
    'when the rollback itself cannot finish, the caller must be told the store may be inconsistent');

  // The import toast only claims "reloading restores the old data" when the
  // rollback completed; a failed rollback takes the honest inconsistent-data path.
  assert.match(appScript[1], /outcome\.committed === 'rollback-failed'/);
  assert.match(appScript[1], /dữ liệu trên máy có thể chưa nhất quán\./);
  assert.match(appScript[1], /'Could not save the imported data and the rollback may be incomplete; data on this device may be inconsistent\.'/);
});

test('remediation: the progress-backup importer rejects oversized files before reading them (P2)', () => {
  // The import path must mirror the device-settings importer: a file above the
  // cap is refused by `file.size` BEFORE `file.text()` allocates and parses it
  // on the main thread, and the validator enforces the same bound for non-UI
  // callers that hand it an already-parsed object.
  const importStart = appScript[1].indexOf('async function importFile(event)');
  assert.ok(importStart > 0, 'importFile must exist');
  const importBody = appScript[1].slice(importStart, importStart + 1200);
  const sizeCheck = importBody.indexOf('file.size > PROGRESS_BACKUP_MAX_BYTES');
  const textRead = importBody.indexOf('file.text()');
  assert.ok(sizeCheck >= 0, 'importFile must check file.size against PROGRESS_BACKUP_MAX_BYTES');
  assert.ok(textRead > sizeCheck, 'the size check must run before file.text()');
  assert.match(appScript[1], /export const PROGRESS_BACKUP_MAX_BYTES = 4 \* 1024 \* 1024;/);

  // Validator bound: an oversized payload is rejected at entry, a normal one
  // passes (no false positive).
  const pad = 'x'.repeat(5 * 1024 * 1024);
  const oversized = { app: 'chuyen-anh-flashcard', version: 1, progress: {}, history: [], streak: { a: 1 }, pad };
  assert.throws(() => app.validateImportPayload(oversized, null), /quá lớn/,
    'an oversized parsed payload must be rejected by the validator');
  const normal = { app: 'chuyen-anh-flashcard', version: 1, progress: {}, favorites: [], history: [], streak: { longest: 0, last: null, current: 0 } };
  const imported = app.validateImportPayload(normal, null);
  assert.ok(imported && typeof imported.progress === 'object', 'a normal-size payload still imports');
});

test('remediation: the quota preflight never destroys a value stored under the probe key (P2)', () => {
  // The probe key is a fixed, documented name, so a pre-existing value under it
  // belongs to whoever stored it. The preflight must restore it on the success
  // path, on a refused probe, AND on a failed real commit.
  const PROBE = '__chuyen-anh.import.probe';
  const makeStorage = ({ failProbe, failReal } = {}) => {
    const state = new Map([['K', 'x'.repeat(10)], ['L', 'y'.repeat(20)], [PROBE, 'user-owned-value']]);
    return {
      state,
      getItem: key => (state.has(key) ? state.get(key) : null),
      setItem: (key, value) => {
        if (failProbe && String(value).length > 100) throw new Error('quota');
        if (failReal && key === 'K' && String(value).length > 100) throw new Error('quota');
        state.set(key, String(value));
      },
      removeItem: key => { state.delete(key); }
    };
  };
  const writes = new Map([['K', 'x'.repeat(200)]]); // netNeed > 0 -> the preflight runs

  const okStore = makeStorage();
  assert.equal(app.commitStagedWrites(okStore, writes), true);
  assert.equal(okStore.state.get(PROBE), 'user-owned-value',
    'a successful preflight restores the pre-existing probe-key value');

  const refused = makeStorage({ failProbe: true });
  assert.equal(app.commitStagedWrites(refused, writes), false);
  assert.equal(refused.state.get(PROBE), 'user-owned-value',
    'a refused preflight must not delete the pre-existing probe-key value');
  assert.equal(refused.state.get('K'), 'x'.repeat(10),
    'a refused preflight leaves the real keys untouched');

  const failedCommit = makeStorage({ failReal: true });
  assert.equal(app.commitStagedWrites(failedCommit, writes), false);
  assert.equal(failedCommit.state.get(PROBE), 'user-owned-value',
    'the probe-key value survives a failed real commit too');
});

test('remediation: the quota preflight is fail-safe when the probe-key pre-read or restore throws', () => {
  // AUDIT-1: the snapshot read of the probe key can itself fail (exotic storage
  // states). The preflight must then refuse the commit WITHOUT touching
  // anything — it can never know whether a value existed to restore.
  const PROBE = '__chuyen-anh.import.probe';
  const state = new Map([[PROBE, 'keep-me'], ['K', 'x'.repeat(10)]]);
  let getItemCalls = 0;
  const flakyRead = {
    state,
    getItem: key => {
      getItemCalls += 1;
      if (getItemCalls === 2) throw new Error('storage glitch'); // first call = real-key snapshot, second = probe-key read
      return state.has(key) ? state.get(key) : null;
    },
    setItem: (key, value) => { state.set(key, String(value)); },
    removeItem: key => { state.delete(key); }
  };
  const refused = app.commitStagedWrites(flakyRead, new Map([['K', 'x'.repeat(200)]]));
  assert.equal(refused, false, 'an unreadable probe-key pre-read must refuse the commit');
  assert.equal(state.get(PROBE), 'keep-me',
    'the pre-existing probe-key value is untouched when the pre-read fails');
  assert.equal(state.get('K'), 'x'.repeat(10), 'real keys untouched too');

  // AUDIT-1 (restore leg), revised: the probe no longer writes onto a key that
  // holds a value. A pre-existing probe-name value is preserved untouched and
  // the probe goes to the next empty candidate name, so no restore is needed
  // and no user-owned data can be deleted by a failed restore. Previously this
  // test pinned deletion of the stored value; that expectation was data loss.
  const state2 = new Map([[PROBE, 'y'.repeat(9000)], ['K', 'x'.repeat(10)]]);
  const written = [];
  const store2 = {
    state: state2,
    getItem: key => (state2.has(key) ? state2.get(key) : null),
    setItem: (key, value) => { written.push(key); state2.set(key, String(value)); },
    removeItem: key => { state2.delete(key); }
  };
  const committed = app.commitStagedWrites(store2, new Map([['K', 'x'.repeat(200)]]));
  assert.equal(committed, true, 'the probe proved the growth fits, so the commit proceeds');
  assert.equal(state2.get(PROBE), 'y'.repeat(9000), 'the pre-existing probe-name value is never overwritten');
  assert.ok(!written.includes(PROBE), 'the probe must not write onto the occupied probe name');
  assert.equal(state2.has(`${PROBE}.1`), false, 'the scratch candidate is removed after the probe');
  assert.equal(state2.get('K'), 'x'.repeat(200));
});

test('rc4: showing or hiding meanings is a presentation preference, never a learning rule', () => {
  // Defaults: an existing profile keeps the interface and the glosses it had.
  assert.deepEqual(DEFAULT_PRESENTATION, { meanings: 'show', interface: 'classic' });
  assert.equal(MEANING_MODES.HIDE, 'hide');
  assert.equal(INTERFACE_MODES.MODERN, 'modern');
  assert.deepEqual(sanitizePresentation(undefined), { meanings: 'show', interface: 'classic' });
  assert.deepEqual(sanitizePresentation('hide'), { meanings: 'show', interface: 'classic' });
  assert.deepEqual(sanitizePresentation({ meanings: 'hide', interface: 'modern' }), { meanings: 'hide', interface: 'modern' });
  assert.deepEqual(sanitizePresentation({ meanings: 'HIDE', interface: 'neon' }), { meanings: 'show', interface: 'classic' },
    'an unknown value falls back instead of being adopted');

  // Round trip through the app's own storage helpers, with a failing store.
  const makeStorage = () => {
    const data = new Map();
    return {
      getItem: key => (data.has(key) ? data.get(key) : null),
      setItem: (key, value) => { data.set(key, String(value)); },
      removeItem: key => { data.delete(key); },
      data
    };
  };
  const store = makeStorage();
  assert.equal(loadPresentation(store).meanings, 'show');
  assert.equal(savePresentation({ meanings: 'hide', interface: 'modern' }, store), true);
  assert.deepEqual(loadPresentation(store), { meanings: 'hide', interface: 'modern' });
  assert.equal(store.data.has(PRESENTATION_STORAGE_KEY), true);
  const broken = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('blocked'); } };
  assert.deepEqual(loadPresentation(broken), { meanings: 'show', interface: 'classic' });
  assert.equal(savePresentation({ meanings: 'hide' }, broken), false, 'a store that cannot write reports failure');
  assert.equal(savePresentation({ meanings: 'hide' }, null), false);

  // rc5: there is no mask to describe the answer, because a hidden gloss is not
  // printed at all. The absence is the contract.
  assert.equal(Object.prototype.hasOwnProperty.call(app, 'MASKED_MEANING'), false,
    'the mask constant is no longer exported');
  assert.equal(html.includes('•••••'), false, 'no mask glyph is printed in any state');
  // Concealed before an answer, always printed once the answer is graded.
  assert.equal(meaningConcealed({ meanings: 'hide' }), true);
  assert.equal(meaningConcealed({ meanings: 'hide' }, { answered: true }), false);
  assert.equal(meaningConcealed({ meanings: 'show' }), false);
  assert.equal(meaningConcealed({ meanings: 'show' }, { answered: true }), false);
  // The preference is not part of the v1 progress/prefs backup contract.
  const bundle = exportProgressBundle({
    progress: {}, prefs: { ...DEFAULT_PREFS }, favorites: [], history: [], streak: { current: 0, longest: 0, lastDate: null }
  });
  assert.equal(JSON.stringify(bundle).includes('presentation'), false);
  assert.equal(JSON.stringify(bundle).includes('meanings'), false);
});

test('rc5: hiding meanings skips the preview stage instead of masking it', () => {
  // rc4 printed a fixed mask plus one reveal button per row. rc5 deletes that
  // whole surface: with meanings hidden there is no preview stage, no mask and
  // no placeholder, and the learner starts on the exercise itself.
  const fresh = { vocab: vocab[0], progress: { id: '1', state: 'new', wrongCount: 0 } };
  const studied = { vocab: vocab[1], progress: { id: '2', state: 'learning', wrongCount: 1 } };
  const practice = { vocab: vocab[2], progress: { id: '3', state: 'new', wrongCount: 0 }, practice: true };

  assert.equal(turnNeedsFirstLook(fresh), true, 'a never-studied word is normally introduced first');
  assert.equal(turnNeedsFirstLook(studied), false, 'a studied word is not');
  assert.equal(turnNeedsFirstLook(practice), false, 'corrective practice never re-introduces');
  assert.equal(meaningPreviewEnabled({ meanings: 'show' }), true);
  assert.equal(meaningPreviewEnabled({ meanings: 'hide' }), false);
  assert.equal(previewStageVisible({ meanings: 'show' }, fresh), true);
  assert.equal(previewStageVisible({ meanings: 'hide' }, fresh), false,
    'the preference, not the item state, decides whether the stage exists');
  assert.equal(previewStageVisible({ meanings: 'hide' }, studied), false);
  assert.equal(previewStageVisible({ meanings: 'show' }, undefined), false, 'no item, no stage');
  // The matching board follows the same decision for its still-new pairs.
  const board = {
    match: true,
    pairs: [
      { vocab: vocab[0], progress: { state: 'new' } },
      { vocab: vocab[1], progress: { state: 'learning' } }
    ]
  };
  assert.equal(turnNeedsFirstLook(board), true, 'the board holds a pair that has never been introduced');
  assert.equal(previewStageVisible({ meanings: 'hide' }, board), false,
    'a board of new words also skips its introduction');

  // The scheduler is untouched: `taught` is a per-session flag, and skipping the
  // preview only marks the item, so a mid-session switch cannot re-open it.
  const skip = html.slice(html.indexOf('function markIntroduced('), html.indexOf('function startFirstLookQuiz('));
  assert.match(skip, /pair\.taught = true/, 'a skipped board introduction marks every pair');
  assert.match(skip, /item\.taught = true/, 'a skipped card is marked as introduced');
  for (const forbidden of ['updateProgress(', 'saveProgress(', 'schedule(', 'persist(']) {
    assert.equal(skip.includes(forbidden), false, `markIntroduced must not touch ${forbidden}`);
  }
  const next = html.slice(html.indexOf('function nextQuestion('), html.indexOf('function questionModeFor('));
  assert.equal((next.match(/previewStageVisible\(state\.presentation, item\)/g) || []).length, 2,
    'both the board and the single-card path ask the shared question');
  assert.match(next, /if \(!state\.firstLook\) markIntroduced\(item\);/, 'the skipped card is marked instead of masked');
  assert.match(next, /sessionCtl\.startTurn\(item, state\.firstLook\);/, 'the board is playable at once');
  assert.match(appScript[1], /function startTurn\(item, firstLook\) \{\s*matchState = firstLook \? null : createMatchState\(item\);\s*\}/,
    'the controller builds the board unless the turn is still in its introduction');
  assert.match(next, /state\.question = state\.firstLook \? null : generateQuestion\(/, 'the question is built at once');
});

test('rc5: no mask, placeholder or per-word reveal survives anywhere', () => {
  assert.equal(html.includes('MASKED_MEANING'), false, 'the mask constant is deleted, not renamed');
  assert.equal(html.includes('•••••'), false, 'no fixed mask is printed in any state');
  assert.equal(html.includes('data-reveal-meaning'), false, 'no per-word reveal control survives');
  assert.equal(html.includes('data-reveal-phrase'), false, 'no per-phrase reveal control survives');
  assert.equal(html.includes('revealedMeanings'), false, 'the reveal store is deleted');
  assert.equal(html.includes('meaningRevealed('), false, 'the reveal predicate is deleted');
  assert.equal(styleBlock[1].includes('meaning-masked'), false, 'the mask style is deleted');
  assert.equal(styleBlock[1].includes('meaning-reveal'), false, 'the reveal-button style is deleted');
  assert.equal(styleBlock[1].includes('meaning-dots'), false, 'the dots style is deleted');
});

test('rc5: every passive surface omits the gloss rather than masking it', () => {
  // One helper decides, and it prints nothing at all while meanings are hidden.
  const glossBlock = html.slice(html.indexOf('function passiveGloss('), html.indexOf('function passiveGlossSegment('));
  assert.match(glossBlock, /if \(!entry \|\| meaningConcealed\(presentation\)\) return '';/,
    'a hidden gloss renders the empty string');
  assert.doesNotMatch(glossBlock, /dot|mask|reveal/i, 'the helper has no masked branch left');
  const segmentBlock = html.slice(html.indexOf('function passiveGlossSegment('), html.indexOf('function redrawPreservingInput('));
  assert.match(segmentBlock, /return gloss \? `\$\{separator\}\$\{gloss\}` : '';/, 'the separator follows the gloss');

  // Search results: the gloss column is dropped, and no tooltip can leak it.
  const search = html.slice(html.indexOf('function renderSearch(container) {\n    actions.recordTelemetry'), html.indexOf('return { renderSearch,'));
  assert.ok(search.length > 500, 'the moved renderSearch body is found in the search-view module');
  assert.match(search, /const showGloss = !meaningConcealed\(live\.presentation\);/);
  assert.match(search, /const glossCell = item => \{?\s*if \(!showGloss\) return '';/, 'the cell exists only when the gloss may be printed');
  assert.match(search, /vocab-list--no-gloss/, 'the layout drops the column instead of holding an empty one');
  const titleMatches = [...search.matchAll(/title="\$\{escapeHtml\(item\.entry\.meaning\)\}"/g)].map(m => m.index);
  assert.ok(titleMatches.length >= 1, 'the gloss tooltip exists inside the visible branch');
  const branchIdx = search.indexOf('if (!showGloss) return');
  for (const titleIdx of titleMatches) {
    assert.ok(titleIdx > branchIdx, 'no gloss tooltip can be reached while the gloss is hidden');
  }

  // Dashboard spotlight, Settings hard-word list and the phrase bank list.
  const dashboard = html.slice(html.indexOf('function renderDashboard('), html.indexOf('return { renderDashboard };'));
  assert.equal((dashboard.match(/passiveGlossSegment\(/g) || []).length, 1,
    'the weak-word spotlight has exactly one way to print a gloss');
  assert.equal((dashboard.match(/esc\(item\.entry\.meaning\)/g) || []).length, 1,
    'and that one occurrence is the helper argument, not free text');
  const dashboardGloss = dashboard.slice(dashboard.indexOf('passiveGlossSegment('),
    dashboard.indexOf('passiveGlossSegment(') + 220);
  assert.match(dashboardGloss, /content: `<small>\$\{esc\(item\.entry\.meaning\)\}<\/small>`/,
    'the gloss text travels inside the helper, so hiding removes it');
  // The Settings page lives in settings-view.js; its block ends at that module's return.
  const settings = html.slice(html.indexOf('function renderSettings('), html.indexOf('return { renderSettings };'));
  assert.equal((settings.match(/passiveGlossSegment\(/g) || []).length, 1,
    'the hard-word list has exactly one way to print a gloss');
  const phrases = html.slice(html.indexOf('function renderPhrases('), html.indexOf('function renderPhrasePractice('));
  assert.match(phrases, /phraseMeaningSpan\(/);
  assert.match(phrases, /vocab-row--no-gloss/, 'the phrase rows drop the gloss column too');

  // The phrase-practice introduction exists only to print the gloss, so it is
  // skipped outright when the gloss is hidden; the phrase is then introduced.
  // The practice code now lives in phrase-view.js; the slice ends at that module's return.
  const phrasePractice = html.slice(html.indexOf('function renderPhrasePractice('), html.indexOf('  return { renderPhrases, renderPhrasePractice };'));
  assert.match(phrasePractice, /!session\.answered && meaningPreviewEnabled\(presentation\)/,
    'the phrase introduction is gated on the preference');
  assert.match(phrasePractice, /actions\.markTaught\(entry\.id\);/, 'a skipped phrase introduction is recorded through the injected action');
  assert.equal(phrasePractice.includes('data-reveal-phrase'), false);

  // Graded feedback is an answer, not a preview: it always prints the gloss.
  const feedback = html.slice(html.indexOf('function renderFeedback('), html.indexOf('function advanceCard('));
  assert.match(feedback, /class="vocab-meaning"/, 'the graded answer is printed after grading');
  const firstLook = html.slice(html.indexOf('function firstLookBody('), html.indexOf('function renderFlashcard('));
  assert.match(firstLook, /<strong class="vocab-meaning">/, 'the preview, when it exists, prints the real gloss');
});

test('rc4: neither presentation preference can reach the scheduler, the grader or stored progress', () => {
  // setMeanings is implemented by the presentation controller; main.js keeps a delegate.
  const setter = html.slice(html.indexOf('function setMeanings(next, { announce'), html.indexOf('function systemPrefersDark('));
  for (const forbidden of ['updateProgress(', 'persist(', 'saveProgress(', 'saveStudyConfig(', 'saveHistory(', 'saveStreak(', 'saveFavorites(', 'saveFlagged(']) {
    assert.equal(setter.includes(forbidden), false, `setMeanings must not touch ${forbidden}`);
  }
  assert.match(setter, /savePresentation\(candidate, storage\)/, 'it writes only its own store');
  const skin = html.slice(html.indexOf('function setInterface('), html.indexOf('function persist(target = storage) {\n    return learnerStores'));
  for (const forbidden of ['updateProgress(', 'persist(', 'saveProgress(', 'clearActiveSession(']) {
    assert.equal(skin.includes(forbidden), false, `setInterface must not touch ${forbidden}`);
  }
  assert.match(skin, /redrawPreservingInput\(\)/, 'a mode switch redraws without ending the session');
  const redraw = html.slice(html.indexOf('function redrawPreservingInput('), html.indexOf('function applyInterface('));
  assert.match(redraw, /#spelling-input/, 'typed work survives the redraw');
  assert.match(redraw, /setSelectionRange/, 'the caret survives it too');
  // The toggle on the card is a real control with a stated state, not decoration.
  assert.match(html, /id="meaning-toggle" aria-pressed="\$\{data\.meaningsHidden\(\)\}"/, 'the card toggle reports its state');
  // The accessible name is the visible text: an aria-label that paraphrased the
  // state would fail axe's label-content-name-mismatch check on the card.
  const toggleMarkup = html.slice(html.indexOf('id="meaning-toggle"'), html.indexOf('id="meaning-toggle"') + 400);
  assert.doesNotMatch(toggleMarkup, /aria-label=/, 'the toggle is named by its own text, not by a paraphrase');
  assert.match(html, /Nghĩa: ẩn|Nghĩa: hiện/, 'the card toggle says which mode is active in words');
});

test('rc4: the Modern interface is a second layout, not a palette swap', () => {
  const css = styleBlock[1];
  assert.match(css, /html\[data-ui="modern"\] \{/, 'modern declares its own token set');
  assert.match(css, /--bg: #f6f1e7;/, 'a distinct palette');
  assert.match(css, /html\[data-ui="modern"\] \.layout \{\s*display: block;/, 'the composition changes (no left rail)');
  assert.match(css, /html\[data-ui="modern"\] \.nav \{ display: flex;/, 'navigation becomes a horizontal band');
  assert.match(css, /html\[data-ui="modern"\] \.flashcard-body \{ padding: clamp\(22px, 4vw, 44px\); text-align: left; \}/, 'the card is a left-aligned worksheet');
  assert.match(css, /counter-increment: studio-card/, 'session tiles gain a numbered index');
  assert.match(css, /@keyframes studio-rise/, 'one motion vocabulary is defined');
  assert.match(css, /html\[data-ui="modern"\]\[data-theme="dark"\]/, 'modern has its own dark palette');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[\s\S]*html\[data-ui="modern"\] \.flashcard,/, 'modern motion respects reduced motion');
  // Both interfaces are drawn from the same markup: no duplicated render path.
  // The card renderer has one body (learn-view.js); main.js keeps a one-line forwarder to it.
  assert.equal((appScript[1].match(/function renderFlashcard\([^)]*\) \{\n/g) || []).length, 1, 'one card renderer');
  assert.match(appScript[1], /function renderFlashcard\(container\) \{ learnView\.renderFlashcard\(container\); \}/, 'main.js only forwards to it');
  // The learn renderer has one body (learn-view.js); main.js keeps a one-line forwarder to it.
  assert.equal((appScript[1].match(/function renderLearn\([^)]*\) \{\n/g) || []).length, 1, 'one learn renderer');
  assert.match(appScript[1], /function renderLearn\(container\) \{ learnView\.renderLearn\(container\); \}/, 'main.js only forwards to it');
  // No external asset can be introduced by the skin.
  assert.doesNotMatch(css, /@import|url\((?!#)/, 'the stylesheet stays self-contained');
});

// ---------------------------------------------------------------------------
// rc7 answer-leakage regressions. The reported defect: certain vocabulary
// items appear directly in the question. Root cause found by scanning the
// real dataset: 25 active glosses quote their own headword in an English
// usage pattern ("bắt nguồn từ (derive from)"), so every surface that
// printed the gloss before answering — Việt→Anh prompts, spelling prompts,
// recognition options, matching tiles — printed the answer with it. The
// permitted/prohibited matrix these tests enforce:
//   mc_en_vi / mc4 : prompt = word (stimulus); option glosses must not
//                    contain the prompt word; answer stays the raw gloss.
//   mc_vi_en       : prompt = masked gloss; options are words (stimulus set).
//   fill_vi        : prompt = word; no recorded sense may copy the prompt.
//   fill_en        : prompt = masked gloss; hint is first letter + length
//                    only, never the whole answer.
//   cloze          : prompt = sentence with every written form of the answer
//                    blanked and no stem-sharing relative left in view.
//   match          : tiles are the pairs themselves; each meaning tile is
//                    masked with its own headword (planner-tested below).
//   flashcard      : word first, gloss only on the deliberate flip.
// ---------------------------------------------------------------------------

test('rc7: maskAnswerInPrompt is token-aware and masks written forms only', () => {
  assert.equal(maskAnswerInPrompt('bắt nguồn từ (derive from); rút ra (derive sth from)', 'Derive'),
    'bắt nguồn từ (_____ from); rút ra (_____ sth from)');
  // Hyphenated compounds mask the component, not the scaffold around it.
  assert.equal(maskAnswerInPrompt('phản đối (averse to sth; risk-averse)', 'Averse'),
    'phản đối (_____ to sth; risk-_____)');
  // A substring look-alike is not the answer: "art" inside "article" stays.
  assert.equal(maskAnswerInPrompt('bài viết (article)', 'Art'), 'bài viết (article)');
  // Vietnamese tokens keep their diacritics and are never folded into an
  // English look-alike; only the plain-ASCII token is the English form.
  assert.equal(maskAnswerInPrompt('mà mã ma', 'Ma'), 'mà mã _____');
  // Multi-token answers collapse as one blank, punctuation scaffolding and all.
  assert.equal(maskAnswerInPrompt("'kẻo': lest + S + (should) + V-bare; không dùng not sau lest", 'Lest + S + (should) V-bare'),
    "'kẻo': _____; không dùng not sau _____");
  // Irregular plurals and doubled-consonant forms are written forms too.
  assert.equal(maskAnswerInPrompt('số nhiều: stimuli', 'Stimulus'), 'số nhiều: _____');
  // Adjacent listed forms collapse into the one blank that replaces them.
  assert.equal(maskAnswerInPrompt('đã dừng (stopped, stopping)', 'Stop'), 'đã dừng (_____)');
  // A long-stem relative is masked when a stimulus remains…
  assert.equal(maskAnswerInPrompt('máy photocopy', 'photocopier'), 'máy _____');
  // …but a recorded Vietnamese loanword that is the whole gloss is the
  // stimulus itself, so it is left exactly as recorded.
  assert.equal(maskAnswerInPrompt('enzym', 'enzyme'), 'enzym');
  assert.equal(maskAnswerInPrompt('', 'Derive'), '');
  assert.equal(maskAnswerInPrompt('nghĩa thuần Việt', ''), 'nghĩa thuần Việt');
});

test('rc7: cloze blanks inflected forms, refuses leaky sentences and tries later examples', () => {
  const stop = { id: 'z1', word: 'Stop', pos: 'v', meaning: 'dừng lại', tags: [], examples: [{ en: 'He stopped, and stopping hurt.', vi: '' }] };
  const stopPool = [stop,
    { id: 'z2', word: 'Lucid', pos: 'adj', meaning: 'rõ ràng', tags: [], examples: [] },
    { id: 'z3', word: 'Gauge', pos: 'v', meaning: 'đo lường', tags: [], examples: [] },
    { id: 'z4', word: 'Vivid', pos: 'adj', meaning: 'sống động', tags: [], examples: [] },
    { id: 'z5', word: 'Halt', pos: 'v', meaning: 'ngừng', tags: [], examples: [] }];
  const stopQuestion = generateQuestion({ vocab: stop, progress: createInitialProgress('z1', 0) }, stopPool, MODES.CLOZE);
  assert.equal(stopQuestion.prompt, 'He _____, and _____ hurt.', 'both written forms are blanked');

  // The first example leaves a stem-sharing relative in view, so the second
  // recorded example carries the cloze instead; no example is invented.
  const create = { id: 'z6', word: 'Create', pos: 'v', meaning: 'tạo ra', tags: [], examples: [
    { en: 'They create, and every creation matters.', vi: '' },
    { en: 'They create daily.', vi: '' }] };
  const usable = usableClozeExample(create);
  assert.equal(usable.example.en, 'They create daily.');
  assert.equal(usable.prompt, 'They _____ daily.');

  // With only the leaky sentence recorded, cloze is unavailable in both the
  // planner predicate and the generator — they cannot disagree.
  const leakyOnly = { id: 'z7', word: 'Create', pos: 'v', meaning: 'tạo ra', tags: [], examples: [{ en: 'They create, and every creation matters.', vi: '' }] };
  assert.equal(usableClozeExample(leakyOnly), null);
  assert.equal(exerciseAvailability(EXERCISE_TYPES.CLOZE, leakyOnly, stopPool), false);
  const refused = generateQuestion({ vocab: leakyOnly, progress: createInitialProgress('z7', 0) }, stopPool, EXERCISE_TYPES.CLOZE);
  assert.equal(refused.unavailable, true);
  assert.equal(refused.unavailableReason, 'no-usable-cloze-example');

  // A substring is not an occurrence: "art" is never blanked out of "article".
  const art = { id: 'z8', word: 'Art', pos: 'n', meaning: 'nghệ thuật', tags: [], examples: [{ en: 'An article appeared.', vi: '' }] };
  assert.equal(usableClozeExample(art), null);
  const artUsable = { ...art, examples: [{ en: 'An article about art appeared.', vi: '' }] };
  assert.equal(usableClozeExample(artUsable).prompt, 'An article about _____ appeared.');
});

test('rc8: proton/gluten/cholesterol glosses are fixed in data while a synthetic degenerate gloss still keeps only the flashcard path', () => {
  for (const fixedId of ['4188', '4492', '4494']) {
    const fixedEntry = embeddedVocabulary.find(entry => entry.id === fixedId);
    assert.ok(fixedEntry && !glossEqualsWord(fixedEntry), `ID ${fixedId} (${fixedEntry?.word}) has a distinct Vietnamese gloss`);
    assert.equal(exerciseAvailability(EXERCISE_TYPES.MC_VI_EN, fixedEntry, embeddedVocabulary), true);
  }
  const degenerate = { id: 'deg-proton', word: 'proton', pos: 'n', meaning: 'proton', tags: [] };
  assert.equal(glossEqualsWord(degenerate), true);
  for (const type of app.EXERCISE_ORDER) {
    assert.equal(exerciseAvailability(type, degenerate, embeddedVocabulary), type === EXERCISE_TYPES.FLASHCARD,
      `${type} availability for a degenerate gloss`);
  }
  const item = { vocab: degenerate, progress: createInitialProgress(degenerate.id, 0) };
  // A planned turn is refused ungraded rather than silently re-labelled…
  assert.equal(generateQuestion(item, embeddedVocabulary, EXERCISE_TYPES.MC_EN_VI).unavailableReason, 'gloss-equals-word');
  assert.equal(generateQuestion(item, embeddedVocabulary, EXERCISE_TYPES.MC_VI_EN).unavailableReason, 'gloss-prompt-is-the-answer');
  assert.equal(generateQuestion(item, embeddedVocabulary, EXERCISE_TYPES.FILL_VI).unavailableReason, 'gloss-segment-equals-word');
  for (const mode of [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING]) {
    assert.equal(generateQuestion(item, embeddedVocabulary, mode).mode, MODES.FLASHCARD, `${mode} degrades to flashcard`);
  }
  for (const mode of [MODES.FILL_VI, MODES.CLOZE]) {
    assert.equal(generateQuestion(item, embeddedVocabulary, mode).unavailable, true, `${mode} is refused ungraded`);
  }
});

// Independent leakage detector for the rc7 check. It mirrors the documented
// masking rule (DESIGN_LOG rc7), so it must not be stricter than production:
//  - a multi-token headword is masked only at constituents of four or more
//    letters, so a three-letter constituent is not an answer leak;
//  - a single-token headword is checked in its regular inflections (3+ letters);
//  - a headword printed as a contiguous phrase is always a leak;
//  - only plain-ASCII surface tokens can be English answer forms; a folded
//    Vietnamese syllable ("non" in "non trẻ", "ray" in "đường ray") is a
//    look-alike, not a leak.
const leakTokens = text => new Set([...String(text ?? '').matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)]
  .map(match => match[0]).filter(token => /^[\x00-\x7F]+$/.test(token))
  .map(token => token.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')));
const leakForms = token => {
  const forms = new Set([token, `${token}s`, `${token}es`, `${token}ed`, `${token}ing`, `${token}ly`, `${token}er`, `${token}est`]);
  if (token.endsWith('e')) { forms.add(`${token.slice(0, -1)}ing`); forms.add(`${token}d`); }
  if (token.endsWith('us')) forms.add(`${token.slice(0, -2)}i`);
  return forms;
};
function leaksEnglishAnswer(surface, word) {
  const headTokens = [...leakTokens(word)];
  if (!headTokens.length) return false;
  const shownList = [...String(surface ?? '').matchAll(/[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu)]
    .map(match => match[0].toLowerCase()).filter(token => /^[\x00-\x7F]+$/.test(token))
    .map(token => token.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const shown = new Set(shownList);
  const headWords = [...String(word ?? '').toLowerCase().matchAll(/[a-z0-9]+(?:['’][a-z0-9]+)*/g)].map(match => match[0]);
  const isPhrase = headWords.length > 1;
  // The headword printed as a contiguous phrase (or a whole single word) is a leak.
  for (let i = 0; i + headWords.length <= shownList.length; i++) {
    if (headWords.every((token, j) => shownList[i + j] === token)) return true;
  }
  const minimum = isPhrase ? 4 : 3;
  return headTokens.filter(token => token.length >= minimum)
    .some(token => [...leakForms(token)].some(form => shown.has(form)));
}

test('rc7: no generated question over the real dataset prints its answer early', () => {
  // Independent token check (not the masking code). See leaksEnglishAnswer.
  const leaksAnswer = leaksEnglishAnswer;
  let checked = 0;
  let clozeChecked = 0;
  for (const entry of embeddedVocabulary) {
    const item = { vocab: entry, progress: createInitialProgress(entry.id, 0) };
    for (const type of app.EXERCISE_ORDER) {
      if (type === EXERCISE_TYPES.MATCH) {
        // A board shows its pairs by design; its availability must still
        // refuse a degenerate gloss whose tiles would be identical strings.
        if (glossEqualsWord(entry)) assert.equal(exerciseAvailability(type, entry, embeddedVocabulary), false, `${entry.id} match`);
        continue;
      }
      if (!exerciseAvailability(type, entry, embeddedVocabulary)) continue;
      const question = generateQuestion(item, embeddedVocabulary, type);
      assert.ok(!question.unavailable, `${entry.id} ${type} was planned available but generated unavailable`);
      checked += 1;
      const asksForWord = [EXERCISE_TYPES.MC_VI_EN, EXERCISE_TYPES.FILL_EN, EXERCISE_TYPES.CLOZE].includes(type);
      if (asksForWord) {
        assert.equal(leaksAnswer(question.prompt, entry.word), false, `${entry.id} ${type} prompt leaks: ${question.prompt}`);
        assert.equal(leaksAnswer(question.subPrompt, entry.word), false, `${entry.id} ${type} subPrompt leaks`);
        if (question.hint) assert.notEqual(normalize(question.hint.replace(/•/g, '')), normalize(entry.word), `${entry.id} hint is the answer`);
      } else {
        // The prompt is the word stimulus; what must not happen is an option
        // or tile that hands the answer back by containing that prompt word.
        for (const option of question.options || []) {
          assert.equal(leaksAnswer(option.text, entry.word), false, `${entry.id} ${type} option leaks: ${option.text}`);
        }
      }
      if (type === EXERCISE_TYPES.CLOZE) {
        clozeChecked += 1;
        assert.ok(question.prompt.includes(ANSWER_MASK), `${entry.id} cloze has a blank`);
      }
      // Exactly one correct option whenever options exist (leakage guards
      // must not have disturbed option integrity).
      if (Array.isArray(question.options) && question.options.length) {
        assert.equal(question.options.filter(option => option.correct).length, 1, `${entry.id} ${type} correct count`);
        const texts = question.options.map(option => normalize(option.text));
        assert.equal(new Set(texts).size, texts.length, `${entry.id} ${type} duplicate option text`);
      }
    }
  }
  assert.ok(checked > 30000, `exhaustive surface check ran (${checked})`);
  assert.equal(clozeChecked, 1, 'the one record with a usable example is cloze-checked');
});

test('rc7 detector: v1.1.0-dev1 MC4 false positive for vocabulary 6616 is cleared by the documented masking rule', () => {
  // Reproduced in v1.1.0-dev1 RC7: "non" (Vietnamese, "young") in a
  // distractor gloss matched the English headword "non-profit" under the old
  // three-letter rule. The masking rule (four letters for a multi-token
  // headword) is the responsible layer; no exception is keyed to the id.
  const headword = embeddedVocabulary.find(entry => entry.id === '6616');
  assert.equal(headword.word, 'non-profit');
  const surfaces = ['3343', '4071', '4417'].map(id => {
    const distractor = embeddedVocabulary.find(entry => entry.id === id);
    assert.ok(distractor, `distractor ${id} exists`);
    return maskAnswerInPrompt(distractor.meaning, headword.word);
  });
  assert.deepEqual(surfaces, ['mới hình thành, non trẻ', 'cây non', 'thịt cừu non']);
  for (const surface of surfaces) assert.equal(leaksEnglishAnswer(surface, headword.word), false, surface);
  // The correct option still names the answer in Vietnamese only.
  assert.equal(leaksEnglishAnswer('phi lợi nhuận', headword.word), false);
});

test('rc7 detector: every genuinely leaking English surface is still caught', () => {
  const leaks = [
    ['Bacon is cured meat', 'streaky bacon'],
    ['thịt bacon', 'streaky bacon'],
    ['bắt nguồn từ (derive from); …', 'derive'],
    ['bắt nguồn từ (derived from)', 'derive'],
    ['tiền stimuli', 'stimulus'],
    ['phi lợi nhuận (non-profit)', 'non-profit'],
    ['phi lợi nhuận, non profit', 'non-profit'],
    ['phi lợi nhuận, profit', 'non-profit'],
    ['gia nhập, joining', 'join'],
    ['in', 'in'],
    ['Word for word means exactly', 'Word for word'],
  ];
  for (const [surface, word] of leaks) assert.equal(leaksEnglishAnswer(surface, word), true, `${surface} / ${word}`);
});

test('rc7 detector: Vietnamese syllables, substrings, and glosses without the answer are not leaks', () => {
  const clear = [
    ['phi lợi nhuận', 'non-profit'],
    ['mới hình thành, non trẻ', 'non-profit'],
    ['cây non', 'non-profit'],
    ['đường ray, lan can', 'x-ray'],
    ['trò vui, (for a lark); chim sơn ca', 'Word for word'],
    ['bắt nguồn từ', 'derive'],
    ['art gallery', 'article'],
    ['tự do, không gò bó', 'free'],
    ['không có sẵn', 'available'],
    ['trăng sao', 'star'],
  ];
  for (const [surface, word] of clear) assert.equal(leaksEnglishAnswer(surface, word), false, `${surface} / ${word}`);
});

test('rc7 detector: regular English inflections of a single-token headword are caught', () => {
  assert.equal(leaksEnglishAnswer('derived from the root', 'derive'), true);
  assert.equal(leaksEnglishAnswer('he is joining us', 'join'), true);
  assert.equal(leaksEnglishAnswer('two stimuli', 'stimulus'), true);
});

test('rc7: MC4 correct option is unique and no distractor prints the answer for the exact v1.1.0-dev1 pairs', () => {
  // Deterministic reproduction of the failing condition: the masked option
  // text for each flagged pair is checked directly, and the correct option
  // stays the single correct, unique text.
  const headword = embeddedVocabulary.find(entry => entry.id === '6616');
  const item = { vocab: headword, progress: createInitialProgress('6616', 0) };
  const question = generateQuestion(item, embeddedVocabulary, EXERCISE_TYPES.MC4);
  assert.ok(!question.unavailable, '6616 MC4 is available');
  assert.equal(question.options.filter(option => option.correct).length, 1, 'one correct option');
  assert.equal(question.options.find(option => option.correct).text, 'phi lợi nhuận');
  const texts = question.options.map(option => normalize(option.text));
  assert.equal(new Set(texts).size, texts.length, 'no duplicate option text');
  for (const option of question.options) {
    if (!option.correct) assert.equal(leaksEnglishAnswer(option.text, headword.word), false, option.text);
  }
});

test('rc7: typed spelling still detects a shared-gloss ambiguity behind a masked prompt', () => {
  const fixture = [
    { id: 'd1', word: 'Derive', pos: 'v', meaning: 'bắt nguồn từ (derive from)', tags: [], examples: [] },
    { id: 'd2', word: 'Stem', pos: 'v', meaning: 'bắt nguồn từ (derive from)', tags: [], examples: [] },
    { id: 'd3', word: 'Lucid', pos: 'adj', meaning: 'rõ ràng', tags: [], examples: [] }
  ];
  const question = generateQuestion({ vocab: fixture[0], progress: createInitialProgress('d1', 0) }, fixture, EXERCISE_TYPES.FILL_EN);
  assert.equal(question.prompt, 'bắt nguồn từ (_____ from)');
  assert.equal(app.gradeTypedAnswer(question, 'derive', { vocabulary: fixture }).correct, true);
  const ambiguous = app.gradeTypedAnswer(question, 'stem', { vocabulary: fixture });
  assert.equal(ambiguous.status, 'ambiguous', 'the other headword recorded with this gloss is evidence, not a plain mistake');
  assert.equal(app.gradeTypedAnswer(question, 'lucid', { vocabulary: fixture }).status, 'incorrect');
});

test('rc7: the sprint hand-off strip never answers the next card', () => {
  const previous = { correct: true, word: 'Derive', meaning: 'bắt nguồn từ' };
  assert.deepEqual(handOffForDisplay(previous, [{ word: 'Stem', meaning: 'bắt nguồn từ' }]),
    { correct: true, word: '', meaning: '' }, 'a shared gloss would print the current answer');
  assert.deepEqual(handOffForDisplay(previous, [{ word: 'Derive', meaning: 'khác' }]),
    { correct: true, word: '', meaning: '' }, 'the same word again would print the current answer');
  assert.equal(handOffForDisplay(previous, [{ word: 'Lucid', meaning: 'rõ ràng' }]), previous,
    'an unrelated next card keeps the full strip');
  assert.equal(handOffForDisplay(null, [{ word: 'Lucid', meaning: 'rõ ràng' }]), null);
});

test('rc7: phrase prompts are masked with the phrase itself', () => {
  const opposed = embeddedPhrases.find(entry => entry.phrase === 'oppose to');
  assert.ok(opposed, 'the recorded phrase fixture exists');
  const question = buildPhraseQuestion(opposed, embeddedPhrases, { mode: 'recall' });
  assert.doesNotMatch(question.prompt, /oppos/i, 'the passive pattern quoted in the gloss is masked');
  assert.equal(question.prompt, maskAnswerInPrompt(opposed.meaning, opposed.phrase));
  assert.equal(question.answer, opposed.phrase, 'grading still expects the recorded phrase');
});

test('every shipped version literal agrees with APP_VERSION', async () => {
  // A release bump is only done when every literal that names the version has
  // moved. Two of the browser suite's pins sat at rc3 through two CI runs, so
  // this test pins the whole set instead of trusting a grep at bump time.
  // Historical fixtures (the dev5/rc2 tags the deploy-gate tests feed the gate)
  // and the changelog are exempt: they name other releases on purpose.
  const declared = appScript[1].match(/const APP_VERSION = '([^']+)'/);
  assert.ok(declared, 'the application declares a version');
  const shipped = declared[1];
  // The grammar scripts/app_release_gate.py and scripts/deploy_gate.py use to pick a
  // release channel. The pattern here was narrower than both — it named only `-rcN` —
  // so the tree could carry a version every gate classified while this test refused
  // to name it. Same arms, same order: dev, beta, rc.
  assert.match(shipped, /^v\d+\.\d+\.\d+(?:-(?:dev|beta|rc)\d+)?$/, 'the version is a tag the gates can resolve');
  const token = /v\d+\.\d+\.\d+(?:-[a-z]+\d*)?/g;
  const namesOnVersionLines = async (name, pattern) => {
    const text = await readFile(new URL(name, root), 'utf8');
    return text.replace(/\\/g, '').split('\n').filter(line => pattern.test(line))
      .flatMap(line => [...line.matchAll(token)].map(match => match[0]));
  };
  // Files that MUST carry the literal: the shipped page and the privacy scope.
  const pins = [];
  for (const [name, pattern] of [
    ['index.html', /const APP_VERSION = /],
    ['PRIVACY.md', /Áp dụng cho/],
  ]) {
    const named = await namesOnVersionLines(name, pattern);
    assert.ok(named.length > 0, `${name} names the shipped version`);
    pins.push(...named.map(value => `${name}: ${value}`));
  }
  // Files that must NOT carry one: they read the declaration instead. A version
  // literal in a test is a second place a release has to be typed, and its absence
  // is what let service-worker.js drift to v1.1.0-dev1 while the page still reported
  // v1.0.0 (DESIGN_LOG, 2026-12-10). Bumping the release must not need an edit here.
  for (const [name, pattern] of [
    ['tests/static-app.test.js', /result\.version, |APP_VERSION,$/],
    ['tests/browser-learning.cjs', /#app-version'\)\.innerText\(\)/],
    ['tests/browser-exams.cjs', /#app-version'\)\.innerText\(\)/],
    ['tests/test_sprint_exam_features.py', /APP_VERSION = '/],
    ['tests/service-worker.test.cjs', /assert\.equal\(WORKER_VERSION, appVersion/],
  ]) {
    const named = await namesOnVersionLines(name, pattern);
    assert.deepEqual(named, [],
      `${name} hardcodes a release literal on a version-check line; read it from `
      + 'src/app/core/constants.js (tests/helpers/release_version.cjs) instead');
  }
  const stale = pins.filter(entry => !entry.endsWith(shipped));
  assert.deepEqual(stale, [], 'no shipped file still names an older version');
  // v1.0.0 is released, so the hold names it. deploy_gate.py is channel-aware:
  // a stable hold opens when the stable release is published. Before that change
  // every stable release read as 'not-prerelease', so a stable hold was closed
  // forever and the marker had to keep naming the superseded v1.0.0-rc11.
  // app_release_gate.py still holds Pages until `v1.0.0` is published in its
  // channel AND a separate dispatch confirms `stable_deploy_authorized=true`.
  const hold = (await readFile(new URL('DEPLOY_HOLD', root), 'utf8')).trim();
  // A hold must name a release tag, never a branch or a range: the gate matches
  // the exact tag and reads the channel from the prerelease suffix.
  assert.match(hold, /^v\d+\.\d+\.\d+(?:-(?:dev|beta|rc)\d+)?$/,
    'the hold names a release tag the gate can resolve');
  assert.equal(hold, 'v1.0.0', 'the hold still names the published stable release');
  // This build is a development milestone (owner decision DP-30, re-scored the same way
  // for v1.1.0-beta1): it is not tagged, not released, and Pages must hold it back. A
  // build whose identity is ahead of the hold is therefore EXPECTED to be refused by
  // scripts/app_release_gate.py, which is exactly what the two asserts below state. The
  // old pair asserted the build shipped the released identity, which is false for every
  // development build and true only on a release commit — so it could not protect
  // anything in between. The identity may name any prerelease channel the gates resolve
  // (dev, beta, rc), because DP-36 publishes a beta as a preview build without ever
  // publishing its identity as stable; what must never happen is a build that carries a
  // STABLE identity while that stable is unpublished, which the second assert covers.
  assert.match(shipped, /^v\d+\.\d+\.\d+-(?:dev|beta|rc)\d+$/,
    'this build ships a prerelease identity, never a released stable one');
  assert.notEqual(shipped, hold,
    'a development build must not carry the released identity: app_release_gate.py compares '
    + 'APP_VERSION against a published release, and an equal pair would publish it');
});

/* ------------------------------ CEFR filter ------------------------------- */

function cefrVocab() {
  const entry = (id, level) => ({ id, word: `word${id}`, meaning: `nghĩa${id}`, pos: 'n', examples: [], tags: level ? [`level:${level}`, 'level-source:editorial'] : [], synonyms: [], antonyms: [], collocations: [], sources: [] });
  return [entry('1', 'A1'), entry('2', 'A2'), entry('3', 'B1'), entry('4', 'B2'), entry('5', 'C1'), entry('6', 'C2'), entry('7', null), entry('8', 'b2')];
}

test('CEFR levels are read from the stored label only, never guessed', () => {
  const vocab = cefrVocab();
  assert.deepEqual(vocab.map(entry => app.entryCefrLevel(entry)),
    ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', app.CEFR_UNCLASSIFIED, 'B2'],
    'an untagged row is Unclassified and a lower-case tag is normalised');
  assert.equal(app.entryCefrLevel({ tags: ['level:C3', 'level:unknown'] }), app.CEFR_UNCLASSIFIED,
    'an unsupported label is not promoted to a nearby level');
  assert.equal(app.entryCefrLevel({ tags: ['topic:media'] }), app.CEFR_UNCLASSIFIED);
  assert.equal(app.entryCefrLevel(null), app.CEFR_UNCLASSIFIED);
  assert.deepEqual(app.CEFR_SELECTOR_OPTIONS, ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'UNCLASSIFIED']);
  // A phrase is judged by its own label, never by its constituent words.
  assert.equal(app.phraseCefrLevel({ tags: ['level:B1'], phrase: 'make ends meet' }), 'B1');
  assert.equal(app.phraseCefrLevel({ phrase: 'make ends meet' }), app.CEFR_UNCLASSIFIED);
  assert.equal(app.phraseCefrLevel({ level: 'c2' }), 'C2');
});

test('the CEFR selection survives storage, rejects corrupt data and keeps an explicit empty choice', () => {
  const map = new Map();
  const storage = { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, String(value)), removeItem: key => map.delete(key) };
  assert.deepEqual(app.loadCefrSelection(storage), app.defaultCefrSelection(), 'a fresh device starts at B2+C1');
  assert.deepEqual(map.size, 0, 'loading does not write');
  assert.deepEqual(app.saveCefrSelection({ levels: ['B1', 'C2'], unclassified: true }, storage), true);
  assert.equal(map.has('chuyen-anh.cefr.v1'), true, 'the filter has its own namespaced key');
  assert.deepEqual(app.loadCefrSelection(storage), { version: 1, levels: ['B1', 'C2'], unclassified: true });
  // Corrupt and older shapes fall back to the documented default instead of
  // hiding every word.
  for (const corrupt of ['{', 'null', '[]', '{"levels":["B1"]}', '{"version":2,"levels":["B1"]}', '"B1"']) {
    map.set('chuyen-anh.cefr.v1', corrupt);
    assert.deepEqual(app.loadCefrSelection(storage), app.defaultCefrSelection(), `corrupt value ${corrupt}`);
  }
  assert.deepEqual(app.sanitizeCefrSelection({ version: 1, levels: ['b1', 'B1', 'C9', 7], unclassified: 'yes' }),
    { version: 1, levels: ['B1'], unclassified: false }, 'unknown levels and non-boolean flags are dropped');
  // Selecting nothing is a real choice: it is preserved, and the app reports an
  // empty pool rather than silently switching a level back on.
  const none = app.sanitizeCefrSelection({ version: 1, levels: [], unclassified: false });
  assert.deepEqual(none.levels, []);
  assert.deepEqual(app.filterVocabularyByCefr(cefrVocab(), none), []);
  assert.deepEqual(app.selectedCefrLevels(none), []);
  // Saving never touches progress or the study config.
  map.set('chuyen-anh.progress.v1', '{"1":{"state":"weak"}}');
  map.set('chuyen-anh.study.v1', '{"size":30}');
  app.saveCefrSelection({ levels: ['A1'], unclassified: false }, storage);
  assert.equal(map.get('chuyen-anh.progress.v1'), '{"1":{"state":"weak"}}');
  assert.equal(map.get('chuyen-anh.study.v1'), '{"size":30}');
});

test('toggling CEFR levels is order-stable, supports one/many/none/all and never mutates the input', () => {
  let selection = app.defaultCefrSelection();
  const snapshot = JSON.stringify(selection);
  selection = app.toggleCefrLevel(selection, 'B1');
  assert.deepEqual(selection.levels, ['B1', 'B2', 'C1'], 'an added level is kept in CEFR order');
  selection = app.toggleCefrLevel(selection, 'B2');
  assert.deepEqual(selection.levels, ['B1', 'C1']);
  selection = app.toggleCefrLevel(selection, 'UNCLASSIFIED');
  assert.equal(selection.unclassified, true);
  selection = app.toggleCefrLevel(selection, 'UNCLASSIFIED');
  assert.equal(selection.unclassified, false);
  // Turn every band on, then off again: one/two/many/none are all reachable.
  for (const level of app.CEFR_LEVELS) if (!selection.levels.includes(level)) selection = app.toggleCefrLevel(selection, level);
  assert.deepEqual(app.selectedCefrLevels(selection), app.CEFR_LEVELS, 'every level can be switched on');
  for (const level of app.CEFR_LEVELS) selection = app.toggleCefrLevel(selection, level);
  assert.deepEqual(app.selectedCefrLevels(selection), [], 'every level can be switched off');
  assert.deepEqual(JSON.parse(snapshot), { version: 1, levels: ['B2', 'C1'], unclassified: false }, 'the input selection is untouched');
  for (const level of app.CEFR_LEVELS) selection = app.toggleCefrLevel(selection, level);
  assert.deepEqual(app.selectedCefrLevels(selection), app.CEFR_LEVELS, 'every level can be switched on again');
  assert.equal(app.toggleCefrLevel(selection, 'Z9').levels.length, 6, 'an unknown level is ignored');
});

test('the CEFR filter narrows every word mode without touching priority order or learning state', () => {
  const now = Date.UTC(2026, 9, 20, 12);
  const vocab = cefrVocab();
  const states = ['weak', 'learning', 'new', 'review', 'mastered', 'weak', 'new', 'learning'];
  const progressMap = {};
  vocab.forEach((entry, index) => {
    progressMap[entry.id] = {
      ...createInitialProgress(entry.id, now - 86400000 * 3),
      state: states[index],
      nextReview: index % 2 ? now - 3600000 : now + 86400000 * 5,
      wrongCount: index % 4,
      correctCount: index % 3
    };
  });
  const snapshot = JSON.stringify(progressMap);
  const b1Only = app.sanitizeCefrSelection({ version: 1, levels: ['B1'], unclassified: false });
  const pool = app.filterVocabularyByCefr(vocab, b1Only);
  assert.deepEqual(pool.map(entry => entry.id), ['3']);
  // The priority order is the same order the unfiltered pool uses; the filter
  // only removes rows, it never re-ranks them.
  const all = app.selectPrioritySession(vocab, progressMap, { size: 10, now });
  const filtered = app.selectPrioritySession(pool, progressMap, { size: 10, now });
  const allowed = new Set(pool.map(entry => entry.id));
  assert.deepEqual(filtered.items.map(item => item.progress.id),
    all.items.map(item => item.progress.id).filter(id => allowed.has(id)),
    'the filtered session is the unfiltered order restricted to the enabled levels');
  assert.equal(filtered.items[0].progress.state, progressMap['3'].state, 'the selected word keeps its stored state');
  assert.deepEqual(filtered.items[0].progress, progressMap['3'], 'filtering hands the untouched progress record to the session');
  // The sprint and the plain session pick from the same narrowed pool.
  assert.deepEqual(app.selectSprintSession(pool, progressMap, { size: 10, now }).map(item => item.progress.id), ['3']);
  assert.equal(app.sprintEligibleCount(pool, progressMap), 1);
  assert.deepEqual(app.selectSession(pool, progressMap, { size: 10, mode: 'random', now }).map(item => item.progress.id), ['3']);
  assert.deepEqual(app.selectSession(vocab, progressMap, { size: 10, mode: 'due', now }).length >= 1, true);
  // Switching the level back restores the word with exactly the same record.
  const wide = app.sanitizeCefrSelection({ version: 1, levels: ['B1', 'B2'], unclassified: false });
  const restored = app.filterVocabularyByCefr(vocab, wide).filter(entry => entry.id === '3');
  assert.equal(restored.length, 1);
  assert.deepEqual(progressMap['3'], JSON.parse(snapshot)['3'], 'the hidden word kept its state, schedule and counts');
  assert.equal(JSON.stringify(progressMap), snapshot, 'filtering and selection never mutate progress');
  // No level selected means no words and no fallback.
  const none = app.sanitizeCefrSelection({ version: 1, levels: [], unclassified: false });
  const emptyPool = app.filterVocabularyByCefr(vocab, none);
  assert.deepEqual(emptyPool, []);
  assert.equal(app.selectPrioritySession(emptyPool, progressMap, { size: 10, now }).items.length, 0);
  assert.equal(app.selectSprintSession(emptyPool, progressMap, { size: 10, now }).length, 0);
  assert.equal(app.sprintEligibleCount(emptyPool, progressMap), 0);
  // Unclassified is its own switch: it never rides along with a band selection.
  const bandsOnly = app.sanitizeCefrSelection({ version: 1, levels: ['B1', 'B2', 'C1', 'C2', 'A1', 'A2'], unclassified: false });
  assert.deepEqual(app.filterVocabularyByCefr(vocab, bandsOnly).map(entry => entry.id), ['1', '2', '3', '4', '5', '6', '8']);
  const withUnclassified = app.sanitizeCefrSelection({ ...bandsOnly, unclassified: true });
  assert.deepEqual(app.filterVocabularyByCefr(vocab, withUnclassified).map(entry => entry.id), ['1', '2', '3', '4', '5', '6', '7', '8']);
});

test('all seven exercise modes plan only from the CEFR-selected words', () => {
  const stems = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet'];
  const entry = (id, level, suffix, stem) => ({
    id: String(id),
    word: `${stem}${suffix}`,
    meaning: `nghĩa ${level} ${id}`,
    pos: 'n',
    examples: [{ en: `The ${stem}${suffix} result was clear.`, vi: `Kết quả rõ ràng.` }],
    tags: [`level:${level}`, 'level-source:editorial'],
    synonyms: [], antonyms: [], collocations: [], sources: []
  });
  const b2 = stems.flatMap((stem, index) => [
    entry(index * 2 + 1, 'B2', 'bee', stem),
    entry(index * 2 + 2, 'B2', 'boo', stem)
  ]);
  const c1 = stems.flatMap((stem, index) => [
    entry(index * 2 + 21, 'C1', 'cee', stem),
    entry(index * 2 + 22, 'C1', 'coo', stem)
  ]);
  const deck = [...b2, ...c1];
  const selection = app.sanitizeCefrSelection({ version: 1, levels: ['B2'], unclassified: false });
  const pool = app.filterVocabularyByCefr(deck, selection);
  assert.deepEqual(pool.map(row => row.id), b2.map(row => row.id));
  const exercises = Object.fromEntries(app.EXERCISE_ORDER.map(type => [type, true]));
  const plan = app.buildExercisePlan(pool, { exercises, vocabulary: pool });
  const used = new Set();
  for (const turn of plan.turns) {
    const items = turn.items ? [...turn.items] : [turn.item];
    for (const item of items) used.add(String(item?.vocab?.id ?? item?.id));
  }
  assert.deepEqual([...used].sort((a, b) => Number(a) - Number(b)), b2.map(row => row.id),
    'the plan covers exactly the selected words and never borrows a word from another level');
  assert.deepEqual(plan.dropped, [], 'no selected word is lost to the filter');
  for (const type of app.EXERCISE_ORDER) {
    assert.ok(plan.counts[type] >= 1, `every enabled mode is planned at least once (${type})`);
  }
  // The unselected level is not reachable through the distractor pool either:
  // availability is computed against the same narrowed deck the app passes in.
  for (const type of app.EXERCISE_ORDER) {
    assert.equal(app.exercisePoolAvailability(pool, pool, type), app.exercisePoolAvailability(pool, deck, type),
      `${type} availability must already be limited to the selected deck`);
  }
  // Widening the selection brings the other level back with its own words.
  const widened = app.filterVocabularyByCefr(deck, app.sanitizeCefrSelection({ version: 1, levels: ['B2', 'C1'], unclassified: false }));
  assert.equal(widened.length, 40);
});

test('the exam copy never promises 100% scoring and always shows the real coverage', () => {
  const source = appScript[1];
  assert.doesNotMatch(source, /chấm 100% câu hỏi/, 'the catalogue warning must not claim 100% scoring');
  assert.doesNotMatch(source, /provisionally score 100%/, 'the English copy must not claim 100% scoring');
  assert.doesNotMatch(source, /enabled for 100% full-denominator scoring/, 'the practice intro must not claim 100%');
  assert.match(source, /\$\{scorableTotal\}\/\$\{questionTotal\} câu chấm được/, 'the catalogue counts the scorable items from the records');
  assert.match(source, /only the items whose stored key can actually answer them are graded/, 'the English catalogue explains the same rule');
  assert.match(source, /(?:language === 'en'|isEnglish\(\)) \? 'Reference transcription/, 'the catalogue warning itself is bilingual, not dictionary-dependent');
  assert.match(source, /Mẫu số \(câu chấm được\)/, 'the summary labels the denominator as the scorable count');
  assert.match(source, /Không chấm được/, 'the summary reports how many items cannot be scored');
  assert.match(source, /coveragePercentage/, 'the summary surfaces the coverage percentage');
  // The practice intro reads its numbers from the keys it was given, not a constant.
  assert.match(source, /\$\{scorableCount\}\/\$\{questions\.length\}/);
});

test('the shipped vocabulary keeps every row and every level is selectable', () => {
  const headwords = embeddedVocabulary.filter(entry => !entry.familyHead);
  const archived = headwords.filter(entry => app.isArchivedEntry(entry));
  const deck = headwords.filter(entry => !app.isArchivedEntry(entry));
  const counts = app.countVocabularyByCefr(deck);
  // v1.0.0 sense-level snapshot, measured on the shipped deck: every headword
  // now carries sense-level CEFR levels (scripts/build_senses.py, audit
  // evidence in audit/v100/evidence/cefr-sense-audit.json), so no sense is left
  // Unclassified without an evidence class. A headword with senses in two
  // levels is counted once in each (that is why the level counts sum to
  // 6,841 headwords while the sense counts sum to 6,845); senses are counted separately below.
  // 631 + 809 + 1,299 + 1,768 + 1,253 + 1,100 = 6,860 level memberships across 6,841 headwords, and 6,913 glossed senses.
  assert.deepEqual(counts, { A1: 631, A2: 809, B1: 1299, B2: 1768, C1: 1253, C2: 1100, UNCLASSIFIED: 0 },
    'the shipped deck keeps every row and every level is selectable; no sense is Unclassified');
  assert.deepEqual(app.countSensesByCefr(deck), { A1: 631, A2: 811, B1: 1306, B2: 1777, C1: 1266, C2: 1122, UNCLASSIFIED: 0 },
    'sense counts are reported separately from headword counts (multi-sense homographs and composite-POS headwords add senses, not headwords)');
  assert.equal(headwords.length, 8112);
  assert.equal(archived.length, 1271);
  assert.equal(deck.length, 6841);
  // The default selection is a filter, not a deletion: archived rows and
  // out-of-band rows are still in the data and still counted.
  assert.equal(app.filterVocabularyByCefr(deck, app.defaultCefrSelection()).length, 3020);
  // The 843 previously untagged legacy headwords are no longer Unclassified:
  // each now has a sense with an explicit evidence class (never an invented
  // level — editorial estimates are flagged needsIndependentValidation).
  assert.equal(app.countVocabularyByCefr(embeddedVocabulary.filter(entry => !entry.familyHead)).UNCLASSIFIED, 0,
    'every shipped headword has at least one sense with a CEFR level');
  assert.equal(app.countVocabularyByCefr(embeddedVocabulary).UNCLASSIFIED, 0,
    'no row of the 8,852 is left without a classified sense');
  const previouslyUntagged = embeddedVocabulary.filter(entry => !(entry.tags || []).some(t => /^level:(A1|A2|B1|B2|C1|C2)$/i.test(t)));
  assert.equal(previouslyUntagged.length, 913);
  assert.ok(previouslyUntagged.every(entry => Array.isArray(entry.senses) && entry.senses.length > 0 && entry.senses.every(sense => sense.cefr && sense.evidence)),
    'each of the 913 legacy-tagged-less rows carries senses with a CEFR level and an evidence class');
  assert.ok(previouslyUntagged.every(entry => (entry.senses || []).every(sense => sense.evidence !== 'editorial_estimate' || sense.needsIndependentValidation === true)),
    'editorial estimates are flagged for independent validation, never presented as verified');
  const phrases = embeddedPhrases;
  const phraseLevels = {};
  for (const phrase of phrases) phraseLevels[app.phraseCefrLevel(phrase)] = (phraseLevels[app.phraseCefrLevel(phrase)] || 0) + 1;
  assert.deepEqual(phraseLevels, { B1: 387, B2: 324, C1: 304, C2: 79 },
    'phrase levels come from each phrase, not from its constituent words');
});

test('the CEFR panel and its empty states are bilingual, not Vietnamese-only', () => {
  const source = appScript[1];
  assert.match(source, /CEFR_LABELS_EN = Object\.freeze\(/, 'the chips need English labels');
  assert.match(source, /function cefrText\(vi, en\)/);
  for (const pair of ["'Mức CEFR được học', 'CEFR levels to study'", "'từ', 'words'", "'Chưa phân loại', 'Unclassified'"]) {
    assert.equal(source.includes(pair), true, `missing bilingual pair: ${pair}`);
  }
  // No rendered CEFR sentence may be Vietnamese-only.
  for (const marker of ['Bạn đang tắt tất cả mức CEFR', 'Không có từ nào ở các mức CEFR đang chọn', 'Đang chọn: ']) {
    const index = source.indexOf(marker);
    assert.ok(index > 0, marker);
    const window = source.slice(index, index + 400);
    // The English branch of the selection line is a template literal (`Selected: ...`); the language check is
    // isEnglish() since the CEFR panel moved to study-config-view.js. The other sentences are single-quoted.
    const englishPattern = marker === 'Đang chọn: ' ? /`Selected: / : /[A-Za-z]{4,} [A-Za-z]{3,}.*'/;
    assert.match(window, englishPattern, `${marker} must be paired with an English string`);
  }
  assert.equal(app.CEFR_LABELS_EN.B2, 'B2 — Upper intermediate');
  assert.equal(app.CEFR_LABELS_EN[app.CEFR_UNCLASSIFIED], 'Unclassified / not enough evidence');
});

test('the CEFR selector is wired into the real session pipeline, not just the panel', () => {
  const source = appScript[1];
  // Every learning consumer draws from the filtered view.
  for (const call of [
    'selectPrioritySession(actions.cefrDeck()',
    // studyGroupCandidates moved to study-config-view.js, which receives the filtered deck as data.cefrDeck.
    'studyGroupCandidates(data.cefrDeck()',
    // rc10: favourites obey the level filter too. A starred word outside the
    // selected levels stays starred but is never served in a session; the card
    // names how many it is holding back.
    'selectSession(pool, state.progress, { size, mode, favorites: state.favorites })',
    'sprintEligibleCount(data.cefrDeck()',
    'buildExercisePlan(selection.items, { exercises: config.exercises, vocabulary: actions.cefrDeck() }'
  ]) {
    assert.equal(source.includes(call), true, `session pipeline must use the CEFR-filtered deck: ${call}`);
  }
  // The view is given the filtered deck by createApp, so the panel and the sessions share one filter.
  assert.match(source, /createStudyConfigView\(\{[\s\S]*?data: \{ cefrDeck, /, 'createApp hands cefrDeck to the study-config view');
  // rc10 replaced the favourites exemption: every study session now draws the
  // filtered deck, so no mode can put a deselected level in front of the learner.
  assert.equal(source.includes('const pool = mode === \'favorites\' ? deck : cefrDeck();'), false,
    'no mode may bypass the level filter any more');
  assert.equal(source.includes('const pool = actions.cefrDeck();'), true,
    'every study session draws from the filtered deck');
  assert.equal(source.includes('exercisePoolAvailability(pool.items, data.cefrDeck(), type)'), true,
    'exercise availability counts the same pool the session uses');
  // The selector renders every level plus Unclassified and reports the eligible count.
  assert.match(source, /CEFR_SELECTOR_OPTIONS\.map\(level =>/);
  assert.match(source, /data-cefr="\$\{level\}"/);
  assert.match(source, /từ trọng tâm đủ điều kiện/);
  assert.match(source, /Ứng dụng không tự bật lại mức bạn đã tắt/);
  // The click handler round-trips through the reducer and the store.
  assert.match(source, /state\.cefrSelection = toggleCefrLevel\(state\.cefrSelection, level\)/);
  assert.match(source, /saveCefrSelection\(state\.cefrSelection, storage\)/);
  assert.match(source, /Không thể lưu bộ lọc CEFR/, 'a failed save is reported');
  // Grading stays independent of the study filter.
  assert.match(source, /gradeAnswer\(state\.question, answer, \{ vocabulary: deck \}\)/);
});

test('rc9 fix round: a corrupt CEFR record falls back to the default instead of emptying the deck', () => {
  // A record whose `levels` is not an array used to sanitize to "nothing
  // selected", silently emptying every session.
  assert.deepEqual(app.sanitizeCefrSelection({ version: 1, levels: 'B2' }), app.defaultCefrSelection());
  assert.deepEqual(app.sanitizeCefrSelection({ version: 1, levels: ['C9', 7] }), app.defaultCefrSelection(),
    'a record whose levels are all unusable is corrupt, not an empty choice');
  // A deliberate empty selection is still preserved: only a record that yields
  // nothing from a non-empty input is treated as corrupt.
  assert.deepEqual(app.sanitizeCefrSelection({ version: 1, levels: [], unclassified: false }),
    { version: 1, levels: [], unclassified: false });
  const map = new Map([['chuyen-anh.cefr.v1', JSON.stringify({ version: 1, levels: 'B2' })]]);
  const storage = { getItem: key => (map.has(key) ? map.get(key) : null), setItem: (key, value) => map.set(key, value), removeItem: key => map.delete(key) };
  assert.deepEqual(app.loadCefrSelection(storage), app.defaultCefrSelection(), 'a corrupt stored record does not lock the learner out');
  const deck = app.filterVocabularyByCefr(cefrVocab(), app.loadCefrSelection(storage));
  assert.ok(deck.length > 0, 'the deck is never emptied by a corrupt record');
});

test('rc9 fix round: the CEFR panel says how many words the level filter hides', () => {
  assert.match(appScript[1], /const hidden = Math\.max\(0, total - eligible\)/);
  assert.match(appScript[1], /từ đang bị bộ lọc mức ẩn khỏi phiên học/);
  assert.match(appScript[1], /words are hidden by this level filter/);
  // The study hero's "due" figure must come from the filtered pool, not the
  // whole deck (historical finding 11).
  assert.match(appScript[1], /const poolSummary = data\.poolStats\(cefrPoolIds\)/);
  assert.match(appScript[1], /Đến hạn/);
});

test('rc9 fix round: phrase practice is narrowed by the CEFR selection using each phrase\'s own level', () => {
  const c1 = app.sanitizeCefrSelection({ version: 1, levels: ['C1'], unclassified: false });
  const c1Phrases = app.filterPhrasesByCefr(embeddedPhrases, c1);
  assert.ok(c1Phrases.length > 0);
  assert.ok(c1Phrases.every(entry => app.phraseCefrLevel(entry) === 'C1'),
    'a phrase is selected by its own label, never by a constituent word');

  const none = app.sanitizeCefrSelection({ version: 1, levels: [], unclassified: false });
  assert.equal(app.filterPhrasesByCefr(embeddedPhrases, none).length, 0);

  const all = app.sanitizeCefrSelection({ version: 1, levels: ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], unclassified: true });
  assert.equal(app.filterPhrasesByCefr(embeddedPhrases, all).length, embeddedPhrases.length,
    'opening every level keeps the whole bank reachable');

  const counts = app.countPhrasesByCefr(embeddedPhrases);
  assert.deepEqual(Object.keys(counts).sort(), [...app.CEFR_SELECTOR_OPTIONS].sort());
  assert.equal(Object.values(counts).reduce((sum, value) => sum + value, 0), embeddedPhrases.length,
    'the per-level counts cover the bank exactly once');

  // The practice queue draws from the same narrowed pool the list shows.
  const session = selectPhraseSession(embeddedPhrases, {}, { size: 10, cefrSelection: c1 });
  assert.ok(session.length > 0);
  assert.ok(session.every(entry => app.phraseCefrLevel(entry) === 'C1'));
  assert.equal(selectPhraseSession(embeddedPhrases, {}, { size: 10, cefrSelection: none }).length, 0);
  // Without a selection the previous behaviour is untouched.
  assert.equal(selectPhraseSession(embeddedPhrases, {}, { size: 9999 }).length, embeddedPhrases.length);

  // One pool feeds the list, its counter and the start button.
  assert.match(appScript[1], /const cefrPool = filterPhrasesByCefr\(phrases, cefrSelection\)/);
  assert.match(appScript[1], /searchPhrases\(cefrPool, field\.value, live\.filters\)/);
  assert.match(appScript[1], /cefrSelection\s*\n\s*\}\);/);
  assert.match(appScript[1], /cụm trong phạm vi/);
  assert.match(appScript[1], /phraseCefrEmptyMessage\(\)/);
});

test('rc9 fix round: an inferred key is never printed as a bare "sai" in the review list', () => {
  const source = appScript[1];
  // The review row decides the pill from the grade, not from a bare ✓/✗ glyph.
  assert.match(source, /const inferredMismatch = Boolean\(grade && grade\.result === 'incorrect' && grade\.answerKeyInferred\)/);
  assert.match(source, /const pill = inferredMismatch \? 'provisional'/);
  assert.match(source, /Khác đáp án suy luận \(chưa xác minh\)/);
  assert.match(source, /exam-pill-warning/);
  // The summary keeps inferred mismatches out of the keyed-incorrect count.
  assert.match(source, /if \(grade\.answerKeyInferred\) summary\.incorrectInferred \+= 1; else summary\.incorrectKeyed \+= 1;/);
  // And the graded result itself carries both flags for any surface to read.
  const options = [{ id: 'choice-A', label: 'A', text: 'go' }, { id: 'choice-B', label: 'B', text: 'goes' }];
  const item = { id: 'q-inf', number: 1, prompt: 'Choose.', instruction: '', responseType: 'choice', options, flags: [], section: 'Part I' };
  const inferred = app.scoreExamSession(
    { examId: 'x', questions: [item], responses: { 'q-inf': 'choice-B' } },
    [{ questionId: 'q-inf', verificationStatus: 'inferred_unverified', sourceStatus: 'reasoned_inference',
      candidates: ['choice-A'], acceptedAlternatives: [], normalization: 'choice-id', sources: [], limitations: [] }], [], 'x'
  );
  assert.equal(inferred.results[0].answerKeyInferred, true);
  assert.equal(inferred.results[0].answerKeyVerified, false);
  assert.equal(inferred.summary.incorrectInferred, 1);
  assert.equal(inferred.summary.incorrectKeyed, 0);
});

test('every import control is a focusable button, not a label around a hidden input', () => {
  // A <label for> wrapping a hidden file input has tabIndex -1, so the control is
  // skipped entirely by the keyboard: Tab walked straight from each Export button
  // past its Import sibling. A keyboard-only learner could export a backup but
  // never restore one. The visible control is now a real <button> that forwards
  // its click to the hidden input.
  assert.doesNotMatch(appScript[1], /<label class="btn"[^>]*for="[^"]*import/i,
    'a label-as-button makes import unreachable by keyboard');

  const buttons = [
    ['import-setting-button', 'import-setting'],
    ['import-device-settings-button', 'import-device-settings'],
    ['exam-history-import-button', 'exam-history-import']
  ];
  for (const [buttonId, inputId] of buttons) {
    assert.match(appScript[1], new RegExp(`<button type="button" class="btn" id="${buttonId}"`),
      `${buttonId} must be a real button`);
    assert.match(appScript[1], new RegExp(`<input id="${inputId}" type="file"[^>]*hidden>`),
      `${inputId} stays hidden`);
    // Checked with plain substring search rather than a built RegExp: the escaping
    // through a template literal is easy to get wrong, and a pattern that silently
    // required literal backslashes would "pass" by matching nothing.
    const forwarder = `querySelector('#${buttonId}').addEventListener('click', () => container.querySelector('#${inputId}').click())`;
    const guarded = `querySelector('#${buttonId}')?.addEventListener('click', () => container.querySelector('#${inputId}').click())`;
    assert.ok(appScript[1].includes(forwarder) || appScript[1].includes(guarded),
      `${buttonId} must forward its click to ${inputId}`);
  }
});

test('an unavailable chip is not announced as disabled, because it still works', () => {
  // D60 added aria-disabled while fixing a contrast failure. It also told assistive
  // technology the chip could not be used - but pressing it still changes the
  // selection and persists it (verified in the chip-state probe: the chip toggles).
  // The dashed border and the "0" count carry the visual meaning; the attribute
  // added nothing except a false claim, so it is gone from both chip kinds.
  // Matched as an attribute, not as a bare word: the comments explaining this fix
  // mention aria-disabled by name, and a bare-word search would match them.
  assert.doesNotMatch(appScript[1], /\baria-disabled=/,
    'an operable chip must not claim to be disabled');
  // The contrast fix that D60 was actually about must survive: no opacity fade.
  // These rules live in the page stylesheet, not in the app module.
  assert.match(html, /\.chip\.is-unavailable \{ border-style: dashed; \}/);
  assert.doesNotMatch(html, /\.chip\.is-unavailable[^}]*opacity/);
  // And the "unavailable" signal is still presented visually.
  assert.match(appScript[1], /is-unavailable/);
});

// PRIVACY.md:10 claimed both new storage keys "only hold word ids and counters". They do not share a schema,
// and a privacy document that misstates what is persisted is worse than one that says less. PR #120 [P2].
test('remediation: the privacy document describes the two storage keys separately', async () => {
  const html = await readFile(new URL('PRIVACY.md', root), 'utf8');
  assert.doesNotMatch(html, /both hold word ids/i,
    'prefs holds settings and signals holds dismissals: one shared sentence cannot describe both');
  assert.doesNotMatch(html, /Cả hai chỉ chứa mã từ/, 'the same claim in the Vietnamese summary');
  assert.match(html, /`chuyen-anh\.prefs\.v1` is \*\*settings\*\*/, 'the English summary names the prefs payload');
  assert.match(html, /`chuyen-anh\.signals\.v1` is \*\*the hints you hid\*\*/, 'and the signals payload');
  assert.match(html, /evidence fingerprint/, 'the fingerprint is disclosed, because a dismissal is bound to it');
  assert.match(html, /dấu vết bằng chứng/, 'in both languages');
  // The claims have to stay true to the code: prefs carries no word id, and signals is device-only.
  assert.doesNotMatch(html, /`chuyen-anh\.prefs\.v1`[^.]*word ids and counters/,
    'the preferences key is not a learning-record key');
});
