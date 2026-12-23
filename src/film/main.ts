// "From Here to What's Next": the page's entry. Every word is already in the
// prerendered HTML. This file adds the light layers straight away (the belt's
// 2D art, the cabin and the arrivals board), then loads the WebGL film and the
// passport on the first sign of a visitor (pointer, touch, key or scroll),
// and the city game only as it comes near.
import "./film.css";
import "./cut/places.css";
import "./static.css";
import "./credits.css";
import fallback from "../content/fallback.json";
import { validateSnapshot, fetchContent } from "../lib/content";
import { toPlaces } from "./countries";
import { configuredProject, configuredAnalytics } from "../lib/settings";
import { renderProjectDetail } from "../lib/render";
import { createAnalytics, type EventName } from "../lib/analytics";
import type { SkyControls } from "../sky/game";
import { renderFilm } from "./markup";
import { CITIES } from "./cases";
import { bindWork } from "./work";
import { bindCabin } from "./cabin";
import { bindRunway } from "./runway";
import { bindArrivals } from "./arrivals";
import { bindHold } from "./hold";
import { CONTROLS_AT, setGlider, yAt } from "./scroll";

const root = document.documentElement;
const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");
const still = () => reducedQuery.matches;
let content = validateSnapshot(fallback).content;
const base = import.meta.env.BASE_URL;
const config = configuredProject(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const track = createAnalytics(config, configuredAnalytics(import.meta.env.VITE_ANALYTICS_ENABLED));
const portfolio = document.querySelector<HTMLElement>("#portfolio")!;
const dialog = document.querySelector<HTMLDialogElement>("#project-dialog")!;
const detail = document.querySelector<HTMLElement>("#project-detail")!;
const status = document.querySelector<HTMLElement>("#content-status")!;

// boot.js has already tagged the page before first paint (js, still, no-gl).
// If it didn't run, decide here. A GPU that refuses a context is caught where
// the film and the passport start.
if (!root.classList.contains("js")) {
  root.classList.add("js");
  if (still()) root.classList.add("still");
  if (!("WebGL2RenderingContext" in window)) root.classList.add("no-gl");
}
const gl = !root.classList.contains("no-gl");

/* ---------- Old links keep working ---------- */
const ALIASES: Record<string, string> = { "#home": "#departures", "#about": "#controls", "#experience": "#arrivals", "#skills": "#cabin", "#projects": "#work", "#impact": "#work", "#writing": "#notes" };
if (ALIASES[location.hash]) history.replaceState(null, "", ALIASES[location.hash]);

// The cockpit lives inside the film's sticky frame, so its link points at the
// moment in the film where the cockpit is open, not at the top of the film.
function controlsY(hash: string) {
  const film = document.getElementById("departures");
  if (hash !== "#controls" || !film || still() || root.classList.contains("no-gl")) return null;
  return yAt(film, CONTROLS_AT);
}
{
  const y = controlsY(location.hash);
  if (y !== null) addEventListener("load", () => scrollTo(0, y), { once: true });
}

/* ---------- Project notes in a dialog, with deep links ---------- */
let opener: HTMLElement | null = null;
let returnHash = "#work";
function openProject(slug: string) {
  const project = content.projects.find((p) => p.slug === slug);
  if (!project) {
    if (dialog.open) dialog.close();
    status.textContent = "This project is no longer published.";
    return;
  }
  detail.innerHTML = renderProjectDetail(project, content, base);
  if (!dialog.open) dialog.showModal();
  track("project_view", { project_id: project.id, path: location.pathname + "#work/" + slug });
}
// The opened bag's illustration shifts in layers under a mouse, then settles
// when the pointer leaves. No loop runs; each move just sets two numbers.
detail.addEventListener("pointermove", (ev) => {
  if (ev.pointerType !== "mouse" || still()) return;
  const art = (ev.target as Element).closest<HTMLElement>(".unpack");
  if (!art) return;
  const r = art.getBoundingClientRect();
  art.style.setProperty("--px", (((ev.clientX - r.left) / r.width) * 2 - 1).toFixed(3));
  art.style.setProperty("--py", (((ev.clientY - r.top) / r.height) * 2 - 1).toFixed(3));
});
detail.addEventListener("pointerleave", () => {
  const art = detail.querySelector<HTMLElement>(".unpack");
  art?.style.removeProperty("--px");
  art?.style.removeProperty("--py");
});
function routeProject() {
  const match = location.hash.match(/^#work\/([a-z0-9-]+)$/);
  if (match) openProject(match[1]);
  else if (dialog.open) dialog.close();
}
function closeProject() {
  dialog.close();
  if (location.hash.startsWith("#work/")) history.replaceState(null, "", returnHash);
  opener?.focus({ preventScroll: true });
}
document.querySelector("#close-dialog")!.addEventListener("click", closeProject);
dialog.addEventListener("cancel", (event) => {
  event.preventDefault();
  closeProject();
});
dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) closeProject();
});
addEventListener("hashchange", () => {
  if (ALIASES[location.hash]) return location.replace(ALIASES[location.hash]);
  routeProject();
});
document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("a,button") : null;
  if (!target) return;
  if (target.hasAttribute("data-project")) {
    event.preventDefault();
    opener = target;
    returnHash = target.closest("#hold") ? "#hold" : "#work";
    const slug = target.dataset.project!;
    history.pushState(null, "", "#work/" + slug);
    openProject(slug);
    return;
  }
  if (target.dataset.event)
    track(target.dataset.event as EventName, {
      ...(target.dataset.projectId ? { project_id: target.dataset.projectId } : {}),
      ...(target.dataset.linkId ? { link_id: target.dataset.linkId } : {}),
      ...(target.dataset.platform ? { platform: target.dataset.platform } : {}),
    });
});

/* ---------- Navigation menu on small screens ---------- */
const menu = document.querySelector<HTMLButtonElement>(".menu-toggle")!;
const nav = document.querySelector<HTMLElement>("#main-nav")!;
menu.hidden = false;
function closeMenu() {
  menu.setAttribute("aria-expanded", "false");
  menu.setAttribute("aria-label", "Open navigation menu");
  nav.classList.remove("is-open");
}
menu.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") !== "true";
  menu.setAttribute("aria-expanded", String(open));
  menu.setAttribute("aria-label", open ? "Close navigation menu" : "Open navigation menu");
  nav.classList.toggle("is-open", open);
});
nav.addEventListener("click", (event) => {
  if (event.target instanceof Element && event.target.closest("a")) closeMenu();
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && menu.getAttribute("aria-expanded") === "true") {
    closeMenu();
    menu.focus();
  }
});
document.addEventListener("click", (event) => {
  if (event.target instanceof Node && !nav.contains(event.target) && !menu.contains(event.target)) closeMenu();
});
// The header steps aside while the film runs under it and comes back on the
// way up, so it never sits on top of a card or the cockpit copy.
let lastY = scrollY;
const avatar = document.querySelector<HTMLElement>(".monogram .av");
let glance = 0;
addEventListener(
  "scroll",
  () => {
    const y = scrollY;
    if (Math.abs(y - lastY) > 6) {
      const down = y > lastY;
      root.classList.toggle("is-hidden-header", down && y > 120);
      if (avatar && !still()) {
        avatar.classList.toggle("is-down", down);
        avatar.classList.toggle("is-up", !down);
        clearTimeout(glance);
        glance = window.setTimeout(() => avatar.classList.remove("is-up", "is-down"), 600);
      }
    }
    lastY = y;
  },
  { passive: true },
);

/* ---------- The header avatar: says hello once, then waves when you point at it ---------- */
if (avatar && !still()) {
  window.setTimeout(() => {
    avatar.classList.add("is-hello");
    window.setTimeout(() => avatar.classList.remove("is-hello"), 2300);
  }, 1500);
}

/* ---------- Light layers: bound now, rebound when live content arrives ---------- */
let unbind: (() => void)[] = [];
function bindLight() {
  unbind.forEach((f) => f());
  unbind = [];
  const q = (id: string) => document.getElementById(id);
  const work = q("work"),
    cabin = q("cabin"),
    arrivals = q("arrivals"),
    hold = q("hold");
  if (work) unbind.push(bindWork(work, still));
  if (cabin) unbind.push(bindCabin(cabin, still));
  if (arrivals) unbind.push(bindArrivals(arrivals, still));
  if (hold) unbind.push(bindHold(hold, still));
  const onward = document.getElementById("contact");
  if (onward) unbind.push(bindRunway(onward, still));
}

/* ---------- The heavy layers: WebGL film, passport and Lenis ---------- */
let heavy: (() => void)[] = [];
let heavyLoaded = false;
async function bindHeavy() {
  heavyLoaded = true;
  heavy.forEach((f) => f());
  heavy = [];
  const film = document.getElementById("departures");
  const passport = document.getElementById("passport");
  const [{ mountFilm }, { bindPassport }, pages, THREE] = await Promise.all([import("./film"), import("./passport"), import("./passport-pages"), import("three")]);
  if (film && gl && !still()) {
    try {
      const f = mountFilm(film, CITIES, base, toPlaces(content.travel_places));
      THREE.DefaultLoadingManager.onLoad = () => f.ready();
      THREE.DefaultLoadingManager.onProgress = () => f.render();
      // A slow or failed texture must never strand the poster.
      const timer = setTimeout(() => f.ready(), 8000);
      heavy.push(() => {
        clearTimeout(timer);
        f.destroy();
      });
    } catch {
      root.classList.add("no-gl");
    }
  }
  if (passport) heavy.push(bindPassport(passport, () => pages.buildPages(content, base), still, gl));
}
function startSmoothScroll() {
  if (still()) return;
  void import("lenis").then(({ default: Lenis }) => {
    // Lenis smooths the wheel only. It runs on demand: no frame is drawn while
    // the page is at rest, and touch scrolling stays native.
    const lenis = new Lenis({ lerp: 0.1, smoothWheel: true, autoRaf: false, syncTouch: false });
    // Lenis only needs frames while it moves. A new scrollTo can take a frame
    // or two to report that it is scrolling, so every kick buys a few frames.
    let running = false, grace = 0;
    const loop = (t: number) => {
      lenis.raf(t);
      if (lenis.isScrolling || grace-- > 0) requestAnimationFrame(loop);
      else running = false;
    };
    const kick = () => {
      grace = 3;
      if (running) return;
      running = true;
      requestAnimationFrame(loop);
    };
    addEventListener("wheel", kick, { passive: true });
    setGlider({
      scrollTo: (y, o) => {
        lenis.scrollTo(y, o);
        kick();
      },
    });
    new MutationObserver(() => (dialog.open ? lenis.stop() : lenis.start())).observe(dialog, { attributes: true, attributeFilter: ["open"] });
    addEventListener("sky-play", (event) => ((event as CustomEvent<boolean>).detail ? lenis.stop() : lenis.start()));
    document.addEventListener("click", (event) => {
      const a = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href^="#"]') : null;
      const id = a?.getAttribute("href");
      if (!a || !id || id.length < 2 || id.startsWith("#work/")) return;
      const el = document.querySelector<HTMLElement>(id);
      if (!el) return;
      event.preventDefault();
      history.pushState(null, "", id);
      lenis.scrollTo(controlsY(id) ?? el, { duration: 1.4 });
      kick();
    });
  });
}
function enhance() {
  void bindHeavy().catch(() => root.classList.add("no-gl"));
  startSmoothScroll();
}

/* ---------- The game after the credits, loaded as it approaches ---------- */
let sky: SkyControls | null = null;
let skyObserver: IntersectionObserver | null = null;
function bindSky() {
  skyObserver?.disconnect();
  sky?.destroy();
  sky = null;
  const el = document.querySelector<HTMLElement>("[data-sky]");
  if (!el) return;
  document.querySelectorAll<HTMLElement>("[data-interactive]").forEach((x) => (x.hidden = false));
  skyObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      skyObserver?.disconnect();
      void import("../sky/game")
        .then(({ initSky }) => {
          if (el.isConnected) sky = initSky(el, { base });
        })
        .catch(() => el.classList.add("is-unsupported"));
    },
    { rootMargin: "60% 0px" },
  );
  skyObserver.observe(el);
}
addEventListener("sky-play", (event) => root.classList.toggle("is-flying", (event as CustomEvent<boolean>).detail));
// The header button and the line under the hero both lead to the game. Once the
// page has arrived there, the game's own start button takes the focus, so a
// keyboard visitor can press Enter and fly.
document.addEventListener("click", (event) => {
  const a = event.target instanceof Element ? event.target.closest('a[href="#credits"]') : null;
  if (!a) return;
  setTimeout(() => document.querySelector<HTMLButtonElement>("[data-sky-play]:not([hidden])")?.focus({ preventScroll: true }), still() ? 50 : 1500);
});

bindLight();
bindSky();
routeProject();
track("page_view");

// The poster and every word are painted first. The 3D layers load on the first
// sign of a visitor (a pointer moving, a touch, a key, a scroll), so a phone
// that is only glanced at never pays for them and the first paint stays quick.
{
  const signals = ["pointermove", "pointerdown", "touchstart", "wheel", "keydown", "scroll", "focusin"] as const;
  const start = () => {
    signals.forEach((s) => removeEventListener(s, start, true));
    enhance();
  };
  signals.forEach((s) => addEventListener(s, start, { passive: true, capture: true }));
  if (scrollY > 0 || location.hash) start();
}

/* ---------- Live content from Supabase, read with the publishable key ---------- */
async function refresh() {
  if (!config) return;
  portfolio.setAttribute("aria-busy", "true");
  try {
    const fresh = await fetchContent(config);
    if (JSON.stringify(fresh) === JSON.stringify(content)) return;
    content = fresh;
    portfolio.innerHTML = renderFilm(content, base);
    const p = content.profile[0];
    if (p) {
      document.querySelector("#nav-name")!.textContent = p.name;
      document.title = `${p.name} · ${p.title}`;
      document.querySelector('meta[name="description"]')?.setAttribute("content", p.introduction);
    }
    bindLight();
    bindSky();
    if (heavyLoaded) void bindHeavy();
    routeProject();
  } catch {
    // The bundled public snapshot is an expected offline path.
    status.textContent = "Showing a saved portfolio while the latest version is unavailable.";
    setTimeout(() => (status.textContent = ""), 7000);
  } finally {
    portfolio.removeAttribute("aria-busy");
  }
}
void refresh();
