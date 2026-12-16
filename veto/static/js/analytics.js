// Reader events for Google Analytics on the VETO page and the lab: how far readers get, what they open and
// click, how long they watch the header reel, and how far they take the in-browser trainer.
// Every event goes through gtag, which the page defines inline, so nothing here breaks if analytics is blocked.
(() => {
  const send = (name, params = {}) => { if (typeof gtag === 'function') gtag('event', name, params); };
  const sent = new Set();
  const once = (key, name, params) => { if (!sent.has(key)) { sent.add(key); send(name, params); } };
  const sectionOf = (el) => el?.closest('article[id], section[id], header[id], footer')?.id || 'page';
  const where = (el) => (el.closest('.toc') ? 'toc' : el.closest('.hero') ? 'hero' : sectionOf(el));

  function start() {
    // Sections reached: once each, when the section's top passes 60% of the way down the screen, and the end of the
    // page when half the closing footer, shorter than that, is on screen.
    const reached = (els, opts) => {
      const io = new IntersectionObserver((entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const id = e.target.id || 'end';
          once(`section:${id}`, 'section_view', { section_id: id });
          io.unobserve(e.target);
        }
      }, opts);
      els.forEach((s) => io.observe(s));
    };
    reached(document.querySelectorAll('main section[id], main article[id]'), { rootMargin: '0px 0px -40% 0px' });
    reached(document.querySelectorAll('footer.closer'), { threshold: 0.5 });

    // Links and buttons.
    document.addEventListener('click', (e) => {
      const el = e.target.closest?.('a[href], button');
      if (!el) return;
      const href = el.getAttribute('href') || '';
      if (/\.pdf(\?|#|$)/.test(href)) send('paper_click', { format: 'pdf', link_location: where(el) });
      else if (/arxiv\.org/.test(href)) send('paper_click', { format: 'arxiv', link_location: where(el) });
      else if (/github\.com/.test(href)) send('code_click', { link_location: where(el) });
      else if (/(^|\/)lab\.html/.test(href)) send('lab_click', { link_location: where(el) });
      else if (href.startsWith('#') && href.length > 1) send('nav_click', { section_id: href.slice(1), link_location: where(el) });
      else if (el.id === 'copy-bib') send('bibtex_copy', { method: 'button' });
      else if (el.closest('.reel-dots')) send('reel_jump', { robot: el.getAttribute('aria-label') || '' });
      else if (el.classList.contains('lab-train')) send('lab_train');
      else if (el.classList.contains('lab-stop')) send('lab_stop');
      else if (el.classList.contains('lab-replay')) send('lab_replay');
      else if (el.classList.contains('lab-new')) send('lab_new');
    }, true);
    // BibTeX selected and copied by hand
    document.getElementById('bibtex')?.addEventListener('copy', () => send('bibtex_copy', { method: 'select' }));

    // Larger views of clips: every dialog on the page, whichever script opens it.
    new MutationObserver((records) => {
      for (const r of records) {
        const d = r.target;
        if (d.localName !== 'dialog' || !d.open || r.oldValue !== null) continue;
        const from = document.querySelector('.is-zoomed, .compare-slot');
        const name = (d.getAttribute('aria-label') || d.querySelector('h2')?.textContent || '').replace(/, larger$/, '').trim();
        send('clip_open', { clip_name: name, clip_kind: d.className, section_id: from ? sectionOf(from) : 'page' });
      }
    }).observe(document.body, { subtree: true, attributeFilter: ['open'], attributeOldValue: true });

    // The lab finishing a training run: Replay appears only then.
    const replay = document.querySelector('.lab-replay');
    if (replay) {
      new MutationObserver(() => { if (!replay.hidden) send('lab_finish'); })
        .observe(replay, { attributeFilter: ['hidden'] });
    }

    // Header reel: seconds watched while on screen, and the robots shown, sent once when the reader first scrolls
    // past it or leaves the page.
    const hero = document.querySelector('.hero');
    const video = hero?.querySelector('.hero-video');
    const label = hero?.querySelector('.reel-label b');
    if (!video) return;
    let onScreen = true, last = null, watched = 0;
    const robots = [];
    const seen = () => { const r = label?.textContent.trim(); if (onScreen && r && !robots.includes(r)) robots.push(r); };
    if (label) new MutationObserver(seen).observe(label, { childList: true, characterData: true, subtree: true });
    video.addEventListener('timeupdate', () => {
      const t = video.currentTime;
      // small forward steps only: loops and jumps between robots are not watching time
      if (last !== null && onScreen && !document.hidden && t > last && t - last < 1) watched += t - last;
      last = t;
    });
    const report = (scrolled) => {
      seen();
      once('reel', 'reel_watch', { seconds: Math.round(watched), first_robot: robots[0] || '', robots_seen: robots.length, scrolled_past: scrolled });
    };
    new IntersectionObserver(([e]) => {
      onScreen = e.isIntersecting;
      if (!onScreen) report(true);
    }, { threshold: 0.25 }).observe(hero);
    addEventListener('pagehide', () => report(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) report(false); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})();
