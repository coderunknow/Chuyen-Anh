import { saveLanguage } from '../core/state-and-storage.js';
import { translateUiText } from '../i18n/english-ui.js';
import { savePrefs } from '../storage/learner-data.js';
import { MEANING_MODES, resolveTheme, saveTheme, savePresentation } from '../storage/study-settings.js';

// The presentation controller: the language (document metadata, the English
// localizer and its MutationObserver), meaning visibility, and theme management.
// The interface-mode switch is not here; it is a separate concern and stays in createApp.
//
// Explicit inputs:
//   root       the application root the localizer observes and translates first
//   storage    the storage handle every save uses (may be null)
//   state      accessors for: language, theme, prefs, presentation
//   notify     notify(message, type): the toast
//   redraw     redraw(): redraws the surface after a theme change made by the system
//   redrawSurface redrawSurface(): redraws the surface without losing typed input
//   env        optional { document, matchMedia, MutationObserver }; defaults to the globals
//
// Behaviour is kept from createApp: the one-time start-up sequence, the observer
// options, what each save failure reports, and the order of the writes. Where the
// previous code wrote the same value twice, this module does the same.
export const PRESENTATION_MESSAGES = Object.freeze({
  languageSaveFailed: 'Không thể lưu lựa chọn ngôn ngữ trên thiết bị này.',
  meaningSaveFailed: 'Không thể lưu lựa chọn hiển thị nghĩa trên thiết bị này.',
  themeSaveFailed: 'Không thể lưu giao diện trên thiết bị này.'
});

export function createPresentationController({
  root,
  storage,
  state,
  notify = () => {},
  redraw = () => {},
  redrawSurface = () => {},
  env = {}
}) {
  const doc = env.document ?? (typeof document !== 'undefined' ? document : null);
  const matchMediaFn = env.matchMedia ?? (typeof matchMedia !== 'undefined' ? matchMedia : undefined);
  const ObserverCtor = env.MutationObserver ?? (typeof MutationObserver !== 'undefined' ? MutationObserver : undefined);
  let started = false;

  // ------------------------------------------------------------------ language

  function applyLanguageMetadata() {
    const language = state.language;
    doc.documentElement.lang = language;
    // The skip link sits outside the rendered app root so a screen change cannot
    // drop it, which also puts it outside the observer: translate it here.
    const skip = doc.querySelector('.skip-link');
    if (skip) skip.textContent = translateUiText('Bỏ qua tới nội dung', language);
    doc.title = language === 'en' ? 'Chuyên Anh · Flashcards & Exam Archive' : 'Chuyên Anh · Flashcard & kho đề';
    doc.querySelector('meta[name="description"]')?.setAttribute('content', language === 'en'
      ? 'Advanced English flashcards and an offline archive of exam transcriptions, 2022–2026.'
      : 'Flashcard từ vựng Chuyên Anh và kho bản chép đề offline 2022–2026');
  }

  // Translates text nodes and the translatable attributes under `node`, in English
  // only. Protected elements (the exam text, the vocabulary words, the product name)
  // keep their wording in both interfaces.
  function localizeSubtree(node) {
    const language = state.language;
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

  // Start-up, once: the document metadata, the observer that localizes inserted
  // nodes, and the first pass over the root. The system colour-scheme listener is
  // registered here too; it only acts while the theme follows the system.
  function start() {
    if (started) return;
    started = true;
    applyLanguageMetadata();
    const observer = new ObserverCtor(records => {
      for (const record of records) for (const node of record.addedNodes) localizeSubtree(node);
    });
    observer.observe(root, { childList: true, subtree: true });
    localizeSubtree(root);
    try {
      matchMediaFn('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (state.theme === 'system') { applyTheme(); redraw(); }
      });
    } catch { /* older browsers keep the initial choice */ }
  }

  // Changes the language from the settings control. Returns whether it was saved;
  // on failure nothing changes and the caller restores the control.
  function setLanguage(nextLanguage) {
    if (!saveLanguage(nextLanguage, storage)) {
      notify(PRESENTATION_MESSAGES.languageSaveFailed, 'error');
      return false;
    }
    state.language = nextLanguage;
    applyLanguageMetadata();
    return true;
  }

  // ------------------------------------------------------------------ meanings

  // Meaning visibility is a presentation preference, never a scoring rule.
  function meaningsHidden() {
    return state.presentation.meanings === MEANING_MODES.HIDE;
  }

  // A mode change must not discard the session, its queue, its answers or its
  // schedule: only the surface is redrawn.
  function setMeanings(next, { announce = true } = {}) {
    const wanted = next === MEANING_MODES.HIDE ? MEANING_MODES.HIDE : MEANING_MODES.SHOW;
    const presentation = state.presentation;
    if (wanted === presentation.meanings) return true;
    const candidate = { ...presentation, meanings: wanted };
    if (!savePresentation(candidate, storage)) {
      notify(PRESENTATION_MESSAGES.meaningSaveFailed, 'error');
      return false;
    }
    state.presentation = candidate;
    if (announce) {
      notify(wanted === MEANING_MODES.HIDE
        ? 'Đã ẩn nghĩa trước khi trả lời. Phần giới thiệu từ mới được bỏ qua.'
        : 'Đã hiện nghĩa trước khi trả lời, gồm cả phần giới thiệu từ mới.', 'success');
    }
    redrawSurface();
    return true;
  }

  // ------------------------------------------------------------------ theme

  function systemPrefersDark() {
    try {
      return typeof matchMediaFn === 'function' && matchMediaFn('(prefers-color-scheme: dark)').matches;
    } catch {
      return false;
    }
  }

  function resolvedTheme() {
    return resolveTheme(state.theme, systemPrefersDark());
  }

  // Applies the resolved theme to the document. The v1 backup records a boolean in
  // `prefs.darkMode`; it follows the resolved theme so an imported file still
  // describes the interface the learner was using.
  function applyTheme() {
    const resolved = resolvedTheme();
    doc.documentElement.dataset.theme = resolved;
    doc.documentElement.dataset.themeChoice = state.theme;
    const themeMeta = doc.querySelector('meta[name="theme-color"]');
    if (themeMeta) themeMeta.setAttribute('content', resolved === 'dark' ? '#101a18' : '#f4f7f5');
    // The v1 backup records a boolean; it follows the resolved theme so an
    // imported file still describes the interface the learner was using.
    state.prefs.darkMode = resolved === 'dark';
    // The later write is the value the page has always shipped with; kept as is.
    doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', resolved === 'dark' ? '#0d1526' : '#f5f7fb');
  }

  // The header button: flips the resolved theme. A failed theme save is reported,
  // but the change is still applied for this session, as it always was.
  function toggleTheme() {
    const next = resolvedTheme() === 'dark' ? 'light' : 'dark';
    if (!saveTheme(next, storage)) notify(PRESENTATION_MESSAGES.themeSaveFailed, 'error');
    state.theme = next;
    state.prefs.darkMode = next === 'dark';
    savePrefs(state.prefs, storage);
    applyTheme();
  }

  // The settings control. Returns whether the choice was saved; on failure nothing
  // changes and the caller restores the control.
  function setThemeChoice(next) {
    if (!saveTheme(next, storage)) {
      notify(PRESENTATION_MESSAGES.themeSaveFailed, 'error');
      return false;
    }
    state.theme = next;
    applyTheme();
    if (!savePrefs(state.prefs, storage)) notify(PRESENTATION_MESSAGES.themeSaveFailed, 'error');
    return true;
  }

  return {
    start,
    applyLanguageMetadata,
    localizeSubtree,
    setLanguage,
    meaningsHidden,
    setMeanings,
    systemPrefersDark,
    resolvedTheme,
    applyTheme,
    toggleTheme,
    setThemeChoice
  };
}
