# Historical evidence (not manifest-bound)

`mutation-critical-paths-before.json` records a mutation matrix run with 16 of 29 mutants killed and 13 survived.
It is kept for the history of the Phase A test work.

It is **not** part of `docs/evidence/MANIFEST.json` and must not be cited as current evidence.

Why it cannot be bound:

- Both `mutation-critical-paths-before.json` and `mutation-critical-paths-after.json` were added in commit `4af22ea`.
- Checking out `2035df8` (the base of PR #103) shows `tests/critical-path-invariants.test.js` does not exist there,
  so the matrix baseline cannot be reproduced from that base.
- No committed tree was found that reproduces the 16/29 result. It was measured on an intermediate state of
  `4af22ea` that is not in the history.

The current result is `docs/phase-a/evidence/mutation-critical-paths-after.json` (29/29 on the current build,
bound in the manifest).

Owner decision needed: accept this file as historical, non-reproducible context (this README is the record), or delete it.
