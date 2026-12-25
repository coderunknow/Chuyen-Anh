import { sessionModeLabel, stateLabel } from '../core/constants.js';
import { COMPONENT_PREF_KEYS, STORAGE_KEYS, applyPreference, escapeHtml, memorySafeStorage, readJson } from '../core/state-and-storage.js';
import { cefrSelectionSignature, countSensesByCefr, countVocabularyByCefr, filterVocabularySensesByCefr, selectedCefrLevels } from '../domain/cefr.js';
import { buildPhraseQuestion, gradePhraseAnswer, isSyncedStorageKey, loadPhrases, needsPhraseFirstLook, recordPhraseAttempt, savePhraseProgress, selectPhraseSession } from '../domain/phrases.js';
import { createPoolStatsCache } from '../domain/pool-stats.js';
import { shouldPrewarmSearchIndex } from '../domain/search.js';
import { STUDY_SCOPES } from '../domain/study-config.js';
import { dailyGoalProgress, dueForecast } from '../domain/study-goal.js';
import { SIGNAL_KINDS, dismissSignal, evidenceFingerprint, evaluateStudySignals, loadSignalDismissals, saveSignalDismissals, signalKey, visibleSignals } from '../domain/study-signals.js';
import { createRedrawCaches } from './redraw-caches.js';
import { activityHeatmap, activitySummary, ACTIVITY_WEEKS_DEFAULT, buildDayIndex } from '../domain/study-activity.js';
import { meaningConcealed } from '../domain/study-plan.js';
import { createExamController } from '../exam/exam-view.js';
import { acceptsShortcutKey, formatCount, translateUiText } from '../i18n/english-ui.js';
import { sendTelemetryReport } from '../services/telemetry.js';
import { loadVocabulary, saveFavorites, savePrefs } from '../storage/learner-data.js';
import { INTERFACE_MODES, MEANING_MODES, sanitizeStudyConfig, saveFlagged, savePresentation, saveStudyConfig } from '../storage/study-settings.js';
import { dateKey, formatDate } from '../ui/format.js';
import { buildInitialAppState } from './initial-state.js';
import { createLearnerStores } from './learner-stores.js';
import { createPresentationController } from './presentation-controller.js';
import { createSessionFlow } from './session-flow.js';
import { createTelemetryController } from './telemetry-controller.js';
import { createStudyConfigView } from './study-config-view.js';
import { createLearnView } from './learn-view.js';
import { createSpeechController } from '../ui/speech.js';
import { SPEECH_ACCENTS } from '../domain/pronunciation.js';
import { createDashboardView } from './dashboard-view.js';
import { createSearchView } from './search-view.js';
import { createWordDetailView } from './word-detail-view.js';
import { createListeningView } from './listening-view.js';
import { createInsightsView } from './insights-view.js';
import { createPhraseView } from './phrase-view.js';
import { createSettingsView } from './settings-view.js';
import { createFileActionsController } from './file-actions.js';
import { renderShellView } from './shell-view.js';

export async function createApp(root) {
  let loaded;
  try {
    loaded = await loadVocabulary();
  } catch (error) {
    root.innerHTML = `<main class="layout" style="display:block"><div class="error"><strong>Không thể đọc dữ liệu từ vựng</strong><span>${escapeHtml(error.message)}</span><br><button class="btn primary" id="retry" style="margin-top:14px">Tải lại trang</button><p style="margin:12px 0 0;font-size:.75rem">Dữ liệu nằm trong chính file HTML. Hãy tải lại trang; nếu lỗi vẫn còn, cần khôi phục bản HTML hợp lệ.</p></div></main>`;
    root.querySelector('#retry')?.addEventListener('click', () => location.reload());
    return;
  }

  let phraseBank = { data: [], version: '' };
  let phraseBankError = '';
  try {
    phraseBank = await loadPhrases();
  } catch (error) {
    phraseBankError = error.message;
  }
  const storage = memorySafeStorage();
  // id -> row, built once: the deck is fixed after boot. The signal panel names a
  // headword, and a word that is no longer in the deck must not be named at all
  // (domain/study-signals.js drops the signal instead).
  const deckIndex = new Map();
  // Device-only display state (see docs/v1.1.0/STORAGE_INTEGRITY_ROLLBACK.md): it is
  // deliberately not part of the v1 progress backup, so no schema changed and an
  // installed learner keeps their own dismissed rows per device.
  let signalDismissals = {};
  // Boot-time derived views and persisted stores: see app/initial-state.js.
  const initial = buildInitialAppState({ rows: loaded.data, phraseBank, phraseBankError, storage });
  const { familyHeadOf, vocabulary, archivedIds, deck, deckIds, validIds, phrases } = initial;
  for (const row of loaded.data) deckIndex.set(row.id, row);
  signalDismissals = loadSignalDismissals(storage);
  // Mutable bindings: the handlers below reassign these after boot.
  let { language, progress, prefs, favorites, history, streak, studyConfig, cefrSelection, flagged, theme, seenBadges, presentation, telemetryConsent, telemetryLog, phraseProgress } = initial;
  // Every learning consumer draws from this view. The CEFR filter only narrows
  // which rows a session may pick; it never edits a row, a progress record or a
  // schedule, so switching levels back restores exactly the previous pool.
  // v1.0.0: the view is sense-level — each in-scope entry carries only its
  // in-scope senses, so prompts, options, distractors, answers and badges all
  // use the sense-specific CEFR context and an excluded level cannot leak.
  //
  // PERF: one redraw asks for this view 8–15 times (the study panel, the sprint
  // banner, the priority summary, the planner, exercise availability per type, the
  // shell's deck size, the search header). Building it is O(rows) and allocates a
  // view per in-scope row, so without the memo a single interface switch paid the
  // whole rebuild up to fifteen times. `docs/phase-a/PHASE_A_REPORT.md` §33.2
  // records this memo as shipped; it was not in this tree — the profile of the
  // committed build put the rebuild at ~14% of the JS time of repeated navigation.
  //
  // The key is the selection's *membership* signature recomputed from the live
  // binding on every call, not the object identity: the import and reset paths
  // assign a fresh object with the same membership (which must not rebuild), and a
  // caller that mutated `levels` in place must not be able to read a stale deck out
  // of the cache. `deck` is a `const` binding, so no invalidation on the rows is
  // possible; the returned array is shared, so consumers must treat it as
  // read-only (every consumer in src/ copies before sorting — see
  // tests/cefr-deck-memo.test.mjs, which pins that the memo is not defeated and
  // that the array identity is stable while the selection is unchanged).
  let cefrDeckKey = null;
  let cefrDeckView = null;
  const cefrDeck = () => {
    const nextKey = cefrSelectionSignature(cefrSelection);
    if (cefrDeckView !== null && cefrDeckKey === nextKey) return cefrDeckView;
    cefrDeckView = filterVocabularySensesByCefr(deck, cefrSelection);
    cefrDeckKey = nextKey;
    return cefrDeckView;
  };
  // The level and sense chips count the whole bank, not the narrowed pool, so both are
  // pure functions of the immutable `deck`. They used to re-walk ~6,800 rows (and build a
  // Set of levels per row) on every redraw that shows the study panel. Frozen because the
  // memo hands the same record to every caller.
  let deckCounts = null;
  const cefrCounts = () => {
    if (deckCounts === null) {
      deckCounts = Object.freeze({
        levels: Object.freeze(countVocabularyByCefr(deck)),
        senses: Object.freeze(countSensesByCefr(deck))
      });
    }
    return deckCounts;
  };
  const cefrLevelCounts = () => cefrCounts().levels;
  const cefrSenseCounts = () => cefrCounts().senses;

  // Telemetry: consent, the bounded local log and the diagnostics report (telemetry-controller.js).
  const telemetryState = {
    get telemetryConsent() { return telemetryConsent; },
    set telemetryConsent(value) { telemetryConsent = value; },
    get telemetryLog() { return telemetryLog; },
    set telemetryLog(value) { telemetryLog = value; },
    get language() { return language; },
    set language(value) { language = value; },
    get theme() { return theme; },
    set theme(value) { theme = value; },
    get presentation() { return presentation; },
    set presentation(value) { presentation = value; }
  };
  const { recordTelemetry, setTelemetryConsent, clearDiagnostics, telemetryReport, telemetryEnvironment } =
    createTelemetryController({ state: telemetryState, storage });
  // Phrase practice state: its own key, its own counters. It never reads or
  // writes the word progress above.
  let phraseSession = null;
  let phraseFilters = { type: 'all', level: 'all' };

  // The learner-store controller (learner-stores.js) owns reload, persist and the
  // streak. The live values stay in the bindings above and are reached through
  // these accessors, so the reads in this function are unchanged.
  // Live state shared by the learner-store and presentation controllers. The values
  // stay in the bindings above; these accessors are the only route the controllers have.
  const liveState = {
      get progress() { return progress; },
      set progress(value) { progress = value; },
      get prefs() { return prefs; },
      set prefs(value) { prefs = value; },
      get favorites() { return favorites; },
      set favorites(value) { favorites = value; },
      get history() { return history; },
      set history(value) { history = value; },
      get streak() { return streak; },
      set streak(value) { streak = value; },
      get studyConfig() { return studyConfig; },
      set studyConfig(value) { studyConfig = value; },
      get cefrSelection() { return cefrSelection; },
      set cefrSelection(value) { cefrSelection = value; },
      get flagged() { return flagged; },
      set flagged(value) { flagged = value; },
      get theme() { return theme; },
      set theme(value) { theme = value; },
      get seenBadges() { return seenBadges; },
      set seenBadges(value) { seenBadges = value; },
      get presentation() { return presentation; },
      set presentation(value) { presentation = value; },
      get phraseProgress() { return phraseProgress; },
      set phraseProgress(value) { phraseProgress = value; },
      get language() { return language; },
      set language(value) { language = value; }
  };

  const learnerStores = createLearnerStores({
    storage,
    derived: { familyHeadOf, vocabulary, validIds },
    state: liveState,
    reloadExams: () => exams.reloadResults(),
    notifyFailure: message => toast(message, 'error'),
  });

  // File actions (progress backup, device settings, reset) live in file-actions.js.
  // They read and write the same live values through liveState.
  const fileActions = createFileActionsController({
    storage,
    state: liveState,
    derived: { validIds, vocabulary, phrases },
    actions: {
      toast, renderShell, recordTelemetry, reloadLearnerStores,
      enforceStudyPool: options => enforceStudyPool(options),
      applyTheme, applyInterface,
      clearActiveSession: () => clearActiveSession(),
      resetPhraseSession: () => { phraseSession = null; },
      persist,
      noteProgressChange
    }
  });

  // Cross-tab safety (RT-01): the snapshots were taken at boot, and persist() writes
  // whole maps. Reloading on the `storage` event keeps the next write from carrying
  // this tab's stale data. The logic lives in learner-stores.js.
  // Bumped by every in-place mutation or rebinding of `progress` (a graded
  // answer, a match resolution, an import, a reset, a cross-tab reload). It is
  // the invalidation key for the `poolStats` memo: without it, a memoised
  // stats object would outlive the progress record it summarised.
  let progressGeneration = 0;
  function noteProgressChange() { progressGeneration += 1; }
  // Per-redraw caches (see redraw-caches.js): the shared day index and the dashboard signal list.
  const redrawCaches = createRedrawCaches();

  function reloadLearnerStores() {
    learnerStores.reload();
    noteProgressChange();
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

  // Session-scoped state: the bindings below are the single copy of the live session. The card flow
  // (session-flow.js) and its countdown/board (session-controller.js) reach them through sessionState.
  let skippedIds = new Set();
  let sessionXpStart = 0;
  let sessionBadges = [];
  let view = 'learn';
  // Which vocabulary id the word-detail screen is showing. It is controller state, not view
  // state: the screen is a route (`word-detail`) over the same record the list already has.
  let wordDetailId = null;
  // Shared by the list (a row) and any future caller: open the record behind a headword. It
  // stays inside the Tra cứu area, so the shell is not rebuilt and its nav highlight, which
  // already maps this route to `search`, keeps pointing at the entry the learner came from.
  const openWord = id => { speech.cancel(); wordDetailId = id; view = 'word-detail'; renderView(); };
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
  // The card flow: starting, grading, skipping and finishing sessions (session-flow.js). It owns the
  // countdown and the matching board through sessionCtl, and only reads these bindings through sessionState.
  const sessionState = {
    get session() { return session; },
    set session(value) { session = value; },
    get question() { return question; },
    set question(value) { question = value; },
    get questionStarted() { return questionStarted; },
    set questionStarted(value) { questionStarted = value; },
    get answered() { return answered; },
    set answered(value) { answered = value; },
    get revealed() { return revealed; },
    set revealed(value) { revealed = value; },
    get answerResult() { return answerResult; },
    set answerResult(value) { answerResult = value; },
    get sessionStats() { return sessionStats; },
    set sessionStats(value) { sessionStats = value; },
    get sessionSummary() { return sessionSummary; },
    set sessionSummary(value) { sessionSummary = value; },
    get firstLook() { return firstLook; },
    set firstLook(value) { firstLook = value; },
    get lastAnswer() { return lastAnswer; },
    set lastAnswer(value) { lastAnswer = value; },
    get skippedIds() { return skippedIds; },
    set skippedIds(value) { skippedIds = value; },
    get sessionXpStart() { return sessionXpStart; },
    set sessionXpStart(value) { sessionXpStart = value; },
    get sessionBadges() { return sessionBadges; },
    set sessionBadges(value) { sessionBadges = value; },
    get view() { return view; },
    set view(value) { view = value; },
    get progress() { return progress; },
    set progress(value) { progress = value; },
    get history() { return history; },
    set history(value) { history = value; },
    get streak() { return streak; },
    set streak(value) { streak = value; },
    get prefs() { return prefs; },
    set prefs(value) { prefs = value; },
    get favorites() { return favorites; },
    set favorites(value) { favorites = value; },
    get presentation() { return presentation; },
    set presentation(value) { presentation = value; },
    get studyConfig() { return studyConfig; },
    set studyConfig(value) { studyConfig = value; },
    get seenBadges() { return seenBadges; },
    set seenBadges(value) { seenBadges = value; },
    get language() { return language; },
    set language(value) { language = value; },
    get flagged() { return flagged; },
    set flagged(value) { flagged = value; }
  };
  // The speech controller is created further down (it needs `prefs` and `language`, which
  // exist by then), but the session transitions that have to stop it are created here. One
  // mutable holder keeps that ordering honest instead of duplicating a cancel at four view
  // call sites — which is exactly how keyboard Enter and sprint auto-advance ended up not
  // cancelling at all. Assigned the moment `speech` exists; a no-op until then, because
  // nothing can be speaking before the first render.
  let cancelSpeechNow = () => {};
  const sessionFlow = createSessionFlow({
    state: sessionState,
    derived: { root, deck, storage },
    actions: {
      toast, renderShell,
      cancelSpeech: () => cancelSpeechNow(),
      renderFlashcard: container => renderFlashcard(container),
      updateStreak: () => updateStreak(),
      persist: target => persist(target),
      recordTelemetry: (...args) => recordTelemetry(...args),
      stats: () => stats(),
      cefrDeck: () => cefrDeck(),
      cefrEmptyMessage: () => cefrEmptyMessage(),
      studyPoolIds: () => studyPoolIds(),
      noteProgressChange
    }
  });
  const {
    sessionCtl, enforceStudyPool, updateTimerDom, startPrioritySession, startSession,
    startFirstLookQuiz, currentConsolidationGap, pendingTurnWords, handleAnswer,
    advanceCard, skipCard, returnToSkipped, refreshCardToggles, repeatCurrent, clearActiveSession,
    startReviewSession
  } = sessionFlow;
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

  function renderLearn(container) { learnView.renderLearn(container); }
  function renderFlashcard(container) { learnView.renderFlashcard(container); }

  // Language, localization and theme (presentation-controller.js). The start-up
  // sequence (document metadata, the MutationObserver, the first pass, the system
  // colour-scheme listener) runs once here, as it did before the extraction.
  const presentationCtl = createPresentationController({
    root,
    storage,
    state: liveState,
    notify: (message, type) => toast(message, type),
    redraw: () => renderShell(),
    redrawSurface: () => redrawPreservingInput(),
  });
  presentationCtl.start();

  const studyConfigView = createStudyConfigView({
    storage,
    state: liveState,
    data: { cefrDeck, cefrLevelCounts, cefrSenseCounts, deck, phrases },
    actions: { toast, setStudyScope: scope => setStudyScope(scope) },
  });

  // The Learn and session views (learn-view.js) render; the transitions and the grading stay here.
  // `state` is the live binding set they read and write; `data` holds the derived values; `actions`
  // holds the transitions. Nothing is copied, so a render always sees the current session.
  // The pronunciation controller is created once per app, not once per render: it owns the
  // engine's voice list and the `voiceschanged` subscription, and a new controller per
  // redraw would re-register the listener on every keystroke.
  const speech = createSpeechController({
    env: typeof globalThis === 'undefined' ? {} : globalThis,
    getPrefs: () => prefs,
    language: () => language,
    toast: (message, type) => toast(message, type)
  });
  // From here on, a card transition stops whatever the previous card was saying.
  cancelSpeechNow = () => speech.cancel();
  // Settings draws its pronunciation advice once, but the engine fills `getVoices()`
  // asynchronously: without this the page keeps saying "the voice list is still loading" on a
  // machine that is already ready until the learner happens to redraw it (CodeRabbit, PR #120).
  // A plain `renderShell()` would also be wrong — it would drop a keyboard learner's focus out
  // of Settings — so the redraw keeps focus the way every other in-place redraw here does.
  speech.onVoiceListChange(() => {
    if (view === 'settings' && prefs.speech === true) rerenderKeepingFocus('#accent-setting');
  });

  const learnView = createLearnView({
    state: {
      get session() { return session; }, set session(value) { session = value; },
      get sessionStats() { return sessionStats; }, set sessionStats(value) { sessionStats = value; },
      get question() { return question; }, set question(value) { question = value; },
      get answered() { return answered; }, set answered(value) { answered = value; },
      get answerResult() { return answerResult; }, set answerResult(value) { answerResult = value; },
      get revealed() { return revealed; }, set revealed(value) { revealed = value; },
      get firstLook() { return firstLook; }, set firstLook(value) { firstLook = value; },
      get lastAnswer() { return lastAnswer; }, set lastAnswer(value) { lastAnswer = value; },
      get sessionSummary() { return sessionSummary; }, set sessionSummary(value) { sessionSummary = value; },
      get skippedIds() { return skippedIds; }, set skippedIds(value) { skippedIds = value; },
      get view() { return view; }, set view(value) { view = value; },
      get favorites() { return favorites; }, set favorites(value) { favorites = value; },
      get flagged() { return flagged; }, set flagged(value) { flagged = value; },
      get progress() { return progress; }, set progress(value) { progress = value; },
      get history() { return history; }, set history(value) { history = value; },
      get streak() { return streak; }, set streak(value) { streak = value; },
      get prefs() { return prefs; }, set prefs(value) { prefs = value; },
      get language() { return language; }, set language(value) { language = value; },
      get cefrSelection() { return cefrSelection; }, set cefrSelection(value) { cefrSelection = value; }
    },
    data: {
      deck,
      vocabulary,
      cefrDeck,
      studyPoolIds,
      poolStats,
      studyStats,
      meaningsHidden,
      pendingTurnWords,
      consolidationGap: item => currentConsolidationGap(item),
      sessionControl: sessionCtl,
      studyPanel: studyConfigView
    },
    actions: {
      // Pronunciation: the view decides whether to draw the button (it reads `live.speech`),
      // this decides whether anything can come out of the machine.
      speak: payload => speech.speak(payload),
      bindSpeech: (container, resolve) => speech.bind(container, resolve),
      // Speech belongs to the card that is on screen, and every transition that replaces the
      // card now stops it from inside `session-flow.js` (the `cardChanged()` hook). The four
      // wrappers that used to live here covered only the button paths — keyboard Enter/Space,
      // sprint auto-advance and `returnToSkipped` slipped through — so they are gone rather
      // than kept as a second, partial copy of the same rule.
      advanceCard, clearActiveSession, skipCard,
      handleAnswer, renderShell, returnToSkipped, setMeanings,
      startFirstLookQuiz, startPrioritySession, startSession, startReviewSession, toggleFavorite, toggleFlagged, updateTimerDom
    }
  });

  // The dashboard (dashboard-view.js) renders from the same live bindings. Stored values are read through
  // `state`, the study-pool and deck figures through `data`, and the one transition through `actions`.
  const dashboardView = createDashboardView({
    state: {
      get progress() { return progress; },
      get history() { return history; },
      get streak() { return streak; },
      get seenBadges() { return seenBadges; },
      get studyConfig() { return studyConfig; },
      get prefs() { return prefs; },
      get language() { return language; }
    },
    data: {
      deck,
      studyStats,
      lifetimeStats: stats,
      studyPoolIds,
      // The daily-goal ring and the review forecast are derived from the live
      // progress and the live CEFR pool; both are functions of the clock, so
      // the clock is read on each redraw. The day index behind it is reused while the progress
      // generation is unchanged (redraw-caches.js), so only the window and the count are recomputed.
      dailyGoalProgress: () => dailyGoalProgress(progress, studyConfig.dailyGoal, dateKey(), redrawCaches.dayIndex(progress, progressGeneration)),
      dueForecast: () => dueForecast(progress, studyPoolIds()),
      // The study-activity heatmap and its consistency summary. Both are
      // functions of the clock. The clock is read on each redraw; the day index
      // behind both is reused while progress is unchanged (redraw-caches.js). The summary is derived from the heatmap's own cell
      // counts (flattened newest-first) so the two never disagree about the
      // window or the day boundary.
      studyActivity: () => {
        const heatmap = activityHeatmap(progress, Date.now(), ACTIVITY_WEEKS_DEFAULT, redrawCaches.dayIndex(progress, progressGeneration));
        const cells = heatmap.weeks.flat().reverse(); // newest-first for the summary
        return { heatmap, summary: activitySummary(cells) };
      },
      // The E3 signals, already narrowed to the pool the learner studies and with
      // the rows this device dismissed (per fingerprint) removed. Reused on a redraw while
      // its inputs are unchanged and the clock is inside the window the walk reported
      // (createSignalsCache in domain/study-signals.js), so an unchanged redraw skips the walk.
      studySignals: () => redrawCaches.signals({
        progress, generation: progressGeneration, poolIds: studyPoolIds(), rowsById: deckIndex,
        language, dismissals: signalDismissals, now: Date.now()
      })
    },
    format: { escapeHtml, formatCount, formatDate, stateLabel, sessionModeLabel, passiveGlossSegment },
    actions: {
      startSession,
      // Flow 6: the two shortcuts on the recommended-session card. They leave the dashboard
      // for another nav entry, so the shell is rebuilt and its highlight follows.
      goto: nextView => { speech.cancel(); sessionSummary = null; view = nextView; renderShell(); },
      renderShell,
      // The panel is positional, so the view names the row that promotes into the dismissed
      // row's place; `composition-root-inputs`-style guards are what caught this action
      // being handed to Settings but not to the dashboard.
      rerenderKeepingFocus,
      // Dismissal is stored eagerly: the panel re-renders from `signalDismissals`,
      // and a dismissal that only lived until the next reload would be a button
      // that does nothing but scroll the row away.
      dismissSignal(key, shownFingerprint) {
        if (!Object.hasOwn(signalDismissals, key) && !key) return false;
        // A key the app never issued (a stale button after a data change, or a
        // hand-edited store) must not be written: it would grow the store with
        // entries no signal can ever match.
        const kind = String(key || '').split(':')[0];
        if (!SIGNAL_KINDS.includes(kind) || !String(key || '').slice(kind.length + 1)) return false;
        const known = evaluateStudySignals({ progress, poolIds: studyPoolIds(), rowsById: deckIndex, language });
        const match = known.find(signal => signalKey(signal.id, signal.kind) === key);
        if (!match) return false;
        // Hide binds to the evidence the learner was LOOKING at. If the numbers moved
        // between the render and the click (an overdue row crossing a day boundary while
        // the dashboard stayed open), storing the new fingerprint would silence a claim
        // nobody has seen — and the panel's own sentence promises the opposite. Nothing is
        // stored; the caller redraws and the row comes back with its current numbers.
        if (typeof shownFingerprint === 'string' && shownFingerprint
          && shownFingerprint !== evidenceFingerprint(match)) return false;
        const next = dismissSignal(signalDismissals, match);
        if (!saveSignalDismissals(next, storage)) {
          // Eager storage, but not eager belief: a refused write must not hide the row until
          // reload, because the button would then look like it worked and the row would
          // reappear later with no explanation.
          toast('Không thể lưu tùy chọn ẩn tín hiệu.', 'error');
          return false;
        }
        signalDismissals = next;
        return true;
      }
    }
  });

  // Tra cứu (search-view.js) reads the live bindings through `live`, the stable collections through `data`,
  // and the three transitions through `actions`.
  const searchView = createSearchView({
    live: {
      get progress() { return progress; },
      get favorites() { return favorites; },
      get prefs() { return prefs; },
      get language() { return language; },
      get presentation() { return presentation; },
      get cefrSelection() { return cefrSelection; }
    },
    data: { vocabulary, archivedIds, deck, cefrDeck },
    actions: {
      speak: payload => speech.speak(payload),
      bindSpeech: (container, resolve) => speech.bind(container, resolve), recordTelemetry, toggleFavorite, savePrefs: value => savePrefs(value, storage), openWord }
  });

  // Flow 7: the word-detail screen. It reads the same vocabulary the list does and writes only
  // the favourite, through the same validating action, so the two screens cannot disagree.
  const wordDetailView = createWordDetailView({
    live: {
      get progress() { return progress; },
      get favorites() { return favorites; },
      get prefs() { return prefs; },
      get language() { return language; },
      get presentation() { return presentation; }
    },
    data: { vocabulary, archivedIds },
    actions: {
      bindSpeech: (container, resolve) => speech.bind(container, resolve),
      recordTelemetry, toggleFavorite,
      // Both transitions move inside the Tra cứu area, so the shell (and its nav highlight,
      // which already reads `search` for this route) is left alone: rebuilding it would reset
      // the sidebar for a change of screen inside one nav entry. Coming back rebuilds the list
      // from scratch, so the query is the one thing that does not survive the round trip.
      backToSearch: () => { speech.cancel(); view = 'search'; renderView(); }
    }
  });

  // Flow 8: the listening screen. It reads the phrase bank and asks the speech engine to read
  // one phrase at a chosen speed; it writes nothing. Whether the machine can speak at all is
  // answered here rather than assumed, so the screen can say so instead of offering a play
  // button that does nothing.
  const listeningView = createListeningView({
    live: {
      get prefs() { return prefs; },
      get language() { return language; }
    },
    data: { phrases },
    actions: {
      speak: payload => speech.speak(payload),
      speechReadiness: () => speech.readiness(),
      recordTelemetry,
      // Same rule as word detail: inside the Cụm từ nav entry, so the shell is left alone.
      backToPhrases: () => { speech.cancel(); view = 'phrases'; renderView(); }
    }
  });

  // Flows 9 and 10: the statistics and progress screens. They are reached from the dashboard
  // and write nothing, so they take the same read-only inputs the dashboard already computes
  // and two transitions back to it.
  const insightsView = createInsightsView({
    state: {
      get progress() { return progress; },
      get history() { return history; },
      get streak() { return streak; },
      get language() { return language; }
    },
    data: {
      deck,
      studyStats,
      lifetimeStats: stats,
      studyPoolIds,
      studyActivity: () => {
        const heatmap = activityHeatmap(progress, Date.now(), ACTIVITY_WEEKS_DEFAULT, redrawCaches.dayIndex(progress, progressGeneration));
        const cells = heatmap.weeks.flat().reverse();
        return { heatmap, summary: activitySummary(cells) };
      }
    },
    format: { escapeHtml, formatCount, formatDate, stateLabel, sessionModeLabel, passiveGlossSegment },
    actions: {
      recordTelemetry,
      backToDashboard: () => { speech.cancel(); view = 'dashboard'; renderShell(); }
    }
  });

  // Phrase bank views. The session transitions stay here; the view only reads
  // state through `live` and asks for changes through `actions`.
  const phraseView = createPhraseView({
    live: {
      get progress() { return phraseProgress; },
      get filters() { return phraseFilters; },
      get session() { return phraseSession; },
      get presentation() { return presentation; },
      get language() { return language; },
      get cefrSelection() { return cefrSelection; }
    },
    data: { phrases, bankError: phraseBankError },
    format: { passiveGloss, phraseCefrEmptyMessage },
    actions: {
      exitPractice() { phraseSession = null; view = 'phrases'; renderShell(); },
      // Flow 8: listening lives inside the Cụm từ entry, so only the view changes — the shell
      // (and its nav highlight, mapped to `phrases` for this route) is not rebuilt.
      openListening() { speech.cancel(); view = 'listening'; renderView(); },
      startPractice: () => startPhrasePractice(),
      answer: value => answerPhrase(value),
      answerOption(id) { phraseSession.givenIds = new Set([id]); answerPhrase(id); },
      introduce(id) { phraseSession.taught.add(id); renderShell(); },
      markTaught(id) { phraseSession.taught.add(id); },
      next: () => nextPhrase(),
      currentPhrase: () => currentPhrase(),
      setFilters(value) { phraseFilters = value; }
    }
  });

  // Settings page (settings-view.js). Reads state through live getters; every write,
  // storage call and session start stays here as an action.
  const settingsView = createSettingsView({
    live: {
      get flagged() { return flagged; },
      get theme() { return theme; },
      get language() { return language; },
      get prefs() { return prefs; },
      get presentation() { return presentation; },
      get telemetryConsent() { return telemetryConsent; },
      get telemetryLog() { return telemetryLog; }
    },
    data: {
      deck, archivedIds, familyHeadOf, phrases, root, vocabulary,
      get loaded() { return loaded; }
    },
    format: {
      meaningSwitchMarkup,
      passiveGlossSegment,
      studyConfigMarkup,
      prioritySummaryMarkup,
      examHistoryMarkup: () => exams.historyMarkup()
    },
    actions: {
      renderShell,
      rerenderKeepingFocus,
      toast,
      setLanguage: value => presentationCtl.setLanguage(value),
      setTheme: value => presentationCtl.setThemeChoice(value),
      setKeyboardShortcuts(checked) {
        return applyPreference({ prefs, key: 'keyboardShortcuts', value: !!checked, persist, readStored });
      },
      // E1 component switches. One setter per switch, validated the same way the
      // channel setter is: a non-boolean is refused so a hostile DOM write cannot
      // store a truthy string that `loadPrefs` would then read as `true` forever.
      // The accent is not a switch: it is a choice from a fixed list, validated the same way
      // the release channel is, so a stored value the app does not know can never reach the
      // speech engine as a language tag.
      setSpeechAccent(value) {
        if (!SPEECH_ACCENTS.includes(value)) return false;
        return applyPreference({ prefs, key: 'speechAccent', value, persist, readStored });
      },
      speechReadiness: () => speech.readiness(),
      setPreference(key, value) {
        if (typeof value !== 'boolean') return false;
        if (!COMPONENT_PREF_KEYS.includes(key)) return false;
        return applyPreference({ prefs, key, value, persist, readStored });
      },
      setSessionSize(size) {
        prefs.sessionSize = size;
        studyConfig = sanitizeStudyConfig({ ...studyConfig, size });
        if (!saveStudyConfig(studyConfig, storage)) toast('Không thể lưu cấu hình phiên học.', 'error');
        persist();
      },
      // The release channel (stable | preview). A rejected value leaves the stored
      // channel untouched so a corrupt or future value can never flip the channel.
      setVersionChannel(value) {
        if (value !== 'stable' && value !== 'preview') return false;
        return applyPreference({ prefs, key: 'channel', value, persist, readStored });
      },
      unflag(id) {
        flagged.delete(id);
        if (!saveFlagged(flagged, storage)) toast('Không thể lưu danh sách từ khó.', 'error');
      },
      bindStudyConfig,
      bindExamHistory: container => exams.bindHistory(container),
      startPrioritySession,
      exportDownload: fileActions.exportDownload,
      importFile: fileActions.importFile,
      exportDeviceSettingsFile: fileActions.exportDeviceSettingsFile,
      importDeviceSettingsFile: fileActions.importDeviceSettingsFile,
      resetProgress: fileActions.resetProgress,
      setTelemetryConsent,
      clearDiagnostics,
      telemetryReport,
      telemetryEnvironment,
      sendTelemetryReport: request => sendTelemetryReport(request),
      recordTelemetry
    }
  });


  // Everything that belongs to a running session: the queue, the current question,
  // the first-look state, the answer/reveal state and the session statistics.
  // `session` owns the practice queue and each card's `practice`/`taught` marks.
  /* ---------------------------------------------------------------------
   * Meaning visibility: a presentation preference, never a scoring rule.
   * ------------------------------------------------------------------- */

  function meaningsHidden() {
    return presentationCtl.meaningsHidden();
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

  function setMeanings(next, options) {
    return presentationCtl.setMeanings(next, options);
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

  // Returns whether every store was written (see learner-stores.js).
  function persist(target = storage) {
    return learnerStores.persist(target);
  }

  // Reads the preferences exactly as the store holds them, for the one case where a write did not land:
  // the UI has to show the value the learner will still have after a reload, not the one this tab asked for.
  // Returns null when there is no readable store, which `applyPreference` treats as "keep the previous value".
  function readStored() {
    if (!storage) return null;
    try { return readJson(storage, STORAGE_KEYS.prefs, null); } catch { return null; }
  }

  function updateStreak() {
    learnerStores.updateStreak();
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



  function applyTheme() {
    presentationCtl.applyTheme();
  }

  // A single O(n) walk over the stored progress records tallies the whole
  // stats shape for the pool: totals, state buckets, error counts and
  // due-ness together, with `now` captured once so every record is judged at
  // the same instant. Nothing is allocated per record — the previous version
  // copied every matching record into a `visible` object and walked it again
  // inside calculateStats, so a redraw paid that cost once per caller.
  //
  // The walk and its memo live in domain/pool-stats.js, so they can be tested
  // as behaviour instead of as source text. Three things changed with the move:
  //   * the walk follows the pool (about 3,020 ids) instead of every stored
  //     record (8,112), and allocates nothing: `Object.entries(progress)` built
  //     one two-element array per stored record on every redraw;
  //   * the memo keeps one entry per pool, so the deck-wide figures and the
  //     study-pool figures no longer evict each other inside one redraw;
  //   * the memo expires with the minute, because due-ness is a function of the
  //     clock: a card that becomes due while the tab stays open was reported as
  //     "not due" until the learner answered something else.
  // The returned object is shared and read-only by contract: consumers read it,
  // never mutate it.
  const poolStatsCache = createPoolStatsCache();
  function poolStats(poolIds) {
    return poolStatsCache(poolIds, progress, progressGeneration);
  }
  function stats() { return poolStats(deckIds); }

  // The active study pool is the single authoritative population for every
  // number a study surface promises (due, weak, new, mastery, session size).
  // Lifetime figures — XP, streak, first-pass accuracy, badges, history — stay
  // on `stats()`, because a level filter must never rewrite what already
  // happened. Before rc10 the cards, the header and the dashboard all read
  // `stats()`, so a C1-only learner was told "Từ mới 3,841 từ" while the
  // session could only ever draw 1,833.
  // `cefrDeck()` is memoised above, so the id set only changes when the pool itself does.
  // The two bindings below are that cache: `studyPoolDeck` is the filtered array the set was
  // built from, and a different array identity is the only way the membership can have moved.
  let studyPoolDeck = null;
  let studyPoolCache = null;
  function studyPoolIds() {
    // Keyed on the identity of the filtered view: `cefrDeck()` returns the same array while the
    // selection membership is unchanged, so the id set is rebuilt exactly when the pool changes.
    // Read-only by contract — callers test membership (`.has`) and size, never mutate.
    const pool = cefrDeck();
    if (studyPoolDeck !== pool) {
      studyPoolDeck = pool;
      // Filled with a loop: `pool.map(entry => entry.id)` allocated an array of
      // every pool id (about 3,020 strings) before the Set ever saw it.
      const ids = new Set();
      for (const entry of pool) ids.add(entry.id);
      studyPoolCache = ids;
    }
    return studyPoolCache;
  }
  function studyStats() { return poolStats(studyPoolIds()); }
  function wordsOnlyStudy() { return studyConfig.scope === 'words'; }


  function renderShell() {
    applyTheme();
    applyInterface();
    // One pool walk for the whole redraw. `studyStats()` and the deck size used to be computed
    // through separate calls, each rebuilding the id set and walking every stored progress
    // record, so a single redraw paid the same scan twice for the same answer.
    const poolIds = studyPoolIds();
    const currentStats = poolStats(poolIds);
    renderShellView({
      root,
      view,
      prefs,
      streak,
      presentation,
      stats: currentStats,
      deckSize: poolIds.size,
      renderView,
      handlers: {
        onNavigate: id => { speech.cancel(); view = id; sessionSummary = null; renderShell(); },
        onHome: () => { speech.cancel(); view = 'learn'; sessionSummary = null; renderShell(); },
        onToggleTheme: () => { presentationCtl.toggleTheme(); renderShell(); },
        onExport: fileActions.exportDownload,
        onInterface: mode => setInterface(mode),
        onMeanings: mode => setMeanings(mode)
      }
    });
  }

  // An in-place redraw used to move focus to `#content`, which is right when the learner
  // changes VIEW and wrong when they flip a switch: the control they are holding vanished
  // from the tab order the moment they used it (CodeRabbit, PR #120). Redraw, then put
  // focus back on the control that survives, on the caller's fallback, or on `#content`
  // when neither exists (a dismissed last row). Views pass the fallback because a DOM shim
  // has no `activeElement`: the choice of target is the part worth testing.
  function rerenderKeepingFocus(selector) {
    const active = typeof document !== 'undefined' ? document.activeElement : null;
    // `#content` is where focus lands when nothing specific holds it (and it is this function's
    // own last resort), so counting it as "the control the learner is using" would make every
    // programmatic focus beat the selector the caller passed. A redraw asked to keep focus on a
    // named control must return it to that control, not to the page body it just fell back to.
    const focusedId = active && active.id && active.id !== 'content' && typeof CSS !== 'undefined' && CSS.escape
      ? `#${CSS.escape(active.id)}` : null;
    renderShell();
    const content = root.querySelector('#content');
    for (const candidate of [focusedId, selector]) {
      if (!candidate) continue;
      const node = root.querySelector(candidate);
      if (node && typeof node.focus === 'function') {
        node.focus({ preventScroll: true });
        return;
      }
    }
    if (content && typeof content.focus === 'function') content.focus({ preventScroll: true });
  }

  function meaningSwitchMarkup(prefix) {
    const hide = meaningsHidden();
    const option = (mode, label) => `<button type="button" class="seg ${(mode === MEANING_MODES.HIDE) === hide ? 'is-on' : ''}" id="${prefix}-${mode}" data-meanings="${mode}" aria-pressed="${(mode === MEANING_MODES.HIDE) === hide}">${label}</button>`;
    return `<div class="segmented segmented--setting" role="group" aria-label="Nghĩa tiếng Việt trước khi trả lời: hiện ngay hoặc chỉ sau khi trả lời">${option(MEANING_MODES.SHOW, 'Hiện ngay')}${option(MEANING_MODES.HIDE, 'Chỉ sau khi trả lời')}</div>`;
  }

  function renderView() {
    const content = root.querySelector('#content');
    if (!content) return;
    if (view === 'learn') renderLearn(content);
    else if (view === 'dashboard') renderDashboard(content);
    else if (view === 'search') renderSearch(content);
    else if (view === 'word-detail') wordDetailView.renderWordDetail(content, wordDetailId);
    else if (view === 'listening') listeningView.renderListening(content);
    else if (view === 'stats') insightsView.renderStats(content);
    else if (view === 'progress') insightsView.renderProgress(content);
    else if (view === 'phrases') renderPhrases(content);
    else if (view === 'phrase-practice') renderPhrasePractice(content);
    else if (view === 'exams') exams.renderList(content);
    else if (view === 'exam-detail') exams.renderDetail(content);
    else if (view === 'exam-mock') exams.renderMock(content);
    else renderSettings(content);
    content.focus({ preventScroll: true });
  }

  /* ---------------------------------------------------------------------
   * Priority session: configuration, live eligibility, and start.
   * ------------------------------------------------------------------- */

  // Study configuration and priority summary (study-config-view.js). The functions below keep
  // their names and call shapes so the rest of createApp, and the source guards, are unchanged.

  function cefrEmptyMessage() { return studyConfigView.cefrEmptyMessage(); }

  function studyConfigMarkup(options) { return studyConfigView.studyConfigMarkup(options); }

  function prioritySummaryMarkup() { return studyConfigView.prioritySummaryMarkup(); }





  function bindStudyConfig(container, options) { studyConfigView.bindStudyConfig(container, options); }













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



  /* ---------------------------------------------------------------------
   * Timed sessions: the countdown, the matching board and its resolution live in
   * session-controller.js. This part only paints the countdown figures.
   * ------------------------------------------------------------------- */

  /* ---------------------------------------------------------------------
   * Milestone feedback: confetti only for achievements, never per click.
   * ------------------------------------------------------------------- */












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



  function renderDashboard(container) { dashboardView.renderDashboard(container); }


  // Tra cứu rendering and its search index live in search-view.js. renderSearch stays here as the
  // router's entry point; the index is built on the first visit or by the idle prewarm below.
  function renderSearch(container) { searchView.renderSearch(container); }
  /* ---------------------------------------------------------------------
   * Phrase bank views
   * ------------------------------------------------------------------- */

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

  function renderPhrases(container) { phraseView.renderPhrases(container); }

  function renderPhrasePractice(container) { phraseView.renderPhrasePractice(container); }


  function renderSettings(container) { settingsView.renderSettings(container); }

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
  if (!searchView.isSearchIndexBuilt()) {
    const prewarm = () => { try { searchView.currentSearchIndex(); } catch { /* rebuilt on demand */ } };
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
  if (root) {
    // The sticky settings search sits under the sticky topbar. Its offset is the topbar's measured
    // height, so a wrapped topbar on a narrow screen still leaves the search reachable.
    const syncTopbarOffset = () => {
      const bar = document.querySelector('.topbar');
      if (bar) document.documentElement.style.setProperty('--topbar-offset', `${bar.offsetHeight}px`);
    };
    window.addEventListener('resize', syncTopbarOffset);
    window.addEventListener('chuyen-anh:boot-ready', syncTopbarOffset);
    // A boot that fails after the vocabulary has loaded leaves the shell unwritten:
    // the learner sees the loading splash for ever and the console is the only place
    // that says why. Both outcomes are announced so the static recovery panel in the
    // shell (src/shell/index.html) can show, or stand down, on its own terms. The
    // events carry no learner data: only the error message, which the recovery panel
    // truncates and displays.
    createApp(root)
      .then(() => window.dispatchEvent(new CustomEvent('chuyen-anh:boot-ready')))
      .catch(error => {
        console.error(error);
        window.dispatchEvent(new CustomEvent('chuyen-anh:boot-failed', {
          detail: error && (error.message || String(error))
        }));
      });
  }
}
