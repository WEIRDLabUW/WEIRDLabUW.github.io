// A row of marks under a maze panel, one per episode: a check once a played episode reached the goal, a veto sign
// once one ran out of steps, and a faint dot for each episode still to come. Colours come from the stylesheet (the
// panel's verifier colour).
const NS = 'http://www.w3.org/2000/svg';
const PITCH = 10, MID = 6;

function el(name, attrs, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  parent.appendChild(e);
  return e;
}

/** The mark for each state, drawn in a PITCH-wide cell. */
const MARK = {
  reached: (g) => el('path', { d: 'M1.4 6.3L4 8.9L8.7 3.3' }, g),
  missed: (g) => { el('circle', { cx: 5, cy: MID, r: 3.7 }, g); el('path', { d: 'M2.4 8.6L7.6 3.4' }, g); },
  todo: (g) => el('circle', { cx: 5, cy: MID, r: 1.4 }, g),
};

/** Whether an episode reached the goal: its own flag when it has one, else where its path ends. */
export function reachedGoal(ep, goal, reach = 0.5) {
  if (typeof ep.reached === 'boolean') return ep.reached;
  const [x, y] = ep.path.at(-1);
  return Math.hypot(x - goal[0], y - goal[1]) < reach;
}

/**
 * Fills `svg` with `count` cells and returns paint(f) for a replay frame f = {done, live, steps}: finished episodes
 * show their outcome, and so does the running one once its whole path is drawn. `episodes` may still be growing.
 */
export function goalRow(svg, episodes, goal, count = episodes.length) {
  svg.replaceChildren();
  svg.setAttribute('viewBox', `0 0 ${count * PITCH} ${2 * MID}`);
  const cells = Array.from({ length: count }, (_, k) => ({ g: el('g', { transform: `translate(${k * PITCH} 0)` }, svg), state: '' }));
  let shownBefore = -1;
  return function paint(f) {
    const ep = episodes[f.live];
    const shown = Math.min(count, Math.max(0, f.done) + (ep && f.steps >= ep.path.length - 1 ? 1 : 0));
    if (shown === shownBefore) return;
    shownBefore = shown;
    cells.forEach((c, k) => {
      const state = k >= shown || !episodes[k] ? 'todo' : reachedGoal(episodes[k], goal) ? 'reached' : 'missed';
      if (state === c.state) return;
      c.state = state;
      c.g.replaceChildren();
      c.g.setAttribute('class', state);
      MARK[state](c.g);
    });
  };
}
