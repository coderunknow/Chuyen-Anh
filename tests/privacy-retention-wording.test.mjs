// P0-04 (PR #121 plan, owner OWNER-3 2026-12-24): the privacy text describes the retention mechanism that exists.
// Expiry is set per row and enforced only by a cleanup that runs with an accepted report (write-triggered).
// No scheduled job exists. This suite fails if the text claims an automatic purge, or if a scheduled job is added
// without the text and this suite being updated together.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const privacy = readFileSync(path.join(root, 'PRIVACY.md'), 'utf8');
const migrationsDir = path.join(root, 'supabase', 'migrations');
const migrations = readdirSync(migrationsDir).filter(name => name.endsWith('.sql'))
  .map(name => readFileSync(path.join(migrationsDir, name), 'utf8'));
const allSql = migrations.join('\n');

test('the migrations contain no scheduled job (no pg_cron schedule)', () => {
  assert.ok(!/cron\.schedule\s*\(/i.test(allSql), 'a pg_cron schedule would make the 90-day statement automatic; update PRIVACY.md with it');
  assert.ok(!/cron\.job/i.test(allSql), 'no cron job table writes');
});

test('the purge is write-triggered: the ingest path calls telemetry.purge_expired()', () => {
  assert.match(allSql, /create or replace function telemetry\.purge_expired\(\)/);
  assert.match(allSql, /perform telemetry\.purge_expired\(\)/);
});

test('the privacy text states the 90-day expiry and that there is no scheduled cleanup', () => {
  assert.match(privacy, /expiry of \*\*90 days\*\*/);
  assert.match(privacy, /There is no scheduled cleanup/);
  assert.match(privacy, /expired rows remain in the database/);
});

test('the privacy text does not claim an automatic 90-day deletion', () => {
  assert.doesNotMatch(privacy, /Records expire after \*\*90 days\*\*\./);
  assert.doesNotMatch(privacy, /automatically (?:deleted|purged) after 90 days/i);
});

test('the Vietnamese text also says there is no background schedule', () => {
  assert.match(privacy, /Hiện \*\*không có lịch chạy nền\*\*/);
});
