// Copy the BibTeX entry to the clipboard.
export function initCite(button, pre) {
  const label = button.textContent;
  button.addEventListener('click', async () => {
    const text = pre.textContent;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = Object.assign(document.createElement('textarea'), { value: text });
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    button.textContent = 'Copied';
    setTimeout(() => { button.textContent = label; }, 1500);
  });
}

// Reveal the title, authors, and affiliations together as a paper-style closing credit.
export function initPaperCredits(credits, { still = false } = {}) {
  if (!credits || still) return;
  credits.classList.add('is-ready');
  const reveal = () => { credits.classList.add('is-visible'); observer.disconnect(); };
  const observer = new IntersectionObserver(entries => {
    if (entries.some(entry => entry.isIntersecting)) reveal();
  }, { threshold: .15 });
  observer.observe(credits);
  credits.addEventListener('focusin', reveal, { once: true });
}
