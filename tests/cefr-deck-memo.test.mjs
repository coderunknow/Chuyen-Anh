// The CEFR study pool is built once per selection, not once per question asked of it.
//
// A redraw asks createApp for the filtered deck 8–15 times (study panel, sprint banner, priority
// summary, planner, per-exercise availability, the shell's deck size, the search header). Each
// request used to run `filterVocabularySensesByCefr` over ~6,800 rows and allocate a sense view per
// in-scope row, so the same array was rebuilt up to fifteen times to answer the same question.
// `docs/phase-a/PHASE_A_REPORT.md` §33.2 records that memo as shipped on the Phase A branch; it was
// not present in `main`'s `src/app/app/main.js`, and the CPU profile of the committed build put the
// rebuild at ~14% of the JavaScript time of repeated navigation.
//
// The memo keys on the selection's *membership*, so two properties must hold and are pinned here:
//   1. the same levels in a different order are the same deck (no rebuild, same view objects);
//   2. a selection mutated in place is NOT served from the cache (a stale deck would show a learner
//      words from a level they switched off, which is the invariant the CEFR filter exists to keep).
//
// The behavioural cases drive the domain module. The source cases pin that createApp actually uses
// the memo — the defect being fixed is a claimed optimisation that is absent from the code, and a
// test that only checks the pure function would not have caught that.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const APP = path.join(ROOT, 'src', 'app');
const url = (...parts) => pathToFileURL(path.join(APP, ...parts)).href;

const { cefrSelectionSignature, filterVocabularySensesByCefr, sanitizeCefrSelection, senseViewEntry } = await import(url('domain', 'cefr.js'));

const DECK = [
  { id: 1, word: 'ancient', pos: 'adj', meaning: 'cổ xưa', senses: [{ senseId: '1-s1', cefr: 'B2', meaning: 'cổ xưa', pos: 'adj' }] },
  { id: 2, word: 'archive', pos: 'n', meaning: 'cơ quan lưu trữ', senses: [{ senseId: '2-s1', cefr: 'C1', meaning: 'cơ quan lưu trữ', pos: 'n' }] },
  { id: 3, word: 'zeal', pos: 'n', meaning: 'nhiệt tình', senses: [{ senseId: '3-s1', cefr: 'C2', meaning: 'nhiệt tình', pos: 'n' }] },
  { id: 4, word: 'run', pos: 'v', meaning: 'chạy', senses: [
    { senseId: '4-s1', cefr: 'B2', meaning: 'chạy', pos: 'v' },
    { senseId: '4-s2', cefr: 'C2', meaning: 'vận hành', pos: 'v' }
  ] }
];
const sel = (...levels) => ({ version: 1, levels, unclassified: false });

test('the selection signature is a function of membership, not of order', () => {
  assert.equal(cefrSelectionSignature(sel('B2', 'C1')), cefrSelectionSignature(sel('C1', 'B2')));
  assert.equal(cefrSelectionSignature(sel('C1', 'B2', 'B2')), cefrSelectionSignature(sel('B2', 'C1')),
    'a repeated level is the same choice');
  assert.notEqual(cefrSelectionSignature(sel('B2')), cefrSelectionSignature(sel('B2', 'C1')));
  assert.notEqual(cefrSelectionSignature(sel('B2')), cefrSelectionSignature(sel('C1')),
    'different membership is never the same key');
});

test('the signature separates the unclassified bucket from every level', () => {
  const withUnclassified = { version: 1, levels: ['B2'], unclassified: true };
  assert.notEqual(cefrSelectionSignature(withUnclassified), cefrSelectionSignature(sel('B2')));
  assert.notEqual(cefrSelectionSignature(withUnclassified), cefrSelectionSignature(sel('B2', 'UNCLASSIFIED')),
    'UNCLASSIFIED is not a level, so it cannot masquerade as one in the key');
});

test('a selection mutated in place changes the signature', () => {
  // The defence the memo needs: the key is read from the live content on every call, so a caller
  // that pushes to `levels` (instead of assigning a fresh record) cannot read a stale deck back.
  const live = sel('B2');
  const before = cefrSelectionSignature(live);
  live.levels.push('C2');
  assert.notEqual(cefrSelectionSignature(live), before);
  live.levels.length = 0;
  assert.notEqual(cefrSelectionSignature(live), before, 'emptying the levels cannot be cached as the old choice');
});

test('an unrecognised record signatures as the documented default, not as the empty selection', () => {
  assert.equal(cefrSelectionSignature(null), cefrSelectionSignature(sanitizeCefrSelection(null)));
  assert.equal(cefrSelectionSignature({ version: 9, levels: ['B2'] }), cefrSelectionSignature(null),
    'a wrong schema version falls back to the default selection');
  assert.equal(cefrSelectionSignature({ version: 1, levels: 'B2' }), cefrSelectionSignature(null),
    'a non-array level list falls back too');
});

test('the same membership gives the same entry views, whichever order asked for them', () => {
  const forwards = filterVocabularySensesByCefr(DECK, sel('B2', 'C1'));
  const backwards = filterVocabularySensesByCefr(DECK, sel('C1', 'B2'));
  assert.deepEqual(forwards.map(entry => entry.id), backwards.map(entry => entry.id));
  // Identity, not just equality: the per-row view cache must be keyed on membership, otherwise a
  // reordered stored selection silently doubles the retained views for no behavioural gain.
  assert.ok(forwards.every((entry, index) => entry === backwards[index]),
    'the filtered rows are the cached sense views, shared across equivalent selections');
  assert.equal(senseViewEntry(DECK[0], sel('B2', 'C1')), senseViewEntry(DECK[0], sel('C1', 'B2')));
});

test('a narrower selection narrows the gloss and the senses, and a wider one restores them', () => {
  const both = senseViewEntry(DECK[3], sel('B2', 'C2'));
  assert.equal(both.senses.length, 2);
  const narrow = senseViewEntry(DECK[3], sel('B2'));
  assert.equal(narrow.senses.length, 1);
  assert.equal(narrow.meaning, 'chạy');
  assert.notEqual(narrow, both, 'a different membership must not read out of the same cache slot');
  assert.equal(senseViewEntry(DECK[3], sel('C2', 'B2')), both);
});

test('the deck view is rebuilt at most once per membership (the memo shape createApp uses)', () => {
  // This drives the exact key/memo pattern of `src/app/app/main.js` over the real domain function,
  // counting the underlying builds. The source guards below then pin that main.js still uses it.
  let builds = 0;
  let selection = sel('B2', 'C1');
  let key = null;
  let view = null;
  const read = () => {
    const next = cefrSelectionSignature(selection);
    if (view !== null && key === next) return view;
    builds += 1;
    view = filterVocabularySensesByCefr(DECK, selection);
    key = next;
    return view;
  };
  const first = read();
  for (let i = 0; i < 14; i += 1) assert.equal(read(), first);
  assert.equal(builds, 1, 'fifteen reads of an unchanged pool must build it once');
  selection = { version: 1, levels: ['B2', 'C1'], unclassified: false };  // fresh object, same choice
  assert.equal(read(), first);
  assert.equal(builds, 1);
  selection = sel('B2');
  assert.notEqual(read(), first);
  assert.equal(builds, 2, 'a different membership must rebuild');
});

// ------------------------------------------------------------------ source guards

const mainSource = fs.readFileSync(path.join(APP, 'app', 'main.js'), 'utf8');

test('createApp memoises the CEFR deck instead of rebuilding it per call', () => {
  assert.match(mainSource, /const cefrDeck = \(\) => \{/,
    'cefrDeck must be a keyed memo, not a one-line rebuild');
  assert.equal((mainSource.match(/filterVocabularySensesByCefr\(/g) || []).length, 1,
    'exactly one build site: every other read must go through the memo');
  assert.match(mainSource, /cefrSelectionSignature\(cefrSelection\)/,
    'the memo key is the selection content, so an in-place edit cannot serve a stale deck');
  assert.doesNotMatch(mainSource, /const cefrDeck = \(\) => filterVocabularySensesByCefr/,
    'the un-memoised shape is what this guard exists to catch');
});

test('the whole-bank counts are computed once, not on every redraw', () => {
  assert.doesNotMatch(mainSource, /const cefrLevelCounts = \(\) => countVocabularyByCefr\(deck\)/,
    'counting all rows per call is the cost this removes');
  assert.doesNotMatch(mainSource, /const cefrSenseCounts = \(\) => countSensesByCefr\(deck\)/,
    'same for the sense counts');
  assert.match(mainSource, /const cefrCounts = \(\) => \{/, 'both counts share one memo');
});

test('one redraw walks the study pool once', () => {
  const renderShell = mainSource.slice(mainSource.indexOf('function renderShell()'));
  const body = renderShell.slice(0, renderShell.indexOf('\n  }\n'));
  assert.match(body, /const poolIds = studyPoolIds\(\);/, 'the pool is resolved once…');
  assert.match(body, /poolStats\(poolIds\)/, '…and the stats walk consumes that same set');
  assert.match(body, /deckSize: poolIds\.size/, '…and so does the deck size');
  assert.doesNotMatch(body, /deckSize: studyPoolIds\(\)\.size/, 'no second rebuild in the shell');
  assert.doesNotMatch(body, /const currentStats = studyStats\(\);/, 'no separate stats pass in the shell');
});

test('nothing in src/ mutates a memoised pool in place', () => {
  // `cefrDeck()` hands out one shared array, so an in-place sort or splice anywhere in the app
  // would corrupt every later consumer. Today every consumer copies (spread, filter, map); this
  // guard keeps that from being broken by the next edit that reaches for `.sort()`.
  const sources = new Map();
  for (const dir of ['app', 'core', 'domain', 'exam', 'i18n', 'services', 'storage', 'ui']) {
    const absolute = path.join(APP, dir);
    if (!fs.existsSync(absolute)) continue;
    for (const file of fs.readdirSync(absolute).filter(name => name.endsWith('.js'))) {
      sources.set(`${dir}/${file}`, fs.readFileSync(path.join(absolute, file), 'utf8'));
    }
  }
  // Per file: the names that receive the shared array there. The scan is deliberately file-local
  // (an identifier such as `selected` means a different array in every module), so it catches the
  // realistic mistake — sorting the pool in the same function that asked for it — and it cannot
  // see a pool handed into another module and mutated there. A/B measurement plus the session
  // suites are the backstop for that case.
  const MUTATED = '(?:\\.(?:sort|reverse|splice|push|pop|shift|unshift)\\(|\\.length\\s*=)';
  const offenders = [];
  for (const [name, source] of sources) {
    const shared = new Set(['cefrDeck']);
    for (const match of source.matchAll(/(?:const|let)\s+([A-Za-z_$][\w$]*)\s*=[^;\n]*cefrDeck\(\)/g)) {
      shared.add(match[1]);
    }
    source.split('\n').forEach((line, index) => {
      const direct = line.includes('cefrDeck()') && new RegExp(MUTATED).test(line);
      const viaVariable = [...shared].some(identifier => new RegExp(`\\b${identifier}\\s*${MUTATED}`).test(line));
      if (direct || viaVariable) offenders.push(`${name}:${index + 1}: ${line.trim()}`);
    });
  }
  assert.deepEqual(offenders, [], `the shared CEFR pool is mutated in place:\n${offenders.join('\n')}`);
});
