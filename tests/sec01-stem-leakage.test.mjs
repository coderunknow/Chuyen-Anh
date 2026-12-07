// SEC-01: stem-specific leakage check for exam questions.
//
// Boundary (src/app/exam/answer-keys.js):
//   parseExamQuestions -> draft.parts collects the non-option lines after a question marker
//   -> examQuestionFromDraft sets prompt (the stem)
//   -> exam-view.js renders escapeHtml(question.prompt) as the stem heading
//      (#exam-current-question-heading).
// An answer-key line in a question segment is not question text. It must not reach the stem,
// and it must not extend the text of the last option. The forms below are the ones the parser
// used to copy into the stem (found by SEC-01 review, fixed by examIsAnswerKeyLine and the
// trailing-key strip in examQuestionFromDraft).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseExamQuestions } from '../src/app/exam/answer-keys.js';

const OPTIONS = 'A. go\nB. goes\nC. going\nD. gone';
const STEM = 'She ___ to school every day.';
const stemOf = (markdown, id = 'sec01-stem') => parseExamQuestions(markdown, id);

// Answer-key forms placed between a stem and its options.
const KEY_BEFORE_OPTIONS = [
  'Answer: B',
  'Key: B',
  'Correct answer: B',
  'ANSWER B',
  '(B)',
  'Đáp án: B',
  'Đáp án B',
  '→ B',
];

// One literal test() per key form, not a loop: the readiness consistency guard
// (tests/test_ci_gate_coverage.py) counts declared tests statically and would
// otherwise see one declaration for eight run cases.
function assertStemClean(key) {
  const [q] = stemOf(`Question 1. ${STEM}\n${key}\n${OPTIONS}`);
  assert.ok(q, 'the item is parsed');
  assert.equal(q.prompt, STEM, `the stem must be exactly the question text, got: ${JSON.stringify(q.prompt)}`);
  assert.equal(/\b(?:answer|key|correct|đáp án)\b|→/i.test(q.prompt), false, 'no answer-key token in the stem');
  assert.equal(/\b[A-D]\b/.test(q.prompt.replace(/___/g, '')), false, 'no bare option letter in the stem');
}

test(`adversarial: "${KEY_BEFORE_OPTIONS[0]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[0]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[1]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[1]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[2]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[2]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[3]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[3]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[4]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[4]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[5]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[5]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[6]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[6]));
test(`adversarial: "${KEY_BEFORE_OPTIONS[7]}" between stem and options must not enter the stem`, () => assertStemClean(KEY_BEFORE_OPTIONS[7]));

test('adversarial: a key at the end of the stem line ("… Answer: B") does not enter the stem', () => {
  const [q] = stemOf(`Question 1. ${STEM} Answer: B\n${OPTIONS}`);
  assert.equal(q.prompt, STEM);
});

test('adversarial: an answer line after the options does not extend the last option', () => {
  const [q] = stemOf(`Question 1. ${STEM}\n${OPTIONS}\nanswer: b`);
  assert.equal(q.prompt, STEM);
  assert.deepEqual(q.options.map(o => o.text), ['go', 'goes', 'going', 'gone'], 'the options are unchanged');
});

test('negative control: a clean stem and its options are reproduced exactly', () => {
  const [q] = stemOf(`Question 1. ${STEM}\n${OPTIONS}`);
  assert.equal(q.prompt, STEM);
  assert.deepEqual(q.options.map(o => `${o.label}=${o.text}`), ['A=go', 'B=goes', 'C=going', 'D=gone']);
});

test('negative control: a legitimate stem containing the word "Answer" is kept intact', () => {
  const stem = 'Answer the question: she ___ to school every day.';
  const [q] = stemOf(`Question 1. ${stem}\n${OPTIONS}`);
  assert.equal(q.prompt, stem, 'the word "Answer" in ordinary stem text must not be stripped');
});

test('negative control: a stem that uses the word "answer" before a letter is kept intact', () => {
  const stem = 'She gave the answer B to the teacher.';
  const [q] = stemOf(`Question 1. ${stem}\n${OPTIONS}`);
  assert.equal(q.prompt, stem);
});

test('negative control: an answer line after the options never reaches the stem', () => {
  const [q] = stemOf(`Question 1. ${STEM}\n${OPTIONS}\nAnswer: B`);
  assert.equal(q.prompt, STEM);
  assert.deepEqual(q.options.map(o => o.text), ['go', 'goes', 'going', 'gone'], 'the options are unchanged');
});

test('negative control: a key line in question 1 does not leak into the stem of question 2', () => {
  const md = [
    `Question 1. ${STEM}`,
    'Answer: B',
    OPTIONS,
    'Question 2. He ___ his homework yesterday.',
    OPTIONS,
  ].join('\n');
  const [q1, q2] = stemOf(md);
  assert.equal(q2.number, 2);
  assert.equal(q2.prompt, 'He ___ his homework yesterday.', 'question 2 stem is clean');
  assert.equal(q1.number, 1);
});

test('the stem heading renders only the escaped question prompt', async () => {
  const source = await readFile(new URL('../src/app/exam/exam-view.js', import.meta.url), 'utf8');
  assert.ok(
    source.includes('id="exam-current-question-heading" tabindex="-1"><span class="exam-question-source">${escapeHtml(question.prompt)}</span></h3>'),
    'the stem heading interpolates question.prompt through escapeHtml and nothing else',
  );
});

// Continuation line that ends in a key clause, glued to the last option's wording.
test('adversarial: a continuation line ending in a key clause ("gone answer: b") does not extend the last option', () => {
  const [q] = stemOf(`Question 1. ${STEM}\nA. go\nB. goes\nC. going\nD. gone\ngone answer: b`);
  assert.equal(q.options.at(-1).text, 'gone');
});

// Negative control: an option whose own wording contains "answer" is not a key.
test('negative control: an option wording that contains "answer" with no key letter is kept', () => {
  const [q] = stemOf(`Question 1. ${STEM}\nA. go\nB. goes\nC. going\nD. the right answer`);
  assert.equal(q.options.at(-1).text, 'the right answer');
});

// Bare-letter continuation (decision, corpus-based). Scan of all 106 archived papers (6,708 questions)
// with the shipped parser: 178 standalone letter lines; 3 directly follow an option line and all 3 are option
// labels, not continuation keys; 0 papers carry a bare key after the last option. A bare letter is therefore
// kept as option wording. Only a keyed clause (answer/key/đáp án + letter) is stripped.
test('bare-letter decision: a trailing bare letter that is part of option wording is kept', () => {
  const [q] = stemOf(`Question 1. ${STEM}\nA. go\nB. goes\nC. going\nD. gone b`);
  assert.equal(q.options.at(-1).text, 'gone b');
});

test('bare-letter decision: a keyed clause with the same letter is still stripped', () => {
  const [q] = stemOf(`Question 1. ${STEM}\nA. go\nB. goes\nC. going\nD. gone\ngone answer: b`);
  assert.equal(q.options.at(-1).text, 'gone');
});
