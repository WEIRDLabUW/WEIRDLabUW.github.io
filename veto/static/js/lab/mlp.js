// A small multilayer perceptron (in -> w -> w -> out, SiLU between) trained with Adam, on Float32Arrays, for the
// in-browser PointMaze run. Initialised like PyTorch's nn.Linear: weights and biases uniform in +-1/sqrt(fan in).

const sig = (z) => 1 / (1 + Math.exp(-z));

class Dense {
  constructor(inDim, outDim, rng) {
    this.i = inDim;
    this.o = outDim;
    const b = 1 / Math.sqrt(inDim);
    this.W = Float32Array.from({ length: outDim * inDim }, () => rng.uniform(-b, b));
    this.b = Float32Array.from({ length: outDim }, () => rng.uniform(-b, b));
    this.gW = new Float32Array(this.W.length);
    this.gb = new Float32Array(this.b.length);
    this.adam = { mW: new Float32Array(this.W.length), vW: new Float32Array(this.W.length), mb: new Float32Array(this.b.length), vb: new Float32Array(this.b.length) };
  }
  /** Z[B x o] = X[B x i] W^T + b */
  forward(X, B, Z) {
    const { i: I, o: O, W, b } = this;
    for (let r = 0; r < B; r++) {
      const xo = r * I, zo = r * O;
      for (let o = 0; o < O; o++) {
        let s = b[o];
        const wo = o * I;
        for (let k = 0; k < I; k++) s += X[xo + k] * W[wo + k];
        Z[zo + o] = s;
      }
    }
  }
  /** Adds this batch's gradients for dZ to gW, gb; writes dX if given. */
  backward(X, dZ, B, dX) {
    const { i: I, o: O, W, gW, gb } = this;
    if (dX) dX.fill(0, 0, B * I);
    for (let r = 0; r < B; r++) {
      const xo = r * I, zo = r * O;
      for (let o = 0; o < O; o++) {
        const g = dZ[zo + o];
        if (g === 0) continue;
        gb[o] += g;
        const wo = o * I;
        if (dX) for (let k = 0; k < I; k++) { gW[wo + k] += g * X[xo + k]; dX[xo + k] += g * W[wo + k]; }
        else for (let k = 0; k < I; k++) gW[wo + k] += g * X[xo + k];
      }
    }
  }
}

export class MLP {
  /** sizes = [in, w, w, out] */
  constructor(sizes, rng, maxBatch = 256) {
    const [i, w1, w2, o] = sizes;
    this.sizes = sizes;
    this.L = [new Dense(i, w1, rng), new Dense(w1, w2, rng), new Dense(w2, o, rng)];
    this.cap = 0;
    this.t = 0;
    this.ensure(maxBatch);
  }
  ensure(B) {
    if (B <= this.cap) return;
    const [, w1, w2, o] = this.sizes;
    this.cap = B;
    this.Z1 = new Float32Array(B * w1); this.A1 = new Float32Array(B * w1);
    this.Z2 = new Float32Array(B * w2); this.A2 = new Float32Array(B * w2);
    this.Y = new Float32Array(B * o);
    this.d2 = new Float32Array(B * w2); this.d1 = new Float32Array(B * w1);
  }
  /** Outputs for B input rows of X; the result is a view that the next call overwrites. Keeps what backward needs. */
  forward(X, B) {
    this.ensure(B);
    const [l1, l2, l3] = this.L;
    l1.forward(X, B, this.Z1);
    for (let k = 0, n = B * l1.o; k < n; k++) { const z = this.Z1[k]; this.A1[k] = z * sig(z); }
    l2.forward(this.A1, B, this.Z2);
    for (let k = 0, n = B * l2.o; k < n; k++) { const z = this.Z2[k]; this.A2[k] = z * sig(z); }
    l3.forward(this.A2, B, this.Y);
    this.X = X;
    this.B = B;
    return this.Y.subarray(0, B * l3.o);
  }
  /** Gradients of the loss for the last forward's outputs, dY (B x out), added to the layers' gradients. */
  backward(dY) {
    const [l1, l2, l3] = this.L, B = this.B;
    l3.backward(this.A2, dY, B, this.d2);
    for (let k = 0, n = B * l2.o; k < n; k++) { const z = this.Z2[k], s = sig(z); this.d2[k] *= s * (1 + z * (1 - s)); }
    l2.backward(this.A1, this.d2, B, this.d1);
    for (let k = 0, n = B * l1.o; k < n; k++) { const z = this.Z1[k], s = sig(z); this.d1[k] *= s * (1 + z * (1 - s)); }
    l1.backward(this.X, this.d1, B, null);
  }
  /** One Adam step on the gradients gathered since the last step (lr 1e-3, betas 0.9 / 0.999), then clears them. */
  step(lr = 1e-3, b1 = 0.9, b2 = 0.999, eps = 1e-8) {
    this.t += 1;
    const c1 = 1 - b1 ** this.t, c2 = 1 - b2 ** this.t;
    for (const l of this.L) {
      for (const [p, g, m, v] of [[l.W, l.gW, l.adam.mW, l.adam.vW], [l.b, l.gb, l.adam.mb, l.adam.vb]]) {
        for (let k = 0; k < p.length; k++) {
          const gk = g[k];
          m[k] = b1 * m[k] + (1 - b1) * gk;
          v[k] = b2 * v[k] + (1 - b2) * gk * gk;
          p[k] -= (lr * (m[k] / c1)) / (Math.sqrt(v[k] / c2) + eps);
          g[k] = 0;
        }
      }
    }
  }
  /** A copy of the weights (for a target network). */
  clone(rng) {
    const c = new MLP(this.sizes, rng, this.cap);
    c.copyFrom(this);
    return c;
  }
  copyFrom(o) {
    this.L.forEach((l, k) => { l.W.set(o.L[k].W); l.b.set(o.L[k].b); });
  }
  /** Moves the weights a share tau of the way to o's (Polyak averaging). */
  lerpFrom(o, tau) {
    this.L.forEach((l, k) => {
      const W = o.L[k].W, b = o.L[k].b;
      for (let j = 0; j < l.W.length; j++) l.W[j] += tau * (W[j] - l.W[j]);
      for (let j = 0; j < l.b.length; j++) l.b[j] += tau * (b[j] - l.b[j]);
    });
  }
}
