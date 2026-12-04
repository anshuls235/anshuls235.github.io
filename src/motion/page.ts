import { bindWorkCinema } from "./work-cinema";
import { bindPassport } from "./passport";
// Scroll choreography for every chapter. Called after each render; returns a
// cleanup that reverts every tween and trigger it made.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { still } from "./core";
import { initModelUi } from "./model-ui";
import { heroBeats, pinProgress } from "./beats";

const pad = (n: number) => String(n).padStart(2, "0");

function formatCount(el: HTMLElement, v: number) {
  const decimals = Number(el.dataset.decimals ?? 0);
  const n = el.dataset.grouped !== undefined ? v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals }) : v.toFixed(decimals);
  return `${el.dataset.prefix ?? ""}${n}${el.dataset.suffix ?? ""}`;
}

function clock() {
  const fmt = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Dubai" });
  const tick = () => document.querySelectorAll<HTMLElement>("[data-clock]").forEach((el) => (el.textContent = `${fmt.format(new Date())} GST`));
  tick();
  const id = window.setInterval(tick, 15000);
  return () => clearInterval(id);
}

/**
 * The opening stage. The hero is pinned for a few screens; as it is scrolled
 * through, the copy steps aside, the planet rises (drawn by the WebGL layer
 * from the same beats), the name resolves under it with live readouts, and ink
 * washes up to hand off to the next chapter. Reduced motion gets a still hero.
 */
function setupHeroStage() {
  const hero = document.querySelector<HTMLElement>(".hero");
  const pin = hero?.querySelector<HTMLElement>(".hero-pin");
  const mark = hero?.querySelector<HTMLElement>("[data-hero-mark]");
  const caption = hero?.querySelector<HTMLElement>("[data-hero-caption]");
  const readouts = hero?.querySelector<HTMLElement>("[data-hero-readouts]");
  const apron = hero?.querySelector<HTMLElement>("[data-hero-apron]");
  if (!hero || !pin || !mark || !caption || !readouts || !apron) return () => {};
  const ro: Record<string, HTMLElement | null> = {};
  readouts.querySelectorAll<HTMLElement>("[data-ro]").forEach((b) => (ro[b.dataset.ro!] = b));

  // Fit the name to the width of the stage at its resolved spacing.
  let fitted = 0;
  const fit = () => {
    const parent = mark.parentElement!;
    const cs = getComputedStyle(parent);
    const box = parent.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    if (!box) return;
    mark.style.letterSpacing = "-0.02em";
    mark.style.fontSize = "100px";
    const w = mark.scrollWidth || 1;
    fitted = Math.min(340, (100 * box * 0.96) / w);
    mark.style.fontSize = `${fitted.toFixed(1)}px`;
    last = -1;
  };

  let last = -1;
  const frame = () => {
    if (still()) return;
    const p = pinProgress(hero, pin.clientHeight);
    if (Math.abs(p - last) < 0.0005) return;
    last = p;
    const b = heroBeats(p);
    pin.style.setProperty("--out", b.copyOut.toFixed(4));
    // A device without WebGL still gets the reveal: move the rendered poster
    // with the same scroll beats, not an independent animation.
    pin.style.setProperty("--orbit-rise", b.rise.toFixed(4));
    pin.style.setProperty("--orbit-fade", (1 - b.apron * 0.52).toFixed(4));
    // Title resolve: it settles from slightly large to its size. Only
    // transform and opacity move, so the glyphs never re-rasterise mid-scroll
    // (animated tracking and blur shimmer on high-refresh screens).
    const m = b.mark;
    mark.style.opacity = m.toFixed(3);
    mark.style.transform = `translate3d(0, ${((1 - m) * 6).toFixed(2)}vh, 0) scale(${(1 + 0.05 * (1 - m)).toFixed(4)})`;
    caption.style.opacity = m.toFixed(3);
    readouts.style.opacity = (Math.min(1, b.rise * 3) * (1 - b.apron)).toFixed(3);
    if (ro.ring) ro.ring.textContent = `${String(Math.round(4 + 23 * b.rise)).padStart(2, "0")}°`;
    if (ro.lit) ro.lit.textContent = `${Math.round(38 + 58 * b.rise)}%`;
    if (ro.climb) ro.climb.textContent = String(Math.round(b.rise * 100)).padStart(3, "0");
    apron.style.opacity = b.apron.toFixed(3);
  };
  const onResize = () => {
    fit();
    frame();
  };
  fit();
  void document.fonts?.ready.then(onResize);
  frame();
  gsap.ticker.add(frame);
  addEventListener("resize", onResize, { passive: true });
  return () => {
    gsap.ticker.remove(frame);
    removeEventListener("resize", onResize);
    ["--out", "--orbit-rise", "--orbit-fade"].forEach((name) => pin.style.removeProperty(name));
    [mark, caption, readouts, apron].forEach((el) => el.removeAttribute("style"));
    if (fitted) mark.style.fontSize = `${fitted.toFixed(1)}px`;
  };
}

/**
 * Clear, repeatable movement across the page. Progress is set by scroll
 * position, not playback time; stop scrolling and every element holds.
 * Text lands at full visibility. The animation only moves composited elements.
 */
function setupChapterMotion() {
  gsap.utils.toArray<HTMLElement>(".chapter:not(.hero) [data-lines]").forEach((heading) => {
    const lines = heading.querySelectorAll<HTMLElement>(".line-inner");
    const block = heading.closest(".section-head") ?? heading.parentElement;
    const rules = block?.querySelectorAll<HTMLElement>(".eyebrow-rule");
    const timeline = gsap.timeline({
      defaults: { ease: "power2.out" },
      scrollTrigger: {
        trigger: heading,
        start: "top 96%",
        end: "top 62%",
        scrub: true,
      },
    });
    timeline.fromTo(lines, { yPercent: 70 }, { yPercent: 0, duration: 1, stagger: 0.13 }, 0);
    if (rules?.length) timeline.fromTo(rules, { scaleX: 0.22 }, { scaleX: 1, duration: 1.1 }, 0);
  });

  for (const selector of [".about-card", ".stats", ".stop .pass", "[data-board]", ".postcards", ".passport-id", ".starters", ".sky-invite"]) {
    gsap.utils.toArray<HTMLElement>(selector).forEach((panel) => {
      // Use its stable parent as the trigger when the panel has its own translate.
      const trigger = panel.closest("[data-stop]") ?? panel.parentElement ?? panel;
      gsap.fromTo(panel, { "--settle": 0 }, {
        "--settle": 1,
        ease: "power2.out",
        scrollTrigger: {
          trigger,
          start: "top 97%",
          end: "top 58%",
          scrub: true,
        },
      });
    });
  }

  const work = document.querySelector<HTMLElement>("[data-work]");
  if (work) gsap.fromTo(work, { "--art-reveal": 0 }, {
    "--art-reveal": 1,
    ease: "none",
    scrollTrigger: { trigger: work, start: "top 90%", end: "top 20%", scrub: true },
  });
}

export function bindPage() {
  const offs: (() => void)[] = [clock(), initModelUi(), setupHeroStage()];
  const isStill = still();
  document.querySelectorAll<HTMLAnchorElement>("[data-orbit-cue]").forEach((a) => { a.href = isStill ? "#about" : "#orbit"; });
  const ctx = gsap.context(() => {
    // Pins go first, so every trigger below them is measured with the pin's spacing.
    if (!isStill) {
      setupWork();
      setupChapterMotion();
      offs.push(bindWorkCinema(), bindPassport());
    }
    /* ----- Chapters: rail and nav follow the reader ----- */
    const links = [...document.querySelectorAll<HTMLAnchorElement>("[data-rail-link], .main-nav a[href^='#']")];
    document.querySelectorAll<HTMLElement>("[data-chapter]").forEach((section) => {
      ScrollTrigger.create({
        trigger: section,
        start: "top 55%",
        end: "bottom 55%",
        onToggle: (self) => {
          if (!self.isActive) return;
          const id = section.id;
          links.forEach((a) => {
            const href = a.getAttribute("href");
            const on = href === `#${id}`;
            a.classList.toggle("is-current", on);
            if (on) a.setAttribute("aria-current", "true");
            else a.removeAttribute("aria-current");
          });
        },
      });
    });

    document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => (el.textContent = formatCount(el, Number(el.dataset.count))));
    setupJourney();
    setupWorkStatus();
  });

  /* ----- Journey: the year counts, the route lights, the passes take turns ----- */
  function setupJourney() {
    const body = document.querySelector<HTMLElement>("[data-journey]");
    if (!body) return;
    const stops = [...body.querySelectorAll<HTMLElement>("[data-stop]")];
    const yearEl = body.querySelector<HTMLElement>("[data-journey-year]");
    const route = [...body.querySelectorAll<HTMLElement>("[data-route]")];
    const years = route.map((li) => Number(li.querySelector("i")?.textContent ?? yearEl?.dataset.first));
    let shown = -1;
    const update = () => {
      const mid = innerHeight * 0.55;
      let t = 0;
      stops.forEach((s, i) => {
        const r = s.getBoundingClientRect();
        const c = r.top + r.height / 2;
        if (c < mid) {
          const n = stops[i + 1]?.getBoundingClientRect();
          t = i + (n ? Math.min(1, Math.max(0, (mid - c) / (n.top + n.height / 2 - c))) : 0);
        }
      });
      const i = Math.min(years.length - 1, Math.floor(t));
      const f = t - i;
      const y = years[i] + ((years[i + 1] ?? years[i]) - years[i]) * Math.min(1, Math.max(0, (f - 0.15) / 0.7));
      if (yearEl) yearEl.textContent = String(Math.round(y || Number(yearEl.dataset.first)));
      const current = Math.round(t);
      if (current !== shown) {
        shown = current;
        route.forEach((li, k) => li.classList.toggle("is-on", k <= current));
        stops.forEach((s, k) => {
          s.classList.toggle("is-current", k === current);
          s.classList.toggle("is-past", k < current);
        });
      }
    };
    ScrollTrigger.create({ trigger: body, start: "top bottom", end: "bottom top", onUpdate: update, onRefresh: update });
    update();

  }

  /* ----- Work: a pinned horizontal gallery on wide screens ----- */
  function setupWork() {
    const pin = document.querySelector<HTMLElement>("[data-work]");
    const rail = document.querySelector<HTMLElement>("[data-work-rail]");
    if (!pin || !rail) return;
    const mm = gsap.matchMedia();
    mm.add("(min-width: 761px)", () => {
      const distance = () => Math.max(0, rail.scrollWidth - innerWidth);
      gsap.to(rail, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: pin,
          start: "top top",
          end: () => `+=${distance()}`,
          pin: true,
          scrub: true,
          invalidateOnRefresh: true,
          anticipatePin: 0,
          onUpdate: (self) => updateStatus(self.progress),
        },
      });
    });
    offs.push(() => mm.revert());
  }

  function updateStatus(progress: number) {
    const cards = document.querySelectorAll(".work-card");
    const pos = document.querySelector<HTMLElement>("[data-work-position]");
    const bar = document.querySelector<HTMLElement>("[data-work-progress]");
    const n = cards.length;
    if (pos && n) pos.textContent = `${pad(Math.min(n, Math.floor(progress * n * 0.999) + 1))} / ${pad(n)}`;
    if (bar) bar.style.transform = `scaleX(${progress})`;
  }
  /** On narrow screens the gallery scrolls natively; keep the counter in step. */
  function setupWorkStatus() {
    const track = document.querySelector<HTMLElement>("[data-work-track]");
    if (!track) return;
    const onScroll = () => {
      if (innerWidth > 760) return;
      const max = track.scrollWidth - track.clientWidth;
      updateStatus(max > 0 ? track.scrollLeft / max : 0);
    };
    onScroll();
    track.addEventListener("scroll", onScroll, { passive: true });
    offs.push(() => track.removeEventListener("scroll", onScroll));
  }

  ScrollTrigger.refresh();
  return () => {
    ctx.revert();
    offs.forEach((o) => o());
  };
}
