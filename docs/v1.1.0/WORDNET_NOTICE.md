# WordNet notice

The simple English definitions in the vocabulary payload (`definition` on a sense) are
**verbatim glosses from the WordNet database**, chosen as the source by the owner on 2026-12-20
after the payload was measured and found to contain no English prose at all: `meaning` is
Vietnamese in 8,737 of 8,852 records, the `data/vocab-seed/*.tsv` seeds gloss in
Vietnamese too, and the record-level fields that could have supported an editorial note
are empty (0 records with collocations, 6 with register, 305 with notes, 1 with an
example).

WordNet is distributed by Princeton University under a permissive licence that permits
use, copying, modification and distribution **provided the copyright notice and the
disclaimer below appear on all copies**, including modifications made for internal use or
for distribution. This file is that notice, and it ships with the application because the
definitions derived from the database are embedded in `index.html`.

The database files were read from the npm package
[`wordnet-db`](https://www.npmjs.com/package/wordnet-db) (`3.1.14`), which packages the
WordNet 3.1 distribution of the database files; the licence text that package ships, and
which governs this use, is the WordNet 3.0 licence reproduced verbatim below.

**Which database, precisely.** The files were read from the npm package `wordnet-db`
(`3.1.14`), whose own description and README say the package contains the **WordNet 3.1**
database files, while the licence text that package ships — reproduced below — is headed
*WordNet Release 3.0*. Both facts are recorded because the notice obligation attaches to
the licence text and a reader must not have to guess which version is meant. The exact
identity is machine-checked in
`docs/v1.1.0/evidence/c2-definition-provenance.json`.

**Sense identity is proven, not assumed.** A definition is written only when the record
carries exactly one sense, its part of speech resolves to exactly one WordNet file, and
that file holds exactly one synset for the lemma. Under that rule WordNet itself
establishes which sense is meant, so taking the single candidate is not a preference for
frequency order. Where any condition fails the definition is **absent**, because POS +
lemma + frequency order do not establish sense identity: an earlier pass that did rely on
it glossed `bank` as "sloping land", `charge` as "an impetuous rush" and `sanction` as
"formal approval" for a record whose Vietnamese gloss is *biện pháp trừng phạt*. Those
were removed. **2,461 of 8,928 senses (27.6%)** carry a definition; the other 6,467 are
reported as blocked rather than filled.

**The notice travels inside the file that carries the definitions.** `index.html` embeds
this notice as an HTML comment immediately above `#vocabulary-data`, because `index.html`
is the copy that is distributed — to the site root, to `/preview/` and into a learner's
cache — and a separate notice file is not copied with it.

Every sense that carries a definition also carries:

| Field | Value |
|---|---|
| `definitionSource` | `wordnet` |
| `definitionLocator` | the 8-digit synset offset of the gloss in the WordNet data files |

`scripts/author_wordnet_definitions.py --check` and
`scripts/audit_gloss_phrase.py` both verify that pairing, so a definition cannot appear in
the payload without its source. Where WordNet has no lemma for a headword — phrases,
idioms, phrasal verbs and other multi-word items, **356 senses** at the time of writing —
no definition is written, because CONTENT_QUALITY_PLAN §11 rule 6 and DP-32 forbid
inventing one.

Nothing derived from WordNet is presented as an official exam definition, and no WordNet
gloss is presented as a Vietnamese translation; the Vietnamese glosses are untouched.

---

## WordNet 3.0 licence (verbatim)

```
WordNet Release 3.0

This software and database is being provided to you, the LICENSEE, by
Princeton University under the following license.  By obtaining, using
and/or copying this software and database, you agree that you have
read, understood, and will comply with these terms and conditions.:

Permission to use, copy, modify and distribute this software and
database and its documentation for any purpose and without fee or
royalty is hereby granted, provided that you agree to comply with
the following copyright notice and statements, including the disclaimer,
and that the same appear on ALL copies of the software, database and
documentation, including modifications that you make for internal
use or for distribution.

WordNet 3.0 Copyright 2006 by Princeton University.  All rights reserved.

THIS SOFTWARE AND DATABASE IS PROVIDED "AS IS" AND PRINCETON
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES, EXPRESS OR
IMPLIED, BY WAY OF EXAMPLE, BUT NOT LIMITATION, PRINCETON
UNIVERSITY MAKES NO REPRESENTATIONS OR WARRANTIES OF MERCHANT-
ABILITY OR FITNESS FOR A PARTICULAR PURPOSE OR THAT THE USE OF
THE LICENSED SOFTWARE, DATABASE OR DOCUMENTATION WILL NOT
INFRINGE ANY THIRD PARTY PATENTS, COPYRIGHTS, TRADEMARKS OR
OTHER RIGHTS.

The name of Princeton University or Princeton may not be used in
advertising or publicity pertaining to distribution of the software
and/or database.  Title to copyright in this software, database and
any associated documentation shall at all times remain with
Princeton University.

USER ACKNOWLEDGES AND AGREES THAT APPLICATION OF THIS SOFTWARE TO
DATA OTHER THAN THE WORDNET DATABASE IS NOT AUTHORIZED WITHOUT
PRIOR WRITTEN CONSENT FROM PRINCETON UNIVERSITY.
```
