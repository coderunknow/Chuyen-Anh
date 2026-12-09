# Planning benchmarks (docs/v1.1.0)

These scripts produce evidence for the planning decisions (DP-12, DP-13, DP-17). They do not change production.

Run from the repository root. `playwright-core` must resolve from the repo (for example a gitignored `node_modules` link), and `BROWSER_EXECUTABLE` must point at a working Chromium:

    BROWSER_EXECUTABLE=/path/to/chromium node docs/v1.1.0/evidence/benchmarks/payload_breakdown.mjs --runs 10
    BROWSER_EXECUTABLE=/path/to/chromium node docs/v1.1.0/evidence/benchmarks/prototype_tasks.mjs --runs 10

Results are written to `docs/v1.1.0/evidence/benchmarks/results/*.json`.
