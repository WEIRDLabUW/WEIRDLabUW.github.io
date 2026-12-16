// The credit-assignment-lag figure: recorded PointMaze episodes of one task replayed in order, one panel per
// verifier with a row of dots for the episodes that reached the goal, and a chart of cumulative repeated failures.
// initWhy returns one {el, ms, paint(t), show(data)} for playOnView: paint(0) is the empty scene, paint(Infinity)
// the finished one, and show(data) swaps in another task.
import { frameAt, storyMs, MAX_STEPS } from './lib/why_story.js?v=20261122b';
import { goalRow, reachedGoal } from './lib/goal_row.js?v=20261122c';

/** Tasks under static/data/credit_lag/, numbered from 0. */
export const WHY_EXAMPLES = 19;

const NS = 'http://www.w3.org/2000/svg';
function svgEl(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}
const r1 = (v) => Math.round(v * 10) / 10;

function starPath([cx, cy], R = 11, r = 4.6) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rad = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}

const VIEW_W = 320; // every task's view is drawn this wide, so marks keep their size
const CROSS = 'M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5';

/**
 * One verifier's maze panel: finished episodes as faint traces, the running one drawn as far as it has got, and a
 * veto sign where it stopped if it ran out of steps short of the goal.
 */
function scene(svg, data, episodes) {
  const [x0, y0, w, h] = data.view;
  const PX = VIEW_W / w;
  const at = ([x, y]) => [r1((x - x0) * PX), r1((y0 + h - y) * PX)];
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${at(p).join(' ')}`).join('');
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${r1(w * PX)} ${r1(h * PX)}`);
  for (const [cx, cy] of data.free) {
    const [px, py] = at([cx, cy + data.cell]);
    svgEl('rect', { class: 'maze', x: px, y: py, width: data.cell * PX, height: data.cell * PX }, svg);
  }
  const traces = svgEl('g', { class: 'traces' }, svg);
  const live = svgEl('path', { class: 'live' }, svg);
  const marks = svgEl('g', { class: 'marks' }, svg);
  const out = svgEl('g', { class: 'out', visibility: 'hidden' }, svg);
  svgEl('circle', { r: 6.5 }, out);
  svgEl('path', { d: 'M-4.6 4.6L4.6 -4.6' }, out);
  const [sx, sy] = at(data.start);
  svgEl('circle', { class: 'start', cx: sx, cy: sy, r: 6 }, svg);
  svgEl('path', { class: 'goal', d: starPath(at(data.goal)) }, svg);
  const cross = (m, parent) => svgEl('path', { class: 'hit', d: CROSS, transform: `translate(${at(m).join(' ')})` }, parent);
  let drawn = 0;
  let liveKey = '';
  return function paint(f) {
    if (f.done < drawn) { traces.replaceChildren(); drawn = 0; }
    for (; drawn < f.done; drawn++) {
      const ep = episodes[drawn];
      svgEl('path', { class: 'trace', d: line(ep.path) }, traces);
      for (const m of ep.mistakes) cross(m, traces);
    }
    const ep = episodes[f.live];
    if (!ep) {
      live.setAttribute('d', '');
      marks.replaceChildren();
      out.setAttribute('visibility', 'hidden');
      liveKey = '';
      return;
    }
    const steps = ep.path.length - 1;
    const reach = Math.min(steps, f.steps);
    const whole = Math.floor(reach);
    const pts = ep.path.slice(0, whole + 1);
    if (whole < steps) {
      const [a, b] = [ep.path[whole], ep.path[whole + 1]];
      const u = reach - whole;
      pts.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
    live.setAttribute('d', line(pts));
    const ranOut = reach >= steps && !reachedGoal(ep, data.goal);
    if (ranOut) out.setAttribute('transform', `translate(${at(ep.path[steps]).join(' ')})`);
    out.setAttribute('visibility', ranOut ? 'visible' : 'hidden');
    const shown = ep.mistakes.filter((m) => m[2] * steps <= reach);
    const key = `${f.live}:${shown.length}`;
    if (key !== liveKey) {
      marks.replaceChildren();
      for (const m of shown) cross(m, marks);
      liveKey = key;
    }
  };
}

/** Mistakes shown by frame f: every one in the finished episodes, and the running episode's so far. */
function mistakesAt(episodes, f) {
  let n = 0;
  for (let k = 0; k < f.done; k++) n += episodes[k].mistakes.length;
  const ep = episodes[f.live];
  if (ep) n += ep.mistakes.filter((m) => m[2] * (ep.path.length - 1) <= f.steps).length;
  return n;
}

/** Cumulative repeated failures against episodes: one line per verifier, drawn up to the running episode. */
function chart(svg, methods, count) {
  const W = 300, H = 232, m = { t: 12, r: 14, b: 40, l: 38 };
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const top = Math.max(...Object.values(methods).map((eps) => eps.at(-1).repeated));
  const yMax = Math.ceil(top / 20) * 20;
  const X = (k) => m.l + (k / count) * (W - m.l - m.r);
  const Y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
  for (let v = 0; v <= yMax; v += 20) {
    svgEl('line', { class: v ? 'grid' : 'baseline', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, svg);
    svgEl('text', { class: 'tick', x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, svg).textContent = String(v);
  }
  for (let k = 0; k <= count; k += 10) {
    svgEl('text', { class: 'tick', x: X(k), y: H - m.b + 17, 'text-anchor': 'middle' }, svg).textContent = String(k);
  }
  svgEl('text', { class: 'axis-label', x: (m.l + W - m.r) / 2, y: H - 5, 'text-anchor': 'middle' }, svg).textContent = 'episodes';
  const series = Object.entries(methods).map(([key, eps]) => {
    const g = svgEl('g', { class: 'series', 'data-side': key }, svg);
    return { eps, line: svgEl('path', { class: 'line' }, g), head: svgEl('circle', { class: 'pt', r: 3.6 }, g) };
  });
  return function paint(f) {
    for (const s of series) {
      // the count after `at` episodes: finished episodes in full, the running one by the share of it played
      const before = f.done ? s.eps[f.done - 1].repeated : 0;
      const now = f.live < 0 ? before : before + (s.eps[f.live].repeated - before) * (f.at - f.done);
      let d = `M${r1(X(0))} ${r1(Y(0))}`;
      for (let k = 0; k < f.done; k++) d += `L${r1(X(k + 1))} ${r1(Y(s.eps[k].repeated))}`;
      d += `L${r1(X(f.at))} ${r1(Y(now))}`;
      s.line.setAttribute('d', d);
      s.head.setAttribute('cx', r1(X(f.at)));
      s.head.setAttribute('cy', r1(Y(now)));
    }
  };
}

const NAMES = { qtd: 'a TD critic', veto: 'VETO' };

/** The panel's row of goal dots, right under its maze; made here when the markup has none. */
function rowOf(panel, scene) {
  let row = panel.querySelector('svg.why-row');
  if (!row) {
    row = document.createElementNS(NS, 'svg');
    row.setAttribute('class', 'why-row');
    row.setAttribute('aria-hidden', 'true');
    scene.after(row);
  }
  return row;
}

/** The figure's painter: every `.why-panel[data-side]` under `fig` replays data.methods[side]; `.why-chart` counts. */
export function initWhy(fig) {
  const panelEls = [...fig.querySelectorAll('.why-panel[data-side]')];
  const chartEl = fig.querySelector('svg.why-chart');
  let count = 0, maxSteps = MAX_STEPS, panels = [], paintChart = () => {};
  function show(data) {
    count = Math.min(...Object.values(data.methods).map((eps) => eps.length));
    maxSteps = data.ep ?? MAX_STEPS;
    const done = { done: count, live: -1, steps: 0, at: count };
    panels = panelEls.map((panel) => {
      const side = panel.dataset.side;
      const episodes = data.methods[side].slice(0, count);
      const svg = panel.querySelector('svg.why-scene');
      const reached = episodes.filter((ep) => reachedGoal(ep, data.goal)).length;
      svg.setAttribute('aria-label', `Recorded PointMaze episodes ranked by ${NAMES[side]}, replayed in order on one task: `
        + `${mistakesAt(episodes, done)} mistakes over ${count} episodes, ${episodes[count - 1].repeated} of them repeated failures; `
        + `${reached} of the ${count} episodes reached the goal.`);
      return {
        episodes,
        paint: scene(svg, data, episodes),
        row: goalRow(rowOf(panel, svg), episodes, data.goal),
        tally: panel.querySelector('.why-tally b'),
      };
    });
    chartEl.setAttribute('aria-label', `Cumulative repeated failures against episodes on this task. Over ${count} episodes the TD critic repeats `
      + `${data.methods.qtd[count - 1].repeated} failures and VETO repeats ${data.methods.veto[count - 1].repeated}.`);
    paintChart = chart(chartEl, data.methods, count);
  }
  function paint(t) {
    const f = frameAt(t, count, maxSteps);
    for (const p of panels) {
      p.paint(f);
      p.row(f);
      p.tally.textContent = String(mistakesAt(p.episodes, f));
    }
    paintChart(f);
  }
  return { el: fig.querySelector('.why-panels'), get ms() { return storyMs(count); }, paint, show };
}
