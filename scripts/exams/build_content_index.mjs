#!/usr/bin/env node
// C6 — precompute each record's skill and question-type index so the exam list can filter on
// those two axes while it is still on the catalogue tier.
//
// Why this file exists. `filterExamArchive({ skill, questionType })` reads `record.skills` and
// `record.questionTypes`, and `deriveExamContentIndex()` is the only thing that assigns them —
// but it takes parsed questions, and the catalogue carries no markdown. The alternative was for
// the list screen to load the full 10.8 MB archive to draw a dropdown, which is exactly what the
// catalogue tier exists to avoid. So the index is computed here, once, at build time, and
// embedded next to the counts the list already reads (`questionCount`/`scoredCount` come down
// the same way from `data/exam-answer-keys.json`).
//
// Fail-closed on three things, because a stale index would silently mis-file every paper:
//   * the transcription body must hash to the `contentSha256` the reviewed key manifest records,
//     so the index can never be computed from a different text than the one being shipped;
//   * every skill and question type must be a value the profile vocabulary declares, so a parser
//     change that invents a seventh skill cannot reach a dropdown;
//   * the output is compared byte for byte in `--check`, so CI fails when the index and the
//     transcriptions disagree.
//
// Deterministic and offline: no network, no clock, stable ordering (selection.json's own order).

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const check = process.argv.includes('--check');
const OUT = path.join(root, 'data/exam-content-index.json');
const ARCHIVE_DIR = path.join(root, 'De-chuyen-Anh-vao-10');

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const appSource = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(appSource, 'utf8').toString('base64')}`);

const plan = JSON.parse(fs.readFileSync(path.join(root, 'scripts/exams/selection.json'), 'utf8'));
const keyManifest = JSON.parse(fs.readFileSync(path.join(root, 'data/exam-answer-keys.json'), 'utf8'));
const keyRecords = new Map(keyManifest.records.map(record => [record.id, record]));

const SKILLS = new Set(app.EXAM_CONTENT_SKILLS);
const TYPES = new Set([...app.EXAM_RESPONSE_TYPES, 'unknown']);

// The same front-matter rule `scripts/exams/embed_archive.py::transcription_body` applies, and
// the same length floor. Two implementations of a three-line rule is deliberate: the hash check
// below is what keeps them honest, and it fails closed rather than trusting either side.
function transcriptionBody(key, file) {
  const text = fs.readFileSync(file, 'utf8');
  const match = text.match(/^---\n[\s\S]*?\n---\n([\s\S]*)$/);
  if (!match) throw new Error(`Missing YAML front matter: De-chuyen-Anh-vao-10/${key}.md`);
  const body = match[1];
  if (body.length < 5000) throw new Error(`Transcription is unexpectedly short: De-chuyen-Anh-vao-10/${key}.md`);
  return body;
}

const records = [];
for (const entry of plan) {
  const key = entry.key;
  const manifest = keyRecords.get(key);
  if (!manifest) throw new Error(`Answer-key manifest has no record for ${key}; run node scripts/exams/build_answer_keys.mjs`);
  const body = transcriptionBody(key, path.join(ARCHIVE_DIR, ...key.split('/')) + '.md');
  const sha = crypto.createHash('sha256').update(body, 'utf8').digest('hex');
  if (sha !== manifest.contentSha256) {
    throw new Error(`contentSha256 mismatch for ${key}: the index would be computed from different text than the shipped archive`);
  }
  const questions = app.parseExamQuestions(body, key);
  const index = app.deriveExamContentIndex(questions);
  for (const skill of index.skills) {
    if (!SKILLS.has(skill)) throw new Error(`${key} derived unknown skill ${JSON.stringify(skill)}`);
  }
  for (const type of index.questionTypes) {
    if (!TYPES.has(type)) throw new Error(`${key} derived unknown question type ${JSON.stringify(type)}`);
  }
  if (!index.skills.length || !index.questionTypes.length) throw new Error(`${key} produced an empty content index`);
  records.push({
    id: key,
    contentSha256: sha,
    skills: index.skills,
    questionTypes: index.questionTypes,
  });
}

if (records.length !== plan.length) throw new Error(`Indexed ${records.length} of ${plan.length} selected records`);

const payload = `${JSON.stringify({
  schemaVersion: 1,
  generatedBy: 'scripts/exams/build_content_index.mjs',
  records,
}, null, 2)}\n`;

if (check) {
  if (!fs.existsSync(OUT)) {
    console.error('data/exam-content-index.json is missing; run node scripts/exams/build_content_index.mjs');
    process.exit(1);
  }
  const current = fs.readFileSync(OUT, 'utf8');
  if (current !== payload) {
    console.error('data/exam-content-index.json is stale; run node scripts/exams/build_content_index.mjs');
    process.exit(1);
  }
  const skills = new Set(records.flatMap(record => record.skills));
  console.log(`content index ok: ${records.length} records, ${skills.size} distinct skills, ${new Set(records.flatMap(r => r.questionTypes)).size} distinct question types.`);
} else {
  fs.writeFileSync(OUT, payload, 'utf8');
  const skills = new Set(records.flatMap(record => record.skills));
  console.log(`wrote data/exam-content-index.json (${records.length} records, ${skills.size} distinct skills).`);
}
