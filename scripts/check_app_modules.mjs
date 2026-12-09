#!/usr/bin/env node
// Links and evaluates every application module listed in src/app/modules.json.
//
// A module that imports a name another module does not export, or that reads a
// binding before its module has initialised it, fails here with the module name.
// The check runs each module as a real ES module (no browser, no DOM), so it catches
// graph errors that the concatenated single-file build would otherwise hide.
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = path.join(ROOT, 'src', 'app');
const order = JSON.parse(await readFile(path.join(APP, 'modules.json'), 'utf8'));

const failures = [];
for (const file of order) {
  try {
    await import(pathToFileURL(path.join(APP, file)).href);
  } catch (error) {
    failures.push(`${file}: ${String(error.message).split('\n')[0]}`);
  }
}
if (failures.length) {
  console.error(failures.join('\n'));
  process.exit(1);
}
console.log(`ok: ${order.length} application modules link and evaluate`);
