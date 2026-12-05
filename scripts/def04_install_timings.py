#!/usr/bin/env python3
"""DEF-04 evidence: per-engine Playwright install step durations from the Actions API.

Step logs are unavailable to this workspace, but step start and completion times are
not. This script reads them with `gh api` and prints, for each run and engine, the
durations of the "Install <engine> for Playwright" step (which runs `playwright install
--with-deps`: browser download plus apt system packages), and summary statistics for a
cold run (caches created during the run) against warm runs.

Usage: python3 scripts/def04_install_timings.py --cold RUN_ID --warm RUN_ID [RUN_ID ...]
Requires an authenticated `gh` for this repository. Read-only.
"""
import argparse
import datetime as dt
import json
import re
import statistics
import subprocess
from collections import defaultdict

REPO = 'coderunknow/Chuyen-Anh'
STEP = re.compile(r'^Install (chromium|firefox|webkit) for Playwright$')


def jobs(run_id):
    out = subprocess.run(['gh', 'api', f'repos/{REPO}/actions/runs/{run_id}/jobs?per_page=100', '--paginate'],
                         capture_output=True, text=True, check=True).stdout
    # --paginate concatenates JSON documents; parse each object.
    decoder, index, docs = json.JSONDecoder(), 0, []
    while index < len(out):
        while index < len(out) and out[index].isspace():
            index += 1
        if index >= len(out):
            break
        obj, index = decoder.raw_decode(out, index)
        docs.append(obj)
    return [job for doc in docs for job in doc.get('jobs', [])]


def durations(run_id):
    cells = defaultdict(list)
    for job in jobs(run_id):
        if not job['name'].startswith('browser ('):
            continue
        for step in job.get('steps', []):
            match = STEP.match(step['name'])
            if not match or not step.get('started_at') or not step.get('completed_at'):
                continue
            start = dt.datetime.fromisoformat(step['started_at'].replace('Z', '+00:00'))
            end = dt.datetime.fromisoformat(step['completed_at'].replace('Z', '+00:00'))
            cells[match.group(1)].append((job['name'], round((end - start).total_seconds()), step['conclusion']))
    return cells


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--cold', nargs='+', required=True, help='run ids whose caches were created by the run')
    parser.add_argument('--warm', nargs='+', required=True, help='run ids that ran after the caches existed')
    args = parser.parse_args()
    groups = {'cold': args.cold, 'warm': args.warm}
    summary = {}
    for label, ids in groups.items():
        for run_id in ids:
            for engine, rows in sorted(durations(run_id).items()):
                values = [seconds for _, seconds, _ in rows]
                print(f'{label:4s} run {run_id} {engine:8s} n={len(values)} s={sorted(values)} '
                      f'conclusions={sorted({c for _, _, c in rows})}')
                summary.setdefault((label, engine), []).extend(values)
    print()
    for engine in ('chromium', 'firefox', 'webkit'):
        for label in ('cold', 'warm'):
            values = summary.get((label, engine), [])
            if values:
                print(f'{engine:8s} {label:4s} n={len(values):2d} median={statistics.median(values):g}s '
                      f'min={min(values)}s max={max(values)}s')


if __name__ == '__main__':
    main()
