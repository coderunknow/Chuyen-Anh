#!/usr/bin/env node
// Mutation controls for the round-10 audit-script regression tests
// (tests/audit-scripts.test.mjs and the workflow-injection no-parser control).
//
// For each mutant the script breaks ONE hardened check, runs the regression
// test, and requires the test to FAIL. A surviving mutant would mean the
// regression test does not actually guard the fix (the round-10 brief: a test
// that passes without exercising the intended scenario is insufficient).
// Every mutated file is restored in a `finally` block.
//
// F-03 needs a parser visible to the child's GLOBAL module search to prove the
// `--no-global-search-paths` isolation, so the harness plants a local STUB
// yaml package in a fake `$HOME/.node_modules` (no network, no dependency on
// the real parser) and runs the affected test with that HOME for both the
// clean sanity run and the mutant run.
//
// Usage: node scripts/mutation_audit_scripts.mjs
// Exit 0 = every mutant killed; exit 1 = a mutant survived (the fix is not
// guarded); exit 2 = infrastructure/load failure (results inconclusive).

import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { acquireMutationLock } from './mutation_lock.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
try {
  acquireMutationLock('mutation_audit_scripts.mjs', { repositoryRoot: REPO });
} catch (error) {
  // Another audit holds the lock: an infrastructure conflict, not a surviving
  // mutant — exit with the established status-2 convention instead of letting
  // the uncaught exception exit 1, and do not touch the other audit's lock.
  console.error(error instanceof Error ? error.message : error);
  process.exit(2);
}
const EXAM = join(REPO, 'scripts', 'independent_exam_audit.mjs');
const VOCAB = join(REPO, 'scripts', 'independent_vocab_deep_audit.mjs');
const WIS_TEST = join(REPO, 'tests', 'workflow-injection-scan.test.mjs');
const AUDIT_TEST = 'tests/audit-scripts.test.mjs';

// Same outcome classification as scripts/mutation_cr_scrub.mjs: only a real
// assertion failure counts as a kill; a mutant that prevents the suite from
// loading or an infra failure is inconclusive, not a kill.
const LOAD_FAILURE = /SyntaxError|ERR_INVALID|ERR_MODULE_NOT_FOUND|ERR_REQUIRE|ReferenceError|TypeError: (?:Invalid|Cannot)/;
function runTest(testFile, namePattern, env) {
  try {
    execFileSync('node', ['--test', `--test-name-pattern=${namePattern}`, testFile], {
      cwd: REPO,
      env,
      stdio: ['ignore', 'pipe', 'pipe'],
      timeout: 300000,
      maxBuffer: 64 * 1024 * 1024
    });
    return 'pass'; // suite passed -> mutant survived
  } catch (error) {
    const completedFailure = typeof error.status === 'number' && error.status !== 0
      && error.killed !== true && !error.signal;
    if (!completedFailure) return 'infra';
    const output = `${error.stdout || ''}${error.stderr || ''}`;
    if (LOAD_FAILURE.test(output)) {
      // A load-failure classification is inconclusive, not a mutant kill. Keep
      // the matching output visible: otherwise a broad false positive (or a
      // genuine parse/import defect) cannot be diagnosed from the summary.
      const lines = output.split(/\r?\n/);
      const index = lines.findIndex(line => LOAD_FAILURE.test(line));
      console.error(`load-failure diagnostic (${testFile}):\n${lines.slice(Math.max(0, index - 3), index + 8).join('\n')}`);
      return 'syntax';
    }
    return 'failed';
  }
}

function applyAndRun(file, mutant, testFile, namePattern, env) {
  file = mutant.target || file;
  testFile = mutant.testFile || testFile;
  namePattern = mutant.namePattern || namePattern;
  env = mutant.env || env;
  const original = readFileSync(file, 'utf8');
  if (!original.includes(mutant.from)) {
    console.error(`FIXTURE MISSING in ${file}: the fixed text for "${mutant.name}" was not found.`);
    console.error('The mutant script must mirror the production source exactly.');
    process.exit(2);
  }
  const broken = original.replace(mutant.from, mutant.to);
  try {
    writeFileSync(file, broken);
    return runTest(testFile, namePattern, env);
  } finally {
    writeFileSync(file, original);
  }
}

// --- F-01 mutants: the BOTH-well-formed-hashes completeness contract ----------
const EXAM_MUTANTS = [
  {
    name: 'F-01: completeness gate removed (missing/malformed hashes pass silently)',
    from: 'if (!isWellFormedHash(value)) {',
    to: 'if (false) {'
  },
  {
    name: 'F-01: hash shape rule accepts any non-null value again (malformed = mismatch, not incomplete)',
    from: "const isWellFormedHash = value => typeof value === 'string' && HASH_SHAPE.test(value);",
    to: 'const isWellFormedHash = value => value !== undefined && value !== null;'
  },
  {
    name: 'F-01: optionsSha256 dropped from the required pair again (prompt-only check)',
    from: "[['promptSha256', () => sha(q.prompt)], ['optionsSha256', () => sha(canonicalOptions(q))]]",
    to: "[['promptSha256', () => sha(q.prompt)]]"
  },
  {
    name: 'F-01: hash mismatches no longer fail the verdict',
    from: 'const verdictOk = hashMismatches.length === 0 && noKey === 0 && orphanExamIds.length === 0 && curatedDuplicateKeys === 0;',
    to: 'const verdictOk = noKey === 0 && orphanExamIds.length === 0 && curatedDuplicateKeys === 0;'
  },
  {
    name: 'F-01: duplicate curated keys no longer fail the verdict',
    from: 'const verdictOk = hashMismatches.length === 0 && noKey === 0 && orphanExamIds.length === 0 && curatedDuplicateKeys === 0;',
    to: 'const verdictOk = hashMismatches.length === 0 && noKey === 0 && orphanExamIds.length === 0;'
  },
  {
    name: 'F-01: curated fallback restored as a learner key source (round-11 regression)',
    from: 'const key = learnerKeys.get(q.id);',
    to: 'const key = learnerKeys.get(q.id) || curatedMap.get(q.id);'
  }
];

// --- F-02 mutant: the structured-pairs contract -------------------------------
const VOCAB_MUTANTS = [
  {
    name: 'F-02: compound word|meaning split truncates meanings again',
    from: 'const meanings = new Set(entries.map(e => e.meaning));',
    to: 'const meanings = new Set(entries.map(e => String(e.meaning).split("|")[0]));'
  }
];

// --- R11-5 mutant: the sweep's distractor-invariant submission shape ----------
const SWEEP_FILE = join(REPO, 'scripts', 'independent_grading_sweep.mjs');
const SWEEP_MUTANTS = [
  {
    name: 'R11-5: sweep submits option labels again (distractor invariant vacuous)',
    target: SWEEP_FILE,
    from: 'const grade = app.gradeExamQuestion(question, isMulti ? [option.id] : option.id, key);',
    to: 'const grade = app.gradeExamQuestion(question, option.label, key);',
    testFile: AUDIT_TEST,
    namePattern: 'R11-5'
  }
];

// --- F-03 mutants: the no-parser isolation flag and the fallback CR normalisation
const WIS_TEST_FILE = 'tests/workflow-injection-scan.test.mjs';
const SCANNER_FILE = 'scripts/scan_workflow_injection.mjs';
// Use an isolated, empty HOME and remove NODE_PATH: hosted runners may have
// packages under their real home or NODE_PATH. For the CRLF fallback-only pair,
// also disable Node's built-in global module search paths (including toolcache
// prefixes) while retaining project-local resolution. Otherwise a runner-global
// `yaml` package silently turns the fallback control into parsed-parser mode.
const cleanHome = join(tmpdir(), `mutation-audit-clean-${process.pid}-${Date.now()}`);
mkdirSync(cleanHome, { recursive: true });
process.once('exit', () => rmSync(cleanHome, { recursive: true, force: true }));
const CLEAN_ENV = { ...process.env, HOME: cleanHome };
delete CLEAN_ENV.NODE_PATH;
const FALLBACK_ENV = {
  ...CLEAN_ENV,
  // CI's parsed-mode guard must be disabled in this deliberately parser-free
  // subprocess; otherwise the runner's CI=true makes missing yaml look fatal.
  CI: 'false',
  NODE_OPTIONS: [CLEAN_ENV.NODE_OPTIONS, '--no-global-search-paths'].filter(Boolean).join(' ')
};
const WIS_MUTANTS = [
  {
    name: 'F-03: --no-global-search-paths removed from the no-parser child',
    from: "spawn(process.execPath, ['--no-global-search-paths', cli]",
    to: 'spawn(process.execPath, [cli]'
  },
  {
    name: 'CRLF: fallback CR normalisation removed (CRLF workflows scan as zero findings)',
    target: SCANNER_FILE,
    from: "const lines = text.replace(/\\r\\n?/g, '\\n').split('\\n');",
    to: "const lines = text.split('\\n');",
    testFile: WIS_TEST_FILE,
    namePattern: 'CRLF',
    // The CRLF tests run in the same fallback-only environment as their clean
    // baseline; a globally installed parser would make parsed-parity tests run
    // regardless of the mutation (a false kill).
    env: FALLBACK_ENV
  }
];

// A stub `yaml` package planted in $HOME/.node_modules: resolvable through the
// global module search a copied script still performs, but its parse is a
// no-op object. With the isolation flag the stub must be INVISIBLE (the CLI
// exits 2 and the test passes); without the flag the stub is discovered and
// the expected exit-2 assertion fails.
function plantStubHome() {
  const home = join(tmpdir(), `mutation-audit-stub-${process.pid}-${Date.now()}`);
  const pkg = join(home, '.node_modules', 'yaml');
  mkdirSync(pkg, { recursive: true });
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ name: 'yaml', version: '2.9.1', main: 'index.js' }));
  writeFileSync(join(pkg, 'index.js'), 'module.exports = { parse: () => ({}) };\n');
  return home;
}

// Sanity first: the unmuted suites must PASS, or a mutant "kill" means nothing.
const examClean = runTest(AUDIT_TEST, 'F-01', CLEAN_ENV);
const vocabClean = runTest(AUDIT_TEST, 'F-02', CLEAN_ENV);
if (examClean === 'infra' || vocabClean === 'infra') {
  console.error('An infrastructure failure occurred on the clean tree; cannot run mutation controls.');
  process.exit(2);
}
if (examClean !== 'pass' || vocabClean !== 'pass') {
  console.error('The regression tests do not pass on the unmutated tree; cannot run mutation controls.');
  process.exit(2);
}
console.log('clean tree: F-01 and F-02 regression tests pass');

const stubHome = plantStubHome();
const STUB_ENV = { ...CLEAN_ENV, HOME: stubHome };
const wisClean = runTest('tests/workflow-injection-scan.test.mjs', 'module lookup isolated', STUB_ENV);
if (wisClean === 'infra') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('An infrastructure failure occurred on the clean no-parser control; cannot run mutation controls.');
  process.exit(2);
}
if (wisClean !== 'pass') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('The no-parser control does not pass with the stub parser planted; the isolation flag is not holding.');
  process.exit(2);
}
console.log('clean tree: no-parser control passes with a stub yaml planted in $HOME/.node_modules');

// Round-11 (CodeRabbit): the CRLF mutant selects the CRLF tests, so the clean
// baseline must prove THOSE pass with the SAME environment the mutant uses
// (the clean, dependency-free environment — under the stub HOME the parsed-
// parity guard fails for reasons unrelated to any mutation).
const crlfClean = runTest(WIS_TEST_FILE, 'CRLF', FALLBACK_ENV);
if (crlfClean === 'infra') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('An infrastructure failure occurred on the clean CRLF control; cannot run mutation controls.');
  process.exit(2);
}
if (crlfClean !== 'pass') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('The CRLF fallback regressions do not pass on the unmutated tree; the CRLF mutant kill would be meaningless.');
  process.exit(2);
}
console.log('clean tree: CRLF fallback regressions pass (baseline for the CRLF mutant)');

// Round-11: the R11-5 mutant selects the sweep-invariant tests, so those get
// the same clean-baseline treatment before any mutant is applied.
const sweepClean = runTest(AUDIT_TEST, 'R11-5', CLEAN_ENV);
if (sweepClean === 'infra') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('An infrastructure failure occurred on the clean sweep-invariant control; cannot run mutation controls.');
  process.exit(2);
}
if (sweepClean !== 'pass') {
  rmSync(stubHome, { recursive: true, force: true });
  console.error('The sweep distractor-invariant tests do not pass on the unmutated tree; the mutant kill would be meaningless.');
  process.exit(2);
}
console.log('clean tree: sweep distractor-invariant tests pass (baseline for the R11-5 mutant)');

let survived = [];
let inconclusive = 0;
const record = (outcome, name) => {
  if (outcome === 'infra') { inconclusive += 1; console.log(`INFRA-FAILURE: ${name} (timeout/signal/spawn error — not counted as killed)`); return; }
  if (outcome === 'syntax') { inconclusive += 1; console.log(`LOAD-FAILURE: ${name} (the mutant broke the file; the regression logic never ran — not counted as killed)`); return; }
  console.log(`${outcome === 'pass' ? 'SURVIVED' : 'killed'}: ${name}`);
  if (outcome === 'pass') survived.push(name);
};

try {
  for (const mutant of EXAM_MUTANTS) record(applyAndRun(EXAM, mutant, AUDIT_TEST, 'F-01', CLEAN_ENV), mutant.name);
  for (const mutant of VOCAB_MUTANTS) record(applyAndRun(VOCAB, mutant, AUDIT_TEST, 'F-02', CLEAN_ENV), mutant.name);
  for (const mutant of WIS_MUTANTS) record(applyAndRun(WIS_TEST, mutant, 'tests/workflow-injection-scan.test.mjs', 'module lookup isolated', STUB_ENV), mutant.name);
  for (const mutant of SWEEP_MUTANTS) record(applyAndRun(SWEEP_FILE, mutant, AUDIT_TEST, 'R11-5', CLEAN_ENV), mutant.name);
} finally {
  rmSync(stubHome, { recursive: true, force: true });
}

if (survived.length) {
  console.error(`\n${survived.length} mutant(s) survived — the regression tests do not guard these fixes:`);
  for (const name of survived) console.error(` - ${name}`);
  process.exit(1);
}
if (inconclusive) {
  console.error(`\n${inconclusive} mutant run(s) failed for infrastructure or load reasons; results are inconclusive.`);
  process.exit(2);
}
console.log(`\nall ${EXAM_MUTANTS.length + VOCAB_MUTANTS.length + WIS_MUTANTS.length + SWEEP_MUTANTS.length} mutants killed: the round-10 regression tests genuinely guard every hardened check`);
