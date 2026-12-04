// 03b The hold: a baggage belt. The tags hang from one rail in a single row,
// newest first, however many projects there are. The row scrolls sideways
// (swipe, trackpad, the scrollbar, the arrow buttons, or the arrow keys once a
// tag has focus) and snaps one bag at a time. Shuffle sends the bags round in
// a random order; the same button then puts them back newest first.
//
// Motion: the tags drop onto the rail once, the first time the belt comes into
// view, and a tag swings on its strap when a mouse brushes past it. Reduced
// motion skips all of it, and nothing here runs a frame loop.
export function bindHold(section: HTMLElement, still: () => boolean) {
  const rack = section.querySelector<HTMLElement>(".hold-rack");
  if (!rack || typeof rack.animate !== "function") return () => {};
  const count = section.querySelector<HTMLElement>("[data-count]");
  const said = section.querySelector<HTMLElement>("[data-said]");
  const order = section.querySelector<HTMLButtonElement>("[data-order]");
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
  const ro = new ResizeObserver(update);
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
    const tags = [...rack.querySelectorAll<HTMLElement>(".tag")];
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

  /* ---- A tag swings when a mouse brushes it ---- */
  const brush = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse" || still() || busy) return;
    const el = ev.currentTarget as HTMLElement;
    if (el.getAnimations().some((a) => a.playState === "running")) return;
    const r = el.getBoundingClientRect();
    const push = ev.movementX || (ev.clientX < r.left + r.width / 2 ? 3 : -3);
    const a = Math.max(-4.5, Math.min(4.5, -push * 0.4)) || 2;
    el.animate(
      [
        { transform: "rotate(0deg)" },
        { transform: `rotate(${a}deg)`, offset: 0.2 },
        { transform: `rotate(${-a * 0.55}deg)`, offset: 0.46 },
        { transform: `rotate(${a * 0.26}deg)`, offset: 0.7 },
        { transform: `rotate(${-a * 0.08}deg)`, offset: 0.88 },
        { transform: "rotate(0deg)" },
      ],
      { duration: 1600, easing: "cubic-bezier(.37,0,.63,1)" },
    );
  };
  rack.querySelectorAll<HTMLElement>(".tag-swing").forEach((el) => on(el, "pointerenter", brush));

  /* ---- Bags drop onto the rail ---- */
  const inView = () => {
    const box = rack.getBoundingClientRect();
    return slots().filter((s) => { const r = s.getBoundingClientRect(); return r.right > box.left && r.left < box.right; });
  };
  const drop = (list: HTMLElement[], spread: number) =>
    Promise.all(list.map((s, i) => {
      const dir = Number(s.dataset.rank) % 2 ? -1 : 1;
      const a = s.querySelector<HTMLElement>(".tag-swing")!.animate(
        [
          { transform: `translateY(-90px) rotate(${-16 * dir}deg)`, opacity: 0 },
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

  /* ---- Shuffle, and back to newest first ---- */
  let shuffled = false, busy = false;
  const arrange = (list: HTMLElement[]) => {
    list.forEach((s) => rack.appendChild(s));
    rack.scrollLeft = 0;
    update();
  };
  const mixed = () => {
    const list = slots();
    if (list.length < 2) return list;
    let out = list;
    while (out.every((s, i) => s === list[i])) {
      out = [...list];
      for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
    }
    return out;
  };
  on(order, "click", async () => {
    if (busy || !order) return;
    shuffled = !shuffled;
    const list = shuffled ? mixed() : slots().sort((a, b) => Number(a.dataset.rank) - Number(b.dataset.rank));
    order.textContent = shuffled ? "Newest first" : "Shuffle";
    rack.setAttribute("aria-label", shuffled ? "Projects, shuffled" : "Projects, newest first");
    const say = () => { if (said) said.textContent = shuffled ? `Shuffled. ${list[0].querySelector(".tag-title")?.textContent} is first now.` : "Back to newest first."; };
    if (still()) { arrange(list); say(); return; }
    busy = true;
    const lift = inView().map((s) => {
      const a = s.querySelector<HTMLElement>(".tag-swing")!.animate(
        [{ transform: "none", opacity: 1 }, { transform: "translateY(-70px) rotate(6deg)", opacity: 0 }],
        { duration: 260, easing: "cubic-bezier(.5,0,.75,0)", fill: "forwards" },
      );
      anims.push(a);
      return a;
    });
    await Promise.all(lift.map((a) => a.finished.catch(() => {})));
    arrange(list);
    say();
    lift.forEach((a) => a.cancel());
    await drop(inView(), 70);
    busy = false;
  });

  return () => {
    io?.disconnect();
    ro.disconnect();
    clearTimeout(pending);
    anims.forEach((a) => a.cancel());
    offs.forEach((f) => f());
  };
}
