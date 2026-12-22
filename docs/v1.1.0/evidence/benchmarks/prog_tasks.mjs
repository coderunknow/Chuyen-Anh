#!/usr/bin/env node
// DP-17 evidence for the progress flow (B2 flow 10 of 11).
// The same milestones and the same recent study days, three ways of carrying them:
// AD a chronological timeline, AE a six-week calendar grid, AF summary cards + a day list.
//
// Content note, recorded rather than glossed: AD and AF list the five most recent days in
// full, while AE shows all six weeks as cells. A timeline that carried all 42 days at the
// same detail would be far taller than the grid, so the page-height comparison is
// conservative in AD's favour, not neutral.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/prog_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  P1: { desc: 'Land on progress', goal: { key: 'opened', value: 'true' } },
  P2: { desc: "Open yesterday's entry", goal: { key: 'entry', value: 'yesterday' } },
  P3: { desc: 'Open the next milestone', goal: { key: 'milestone', value: 'true' } }
};

const PLANS = {
  'proto-ad-prog-timeline.html': {
    P1: [],
    P2: [['click', '.entry[data-day="yesterday"]']],
    P3: [['click', '#milestone']]
  },
  'proto-ae-prog-grid.html': {
    P1: [],
    P2: [['click', '.cell[data-day="yesterday"]']],
    P3: [['click', '#milestone']]
  },
  'proto-af-prog-summary.html': {
    P1: [],
    P2: [['click', '.day[data-day="yesterday"]']],
    P3: [['click', '#milestone']]
  }
};

const OPEN = {
  'proto-ad-prog-timeline.html': [],
  'proto-ae-prog-grid.html': [],
  'proto-af-prog-summary.html': []
};

await runFlow({
  flow: 'progress',
  resultFile: 'prog_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#milestone' }
});
