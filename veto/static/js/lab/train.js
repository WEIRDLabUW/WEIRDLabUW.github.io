// One run of the credit-assignment-lag experiment on a single start and goal: episodes with a verifier choosing among
// N proposed chunks, every decision judged against the exact answer, the verifier refit after each episode. Also the
// checks that decide whether a start and goal make a fair task.

import { makeRng } from './rng.js';
import { Veto, QTD, Buffer, UPT } from './agents.js?v=20261122c';
import {
  EP, H, N, REACH, GAMMA, RADIUS, step, reward, proposals, qstar, correctMask, cellOf, isFree, wallDistance, rollout,
} from './world.js?v=20261122c';

export const EPISODES = 40;

/**
 * Episodes of `method` ('veto' or 'qtd') from `start` to `goal`, yielded one at a time:
 * { episode, path: [[x, y]...], mistakes: [[x, y, at, repeated]...], repeated, mistakeCount, reached }
 * A mistake is a decision whose chunk is not among the right ones; it is repeated if an earlier decision already went
 * wrong in the same maze cell. `at` is where along the path the decision was taken (0..1). `vi` is valueIteration(goal).
 */
export function* runEpisodes({ method, start, goal, vi, seed = 0, episodes = EPISODES, width = 64 }) {
  const rng = makeRng(5000 + seed), fitRng = makeRng(6000 + seed);
  const model = method === 'veto' ? new Veto(seed, width) : new QTD(seed, width);
  const buf = new Buffer();
  const [gx, gy] = goal, seen = new Set();
  let repeated = 0, mistakeCount = 0;
  for (let e = 0; e < episodes; e++) {
    const before = buf.n;
    let [x, y] = start;
    const path = [[x, y]], decisions = [];
    let done = false;
    while (path.length - 1 < EP && !done) {
      const cands = proposals(rng);
      const { q } = qstar(vi, x, y, gx, gy, cands);
      const s = model.score(x, y, gx, gy, cands);
      let pick = 0;
      for (let n = 1; n < N; n++) if (s[n] > s[pick]) pick = n;
      decisions.push({ x, y, ok: correctMask(q)[pick], cell: cellOf([x, y]).join(',') });
      for (let t = 0; t < H && !done; t++) {
        const ax = cands[(pick * H + t) * 2], ay = cands[(pick * H + t) * 2 + 1];
        const [nx, ny] = step(x, y, ax, ay);
        buf.push(x, y, ax, ay, gx, gy, reward(nx, ny, gx, gy), nx, ny);
        x = nx; y = ny;
        path.push([x, y]);
        if (Math.hypot(x - gx, y - gy) < REACH || path.length - 1 >= EP) done = true;
      }
    }
    buf.endEpisode(before);
    const steps = path.length - 1, mistakes = [];
    decisions.forEach((d, j) => {
      if (d.ok) return;
      const again = seen.has(d.cell);
      seen.add(d.cell);
      mistakeCount += 1;
      repeated += again ? 1 : 0;
      mistakes.push([d.x, d.y, (j * H) / steps, again ? 1 : 0]);
    });
    const reached = Math.hypot(x - gx, y - gy) < REACH;
    model.fit(buf, UPT * (buf.n - before), fitRng);
    yield { episode: e, path, mistakes, repeated, mistakeCount, reached };
  }
}

/** Whether walking straight at the goal gets there within an episode: if so the task needs no learning. */
export function straightReaches([x, y], [gx, gy]) {
  for (let t = 0; t < EP; t++) {
    const d = Math.hypot(gx - x, gy - y);
    if (d < REACH) return true;
    [x, y] = step(x, y, (gx - x) / d, (gy - y) / d);
  }
  return Math.hypot(gx - x, gy - y) < REACH;
}

/** Whether a planner with the true model (true dynamics and reward, the same N proposals and H-step horizon) gets
 *  from start to goal: the best a verifier of this kind could do once it has learned. */
export function plannerReaches([x, y], [gx, gy], seed) {
  const rng = makeRng(9000 + seed);
  let steps = 0;
  while (steps < EP) {
    const cands = proposals(rng);
    let best = -Infinity, pick = 0;
    for (let n = 0; n < N; n++) {
      const path = rollout(x, y, cands, n * H * 2);
      let R = 0;
      for (let t = 0; t < H; t++) R += GAMMA ** t * reward(path[t + 1][0], path[t + 1][1], gx, gy);
      if (R > best) { best = R; pick = n; }
    }
    for (let t = 0; t < H; t++) {
      [x, y] = step(x, y, cands[(pick * H + t) * 2], cands[(pick * H + t) * 2 + 1]);
      steps += 1;
      if (Math.hypot(x - gx, y - gy) < REACH) return true;
      if (steps >= EP) break;
    }
  }
  return false;
}

export const PLACE_MARGIN = RADIUS + 0.1;

/** Start and goal closer than this are too easy: a 64-step episode leaves so much slack that a detour rarely costs the
 *  goal. */
export const MIN_GAP = 6;

/**
 * Whether start and goal make a task worth training on: both in open floor, at least MIN_GAP apart, and reachable by
 * the planner above in most tries. { ok, reason } with reason 'wall', 'near' or 'hard'.
 */
export function checkTask(start, goal) {
  for (const p of [start, goal]) if (!isFree(p) || wallDistance(p) < PLACE_MARGIN) return { ok: false, reason: 'wall' };
  if (Math.hypot(goal[0] - start[0], goal[1] - start[1]) < MIN_GAP) return { ok: false, reason: 'near' };
  let hits = 0;
  for (let s = 0; s < 4; s++) hits += plannerReaches(start, goal, s) ? 1 : 0;
  if (hits < 3) return { ok: false, reason: 'hard' };
  return { ok: true, reason: '' };
}
