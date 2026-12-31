// "Onward": a night runway under the real Dubai skyline, rendered ahead of time from
// the city game's own map (scripts/blender/runway.py) with the lamps off and with
// them on. The page lays one over the other, so the lights come up toward the
// horizon as you scroll, and the paper plane rolls and lifts off over it, only ever
// as fast as you scroll. With no script or with reduced motion the lights are simply
// on. The numbers below are the camera both pictures were taken with, in metres.
const HORIZON = 260, H = 560, EYE = 12, F = 750;
const at = (x: number, z: number, h = 0) => [800 + (F * x) / z, HORIZON + (F * (EYE - h)) / z] as const;
const n = (v: number) => +v.toFixed(1);

export function runwayArt(base: string) {
  const dir = `${base}assets/film/runway/`;
  const picture = (name: string) => `<picture class="rw-${name}"><source media="(max-width: 520px)" srcset="${dir}${name}-phone.webp" width="960" height="840"><img src="${dir}${name}.webp" alt="" width="2000" height="700" loading="lazy" decoding="async"></picture>`;
  return `<div class="runway" aria-hidden="true">${picture("dark")}${picture("lit")}<svg viewBox="0 0 1600 ${H}" preserveAspectRatio="xMidYMax slice">
  <defs><radialGradient id="rw-u"><stop stop-color="#020304" stop-opacity=".85"/><stop offset=".55" stop-color="#020304" stop-opacity=".4"/><stop offset="1" stop-color="#020304" stop-opacity="0"/></radialGradient></defs>
  <g class="rw-plane" transform="translate(800 462) scale(1)"><ellipse class="rw-shadow" cy="22" rx="88" ry="12" fill="url(#rw-u)" opacity=".9"/><g class="rw-body"><image href="${dir}plane.webp" x="-88" y="-66.7" width="176" height="86.3"/></g></g>
</svg></div>`;
}

export function bindRunway(section: HTMLElement, still: () => boolean) {
  const svg = section.querySelector<SVGSVGElement>(".runway svg"), craft = svg?.querySelector<SVGGElement>(".rw-plane");
  if (!svg || !craft || still()) return () => {};
  section.querySelector(".runway")!.classList.add("rw-live");
  const lit = section.querySelector<HTMLElement>(".rw-lit")!, shadow = craft.querySelector<SVGElement>(".rw-shadow")!, body = craft.querySelector<SVGElement>(".rw-body")!;
  let on = -1, seen = false, raf = 0;
  const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const draw = () => {
    raf = 0;
    const r = svg.getBoundingClientRect(), p = (innerHeight - r.top) / (innerHeight * 0.55 + r.height); // 0 as it enters, 1 once it has mostly left
    const now = Math.round(ss(0.04, 0.42, p) * 200) / 200;
    if (now !== on) { on = now; lit.style.setProperty("--lit", `${n(on * 128)}%`); }
    const go = ss(0.45, 1.05, p), z = 44 + 420 * go * go, up = 26 * ss(0.45, 1, go), k = 44 / z;
    const [, ground] = at(0, z), [, y] = at(0, z, up);
    craft.setAttribute("transform", `translate(800 ${n(y)}) scale(${k.toFixed(3)})`);
    body.setAttribute("transform", `translate(0 ${n(-6 * ss(0.3, 0.6, go))})`);
    shadow.setAttribute("cy", n((ground - y) / k + 22).toString()); shadow.setAttribute("opacity", (0.9 * (1 - 0.8 * ss(0, 24, up))).toFixed(2));
  };
  const queue = () => { if (seen && !raf) raf = requestAnimationFrame(draw); };
  const io = new IntersectionObserver(([en]) => { seen = en.isIntersecting; queue(); }, { rootMargin: "20% 0px" });
  io.observe(svg); addEventListener("scroll", queue, { passive: true }); addEventListener("resize", queue); draw();
  return () => { io.disconnect(); removeEventListener("scroll", queue); removeEventListener("resize", queue); if (raf) cancelAnimationFrame(raf); };
}
