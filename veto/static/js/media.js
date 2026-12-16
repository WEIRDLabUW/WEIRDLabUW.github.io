// Task tiles preview on intent; the real-robot comparison keeps its visible-video playback and shared controls.
// A race (race.js) runs its own video, so it is left out here.
export function initMedia(doc, { still = false } = {}) {
  const videos = [...doc.querySelectorAll('video[data-src]')].filter((v) => !v.closest('.task-preview, .closer, .race'));
  videos.forEach(v => {
    const rate = Number(v.dataset.playbackRate) || 1;
    v.defaultPlaybackRate = rate;
    v.playbackRate = rate;
    v.addEventListener('loadedmetadata', () => { v.playbackRate = rate; });
  });
  const visible = new Set();
  const load = v => {
    if (!v.getAttribute('src')) {
      v.preload = 'metadata';
      v.src = v.dataset.src;
    }
  };
  const resume = v => {
    if (!doc.hidden && (!still || v.dataset.userPaused === '0') && v.dataset.userPaused !== '1' && !v.ended) {
      v.play().catch(() => {});
    }
  };
  // Fetch nearby metadata separately from playback: offscreen clips must not
  // compete with visible charts for decoding and compositing work.
  const preload = new IntersectionObserver(entries => {
    for (const e of entries) if (e.isIntersecting) load(e.target);
  }, { rootMargin: '300px 0px' });
  const io = new IntersectionObserver(entries => {
    for (const e of entries) {
      const v = e.target;
      if (e.isIntersecting) {
        visible.add(v);
        load(v);
        resume(v);
      } else {
        visible.delete(v);
        v.pause();
      }
    }
  });
  videos.forEach(v => { preload.observe(v); io.observe(v); });
  doc.addEventListener('visibilitychange', () => {
    if (doc.hidden) videos.forEach(v => v.pause());
    else visible.forEach(resume);
  });

  doc.querySelectorAll('button[data-toggle]').forEach((b) => {
    const targets = b.dataset.toggle.split(' ').map((id) => doc.getElementById(id));
    if (still) { b.textContent = 'Play'; b.setAttribute('aria-pressed', 'true'); }
    targets.forEach(v => v.addEventListener('ended', () => {
      if (targets.every(v => v.ended)) {
        b.textContent = 'Replay';
        b.setAttribute('aria-pressed', 'true');
      }
    }));
    b.addEventListener('click', () => {
      const play = targets.every((v) => v.paused);
      if (play && targets.every(v => v.ended)) targets.forEach(v => { v.currentTime = 0; });
      for (const v of targets) {
        v.dataset.userPaused = play ? '0' : '1';
        if (play) {
          if (!v.getAttribute('src')) v.src = v.dataset.src;
          if (!v.ended) v.play().catch(() => {});
        } else v.pause();
      }
      b.textContent = play ? 'Pause' : 'Play';
      b.setAttribute('aria-pressed', String(!play));
    });
    doc.addEventListener('media:pause', () => {
      targets.forEach(v => { v.dataset.userPaused = '1'; v.pause(); });
      b.textContent = 'Play';
      b.setAttribute('aria-pressed', 'true');
    });
  });

  // Warm nearby preview metadata before pointer entry; decoding starts on intent.
  const previewPreload = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const video = entry.target.querySelector('video');
      if (!video.getAttribute('src')) {
        video.preload = 'metadata';
        video.src = video.dataset.src;
      }
      previewPreload.unobserve(entry.target);
    }
  }, { rootMargin: '200px 0px' });
  doc.querySelectorAll('.task-preview').forEach((preview) => {
    // the simulation thumbnails enlarge into their own view (task_zoom.js); they do not play in place
    if (preview.closest('.sim-thumb')) return;
    previewPreload.observe(preview);
    const video = preview.querySelector('video');
    const button = preview.querySelector('.task-control');
    if (!video || !button) return;
    let wanted = false, hovering = false, keyboardFocus = false, version = 0;
    let closeTimer = 0, resetTimer = 0;
    const hoverTarget = preview.closest('.sim-thumb') || preview;
    const show = (playing) => {
      preview.classList.toggle('is-playing', playing);
      button.setAttribute('aria-pressed', String(playing));
      button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} video: ${button.dataset.task}`);
    };
    const pause = () => {
      wanted = false;
      version += 1;
      video.pause();
      show(false);
    };
    const stop = () => {
      pause();
      clearTimeout(closeTimer);
      clearTimeout(resetTimer);
      preview.classList.remove('is-active');
      // Hold the decoded image while shrinking; only then return to the poster.
      resetTimer = setTimeout(() => {
        preview.classList.remove('has-frame');
        if (video.readyState > 0) video.currentTime = 0;
      }, still ? 0 : 420);
    };
    const start = () => {
      clearTimeout(closeTimer);
      clearTimeout(resetTimer);
      if (wanted) return;
      wanted = true;
      const request = ++version;
      if (!video.getAttribute('src')) video.src = video.dataset.src;
      video.play().catch(() => { if (request === version) stop(); });
    };
    video.addEventListener('playing', () => {
      if (wanted) {
        preview.classList.toggle('has-frame', true);
        show(true);
      } else video.pause();
    });
    video.addEventListener('error', stop);
    hoverTarget.addEventListener('pointerenter', (e) => {
      if (e.pointerType === 'touch') return;
      clearTimeout(closeTimer);
      clearTimeout(resetTimer);
      hovering = true;
      preview.classList.toggle('is-active', true);
      if (!still) start();
    });
    hoverTarget.addEventListener('pointerleave', (e) => {
      if (e.pointerType === 'touch') return;
      hovering = false;
      closeTimer = setTimeout(() => { if (!hovering && !keyboardFocus) stop(); }, 120);
    });
    button.addEventListener('pointerdown', () => { keyboardFocus = false; });
    button.addEventListener('focus', () => {
      keyboardFocus = button.matches(':focus-visible');
      preview.classList.toggle('is-active', hovering || keyboardFocus);
      if (keyboardFocus && !still) start();
    });
    button.addEventListener('blur', () => {
      keyboardFocus = false;
      if (!hovering) stop();
    });
    button.addEventListener('click', () => {
      if (preview.closest('.sim-thumb')) {
        if (wanted) stop();
        else { preview.classList.add('is-active'); start(); }
      } else wanted ? pause() : start();
    });
    button.addEventListener('keydown', (e) => { if (e.key === 'Escape') stop(); });
    new IntersectionObserver(([entry]) => { if (!entry.isIntersecting) stop(); }).observe(hoverTarget);
    doc.addEventListener('visibilitychange', () => { if (doc.hidden) stop(); });
    doc.addEventListener('media:pause', stop);
    show(false);
  });
}
