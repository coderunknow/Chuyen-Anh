#!/usr/bin/env node
// DP-17 evidence for the dashboard flow (B2 flow 6 of 11).
// Three layouts of the same six figures and the same recommended action:
// P an even grid where nothing is prioritised, Q one pinned next action above a list,
// R a single dense table.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/dash_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  W1: { desc: 'Land on the dashboard', goal: { key: 'opened', value: 'true' } },
  W2: { desc: 'Start the recommended session', goal: { key: 'started', value: 'true' } },
  W3: { desc: 'Open the weakest-skill drill-down', goal: { key: 'drilled', value: 'weak' } }
};

const PLANS = {
  'proto-p-dash-grid.html': {
    W1: [],
    W2: [['click', '#start']],
    W3: [['click', '#drill']]
  },
  'proto-q-dash-priority.html': {
    W1: [],
    W2: [['click', '#start']],
    W3: [['click', '#drill']]
  },
  'proto-r-dash-table.html': {
    W1: [],
    W2: [['click', '#start']],
    W3: [['click', '#drill']]
  }
};

// The dashboard is the landing view, so "open" is the initial state in every prototype.
const OPEN = {
  'proto-p-dash-grid.html': [],
  'proto-q-dash-priority.html': [],
  'proto-r-dash-table.html': []
};

await runFlow({
  flow: 'dashboard',
  resultFile: 'dash_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#start' }
});
