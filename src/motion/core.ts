// Page-wide motion: smooth scrolling, the custom cursor, magnetic buttons,
// the preloader and intro, and the motion switch. Everything here respects
// prefers-reduced-motion and the on-page pause button.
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
export const headerOffset = () => (innerWidth < 760 ? 64 : 84);

function setupLenis() {
  if (lenis || reduced.matches) return;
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
    b.setAttribute("aria-pressed", String(paused));
    b.textContent = paused ? "Play motion" : "Pause motion";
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
  const top = hash === "#home" ? 0 : target.getBoundingClientRect().top + scrollY;
  if (lenis) lenis.scrollTo(top, { duration: 1.5, easing: (x) => 1 - Math.pow(1 - x, 4) });
  else scrollTo({ top, behavior: still() ? "auto" : "smooth" });
  if (target.tabIndex < 0 && !/^(A|BUTTON|INPUT)$/.test(target.tagName)) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}

/* ---------- Custom cursor ---------- */
function setupCursor() {
  const el = document.querySelector<HTMLElement>("[data-cursor-root]");
  if (!el || !matchMedia("(pointer: fine)").matches) return;
  root.classList.add("has-cursor");
  const dot = el.querySelector<HTMLElement>(".cursor-dot")!;
  const ring = el.querySelector<HTMLElement>(".cursor-ring")!;
  const label = el.querySelector<HTMLElement>("[data-cursor-label]")!;
  gsap.set([dot, ring], { xPercent: 0, yPercent: 0, x: -100, y: -100 });
  const dx = gsap.quickTo(dot, "x", { duration: 0.08, ease: "power3" });
  const dy = gsap.quickTo(dot, "y", { duration: 0.08, ease: "power3" });
  const rx = gsap.quickTo(ring, "x", { duration: 0.45, ease: "power3" });
  const ry = gsap.quickTo(ring, "y", { duration: 0.45, ease: "power3" });
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType !== "mouse") return;
      el.classList.add("is-on");
      dx(e.clientX);
      dy(e.clientY);
      rx(e.clientX);
      ry(e.clientY);
    },
    { passive: true },
  );
  document.addEventListener("pointerover", (e) => {
    const t = e.target instanceof Element ? e.target : null;
    const labelled = t?.closest<HTMLElement>("[data-cursor]");
    const link = t?.closest("a, button, summary, [role='button'], label");
    const text = labelled?.dataset.cursor ?? "";
    el.classList.toggle("is-label", !!text && !(labelled?.closest(".sky[data-sky-mode='play']")));
    el.classList.toggle("is-link", !text && !!link);
    label.textContent = text;
  });
  document.addEventListener("pointerdown", () => el.classList.add("is-down"));
  document.addEventListener("pointerup", () => el.classList.remove("is-down"));
  document.documentElement.addEventListener("pointerleave", () => el.classList.remove("is-on"));
}

/* ---------- Magnetic buttons ---------- */
export function bindMagnetic(scope: ParentNode = document) {
  if (!matchMedia("(pointer: fine)").matches) return () => {};
  const offs: (() => void)[] = [];
  scope.querySelectorAll<HTMLElement>("[data-magnetic]").forEach((el) => {
    const x = gsap.quickTo(el, "x", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
    const y = gsap.quickTo(el, "y", { duration: 0.6, ease: "elastic.out(1, 0.4)" });
    const move = (e: PointerEvent) => {
      if (still()) return;
      const r = el.getBoundingClientRect();
      x((e.clientX - (r.left + r.width / 2)) * 0.32);
      y((e.clientY - (r.top + r.height / 2)) * 0.4);
    };
    const leave = () => {
      x(0);
      y(0);
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerleave", leave);
    offs.push(() => {
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      gsap.set(el, { x: 0, y: 0 });
    });
  });
  return () => offs.forEach((o) => o());
}

/* ---------- Preloader and intro ---------- */
export function runPreloader(onReveal: () => void) {
  const pre = document.querySelector<HTMLElement>("[data-preloader]");
  const finish = () => {
    root.classList.remove("is-loading");
    lenis?.start();
    onReveal();
  };
  if (!pre) return finish();
  const count = pre.querySelector<HTMLElement>("[data-preloader-count]");
  const bar = pre.querySelector<HTMLElement>("[data-preloader-bar]");
  const label = pre.querySelector<HTMLElement>("[data-preloader-label]");
  if (still()) {
    pre.hidden = true;
    finish();
    return;
  }
  const words = ["Folding the paper", "Checking the wind", "Cleared for take-off"];
  const state = { p: 0 };
  const fonts = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1200))]);
  // A second page view in the same visit gets a quick count.
  let seen = false;
  try {
    seen = sessionStorage.getItem("as-preloaded") === "1";
    sessionStorage.setItem("as-preloaded", "1");
  } catch {
    /* storage may be blocked */
  }
  const name = pre.querySelector(".preloader-name");
  gsap.from(name, { yPercent: 40, opacity: 0, duration: 0.9, ease: "power3.out" });
  const tl = gsap.timeline({ paused: true });
  tl.to(state, {
    p: 100,
    duration: seen ? 0.35 : 0.85,
    ease: "power2.inOut",
    onUpdate: () => {
      const v = Math.round(state.p);
      if (count) count.textContent = String(v).padStart(3, "0");
      if (bar) bar.style.transform = `scaleX(${state.p / 100})`;
      if (label) label.textContent = words[Math.min(2, Math.floor(state.p / 34))];
    },
  });
  tl.add(() => finish(), "+=0.05");
  tl.fromTo(pre, { clipPath: "inset(0% 0% 0% 0%)" }, { clipPath: "inset(0% 0% 100% 0%)", duration: 0.8, ease: "power4.inOut" }, "<");
  tl.to(name, { yPercent: -60, opacity: 0, duration: 0.6, ease: "power3.in" }, "<");
  tl.add(() => {
    pre.hidden = true;
  });
  void fonts.then(() => tl.play());
}

/** The hero arrives: headline lines rise, then the supporting pieces. */
export function playIntro() {
  const lines = document.querySelectorAll<HTMLElement>("[data-hero-lines] .line-inner");
  const bits = document.querySelectorAll<HTMLElement>("[data-intro], .now-card, .hero-bottom, .site-header");
  if (still()) return;
  const tl = gsap.timeline({ defaults: { ease: "expo.out" } });
  tl.from(lines, { yPercent: 115, rotate: 4, duration: 1.4, stagger: 0.09 }, 0.05);
  tl.from(bits, { y: 34, opacity: 0, duration: 1.1, stagger: 0.06, clearProps: "transform,opacity" }, 0.35);
}

export function initCore() {
  root.classList.add("js");
  setupLenis();
  setupCursor();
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
  // Hide the header while reading down; bring it back on the way up.
  let lastY = scrollY;
  addEventListener(
    "scroll",
    () => {
      const y = scrollY;
      if (Math.abs(y - lastY) < 6) return;
      root.classList.toggle("is-hidden-header", y > lastY && y > innerHeight * 0.8);
      lastY = y;
    },
    { passive: true },
  );
  void document.fonts?.ready.then(() => ScrollTrigger.refresh());
  addEventListener("load", () => ScrollTrigger.refresh());
}
