// The release identity, read from the single place that declares it.
//
// Why this exists: `#app-version` on the settings screen is rendered from
// APP_VERSION in src/app/core/constants.js, and the offline cache name is derived
// from the same string. Several suites used to assert a typed literal ('v1.0.0')
// instead, which turned every release into a test edit and — worse — made a
// forgotten bump look like a passing suite once the literal was updated by habit
// rather than by check. Reading the declaration makes the assertion test the
// coupling (page renders what the sources declare) instead of the constant.
//
// The same argument is in tests/service-worker.test.cjs §version coupling and in
// DESIGN_LOG's 2026-12-10 entry, which recorded the drift this prevents.
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..', '..');
const DECLARATION = /^export const APP_VERSION = '([^']+)';$/m;

/** The version src/app/core/constants.js declares. Throws if it is missing or duplicated. */
function declaredVersion() {
  const sources = fs.readFileSync(path.join(ROOT, 'src', 'app', 'core', 'constants.js'), 'utf8');
  const hits = [...sources.matchAll(/^export const APP_VERSION = '([^']+)';$/gm)].map(match => match[1]);
  if (hits.length !== 1) {
    throw new Error(`src/app/core/constants.js must declare exactly one APP_VERSION, found ${hits.length}`);
  }
  return hits[0];
}

/** The version the built page declares. A page that still carries the previous
 *  release means scripts/build_app.py was not re-run after the bump. */
function pageVersion() {
  const page = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const hits = [...page.matchAll(/^\s*export const APP_VERSION = '([^']+)';$/gm)].map(match => match[1]);
  if (hits.length !== 1) {
    throw new Error(`index.html must carry one APP_VERSION declaration, found ${hits.length}`);
  }
  return hits[0];
}

module.exports = { declaredVersion, pageVersion, DECLARATION };
