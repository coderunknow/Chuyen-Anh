import assert from 'node:assert/strict';
import test from 'node:test';
import { hostname } from 'node:os';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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
