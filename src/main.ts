import fallback from "./content/fallback.json";
import { validateSnapshot, fetchContent } from "./lib/content";
import { configuredProject, configuredAnalytics } from "./lib/settings";
import { renderSite, renderProjectDetail } from "./lib/render";
import { createAnalytics, type EventName } from "./lib/analytics";
import type { StageControls } from "./gl/stage";
import type { SkyControls } from "./sky/game";

const root = document.documentElement;
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const still = () => reduced.matches || root.dataset.motion === "paused";
root.classList.add("js");
let content = validateSnapshot(fallback).content;
const base = import.meta.env.BASE_URL;
const config = configuredProject(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
const track = createAnalytics(config, configuredAnalytics(import.meta.env.VITE_ANALYTICS_ENABLED));
const portfolio = document.querySelector<HTMLElement>("#portfolio")!;
const dialog = document.querySelector<HTMLDialogElement>("#project-dialog")!;
const detail = document.querySelector<HTMLElement>("#project-detail")!;
const status = document.querySelector<HTMLElement>("#content-status")!;
let opener: HTMLElement | null = null;
let returnHash = "#projects";

function enableInteractions() {
  document.querySelectorAll<HTMLElement>("[data-interactive]").forEach((el) => (el.hidden = false));
}

/* ---------- Project notes in a dialog, with deep links ---------- */
function openProject(slug: string) {
  const project = content.projects.find((p) => p.slug === slug);
  if (!project) {
    if (dialog.open) dialog.close();
    status.classList.remove("sr-only");
    status.textContent = "This project is no longer published.";
    return;
  }
  detail.innerHTML = renderProjectDetail(project, content, base);
  if (!dialog.open) dialog.showModal();
  track("project_view", { project_id: project.id, path: location.pathname + "#work/" + slug });
}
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
addEventListener("hashchange", routeProject);
document.addEventListener("click", (event) => {
  const target = event.target instanceof Element ? event.target.closest<HTMLElement>("a,button") : null;
  if (!target) return;
  if (target.hasAttribute("data-project")) {
    event.preventDefault();
    opener = target;
    returnHash = location.hash.startsWith("#work/") ? "#projects" : location.hash || "#projects";
    const slug = target.dataset.project!;
    history.pushState(null, "", "#work/" + slug);
    openProject(slug);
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

/* ---------- The WebGL stage, loaded once the page is up ---------- */
let stage: StageControls | null = null;
let stageRequested = false;
function startStage(alreadyInteracted = false) {
  if (stageRequested) return;
  stageRequested = true;
  const canvas = document.querySelector<HTMLCanvasElement>("[data-stage]");
  if (!canvas) return;
  const go = () =>
    void import("./gl/stage")
      .then(({ createStage }) => {
        stage = createStage(canvas, { base, still });
      })
      .catch(() => {});
  if (!alreadyInteracted && softwareGL()) {
    // Drawn on the CPU, the scene would hold up the first seconds of the
    // page, so it waits for the visitor to move, scroll or touch.
    const events = ["pointermove", "pointerdown", "wheel", "touchstart", "keydown", "scroll"] as const;
    const once = () => {
      events.forEach((e) => removeEventListener(e, once));
      go();
    };
    events.forEach((e) => addEventListener(e, once, { passive: true }));
    return;
  }
  if ("requestIdleCallback" in window) requestIdleCallback(go, { timeout: 600 });
  else setTimeout(go, 120);
}

/** True when WebGL is drawn in software (no usable graphics card). */
function softwareGL() {
  if (new URLSearchParams(location.search).has("fullgl")) return false;
  try {
    const probe = document.createElement("canvas");
    const gl = (probe.getContext("webgl2") || probe.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "");
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return /swiftshader|llvmpipe|software|basic render/i.test(name);
  } catch {
    return false;
  }
}

/* ---------- The bonus chapter: the city game, loaded as it approaches ---------- */
let sky: SkyControls | null = null;
let skyObserver: IntersectionObserver | null = null;
function bindSky() {
  skyObserver?.disconnect();
  sky?.destroy();
  sky = null;
  const el = document.querySelector<HTMLElement>("[data-sky]");
  if (!el) return;
  skyObserver = new IntersectionObserver(
    (entries) => {
      if (!entries.some((e) => e.isIntersecting)) return;
      skyObserver?.disconnect();
      void import("./sky/game")
        .then(({ initSky }) => {
          if (el.isConnected) sky = initSky(el, { base });
        })
        .catch(() => el.classList.add("is-unsupported"));
    },
    { rootMargin: "60% 0px" },
  );
  skyObserver.observe(el);
}

let unbindPage: (() => void) | null = null;
let bindMotion: (() => () => void) | null = null;
function bindAll() {
  unbindPage?.();
  enableInteractions();
  unbindPage = bindMotion?.() ?? null;
  bindSky();
  stage?.rebind();
}

bindAll();
routeProject();
track("page_view");

function enhanceMotion(alreadyInteracted = false) {
  void Promise.all([import("./motion/core"), import("./motion/page")]).then(([core, page]) => {
    core.initCore();
    bindMotion = page.bindPage;
    unbindPage = bindMotion();
    core.onMotionChange(() => {
      unbindPage?.();
      unbindPage = bindMotion?.() ?? null;
      stage?.invalidate();
      sky?.sync();
    });
  }).catch(() => { /* The native links and the static content still work. */ });
  startStage(alreadyInteracted);
}

// Small touch screens can paint the complete poster and content without
// parsing the scroll engine or creating a GPU context. Load that enhancement
// on the first request to interact. Desktop can warm it as the page settles.
const immersive = new URLSearchParams(location.search).has("fullgl");
if (matchMedia("(max-width: 760px)").matches && !immersive) {
  const signals = ["pointerdown", "touchstart", "wheel", "keydown", "scroll", "focusin"] as const;
  const start = () => {
    signals.forEach((signal) => removeEventListener(signal, start, true));
    enhanceMotion(true);
  };
  signals.forEach((signal) => addEventListener(signal, start, { passive: true, capture: true }));
  // A deep link below the hero already expresses intent to navigate.
  if (scrollY > 0 || location.hash) start();
} else enhanceMotion();

async function refresh() {
  if (!config) return;
  portfolio.setAttribute("aria-busy", "true");
  try {
    const fresh = await fetchContent(config);
    // Identical saved/live content needs no second render or layout work.
    if (JSON.stringify(fresh) === JSON.stringify(content)) {
      portfolio.removeAttribute("aria-busy");
      return;
    }
    content = fresh;
    portfolio.innerHTML = renderSite(content, base);
    const profile = content.profile[0];
    if (profile) {
      document.querySelector("#nav-name")!.textContent = profile.name;
      document.title = `${profile.name} — ${profile.title}`;
      document.querySelector('meta[name="description"]')?.setAttribute("content", profile.introduction);
    }
    bindAll();
    routeProject();
    portfolio.removeAttribute("aria-busy");
    status.textContent = "";
  } catch {
    portfolio.removeAttribute("aria-busy");
    // Serving the bundled public snapshot is an expected offline path.
    // Announce it without putting a floating toast across the content.
    status.classList.add("sr-only");
    status.textContent = "Showing a saved portfolio while the latest version is unavailable.";
    setTimeout(() => {
      if (status.textContent.startsWith("Showing a saved portfolio")) status.textContent = "";
    }, 7000);
  }
}
void refresh();
