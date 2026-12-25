#!/usr/bin/env node
// DP-17 evidence for the navigation flow (B2 flow 5 of 11).
// Three models of the same six destinations: a persistent tab grid (M, which is the
// shape the shipped shell uses), a drawer (N), and a jump list (O).
//
// Usage: BROWSER_EXECUTABLE=... node docs/v1.1.0/evidence/benchmarks/nav_tasks.mjs
import { runFlow } from './flow_tasks.mjs';

const TASKS = {
  V1: { desc: 'Reach Settings from the landing view', goal: { key: 'reached', value: 'settings' } },
  V2: { desc: 'Reach the Privacy sub-page (one level below a top-level view)', goal: { key: 'reached', value: 'privacy' } },
  V3: { desc: 'From the Privacy sub-page, reach Learn', goal: { key: 'reached', value: 'learn' } }
};

const PLANS = {
  'proto-m-nav-tabgrid.html': {
    // The tab grid never hides, so every destination is one press away from anywhere.
    V1: [['click', '.tab[data-view="settings"]']],
    V2: [['click', '.tab[data-view="settings"]'], ['click', '#privacy']],
    V3: [['click', '.tab[data-view="learn"]']]
  },
  'proto-n-nav-drawer.html': {
    V1: [['click', '#menu'], ['click', '.item[data-view="settings"]']],
    V2: [['click', '#menu'], ['click', '.item[data-view="privacy"]']],
    V3: [['click', '#menu'], ['click', '.item[data-view="learn"]']]
  },
  'proto-o-nav-jump.html': {
    V1: [['click', '#jump'], ['click', '.jumplist button[data-view="settings"]']],
    V2: [['click', '#jump'], ['click', '.jumplist button[data-view="privacy"]']],
    V3: [['click', '#jump'], ['click', '.jumplist button[data-view="learn"]']]
  }
};

// The layout probe opens the Settings view in each model, then measures where the view
// heading starts and how far down the Privacy row sits - the row a learner has to find
// without a search field.
const OPEN = {
  'proto-m-nav-tabgrid.html': [['click', '.tab[data-view="settings"]']],
  'proto-n-nav-drawer.html': [['click', '#menu'], ['click', '.item[data-view="settings"]']],
  'proto-o-nav-jump.html': [['click', '#jump'], ['click', '.jumplist button[data-view="settings"]']]
};

await runFlow({
  flow: 'navigation',
  resultFile: 'nav_tasks.json',
  tasks: TASKS,
  plans: PLANS,
  open: OPEN,
  layout: { content: '#main h2', evidence: '#settings-rows .row:last-child' }
});
