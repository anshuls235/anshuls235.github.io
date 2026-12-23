// One place to move the page, so buttons and links glide through Lenis when it
// runs and jump natively when it doesn't (reduced motion, no script yet).
interface Glider { scrollTo(target: number, options?: { immediate?: boolean; duration?: number }): void }
let glider: Glider | null = null;
export const setGlider = (g: Glider | null) => void (glider = g);
export const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export function goTo(y: number) {
  if (glider && !reduced()) glider.scrollTo(y, { duration: 1.2 });
  else scrollTo({ top: y, behavior: "auto" });
}
/** 0 to 1 through a tall pinned section. */
export function progressOf(section: HTMLElement) {
  const r = section.getBoundingClientRect();
  return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
}
export function yAt(section: HTMLElement, p: number) {
  return section.getBoundingClientRect().top + scrollY + p * (section.offsetHeight - innerHeight);
}

// The film's length in small-viewport heights: the trip outside, then the
// flight deck. film.css sets the section to their sum plus one screen.
export const OUTSIDE_SVH = 865, DECK_SVH = 470;
/** Where on the film the captain has turned round and the copy is up. */
export const CONTROLS_AT = (OUTSIDE_SVH + DECK_SVH * 0.92) / (OUTSIDE_SVH + DECK_SVH);
