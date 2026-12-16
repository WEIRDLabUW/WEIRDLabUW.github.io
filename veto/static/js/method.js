import { appendVetoGlyph } from './lib/veto_marker.js';
// Method figure, in the two phases of the paper's figure: pre-training, then adaptation (one VETO decision step and
// the two separate updates after it). Each phase is its own titled scene. The same drawing is laid
// out wide for desktops and tall for phones, and plays as a loop the reader can pause or step through.
import { METHOD_STEPS, PHASES, phaseOf, LEAD_T, REWARDS, K, H, ranks, pickedRank, advance, lerp, seg, ease, bell } from './lib/method_steps.js?v=20261122b';
import { cubicChain } from './lib/geometry.js';

const NS = 'http://www.w3.org/2000/svg';
const FRAMES = [0, 1, 2, 3, 4, 5].map((i) => `static/img/method/f${i}.webp`);
const PROGRESS = [0.12, 0.3, 0.46, 0.64, 0.82, 0.94]; // the reward model's reading for each frame
const RANK = ranks(REWARDS);
const GREEN = '#0e7e33';
const INK = '#141414';
const INK2 = '#555555';

// Every candidate branches from the same encoded state and stays aligned with its predicted score.
export const WIDE = {
  vb: [1000, 392], vbY: 0, phase: { x: 4, y: 9, w: 992, h: 379, title: 26 },
  cam: { x: 24, y: 44, w: 126, h: 71 }, camToPol: 'M87 117V169',
  pol: { x: 24, y: 172, w: 126, h: 64 }, polLab: [87, 210],
  wm: { x: 214, y: 24, w: 366, h: 268 }, wmTitle: [232, 54],
  camToLatent: 'M150 80C204 80 206 156 245 173',
  chunk: 'M150 204C196 204 208 176 245 176',
  latent: { x: 238, y: 66, w: 230, h: 190 }, latentLab: [250, 84], origin: [250, 176], zLab: [258, 164],
  row0: 104, rowDY: 20, barX: 480, unit: 24, eq: 46,
  heads: { y: 88, R: 480 }, axis: { lab: 280 },
  bracket: [584, 592], sampleLab: [584, 78],
  conn: 'M592 124H662', dot: [670, 124], pickLab: [626, 116, 'middle'], toEnv: 'M677 124H708', pickTok: [[670, 124], [712, 124]],
  env: { x: 712, y: 84, w: 140, h: 79 }, envLab: [712, 188, 'start'],
  toRM: 'M854 123.5H898', gauge: { cx: 930, cy: 123.5, r: 26 }, frameTok: [[854, 123.5], [898, 123.5]],
  buf: { cx: 930, cy: 304, rx: 30, ry: 8, h: 42 }, toBuf: 'M930 157V294', bufLab: [930, 378, 'middle'], rTok: [[930, 157], [930, 294]],
  laneWM: 'M898 316H404V297', laneWMLab: { x: 420, y: 308 },
  laneRL: 'M898 338H87V241', laneRLLab: { x: 120, y: 360 },
};
export const TALL = {
  vb: [360, 624], vbY: -24, phase: { x: 3, y: -15, w: 354, h: 612, title: 20 },
  cam: { x: 224, y: 4, w: 120, h: 68 }, camToPol: 'M222 40H166',
  pol: { x: 44, y: 16, w: 120, h: 48 }, polLab: [104, 46],
  wm: { x: 30, y: 100, w: 326, h: 256 }, wmTitle: [68, 122],
  camToLatent: 'M284 72V140H60V238',
  chunk: 'M104 64C104 88 46 86 46 138V217Q46 244 55 244',
  latent: { x: 52, y: 150, w: 156, h: 177 }, latentLab: [68, 165], origin: [60, 244], zLab: [68, 232],
  row0: 180, rowDY: 19, barX: 214, unit: 18, eq: 34,
  heads: { y: 164, R: 214 }, axis: { lab: 316 },
  bracket: [300, 308], sampleLab: [218, 315],
  conn: 'M308 199H340V284', dot: [340, 290], pickLab: [328, 294, 'end'], toEnv: 'M340 297V366H290V374', pickTok: [[340, 290], [340, 366], [290, 366], [290, 378]],
  env: { x: 230, y: 378, w: 120, h: 68 }, envLab: [290, 466, 'middle'],
  toRM: 'M228 412H190', gauge: { cx: 162, cy: 414, r: 20 }, frameTok: [[222, 412], [194, 412]],
  buf: { cx: 162, cy: 490, rx: 26, ry: 7, h: 36 }, toBuf: 'M162 442V478', bufLab: [196, 500, 'start'], rTok: [[162, 442], [162, 478]],
  laneWM: 'M136 506H70V360', laneWMLab: { x: 62, y: 433, rotate: true },
  laneRL: 'M162 534V590H14V40H42', laneRLLab: { x: 24, y: 582 },
};

function el(tag, attrs, parent) {
  const n = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (parent) parent.append(n);
  return n;
}
// "WM_φ" sets φ as a subscript.
function label(parent, x, y, cls, str, anchor) {
  const node = el('text', { x, y, class: cls, ...(anchor && anchor !== 'start' ? { 'text-anchor': anchor } : {}) }, parent);
  let shifted = false;
  str.split(/_(\S+?)(?=\s|$)/).forEach((part, i) => {
    if (!part) return;
    const attrs = {};
    if (i % 2) { attrs.dy = 4; attrs['font-size'] = '0.72em'; shifted = true; } else if (shifted) { attrs.dy = -4; shifted = false; }
    el('tspan', attrs, node).textContent = part;
  });
  return node;
}
function ban(parent, x, y, r) {
  const g = el('g', { class: 'ban', transform: `translate(${x} ${y})` }, parent);
  appendVetoGlyph(g, r);
  return g;
}
// The point a fraction p of the way along a polyline.
function along(pts, p) {
  const lens = pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
  let d = p * lens.reduce((a, b) => a + b, 0);
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] ? Math.min(1, d / lens[i]) : 0;
      return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)];
    }
    d -= lens[i];
  }
  return pts[pts.length - 1];
}
const show = (node, on) => { node.style.display = on ? '' : 'none'; };
const move = (node, [x, y]) => node.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)})`);
const setHref = (img, href) => { if (img.getAttribute('href') !== href) img.setAttribute('href', href); };

// Schematic latent-state rollouts: smooth shared initial motion, then distinct winding futures.
function distribution(L) {
  const [ox, oy] = L.origin;
  const dx = L.latent.x + L.latent.w - 12 - ox;
  return REWARDS.map((_, i) => {
    const dy = L.row0 + i * L.rowDY - oy;
    const bend = [-11, 9, -8, 12, -9, 10][i];
    const at = t => [ox + dx * t,
      oy + dy * (2.6 * t * t - 1.6 * t * t * t) + bend * Math.sin(Math.PI * t) ** 2 * Math.sin(2 * Math.PI * t)];
    const slope = t => [dx, dy * (5.2 * t - 4.8 * t * t) + bend * (
      2 * Math.PI * Math.sin(Math.PI * t) * Math.cos(Math.PI * t) * Math.sin(2 * Math.PI * t)
      + 2 * Math.PI * Math.sin(Math.PI * t) ** 2 * Math.cos(2 * Math.PI * t))];
    const n = 8;
    return cubicChain(Array.from({ length: n }, (_, j) => {
      const a = at(j / n), b = at((j + 1) / n), da = slope(j / n), db = slope((j + 1) / n);
      return [a, a.map((v, k) => v + da[k] / (3 * n)), b.map((v, k) => v - db[k] / (3 * n)), b];
    }));
  });
}

export function buildFigure(svg, L, uid) {
  svg.setAttribute('viewBox', `0 ${L.vbY} ${L.vb[0]} ${L.vb[1]}`);
  const rowY = (r) => L.row0 + r * L.rowDY;
  const defs = el('defs', {}, svg);
  const arrow = (id, fill) => {
    const m = el('marker', { id, viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
    el('path', { d: 'M0 0L10 5L0 10z', fill }, m);
  };
  arrow(`${uid}-arr`, INK);
  arrow(`${uid}-arr-g`, GREEN);
  const direction = el('marker', { id: `${uid}-latent-arrow`, viewBox: '0 0 10 10', refX: 8, refY: 5, markerWidth: 5, markerHeight: 5, markerUnits: 'userSpaceOnUse', orient: 'auto' }, defs);
  el('path', { d: 'M1 1L9 5L1 9', fill: 'none', stroke: 'context-stroke', 'stroke-width': 1.5 }, direction);
  const A = `url(#${uid}-arr)`;
  const clip = (id, b) => { const c = el('clipPath', { id }, defs); el('rect', { x: b.x, y: b.y, width: b.w, height: b.h, rx: 4 }, c); };
  clip(`${uid}-cam`, L.cam);
  clip(`${uid}-env`, L.env);
  const image = (b, clipId, parent) => el('image', { x: b.x, y: b.y, width: b.w, height: b.h, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${clipId})` }, parent);

  const onlineG = el('g', { class: 'online-layout' }, svg);
  const worldG = el('g', { class: 'world-layout' }, svg);
  const rewardG = el('g', { class: 'reward-layout' }, svg);
  const bufferG = el('g', { class: 'buffer-layout' }, svg);
  // The top-K bracket and the draw sit above the world model: on the tall layout they are drawn inside its box.
  const pickG = el('g', { class: 'pick-layout' }, svg);

  // camera image and policy
  const cam = image(L.cam, `${uid}-cam`, onlineG);
  const camEdge = el('rect', { class: 'frame', x: L.cam.x, y: L.cam.y, width: L.cam.w, height: L.cam.h, rx: 4 }, onlineG);
  el('path', { class: 'flow', d: L.camToPol, 'marker-end': A }, onlineG);
  const pol = el('rect', { class: 'box learner', x: L.pol.x, y: L.pol.y, width: L.pol.w, height: L.pol.h, rx: 6 }, onlineG);
  label(onlineG, L.polLab[0], L.polLab[1], 'lab', 'Policy π_RL', 'middle');

  // world model: a shared z0, a fan of action-conditioned latent rollouts, then reward sums
  const wm = el('rect', { class: 'box learner', x: L.wm.x, y: L.wm.y, width: L.wm.w, height: L.wm.h, rx: 6 }, worldG);
  const worldTitle = label(worldG, L.wmTitle[0], L.wmTitle[1], 'lab', 'World model WM_φ');
  const worldDetails = el('g', { class: 'world-details' }, worldG);
  el('rect', { class: 'latent-space', x: L.latent.x, y: L.latent.y, width: L.latent.w, height: L.latent.h, rx: 5 }, worldDetails);
  for (let i = 1; i < 5; i++) {
    const x = L.latent.x + L.latent.w * i / 5;
    el('line', { class: 'latent-grid', x1: x, x2: x, y1: L.latent.y + 30, y2: L.latent.y + L.latent.h - 8 }, worldDetails);
  }
  for (let i = 1; i < 4; i++) {
    const y = L.latent.y + 30 + (L.latent.h - 38) * i / 4;
    el('line', { class: 'latent-grid', x1: L.latent.x + 8, x2: L.latent.x + L.latent.w - 8, y1: y, y2: y }, worldDetails);
  }
  label(worldDetails, L.latentLab[0], L.latentLab[1], 'latent-label', 'Latent space');
  const imageArrow = el('path', { class: 'flow', d: L.camToLatent, 'marker-end': A }, worldDetails);
  const chunkArrow = el('path', { class: 'flow', d: L.chunk, 'marker-end': A, pathLength: 1, 'stroke-dasharray': 1 }, worldDetails);
  const origin = el('circle', { class: 'z-origin', cx: L.origin[0], cy: L.origin[1], r: 4 }, worldDetails);
  const zLab = label(worldDetails, L.zLab[0], L.zLab[1], 'tiny', 'z_0');
  const RLab = label(worldDetails, L.heads.R, L.heads.y, 'tiny', 'R̂');
  label(worldDetails, L.latent.x + L.latent.w / 2, L.axis.lab, 'tiny', 'Imagined trajectories', 'middle');

  const rows = REWARDS.map((rw, i) => {
    const y = rowY(i);
    const g = el('g', { class: 'mrow' }, worldDetails);
    const rollout = el('g', { class: 'rollout' }, g);
    const guide = el('path', { class: 'rollout-guide' }, rollout);
    const chain = el('path', { class: 'chain', 'marker-end': `url(#${uid}-latent-arrow)` }, rollout);
    // Consistent marks distinguish predicted states from the continuous rollout.
    const dots = rw.map((_, h) => el('circle', { class: 'zdot', r: 2.3 }, rollout));
    const tip = el('circle', { class: 'rollout-tip', r: 3.2 }, rollout);
    const ticks = rw.map(() => el('rect', { class: 'tick step-reward', width: 4, height: 0 }, rollout));
    const ghosts = rw.map(() => el('rect', { class: 'tick reward-transfer', width: 4, height: 0 }, g));
    const len = rw.reduce((sum, r) => sum + r * L.unit, 0);
    const score = el('g', { class: 'score-bar', x: L.barX, y: y - 3, width: 0 }, g);
    let scoreOffset = 0;
    const segments = rw.map(reward => {
      const width = reward * L.unit;
      const rect = el('rect', { class: 'reward-segment', x: L.barX + scoreOffset, y: y - 3, width: Math.max(0, width - 1), height: 6 }, score);
      scoreOffset += width;
      return rect;
    });
    const scoreLink = el('path', { class: 'score-link', d: `M${L.latent.x + L.latent.w - 8} ${y}H${L.barX - 4}` }, rollout);
    const kept = RANK[i] < K;
    const veto = kept ? null : ban(rollout, 0, 0, 3.5);
    const box = kept ? el('rect', { class: 'pickbox', x: L.barX - 4, y: y - 7, width: len + 8, height: 14, rx: 2 }, g) : null;
    return { i, y, rank: RANK[i], kept, rw, g, rollout, guide, chain, dots, tip, ticks, ghosts, score, segments, scoreLink, len, veto, box };
  });

  // the veto column and the draw
  const bracket = el('path', { class: 'bracket', d: `M${L.bracket[0]} ${rowY(0) - 7}h8v${(K - 1) * L.rowDY + 14}h-8` }, pickG);
  const sampling = el('g', { class: 'sampling-rule' }, pickG);
  // the draw among the kept K, in math notation: Unif(top-K)
  const rule = label(sampling, L.sampleLab[0], L.sampleLab[1], 'tiny sample-rule', 'Unif(top-');
  el('tspan', { 'font-style': 'italic' }, rule).textContent = 'K';
  el('tspan', {}, rule).textContent = ')';
  const conn = el('path', { class: 'flow', d: L.conn }, pickG);
  const pickLab = label(pickG, L.pickLab[0], L.pickLab[1], 'tiny', 'a*', L.pickLab[2]);
  const dot = el('circle', { class: 'sel', cx: L.dot[0], cy: L.dot[1], r: 6 }, pickG);
  el('path', { class: 'flow', d: L.toEnv, 'marker-end': A }, pickG);

  // the environment, or offline data while pre-training
  const envG = el('g', {}, onlineG);
  const envA = image(L.env, `${uid}-env`, envG);
  const envB = image(L.env, `${uid}-env`, envG);
  el('rect', { class: 'frame', x: L.env.x, y: L.env.y, width: L.env.w, height: L.env.h, rx: 4 }, envG);
  label(envG, L.envLab[0], L.envLab[1], 'lab', 'environment', L.envLab[2]);
  const demos = el('g', {}, svg);
  const dw = L.env.w - 20;
  const dh = L.env.h - 16;
  [[20, 0, 4], [10, 8, 2], [0, 16, 0]].forEach(([dx, dy, f]) => {
    el('image', { x: L.env.x + dx, y: L.env.y + dy, width: dw, height: dh, preserveAspectRatio: 'xMidYMid slice', href: FRAMES[f] }, demos);
    el('rect', { class: 'frame', x: L.env.x + dx, y: L.env.y + dy, width: dw, height: dh }, demos);
  });
  const offlineTitle = label(demos, L.env.x + L.env.w / 2, L.envLab[1], 'lab', 'Offline dataset', 'middle');

  // Robometer stays steady while a progress ring scores each incoming observation. No label: only its logo links to
  // the project; the ring around it is not part of the link.
  const rewardLink = el('a', { href: 'https://robometer.github.io/', target: '_blank', rel: 'noopener noreferrer', 'aria-label': 'Robometer reward model project' }, rewardG);
  el('title', {}, rewardLink).textContent = 'Robometer reward model';
  el('path', { class: 'flow', d: L.toRM, 'marker-end': A }, onlineG);
  const { cx, cy, r: gr } = L.gauge;
  el('image', { href: 'static/img/method/robometer-logo.png', x: cx - gr, y: cy - gr, width: gr * 2, height: gr * 2 }, rewardLink);
  el('circle', { class: 'reward-ring-track', cx, cy, r: gr + 4 }, rewardG);
  const rewardRing = el('circle', { class: 'reward-ring', cx, cy, r: gr + 4, pathLength: 1, transform: `rotate(-90 ${cx} ${cy})` }, rewardG);
  const rewardPulse = el('circle', { class: 'reward-pulse', cx, cy, r: gr + 4 }, rewardG);

  // replay buffer, drawn as the usual database cylinder
  el('path', { class: 'flow', d: L.toBuf, 'marker-end': A }, onlineG);
  const B = L.buf;
  const buf = el('g', {}, bufferG);
  el('path', { class: 'buf', d: `M${B.cx - B.rx} ${B.cy}V${B.cy + B.h}A${B.rx} ${B.ry} 0 0 0 ${B.cx + B.rx} ${B.cy + B.h}V${B.cy}` }, buf);
  el('ellipse', { class: 'buf', cx: B.cx, cy: B.cy, rx: B.rx, ry: B.ry }, buf);
  const third = B.h / 3;
  el('path', { class: 'buf-in', d: `M${B.cx - B.rx} ${B.cy + third}A${B.rx} ${B.ry} 0 0 0 ${B.cx + B.rx} ${B.cy + third}M${B.cx - B.rx} ${B.cy + 2 * third}A${B.rx} ${B.ry} 0 0 0 ${B.cx + B.rx} ${B.cy + 2 * third}` }, buf);
  const bufferTitle = label(bufferG, L.bufLab[0], L.bufLab[1], 'lab', 'replay buffer', L.bufLab[2]);

  // the two separate updates from the buffer
  const laneWM = el('path', { class: 'lane-wm', d: L.laneWM, 'marker-end': `url(#${uid}-arr-g)` }, onlineG);
  const wmLab = label(onlineG, L.laneWMLab.x, L.laneWMLab.y, 'note training-label', 'supervised regression', L.laneWMLab.rotate ? 'middle' : 'start');
  if (L.laneWMLab.rotate) wmLab.setAttribute('transform', `rotate(-90 ${L.laneWMLab.x} ${L.laneWMLab.y})`);
  const laneRL = el('path', { class: 'lane-rl', d: L.laneRL, 'marker-end': A }, onlineG);
  const rlLab = label(onlineG, L.laneRLLab.x, L.laneRLLab.y, 'note training-label', 'off-policy RL');

  // moving tokens
  const pickTok = el('circle', { class: 'tok', r: 5 }, pickG);
  const frameTok = el('rect', { class: 'tok-frame', x: -7, y: -4.5, width: 14, height: 9, rx: 1.5 }, onlineG);
  const rTok = el('g', {}, onlineG);
  el('circle', { class: 'tok-r', r: 9 }, rTok);
  el('text', { class: 'tok-rt', 'text-anchor': 'middle', y: 4 }, rTok).textContent = 'r';

  // Offline observations/actions and task-reward supervision are parallel inputs.
  // The reward model supplies labels; it is not an intermediate optimizer step.
  const tall = L === TALL;
  const preLayout = tall
    ? { data: [42, 70], reward: [250, 104], model: [60, 340, 240, 110],
        funnel: [180,190,140,105,20],
        caption: [180,490], rewardLab: [250, 166] }
    // wide: drawn large across the frame, not as a small island in its middle
    : { data: [250, 60], reward: [690, 104.5], model: [325, 284, 350, 64],
        funnel: [500,222,270,40,15],
        caption: [500,372], rewardLab: [690, 174] };
  const inputScale = tall ? 1.12 : 1.5;
  const preFlow = el('g', { class: 'pretrain-flow' }, svg);
  const [funnelX, funnelY, mouth, taper, neck] = preLayout.funnel;
  const funnel = el('path', { class: 'distillation-funnel', d: `M${funnelX - mouth} ${funnelY}H${funnelX + mouth}L${funnelX + 12} ${funnelY + taper}V${funnelY + taper + neck}H${funnelX - 12}V${funnelY + taper}Z` }, preFlow);
  const preLabel = label(preFlow, ...preLayout.caption, 'note training-label', 'supervised regression', 'middle');
  // named as in the paper; on the tall layout the name takes two lines to stay clear of the dataset's
  (tall ? ['Generalist', 'reward model'] : ['Generalist reward model']).forEach((line, i, all) =>
    label(preFlow, preLayout.rewardLab[0], preLayout.rewardLab[1] - (all.length - 1 - i) * 17, 'lab', line, 'middle'));
  // each supervision stream starts just under its input: below the data's label, and below Robometer's ring
  const sources = tall ? [180, 180] : [
    preLayout.data[1] + L.env.h / 2 + (L.envLab[1] - L.env.y - L.env.h / 2) * inputScale + 10,
    preLayout.rewardLab[1] + 10,
  ];
  const joinY = funnelY + taper;
  const dataX = preLayout.data[0] + L.env.w / 2;
  const rewardX = preLayout.reward[0];
  const preStreams = [[dataX, sources[0]], [rewardX, sources[1]]].map(([x, y0]) => el('path', {
    class: 'pretrain-supervision',
    d: `M${x} ${y0}V${funnelY + 8}L${funnelX} ${joinY}V${preLayout.model[1] - 5}`,
    fill: 'none', stroke: GREEN, 'stroke-width': 1.6, 'stroke-dasharray': '5 5',
    'stroke-linecap': 'round'
  }, preFlow));


  const stepAt = (h) => 0.12 + h * 0.12; // when latent step h + 1 appears
  const flyAt = h => 0.56 + h * 0.08;
  let curveLoop = -1, curves;

  function render(s, t, loop) {
    if (curveLoop !== loop) { curves = distribution(L, loop); curveLoop = loop; }
    const at = (k) => (s > k ? 1 : s === k ? t : 0);
    const pre = at(0);
    // Two scenes: pre-training through all of step 0, adaptation from Propose on. Between them (Propose's negative
    // lead-in) the parts both scenes share travel to their new places: the world model and the reward model move
    // and resize, the pre-training inputs fade out first, and the rest of the adaptation scene fades in after.
    const lead = s === 0 ? 0 : t < 0 ? 1 - t / LEAD_T : 1;
    t = Math.max(0, t);
    const leaving = 1 - ease(seg(lead, 0, 0.3));
    const morph = ease(seg(lead, 0.12, 0.74));
    const intro = ease(seg(lead, 0.64, 1));
    const prop = at(1);
    const imag = at(2);
    const vet = at(3);
    const act = at(4);
    const looping = s >= 1;
    const cur = loop % FRAMES.length;
    const nxt = (loop + 1) % FRAMES.length;
    const chosen = pickedRank(loop);

    // propose: N chunks arrive, one row each
    setHref(cam, FRAMES[looping ? cur : 0]);
    cam.style.opacity = looping ? 1 : lerp(0.45, 1, morph);
    const camPulse = s === 1 ? bell(seg(t, 0, 0.5)) : 0;
    camEdge.style.stroke = camPulse > 0.05 ? GREEN : INK2;
    camEdge.style.strokeWidth = 1 + 1.6 * camPulse;
    const arrive = ease(seg(prop, 0.1, 0.6));
    chunkArrow.style.strokeDashoffset = 1 - arrive;
    chunkArrow.style.opacity = looping ? 1 : 0.25;
    origin.style.opacity = looping ? 0.3 + 0.7 * arrive : 0.3;

    // imagine: z0 enters, every row steps its latent state forward and predicts a reward per step, then sums them
    const zIn = looping ? 0.3 + 0.7 * seg(imag, 0, 0.08) : 0.3;
    imageArrow.style.opacity = zIn;
    zLab.style.opacity = zIn;
    RLab.style.opacity = looping ? 0.3 + 0.7 * seg(imag, 0.56, 0.68) : 0.3;
    const sorting = ease(seg(vet, 0, 0.35));
    const ranked = vet >= 0.42;
    const equal = ease(seg(vet, 0.58, 0.74));
    const pick = looping ? ease(seg(vet, 0.78, 0.9)) : 0;
    for (const row of rows) {
      const { y, rank, kept, rw, g, rollout, guide, chain, dots, tip, ticks, ghosts, score, segments, scoreLink, len, veto, box } = row;
      const dy = (rowY(rank) - y) * sorting;
      g.setAttribute('transform', `translate(0 ${dy})`);
      // Sort only the scores; compensate so imagined trajectories stay fixed.
      rollout.setAttribute('transform', `translate(0 ${-dy})`);
      const curve = curves[row.i];
      const states = rw.map((_, h) => curve.point((h + 1) / H));
      const end = states.at(-1);
      const reveal = looping ? seg(imag, 0, stepAt(H - 1)) : 0;
      guide.setAttribute('d', curve.path(1));
      guide.style.opacity = looping && !ranked ? 0.12 * seg(prop, 0.32 + row.i * 0.03, 0.58 + row.i * 0.03) : 0;
      chain.setAttribute('d', curve.path(reveal));
      chain.style.stroke = ranked && kept ? GREEN : INK;
      chain.style.strokeWidth = 1.5;
      const emphasis = 0.75;
      chain.style.opacity = looping && reveal > 0 ? (ranked ? (kept ? 0.85 : 0.12) : emphasis) : 0;
      const faded = ranked && !kept;
      dots.forEach((d, h) => {
        d.setAttribute('cx', states[h][0].toFixed(2));
        d.setAttribute('cy', states[h][1].toFixed(2));
        d.style.fill = ranked && kept ? GREEN : INK;
        d.style.opacity = looping && imag >= stepAt(h) ? (faded ? 0.15 : emphasis) : 0;
      });
      move(tip, curve.point(reveal));
      show(tip, s === 2 && reveal > 0 && reveal < 1);
      // Each state's discrete reward flies into the return sum after the rollout.
      let accumulated = 0, offset = 0;
      rw.forEach((reward, h) => {
        const [sx, sy] = states[h];
        const height = 12 * reward;
        const grow = looping ? ease(seg(imag, stepAt(h), stepAt(h) + 0.06)) : 0;
        const flight = seg(imag, flyAt(h), flyAt(h) + 0.1);
        const tk = ticks[h], ghost = ghosts[h];
        tk.setAttribute('x', sx - 2);
        tk.setAttribute('y', sy - 5 - height * grow);
        tk.setAttribute('height', height * grow);
        tk.style.opacity = looping && flight === 0 ? emphasis * grow : 0;
        show(ghost, s === 2 && flight > 0 && flight < 1);
        const e = ease(flight), width = reward * L.unit;
        ghost.setAttribute('x', lerp(sx - 2, L.barX + offset, e));
        ghost.setAttribute('y', lerp(sy - 5 - height, y - 3, e));
        ghost.setAttribute('width', lerp(4, Math.max(0, width - 1), e));
        show(segments[h], looping && flight >= 1);
        ghost.setAttribute('height', lerp(height, 6, e));
        if (flight >= 1) accumulated += width;
        offset += width;
      });
      const scoreProgress = seg(imag, flyAt(0), flyAt(H - 1) + 0.1);
      score.setAttribute('width', accumulated.toFixed(2));
      score.style.fill = ranked && kept ? GREEN : '#6e7c86';
      score.style.opacity = looping ? (faded ? 0.18 : 1) : 0;
      scoreLink.style.opacity = looping ? scoreProgress * (1 - sorting) * (faded ? 0.1 : 0.35) : 0;
      if (veto) {
        move(veto, [end[0] + curve.endDir[0] * 6, end[1] + curve.endDir[1] * 6]);
        show(veto, looping && vet >= 0.42); veto.style.opacity = seg(vet, 0.42, 0.56);
      }
      if (box) { show(box, rank === chosen && pick > 0); box.style.opacity = pick; }
    }

    // the veto column
    const top = looping ? seg(vet, 0.38, 0.5) : 0;
    bracket.style.opacity = top;
    sampling.style.opacity = looping ? equal : 0;
    const drawn = looping ? seg(vet, 0.88, 1) : 0;
    conn.style.opacity = drawn;
    pickLab.style.opacity = drawn;
    dot.style.opacity = 0.25 + 0.75 * drawn;

    // act: run a*, label what happened, store it
    show(envG, looping);
    show(demos, leaving > 0);
    setHref(envA, FRAMES[cur]);
    setHref(envB, FRAMES[nxt]);
    envB.style.opacity = s >= 4 ? ease(seg(act, 0.18, 0.55)) : 0;
    const pP = seg(act, 0, 0.22);
    show(pickTok, s === 4 && pP < 1);
    move(pickTok, along(L.pickTok, ease(pP)));
    const fP = s === 0 ? seg(pre, 0.08, 0.3) : seg(act, 0.5, 0.68);
    show(frameTok, (s === 0 || s === 4) && fP > 0 && fP < 1);
    move(frameTok, along(L.frameTok, ease(fP)));
    const rP = s === 0 ? seg(pre, 0.36, 0.56) : seg(act, 0.78, 0.97);
    show(rTok, (s === 0 || s === 4) && rP > 0 && rP < 1);
    move(rTok, along(L.rTok, ease(rP)));
    const gv = lead === 1 ? lerp(PROGRESS[cur], PROGRESS[nxt], ease(seg(act, 0.62, 0.8))) : lerp(0.7 * ease(seg(pre, 0.24, 0.4)), PROGRESS[cur], morph);
    rewardRing.setAttribute('stroke-dasharray', `${gv.toFixed(3)} 1`);
    const scoring = s === 4 ? bell(seg(act, .62, .82)) : s === 0 ? bell(seg(pre, .24, .42)) : 0;
    rewardPulse.setAttribute('r', gr + 4 + scoring * 6);
    rewardPulse.style.opacity = (scoring * .45).toFixed(3);
    const bufPulse = s === 4 ? bell(seg(t, 0.92, 1)) : s === 0 ? bell(seg(t, 0.52, 0.66)) : 0;
    buf.style.filter = bufPulse > 0.05 ? `drop-shadow(0 0 ${(3 * bufPulse).toFixed(1)}px ${GREEN})` : 'none';

    // learn: two lanes from one buffer
    const wmFlow = s === 5 ? t : 0;
    const wmOn = s === 5 ? bell(t) : 0;
    laneWM.style.strokeWidth = 1.6 + 1.2 * wmOn;
    laneWM.style.strokeDashoffset = -wmFlow * 52;
    wmLab.style.fill = wmOn > 0.3 ? GREEN : INK2;
    const rlOn = s === 5 ? bell(seg(t, 0.1, 1)) : 0;
    laneRL.style.strokeWidth = 1.6 + 1.2 * rlOn;
    laneRL.style.strokeDashoffset = -(s === 5 ? t : 0) * 42;
    rlLab.style.fill = rlOn > 0.3 ? INK : INK2;
    const wmPulse = s === 5 ? bell(seg(t, 0.45, 0.8)) : s === 0 ? bell(seg(t, 0.55, 0.95)) : 0;
    wm.style.stroke = wmPulse > 0.05 ? GREEN : INK;
    wm.style.strokeWidth = 1.2 + 1.8 * wmPulse;
    wm.style.strokeDasharray = 'none';
    pol.style.strokeWidth = 1.2 + 1.8 * (s === 5 ? bell(seg(t, 0.55, 0.9)) : 0);
    // Updated models glow along their borders, as in the thread's method video: while learning both glow twice (the
    // world model green, the policy ink), and in pre-training the world model glows as it is trained.
    const learning = s === 5 ? Math.abs(Math.sin(2 * Math.PI * t)) : 0;
    const glow = (box, v, color) => { box.style.filter = v > 0.03 ? `drop-shadow(0 0 ${(6 * v).toFixed(1)}px ${color})` : 'none'; };
    glow(wm, s === 0 ? wmPulse : learning, GREEN);
    glow(pol, learning, INK);

    const offset = (node, x, y) => node.setAttribute('transform', `translate(${(x * (1 - morph)).toFixed(2)} ${(y * (1 - morph)).toFixed(2)})`);
    // Each scene has its own places: the world model and the reward model sit where their phase draws them.
    const placeInput = (node, dx, dy, x, y, scale) => node.setAttribute('transform',
      `translate(${dx} ${dy}) translate(${x} ${y}) scale(${scale}) translate(${-x} ${-y})`);
    placeInput(demos, preLayout.data[0] - L.env.x, preLayout.data[1] - L.env.y,
      L.env.x + L.env.w / 2, L.env.y + L.env.h / 2, inputScale);
    // On the tall layout the straight path would cross the world model, so the reward model fades between its places.
    const rm = tall ? (morph < 0.5 ? 0 : 1) : morph;
    placeInput(rewardG, (preLayout.reward[0] - cx) * (1 - rm),
      (preLayout.reward[1] - cy) * (1 - rm), cx, cy, lerp(inputScale, 1, rm));
    rewardG.style.opacity = tall ? seg(Math.abs(2 * morph - 1), 0, 0.8) : 1;
    offlineTitle.style.fontSize = `${15 / inputScale}px`;
    bufferG.style.opacity = s === 0 ? 0 : intro;
    offset(worldG, preLayout.model[0] - L.wm.x, preLayout.model[1] - L.wm.y);
    wm.setAttribute('width', lerp(preLayout.model[2], L.wm.w, morph));
    wm.setAttribute('height', lerp(preLayout.model[3], L.wm.h, morph));
    worldTitle.setAttribute('x', lerp(L.wm.x + 18, L.wmTitle[0], morph));
    worldTitle.setAttribute('y', lerp(L.wm.y + 32, L.wmTitle[1], morph));
    bufferTitle.setAttribute('x', L.bufLab[0]);
    bufferTitle.setAttribute('y', L.bufLab[1]);
    bufferTitle.setAttribute('text-anchor', L.bufLab[2]);
    onlineG.style.opacity = s === 0 ? 0 : intro;
    pickG.style.opacity = s === 0 ? 0 : intro;
    worldG.style.opacity = 1;
    bufferTitle.style.opacity = 1;
    worldDetails.style.opacity = s === 0 ? 0 : intro;
    preFlow.style.opacity = leaving;
    // Supervision converges through the funnel; animated dashes feed the model update.
    preStreams.forEach(path => { path.style.strokeDashoffset = -seg(t, 0.1, 0.64) * 70; });
    preLabel.style.fill = t > 0.4 ? GREEN : INK2;
    funnel.style.fill = '#f1f3f1';
    show(preFlow, leaving > 0);
    demos.style.opacity = leaving;
    if (s === 0) {
      show(envG, true);
      show(frameTok, false); show(rTok, false);
    }

  }
  return { render };
}

/** The caption before the first play: the whole loop in one line. */
const REST_CAPTION = 'Propose actions, predict their outcomes, veto poor candidates, and learn from experience.';

export function initMethod(section, { still = false, reduced = false } = {}) {
  const figs = [...section.querySelectorAll('svg.mfig')].map((svg, i) =>
    buildFigure(svg, svg.classList.contains('mfig-tall') ? TALL : WIDE, `mfig${i}`));
  const track = section.querySelector('.method-steps');
  const cap = section.querySelector('.method-caption');
  // The caption is a box that holds still under the step bar, with the step's number and name leading its text; at rest
  // (before the first play) it holds a summary of the loop.
  const card = document.createElement('span');
  card.className = 'method-card';
  card.innerHTML = '<b class="method-card-step"></b><span class="method-card-text"></span>';
  cap.replaceChildren(card);
  const [cardStep, cardText] = card.children;
  let shownStep = null;
  const fixed = still || reduced;
  let state = { step: 0, t: 0, loop: 0 };
  let playing = !fixed;
  let visible = false;
  let started = false;
  let last = 0;
  let raf = 0;

  const phaseLabels = PHASES.map((name, i) => {
    const span = document.createElement('span');
    span.className = `method-phase method-phase-${i ? 'adapt' : 'pre'}`;
    span.textContent = name;
    track.append(span);
    return span;
  });
  const buttons = METHOD_STEPS.map((st, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'method-step';
    b.innerHTML = `<span class="num">${i + 1}</span> ${st.name}<span class="prog"><i></i></span>`;
    b.addEventListener('click', () => {
      state = { step: i, t: playing ? (i === 1 && state.step === 0 ? LEAD_T : 0) : 1, loop: state.loop };
      started = true;
      last = 0;
      draw();
      kick();
    });
    track.append(b);
    return b;
  });
  const pause = document.createElement('button');
  pause.type = 'button';
  pause.className = 'method-pause';
  track.append(pause);
  const pauseText = () => {
    pause.textContent = playing ? 'Pause' : 'Play';
    pause.setAttribute('aria-pressed', playing ? 'false' : 'true');
  };
  pause.addEventListener('click', () => {
    playing = !playing;
    started = true;
    last = 0;
    pauseText();
    kick();
  });
  pauseText();

  function draw() {
    const shown = Math.min(1, state.t);
    const progress = Math.max(0, shown);
    figs.forEach((f) => f.render(state.step, shown, state.loop));
    buttons.forEach((b, i) => {
      if (i === state.step) b.setAttribute('aria-current', 'step');
      else b.removeAttribute('aria-current');
      b.querySelector('i').style.width = `${(i < state.step ? 1 : i === state.step ? progress : 0) * 100}%`;
    });
    phaseLabels.forEach((span, i) => span.classList.toggle('is-current', i === phaseOf(state.step)));
    showCaption(state.step);
  }
  /** Show step `step`'s caption (-1: the summary shown at rest). */
  function showCaption(step) {
    if (step === shownStep) return;
    shownStep = step;
    card.classList.toggle('is-rest', step < 0);
    cardStep.textContent = step < 0 ? '' : `${step + 1} ${METHOD_STEPS[step].name}`;
    cardText.innerHTML = step < 0 ? REST_CAPTION : METHOD_STEPS[step].caption;
  }
  function frame(now) {
    raf = 0;
    if (!playing || !visible || document.hidden) { last = 0; return; }
    if (last) state = advance(state, now - last);
    last = now;
    draw();
    raf = requestAnimationFrame(frame);
  }
  function kick() { if (playing && visible && !document.hidden && !raf) raf = requestAnimationFrame(frame); }

  // At rest the figure shows the whole step at once; it plays from the start the first time it comes into view.
  figs.forEach((f) => f.render(5, 1, 0));
  phaseLabels[1].classList.add('is-current');
  showCaption(-1);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting && e.intersectionRatio >= 0.35;
    if (visible && !started && playing) { started = true; state = { step: 0, t: 0, loop: 0 }; draw(); }
    // fully off screen, a playing animation rewinds, so coming back to it starts from the first step
    if (!e.isIntersecting && started && playing) { state = { step: 0, t: 0, loop: 0 }; last = 0; draw(); }
    kick();
  }, { threshold: [0, 0.35] }).observe(section.querySelector('.method-anim'));
  document.addEventListener('visibilitychange', () => { last = 0; kick(); });

}
