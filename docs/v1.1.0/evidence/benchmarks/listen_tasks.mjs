#!/usr/bin/env node
// DP-17 evidence for the listening flow (B2 flow 8 of 11).
// The same player, the same transcript text and the same question, three placements:
// V transcript always on the page, W transcript behind a toggle, X transcript in a panel.
//
// The prototypes model the controls only. No audio file is attached to any of them, so
// nothing is played and nothing here is evidence about playback, audio quality or
// transcript accuracy.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/listen_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  A1: { desc: 'Start playback', goal: { key: 'playing', value: 'true' } },
  A2: { desc: 'Have the transcript on screen', goal: { key: 'transcript', value: 'true' } },
  A3: { desc: 'Answer the comprehension question correctly', goal: { key: 'answered', value: 'correct' } }
};

const PLANS = {
  'proto-v-listen-inline.html': {
    A1: [['click', '#play']],
    // Already on the page: nothing to press.
    A2: [],
    A3: [['click', '#play'], ['click', '.opt[data-correct]']]
  },
  'proto-w-listen-toggle.html': {
    A1: [['click', '#play']],
    A2: [['click', '#toggle-transcript']],
    A3: [['click', '#play'], ['click', '.opt[data-correct]']]
  },
  'proto-x-listen-panel.html': {
    A1: [['click', '#play']],
    A2: [],
    A3: [['click', '#play'], ['click', '.opt[data-correct]']]
  }
};

// All three end in the same state - player started, transcript on screen - so the layout
// probe compares like with like.
const OPEN = {
  'proto-v-listen-inline.html': [['click', '#play']],
  'proto-w-listen-toggle.html': [['click', '#play'], ['click', '#toggle-transcript']],
  'proto-x-listen-panel.html': [['click', '#play']]
};

await runFlow({
  flow: 'listening',
  resultFile: 'listen_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#transcript' },
  note: 'No audio is attached to these prototypes; playback state is a model, not a measurement of sound.'
});
