// The same split ring and diagonal cut used in the VETO wordmark.
export function appendVetoGlyph(parent, radius) {
  const ns = 'http://www.w3.org/2000/svg';
  const group = document.createElementNS(ns, 'g');
  group.setAttribute('class', 'veto-glyph');
  group.setAttribute('transform', `scale(${radius / 40}) translate(-39.65 35)`);
  for (const [cls, d] of [
    ['veto-ring', 'M8.03 -18.16A35.5 35.5 0 0 1 55.79 -65.92L45.5 -55.63A20.3 22.28 0 0 0 19.75 -29.89ZM71.27 -50.44A35.5 35.5 0 0 1 23.51 -2.68L33.8 -12.97A20.3 22.28 0 0 0 59.55 -38.71Z'],
    ['veto-cut', 'M14.3 0.6L74.55 -59.65L65 -69.2L4.75 -8.95Z'],
  ]) {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('class', cls);
    path.setAttribute('d', d);
    group.append(path);
  }
  parent.append(group);
}
