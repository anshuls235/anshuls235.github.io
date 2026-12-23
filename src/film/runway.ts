// "Onward": a night runway under the real Dubai skyline (dubai-night.svg, see
// scripts/build-skyline.ts). Everything is drawn in metres and put in
// perspective here, so the markup and the scroll agree. With no script or with
// reduced motion the lights are simply on; otherwise they come up toward the
// horizon and the paper plane rolls and lifts off, only ever as fast as you scroll.
const HORIZON = 260, H = 560, EYE = 12, F = 750, HALF = 22.5, END = 2300;
const at = (x: number, z: number, h = 0) => [800 + (F * x) / z, HORIZON + (F * (EYE - h)) / z] as const;
const n = (v: number) => +v.toFixed(1);
const quad = (x0: number, x1: number, z0: number, z1: number) => { const [a, b] = at(x0, z0), [c] = at(x1, z0), [d, e] = at(x1, z1), [g] = at(x0, z1); return `M${n(a)} ${n(b)}H${n(c)}L${n(d)} ${n(e)}H${n(g)}Z`; };
const dot = (x: number, z: number, h = 0.3) => { const [a, b] = at(x, z, h); return `M${n(a)} ${n(b)}h0`; };

const rows: number[] = []; for (let z = 40; z < END; z *= 1 + Math.min(0.34, 14 / z + 0.055)) rows.push(z);

export function runwayArt(base: string) {
  const paint: string[] = [];
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) { const x = s * (3 + i * 3.2); paint.push(quad(x - 0.95, x + 0.95, 46, 74)); }
  for (let z = 92; z < 1300; z += 50) paint.push(quad(-0.5, 0.5, z, z + 30));
  for (const s of [-1, 1]) paint.push(quad(s * 21 - 0.45, s * 21 + 0.45, 31, 1800), quad(s * 9 - 2.6, s * 9 + 2.6, 330, 385));
  const lamps = rows.map((z) => {
    const w = Math.max(1.9, 300 / z), far = z > END - 700, d = dot(-HALF - 1, z) + dot(HALF + 1, z), mid = z > 80 ? dot(0, z + 6, 0) : "";
    const glow = [-1, 1].map((s) => { const [x, y] = at(s * (HALF + 1), z, 0.3); return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(w * 3.4)}" fill="url(#rw-l)"/>`; }).join("");
    return `<g class="rl">${glow}<path stroke="${far ? "#ffc46b" : "#fff6e2"}" stroke-width="${n(w)}" d="${d}"/>${mid ? `<path stroke="#dff8f1" stroke-width="${n(Math.max(1.3, w * 0.5))}" d="${mid}"/>` : ""}</g>`;
  });
  let blue = "", green = "", red = "";
  for (let z = 60; z < 900; z *= 1.32) blue += dot(-52, z) + dot(-70, z) + dot(58, z);
  for (let x = -21; x <= 21; x += 3) red += dot(x, END);
  for (let x = -21; x <= 21; x += 3.5) green += dot(x, 40, 0);
  const papi = [0, 1, 2, 3].map((i) => `<path stroke="${i < 2 ? "#fff6e2" : "#ff5c4d"}" stroke-width="3" d="${dot(-46 + i * 5, 260, 0.6)}"/>`).join("");
  return `<div class="runway" aria-hidden="true"><svg viewBox="0 0 1600 ${H}" preserveAspectRatio="xMidYMax slice">
  <defs><linearGradient id="rw-g" x2="0" y2="1"><stop stop-color="#16262c"/><stop offset=".3" stop-color="#0d171b"/><stop offset="1" stop-color="#0a1115"/></linearGradient><linearGradient id="rw-s" x2="0" y2="1"><stop stop-color="#2a3b41"/><stop offset=".5" stop-color="#172328"/><stop offset="1" stop-color="#121b20"/></linearGradient><radialGradient id="rw-h" cx=".5" cy="1" r=".62"><stop stop-color="#e8a865" stop-opacity=".5"/><stop offset=".5" stop-color="#b9805a" stop-opacity=".18"/><stop offset="1" stop-color="#b9805a" stop-opacity="0"/></radialGradient><radialGradient id="rw-l"><stop stop-color="#ffe2ae" stop-opacity=".62"/><stop offset=".35" stop-color="#ffd596" stop-opacity=".2"/><stop offset="1" stop-color="#ffd596" stop-opacity="0"/></radialGradient></defs>
  <rect y="20" width="1600" height="240" fill="url(#rw-h)"/><image href="${base}assets/film/dubai-night.svg" width="1600" height="260"/>
  <rect y="${HORIZON}" width="1600" height="${H - HORIZON}" fill="url(#rw-g)"/><path fill="url(#rw-s)" d="${quad(-HALF, HALF, 28, END)}"/><path fill="#d9d6cb" opacity=".5" d="${paint.join("")}"/>
  <g fill="none" stroke-linecap="round"><path stroke="#4c8dff" stroke-width="2.4" d="${blue}"/><path stroke="#ff4d43" stroke-width="1.5" d="${red}"/><path stroke="#5dffb0" stroke-width="3.4" d="${green}"/>${papi}${lamps.join("")}</g>
  <g class="rw-plane" transform="translate(800 462) scale(1)"><ellipse class="rw-shadow" cy="22" rx="66" ry="7" fill="#05090b" opacity=".6"/><g class="rw-body"><path fill="#fbf8ef" d="M0-26-74 8 -9 2Z"/><path fill="#fffdf6" d="M0-26 74 8 9 2Z"/><path fill="#c9c5b9" d="M0-26-9 2 0 20Z"/><path fill="#a9a69b" d="M0-26 9 2 0 20Z"/></g></g>
</svg></div>`;
}

export function bindRunway(section: HTMLElement, still: () => boolean) {
  const svg = section.querySelector<SVGSVGElement>(".runway svg"), craft = svg?.querySelector<SVGGElement>(".rw-plane");
  if (!svg || !craft || still()) return () => {};
  const lamps = [...svg.querySelectorAll<SVGGElement>(".rl")], shadow = craft.querySelector<SVGElement>(".rw-shadow")!, body = craft.querySelector<SVGElement>(".rw-body")!;
  let lit = -1, seen = false, raf = 0;
  const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const draw = () => {
    raf = 0;
    const r = svg.getBoundingClientRect(), p = (innerHeight - r.top) / (innerHeight * 0.55 + r.height); // 0 as it enters, 1 once it has mostly left
    const on = Math.round(ss(0.04, 0.4, p) * lamps.length);
    if (on !== lit) { lamps.forEach((l, i) => l.classList.toggle("off", i >= on)); lit = on; }
    const go = ss(0.45, 1.05, p), z = 44 + 420 * go * go, up = 26 * ss(0.45, 1, go), k = 44 / z;
    const [, ground] = at(0, z), [, y] = at(0, z, up);
    craft.setAttribute("transform", `translate(800 ${n(y)}) scale(${k.toFixed(3)})`);
    body.setAttribute("transform", `translate(0 ${n(-6 * ss(0.3, 0.6, go))})`);
    shadow.setAttribute("cy", n((ground - y) / k + 22).toString()); shadow.setAttribute("opacity", (0.6 * (1 - 0.8 * ss(0, 24, up))).toFixed(2));
  };
  const queue = () => { if (seen && !raf) raf = requestAnimationFrame(draw); };
  const io = new IntersectionObserver(([en]) => { seen = en.isIntersecting; queue(); }, { rootMargin: "20% 0px" });
  io.observe(svg); addEventListener("scroll", queue, { passive: true }); addEventListener("resize", queue); draw();
  return () => { io.disconnect(); removeEventListener("scroll", queue); removeEventListener("resize", queue); if (raf) cancelAnimationFrame(raf); };
}
