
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

// The version of THIS build. `v1.1.0-beta1` is the first beta-channel release of the 1.1.0 line:
// a prerelease by form (`scripts/app_release_gate.py` classifies it as one), so it publishes to the
// preview path of the site and never overwrites the stable root while it is unpublished.
export const APP_VERSION = 'v1.1.0-beta1';
// The newest published STABLE release, i.e. what the site root serves. Declared rather than
// discovered because the app makes no network requests; `scripts/validate_release_channels.py
// --against-github` runs in CI and fails if this stops equaling the newest published stable
// release, which is what keeps a typed literal from silently going stale.
export const LATEST_STABLE_VERSION = 'v1.0.0';
// The newest preview-channel build. Equals APP_VERSION by construction — CI's offline check
// (`--check`) asserts it, so the Settings screen cannot advertise a preview that is not this file.
export const LATEST_PREVIEW_VERSION = 'v1.1.0-beta1';
// Directory of the preview build on the site. Relative, with a trailing slash, so it composes with
// any base path (project page, custom domain, local `_site`, file://).
export const PREVIEW_DIRECTORY = 'preview/';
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

export const SESSION_LABELS = Object.freeze({
  priority: 'Phiên ưu tiên',
  flagged: 'Từ khó',
  due: 'Ôn đến hạn',
  weak: 'Từ yếu',
  new: 'Từ mới',
  random: 'Ngẫu nhiên',
  favorites: 'Yêu thích',
  mixed: 'Phiên nhanh',
  sprint: 'Học cấp tốc',
  // The re-practice session the summary offers: the words the learner just
  // missed, asked again and nothing else. It had no label of its own, so the
  // live header and the summary both fell back to the generic "Phiên học".
  review: 'Ôn lại từ sai',
  quick10: 'Nhanh 10 từ',
  quick20: '20 từ',
  quick30: '30 từ'
});

export function sessionModeLabel(mode) {
  return SESSION_LABELS[mode] || 'Phiên học';
}
