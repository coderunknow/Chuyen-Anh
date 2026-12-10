// Prevent concurrent mutation audits from changing shared repository files at
// the same time (for example, mutation_audit_scripts.mjs and mutation_cr_scrub.mjs
// both exercise app/tests that read index.html). The lock is an atomic hard-link
// in the OS temp directory, scoped to this checkout; stale same-host PIDs are
// reclaimed under an atomic recovery guard; live/remote owners and abandoned
// recovery guards fail closed rather than risking removal of a replacement lock.
import { hostname } from 'node:os';
import { randomUUID, createHash } from 'node:crypto';
import {
  linkSync,
  mkdirSync,
  readFileSync,
  rmdirSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

export function mutationLockPath(repositoryRoot) {
  const root = resolve(repositoryRoot);
  const digest = createHash('sha256').update(root).digest('hex').slice(0, 16);
  return join(tmpdir(), `chuyen-anh-mutation-${digest}.lock`);
}

function lockState(path) {
  let contents;
  try { contents = readFileSync(path, 'utf8'); }
  catch (error) { return error.code === 'ENOENT' ? { missing: true } : { unreadable: true }; }
  try {
    const parsed = JSON.parse(contents);
    if (Number.isInteger(parsed.pid) && parsed.pid > 0 && typeof parsed.host === 'string') return { owner: parsed };
  } catch {}
  return { unreadable: true };
}

function lockOwner(path) {
  return lockState(path).owner || null;
}

function reclaimStaleLock(path) {
  const reclaimPath = `${path}.reclaim`;
  try { mkdirSync(reclaimPath, { mode: 0o700 }); }
  catch (error) {
    if (error.code === 'EEXIST') {
      throw new Error(`Another mutation audit is recovering ${basename(path)}, or a stale recovery guard remains at ${reclaimPath}. Confirm no audit is running before removing that guard; acquisition fails closed meanwhile.`);
    }
    throw error;
  }
  try {
    const state = lockState(path);
    if (state.missing) return;
    if (state.unreadable || isAlive(state.owner)) {
      const current = state.owner;
      const who = current ? `${current.label} (pid ${current.pid} on ${current.host})` : 'an unreadable lock owner';
      throw new Error(`Another mutation audit holds ${basename(path)}: ${who}. Wait for it to finish; do not run mutation audits in parallel.`);
    }
    // The recovery directory serializes all stale-owner checks and removals.
    // Without it, two reclaimers can both read the old PID; one then acquires
    // a replacement lock which the other contender accidentally unlinks.
    try { unlinkSync(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  } finally {
    try { rmdirSync(reclaimPath); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
}

function isAlive(owner) {
  if (!owner || owner.host !== hostname()) return true;
  try {
    process.kill(owner.pid, 0);
    return true;
  } catch (error) {
    return error.code === 'EPERM';
  }
}

export function acquireMutationLock(label, { repositoryRoot, lockPath } = {}) {
  if (!label || typeof label !== 'string') throw new TypeError('mutation lock label is required');
  const path = lockPath || mutationLockPath(repositoryRoot || process.cwd());
  const token = randomUUID();
  const owner = { pid: process.pid, host: hostname(), label, token, startedAt: new Date().toISOString() };

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const temporary = `${path}.${process.pid}.${token}.tmp`;
    writeFileSync(temporary, JSON.stringify(owner), { flag: 'wx', mode: 0o600 });
    try {
      linkSync(temporary, path);
      unlinkSync(temporary);
      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        process.removeListener('exit', release);
        const current = lockOwner(path);
        if (current?.token === token) {
          try { unlinkSync(path); } catch (error) { if (error.code !== 'ENOENT') throw error; }
        }
      };
      process.once('exit', release);
      return release;
    } catch (error) {
      try { unlinkSync(temporary); } catch (cleanupError) { if (cleanupError.code !== 'ENOENT') throw cleanupError; }
      if (error.code !== 'EEXIST') throw error;

      reclaimStaleLock(path);
    }
  }
  throw new Error(`Could not acquire mutation lock ${basename(path)} after stale-lock recovery`);
}
