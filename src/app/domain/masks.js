import { MODES } from '../core/constants.js';
import { normalize } from '../core/state-and-storage.js';
import { meaningSegments, normalizeTyped } from '../core/typed-text.js';
import { distractors, examplesFor, wordsIn } from './question-builder.js';
import { createInitialProgress, shuffle } from './scheduler.js';
import { EXERCISE_ORDER, EXERCISE_TYPES, OPTION_COUNT } from './study-config.js';
import { isTypableHeadword } from './typed-headword.js';

// Masking, gloss-prompt and cloze guards (the rc7 answer-leakage layer).
//
// Dependency edges deliberately point one way: this module may import the question
// generator's helpers, but nothing here imports domain/grading.js or
// domain/study-plan.js, and those two never import this module's caller. That is what
// turned the old `answer-guards.js` <-> `grading.js` <-> `question-builder.js` triangle into
// a real import cycle.

/* ------------------------- answer-leakage guards ------------------------- */

// rc7: the gloss recorded for a headword may itself quote the headword in an
// English usage pattern ("bắt nguồn từ (derive from)"). Whenever that gloss
// becomes part of a *question* — the Việt→Anh prompt, the spelling prompt, a
// recognition option or a matching tile — printing it verbatim prints the
// answer inside the question. The stored gloss is never edited; only the
// question surface is masked, token by token, so the Vietnamese stimulus
// survives ("bắt nguồn từ (_____ from)") while the English answer does not.
// Masking is token-aware: an unrelated word that merely contains the target
// as a substring ("art" inside "article") is left alone, and a Vietnamese
// token carrying diacritics is never mistaken for an English form, however
// its folded spelling looks. The answer stays in `question.answer` for
// grading and post-answer feedback; this guards the pre-answer surface a
// learner actually reads, which is the boundary a standalone client-side
// file can honestly promise.
export const ANSWER_MASK = '_____';

export function promptTokenSpans(text) {
  const spans = [];
  const pattern = /[\p{L}\p{N}]+(?:['’][\p{L}\p{N}]+)*/gu;
  let match;
  while ((match = pattern.exec(String(text ?? ''))) !== null) {
    spans.push({ raw: match[0], folded: normalize(match[0]), start: match.index, end: match.index + match[0].length });
  }
  return spans;
}

// The regular written forms of one English token, plus the irregular plural
// the recorded glosses actually use (stimulus → stimuli). Extra candidate
// forms are harmless: they can only mask a token that is really present.
export function englishForms(token) {
  const base = String(token ?? '').toLowerCase();
  const forms = new Set([base]);
  if (!/^[a-z][a-z'’-]*$/.test(base)) return forms;
  forms.add(`${base}s`);
  forms.add(`${base}es`);
  forms.add(`${base}ed`);
  forms.add(`${base}ing`);
  forms.add(`${base}er`);
  forms.add(`${base}est`);
  forms.add(`${base}ly`);
  forms.add(`${base}'s`);
  forms.add(`${base}’s`);
  if (base.endsWith('e')) {
    forms.add(`${base}d`);
    forms.add(`${base.slice(0, -1)}ed`);
    forms.add(`${base.slice(0, -1)}ing`);
  }
  if (base.endsWith('y') && !/[aeiou]y$/.test(base)) {
    forms.add(`${base.slice(0, -1)}ies`);
    forms.add(`${base.slice(0, -1)}ied`);
  }
  if (/[^aeiou][aeiou][^aeiouwxy]$/.test(base)) {
    const doubled = `${base}${base.slice(-1)}`;
    forms.add(`${doubled}ed`);
    forms.add(`${doubled}ing`);
  }
  if (base.endsWith('us')) forms.add(`${base.slice(0, -2)}i`);
  if (base.endsWith('s') && base.length > 3) forms.add(base.slice(0, -1));
  return forms;
}

export function isAsciiToken(raw) {
  return /^[\x00-\x7F]+$/.test(raw);
}

// A derivational relative ("photocopy" for "photocopier") shares a long stem
// with the answer without being one of its inflections. Five shared leading
// letters on tokens of at least five letters is the conservative line: short
// or vaguely similar words stay untouched ("summer" for "summary" shares
// only four).
export function sharesLongStem(candidate, target) {
  if (candidate.length < 5 || target.length < 5 || candidate === target) return false;
  let shared = 0;
  while (shared < candidate.length && shared < target.length && candidate[shared] === target[shared]) shared += 1;
  return shared >= 5;
}

export function promptStillUsable(text) {
  return promptTokenSpans(String(text ?? '').replace(/_+/g, ' ')).some(span => span.folded.length >= 2);
}

// Replaces each run of masked token indexes with one blank. The characters
// between tokens of a run belong to the quoted answer ("lest + S + ..."), so
// a run collapses instead of leaving the pattern's scaffolding behind.
export function applySpanMask(source, spans, indexes) {
  if (!indexes.size) return source;
  const ordered = [...indexes].sort((a, b) => a - b);
  let out = '';
  let cursor = 0;
  let runStart = ordered[0];
  let previous = ordered[0];
  const flush = (from, to) => {
    out += source.slice(cursor, spans[from].start) + ANSWER_MASK;
    cursor = spans[to].end;
  };
  for (let index = 1; index < ordered.length; index += 1) {
    if (ordered[index] === previous + 1) { previous = ordered[index]; continue; }
    flush(runStart, previous);
    runStart = ordered[index];
    previous = ordered[index];
  }
  flush(runStart, previous);
  return out + source.slice(cursor);
}

// Finds every contiguous token sequence that spells the target tokens (each
// in any of its written forms) and returns the token indexes to mask.
export function answerSequenceIndexes(spans, formSets, { asciiOnly = false } = {}) {
  const masked = new Set();
  const matches = (span, targetIndex) => (!asciiOnly || isAsciiToken(span.raw)) && formSets[targetIndex].has(span.folded);
  for (let start = 0; start + formSets.length <= spans.length; start += 1) {
    let ok = true;
    for (let offset = 0; offset < formSets.length; offset += 1) {
      if (!matches(spans[start + offset], offset)) { ok = false; break; }
    }
    if (ok) for (let offset = 0; offset < formSets.length; offset += 1) masked.add(start + offset);
  }
  return masked;
}

export function maskAnswerInPrompt(text, answerWord) {
  const source = String(text ?? '');
  const targets = promptTokenSpans(answerWord).map(span => span.folded).filter(Boolean);
  if (!source || !targets.length) return source;
  const formSets = targets.map(englishForms);
  const spans = promptTokenSpans(source);
  const masked = answerSequenceIndexes(spans, formSets, { asciiOnly: true });
  // A lone distinctive constituent of a multi-token answer ("bacon" inside
  // the gloss of "streaky bacon") leaks the same way; four letters or more,
  // so a phrase's function words ("in", "the", "of") are never masked alone.
  if (targets.length > 1) {
    spans.forEach((span, index) => {
      if (!isAsciiToken(span.raw)) return;
      if (targets.some((target, targetIndex) => target.length >= 4 && formSets[targetIndex].has(span.folded))) masked.add(index);
    });
  }
  let result = applySpanMask(source, spans, masked);
  // Stem-sharing relatives are masked only when a real stimulus remains: a
  // recorded Vietnamese loanword that *is* the whole gloss ("enzym" for
  // "enzyme") is the stimulus itself, not an English answer printed early.
  const family = new Set(masked);
  spans.forEach((span, index) => {
    if (isAsciiToken(span.raw) && targets.some(target => sharesLongStem(span.folded, target))) family.add(index);
  });
  if (family.size > masked.size) {
    const candidate = applySpanMask(source, spans, family);
    if (promptStillUsable(candidate)) result = candidate;
  }
  return result;
}

// The gloss as a question may print it: verbatim, except the answer itself.
// Memoised per row like the option keys: availability is asked for every
// word in a pool on each settings render, the deck is immutable once
// loaded, and re-masking the same gloss there was measurable (~100 ms over
// a full-deck sweep) while generation itself stayed at its old median.
export const glossPromptCache = new WeakMap();
export function glossPromptRecord(entry) {
  if (!entry || typeof entry !== 'object') {
    const text = maskAnswerInPrompt(entry?.meaning, entry?.word);
    return { text, usable: promptStillUsable(text) };
  }
  let record = glossPromptCache.get(entry);
  if (!record) {
    const text = maskAnswerInPrompt(entry.meaning, entry.word);
    record = { text, usable: promptStillUsable(text) };
    glossPromptCache.set(entry, record);
  }
  return record;
}

export function glossPrompt(entry) {
  return glossPromptRecord(entry).text;
}

export function glossPromptUsable(entry) {
  return glossPromptRecord(entry).usable;
}

// Recorded loanwords whose Vietnamese gloss is the headword itself ("proton"
// → "proton") make stimulus and answer the same text in both directions.
//
// Both of these predicates are pure functions of one immutable row, and the
// planner asks for both on most of the eight exercise branches — so every row
// in the pool was asked the same question about eight times per redraw, each
// time re-running `normalizeTyped` (a fold, not a copy-free test) over the whole
// gloss and re-splitting it into segments. Memoised per row, the same way
// `glossPromptRecord` and `usableClozeExample` already are.
export const glossEqualityCache = new WeakMap();
function glossEquality(entry) {
  const row = entry && typeof entry === 'object' ? entry : null;
  if (row) {
    const cached = glossEqualityCache.get(row);
    if (cached) return cached;
  }
  const word = normalizeTyped(row?.word);
  const result = {
    whole: Boolean(word) && word === normalizeTyped(row?.meaning),
    segment: Boolean(word) && meaningSegments(row?.meaning).some(segment => normalizeTyped(segment) === word)
  };
  if (row) glossEqualityCache.set(row, result);
  return result;
}

export function glossEqualsWord(entry) {
  return glossEquality(entry).whole;
}

// One recorded sense may equal the headword even when the whole gloss does
// not; a typed-Vietnamese question accepts each sense, so that still lets
// the learner copy the prompt as the answer.
export function glossSegmentEqualsWord(entry) {
  return glossEquality(entry).segment;
}

// A sentence can carry a cloze only when the answer is really in it (in any
// written form) and nothing answer-shaped survives the blank: a second
// occurrence, another inflection or a long-stem relative left in view would
// hand the learner the stem the blank was meant to test. Substring look-
// alikes are safe, because every comparison is between whole tokens.
export function clozeBlankPrompt(sentence, entry) {
  const source = String(sentence ?? '');
  const targets = promptTokenSpans(entry?.word).map(span => span.folded).filter(Boolean);
  if (!source || !targets.length) return null;
  const formSets = targets.map(englishForms);
  const spans = promptTokenSpans(source);
  const masked = answerSequenceIndexes(spans, formSets);
  if (!masked.size) return null;
  for (let index = 0; index < spans.length; index += 1) {
    if (masked.has(index)) continue;
    const leaked = targets.some((target, targetIndex) => target.length >= 3
      && (formSets[targetIndex].has(spans[index].folded) || sharesLongStem(spans[index].folded, target)));
    if (leaked) return null;
  }
  return applySpanMask(source, spans, masked);
}

// The first recorded example that can honestly carry a cloze for this entry,
// with its blanked prompt; later examples are tried when an earlier one
// cannot be blanked without leaving the answer in view.
export const clozeExampleCache = new WeakMap();
export function usableClozeExample(entry) {
  if (entry && typeof entry === 'object' && clozeExampleCache.has(entry)) return clozeExampleCache.get(entry);
  let found = null;
  for (const example of examplesFor(entry)) {
    const prompt = clozeBlankPrompt(example.en, entry);
    if (prompt) { found = { example, prompt }; break; }
  }
  if (entry && typeof entry === 'object') clozeExampleCache.set(entry, found);
  return found;
}

// The sprint hand-off strip repeats the previous card's word and gloss on the
// next card. When that text is also the current turn's answer — two recorded
// headwords can share one gloss — the strip would answer the card it sits
// on, so only the correctness mark survives.
export function handOffForDisplay(lastAnswer, currentEntries) {
  if (!lastAnswer) return null;
  const word = normalizeTyped(lastAnswer.word);
  const meaning = normalizeTyped(lastAnswer.meaning);
  const leaks = (Array.isArray(currentEntries) ? currentEntries : []).some(entry => {
    return (word && normalizeTyped(entry?.word) === word)
      || (meaning && normalizeTyped(entry?.meaning) === meaning);
  });
  return leaks ? { correct: lastAnswer.correct, word: '', meaning: '' } : lastAnswer;
}

// The exercises the interface offers, mapped onto the stored question
// modes. `match` is a board and has no single-card mode. `mc4` deliberately
// shares the recognition generation and grading path: it is the same
// question offered under an explicit strictly-four-option contract, not a
// second implementation.
export const EXERCISE_TO_MODE = Object.freeze({
  [EXERCISE_TYPES.MC_EN_VI]: MODES.RECOGNITION,
  [EXERCISE_TYPES.MC_VI_EN]: MODES.RECALL,
  [EXERCISE_TYPES.MC4]: MODES.RECOGNITION,
  [EXERCISE_TYPES.FILL_VI]: MODES.FILL_VI,
  [EXERCISE_TYPES.FILL_EN]: MODES.SPELLING,
  [EXERCISE_TYPES.CLOZE]: MODES.CLOZE,
  [EXERCISE_TYPES.FLASHCARD]: MODES.FLASHCARD
});

export const MODE_TO_EXERCISE = Object.freeze({
  [MODES.RECOGNITION]: EXERCISE_TYPES.MC_EN_VI,
  [MODES.RECALL]: EXERCISE_TYPES.MC_VI_EN,
  [MODES.SPELLING]: EXERCISE_TYPES.FILL_EN,
  [MODES.CLOZE]: EXERCISE_TYPES.CLOZE,
  [MODES.FILL_VI]: EXERCISE_TYPES.FILL_VI,
  [MODES.FLASHCARD]: EXERCISE_TYPES.FLASHCARD
});

// Only answers the dataset itself declares are accepted as alternatives; the
// synonym column is deliberately not used as a substitute answer.
export function declaredAliases(entry) {
  const value = entry?.acceptedAnswers ?? entry?.aliases;
  return Array.isArray(value) ? value.filter(alias => typeof alias === 'string' && alias.trim()) : [];
}

export function generateQuestion(item, vocabulary, modeHint = null) {
  const entry = item.vocab || item;
  const progress = item.progress || createInitialProgress(entry.id);
  const examples = examplesFor(entry);
  const aliases = declaredAliases(entry);
  const exerciseHint = EXERCISE_ORDER.includes(modeHint) ? modeHint : null;
  // rc7 leakage guards, computed once: gloss-prompt modes display the gloss
  // with the answer masked out of it (the stored gloss and the graded answer
  // are untouched), and a gloss that is only the answer cannot be asked in
  // either direction because stimulus and answer would be the same text.
  const promptGloss = glossPrompt(entry);
  const usableGloss = promptStillUsable(promptGloss);
  const degenerateGloss = glossEqualsWord(entry);
  const cloze = usableClozeExample(entry);
  const unavailableQuestion = (forMode, reason) => ({
    id: entry.id, exercise: exerciseHint || MODE_TO_EXERCISE[forMode], mode: forMode,
    prompt: entry.word, subPrompt: entry.pos, options: [],
    answer: forMode === MODES.RECOGNITION || forMode === MODES.FILL_VI || forMode === MODES.FLASHCARD ? entry.meaning : entry.word,
    aliases, unavailable: true, unavailableReason: reason
  });
  // The modes this word can be asked in. The conditions are the generator's
  // own: the rotation must not ask a question the generator would refuse
  // (a gloss that is the answer, a word that cannot be typed, a recognition
  // question with no distractor to offer, a word with no example sentence).
  //
  // EVERY mode is answered here. A mode this function does not know about is
  // reported as impossible, and a mode that is reported as impossible is
  // dropped from the rotation: the cloze question was missing from this
  // list for a while, and the words that carry an example sentence were
  // never asked a cloze question again.
  const modePossible = (candidate) => {
    if (candidate === MODES.RECOGNITION) return !degenerateGloss && distractors(vocabulary, entry, 'meaning').length > 0;
    if (candidate === MODES.RECALL) return usableGloss && distractors(vocabulary, entry, 'word').length > 0;
    if (candidate === MODES.SPELLING) return isTypableHeadword(entry.word) && usableGloss;
    if (candidate === MODES.CLOZE) return Boolean(cloze);
    if (candidate === MODES.FILL_VI) return !glossSegmentEqualsWord(entry) && Boolean(String(entry.meaning || '').trim());
    if (candidate === MODES.FLASHCARD) return true;
    return false;
  };
  let mode = Object.values(MODES).includes(modeHint) ? modeHint
    : exerciseHint && EXERCISE_TO_MODE[exerciseHint] ? EXERCISE_TO_MODE[exerciseHint] : null;
  // The exercise the rotation chose, when the rotation chose one. The
  // exercise a question carries is the exercise it was asked in, and the
  // rotation names one of its own.
  let plannedExercise = null;
  if (!mode) {
    // The exercises this word may be asked in, when the plan named them: the
    // re-practice session names the exercises the learner has switched on,
    // so the rotation cannot ask an exercise that is switched off.
    //
    // The plan also names the exercise for a word whose own exercise can no
    // longer be used, so the rotation never has to work out which exercise
    // to skip: a word that was missed in an exercise that is gone is asked in
    // the exercise the plan chose, and that exercise is a different one.
    const candidates = [];
    for (const type of Array.isArray(item.allowedExercises) ? item.allowedExercises : []) {
      const candidateMode = EXERCISE_TO_MODE[type];
      if (!candidateMode) continue;
      // Two exercise types can share a mode (`mc4` asks through the
      // recognition path), and the mode is what the rotation counts.
      if (candidates.some(entry => entry.mode === candidateMode)) continue;
      candidates.push({ mode: candidateMode, exercise: type });
    }
    if (!candidates.length) {
      // The classic rotation is kept for the sessions that do not use the
      // mixed-exercise planner: the same question types, in the same order.
      const choices = cloze ? [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING, MODES.CLOZE] : [MODES.RECOGNITION, MODES.RECALL, MODES.SPELLING];
      for (const choice of choices) candidates.push({ mode: choice, exercise: MODE_TO_EXERCISE[choice] });
    }
    // A rotation that picks a question the generator cannot build is not a
    // rotation: the generator falls back to another mode, so the turn asked
    // is not the turn the rotation chose, and the count of each exercise in
    // the summary is off by one. The modes that cannot be built are left
    // out of the rotation, so it rotates over the questions this word can
    // actually be asked in.
    //
    // When NO mode can be built the list is kept as it is: the generator
    // knows how to fall back from there, and an empty list has no rotation
    // at all.
    const buildable = candidates.filter(entry => modePossible(entry.mode));
    const pool = buildable.length ? buildable : candidates;
    const chosen = pool[(progress.correctCount + progress.wrongCount) % pool.length];
    mode = chosen.mode;
    plannedExercise = chosen.exercise;
  }
  if (mode === MODES.CLOZE && !cloze) {
    // No recorded example at all keeps the documented recognition fallback.
    // An example exists but cannot be blanked without leaving the answer in
    // view: an explicitly requested cloze is refused (the caller skips it
    // ungraded, exactly like a short four-option question) instead of being
    // silently re-labelled, because a planned cloze turn must stay a cloze.
    if (examples.length && exerciseHint) return unavailableQuestion(MODES.CLOZE, 'no-usable-cloze-example');
    if (examples.length && modeHint === MODES.CLOZE) return unavailableQuestion(MODES.CLOZE, 'no-usable-cloze-example');
    mode = MODES.RECOGNITION;
  }
  // Grammar patterns and dictionary notation ("Lest + S + (should) V-bare")
  // cannot be typed by a learner, so they are never asked as a spelling card.
  // The same predicate gates the fill-en exercise, so the planner and the
  // generator cannot disagree about which words are typable.
  if (mode === MODES.SPELLING && !isTypableHeadword(entry.word)) mode = MODES.RECALL;
  if ((mode === MODES.RECALL || mode === MODES.SPELLING) && !usableGloss) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-prompt-is-the-answer');
    mode = degenerateGloss ? MODES.FLASHCARD : MODES.RECOGNITION;
  }
  if (mode === MODES.RECOGNITION && degenerateGloss) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-equals-word');
    mode = MODES.FLASHCARD;
  }
  if (mode === MODES.FILL_VI && glossSegmentEqualsWord(entry)) {
    if (exerciseHint) return unavailableQuestion(mode, 'gloss-segment-equals-word');
    mode = degenerateGloss ? MODES.FLASHCARD : MODES.RECOGNITION;
  }
  // A planned turn keeps its own exercise identity (`mc4` generates through
  // the recognition path but is still an `mc4` turn for counts and labels).
  //
  // The identity is kept only while the question IS that exercise. A turn the
  // generator had to fall back from - a spelling question for a headword
  // that cannot be typed, a recall question for a gloss that is the answer -
  // is a different question, and calling it the exercise the plan named
  // would count a turn in the breakdown of an exercise it was not asked in.
  const planned = plannedExercise && EXERCISE_TO_MODE[plannedExercise] === mode
    ? plannedExercise : MODE_TO_EXERCISE[mode];
  // The language of the PROMPT, declared by the builder rather than guessed by the view.
  // Recall and spelling show the Vietnamese meaning; recognition, fill-vi, flashcard and
  // cloze show English. `learn-view` used to decide this with `speaksEnglish(text)`, which
  // tests only for Vietnamese diacritics — and the shipped entry `divide → chia` is a
  // plain-ASCII Vietnamese meaning, so a recall prompt of `chia` was read aloud by an
  // English voice. The absence of a diacritic is not evidence of a language.
  const PROMPT_LANG = { [MODES.RECALL]: 'vi', [MODES.SPELLING]: 'vi' };
  const base = { id: entry.id, exercise: exerciseHint || planned,
    promptLang: PROMPT_LANG[mode] || 'en' };

  if (mode === MODES.RECOGNITION) {
    // Option glosses are masked with the *prompt* word: the correct gloss
    // may quote it in a usage pattern, and an option that literally contains
    // the prompt is a free pick. Grading is by option id, and the feedback
    // still prints the recorded gloss in full after answering.
    const options = shuffle([{ id: entry.id, text: maskAnswerInPrompt(entry.meaning, entry.word), correct: true }, ...distractors(vocabulary, entry, 'meaning').map(other => ({ id: other.id, text: maskAnswerInPrompt(other.meaning, entry.word), correct: false }))]);
    if (exerciseHint === EXERCISE_TYPES.MC4 && options.length !== OPTION_COUNT) {
      // A four-option question that cannot offer four distinct options is
      // not presented as one: the caller reports and skips it ungraded.
      return {
        ...base, mode, prompt: entry.word, subPrompt: entry.pos, options: [],
        answer: entry.meaning, aliases, unavailable: true,
        unavailableReason: 'insufficient-distractors', distractorCount: Math.max(0, options.length - 1)
      };
    }
    return { ...base, mode, prompt: entry.word, subPrompt: entry.pos, options, answer: entry.meaning, aliases };
  }
  if (mode === MODES.RECALL) {
    const options = shuffle([{ id: entry.id, text: entry.word, correct: true }, ...distractors(vocabulary, entry, 'word').map(other => ({ id: other.id, text: other.word, correct: false }))]);
    return { ...base, mode, prompt: promptGloss, subPrompt: `(${entry.pos}) · Việt → Anh`, options, answer: entry.word, aliases };
  }
  if (mode === MODES.SPELLING) {
    // The first-letter hint is deliberate scaffolding, but for a one-letter
    // answer it would be the whole answer, so it is withheld there.
    const spellingHint = String(entry.word).length > 1
      ? `${entry.word[0]}${'•'.repeat(Math.max(0, entry.word.length - 1))}`
      : '';
    return { ...base, mode, prompt: promptGloss, subPrompt: `${entry.pos} · gõ từ tiếng Anh`, options: null, answer: entry.word, aliases, hint: spellingHint };
  }
  if (mode === MODES.FILL_VI) {
    return { ...base, mode, prompt: entry.word, subPrompt: `${entry.pos} · gõ nghĩa tiếng Việt`, options: null, answer: entry.meaning, aliases };
  }
  if (mode === MODES.FLASHCARD) {
    return { ...base, mode, prompt: entry.word, subPrompt: entry.pos, options: null, answer: entry.meaning, aliases, selfAssess: true };
  }

  const { example, prompt: clozePrompt } = cloze;
  const sentenceWords = wordsIn(example.en);
  const options = shuffle([{ id: entry.id, text: entry.word, correct: true }, ...distractors(vocabulary, entry, 'word', {
    usable: other => !sentenceWords.has(normalize(other.word))
  }).map(other => ({ id: other.id, text: other.word, correct: false }))]);
  return { ...base, mode: MODES.CLOZE, prompt: clozePrompt, subPrompt: `${entry.pos} · chọn từ phù hợp`, options, answer: entry.word, aliases, example };
}
