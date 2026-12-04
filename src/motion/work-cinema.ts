// Sample movement only when the page or native touch rail actually moves.
// Transform the artwork planes, never the text or the hit targets.
export function bindWorkCinema() {
  const track = document.querySelector<HTMLElement>('[data-work-track]');
  if (!track) return () => {};
  const media = [...track.querySelectorAll<HTMLElement>('.work-media:has(.work-cinema)')];
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  let frame = 0;
  let active = false;
  const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

  function draw() {
    frame = 0;
    if (!active || reduced.matches || root.dataset.motion === 'paused') return;
    const w = root.clientWidth, h = window.innerHeight;
    // All layout reads precede all writes.
    const items = media.map(el => [el, el.getBoundingClientRect()] as const);
    for (const [el, rect] of items) {
      if (rect.right <= -60 || rect.left >= w + 60 || rect.bottom <= -60 || rect.top >= h + 60) continue;
      const across = clamp((rect.left + rect.width / 2 - w / 2) / (w / 2), -1, 1);
      const down = clamp((rect.top + rect.height / 2 - h * .46) / (h * .42), -1, 1);
      el.style.setProperty('--work-sway', `${(across * -28).toFixed(2)}px`);
      el.style.setProperty('--work-float', `${(down * -21).toFixed(2)}px`);
      el.style.setProperty('--work-turn', `${(across * -32).toFixed(2)}deg`);
      el.style.setProperty('--work-pitch', `${(down * 17).toFixed(2)}deg`);
    }
  }
  function request() {
    if (!active || frame || reduced.matches || root.dataset.motion === 'paused') return;
    frame = requestAnimationFrame(draw);
  }
  const section = track.closest('.work') || track;
  const observer = new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    request();
  }, { rootMargin: '100px' });
  observer.observe(section);
  track.addEventListener('scroll', request, { passive: true });
  window.addEventListener('scroll', request, { passive: true });
  window.addEventListener('resize', request, { passive: true });
  reduced.addEventListener('change', request);
  const motionState = new MutationObserver(request);
  motionState.observe(root, { attributes: true, attributeFilter: ['data-motion'] });

  return () => {
    if (frame) cancelAnimationFrame(frame);
    observer.disconnect();
    motionState.disconnect();
    track.removeEventListener('scroll', request);
    window.removeEventListener('scroll', request);
    window.removeEventListener('resize', request);
    reduced.removeEventListener('change', request);
    for (const el of media) {
      for (const name of ['--work-sway', '--work-float', '--work-turn', '--work-pitch']) el.style.removeProperty(name);
    }
  };
}
