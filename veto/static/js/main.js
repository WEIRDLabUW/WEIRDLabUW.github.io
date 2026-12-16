import { initCloser } from './closer.js';
import { initCompare } from './compare.js?v=20261210a';
// Entry point: start the hero video at once, start every other feature side by side, record failures, and mark
// the page ready when all have settled. Nothing waits on a request it does not need.
import { startHeroVideo } from './hero.js?v=20261122e';
import { initReel } from './hero_reel.js?v=20261214a';
import { initMedia } from './media.js?v=20261214a';
import { initTaskZoom } from './task_zoom.js?v=20261210a';
import { initToc } from './toc.js?v=20261212a';
import { liveChart, playOnView, LOOP_MS } from './reveal_dom.js?v=20261210b';
import { initMethod } from './method.js?v=20261210a';
import { fitMethod } from './method_fit.js?v=20261124a';
import { initTrainingRun } from './training_run.js?v=20261210i';
import { initRace } from './race.js?v=20261214g';
import { initCite, initPaperCredits } from './cite.js';
import { initWhy, WHY_EXAMPLES } from './why.js?v=20261122g';
import { initTargets } from './targets.js?v=20261214c';
import { initVideoDialog } from './video_dialog.js';
import * as paper from './lib/paper_figures.js?v=20261212a';

const root = document.documentElement;
const errors = [];
const params = new URLSearchParams(location.search);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const still = reduced || params.has('still');
const hero = document.getElementById('hero');

// Keep the full affiliation line within the title column, including after fonts load.
const affiliations = hero.querySelector('.affiliations-row');
const fitAffiliations = () => {
  affiliations.style.fontSize = '';
  const base = parseFloat(getComputedStyle(affiliations.parentElement).fontSize); // the note's size, from the CSS
  affiliations.style.fontSize = `${base}px`;
  const width = affiliations.clientWidth;
  const natural = affiliations.scrollWidth;
  if (width && natural > width) affiliations.style.fontSize = `${base * width / natural}px`;
};
new ResizeObserver(fitAffiliations).observe(affiliations.parentElement);
document.fonts.ready.then(fitAffiliations);


async function guard(name, fn, onFail) {
  try {
    await fn();
  } catch (e) {
    errors.push(`${name}: ${e.message}`);
    console.error(name, e);
    onFail?.(e);
  }
}

async function getJSON(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} returned ${r.status}`);
  return r.json();
}

// KaTeX is fetched only by the equations, so a slow CDN holds up nothing else.
const KATEX = 'https://cdn.jsdelivr.net/npm/katex@0.16.11/dist/';
function load(tag, attrs) {
  return new Promise((resolve, reject) => {
    const el = Object.assign(document.createElement(tag), attrs, { crossOrigin: 'anonymous' });
    el.onload = resolve;
    el.onerror = () => reject(new Error(`${attrs.src || attrs.href} did not load`));
    document.head.append(el);
  });
}
const loadKatex = () => Promise.all([
  load('link', { rel: 'stylesheet', href: `${KATEX}katex.min.css`, integrity: 'sha384-nB0miv6/jRmo5UMMR1wu3Gz6NLsoTkbqJghGIsx//Rlm+ZU03BU6SQNC66uf4l5+' }),
  load('script', { src: `${KATEX}katex.min.js`, integrity: 'sha384-7zkQWkzuo3B5mTepMUcHkMB5jZaolc2xDwL6VFqjFALcbeS9Ggm/Yr2r3Dy4lfFg' }),
]);

// Display equations take their one-line form, or their stacked form where one line would need sideways
// scrolling; they refit when their width changes and once the math fonts have loaded.
function renderEquation(el) {
  let width = 0;
  const fit = () => {
    if (el.clientWidth === width) return;
    width = el.clientWidth;
    window.katex.render(el.dataset.tex, el, { displayMode: true, throwOnError: false });
    if (el.dataset.texStacked && el.scrollWidth > el.clientWidth + 1) {
      window.katex.render(el.dataset.texStacked, el, { displayMode: true, throwOnError: false });
    }
  };
  fit();
  new ResizeObserver(fit).observe(el);
  document.fonts.ready.then(() => { width = 0; fit(); });
}

// The reel plays before any data arrives; the decision overlay joins it when hero_reel.json does.
let playback = null;
await guard('video', () => {
  playback = startHeroVideo(hero, { still, noAutoplay: params.has('noautoplay') });
});
// Landing intro (site.css): hold the reel on its first frame until the intro shows it, so the first decision is seen.
if ('intro' in root.dataset) {
  const gate = Boolean(playback && !playback.still);
  let gated = gate;
  if (gate) {
    const running = playback.running;
    playback.running = () => !gated && running();
    playback.sync();
  }
  Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 700))]).then(() => {
    requestAnimationFrame(() => root.classList.add('intro-go'));
    if (gate) setTimeout(() => { gated = false; playback.sync(); }, 1000);
  });
}

await Promise.all([
  guard('media', () => initMedia(document, { still })),
  guard('task zoom', () => initTaskZoom(document, { still })),
  guard('hero', async () => {
    const data = await getJSON(params.get('heroData') || 'static/data/hero_reel.json?v=20261214d');
    if (!playback) throw new Error('the hero video did not start');
    hero.querySelector('.provenance').textContent = 'Illustrated action selection over real runs · 3× between decisions';
    initReel(hero, data, playback);
  }, () => hero.classList.add('no-overlay')),
  guard('paper figures', async () => {
    const figs = await getJSON(params.get('figData') || 'static/data/paper_figs.json?v=20261210a');
    // each chart plays as it comes into view; small multiples are drawn shorter than single charts
    const mount = (id, specs, size) => {
      const fig = document.getElementById(id);
      if (!fig) return []; // a panel shown inside a training run's chart instead
      const svgs = fig.querySelectorAll('svg.chart');
      const charts = specs.map((spec, i) => liveChart(svgs[i], spec, size));
      playOnView(fig, charts, { still });
      return charts;
    };
    paper.fig9Specs(figs).forEach((spec, i) => {
      // a chart's proportions, about 1.6:1
      // the dexterous charts share a row, so each is narrower and drawn taller for its width
      const paired = document.getElementById(`fig-9-${figs.fig9.panels[i].key}`)?.closest('.dex-panels, .dex-tasks');
      // YAM's chart stands beside its stacked runs, as tall as both together
      const key = figs.fig9.panels[i].key;
      const beside = key === 'yam' ? document.querySelector('#yam-compare .compare-stage')
        : key === 'droid' ? document.querySelector('.droid-demo .zoom-stage') : null;
      mount(`fig-9-${figs.fig9.panels[i].key}`, [spec], { aspect: paired ? 0.56 : 0.62, minH: 260, maxH: 440, heightSource: beside });
    });
    const fig = document.getElementById('fig-7');
    const svgs = [...fig.querySelectorAll('svg.chart')];
    // one row of panels on wide screens, where they share the y axis's numbers
    const oneRow = matchMedia('(min-width: 1100px)');
    const specs = paper.fig7Specs(figs, 'model-free', { row: oneRow.matches });
    // about square in one row
    const charts = specs.map((spec, i) => liveChart(svgs[i], spec, { aspect: 1, minH: 230, maxH: 390 }));
    // Once the model-free curves have all finished drawing, a pause to read their ends, then the model-based ones play.
    // Only once, and never after the reader has picked a family themselves.
    const AUTO_MS = 2600;
    let family = 'model-free';
    const auto = { timer: 0, due: false, off: still, inView: false };
    const ended = charts.map(() => false);
    const advance = () => {
      auto.due = false;
      if (auto.off || family !== 'model-free') return;
      auto.off = true;
      select('model-based');
    };
    const arrive = () => { auto.timer = 0; if (auto.inView && !document.hidden) advance(); else auto.due = true; };
    const players = charts.map((chart, i) => ({
      el: chart.el,
      get ms() { return chart.ms; },
      paint(t) {
        chart.paint(t);
        ended[i] = t === Infinity;
        clearTimeout(auto.timer);
        auto.timer = 0;
        auto.due = false;
        if (!auto.off && family === 'model-free' && ended.every(Boolean)) auto.timer = setTimeout(arrive, AUTO_MS);
      },
    }));
    playOnView(fig, players, { still });
    new IntersectionObserver(([e]) => { auto.inView = e.isIntersecting; if (auto.inView && auto.due) advance(); }, { threshold: 0.35 }).observe(fig);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && auto.inView && auto.due) advance(); });
    const filter = fig.querySelector('.method-filter');
    const buttons = [...filter.querySelectorAll('button')];
    const select = (chosen, replay = true) => {
      family = chosen;
      const next = paper.fig7Specs(figs, family, { row: oneRow.matches });
      const keys = new Set(next.flatMap(spec => spec.series.map(s => s.key)));
      fig.querySelectorAll('[data-series]').forEach(el => { el.hidden = el.dataset.series !== 'base' && !keys.has(el.dataset.series); });
      filter.querySelector('.method-switch').dataset.family = family;
      buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.family === family)));
      next.forEach((spec, i) => {
        svgs[i].setAttribute('aria-label', `${spec.header.title}: success rate against environment steps; ${spec.series.map(s => s.label).join(', ')}; and the base policy.`);
        charts[i].setSpec(spec);
      });
      if (!still && replay) fig.querySelector('.replay').click();
    };
    oneRow.addEventListener('change', () => select(family, false));
    buttons.forEach(button => button.addEventListener('click', () => {
      auto.off = true;
      clearTimeout(auto.timer);
      if (button.getAttribute('aria-pressed') !== 'true') select(button.dataset.family);
    }));
    select('model-free');
    filter.hidden = false;
  }, () => document.body.classList.add('figs-failed')),
  guard('why', async () => {
    const fig = document.querySelector('#why .why');
    const why = initWhy(fig);
    const load = (k) => getJSON(`static/data/credit_lag/${k}.json?v=20261122b`);
    // a task at random on each visit; a few seconds after one finishes playing, a different one starts (in place of the
    // charts' own rewind)
    let shown = still ? 0 : Math.floor(Math.random() * WHY_EXAMPLES);
    why.show(await load(shown));
    const NEXT_MS = LOOP_MS;
    let timer = 0, due = false, inView = false;
    async function next() {
      due = false;
      shown = (shown + 1 + Math.floor(Math.random() * (WHY_EXAMPLES - 1))) % WHY_EXAMPLES;
      why.show(await load(shown));
      fig.querySelector('.replay').click();
    }
    // the next task waits for the figure to be on screen
    const arrive = () => { if (inView && !document.hidden) next(); else due = true; };
    const player = {
      el: why.el,
      get ms() { return why.ms; },
      paint(t) {
        why.paint(t);
        clearTimeout(timer);
        timer = 0;
        due = false;
        if (t === Infinity && !still) timer = setTimeout(arrive, NEXT_MS);
      },
    };
    // the two #why figures take turns (group 'why'); this one stops once less than a third of it is in view
    playOnView(fig, [player], { still, group: 'why', keep: 0.35, loop: 0 });
    new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView && due) next(); }, { threshold: 0.35 }).observe(fig);
    document.addEventListener('visibilitychange', () => { if (!document.hidden && inView && due) next(); });
  }, () => document.body.classList.add('why-failed')),
  guard('targets', () => {
    const fig = document.querySelector('#why .targets');
    // starts once it is all in view, taking its turn after the replay figure above (group 'why')
    playOnView(fig, [initTargets(fig)], { still, group: 'why', start: 0.9, keep: 0.35 });
  }, () => document.body.classList.add('targets-failed')),
  // the method plays while in view: paused when scrolled away, carrying on when back
  guard('method', () => initMethod(document.getElementById('method'), { still, reduced })),
  guard('method fit', () => fitMethod(document.getElementById('method'))),
  // the YAM and recovery comparisons: both runs in one video, the moments that decide them marked
  guard('comparisons', async () => {
    const [specs, figs] = await Promise.all([getJSON('static/data/comparisons.json?v=20261214e'), getJSON('static/data/paper_figs.json?v=20261210a')]);
    document.querySelectorAll('figure.compare[data-compare]').forEach((fig) => initCompare(fig, specs[fig.dataset.compare], { still }));
    // a training timelapse: each method's evaluation after every round beside it, and VETO's training trials as they end
    document.querySelectorAll('figure.run-fig[data-compare]').forEach((fig) => initTrainingRun(fig, specs[fig.dataset.compare],
      figs.fig9.panels.find((p) => p.key === fig.dataset.panel), { still }));
    // several methods' training runs over one timeline, with each round's training and evaluation results beneath
    for (const race of document.querySelectorAll('figure.race[data-race]')) {
      initRace(race, specs[race.dataset.race], await getJSON(race.dataset.raceData || 'static/data/lightbulb_race.json?v=20261214a'), { still });
    }
  }),
  // the recovery slot shows the real recordings or the replay in simulation, one at a time; the hidden one pauses
  // where it is (out of view) and picks up from there when switched back to
  guard('recovery views', () => {
    const buttons = [...document.querySelectorAll('.compare-views [data-view]')];
    const show = (id) => {
      buttons.forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.view === id));
        document.getElementById(b.dataset.view).hidden = b.dataset.view !== id;
      });
    };
    buttons.forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
  }),
  guard('nav', () => initToc(document.querySelector('.toc'))),
  guard('video dialog', () => initVideoDialog(document)),
  guard('math', async () => {
    if (!document.querySelector('[data-tex]')) return;
    await loadKatex();
    document.querySelectorAll('[data-tex]').forEach(renderEquation);
  }, () => document.querySelectorAll('[data-tex]').forEach((el) => {
    el.textContent = el.dataset.fallback;
    el.classList.add('eq-fallback');
  })),
  guard('paper credits', () => initPaperCredits(document.querySelector('.paper-credits'), { still })),
  guard('closer', () => initCloser(document.querySelector('.closer'), { still })),
  guard('cite', () => initCite(document.getElementById('copy-bib'), document.getElementById('bibtex'))),
]);

if (errors.length) root.dataset.errors = errors.join(' | ');
root.dataset.ready = '1';
