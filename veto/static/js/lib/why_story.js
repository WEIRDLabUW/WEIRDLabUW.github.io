// Timing for the credit-assignment-lag replay: the first episodes play slowly enough to follow, the rest fast.
// Pure: frameAt(t, count) says which episode is running t ms into the reveal and how far it has got.

/** Episodes replayed at the slow pace. */
export const SLOW = 8;
export const SLOW_MS = 1150;
export const FAST_MS = 170;
/** The share of an episode's time in which its longest possible path is drawn; the rest is a hold. */
export const DRAW = 0.82;
/** Environment steps in the longest episode, unless the data says otherwise. */
export const MAX_STEPS = 64;

const startOf = (k) => (k <= SLOW ? k * SLOW_MS : SLOW * SLOW_MS + (k - SLOW) * FAST_MS);

/** Length of a replay of `count` episodes, in ms. */
export const storyMs = (count) => startOf(count);

/**
 * t ms into a replay of `count` episodes of at most `maxSteps` steps (t = Infinity: finished):
 * - done: episodes finished; live: index of the running episode, or -1 when finished
 * - steps: environment steps the running episode has taken, 0 to maxSteps
 * - at: position on an episode axis, `done` plus the running episode's share
 */
export function frameAt(t, count, maxSteps = MAX_STEPS) {
  const time = Math.max(0, t);
  if (time >= storyMs(count)) return { done: count, live: -1, steps: 0, at: count };
  const k = time < SLOW * SLOW_MS ? Math.floor(time / SLOW_MS) : SLOW + Math.floor((time - SLOW * SLOW_MS) / FAST_MS);
  const u = (time - startOf(k)) / (startOf(k + 1) - startOf(k));
  return { done: k, live: k, steps: Math.min(1, u / DRAW) * maxSteps, at: k + u };
}
