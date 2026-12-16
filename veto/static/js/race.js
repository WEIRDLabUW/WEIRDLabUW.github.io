// Several methods' training runs side by side: one video over one shared timeline, and under it a table with a row
// per method and a column per round. Each cell holds the round's training trials as dots, filled when one succeeds,
// and the last column each method's total. Evaluation results are charted separately.
//
// The timeline is the video's (static/video/compare/race_lightbulb.py writes its trials and their times).
// A method with per-trial outcomes fills its dots trial by trial; for a round with only a total, its dots show as
// played and fill, successes first, as the round ends.
// A method's `outcomes` gives, per round, each trial's result in the order run, or null where only the total is known.
//
// A figure with an svg.race-curve shows the same results as a training curve instead of the table: each method's
// successful training trials so far, against training trials run, drawn as the trials end; as each round ends, a
// marker on each line carries the method's evaluation success after that round. A round with only a total known adds
// its successes evenly across its trials.
//
// Over the video, each method's panel shows a check or a cross as each trial's outcome comes in.
//
// A spec with a `slow` file (one frame per step, at `slow.speed` times real time) offers slower speeds: the speed
// buttons swap the video's file and rate, and every time on it maps to the main file's timeline trial by trial.

const REPLAY_MS = 4000;

function el(tag, cls, parent, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}

export function initRace(fig, spec, data, { still = false } = {}) {
  const video = fig.querySelector('video');
  const grid = fig.querySelector('.race-grid');
  const play = fig.querySelector('.race-play');
  const track = fig.querySelector('.race-track');
  const progress = fig.querySelector('.race-progress');
  const rounds = data.rounds;
  const perRound = data.trialsPerRound;
  // when each round's last trial ends on the shared timeline
  const roundEnd = rounds.map((_, k) => Math.max(...spec.trials.filter((t) => t.round === k + 1).map((t) => t.end)));

  const curve = fig.querySelector('svg.race-curve');
  const paintCurve = curve ? curveChart(curve, spec, data, roundEnd) : null;
  if (grid) {
    el('span', 'race-corner', grid);
    rounds.forEach((r) => el('span', 'race-head', grid, `Round ${r}`));
    el('span', 'race-head', grid, 'Total');
  }
  const rows = !grid ? [] : data.methods.map((m) => {
    el('span', `race-name ${m.cls}`, grid, m.name);
    const cells = rounds.map((_, k) => {
      const cell = el('div', `race-cell ${m.cls}`, grid);
      const dots = el('span', 'race-dots', cell);
      // a round that ran more trials than planned (one of DROID's ran 16) shows them all
      const ran = m.trials ? spec.trials.filter((x) => x.round === k + 1).length : perRound;
      const marks = Array.from({ length: ran }, () => el('i', '', dots));
      const train = el('span', 'race-train', cell);
      return { cell, marks, train, k, of: ran };
    });
    const total = el('b', `race-total ${m.cls}`, grid, '');
    return { m, cells, total };
  });

  // Over each method's panel, a check or a cross from the moment a trial's outcome shows until the next trial starts.
  // A round with only a total known gets no marks.
  const stage = fig.querySelector('.race-stage');
  const panelW = spec.size ? spec.size[0] : 928;
  const marks = !stage ? [] : data.methods.map((m, i) => {
    const mk = el('span', 'race-mark', stage);
    mk.setAttribute('aria-hidden', 'true');
    mk.style.left = `calc(${((i * 312 + 304) / panelW) * 100}% - 8px)`;
    mk.innerHTML = '<svg viewBox="0 0 24 24"><path class="ok" d="M5 12.5l4.5 4.5L19 7.5"/><path class="fail" d="M7 7l10 10M17 7L7 17"/></svg>';
    const ok = (x) => {
      if (m.trials) return x.ok;
      const own = spec.trials.filter((y) => y.round === x.round);
      return m.outcomes?.[x.round - 1]?.[own.indexOf(x)] ?? null;
    };
    return { mk, ok };
  });
  let lastShown = -2;
  function paintMarks(t) {
    const i = spec.trials.findIndex((x, j) => t + 1e-3 >= x.end && (j + 1 >= spec.trials.length || t < spec.trials[j + 1].start));
    if (i === lastShown) return;
    lastShown = i;
    for (const { mk, ok } of marks) {
      const r = i < 0 ? null : ok(spec.trials[i]);
      mk.classList.toggle('is-ok', r === true);
      mk.classList.toggle('is-fail', r === false);
    }
  }

  // the main file's timeline from the slow file's, and back: piecewise linear between each trial's start and end
  const slow = spec.slow;
  let onSlow = false;
  const knots = (tr) => tr.flatMap((x) => [x.start, x.end]);
  const fastK = knots(spec.trials), slowK = slow ? knots(slow.trials) : [];
  const remap = (t, from, to) => {
    let i = 0;
    while (i < from.length - 2 && t >= from[i + 1]) i++;
    const f = (t - from[i]) / (from[i + 1] - from[i] || 1);
    return to[i] + Math.max(0, f) * (to[i + 1] - to[i]);
  };
  const now = () => (onSlow ? remap(video.currentTime, slowK, fastK) : video.currentTime);

  let last = null;
  function paint(t) {
    const key = spec.trials.filter((x) => x.end <= t + 1e-3).length;
    if (progress && video.duration) progress.style.width = `${t === Infinity ? 100 : Math.min(100, (video.currentTime / video.duration) * 100)}%`;
    if (t !== Infinity) paintMarks(t);
    if (key === last) return;
    last = key;
    paintCurve?.(key);
    for (const { m, cells, total } of rows) {
      let sum = 0, ran = 0;
      for (const c of cells) {
        const over = t + 1e-3 >= roundEnd[c.k];
        let wins = 0, done = 0;
        if (m.trials) {
          // real per-trial outcomes: in the order they ran
          const own = spec.trials.filter((x) => x.round === c.k + 1);
          own.forEach((x, i) => {
            const shown = x.end <= t + 1e-3;
            c.marks[i].className = shown ? (x.ok ? 'ok' : 'fail') : '';
            if (shown) { done++; wins += x.ok; }
          });
        } else {
          // known outcomes show as each trial ends; where only the round's total is known, its trials show as
          // played and resolve, successes first, as the round ends
          const known = m.outcomes?.[c.k];
          const own = spec.trials.filter((x) => x.round === c.k + 1);
          own.slice(0, c.marks.length).forEach((x, i) => {
            const shown = x.end <= t + 1e-3;
            if (!shown) { c.marks[i].className = ''; return; }
            done++;
            if (known) { c.marks[i].className = known[i] ? 'ok' : 'fail'; wins += known[i]; }
            else c.marks[i].className = over ? (i < m.train[c.k] ? 'ok' : 'fail') : 'played';
          });
          if (!known && over) wins = m.train[c.k];
        }
        c.train.textContent = !done ? '' : m.trials || m.outcomes?.[c.k] || over ? `${wins}/${c.of}` : `${done}/${c.of} run`;
        // the total counts only trials whose results are shown
        if (m.trials || m.outcomes?.[c.k] || over) { sum += wins; ran += done; }
        c.cell.classList.toggle('is-done', over);
        c.cell.classList.toggle('is-live', !over && (c.k === 0 || t + 1e-3 >= roundEnd[c.k - 1]));
      }
      total.textContent = ran ? `${sum}/${ran}` : '–';
    }
  }

  if (still) { paint(Infinity); return; }
  paint(0);

  // `wanted` is the reader's intent: playing unless they paused it or it ended. Scrolling away or switching tabs
  // pauses the video but not the intent, so it picks up where it left off on return.
  let raf = 0, wanted = false, visible = false, seen = false;
  const loop = () => { paint(now()); raf = video.paused ? 0 : requestAnimationFrame(loop); };
  const label = () => {
    play.textContent = video.ended ? 'Replay' : wanted ? 'Pause' : 'Play';
    play.setAttribute('aria-pressed', String(wanted));
  };
  const sync = () => {
    const go = wanted && visible && !document.hidden && !video.ended;
    if (go && video.paused) { load(); video.play().catch((e) => { if (e.name === 'NotAllowedError') { wanted = false; label(); } }); }
    else if (!go && !video.paused) video.pause();
    label();
  };
  video.addEventListener('play', () => { raf ||= requestAnimationFrame(loop); label(); });
  video.addEventListener('pause', () => { if (!swap) paint(now()); label(); }); // not mid-swap
  video.addEventListener('seeked', () => { if (!swap) paint(now()); });
  // at the end it holds the last frame for REPLAY_MS, then plays again from the start (off screen, it starts on return)
  let replay = 0;
  video.addEventListener('ended', () => {
    wanted = false; paint(Infinity); label();
    clearTimeout(replay);
    replay = setTimeout(() => {
      if (!video.ended) return;
      video.currentTime = 0;
      last = null;
      wanted = true;
      sync();
    }, REPLAY_MS);
  });
  play.addEventListener('click', () => {
    if (video.ended) { video.currentTime = 0; last = null; wanted = true; }
    else wanted = !wanted;
    sync();
  });
  track.addEventListener('click', (e) => {
    if (!video.duration) return;
    const r = track.getBoundingClientRect();
    video.currentTime = ((e.clientX - r.left) / r.width) * video.duration;
    last = null;
  });

  let loaded = false;
  function load() {
    if (loaded) return;
    loaded = true;
    video.src = video.dataset.src;
  }

  // 32x plays the main file; slower speeds play the slow file, at a fraction of its rate for 1x
  const speeds = fig.querySelectorAll('.race-speeds button');
  if (!slow) speeds.forEach((b) => { b.hidden = b.dataset.speed !== String(spec.speed); });
  let rate = 1, swap = 0;
  speeds.forEach((b) => b.addEventListener('click', () => {
    const want = Number(b.dataset.speed);
    const toSlow = Boolean(slow) && want < spec.speed;
    speeds.forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    rate = toSlow ? want / slow.speed : 1;
    if (toSlow === onSlow) { video.playbackRate = video.defaultPlaybackRate = rate; return; }
    // the place on the shared timeline: the pending one if a swap has not finished loading yet
    const t = swap ? swap.t : now();
    const resume = swap ? swap.resume : wanted;
    const token = swap = { t, resume };
    video.pause();
    onSlow = toSlow;
    loaded = true;
    video.preload = 'auto';
    video.src = onSlow ? video.dataset.slowSrc || slow.src : video.dataset.src;
    video.addEventListener('loadedmetadata', () => {
      if (swap !== token) return;
      swap = 0;
      video.currentTime = Math.min(onSlow ? remap(t, fastK, slowK) : t, video.duration - 0.05);
      video.playbackRate = video.defaultPlaybackRate = rate;
      last = null;
      wanted = resume;
      sync();
    }, { once: true });
  }));
  new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: '400px 0px' }).observe(fig);
  // starts the first time the video is mostly in view; after that, pauses off screen and resumes on return
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting && e.intersectionRatio >= 0.4;
    if (visible && !seen) { seen = true; wanted = true; }
    sync();
  }, { threshold: [0, 0.4] }).observe(video);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('media:pause', () => { wanted = false; sync(); });
}

const NS = 'http://www.w3.org/2000/svg';
const LOOK = {
  veto: { color: 'var(--veto)', dash: '', marker: 'circle' },
  unguided: { color: 'var(--unguided)', dash: '6 4', marker: 'triangle' },
  criticbon: { color: 'var(--qbon)', dash: '2 3', marker: 'square' },
};
function svg(tag, attrs, parent, text) {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  if (text !== undefined) e.textContent = text;
  parent.appendChild(e);
  return e;
}
function mark(kind, x, y, parent, attrs) {
  if (kind === 'circle') return svg('circle', { cx: x, cy: y, r: 4, ...attrs }, parent);
  if (kind === 'square') return svg('rect', { x: x - 3.6, y: y - 3.6, width: 7.2, height: 7.2, ...attrs }, parent);
  return svg('path', { d: `M${x} ${y - 5}L${x + 4.8} ${y + 3.6}L${x - 4.8} ${y + 3.6}Z`, ...attrs }, parent);
}

/** The training curve: returns paint(n), which draws the first n trials of the shared timeline. */
function curveChart(el, spec, data, roundEnd) {
  const per = data.trialsPerRound;
  const n = data.rounds.length * per;
  // each method's successes so far after each of its trials, from 0
  const series = data.methods.map((m) => {
    const results = m.trials
      ? spec.trials.map((t) => (t.ok ? 1 : 0))
      : data.rounds.flatMap((_, k) => m.outcomes?.[k]?.map(Number) ?? Array(per).fill(m.train[k] / per));
    const cum = [0];
    results.forEach((v) => cum.push(cum.at(-1) + v));
    return { m, cum, look: LOOK[m.cls] };
  });
  // the shared timeline's trial count where each round ends, and each method's trial index there
  const atRound = roundEnd.map((end) => spec.trials.filter((t) => t.end <= end + 1e-3).length);
  const yMax = Math.max(5, Math.ceil(Math.max(...series.map((s) => s.cum.at(-1))) / 5) * 5);
  let shown = 0;
  let drawn = 0;
  const draw = () => {
    const W = Math.round(el.getBoundingClientRect().width);
    if (!W) return;
    drawn = W;
    const narrow = W < 560;
    const H = Math.round(Math.max(240, Math.min(380, W * (narrow ? 0.78 : 0.36))));
    const m = { l: 44, r: narrow ? 92 : 112, t: 30, b: 44 };
    const X = (i) => m.l + (i / n) * (W - m.l - m.r);
    const Y = (v) => H - m.b - (v / yMax) * (H - m.t - m.b);
    el.replaceChildren();
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el.setAttribute('height', H);
    const axes = svg('g', { class: 'rc-axes' }, el);
    for (let v = 0; v <= yMax; v += 5) {
      svg('line', { x1: m.l, x2: W - m.r, y1: Y(v), y2: Y(v), class: v ? 'rc-grid' : 'rc-base' }, axes);
      svg('text', { x: m.l - 8, y: Y(v), class: 'rc-tick', 'text-anchor': 'end', 'dominant-baseline': 'middle' }, axes, v);
    }
    data.rounds.forEach((r, k) => {
      const x = X((k + 1) * per);
      svg('line', { x1: x, x2: x, y1: m.t - 8, y2: H - m.b, class: 'rc-round' }, axes);
      svg('text', { x, y: m.t - 14, class: 'rc-tick', 'text-anchor': 'middle' }, axes, `Round ${r}`);
    });
    [0, per, 2 * per, 3 * per].forEach((v) => svg('text', { x: X(v), y: H - m.b + 18, class: 'rc-tick', 'text-anchor': 'middle' }, axes, v));
    svg('text', { x: (m.l + W - m.r) / 2, y: H - 6, class: 'rc-label', 'text-anchor': 'middle' }, axes, 'Training trials');
    svg('text', { x: 12, y: (m.t + H - m.b) / 2, class: 'rc-label', 'text-anchor': 'middle', transform: `rotate(-90 12 ${(m.t + H - m.b) / 2})` }, axes, 'Successes');
    // baselines first, VETO on top
    for (const s of [...series].reverse()) {
      const g = svg('g', { class: `rc-series ${s.m.cls}`, style: `color: ${s.look.color}` }, el);
      s.path = svg('polyline', { class: 'rc-line', 'stroke-dasharray': s.look.dash }, g);
      s.marks = data.rounds.map((_, k) => {
        const i = (k + 1) * per;
        const pt = svg('g', { class: 'rc-eval' }, g);
        mark(s.look.marker, X(i), Y(s.cum[i]), pt, { class: 'rc-pt' });
        const pct = `${Math.round(s.m.eval[k] * 100)}%`;
        // VETO's above its line; a baseline's level with its marker, over its own flat line, clear of the others
        const veto = s.m.cls === 'veto';
        svg('text', { x: X(i) - (veto ? 7 : 10), y: Y(s.cum[i]) + (veto ? -9 : 0), class: 'rc-evaltext', 'text-anchor': 'end',
          'dominant-baseline': veto ? 'auto' : 'middle' }, pt, pct);
        return pt;
      });
      s.end = svg('text', { x: W - m.r + 10, y: Y(s.cum.at(-1)), class: 'rc-end', 'dominant-baseline': 'middle' }, g);
      s.X = X; s.Y = Y;
    }
    paint(shown, true);
  };
  function paint(key, force = false) {
    if (!force && key === shown) return;
    shown = key;
    const k = Math.min(n, key);
    const done = atRound.filter((a) => key >= a).length;
    for (const s of series) {
      if (!s.path) continue;
      const pts = [];
      for (let i = 0; i <= k; i++) pts.push(`${s.X(i).toFixed(1)},${s.Y(s.cum[i]).toFixed(1)}`);
      s.path.setAttribute('points', pts.join(' '));
      s.marks.forEach((pt, r) => pt.classList.toggle('is-on', r < done));
      const total = s.cum[k];
      s.end.setAttribute('y', s.Y(total));
      s.end.textContent = k ? `${s.m.name} ${Math.round(total)}` : '';
      s.end.setAttribute('x', s.X(k) + 10);
    }
  }
  draw();
  new ResizeObserver(() => { if (Math.round(el.getBoundingClientRect().width) !== drawn) draw(); }).observe(el);
  return paint;
}
