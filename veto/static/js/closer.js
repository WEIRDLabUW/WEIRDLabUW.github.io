// The end card under the citation: the page ends the way it opens, on the run's
// footage with the wordmark. When half the card is in view, the run's last 5 s play once and the wordmark builds
// (site.css times its steps from the moment the clip starts moving); the clip then holds its last frame. Still and
// reduced-motion readers get the finished card at once, with no clip loaded.
export const WAIT_MS = 700; // a slow network does not hold the words back; the footage joins when it arrives

export function initCloser(card, { still = false } = {}) {
  if (!card) return;
  const citation = card.ownerDocument.getElementById('cite');
  if (citation) {
    const fit = () => card.style.setProperty('--credits-height', `${citation.getBoundingClientRect().height}px`);
    new ResizeObserver(fit).observe(citation);
    fit();
  }
  if (still) return;
  const doc = card.ownerDocument;
  const video = card.querySelector('video');
  if (!video) {
    card.classList.add('is-armed');
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      card.classList.remove('is-armed');
      card.classList.add('is-playing');
      observer.disconnect();
    }, { threshold: 0.5 });
    observer.observe(card);
    return;
  }
  card.classList.add('is-armed');
  let inView = false, begun = false, timer = 0;
  const begin = () => {
    if (begun) return;
    begun = true;
    clearTimeout(timer);
    card.classList.remove('is-armed');
    card.classList.add('is-playing');
  };
  const load = () => {
    if (video.getAttribute('src')) return;
    video.preload = 'auto';
    video.src = video.dataset.src;
  };
  const play = () => {
    if (inView && !doc.hidden && !video.ended) video.play().catch(() => {});
  };
  video.addEventListener('playing', begin);
  // the clip loads as the card nears, so a reader scrolling down finds it ready
  new IntersectionObserver((entries) => {
    if (entries.some((e) => e.isIntersecting)) load();
  }, { rootMargin: '600px 0px' }).observe(card);
  new IntersectionObserver((entries) => {
    for (const e of entries) {
      inView = e.isIntersecting && e.intersectionRatio >= 0.5;
      if (inView) {
        load();
        if (!begun && !timer) timer = setTimeout(begin, WAIT_MS);
        play();
      } else {
        if (!begun) { clearTimeout(timer); timer = 0; }
        video.pause();
      }
    }
  }, { threshold: 0.5 }).observe(card);
  doc.addEventListener('visibilitychange', () => (doc.hidden ? video.pause() : play()));
}
