// Reuse one native dialog/player; the task index loads only posters until a clip is opened.
export function initVideoDialog(doc) {
  const dialog = doc.querySelector('.video-dialog');
  const player = dialog.querySelector('video');
  const title = dialog.querySelector('h2');
  const note = dialog.querySelector('.video-dialog-note');
  let seekTo = 0, rate = 1;

  player.addEventListener('loadedmetadata', () => {
    player.playbackRate = rate;
    player.currentTime = Math.min(seekTo, Number.isFinite(player.duration) ? player.duration : seekTo);
  });
  const open = (button) => {
    const source = button.dataset.videoOpen ? doc.getElementById(button.dataset.videoOpen) : null;
    if (source?.hidden) return;
    const src = source?.currentSrc || source?.getAttribute('src') || source?.dataset.src || button.dataset.clipSrc;
    if (!src) return;
    seekTo = source?.currentTime || 0;
    rate = source?.playbackRate || 1;
    title.textContent = source?.getAttribute('aria-label') || button.dataset.clipTitle;
    note.textContent = button.dataset.clipNote || `${rate}× playback`;
    doc.dispatchEvent(new Event('media:pause'));
    player.poster = source?.poster || button.dataset.clipPoster || '';
    player.src = src;
    player.defaultPlaybackRate = rate;
    player.playbackRate = rate;
    player.load();
    dialog.showModal();
    player.play().catch(() => {}); // Native controls remain available if autoplay is blocked.
  };
  doc.querySelectorAll('[data-video-open], [data-clip-src]').forEach(button => {
    button.addEventListener('click', () => open(button));
  });
  dialog.querySelector('.video-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) dialog.close();
  });
  // Native Escape handling closes the dialog and returns focus to its opener.
  dialog.addEventListener('close', () => {
    player.pause();
    player.removeAttribute('src');
    player.load();
  });
}
