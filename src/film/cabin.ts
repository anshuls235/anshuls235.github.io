// 02 The cabin: a scroll-scrubbed motion graphic. The airliner draws itself as
// the section arrives, then the stage pins and every skill's seat lights in
// turn, cabin by cabin, while a band of cabin light moves aft. The matching
// seat in the list lights with it. Native scroll drives it all, frames are
// drawn only when the page moves, and reduced motion (or no script) gets the
// whole cabin lit in the page flow from static styles.
import { progressOf } from "./scroll";

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const START = 0.03, END = 0.9; // the stretch of pinned scroll the seats light across

export function bindCabin(section: HTMLElement, still: () => boolean) {
  if (still()) return () => {};
  const lines = [...section.querySelectorAll<SVGPathElement>(".plane-ln path")];
  const fill = section.querySelector<SVGGElement>(".plane-fill");
  const sweep = section.querySelector<SVGRectElement>(".sweep");
  const zones = [...section.querySelectorAll<SVGGElement>(".cabin-plane .zone")];
  const lists = [...section.querySelectorAll<HTMLElement>(".zone-list")];
  const huds = [...section.querySelectorAll<HTMLElement>(".cabin-hud li")];
  if (!fill || !sweep || !zones.length) return () => {};
  const seats = zones.map((z) => [...z.querySelectorAll<SVGRectElement>(".seat")]);
  const chips = lists.map((l) => [...l.querySelectorAll<HTMLElement>("li")]);
  const bars = huds.map((h) => h.querySelector<HTMLElement>("i"));
  const span = zones.map((z) => { const a = z.querySelector(".aisle")!; return [+a.getAttribute("x")!, +a.getAttribute("width")!]; });
  const total = seats.reduce((n, s) => n + s.length, 0);
  section.classList.add("is-live");

  const lit = seats.map((s) => s.map(() => false));
  let raf = 0, lastDraw = -1, lastT = -1, lastActive = -1, lastNew: Element | null = null;

  const frame = () => {
    raf = 0;
    const r = section.getBoundingClientRect();
    if (r.bottom < -innerHeight || r.top > innerHeight * 1.5) return;
    // The outline draws while the section rises into view.
    const draw = ss(0.95, 0.12, r.top / innerHeight);
    if (Math.abs(draw - lastDraw) > 0.001) {
      lastDraw = draw;
      for (const p of lines) p.style.strokeDashoffset = (1 - draw).toFixed(4);
      fill.style.opacity = ss(0.55, 1, draw).toFixed(3);
    }
    const t = clamp((progressOf(section) - START) / (END - START)) * total;
    if (t === lastT) return;
    lastT = t;
    let before = 0, active = zones.length - 1, found = false, newest: Element | null = null;
    for (let i = 0; i < zones.length; i++) {
      const n = seats[i].length;
      const on = Math.min(n, Math.max(0, Math.floor(t - before + 0.001)));
      if (t < before + n && active === zones.length - 1 && i < zones.length - 1 && !found) { active = i; found = true; }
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
    // The band of cabin light rides just ahead of the newest lit seat.
    let k = 0; for (let i = 0; i < active; i++) k += seats[i].length;
    const local = clamp((t - k) / Math.max(1, seats[active].length));
    const [x0, w] = span[active];
    const x = t >= total ? 1100 : t <= 0 ? -60 : x0 + local * w;
    sweep.setAttribute("transform", `translate(${(x + 30).toFixed(1)} 0)`);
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
