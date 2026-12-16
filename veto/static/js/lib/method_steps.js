// The method animation's script: its steps, the candidates it draws, and the timing helpers it plays them with.
// Kept free of the DOM so the logic can be tested on its own.

// The two phases of the paper's method figure. Pre-training plays once; adaptation is the loop.
export const PHASES = ['Pre-training phase', 'Adaptation phase'];
export const phaseOf = (step) => (step === 0 ? 0 : 1);

export const METHOD_STEPS = [
  { name: 'Pre-train', ms: 3000, caption: 'Pre-train a lightweight latent world model on offline data to predict next latent states and reward labels.' },
  { name: 'Propose', ms: 2500, caption: 'The RL policy proposes N candidate action chunks.' },
  { name: 'Imagine', ms: 4900, hold: 400, caption: 'The world model rolls each candidate forward in latent space, predicting a reward at every step and summing them into a predicted return for the chunk.' },
  { name: 'Veto', ms: 4250, hold: 2200, caption: 'Veto the low-scoring candidates and keep the top K. One is sampled uniformly from the top K, which keeps exploration and guards against model errors.' },
  { name: 'Act', ms: 4500, caption: 'Execute the chosen action, label with a reward, and add the transition to the replay buffer.' },
  { name: 'Learn', ms: 4250, hold: 2500, caption: 'The policy improves through off-policy RL on real transitions only, so model errors never bias its updates. The world model continues to learn through supervised regression.' },
];
// Imagine holds only briefly, so the summed rewards move straight into sorting.
// Keep the finished drawing and its caption on screen before starting the next step; a step whose drawing moves
// until its end holds longer, so its caption can be read.
export const HOLD_MS = 1500;
export const holdOf = (step) => METHOD_STEPS[step].hold ?? HOLD_MS;

// Six drawn candidates stand for N, three kept stand for K; one row of predicted rewards per candidate, one value
// per latent step. Schematic values, chosen so the rows are not already in score order.
export const REWARDS = [
  [0.30, 0.45, 0.50, 0.60],
  [0.10, 0.15, 0.10, 0.05],
  [0.55, 0.70, 0.80, 0.85],
  [0.45, 0.60, 0.70, 0.75],
  [0.05, 0.10, 0.05, 0.10],
  [0.35, 0.50, 0.65, 0.70],
];
export const K = 3;
export const H = 4;
// The rank drawn on each loop: a cycle through the top K, so every survivor gets its turn.
export const PICKS = [1, 0, 2];

export const totals = (rewards) => rewards.map((row) => row.reduce((a, b) => a + b, 0));

export function ranks(rewards) {
  const score = totals(rewards);
  return score.map((v, i) => score.filter((u, j) => u > v || (u === v && j < i)).length);
}

export const pickedRank = (loop) => PICKS[loop % PICKS.length];

// The pre-training scene rearranges into the adaptation scene before Propose starts: Propose is entered at this
// negative t, and the time up to 0 is the rearrangement.
export const LEAD_T = -1700 / METHOD_STEPS[1].ms;

// Pre-training plays once; after Learn the animation returns to Propose for the next decision step.
// t measures elapsed animation durations, including the hold after t = 1; rendering clamps it to 1.
export function advance({ step, t, loop }, dt) {
  const ms = METHOD_STEPS[step].ms;
  const elapsed = t * ms + dt;
  if (elapsed < ms + holdOf(step)) return { step, t: elapsed / ms, loop };
  if (step + 1 < METHOD_STEPS.length) return { step: step + 1, t: step === 0 ? LEAD_T : 0, loop };
  return { step: 1, t: 0, loop: loop + 1 };
}

export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const seg = (t, a, b) => clamp((t - a) / (b - a));
export const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const bell = (t) => Math.sin(Math.PI * clamp(t));
