import { body, LIMIT, settled, step, type Body } from "./sway";

// 03b The hold: a baggage belt. Each tag hangs from the handle of a suitcase
// standing on the belt, one bag per project, newest first, however many
// projects there are. The row scrolls sideways
// (swipe, trackpad, the scrollbar, the arrow buttons, or the arrow keys once a
// tag has focus) and snaps one bag at a time.
//
// Motion: the tags drop onto their handles once, the first time the belt comes into
// view. After that each tag is a pendulum on its strap (see sway.ts): it swings
// when the belt moves, when a mouse brushes it or when it is dragged and
// tossed, and it knocks its neighbours. A frame loop runs only while a tag is
// moving. Reduced motion skips all of it.
//
// Each bag wears a small tag with its number and name. Tapping one brings the
// whole tag up close in a dialog, grown out of the small one, and from there
// "Unpack this bag" opens the project.
export function bindHold(section: HTMLElement, still: () => boolean) {
  const rack = section.querySelector<HTMLElement>(".hold-rack");
  if (!rack || typeof rack.animate !== "function") return () => {};
  const count = section.querySelector<HTMLElement>("[data-count]");
  const prev = section.querySelector<HTMLButtonElement>('[data-step="-1"]');
  const next = section.querySelector<HTMLButtonElement>('[data-step="1"]');
  const slots = () => [...rack.querySelectorAll<HTMLElement>(".tag-slot")];
  const n = slots().length;
  const anims: Animation[] = [];
  const offs: (() => void)[] = [];
  const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | null, type: K, fn: (ev: HTMLElementEventMap[K]) => void, opts?: AddEventListenerOptions) => {
    if (!el) return;
    el.addEventListener(type, fn as EventListener, opts);
    offs.push(() => el.removeEventListener(type, fn as EventListener, opts));
  };

  /* ---- Where the belt is ---- */
  const pitch = () => {
    const [a, b] = slots();
    return a && b ? b.offsetLeft - a.offsetLeft : a?.offsetWidth || 1;
  };
  const first = () => Math.max(0, Math.min(n - 1, Math.round(rack.scrollLeft / pitch())));
  const shown = () => Math.max(1, Math.floor((rack.clientWidth + 8) / pitch()));
  const update = () => {
    const all = slots(), box = rack.getBoundingClientRect();
    const end = !all.length || all[all.length - 1].getBoundingClientRect().right <= box.right + 1 || rack.scrollLeft >= rack.scrollWidth - rack.clientWidth - 2;
    const i = first(), v = shown();
    const last = end ? n : Math.min(n, i + v);
    const lo = end ? Math.max(1, n - v + 1) : i + 1;
    if (count) count.textContent = lo === last ? `Bag ${lo}` : `Bags ${lo} to ${last}`;
    if (prev) prev.disabled = rack.scrollLeft <= 2;
    if (next) next.disabled = end;
    rack.classList.toggle("at-start", rack.scrollLeft <= 2);
    rack.classList.toggle("at-end", end);
  };
  let pending = 0;
  on(rack, "scroll", () => { clearTimeout(pending); pending = window.setTimeout(update, 60); }, { passive: true });
  on(rack, "scrollend" as keyof HTMLElementEventMap, update);
  const ro = new ResizeObserver(() => { update(); dirty = true; });
  ro.observe(rack);
  update();

  const go = (i: number) => {
    const s = slots()[Math.max(0, Math.min(n - 1, i))];
    if (s) rack.scrollTo({ left: s.offsetLeft - slots()[0].offsetLeft, behavior: still() ? "auto" : "smooth" });
  };
  on(prev, "click", () => go(first() - 1));
  on(next, "click", () => go(first() + 1));

  // Arrow keys walk the tags once one has focus; Home and End jump to the ends.
  on(rack, "keydown", (ev) => {
    const tags = [...rack.querySelectorAll<HTMLElement>(".tag-mini")];
    const at = tags.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    const to = ev.key === "ArrowRight" ? at + 1 : ev.key === "ArrowLeft" ? at - 1 : ev.key === "Home" ? 0 : ev.key === "End" ? tags.length - 1 : -1;
    if (to < 0 || to >= tags.length || to === at) return;
    ev.preventDefault();
    tags[to].focus({ preventScroll: true });
    tags[to].closest<HTMLElement>(".tag-slot")?.scrollIntoView({ behavior: still() ? "auto" : "smooth", block: "nearest", inline: "nearest" });
  });

  // A sideways trackpad swipe belongs to the belt, not to the page's smooth
  // scroller. An up/down wheel still scrolls the page as usual.
  on(rack, "wheel", (ev) => { if (Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) ev.stopPropagation(); }, { passive: true });

  /* ---- The tags hang on straps and obey a little physics ---- */
  // A frame loop runs only while something is swinging, and stops itself
  // once every tag has settled. Reduced motion turns all of it off.
  const swings = slots().map((s) => s.querySelector<HTMLElement>(".tag-swing")!);
  const bodies: Body[] = swings.map(() => body());
  const straps: number[] = [];
  const shownA = swings.map(() => 0);
  let dirty = true;
  const measure = () => {
    dirty = false;
    const mid = (el: HTMLElement) => el.parentElement!.offsetLeft + el.offsetLeft + el.offsetWidth / 2;
    const strap = parseFloat(getComputedStyle(rack).getPropertyValue("--strap")) || 22;
    swings.forEach((el, i) => {
      const b = bodies[i];
      b.hw = el.offsetWidth / 2;
      b.y0 = strap; // the strap's pivot is the bag's handle, one strap above the tag
      b.y1 = b.y0 + el.offsetHeight;
      b.tilt = parseFloat(getComputedStyle(el.firstElementChild!).rotate) || 0;
      if (swings[i + 1]) straps[i] = mid(swings[i + 1]) - mid(el);
    });
  };
  let raf = 0, last = 0, sPrev = rack.scrollLeft, vPrev = 0, vel = 0, moved = 0;
  const paint = () => {
    bodies.forEach((b, i) => {
      if (Math.abs(b.a - shownA[i]) < 0.02) return;
      shownA[i] = b.a;
      swings[i].style.setProperty("rotate", `${b.a.toFixed(2)}deg`);
    });
  };
  const rest = () => {
    raf = 0;
    bodies.forEach((b, i) => { b.a = b.w = 0; shownA[i] = 0; swings[i].style.removeProperty("rotate"); });
    sPrev = rack.scrollLeft;
    vPrev = vel = 0;
    rack.classList.remove("swaying");
  };
  const tick = (now: number) => {
    if (still()) return rest();
    const dt = Math.min(0.033, Math.max(0.004, (now - last) / 1000));
    last = now;
    const s = rack.scrollLeft;
    const v = vPrev + ((s - sPrev) / dt - vPrev) * 0.5;
    sPrev = s;
    const accel = (v - vPrev) / dt;
    vPrev = v;
    vel = v;
    // The belt carries the bags; when it speeds up the tags lag behind.
    const push = Math.max(-2200, Math.min(2200, -accel * 0.2));
    step(bodies, straps, dt, push);
    paint();
    if (!drag && settled(bodies) && Math.abs(vel) < 2 && now - moved > 160) return rest();
    raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (raf || still()) return;
    if (dirty) measure();
    // sPrev still holds where the belt was when it last came to rest, so the
    // move that woke us counts.
    last = performance.now() - 16;
    rack.classList.add("swaying");
    raf = requestAnimationFrame(tick);
  };
  on(rack, "scroll", () => { moved = performance.now(); wake(); }, { passive: true });

  // A mouse brushing past nudges the tag the way the mouse was going.
  const brush = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse" || still() || drag) return;
    const i = swings.indexOf(ev.currentTarget as HTMLElement);
    if (i < 0) return;
    const r = swings[i].getBoundingClientRect();
    const dx = ev.movementX || (ev.clientX < r.left + r.width / 2 ? 4 : -4);
    bodies[i].w += Math.max(-46, Math.min(46, -dx * 5));
    wake();
  };
  swings.forEach((el) => on(el, "pointerenter", brush));

  // Grab a tag with a mouse or pen and it follows the pointer round its
  // strap; let go and it flies on with the speed it had. A press that never
  // moves is still a click and opens the tag. Touch keeps swiping the belt.
  let press: { id: number; x: number; y: number; i: number } | null = null;
  let drag: { i: number; px: number; py: number; from: number; base: number } | null = null;
  let swallow = 0;
  const angleAt = (d: NonNullable<typeof drag>, x: number, y: number) => -Math.atan2(x - d.px, y - d.py) * (180 / Math.PI);
  on(rack, "pointerdown", (ev) => {
    if (ev.button !== 0 || ev.pointerType === "touch" || still()) return;
    const slot = (ev.target as HTMLElement).closest<HTMLElement>(".tag-slot");
    const i = slot ? slots().indexOf(slot) : -1;
    if (i < 0) return;
    press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, i: swings.indexOf(slot!.querySelector<HTMLElement>(".tag-swing")!) };
  });
  on(rack, "pointermove", (ev) => {
    if (!press || ev.pointerId !== press.id) return;
    if (!drag) {
      if (Math.hypot(ev.clientX - press.x, ev.clientY - press.y) < 7) return;
      const slot = swings[press.i].parentElement!.getBoundingClientRect();
      drag = { i: press.i, px: slot.left + slot.width / 2, py: slot.top + 9, from: 0, base: bodies[press.i].a };
      drag.from = angleAt(drag, press.x, press.y);
      try { rack.setPointerCapture(ev.pointerId); } catch { /* the pointer already left */ }
      bodies[drag.i].held = true;
      bodies[drag.i].t = bodies[drag.i].a;
      rack.classList.add("dragging");
      wake();
    }
    let turn = angleAt(drag, ev.clientX, ev.clientY) - drag.from;
    if (turn > 180) turn -= 360;
    if (turn < -180) turn += 360;
    bodies[drag.i].t = Math.max(-LIMIT, Math.min(LIMIT, drag.base + turn));
  });
  const letGo = (ev: PointerEvent) => {
    if (!press || ev.pointerId !== press.id) return;
    if (drag) {
      bodies[drag.i].held = false;
      bodies[drag.i].w = Math.max(-260, Math.min(260, bodies[drag.i].w));
      swallow = performance.now() + 400;
      rack.classList.remove("dragging");
      drag = null;
      wake();
    }
    press = null;
  };
  on(rack, "pointerup", letGo);
  on(rack, "pointercancel", letGo);
  on(rack, "lostpointercapture", letGo);
  // The click that ends a drag should not open the tag.
  on(rack, "click", (ev) => {
    if (performance.now() > swallow) return;
    swallow = 0;
    ev.preventDefault();
    ev.stopPropagation();
  }, { capture: true });

  /* ---- A tag up close ---- */
  const zoom = section.querySelector<HTMLDialogElement>(".tag-zoom");
  const zoomBody = zoom?.querySelector<HTMLElement>(".tag-zoom-body");
  let from: HTMLElement | null = null;
  const openTag = (mini: HTMLElement) => {
    const full = mini.closest(".tag-slot")?.querySelector<HTMLElement>(".tag-full");
    if (!zoom || !zoomBody || !full || typeof zoom.showModal !== "function") return;
    from = mini;
    const card = full.cloneNode(true) as HTMLElement;
    const title = card.querySelector("h3");
    if (title) { title.id = "tag-zoom-title"; zoom.setAttribute("aria-labelledby", title.id); }
    zoomBody.replaceChildren(card);
    zoom.showModal();
    card.querySelector<HTMLElement>(".tag-more")?.focus({ preventScroll: true });
    if (still()) return;
    // Grow the tag out of the small one on the bag.
    const a = mini.getBoundingClientRect(), b = card.getBoundingClientRect();
    if (!b.width) return;
    card.style.transformOrigin = "0 0";
    anims.push(card.animate(
      [
        { transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}) rotate(-2deg)`, opacity: 0.4 },
        { transform: "translate(0, 0) scale(1.015) rotate(.6deg)", opacity: 1, offset: 0.7 },
        { transform: "none", opacity: 1 },
      ],
      { duration: 560, easing: "cubic-bezier(.2,.75,.25,1)" },
    ));
  };
  on(rack, "click", (ev) => {
    const mini = (ev.target as Element).closest<HTMLElement>(".tag-mini");
    if (mini) openTag(mini);
  });
  if (zoom) {
    on(zoom, "click", (ev) => {
      const t = ev.target as Element;
      if (t.closest(".tag-zoom-close")) return zoom.close();
      // Unpacking the bag hands over to the project dialog.
      if (t.closest("[data-project]")) { from = null; return zoom.close(); }
      if (t === zoom) {
        const r = zoom.getBoundingClientRect();
        if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) zoom.close();
      }
    });
    on(zoom, "close", () => { from?.focus({ preventScroll: true }); from = null; zoomBody?.replaceChildren(); });
  }

  /* ---- Tags drop onto their handles ---- */
  const inView = () => {
    const box = rack.getBoundingClientRect();
    return slots().filter((s) => { const r = s.getBoundingClientRect(); return r.right > box.left && r.left < box.right; });
  };
  const drop = (list: HTMLElement[], spread: number) =>
    Promise.all(list.map((s, i) => {
      const dir = Number(s.dataset.rank) % 2 ? -1 : 1;
      const a = s.querySelector<HTMLElement>(".tag-swing")!.animate(
        [
          { transform: `translateY(-60px) rotate(${-16 * dir}deg)`, opacity: 0 },
          { transform: `translateY(0) rotate(${9 * dir}deg)`, opacity: 1, offset: 0.3 },
          { transform: `rotate(${-5 * dir}deg)`, offset: 0.5 },
          { transform: `rotate(${2.6 * dir}deg)`, offset: 0.68 },
          { transform: `rotate(${-1.1 * dir}deg)`, offset: 0.84 },
          { transform: "rotate(0deg)" },
        ],
        { duration: 1400, delay: i * spread, easing: "cubic-bezier(.3,.6,.4,1)", fill: "backwards" },
      );
      anims.push(a);
      return a.finished.catch(() => {});
    }));

  let io: IntersectionObserver | null = null;
  if (!still() && rack.getBoundingClientRect().top >= innerHeight) {
    io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io?.disconnect();
      void drop(inView(), 110);
    }, { threshold: 0.15 });
    io.observe(rack);
  }

  return () => {
    if (zoom?.open) zoom.close();
    cancelAnimationFrame(raf);
    rest();
    io?.disconnect();
    ro.disconnect();
    clearTimeout(pending);
    anims.forEach((a) => a.cancel());
    offs.forEach((f) => f());
  };
}
