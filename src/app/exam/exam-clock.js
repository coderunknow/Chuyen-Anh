// The exam practice clock: one model for countdown, elapsed and paused time.
//
// Owner answer 61 asked for six behaviours: an authentic duration by default (B), a custom duration
// (C), the ability to disable the timer (F), pause and resume (D), remaining time per section (E) and
// automatic submission on expiry (A), "và có thể chỉnh" — and adjustable. The model for two of them
// already existed in exam/attempts.js and had no call site, so the shipped exam practice ran untimed
// (ROADMAP DEF-02). This module is the single place that answers "how much time is left, and in what
// unit should the learner see it", for the UI, the auto-submitter and the tests.
//
// Deliberate boundaries:
//   - No DOM and no wall-clock reference of its own: `now` is an argument everywhere, so a test can
//     advance time without waiting, and a suspended background tab cannot double-count.
//   - Pause is *accumulated*, not subtracted at read time from a live value. A session is restored
//     from storage and re-rendered many times; deriving elapsed from `now - startedAt - pausedTotal`
//     keeps the answer identical across restores, while a mutable "remaining" counter would drift by
//     the interval step every time the view was rebuilt.
//   - `mode: 'off'` still carries a duration. Answer 61 requires automatic submission to work with the
//     timer off, which only makes sense if the deadline exists and is merely not displayed. Hiding the
//     clock and abandoning the deadline are different features; this is the first one.
//   - Section budgets are derived from the total clock proportionally to scorable items, and are
//     labelled as derived (DP-37). The archive carries no verified official per-section timing, and
//     inventing one would teach learners to pace against a number nobody published.

export const EXAM_TIMER_MODES = Object.freeze(['countdown', 'elapsed', 'off']);
// Same bounds exam/attempts.js enforces on a stored attempt, so a clock and its history record can
// never disagree about what a legitimate duration is.
export const EXAM_DURATION_MIN_MINUTES = 1;
export const EXAM_DURATION_MAX_MINUTES = 360;
// One minute per scorable item, bounded: the derived default (DP-37). It is a pacing suggestion built
// from the paper's own item count, not a published exam duration.
export const EXAM_SECONDS_PER_ITEM = 60;

export function examAuthenticMinutes(itemCount) {
  const items = Number.isFinite(itemCount) ? Math.max(0, Math.floor(itemCount)) : 0;
  const minutes = Math.round((items * EXAM_SECONDS_PER_ITEM) / 60);
  return Math.min(EXAM_DURATION_MAX_MINUTES, Math.max(EXAM_DURATION_MIN_MINUTES, minutes));
}

export function examClockSeconds({ mode, minutes, now }) {
  if (!EXAM_TIMER_MODES.includes(mode)) return null;
  const total = Number(minutes);
  if (!Number.isInteger(total) || total < EXAM_DURATION_MIN_MINUTES || total > EXAM_DURATION_MAX_MINUTES) return null;
  if (!Number.isFinite(now) || now < 0) return null;
  return { mode, startedAt: Math.floor(now), durationSeconds: total * 60, pausedAt: null, pausedTotal: 0 };
}

/** Rebuild a clock from storage. Anything malformed returns null: the caller then runs untimed. */
export function sanitizeExamClock(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!EXAM_TIMER_MODES.includes(value.mode)) return null;
  if (!Number.isFinite(value.startedAt) || value.startedAt < 0) return null;
  if (!Number.isInteger(value.durationSeconds) || value.durationSeconds < 60 || value.durationSeconds > 21_600) return null;
  if (!Number.isFinite(value.pausedTotal) || value.pausedTotal < 0) return null;
  if (value.pausedAt !== null && (!Number.isFinite(value.pausedAt) || value.pausedAt < value.startedAt)) return null;
  return {
    mode: value.mode,
    startedAt: Math.floor(value.startedAt),
    durationSeconds: value.durationSeconds,
    pausedAt: value.pausedAt === null ? null : Math.floor(value.pausedAt),
    pausedTotal: Math.floor(value.pausedTotal)
  };
}

/** Pause is idempotent: a double tap (or a re-render that replays the click) must not add time. */
export function pauseExamClock(clock, now) {
  if (!clock || clock.pausedAt !== null || !Number.isFinite(now) || now < clock.startedAt) return clock;
  return { ...clock, pausedAt: Math.floor(now) };
}

export function resumeExamClock(clock, now) {
  if (!clock || clock.pausedAt === null || !Number.isFinite(now) || now < clock.pausedAt) return clock;
  return { ...clock, pausedAt: null, pausedTotal: clock.pausedTotal + (now - clock.pausedAt) };
}

/** Seconds that actually ran, with every paused interval removed. */
export function examClockElapsed(clock, now) {
  if (!clock || !Number.isFinite(now)) return 0;
  const frozenAt = clock.pausedAt === null ? now : clock.pausedAt;
  const raw = Math.floor((Math.max(clock.startedAt, frozenAt) - clock.startedAt - clock.pausedTotal) / 1000);
  return Math.max(0, raw);
}

export function examClockState(input, now) {
  if (!input) return null;
  // Two shapes reach this function: a live practice clock (mode/pausedAt/pausedTotal) and a stored
  // attempt record from exam history (timerMode, no pause fields, see `sanitizeExamAttempt`). They are
  // the same clock; normalising here is what keeps one model instead of two that can disagree.
  const clock = {
    mode: input.mode ?? (input.timerMode === 'elapsed' ? 'elapsed' : 'countdown'),
    startedAt: input.startedAt,
    durationSeconds: input.durationSeconds ?? 0,
    pausedAt: input.pausedAt ?? null,
    pausedTotal: input.pausedTotal ?? 0
  };
  const elapsed = examClockElapsed(clock, now);
  const countdown = clock.mode !== 'elapsed';
  const remaining = countdown ? Math.max(0, clock.durationSeconds - elapsed) : null;
  const displayed = countdown ? remaining : elapsed;
  return {
    mode: clock.mode,
    running: clock.pausedAt === null,
    paused: clock.pausedAt !== null,
    elapsed,
    remaining,
    displayed,
    label: formatExamClock(displayed),
    // A hidden clock still expires (answer 61 F + A): `expired` is true for `off` too, and the caller
    // decides whether the learner was allowed to see the countdown coming.
    expired: countdown && remaining === 0,
    durationSeconds: clock.durationSeconds
  };
}

export function formatExamClock(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const pad = value => String(value).padStart(2, '0');
  return hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(rest)}` : `${pad(minutes)}:${pad(rest)}`;
}

/**
 * Section pacing: the total clock split across sections by scorable item count.
 *
 * Questions without a `section` fall into a single "all" bucket, so a paper with no structure still
 * gets an honest number instead of a division by zero. Proportions use integer seconds and the
 * remainder is given to the largest section, so the parts always sum to the whole duration.
 *
 * `scorableIds` is the set of `question.id` the TOTAL duration was derived from (the paper's
 * scorable answer keys). Splitting the clock over a different population than the clock itself was
 * sized for gave a section full of exempt items more time than a section carrying the score, so
 * when the caller has key information the allocation counts only those items. A caller without it
 * — and a paper whose keys are all exempt, which would leave nothing to divide by — keeps counting
 * every parsed question.
 *
 * @param {object} clock
 * @param {object[]} questions
 * @param {Set<string>|null} [scorableIds]
 */
export function examSectionBudgets(clock, questions, scorableIds = null) {
  if (!clock || clock.mode === 'elapsed') return [];
  const order = [];
  const counts = new Map();
  let scorable = 0;
  for (const question of questions || []) {
    const key = typeof question?.section === 'string' && question.section ? question.section : '—';
    if (!counts.has(key)) { counts.set(key, { all: 0, scorable: 0 }); order.push(key); }
    const bucket = counts.get(key);
    bucket.all += 1;
    if (!scorableIds || scorableIds.has(question?.id)) { bucket.scorable += 1; scorable += 1; }
  }
  if (!order.length) return [];
  const useScorable = scorableIds !== null && scorable > 0;
  const weight = key => (useScorable ? counts.get(key).scorable : counts.get(key).all);
  const total = clock.durationSeconds;
  const items = order.reduce((sum, key) => sum + weight(key), 0);
  if (!items) return order.map(key => ({ section: key, items: counts.get(key).all, seconds: 0 }));
  let assigned = 0;
  const rows = order.map(key => {
    const share = Math.floor((weight(key) / items) * total);
    assigned += share;
    return { section: key, items: weight(key), seconds: share };
  });
  rows.reduce((best, row) => (row.items > best.items ? row : best), rows[0]).seconds += total - assigned;
  return rows;
}

/**
 * The deadline for one section, measured against the clock's own timeline.
 *
 * `budgets` arrive in the order the sections appear in the paper, and each row's `seconds` is that
 * section's slice. A section's window therefore starts where the previous one ended: comparing the
 * running clock against a section's OWN slice alone — which is what this did — made every section
 * after the first read "over budget" the moment the paper opened, and made the last section's
 * deadline the whole paper's duration divided by the item count rather than the end of the paper.
 *
 * @returns {{section: string, items: number, budgetSeconds: number, remainingSeconds: number,
 *   label: string, over: boolean}|null} null when the section is not in this paper
 */
export function examSectionState(clock, budgets, section, now) {
  const index = (budgets || []).findIndex(budget => budget.section === section);
  if (index < 0 || !clock) return null;
  const row = budgets[index];
  const elapsed = examClockElapsed(clock, now);
  const startsAt = budgets.slice(0, index).reduce((sum, prior) => sum + prior.seconds, 0);
  const endsAt = startsAt + row.seconds;
  const remaining = Math.max(0, endsAt - elapsed);
  return { section: row.section, items: row.items, budgetSeconds: row.seconds, remainingSeconds: remaining,
    label: formatExamClock(remaining), over: elapsed > endsAt };
}

/**
 * One deadline callback per live attempt, keyed by the session object.
 *
 * This exists because the exam view used to hold a single interval handle for the whole controller, and
 * `startClockTicker()` began by clearing it. Two attempts can be live at once — the learner leaves paper A
 * (whose clock must keep running off-screen, by design) and opens paper B — and the shared handle meant
 * opening B cancelled A's only deadline callback. A stayed `in-progress` forever: no auto-submit, in
 * countdown and hidden-clock mode alike.
 *
 * Keeping the registry here, rather than inline in the view, is what makes that contract testable: the
 * browser suite cannot cheaply open two papers, and a defect that only shows up in a hosted browser is a
 * defect nobody's editor catches (`AGENTS_LOG` 43).
 *
 * @param {object} io
 * @param {(fn: Function, ms: number) => any} io.setInterval
 * @param {(handle: any) => void} io.clearInterval
 * @param {number} [tickMs]
 */
export function createClockRegistry({ setInterval: start, clearInterval: end, tickMs = 1000 }) {
  const entries = new Map();
  return {
    /** Attempts with a live deadline callback. */
    size: () => entries.size,
    has: session => entries.has(session),
    /**
     * Give `session` a deadline callback, or point its existing one at `tick`.
     * @returns {boolean} true when a new interval was created
     */
    sync(session, tick) {
      const existing = entries.get(session);
      if (existing) {
        // A re-render of the SAME attempt replaces the closures it paints and submits through, without
        // touching the interval: restarting it would not change the clock (state derives from
        // `session.clock`) but it would make a redraw indistinguishable from a competing paper.
        existing.tick = tick;
        return false;
      }
      const entry = { handle: null, tick };
      entry.handle = start(() => entry.tick(), tickMs);
      entries.set(session, entry);
      return true;
    },
    /** Stop one attempt's callback. Unknown or already-stopped sessions are inert, so callers may be
     *  careless about which of the several exit paths (submit, cancel, pause, navigate) they are on. */
    stop(session) {
      const entry = entries.get(session);
      if (!entry) return false;
      end(entry.handle);
      entries.delete(session);
      return true;
    },
    /** Stop everything: controller teardown. */
    stopAll() {
      for (const session of [...entries.keys()]) this.stop(session);
    },
  };
}
