// Background thread for the PointMaze trainer: runs one verifier's episodes, checks a start and goal, or finds the
// goals that make a fair task for a start. Training runs inside one message; stopping it terminates the worker.
import { valueIteration, BOUNDS, isFree } from './world.js?v=20261122c';
import { runEpisodes, checkTask, MIN_GAP } from './train.js?v=20261122c';

/** Goals tried around a start when shading the map: a lattice this fine, out to this far (an ideal planner gets about
 *  12 units from the start in 64 steps). */
const SHADE_STEP = 1, SHADE_REACH = 13;

self.onmessage = ({ data: m }) => {
  if (m.type === 'run') {
    const vi = valueIteration(m.goal[0], m.goal[1]);
    for (const ep of runEpisodes({ method: m.method, start: m.start, goal: m.goal, vi, seed: m.seed, episodes: m.episodes })) {
      self.postMessage({ type: 'episode', method: m.method, ep });
    }
    self.postMessage({ type: 'done', method: m.method });
  } else if (m.type === 'check') {
    self.postMessage({ type: 'check', id: m.id, result: checkTask(m.start, m.goal) });
  } else if (m.type === 'shade') {
    const [x0, y0, x1, y1] = BOUNDS, [sx, sy] = m.start, points = [];
    for (let x = Math.ceil(x0) + 0.5; x < x1; x += SHADE_STEP) {
      for (let y = Math.ceil(y0) + 0.5; y < y1; y += SHADE_STEP) {
        const d = Math.hypot(x - sx, y - sy);
        if (d < MIN_GAP || d > SHADE_REACH || !isFree([x, y])) continue;
        if (checkTask(m.start, [x, y]).ok) points.push([x, y]);
      }
    }
    self.postMessage({ type: 'shade', id: m.id, points });
  }
};
