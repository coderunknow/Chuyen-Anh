// The composition root must be able to reach every function it wires.
//
// WHY THIS TEST EXISTS. `main.js` is the composition root: it creates each
// controller and view once and hands them what they need. Two ways that can
// silently break, and both fail the same way — the name is `undefined` at
// the call site, the wiring looks right in the source, and the failure happens
// when the learner clicks the button:
//
//   1. DESTROYING A RETURNED OBJECT. `main.js` destructures the functions it
//      needs from the object a controller returns. Destructuring a name the
//      controller never returned is silent.
//
//   2. MISSING AN ACTION. A view calls `actions.something()`; if the
//      composition root never provided that action, the call is
//      `undefined(...)`.
//
// (1) is not hypothetical. `startReviewSession` was defined in
// `session-flow.js` and wired into `main.js` and into the summary's action
// list, but it was missing from the object `createSessionFlow` returns. The
// summary's "Practise these words again" button therefore called `undefined`,
// and no unit test caught it: the learn-view suite injects its own action, so
// it never sees the composition root's wiring, and the static checks read the
// source rather than the exported surface.
//
// WHAT IT CHECKS. For every controller or view that `main.js` creates, the
// names it destructures must be present on the object the factory returns,
// and every `actions.X` a module uses must be provided by `main.js`. The
// check runs against the SOURCE modules (the ones the build concatenates),
// and it fails on the pre-fix code.
//
// The scanners live in `tests/helpers/composition-root.mjs`, shared with
// `tests/composition-root-inputs.test.mjs`, so the two audits read the source
// the same way.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  collectModules,
  creationCall,
  factoryBody,
  inputKeys,
  readModule,
  returnedNames,
  usedInputNames
} from './helpers/composition-root.mjs';

const main = readModule('app/main.js');
const moduleFiles = collectModules();

test('every function main.js destructures is actually returned by its factory', () => {
  const problems = [];
  const destructurings = [...main.matchAll(/const\s*\{([^}]*)\}\s*=\s*([A-Za-z_$][\w$]*)\s*;/g)];
  assert.ok(destructurings.length > 0, 'main.js must destructure from the controllers it creates');
  for (const [, namesRaw, variable] of destructurings) {
    const names = namesRaw.split(',').map(name => name.trim().split(':')[0].trim()).filter(Boolean);
    if (!names.length) continue;
    const created = new RegExp(`const ${variable}\\s*=\\s*create([A-Za-z0-9_]+)\\(`).exec(main);
    if (!created) continue;
    const factory = `create${created[1]}`;
    const moduleFile = moduleFiles.find(file => readModule(file).includes(`export function ${factory}(`));
    if (!moduleFile) continue;
    const returned = returnedNames(factoryBody(moduleFile, factory));
    for (const name of names) {
      if (!returned.includes(name)) {
        problems.push(`${variable} (${moduleFile}): main.js destructures '${name}', but ${factory} does not return it`);
      }
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('every action a module uses is provided by the composition root', () => {
  const problems = [];
  for (const file of moduleFiles) {
    const source = readModule(file);
    const factoryMatch = source.match(/export function (create[A-Za-z]+)\(\{/);
    if (!factoryMatch) continue;
    const factory = factoryMatch[1];
    const call = creationCall(main, factory);
    if (!call) continue;
    const provided = inputKeys(main, factory, 'actions');
    if (!provided) continue;
    // The code only: a comment may NAME an action (`actions.X` in a prose
    // sentence) without calling it, and a comment is not a call site.
    for (const name of usedInputNames(source, 'actions')) {
      if (!provided.has(name)) problems.push(`${factory} (${file}): uses actions.${name}, which main.js does not provide`);
    }
  }
  assert.deepEqual(problems, [], problems.join('\n'));
});

test('the re-practice session is reachable from the composition root', () => {
  // The specific regression, named so the failure says what broke. The summary's
  // button calls it through `actions`, so a function that is defined but not
  // returned is `undefined` at the click.
  const body = factoryBody('app/session-flow.js', 'createSessionFlow');
  assert.ok(body, 'createSessionFlow must exist in the session flow module');
  assert.ok(returnedNames(body).includes('startReviewSession'),
    'createSessionFlow must return startReviewSession: the summary button calls it through actions');
  assert.match(main, /startReviewSession/,
    'main.js must wire startReviewSession into the actions the views receive');
});
