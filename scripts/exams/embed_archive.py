#!/usr/bin/env python3
"""Embed the reviewed exam-archive transcriptions in the standalone HTML.

This is a deterministic packaging step only: it preserves each transcription body
and the selected-source manifest metadata, and does not parse questions or verify answers.
"""
import argparse
import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
ARCHIVE = ROOT / 'De-chuyen-Anh-vao-10'
PLAN = ROOT / 'scripts/exams/selection.json'
HTML = ROOT / 'index.html'
MARKER = re.compile(
    r'(<script id="exam-data" type="application/json">)([\s\S]*?)(</script>)',
    re.IGNORECASE,
)


def transcription_body(path):
    text = path.read_text(encoding='utf-8')
    match = re.match(r'\A---\n[\s\S]*?\n---\n([\s\S]*)\Z', text)
    if not match:
        raise ValueError(f'Missing YAML front matter: {path.relative_to(ROOT)}')
    body = match.group(1)
    if len(body) < 5000:
        raise ValueError(f'Transcription is unexpectedly short: {path.relative_to(ROOT)}')
    return body


def build_payload():
    plan = json.loads(PLAN.read_text(encoding='utf-8'))
    keys = [record.get('key') for record in plan]
    if len(plan) != 106 or len(set(keys)) != len(keys):
        raise ValueError(f'Expected 106 unique selected records; got {len(plan)}')

    expected_paths = {ARCHIVE / f'{key}.md' for key in keys}
    actual_paths = set(ARCHIVE.glob('20*/*/*.md'))
    if expected_paths != actual_paths:
        missing = sorted(str(path.relative_to(ROOT)) for path in expected_paths - actual_paths)
        extra = sorted(str(path.relative_to(ROOT)) for path in actual_paths - expected_paths)
        raise ValueError(f'Archive/manifest mismatch; missing={missing}, extra={extra}')

    payload = []
    seen_ids = set()
    for record in plan:
        key = record['key']
        if not re.fullmatch(r'20\d\d/[a-z0-9-]+/[a-z0-9-]+', key):
            raise ValueError(f'Unsafe or malformed archive key: {key!r}')
        if record['year'] not in range(2022, 2027):
            raise ValueError(f'Unexpected exam year for {key}: {record["year"]!r}')
        if not record.get('province') or not record.get('unit_label') or not record.get('note'):
            raise ValueError(f'Incomplete archive metadata: {key}')
        source = record.get('source', '')
        if not source.startswith('https://'):
            raise ValueError(f'Expected an HTTPS provenance URL for {key}')

        body = transcription_body(ARCHIVE / f'{key}.md')
        entry_id = key.replace('/', '-')
        if entry_id in seen_ids:
            raise ValueError(f'Duplicate archive id: {entry_id}')
        seen_ids.add(entry_id)
        assets = []
        for asset in record.get('assets', []):
            if asset.get('type') not in {'pdf', 'docx', 'html'}:
                raise ValueError(f'Unsupported source type in {key}: {asset.get("type")!r}')
            assets.append({
                name: asset[name]
                for name in ('type', 'url', 'sha256', 'pages', 'label', 'original')
                if name in asset
            })
        if not assets:
            raise ValueError(f'Missing source-asset metadata: {key}')

        payload.append({
            'id': key,
            'year': record['year'],
            'province': record['province'],
            'unit': record['unit'],
            'unitLabel': record['unit_label'],
            'source': source,
            'assets': assets,
            'quality': record['quality'],
            'answers': record['answers'],
            'note': record['note'],
            'contentSha256': hashlib.sha256(body.encode('utf-8')).hexdigest(),
            'markdown': body,
        })
    keys_path = ROOT / 'data/exam-answer-keys.json'
    if not keys_path.exists():
        raise ValueError('Missing data/exam-answer-keys.json; run node scripts/exams/build_answer_keys.mjs')
    key_manifest = json.loads(keys_path.read_text(encoding='utf-8'))
    if key_manifest.get('schemaVersion') != 1:
        raise ValueError('Unsupported exam answer-key manifest schema')
    key_records = {record['id']: record for record in key_manifest.get('records', [])}
    if len(key_records) != len(key_manifest.get('records', [])) or set(key_records) != {record['id'] for record in payload}:
        raise ValueError('Answer-key manifest must contain exactly the selected exam records once')
    for record in payload:
        key_record = key_records[record['id']]
        if key_record.get('contentSha256') != record['contentSha256']:
            raise ValueError(f'Answer-key manifest is stale for {record["id"]}')
        keys = key_record.get('answerKeys')
        if not isinstance(keys, list) or any(not isinstance(k, dict) or not k.get('questionId') or not k.get('verificationStatus') for k in keys):
            raise ValueError(f'Malformed answer keys for {record["id"]}')
        record['answerKeySchemaVersion'] = 1
        record['answerKey'] = keys
        # Per-paper scored-item counts, carried down from the reviewed key manifest. The exam list
        # renders "N/M items can actually be scored (X%)" from these two numbers (issue #75: honest
        # stats). They exist in the manifest but were never copied into the payload, so the catalogue
        # had no `questionCount`/`scoredCount` and the sentence rendered as "0/0 ... (0%)" to every
        # learner. Copying them keeps one source of truth: the count is checked against the key list.
        question_count = key_record.get('questionCount')
        scored_count = key_record.get('scoredCount')
        if question_count != len(keys) or not isinstance(scored_count, int) \
                or not 0 <= scored_count <= question_count:
            raise ValueError(f'Answer-key manifest has unusable scored counts for {record["id"]}')
        record['questionCount'] = question_count
        record['scoredCount'] = scored_count

    # C6: the catalogue tier carries no markdown, so the skill and question-type axes the exam
    # list filters on have to arrive with the record rather than be derived when the dropdown is
    # opened (which would mean loading the whole 10.8 MB archive to draw a menu). The index is
    # produced by `node scripts/exams/build_content_index.mjs` from the same transcription bodies,
    # and it is bound to them by `contentSha256` exactly like the answer-key manifest: a stale
    # index would silently file every paper under the wrong axis, so it fails here instead.
    index_path = ROOT / 'data/exam-content-index.json'
    if not index_path.exists():
        raise ValueError('Missing data/exam-content-index.json; run node scripts/exams/build_content_index.mjs')
    content_index = json.loads(index_path.read_text(encoding='utf-8'))
    if content_index.get('schemaVersion') != 1:
        raise ValueError('Unsupported exam content-index schema')
    index_records = {record['id']: record for record in content_index.get('records', [])}
    if len(index_records) != len(content_index.get('records', [])) \
            or set(index_records) != {record['id'] for record in payload}:
        raise ValueError('Content index must contain exactly the selected exam records once')
    known_skills = {'listening', 'phonetics', 'lexico', 'reading', 'writing', 'speaking', 'unknown'}
    known_types = {'choice', 'multiple', 'true-false', 'text', 'essay', 'unknown'}
    for record in payload:
        entry = index_records[record['id']]
        if entry.get('contentSha256') != record['contentSha256']:
            raise ValueError(f'Content index is stale for {record["id"]}')
        skills = entry.get('skills')
        question_types = entry.get('questionTypes')
        if not isinstance(skills, list) or not skills or not set(skills) <= known_skills \
                or not isinstance(question_types, list) or not question_types \
                or not set(question_types) <= known_types:
            raise ValueError(f'Content index has unusable axes for {record["id"]}')
        record['skills'] = list(skills)
        record['questionTypes'] = list(question_types)
    return payload


# Answer-key entries repeat the same prose and the same enum names across 6,708 items. Measured on
# the shipped page: `reasoning` 0.62 MB across 2,896 distinct values, `limitations` 1.07 MB across 709
# distinct lists, and the status enums 0.46 MB between them across six to seven distinct values each.
# Interning stores each repeated value once in a table and leaves a negative index in its place, which
# is what the archive actually costs: the transcript (4.35 MB) and the per-item source citations
# (1.36 MB across 5,721 distinct values, i.e. not repeated) stay as they are, because interning them
# would add a table as large as the text it replaces.
#
# The format is lossless by construction -- `deserialize_payload(serialize_payload(x)) == x` -- and the
# decoder still accepts a plain array, so a hand-written block (the hostile-input browser suites
# replace the whole block with their own JSON) keeps loading, and an older cached page keeps working.
INTERN_SCHEMA = "exam-archive-interned/1"
# Only these answer-key fields are interned. Every one of them is a string or a list of strings in the
# reviewed manifest, and none of them can legitimately hold a negative integer -- the reference form.
INTERN_FIELDS = ("verificationStatus", "sourceStatus", "confidence", "normalization", "exemptionCategory",
                 "stimulusFallback", "ungradeableReason", "reasoning", "limitations")
INTERN_MIN_CHARS = 6   # a value shorter than its own index is not worth a table entry


def _internable(value):
    if isinstance(value, str):
        return len(value) >= INTERN_MIN_CHARS
    if isinstance(value, list) and value and all(isinstance(item, str) for item in value):
        return True
    return False


def intern_payload(payload):
    """Return (envelope, table) with repeated answer-key prose replaced by negative indices."""
    table = []
    index = {}

    def reference(value):
        probe = json.dumps(value, ensure_ascii=False, sort_keys=True)
        slot = index.get(probe)
        if slot is None:
            slot = len(table)
            index[probe] = slot
            table.append(value)
        return -slot - 1          # -1 is table[0]: zero never appears, so 0 stays an ordinary value

    interned = []
    for record in payload:
        keys = record.get("answerKey")
        if not isinstance(keys, list):
            interned.append(dict(record))
            continue
        entries = []
        for entry in keys:
            if not isinstance(entry, dict):
                entries.append(entry)
                continue
            copy = dict(entry)
            for field in INTERN_FIELDS:
                if field in copy and _internable(copy[field]):
                    copy[field] = reference(copy[field])
            entries.append(copy)
        merged = dict(record)
        merged["answerKey"] = entries
        interned.append(merged)
    return {"schema": INTERN_SCHEMA, "strings": table, "records": interned}, table


def deserialize_payload(text):
    """Inverse of serialize_payload: a plain array, or an interned envelope, becomes a record list."""
    parsed = json.loads(text) if isinstance(text, str) else text
    if isinstance(parsed, list):
        return parsed
    if not isinstance(parsed, dict) or parsed.get("schema") != INTERN_SCHEMA:
        raise ValueError("Unrecognised exam payload; expected a record list or an interned envelope")
    table = parsed.get("strings")
    records = parsed.get("records")
    if not isinstance(table, list) or not isinstance(records, list):
        raise ValueError("Interned exam payload is missing its string table or its records")
    for value in table:
        if not _internable(value):
            raise ValueError("Interned exam table holds a value that is not a string or a list of strings")

    def resolve(value):
        # An interned field legitimately holds a string, a list of strings, or null (the manifest uses
        # null for "no exemption category"). Anything else is corruption: a float or a positive integer
        # cannot be a reference, and passing it through would let a damaged table surface as a number in
        # a prose field -- which the scoring path would then grade as an answer.
        if value is None or isinstance(value, (str, list)):
            return value
        if isinstance(value, bool) or not isinstance(value, int) or value >= 0:
            raise ValueError(f"Interned exam field holds a value that is not a reference: {value!r}")
        slot = -value - 1
        if slot >= len(table):
            raise ValueError(f"Interned exam reference {value} is outside the string table")
        return table[slot]

    expanded = []
    for record in records:
        if not isinstance(record, dict):
            raise ValueError("Interned exam records must be objects")
        keys = record.get("answerKey")
        if not isinstance(keys, list):
            expanded.append(dict(record))
            continue
        entries = []
        for entry in keys:
            if not isinstance(entry, dict):
                raise ValueError("Interned exam answer-key entries must be objects")
            copy = dict(entry)
            for field in INTERN_FIELDS:
                if field in copy:
                    copy[field] = resolve(copy[field])
            entries.append(copy)
        merged = dict(record)
        merged["answerKey"] = entries
        expanded.append(merged)
    return expanded


def serialize_payload(payload):
    # A script element is parsed as raw text even when its type is application/json, and the
    # tokenizer recognises its end tag ASCII-case-insensitively: `</ScRiPt>` closes the block
    # exactly as `</script>` does, whatever the MIME type claims. The escape therefore targets
    # `</` rather than `</script` -- and `</` itself needs no case handling, because `<` and `/`
    # are caseless, so one plain replace already covers every variant of the end tag. `\/` is a
    # legal JSON escape that decodes back to `/`, which is why json.loads cannot tell. Escaping
    # the whole `<` instead is not an option: `\<` is not a valid JSON escape and the decoder
    # would refuse the block outright.
    envelope, _table = intern_payload(payload)
    raw = json.dumps(envelope, ensure_ascii=False, separators=(',', ':'))
    raw = raw.replace('</', '<\\/')
    return raw


def update_html(check=False):
    source = HTML.read_text(encoding='utf-8')
    matches = list(MARKER.finditer(source))
    if len(matches) != 1:
        raise ValueError(f'Expected exactly one exam-data script block; found {len(matches)}')
    payload = build_payload()
    serialized = serialize_payload(payload)
    match = matches[0]
    current = match.group(2).strip()
    if check:
        if current != serialized:
            raise SystemExit('Standalone HTML exam archive is out of sync; run python scripts/exams/embed_archive.py')
        print(f'Standalone HTML embeds {len(payload)} exam transcriptions ({sum(len(r["markdown"].encode("utf-8")) for r in payload):,} text bytes).')
        return

    updated = source[:match.start(2)] + '\n' + serialized + '\n' + source[match.end(2):]
    HTML.write_text(updated, encoding='utf-8')
    size = HTML.stat().st_size
    text_bytes = sum(len(record['markdown'].encode('utf-8')) for record in payload)
    print(f'Embedded {len(payload)} exam transcriptions ({text_bytes:,} text bytes); standalone HTML is {size:,} bytes.')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true', help='verify the HTML block without writing it')
    args = parser.parse_args()
    update_html(check=args.check)


if __name__ == '__main__':
    main()
