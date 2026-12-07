// SEC-01: stem-specific leakage check for exam questions.
//
// Boundary traced (src/app/exam/answer-keys.js):
//   parseExamQuestions -> draft.parts collects every non-option line after a
//   question marker -> examQuestionFromDraft sets prompt = examPlain(parts.join(' '))
//   -> exam-view.js renders escapeHtml(question.prompt) as the stem heading
//   (#exam-current-question-heading).
// Anything in the question segment that is not an option therefore becomes stem
// text. A key line placed between a stem and its options (e.g. "Answer: B")
// is not an option and is not an answer-key heading, so it reaches the stem.
//
// Adversarial cases are marked `todo`: they record a known open defect in SEC-01
// and run without failing the suite. Negative controls must pass now. Fixing the
// parser should turn the todo cases green and then the todo markers can go.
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

const DEFECT = 'SEC-01 open: answer-key line between stem and options enters the rendered stem (answer-keys.js draft.parts)';

for (const key of KEY_BEFORE_OPTIONS) {
  test(`adversarial: "${key}" between stem and options must not enter the stem`, { todo: DEFECT }, () => {
    const [q] = stemOf(`Question 1. ${STEM}\n${key}\n${OPTIONS}`);
    assert.ok(q, 'the item is parsed');
    assert.equal(q.prompt, STEM, `the stem must be exactly the question text, got: ${JSON.stringify(q.prompt)}`);
    assert.equal(/\b(?:answer|key|correct|đáp án)\b|→/i.test(q.prompt), false, 'no answer-key token in the stem');
    assert.equal(/\b[A-D]\b/.test(q.prompt.replace(/___/g, '')), false, 'no bare option letter in the stem');
  });
}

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
