// The composition root must provide every input its views read.
//
// WHY THIS TEST EXISTS. `main.js` is the composition root: it creates each
// controller and view once and hands them what they need. A view reads those
// inputs by name — `data.cefrDeck()`, `format.escapeHtml(...)` — so a name
// the root never provides is `undefined(...)` at the call site. The wiring
// looks right in the source, nothing fails at build time, and the failure
// happens when the learner clicks.
//
// The same failure mode has already shipped once in this shape:
// `startReviewSession` was defined in the session flow and wired into the
// summary, but it was missing from the object `createSessionFlow` returns,
// so the summary's "Practise these words again" button called `undefined`.
// That case is covered by `tests/session-flow-exports.test.mjs`. This suite
// covers the OTHER inputs of the same wiring: the `data` and `format` objects
// each view is created with.
//
// WHAT IT CHECKS. For every view `main.js` creates with a `state:`, `live:`,
// `data:` or `format:` input, every `state.X` / `live.X` / `data.X` /
// `format.X` the module reads must be a key of the object `main.js` passes.
// The scan reads the SOURCE modules (the ones the build concatenates) and
// skips comments and strings, so an import path like `../ui/format.js` is not
// a call site.
//
// WHAT IT DOES NOT CLAIM. It reads the source, not the running page: it
// cannot see a name that is provided under a different spelling, and it does
// not check what the provided function does. It is a wiring guard, not a
// behaviour test. One limitation is stated rather than hidden: a module that
// shadows the input name with a local variable (`const state =
// container.querySelector(...)`) would be read as a use of the input, so such
// a module must not be given an input of that name.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  collectModules,
  factoryBody,
  inputKeys,
  objectKeys,
  readModule,
  returnedNames,
  usedInputNames
} from './helpers/composition-root.mjs';

const main = readModule('app/main.js');
const moduleFiles = collectModules();

// The inputs `main.js` hands to a view, and the name each one is read by.
const VIEW_INPUTS = ['state', 'live', 'data', 'format'];

test('every input a view reads is provided by the composition root', () => {
  const problems = [];
  let checked = 0;
  const covered = [];
  for (const file of moduleFiles) {
    const source = readModule(file);
    const factoryMatch = source.match(/export function (create[A-Za-z]+)\(\{/);
    if (!factoryMatch) continue;
    const factory = factoryMatch[1];
    for (const input of VIEW_INPUTS) {
      const provided = inputKeys(main, factory, input);
      if (!provided) continue;
      const used = usedInputNames(source, input);
      if (!used.length) continue;
      checked += used.length;
      covered.push(`${factory}.${input}`);
      for (const name of used) {
        if (!provided.has(name)) {
          problems.push(`${factory} (${file}): reads ${input}.${name}, which main.js does not provide`);
        }
      }
    }
  }
  assert.ok(checked > 40, `the audit must actually check the views (checked ${checked} names)`);
  // Every view `main.js` creates must be covered, or the audit silently
  // checks less than it claims.
  for (const view of ['createLearnView', 'createDashboardView', 'createSearchView', 'createPhraseView', 'createSettingsView', 'createStudyConfigView']) {
    assert.ok(covered.some(entry => entry.startsWith(`${view}.`)), `${view} must be covered by the audit`);
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every factory main.js creates is one the audit can read', () => {
  // A factory the audit cannot find is a factory it cannot check, so the
  // guard above would silently cover less than it claims.
  const created = [...main.matchAll(/= (create[A-Za-z]+)\(\{/g)].map(match => match[1]);
  assert.ok(created.length >= 6, `main.js must create the views (found ${created.length})`);
  const missing = [];
  for (const factory of created) {
    const file = moduleFiles.find(candidate => readModule(candidate).includes(`export function ${factory}(`));
    if (!file) { missing.push(`${factory}: no module under src/app exports it`); continue; }
    if (!factoryBody(file, factory)) missing.push(`${factory}: ${file} does not export it as a factory function`);
  }
  assert.deepEqual(missing, [], missing.join('\n'));
});

test('the audit reaches the view that started it', () => {
  // The regression that motivated this file: the re-practice button calls
  // `actions.startReviewSession`, and the session flow must return it.
  const body = factoryBody('app/session-flow.js', 'createSessionFlow');
  assert.ok(body, 'createSessionFlow must exist in the session flow module');
  assert.ok(returnedNames(body).includes('startReviewSession'),
    'createSessionFlow must return startReviewSession: the summary button calls it through actions');
  const learnView = readModule('app/learn-view.js');
  assert.ok(usedInputNames(learnView, 'actions').includes('startReviewSession'),
    'the summary view must call actions.startReviewSession');
});

/* ---------------------------------------------------------------- the scanner */

test('the scanner reads the direct keys of an object, and nothing else', () => {
  // A value is not a key. The audit that reads the returned names must not
  // find a name in a value, or renaming a returned property would pass the
  // audit that says the factory still returns it.
  const keys = objectKeys('{ renamed: startReviewSession }');
  assert.deepEqual([...keys], ['renamed'], 'the value is not a key');
  assert.ok(!keys.has('startReviewSession'));

  // A shorthand property IS a key: that is how the factories return them.
  assert.deepEqual([...objectKeys('{ startReviewSession, other: 1 }')],
    ['startReviewSession', 'other']);

  // The keys of a nested object belong to the nested object.
  assert.deepEqual([...objectKeys('{ actions: { toast: 1, render: 2 }, state: {} }')],
    ['actions', 'state']);

  // A comment before a property is not part of it.
  assert.deepEqual([...objectKeys('{ // the name\n  startReviewSession }')],
    ['startReviewSession']);

  // An accessor names the property after the keyword.
  assert.deepEqual([...objectKeys('{ get session() { return 1; } }')], ['session']);
});

test('a renamed returned property is caught by the audit', () => {
  // The mutation the scanner has to catch: the factory still defines the
  // function, but no longer returns it under the name the root destructures.
  const body = factoryBody('app/session-flow.js', 'createSessionFlow');
  const mutated = body.replace('    startReviewSession,', '    renamed: startReviewSession,');
  assert.ok(!returnedNames(mutated).includes('startReviewSession'),
    'the renamed property is not reported as the returned name');
});
