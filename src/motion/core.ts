// Lenis and ScrollTrigger share one clock. Reader and system preferences take precedence.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Lenis from "lenis";

gsap.registerPlugin(ScrollTrigger);

const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const KEY = "portfolio-motion";
let paused = (() => {
  try {
    return localStorage.getItem(KEY) === "paused";
  } catch {
    return false;
  }
})();
let lenis: Lenis | null = null;
const listeners = new Set<() => void>();

/** True when the page should hold still: reduced motion, or paused by the reader. */
export const still = () => reduced.matches || paused;
export const smoothScroller = () => lenis;
export function onMotionChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export const headerOffset = () => 18;

function setupLenis() {
  if (lenis || still()) return;
  lenis = new Lenis({ lerp: 0.09, smoothWheel: true, wheelMultiplier: 1, touchMultiplier: 1.4 });
  lenis.on("scroll", ScrollTrigger.update);
  if (root.classList.contains("is-loading") || root.classList.contains("is-flying")) lenis.stop();
}
function teardownLenis() {
  lenis?.destroy();
  lenis = null;
}
gsap.ticker.add((t) => lenis?.raf(t * 1000));
gsap.ticker.lagSmoothing(0);

function syncMotion() {
  root.dataset.motion = still() ? "paused" : "running";
  document.querySelectorAll<HTMLButtonElement>("[data-motion-toggle]").forEach((b) => {
    b.setAttribute("aria-pressed", String(still()));
    b.disabled = reduced.matches;
    b.textContent = reduced.matches ? "Motion reduced" : paused ? "Play motion" : "Pause motion";
  });
  document.querySelectorAll<HTMLAnchorElement>("[data-orbit-cue]").forEach((a) => {
    a.href = still() ? "#about" : "#orbit";
  });
  listeners.forEach((fn) => fn());
}

/** In-page links glide; project deep links are handled by main.ts. */
function onAnchor(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey) return;
  const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
  if (!a || a.hasAttribute("data-project")) return;
  const hash = a.getAttribute("href")!;
  if (hash === "#" || hash.startsWith("#work/")) return;
  const target = hash === "#home" ? document.body : document.querySelector<HTMLElement>(hash);
  if (!target) return;
  event.preventDefault();
  history.pushState(null, "", hash === "#home" ? location.pathname + location.search : hash);
  const top = hash === "#home" ? 0 : Math.max(0, target.getBoundingClientRect().top + scrollY - headerOffset());
  if (lenis) lenis.scrollTo(top, { duration: 1.5, easing: (x) => 1 - Math.pow(1 - x, 4) });
  else scrollTo({ top, behavior: still() ? "auto" : "smooth" });
  if (target.tabIndex < 0 && !/^(A|BUTTON|INPUT)$/.test(target.tagName)) target.setAttribute("tabindex", "-1");
  if (hash !== "#orbit") target.focus({ preventScroll: true });
}

export function initCore() {
  root.classList.add("js");
  setupLenis();
  syncMotion();
  document.addEventListener("click", onAnchor);
  document.addEventListener("click", (e) => {
    const b = e.target instanceof Element ? e.target.closest("[data-motion-toggle]") : null;
    if (!b) return;
    paused = !paused;
    try {
      localStorage.setItem(KEY, paused ? "paused" : "running");
    } catch {
      /* private mode */
    }
    if (still()) teardownLenis();
    else setupLenis();
    syncMotion();
  });
  reduced.addEventListener("change", () => {
    if (reduced.matches) teardownLenis();
    else setupLenis();
    syncMotion();
    ScrollTrigger.refresh();
  });
  const dialog = document.querySelector<HTMLDialogElement>("#project-dialog");
  if (dialog) new MutationObserver(() => (dialog.open ? lenis?.stop() : lenis?.start())).observe(dialog, { attributes: true, attributeFilter: ["open"] });
  // The city game owns the screen while you fly.
  addEventListener("sky-play", (event) => {
    const flying = (event as CustomEvent<boolean>).detail;
    root.classList.toggle("is-flying", flying);
    if (flying) lenis?.stop();
    else lenis?.start();
  });
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
  addEventListener("load", () => ScrollTrigger.refresh());
}
