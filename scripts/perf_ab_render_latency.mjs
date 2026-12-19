#!/usr/bin/env node
// A/B for RENDERED interaction latency: the two builds are measured in alternating rounds.
//
// WHY THIS EXISTS. `scripts/perf_interaction_latency.mjs` measures one build and binds its numbers to
// that build's sha256. Running it once per build and comparing the two medians looks rigorous and is
// not: each invocation is a different moment on the machine, so thermal state, page cache and other
// processes are attributed to the change. `scripts/perf_ab_node_parse.mjs` documents this repository's
// measured experience of that defect — an 11.8% "regression" for a 4,316-byte build difference, then
// 5-10% "improvements" for the same pair depending on which session ran it. Both numbers were the
// machine.
//
// So this harness invokes the real protocol (it does not reimplement it: same input pipeline, same
// frame-after-mutation clock) once per side per round, alternating which side goes first so a warm-up
// or a slowdown cannot land on one build only. Each side therefore gets `--rounds` independent
// measurements of the same interaction, and the spread *within* a side is the noise floor the shift is
// judged against.
//
// `distinguishableFromNoise` is deliberately conservative: a shift counts only when it is larger than
// the worst single-round deviation either side showed from its own median. That is a statement about
// this machine on this run — it is not a p-value, and it cannot be, with this few rounds. The
// per-round numbers are all retained so a reader can see the distribution rather than a headline.
//
// Usage:
//   node scripts/perf_ab_render_latency.mjs <before.html> <after.html> [--rounds 3] [--runs 10] [--json out.json]
// Exit 0 always: this is a measurement, not a gate.

import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFile } from 'node:child_process';
import { join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import path from 'node:path';

const run = promisify(execFile);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROTOCOL = join(HERE, 'perf_interaction_latency.mjs');

const args = process.argv.slice(2);
const files = args.filter((a, i) => !a.startsWith('--') && (i === 0 || !args[i - 1].startsWith('--')));
const flag = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback; };
const ROUNDS = Number(flag('--rounds', 3));
const RUNS = Number(flag('--runs', 10));
// A floor on what counts as noise, derived from this harness's own recorded history rather than picked.
// Across the four artifacts committed before this change (40 series records: e7f4088, 12bfd89, 0216470
// and the worktree run), the `noisePct` a series reported from three rounds had median 5.95, p75 13.0 and
// max 26.8, while |medianShiftPct| had median 2.4. Five of those 40 series were called distinguishable,
// and one of the five was the search-keystroke series at a 3.0% shift against a 2.5% spread estimate -
// a claim that the SAME two builds measured as noise (8.2%) four commits later. Three samples cannot
// estimate a spread, so the spread estimate is not allowed to fall below the spread this host actually
// shows. Override with --noise-floor 0 to recover the old, optimistic semantics.
const NOISE_FLOOR_PCT = Number(flag('--noise-floor', 6));
const JSON_OUT = flag('--json', null);

export function stats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  if (!sorted.length) return { n: 0, median: null, min: null, max: null, spreadPct: null };
  // Same rule as the child protocol (perf_interaction_latency.mjs): even counts average the middle
  // pair. Taking the upper element instead would bias every four-round median upward.
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  return {
    n: sorted.length,
    values: sorted.map(v => Math.round(v * 100) / 100),
    median: Math.round(median * 100) / 100,
    min: Math.round(min * 100) / 100,
    max: Math.round(max * 100) / 100,
    // Worst single round's deviation from this side's own median, as a percentage of that median.
    spreadPct: median > 0 ? Math.round(Math.max(median - min, max - median) / median * 1000) / 10 : 0
  };
}

// Round order: the side that goes first swaps every round, so neither build systematically benefits
// from a cold or a warm machine. Round 1 starts with `before` — the baseline is measured first so an
// unexplained slowdown later cannot be blamed on the candidate by construction.
export function roundOrder(rounds) {
  const order = [];
  for (let round = 1; round <= rounds; round += 1) {
    order.push(round % 2 === 1 ? ['before', 'after'] : ['after', 'before']);
  }
  return order;
}

/**
 * A round collector that commits samples only for rounds both sides completed. Staging is the point:
 * a round where the before side ran and the after side died would otherwise add a third before-value
 * against two after-values, and the two medians would then describe different moments.
 */
export function createRoundCollector() {
  const samples = new Map();
  let staged = new Map();
  let completed = 0;
  return {
    samples,
    get roundsCompleted() { return completed; },
    stage(key, side, value) {
      if (!samples.has(key)) samples.set(key, { before: [], after: [] });
      if (!staged.has(key)) staged.set(key, {});
      staged.get(key)[side] = value;
    },
    // A series the round never saw on one side is committed as NaN, which `usableSeries` refuses to
    // count — the round still counts, because the observation the other side made was real.
    commit(order) {
      if (!order.every(side => [...staged.values()].some(entry => side in entry))) return false;
      for (const [key, bySide] of staged) {
        for (const side of order) samples.get(key)[side].push(bySide[side] ?? Number.NaN);
      }
      staged = new Map();
      completed += 1;
      return true;
    }
  };
}

/** True when a series has `minimum` finite round values on both sides; NaN is a declared miss. */
export function usableSeries(entry, minimum = 2) {
  const count = values => values.filter(value => typeof value === 'number' && Number.isFinite(value)).length;
  return count(entry.before) >= minimum && count(entry.after) >= minimum;
}

// A shift is called measurable only when it is bigger than the noise either side showed on its own,
// and never against a noise estimate of zero: `noiseFloorPct` is what `--rounds 3` cannot supply.
// `measuredNoisePct` stays in the artifact so a reader can see the floor was applied, not guessed at.
export function verdict(shiftPct, spreadBefore, spreadAfter, floor = NOISE_FLOOR_PCT) {
  const measured = Math.max(spreadBefore ?? 0, spreadAfter ?? 0);
  const noise = Math.max(measured, floor);
  return {
    distinguishableFromNoise: Math.abs(shiftPct) > noise,
    noisePct: Math.round(noise * 10) / 10,
    measuredNoisePct: Math.round(measured * 10) / 10,
    noiseFloorPct: floor
  };
}

// Arguments must be space-separated. perf_interaction_latency.mjs reads its flags as
// `args[indexOf('--index') + 1]`, so an `--index=/path` token is not a flag at all: it is silently
// ignored and the child measures ROOT/index.html while reporting success. The first run of this
// harness lost 18 minutes that way — both sides measured the candidate. The argument list is
// therefore built here and asserted by tests/perf-ab-render-latency.test.mjs, and the report is read
// from the child's stdout (the same bytes it writes to disk), so a round cannot be lost to a path
// that resolves differently in the child than here.
export function childArguments(file, runs) {
  return [PROTOCOL, '--index', file, '--runs', String(runs)];
}

export async function measureBuild(execFileAsync, file, runs, cwd) {
  const { stdout } = await execFileAsync('node', childArguments(file, runs), {
    cwd, maxBuffer: 64 * 1024 * 1024, timeout: 20 * 60 * 1000
  });
  return JSON.parse(stdout);
}

// One interaction, both sides. A side needs at least two rounds before it has a spread at all: with a
// single sample the noise floor is zero by construction and any difference — including none — looks
// significant, so the comparison refuses to produce a shift claim.
export function compareSides(beforeValues, afterValues) {
  const before = (beforeValues ?? []).filter(Number.isFinite);
  const after = (afterValues ?? []).filter(Number.isFinite);
  if (before.length < 2 || after.length < 2 || !before.length || !after.length) {
    return { before: stats(before), after: stats(after), insufficientRounds: true };
  }
  const beforeStats = stats(before);
  const afterStats = stats(after);
  if (!beforeStats.median) return { before: beforeStats, after: afterStats, insufficientRounds: true };
  const shiftPct = Math.round((afterStats.median / beforeStats.median - 1) * 1000) / 10;
  return {
    before: beforeStats, after: afterStats,
    medianShiftPct: shiftPct,
    ...verdict(shiftPct, beforeStats.spreadPct, afterStats.spreadPct, NOISE_FLOOR_PCT)
  };
}

async function main() {
  if (files.length !== 2 || !Number.isInteger(ROUNDS) || ROUNDS < 2 || RUNS < 3) {
    console.error('usage: perf_ab_render_latency.mjs <before.html> <after.html> [--rounds 3] [--runs 10] [--json out.json]');
    process.exitCode = 2;
    return;
  }
  // Not `files.map(resolve)`: map hands (value, index, array) to resolve, and resolve takes
  // variadic path segments (tests/perf-ab-render-latency.test.mjs).
  const [beforeFile, afterFile] = files.map(file => resolve(file));
  // Each side's bytes, read here rather than trusted from the command line: the child reports the
  // sha256 it measured, and a round whose hash differs is discarded (see measureBuild).
  const fileSha = new Map();
  for (const file of [beforeFile, afterFile]) {
    fileSha.set(file, createHash('sha256').update(await readFile(file)).digest('hex'));
  }
  const collector = createRoundCollector();
  const failures = [];
  for (const order of roundOrder(ROUNDS)) {
    // A round counts only when BOTH sides produced samples. Samples are staged per round and
    // committed after the pair completes: an R1-complete / R2-before-only run would otherwise add
    // a third before-value against two after-values, comparing the two sides at different moments.
    const touched = new Set();
    for (const side of order) {
        const file = side === 'before' ? beforeFile : afterFile;
        let report = null;
        for (let attempt = 1; attempt <= 2 && !report; attempt += 1) {
          try {
            report = await measureBuild(run, file, RUNS, resolve(HERE, '..'));
            // The child binds its own bytes; if it did not read `--index`, the two sides would be
            // the same build and every shift would be noise. Failing here is the only way a
            // silently ignored flag cannot be mistaken for a measurement.
            if (report.build?.sha256 !== fileSha.get(file)) {
              failures.push({ side, error: `child measured ${report.build?.sha256}, expected ${fileSha.get(file)}` });
              report = null;
            }
          } catch (error) {
            // A sandboxed browser can die on a launch race. One retry, recorded — a silently dropped
            // round would shrink the noise estimate and make the shift look cleaner than it is.
            if (attempt === 2) failures.push({ side, error: String(error?.message ?? error).slice(0, 400) });
          }
        }
        if (!report) continue;
        touched.add(side);
        for (const series of report.series ?? []) {
          for (const metric of ['rendered', 'dispatch']) {
            // The per-round figure is that round's median of `--runs` samples; the round is the unit
            // of comparison, because the browser state and the machine both move between rounds.
            collector.stage(`${series.interaction} [${metric}]`, side, series[metric]?.median ?? Number.NaN);
          }
        }
    }
    collector.commit(order);
  }
  const { samples } = collector;
  const collected = collector.roundsCompleted;

  // Both sides need at least two rounds before a shift means anything, and a run that produced none
  // must not leave an artifact behind: a file that says "no measurable change" when nothing was
  // measured is worse than a failed command. (The first run of this harness lost every round this
  // way — see the argument note in measureBuild.)
  // NaN is a declared missing sample (the child returns null medians when its timed actions did not
  // finish), so it must not count toward the minimum: two before-values of which one is NaN is one
  // measurement, and one measurement cannot separate a shift from noise.
  const usable = [...samples.values()].filter(entry => usableSeries(entry));
  if (!collected || !usable.length) {
    console.error(`perf_ab_render_latency: ${collected} round(s) collected, ${usable.length} comparable series, `
      + `${failures.length} failure(s); refusing to write a comparison`);
    process.exitCode = 1;
    return;
  }

  const keys = [...new Set(samples.keys())];
  const perInteraction = Object.fromEntries(keys.map(key => [key, compareSides(samples.get(key).before, samples.get(key).after)]));

  const measurable = Object.values(perInteraction).filter(entry => entry.distinguishableFromNoise === true);
  const report = {
    protocolVersion: 1,
    generatedAt: new Date().toISOString(),
    files: {
      before: { path: basename(beforeFile), sha256: fileSha.get(beforeFile) },
      after: { path: basename(afterFile), sha256: fileSha.get(afterFile) },
      // Both sides must be different bytes; an identical pair means the A/B compared a build with
      // itself, which is what every "no measurable change" reading in this file would then mean.
      sameBuild: fileSha.get(beforeFile) === fileSha.get(afterFile)
    },
    rounds: collected,
    runsPerRound: RUNS,
    method: 'alternating rounds of scripts/perf_interaction_latency.mjs (real input, clock stopped on the first '
      + 'animation frame after a DOM mutation inside the watched region); the side that runs first swaps every round',
    interactions: perInteraction,
    headline: Object.fromEntries(Object.entries(perInteraction).map(([key, entry]) => [key, {
      medianShiftPct: entry.medianShiftPct ?? null,
      distinguishableFromNoise: entry.distinguishableFromNoise ?? false
    }])),
    reading: measurable.length
      ? `${measurable.length} of ${keys.length} measured series moved further than the noise floor (${NOISE_FLOOR_PCT}% floor or their own spread, whichever is larger)`
      : `no series moved further than the noise floor this host shows (${NOISE_FLOOR_PCT}% floor, ${ROUNDS} rounds); the difference is not measurable on this machine`,
    scope: 'rendered end-to-end interaction latency in headless Chromium; not a low-end device (DP-04 unknown)',
    noiseFloorPct: NOISE_FLOOR_PCT,
    note: 'A shift counts as measurable only when it exceeds the worst single-round deviation either build '
      + 'showed from its own median, and that deviation is never taken below --noise-floor (default 6): '
      + 'three rounds cannot estimate a spread, and the same two builds have disagreed about which series '
      + 'are separated across runs of this file. This is a noise-floor comparison on this host, not a p-value.',
    failures
  };
  if (JSON_OUT) await writeFile(resolve(JSON_OUT), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify(report, null, 2));
}

// Importable without running: tests/perf-ab-render-latency.test.mjs exercises the summary and the
// round-order rule directly, the way tests/perf-ab-page-boot.test.mjs exercises the exam-open parser.
if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) await main();
