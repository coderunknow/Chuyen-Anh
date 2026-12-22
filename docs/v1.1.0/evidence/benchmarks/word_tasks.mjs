#!/usr/bin/env node
// DP-17 evidence for the vocabulary-and-phrase-learning flow (B2 flow 7 of 11).
// The same word, the same three blocks of content, three ways of carrying them:
// S tabs, T everything stacked, U collapsed disclosures.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/word_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  X1: { desc: 'Land on the word detail', goal: { key: 'opened', value: 'true' } },
  X2: { desc: 'Reach the collocations block', goal: { key: 'collocations', value: 'true' } },
  X3: { desc: 'Reach the examples block', goal: { key: 'examples', value: 'true' } },
  X4: { desc: 'Reach the register-and-notes block (the last of six)', goal: { key: 'register', value: 'true' } }
};

const PLANS = {
  'proto-s-word-tabs.html': {
    X1: [],
    X2: [['click', '#tab-collocations']],
    X3: [['click', '#tab-examples']],
    X4: [['click', '#tab-register']]
  },
  'proto-t-word-stacked.html': {
    X1: [],
    // Nothing is hidden here: the cost is that the block sits further down the page,
    // so the step is a scroll rather than a press.
    X2: [['scrollTo', '#collocations']],
    X3: [['scrollTo', '#examples']],
    X4: [['scrollTo', '#register']]
  },
  'proto-u-word-disclosure.html': {
    X1: [],
    X2: [['click', '#d-collocations > summary']],
    X3: [['click', '#d-examples > summary']],
    X4: [['click', '#d-register > summary']]
  }
};

const OPEN = {
  'proto-s-word-tabs.html': [['click', '#tab-register']],
  'proto-t-word-stacked.html': [],
  'proto-u-word-disclosure.html': [['click', '#d-register > summary']]
};

await runFlow({
  flow: 'vocabulary-and-phrase-learning',
  resultFile: 'word_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '[data-last]' }
});
