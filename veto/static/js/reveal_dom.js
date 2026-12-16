// Plays each figure once when it scrolls into view, with a Replay button in its caption.
import { buildLineChart } from './chart.js?v=20261210a';

/**
 * A chart drawn at its on-screen width, so 12-13 px labels stay that size, and rebuilt when the width changes; a
 * rebuild keeps showing the moment the figure is at. `aspect` sets height from width.
 */
export function liveChart(svg, spec, { aspect = 0.6, minH = 260, maxH = 360, heightSource = null } = {}) {
  let chart = null;
  let drawn = 0, drawnHeight = 0;
  let t = 0;
  let marker = spec.marker ?? null;
  let reveal = spec.reveal ?? null;
  const draw = () => {
    const width = Math.round(svg.getBoundingClientRect().width);
    const height = heightSource && matchMedia('(min-width: 920px)').matches
      ? Math.max(200, Math.round(heightSource.getBoundingClientRect().height - (svg.closest('figure').querySelector('figcaption')?.getBoundingClientRect().height ?? 0) - 12))
      : Math.round(Math.min(maxH, Math.max(minH, width * aspect)));
    if (!width || (width === drawn && height === drawnHeight)) return;
    drawn = width;
    drawnHeight = height;
    chart = buildLineChart(svg, { ...spec, marker, reveal }, { width, height });
    chart.paint(t);
  };
  draw();
  const resize = new ResizeObserver(draw);
  resize.observe(svg);
  if (heightSource) resize.observe(heightSource);
  return {
    el: svg,
    get ms() { return chart ? chart.ms : 0; },
    paint(at) { t = at; chart?.paint(t); },
    setMarker(x) { marker = x; chart?.setMarker(x); },
    setReveal(x) { reveal = x; chart?.setReveal(x); },
    setSpec(next) { spec = next; drawn = 0; draw(); },
  };
}

// How many figures are mid-reveal, on the root element, so checks can wait for the page to settle.
let playing = 0;
const setPlaying = (d) => {
  playing += d;
  document.documentElement.dataset.playing = String(playing);
};

// Figures given the same `group` take turns, so two animations on one screen never run at once. A figure that becomes
// ready while another in its group plays waits, unless it is clearly more in view, in which case it goes first and the
// other waits. A playing figure that drops below `keep` of its height in view stops and hands over. When the playing
// one finishes or stops, a waiting one starts. A Replay clicked by the reader always goes first.
const groups = new Map();

/**
 * Reveal each chart after it is mostly visible for a moment (`start` of its height, or most of the window for a
 * figure taller than that). Leaving pauses the reveal (below `keep` of its height in view; 0 = fully offscreen);
 * returning resumes it. Once a figure is fully off screen it rewinds, finished or not, and plays again on return.
 * Reduced motion and printing show the complete chart immediately. A finished chart still in view rewinds and plays
 * again after `loop` ms (0: it stays finished).
 */
export const LOOP_MS = 4000;
export function playOnView(figure, charts, { still, replay = figure.querySelector('.replay'), group = '', start = 0.6, keep = 0, loop = LOOP_MS }) {
  const players = charts.map((chart) => ({ chart, t: still ? Infinity : 0, raf: 0, timer: 0, inView: false, ratio: 0, waiting: false }));
  const team = group ? (groups.get(group) ?? groups.set(group, new Set()).get(group)) : null;
  const rivals = (p) => (team ? [...team].filter((o) => o !== p) : []);
  const paint = (p) => p.chart.paint(p.t);
  function stop(p) {
    clearTimeout(p.timer);
    p.timer = 0;
    if (!p.raf) return;
    cancelAnimationFrame(p.raf);
    p.raf = 0;
    setPlaying(-1);
  }
  // a player that stopped or finished lets a waiting one in its group start
  function handOver(p) {
    for (const o of rivals(p)) if (o.waiting && o.inView) { o.waiting = false; o.queue(); }
  }
  function finish(p) {
    stop(p);
    p.t = Infinity;
    paint(p);
  }
  // a finished chart in view starts over after `loop` ms, its turn in the group permitting
  function again(p) {
    if (!loop || still || p.timer || p.t !== Infinity) return;
    p.timer = setTimeout(() => {
      p.timer = 0;
      if (!p.inView || document.hidden) return;
      p.t = 0;
      paint(p);
      play(p);
    }, loop);
  }
  function play(p, first = false) {
    stop(p);
    if (document.hidden) return;
    const busy = rivals(p).filter((o) => o.raf);
    if (busy.length && !first && !busy.every((o) => p.ratio > o.ratio + 0.1)) { p.waiting = true; return; }
    for (const o of busy) { o.halt(); o.waiting = true; }
    p.waiting = false;
    setPlaying(1);
    const elapsed = p.t;
    let t0 = null;
    const frame = (now) => {
      if (t0 === null) t0 = now;
      p.t = elapsed + now - t0;
      if (p.t >= p.chart.ms) {
        p.raf = 0;
        setPlaying(-1);
        p.t = Infinity;
      } else p.raf = requestAnimationFrame(frame);
      paint(p);
      if (p.t === Infinity) { handOver(p); again(p); }
    };
    p.raf = requestAnimationFrame(frame);
  }
  for (const p of players) {
    p.queue = () => { if (!p.raf && !p.timer && p.t !== Infinity) p.timer = setTimeout(() => { p.timer = 0; play(p); }, 200); };
    p.halt = () => stop(p);
    team?.add(p);
  }
  players.forEach(paint);
  if (still) {
    replay?.setAttribute('hidden', '');
    return;
  }
  // a reader's click goes first; the page's own clicks (a new example) wait their turn
  replay?.addEventListener('click', (ev) => players.forEach((p) => {
    stop(p);
    p.t = 0;
    paint(p);
    if (p.inView) play(p, ev.isTrusted);
  }));
  const io = new IntersectionObserver((entries) => {
    const now = new Map(entries.map(e => [e.target, e]));
    for (const p of players) {
      if (!now.has(p.chart.el)) continue;
      const entry = now.get(p.chart.el);
      const seen = entry.isIntersecting ? entry.intersectionRect.height : 0, tall = entry.boundingClientRect.height;
      p.ratio = seen / Math.max(1, tall);
      // Start when mostly visible, then keep running until less than `keep` of it is in view.
      const ready = seen > 0 && seen >= Math.min(start * tall, 0.9 * (entry.rootBounds?.height ?? innerHeight));
      p.inView = ready || (entry.isIntersecting && (p.t > 0 || Boolean(p.raf)) && p.ratio >= keep);
      if (!p.inView) {
        const was = p.raf || p.timer;
        p.waiting = false;
        stop(p);
        if (was) handOver(p);
        // fully off screen, the figure rewinds, so coming back to it plays it from the beginning
        if (!entry.isIntersecting && p.t !== 0) { p.t = 0; paint(p); }
      } else if (p.t === Infinity) again(p);
      else p.queue();
    }
  }, { threshold: Array.from({ length: 21 }, (_, i) => i / 20), rootMargin: '-36px 0px 0px 0px' });
  players.forEach((p) => io.observe(p.chart.el));
  document.addEventListener('visibilitychange', () => players.forEach(p => {
    if (document.hidden) stop(p);
    else if (p.inView && p.t !== Infinity) play(p);
    else if (p.inView) again(p);
  }));
  addEventListener('beforeprint', () => players.forEach(finish));
}
