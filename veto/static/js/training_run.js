// Beside a training timelapse (static/video/compare/droid_veto.py, leap_training.py): the evaluation success rate of
// each method after every round, with VETO's training trials as a strip of dots along the bottom. Both follow the
// video: a trial's dot appears as its clip ends, and a round's evaluation points as its last trial does.
const NS = 'http://www.w3.org/2000/svg';
const M = { l: 44, r: 112, t: 12, b: 56 };
const METHODS = [
  { key: 'unguided', name: 'Unguided', cls: 'unguided' },
  { key: 'criticbon', name: 'Q-BoN', cls: 'criticbon' },
  { key: 'veto', name: 'VETO', cls: 'veto' },
];

function svgEl(name, attrs, parent, text) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

/** Each method's evaluation results, from a Fig. 9 panel of paper_figs.json. */
function evaluations(panel) {
  const out = {};
  if (panel.series.veto) out.veto = panel.series.veto.y;
  if (panel.series.unguided) out.unguided = panel.series.unguided.y;
  if (panel.criticBon) out.criticbon = panel.criticBon.y;
  return out;
}

export function initTrainingRun(fig, spec, panel, { still = false } = {}) {
  const video = fig.querySelector('video');
  const svg = fig.querySelector('svg.run-chart');
  const trials = spec.trials;
  const N = trials.length;
  const evals = evaluations(panel);
  // round k's evaluation sits where its last training trial does
  const ends = [0];
  for (const r of spec.totals) ends.push(ends.at(-1) + r.trials);
  // drawn at the size it is shown, so its text stays the same size whatever the space: as wide as its column and as
  // tall as the video beside it
  let VW = 0, VH = 0, STRIP = 0, now = null, lines = [], dots = [];
  const X = (i) => M.l + (i / N) * (VW - M.l - M.r);
  const Y = (v) => STRIP - 26 - v * (STRIP - 26 - M.t);
  const stage = fig.querySelector('.compare-stage');
  function draw() {
    const w = Math.round(svg.parentElement.clientWidth), h = Math.round(Math.max(300, Math.min(stage?.clientHeight || 400, w * 1.4)));
    if (!w || (w === VW && h === VH)) return;
    VW = w; VH = h; STRIP = VH - 34;
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${VW} ${VH}`);
    for (const v of [0, 0.25, 0.5, 0.75, 1]) {
      svgEl('line', { class: 'run-grid', x1: M.l, x2: VW - M.r, y1: Y(v), y2: Y(v) }, svg);
      svgEl('text', { class: 'run-tick', x: M.l - 7, y: Y(v) + 4, 'text-anchor': 'end' }, svg, `${v * 100}%`);
    }
    svgEl('text', { class: 'run-axis-name', x: 9, y: (Y(1) + Y(0)) / 2, transform: `rotate(-90 9 ${(Y(1) + Y(0)) / 2})`, 'text-anchor': 'middle' }, svg, 'Eval success');
    spec.totals.forEach((r, k) => {
      if (k) svgEl('line', { class: 'run-round', x1: X(ends[k]), x2: X(ends[k]), y1: M.t, y2: STRIP + 8 }, svg);
      svgEl('text', { class: 'run-tick', x: (X(ends[k]) + X(ends[k + 1])) / 2, y: VH - 4, 'text-anchor': 'middle' }, svg, `Round ${r.round}`);
    });
    svgEl('text', { class: 'run-strip-name', x: M.l - 7, y: STRIP + 4, 'text-anchor': 'end' }, svg, 'Train');
    now = svgEl('line', { class: 'run-now', y1: M.t, y2: STRIP + 8 }, svg);

    lines = METHODS.filter((m) => evals[m.key]).map((m) => {
      const g = svgEl('g', { class: `run-method ${m.cls}` }, svg);
      const pts = evals[m.key].map((v, k) => [X(ends[k]), Y(v), v]);
      return {
        ...m, pts,
        path: svgEl('path', { class: 'run-line' }, g),
        marks: pts.map(([x, y]) => svgEl('circle', { class: 'run-point', cx: x, cy: y, r: m.key === 'veto' ? 3.6 : 3 }, g)),
        label: svgEl('text', { class: 'run-label', 'dominant-baseline': 'middle' }, g),
      };
    });
    dots = trials.map((tr, i) => svgEl('circle', { class: tr.ok ? 'run-dot ok' : 'run-dot fail', cx: X(i + 0.5), cy: STRIP, r: tr.ok ? 3.2 : 2.2 }, svg));
    shown = -1;
    paint(video.currentTime || 0);
  }

  let shown = -1;
  function paint(t) {
    const done = trials.filter((tr) => tr.end <= t + 1e-3).length;
    const current = trials.filter((tr) => tr.start <= t + 1e-3).length;
    now.setAttribute('x1', X(current - 0.5));
    now.setAttribute('x2', X(current - 0.5));
    now.style.opacity = current > 0 && done < N ? 0.35 : 0;
    if (done === shown) return;
    shown = done;
    dots.forEach((c, i) => c.classList.toggle('is-on', i < done));
    const rounds = ends.filter((e, k) => k && e <= done).length;  // rounds whose evaluation has come in
    const placed = [];
    for (const m of lines) {
      const upto = m.pts.slice(0, rounds + 1);
      m.path.setAttribute('d', upto.map(([x, y], k) => `${k ? 'L' : 'M'}${x},${y}`).join(''));
      m.marks.forEach((c, k) => c.classList.toggle('is-on', k <= rounds));
      const [x, y, v] = upto.at(-1);
      placed.push({ m, x, y, text: `${m.name} ${Math.round(v * 100)}%` });
    }
    // labels beside each line's newest point, nudged apart so none overlap
    placed.sort((a, b) => a.y - b.y);
    for (let k = 1; k < placed.length; k++) placed[k].y = Math.max(placed[k].y, placed[k - 1].y + 15);
    for (const p of placed) {
      p.m.label.setAttribute('x', p.x + 8);
      p.m.label.setAttribute('y', p.y);
      p.m.label.textContent = p.text;
    }
    const wins = trials.slice(0, done).filter((tr) => tr.ok).length;
    svg.setAttribute('aria-label', `${spec.task}: after ${rounds} of ${spec.totals.length} rounds, evaluation success ${lines.map((m) => `${m.name} ${Math.round(m.pts[rounds][2] * 100)}%`).join(', ')}; VETO's training so far: ${wins} successes in ${done} trials.`);
  }

  draw();
  new ResizeObserver(draw).observe(svg.parentElement);
  if (stage) new ResizeObserver(draw).observe(stage);
  if (still) { paint(Infinity); return; }
  let raf = 0;
  const loop = () => { paint(video.currentTime); raf = video.paused ? 0 : requestAnimationFrame(loop); };
  video.addEventListener('play', () => { raf ||= requestAnimationFrame(loop); });
  for (const ev of ['seeked', 'timeupdate', 'pause']) video.addEventListener(ev, () => paint(video.currentTime));
  video.addEventListener('ended', () => paint(Infinity));
}
