// Keeps the method section on one screen: measures everything in it but the drawing (heading, step bar, caption,
// padding and gaps) into --method-chrome, which the stylesheet subtracts from the window's height to size the drawing.
export function fitMethod(section) {
  const figure = section.querySelector('.method-anim');
  let last = -1;
  function measure() {
    const cs = getComputedStyle(section);
    const px = (v) => parseFloat(v) || 0;
    const others = [...section.children].filter((n) => n !== figure && getComputedStyle(n).display !== 'none');
    let chrome = px(cs.paddingTop) + px(cs.paddingBottom) + px(cs.rowGap) * others.length;
    for (const n of others) {
      const s = getComputedStyle(n);
      chrome += n.offsetHeight + px(s.marginTop) + px(s.marginBottom);
    }
    chrome = Math.ceil(chrome);
    if (chrome === last) return;
    last = chrome;
    section.style.setProperty('--method-chrome', `${chrome}px`);
  }
  measure();
  const ro = new ResizeObserver(measure);
  for (const n of section.children) if (n !== figure) ro.observe(n);
  addEventListener('resize', measure);
  document.fonts?.ready.then(measure);
}
