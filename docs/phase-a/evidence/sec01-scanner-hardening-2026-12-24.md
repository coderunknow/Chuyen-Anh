# SEC-01 scanner hardening, 2026-12-24 (PR #121 review threads)

Scope: the four bypass classes raised by review on `scripts/sec01_interpolations.mjs`, plus the
same multi-line gap in the `outerHTML` / other-API check in `tests/sec01-html-escaping.test.js`.

## What changed
- Matching runs on the whole source, not one line at a time, so a sink split across lines is seen.
- One operator grammar for every write form: `=`, `+=`, `||=`, `&&=`, `??=`. The RHS reader is
  anchored at the operator's own `=`, so a logical assignment's interpolations are read from its RHS.
- Template-literal computed names (`node[\`innerHTML\`] = …`) are the same sink as quoted names.
- Reflective writes (`Reflect.set`, `Reflect.defineProperty`, `Object.defineProperty`, `Object.assign` naming
  `innerHTML`) are detected. `inventory()` throws on one, so it cannot be silently skipped: a person
  must classify it first. None exists in `src/app` today.

## Evidence
- Shipped tree: `inventory()` = **41** innerHTML sites, the register's 41. Nothing new was found, so the
  inventory is unchanged.
- `scripts/sec01_invariants.mjs` is **unchanged**: EXCEPTIONS remains the 44-entry snapshot
  (`sec01-exceptions-snapshot-8542405.txt`, key and reason pairs identical).
- Scanner file hash, before: `fa5a6bb68d4ed753026d304ad484b77a1a1e898e0813dde2b3e31a20a3b36c55`
- Scanner file hash, after:  `a5224451146f22b8de4f6427fa6bd0f6eb1d9f16cb4852a04d87ce618c9dfbee`
- `sec01_invariants.mjs` hash (unchanged): `aab5793463e69f15df058e8541f3fede6449f003fccbb135c9301e45fb4f7cc9`
- `tests/sec01-adversarial-sinks.test.mjs`: 7 tests, all pass on the new scanner. Against the original
  (`HEAD`) scanner, 6 of 7 fail: the four bypass classes, the negative controls and the reflective check.
  The one that still passes (bypass 2b, the logical-RHS read) exercises the shared RHS reader
  (`siteInterpolations`), which this change did not modify. It is therefore not evidence for the bypass
  fix, and no mutation claim is made for it.
- `tests/sec01-static-interpolations.test.mjs` (existing nine-form control): passes.
- `tests/sec01-html-escaping.test.js`: the other-API check is now whole-source (one entry per line): 15/15.

## Residual limits (stated, not claimed as closed)
- Dynamic property names built at run time (`node[name] = …` where `name` is a variable) are not
  statically resolvable. They are outside what a static scanner can prove, and the existing `sec01`
  runtime browser suites are the control for them.
- A destructuring write (`({ innerHTML: x } = node)`) is not an assignment to the sink and is not scanned.
