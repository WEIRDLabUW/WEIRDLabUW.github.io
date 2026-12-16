import { appendVetoGlyph } from './lib/veto_marker.js';
// First screen: decision moments drawn over the hero video.
import { coverTransform, vlaFan, screenFlow, flowPath, endDirection } from './lib/geometry.js';
import { rankStep, phaseAt, rateAt, dueStep, wrapPrev, PHASES, DRAW_AT } from './lib/steps.js';

const NS = 'http://www.w3.org/2000/svg';
/** Candidates drawn per decision step: the 4 kept and four of the vetoed. */
export const DRAWN = 8;
/**
 * Sizes in video px, so the linework keeps its size against the robot at any window size: the stroke and its dark
 * edge, a veto mark's radius and its gap past the tip, a kept tip, the imagined dot, the gripper's dot, how far the pick
 * ring grows, the burst's stroke, and the outlines of tips, dots, the ring and the gripper's dot. Below MIN_SCALE
 * screen px per video px (phones) they stop shrinking.
 */
const SIZE = {
  line: 3.9, edge: 6.7, mark: 13.7, markGap: 3.4, tip: 4.5, dot: 3.2, org: 4.5, ring: 12.5, burst: 2.6,
  tipStroke: 1.3, dotStroke: 1, selStroke: 2.1, orgStroke: 1.4,
};
const MIN_SCALE = 0.4;
/** The other kept reaches fan a little wider than vlaFan draws them, so their tips do not pile up. */
const KEPT_SPREAD = 1.8;
/** Least angle between a vetoed reach and the picked one's heading. */
const VETO_CLEAR = (30 * Math.PI) / 180;
const GREY = [['0%', '#626970'], ['42%', '#969da3'], ['80%', '#c7ccd0'], ['100%', '#edf0f2']];
const GREEN = [['0%', '#1f7a5f'], ['42%', '#0f9469'], ['80%', '#2fcb93'], ['100%', '#b4f7cf']];
const RED = [['0%', '#a03a42'], ['42%', '#d44c56'], ['80%', '#f06a73'], ['100%', '#ffc2c4']];
/** Where each phase of steps.js starts, and how long it lasts, in ms after a moment starts. */
const AT = {};
PHASES.reduce((t, [name, d]) => { AT[name] = t; AT[`${name}Dur`] = d; return t + d; }, 0);
/** When each part of a decision happens, in ms after its moment starts; the video holds from propose until exec. */
export const TL = {
  propose: AT.propose, proposeDur: 300, stagger: 22,
  imagine: AT.score + 20, imagineDur: 560,
  veto: AT.veto + 40, vetoGap: 120,
  keep: AT.sample + 80, pick: AT.sample + DRAW_AT * AT.sampleDur,
  exec: AT.execute,
};
/** The tracked path covers this many video seconds after its step; the picked line is gone a little after. */
const PATH_S = 3, GONE_S = 3.1;
/** Video seconds that play before the hold (the `slow` phase at 1.25×): a moment starts this early, so the held frame
 *  is the step's own frame, where the drawn paths start. */
const LEAD_S = (AT.slowDur / 1000) * 1.25;
let gradientSequence = 0;

const clamp = (v) => Math.min(1, Math.max(0, v));
const ramp = (ms, at, dur) => clamp((ms - at) / dur);
const smooth = (u) => u * u * (3 - 2 * u);
const outCubic = (u) => 1 - (1 - u) ** 3;
const outBack = (u) => { const c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * (u - 1) ** 3 + c1 * (u - 1) ** 2; };
const f2 = (v) => v.toFixed(2);
const f3 = (v) => String(Math.round(v * 1000) / 1000);

function svgEl(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}

/** Screen px per video px for the linework's sizes. */
export const sizeScale = (tf) => Math.max(tf.scale, MIN_SCALE);

/**
 * One decision's candidates in screen px: the fan of geometry.js, whose vetoed reaches head for the wrong things in
 * the scene the step lists, with the other kept reaches spread a little wider and the picked one the gripper's real
 * path, which fitting never reshapes. Lines keep clear of the boxes in `avoid` and leave room for marks of size `k`.
 */
export function fanLines(s, r, tf, box, avoid, k) {
  const raw = vlaFan(s.origin, s.target, r.rank, r.chosen, s.modes, { minLen: 150, keep: 4, lines: DRAWN });
  if (s.trackedPath) raw[r.chosen] = s.trackedPath.map((p) => [...p]);
  const [gx, gy] = s.origin, head = Math.atan2(s.target[1] - gy, s.target[0] - gx);
  const offOf = (i) => { const e = raw[i].at(-1), d = Math.atan2(e[1] - gy, e[0] - gx) - head; return Math.atan2(Math.sin(d), Math.cos(d)); };
  const turnBy = (i, a) => {
    const c = Math.cos(a), n = Math.sin(a);
    raw[i] = raw[i].map(([x, y]) => [gx + (x - gx) * c - (y - gy) * n, gy + (x - gx) * n + (y - gy) * c]);
  };
  for (const i of r.kept) if (i !== r.chosen && raw[i]) turnBy(i, offOf(i) * (KEPT_SPREAD - 1));
  // a vetoed reach heading the picked one's way would read as the picked line running on: turn it clear of the kept
  for (const i of r.vetoed) {
    if (!raw[i]) continue;
    const off = offOf(i);
    if (Math.abs(off) < VETO_CLEAR) turnBy(i, (off < 0 ? -1 : 1) * VETO_CLEAR - off);
  }
  const markR = SIZE.mark * k, inset = 2 * markR + 8;
  const lines = screenFlow(raw, s.origin, r.chosen, tf, box, {
    minScreen: 0, inset: [inset, inset, inset, inset], avoid, spaced: r.vetoed, gap: 2 * markR + 12 * k, markGap: markR + SIZE.markGap * k,
  });
  if (s.trackedPath) lines[r.chosen] = s.trackedPath.map(([x, y]) => [tf.dx + x * tf.scale, tf.dy + y * tf.scale]);
  // a vetoed reach the text squeezed to a stub would put its mark on the words: leave it out
  const len = (pts) => pts.slice(1).reduce((a, p, j) => a + Math.hypot(p[0] - pts[j][0], p[1] - pts[j][1]), 0);
  for (const i of r.vetoed) if (lines[i] && raw[i] && len(lines[i]) < 0.45 * len(raw[i]) * tf.scale) lines[i] = null;
  return lines;
}

/**
 * Draw one decision into `layer`: per candidate a dark edge, a grey stroke with its green (kept) or red (vetoed) tone
 * over it, and a dot that runs along it while it is imagined; a tip on each kept end; past each vetoed tip the logo's
 * slashed O with a burst; a ring for the pick; the gripper's dot. `lines` are in screen px (null for one not drawn) and
 * `k` is screen px per video px. Returns handles for paintFan.
 */
export function buildFan(layer, s, r, lines, k, tf) {
  const px = (v) => v * k;
  const o = [tf.dx + s.origin[0] * tf.scale, tf.dy + s.origin[1] * tf.scale];
  const drawn = lines.map((pts, i) => (pts ? i : -1)).filter((i) => i >= 0);
  const angle = (i) => { const e = lines[i].at(-1); return Math.atan2(e[1] - o[1], e[0] - o[0]); };
  const sprout = [...drawn].sort((p, q) => angle(p) - angle(q)); // the fan opens in a sweep
  const vetoOrder = drawn.filter((i) => !r.kept.includes(i)).sort((p, q) => r.rank[q] - r.rank[p]); // worst first
  const g = svgEl('g', { class: 'step' }, layer), defs = svgEl('defs', {}, g);
  const L = {};
  for (const i of [...vetoOrder, ...drawn.filter((j) => r.kept.includes(j) && j !== r.chosen), r.chosen]) {
    const pts = lines[i], end = pts.at(-1), kept = r.kept.includes(i);
    const grad = (stops) => {
      const id = `hero-trajectory-${gradientSequence++}`;
      const lg = svgEl('linearGradient', { id, gradientUnits: 'userSpaceOnUse', x1: f2(o[0]), y1: f2(o[1]), x2: f2(end[0]), y2: f2(end[1]) }, defs);
      for (const [offset, color] of stops) svgEl('stop', { offset, 'stop-color': color }, lg);
      return `url(#${id})`;
    };
    const d = flowPath(pts), lg = svgEl('g', {}, g);
    const ol = svgEl('path', { class: 'ol', d, pathLength: 1, 'stroke-width': f2(px(SIZE.edge)) }, lg);
    const base = svgEl('path', { class: 'arcl', d, pathLength: 1, stroke: grad(GREY), 'stroke-width': f2(px(SIZE.line)) }, lg);
    const tone = svgEl('path', { class: 'arcl', d, pathLength: 1, stroke: grad(kept ? GREEN : RED), 'stroke-width': f2(px(SIZE.line)) }, lg);
    const tip = kept ? svgEl('circle', { class: 'tip', cx: f2(end[0]), cy: f2(end[1]), r: 0, 'stroke-width': f2(px(SIZE.tipStroke)) }, lg) : null;
    const cum = [0]; // length along the line, for the dot that runs out along it while it is imagined
    for (let j = 1; j < pts.length; j++) cum.push(cum[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]));
    L[i] = { pts, cum, kept, lg, ol, base, tone, tip, vetoIdx: vetoOrder.indexOf(i), sproutIdx: sprout.indexOf(i) };
  }
  for (const i of vetoOrder) { // a mark just past every vetoed tip, along the way the line arrives
    const h = L[i], e = h.pts.at(-1), [dx, dy] = endDirection(h.pts), gap = px(SIZE.mark + SIZE.markGap);
    h.at = [e[0] + dx * gap, e[1] + dy * gap];
    h.burst = svgEl('circle', { class: 'burst', cx: f2(h.at[0]), cy: f2(h.at[1]), r: 0, 'stroke-width': f2(px(SIZE.burst)) }, g);
    h.mark = svgEl('g', { class: 'mk' }, g);
    appendVetoGlyph(h.mark, px(SIZE.mark));
  }
  for (const i of drawn) L[i].dot = svgEl('circle', { class: 'dot', r: f2(px(SIZE.dot)), 'stroke-width': f2(px(SIZE.dotStroke)) }, g);
  const target = lines[r.chosen].at(-1);
  const sel = svgEl('circle', { class: 'sel', cx: f2(target[0]), cy: f2(target[1]), r: 0, 'stroke-width': f2(px(SIZE.selStroke)) }, g);
  const org = svgEl('circle', { class: 'org', cx: f2(o[0]), cy: f2(o[1]), r: f2(px(SIZE.org)), 'stroke-width': f2(px(SIZE.orgStroke)) }, g);
  return { s, r, L, drawn, sel, org, track: s.trackedPath ? lines[r.chosen] : null, k };
}

function pointAt(h, p) {
  const want = clamp(p) * h.cum.at(-1);
  let j = 1;
  while (j < h.cum.length - 1 && h.cum[j] < want) j++;
  const span = h.cum[j] - h.cum[j - 1] || 1, u = (want - h.cum[j - 1]) / span;
  return [h.pts[j - 1][0] + (h.pts[j][0] - h.pts[j - 1][0]) * u, h.pts[j - 1][1] + (h.pts[j][1] - h.pts[j - 1][1]) * u];
}

/**
 * The look of a decision `ms` after its moment started, with the video at `srcT` s. The lines sprout in a sweep, a dot
 * runs out along each while it is imagined, the vetoed are marked worst first, the kept turn green and one is picked.
 * Once the robot moves the others go, and the picked line is used up from the gripper's end at the gripper's pace.
 */
export function paintFan(h, ms, srcT) {
  const { s, r, L, k } = h;
  const px = (v) => v * k;
  const running = ms >= TL.exec;
  for (const i of h.drawn) {
    const c = L[i];
    const shown = outCubic(ramp(ms, TL.propose + c.sproutIdx * TL.stagger, TL.proposeDur));
    c.lg.style.display = shown > 0 ? '' : 'none';
    for (const p of [c.ol, c.base, c.tone]) p.style.strokeDashoffset = f3(1 - shown);
    const judged = c.kept ? TL.keep : TL.veto + c.vetoIdx * TL.vetoGap; // when this line learns its fate
    c.tone.style.opacity = f3(smooth(ramp(ms, judged, c.kept ? 180 : 120)));
    let alpha;
    if (i === r.chosen) alpha = 1;
    else if (c.kept) alpha = (1 - 0.72 * smooth(ramp(ms, TL.pick + 100, 260))) * (1 - ramp(ms, TL.exec, 280));
    else alpha = 1 - smooth(ramp(ms, TL.exec + 60, 340)); // the vetoed stay, marked, until the robot moves
    c.lg.style.opacity = f3(alpha);
    if (c.tip) c.tip.setAttribute('r', f2(px(SIZE.tip) * (ms >= judged ? outBack(ramp(ms, judged, 260)) : 0)));
    if (c.mark) {
      const u = ramp(ms, judged, 260), b = ramp(ms, judged, 380);
      c.mark.setAttribute('transform', `translate(${f2(c.at[0])} ${f2(c.at[1])}) scale(${u > 0 ? f3(outBack(u)) : 0})`);
      c.mark.style.opacity = f3(ramp(ms, judged, 70) * alpha);
      c.burst.setAttribute('r', f2(px(SIZE.mark) * (0.7 + 1.5 * outCubic(b))));
      c.burst.style.opacity = f3(b > 0 && b < 1 ? 0.85 * (1 - b) : 0);
    }
    let dotAt = 1, dotOn = 0;
    const im = ramp(ms, TL.imagine, TL.imagineDur);
    if (im > 0 && ms < judged + 130) { dotAt = smooth(im); dotOn = ramp(ms, TL.imagine, 60) * (1 - ramp(ms, judged, 130)); }
    const [dx, dy] = pointAt(c, dotAt);
    c.dot.setAttribute('cx', f2(dx));
    c.dot.setAttribute('cy', f2(dy));
    c.dot.style.opacity = f3(dotOn * alpha);
  }
  const c = L[r.chosen];
  const picked = smooth(ramp(ms, TL.pick + 60, 260));
  c.tone.setAttribute('stroke-width', f2(px(SIZE.line * (1 + 0.32 * picked))));
  c.ol.setAttribute('stroke-width', f2(px(SIZE.edge * (1 + 0.22 * picked))));
  const ring = ramp(ms, TL.pick, 420);
  h.sel.setAttribute('r', f2(px(SIZE.tip + SIZE.ring * outCubic(ring))));
  h.sel.style.opacity = f3(ring > 0 && ring < 1 ? 0.95 * Math.sin(Math.PI * ring) ** 0.8 : 0);
  // the gripper's dot sits where the gripper is in the frame on screen, held or moving, and the picked line runs on
  // from there, so it is used up at the gripper's pace once the robot moves
  let here = c.pts[0], spent = 0;
  if (h.track) {
    const tp = h.track, f = clamp((srcT - s.t) / PATH_S) * (tp.length - 1);
    const j = Math.min(tp.length - 2, Math.floor(f)), u = f - j;
    here = [tp[j][0] + (tp[j + 1][0] - tp[j][0]) * u, tp[j][1] + (tp[j + 1][1] - tp[j][1]) * u];
    if (f > 0) {
      const d = flowPath([here, ...tp.slice(j + 1)]);
      for (const p of [c.ol, c.base, c.tone]) p.setAttribute('d', d);
    }
    if (running) spent = ramp(srcT, s.t + PATH_S - 0.4, GONE_S - PATH_S + 0.4);
  } else if (running) spent = ramp(ms, TL.exec + 1800, 400); // no recorded path: the pick fades once the robot is moving
  c.lg.style.opacity = f3(1 - spent);
  h.org.setAttribute('cx', f2(here[0]));
  h.org.setAttribute('cy', f2(here[1]));
  h.org.style.opacity = f3(ramp(ms, TL.propose, 90) * (1 - spent));
}

/**
 * Text boxes padded by up to `pad`, each pad cut short so the gripper at `o` stays outside it, and boxes the gripper
 * is over left out: the fitting in geometry.js stops avoiding words altogether once a line starts inside a box.
 */
function clearOf(boxes, o, pad) {
  return boxes.flatMap(([x, y, w, h]) => {
    const room = Math.max(x - o[0], o[0] - (x + w), y - o[1], o[1] - (y + h)) - 2;
    if (room <= 0) return [];
    const p = Math.min(pad, room);
    return [[x - p, y - p, w + 2 * p, h + 2 * p]];
  });
}

/** Text line boxes in the hero, in overlay px and padded by `pad`, so no stroke or mark is drawn across the words. */
function textBoxes(root, stage, pad) {
  const s = stage.getBoundingClientRect();
  const out = [];
  for (const block of root.querySelectorAll('.hero-text, .hero-foot')) {
    const walk = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n; n = walk.nextNode()) {
      const own = n.parentElement.getBoundingClientRect();
      if (!n.textContent.trim() || own.width <= 2 || own.height <= 2) continue; // visually hidden text
      const range = document.createRange();
      range.selectNodeContents(n);
      for (const b of range.getClientRects()) {
        if (b.width > 2 && b.height > 2) out.push([b.left - s.left - pad, b.top - s.top - pad, b.width + 2 * pad, b.height + 2 * pad]);
      }
    }
  }
  return out;
}

/**
 * Start the first-screen video before any data arrives: choose its size, wire the pause control, play unless the
 * page is still, and pause it while the hero is out of view. Returns the playback state the overlay reads:
 * `still` (no playback, so show one decision step) and `onStill` (called if playback fails later).
 */
export function startHeroVideo(root, { still = false, noAutoplay = false } = {}) {
  const video = root.querySelector('.hero-video');
  const pause = root.querySelector('button.pause');
  // `hold`: the overlay is holding the frame still; `userPaused`: the Pause button; `visible`: the hero is on screen.
  const state = { video, still: still || noAutoplay, onStill: null, hold: false, userPaused: false, visible: true, onChange: null };
  video.preload = state.still ? 'metadata' : 'auto'; // a still needs one frame, not the whole clip
  video.playbackRate = 1.25;
  video.src = window.innerWidth >= 900 ? video.dataset.hd : video.dataset.sd;
  if (state.still) {
    pause.hidden = true;
    return state;
  }
  const stop = () => {
    if (state.still) return;
    state.still = true;
    pause.hidden = true;
    state.onStill?.();
  };
  // A pause during loading aborts play(); only a refusal (autoplay blocked) means there is no playback.
  const play = () => video.play().catch((e) => { if (e.name !== 'AbortError') stop(); });
  state.running = () => !state.still && !state.userPaused && state.visible;
  // The video plays while the overlay runs and is not holding a frame; the overlay hears every change.
  state.sync = () => {
    if (state.still) return;
    if (state.running() && !state.hold) { if (video.paused) play(); } else if (!video.paused) video.pause();
    state.onChange?.();
  };
  pause.addEventListener('click', () => {
    state.userPaused = !state.userPaused;
    pause.textContent = state.userPaused ? 'Play' : 'Pause';
    pause.setAttribute('aria-pressed', String(state.userPaused));
    state.sync();
  });
  video.addEventListener('error', stop, { once: true });
  play();
  new IntersectionObserver(([e]) => {
    state.visible = e.isIntersecting;
    state.sync();
  }).observe(root);
  return state;
}

/** Draw the decision moments over the hero video started by startHeroVideo. */
export function initHero(root, data, state, { stepIndex = 0 } = {}) {
  const { video } = state;
  const stage = root.querySelector('.hero-stage');
  const svg = stage.querySelector('svg.overlay');
  const note = root.querySelector('.provenance');
  const layer = svgEl('g', { class: 'layer' }, svg);
  const [fw, fh] = data.frame_size;
  let tf = { scale: 1, dx: 0, dy: 0 };
  let box = [fw, fh];
  let shown = null; // { idx, s, h, ms, srcT, still }

  note.textContent = data.source === 'logged'
    ? 'Recorded action selection; paths illustrated. · 1.25× speed'
    : 'Illustrated action selection over a real VETO run. · 1.25× speed';

  function draw(idx) {
    layer.replaceChildren();
    const recorded = data.steps[idx];
    const s = { ...recorded, origin: recorded.illustrationOrigin ?? recorded.origin };
    const r = rankStep(s);
    const k = sizeScale(tf);
    const o = [tf.dx + s.origin[0] * tf.scale, tf.dy + s.origin[1] * tf.scale];
    const avoid = clearOf(textBoxes(root, stage, 0), o, (2 * SIZE.mark + SIZE.markGap) * k);
    const lines = fanLines(s, r, tf, box, avoid, k);
    shown = { idx, s, h: buildFan(layer, s, r, lines, k, tf), ms: 0, srcT: s.t, still: false };
  }
  function paint(ms, srcT) {
    if (!shown) return;
    Object.assign(shown, { ms, srcT });
    paintFan(shown.h, ms, srcT);
    if (shown.still) shown.h.sel.style.opacity = 0;
  }
  // While a decision is being made the footage dims a little, so the candidates stand out.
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
    tf.dx = 0; // Match the video’s left-centered crop, including when the stage extends past the viewport.
    box = [width, height];
    if (shown) {
      const { idx, ms, srcT, still } = shown;
      draw(idx);
      shown.still = still;
      paint(ms, srcT);
    }
  }
  fit();
  new ResizeObserver(fit).observe(stage);

  // A still shows one decision whole: the vetoed marked, the kept green, the picked one drawn.
  function showStill(idx) {
    root.classList.add('still');
    video.pause();
    dim(null);
    const seek = () => { video.currentTime = data.steps[idx].t; };
    if (video.readyState >= 1) seek();
    else video.addEventListener('loadedmetadata', seek, { once: true });
    draw(idx);
    shown.still = true;
    paint(TL.exec - 1, data.steps[idx].t);
  }
  if (state.still) {
    showStill(Math.min(Math.max(0, stepIndex), data.steps.length - 1));
    return;
  }
  state.onStill = () => showStill(0);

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
    if (!state.running() || root.classList.contains('still')) {
      looping = false; // nothing moves while paused or off screen; onChange restarts the loop
      return;
    }
    const t = video.currentTime;
    prevT = wrapPrev(prevT, t);
    if (prevT === -1 && start !== null) {
      clear();
      start = null;
      setHold(false);
      video.playbackRate = 1.25;
    }
    if (start === null) {
      const i = dueStep(data.steps, prevT + LEAD_S, t + LEAD_S);
      if (i >= 0) {
        draw(i);
        start = now;
      }
      else {
        video.playbackRate = 1.25;
      }
    }
    if (start !== null) {
      const ms = now - start;
      const { phase, p } = phaseAt(ms);
      paint(ms, t);
      dim(ms);
      const rate = rateAt(phase, p);
      setHold(rate === 0); // the frame holds still while the candidates are proposed, imagined, vetoed and picked
      if (rate > 0) video.playbackRate = rate;
      // done once the picked line is used up (or, if the video stalls, a few seconds after the robot set off)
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
  // Pausing (the button, or scrolling away) stops the moment's clock; resuming picks it up where it was.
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
}
