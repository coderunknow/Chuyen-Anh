// The paper view's "previous / next" buttons must walk the same order the exam list shows.
//
// The shipped archive block is stored oldest-first (2022 An Giang, 2022 Bac Giang, ...) while the
// list sorts newest-first by year, then province, then id. The detail view used to index the archive
// block directly, so on the shipped data 10 of the 212 navigation buttons pointed at a paper that is
// NOT the neighbour of the card the learner clicked - one of them even offered a "next" past the
// final card while the real next card existed on the next list page. Nothing failed loudly: the
// buttons just walked a different sequence than the one the learner had seen a second earlier.
//
// These tests pin the invariant (not the current data): for every card in the list, the neighbour the
// detail view would pick is the neighbour that card actually has in the list.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const examRaw = html.match(/<script id="exam-data" type="application\/json">([\s\S]*?)<\/script>/)[1];
const catalogueRaw = html.match(/<script id="exam-catalogue" type="application\/json">([\s\S]*?)<\/script>/)[1];
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource).toString('base64')}`);

const { filterExamArchive, loadExamArchive, loadExamCatalogue, sortExamArchive } = app;
const catalogue = loadExamCatalogue(catalogueRaw);
const shown = filterExamArchive(catalogue, {});

test('the paper walk order is the list order for every card', () => {
  const walk = sortExamArchive(catalogue);
  assert.equal(walk.length, shown.length);
  let checked = 0;
  shown.forEach((record, index) => {
    const at = walk.findIndex(item => item.id === record.id);
    assert.notEqual(at, -1, `${record.id} is in the list but missing from the walk order`);
    const walkNext = walk[at + 1] || null;
    const walkPrev = walk[at - 1] || null;
    const listNext = shown[index + 1] || null;
    const listPrev = shown[index - 1] || null;
    assert.equal(walkNext?.id ?? null, listNext?.id ?? null,
      `${record.id}: "next" points at ${walkNext?.id ?? 'nothing'}, but the next card is ${listNext?.id ?? 'nothing'}`);
    assert.equal(walkPrev?.id ?? null, listPrev?.id ?? null,
      `${record.id}: "previous" points at ${walkPrev?.id ?? 'nothing'}, but the previous card is ${listPrev?.id ?? 'nothing'}`);
    checked += 2;
  });
  assert.ok(checked >= 200, `expected to check every button, checked ${checked}`);
});

test('the detail view builds its paper walk through the shared order, not the stored archive', () => {
  // The tests above pin the comparator. That is not enough: the original defect was that the *view*
  // indexed `examRecords` (stored oldest-first) instead of sorting. Assert the view's own source, so
  // reverting it to `examRecords` fails this suite even while sortExamArchive stays correct.
  const view = readFileSync(new URL('../src/app/exam/exam-view.js', import.meta.url), 'utf8');
  assert.match(view, /const paperOrder = sortExamArchive\(examRecords\);/,
    'the detail view must walk the list order');
  assert.doesNotMatch(view, /examRecords\.findIndex\(/,
    'the detail view must not index the stored archive order directly');
  // And the order it walks is the order the list renders.
  const walk = sortExamArchive(catalogue);
  assert.deepEqual(walk.map(record => record.id), shown.map(record => record.id));
});

test('the ends of the walk are the ends of the list', () => {
  const walk = sortExamArchive(catalogue);
  assert.equal(walk[0].id, shown[0].id, 'the first card must not offer a "previous"');
  assert.equal(walk.at(-1).id, shown.at(-1).id, 'the last card must not offer a "next"');
});

test('sorting is newest first, then province, then id, and does not mutate its input', () => {
  const walk = sortExamArchive(catalogue);
  for (let i = 1; i < walk.length; i++) {
    const a = walk[i - 1];
    const b = walk[i];
    const order = b.year - a.year
      || a.province.localeCompare(b.province, 'vi')
      || a.id.localeCompare(b.id);
    assert.ok(order <= 0, `${a.id} must not sort before ${b.id}`);
  }
  const idsBefore = catalogue.map(record => record.id);
  sortExamArchive(catalogue);
  assert.deepEqual(catalogue.map(record => record.id), idsBefore, 'sortExamArchive must not reorder the archive in place');
});

test('the walk order is identical whether it starts from the catalogue or the full archive', () => {
  const full = loadExamArchive(examRaw);
  assert.deepEqual(sortExamArchive(catalogue).map(r => r.id), sortExamArchive(full).map(r => r.id));
});

test('a record with no asset list cannot crash the format filter', () => {
  // The list re-renders on every keystroke; a malformed record must filter out, not throw through
  // the render and leave the learner with a blank exam tab.
  const record = { ...catalogue[0], assets: null };
  assert.equal(filterExamArchive([record], { format: 'pdf' }).length, 0);
  assert.equal(filterExamArchive([record], { format: 'docx' }).length, 0);
  assert.equal(filterExamArchive([record], {}).length, 1);
});
