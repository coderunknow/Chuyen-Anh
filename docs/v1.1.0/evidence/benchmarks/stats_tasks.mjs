#!/usr/bin/env node
// DP-17 evidence for the statistics flow (B2 flow 9 of 11).
// The same six figures and the same detail control, three ways of carrying them:
// AA a grid of chart cards, AB one table, AC one chart with a switcher.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/stats_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  S1: { desc: 'Land on statistics', goal: { key: 'opened', value: 'true' } },
  S2: { desc: 'Select first-pass accuracy', goal: { key: 'selected', value: 'accuracy' } },
  S3: { desc: 'Open the weekly breakdown for the selected metric', goal: { key: 'detail', value: 'true' } }
};

const PLANS = {
  'proto-aa-stats-grid.html': {
    S1: [],
    S2: [['click', '.metric[data-metric="accuracy"]']],
    S3: [['click', '.metric[data-metric="accuracy"]'], ['click', '#breakdown']]
  },
  'proto-ab-stats-table.html': {
    S1: [],
    S2: [['click', 'tr.metric[data-metric="accuracy"]']],
    S3: [['click', 'tr.metric[data-metric="accuracy"]'], ['click', '#breakdown']]
  },
  'proto-ac-stats-focus.html': {
    S1: [],
    S2: [['click', '.opt[data-metric="accuracy"]']],
    S3: [['click', '.opt[data-metric="accuracy"]'], ['click', '#breakdown']]
  }
};

const OPEN = {
  'proto-aa-stats-grid.html': [['click', '.metric[data-metric="accuracy"]']],
  'proto-ab-stats-table.html': [['click', 'tr.metric[data-metric="accuracy"]']],
  'proto-ac-stats-focus.html': [['click', '.opt[data-metric="accuracy"]']]
};

await runFlow({
  flow: 'statistics',
  resultFile: 'stats_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#breakdown' }
});
