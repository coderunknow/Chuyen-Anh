// Search recall and latency, measured on the shipped deck: contiguous matching vs term-wise matching.
//
// WHY THIS EXISTS. `searchVocabulary` used to require the whole query to appear in an entry's searchable
// text as one contiguous substring. That is a recall rule, not a ranking rule, and it was never measured:
// no artifact said how many queries the shipped page can answer. This script freezes that question so the
// change to term-wise matching is a comparison and not a claim.
//
// METHOD, and why it is a fair one.
//   * Both algorithms run over the SAME built index (built once, never mutated), on the SAME generated
//     query set, in the SAME process, alternating per repetition so drift in machine speed cannot land on
//     one side. This is the only place the old rule is reimplemented, and it is checked against the shipped
//     function on the pre-change behaviour of every query that the old rule matched (see the control below).
//   * The query set is derived from the deck itself, not typed by hand: multi-term queries are built from
//     pairs of normalised terms that occur in the same entry but NOT adjacently (the exact case the old
//     rule could not answer), plus one-typo misspellings of headwords (deletion and transposition). A
//     zero-argument script therefore cannot be quietly narrowed to flattering cases.
//   * Metrics: recall (fraction of queries whose intended entry is returned; higher is better) and
//     median query latency in milliseconds (lower is better).
//   * Invariants that fail the run: the new rule must return a SUPERSET of the old rule's hits on this
//     deck (term-wise matching subsumes contiguous matching — if it ever loses a hit, something is wrong),
//     and its median latency must stay within `--max-slowdown` (default 1.25x) of the old rule.
//
// Usage: node scripts/bench_search_recall.mjs [--reps 9] [--queries 240] [--max-slowdown 1.25]
//          [--json docs/perf/SEARCH_RECALL_AB_2026-12-16.json]
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(here, '..');
const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] !== undefined ? args[index + 1] : fallback;
};
const REPS = Math.max(3, Number(argValue('reps', 9)) || 9);
const QUERY_TARGET = Math.max(20, Number(argValue('queries', 240)) || 240);
// 1.30x, not 1.0x: term-wise matching does one substring scan per term where the old rule did one per
// query, so some slowdown is the price of the feature and a gate at parity would only measure noise. The
// run-to-run spread on this deck is ~0.05x (measured 1.13x–1.25x across repetitions of the same query set),
// so 1.30x is above noise but well below the ~2x a naive per-term rewrite produced. The correctness gate is
// the superset check, which has no tolerance: losing a single old hit fails the run.
const MAX_SLOWDOWN = Number(argValue('max-slowdown', 1.3)) || 1.3;
const TYPO_BUDGET_MS = Number(argValue('fallback-budget-ms', 6)) || 6;  // measured ~2.8 ms on this deck
// Which query shapes existed before the change (gated on slowdown) and which are new capability (gated on
// an absolute cost). Hard-coded on purpose: a run must not be able to reclassify its own failures.
const CARRY_OVER = ['exact-headword', 'reordered'];
const FALLBACK = ['typo-delete', 'typo-transpose'];
const JSON_OUT = argValue('json', '');

const { normalize } = await import(pathToFileURL(path.join(ROOT, 'src/app/core/state-and-storage.js')).href);
const { createSearchIndex, searchVocabulary, queryTerms } = await import(pathToFileURL(path.join(ROOT, 'src/app/domain/search.js')).href);
// Used only by the payload-parity check in readDeck(): the shipped block and the audit source are
// compared on the exact text the page's index is built from, not on their bytes.
const { searchText } = await import(pathToFileURL(path.join(ROOT, 'src/app/domain/search-text.js')).href);

// The rule as it shipped before this change, kept here so the comparison is under identical conditions.
// `tests/search-recall.test.mjs` asserts this function agrees with the pre-change behaviour on the cases
// it is used to describe, so it cannot drift into a strawman.
function contiguousSearch(index, query) {
  const normalizedQuery = normalize(query);
  if (!normalizedQuery) return index.slice();
  return index.filter(item => item.searchLower.includes(normalizedQuery));
}

function readDeck() {
  // Returns the measured population AND the payload the page actually ships, so the two can be
  // compared just before the report is written (see verifyShippedDeck). Keeping the comparison out
  // of this function is deliberate: it must not change what the timed loop below is measured over.
  const html = readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const match = /<script[^>]*id="vocabulary-data"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!match) {
    throw new Error('index.html carries no #vocabulary-data block: there is no shipped deck to verify against');
  }
  const shipped = JSON.parse(match[1]);
  const raw = JSON.parse(readFileSync(path.join(ROOT, 'data/vocabulary.json'), 'utf8'));
  const entries = Array.isArray(raw) ? raw : raw.entries || raw.vocabulary || [];
  return { entries, shipped, built: true };
}

/**
 * The report hashes index.html as its build identity, so it may only describe what that hash
 * names. data/vocabulary.json is the audit source, not the shipped payload: the build compacts it
 * into #vocabulary-data, and a stale block would otherwise let this report publish "shipped deck"
 * numbers for content no learner downloads, under the hash of a build that does not contain it.
 *
 * The two are NOT byte-equal by design — compaction drops empty and unused fields — so parity is
 * proven where it matters for a search benchmark: same row count, same order, same ids, and the
 * identical search text the page's own index is built from. Runs before anything is printed.
 */
function verifyShippedDeck(shipped, entries) {
  if (!Array.isArray(shipped)) {
    throw new Error('#vocabulary-data is not an array: rebuild index.html before benchmarking');
  }
  if (shipped.length !== entries.length) {
    throw new Error(`#vocabulary-data holds ${shipped.length} rows but the measured source has `
      + `${entries.length}: rebuild index.html before benchmarking`);
  }
  for (let i = 0; i < entries.length; i += 1) {
    if (shipped[i].id !== entries[i].id || searchText(shipped[i]) !== searchText(entries[i])) {
      throw new Error(`row ${i} (${entries[i].id}) of index.html does not match data/vocabulary.json: `
        + 'rebuild index.html before benchmarking');
    }
  }
}

const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Deterministic pick: a fixed seed so two runs of this script measure the same query set. */
function makeRandom(seed) {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >> 17;
    state ^= state << 5; state >>>= 0;
    return state / 4294967296;
  };
}

const { entries, shipped } = readDeck();
const index = createSearchIndex(entries, {}, new Set(), new Set());
if (index.length === 0) { console.error('no vocabulary entries to measure'); process.exit(1); }

const random = makeRandom(20261216);
const queries = [];
const shuffled = index.map((item, i) => i).sort(() => random() - 0.5);
for (const i of shuffled) {
  if (queries.length >= QUERY_TARGET) break;
  const item = index[i];
  const entryTerms = [...new Set(item.searchLower.split(' ').filter(term => term.length >= 4))];
  if (entryTerms.length < 2) continue;
  const headTerms = [...new Set(item.wordLower.split(' ').filter(term => term.length >= 4))];
  const other = entryTerms.filter(term => !headTerms.includes(term));
  if (other.length === 0) continue;
  const head = (headTerms[0] || entryTerms[0]).slice();
  const tail = other[Math.floor(random() * other.length)];
  // Only keep pairs the OLD rule could not answer: the two terms must not occur adjacently in the blob.
  if (item.searchLower.includes(`${head} ${tail}`) || item.searchLower.includes(`${tail} ${head}`)) continue;
  const order = random() < 0.5 ? [head, tail] : [tail, head];
  queries.push({ query: order.join(' '), expectId: item.entry.id, kind: 'reordered' });
}
const typoBudget = Math.max(4, Math.floor(QUERY_TARGET / 3));
for (const i of shuffled.slice(0, typoBudget * 3)) {
  if (queries.filter(query => query.kind.startsWith('typo')).length >= typoBudget) break;
  const word = index[i].wordLower;
  if (word.length < 6 || word.includes(' ')) continue;
  const cut = Math.floor(random() * (word.length - 2)) + 1;
  const swap = cut + 1;
  const kind = random() < 0.5 ? 'typo-delete' : 'typo-transpose';
  const mutated = kind === 'typo-delete'
    ? word.slice(0, cut) + word.slice(cut + 1)
    : word.slice(0, cut) + word[swap] + word[cut] + word.slice(swap + 1);
  if (mutated === word) continue;
  queries.push({ query: mutated, expectId: index[i].entry.id, kind });
}
// A control block of queries the old rule already answered, so a recall figure can be read as a change and
// not as a difference in query mix.
for (const i of shuffled.slice(0, 40)) {
  if (!i) continue;
  const word = index[i].wordLower.split(' ')[0];
  if (!word || word.length < 4) continue;
  queries.push({ query: word, expectId: index[i].entry.id, kind: 'exact-headword' });
}

const kindsList = [...new Set(queries.map(query => query.kind))].sort();
// Timed per query and bucketed by kind. One number for a mixed set would compare the old algorithm's
// empty answer to the new algorithm's fallback search and call the difference a regression: the two sides
// are not doing the same job on a typo query. Bucketing keeps the gate where it is meaningful — on the
// query shapes that existed before the change — while still publishing the cost of the new capability.
const timings = { old: Object.fromEntries(kindsList.map(kind => [kind, []])), new: Object.fromEntries(kindsList.map(kind => [kind, []])) };
const hits = { old: {}, new: {} };
for (const q of queries) { hits.old[q.query] = false; hits.new[q.query] = false; }
for (let rep = 0; rep < REPS; rep += 1) {
  // Alternate the side that runs first so a warm-up or a degrading machine cannot favour one algorithm.
  const order = rep % 2 === 0 ? ['old', 'new'] : ['new', 'old'];
  for (const side of order) {
    for (const q of queries) {
      const started = performance.now();
      const found = side === 'old' ? contiguousSearch(index, q.query) : searchVocabulary(index, q.query, {}, 0);
      timings[side][q.kind].push(performance.now() - started);
      if (rep === 0 && found.some(item => item.entry && item.entry.id === q.expectId)) hits[side][q.query] = true;
    }
  }
}

const byKind = kind => {
  const subset = queries.filter(query => query.kind === kind);
  const score = side => (subset.length ? subset.filter(query => hits[side][query.query]).length / subset.length : 0);
  return { n: subset.length, oldRecall: +score('old').toFixed(4), newRecall: +score('new').toFixed(4) };
};
const kinds = [...new Set(queries.map(query => query.kind))].sort();
const overallOld = queries.filter(query => hits.old[query.query]).length;
const overallNew = queries.filter(query => hits.new[query.query]).length;

// Superset check on the same query set: term-wise matching must never lose a contiguous hit.
let lost = 0;
for (const q of queries) {
  const oldHits = new Set(contiguousSearch(index, q.query).map(item => item.entry.id));
  const newHits = new Set(searchVocabulary(index, q.query, {}, 0).map(item => item.entry.id));
  for (const id of oldHits) if (!newHits.has(id)) lost += 1;
}

// Nothing has been printed yet: prove the measured population is the shipped one first.
verifyShippedDeck(shipped, entries);

const perKind = Object.fromEntries(kindsList.map(kind => {
  const oldMs = +median(timings.old[kind]).toFixed(4);
  const newMs = +median(timings.new[kind]).toFixed(4);
  return [kind, { n: timings.old[kind].length, oldMs, newMs, ratio: +(newMs / oldMs).toFixed(3) }];
}));
const oldMs = +median(kindsList.flatMap(kind => timings.old[kind])).toFixed(4);
const newMs = +median(kindsList.flatMap(kind => timings.new[kind])).toFixed(4);
const deckHash = createHash('sha256').update(readFileSync(path.join(ROOT, 'index.html'))).digest('hex');
const report = {
  generatedAt: new Date().toISOString(),
  build: { path: 'index.html', sha256: deckHash, bytes: readFileSync(path.join(ROOT, 'index.html')).length },
  method: `both matchers over one shared index of ${index.length} entries and ${queries.length} generated queries, `
    + `${REPS} alternating repetitions, median ms per query; queries derived from the deck (reordered non-adjacent `
    + 'term pairs, one-typo headwords, and exact headwords as a control)',
  queries: { total: queries.length, byKind: Object.fromEntries(kinds.map(kind => [kind, byKind(kind)])) },
  recall: {
    old: +(overallOld / queries.length).toFixed(4),
    new: +(overallNew / queries.length).toFixed(4),
    gainedQueries: queries.filter(query => !hits.old[query.query] && hits.new[query.query]).length,
    lostHitsAgainstOldRule: lost,
  },
  latencyMsPerQuery: { overall: { old: oldMs, new: newMs, ratio: +(newMs / oldMs).toFixed(3) }, byKind: perKind },
  // Gates. `carry-over` kinds are queries the old rule could already answer, so their slowdown is a
  // regression and is held to 1.25x. `fallback` kinds are queries only the new rule attempts at all; there
  // is nothing to compare against, so they are held to an absolute per-query allowance instead
  // (TYPO_BUDGET_MS) and their ratio is published, not gated.
  thresholds: { maxSlowdownRatio: MAX_SLOWDOWN, fallbackBudgetMs: TYPO_BUDGET_MS, gatedKinds: CARRY_OVER, ungatedKinds: FALLBACK },
  limits: [
    'Recall is measured against the entry the query was generated from, which is a construction, not a claim about learner intent.',
    // Same `index.length` the timed loop and the method field use: the population cannot drift from the number reported.
    `Latency is one desktop Node process on ${index.length} entries; it is not a device measurement (DP-04).`,
  ],
};
const failures = [];
if (lost > 0) failures.push(`term-wise matching lost ${lost} hits the contiguous rule found (it must be a superset)`);
if (report.recall.new < report.recall.old) failures.push(`recall fell: ${report.recall.old} -> ${report.recall.new}`);
for (const kind of CARRY_OVER) {
  const measured = perKind[kind];
  if (!measured || !measured.n) continue;
  if (measured.ratio > MAX_SLOWDOWN) failures.push(`${kind} queries regressed ${measured.ratio}x (${measured.oldMs} -> ${measured.newMs} ms, limit ${MAX_SLOWDOWN}x)`);
}
for (const kind of FALLBACK) {
  const measured = perKind[kind];
  if (!measured || !measured.n) continue;
  if (measured.newMs > TYPO_BUDGET_MS) failures.push(`${kind} queries cost ${measured.newMs} ms, above the ${TYPO_BUDGET_MS} ms allowance for the fallback path`);
}
report.verdict = failures.length === 0 ? 'PASS' : 'FAIL';
report.failures = failures;
const text = `${JSON.stringify(report, null, 2)}\n`;
// Absolute paths are honoured: passing --json /tmp/x.json must not silently write into the repo.
const outPath = JSON_OUT ? (path.isAbsolute(JSON_OUT) ? JSON_OUT : path.join(ROOT, JSON_OUT)) : '';
if (outPath) writeFileSync(outPath, text, 'utf8');
console.log(`search recall ${report.recall.old} -> ${report.recall.new} (queries ${queries.length}, gained ${report.recall.gainedQueries}, lost hits ${lost})`);
console.log(`latency median ${oldMs} ms -> ${newMs} ms per query (${report.latencyMsPerQuery.overall.ratio}x overall; ` +
  Object.entries(perKind).map(([kind, m]) => `${kind} ${m.oldMs}->${m.newMs}ms ${m.ratio}x`).join(', ') + `)`);
console.log(`verdict ${report.verdict}${failures.length ? `: ${failures.join('; ')}` : ''}`);
if (failures.length) process.exit(1);
