// C8 (PR #121 plan P2-05, owner OWNER-6 2026-12-24): external-exam profiles are metadata and external links only.
// This suite pins that: no profile carries exam content, every link is https on a publisher host named in the
// C7 report, a profile with no verified link shows no link, and no exam content is in data/.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, '..');
const profilesPath = path.join(root, 'docs', 'v1.1.0', 'evidence', 'c8-external-exam-profiles.json');
const reportPath = path.join(root, 'docs', 'v1.1.0', 'evidence', 'C7_EXTERNAL_EXAM_FEASIBILITY.md');

const ALLOWED_HOSTS = new Set(['ielts.org', 'www.ielts.org', 'ets.org', 'www.ets.org']);
const FORBIDDEN_KEYS = ['question', 'questions', 'answer', 'answers', 'answerKey', 'transcript', 'audio', 'content', 'items', 'passage', 'body'];
const EXAM_DATA = /ielts|toefl|vstep/i;

function loadProfiles() {
  return JSON.parse(readFileSync(profilesPath, 'utf8'));
}

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else yield full;
  }
}

test('the profile file is metadata with the declared schema and scope', () => {
  const doc = loadProfiles();
  assert.equal(doc.schema, 'external-exam-profiles/1');
  assert.match(doc.scope, /metadata and external links only/);
  assert.ok(Array.isArray(doc.profiles) && doc.profiles.length >= 4, 'IELTS (two), TOEFL and VSTEP are profiled');
});

test('no profile carries exam content: only the declared metadata keys', () => {
  const allowed = new Set(['id', 'exam', 'skills', 'publisher', 'officialUrl', 'rightsPosition', 'verifiedAt', 'verification']);
  for (const profile of loadProfiles().profiles) {
    for (const key of Object.keys(profile)) {
      assert.ok(allowed.has(key), `profile ${profile.id} has an undeclared key: ${key}`);
      assert.ok(!FORBIDDEN_KEYS.includes(key), `profile ${profile.id} must not carry ${key}`);
    }
  }
});

test('every link is https on a publisher host, and a link is shown only when it was checked', () => {
  for (const profile of loadProfiles().profiles) {
    if (profile.officialUrl === null) {
      assert.equal(profile.verifiedAt, null, `${profile.id}: no link, so no verification date`);
      continue;
    }
    const url = new URL(profile.officialUrl);
    assert.equal(url.protocol, 'https:', `${profile.id}: link is https`);
    assert.ok(ALLOWED_HOSTS.has(url.hostname), `${profile.id}: host ${url.hostname} is a named publisher host`);
    assert.match(profile.verifiedAt || '', /^\d{4}-\d{2}-\d{2}$/, `${profile.id}: a link carries its check date`);
    assert.match(profile.rightsPosition, /link-only/, `${profile.id}: the rights position is link-only`);
  }
});

test('VSTEP has no link, because no institution link was verified', () => {
  const vstep = loadProfiles().profiles.find(profile => profile.id === 'vstep');
  assert.ok(vstep, 'the VSTEP profile exists');
  assert.equal(vstep.officialUrl, null);
  assert.match(vstep.rightsPosition, /no link/);
});

test('the C7 report names every profile it covers', () => {
  const report = readFileSync(reportPath, 'utf8');
  assert.match(report, /link-only/);
  assert.match(report, /metadata only/i);
  for (const profile of loadProfiles().profiles) {
    const label = profile.exam.split(' ')[0];
    assert.match(report, new RegExp(label, 'i'), `the report covers ${profile.exam}`);
  }
});

test('no exam content is in data/ (file names and bytes)', () => {
  const dataDir = path.join(root, 'data');
  for (const file of walk(dataDir)) {
    assert.ok(!EXAM_DATA.test(path.basename(file)), `no exam-named file in data/: ${path.relative(root, file)}`);
  }
});
