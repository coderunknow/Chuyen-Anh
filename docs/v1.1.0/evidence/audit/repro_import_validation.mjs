import { readFile } from 'node:fs/promises';
const html = await readFile('/home/user/Chuyen-Anh/index.html', 'utf8');
const src = html.match(/<script type="module" id="app-script">([\s\S]*?)<\/script>/)[1];
const app = await import(`data:text/javascript;base64,${Buffer.from(src).toString('base64')}`);
const base = { app: 'chuyen-anh-flashcard', version: 1, favorites: [], history: [], streak: { current: 0, longest: 0, lastDate: null } };
const known = new Set(['w1']);
const good = { ...base, progress: { w1: app.createInitialProgress('w1', 1_800_000_000_000) } };
const withStale = { ...base, progress: { ...good.progress, removed_word: { state: 'bogus-state' } } };
const withStaleValidState = { ...base, progress: { ...good.progress, removed_word: app.createInitialProgress('removed_word', 1_800_000_000_000) } };
for (const [name, p] of [['clean', good], ['stale id, invalid state', withStale], ['stale id, valid state', withStaleValidState]]) {
  try { const r = app.validateImportPayload(p, known); console.log(name, '-> accepted; progress keys:', Object.keys(r.progress)); }
  catch (e) { console.log(name, '-> REJECTED:', e.message); }
}
