// The exam list promises honest stats: "N/M items across the archive can actually be scored".
//
// The build derives the catalogue from the archive payload and the view sums `questionCount` and
// `scoredCount` off it. Both fields existed in the reviewed key manifest (data/exam-answer-keys.json)
// but were never copied into the payload, so neither block carried them and the sentence rendered as
// "0/0 câu chấm được (0%)" — the one line written for issue #75, shown wrong to every learner.
//
// These tests pin the numbers the learner sees to the per-question keys that justify them, so the
// sentence cannot silently claim zero again, and cannot drift into a number the keys do not support.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const examRaw = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
const catalogueRaw = html.match(/<script id="exam-catalogue" type="application\/json">([\s\S]*?)<\/script>/)[1];
const manifest = JSON.parse(readFileSync(new URL('../data/exam-answer-keys.json', import.meta.url), 'utf8'));
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

const archive = app.expandExamPayload(JSON.parse(examRaw));
const catalogue = JSON.parse(catalogueRaw);
const byId = new Map(archive.map(record => [record.id, record]));
const manifestById = new Map(manifest.records.map(record => [record.id, record]));

test('every record carries the scored counts the list sums', () => {
  for (const record of archive) {
    assert.equal(Number.isInteger(record.questionCount), true, `${record.id} has no integer questionCount`);
    assert.equal(Number.isInteger(record.scoredCount), true, `${record.id} has no integer scoredCount`);
    assert.ok(record.scoredCount <= record.questionCount,
      `${record.id} claims ${record.scoredCount} scorable of ${record.questionCount}`);
  }
});

test('the counts the catalogue ships match the full archive', () => {
  assert.equal(catalogue.length, archive.length);
  for (const head of catalogue) {
    const full = byId.get(head.id);
    assert.equal(head.questionCount, full.questionCount, `${head.id}: catalogue questionCount drifted`);
    assert.equal(head.scoredCount, full.scoredCount, `${head.id}: catalogue scoredCount drifted`);
  }
});

test('the counts match the per-question keys that justify them', () => {
  for (const head of catalogue) {
    const keys = manifestById.get(head.id).answerKeys;
    assert.equal(head.questionCount, keys.length, `${head.id}: questionCount is not the number of keyed questions`);
    assert.equal(head.scoredCount, keys.filter(key => key.scorable !== false).length,
      `${head.id}: scoredCount is not the number of scorable keys`);
  }
});

test('the archive total the learner reads is a real, non-zero rate', () => {
  const total = catalogue.reduce((sum, record) => sum + record.questionCount, 0);
  const scorable = catalogue.reduce((sum, record) => sum + record.scoredCount, 0);
  assert.ok(total > 0, 'the archive must report more than zero items');
  assert.ok(scorable > 0, 'the "honest stats" sentence must not render 0 scorable items');
  assert.equal(total, manifest.records.reduce((sum, record) => sum + record.questionCount, 0));
  assert.equal(scorable, manifest.records.reduce((sum, record) => sum + record.scoredCount, 0));
  // Every paper in the archive opens scored practice, so a paper with nothing scorable would be a
  // promise the app cannot keep; the shipped data has none.
  const barren = catalogue.filter(record => record.scoredCount === 0).map(record => record.id);
  assert.deepEqual(barren, [], 'papers advertised as openable for scored practice must have scorable items');
});

test('the list view sums the counts rather than printing them undefined', async () => {
  // Guard the rendering contract itself: the view must read the counts off the records. `|| 0` is
  // what turns a missing field back into the "0/0" sentence, so its absence is the defect.
  const view = readFileSync(new URL('../src/app/exam/exam-view.js', import.meta.url), 'utf8');
  assert.match(view, /\(record\.questionCount \|\| 0\)/);
  assert.match(view, /\(record\.scoredCount \|\| 0\)/);
  const result = { total: 0, scorable: 0 };
  for (const record of catalogue) { result.total += record.questionCount || 0; result.scorable += record.scoredCount || 0; }
  assert.notEqual(result.total, 0, 'summing the catalogue yields no items — the sentence would read 0/0');
  assert.ok(result.scorable / result.total > 0.5, 'the archive should score a majority of its items');
});
