// The training-target schematic: under each method's objective (in the page), how its prediction for one failed action
// and the target it is fitted to move over updates. Illustrative, not recorded data. initTargets returns one
// {el, ms, paint(t)} for playOnView: paint(0) is before any update, paint(Infinity) after the last.

const NS = 'http://www.w3.org/2000/svg';
function svgEl(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}
const r1 = (v) => Math.round(v * 10) / 10;

const UPDATES = 12;
const STEP_MS = 600;
/** The share of an update's time in which the marks move; the rest is a hold. */
const MOVE = 0.6;

// Positions run from 1 (the score before the failure was seen) to 0 (the recorded outcome).
// TD: the prediction is fitted to the score one step later, and so on down a chain of four scores whose last
// is fitted to the outcome. Each closes a fixed share of its gap per update.
function tdSeries() {
  const RATE = 0.5;
  let v = [1, 1, 1, 1];
  const pred = [1], target = [1];
  for (let u = 0; u < UPDATES; u++) {
    v = v.map((x, k) => x + RATE * ((k + 1 < v.length ? v[k + 1] : 0) - x));
    pred.push(v[0]);
    target.push(v[1]);
  }
  return { pred, target };
}
// VETO: the prediction is fitted to the outcome itself.
function vetoSeries() {
  const RATE = 0.7;
  const pred = [1], target = [0];
  for (let u = 0; u < UPDATES; u++) {
    pred.push(pred[u] * (1 - RATE));
    target.push(0);
  }
  return { pred, target };
}

/** A series' value u updates in, easing through each update's move. */
function valueAt(series, u) {
  const k = Math.min(UPDATES, Math.floor(u));
  if (k >= UPDATES) return series[UPDATES];
  const f = Math.min(1, (u - k) / MOVE);
  const e = f * f * (3 - 2 * f);
  return series[k] + (series[k + 1] - series[k]) * e;
}

// The TD target is the critic's own estimate (the Q(s_{t+1},a_{t+1}) the objective above marks "bootstrapped estimate"), so its diamond
// carries that label as it moves, and a brace under the track marks how far it still is from the recorded outcome: the
// credit-assignment lag, which closes only as those estimates are corrected. VETO's target sits on the recorded outcome
// from the first update, so it has neither.
const SERIES = { qtd: { ...tdSeries(), label: 'bootstrapped estimate', lag: 'credit-assignment lag' }, veto: vetoSeries() };

/** A brace under a span, x1..x2: its ends at y turn up toward the span, its point is d below y at the middle. */
function bracePath(x1, x2, y, d) {
  const m = (x1 + x2) / 2, r = Math.min(10, (x2 - x1) / 4), h = d / 2;
  return `M${r1(x1)} ${y}Q${r1(x1)} ${y + h} ${r1(x1 + r)} ${y + h}H${r1(m - r)}Q${r1(m)} ${y + h} ${r1(m)} ${y + d}`
    + `Q${r1(m)} ${y + h} ${r1(m + r)} ${y + h}H${r1(x2 - r)}Q${r1(x2)} ${y + h} ${r1(x2)} ${y}`;
}

/**
 * One method's track in its own svg, W wide: from the first prediction (left) to the recorded outcome (right), with the
 * prediction, the target it is fitted to (named above it when the series has a label), the gap still to close, and,
 * when the series has a lag, a brace from the target to the recorded outcome named under it. Returns paint(u).
 */
function track(svg, series, W) {
  const ty = 30, H = series.lag ? 86 : 66, xL = 10, xR = W - 12, HALF_LABEL = 50, HALF_LAG = 70;
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const X = (p) => r1(xR - p * (xR - xL));
  svgEl('path', { class: 'track', d: `M${xL} ${ty}H${xR}` }, svg);
  const gap = svgEl('path', { class: 'gap' }, svg);
  svgEl('path', { class: 'truth', d: `M${X(0)} ${ty - 11}V${ty + 11}` }, svg);
  svgEl('text', { class: 'tick', x: W, y: ty + 30, 'text-anchor': 'end', 'font-size': 13 }, svg).textContent = 'recorded outcome';
  const target = svgEl('path', { class: 'mark-target', d: 'M0 -8L8 0L0 8L-8 0Z' }, svg);
  const pred = svgEl('circle', { class: 'mark-pred', r: 6.5, cy: ty }, svg);
  const label = series.label ? svgEl('text', { class: 'tick', y: ty - 14, 'text-anchor': 'middle', 'font-size': 13 }, svg) : null;
  if (label) label.textContent = series.label;
  const brace = series.lag ? svgEl('path', { class: 'brace' }, svg) : null;
  const lag = series.lag ? svgEl('text', { class: 'lag', y: ty + 50, 'text-anchor': 'middle', 'font-size': 13 }, svg) : null;
  if (lag) lag.textContent = series.lag;
  return function paint(u) {
    const at = valueAt(series.pred, u), tx = X(valueAt(series.target, u));
    target.setAttribute('transform', `translate(${tx} ${ty})`);
    if (label) {
      const half = Math.max(HALF_LABEL, (label.getComputedTextLength?.() || 0) / 2 + 2);
      label.setAttribute('x', r1(Math.min(W - half, Math.max(half, tx))));
    }
    pred.setAttribute('cx', X(at));
    gap.setAttribute('d', `M${X(at)} ${ty}H${X(0)}`);
    if (brace) {
      // the brace runs from just right of the diamond to the outcome tick; once it is too short to read, it and its
      // name fade out
      const x1 = tx + 4, x2 = X(0) - 3, w = x2 - x1;
      brace.setAttribute('d', w > 16 ? bracePath(x1, x2, ty + 10, 7) : '');
      lag.setAttribute('x', r1(Math.min(W - HALF_LAG, Math.max(HALF_LAG, (x1 + x2) / 2))));
      lag.setAttribute('opacity', String(r1(Math.min(1, Math.max(0, (w - 24) / 60)))));
    }
  };
}

/** The figure's painter. `fig` holds one `.targets-row[data-side]` per method, each with an `svg.targets-svg`, and a
 *  `.targets-count b` for the update count. */
export function initTargets(fig) {
  const svgs = [...fig.querySelectorAll('.targets-row svg.targets-svg')];
  const count = fig.querySelector('.targets-count b');
  let last = 0, width = 0, rows = [];
  function paint(t) {
    last = t;
    const u = Math.min(UPDATES, Math.max(0, t) / STEP_MS);
    count.textContent = String(Math.floor(u));
    for (const r of rows) r(u);
  }
  function build() {
    const W = Math.round(svgs[0].getBoundingClientRect().width);
    if (!W || W === width) return;
    width = W;
    rows = svgs.map((svg) => track(svg, SERIES[svg.closest('.targets-row').dataset.side], W));
    paint(last);
  }
  build();
  new ResizeObserver(build).observe(fig);
  return { el: fig, ms: UPDATES * STEP_MS, paint };
}
