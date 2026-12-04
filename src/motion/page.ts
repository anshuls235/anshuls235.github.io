// Scroll choreography for every chapter. Called after each render; returns a
// cleanup that reverts every tween and trigger it made.
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { bindMagnetic, still } from "./core";
import { initModelUi } from "./model-ui";
import { heroBeats, pinProgress } from "./beats";

const pad = (n: number) => String(n).padStart(2, "0");

/** Wrap each word of an element's text in spans, keeping inline markup. */
function splitWords(el: HTMLElement) {
  if (el.dataset.split) return [...el.querySelectorAll<HTMLElement>(".word")];
  el.dataset.split = "1";
  const walk = (node: Node) => {
    [...node.childNodes].forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = (child.textContent ?? "").split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) frag.append(part);
          else {
            const span = document.createElement("span");
            span.className = "word";
            span.textContent = part;
            frag.append(span);
          }
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE) walk(child);
    });
  };
  walk(el);
  return [...el.querySelectorAll<HTMLElement>(".word")];
}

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
 * One-shot entrances run off an IntersectionObserver rather than a
 * ScrollTrigger each: dozens fewer triggers to measure on every refresh.
 * `inset` is how far above the bottom of the screen the element must be.
 */
function revealOnce(els: Iterable<Element>, inset: string, make: (el: Element) => gsap.core.Animation) {
  const tweens = new Map<Element, gsap.core.Animation>();
  const io = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        // Elements already scrolled past play too.
        if (!e.isIntersecting && e.boundingClientRect.top > 0) return;
        io.unobserve(e.target);
        tweens.get(e.target)?.play();
      }),
    { rootMargin: `0px 0px -${inset} 0px` },
  );
  for (const el of els) {
    tweens.set(el, make(el).pause());
    io.observe(el);
  }
  return () => io.disconnect();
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
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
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
    if (reduced.matches) return;
    const p = pinProgress(hero);
    if (Math.abs(p - last) < 0.0005) return;
    last = p;
    const b = heroBeats(p);
    pin.style.setProperty("--out", b.copyOut.toFixed(4));
    // Title resolve: wide and soft to tight and sharp.
    const m = b.mark;
    mark.style.letterSpacing = `${(0.3 - 0.32 * m).toFixed(4)}em`;
    mark.style.filter = m < 0.999 ? `blur(${(10 * (1 - m)).toFixed(2)}px)` : "none";
    mark.style.opacity = (m * (1 - b.apron)).toFixed(3);
    mark.style.transform = `translate3d(0, ${((1 - m) * 6).toFixed(2)}vh, 0)`;
    caption.style.letterSpacing = `${(0.6 - 0.36 * m).toFixed(4)}em`;
    caption.style.opacity = (m * (1 - b.apron)).toFixed(3);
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
    pin.style.removeProperty("--out");
    [mark, caption, readouts, apron].forEach((el) => el.removeAttribute("style"));
    if (fitted) mark.style.fontSize = `${fitted.toFixed(1)}px`;
  };
}

export function bindPage() {
  const offs: (() => void)[] = [clock(), initModelUi(), bindMagnetic(), setupHeroStage()];
  const isStill = still();
  const ctx = gsap.context(() => {
    // Pins go first, so every trigger below them is measured with the pin's spacing.
    if (!isStill) setupWork();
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

    if (isStill) {
      // Counters still land on their final values; nothing else moves.
      document.querySelectorAll<HTMLElement>("[data-count]").forEach((el) => (el.textContent = formatCount(el, Number(el.dataset.count))));
      setupJourney(true);
      setupWorkStatus();
      return;
    }

    /* ----- Headlines rise line by line ----- */
    offs.push(
      revealOnce(document.querySelectorAll("[data-lines]"), "12%", (el) =>
        gsap.from(el.querySelectorAll(".line-inner"), { yPercent: 118, rotate: 3, duration: 1.25, ease: "expo.out", stagger: 0.08 }),
      ),
    );
    /* ----- Supporting pieces fade up ----- */
    // Pieces with their own scrubbed entrance would fight a second tween.
    const reveals = [...document.querySelectorAll("[data-reveal]")].filter((el) => !el.matches(".stats, [data-tilt], .passport-id"));
    offs.push(revealOnce(reveals, "10%", (el) => gsap.from(el, { y: 46, opacity: 0, duration: 1.1, ease: "power3.out", clearProps: "transform,opacity" })));
    /* ----- Reading lights the words as you go ----- */
    document.querySelectorAll<HTMLElement>("[data-words]").forEach((el) => {
      const words = splitWords(el);
      gsap.fromTo(words, { opacity: 0.14 }, { opacity: 1, ease: "none", stagger: 0.05, scrollTrigger: { trigger: el, start: "top 82%", end: "bottom 50%", scrub: 0.6 } });
    });
    /* ----- Numbers count up ----- */
    offs.push(
      revealOnce(document.querySelectorAll<HTMLElement>("[data-count]"), "8%", (node) => {
        const el = node as HTMLElement;
        const final = Number(el.dataset.count);
        const state = { v: 0 };
        el.textContent = formatCount(el, 0);
        return gsap.to(state, {
          v: final,
          duration: 2,
          ease: "power3.out",
          onUpdate: () => (el.textContent = formatCount(el, state.v)),
          onComplete: () => (el.textContent = formatCount(el, final)),
        });
      }),
    );

    const about = document.querySelector(".about-card");
    if (about)
      gsap.fromTo(about, { y: 160, rotateX: 8, transformPerspective: 1200, transformOrigin: "50% 100%" }, { y: 0, rotateX: 0, ease: "none", scrollTrigger: { trigger: ".about", start: "top bottom", end: "top 25%", scrub: true } });
    if (document.querySelector(".stats")) gsap.from(".stats", { y: 140, ease: "none", scrollTrigger: { trigger: ".about", start: "top bottom", end: "top 20%", scrub: true } });

    setupJourney(false);
    setupWorkStatus();

    /* ----- Impact: the board opens like an iris ----- */
    const iris = document.querySelector<HTMLElement>("[data-iris]");
    if (iris) {
      gsap.fromTo(iris, { clipPath: "circle(24% at 50% 32%)" }, { clipPath: "circle(125% at 50% 32%)", ease: "none", scrollTrigger: { trigger: iris, start: "top 95%", end: "top 30%", scrub: true } });
      gsap.from(iris.querySelectorAll(".arrival"), { y: 60, opacity: 0, stagger: 0.12, duration: 1, ease: "power3.out", scrollTrigger: { trigger: iris.querySelector(".board"), start: "top 75%", once: true } });
    }

    /* ----- Notes: postcards tilt under the pointer and drift in ----- */
    document.querySelectorAll<HTMLElement>("[data-tilt]").forEach((card, i) => {
      gsap.from(card, { rotate: i % 2 ? 4 : -4, y: 80, ease: "none", scrollTrigger: { trigger: card, start: "top bottom", end: "top 55%", scrub: true } });
      if (!matchMedia("(pointer: fine)").matches) return;
      const rx = gsap.quickTo(card, "rotateX", { duration: 0.5, ease: "power3" });
      const ry = gsap.quickTo(card, "rotateY", { duration: 0.5, ease: "power3" });
      gsap.set(card, { transformPerspective: 900 });
      const move = (e: PointerEvent) => {
        const r = card.getBoundingClientRect();
        ry(((e.clientX - r.left) / r.width - 0.5) * 10);
        rx(-((e.clientY - r.top) / r.height - 0.5) * 10);
      };
      const leave = () => {
        rx(0);
        ry(0);
      };
      card.addEventListener("pointermove", move);
      card.addEventListener("pointerleave", leave);
      offs.push(() => {
        card.removeEventListener("pointermove", move);
        card.removeEventListener("pointerleave", leave);
      });
    });
    gsap.from(".passport-id", { rotate: -6, y: 120, ease: "none", scrollTrigger: { trigger: ".passport", start: "top bottom", end: "top 45%", scrub: true } });

    /* ----- Contact: the starters rise in a wave ----- */
    gsap.from(".starter", { y: 70, opacity: 0, stagger: 0.1, duration: 1, ease: "expo.out", scrollTrigger: { trigger: ".starters", start: "top 88%", once: true } });
    /* ----- The game's invitation slides up over the city ----- */
    const invite = document.querySelector(".sky-invite");
    if (invite) gsap.from(invite, { y: 120, opacity: 0, ease: "none", scrollTrigger: { trigger: "[data-sky]", start: "top bottom", end: "top 30%", scrub: true } });
  });

  /* ----- Journey: the year counts, the route lights, the passes take turns ----- */
  function setupJourney(instant: boolean) {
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
    // On phones the year sits over the stops; let it go before the next section's heading arrives.
    const stage = document.querySelector<HTMLElement>(".journey-stage");
    if (stage) {
      const mm = gsap.matchMedia();
      mm.add("(max-width: 960px)", () => {
        gsap.fromTo(stage, { autoAlpha: 1 }, { autoAlpha: 0, ease: "none", immediateRender: false, scrollTrigger: { trigger: body, start: "bottom 80%", end: "bottom 40%", scrub: true } });
      });
      offs.push(() => mm.revert());
    }
    if (instant) return;
    stops.forEach((s) => {
      const pass = s.querySelector(".pass");
      if (!pass) return;
      gsap.fromTo(pass, { y: 140, rotate: 2.5, scale: 0.94, opacity: 0.2 }, { y: 0, rotate: 0, scale: 1, opacity: 1, ease: "none", scrollTrigger: { trigger: s, start: "top bottom", end: "top 45%", scrub: true } });
    });
  }

  /* ----- Work: a pinned horizontal gallery on wide screens ----- */
  function setupWork() {
    const pin = document.querySelector<HTMLElement>("[data-work]");
    const rail = document.querySelector<HTMLElement>("[data-work-rail]");
    if (!pin || !rail) return;
    const mm = gsap.matchMedia();
    mm.add("(min-width: 761px)", () => {
      const distance = () => Math.max(0, rail.scrollWidth - innerWidth);
      const tween = gsap.to(rail, {
        x: () => -distance(),
        ease: "none",
        scrollTrigger: {
          trigger: pin,
          start: "top top",
          end: () => `+=${distance()}`,
          pin: true,
          scrub: 0.8,
          invalidateOnRefresh: true,
          anticipatePin: 1,
          onUpdate: (self) => updateStatus(self.progress),
        },
      });
      // Each card lifts as it reaches the middle of the screen.
      gsap.utils.toArray<HTMLElement>(".work-card").forEach((card) =>
        gsap.from(card.querySelector(".work-info"), { y: 50, opacity: 0, duration: 0.9, ease: "power3.out", scrollTrigger: { trigger: card, containerAnimation: tween, start: "left 88%", toggleActions: "play none none reverse" } }),
      );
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
    track.addEventListener("scroll", onScroll, { passive: true });
    offs.push(() => track.removeEventListener("scroll", onScroll));
  }

  ScrollTrigger.refresh();
  return () => {
    ctx.revert();
    offs.forEach((o) => o());
  };
}
