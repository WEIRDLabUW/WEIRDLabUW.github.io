// Pick the last heading that has reached the reading position, including short final sections.
export function activeSectionIndex(tops, readingY, atBottom = false) {
  if (atBottom) return tops.length - 1;
  return tops.findLastIndex((top) => top <= readingY);
}

// Only settle near a section boundary we approached during this gesture; never pull a reader back on departure.
export function sectionSnapTarget(tops, scrollY, startY, offset, viewportHeight) {
  const tolerance = Math.min(48, (viewportHeight - offset) * 0.06);
  const candidates = tops.map(top => scrollY + top - offset).filter(target => {
    const distance = Math.abs(target - scrollY);
    return distance > 1 && distance <= tolerance && distance < Math.abs(target - startY);
  });
  return candidates.sort((a, b) => Math.abs(a - scrollY) - Math.abs(b - scrollY))[0] ?? null;
}

export function initSectionSnap(nav, sections) {
  const enabled = matchMedia('(prefers-reduced-motion: no-preference) and (min-width: 920px)');
  let previousY = window.scrollY, startY = null, timer, dragging = false, settling = false;
  const reset = () => { clearTimeout(timer); startY = null; previousY = window.scrollY; };
  const interrupt = () => {
    if (!settling) return;
    settling = false;
    window.scrollTo({ top: window.scrollY, behavior: 'instant' });
    reset();
  };
  addEventListener('wheel', interrupt, { passive: true });
  addEventListener('keydown', e => {
    if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) interrupt();
  });
  addEventListener('pointerdown', () => { dragging = true; interrupt(); }, { passive: true });
  addEventListener('pointerup', () => { dragging = false; }, { passive: true });
  addEventListener('pointercancel', () => { dragging = false; }, { passive: true });
  nav.addEventListener('click', reset);
  addEventListener('scroll', () => {
    if (startY === null) startY = previousY;
    previousY = window.scrollY;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const origin = startY;
      startY = null;
      if (settling) { settling = false; return; }
      if (!enabled.matches || dragging || document.querySelector('dialog[open]')) return;
      const target = sectionSnapTarget(sections.map(s => s.getBoundingClientRect().top), window.scrollY,
        origin, 0, window.innerHeight);
      if (target !== null) {
        settling = true;
        window.scrollTo({ top: target, behavior: 'smooth' });
      }
    }, 240);
  }, { passive: true });
}

export function initToc(nav) {
  const hero = document.getElementById('hero');
  const links = [...nav.querySelectorAll('.toc-link')];
  const sections = links.map((a) => document.querySelector(a.getAttribute('href')));
  const darkSections = [...document.querySelectorAll('.section.film')];
  const panel = nav.querySelector('details');
  const summary = panel.querySelector('summary');
  const compact = matchMedia('(max-width: 2499px)');
  const fit = () => { panel.open = !compact.matches; };
  fit();
  compact.addEventListener('change', fit);

  let scheduled = false;
  const update = () => {
    scheduled = false;
    const navHeight = 0; // Side contents do not cover the section heading.
    // Reveal at the article's aligned top, including direct links into the page.
    const visible = hero.getBoundingClientRect().bottom <= navHeight;
    nav.classList.toggle('is-visible', visible);
    nav.inert = !visible;
    // Start the transition as soon as any part of the panel touches a dark section.
    const bounds = nav.getBoundingClientRect();
    const overlapsDark = darkSections.some(section => {
      const rect = section.getBoundingClientRect();
      return rect.top < bounds.bottom && rect.bottom > bounds.top;
    });
    nav.classList.toggle('is-dark', overlapsDark);
    const logo = nav.querySelector('.toc-brand');
    const logoBounds = logo.getBoundingClientRect();
    const logoY = logoBounds.top + logoBounds.height / 2;
    nav.classList.toggle('is-logo-dark', darkSections.some(section => {
      const rect = section.getBoundingClientRect();
      return rect.top <= logoY && rect.bottom > logoY;
    }));
    if (!visible && compact.matches) panel.open = false;
    const atBottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 2;
    const current = activeSectionIndex(sections.map((s) => s.getBoundingClientRect().top), navHeight + 120, atBottom); // past a landed heading (up to 64px down)
    links.forEach((link, i) => {
      if (i === current) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    });
    // a chapter's own entries (each real robot) always show; the chapter's entry darkens while the reader is in it
    nav.querySelectorAll('.toc-chapter').forEach((chapter) => chapter.classList.toggle('is-open', chapter.contains(links[current])));
  };
  const schedule = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(update);
  };
  addEventListener('scroll', schedule, { passive: true });
  addEventListener('resize', schedule);
  new ResizeObserver(schedule).observe(document.body);
  links.forEach((link, i) => link.addEventListener('click', (e) => {
    // Side contents leave the viewport top clear for the section heading.
    if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    if (compact.matches) panel.open = false;
    const hash = link.getAttribute('href');
    if (location.hash !== hash) history.pushState(null, '', hash);
    sections[i].setAttribute('tabindex', '-1');
    sections[i].focus({ preventScroll: true });
    sections[i].scrollIntoView({ block: 'start', behavior: 'instant' });
    update();
  }));
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !compact.matches) return;
    panel.open = false;
    summary.focus();
  });
  update();
  initSectionSnap(nav, sections);
  nav.dataset.ready = '1';
}
