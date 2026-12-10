// Facade for the answer-leakage layer.
//
// This module used to hold every guard *and* import domain/grading.js and
// domain/question-builder.js while both of them imported it back, so each pair was a real
// import cycle. The bodies now live in dependency-ordered modules:
//   * domain/masks.js        - token masking, gloss prompts, cloze selection, generateQuestion;
//   * domain/search-text.js  - the Tra cứu search string of one row;
//   * domain/archive-tags.js - the curation:archived marker.
// This facade keeps every previous import site and the single-file build working. Re-export
// lines are real ES re-exports; scripts/build_app.py expands them into local forwarding
// declarations, because the build shares one scope and a bare `export {x} from` would emit the
// imported local name instead of the module that declares it.
export { ANSWER_MASK, answerSequenceIndexes, applySpanMask, clozeBlankPrompt, clozeExampleCache, englishForms, generateQuestion, glossEqualsWord, glossPrompt, glossPromptCache, glossPromptRecord, glossPromptUsable, glossSegmentEqualsWord, isAsciiToken, maskAnswerInPrompt, promptStillUsable, promptTokenSpans, sharesLongStem, usableClozeExample } from './masks.js';
export { handOffForDisplay } from './masks.js';
export { searchText } from './search-text.js';
export { ARCHIVED_TAG, isArchivedEntry } from './archive-tags.js';
export { gradeAnswer, checkAnswer } from './grading.js';
