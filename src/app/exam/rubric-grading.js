import { APP_VERSION, EXAM_RESULT_SCHEMA_VERSION } from '../core/constants.js';
import { examClockElapsed, sanitizeExamClock } from './exam-clock.js';
import { EXAM_ESSAY_RUBRIC_THRESHOLDS, examAlignQuestionEntries, examAnswerEntries, examCleanAnswerValue, examEssayRubricSpec, examIsEssayItem, examKeyCandidates, examUnusableKeyRecord, extractExamTranscript, gradeExamEssayRubric } from './answer-keys.js';
import { examNormalizeText } from './exam-text.js';
import { EXAM_ANSWER_STATUSES, EXAM_CONFIDENCE_LEVELS, EXAM_HAS_IMAGE_REF, EXAM_HISTORY_SCHEMA_VERSION, EXAM_RESULT_HISTORY_LIMIT, EXAM_SCORING_RULE_VERSION, EXAM_SOURCE_STATUSES, examStableHash, examStimulusState } from './archive.js';

// Standalone rubric fallback used only when grading an isolated essay question
// with no stored key record at all (unit rubric evaluation).
export function examRuntimeFallbackInference(question) {
  if (question?.responseType !== 'essay') return null;
  const rubric = examEssayRubricSpec(question);
  return {
    candidates: [`[${rubric.minWords}-${rubric.maxWords} words rubric]`],
    acceptedAlternatives: [], normalization: 'essay-rubric', rubric,
    reasoning: 'Scored provisionally via 4-criterion writing/speaking rubric (Task, Coherence, Lexis, Grammar).'
  };
}
export function extractExamAnswerKeys(markdown, questions, record = {}) {
  const entries = examAnswerEntries(markdown);
  const aligned = examAlignQuestionEntries(questions, entries);
  const transcript = extractExamTranscript(markdown);
  const hasTranscript = transcript.length >= 60;
  const hasImage = EXAM_HAS_IMAGE_REF.test(String(markdown ?? ''));
  const isOcr = /HTML|OCR|cần-soát/i.test(record?.quality || '');

  return questions.map(question => {
    const isListening = Boolean(question.flags?.includes('listening-audio-unavailable'));
    const stimulus = examStimulusState(question, { hasImage });
    let stimulusFallback = null;
    if (stimulus === 'missing') stimulusFallback = 'missing_diagram_or_figure';
    else if (stimulus === 'placeholder') stimulusFallback = 'visual_placeholder_only';
    else if (stimulus === 'literal-image-text') stimulusFallback = 'literal_image_text';
    else if (stimulus === 'broken') stimulusFallback = 'broken_image_reference';
    else if (isListening) stimulusFallback = hasTranscript ? 'listening_transcript_fallback' : 'listening_audio_and_transcript_missing';
    const stimulusIncomplete = stimulusFallback === 'missing_diagram_or_figure'
      || stimulusFallback === 'visual_placeholder_only'
      || stimulusFallback === 'literal_image_text'
      || stimulusFallback === 'broken_image_reference'
      || stimulusFallback === 'listening_audio_and_transcript_missing';

    const baseLimitations = ['Reposted transcription; not checked against an official primary answer key.'];
    if (isOcr) baseLimitations.push('Extracted from HTML/OCR source requiring manual layout caution.');
    if (stimulusFallback === 'listening_transcript_fallback') baseLimitations.push('Audio file is not bundled; scored using the source listening transcript fallback.');
    else if (stimulusFallback === 'listening_audio_and_transcript_missing') baseLimitations.push('Neither audio nor full listening transcript is present in the stored source; stimulus is incomplete.');
    else if (stimulusFallback === 'missing_diagram_or_figure') baseLimitations.push('Referenced figure/chart/diagram is absent in the stored source; stimulus is incomplete.');
    else if (stimulusFallback === 'visual_placeholder_only') baseLimitations.push('The transcription kept only a [Hình ...] placeholder where the figure belongs; stimulus is incomplete.');
    else if (stimulusFallback === 'literal_image_text') baseLimitations.push('The transcription kept the bare word IMAGE where the figure belongs; stimulus is incomplete.');
    else if (stimulusFallback === 'broken_image_reference') baseLimitations.push('The figure reference exists in the source but could not be loaded; stimulus is incomplete.');

    const matchInfo = aligned.get(question.id);

    // Open-ended writing/speaking essays are formally exempt from objective
    // score denominators (v1.0.0 policy), while retaining their 4-criterion
    // advisory rubric specification for self-review and learner feedback.
    if (question.responseType === 'essay') {
      const rubric = examEssayRubricSpec(question);
      const answersMeta = String(record?.answers || '');
      const claimsNoAnswer = /chưa\s*(?:lấy|có|tìm)\s*(?:được\s*)?đáp\s*án|không\s*(?:có|tìm\s*thấy)\s*đáp\s*án|no\s+answer\s+key/i.test(answersMeta);
      const hasMarkingGuide = /hướng\s*dẫn\s*chấm|barem|thang\s*điểm|marking\s+(?:guide|scheme)/i.test(answersMeta);
      const hasSourceGuide = !claimsNoAnswer && (entries.length > 0 || hasMarkingGuide);
      const sourceStatus = stimulusIncomplete ? EXAM_SOURCE_STATUSES.INCOMPLETE : EXAM_SOURCE_STATUSES.EXEMPT_ESSAY;
      const confidence = stimulusIncomplete ? EXAM_CONFIDENCE_LEVELS.VERY_LOW : EXAM_CONFIDENCE_LEVELS.LOW;
      return {
        questionId: question.id, number: question.number,
        verificationStatus: stimulusIncomplete ? EXAM_ANSWER_STATUSES.INCOMPLETE : EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
        sourceStatus, confidence, stimulusFallback,
        candidates: [`[${rubric.minWords}-${rubric.maxWords} words rubric]`],
        acceptedAlternatives: [], normalization: 'essay-rubric', rawAnswer: null, rubric,
        scorable: false,
        exempt: true,
        exemptionCategory: stimulusIncomplete ? 'missing_stimulus' : 'open_ended_writing_or_speaking',
        ungradeableReason: stimulusIncomplete ? 'stimulus-incomplete' : 'essay-open-ended-exempt',
        reasoning: 'Open-ended writing/speaking prompt is formally exempt from automated objective scoring; an advisory 4-criterion rubric (Task fulfillment 30%, Organization & coherence 25%, Lexical resource 25%, Grammatical range & accuracy 20%) is provided for self-review.',
        sources: [{ kind: hasSourceGuide ? 'transcription-rubric' : 'provisional-rubric', url: record?.source || null, locator: `essay prompt, source line ${question.sourceLine}` }],
        limitations: [...baseLimitations, 'Formally exempt from objective score denominator; advisory 4-criterion heuristic rubric does not replace human examiner marking.'],
        checkedAt: null
      };
    }

    // A question whose stimulus is absent from the archive is not scorable, no
    // matter what the answer section says (issue #79).
    if (stimulusIncomplete) {
      const rejected = matchInfo ? [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))] : [];
      return examUnusableKeyRecord({
        question, record, baseLimitations, stimulusFallback,
        verificationStatus: EXAM_ANSWER_STATUSES.INCOMPLETE,
        reason: 'stimulus-incomplete',
        rawValues: rejected,
        chosen: matchInfo?.entry || null
      });
    }

    // Structural defects that make the item unanswerable are reported, never
    // silently repaired (task: classify leftover anomalies, never invent data).
    const ocrChoppedText = isOcr && question.responseType === 'text' && !matchInfo
      && question.prompt.trim().length < 15
      && !/_{2,}|\(\s*[A-Z]{3,}\s*\)|\?|^[A-Z]{4,}$/.test(question.prompt.trim());
    const structuralDefect = question.flags?.includes('option-overflow') ? 'option-overflow'
      : question.flags?.includes('incomplete-options') ? 'incomplete-options'
      : (question.flags?.includes('ocr-structural-defect') || ocrChoppedText) ? 'ocr-structural-defect'
      : null;
    if (structuralDefect) {
      const rejected = matchInfo ? [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))] : [];
      return examUnusableKeyRecord({
        question, record, baseLimitations, stimulusFallback,
        verificationStatus: EXAM_ANSWER_STATUSES.AMBIGUOUS,
        reason: structuralDefect,
        rawValues: rejected,
        chosen: matchInfo?.entry || null
      });
    }

    if (matchInfo) {
      const chosen = matchInfo.entry;
      const distinctVals = [...new Set(matchInfo.all.map(e => examCleanAnswerValue(e.value)))];
      const parsed = examKeyCandidates(chosen.value, question);
      if (!parsed.candidates.length) {
        return examUnusableKeyRecord({
          question, record, baseLimitations, stimulusFallback,
          verificationStatus: EXAM_ANSWER_STATUSES.INVALID,
          reason: parsed.rejected || 'key-not-an-option',
          rawValues: distinctVals,
          chosen,
          confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW
        });
      }
      const extraAlts = distinctVals.slice(1).flatMap(v => examKeyCandidates(v, question).candidates);
      const ambiguousSource = distinctVals.length > 1;
      let sourceStatus = EXAM_SOURCE_STATUSES.TRANSCRIPTION;
      if (parsed.recovered) sourceStatus = EXAM_SOURCE_STATUSES.RECONSTRUCTED;
      else if (ambiguousSource) sourceStatus = EXAM_SOURCE_STATUSES.AMBIGUOUS;
      else if (isOcr) sourceStatus = EXAM_SOURCE_STATUSES.RECONSTRUCTED;

      let confidence = EXAM_CONFIDENCE_LEVELS.MEDIUM;
      if (isOcr || ambiguousSource || stimulusFallback === 'listening_transcript_fallback' || parsed.recovered) confidence = EXAM_CONFIDENCE_LEVELS.LOW;

      return {
        questionId: question.id, number: question.number,
        verificationStatus: EXAM_ANSWER_STATUSES.TRANSCRIPTION,
        sourceStatus, confidence, stimulusFallback,
        candidates: parsed.candidates,
        acceptedAlternatives: [...new Set([...(parsed.acceptedAlternatives || []), ...extraAlts])],
        normalization: parsed.normalization,
        rawAnswer: chosen.value,
        recoveredFrom: parsed.recovered || null,
        scorable: true,
        exempt: false,
        exemptionCategory: null,
        ungradeableReason: null,
        reasoning: parsed.recovered
          ? `Recovered the option the stored answer text names (${parsed.recovered}) from the source answer line ${chosen.sourceLine}.`
          : `Extracted from source transcription answer key (line ${chosen.sourceLine}).`,
        sources: [{ kind: 'transcription', url: record?.source || null, locator: `answer section, source line ${chosen.sourceLine}` }],
        limitations: ambiguousSource ? [...baseLimitations, 'Multiple source answer candidates were reconciled provisionally.'] : baseLimitations,
        checkedAt: null
      };
    }

    // No source answer: do not accept automatically inferred hints as evidence.
    return examUnusableKeyRecord({
      question, record, baseLimitations, stimulusFallback,
      verificationStatus: EXAM_ANSWER_STATUSES.MISSING,
      reason: 'no-source-answer', rawValues: [], chosen: null
    });
  });
}
export function extractExamAnswerEntries(markdown) { return examAnswerEntries(markdown); }

// The text contract lives in exam/exam-text.js; re-exported here for every existing import site.
export { examNormalizeText } from './exam-text.js';
export function examResponseValues(question, response) {
  if (question.responseType === 'multiple') return Array.isArray(response) ? response : [];
  return typeof response === 'string' ? [response] : [];
}
export function examValidateKeyRecord(question, key) {
  const candidates = Array.isArray(key?.candidates) ? key.candidates.filter(c => typeof c === 'string' && c.trim()) : [];
  if (question?.responseType === 'essay') {
    return candidates.length || key?.rubric ? { ok: true } : { ok: false, reason: 'essay-without-rubric' };
  }
  if (!candidates.length) return { ok: false, reason: 'no-answer-key' };
  if (question?.responseType === 'choice' || question?.responseType === 'multiple') {
    const ids = new Set((question.options || []).map(option => option.id));
    if (!ids.size) return { ok: false, reason: 'question-without-options' };
    return candidates.every(candidate => ids.has(candidate)) ? { ok: true } : { ok: false, reason: 'answer-is-not-an-option' };
  }
  if (question?.responseType === 'true-false') {
    const ids = new Set((question.options || []).map(option => option.id));
    const literals = new Set(['true', 'false', 't', 'f']);
    return candidates.every(candidate => ids.has(candidate) || literals.has(String(candidate).toLowerCase()))
      ? { ok: true } : { ok: false, reason: 'answer-is-not-true-or-false' };
  }
  return { ok: true };
}
export function getQuestionVerification(question, keyRecord = null) {
  const key = keyRecord || question?.answerKey || null;
  const essayRubric = examIsEssayItem(question, key) ? examEssayRubricSpec(question) : null;
  if (!key || !Object.values(EXAM_ANSWER_STATUSES).includes(key.verificationStatus)) {
    return {
      status: question?.responseType === 'essay' ? EXAM_ANSWER_STATUSES.INFERRED : EXAM_ANSWER_STATUSES.MISSING,
      verificationStatus: question?.responseType === 'essay' ? EXAM_ANSWER_STATUSES.INFERRED : EXAM_ANSWER_STATUSES.MISSING,
      sourceStatus: EXAM_SOURCE_STATUSES.INSUFFICIENT,
      confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW,
      stimulusFallback: null,
      candidates: [], acceptedAlternatives: [], normalization: 'none',
      rubric: essayRubric,
      reasoning: 'No answer key record is stored for this item. It is reported as ungraded instead of being scored against a guessed answer.',
      sources: [], limitations: ['No answer key is stored for this item; the item is not scored.'],
      provisional: true, scorable: Boolean(essayRubric), ungradeableReason: essayRubric ? null : 'no-source-answer'
    };
  }
  const status = key.verificationStatus;
  let candidates = Array.isArray(key.candidates) ? key.candidates.filter(c => typeof c === 'string' && c.trim()) : [];
  let acceptedAlternatives = Array.isArray(key.acceptedAlternatives) ? key.acceptedAlternatives : [];
  let normalization = key.normalization || 'case-whitespace';
  let rubric = key.rubric || essayRubric;
  let sourceStatus = key.sourceStatus || (
    status === EXAM_ANSWER_STATUSES.OFFICIAL ? EXAM_SOURCE_STATUSES.OFFICIAL
    : status === EXAM_ANSWER_STATUSES.CROSS_CHECKED ? EXAM_SOURCE_STATUSES.CROSS_CHECKED
    : status === EXAM_ANSWER_STATUSES.CURATED ? EXAM_SOURCE_STATUSES.CURATED
    : status === EXAM_ANSWER_STATUSES.EXEMPT_ESSAY ? EXAM_SOURCE_STATUSES.EXEMPT_ESSAY
    : status === EXAM_ANSWER_STATUSES.USER ? EXAM_SOURCE_STATUSES.USER
    : status === EXAM_ANSWER_STATUSES.AMBIGUOUS ? EXAM_SOURCE_STATUSES.AMBIGUOUS
    : status === EXAM_ANSWER_STATUSES.TRANSCRIPTION ? EXAM_SOURCE_STATUSES.TRANSCRIPTION
    : status === EXAM_ANSWER_STATUSES.INVALID ? EXAM_SOURCE_STATUSES.INVALID
    : status === EXAM_ANSWER_STATUSES.MISSING ? EXAM_SOURCE_STATUSES.INSUFFICIENT
    : EXAM_SOURCE_STATUSES.INFERRED
  );
  let confidence = key.confidence || (
    status === EXAM_ANSWER_STATUSES.OFFICIAL || status === EXAM_ANSWER_STATUSES.CROSS_CHECKED ? EXAM_CONFIDENCE_LEVELS.HIGH
    : status === EXAM_ANSWER_STATUSES.CURATED || status === EXAM_ANSWER_STATUSES.TRANSCRIPTION || status === EXAM_ANSWER_STATUSES.USER ? EXAM_CONFIDENCE_LEVELS.MEDIUM
    : EXAM_CONFIDENCE_LEVELS.LOW
  );
  const hasMissingAudio = Array.isArray(question?.flags) && question.flags.includes('listening-audio-unavailable');
  const limitations = [...(Array.isArray(key.limitations) ? key.limitations : [])];
  if (hasMissingAudio && !limitations.includes('listening-audio-unavailable')) limitations.push('listening-audio-unavailable');
  if (hasMissingAudio && status !== EXAM_ANSWER_STATUSES.USER && key.stimulusFallback !== 'listening_transcript_fallback') {
    if (!key.confidence || confidence === EXAM_CONFIDENCE_LEVELS.HIGH || confidence === EXAM_CONFIDENCE_LEVELS.MEDIUM) {
      confidence = EXAM_CONFIDENCE_LEVELS.VERY_LOW;
    }
  }
  if (key.scorable === false && (status === EXAM_ANSWER_STATUSES.EXEMPT_ESSAY || key.ungradeableReason === 'essay-open-ended-exempt')) {
    return {
      ...key,
      status: EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
      verificationStatus: EXAM_ANSWER_STATUSES.EXEMPT_ESSAY,
      sourceStatus: key.sourceStatus || EXAM_SOURCE_STATUSES.EXEMPT_ESSAY,
      confidence: key.confidence || EXAM_CONFIDENCE_LEVELS.LOW,
      candidates,
      acceptedAlternatives: [],
      normalization: 'essay-rubric',
      rubric,
      reasoning: key.reasoning || 'Open-ended writing/speaking prompt is formally exempt from automated objective scoring.',
      limitations,
      sources: key.sources || [],
      provisional: true,
      scorable: false,
      exempt: true,
      exemptionCategory: key.exemptionCategory || 'open_ended_writing_or_speaking',
      ungradeableReason: 'essay-open-ended-exempt'
    };
  }
  // The stored record must be able to answer the question that carries it.
  // A stale manifest, an entry from another section, or a value that is not an
  // option is reported as unusable instead of grading every option as wrong.
  const validity = key.scorable === false
    ? { ok: false, reason: key.ungradeableReason || 'key-not-an-option' }
    : examValidateKeyRecord(question, { candidates, rubric });
  if (!validity.ok) {
    // Distinguish "the archive has no answer" from "the archive has an answer
    // that cannot be used": both are ungraded, but only the second one holds
    // evidence worth reviewing.
    const missingKey = status === EXAM_ANSWER_STATUSES.MISSING || (key.scorable === false && key.ungradeableReason === 'no-source-answer');
    const unresolvedStatus = status === EXAM_ANSWER_STATUSES.INCOMPLETE ? EXAM_ANSWER_STATUSES.INCOMPLETE
      : status === EXAM_ANSWER_STATUSES.AMBIGUOUS ? EXAM_ANSWER_STATUSES.AMBIGUOUS
      : missingKey ? EXAM_ANSWER_STATUSES.MISSING : EXAM_ANSWER_STATUSES.INVALID;
    const reason = missingKey ? 'no-source-answer' : (key.ungradeableReason || validity.reason);
    const exempt = key.exempt !== undefined ? Boolean(key.exempt) : reason !== 'no-source-answer';
    const exemptionCategory = !exempt ? null
      : key.exemptionCategory || (reason === 'stimulus-incomplete' ? 'missing_stimulus' : 'structural_transcription_defect');
    return {
      ...key,
      status: unresolvedStatus,
      verificationStatus: unresolvedStatus,
      sourceStatus: key.sourceStatus || (missingKey ? EXAM_SOURCE_STATUSES.INSUFFICIENT : EXAM_SOURCE_STATUSES.INVALID),
      confidence: EXAM_CONFIDENCE_LEVELS.VERY_LOW,
      candidates: [], acceptedAlternatives: [], normalization: 'none',
      rubric: examIsEssayItem(question, key) ? rubric : null,
      reasoning: `The stored answer cannot answer this item (${validity.reason}); the item is reported as ungraded instead of being scored.`,
      limitations: [...limitations, `Stored key rejected: ${validity.reason}.`],
      sources: key.sources || [],
      provisional: true, scorable: false,
      exempt,
      exemptionCategory,
      ungradeableReason: reason
    };
  }
  const provisional = status !== EXAM_ANSWER_STATUSES.OFFICIAL || hasMissingAudio;
  return { ...key, status, verificationStatus: status, sourceStatus, confidence, candidates, acceptedAlternatives, normalization, rubric, reasoning: key.reasoning || null, limitations, provisional, scorable: true, exempt: false, exemptionCategory: null, ungradeableReason: null, essayLike: examIsEssayItem(question, key) };
}
export function gradeExamQuestion(question, learnerAnswer, keyRecord = null) {
  const verification = getQuestionVerification(question, keyRecord);
  const base = {
    verificationStatus: verification.status,
    sourceStatus: verification.sourceStatus,
    confidence: verification.confidence,
    stimulusFallback: verification.stimulusFallback || null,
    reasoning: verification.reasoning || null,
    provisional: verification.provisional,
    sources: verification.sources || [],
    limitations: verification.limitations || [],
    candidateAnswer: verification.candidates || [],
    officialAnswer: verification.status === EXAM_ANSWER_STATUSES.OFFICIAL ? verification.candidates : null,
    scorable: verification.scorable !== false,
    exempt: Boolean(verification.exempt),
    exemptionCategory: verification.exemptionCategory || null,
    ungradeableReason: verification.ungradeableReason || null,
    maxCredit: 1
  };
  // A verdict computed against an inferred key is not the same statement as a
  // verdict computed against a transcribed or checked one; every graded result
  // carries that distinction so no surface can print a bare "wrong" for it.
  const answerKeyInferred = verification.status === 'inferred_unverified'
    || verification.sourceStatus === EXAM_SOURCE_STATUSES.INFERRED;
  const answerKeyVerified = verification.status === EXAM_ANSWER_STATUSES.OFFICIAL
    || verification.status === EXAM_ANSWER_STATUSES.CROSS_CHECKED;
  base.answerKeyInferred = answerKeyInferred;
  base.answerKeyVerified = answerKeyVerified;
  const ungraded = reason => ({ ...base, result: 'ungraded', earnedCredit: 0, reason });
  if (!question) return ungraded('invalid-question');
  // An item the app cannot score is reported as ungraded with its reason; it is
  // never scored `incorrect`, because "we cannot tell" and "you are wrong" are
  // different statements (issues #75/#76/#79). Exempt open-ended essays still
  // attach an advisory 4-criterion rubric breakdown when answered.
  if (verification.scorable === false) {
    const reason = verification.ungradeableReason || 'no-usable-key';
    if (examIsEssayItem(question, verification) && typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim())) {
      const evaluated = gradeExamEssayRubric(question, learnerAnswer, verification);
      return {
        ...base,
        result: 'ungraded',
        earnedCredit: 0,
        reason,
        essayVerdict: evaluated.verdict,
        needsReview: true,
        rubricEvaluation: evaluated,
        advisoryRubricEvaluation: evaluated
      };
    }
    return ungraded(reason);
  }
  if (examIsEssayItem(question, verification)) {
    const answered = typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim());
    if (!answered) return ungraded('unanswered');
    if (verification.status === EXAM_ANSWER_STATUSES.USER && verification.candidates?.length && !/^\[.*rubric\]$/i.test(verification.candidates[0])) {
      const numOverride = Number(verification.candidates[0]);
      if (Number.isFinite(numOverride) && numOverride >= 0 && numOverride <= 1) {
        const credit = Math.round(numOverride * 100) / 100;
        return { ...base, result: credit >= 0.6 ? 'correct' : credit >= 0.25 ? 'partial' : 'incorrect', earnedCredit: credit, reason: 'learner-rubric-override' };
      }
      // A number outside 0..1 is not a credit: say so instead of letting the
      // essay text be scored as a template answer against a bad override.
      if (Number.isFinite(numOverride)) return ungraded('invalid-rubric-credit');
    }
    const evaluated = gradeExamEssayRubric(question, learnerAnswer, verification);
    // Off-topic and template responses are never reported as a successful
    // answer, whatever their surface score (issue #78).
    const notAnAnswer = evaluated.verdict === 'template_not_assessable' || evaluated.verdict === 'gibberish' || evaluated.verdict === 'empty';
    const unverifiedTopic = evaluated.verdict === 'topic_not_verified';
    const result = notAnAnswer ? 'incorrect'
      : unverifiedTopic ? 'partial'
      : evaluated.earnedCredit >= EXAM_ESSAY_RUBRIC_THRESHOLDS.correct ? 'correct'
      : evaluated.earnedCredit >= EXAM_ESSAY_RUBRIC_THRESHOLDS.partial ? 'partial' : 'incorrect';
    return {
      ...base,
      result,
      earnedCredit: evaluated.earnedCredit,
      reason: notAnAnswer || unverifiedTopic ? evaluated.reason : 'provisional-essay-rubric',
      confidence: evaluated.confidence || base.confidence,
      essayVerdict: evaluated.verdict,
      needsReview: evaluated.needsReview === true,
      rubricEvaluation: evaluated
    };
  }
  const values = examResponseValues(question, learnerAnswer);
  const answered = question.responseType === 'multiple' ? values.length > 0 : typeof learnerAnswer === 'string' && Boolean(learnerAnswer.trim());
  if (!answered) {
    // A response of the wrong shape (an array for a single-answer item, a string
    // for a multi-select item) is malformed, not missing: the learner is told
    // the response could not be read instead of being told they left it blank.
    const malformed = question.responseType === 'multiple'
      ? learnerAnswer !== undefined && learnerAnswer !== null && !Array.isArray(learnerAnswer)
      : Array.isArray(learnerAnswer);
    return ungraded(malformed ? 'invalid-response' : 'unanswered');
  }
  let correct = false;
  if (question.responseType === 'choice' || question.responseType === 'true-false' || question.responseType === 'multiple') {
    const valid = values.every(v => question.options.some(o => o.id === v));
    if (!valid || new Set(values).size !== values.length) return ungraded('invalid-response');
    const expected = verification.candidates;
    if (question.responseType === 'true-false') {
      // A true/false item has exactly one answer, so a response that supplies
      // both is malformed; `.some()` would otherwise score it correct.
      if (values.length !== 1) return ungraded('invalid-response');
      const map = v => ({ 'choice-T': 'true', 'choice-F': 'false', T: 'true', F: 'false', true: 'true', false: 'false' }[v] || String(v).toLowerCase());
      correct = values.map(map).some(v => expected.map(map).includes(v));
    } else if (question.responseType === 'multiple') {
      if (verification.sourceStatus === EXAM_SOURCE_STATUSES.AMBIGUOUS && values.length === 1) {
        correct = expected.includes(values[0]);
      } else {
        // "Choose two" items carry two or more correct options, so an answer that
        // finds one of them is partly right, not wrong. Credit is the share of
        // the key the learner actually selected; picking a distractor as well
        // costs that share (it can never exceed 1) but is not treated as zero.
        const got = [...new Set(values)];
        const want = [...new Set(expected)];
        const matched = got.filter(value => want.includes(value)).length;
        let credit = want.length ? matched / want.length : 0;
        // Selecting every option must not earn full credit: when the response
        // carries more choices than the key, the share of the response that is
        // right caps the credit as well.
        if (got.length > want.length) credit = Math.min(credit, matched / got.length);
        credit = Math.round(credit * 100) / 100;
        if (matched === want.length && got.length === want.length) {
          return { ...base, result: 'correct', earnedCredit: 1, reason: 'matches-key' };
        }
        if (credit > 0) {
          return {
            ...base, result: 'partial', earnedCredit: credit,
            reason: `partial-multi-select ${matched}/${want.length}`
          };
        }
        return { ...base, result: 'incorrect', earnedCredit: 0, reason: 'does-not-match-key' };
      }
    } else {
      correct = expected.includes(values[0]);
    }
  } else {
    const contract = verification.normalization || 'case-whitespace';
    const got = examNormalizeText(learnerAnswer, contract);
    const accepted = [...verification.candidates, ...(verification.acceptedAlternatives || [])].map(v => examNormalizeText(v, contract));
    correct = Boolean(got) && accepted.includes(got);
  }
  return { ...base, result: correct ? 'correct' : 'incorrect', earnedCredit: correct ? 1 : 0, reason: correct ? 'matches-key' : 'does-not-match-key' };
}
// `ownerOf` (optional) maps a question id to the archive paper that owns it. A mock assembles items
// from several papers, and a learner's correction is stored under the paper it was made on, so each
// item must be matched against its own source paper, not the synthetic mock id.
export function examApplyCorrections(keys, corrections, examId, ownerOf = null) {
  const map = new Map((keys || []).map(k => [k.questionId, k]));
  for (const correction of corrections || []) {
    const owner = ownerOf?.get(correction.questionId) ?? examId;
    if (correction.examId !== owner || !map.has(correction.questionId)) continue;
    const previous = map.get(correction.questionId);
    const supplied = Array.isArray(correction.candidates) && correction.candidates.some(candidate => typeof candidate === 'string' && candidate.trim());
    // A figure/audio the archive does not hold still blocks scoring: a correct
    // answer cannot be checked against a stimulus the learner cannot see. Any
    // other missing key becomes usable once the learner supplies the answer.
    const stimulusBlocked = Boolean(previous?.stimulusFallback) && previous.stimulusFallback !== 'listening_transcript_fallback';
    const restoresKey = Boolean(supplied) && !stimulusBlocked;
    map.set(correction.questionId, {
      ...previous, ...correction,
      scorable: restoresKey ? true : Boolean(previous?.scorable),
      // A correction cannot buy a stimulus the archive does not hold, so the
      // reason has to say so instead of blaming a missing answer.
      ungradeableReason: restoresKey ? null : (stimulusBlocked ? 'stimulus-incomplete' : previous?.ungradeableReason || null),
      verificationStatus: EXAM_ANSWER_STATUSES.USER,
      sourceStatus: EXAM_SOURCE_STATUSES.USER,
      confidence: EXAM_CONFIDENCE_LEVELS.MEDIUM,
      sources: [{ kind: 'user-correction', locator: correction.note || 'learner review', url: null }],
      limitations: ['User-provided correction; not official verification.']
    });
  }
  return [...map.values()];
}
export function scoreExamSession(session, keys = [], corrections = [], examId = session?.examId || '', ownerOf = null) {
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const keyMap = new Map(examApplyCorrections(keys, corrections, examId, ownerOf).map(k => [k.questionId, k]));
  const seen = new Set(); const results = [];
  const summary = {
    // Mutually consistent populations. `total` is every parsed item;
    // `scorableTotal` is the grading denominator; an answered item that cannot be
    // graded is counted as answered AND ungradeable, never as unanswered and
    // never as an incorrect answer.
    total: questions.length, answered: 0, answeredScorable: 0, answeredUngradeable: 0,
    unanswered: 0, unanswerable: 0, invalidResponses: 0, graded: 0, correct: 0, partial: 0, incorrect: 0,
    incorrectKeyed: 0, incorrectInferred: 0,
    // `denominator` counts only the items this app can actually score. Items
    // without a usable key or without their stimulus are reported separately as
    // `ungradeable`, never folded into a 100% denominator (issues #75/#76/#79).
    scorableTotal: 0, ungradeable: 0, stimulusIncomplete: 0, coveragePercentage: null,
    earnedPoints: 0, denominator: 0, percentage: null, scale10: null, completionPercentage: null,
    provisional: 0, ungraded: 0, needsReview: 0, officialScore: null, scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    verification: {}, confidence: { HIGH: 0, MEDIUM: 0, LOW: 0, VERY_LOW: 0 }, sourceStatus: {},
    exemptionCategories: { missing_stimulus: 0, open_ended_writing_or_speaking: 0, structural_transcription_defect: 0 }
  };
  let earnedSum = 0;
  for (const question of questions) {
    if (!question || seen.has(question.id)) { results.push({ questionId: question?.id || null, result: 'ungraded', earnedCredit: 0, reason: 'duplicate-or-invalid-question', scorable: false }); summary.ungraded += 1; summary.ungradeable += 1; continue; }
    seen.add(question.id);
    const response = session.responses?.[question.id];
    const keyRecord = keyMap.get(question.id);
    const grade = gradeExamQuestion(question, response, keyRecord);
    if (grade.scorable === false) {
      summary.ungradeable += 1;
      if (grade.stimulusFallback) summary.stimulusIncomplete += 1;
      const exCat = grade.exemptionCategory || keyRecord?.exemptionCategory;
      if (exCat && Object.prototype.hasOwnProperty.call(summary.exemptionCategories, exCat)) {
        summary.exemptionCategories[exCat] += 1;
      }
    } else {
      summary.scorableTotal += 1;
    }
    if (grade.needsReview) summary.needsReview += 1;
    const answered = question.responseType === 'multiple'
      ? Array.isArray(response) && response.length > 0 && response.every(v => question.options.some(o => o.id === v))
      : typeof response === 'string' && Boolean(response.trim()) && (question.responseType === 'text' || question.responseType === 'essay' || question.options.some(o => o.id === response));
    if (answered) {
      summary.answered += 1;
      if (grade.scorable === false) summary.answeredUngradeable += 1;
      else summary.answeredScorable += 1;
    }
    if (grade.result === 'ungraded' && grade.reason === 'invalid-response') summary.invalidResponses += 1;
    if (grade.provisional) summary.provisional += 1;
    if (grade.result === 'correct' || grade.result === 'partial' || grade.result === 'incorrect') {
      summary.graded += 1;
      summary[grade.result] += 1;
      if (grade.result === 'incorrect') {
        if (grade.answerKeyInferred) summary.incorrectInferred += 1; else summary.incorrectKeyed += 1;
      }
      earnedSum += Number(grade.earnedCredit || 0);
    } else {
      summary.ungraded += 1;
    }
    summary.verification[grade.verificationStatus] = (summary.verification[grade.verificationStatus] || 0) + 1;
    if (grade.confidence) summary.confidence[grade.confidence] = (summary.confidence[grade.confidence] || 0) + 1;
    if (grade.sourceStatus) summary.sourceStatus[grade.sourceStatus] = (summary.sourceStatus[grade.sourceStatus] || 0) + 1;
    results.push({ questionId: question.id, ...grade, answered });
  }
  summary.denominator = summary.scorableTotal;
  // "Unanswered" means a scorable item the learner left blank — the only blank
  // count they can act on. Items that can never be graded are reported as
  // `unanswerable` instead of inflating this number.
  summary.unanswered = Math.max(0, summary.scorableTotal - summary.answeredScorable);
  summary.unanswerable = Math.max(0, summary.ungradeable - summary.answeredUngradeable);
  summary.earnedPoints = Math.round(earnedSum * 100) / 100;
  summary.percentage = summary.scorableTotal > 0 ? Math.round((summary.earnedPoints / summary.scorableTotal) * 1000) / 10 : null;
  summary.scale10 = summary.scorableTotal > 0 ? Math.round((summary.earnedPoints / summary.scorableTotal) * 1000) / 100 : null;
  // Completion of the part that can be graded. It replaces the old
  // `answeredPercentage`, which divided earned points by *every* answer and so
  // printed 0 % for a learner who answered only ungradeable items.
  summary.completionPercentage = summary.scorableTotal > 0
    ? Math.round((summary.answeredScorable / summary.scorableTotal) * 1000) / 10 : null;
  // Accuracy over the responses that could actually be graded. An answered item
  // the archive cannot score is not a wrong answer, so it never lowers this.
  summary.gradedPercentage = summary.graded > 0 ? Math.round((summary.earnedPoints / summary.graded) * 1000) / 10 : null;
  summary.coveragePercentage = summary.total > 0 ? Math.round((summary.scorableTotal / summary.total) * 1000) / 10 : null;
  summary.provisionalResult = summary.provisional > 0;
  return { summary, results };
}
export function summarizeExamPractice(session) {
  const questions = Array.isArray(session?.questions) ? session.questions : [];
  const answered = questions.filter(q => examPracticeQuestionAnswered(session, q)).length;
  return { total: questions.length, answered, unanswered: questions.length - answered };
}
export function createExamPracticeSession(examId, questions, now = Date.now(), clock = null) {
  if (!examId || !Array.isArray(questions) || !questions.length) return null;
  const ids = questions.map(q => q?.id);
  if (ids.some(id => typeof id !== 'string' || !id) || new Set(ids).size !== ids.length) return null;
  // The clock is validated on the way in, never trusted: a caller that passes a hostile or malformed
  // object gets an untimed session rather than a session whose deadline can be forged.
  const validated = sanitizeExamClock(clock);
  return { id: String(examId), examId: String(examId), schemaVersion: EXAM_RESULT_SCHEMA_VERSION,
    questions: questions.map(q => ({ ...q, options: [...(q.options || [])] })), responses: Object.create(null),
    status: 'in-progress', submittedAt: null, currentIndex: 0, view: 'question', createdAt: now, startedAt: now,
    clock: validated };
}
export function recordExamPracticeResponse(session, questionId, response) {
  if (!session || session.status !== 'in-progress') return false;
  const question = session.questions.find(item => item.id === questionId);
  if (!question) return false;
  if (question.responseType === 'multiple') {
    if (!Array.isArray(response) || response.length > question.options.length || response.some(v => typeof v !== 'string' || !question.options.some(o => o.id === v)) || new Set(response).size !== response.length) return false;
    session.responses[questionId] = [...response]; return true;
  }
  if (typeof response !== 'string' || response.length > 20000) return false;
  if (['choice', 'true-false'].includes(question.responseType) && !question.options.some(o => o.id === response)) return false;
  session.responses[questionId] = response; return true;
}
export function submitExamPractice(session, now = Date.now()) {
  if (!session || session.status !== 'in-progress' || !Number.isFinite(now) || now < 0) return null;
  session.status = 'submitted'; session.submittedAt = now;
  // Freeze the clock at submission. A submitted attempt that still reports `running: true` would let a
  // late tick (the interval is cleared asynchronously) move a displayed number on a finished result.
  if (session.clock) {
    session.elapsedSeconds = examClockElapsed(session.clock, now);
    session.clock = { ...session.clock, pausedAt: session.clock.pausedAt ?? now };
  }
  return summarizeExamPractice(session);
}
export function examPracticeQuestionAnswered(session, question) {
  if (!session || !question) return false;
  const response = session.responses?.[question.id];
  if (question.responseType === 'multiple') return Array.isArray(response) && response.length > 0 && response.every(v => question.options.some(o => o.id === v));
  if (question.responseType === 'choice' || question.responseType === 'true-false') return question.options.some(o => o.id === response);
  return typeof response === 'string' && Boolean(response.trim());
}
export function examPracticeResponseLabel(session, question) {
  const response = session.responses?.[question.id];
  if (question.responseType === 'multiple') return Array.isArray(response) ? response.map(id => question.options.find(o => o.id === id)).filter(Boolean).map(o => `${o.label}. ${o.text}`).join('; ') : '';
  if (question.responseType === 'choice' || question.responseType === 'true-false') {
    const opt = question.options.find(o => o.id === response);
    return opt ? `${opt.label}. ${opt.text}` : '';
  }
  return typeof response === 'string' ? response : '';
}
export function buildExamResultJson(session, record, keys = [], corrections = [], { now = Date.now(), appVersion = APP_VERSION, id = null } = {}) {
  if (!session || session.status !== 'submitted' || !record) throw new Error('Cần phiên luyện đề đã nộp và bản đề để tạo kết quả.');
  const scored = scoreExamSession(session, keys, corrections, record.id);
  return {
    app: 'Chuyên Anh', version: appVersion, schemaVersion: EXAM_RESULT_SCHEMA_VERSION,
    exam: { id: record.id, year: record.year, province: record.province, unit: record.unit, unitLabel: record.unitLabel, contentSha256: record.contentSha256 },
    attempt: { id: id || `attempt-${session.examId}-${session.submittedAt}`, startedAt: session.startedAt || session.createdAt || now, submittedAt: session.submittedAt || now, status: 'submitted', gradingPolicy: 'scorable-only-v2', officialScore: false },
    scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    summary: scored.summary,
    questions: session.questions.map(q => ({ id: q.id, number: Number.isInteger(q.number) ? q.number : null, section: typeof q.section === 'string' ? q.section : null, prompt: q.prompt, responseType: q.responseType, options: (q.options || []).map(o => ({ id: o.id, label: o.label, text: o.text })), flags: q.flags || [], response: session.responses?.[q.id] ?? null })),
    results: scored.results,
    answerKeys: examApplyCorrections(keys, corrections, record.id),
    provenance: { source: record.source, contentSha256: record.contentSha256, quality: record.quality, note: 'Application-calculated provisional practice score over the scorable items only; NOT an official exam score. Open-ended writing/speaking prompts (with advisory 4-criterion rubrics), items missing their original picture/audio, and OCR-damaged items are formally exempt from the objective score denominator. Unanswered scorable items count as 0. Source-transcribed keys, curated domain-verified keys, and transcript-fallback listening items carry explicit sourceStatus, confidence and review disclosures.' }
  };
}
export function examResultFilename(result) {
  const safe = String(result.exam?.id || 'exam').replace(/[^a-z0-9-]/gi, '-');
  const date = new Date(result.attempt.submittedAt).toISOString().slice(0, 10);
  return `ket-qua-${safe}-${date}.json`;
}

// The single definition of a storable paper key, shared by the writer and the
// validator so the two can never disagree about what is storable.
export const EXAM_PAPER_KEY_RE = /^[^\s@]{1,300}@[a-f0-9]{64}$/;
export function examPaperKey(examId, contentSha256) { return `${examId}@${contentSha256}`; }
// One definition of "how long a user correction may be", used by the input
// guard, the parser, the model and the stored-history validator. Length is
// counted in Unicode code points, not UTF-16 units: a Vietnamese or emoji answer
// of 1,000 visible characters is 1,000 characters, and a `maxlength` attribute
// (which counts UTF-16 units) would silently refuse a legitimate 600-emoji
// answer while accepting 1,000 characters of a text that renders twice as long.
export const EXAM_CORRECTION_CANDIDATE_LIMIT = 1000;
export function examCorrectionLength(value) { return [...String(value ?? '')].length; }
export function examCorrectionExceedsLimit(value, limit = EXAM_CORRECTION_CANDIDATE_LIMIT) {
  return examCorrectionLength(value) > limit;
}
export function examClone(value) { return JSON.parse(JSON.stringify(value)); }
// Snapshot equality must not depend on property order. A paper that was exported,
// re-saved by a tool or restored from another device can carry the same questions
// and keys in a different key order; `JSON.stringify` would call that a conflict
// and the learner's own attempt would be refused for being formatted differently.
export function examCanonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(examCanonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${examCanonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}
// Retention keeps the newest attempts, so it must act on submission time and not
// on array position: an imported history can put a record first (a device whose
// clock runs ahead writes a later `submittedAt`), and a positional trim then
// discards the newest attempt while keeping older ones. The sort is stable.
export function examOrderAttempts(attempts) {
  return attempts
    .map((attempt, index) => ({ attempt, index }))
    .sort((a, b) => (a.attempt.submittedAt - b.attempt.submittedAt) || (a.index - b.index))
    .map(entry => entry.attempt);
}
// What makes two records "the same attempt" for a merge is what the learner did:
// the paper, the responses and when they were submitted. `summary` and
// `questionResults` are derived from the responses and the corrections in force,
// so they are the *result* of an attempt, not its identity. Comparing them made a
// corrected attempt and its uncorrected copy look like two attempts with one id,
// so a learner who corrected a key on one device could no longer import their
// history on another: `conflicting-attempt`.
export function examAttemptIdentity(attempt) {
  return examCanonicalJson({
    id: attempt?.id, paperKey: attempt?.paperKey, examId: attempt?.examId,
    startedAt: attempt?.startedAt, submittedAt: attempt?.submittedAt, responses: attempt?.responses
  });
}
// Deleted records are remembered, not forgotten. A tab that booted before another
// tab deleted an attempt still holds that attempt in its in-memory history and
// would merge it back as "a record this tab has never seen". A tombstone is the
// only record that can distinguish "another tab added this" from "another tab
// removed this", because both look identical from the stale tab's snapshot.
// Tombstones are ids plus a timestamp, bounded so they cannot grow without limit;
// `generation` counts whole-history clears so a reader can tell that the store was
// deliberately emptied rather than never written.
export const EXAM_TOMBSTONE_LIMIT = 500;
export function emptyExamResultHistory() {
  return { schemaVersion: EXAM_HISTORY_SCHEMA_VERSION, attempts: [], papers: {}, corrections: [], generation: 0, tombstones: { attempts: [], corrections: [] } };
}
export function examTombstoneIds(list) {
  return new Set((Array.isArray(list) ? list : []).map(entry => (typeof entry === 'string' ? entry : entry?.id)).filter(id => typeof id === 'string'));
}
export function examAddTombstones(history, { attempts = [], corrections = [], at = Date.now() } = {}) {
  const bag = history.tombstones || (history.tombstones = { attempts: [], corrections: [] });
  for (const [field, ids] of [['attempts', attempts], ['corrections', corrections]]) {
    const known = examTombstoneIds(bag[field]);
    for (const id of ids) if (typeof id === 'string' && !known.has(id)) { bag[field].push({ id, at }); known.add(id); }
    // Newest kept when the window overflows: an old tombstone only protects a
    // record nobody has held in memory for hundreds of deletions.
    if (bag[field].length > EXAM_TOMBSTONE_LIMIT) bag[field] = bag[field].slice(-EXAM_TOMBSTONE_LIMIT);
  }
  return history;
}
// Retention and tombstone compaction, in one place because three paths (add,
// merge, persist) all enforce the same window. Keeping 500 tombstones for 50
// retained attempts means the tombstone list would outgrow the history itself.
export function examPruneRetention(history) {
  history.attempts = examOrderAttempts(history.attempts || []);
  if (history.attempts.length > EXAM_RESULT_HISTORY_LIMIT) history.attempts = history.attempts.slice(-EXAM_RESULT_HISTORY_LIMIT);
  const usedPapers = new Set(history.attempts.map(attempt => attempt.paperKey));
  for (const key of Object.keys(history.papers || {})) if (!usedPapers.has(key)) delete history.papers[key];
  examPruneCorrections(history);
  const limit = Math.max(EXAM_TOMBSTONE_LIMIT, history.attempts.length * 4);
  for (const field of ['attempts', 'corrections']) {
    const bag = history.tombstones?.[field];
    if (Array.isArray(bag) && bag.length > limit) history.tombstones[field] = bag.slice(-limit);
  }
  return history;
}
export function examAbsorbTombstones(target, source) {
  const bag = source?.tombstones;
  if (!bag) return target;
  examAddTombstones(target, { attempts: [...examTombstoneIds(bag.attempts)], corrections: [...examTombstoneIds(bag.corrections)] });
  target.generation = Math.max(Number(target.generation) || 0, Number(source.generation) || 0);
  return target;
}
// A record another tab deleted is not re-added by a stale tab, and the deletions
// the caller itself intends are carried forward. This is applied to the caller's
// own `next` as well as to the unseen records: a tab that never saw the Clear
// still lists the cleared attempts in its in-memory history.
export function examApplyTombstones(history, tombstones) {
  const goneAttempts = examTombstoneIds(tombstones?.attempts);
  const goneCorrections = examTombstoneIds(tombstones?.corrections);
  if (!goneAttempts.size && !goneCorrections.size) return history;
  history.attempts = (history.attempts || []).filter(attempt => !goneAttempts.has(attempt?.id));
  history.corrections = (history.corrections || []).filter(correction => !goneCorrections.has(correction?.id));
  return history;
}
export function examPruneCorrections(history) {
  if (!history.papers) history.papers = {};
  if (!Array.isArray(history.corrections)) history.corrections = [];
  const targets = new Set();
  for (const paper of Object.values(history.papers)) for (const key of paper.baseKeys || []) targets.add(`${paper.examId}\u001f${key.questionId}`);
  history.corrections = (history.corrections || []).filter(correction => targets.has(`${correction.examId}\u001f${correction.questionId}`));
  return history;
}
export function examStoredQuestionResults(results) {
  return results.map(r => ({
    questionId: r.questionId, result: r.result, earnedCredit: Number(r.earnedCredit || 0),
    provisional: Boolean(r.provisional), verificationStatus: r.verificationStatus,
    sourceStatus: r.sourceStatus || null, confidence: r.confidence || null
  }));
}
export function createExamResultRecord(session, record, keys = [], { now = Date.now(), id = null } = {}) {
  if (!session || session.status !== 'submitted' || !record?.contentSha256) throw new Error('Invalid submitted exam result.');
  const paperKey = examPaperKey(record.id, record.contentSha256);
  // The stored key must be one the importer will accept again. `examPaperKey`
  // joins id and hash with `@`, and the validator allows no `@` inside the id, so
  // an id that contains one produced a record that could never be saved or
  // re-imported - the learner was told to "download the JSON", and that file was
  // rejected too. Refusing it here fails at the only point where the promise is
  // still true: nothing has been reported as saved yet.
  if (!EXAM_PAPER_KEY_RE.test(paperKey)) throw new Error('Invalid exam paper key.');
  // Keep the snapshot self-consistent: a key for a question the session never
  // contained would be stored and then rejected by the import validator, which
  // would make the learner's own export unrestorable. Only the questions in this
  // session can be graded anyway.
  const sessionQuestions = session.questions || [];
  const snapshotKeys = keys.filter(key => sessionQuestions.some(q => q.id === key.questionId));
  const scored = scoreExamSession(session, keys, [], record.id);
  return {
    id: id || `attempt-${examStableHash(`${record.id}:${session.submittedAt}:${JSON.stringify(session.responses)}`)}`,
    paperKey, examId: record.id, startedAt: session.startedAt || session.createdAt || now, submittedAt: session.submittedAt || now,
    responses: examClone(session.responses), scoringRuleVersion: EXAM_SCORING_RULE_VERSION,
    summary: scored.summary, questionResults: examStoredQuestionResults(scored.results),
    paper: { id: paperKey, examId: record.id, contentSha256: record.contentSha256,
      metadata: { year: record.year, province: record.province, unit: record.unit, unitLabel: record.unitLabel, source: record.source, quality: record.quality },
      questions: examClone(sessionQuestions), baseKeys: examClone(snapshotKeys) }
  };
}
export function examResultAttemptScore(history, attempt) {
  const paper = history.papers[attempt.paperKey];
  if (!paper) return null;
  return scoreExamSession({ examId: attempt.examId, questions: paper.questions, responses: attempt.responses }, paper.baseKeys, history.corrections, attempt.examId);
}
export function examRecomputeResultHistory(history) {
  const next = examClone(history);
  for (const attempt of next.attempts) {
    const scored = examResultAttemptScore(next, attempt);
    if (!scored) throw new Error('Missing paper snapshot.');
    attempt.scoringRuleVersion = EXAM_SCORING_RULE_VERSION;
    attempt.summary = scored.summary;
    attempt.questionResults = examStoredQuestionResults(scored.results);
  }
  return next;
}
export function addExamResult(history, attempt) {
  const next = examClone(history || emptyExamResultHistory());
  if (!attempt?.paper || attempt.paper.id !== attempt.paperKey) throw new Error('Invalid exam paper snapshot.');
  // Same rule as `createExamResultRecord`: a history that holds a key the
  // importer cannot validate is a history whose own export cannot be read back.
  // Refusing here keeps the model's promise - anything the app can build, the app
  // can also import - instead of letting the failure surface only at re-import.
  if (!EXAM_PAPER_KEY_RE.test(attempt.paperKey)) throw new Error('Invalid exam paper key.');
  if (next.attempts.some(a => a.id === attempt.id)) return next;
  const { paper, ...stored } = examClone(attempt);
  // One paper key covers every attempt of the same archive, so the snapshot that
  // was registered first is the only one that can score its attempts. Replacing
  // it with a different question set leaves the earlier answers pointing at items
  // the paper no longer holds: the history then fails its own validator and the
  // save silently drops every attempt, so the conflict has to fail loudly here.
  const known = next.papers[paper.id];
  if (known && examCanonicalJson(known) !== examCanonicalJson(paper)) throw new Error('Conflicting exam paper snapshot.');
  next.papers[paper.id] = paper;
  next.attempts = [...next.attempts, stored];
  examPruneRetention(next);
  return examRecomputeResultHistory(next);
}
/**
 * Parse what the learner typed into the correction box.
 *
 * The item is "essay-like" when the curated exemption says so, not when the
 * protected parser happened to type it `essay`: `2022/ha-noi/so` Q51 is a
 * 250-word essay prompt typed `text`, and its correction box promises 0..1
 * rubric credit. Parsing it as free text stored "0.75" as an answer string and
 * the item was then graded `incorrect` against the learner's own essay.
 */
/**
 * The individual answers a correction input carries, before any length decision.
 *
 * The limit is per *answer*, not per field: a text item accepts
 * `answer; alternative; alternative`, and checking the whole field refused two
 * perfectly valid 700-character answers as one 1,401-character input (CodeRabbit,
 * PR #85). Splitting first is what makes the rule the same in the parser, the
 * validator and the stored-history check.
 */
export function examCorrectionAnswerParts(question, input, keyRecord = null) {
  const text = String(input ?? '').trim();
  if (!question || !text) return [];
  if (question.responseType === 'choice' || question.responseType === 'multiple') {
    return text.split(/[,;\s]+/).map(part => part.trim()).filter(Boolean);
  }
  if (question.responseType === 'true-false') return [text];
  if (examIsEssayItem(question, keyRecord || question.answerKey || null)) return [text];
  return text.split(/\s*;\s*/).map(part => part.trim()).filter(Boolean);
}
/** The first part of this input that breaks the per-answer limit, or `undefined`. */
export function examCorrectionOverLimitPart(question, input, keyRecord = null) {
  return examCorrectionAnswerParts(question, input, keyRecord).find(part => examCorrectionExceedsLimit(part));
}
/**
 * What the correction input should hold after an edit: the previous value when the
 * new one breaks the per-answer limit, the new value otherwise.
 *
 * This is the input boundary, expressed as a pure function so it can be tested
 * without a DOM. The previous handler removed trailing whitespace and kept the
 * over-limit text in the field, so typing or pasting past the limit left text the
 * save would refuse - the "the input enforces it" claim was not true of the code
 * (Copilot, PR #85). Returning the previous value is what makes the refusal a
 * refusal, and it keeps the last valid text instead of discarding the learner's
 * whole answer.
 */
export function examCorrectionAcceptedInput(question, nextValue, previousValue, keyRecord = null) {
  return examCorrectionOverLimitPart(question, nextValue, keyRecord) === undefined ? nextValue : previousValue;
}
/**
 * What a refused edit restores to.
 *
 * `lastValid` is only recorded for values that pass the limit, so a *preloaded*
 * legacy over-limit correction is never in it. Falling back to `''` erased the
 * learner's whole answer on the first over-limit keystroke; the rendered value
 * (`defaultValue`) is the honest fallback (CodeRabbit, PR #85, second review).
 */
export function examCorrectionRestoreValue(lastValid, renderedValue) {
  return lastValid ?? renderedValue ?? '';
}
