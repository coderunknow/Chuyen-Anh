// The file-actions controller: the progress backup (export and import), the
// device-settings file (export and import) and the progress reset. It is the only
// place that turns a learner's file into stored state, or clears stored state.
//
// Every validation and every storage write goes through the existing modules
// (learner-data, device-settings, learner-import, study-settings, phrases). This
// file only sequences them, reads the live values and reports the outcome.
//
// Explicit inputs:
//   storage   the storage handle every write uses (may be null)
//   state     accessors (get/set) for: progress, prefs, favorites, history, streak,
//             studyConfig, cefrSelection, flagged, theme, seenBadges, presentation,
//             phraseProgress, language. main.js reassigns these values; the accessors
//             always read the current one.
//   derived   { validIds, vocabulary, phrases }: fixed for the life of the app
//   actions   toast, renderShell, recordTelemetry, reloadLearnerStores,
//             enforceStudyPool, applyTheme, applyInterface, clearActiveSession,
//             resetPhraseSession, persist. Each is owned by main.js.
//   download  (filename, text, mimeType) => void. Defaults to a Blob download.
//   confirm   (message) => boolean. Defaults to window.confirm.
import { DEFAULT_PREFS, STORAGE_KEYS, XP_AWARD_STORAGE_KEY, createWriteStaging } from '../core/state-and-storage.js';
import { carryRecallAwards, ensureProgress } from '../domain/scheduler.js';
import { sanitizePhraseProgress, savePhraseProgress, PHRASE_STORAGE_KEY } from '../domain/phrases.js';
import { translateUiText } from '../i18n/english-ui.js';
import { commitLearnerImport, importSucceeded } from '../storage/learner-import.js';
import { STUDY_STORAGE_KEYS } from '../domain/study-config.js';
import { buildConfirmMessage, describeLocalProgress, importNeedsConfirmation, summarizeValidatedImport } from '../storage/backup-preview.js';
import { exportProgressBundle, validateImportPayload } from '../storage/learner-data.js';
import { DEVICE_SETTINGS_MAX_BYTES, PROGRESS_BACKUP_MAX_BYTES, applyDeviceSettings, exportDeviceSettings, validateDeviceSettingsPayload } from '../storage/device-settings.js';
import { saveFlagged, saveSeenBadges } from '../storage/study-settings.js';
import { todayKey } from '../ui/format.js';

// The browser download: a Blob behind an object URL, clicked through an anchor.
// The URL is revoked on the next tick, after the click has started the download.
export function defaultDownload(filename, text, mimeType) {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = filename; anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export function createFileActionsController({
  storage,
  state,
  derived,
  actions,
  download = defaultDownload,
  confirm = message => globalThis.confirm(message)
}) {
  const { validIds, vocabulary, phrases } = derived;
  const {
    toast, renderShell, recordTelemetry, reloadLearnerStores, enforceStudyPool,
    applyTheme, applyInterface, clearActiveSession, resetPhraseSession, persist,
    noteProgressChange
  } = actions;

  function exportDownload() {
    const bundle = exportProgressBundle({
      progress: state.progress, prefs: state.prefs, favorites: state.favorites, history: state.history, streak: state.streak,
      study: state.studyConfig, flagged: state.flagged, achievements: { seenBadges: state.seenBadges }, phrases: state.phraseProgress
    });
    download(`chuyen-anh-progress-${todayKey()}.json`, JSON.stringify(bundle, null, 2), 'application/json');
    // Only the shape of the backup is counted, never its contents.
    recordTelemetry('backup', 'export-ok', { progressRows: Object.keys(bundle.progress || {}).length });
    toast('Đã xuất bản sao JSON.', 'success');
  }

  // A device-settings file is small by construction, so it is written with the
  // same Blob download the progress backup uses.
  function exportDeviceSettingsFile() {
    const payload = exportDeviceSettings({
      cefrSelection: state.cefrSelection, theme: state.theme, language: state.language, presentation: state.presentation
    });
    download(`chuyen-anh-device-settings-${todayKey()}.json`, JSON.stringify(payload, null, 2), 'application/json;charset=utf-8');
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
      const settings = validateDeviceSettingsPayload(parsed, text => translateUiText(text, state.language));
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
      state.cefrSelection = settings.cefrSelection;
      state.theme = settings.theme;
      state.language = settings.language;
      state.presentation = settings.presentation;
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
        ? (state.language === 'en' ? 'The settings file is not valid JSON.' : 'Tệp cài đặt không phải JSON hợp lệ.')
        : error.message;
      toast(state.language === 'en' ? `Device settings import failed: ${message}` : `Nhập cài đặt thiết bị thất bại: ${message}`, 'error');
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
      // What is about to be overwritten, said out loud, BEFORE anything is overwritten. The commit below
      // replaces progress, prefs, favourites, history, streak, study settings, flags, badges and phrase
      // progress in one step, and a learner who picked the backup from the wrong device had no way to notice
      // until it was done. The summary is built from the already-validated payload, so the numbers on screen
      // are the numbers the commit applies — and this sits before clearActiveSession() and before any
      // assignment to `state`, so declining leaves the session exactly as it was, queue included.
      const summary = summarizeValidatedImport({ parsed, validated: imported });
      // What this device holds, counted across every store the commit below replaces — not only the flashcard
      // rows. The loop this replaces walked `state.progress` alone, so a learner whose only work was phrase
      // practice (or favourites, flags, history) saw no prompt and the sentence "nothing will be lost", and the
      // import went ahead and deleted that work. `describeLocalProgress` is the mirror of the file-side
      // summary for exactly that reason.
      const local = describeLocalProgress(state, imported);
      // The write baseline is taken HERE, before the native confirmation dialog. `confirm()` blocks this tab
      // and nothing else: another tab on the same profile keeps studying, and a baseline captured after the
      // learner answers would already contain that newer data — the conflict check would compare the import
      // against the value it was about to overwrite, report no conflict, and lose the other tab's work.
      const staging = createWriteStaging(storage);
      staging.preload([...Object.values(STORAGE_KEYS), XP_AWARD_STORAGE_KEY, PHRASE_STORAGE_KEY,
        STUDY_STORAGE_KEYS.study, STUDY_STORAGE_KEYS.flagged, STUDY_STORAGE_KEYS.badges]);
      if (importNeedsConfirmation({ summary, local }) && !confirm(buildConfirmMessage(summary, { local, language: state.language }))) {
        recordTelemetry('backup', 'import-declined', {
          progressRows: Object.keys(imported.progress || {}).length,
          phraseRows: local.phrases,
          affectedRows: local.affected,
        });
        toast(state.language === 'en' ? 'Import cancelled — nothing was changed.' : 'Đã hủy nhập — không có gì thay đổi.', 'info');
        event.target.value = '';
        return;
      }
      // Every value the commit is about to write is computed into a local first, and NOTHING in
      // memory is touched until that commit has succeeded. The order matters: clearing the active
      // session and swapping `state` used to happen BEFORE `commitLearnerImport()`, so a commit that
      // then refused — a conflict with another tab, a quota refusal, a rollback that could not
      // finish — left the learner with the old stores on the device and the old session already
      // destroyed in memory. The import failed, the queue was gone anyway.
      const keptBlocks = [imported.study, imported.flagged, imported.seenBadges, imported.phrases].filter(value => value === null).length;
      // GM-02: an imported backup may predate the recall award, or lack a row. The XP the learner
      // already holds on this device is kept (max per word), so an import cannot lower it.
      const nextProgress = carryRecallAwards(ensureProgress(imported.progress, vocabulary), state.progress);
      const nextPrefs = { ...DEFAULT_PREFS, ...imported.prefs };
      const nextStudyConfig = imported.study ? imported.study : state.studyConfig;
      const nextFlagged = imported.flagged
        ? new Set([...imported.flagged].filter(id => validIds.has(id)))
        : state.flagged;
      const nextSeenBadges = imported.seenBadges ? new Set(imported.seenBadges) : state.seenBadges;
      let nextPhraseProgress = state.phraseProgress;
      if (imported.phrases) {
        const phraseIds = new Set(phrases.map(entry => entry.id));
        nextPhraseProgress = sanitizePhraseProgress(Object.fromEntries(
          Object.entries(imported.phrases).filter(([id]) => phraseIds.has(id))
        ));
      }
      // Every write is staged first and committed as one all-or-nothing step
      // (RT-07): a near-quota restore frees the big stores before the phrase
      // block is written, and a genuinely short store fails before any key
      // changes — no success toast with a block missing, no half-written state.
      const outcome = commitLearnerImport(storage, {
        writePhrases: Boolean(imported.phrases),
        phraseProgress: nextPhraseProgress,
        studyConfig: nextStudyConfig,
        flagged: nextFlagged,
        seenBadges: nextSeenBadges,
        progress: nextProgress,
        prefs: nextPrefs,
        favorites: imported.favorites,
        history: imported.history,
        streak: imported.streak,
      }, staging);
      if (!importSucceeded(outcome)) {
        // Memory was never swapped, so the active session is already exactly as it was — that is
        // the point of computing into locals. `reloadLearnerStores()` still runs because the
        // failure is not always "nothing was written": 'rollback-failed' means a block may have
        // been written and then not restored, so memory has to be re-read from whatever the store
        // really holds, and the "reloading restores the old data" reassurance is only true when
        // that rollback completed.
        // The first toast is the one the persist step has always shown; the second
        // explains the outcome. Both are kept as before the extraction.
        if (!outcome.persisted) toast('Không thể lưu dữ liệu trên thiết bị này.', 'error');
        reloadLearnerStores();
        toast(outcome.committed === 'rollback-failed'
          ? 'Không thể lưu dữ liệu vừa nhập và việc khôi phục có thể chưa hoàn tất; dữ liệu trên máy có thể chưa nhất quán.'
          : outcome.committed === 'conflict'
            ? 'Dữ liệu trên máy vừa được thay đổi ở một tab khác; chưa ghi gì. Hãy đóng tab kia rồi nhập lại.'
            : 'Không thể lưu dữ liệu vừa nhập; tải lại trang sẽ khôi phục dữ liệu cũ.', 'error');
        renderShell();
        return;
      }
      // The stores hold the import now, so memory may follow them. The imported scheduler state
      // must not continue an in-memory queue that no longer matches it; the practice/first-look
      // marks belong to the old session. Doing this here — and only here — is what makes a failed
      // commit harmless to the session the learner was in the middle of.
      clearActiveSession();
      state.progress = nextProgress;
      noteProgressChange();
      state.prefs = nextPrefs;
      state.favorites = imported.favorites;
      state.history = imported.history;
      state.streak = imported.streak;
      state.studyConfig = nextStudyConfig;
      state.flagged = nextFlagged;
      state.seenBadges = nextSeenBadges;
      state.phraseProgress = nextPhraseProgress;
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
    // The native confirm dialog is outside the app root, so the module's
    // localizer never sees it: the message is translated where it is written.
    if (!confirm(translateUiText('Xóa toàn bộ tiến độ flashcard, tiến độ cụm từ, yêu thích, chuỗi ngày, lịch sử học và danh sách từ khó trên thiết bị này? Lịch sử luyện đề đã lưu riêng (nếu có) sẽ không bị xóa.', state.language))) return;
    clearActiveSession(); // A cleared profile must not leave a running session behind.
    state.progress = ensureProgress({}, vocabulary);
    noteProgressChange();
    state.favorites = new Set(); state.history = []; state.streak = { current: 0, longest: 0, lastDate: null };
    state.flagged = new Set(); state.seenBadges = new Set();
    state.phraseProgress = {};
    resetPhraseSession();
    // Every write's result matters. These three used to be called and ignored, so a
    // refusal that hit only one of them (a quota refusal is per key) still ended in
    // the success toast while the hard-word list, the badges or the phrase progress
    // were left in storage. Persist() below succeeds independently of them because
    // the five learner stores are separate keys, so it could not have caught this.
    const cleared = {
      'danh sách từ khó': saveFlagged(state.flagged, storage),
      'huy hiệu': saveSeenBadges(state.seenBadges, storage),
      'tiến độ cụm từ': savePhraseProgress(state.phraseProgress, storage)
    };
    const survivors = Object.keys(cleared).filter(name => !cleared[name]);
    const learnerStoresSaved = persist();
    if (!learnerStoresSaved || survivors.length) {
      // Writes are attempted store by store and may partially succeed, so the old
      // values can still be in storage: report what failed instead of a success.
      // Two whole sentences, not one with a spliced fragment: translateUiText matches
      // complete strings, and each variant has an English rendering of its own.
      // The same sentence the reset has always used for a failure, so the promise it makes ("nothing
      // was deleted") is unchanged, plus which stores survived when only some did. The store names are
      // translated by the one pattern that matches this shape; a global entry for "huy hiệu" would
      // rewrite vocabulary ID 5776's meaning elsewhere in the app.
      const base = 'Không thể xóa dữ liệu trên thiết bị này; dữ liệu cũ vẫn có thể còn trong bộ nhớ trình duyệt.';
      toast(survivors.length
        ? `${base} Không xóa được: ${survivors.join(', ')}.`
        : base, 'error');
      renderShell();
      return;
    }
    toast('Đã xóa dữ liệu học.', 'success');
    renderShell();
  }

  return { exportDownload, exportDeviceSettingsFile, importDeviceSettingsFile, importFile, resetProgress };
}
