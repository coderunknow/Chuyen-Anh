#!/usr/bin/env node
// DP-17 evidence for the settings flow (B2 flow 11 of 11, the last of B2's flows).
// The same fifteen settings, three ways of reaching them: AG one long list, AH grouped
// sections with an in-page jump nav, AI a search box that filters the same rows.
//
// AI's plan types for both retrieval tasks because typing is that design's defining
// interaction; AG and AH are measured on the path a user of those designs would take.
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/settings_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  T1: { desc: 'Land on settings', goal: { key: 'opened', value: 'true' } },
  T2: { desc: 'Switch the theme to dark', goal: { key: 'theme', value: 'dark' } },
  T3: { desc: 'Reach privacy and consent', goal: { key: 'privacy', value: 'true' } }
};

const PLANS = {
  'proto-ag-settings-list.html': {
    T1: [],
    T2: [['click', '.opt[data-theme="dark"]']],
    // At the bottom of an ungrouped column: scroll and press.
    T3: [['click', '#privacy']]
  },
  'proto-ah-settings-sections.html': {
    T1: [],
    T2: [['click', '#go-appearance'], ['click', '.opt[data-theme="dark"]']],
    T3: [['click', '#go-privacy'], ['click', '#privacy']]
  },
  'proto-ai-settings-search.html': {
    T1: [],
    T2: [['type', '#search', 'theme'], ['click', '.opt[data-theme="dark"]']],
    T3: [['type', '#search', 'privacy'], ['click', '#privacy']]
  }
};

const OPEN = {
  'proto-ag-settings-list.html': [['click', '#privacy']],
  'proto-ah-settings-sections.html': [['click', '#go-privacy'], ['click', '#privacy']],
  'proto-ai-settings-search.html': [['type', '#search', 'privacy'], ['click', '#privacy']]
};

await runFlow({
  flow: 'settings',
  resultFile: 'settings_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#privacy' }
});
