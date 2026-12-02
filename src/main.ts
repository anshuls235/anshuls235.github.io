import fallback from "./content/fallback.json";
import { validateSnapshot, fetchContent } from "./lib/content";
import { configuredProject, configuredAnalytics } from "./lib/settings";
import { renderSite, renderProjectDetail } from "./lib/render";
import { createAnalytics, type EventName } from "./lib/analytics";
import { initCore, playIntro, runPreloader, still, onMotionChange } from "./motion/core";
import { bindPage } from "./motion/page";
import type { StageControls } from "./gl/stage";
import type { SkyControls } from "./sky/game";

const root = document.documentElement;
root.classList.add("js", "is-loading");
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
function startStage() {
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
  if (softwareGL()) {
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
onMotionChange(() => stage?.invalidate());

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
          if (el.isConnected) sky = initSky(el, { base, isStill: still });
        })
        .catch(() => el.classList.add("is-unsupported"));
    },
    { rootMargin: "60% 0px" },
  );
  skyObserver.observe(el);
}
onMotionChange(() => sky?.sync());

let unbindPage: (() => void) | null = null;
function bindAll() {
  unbindPage?.();
  enableInteractions();
  unbindPage = bindPage();
  bindSky();
  stage?.rebind();
}

initCore();
bindAll();
routeProject();
track("page_view");
runPreloader(() => {
  playIntro();
  startStage();
});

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
    status.textContent = "Showing a saved portfolio while the latest version is unavailable.";
    setTimeout(() => {
      status.textContent = "";
    }, 7000);
  }
}
void refresh();
