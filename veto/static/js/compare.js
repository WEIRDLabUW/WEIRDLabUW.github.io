// Two methods' recordings side by side (or, with `stack`, one above the other) in one video (static/video/compare/build.py),
// with the moments that decide each
// attempt marked on the frame and named under each method. It plays once when scrolled into view and holds briefly on the decisive moments; Replay starts
// it again. Still and reduced-motion readers get the last frame with each method's last mark.
export const SHOW_S = 3; // how long a numbered mark stays on the frame
const SYMBOL = { fail: '×', ok: '✓' };

function el(tag, attrs, parent, text) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) n.setAttribute(k, v);
  if (text !== undefined) n.textContent = text;
  parent?.append(n);
  return n;
}

/** The event each side is showing at time t: the last one that has happened. */
export function currentEvents(events, t, sides = 2) {
  const now = Array(sides).fill(null);
  for (const e of events) if (e.t <= t && (!now[e.side] || e.t >= now[e.side].t)) now[e.side] = e;
  return now;
}

/** Whether event e's mark is on the frame at time t: from its moment until the side's next mark (or its own `until`),
 * at most SHOW_S. */
export function markOn(events, e, t, end = Infinity) {
  if (e.x === undefined || t < e.t) return false;
  const next = events.find((o) => o.side === e.side && o.x !== undefined && o.t > e.t);
  return t < Math.min(next ? next.t : end, e.t + SHOW_S, e.until ?? Infinity) || (t >= end - 0.05 && !next);
}

const REPLAY_MS = 4000;

export function initCompare(root, spec, { still = false } = {}) {
  const video = root.querySelector('video');
  const marks = root.querySelector('.compare-marks');
  const lines = [...root.querySelectorAll('.compare-line')];
  const button = root.querySelector('.compare-play');
  const fill = root.querySelector('.compare-progress');
  const track = root.querySelector('.compare-track');
  const caption = root.querySelector('.compare-caption');
  const chapter = root.querySelector('.compare-chapter');
  const chapters = [...root.querySelectorAll('[data-chapter]')];
  const rates = [...root.querySelectorAll('[data-rate]')];
  const knob = el('i', { class: 'compare-knob', 'aria-hidden': 'true' }, track);
  const [W, H] = spec.size;
  const sides = spec.methods.length;
  const events = spec.events.map((e, i) => ({ ...e, i }));
  const end = () => (Number.isFinite(video.duration) ? video.duration : (events.at(-1)?.t ?? 0) + 1);
  // a point (x, y in 0..1 of one side's frame) as left and top percentages of the whole video
  const at = (side, x, y) => (spec.stack
    ? [x * 100, (side * (spec.half + spec.gap) + y * spec.half) / H * 100]
    : [(side * (spec.half + spec.gap) + x * spec.half) / W * 100, y * 100]);
  const place = ([left, top]) => `left:${left.toFixed(2)}%;top:${top.toFixed(2)}%`;
  root.style.setProperty('--compare-gap', `${spec.gap / W * 100}%`);
  root.style.setProperty('--compare-n', String(sides));
  video.style.aspectRatio = `${W} / ${H}`;
  // stacked, each method is named on its own run, and the lines under the video are kept only if there are marks
  if (spec.stack) {
    root.classList.add('is-stacked');
    spec.methods.forEach((name, side) => el('span', { class: 'compare-side-label', 'data-side': side,
      style: place(at(side, 0, 0)) }, marks, name));
    root.querySelector('.compare-lines').hidden = !events.length;
  }

  for (const e of events) {
    if (e.x === undefined) continue;
    e.dot = el('span', { class: 'compare-dot', 'data-side': e.side, 'data-kind': e.kind || 'step',
      style: place(at(e.side, e.x, e.y)) }, marks, e.n ?? SYMBOL[e.kind] ?? '');
  }
  for (const inset of spec.insets || []) {
    for (let side = 0; side < sides; side++) {
      el('span', { class: 'compare-inset-label',
        style: place(spec.stack ? at(side, inset.x / W, (inset.y + inset.h) / spec.half) : at(side, inset.x / spec.half, (inset.y + inset.h) / H)) }, marks, inset.label);
    }
  }

  let shown = Array(sides).fill(undefined);
  function paint(t) {
    const now = currentEvents(events, t, sides);
    now.forEach((e, side) => {
      if (e === shown[side]) return;
      shown[side] = e;
      const line = lines[side];
      line.replaceChildren();
      line.dataset.kind = e?.kind || '';
      if (!e) return;
      if (e.n !== undefined) el('span', { class: 'compare-n', 'data-side': side, 'aria-hidden': 'true' }, line, e.n);
      if (e.kind) el('span', { class: 'compare-badge', 'data-kind': e.kind }, line, `${SYMBOL[e.kind]} ${e.kind === 'ok' ? 'Succeeds' : 'Fails'}`);
      if (e.text) el('span', { class: 'compare-text' }, line, e.text);
      if (playing && caption && !spec.chapters && e.text) caption.textContent = `${spec.methods[side]}: ${e.text}`;
    });
    if (chapter) {
      const label = spec.chapters.findLast((c) => c.t <= t)?.label ?? '';
      if (chapter.textContent !== label) chapter.textContent = label;
    }
    if (chapters.length) {
      const now = Math.max(0, spec.chapters.findLastIndex((c) => c.t <= t));
      chapters.forEach((b) => b.setAttribute('aria-pressed', String(Number(b.dataset.chapter) === now)));
    }
    for (const e of events) e.dot?.classList.toggle('is-on', markOn(events, e, t, end()));
    const at = `${Math.min(100, t / end() * 100)}%`;
    if (fill) fill.style.width = at;
    knob.style.left = at;
    track.setAttribute('aria-valuemax', end().toFixed(1));
    track.setAttribute('aria-valuenow', t.toFixed(1));
    track.setAttribute('aria-valuetext', `${Math.round(t)} of ${Math.round(end())} seconds`);
  }

  // playback: once on arrival, holding on the decisive moments
  let wanted = false, playing = false, visible = false, seen = false, raf = 0, holdUntil = 0;
  const held = new Set();
  const label = () => {
    const text = video.ended || video.currentTime >= end() - 0.05 ? 'Replay' : wanted ? 'Pause' : 'Play';
    button.textContent = text;
    button.setAttribute('aria-pressed', String(wanted && text === 'Pause'));
    button.setAttribute('aria-label', `${text} the comparison`);
  };
  const load = () => {
    if (video.getAttribute('src')) return;
    video.preload = 'auto';
    video.src = video.dataset.compareSrc;
  };
  function tick(now) {
    raf = 0;
    const t = video.currentTime;
    if (holdUntil) {
      if (now >= holdUntil) { holdUntil = 0; if (playing) video.play().catch(() => {}); }
    } else if (playing) {
      const hold = events.find((e) => e.hold && !held.has(e.i) && t >= e.t);
      if (hold) { held.add(hold.i); video.pause(); holdUntil = now + hold.hold * 1000; }
    }
    paint(t);
    if (playing) raf = requestAnimationFrame(tick);
  }
  function sync() {
    const next = wanted && visible && !document.hidden && !video.ended;
    if (next && !playing) {
      playing = true;
      load();
      if (!holdUntil) video.play().catch(() => { wanted = false; sync(); });
      raf ||= requestAnimationFrame(tick);
    } else if (!next && playing) {
      playing = false;
      video.pause();
      cancelAnimationFrame(raf);
      raf = 0;
      if (holdUntil) holdUntil = performance.now() + 400; // resume the hold briefly when playback comes back
    }
    label();
  }
  // at the end it holds the last frame for REPLAY_MS, then plays again from the start (off screen, it starts on return)
  let replay = 0;
  video.addEventListener('ended', () => {
    wanted = false; holdUntil = 0; sync(); paint(end());
    clearTimeout(replay);
    replay = setTimeout(() => {
      if (!video.ended) return;
      held.clear();
      video.currentTime = 0;
      wanted = true;
      sync();
    }, REPLAY_MS);
  });
  button.addEventListener('click', () => {
    if (video.ended || video.currentTime >= end() - 0.05) {
      held.clear();
      holdUntil = 0;
      video.currentTime = 0;
      wanted = true;
    } else wanted = !wanted;
    sync();
  });

  // The progress bar is a slider: a click jumps there, a drag scrubs, and the arrow keys step two seconds. Playback carries on
  // from the new moment if it was playing; the held moments before it are skipped, the ones after it hold again.
  track.removeAttribute('aria-hidden');
  for (const [k, v] of Object.entries({ role: 'slider', tabindex: '0', 'aria-label': 'Time in the video', 'aria-valuemin': '0' })) track.setAttribute(k, v);
  function seek(t) {
    load();
    t = Math.max(0, Math.min(end() - 0.05, t));
    holdUntil = 0;
    for (const e of events) if (e.hold) (e.t < t ? held.add(e.i) : held.delete(e.i));
    video.currentTime = t;
    paint(t);
    label();
  }
  // Optional controls: a button per chapter starts the video from that chapter, and a button per speed slows the
  // (already sped-up) video down.
  chapters.forEach((b) => b.addEventListener('click', () => {
    seek(spec.chapters[Number(b.dataset.chapter)].t);
    wanted = true;
    sync();
  }));
  rates.forEach((b) => b.addEventListener('click', () => {
    video.defaultPlaybackRate = video.playbackRate = Number(b.dataset.rate);
    rates.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
  }));
  const timeAt = (e) => { const r = track.getBoundingClientRect(); return (e.clientX - r.left) / r.width * end(); };
  let dragging = false, playAfter = false;
  track.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    e.preventDefault();
    track.focus({ preventScroll: true });
    dragging = true;
    playAfter = wanted;
    wanted = false;
    sync();
    track.setPointerCapture(e.pointerId);
    track.classList.add('is-dragging');
    seek(timeAt(e));
  });
  track.addEventListener('pointermove', (e) => { if (dragging) seek(timeAt(e)); });
  const release = () => {
    if (!dragging) return;
    dragging = false;
    track.classList.remove('is-dragging');
    if (playAfter) { wanted = true; sync(); }
  };
  track.addEventListener('pointerup', release);
  track.addEventListener('pointercancel', release);
  track.addEventListener('keydown', (e) => {
    const t = video.currentTime;
    const to = { ArrowLeft: t - 2, ArrowDown: t - 2, ArrowRight: t + 2, ArrowUp: t + 2, Home: 0, End: end() }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    seek(to);
  });

  // Hovering lifts the video a little; a click (or Enter while it has focus) grows the whole comparison out of its
  // place into a larger view over the dimmed page, both runs with their marks and lines. A click on the video or around it, Close, or Esc shrinks
  // it back. The figure moves into a modal dialog meanwhile, and a placeholder keeps its height in the page.
  const stage = root.querySelector('.compare-stage');
  root.style.setProperty('--compare-ar', String(W / H));
  const quiet = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dialog = el('dialog', { class: 'compare-dialog', 'aria-label': `${spec.methods.join(' and ')}, larger` }, document.body);
  const shut = el('button', { type: 'button', class: 'compare-close' }, dialog, 'Close ');
  el('span', { 'aria-hidden': 'true' }, shut, '×');
  const move = (node, parent, before = null) => (parent.moveBefore ? parent.moveBefore(node, before) : parent.insertBefore(node, before));
  const rest = () => [...root.children].filter((n) => n !== stage);
  // moving the figure can pause its video in browsers without moveBefore
  const resume = () => { if (playing && !holdUntil && video.paused && !video.ended) video.play().catch(() => {}); };
  const EASE = 'cubic-bezier(.2, .7, .2, 1)';
  let slot = null, from = null, shrinking = null;
  // the transform that puts the stage, now at rect b, over rect a
  const fromTo = (a, b) => `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`;
  function say(on) {
    stage.setAttribute('aria-expanded', String(on));
    stage.setAttribute('aria-label', on ? 'Close the larger view' : 'Show the comparison larger');
  }
  function open() {
    if (slot) return;
    const page = root.getBoundingClientRect();
    from = stage.getBoundingClientRect();
    from = { left: from.left - page.left, top: from.top - page.top, width: from.width };
    slot = el('div', { class: 'compare-slot', style: `height:${page.height}px` });
    root.before(slot);
    move(root, dialog);
    dialog.showModal();
    resume();
    root.classList.add('is-expanded');
    say(true);
    if (!still) {
      if (video.ended || video.currentTime >= end() - 0.05) { held.clear(); holdUntil = 0; video.currentTime = 0; }
      wanted = true;
      sync();
    }
    if (quiet) return;
    const to = stage.getBoundingClientRect();
    const at = { left: page.left + from.left, top: page.top + from.top, width: from.width };
    stage.animate([{ transform: fromTo(at, to), transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }], { duration: 380, easing: EASE });
    dialog.animate([{ backgroundColor: 'transparent' }, {}], { duration: 300, easing: 'ease-out' });
    for (const n of [...rest(), shut]) n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, {}], { duration: 380 });
  }
  function settle() {
    if (!slot) return;
    shrinking = null;
    root.classList.remove('is-expanded');
    move(root, slot.parentNode, slot);
    slot.remove();
    slot = null;
    if (dialog.open) dialog.close();
    say(false);
    resume();
  }
  function shrink() {
    if (!slot || shrinking) return;
    if (quiet) { settle(); return; }
    // shrink back toward the stage's place in the page, then hand the figure back
    const page = slot.getBoundingClientRect();
    const at = { left: page.left + from.left, top: page.top + from.top, width: from.width };
    shrinking = stage.animate([{ transform: 'none', transformOrigin: '0 0' }, { transform: fromTo(at, stage.getBoundingClientRect()), transformOrigin: '0 0' }],
      { duration: 300, easing: EASE, fill: 'forwards' });
    dialog.animate([{}, { backgroundColor: 'transparent' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    for (const n of [...rest(), shut]) n.animate([{}, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    shrinking.finished.then(() => {
      settle();
      for (const n of [stage, dialog, shut, ...rest()]) n.getAnimations().forEach((a) => a.cancel());
    }, () => {});
  }
  stage.addEventListener('click', () => (slot ? shrink() : open()));
  stage.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); slot ? shrink() : open(); } });
  shut.addEventListener('click', shrink);
  dialog.addEventListener('click', (e) => { if (e.target === dialog || e.target === root) shrink(); });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); shrink(); }); // Esc
  dialog.addEventListener('close', settle);

  if (still) {
    // the last frame, with each method's last mark
    video.preload = 'auto';
    video.src = video.dataset.compareSrc;
    video.addEventListener('loadedmetadata', () => { video.currentTime = Math.max(0, video.duration - 0.05); paint(video.duration); }, { once: true });
    paint(end());
    button.hidden = true;
    return;
  }
  new IntersectionObserver(([e]) => { if (e.isIntersecting) load(); }, { rootMargin: '400px 0px' }).observe(root);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting && e.intersectionRatio >= 0.4;
    if (visible && !seen) { seen = true; wanted = true; }
    sync();
  }, { threshold: [0, 0.4] }).observe(video);
  document.addEventListener('visibilitychange', sync);
  document.addEventListener('media:pause', () => { wanted = false; sync(); });
  paint(0);
  label();
}
