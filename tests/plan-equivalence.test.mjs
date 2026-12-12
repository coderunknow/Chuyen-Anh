// Differential tests for the study planners.
//
// The group buckets and the session selectors were rewritten to walk the stored
// records once instead of materialising five or six arrays per call. A rewrite
// like that is only safe if the answer is the same answer, so the previous
// implementations are kept here as the oracle: every case below compares the
// shipped function with the implementation it replaced, on generated data that
// includes the awkward shapes (a record outside the deck, a record with an
// unusable state, a record whose answer counters are missing, a card that is
// due, a card that is weak, a card that is both).
//
// The oracle is the code as it was before the rewrite, copied verbatim. It is
// not a second implementation to maintain: when it disagrees with the shipped
// code, the shipped code is wrong.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const APP = path.join(here, '..', 'src', 'app');
const url = rel => pathToFileURL(path.join(APP, rel)).href;

const { studyGroupCandidates, STATE_PRIORITY } = await import(url('domain/study-plan.js'));
const { selectSession, selectSprintSession, sprintEligibleCount } = await import(url('domain/session-plan.js'));
const { isDue } = await import(url('domain/scheduler.js'));
const { STATES } = await import(url('core/constants.js'));

// ---------------------------------------------------------------- the oracle
function oracleStudyGroupCandidates(vocabulary, progressMap, now = Date.now()) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const all = Object.values(progressMap || {}).filter(progress => progress && byId.has(progress.id));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const due = all.filter(progress => isDue(progress, now))
    .sort((a, b) => STATE_PRIORITY[a.state] - STATE_PRIORITY[b.state]
      || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  const weak = all.filter(progress => progress.state === STATES.WEAK)
    .sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  const fresh = all.filter(progress => progress.state === STATES.NEW)
    .sort((a, b) => a.nextReview - b.nextReview);
  const review = all.filter(progress => progress.state === STATES.REVIEW)
    .sort((a, b) => a.nextReview - b.nextReview);
  return { due: due.map(make), weak: weak.map(make), new: fresh.map(make), review: review.map(make) };
}

function oracleSelectSession(vocabulary, progressMap, { size = 20, mode = 'due', favorites = new Set(), now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const valid = progress => progress && byId.has(progress.id);
  const all = Object.values(progressMap || {}).filter(valid);
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  const favoriteIds = favorites && typeof favorites.has === 'function' ? favorites : new Set(Array.isArray(favorites) ? favorites : []);
  let candidates;

  if (mode === 'new') {
    candidates = all.filter(p => p.state === STATES.NEW).map(make);
  } else if (mode === 'weak') {
    candidates = all.filter(p => p.state === STATES.WEAK)
      .sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview).map(make);
  } else if (mode === 'favorites') {
    candidates = all.filter(p => favoriteIds.has(p.id)).map(make);
  } else if (mode === 'random') {
    candidates = all.slice().sort(() => 0).map(make);
  } else {
    const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
    const due = all.filter(p => isDue(p, now))
      .sort((a, b) => priority[a.state] - priority[b.state]
        || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
    if (mode === 'due') {
      candidates = due.map(make);
    } else {
      const selectedIds = new Set(due.map(p => p.id));
      const fill = all.filter(p => !selectedIds.has(p.id))
        .sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview);
      candidates = [...due, ...fill].map(make);
    }
  }

  if (mode === 'new' || mode === 'favorites') {
    const buckets = new Map();
    candidates.forEach(item => {
      if (!buckets.has(item.progress.state)) buckets.set(item.progress.state, []);
      buckets.get(item.progress.state).push(item);
    });
    const interleaved = [];
    let index = 0;
    while (interleaved.length < candidates.length) {
      let added = false;
      for (const bucket of buckets.values()) {
        if (bucket[index]) { interleaved.push(bucket[index]); added = true; }
      }
      if (!added) break;
      index += 1;
    }
    candidates = interleaved;
  }
  return candidates.slice(0, limit);
}

function oracleSelectSprintSession(vocabulary, progressMap, { size = 20, now = Date.now() } = {}) {
  const entries = Array.isArray(vocabulary) ? vocabulary : [];
  const byId = new Map(entries.map(entry => [entry.id, entry]));
  const make = progress => ({ vocab: byId.get(progress.id), progress });
  const valid = progress => progress && byId.has(progress.id);
  const all = Object.values(progressMap || {}).filter(valid);
  const limit = Number.isFinite(Number(size)) ? Math.max(0, Math.floor(Number(size))) : 0;
  if (limit === 0) return [];
  const priority = { weak: 0, learning: 1, review: 2, new: 3, mastered: 4 };
  const due = all.filter(p => isDue(p, now))
    .sort((a, b) => priority[a.state] - priority[b.state] || a.nextReview - b.nextReview || b.wrongCount - a.wrongCount);
  const dueIds = new Set(due.map(p => p.id));
  const rest = all.filter(p => !dueIds.has(p.id));
  const bucket = state => rest.filter(p => p.state === state);
  const weak = bucket(STATES.WEAK).sort((a, b) => b.wrongCount - a.wrongCount || a.nextReview - b.nextReview);
  const learning = bucket(STATES.LEARNING).sort((a, b) => a.nextReview - b.nextReview);
  const newCards = bucket(STATES.NEW).sort((a, b) => a.nextReview - b.nextReview);
  const review = bucket(STATES.REVIEW).sort((a, b) => a.nextReview - b.nextReview);
  const mastered = bucket(STATES.MASTERED).sort((a, b) => a.nextReview - b.nextReview);
  const ordered = [...due, ...weak, ...learning, ...newCards, ...review, ...mastered];
  return ordered.map(make).slice(0, limit);
}

function oracleSprintEligibleCount(vocabulary, progressMap) {
  const ids = new Set((Array.isArray(vocabulary) ? vocabulary : []).map(entry => entry?.id));
  return Object.values(progressMap || {}).filter(progress => progress && ids.has(progress.id)).length;
}

// ------------------------------------------------------------- the fixtures
const NOW = 1_700_000_000_000;

// A seeded generator: the same case list on every run, so a failure is
// reproducible and does not depend on the clock.
function makeRng(seed) {
  let state = seed >>> 0 || 0x9E3779B9;
  return () => {
    state ^= state << 13; state >>>= 0;
    state ^= state >>> 17;
    state ^= state << 5; state >>>= 0;
    return state / 0x100000000;
  };
}

const STATES_POOL = [STATES.NEW, STATES.LEARNING, STATES.WEAK, STATES.REVIEW, STATES.MASTERED];

function buildCase(seed, { deckSize = 60, recordCount = 90 } = {}) {
  const rng = makeRng(seed);
  const deck = [];
  for (let index = 1; index <= deckSize; index += 1) {
    deck.push({ id: String(index), word: `word${index}`, pos: 'n', meaning: `nghĩa ${index}` });
  }
  const progress = {};
  for (let index = 1; index <= recordCount; index += 1) {
    const id = String(index);
    // Some records belong to rows that are not in the deck.
    if (rng() < 0.1) continue;
    const state = STATES_POOL[Math.floor(rng() * STATES_POOL.length)];
    const due = rng() < 0.35;
    progress[id] = {
      id,
      state,
      correctCount: Math.floor(rng() * 6),
      wrongCount: Math.floor(rng() * 4),
      streak: Math.floor(rng() * 4),
      nextReview: due ? NOW - Math.floor(rng() * 100000) : NOW + Math.floor(rng() * 1000000),
      interval: Math.floor(rng() * 30),
      ease: 2.5,
      difficulty: 0.2,
      lastReviewed: NOW
    };
  }
  // A record with an unusable state, and one without counters.
  progress['900'] = { id: '900', state: 'nonsense', nextReview: NOW };
  progress['901'] = { id: '901', state: STATES.NEW, nextReview: NOW };
  return { deck, progress };
}

const CASES = [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233].map(seed => buildCase(seed));

test('the group buckets answer exactly what the previous implementation answered', () => {
  for (const { deck, progress } of CASES) {
    const expected = oracleStudyGroupCandidates(deck, progress, NOW);
    const actual = studyGroupCandidates(deck, progress, NOW);
    assert.deepEqual(
      actual.due.map(item => item.progress.id), expected.due.map(item => item.progress.id),
      'due: same order');
    assert.deepEqual(
      actual.weak.map(item => item.progress.id), expected.weak.map(item => item.progress.id),
      'weak: same order');
    assert.deepEqual(
      actual.new.map(item => item.progress.id), expected.new.map(item => item.progress.id),
      'new: same order');
    assert.deepEqual(
      actual.review.map(item => item.progress.id), expected.review.map(item => item.progress.id),
      'review: same order');
    assert.deepEqual(
      actual.due.map(item => item.vocab?.id), expected.due.map(item => item.vocab?.id),
      'due: same rows');
  }
});

test('every session mode answers exactly what the previous implementation answered', () => {
  const modes = ['new', 'weak', 'favorites', 'due', 'mixed'];
  for (const { deck, progress } of CASES) {
    const favorites = new Set(Object.keys(progress).filter((id, index) => index % 3 === 0));
    for (const mode of modes) {
      for (const size of [0, 5, 20, 500]) {
        const options = { size, mode, favorites, now: NOW };
        const expected = oracleSelectSession(deck, progress, options);
        const actual = selectSession(deck, progress, options);
        assert.deepEqual(
          actual.map(item => item.vocab?.id), expected.map(item => item.vocab?.id),
          `selectSession ${mode} size ${size}: same words in the same order`);
        assert.deepEqual(
          actual.map(item => item.progress?.id), expected.map(item => item.progress?.id),
          `selectSession ${mode} size ${size}: same records`);
      }
    }
  }
});

test('the sprint answers exactly what the previous implementation answered', () => {
  for (const { deck, progress } of CASES) {
    for (const size of [0, 1, 10, 40, 500]) {
      const options = { size, now: NOW };
      const expected = oracleSelectSprintSession(deck, progress, options);
      const actual = selectSprintSession(deck, progress, options);
      assert.deepEqual(
        actual.map(item => item.vocab?.id), expected.map(item => item.vocab?.id),
        `selectSprintSession size ${size}: same words in the same order`);
    }
  }
});

test('the sprint pool count answers exactly what the previous implementation answered', () => {
  for (const { deck, progress } of CASES) {
    assert.equal(sprintEligibleCount(deck, progress), oracleSprintEligibleCount(deck, progress));
  }
});

test('a record outside the deck never enters a bucket or a session', () => {
  const deck = [{ id: '1', word: 'one', pos: 'n', meaning: 'một' }];
  const progress = {
    1: { id: '1', state: STATES.NEW, nextReview: NOW, correctCount: 0, wrongCount: 0 },
    2: { id: '2', state: STATES.NEW, nextReview: NOW, correctCount: 0, wrongCount: 0 }
  };
  const buckets = studyGroupCandidates(deck, progress, NOW);
  assert.deepEqual(buckets.new.map(item => item.progress.id), ['1']);
  assert.deepEqual(selectSession(deck, progress, { mode: 'new', size: 10 }).map(item => item.progress.id), ['1']);
  assert.equal(sprintEligibleCount(deck, progress), 1);
});

test('a card that is both due and weak is listed once in the sprint queue', () => {
  const deck = [{ id: '1', word: 'one', pos: 'n', meaning: 'một' }];
  const progress = { 1: { id: '1', state: STATES.WEAK, nextReview: NOW - 1000, correctCount: 1, wrongCount: 2 } };
  const sprint = selectSprintSession(deck, progress, { size: 10, now: NOW });
  assert.deepEqual(sprint.map(item => item.progress.id), ['1'], 'the card is queued once');
  const buckets = studyGroupCandidates(deck, progress, NOW);
  assert.deepEqual(buckets.due.map(item => item.progress.id), ['1']);
  assert.deepEqual(buckets.weak.map(item => item.progress.id), ['1'],
    'a due card is still a weak card in the weak group');
});
