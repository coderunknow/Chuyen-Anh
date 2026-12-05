import { APP_VERSION, LICENSE_COPYRIGHT, LICENSE_NAME, LICENSE_TEXT, MODES, STATES, sessionModeLabel, shouldHandOffImmediately, stateLabel } from '../core/constants.js';
import { DEFAULT_PREFS, HISTORY_LIMIT, escapeHtml, highlightMatch, loadLanguage, memorySafeStorage, readJson, saveLanguage } from '../core/state-and-storage.js';
import { generateQuestion, gradeAnswer, handOffForDisplay, isArchivedEntry, maskAnswerInPrompt } from '../domain/answer-guards.js';
import { CEFR_LABELS, CEFR_LABELS_EN, CEFR_SELECTOR_OPTIONS, CEFR_UNCLASSIFIED, cefrBadgeHtml, countSensesByCefr, countVocabularyByCefr, entryCefrBadgesHtml, entryMatchesCefr, entrySenses, filterPhrasesByCefr, filterVocabularyByCefr, filterVocabularySensesByCefr, loadCefrSelection, saveCefrSelection, selectedCefrLevels, toggleCefrLevel } from '../domain/cefr.js';
import { applyMatchSelection, streakCountsAnswer } from '../domain/grading.js';
import { PHRASE_LEVELS, PHRASE_TYPES, buildPhraseQuestion, gradePhraseAnswer, isSyncedStorageKey, loadPhraseProgress, loadPhrases, needsPhraseFirstLook, phraseState, phraseStats, recordPhraseAttempt, sanitizePhraseProgress, savePhraseProgress, searchPhrases, selectPhraseSession } from '../domain/phrases.js';
import { bringSessionCardToFront } from '../domain/question-builder.js';
import { calculateStats, ensureProgress, familyHeadMap, foldFamilyIds, foldFamilyProgress, loadProgress, saveProgress, shuffle, updateProgress } from '../domain/scheduler.js';
import { createSearchIndex, searchVocabulary, shouldPrewarmSearchIndex, updateSearchFavorite } from '../domain/search.js';
import { SPRINT_CONSOLIDATION_GAP, canGradeBySelection, consolidationDemand, consolidationResultNote, consolidationTurnNote, hasSubmissionAnswer, matchFirstLookPairs, needsConsolidationTurn, queueConsolidation, queuePractice, selectSession, selectSprintSession, skipSessionCard, sprintEligibleCount, sprintRetrievalDemand } from '../domain/session-plan.js';
import { EXERCISE_LABELS, EXERCISE_ORDER, EXERCISE_SHORT_LABELS, EXERCISE_TYPES, MATCH_PAIRS_PER_BOARD, SESSION_SIZES, STUDY_GROUP_LABELS, STUDY_GROUP_ORDER, STUDY_SCOPES, STUDY_STORAGE_KEYS } from '../domain/study-config.js';
import { buildExercisePlan, countStudyGroups, exercisePoolAvailability, meaningConcealed, meaningPreviewEnabled, previewStageVisible, selectPrioritySession, studyGroupCandidates } from '../domain/study-plan.js';
import { BADGE_DEFINITIONS, XP_RULES, calculateXp, evaluateBadges, formatClock, remainingSeconds, sessionTimeLimit, unseenBadges, xpLevel } from '../domain/timer-and-progress.js';
import { createExamController, downloadExamJson } from '../exam/exam-view.js';
import { commitLearnerImport, importSucceeded } from '../storage/learner-import.js';
import { acceptsShortcutKey, formatCount, translateUiText } from '../i18n/english-ui.js';
import { TELEMETRY_CONTACT_URL, TELEMETRY_MAX_EVENTS, TELEMETRY_MAX_SEND_EVENTS, TELEMETRY_RETENTION_DAYS, appendTelemetryEvent, buildTelemetryReport, buildTelemetryRequest, canSendTelemetry, clearTelemetryLog, loadTelemetryConsent, loadTelemetryLog, saveTelemetryConsent, saveTelemetryLog, sendTelemetryReport, telemetryConsentDecision, telemetryReportFilename, telemetrySendMessage } from '../services/telemetry.js';
import { DEVICE_SETTINGS_MAX_BYTES, PROGRESS_BACKUP_MAX_BYTES, applyDeviceSettings, exportDeviceSettings, validateDeviceSettingsPayload } from '../storage/device-settings.js';
import { exportProgressBundle, loadFavorites, loadHistory, loadPrefs, loadStreak, loadVocabulary, saveFavorites, saveHistory, savePrefs, saveStreak, validateImportPayload } from '../storage/learner-data.js';
import { INTERFACE_MODES, MEANING_MODES, PRESENTATION_STORAGE_KEY, loadFlagged, loadPresentation, loadSeenBadges, loadStudyConfig, loadTheme, resolveTheme, sanitizeStudyConfig, saveFlagged, savePresentation, saveSeenBadges, saveStudyConfig, saveTheme } from '../storage/study-settings.js';
import { dateKey, exampleHtml, formatDate, formatDuration, formatNextReview, todayKey, vocabularyMetadataHtml } from '../ui/format.js';
import { iconMarkup, recommendedSession } from '../ui/icons.js';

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
    exams.reloadResults();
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
  // The exam library, practice and history are a self-contained view with its own
  // state; see src/app/exam/exam-view.js.
  const exams = createExamController({
    storage,
    isEnglish: () => language === 'en',
    toast,
    isView: name => view === name,
    navigate: nextView => { view = nextView; renderShell(); },
    redraw: () => renderShell(),
  });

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
    else if (view === 'exams') exams.renderList(content);
    else if (view === 'exam-detail') exams.renderDetail(content);
    else renderSettings(content);
    content.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
   * Priority session: configuration, live eligibility, and start.
   * ------------------------------------------------------------------- */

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
              <button class="fav ${flaggedHere ? 'active' : ''}" id="favorite-card" aria-pressed="${flaggedHere}"><span aria-hidden="true">${flaggedHere ? '★' : '☆'}</span><span class="visually-hidden">${flaggedHere ? 'Bỏ yêu thích' : 'Thêm yêu thích'}</span></button>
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
      // Same structure as the first render: a hidden glyph and a visually
      // hidden name. A bare aria-label over visible glyph text is reported by
      // axe as label-content-name-mismatch.
      const glyph = document.createElement('span');
      glyph.setAttribute('aria-hidden', 'true');
      glyph.textContent = on ? '★' : '☆';
      const name = document.createElement('span');
      name.className = 'visually-hidden';
      name.textContent = translateUiText(on ? 'Bỏ yêu thích' : 'Thêm yêu thích', language);
      fav.replaceChildren(glyph, name);
      fav.removeAttribute('aria-label');
      fav.setAttribute('aria-pressed', String(on));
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
      ${exams.historyMarkup()}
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
    exams.bindHistory(container);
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
      const outcome = commitLearnerImport(storage, {
        writePhrases: Boolean(imported.phrases), phraseProgress, studyConfig, flagged, seenBadges,
        progress, prefs, favorites, history, streak,
      });
      if (!importSucceeded(outcome)) {
        // Bring memory back to whatever storage really holds, and report the
        // failure honestly: the "reloading restores the old data" reassurance
        // is only true when the rollback completed ('rollback-failed' means
        // the store may be half written).
        // The first toast is the one the persist step has always shown; the second
        // explains the outcome. Both are kept as before the extraction.
        if (!outcome.persisted) toast('Không thể lưu dữ liệu trên thiết bị này.', 'error');
        reloadLearnerStores();
        toast(outcome.committed === 'rollback-failed'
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
  