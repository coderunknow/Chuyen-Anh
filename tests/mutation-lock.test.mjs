import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import test from 'node:test';
import { hostname } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireMutationLock } from '../scripts/mutation_lock.mjs';

function fixture() {
  const directory = mkdtempSync(join(tmpdir(), 'mutation-lock-test-'));
  return { directory, lockPath: join(directory, 'audit.lock') };
}

test('mutation lock serializes concurrent harnesses and releases idempotently', () => {
  const { directory, lockPath } = fixture();
  try {
    const release = acquireMutationLock('first', { lockPath });
    assert.throws(() => acquireMutationLock('second', { lockPath }), /Another mutation audit holds/);
    assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).label, 'first');
    release();
    release();
    const releaseAgain = acquireMutationLock('third', { lockPath });
    releaseAgain();
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('mutation lock serializes stale-owner reclamation and leaves a replacement owner untouched', () => {
  const { directory, lockPath } = fixture();
  const reclaimPath = `${lockPath}.reclaim`;
  try {
    writeFileSync(lockPath, JSON.stringify({ pid: 2147483647, host: hostname(), label: 'stale owner' }));
    mkdirSync(reclaimPath);
    assert.throws(() => acquireMutationLock('contender', { lockPath }), /recovering.*fails closed/);
    assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).label, 'stale owner',
      'a contender without the recovery guard must not unlink the stale pathname');

    writeFileSync(lockPath, JSON.stringify({ pid: process.pid, host: hostname(), label: 'replacement owner' }));
    rmSync(reclaimPath, { recursive: true });
    assert.throws(() => acquireMutationLock('must not replace live owner', { lockPath }), /replacement owner/);
    assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).label, 'replacement owner');
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test('exactly one concurrent process reclaims a stale owner and retains the replacement lock', async () => {
  const { directory, lockPath } = fixture();
  const startPath = join(directory, 'start');
  const releasePath = join(directory, 'release');
  const workerCount = 8;
  const moduleUrl = new URL('../scripts/mutation_lock.mjs', import.meta.url).href;
  const worker = `
    import fs from 'node:fs';
    import { join } from 'node:path';
    const { acquireMutationLock } = await import(${JSON.stringify(moduleUrl)});
    const [lockPath, dir, startPath, releasePath] = process.argv.slice(1);
    const wait = new Int32Array(new SharedArrayBuffer(4));
    const resultPath = join(dir, process.pid + '.result');
    fs.writeFileSync(join(dir, process.pid + '.ready'), 'ready');
    while (!fs.existsSync(startPath)) Atomics.wait(wait, 0, 0, 5);
    try {
      const release = acquireMutationLock('parallel contender', { lockPath });
      fs.writeFileSync(resultPath, 'acquired');
      while (!fs.existsSync(releasePath)) Atomics.wait(wait, 0, 0, 5);
      release();
    } catch (error) {
      fs.writeFileSync(resultPath, 'blocked:' + error.message);
    }
  `;
  const children = Array.from({ length: workerCount }, () => spawn(process.execPath,
    ['--input-type=module', '-e', worker, lockPath, directory, startPath, releasePath],
    { stdio: 'ignore' }));
  const waitFor = async predicate => {
    const deadline = Date.now() + 10000;
    while (!predicate()) {
      if (Date.now() >= deadline) throw new Error('concurrent stale-lock test timed out');
      await delay(10);
    }
  };
  try {
    writeFileSync(lockPath, JSON.stringify({ pid: 2147483647, host: hostname(), label: 'stale owner' }));
    await waitFor(() => readdirSync(directory).filter(name => name.endsWith('.ready')).length === workerCount);
    writeFileSync(startPath, 'go');
    await waitFor(() => readdirSync(directory).filter(name => name.endsWith('.result')).length === workerCount);
    const resultFiles = readdirSync(directory).filter(name => name.endsWith('.result'));
    const results = resultFiles.map(name => readFileSync(join(directory, name), 'utf8'));
    assert.equal(results.filter(result => result === 'acquired').length, 1,
      'one contender owns the replacement lock; every other concurrent contender is rejected');
    const ownerPid = JSON.parse(readFileSync(lockPath, 'utf8')).pid;
    assert.equal(readFileSync(join(directory, `${ownerPid}.result`), 'utf8'), 'acquired',
      'no losing reclaimer unlinked the winning process replacement');
  } finally {
    writeFileSync(startPath, 'go');
    writeFileSync(releasePath, 'release');
    for (const child of children) {
      if (child.exitCode === null) child.kill();
    }
    await Promise.all(children.map(child => new Promise(resolve => {
      if (child.exitCode !== null) resolve();
      else child.once('close', resolve);
    })));
    rmSync(directory, { recursive: true, force: true });
  }
});

test('mutation lock reclaims a dead same-host owner and rejects unverifiable owners', () => {
  const { directory, lockPath } = fixture();
  try {
    writeFileSync(lockPath, JSON.stringify({ pid: 2147483647, host: hostname(), label: 'dead owner' }));
    const release = acquireMutationLock('recovered', { lockPath });
    assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).label, 'recovered');
    release();

    writeFileSync(lockPath, JSON.stringify({ pid: 2147483647, host: 'other-host', label: 'remote owner' }));
    assert.throws(() => acquireMutationLock('must fail closed', { lockPath }), /unreadable lock owner|remote owner/);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
