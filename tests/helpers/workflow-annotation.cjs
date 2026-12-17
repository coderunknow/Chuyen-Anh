'use strict';
// Surface a browser-suite failure where a runner's log is not readable.
//
// GitHub stores Actions logs on a blob host that many environments cannot reach, and a step that
// merely exits non-zero leaves a single annotation, "Process completed with exit code 1". A
// `::error::` workflow command creates an annotation instead, which the check-runs API returns: the
// WCAG gate and the learning suites can therefore be diagnosed from the repository's own API even
// when the log itself cannot be fetched (this is exactly how the 2026-12-15 hosted a11y failure was
// found to be unreadable — the gate had failed, and the only clue was an exit code).
//
// Escaping follows the workflow-command grammar: `%` is `%25`, CR is `%0D`, LF is `%0A`. Outside
// Actions nothing is printed, so local runs keep their plain Node assertion output.

const MAX = 900;

function escapeWorkflowMessage(text) {
  return String(text)
    .replace(/%/g, '%25')
    .replace(/\r/g, '%0D')
    .replace(/\n/g, '%0A');
}

function formatWorkflowError(error, { label = 'suite' } = {}) {
  const detail = [
    error && error.message ? error.message : String(error),
    error && error.expected !== undefined && error.actual !== undefined
      ? `expected ${JSON.stringify(error.expected).slice(0, 160)}, actual ${JSON.stringify(error.actual).slice(0, 160)}`
      : ''
  ].filter(Boolean).join(' | ');
  return `${label}: ${escapeWorkflowMessage(detail).slice(0, MAX)}`;
}

// Returns whether an annotation was emitted, so a test can pin the behaviour without an Actions env.
function announceFailure(error, { label = 'suite', env = process.env, write = (line) => process.stdout.write(`${line}\n`) } = {}) {
  if (!env.GITHUB_ACTIONS) return false;
  write(`::error::${formatWorkflowError(error, { label })}`);
  return true;
}

module.exports = { announceFailure, escapeWorkflowMessage, formatWorkflowError };
