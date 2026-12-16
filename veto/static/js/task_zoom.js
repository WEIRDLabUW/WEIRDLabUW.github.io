// Single clips (.zoom-stage, e.g. the dexterous tasks) enlarge the same way, at their own proportions.
// Simulation task clips enlarge the way the real-robot comparisons do: the thumbnail lifts a little on hover, and a
// click grows the clip out of its thumbnail into a larger view over the dimmed page, where it plays. A click anywhere,
// Close or Esc shrinks it back into the thumbnail.
const EASE = 'cubic-bezier(.2, .7, .2, 1)';
// the transform that puts the stage, now at rect b, over rect a
const fromTo = (a, b) => `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width})`;

export function initTaskZoom(doc, { still = false } = {}) {
  const thumbs = [...doc.querySelectorAll('.sim-thumb, .zoom-stage')];
  if (!thumbs.length) return;
  const quiet = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  const dialog = doc.createElement('dialog');
  dialog.className = 'task-zoom';
  dialog.innerHTML = `<button type="button" class="compare-close">Close <span aria-hidden="true">×</span></button>
    <figure class="task-zoom-figure"><div class="task-zoom-stage"><video muted playsinline loop preload="none"></video></div>
    <figcaption><span class="name"></span><span class="kind"></span></figcaption></figure>`;
  doc.body.append(dialog);
  const stage = dialog.querySelector('.task-zoom-stage');
  const video = stage.querySelector('video');
  const caption = dialog.querySelector('figcaption');
  const shut = dialog.querySelector('.compare-close');
  let thumb = null, shrinking = null;

  function open(from) {
    if (dialog.open) return;
    thumb = from;
    const source = thumb.querySelector('video');
    const names = thumb.closest('.sim-panel')?.querySelector('.sim-name');
    const wide = thumb.classList.contains('zoom-stage');
    dialog.dataset.shape = wide ? 'wide' : 'square';
    // a wide clip is named by its figure's caption, or by data-name where the page shows none under it
    const fig = wide ? thumb.closest('figure') : null;
    const name = (fig ? fig.querySelector('figcaption')?.textContent ?? fig.dataset.name
      : names?.querySelector('.name')?.textContent)?.trim() ?? '';
    caption.querySelector('.name').textContent = name;
    caption.querySelector('.kind').textContent = names?.querySelector('.kind')?.textContent.replace(/\s+/g, ' ').trim() ?? '';
    dialog.setAttribute('aria-label', `${name}, larger`);
    doc.dispatchEvent(new Event('media:pause'));
    video.poster = source.poster;
    // the larger view plays the full-size clip where the thumbnail has a small preview of it
    video.src = source.dataset.full || source.dataset.src.replace('-preview.mp4', '.mp4');
    const at = thumb.getBoundingClientRect();
    dialog.showModal();
    thumb.classList.add('is-zoomed');
    if (!still) video.play().catch(() => {});
    if (quiet) return;
    stage.animate([{ transform: fromTo(at, stage.getBoundingClientRect()), transformOrigin: '0 0' }, { transform: 'none', transformOrigin: '0 0' }],
      { duration: 380, easing: EASE });
    dialog.animate([{ backgroundColor: 'transparent' }, {}], { duration: 300, easing: 'ease-out' });
    for (const n of [caption, shut]) n.animate([{ opacity: 0 }, { opacity: 0, offset: 0.4 }, {}], { duration: 380 });
  }
  function settle() {
    shrinking = null;
    video.pause();
    video.removeAttribute('src');
    video.load();
    thumb?.classList.remove('is-zoomed');
    thumb = null;
    if (dialog.open) dialog.close();
  }
  function shrink() {
    if (!dialog.open || shrinking) return;
    if (quiet || !thumb) { settle(); return; }
    // shrink back into the thumbnail's place in the page, then show the thumbnail again
    shrinking = stage.animate([{ transform: 'none', transformOrigin: '0 0' },
      { transform: fromTo(thumb.getBoundingClientRect(), stage.getBoundingClientRect()), transformOrigin: '0 0' }],
    { duration: 300, easing: EASE, fill: 'forwards' });
    dialog.animate([{}, { backgroundColor: 'transparent' }], { duration: 300, easing: 'ease-in', fill: 'forwards' });
    for (const n of [caption, shut]) n.animate([{}, { opacity: 0 }], { duration: 160, fill: 'forwards' });
    shrinking.finished.then(() => {
      settle();
      for (const n of [stage, dialog, caption, shut]) n.getAnimations().forEach((a) => a.cancel());
    }, () => {});
  }

  for (const t of thumbs) {
    if (!t.classList.contains('zoom-stage')) { t.querySelector('.task-control')?.addEventListener('click', () => open(t)); continue; }
    t.addEventListener('click', () => open(t));
    t.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(t); } });
  }
  dialog.addEventListener('click', shrink);
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); shrink(); });
}
