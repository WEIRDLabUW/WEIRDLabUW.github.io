// First screen, reel version: every robot's clip in turn, sped up between decisions, with the same decision moments
// as hero.js drawn over each.
import { fanLines, buildFan, paintFan, sizeScale, TL } from './hero.js?v=20261122e';
import { coverTransform } from './lib/geometry.js';
import { rankStep, phaseAt, rateAt, dueStep, wrapPrev, PHASES } from './lib/steps.js';

const NS = 'http://www.w3.org/2000/svg';
/** Playback rate between decisions, and while the robot carries out the picked action. */
const FAST = 3, EXEC = 1.25;
/** Source seconds before a moment over which the footage slows from FAST to EXEC, so the hold does not jolt. */
const EASE_S = 0.8;
/** Playback rate through a handover from one robot to the next, eased into and out of over EASE_S. */
const HANDOVER = 1;
const GONE_S = 3.1;
const SLOW_MS = PHASES[0][1];
const LEAD_S = (SLOW_MS / 1000) * EXEC;
/** Size of a veto mark and its gap past the tip, in video px, kept clear of the words. */
const MARK_ROOM = 2 * 13.7 + 3.4;

const clamp = (v) => Math.min(1, Math.max(0, v));
const ramp = (ms, at, dur) => clamp((ms - at) / dur);
const f3 = (v) => String(Math.round(v * 1000) / 1000);

function svgEl(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}

/** Text boxes padded by up to `pad`, each pad cut short so the gripper at `o` stays outside it. */
function clearOf(boxes, o, pad) {
  return boxes.flatMap(([x, y, w, h]) => {
    const room = Math.max(x - o[0], o[0] - (x + w), y - o[1], o[1] - (y + h)) - 2;
    if (room <= 0) return [];
    const p = Math.min(pad, room);
    return [[x - p, y - p, w + 2 * p, h + 2 * p]];
  });
}

/** Text line boxes in the hero, in overlay px, so no stroke or mark is drawn across the words. */
function textBoxes(root, stage) {
  const s = stage.getBoundingClientRect();
  const out = [];
  for (const block of root.querySelectorAll('.hero-text, .hero-foot')) {
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const own = n.parentElement.getBoundingClientRect();
      if (!n.textContent.trim() || own.width <= 2 || own.height <= 2) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of range.getClientRects()) {
        if (b.width > 2 && b.height > 2) out.push([b.left - s.left, b.top - s.top, b.width, b.height]);
      }
    }
  }
  return out;
}

/** Draw the decision moments over the reel started by startHeroVideo, and name the robot on screen. */
export function initReel(root, data, state) {
  const { video } = state;
  const stage = root.querySelector('.hero-stage');
  const svg = stage.querySelector('svg.overlay');
  const label = root.querySelector('.reel-label');
  const provenance = root.querySelector('.provenance');
  const dots = [...root.querySelectorAll('.reel-dots button')];
  const layer = svgEl('g', { class: 'layer' }, svg);
  const [fw, fh] = data.frame_size;
  let tf = { scale: 1, dx: 0, dy: 0 };
  let box = [fw, fh];
  let shown = null;
  let seg = -1;

  function showSegment(t) {
    const i = Math.max(0, data.segments.findIndex((s) => t >= s.start && t < s.end));
    if (i === seg) return;
    seg = i;
    const s = data.segments[i];
    label.querySelector('b').textContent = s.label;
    label.querySelector('.reel-task').textContent = s.task;
    if (provenance) {
      provenance.textContent = s.sim ? 'Illustrated over a real run replayed in sim · 3× between decisions'
        : 'Illustrated action selection over real runs · 3× between decisions';
    }
    dots.forEach((d, j) => {
      d.classList.toggle('on', j === i);
      if (j === i) d.setAttribute('aria-current', 'true');
      else d.removeAttribute('aria-current');
    });
  }
  data.segments.forEach((s, j) => dots[j]?.setAttribute('aria-label', `${s.label}: ${s.task}`));
  /** Where a robot's clip is first fully on screen: past the handover into it. */
  const entry = (s) => (data.transitions ?? []).find((h) => h.start <= s.start && s.start < h.end)?.end ?? s.start;
  let jumpTo = null;
  dots.forEach((d, j) => d.addEventListener('click', () => jumpTo?.(j)));

  function draw(idx) {
    layer.replaceChildren();
    const recorded = data.steps[idx];
    const s = { ...recorded, origin: recorded.illustrationOrigin ?? recorded.origin };
    const r = rankStep(s);
    const k = sizeScale(tf);
    const o = [tf.dx + s.origin[0] * tf.scale, tf.dy + s.origin[1] * tf.scale];
    const avoid = clearOf(textBoxes(root, stage), o, MARK_ROOM * k);
    shown = { idx, s, h: buildFan(layer, s, r, fanLines(s, r, tf, box, avoid, k), k, tf), ms: 0, srcT: s.t };
  }
  function paint(ms, srcT) {
    if (!shown) return;
    Object.assign(shown, { ms, srcT });
    paintFan(shown.h, ms, srcT);
  }
  function dim(ms) {
    const c = ms == null ? 0 : ramp(ms, TL.propose, 220) * (1 - ramp(ms, TL.exec - 80, 260));
    video.style.filter = c > 0 ? `brightness(${f3(1 - 0.1 * c)}) saturate(${f3(1 - 0.22 * c)})` : '';
  }
  function clear() {
    layer.replaceChildren();
    shown = null;
    dim(null);
  }
  function fit() {
    const { width, height } = stage.getBoundingClientRect();
    svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    tf = coverTransform(fw, fh, width, height);
    tf.dx = 0;
    box = [width, height];
    if (shown) {
      const { idx, ms, srcT } = shown;
      draw(idx);
      paint(ms, srcT);
    }
  }
  fit();
  new ResizeObserver(fit).observe(stage);
  showSegment(0);

  if (state.still) {
    // no playback: one decision whole, on the first robot
    video.addEventListener('loadedmetadata', () => { video.currentTime = data.steps[0].t; }, { once: true });
    const still = (i) => {
      draw(i);
      paint(TL.exec - 1, data.steps[i].t);
      shown.h.sel.style.opacity = 0;
    };
    still(0);
    jumpTo = (j) => {
      const s = data.segments[j];
      const i = data.steps.findIndex((m) => m.t >= s.start && m.t < s.end);
      video.currentTime = i >= 0 ? data.steps[i].t : entry(s);
      showSegment(video.currentTime);
      if (i >= 0) still(i);
      else clear();
    };
    return;
  }

  /** Rate between moments: FAST, easing down to EXEC just before the next one so the hold lands softly. */
  function cruise(t) {
    const next = data.steps.find((s) => s.t - LEAD_S > t);
    const d = next ? next.t - LEAD_S - t : Infinity;
    const clip = data.segments.find((s) => t >= s.start && t < s.end);
    // a moment's lead-in never crosses into the clip before it
    const toMoment = next && clip && next.t >= clip.end ? FAST
      : d >= EASE_S ? FAST : EXEC + (FAST - EXEC) * (d / EASE_S);
    return Math.min(toMoment, handover(t));
  }

  /** Rate cap around a handover: HANDOVER inside it, easing back to FAST within EASE_S either side. */
  function handover(t) {
    let cap = FAST;
    for (const h of data.transitions ?? []) {
      const d = t < h.start ? h.start - t : t > h.end ? t - h.end : 0;
      if (d < EASE_S) cap = Math.min(cap, HANDOVER + (FAST - HANDOVER) * (d / EASE_S));
    }
    return cap;
  }

  let prevT = -1;
  let start = null;
  let pausedAt = null;
  let looping = false;
  const setHold = (on) => {
    if (state.hold === on) return;
    state.hold = on;
    state.sync();
  };
  function frame(now) {
    if (!state.running()) {
      looping = false;
      return;
    }
    const t = video.currentTime;
    prevT = wrapPrev(prevT, t);
    showSegment(t);
    if (prevT === -1 && start !== null) {
      clear();
      start = null;
      setHold(false);
    }
    if (start === null) {
      const i = dueStep(data.steps, prevT + LEAD_S, t + LEAD_S);
      if (i >= 0) {
        draw(i);
        start = now;
        video.playbackRate = EXEC;
      } else {
        video.playbackRate = cruise(t);
      }
    }
    // a moment that comes due while the last one's action is still playing out takes over
    if (start !== null && now - start > TL.exec) {
      const i = dueStep(data.steps, prevT + LEAD_S, t + LEAD_S);
      if (i >= 0 && i !== shown.idx) {
        draw(i);
        start = now;
        video.playbackRate = EXEC;
      }
    }
    if (start !== null) {
      const ms = now - start;
      const { phase, p } = phaseAt(ms);
      paint(ms, t);
      dim(ms);
      const rate = rateAt(phase, p) > 0 ? EXEC : 0;
      setHold(rate === 0);
      if (rate > 0) video.playbackRate = rate;
      if (ms > TL.exec + 500 && (t >= shown.s.t + GONE_S || ms > TL.exec + 6000)) {
        clear();
        start = null;
      }
    }
    prevT = t;
    requestAnimationFrame(frame);
  }
  const run = () => {
    if (looping) return;
    looping = true;
    requestAnimationFrame(frame);
  };
  jumpTo = (j) => {
    const t = entry(data.segments[j]);
    video.currentTime = t;
    // a moment due right after the entry still plays: look back far enough that its lead-in counts as ahead
    prevT = t - LEAD_S - 0.01;
    clear();
    start = null;
    setHold(false);
    showSegment(t);
  };
  state.onChange = () => {
    if (!state.running()) {
      if (pausedAt === null) pausedAt = performance.now();
      return;
    }
    if (pausedAt !== null) {
      if (start !== null) start += performance.now() - pausedAt;
      pausedAt = null;
    }
    run();
  };
  run();
  // the reader meets YAM or the lightbulb first, at random, and the reel goes on in order from there (only before it
  // has got going, so data arriving late never jumps a reel the reader is already watching)
  const openers = data.segments.map((s, i) => i).filter((i) => !/bottle/i.test(data.segments[i].task));
  const first = openers[Math.floor(Math.random() * openers.length)] ?? 0;
  if (first > 0 && video.currentTime < 1) jumpTo(first);
}
