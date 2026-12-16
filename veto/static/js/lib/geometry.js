// Geometry for the first-screen overlay. Pure functions, no DOM.

/** Scale and offset that a centered `object-fit: cover` applies to a frameW x frameH frame
 *  shown in a boxW x boxH element. Frame point (x, y) lands at (dx + x * scale, dy + y * scale). */
export function coverTransform(frameW, frameH, boxW, boxH) {
  const scale = Math.max(boxW / frameW, boxH / frameH);
  return { scale, dx: (boxW - frameW * scale) / 2, dy: (boxH - frameH * scale) / 2 };
}

/** Stable pseudo-random value in [0, 1) for an integer. */
export function hash01(i) {
  return ((Math.imul(i + 1, 2654435761) >>> 0) % 100000) / 100000;
}

/**
 * Schematic chunk endpoints: varied reaches in a narrow cloud, with room for the curves to bow out and return.
 * The chosen chunk points at `target`, stretched to at least `minLen`. rank[i] is candidate i's position by score.
 * These are illustration coordinates, not recorded robot trajectories.
 */
export function fanEndpoints(origin, target, rank, chosen, { spreadDeg = 20, minLen = 150, keep = 4, keptDeg = 5 } = {}) {
  const [ox, oy] = origin;
  const len = Math.max(Math.hypot(target[0] - ox, target[1] - oy), minLen);
  const base = Math.atan2(target[1] - oy, target[0] - ox);
  const order = rank.map((r, i) => [r, i]).filter(([, i]) => i !== chosen).sort((p, q) => p[0] - q[0]).map(([, i]) => i);
  const polar = rank.map(() => [0, len]); // [offset from the executed direction in degrees, length]
  const KEPT = [0.42, -0.63, 0.97]; // the other kept chunks, uneven on both sides
  order.slice(0, keep - 1).forEach((i, j) => {
    polar[i] = [KEPT[j % KEPT.length] * keptDeg * (0.85 + 0.15 * hash01(i + 40)), len * (0.88 + 0.22 * hash01(i + 60))];
  });
  // A schematic mixture of approaches, not an angular sweep. Nearby chunks can still differ in reach and value.
  const vetoed = order.slice(keep - 1).sort((p, q) => hash01(p * 7 + 3) - hash01(q * 7 + 3));
  const modes = [0, 1, 0, -1, 1, 0, 1];
  vetoed.forEach((i, j) => {
    const mode = modes[j % modes.length];
    const jitter = hash01(i * 11 + 5) - 0.5;
    const angle = mode === 0 ? keptDeg + 2 + 4 * (jitter + 0.5) : mode * spreadDeg * 0.65 + jitter * spreadDeg * 0.25;
    polar[i] = [angle, len * (0.82 + 0.28 * hash01(i * 5 + 11))];
  });
  const at = (i) => {
    const ang = base + polar[i][0] * (Math.PI / 180);
    return [ox + Math.cos(ang) * polar[i][1], oy + Math.sin(ang) * polar[i][1]];
  };
  // Keep marks apart with small reach adjustments. Place each endpoint once so dense clusters cannot oscillate.
  const gap = 0.08 * len;
  const placed = [];
  for (const i of [...vetoed].sort((p, q) => polar[p][1] - polar[q][1])) {
    const desired = polar[i][1];
    for (let trial = 0; trial < 48; trial++) {
      const offset = Math.ceil(trial / 2) * 0.04 * len * (trial % 2 ? -1 : 1);
      if (desired + offset < 0.4 * len || desired + offset > 1.3 * len) continue;
      polar[i][1] = desired + offset;
      const p = at(i);
      if (placed.every(j => { const q = at(j); return Math.hypot(p[0] - q[0], p[1] - q[1]) >= gap; })) break;
    }
    placed.push(i);
  }
  return rank.map((_, i) => at(i));
}

/**
 * The fan for one decision step in screen px. It is built in frame px, so the 150 px minimum is a frame length
 *, and mapped with the cover transform `tf`. Scale the whole distribution together to keep short chunks
 * visible and fit it within `inset` ([left, top, right, bottom]). Per-curve length floors would collapse nearby
 * samples onto one arc on phones, erasing the reach variation and overlapping their veto marks.
 */
export function screenFan(origin, target, rank, chosen, tf, [boxW, boxH], { minScreen = 44, inset = [0, 0, 0, 0], seedOffset = 0 } = {}) {
  const map = ([x, y]) => [tf.dx + x * tf.scale, tf.dy + y * tf.scale];
  const [ox, oy] = map(origin);
  const [l, t, r, b] = inset;
  const vectors = fanEndpoints(origin, target, rank, chosen).map(end => {
    const [x, y] = map(end);
    return [x - ox, y - oy];
  });
  let k = Math.max(1, ...vectors.map(v => minScreen / (Math.hypot(...v) || 1)));
  const length = Math.hypot(...vectors[chosen]) || 1;
  const heading = vectors[chosen].map(v => v / length);
  // Bound the whole Bézier control hull, including its broad middle bend, not just the endpoints.
  const corners = vectors.flatMap((v, i) => {
    const [x0, y0, x1, y1] = candidateCurve([0, 0], v, heading, i + seedOffset).bounds;
    return [[x0, y0], [x1, y1]];
  });
  for (const [vx, vy] of corners) {
    if (vx > 0) k = Math.min(k, (boxW - r - ox) / vx);
    if (vx < 0) k = Math.min(k, (l - ox) / vx);
    if (vy > 0) k = Math.min(k, (boxH - b - oy) / vy);
    if (vy < 0) k = Math.min(k, (t - oy) / vy);
  }
  k = Math.max(0, k);
  return vectors.map(([vx, vy]) => [ox + vx * k, oy + vy * k]);
}

const r1 = (v) => Math.round(v * 10) / 10;

/** Quadratic arc from a to b, bowed to the left of travel by `bend` times its length. */
export function arcPath(a, b, bend = 0.16) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const cx = (a[0] + b[0]) / 2 + dy * bend;
  const cy = (a[1] + b[1]) / 2 - dx * bend;
  return `M${r1(a[0])} ${r1(a[1])} Q${r1(cx)} ${r1(cy)} ${r1(b[0])} ${r1(b[1])}`;
}

/**
 * A candidate drawn as one of a sheaf: it leaves `a` along the shared `heading` (a unit vector, the executed chunk's
 * direction) and bends toward its own end `b`, so the fan reads as diverging futures rather than a starburst.
 */
export function sheafPath(a, b, heading) {
  return sheafCurve(a, b, heading).path(1);
}

/** The same smooth candidate, with an exact partial path and moving point for latent rollouts. */
export function sheafCurve(a, b, heading) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const c1 = [a[0] + heading[0] * 0.42 * L, a[1] + heading[1] * 0.42 * L];
  const c2 = [c1[0] + (b[0] - c1[0]) * 0.42, c1[1] + (b[1] - c1[1]) * 0.42];
  return cubicCurve(a, c1, c2, b);
}

function cubicCurve(a, c1, c2, b) {
  const mix = (p, q, t) => p.map((v, i) => v + (q[i] - v) * t);
  const split = (t) => {
    const p = mix(a, c1, t), q = mix(c1, c2, t), r = mix(c2, b, t);
    const s = mix(p, q, t), u = mix(q, r, t);
    return [p, s, mix(s, u, t)];
  };
  return {
    point: (t) => split(t)[2],
    path: (t) => {
      const [p, q, end] = split(t);
      return `M${r1(a[0])} ${r1(a[1])}C${r1(p[0])} ${r1(p[1])} ${r1(q[0])} ${r1(q[1])} ${r1(end[0])} ${r1(end[1])}`;
    },
  };
}

/** A smooth chain whose partial path, moving point and transformed drawing always use the same cubics. */
export function cubicChain(polygons) {
  const pieces = polygons.map(p => cubicCurve(...p));
  const locate = t => {
    const v = Math.max(0, Math.min(1, t)) * pieces.length;
    const i = Math.min(pieces.length - 1, Math.floor(v));
    return [i, v - i];
  };
  const path = t => {
    const [i, u] = locate(t);
    return pieces.slice(0, i).map(p => p.path(1)).concat(pieces[i].path(u))
      .map((d, j) => j ? d.slice(d.indexOf('C')) : d).join('');
  };
  const last = polygons.at(-1), tangent = last[3].map((v, j) => v - last[2][j]);
  const length = Math.hypot(...tangent) || 1;
  const points = polygons.flat();
  return {
    d: path(1), path,
    endDir: tangent.map(v => v / length),
    point: t => { const [i, u] = locate(t); return pieces[i].point(u); },
    bounds: [Math.min(...points.map(p => p[0])), Math.min(...points.map(p => p[1])),
      Math.max(...points.map(p => p[0])), Math.max(...points.map(p => p[1]))],
    transform: map => cubicChain(polygons.map(p => p.map(map))),
  };
}

/** Option A: flowing bundles, bowing outward before gathering toward their endpoint cloud. Schematic, not data. */
export function candidateCurve(a, b, heading, seed) {
  const length = Math.hypot(...heading) || 1;
  const u = heading.map(v => v / length), n = [-u[1], u[0]];
  const delta = b.map((v, j) => v - a[j]);
  const forward = delta[0] * u[0] + delta[1] * u[1];
  const sideways = delta[0] * n[0] + delta[1] * n[1];
  const bend = (seed % 5 === 0 ? -1.8 : 1) * (0.13 + 0.1 * hash01(seed * 19 + 5)) * Math.hypot(...delta);
  const at = t => {
    const y = sideways * t * t * (3 - 2 * t) + bend * Math.sin(Math.PI * t) ** 2;
    return a.map((v, j) => v + u[j] * forward * t + n[j] * y);
  };
  const slope = t => {
    const dy = sideways * 6 * t * (1 - t) + bend * Math.PI * Math.sin(2 * Math.PI * t);
    return u.map((v, j) => v * forward + n[j] * dy);
  };
  const count = 6;
  return cubicChain(Array.from({ length: count }, (_, i) => {
    const p = i === 0 ? a : at(i / count), q = i === count - 1 ? b : at((i + 1) / count);
    const dp = slope(i / count), dq = slope((i + 1) / count);
    return [p, p.map((v, j) => v + dp[j] / (3 * count)), q.map((v, j) => v - dq[j] / (3 * count)), q];
  }));
}

/** Where a vetoed candidate's mark goes: `gap` px past its end `b`, along the line's last direction. */
export function markPoint(a, b, heading, gap) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const c1 = [a[0] + heading[0] * 0.42 * L, a[1] + heading[1] * 0.42 * L];
  const c2 = [c1[0] + (b[0] - c1[0]) * 0.42, c1[1] + (b[1] - c1[1]) * 0.42];
  const d = Math.hypot(b[0] - c2[0], b[1] - c2[1]) || 1;
  return [b[0] + ((b[0] - c2[0]) / d) * gap, b[1] + ((b[1] - c2[1]) / d) * gap];
}

// The landing's candidates drawn like a VLA's samples. They leave the gripper
// together and split into modes, each heading for something in the scene: the kept ones where the robot really goes,
// the vetoed ones for the wrong things the step lists. Each stroke bends its own way, convex or concave, by its own
// amount, with a slight waver.
const KEPT_OFF = [7, -9, 13]; // degrees off the executed direction for the other kept lines, uneven
const NO_MODES = [[60, 4], [-60, 4], [115, 2], [-115, 2]]; // wrong reaches when a step lists none: [degrees, count]

/** A stroke from `a` to `b` as 41 points: it leaves along a blend of `head` (where the gripper is already moving) and
 *  its own direction, and arrives turned one way or the other by its own amount, with a slight waver. */
function strokeTo(a, b, head, seed) {
  const h = (k) => hash01(seed * 31 + k);
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const own = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const w = 0.35 + 0.25 * h(1);
  let sx = w * Math.cos(head) + (1 - w) * Math.cos(own);
  let sy = w * Math.sin(head) + (1 - w) * Math.sin(own);
  if (Math.hypot(sx, sy) < 0.2) [sx, sy] = [-Math.sin(own), Math.cos(own)]; // heading almost back: start sideways
  const s0 = Math.atan2(sy, sx);
  const e0 = own + (h(2) < 0.5 ? -1 : 1) * (0.12 + 0.45 * h(3));
  const k1 = (0.28 + 0.17 * h(4)) * L;
  const k2 = (0.22 + 0.18 * h(5)) * L;
  const c1 = [a[0] + Math.cos(s0) * k1, a[1] + Math.sin(s0) * k1];
  const c2 = [b[0] - Math.cos(e0) * k2, b[1] - Math.sin(e0) * k2];
  const waver = 0.012 * L * (0.5 + h(6));
  const f = 1.5 + h(7);
  const phase = 2 * Math.PI * h(8);
  const pts = [];
  for (let j = 0; j <= 40; j++) {
    const t = j / 40;
    const u = 1 - t;
    const x = u * u * u * a[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t * t * t * b[0];
    const y = u * u * u * a[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t * t * t * b[1];
    const wv = waver * Math.sin(Math.PI * t) * Math.sin(2 * Math.PI * f * t + phase);
    pts.push([x - Math.sin(own) * wv, y + Math.cos(own) * wv]);
  }
  pts[40] = [b[0], b[1]];
  return pts;
}

/**
 * One decision step's candidates as strokes from `origin`, in frame px, one per candidate (null for one not drawn):
 * the executed one ends on `target` (at least `minLen` away), the other kept ones beside it, and the vetoed ones reach
 * for the wrong things in `modes` ([{what, at: [x, y], n}]), n of them each, round robin when only `lines` are drawn.
 * A wrong reach heads within 14 degrees of its thing and stops short of it; its tip stays at least 14% of the length
 * from every other tip, so its veto mark has room. rank[i] is candidate i's place by score (0 = best). Deterministic.
 */
export function vlaFan(origin, target, rank, chosen, modes = [], { minLen = 190, keep = 4, lines = 16 } = {}) {
  const [ox, oy] = origin;
  const len = Math.max(Math.hypot(target[0] - ox, target[1] - oy), minLen);
  const head = Math.atan2(target[1] - oy, target[0] - ox);
  const toward = (ang, l) => [ox + Math.cos(ang) * l, oy + Math.sin(ang) * l];
  const deg = Math.PI / 180;
  const order = rank.map((r, i) => [r, i]).filter(([, i]) => i !== chosen).sort((p, q) => p[0] - q[0]).map(([, i]) => i);
  const ends = rank.map(() => null);
  ends[chosen] = toward(head, len);
  order.slice(0, keep - 1).forEach((i, j) => {
    ends[i] = toward(head + KEPT_OFF[j % KEPT_OFF.length] * (0.8 + 0.4 * hash01(i + 40)) * deg, len * (0.9 + 0.16 * hash01(i + 60)));
  });
  const scene = modes && modes.length ? modes : NO_MODES.map(([d, n]) => ({ what: 'elsewhere', at: toward(head + d * deg, len), n }));
  const take = scene.map(() => 0);
  for (let left = Math.max(0, Math.min(rank.length, lines) - keep); left > 0 && take.some((t, m) => t < scene[m].n);) {
    scene.forEach((m, k) => { if (left > 0 && take[k] < m.n) { take[k] += 1; left -= 1; } });
  }
  const modeOf = take.flatMap((t, k) => Array(t).fill(k));
  const shown = order.slice(keep - 1).sort((p, q) => hash01(p * 7 + 3) - hash01(q * 7 + 3)).slice(0, modeOf.length);
  // a wrong reach: toward its thing, a few degrees either side, stopping short (and short of an overlong reach)
  const place = (i, k, da, dl) => {
    const m = scene[k].at;
    const d = Math.hypot(m[0] - ox, m[1] - oy) || 1;
    const off = Math.max(-14, Math.min(14, (hash01(i * 3 + 1) - 0.5) * 16 + da));
    return toward(Math.atan2(m[1] - oy, m[0] - ox) + off * deg, Math.min(d * (0.82 + 0.18 * hash01(i * 3 + 2)) * dl, d, len * 2.2));
  };
  const tune = shown.map(() => [0, 1]);
  shown.forEach((i, j) => { ends[i] = place(i, modeOf[j], 0, 1); });
  const drawn = rank.map((_, i) => i).filter((i) => ends[i]);
  const clearance = (i, e) => Math.min(...drawn.filter((j) => j !== i).map((j) => Math.hypot(e[0] - ends[j][0], e[1] - ends[j][1])));
  const tries = [[0, 0.88], [6, 1], [-6, 1], [6, 0.88], [-6, 0.88], [0, 0.76], [10, 0.94], [-10, 0.94]];
  for (let pass = 0, moved = true; moved && pass < 30; pass++) {
    moved = false;
    shown.forEach((i, j) => {
      let best = { d: clearance(i, ends[i]), e: null, t: null };
      if (best.d >= 0.14 * len) return;
      for (const [da, dl] of tries) {
        const t = [tune[j][0] + da, tune[j][1] * dl];
        if (t[1] < 0.5) continue;
        const e = place(i, modeOf[j], ...t);
        const d = clearance(i, e);
        if (d > best.d + 1e-9) best = { d, e, t };
      }
      if (best.e) {
        ends[i] = best.e;
        tune[j] = best.t;
        moved = true;
      }
    });
  }
  return ends.map((e, i) => (e ? strokeTo(origin, e, head, i) : null));
}

/**
 * Lines from vlaFan on screen: mapped with the cover transform `tf`; all lengthened together if the executed one
 * would be shorter than `minScreen`; then each line that leaves the visible box less `inset` ([left, top, right,
 * bottom]) or crosses a text box in `avoid` ([x, y, w, h], screen px) is shortened as a whole, scaled about the
 * gripper, so it keeps its shape. Lines listed in `spaced` (the vetoed ones) then shorten further where their marks,
 * `markGap` px past their tips, come within `gap` px of each other.
 */
export function screenFlow(lines, origin, chosen, tf, [boxW, boxH], { minScreen = 44, inset = [0, 0, 0, 0], avoid = [], spaced = [], gap = 0, markGap = 0 } = {}) {
  const map = ([x, y]) => [tf.dx + x * tf.scale, tf.dy + y * tf.scale];
  const [ox, oy] = map(origin);
  const [l, t, r, b] = inset;
  const onText = ([x, y]) => avoid.some(([ax, ay, aw, ah]) => x >= ax && x <= ax + aw && y >= ay && y <= ay + ah);
  const avoiding = !onText([ox, oy]);
  const fits = ([x, y]) => x >= l && x <= boxW - r && y >= t && y <= boxH - b && !(avoiding && onText([x, y]));
  const mapped = lines.map((pts) => pts && pts.map(map));
  const c = mapped[chosen].at(-1);
  const reach = Math.hypot(c[0] - ox, c[1] - oy);
  const grow = reach > 0 && reach < minScreen ? minScreen / reach : 1;
  const scale = mapped.map(() => grow);
  const at = (i) => mapped[i].map(([x, y]) => [ox + (x - ox) * scale[i], oy + (y - oy) * scale[i]]);
  const out = mapped.map((pts, i) => {
    if (!pts) return null;
    let line = at(i);
    for (let n = 0; n < 60 && !line.every(fits); n++) {
      scale[i] *= 0.94;
      line = at(i);
    }
    return line;
  });
  const fitted = [...scale]; // spacing never shortens a line below 55% of its fitted size
  // marks too close: the crowded line tries shorter (and, if it was shortened before, longer) versions of itself and
  // keeps the one whose mark sits farthest from the others, never below 50% of its fitted size or past it
  const mark = (pts) => { const e = pts.at(-1), d = endDirection(pts); return [e[0] + d[0] * markGap, e[1] + d[1] * markGap]; };
  const room = (i, pts) => Math.min(Infinity, ...spaced.filter((j) => j !== i && out[j]).map((j) => {
    const [a, b] = [mark(pts), mark(out[j])];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  }));
  for (let pass = 0, moved = true; moved && pass < 60; pass++) {
    moved = false;
    for (const i of spaced) {
      if (!out[i]) continue;
      let best = { d: room(i, out[i]), k: scale[i], pts: null };
      if (best.d >= gap) continue;
      for (const f of [0.92, 0.84, 0.74, 1.08]) {
        const k = scale[i] * f;
        if (k < 0.5 * fitted[i] || k > fitted[i] + 1e-9) continue;
        const prev = scale[i];
        scale[i] = k;
        const pts = at(i);
        scale[i] = prev;
        const d = room(i, pts);
        if (d > best.d + 1e-9) best = { d, k, pts };
      }
      if (best.pts) {
        scale[i] = best.k;
        out[i] = best.pts;
        moved = true;
      }
    }
  }
  return out;
}

/** An SVG path through `pts`, point to point (40 short steps read as one smooth stroke). */
export function flowPath(pts) {
  return pts.map(([x, y], i) => `${i ? 'L' : 'M'}${r1(x)} ${r1(y)}`).join('');
}

/** The unit direction a line of points ends in, for the mark past its tip. */
export function endDirection(pts) {
  const [a, b] = [pts[pts.length - 2], pts[pts.length - 1]];
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}
