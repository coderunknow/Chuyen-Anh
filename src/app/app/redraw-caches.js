// The per-redraw caches of the app shell: the day index shared by the activity heatmap and the daily
// goal, and the dashboard's signal list. Both are reused only while their inputs are unchanged.
// Progress writes all call noteProgressChange, which bumps `generation`; the callers pass it in.
import { buildDayIndex } from '../domain/study-activity.js';
import { createSignalsCache, evaluateStudySignals, visibleSignals } from '../domain/study-signals.js';

export function createRedrawCaches() {
  let dayIndexMemo = null;
  // The index is clock-free: only the progress object and its generation can invalidate it.
  function dayIndex(progress, generation) {
    const memo = dayIndexMemo;
    if (memo && memo.progress === progress && memo.generation === generation) return memo.index;
    const index = buildDayIndex(progress);
    dayIndexMemo = { progress, generation, index };
    return index;
  }

  // The clock is handled by the validity window the walk reports (see createSignalsCache).
  const signalsCache = createSignalsCache((key, validity) => visibleSignals(evaluateStudySignals({
    progress: key.progress, poolIds: key.poolIds, rowsById: key.rowsById, language: key.language,
    now: key.now, validity
  }), key.dismissals));

  return { dayIndex, signals: key => signalsCache(key) };
}
