// The two verifiers of the credit-assignment-lag experiment. Each ranks the N candidate chunks at a decision and the
// top one is executed; each is refit after every episode with UPT updates per new transition.
//   Veto : a world model (dynamics and reward networks) fit with supervised losses; a chunk's score is its predicted
//          H-step return.
//   QTD  : a critic over whole chunks fit with TD: target R_H + gamma^H max_a' Q_target(s', a'), with a' drawn fresh
//          from the proposals and a Polyak-averaged target network.
// To run in a browser, the TD target's max over N proposals is computed for every chunk transition in the buffer at
// once and reused for REFRESH updates (and recomputed after every episode), not recomputed inside each update.

import { MLP } from './mlp.js';
import { makeRng } from './rng.js';
import { STEP, GAMMA, H, N, proposals } from './world.js?v=20261122c';

export const BATCH = 128, UPT = 4, TAU = 0.01, REFRESH = 64;

/** Transitions in arrival order, and the chunk windows (H consecutive steps inside one episode) that start at each. */
export class Buffer {
  constructor(cap = 4096) {
    this.n = 0;
    this.nw = 0;
    this.grow(cap);
  }
  grow(cap) {
    const old = this;
    const f = (k, w) => { const a = new Float32Array(cap * w); if (old[k]) a.set(old[k]); return a; };
    this.x = f('x', 2); this.y = f('y', 2); this.a = f('a', 2); this.g = f('g', 2); this.r = f('r', 1);
    const win = new Int32Array(cap);
    if (old.win) win.set(old.win);
    this.win = win;
    this.cap = cap;
  }
  push(x0, x1, a0, a1, g0, g1, r, y0, y1) {
    if (this.n === this.cap) this.grow(this.cap * 2);
    const k = this.n++;
    this.x[2 * k] = x0; this.x[2 * k + 1] = x1;
    this.a[2 * k] = a0; this.a[2 * k + 1] = a1;
    this.g[2 * k] = g0; this.g[2 * k + 1] = g1;
    this.y[2 * k] = y0; this.y[2 * k + 1] = y1;
    this.r[k] = r;
  }
  /** Marks the transitions since `start` as one episode: its chunk windows become available to the TD critic. */
  endEpisode(start) {
    for (let s = start; s + H <= this.n; s++) this.win[this.nw++] = s;
  }
}

const featInto = (out, o, x, y, gx, gy) => {
  out[o] = x / 20 - 1; out[o + 1] = y / 20 - 1; out[o + 2] = (gx - x) / 4; out[o + 3] = (gy - y) / 4;
};

export class Veto {
  constructor(seed, width = 64) {
    this.name = 'veto';
    const rng = makeRng(seed * 7919 + 1);
    this.dyn = new MLP([4, width, width, 2], rng, Math.max(BATCH, N));
    this.rew = new MLP([4, width, width, 1], rng, Math.max(BATCH, N));
    this.inp = new Float32Array(Math.max(BATCH, N) * 4);
    this.dY = new Float32Array(BATCH * 2);
    this.pos = new Float32Array(N * 2);
  }
  score(x, y, gx, gy, cands) {
    const { inp, pos } = this, val = new Float64Array(N);
    for (let n = 0; n < N; n++) { pos[2 * n] = x; pos[2 * n + 1] = y; }
    for (let t = 0; t < H; t++) {
      for (let n = 0; n < N; n++) {
        const k = (n * H + t) * 2;
        inp[4 * n] = pos[2 * n] / 20 - 1; inp[4 * n + 1] = pos[2 * n + 1] / 20 - 1;
        inp[4 * n + 2] = cands[k]; inp[4 * n + 3] = cands[k + 1];
      }
      const d = this.dyn.forward(inp, N);
      for (let n = 0; n < N; n++) { pos[2 * n] += STEP * d[2 * n]; pos[2 * n + 1] += STEP * d[2 * n + 1]; }
      for (let n = 0; n < N; n++) featInto(inp, 4 * n, pos[2 * n], pos[2 * n + 1], gx, gy);
      const r = this.rew.forward(inp, N), gt = GAMMA ** t;
      for (let n = 0; n < N; n++) val[n] += gt * r[n];
    }
    return val;
  }
  fit(buf, updates, rng) {
    if (buf.n === 0) return;
    const B = BATCH, { inp, dY } = this, idx = new Int32Array(B), tgt = new Float32Array(B * 2);
    for (let u = 0; u < updates; u++) {
      for (let b = 0; b < B; b++) idx[b] = rng.int(buf.n);
      for (let b = 0; b < B; b++) {
        const k = idx[b];
        inp[4 * b] = buf.x[2 * k] / 20 - 1; inp[4 * b + 1] = buf.x[2 * k + 1] / 20 - 1;
        inp[4 * b + 2] = buf.a[2 * k]; inp[4 * b + 3] = buf.a[2 * k + 1];
        tgt[2 * b] = (buf.y[2 * k] - buf.x[2 * k]) / STEP; tgt[2 * b + 1] = (buf.y[2 * k + 1] - buf.x[2 * k + 1]) / STEP;
      }
      const d = this.dyn.forward(inp, B);
      for (let j = 0; j < 2 * B; j++) dY[j] = (2 * (d[j] - tgt[j])) / (2 * B);
      this.dyn.backward(dY);
      for (let b = 0; b < B; b++) {
        const k = idx[b];
        featInto(inp, 4 * b, buf.y[2 * k], buf.y[2 * k + 1], buf.g[2 * k], buf.g[2 * k + 1]);
      }
      const r = this.rew.forward(inp, B);
      for (let b = 0; b < B; b++) dY[b] = (2 * (r[b] - buf.r[idx[b]])) / B;
      this.rew.backward(dY.subarray(0, B));
      this.dyn.step();
      this.rew.step();
    }
  }
}

export class QTD {
  constructor(seed, width = 64) {
    this.name = 'qtd';
    const rng = makeRng(seed * 7919 + 2);
    this.width = width;
    this.q = new MLP([4 + 2 * H, width, width, 1], rng, Math.max(BATCH, N));
    this.targ = this.q.clone(rng);
    this.inp = new Float32Array(Math.max(BATCH, N) * (4 + 2 * H));
    this.dY = new Float32Array(BATCH);
    this.cache = new Float32Array(0); // max_a' Q_target(s', a') per window, by position in buf.win
    this.cached = 0;
  }
  score(x, y, gx, gy, cands) {
    const D = 4 + 2 * H, { inp } = this;
    for (let n = 0; n < N; n++) {
      featInto(inp, n * D, x, y, gx, gy);
      for (let k = 0; k < 2 * H; k++) inp[n * D + 4 + k] = cands[n * H * 2 + k];
    }
    return Float64Array.from(this.q.forward(inp, N));
  }
  /** max over fresh proposals of the target network at the end of every window. */
  refresh(buf, rng) {
    const props = proposals(rng), M = buf.nw, W = this.width;
    const [l1, l2, l3] = this.targ.L, D = 4 + 2 * H;
    if (this.cache.length < M) this.cache = new Float32Array(Math.max(M, 2 * this.cache.length));
    // first layer: the state part once per window, the action part once per proposal
    const A = new Float32Array(N * W);
    for (let n = 0; n < N; n++) {
      for (let o = 0; o < W; o++) {
        let s = 0;
        for (let k = 0; k < 2 * H; k++) s += l1.W[o * D + 4 + k] * props[n * 2 * H + k];
        A[n * W + o] = s;
      }
    }
    const F = new Float32Array(W), h1 = new Float32Array(W), f = new Float32Array(4);
    for (let m = 0; m < M; m++) {
      const w = buf.win[m], e = w + H - 1;
      featInto(f, 0, buf.y[2 * e], buf.y[2 * e + 1], buf.g[2 * e], buf.g[2 * e + 1]);
      for (let o = 0; o < W; o++) F[o] = l1.b[o] + l1.W[o * D] * f[0] + l1.W[o * D + 1] * f[1] + l1.W[o * D + 2] * f[2] + l1.W[o * D + 3] * f[3];
      let best = -Infinity;
      for (let n = 0; n < N; n++) {
        for (let o = 0; o < W; o++) { const z = F[o] + A[n * W + o]; h1[o] = z / (1 + Math.exp(-z)); }
        let out = l3.b[0];
        for (let o = 0; o < W; o++) {
          let z = l2.b[o];
          const wo = o * W;
          for (let k = 0; k < W; k++) z += l2.W[wo + k] * h1[k];
          out += l3.W[o] * (z / (1 + Math.exp(-z)));
        }
        if (out > best) best = out;
      }
      this.cache[m] = best;
    }
    this.cached = M;
  }
  fit(buf, updates, rng) {
    if (buf.nw === 0) return;
    const B = BATCH, D = 4 + 2 * H, { inp, dY } = this, pick = new Int32Array(B), tgt = new Float32Array(B);
    const gH = GAMMA ** H;
    for (let u = 0; u < updates; u++) {
      if (u % REFRESH === 0) this.refresh(buf, rng);
      for (let b = 0; b < B; b++) {
        const m = rng.int(buf.nw), w = buf.win[m];
        pick[b] = m;
        featInto(inp, b * D, buf.x[2 * w], buf.x[2 * w + 1], buf.g[2 * w], buf.g[2 * w + 1]);
        let R = 0;
        for (let t = 0; t < H; t++) {
          inp[b * D + 4 + 2 * t] = buf.a[2 * (w + t)];
          inp[b * D + 5 + 2 * t] = buf.a[2 * (w + t) + 1];
          R += GAMMA ** t * buf.r[w + t];
        }
        tgt[b] = R + gH * this.cache[m];
      }
      const qv = this.q.forward(inp, B);
      for (let b = 0; b < B; b++) dY[b] = (2 * (qv[b] - tgt[b])) / B;
      this.q.backward(dY);
      this.q.step();
      this.targ.lerpFrom(this.q, TAU);
    }
  }
}
