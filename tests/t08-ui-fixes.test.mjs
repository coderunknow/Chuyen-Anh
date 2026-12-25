// PR #121 T-08 (B2 UI/UX): regression tests for the five reviewed UI findings.
//  - the settings search offset follows the measured topbar, not a fixed 0
//  - a speak control is never emitted while pronunciation is off (word detail)
//  - the search speak control lives inside the word cell, so the row grid is unchanged
//  - insights week labels are real date ranges, with the ordinal fallback when keys are missing
//  - the listening reveal's aria-controls target exists while collapsed (T-04 made it always present)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, '..', 'src');
const read = rel => readFileSync(path.join(SRC, rel), 'utf8');
const { weekRangeLabel } = await import(pathToFileURL(path.join(SRC, 'app', 'app', 'insights-view.js')).href);

test('insights: a week is labelled by its first and last day, from the heatmap date keys', () => {
  const row = Array.from({ length: 7 }, (_, i) => ({ key: `2026-12-${String(14 + i).padStart(2, '0')}`, count: i }));
  assert.equal(weekRangeLabel(row, 0), '14/12–20/12');
});

test('insights: a row without usable date keys keeps the ordinal label (no guessed date)', () => {
  assert.equal(weekRangeLabel([{ count: 1 }, { count: 2 }], 2), 'Tuần 3');
  assert.equal(weekRangeLabel(undefined, 0), 'Tuần 1');
  assert.equal(weekRangeLabel([{ key: 'not-a-date' }, { key: '2026-12-20' }], 1), 'Tuần 2');
});

test('insights: the chart and the table both use the date-range label', () => {
  const src = read('app/app/insights-view.js');
  assert.match(src, /<span class="chart-x">\$\{esc\(weekRangeLabel\(bucket\.cells, index\)\)\}<\/span>/);
  assert.match(src, /<th scope="row">\$\{esc\(weekRangeLabel\(bucket\.cells, index\)\)\}<\/th>/);
  assert.doesNotMatch(src, /String\(index \+ 1\)\)\}<\/span>/, 'the ordinal chart label is gone');
});

test('word detail: the speak control is emitted only when pronunciation is on', () => {
  const src = read('app/app/word-detail-view.js');
  assert.match(src, /\$\{live\.prefs\?\.speech \? `<button type="button" class="btn small speak-btn" data-speak="word"/);
});

test('search: the speak control is inside .vocab-word, not a new direct child of the row', () => {
  const src = read('app/app/search-view.js');
  const cell = src.match(/<span class="vocab-word">[\s\S]*?<\/span>/);
  assert.ok(cell, 'the word cell exists');
  assert.match(cell[0], /speak-btn/, 'the speak button is inside the word cell');
  const rowStart = src.indexOf('<div class="vocab-row');
  const afterWord = src.indexOf('<span class="card-cefr">', rowStart);
  assert.ok(!src.slice(rowStart, afterWord).includes('speak-btn') || src.slice(rowStart, afterWord).indexOf('speak-btn') < src.slice(rowStart, afterWord).indexOf('</span>'),
    'no speak button is inserted between the row and the cefr cell');
});

test('settings search: the sticky offset is the measured topbar height, set at boot and on resize', () => {
  const css = read('styles/app.css');
  assert.match(css, /\.settings-search \{ position: sticky; top: var\(--topbar-offset, 0px\);/);
  const main = read('app/app/main.js');
  assert.match(main, /setProperty\('--topbar-offset'/);
  assert.match(main, /window\.addEventListener\('resize', syncTopbarOffset\)/);
  assert.match(main, /window\.addEventListener\('chuyen-anh:boot-ready', syncTopbarOffset\)/);
});

test('listening: aria-controls names an element that exists while the transcript is collapsed', () => {
  const src = read('app/app/listening-view.js');
  assert.match(src, /id="listen-transcript"\$\{revealed \? '' : ' hidden'\}/, 'the target is always rendered');
  assert.match(src, /aria-controls="listen-transcript"/);
});
