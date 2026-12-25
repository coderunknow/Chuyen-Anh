#!/usr/bin/env node
// Targeted mutation matrix for the critical paths named in Phase A (A1).
//
// Each entry applies ONE behaviour-changing edit to a temporary copy of the
// application (index.html, api/, tests/, and read-only links to data/, docs/,
// scripts/) and requires the named test files to FAIL. A mutant that leaves
// every named test green has survived: the behaviour it attacks is not pinned.
// The repository itself is never modified; every mutant runs in its own temp
// directory, which is removed afterwards.
//
// The matrix is deliberately targeted, not an arbitrary score: it covers
// scheduler transitions, exam scoring and exemptions, persistence and staged
// writes, import validation, and telemetry consent/filtering/server contracts.
// It runs in the `checks` job of .github/workflows/ci.yml on every CI run (the step
// "Mutation matrix on critical paths"). Its committed output is
// docs/phase-a/evidence/mutation-critical-paths-after.json (bound in docs/evidence/MANIFEST.json).
// Run it locally with:
//   node scripts/mutation_critical_paths.mjs            # all mutants
//   node scripts/mutation_critical_paths.mjs --only M01 # one mutant
//   node scripts/mutation_critical_paths.mjs --json out.json
//
// Exit 0 = every mutant killed (and the unmutated baseline is green);
// exit 1 = at least one mutant survived; exit 2 = harness or baseline failure.

import { cpSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..');
const CORE = 'tests/core-invariants.test.js';
const CRITICAL = 'tests/critical-path-invariants.test.js';
const SCORING = 'tests/exam-scoring.test.js';
const PERSIST = 'tests/exam-persistence.test.js';
const STATIC = 'tests/static-app.test.js';
const PAPER_NAV = 'tests/exam-paper-nav-order.test.mjs';
const SCORED_COUNTS = 'tests/exam-scored-counts.test.mjs';
const TELEMETRY_API = 'tests/telemetry-api.test.js';
const TELEMETRY_ENTRY = 'tests/telemetry-entrypoint.test.js';
// The file-action controller (backup export/import, device settings, reset). It runs in Node against the
// real src/app modules, so it pins the reset toast and the import commit without a browser.
const FILE_ACTIONS = 'tests/file-actions.test.mjs';
// The re-practice contract: the word is asked again in the exercise it was missed in.
const REVIEW_EXERCISE = 'tests/session-review-exercise.test.mjs';
// Import/export (learner backup) and the answer-key identity suites (TD-01, PR #121 P2-08).
const LEARNER_STORES = 'tests/learner-stores.test.mjs';
const BACKUP_PREVIEW = 'tests/backup-preview.test.mjs';
const ARCHIVE_INTERN = 'tests/exam-archive-interning.test.mjs';
const MOCK_PERSIST = 'tests/exam-mock-persistence.test.mjs';
const IMPORT_EXPORT_INVARIANTS = 'tests/import-export-answer-key-invariants.test.mjs';

// `from` must occur exactly once in the target file. `killers` lists the test
// files that must fail for the mutant to count as killed.
export const MUTANTS = [
  // ---- Scheduler transitions (index.html, updateProgress / isDue / sanitizeProgress)
  { id: 'M01', area: 'scheduler', file: 'index.html', attacks: 'ease ceiling 2.8 raised to 3.0',
    from: 'next.ease = Math.min(2.8, current.ease + (responseTimeMs', to: 'next.ease = Math.min(3.0, current.ease + (responseTimeMs', killers: [CORE, CRITICAL] },
  { id: 'M02', area: 'scheduler', file: 'index.html', attacks: 'wrong-answer ease penalty 0.2 weakened to 0.1',
    from: 'Math.max(1.3, current.ease - 0.2)', to: 'Math.max(1.3, current.ease - 0.1)', killers: [CORE, CRITICAL] },
  { id: 'M03', area: 'scheduler', file: 'index.html', attacks: 'wrong answer no longer resets state to weak',
    from: '    next.state = STATES.WEAK;\n    next.interval = 0;', to: '    next.state = STATES.LEARNING;\n    next.interval = 0;', killers: [CORE, CRITICAL] },
  { id: 'M04', area: 'scheduler', file: 'index.html', attacks: 'wrong answer no longer immediately due',
    from: '    next.nextReview = now;\n  } else {', to: '    next.nextReview = now + 86400000;\n  } else {', killers: [CORE, CRITICAL] },
  { id: 'M05', area: 'scheduler', file: 'index.html', attacks: 'learning->review graduation ignores the 3-correct requirement',
    from: 'next.state = next.streak >= 2 && next.correctCount >= 3 ? STATES.REVIEW : STATES.LEARNING;', to: 'next.state = next.streak >= 2 ? STATES.REVIEW : STATES.LEARNING;', killers: [CORE, CRITICAL] },
  { id: 'M06', area: 'scheduler', file: 'index.html', attacks: 'second consecutive learning answer schedules 4 days, not 3',
    from: 'next.interval = next.streak >= 2 ? 3 : 1;', to: 'next.interval = next.streak >= 2 ? 4 : 1;', killers: [CORE, CRITICAL] },
  { id: 'M07', area: 'scheduler', file: 'index.html', attacks: 'mastery gate lowered from 21-day interval to 14',
    from: 'next.interval >= 21 && next.correctCount >= 5 && next.streak >= 3', to: 'next.interval >= 14 && next.correctCount >= 5 && next.streak >= 3', killers: [CORE, CRITICAL] },
  { id: 'M08', area: 'scheduler', file: 'index.html', attacks: 'mastered interval cap 180 days raised to 365',
    from: 'next.interval = Math.min(180, Math.max(7, Math.round(Math.max(1, current.interval) * next.ease * 1.1)));', to: 'next.interval = Math.min(365, Math.max(7, Math.round(Math.max(1, current.interval) * next.ease * 1.1)));', killers: [CORE, CRITICAL] },
  { id: 'M09', area: 'scheduler', file: 'index.html', attacks: 'isDue excludes a card whose nextReview equals now (off-by-one)',
    from: '&& Number.isFinite(progress.nextReview) && progress.nextReview <= now);', to: '&& Number.isFinite(progress.nextReview) && progress.nextReview < now);', killers: [CORE, CRITICAL] },
  { id: 'M10', area: 'scheduler', file: 'index.html', attacks: 'never-studied (NEW) cards become due',
    from: 'return Boolean(progress && progress.state !== STATES.NEW', to: 'return Boolean(progress && true', killers: [CORE, CRITICAL] },
  { id: 'M11', area: 'scheduler', file: 'index.html', attacks: 'fast-answer ease bonus window widened from 3000 ms to 4000 ms',
    from: 'responseTimeMs > 0 && responseTimeMs < 3000 ? 0.1 : 0.08', to: 'responseTimeMs > 0 && responseTimeMs < 4000 ? 0.1 : 0.08', killers: [CORE, CRITICAL] },
  { id: 'M12', area: 'scheduler', file: 'index.html', attacks: 'difficulty blend 0.7/0.3 changed to 0.6/0.4',
    from: '(total ? next.wrongCount / total : 0) * 0.7 + ((2.8 - next.ease) / 1.5) * 0.3', to: '(total ? next.wrongCount / total : 0) * 0.6 + ((2.8 - next.ease) / 1.5) * 0.4', killers: [CORE, CRITICAL] },
  { id: 'M13', area: 'scheduler', file: 'index.html', attacks: 'a corrupt (non-finite) stored counter is accepted instead of rejected',
    from: 'if (numeric.some(key => value[key] !== undefined && (!Number.isFinite(value[key]) || value[key] < 0))) return null;', to: 'if (false) return null;', killers: [CRITICAL, STATIC] },

  // ---- Exam scoring, exemptions and scorable denominator (index.html, gradeExamQuestion)
  { id: 'M20', area: 'scoring', file: 'index.html', attacks: 'exempt item is scored instead of reported ungraded',
    from: '  if (verification.scorable === false) {\n    const reason', to: '  if (false) {\n    const reason', killers: [SCORING, CRITICAL] },
  { id: 'M21', area: 'scoring', file: 'index.html', attacks: 'unanswered essay counted as an incorrect answer instead of ungraded',
    from: "    if (!answered) return ungraded('unanswered');\n    if (verification.status === EXAM_ANSWER_STATUSES.USER", to: "    if (!answered) return { ...base, result: 'incorrect', earnedCredit: 0, reason: 'unanswered' };\n    if (verification.status === EXAM_ANSWER_STATUSES.USER", killers: [SCORING, CRITICAL] },
  { id: 'M22', area: 'scoring', file: 'index.html', attacks: 'learner rubric override credit rounding changed from 2 to 1 decimal',
    from: 'const credit = Math.round(numOverride * 100) / 100;', to: 'const credit = Math.round(numOverride * 10) / 10;', killers: [SCORING, CRITICAL, CORE] },
  { id: 'M23', area: 'scoring', file: 'index.html', attacks: 'gibberish essay no longer reported as an incorrect answer',
    from: "const notAnAnswer = evaluated.verdict === 'template_not_assessable' || evaluated.verdict === 'gibberish' || evaluated.verdict === 'empty';", to: "const notAnAnswer = evaluated.verdict === 'template_not_assessable' || evaluated.verdict === 'empty';", killers: [SCORING, CRITICAL] },
  { id: 'M24', area: 'scoring', file: 'index.html', attacks: 'multi-select answer accepted when only some values are valid options',
    from: 'const valid = values.every(v => question.options.some(o => o.id === v));', to: 'const valid = values.some(v => question.options.some(o => o.id === v));', killers: [SCORING, CRITICAL] },

  // ---- Exam archive navigation and the stats sentence it feeds (index.html)
  // The paper walk must sort with the list's comparator. Reverting to the archive's stored order is
  // exactly the bug PR #105 fixed: 10 of 212 buttons pointed at a paper that is not the card's
  // neighbour, and the last card offered a dead "next".
  // `source` is mandatory here: the guard reads src/app/exam/exam-view.js, so mutating only the
  // bundle would leave the guard looking at the unmutated module and the mutant would survive.
  { id: 'M25', area: 'exam-archive', file: 'index.html', source: 'src/app/exam/exam-view.js',
    attacks: 'paper walk indexes the stored archive order instead of the list order',
    from: 'const paperOrder = sortExamArchive(examRecords);', to: 'const paperOrder = examRecords;', killers: [PAPER_NAV] },
  // The stats sentence sums questionCount/scoredCount; reading 0 for scoredCount is how it
  // printed "0/0 (0%)" to every learner.
  { id: 'M26', area: 'exam-archive', file: 'index.html', source: 'src/app/exam/exam-view.js',
    attacks: 'catalogue drops the scored counts the list sums',
    from: 'record.scoredCount || 0', to: '0', killers: [SCORED_COUNTS] },

  // ---- Persistence, storage failure and staged writes (index.html)
  { id: 'M30', area: 'persistence', file: 'index.html', source: 'src/app/core/state-and-storage.js',
    attacks: 'a failed write is reported as success',
    // writeJson's failure path (the one JSON writer every store goes through).
    // The anchor stops before the comment that follows it: the shipped page
    // carries no comments, so an anchor that crossed one would be found in
    // the source and not in the bundle, and the mutant would attack only one
    // of the two.
    from: "    text = JSON.stringify(value);\n    storage.setItem(key, text);\n  } catch {\n    return false;\n  }\n",
    to: "    text = JSON.stringify(value);\n    storage.setItem(key, text);\n  } catch {\n    return true;\n  }\n",
    killers: [CRITICAL, PERSIST] },
  { id: 'M31', area: 'persistence', file: 'index.html', attacks: 'corrupt stored JSON returned raw instead of falling back',
    from: 'return raw ? JSON.parse(raw) : fallback;', to: 'return raw ? raw : fallback;', killers: [CRITICAL, PERSIST, STATIC] },
  { id: 'M32', area: 'persistence', file: 'index.html', attacks: 'staged-write preflight probe margin removed (tight quota is not detected before writing)',
    from: 'const probeSize = netNeed + 4096 + Math.ceil(netNeed / 2);', to: 'const probeSize = netNeed;', killers: [CRITICAL, PERSIST] },
  { id: 'M33', area: 'persistence', file: 'index.html', attacks: 'a failed commit no longer rolls back the keys already written (store left half-written)',
    from: 'const rolledBack = restore(entries.map(entry => entry.key).reverse());', to: 'const rolledBack = true;', killers: [CRITICAL, PERSIST] },
  { id: 'M34', area: 'persistence', file: 'index.html', attacks: 'reset ignores a refused auxiliary-store write and reports success (the partial reset)',
    // The reset-toast bug: the three auxiliary saves must count. Dropping them from `survivors` puts the
    // success toast back on a store that refused.
    from: "const survivors = Object.keys(cleared).filter(name => !cleared[name]);",
    to: "const survivors = [];", source: 'src/app/app/file-actions.js', killers: [CRITICAL, PERSIST, FILE_ACTIONS] },
  { id: 'M35', area: 'persistence', file: 'index.html', attacks: 'a partial reset is described as a complete one',
    // The branch that appends the surviving stores. Replacing it with the bare sentence makes a partial
    // reset read exactly like a full one, which is the defect this mutant attacks.
    from: "? `${base} Không xóa được: ${survivors.join(', ')}.`",
    to: "? base",
    source: 'src/app/app/file-actions.js', killers: [CRITICAL, PERSIST, FILE_ACTIONS] },

  // ---- Telemetry: consent, client filter, server contract (index.html + api/telemetry.js)
  { id: 'M40', area: 'telemetry', file: 'index.html', attacks: 'consent enabled without a recorded decision',
    from: 'return { contract: TELEMETRY_CONTRACT, enabled: source.enabled === true && decided !== null, decidedAt: decided };', to: 'return { contract: TELEMETRY_CONTRACT, enabled: source.enabled === true, decidedAt: decided };', killers: [CRITICAL, STATIC] },
  { id: 'M41', area: 'telemetry', file: 'index.html', attacks: 'client stops redacting e-mail addresses from notes',
    from: "text = text.replace(TELEMETRY_EMAIL, '…')", to: 'text = text', killers: [CRITICAL, STATIC] },
  { id: 'M42', area: 'telemetry', file: 'index.html', attacks: 'client accepts an event kind outside the documented allowlist',
    from: 'if (!TELEMETRY_KINDS.includes(kind)) return null;', to: 'if (false) return null;', killers: [CRITICAL, STATIC] },
  { id: 'M43', area: 'telemetry', file: 'api/telemetry.js', attacks: 'server accepts an origin outside the allowlist',
    from: "if (origin && origin !== NULL_ORIGIN && !allowedOrigins().includes(origin)) {", to: "if (false) {", killers: [TELEMETRY_API, TELEMETRY_ENTRY, CRITICAL] },
  { id: 'M44', area: 'telemetry', file: 'api/telemetry.js', attacks: 'server stores a bearer token it should redact from a note',
    from: "[/\\bBearer\\s+[A-Za-z0-9._~+/-]+=*/gi, '…'],", to: '', killers: [TELEMETRY_API, TELEMETRY_ENTRY, CRITICAL] },
  { id: 'M45', area: 'telemetry', file: 'api/telemetry.js', attacks: 'server forwards unknown client fields instead of rebuilding the payload',
    from: "events: events, environment: environment }", to: "events: events, environment: environment, raw: body }", killers: [TELEMETRY_API, TELEMETRY_ENTRY, CRITICAL] },
  { id: 'M46', area: 'telemetry', file: 'api/telemetry.js', attacks: 'server rejects no oversize body (size cap removed)',
    from: 'if (size > MAX_BODY_BYTES) {', to: 'if (size > Infinity) {', killers: [TELEMETRY_API, TELEMETRY_ENTRY, CRITICAL] },

  // ---- The re-practice session: the word is asked in the exercise it was missed in (PR #118)
  // The promise the summary and the review request both make. Without the planned exercise the
  // rotation asks the word in another exercise, so the learner is asked the same word twice without
  // ever meeting it again the way they missed it. The unit suite reads the plan and the question.
  { id: 'M50', area: 'review-exercise', file: 'index.html', source: 'src/app/domain/session-plan.js',
    attacks: 'the planned exercise is dropped, so the word falls back to the classic rotation',
    from: '    item.exercise = type;\n    item.exercisePlanned = true;',
    to: '    item.exercisePlanned = true;',
    killers: [REVIEW_EXERCISE] },
  // ---- Import/export: validate-before-write, backup bounds and the history cap (learner-data.js) (TD-01)
  // The learner backup is the only path that replaces stored progress wholesale, so each refusal it makes
  // is pinned by a mutant: removing one must make a named suite fail.
  { id: 'M51', area: 'import-export', file: 'index.html', source: 'src/app/storage/learner-data.js',
    attacks: 'backup import size cap removed (an oversize file is parsed and validated without a bound)',
    from: 'if (new TextEncoder().encode(JSON.stringify(payload)).length > PROGRESS_BACKUP_MAX_BYTES) {',
    to: 'if (false) {',
    killers: [IMPORT_EXPORT_INVARIANTS, FILE_ACTIONS, BACKUP_PREVIEW, LEARNER_STORES] },
  { id: 'M52', area: 'import-export', file: 'index.html', source: 'src/app/storage/learner-data.js',
    attacks: 'backup version gate dropped (a file from another app or version is accepted)',
    from: "payload.app !== 'chuyen-anh-flashcard' || payload.version !== 1)",
    to: "payload.app !== 'chuyen-anh-flashcard')",
    killers: [IMPORT_EXPORT_INVARIANTS, FILE_ACTIONS, BACKUP_PREVIEW, LEARNER_STORES] },
  { id: 'M53', area: 'import-export', file: 'index.html', source: 'src/app/storage/learner-data.js',
    attacks: 'non-string favourite id accepted instead of refusing the whole file',
    from: "payload.favorites.some(id => typeof id !== 'string')) throw",
    to: 'false) throw',
    killers: [IMPORT_EXPORT_INVARIANTS, FILE_ACTIONS, LEARNER_STORES] },
  { id: 'M54', area: 'import-export', file: 'index.html', source: 'src/app/storage/learner-data.js',
    attacks: 'malformed history entry is kept as null instead of refusing the file',
    from: 'if (history.some(item => !item)) throw',
    to: 'if (false) throw',
    killers: [IMPORT_EXPORT_INVARIANTS, FILE_ACTIONS, LEARNER_STORES] },
  { id: 'M55', area: 'import-export', file: 'index.html', source: 'src/app/storage/learner-data.js',
    attacks: 'imported history is no longer trimmed to HISTORY_LIMIT',
    from: 'history: history.slice(-HISTORY_LIMIT),',
    to: 'history: history,',
    killers: [IMPORT_EXPORT_INVARIANTS, LEARNER_STORES, BACKUP_PREVIEW] },

  // ---- Answer-key integrity: archive asset hashes and the paper-key identity (TD-01)
  // A paper's identity is `${examId}@${contentSha256}`; an archive asset must carry a 64-hex SHA-256.
  // Either check is what stops an answer key from being bound to material it was not built from.
  { id: 'M56', area: 'answer-key', file: 'index.html', source: 'src/app/exam/archive.js',
    attacks: 'archive asset with a missing or malformed SHA-256 is accepted',
    from: "|| typeof asset.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(asset.sha256))) {",
    to: "|| typeof asset.sha256 !== 'string')) {",
    killers: [IMPORT_EXPORT_INVARIANTS, ARCHIVE_INTERN, 'tests/exam-filters.test.mjs', 'tests/static-app.test.js'] },
  { id: 'M57', area: 'answer-key', file: 'index.html', source: 'src/app/exam/rubric-grading.js',
    attacks: 'paper key drops the content hash, so two different papers share one key',
    from: 'return `${examId}@${contentSha256}`; }',
    to: 'return `${examId}`; }',
    killers: [IMPORT_EXPORT_INVARIANTS, 'tests/exam-scoring.test.js', MOCK_PERSIST] },
];

// Baseline: the unmutated copy must pass every killer set, or the harness is
// measuring nothing. Each test file is run once per distinct killer set.
function copyWorkspace() {
  // Only the files a mutant may change are real copies. Everything else is a
  // symlink to the repository, so the tests see the same sources as CI without
  // duplicating ~40 MB of data for every mutant.
  const root = mkdtempSync(join(tmpdir(), 'chuyen-mutant-'));
  // `src` is copied too: tests/file-actions.test.mjs and the other unit tests import the real modules,
  // so a mutant applied only to the bundled index.html would be invisible to them and would survive as a
  // false negative. Mutants that name a src/ file edit it; index.html mutants still edit the bundle, and
  // the two are kept consistent by applying the same edit to both where a mutant names both.
  const copied = new Set(['index.html', 'api', 'tests', 'src']);
  for (const entry of readdirSync(REPO)) {
    if (entry === '.git') continue;
    if (copied.has(entry)) continue;
    symlinkSync(join(REPO, entry), join(root, entry));
  }
  cpSync(join(REPO, 'index.html'), join(root, 'index.html'));
  cpSync(join(REPO, 'api'), join(root, 'api'), { recursive: true });
  cpSync(join(REPO, 'tests'), join(root, 'tests'), { recursive: true });
  cpSync(join(REPO, 'src'), join(root, 'src'), { recursive: true });
  return root;
}

// A suite counts as a KILL only when it ran and at least one of its tests failed.
// A suite that exits non-zero without running its tests (a SyntaxError or a
// module-load failure in the mutated file) is a LOAD FAILURE: the mutant is
// inconclusive, not killed. This is the same rule as scripts/mutation_ds1.mjs
// (CR-SR5-3), which had to be fixed after load-breaking mutants counted as kills.
// Classify one killer run from its exit status and output. Exported with the harness so the two
// rules below have direct negative controls in tests/mutation-harness-controls.test.mjs, instead of
// being verified only by a mutation run that happens not to produce them.
export function classifyKillerRun({ file, status, stdout = '', stderr = '' }) {
  if (status === 0) return { verdict: 'green' };
  const output = `${stdout}\n${stderr}`;
  // A real failure has at least one "not ok" entry named after a test. A load failure (SyntaxError,
  // a missing export, a module that throws on evaluation) is reported as one "not ok" entry named
  // after the file itself, with no test inside it.
  const notOk = [...output.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map(match => match[1].trim());
  if (notOk.some(name => name !== file)) return { verdict: 'killed' };
  // Rule: a non-zero exit with NO failing test is inconclusive, never a kill. This catches both a
  // load failure and a run that produced no test results at all (a crash, a timeout, an empty file).
  return { verdict: 'inconclusive', reason: notOk.length ? 'load-failure' : 'no-test-results' };
}

export const KILLER_TIMEOUT_SECONDS = 600;

// Runs one killer suite under GNU timeout, which signals the whole process group on expiry and
// escalates to SIGKILL after `killAfter` seconds. spawnSync's own timeout signals only the direct
// child: a worker that a mutant sends into an infinite loop survives it and keeps the stdout pipe
// open, so spawnSync never returns. That hung CI on mutant M57 (exam-scoring killer) until the job
// was cancelled at its limit. A timed-out run exits 124 with no test results, so it classifies as
// inconclusive and never as a kill.
export function runKillerProcess(cmd, args, options, seconds = KILLER_TIMEOUT_SECONDS, killAfter = 15) {
  return spawnSync('timeout', [`--kill-after=${killAfter}`, String(seconds), cmd, ...args], options);
}

export function runKillers(root, killers, runner = runKillerProcess) {
  const failing = [];
  const loadFailures = [];
  for (const file of killers) {
    const result = runner(process.execPath, ['--test', file], { cwd: root, encoding: 'utf8', timeout: (KILLER_TIMEOUT_SECONDS + 30) * 1000, env: { ...process.env, NODE_PATH: process.env.NODE_PATH || '' } });
    const verdict = classifyKillerRun({ file, status: result.status, stdout: result.stdout, stderr: result.stderr });
    if (verdict.verdict === 'killed') failing.push(file);
    else if (verdict.verdict === 'inconclusive') loadFailures.push(file);
  }
  return { failing, loadFailures };
}

// Applies the mutant to `mutant.file`, and to `mutant.source` as well when the mutant names one
// (a module whose text is also bundled into index.html). Both files must contain the anchor exactly
// once: if the module drifted from the bundle, the mutant would silently attack only one of them and
// the unit tests and the browser tests would disagree about what was being measured.
function applyMutant(root, mutant) {
  const targets = [mutant.file, ...(mutant.source ? [mutant.source] : [])];
  for (const way of targets) writeMutant(root, mutant, way);
}

function writeMutant(root, mutant, way) {
  const target = join(root, way);
  const original = readFileSync(join(REPO, way), 'utf8');
  const occurrences = original.split(mutant.from).length - 1;
  if (occurrences !== 1) throw new Error(`${mutant.id}: anchor must occur exactly once in ${way}, found ${occurrences}`);
  const mutated = original.replace(mutant.from, mutant.to);
  if (mutated === original) throw new Error(`${mutant.id}: mutation did not change ${way}`);
  // Replace the symlink/copy with a real file so the mutant never touches the repository.
  rmSync(target, { force: true });
  writeFileSync(target, mutated);
}

function main() {
  const args = process.argv.slice(2);
  const onlyIndex = args.indexOf('--only');
  const only = onlyIndex >= 0 ? args[onlyIndex + 1] : null;
  const jsonIndex = args.indexOf('--json');
  const jsonPath = jsonIndex >= 0 ? args[jsonIndex + 1] : null;
  // --exclude <test file> drops one killer from every mutant. It is used to
  // measure what the pre-existing suites kill on their own, before the critical-path
  // invariants were added, so the matrix reports both numbers honestly.
  const excludeIndex = args.indexOf('--exclude');
  const excluded = excludeIndex >= 0 ? new Set(args[excludeIndex + 1].split(',')) : new Set();
  const selected = MUTANTS.filter(m => !only || m.id === only).map(m => ({ ...m, killers: m.killers.filter(k => !excluded.has(k)) }));
  if (selected.length === 0) { console.error(`no mutant ${only}`); process.exit(2); }

  // Unmutated baseline for every distinct killer file.
  const baselineRoot = copyWorkspace();
  const allKillers = [...new Set(selected.flatMap(m => m.killers))];
  if (allKillers.length === 0) { console.error('no killer suite left after --exclude'); process.exit(2); }
  try {
    const baseline = runKillers(baselineRoot, allKillers);
    if (baseline.failing.length || baseline.loadFailures.length) {
      console.error(`baseline is not green; refusing to score mutants: ${[...baseline.failing, ...baseline.loadFailures].join(', ')}`);
      process.exit(2);
    }
  } finally {
    rmSync(baselineRoot, { recursive: true, force: true });
  }

  const rows = [];
  for (const mutant of selected) {
    const root = copyWorkspace();
    try {
      applyMutant(root, mutant);
      const { failing, loadFailures } = runKillers(root, mutant.killers);
      const killed = failing.length > 0;
      if (loadFailures.length) {
        // Inconclusive: the mutant broke a suite's load. Never a kill, and the run fails.
        rows.push({ id: mutant.id, area: mutant.area, file: mutant.file, attacks: mutant.attacks, killers: mutant.killers, killedBy: failing, loadFailures, status: 'INCONCLUSIVE-LOAD-FAILURE' });
        console.log(`${mutant.id} INCONCLUSIVE (load failure in ${loadFailures.map(f => f.replace('tests/', '')).join(', ')})`);
        process.exitCode = 2;
      } else {
        rows.push({ id: mutant.id, area: mutant.area, file: mutant.file, attacks: mutant.attacks, killers: mutant.killers, killedBy: failing, status: killed ? 'killed' : 'SURVIVED' });
        console.log(`${mutant.id} ${killed ? 'killed  ' : 'SURVIVED'} [${mutant.area}] ${mutant.attacks}${killed ? ` (by ${failing.map(f => f.replace('tests/', '')).join(', ')})` : ''}`);
      }
    } catch (error) {
      console.error(`${mutant.id}: harness error: ${error.message}`);
      process.exitCode = 2;
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }
  const killed = rows.filter(r => r.status === 'killed').length;
  const survivors = rows.filter(r => r.status === 'SURVIVED');
  const inconclusive = rows.filter(r => r.status.startsWith('INCONCLUSIVE')).length;
  console.log(`\nmutants: ${rows.length}, killed: ${killed}, survived: ${survivors.length}, inconclusive: ${inconclusive}`);
  if (jsonPath) {
    mkdirSync(dirname(jsonPath), { recursive: true });
    writeFileSync(jsonPath, JSON.stringify({ generatedBy: 'scripts/mutation_critical_paths.mjs', total: rows.length, killed, survived: survivors.length, inconclusive, rows }, null, 2) + '\n');
  }
  if (process.exitCode === 2) process.exit(2);
  process.exit(survivors.length ? 1 : 0);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
