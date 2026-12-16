// The PointMaze of the credit-assignment-lag experiment, in plain JavaScript: OGBench's pointmaze-large map, its
// point mass (each step moves the ball by 0.2 x the action, then walls push it back out), the dense reward, and the
// exact answer used to judge every decision (value iteration on a 0.25-unit lattice).

export const UNIT = 4, OFFSET = 4, RADIUS = 0.7, STEP = 0.2;
/** EP: most steps in an episode, the paper's 64. Goals must be far enough (MIN_GAP in train.js) that a detour can
 *  still cost the goal. */
export const GAMMA = 0.995, H = 8, N = 16, EP = 64, REACH = 0.5, GRID = 0.25;
export const MAP = [
  '111111111111',
  '100001000001',
  '101101010101',
  '100000010001',
  '101111010101',
  '100101000001',
  '110101010111',
  '100100010001',
  '111111111111',
];
const ROWS = MAP.length, COLS = MAP[0].length;
const isWall = (i, j) => i < 0 || j < 0 || i >= ROWS || j >= COLS || MAP[i][j] === '1';

/** The maze cell [row, col] a point lies in. */
export function cellOf([x, y]) {
  return [Math.floor((y + OFFSET + UNIT / 2) / UNIT), Math.floor((x + OFFSET + UNIT / 2) / UNIT)];
}
/** Lower-left corner of cell (i, j): cells are UNIT wide, centred at (UNIT j - OFFSET, UNIT i - OFFSET). */
export const cellCorner = (i, j) => [UNIT * j - OFFSET - UNIT / 2, UNIT * i - OFFSET - UNIT / 2];
/** Every free cell, as [row, col]. */
export const FREE_CELLS = MAP.flatMap((row, i) => [...row].flatMap((c, j) => (c === '0' ? [[i, j]] : [])));
/** The whole maze in world units: [x0, y0, x1, y1]. */
export const BOUNDS = [-OFFSET - UNIT / 2, -OFFSET - UNIT / 2, UNIT * COLS - OFFSET - UNIT / 2, UNIT * ROWS - OFFSET - UNIT / 2];

export function isFree(p) {
  const [i, j] = cellOf(p);
  return !isWall(i, j);
}

/** Distance from p to the nearest wall block (0 inside one). */
export function wallDistance([x, y]) {
  const [ci, cj] = cellOf([x, y]);
  let best = Infinity;
  for (let i = ci - 2; i <= ci + 2; i++) {
    for (let j = cj - 2; j <= cj + 2; j++) {
      if (!isWall(i, j)) continue;
      const [x0, y0] = cellCorner(i, j);
      const dx = Math.max(x0 - x, 0, x - (x0 + UNIT)), dy = Math.max(y0 - y, 0, y - (y0 + UNIT));
      best = Math.min(best, Math.hypot(dx, dy));
    }
  }
  return best;
}

/** One environment step from (x, y) with action (ax, ay), clipped to [-1, 1]: returns the new [x, y]. */
export function step(x, y, ax, ay) {
  ax = ax < -1 ? -1 : ax > 1 ? 1 : ax;
  ay = ay < -1 ? -1 : ay > 1 ? 1 : ay;
  let px = x + STEP * ax, py = y + STEP * ay;
  for (let pass = 0; pass < 4; pass++) {
    let moved = false;
    const [ci, cj] = cellOf([px, py]);
    for (let i = ci - 1; i <= ci + 1; i++) {
      for (let j = cj - 1; j <= cj + 1; j++) {
        if (!isWall(i, j)) continue;
        const x0 = UNIT * j - OFFSET - UNIT / 2, y0 = UNIT * i - OFFSET - UNIT / 2, x1 = x0 + UNIT, y1 = y0 + UNIT;
        const qx = px < x0 ? x0 : px > x1 ? x1 : px, qy = py < y0 ? y0 : py > y1 ? y1 : py;
        const dx = px - qx, dy = py - qy, d = Math.hypot(dx, dy);
        if (d >= RADIUS) continue;
        if (d > 1e-9) {
          px += (dx / d) * (RADIUS - d);
          py += (dy / d) * (RADIUS - d);
        } else { // the centre is inside the block: out through the nearest side
          const out = [px - x0, x1 - px, py - y0, y1 - py], k = out.indexOf(Math.min(...out));
          if (k === 0) px = x0 - RADIUS; else if (k === 1) px = x1 + RADIUS; else if (k === 2) py = y0 - RADIUS; else py = y1 + RADIUS;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [px, py];
}

export const reward = (x, y, gx, gy) => -Math.hypot(x - gx, y - gy) / 4;

/** The positions along a chunk of H actions (Float32Array, H x 2, at `off`) from (x, y): H + 1 points. */
export function rollout(x, y, chunk, off = 0) {
  const path = [[x, y]];
  for (let t = 0; t < H; t++) {
    [x, y] = step(x, y, chunk[off + 2 * t], chunk[off + 2 * t + 1]);
    path.push([x, y]);
  }
  return path;
}

/** N candidate chunks like a policy's samples: each a random heading plus noise per step, clipped. N x H x 2. */
export function proposals(rng) {
  const out = new Float32Array(N * H * 2);
  for (let n = 0; n < N; n++) {
    const ang = rng.uniform(-Math.PI, Math.PI), dx = Math.cos(ang), dy = Math.sin(ang);
    for (let t = 0; t < H; t++) {
      const k = (n * H + t) * 2;
      out[k] = Math.max(-1, Math.min(1, dx + 0.25 * rng.normal()));
      out[k + 1] = Math.max(-1, Math.min(1, dy + 0.25 * rng.normal()));
    }
  }
  return out;
}

/**
 * V* for goal (gx, gy) on a GRID lattice over free space (points at least RADIUS from every wall): moves to the 8
 * neighbours or stays, each taking max(distance / STEP, 1) steps and earning the destination's reward per step.
 */
export function valueIteration(gx, gy, { tol = 1e-5, maxIter = 4000 } = {}) {
  const [bx0, by0, bx1, by1] = BOUNDS;
  const nx = Math.round((bx1 - bx0) / GRID) + 1, ny = Math.round((by1 - by0) / GRID) + 1;
  const free = new Uint8Array(nx * ny), r = new Float64Array(nx * ny);
  let V = new Float64Array(nx * ny), Vn = new Float64Array(nx * ny);
  for (let iy = 0; iy < ny; iy++) {
    for (let ix = 0; ix < nx; ix++) {
      const p = [bx0 + ix * GRID, by0 + iy * GRID], k = iy * nx + ix;
      free[k] = isFree(p) && wallDistance(p) >= RADIUS ? 1 : 0;
      r[k] = reward(p[0], p[1], gx, gy);
      V[k] = free[k] ? r[k] / (1 - GAMMA) : -Infinity;
    }
  }
  const moves = [];
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const tau = Math.max((GRID * Math.hypot(dx, dy)) / STEP, 1);
      moves.push({ dx, dy, c: (1 - GAMMA ** tau) / (1 - GAMMA), g: GAMMA ** tau });
    }
  }
  for (let it = 0; it < maxIter; it++) {
    let change = 0;
    for (let iy = 0; iy < ny; iy++) {
      for (let ix = 0; ix < nx; ix++) {
        const k = iy * nx + ix;
        if (!free[k]) { Vn[k] = -Infinity; continue; }
        let best = -Infinity;
        for (const m of moves) {
          const jx = ix + m.dx, jy = iy + m.dy;
          if (jx < 0 || jy < 0 || jx >= nx || jy >= ny) continue;
          const q = jy * nx + jx;
          if (!free[q]) continue;
          const v = r[q] * m.c + m.g * V[q];
          if (v > best) best = v;
        }
        Vn[k] = best;
        const d = Math.abs(best - V[k]);
        if (d > change) change = d;
      }
    }
    [V, Vn] = [Vn, V];
    if (change < tol) break;
  }
  return { x0: bx0, y0: by0, nx, ny, V, free };
}

/** Bilinear V* over the free lattice points around p (the nearest free point if none of them is free). */
export function vAt(vi, x, y) {
  const fx = (x - vi.x0) / GRID, fy = (y - vi.y0) / GRID;
  const ix = Math.floor(fx), iy = Math.floor(fy);
  let tot = 0, wsum = 0;
  for (let jy = iy; jy <= iy + 1; jy++) {
    for (let jx = ix; jx <= ix + 1; jx++) {
      if (jx < 0 || jy < 0 || jx >= vi.nx || jy >= vi.ny) continue;
      const k = jy * vi.nx + jx;
      if (!vi.free[k]) continue;
      const w = (1 - Math.abs(fx - jx)) * (1 - Math.abs(fy - jy)) + 1e-6;
      tot += w * vi.V[k];
      wsum += w;
    }
  }
  if (wsum > 0) return tot / wsum;
  let best = Infinity, val = 0;
  for (let k = 0; k < vi.V.length; k++) {
    if (!vi.free[k]) continue;
    const px = vi.x0 + (k % vi.nx) * GRID, py = vi.y0 + Math.floor(k / vi.nx) * GRID;
    const d = (px - x) ** 2 + (py - y) ** 2;
    if (d < best) { best = d; val = vi.V[k]; }
  }
  return val;
}

/** The true value of each candidate chunk from (x, y): its H-step return in the real maze plus V* where it ends. */
export function qstar(vi, x, y, gx, gy, cands) {
  const q = new Float64Array(N), paths = [];
  for (let n = 0; n < N; n++) {
    const path = rollout(x, y, cands, n * H * 2);
    let R = 0;
    for (let t = 0; t < H; t++) R += reward(path[t + 1][0], path[t + 1][1], gx, gy) * GAMMA ** t;
    const end = path[H];
    q[n] = R + GAMMA ** H * vAt(vi, end[0], end[1]);
    paths.push(path);
  }
  return { q, paths };
}

/** The candidates counted as right: within 5% of the best, measured over the spread of the N values. */
export function correctMask(q) {
  let hi = -Infinity, lo = Infinity;
  for (const v of q) { if (v > hi) hi = v; if (v < lo) lo = v; }
  return Array.from(q, (v) => v >= hi - 0.05 * (hi - lo));
}
