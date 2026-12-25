import type Lenis from "lenis";

let current: Lenis | null = null;
let locks = 0;

export function setLenis(instance: Lenis | null) {
  current = instance;
  if (instance && locks > 0) instance.stop();
}

export function getLenis() {
  return current;
}

export function scrollToId(id: string, immediate = false) {
  const target = document.getElementById(id);
  if (!target) return;
  const nav = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--nav")) || 0;
  const y = window.scrollY + target.getBoundingClientRect().top - nav;
  if (current) current.scrollTo(y, { immediate, force: true, duration: immediate ? undefined : 1.05 });
  else target.scrollIntoView();
}

export function lockScroll() {
  locks += 1;
  current?.stop();
}

export function unlockScroll() {
  locks = Math.max(0, locks - 1);
  if (locks === 0) current?.start();
}
