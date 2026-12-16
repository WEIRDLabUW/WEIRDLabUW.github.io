// The PointMaze trainer: pick a start and a goal on the maze, then both verifiers train in the browser (one worker
// each) and their episodes are drawn as they arrive, with each verifier's mistakes and a running count of repeated
// failures, in the look of the site's credit-assignment-lag figure.
import { FREE_CELLS, cellCorner, UNIT, RADIUS, EP } from './world.js?v=20261122c';
import { EPISODES } from './train.js?v=20261122c';
import { goalRow, reachedGoal } from '../lib/goal_row.js?v=20261122c';

const NS = 'http://www.w3.org/2000/svg';
function svgEl(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}
const r1 = (v) => Math.round(v * 10) / 10;
const CROSS = 'M-4.5 -4.5L4.5 4.5M4.5 -4.5L-4.5 4.5';
function starPath([cx, cy], R = 11, r = 4.6) {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rad = i % 2 ? r : R;
    d += `${i ? 'L' : 'M'}${(cx + rad * Math.cos(a)).toFixed(1)} ${(cy + rad * Math.sin(a)).toFixed(1)}`;
  }
  return `${d}Z`;
}

// Replay pace: the first episodes slowly enough to follow, the rest quickly; never ahead of the training.
const SLOW = 8, SLOW_MS = 1150, FAST_MS = 170, DRAW = 0.82;
const startOf = (k) => (k <= SLOW ? k * SLOW_MS : SLOW * SLOW_MS + (k - SLOW) * FAST_MS);
function frameAt(t, count) {
  t = Math.max(0, t);
  if (t >= startOf(count)) return { done: count, live: -1, steps: 0, at: count };
  const k = t < SLOW * SLOW_MS ? Math.floor(t / SLOW_MS) : SLOW + Math.floor((t - SLOW * SLOW_MS) / FAST_MS);
  const u = (t - startOf(k)) / (startOf(k + 1) - startOf(k));
  return { done: k, live: k, steps: Math.min(1, u / DRAW) * EP, at: k + u };
}

/** The default task: the site figure's first start, with a goal 8 units away. */
const DEFAULT = { start: [27.45, 15.76], goal: [19.5, 14.5] };
const NAMES = { qtd: 'the TD critic', veto: 'VETO' };
const HINTS = {
  '': 'Drag the start or the goal, or click the maze to move the goal. Shaded spots are goals that are not too close to the start and can be reached in one episode.',
  wall: 'Keep the start and the goal off the walls.',
  near: 'Move the goal farther from the start.',
  hard: 'That goal is too far to reach in one episode. Try a shaded spot.',
  busy: 'Checking…',
};

/** The view for a task's panels: centred on start and goal, wide enough for detours around them. */
function taskView([sx, sy], [gx, gy]) {
  const ASPECT = 12.4 / 16;
  const w = Math.max(16, Math.abs(gx - sx) + 10, (Math.abs(gy - sy) + 10) / ASPECT), h = w * ASPECT;
  return [(sx + gx) / 2 - w / 2, (sy + gy) / 2 - h / 2, w, h];
}

/** Floor, start and goal in `svg` for the world rectangle `view` ([x0, y0, w, h]) drawn `width` px wide. */
function drawFloor(svg, view, width) {
  const [x0, y0, w, h] = view, PX = width / w;
  const at = ([x, y]) => [r1((x - x0) * PX), r1((y0 + h - y) * PX)];
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${r1(w * PX)} ${r1(h * PX)}`);
  for (const [i, j] of FREE_CELLS) {
    const [cx, cy] = cellCorner(i, j);
    if (cx + UNIT < x0 || cx > x0 + w || cy + UNIT < y0 || cy > y0 + h) continue;
    const [px, py] = at([cx, cy + UNIT]);
    svgEl('rect', { class: 'maze', x: px - 0.3, y: py - 0.3, width: UNIT * PX + 0.6, height: UNIT * PX + 0.6 }, svg);
  }
  return { at, PX };
}

/**
 * One verifier's panel: finished episodes as faint traces, the running one drawn as far as it has got, and a veto
 * sign where it stopped if it ran out of steps short of the goal.
 */
function scene(svg, task, episodes) {
  const view = taskView(task.start, task.goal);
  const { at } = drawFloor(svg, view, 320);
  const line = (pts) => pts.map((p, i) => `${i ? 'L' : 'M'}${at(p).join(' ')}`).join('');
  const traces = svgEl('g', { class: 'traces' }, svg);
  const live = svgEl('path', { class: 'live' }, svg);
  const marks = svgEl('g', { class: 'marks' }, svg);
  const out = svgEl('g', { class: 'out', visibility: 'hidden' }, svg);
  svgEl('circle', { r: 6.5 }, out);
  svgEl('path', { d: 'M-4.6 4.6L4.6 -4.6' }, out);
  const [sx, sy] = at(task.start);
  svgEl('circle', { class: 'start', cx: sx, cy: sy, r: 6 }, svg);
  svgEl('path', { class: 'goal', d: starPath(at(task.goal)) }, svg);
  const cross = (m, parent) => svgEl('path', { class: 'hit', d: CROSS, transform: `translate(${at(m).join(' ')})` }, parent);
  let drawn = 0, liveKey = '';
  return function paint(f) {
    if (f.done < drawn) { traces.replaceChildren(); drawn = 0; }
    for (; drawn < f.done; drawn++) {
      const ep = episodes[drawn];
      svgEl('path', { class: 'trace', d: line(ep.path) }, traces);
      for (const m of ep.mistakes) cross(m, traces);
    }
    const ep = episodes[f.live];
    if (!ep) { live.setAttribute('d', ''); marks.replaceChildren(); liveKey = ''; out.setAttribute('visibility', 'hidden'); return; }
    const steps = ep.path.length - 1, reach = Math.min(steps, f.steps), whole = Math.floor(reach);
    const pts = ep.path.slice(0, whole + 1);
    if (whole < steps) {
      const [a, b] = [ep.path[whole], ep.path[whole + 1]], u = reach - whole;
      pts.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
    }
    live.setAttribute('d', line(pts));
    const ranOut = reach >= steps && !reachedGoal(ep, task.goal);
    if (ranOut) out.setAttribute('transform', `translate(${at(ep.path[steps]).join(' ')})`);
    out.setAttribute('visibility', ranOut ? 'visible' : 'hidden');
    const shown = ep.mistakes.filter((m) => m[2] * steps <= reach);
    const key = `${f.live}:${shown.length}`;
    if (key !== liveKey) { marks.replaceChildren(); for (const m of shown) cross(m, marks); liveKey = key; }
  };
}

function mistakesAt(episodes, f) {
  let n = 0;
  for (let k = 0; k < f.done; k++) n += episodes[k].mistakes.length;
  const ep = episodes[f.live];
  if (ep) n += ep.mistakes.filter((m) => m[2] * (ep.path.length - 1) <= f.steps).length;
  return n;
}

/** Cumulative repeated failures against episodes, one line per verifier; the scale grows with the counts. */
function chart(svg, methods) {
  const W = 300, H = 232, m = { t: 12, r: 14, b: 40, l: 38 };
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  const X = (k) => m.l + (k / EPISODES) * (W - m.l - m.r);
  let yMax = 0, axes = null;
  const series = Object.keys(methods).map((key) => {
    const g = svgEl('g', { class: 'series', 'data-side': key }, svg);
    return { key, line: svgEl('path', { class: 'line' }, g), head: svgEl('circle', { class: 'pt', r: 3.6 }, g) };
  });
  const Y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
  function scale(top) {
    const want = Math.max(20, Math.ceil(top / 20) * 20);
    if (want === yMax) return;
    yMax = want;
    axes?.remove();
    axes = svgEl('g', { class: 'axes' }, svg);
    svg.prepend(axes);
    const step = yMax > 100 ? 40 : 20;
    for (let v = 0; v <= yMax; v += step) {
      svgEl('line', { class: v ? 'grid' : 'baseline', x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v) }, axes);
      svgEl('text', { class: 'tick', x: m.l - 8, y: Y(v) + 4, 'text-anchor': 'end' }, axes).textContent = String(v);
    }
    for (let k = 0; k <= EPISODES; k += 10) {
      svgEl('text', { class: 'tick', x: X(k), y: H - m.b + 17, 'text-anchor': 'middle' }, axes).textContent = String(k);
    }
    svgEl('text', { class: 'axis-label', x: (m.l + W - m.r) / 2, y: H - 5, 'text-anchor': 'middle' }, axes).textContent = 'episodes';
  }
  scale(0);
  return function paint(f) {
    const now = {};
    for (const s of series) {
      const eps = methods[s.key];
      const before = f.done ? eps[f.done - 1].repeated : 0;
      now[s.key] = f.live < 0 || !eps[f.live] ? before : before + (eps[f.live].repeated - before) * (f.at - f.done);
    }
    scale(Math.max(...Object.values(now)));
    for (const s of series) {
      const eps = methods[s.key];
      let d = `M${r1(X(0))} ${r1(Y(0))}`;
      for (let k = 0; k < f.done; k++) d += `L${r1(X(k + 1))} ${r1(Y(eps[k].repeated))}`;
      d += `L${r1(X(f.at))} ${r1(Y(now[s.key]))}`;
      s.line.setAttribute('d', d);
      s.head.setAttribute('cx', r1(X(f.at)));
      s.head.setAttribute('cy', r1(Y(now[s.key])));
    }
  };
}

/**
 * The trainer inside `fig` (markup in lab.html): `.lab-pick` holds the map, `.why-panels` the three live panels,
 * `.lab-train`, `.lab-stop`, `.lab-new` and `.lab-replay` the controls, `.lab-hint` and `.lab-status` the text.
 */
export function initLab(fig, { workerUrl }) {
  const map = fig.querySelector('svg.lab-map'), pick = fig.querySelector('.lab-pick'), panelsBox = fig.querySelector('.why-panels');
  const hint = fig.querySelector('.lab-hint'), status = fig.querySelector('.lab-status');
  const progress = fig.querySelector('.lab-progress'), bar = progress.querySelector('.lab-bar'), key = fig.querySelector('.why-key');
  const [trainedBar, nextBar, shownBar] = ['trained', 'next', 'shown'].map((k) => bar.querySelector(`.lab-${k}`));
  const btn = (c) => fig.querySelector(`button.${c}`);
  const train = btn('lab-train'), stop = btn('lab-stop'), again = btn('lab-new'), replay = btn('lab-replay');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const helper = new Worker(workerUrl, { type: 'module' });
  const task = { start: [...DEFAULT.start], goal: [...DEFAULT.goal] };
  let ok = false, checkId = 0, shadeId = 0, shading = false, shadeAgain = false;

  // the map: the maze inside its outer wall, the shaded goals, the two markers
  const corners = FREE_CELLS.map(([i, j]) => cellCorner(i, j));
  const bx0 = Math.min(...corners.map((c) => c[0])), by0 = Math.min(...corners.map((c) => c[1]));
  const bx1 = Math.max(...corners.map((c) => c[0])) + UNIT, by1 = Math.max(...corners.map((c) => c[1])) + UNIT;
  const { at, PX } = drawFloor(map, [bx0, by0, bx1 - bx0, by1 - by0], 640);
  const shade = svgEl('g', { class: 'lab-ok' }, map);
  const link = svgEl('line', { class: 'lab-link' }, map);
  const startEl = svgEl('circle', { class: 'start', r: RADIUS * PX, tabindex: 0, role: 'button', 'aria-label': 'Start (arrow keys move it)' }, map);
  const goalEl = svgEl('path', { class: 'goal', tabindex: 0, role: 'button', 'aria-label': 'Goal (arrow keys move it)' }, map);
  function place() {
    const [sx, sy] = at(task.start), [gx, gy] = at(task.goal);
    startEl.setAttribute('cx', sx); startEl.setAttribute('cy', sy);
    goalEl.setAttribute('d', starPath([gx, gy], 13, 5.4));
    for (const [k, v] of Object.entries({ x1: sx, y1: sy, x2: gx, y2: gy })) link.setAttribute(k, v);
    goalEl.classList.toggle('off', !ok);
  }
  const toWorld = (ev) => {
    const p = new DOMPoint(ev.clientX, ev.clientY).matrixTransform(map.getScreenCTM().inverse());
    return [Math.min(bx1, Math.max(bx0, bx0 + p.x / PX)), Math.min(by1, Math.max(by0, by1 - p.y / PX))];
  };

  helper.onmessage = ({ data: m }) => {
    if (m.type === 'shade') {
      shading = false;
      if (m.id === shadeId) {
        shade.replaceChildren();
        for (const p of m.points) { const [x, y] = at(p); svgEl('circle', { cx: x, cy: y, r: 0.24 * PX }, shade); }
      }
      if (shadeAgain) { shadeAgain = false; askShade(); }
    } else if (m.type === 'check' && m.id === checkId) {
      ok = m.result.ok;
      train.disabled = !ok;
      hint.textContent = HINTS[m.result.reason];
      place();
    }
  };
  function askShade() {
    if (shading) { shadeAgain = true; return; }
    shading = true;
    helper.postMessage({ type: 'shade', id: ++shadeId, start: task.start });
  }
  function askCheck() {
    train.disabled = true;
    hint.textContent = HINTS.busy;
    helper.postMessage({ type: 'check', id: ++checkId, start: task.start, goal: task.goal });
  }

  let dragging = null;
  map.addEventListener('pointerdown', (ev) => {
    const p = toWorld(ev), near = (q) => Math.hypot(p[0] - q[0], p[1] - q[1]) < 1.4;
    dragging = near(task.start) ? 'start' : 'goal';
    if (dragging === 'goal' && !near(task.goal)) task.goal = p;
    map.setPointerCapture(ev.pointerId);
    ok = false;
    place();
    ev.preventDefault();
  });
  map.addEventListener('pointermove', (ev) => {
    if (!dragging) return;
    task[dragging] = toWorld(ev);
    place();
    if (dragging === 'start') askShade();
  });
  const drop = () => { if (!dragging) return; dragging = null; askCheck(); };
  map.addEventListener('pointerup', drop);
  map.addEventListener('pointercancel', drop);
  for (const [el, key] of [[startEl, 'start'], [goalEl, 'goal']]) {
    el.addEventListener('keydown', (ev) => {
      const d = { ArrowLeft: [-0.25, 0], ArrowRight: [0.25, 0], ArrowUp: [0, 0.25], ArrowDown: [0, -0.25] }[ev.key];
      if (!d) return;
      ev.preventDefault();
      task[key] = [task[key][0] + d[0], task[key][1] + d[1]];
      place();
      if (key === 'start') askShade();
      askCheck();
    });
  }

  // training: one worker per verifier, episodes drawn as they arrive
  const panels = [...fig.querySelectorAll('.why-panel[data-side]')];
  const chartEl = fig.querySelector('svg.why-chart');
  let workers = [], runs = null, raf = 0;
  function show(mode) {
    pick.hidden = mode !== 'pick';
    panelsBox.hidden = mode === 'pick';
    progress.hidden = mode === 'pick';
    key.hidden = mode === 'pick';
    train.hidden = mode !== 'pick';
    stop.hidden = mode !== 'run';
    again.hidden = mode === 'pick';
    replay.hidden = mode !== 'done';
    if (mode === 'pick') status.textContent = '';
  }
  function halt() {
    for (const w of workers) w.terminate();
    workers = [];
    cancelAnimationFrame(raf);
  }
  // the bar: episodes both verifiers have trained, the one in training now, and the one being drawn
  const pct = (k) => `${(100 * Math.min(k, EPISODES)) / EPISODES}%`;
  let meterKey = '';
  function meter(trained, at, busy) {
    shownBar.style.width = pct(at);
    const key = `${trained}:${busy}`;
    if (key === meterKey) return;
    meterKey = key;
    trainedBar.style.width = pct(trained);
    nextBar.style.left = pct(trained);
    nextBar.style.width = pct(1);
    bar.classList.toggle('busy', busy && trained < EPISODES);
    const text = busy ? `Training: ${trained} of ${EPISODES} episodes` : `Trained ${EPISODES} episodes in ${Math.max(1, Math.round(runs.secs))} s`;
    status.textContent = text;
    bar.setAttribute('aria-valuenow', String(trained));
    bar.setAttribute('aria-valuetext', text);
  }
  function play(fromStart) {
    cancelAnimationFrame(raf);
    meterKey = '';
    const methods = runs.methods;
    const painters = panels.map((p) => ({
      side: p.dataset.side,
      paint: scene(p.querySelector('svg.why-scene'), task, methods[p.dataset.side]),
      row: goalRow(p.querySelector('svg.why-row'), methods[p.dataset.side], task.goal, EPISODES),
      tally: p.querySelector('.why-tally b'),
    }));
    chartEl.replaceChildren();
    const paintChart = chart(chartEl, methods);
    let t = fromStart ? 0 : startOf(EPISODES), last = performance.now();
    const frame = (now) => {
      const have = Math.min(methods.qtd.length, methods.veto.length);
      // a frame can be stamped a little before the click that started the run: never step backwards
      t = Math.min(t + Math.max(0, now - last), startOf(have));
      last = now;
      const f = reduced ? { done: have, live: -1, steps: 0, at: have } : frameAt(t, have);
      for (const p of painters) { p.paint(f); p.row(f); p.tally.textContent = String(mistakesAt(methods[p.side], f)); }
      paintChart(f);
      const allDone = runs.done.qtd && runs.done.veto, finished = allDone && f.done === EPISODES;
      meter(have, f.at, !allDone);
      if (finished) { finish(); return; }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }
  function finish() {
    show('done');
    const { qtd, veto } = runs.methods;
    for (const p of panels) {
      const eps = runs.methods[p.dataset.side], n = eps.reduce((s, e) => s + e.mistakes.length, 0);
      const hits = eps.filter((e) => reachedGoal(e, task.goal)).length;
      p.querySelector('svg.why-scene').setAttribute('aria-label', `PointMaze episodes ranked by ${NAMES[p.dataset.side]} on your task: `
        + `${n} mistakes over ${EPISODES} episodes, ${eps.at(-1).repeated} of them repeated failures; ${hits} episodes reached the goal.`);
    }
    chartEl.setAttribute('aria-label', `Cumulative repeated failures against episodes on your task: the TD critic repeats `
      + `${qtd.at(-1).repeated} failures and VETO repeats ${veto.at(-1).repeated}.`);
  }
  train.addEventListener('click', () => {
    if (!ok) return;
    halt();
    runs = { methods: { qtd: [], veto: [] }, done: { qtd: false, veto: false }, t0: performance.now(), secs: 0 };
    for (const method of ['qtd', 'veto']) {
      const w = new Worker(workerUrl, { type: 'module' });
      w.onmessage = ({ data: m }) => {
        if (m.type === 'episode') runs.methods[m.method].push(m.ep);
        else if (m.type === 'done') {
          runs.done[m.method] = true;
          if (runs.done.qtd && runs.done.veto) runs.secs = (performance.now() - runs.t0) / 1000;
        }
      };
      w.postMessage({ type: 'run', method, start: task.start, goal: task.goal, seed: 0, episodes: EPISODES });
      workers.push(w);
    }
    show('run');
    // the map folds away: bring the bar into view if the page is now scrolled past it
    if (progress.getBoundingClientRect().top < 0) progress.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    play(true);
  });
  stop.addEventListener('click', () => { halt(); show('pick'); });
  again.addEventListener('click', () => { halt(); show('pick'); });
  replay.addEventListener('click', () => { show('run'); stop.hidden = true; again.hidden = false; play(true); });

  show('pick');
  place();
  askShade();
  askCheck();
}
