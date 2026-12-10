#!/usr/bin/env python3
"""Summarise paired perf_protocol.mjs runs (base vs head) into a Markdown table.

Usage: python3 scripts/perf_ab_summary.py docs/perf/ab/base2035-r1.json ... -- docs/perf/ab/head-r1.json ...
The arguments before `--` are the base runs; after `--` the head runs. Each side is
pooled over its rounds: the reported median and p95 are the median and p95 of the
per-round medians and p95s, and the range shows the spread between rounds. With few
rounds this is a descriptive comparison, not a significance test.
"""
import json
import statistics
import sys

SERIES = ['node', 'coldReady', 'warmReady', 'searchCold', 'searchWarm', 'learnSessionOpen', 'learnStep', 'heapMb']


def load(paths):
    return [json.load(open(p, encoding='utf8')) for p in paths]


def side(runs, key):
    meds = [run['series'][key]['median'] for run in runs]
    p95s = [run['series'][key]['p95'] for run in runs]
    return statistics.median(meds), statistics.median(p95s), min(meds), max(meds)


def main(argv):
    split = argv.index('--')
    base, head = load(argv[:split]), load(argv[split + 1:])
    print('| series | base median (range) | base p95 | head median (range) | head p95 | change of median |')
    print('|---|---|---|---|---|---|')
    for key in SERIES:
        bm, bp, blo, bhi = side(base, key)
        hm, hp, hlo, hhi = side(head, key)
        change = (hm - bm) / bm * 100 if bm else float('nan')
        print(f'| {key} | {bm:g} ({blo:g}–{bhi:g}) | {bp:g} | {hm:g} ({hlo:g}–{hhi:g}) | {hp:g} | {change:+.1f}% |')
    print()
    print('Environment:', json.dumps(base[0]['environment'], ensure_ascii=False))
    print('Base appBytes:', base[0]['environment']['appBytes'], '| head appBytes:', head[0]['environment']['appBytes'])


if __name__ == '__main__':
    main(sys.argv[1:])
