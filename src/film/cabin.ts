// 02 The cabin: a scroll-scrubbed dissection of an airliner. The rendered
// aircraft fades in as the section arrives, then the stage pins: the skin
// peels away nose to tail to show the airframe, the airframe peels away to
// show the fitted cabin, and then every skill's seat lights in turn, cabin by
// cabin. The matching seat in the list lights with it. Native scroll drives it
// all, frames are drawn only when the page moves, and reduced motion (or no
// script) gets the fitted cabin with every seat lit, in the page flow.
import { progressOf } from "./scroll";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const PEEL1: [number, number] = [0.02, 0.15]; // skin off
const PEEL2: [number, number] = [0.17, 0.29]; // airframe off
const START = 0.31, END = 0.92; // the stretch of pinned scroll the seats light across

export function bindCabin(section: HTMLElement, still: () => boolean) {
  if (still()) return () => {};
  const cut = section.querySelector<HTMLElement>(".cut");
  const zones = [...section.querySelectorAll<HTMLElement>(".cut-seats .zone")];
  const lists = [...section.querySelectorAll<HTMLElement>(".zone-list")];
  const huds = [...section.querySelectorAll<HTMLElement>(".cabin-hud li")];
  const notes = [...section.querySelectorAll<HTMLElement>(".cut-notes li")];
  if (!cut || !zones.length) return () => {};
  const seats = zones.map((z) => [...z.querySelectorAll<HTMLElement>(".seat")]);
  const chips = lists.map((l) => [...l.querySelectorAll<HTMLElement>("li")]);
  const bars = huds.map((h) => h.querySelector<HTMLElement>("i"));
  const total = seats.reduce((n, s) => n + s.length, 0);
  section.classList.add("is-live");

  const lit = seats.map((s) => s.map(() => false));
  let raf = 0, lastShow = -1, lastPeel = "", lastT = -1, lastActive = -1, lastNew: Element | null = null, lastStage = "";

  const frame = () => {
    raf = 0;
    const r = section.getBoundingClientRect();
    if (r.bottom < -innerHeight || r.top > innerHeight * 1.5) return;
    // The aircraft fades in while the section rises into view.
    const show = ss(0.9, 0.2, r.top / innerHeight);
    if (Math.abs(show - lastShow) > 0.002) { lastShow = show; cut.style.setProperty("--show", show.toFixed(3)); }
    const p = progressOf(section);
    const p1 = ss(PEEL1[0], PEEL1[1], p), p2 = ss(PEEL2[0], PEEL2[1], p);
    const peel = `${p1.toFixed(4)} ${p2.toFixed(4)}`;
    if (peel !== lastPeel) {
      lastPeel = peel;
      cut.style.setProperty("--p1", p1.toFixed(4));
      cut.style.setProperty("--p2", p2.toFixed(4));
      const moving = p1 > 0 && p1 < 1 ? p1 : p2 > 0 && p2 < 1 ? p2 : -1;
      cut.style.setProperty("--scan", Math.max(0, moving).toFixed(4));
      cut.style.setProperty("--scan-on", moving < 0 ? "0" : "1");
    }
    // Notes name the parts while each layer is on show.
    const stage = p2 > 0.85 ? "cabin" : p1 > 0.85 && p2 < 0.15 ? "frame" : "";
    if (stage !== lastStage) {
      lastStage = stage;
      for (const n of notes) n.toggleAttribute("data-on", n.dataset.layer === stage);
    }
    const t = clamp((p - START) / (END - START)) * total;
    if (t === lastT) return;
    lastT = t;
    let before = 0, active = zones.length - 1, found = false, newest: Element | null = null;
    for (let i = 0; i < zones.length; i++) {
      const n = seats[i].length;
      const on = Math.min(n, Math.max(0, Math.floor(t - before + 0.001)));
      if (t < before + n && i < zones.length - 1 && !found) { active = i; found = true; }
      for (let j = 0; j < n; j++) {
        const v = j < on;
        if (v !== lit[i][j]) { lit[i][j] = v; seats[i][j].classList.toggle("on", v); chips[i]?.[j]?.classList.toggle("on", v); }
      }
      if (on > 0 && on <= n) newest = seats[i][on - 1];
      const done = on >= n;
      zones[i].classList.toggle("is-done", done);
      huds[i]?.classList.toggle("is-done", done);
      const b = bars[i]; if (b) b.style.transform = `scaleX(${(clamp((t - before) / n)).toFixed(3)})`;
      before += n;
    }
    if (active !== lastActive) {
      lastActive = active;
      zones.forEach((z, i) => z.classList.toggle("is-active", i === active));
      lists.forEach((l, i) => l.classList.toggle("is-active", i === active));
      huds.forEach((h, i) => h.classList.toggle("is-active", i === active));
    }
    if (newest !== lastNew) {
      lastNew?.classList.remove("is-new");
      newest?.classList.add("is-new");
      lastNew = newest;
    }
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
  addEventListener("scroll", schedule, { passive: true });
  addEventListener("resize", schedule);
  frame();
  return () => {
    cancelAnimationFrame(raf);
    removeEventListener("scroll", schedule);
    removeEventListener("resize", schedule);
    section.classList.remove("is-live");
  };
}
