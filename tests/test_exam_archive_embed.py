import hashlib
import json
import re
import unittest
from pathlib import Path

from scripts.exams.embed_archive import (ARCHIVE, HTML, INTERN_FIELDS, INTERN_SCHEMA, MARKER,
                                build_payload, deserialize_payload, intern_payload,
                                serialize_payload)

ROOT = Path(__file__).resolve().parents[1]


class ExamArchiveEmbedTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.payload = build_payload()
        cls.html = HTML.read_text(encoding='utf-8')
        matches = list(MARKER.finditer(cls.html))
        if len(matches) != 1:
            raise AssertionError(f'Expected one exam-data block, found {len(matches)}')
        cls.embedded = matches[0].group(2).strip()

    def test_standalone_block_matches_deterministic_archive_build(self):
        self.assertEqual(self.embedded, serialize_payload(self.payload))
        # The block is the interned envelope, so the count that matters is the count of records the
        # decoder hands back, not the number of keys in the envelope.
        envelope = json.loads(self.embedded)
        self.assertEqual(envelope['schema'], INTERN_SCHEMA)
        data = deserialize_payload(self.embedded)
        self.assertEqual(len(data), 106)
        self.assertEqual(len({record['id'] for record in data}), 106)
        self.assertIsNone(re.search(r'</script', self.embedded, flags=re.IGNORECASE))
        self.assertGreater(sum(len(record['markdown'].encode('utf-8')) for record in data), 3_900_000)

    def test_interning_is_lossless_and_actually_smaller(self):
        # Two properties, both needed: the encoding must not change a single decoded value (the
        # transcripts feed scoring and the paperKey hashes the history store, so a drift here would
        # silently invalidate stored results), and it must be worth its complexity.
        envelope, table = intern_payload(self.payload)
        self.assertEqual(deserialize_payload(envelope), self.payload)
        plain = json.dumps(self.payload, ensure_ascii=False, separators=(',', ':'))
        interned = json.dumps(envelope, ensure_ascii=False, separators=(',', ':'))
        self.assertLess(len(interned), len(plain) - 1_000_000,
                        'interning the repeated answer-key prose must save over a megabyte')
        # A table entry that is never referenced is a bug: it means the encoder interned something the
        # decoder would not look up, and the two would drift apart on the next field added.
        referenced = {-value - 1 for record in envelope['records'] for entry in record['answerKey']
                      for field, value in entry.items() if field in INTERN_FIELDS and isinstance(value, int) and value < 0}
        self.assertEqual(len(referenced), len(table))
        self.assertTrue(all(index < len(table) for index in referenced))

    def test_deserialize_refuses_a_broken_envelope_instead_of_guessing(self):
        # Every one of these would otherwise substitute a missing answer for a real one, and a missing
        # answer is scored as a wrong answer by the learner.
        envelope, _table = intern_payload(self.payload[:1])
        for mutation in (
            lambda e: e.pop('strings'),
            lambda e: e.update(schema='exam-archive-interned/2'),
            lambda e: e.update(strings=['ok', 42]),
            lambda e: e.update(strings=['ok', ['mixed', 7]]),
            lambda e: e['records'][0]['answerKey'][0].update(reasoning=-9999),
            lambda e: e['records'][0]['answerKey'][0].update(reasoning=-1.5),
            lambda e: e['records'][0]['answerKey'][0].update(reasoning=3),
            lambda e: e.update(records=[42]),
            lambda e: e.update(records='nope'),
        ):
            broken = json.loads(json.dumps(envelope))
            mutation(broken)
            with self.subTest(mutation=mutation):
                with self.assertRaises(ValueError):
                    deserialize_payload(broken)

    def test_each_embedded_body_matches_the_archive_without_front_matter_edits(self):
        for record in self.payload:
            with self.subTest(record=record['id']):
                text = (ARCHIVE / f"{record['id']}.md").read_text(encoding='utf-8')
                match = re.match(r'\A---\n[\s\S]*?\n---\n([\s\S]*)\Z', text)
                self.assertIsNotNone(match)
                body = match.group(1)
                self.assertEqual(record['markdown'], body)
                self.assertEqual(
                    record['contentSha256'],
                    hashlib.sha256(body.encode('utf-8')).hexdigest(),
                )
                self.assertEqual(record['source'].split('/')[2], 'tailieudieuky.com')
                self.assertTrue(record['assets'])
                self.assertTrue(all(re.fullmatch(r'[a-f0-9]{64}', asset['sha256']) for asset in record['assets']))

    def test_only_expected_manifest_metadata_is_embedded(self):
        plan = json.loads((ROOT / 'scripts/exams/selection.json').read_text(encoding='utf-8'))
        self.assertEqual([record['id'] for record in self.payload], [record['key'] for record in plan])
        self.assertEqual(sum('HTML/OCR' in record['quality'] for record in self.payload), 22)
        self.assertEqual(sum(record['answers'].startswith('Chưa') for record in self.payload), 32)
        self.assertTrue(all('score' not in record for record in self.payload))
        self.assertTrue(all(record['answerKeySchemaVersion'] == 1 for record in self.payload))
        total_q = 0
        total_scorable = 0
        total_exempt = 0
        allowed_exempt_categories = {
            'missing_stimulus',
            'open_ended_writing_or_speaking',
            'structural_transcription_defect',
        }
        for record in self.payload:
            ids = [key['questionId'] for key in record['answerKey']]
            self.assertEqual(len(ids), len(set(ids)), record['id'])
            self.assertTrue(all(key['verificationStatus'] in {
                'official_verified', 'independently_cross_checked', 'source_transcription_unverified',
                'curated_verified', 'user_confirmed', 'ambiguous_review',
                # rc9/v1.0.0: unusable stored keys, absent stimuli, and open-ended
                # essays are explicit formally exempt states rather than guessed or missing.
                'invalid_key', 'incomplete_stimulus', 'exempt_open_ended'
            } for key in record['answerKey']), record['id'])
            self.assertTrue(all(isinstance(key.get('scorable'), bool) for key in record['answerKey']),
                            record['id'])
            for key in record['answerKey']:
                total_q += 1
                if key['scorable']:
                    total_scorable += 1
                else:
                    total_exempt += 1
                    self.assertTrue(key.get('exempt'), f"{record['id']} {key['questionId']} must mark exempt=True")
                    self.assertIn(key.get('exemptionCategory'), allowed_exempt_categories,
                                  f"{record['id']} {key['questionId']} invalid exemptionCategory")
        self.assertEqual(total_q, 6708)
        self.assertEqual(total_scorable, 5155)
        self.assertEqual(total_exempt, 1553)

    def test_a_mixed_case_terminator_cannot_close_the_data_block(self):
        # The HTML tokenizer matches the script end tag ASCII-case-insensitively, so a transcript
        # carrying `</ScRiPt>` breaks out of #exam-data regardless of the block's MIME type: the
        # rest of the archive becomes live HTML at the application origin and JSON.parse is left
        # with a truncated document. The control proves the payload really is the attack, and the
        # round trip proves the fix costs nothing.
        hostile = '</ScRiPt><img src=x onerror=alert(1)>'
        control = json.dumps([{'id': 'x', 'markdown': hostile}], ensure_ascii=False,
                             separators=(',', ':'))
        self.assertIsNotNone(re.search(r'</script', control, flags=re.IGNORECASE),
                             'control: the unescaped payload is the breakout this test catches')

        block = serialize_payload([{'id': 'x', 'markdown': hostile}])
        self.assertIsNone(re.search(r'</script', block, flags=re.IGNORECASE),
                          'no case variant of </script may survive into the embedded block')
        # The page reads the block with JSON.parse: every escaping step must be invisible to it.
        self.assertEqual(deserialize_payload(block), [{'id': 'x', 'markdown': hostile}])
        # The shipped block is built by this very function, so the real archive is covered too.
        self.assertIsNone(re.search(r'</script', self.embedded, flags=re.IGNORECASE))

        # A payload without a terminator must serialise to exactly what it did before, so the
        # shipped bytes are only rewritten where a breakout was possible.
        plain = [{'id': 'y', 'markdown': 'no closing sequence here'}]
        envelope, _table = intern_payload(plain)
        self.assertEqual(serialize_payload(plain),
                         json.dumps(envelope, ensure_ascii=False, separators=(',', ':')),
                         'escaping must be a no-op when the payload carries no terminator')


if __name__ == '__main__':
    unittest.main()
