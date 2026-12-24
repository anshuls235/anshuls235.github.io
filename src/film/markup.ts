// "From Here to What's Next": every word of the film as HTML. The build
// prerenders this from the saved snapshot, so the first frame, search engines,
// reduced-motion visitors and browsers without WebGL all get the whole story.
// WebGL and canvas layers are added on top by the other modules here.
import { noteArt } from "./notes-art";
import { runwayArt } from "./runway";
import type { Content, Project } from "../lib/types";
import { escapeHtml as e, safeUrl } from "../lib/content";
import { CASES, CITIES, cityOf } from "./cases";
import { spreads } from "./passport-pages";
import { toPlaces, type Place } from "./countries";

const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}` : xs[0] ?? "");
/** The key under the intro, with the full list for screen readers. */
function globeKey(places: Place[]) {
  const home = places.filter((x) => x.home).map((x) => x.name);
  const away = places.filter((x) => !x.home).map((x) => x.name);
  if (!home.length && !away.length) return "";
  const said = [home.length ? `home is ${list(home)}` : "", away.length ? `I've ${home.length ? "also " : ""}been to ${list(away)}` : ""].filter(Boolean).join("; ");
  return `<p class="globe-key">${home.length ? '<span class="key-home">Home</span>' : ""}${away.length ? `<span class="key-away">${away.length} ${away.length === 1 ? "country" : "countries"} I've been to</span>` : ""}<span class="sr-only">: ${e(said)}.</span></p>`;
}

const yr = (d: string | null) => (d ? d.slice(0, 4) : "now");
const month = (d: string | null) =>
  d ? new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(d)) : "Now";
const pad = (n: number) => String(n).padStart(2, "0");
const ext = '<span class="sr-only"> (opens in a new tab)</span>';

function link(url: string | null, label: string, base: string, cls = "", attrs = "") {
  const href = safeUrl(url, base);
  if (!href) return "";
  const external = href.startsWith("https:");
  return `<a class="${cls}" href="${e(href)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ""} ${attrs}>${label}${external ? ext : ""}</a>`;
}

const BLURBS: Record<string, string> = {
  bengaluru: "Where it started: shipping code inside enterprise systems.",
  delhi: "Where the developer became a data scientist.",
  dubai: "Where the models met the market.",
};

/* ---------- 01 Departures and 02 At the controls ---------- */
function departures(content: Content, base: string) {
  const p = content.profile[0];
  const exps = [...content.experiences].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const cities = CITIES.filter((c) => exps.some((x) => cityOf(x.location) === c.id));
  const first = exps[0] ? Number(exps[0].start_date.slice(0, 4)) : 0;
  const years = first ? new Date().getUTCFullYear() - first : 0;
  const words = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen"];
  const route = cities.map((c) => c.name).join(" to ");
  const places = toPlaces(content.travel_places);
  const cards = cities.map((c, i) => {
    const roles = exps.filter((x) => cityOf(x.location) === c.id);
    const lines: { company: string; roles: string[]; start: string; end: string | null }[] = [];
    for (const r of roles) {
      const last = lines.at(-1);
      if (last && last.company === r.company) {
        if (!last.roles.includes(r.position)) last.roles.push(r.position);
        last.end = r.end_date;
      } else lines.push({ company: r.company, roles: [r.position], start: r.start_date, end: r.end_date });
    }
    const span = `${yr(roles[0].start_date)} to ${yr(roles.at(-1)!.end_date)}`;
    return `<li class="card" data-card="${c.id}">
      <p class="card-leg">${i === 0 ? "Origin" : `Arrived from ${cities[i - 1].code}`} · ${span}</p>
      <h2><span>${c.code}</span> ${e(c.name)}</h2>
      <p class="card-blurb">${e(BLURBS[c.id])}</p>
      <ul>${lines.map((l) => `<li><b>${e(l.company)}</b><span>${e(l.roles.join(" → "))}</span><time>${yr(l.start)} to ${yr(l.end)}</time></li>`).join("")}</ul>
    </li>`;
  });
  return `<section id="departures" class="film" aria-labelledby="film-h">
    <div class="film-stage">
      <picture class="film-poster">
        <source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/poster-phone.webp">
        <img src="${base}assets/film/poster.webp" width="1600" height="900" alt="" fetchpriority="high" decoding="async">
      </picture>
      <picture class="film-poster film-poster-route">
        <source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/route-phone.webp">
        <img src="${base}assets/film/route.webp" width="1600" height="900" alt="The route on a globe: Bengaluru to Delhi NCR to Dubai" loading="lazy" decoding="async">
      </picture>
      <canvas class="film-gl" aria-hidden="true"></canvas>
      <div class="globe-tags" aria-hidden="true">${places.map((x, i) => `<span class="globe-tag${x.home ? " is-home" : ""}" data-place="${i}">${e(x.label)}</span>`).join("")}</div>
      <div class="film-labels" aria-hidden="true">${cities.map((c) => `<span class="city-label" data-label="${c.id}"><i></i><b>${c.code}</b> ${e(c.name)}</span>`).join("")}</div>
      <div class="film-title">
        <p class="eyebrow">${e(p.name)} · ${e(p.title)}</p>
        <h1 id="film-h">From here<br><em>to what's next.</em></h1>
        <p class="lede">${e(route)}. ${words[years] ?? years} years, from enterprise code to AI in production.</p>
        <p class="fly-teaser"><a href="#credits"><svg class="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 3 10.5 13.5"/><path d="M21 3 14.5 21l-4-7.5L3 9.5 21 3z"/></svg>Fly over Dubai, Delhi and Bengaluru<span class="fly-teaser-go" aria-hidden="true">→</span></a></p>
        ${globeKey(places)}
        <p class="cue"><span aria-hidden="true">↓</span> Scroll to depart</p>
      </div>
      <ol class="film-cards" aria-label="The route, city by city">${cards.join("")}</ol>
      <p class="film-caption" aria-hidden="true">Approaching Dubai</p>
      <div class="film-flash" aria-hidden="true"></div>
      <div class="film-iris" aria-hidden="true"></div>
      <div class="cockpit" id="controls">
        <picture class="cockpit-still"><source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/deck/still-phone.webp" width="720" height="960"><img src="${base}assets/film/deck/still.webp" width="1600" height="900" alt="${e(p.name)}, drawn as the captain, turning round in the pilot's seat with a smile" loading="lazy" decoding="async"></picture>
        <div class="cockpit-panel">
          <div class="cockpit-copy">
            <p class="eyebrow">02 · At the controls</p>
            <h2>${e(p.title)}</h2>
            <p>${e(p.about)}</p>
            <dl><dt>Current focus</dt><dd>${e(p.current_focus)}</dd></dl>
            <p class="fine">Not a pilot. The cockpit is a metaphor for the seat I like best: close to the controls of the work.</p>
          </div>
        </div>
      </div>
    </div>
  </section>`;
}

/* ---------- 02 The cabin: every skill has a seat ---------- */
// An A320-family airliner built and rendered in Blender
// (scripts/blender/cutaway.py) in three layers: the aircraft whole, the
// airframe with its skin cut away, and the cabin fitted out. Wide screens get
// it side-on; phones get it from above, nose up, and the page pans along it. Scrolling peels
// one layer off the next, nose to tail, then every skill lights a real seat.
// Seat positions come from the same render (src/film/cut/places.css, made by
// scripts/places-css.mjs), so a lit seat is the seat named
// beside the skill in the list. Six abreast, 30 rows; cabins follow the skill
// categories and are spread down the aircraft with empty rows between them.
const ROWS = 30, ABREAST = "ABCDEF";
const NOTES: { at: "frames" | "wing" | "engine" | "deck"; layer: "frame" | "cabin"; text: string }[] = [
  { at: "frames", layer: "frame", text: "Frames every 53 cm" },
  { at: "wing", layer: "frame", text: "Wing box: spars and ribs" },
  { at: "engine", layer: "frame", text: "Fan behind the cowl" },
  { at: "deck", layer: "cabin", text: "Flight deck" },
];
const layer = (name: string, base: string) => `<picture class="cut-layer" data-layer="${name}">
          <source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/cut/phone-${name}-720.webp 720w, ${base}assets/film/cut/phone-${name}-1080.webp 1080w, ${base}assets/film/cut/phone-${name}.webp 1440w" sizes="(max-aspect-ratio: 9/10) 165vw, 100vw">
          <img src="${base}assets/film/cut/wide-${name}.webp" srcset="${base}assets/film/cut/wide-${name}-1280.webp 1280w, ${base}assets/film/cut/wide-${name}.webp 1920w" sizes="min(100vw, 1320px)" width="1920" height="1000" alt="" loading="lazy" decoding="async">
        </picture>`;
function cabin(content: Content, base: string) {
  const order: string[] = [];
  for (const s of [...content.skills].sort((a, b) => a.sort_order - b.sort_order)) if (!order.includes(s.category)) order.push(s.category);
  const zones = order.map((cat) => ({ cat, skills: content.skills.filter((s) => s.category === cat).sort((a, b) => a.sort_order - b.sort_order) }));
  const need = zones.reduce((n, z) => n + Math.ceil(z.skills.length / ABREAST.length), 0);
  const gap = Math.max(0, Math.floor((ROWS - need) / (zones.length + 1)));
  let row = 1 + gap;
  const dots: string[] = [], lists: string[] = [];
  zones.forEach((z, i) => {
    const rows = Math.ceil(z.skills.length / ABREAST.length);
    const seatOf = (k: number) => `${Math.min(ROWS, row + Math.floor(k / ABREAST.length))}${ABREAST[k % ABREAST.length]}`;
    dots.push(`<span class="zone" data-zone="${i}">${z.skills
      .map((sk, k) => { const id = seatOf(k); return `<i class="seat" data-s="${id}" data-name="${e(sk.name)}"></i>`; })
      .join("")}</span>`);
    const label = `Rows ${pad(row)} to ${pad(Math.min(ROWS, row + rows - 1))}`;
    lists.push(`<section class="zone-list" data-zone="${i}" aria-labelledby="zone-${i}"><h3 id="zone-${i}"><span>${label}</span>${e(z.cat)}</h3><ul tabindex="0" aria-labelledby="zone-${i}">${z.skills
      .map((s, k) => { const id = seatOf(k); return `<li><span class="seat-no" aria-hidden="true">${id.length < 3 ? "0" : ""}${id}</span>${e(s.name)}</li>`; })
      .join("")}</ul></section>`);
    row += rows + gap;
  });
  const notes = NOTES.map((n) => `<li data-layer="${n.layer}" data-at="${n.at}"><span>${e(n.text)}</span></li>`).join("");
  const hud = zones.map((z, i) => `<li data-zone="${i}"><span class="hud-bar"><i></i></span><span class="hud-name">${e(z.cat)}</span></li>`).join("");
  return `<section id="cabin" class="cabin" aria-labelledby="cabin-h">
    <div class="cabin-stage">
      <header class="cabin-head">
        <p class="eyebrow">02 · Behind the flight deck</p>
        <h2 id="cabin-h">The cabin: <em>${content.skills.length} tools, each with a seat.</em></h2>
        <p class="cabin-intro">Seated by how they work together. Every lit seat is a skill I use in production.</p>
      </header>
      <div class="cabin-plane" aria-hidden="true"><div class="cut"><div class="cut-pan">
        ${layer("cabin", base)}
        ${layer("frame", base)}
        ${layer("skin", base)}
        <span class="cut-scan"></span>
        <div class="cut-seats">${dots.join("")}</div>
        <ul class="cut-notes">${notes}</ul>
        <span class="cut-call"></span>
      </div></div></div>
      <ol class="cabin-hud" aria-hidden="true">${hud}</ol>
      <div class="cabin-lists">${lists.join("")}</div>
    </div>
  </section>`;
}

/* ---------- 03b The hold: one airline bag tag per project ---------- */
// Everything on a tag is plain words drawn from the project itself: where it
// was built, what kind of work it is, the first few tools in the bag, and a
// colour and mark for its category. The barcode is decoration, seeded by the
// slug so no two tags look alike.
const hash = (s: string) => [...s].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0, 2166136261);
const CAT: Record<string, { k: string; icon: string }> = {
  "Generative AI": { k: "gen", icon: '<path d="M4 5.5h16v10H10l-5 4v-4H4z"/><path d="M12 7.6l.9 2 2 .9-2 .9-.9 2-.9-2-2-.9 2-.9z"/>' },
  "Machine learning": { k: "ml", icon: '<circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="6" r="2"/><circle cx="19" cy="18" r="2"/><path d="M6.7 7.1l3.6 3.8M6.7 16.9l3.6-3.8M13.7 10.9l3.6-3.8M13.7 13.1l3.6 3.8"/>' },
  "ML engineering": { k: "ops", icon: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>' },
  "Data visualization": { k: "viz", icon: '<path d="M4 20h16"/><path d="M6 20v-6M10 20V8M14 20v-9M18 20V5"/>' },
};
const catOf = (c: string) => CAT[c] ?? { k: "gen", icon: '<circle cx="12" cy="12" r="6"/>' };
function barcode(seed: number) {
  let x = seed || 1, at = 0, bars = "";
  const r = () => ((x = Math.imul(x, 48271) % 2147483647 >>> 0) % 4) + 1;
  while (at < 112) { const w = r(); bars += `<rect x="${at}" width="${w}" height="24"/>`; at += w + r(); }
  return `<svg class="tag-bars" viewBox="0 0 ${at} 24" preserveAspectRatio="none" aria-hidden="true">${bars}</svg>`;
}
// Newest first. A project's own start date (or end date) places it. One
// without dates sits at the start of the stint where it was built, which keeps
// it below every dated project from that employer; one with no employer goes
// last. Ties keep the order set in the database.
export function newestFirst(projects: Project[], experiences: Content["experiences"]) {
  const stint = new Map<string, string>();
  for (const x of experiences) {
    const was = stint.get(x.company);
    if (x.start_date && (!was || x.start_date < was)) stint.set(x.company, x.start_date);
  }
  const key = (p: Project) => p.start_date || p.end_date || (p.organization && stint.get(p.organization)) || "";
  return [...projects].sort((a, b) => {
    const ka = key(a), kb = key(b);
    return ka === kb ? a.sort_order - b.sort_order : ka < kb ? 1 : -1;
  });
}
// Each tag hangs from the handle of a suitcase standing on the belt. The bags
// and the belt are Blender renders (scripts/blender/baggage.py) from one
// camera, so a bag lines up with the belt by its foot and the tag's strap
// pivots on the bag's real handle. Each bag's size and place come from
// src/film/cut/places.css (scripts/places-css.mjs), since the content
// security policy blocks style attributes.
const BAG_KINDS = ["alu", "poly-teal", "leather", "pp-graphite", "poly-clay", "fabric", "pp-ivory", "poly-navy"] as const;
function bagArt(i: number, base: string) {
  const kind = BAG_KINDS[i % BAG_KINDS.length];
  const img = `<img class="tag-bag" src="${base}assets/film/bags/${kind}.webp" srcset="${base}assets/film/bags/${kind}-480.webp 480w, ${base}assets/film/bags/${kind}.webp 924w" sizes="(max-width: 600px) 420px, 560px" width="924" height="1288" alt="" loading="lazy" decoding="async">`;
  return { kind, img };
}
function bagTag(p: Project, i: number, base: string) {
  const c = catOf(p.category);
  const bag = bagArt(i, base);
  const org = p.organization || "Independent";
  const h = hash(p.slug);
  const num = String(h % 1e6).padStart(6, "0");
  const when = p.start_date ? month(p.start_date) : "";
  const tools = p.technologies.slice(0, 3).join(", ");
  // The bag carries a small tag with just its number and name; tapping it
  // brings the whole tag up close, and from there the bag can be unpacked.
  return `<li class="tag-slot" data-rank="${i}" data-bag="${bag.kind}">${bag.img}<div class="tag-swing"><button type="button" class="tag tag-mini" data-tag="${i}" data-cat="${c.k}" aria-haspopup="dialog" aria-label="Bag ${i + 1}: ${e(p.title)}. Read the tag">
      <span class="tag-hole" aria-hidden="true"></span>
      <span class="tag-band" aria-hidden="true"><span>Bag ${i + 1}</span><svg class="tag-glyph" viewBox="0 0 24 24">${c.icon}</svg></span>
      <span class="tag-title" aria-hidden="true">${e(p.title)}</span>${p.featured ? '\n      <span class="tag-sticker" aria-hidden="true">Priority</span>' : ""}
    </button></div>
    <div class="tag tag-full" data-cat="${c.k}" data-for="${i}">
      <span class="tag-hole" aria-hidden="true"></span>
      <span class="tag-band"><span>Bag ${i + 1}</span><span>${e(p.category)}</span></span>
      <h3 class="tag-title">${e(p.title)}</h3>
      <span class="tag-fields"><span class="tag-field"><span class="tag-k">Built at</span><span class="tag-v">${e(org)}${when ? `, ${e(when)}` : ""}</span></span><span class="tag-field"><span class="tag-k">Packed with</span><span class="tag-v">${e(tools)}</span></span></span>
      <span class="tag-sum">${e(p.summary)}</span>
      <span class="tag-foot" aria-hidden="true"><svg class="tag-icon" viewBox="0 0 24 24">${c.icon}</svg><span class="tag-bar">${barcode(h)}<span class="tag-num">Tag ${num.slice(0, 3)} ${num.slice(3)}</span></span></span>
      <button type="button" class="tag-more" data-project="${e(p.slug)}">Unpack this bag <span aria-hidden="true">→</span></button>${p.featured ? '\n      <span class="tag-sticker" aria-hidden="true">Priority</span>' : ""}
    </div></li>`;
}

/* ---------- 03 What I built: the belt, then the rest of the hold ---------- */
// Each flagship case study arrives on the belt as a hard-shell suitcase,
// modelled and rendered in Blender (scripts/blender/opencase.py), that opens
// to show the story in the lid and its picture packed in the base. Phones get
// a version that lies wide and opens upward.
const SHELLS = ["alu", "teal", "graphite"] as const;
const shell = (k: string, part: "base" | "lid" | "in", base: string) => `<picture class="bag-${part}">
              <source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/cases/${k}-phone-${part}.webp">
              <img src="${base}assets/film/cases/${k}-desk-${part}.webp" alt="" loading="lazy" decoding="async">
            </picture>`;
function work(content: Content, base: string) {
  const bySlug = new Map(content.projects.map((p) => [p.slug, p]));
  const cases = CASES.filter((c) => bySlug.has(c.slug));
  const flagship = new Set(cases.map((c) => c.slug));
  const rest = newestFirst(content.projects.filter((p) => !flagship.has(p.slug)), content.experiences);
  const belt = `<section id="work" class="work" aria-labelledby="work-h" data-cases="${cases.length}">
    <div class="belt-stage">
      <header class="belt-head">
        <p class="eyebrow" id="work-h">03 · What I built</p>
        <p class="belt-sign"><span>Baggage claim</span> <b>DXB</b> <span class="belt-count" aria-live="polite">1 of ${cases.length}</span></p>
      </header>
      <div class="belt-top" aria-hidden="true"><i></i></div>
      <div class="belt-track">${cases
        .map((c, i) => {
          const p = bySlug.get(c.slug)!;
          const k = SHELLS[i % SHELLS.length];
          return `<article class="case" data-i="${i}" data-slug="${e(c.slug)}" data-shell="${k}" aria-labelledby="case-${i}">
          <div class="bag">
            ${shell(k, "base", base)}
            <figure class="case-art"><canvas aria-hidden="true"></canvas><figcaption>${e(c.label)}</figcaption></figure>
            <div class="lid">
              ${shell(k, "lid", base)}
              <div class="lid-in">
                ${shell(k, "in", base)}
                <div class="case-copy">
                  <div class="case-read"><div class="case-roll">
                  <p class="case-tag"><span>${e(p.organization)}</span><span>${e(p.category)}</span></p>
                  <p class="case-result"><strong>${e(c.result)}</strong> ${e(c.resultLine)}</p>
                  <h3 id="case-${i}">${e(p.title)}</h3>
                  <p class="case-sum">${e((p.problem ?? p.summary).split(". ")[0].replace(/\.$/, ""))}.</p>
                  <p class="case-caveat">${e(c.caveat)}</p>
                  <ul class="case-tech">${p.technologies.slice(0, 5).map((t) => `<li>${e(t)}</li>`).join("")}</ul>
                  </div></div>
                  <button type="button" class="case-open" data-project="${e(p.slug)}">Read the case study <span aria-hidden="true">→</span></button>
                </div>
              </div>
            </div>
          </div>
        </article>`;
        })
        .join("")}</div>
      <nav class="belt-nav" aria-label="Case studies">
        <button type="button" data-step="-1" aria-label="Previous case study">←</button>
        ${cases.map((c, i) => `<button type="button" class="belt-dot" data-go="${i}" aria-label="Case ${i + 1}: ${e(bySlug.get(c.slug)!.title)}"></button>`).join("")}
        <button type="button" data-step="1" aria-label="Next case study">→</button>
      </nav>
    </div>
  </section>`;
  const n = rest.length;
  const hold = n
    ? `<section id="hold" class="hold" aria-labelledby="hold-h">
      <header class="hold-head"><p class="eyebrow">03 · Also in the hold</p><h2 id="hold-h">${n} more projects, <em>newest first.</em></h2><p class="hold-intro">They come round the belt one bag at a time. Tap a tag to read it up close, then unpack the bag for the story behind it.</p></header>
      <div class="carousel">
        <div class="carousel-bar">
          <p class="carousel-count" aria-hidden="true"><b data-count>Bag 1</b> of ${n}</p>
          <div class="carousel-ctl">
            <button type="button" class="cbtn" data-step="-1" aria-label="Previous bag">←</button>
            <button type="button" class="cbtn" data-step="1" aria-label="Next bag">→</button>
          </div>
        </div>
        <ul class="hold-rack at-start" aria-label="Projects, newest first">${rest.map((p, i) => bagTag(p, i, base)).join("")}</ul>
      </div>
      <dialog class="tag-zoom" aria-label="Bag tag">
        <button type="button" class="tag-zoom-close" aria-label="Put the tag back">×</button>
        <div class="tag-zoom-body"></div>
      </dialog>
    </section>`
    : "";
  return belt + hold;
}

/* ---------- 04 Arrivals board ---------- */
// One split-flap cell per character. The final characters are in the HTML, so
// the board reads with no script; arrivals.ts flips them in once. Screen
// readers get the plain words in an sr-only span and never the cells.
function flaps(text: string, width = 0, cls = "") {
  const up = text.toUpperCase();
  const cell = (ch: string, pad = false) =>
    `<i class="c${ch === " " ? " sp" : ""}${pad ? " pad" : ""}"><b class="t">${e(ch)}</b><b class="u">${e(ch)}</b></i>`;
  const words = up.split(" ").map((w) => `<span class="w">${[...w].map((ch) => cell(ch)).join("")}</span>`);
  const fill = Array.from({ length: Math.max(0, width - up.length) }, () => cell(" ", true)).join("");
  return `<span class="flaps${cls ? ` ${cls}` : ""}"><span class="sr-only">${e(text)}</span><span class="fl" aria-hidden="true">${words.join(cell(" "))}${fill}</span></span>`;
}

function arrivals(content: Content, base: string) {
  const exps = [...content.experiences].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const code = (loc: string) => CITIES.find((c) => c.id === cityOf(loc))!.code;
  const wide = Math.max(...exps.map((x) => x.company.length), 8);
  const rows = exps.map((x) => {
    const now = !x.end_date;
    const remark = x.highlights[0] ?? "First posting, straight out of university.";
    return `<tr${now ? ' class="is-now"' : ""}>
      <td data-h="Dates">${flaps(month(x.start_date), 8)}</td>
      <td data-h="City">${flaps(code(x.location), 3)}</td>
      <th scope="row" data-h="Employer">${flaps(x.company, wide, "emp")}</th>
      <td data-h="Role" class="role"><span class="pos">${e(x.position)}</span> <span class="remarks">${e(remark)}</span></td>
      <td data-h="Status" class="st"><span class="led" aria-hidden="true"></span>${flaps(now ? "Here now" : "Landed", 8)}</td>
    </tr>`;
  });
  const p = content.profile[0];
  const medium = content.social_links.find((s) => s.network === "Medium")?.url ?? null;
  const kaggle = content.social_links.find((s) => s.network === "Kaggle")?.url ?? null;
  const github = content.social_links.find((s) => s.network === "GitHub")?.url ?? null;
  const notes = [...content.publications].sort((a, b) => (b.published_on ?? "").localeCompare(a.published_on ?? ""));
  return `<section id="arrivals" class="arrivals" aria-labelledby="arr-h">
    <div class="arr-inner">
      <header class="arr-head">
        <p class="eyebrow">04 · Arrivals</p>
        <h2 id="arr-h">Every stop, <em>on the board.</em></h2>
        <p class="arr-intro">${exps.length} roles at ${new Set(exps.map((x) => x.company)).size} employers since ${yr(exps.at(-1)?.start_date ?? null)}. ${link(p.resume_url, "Download the CV", base, "text-link", 'data-event="cv_download" download')}</p>
      </header>
      <div class="board" data-board>
        <div class="board-bar" aria-hidden="true"><span class="board-title"><svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 19h20M3.5 13.2l2.2-.6 3.6 2.3 4.6-1.2-4.9-5.6 2.6-.7 7.4 4.7 3.5-.9c.9-.2 1.7.3 1.9 1.1.2.8-.3 1.6-1.1 1.8L6.6 18 3.5 13.2Z" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>Arrivals</span><span class="board-sub">Newest first · local time</span></div>
        <table>
          <caption class="sr-only">Career history, most recent first</caption>
          <thead><tr><th scope="col">Arrived</th><th scope="col">City</th><th scope="col">Employer</th><th scope="col">Role and remarks</th><th scope="col">Status</th></tr></thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>
      <section id="notes" class="notes" aria-labelledby="notes-h">
        <header class="notes-head"><h3 id="notes-h">Notes from the road</h3><p>Things I wrote down so others could skip the detour.</p></header>
        <ul class="notes-list">${notes
          .map(
            (n, i) => `<li class="note">${noteArt(n.title)}<div class="note-back"><p class="note-meta"><span>Note ${pad(i + 1)}</span><span>${e(n.platform)}${n.published_on ? ` · ${yr(n.published_on)}` : ""}</span></p><h4>${link(n.url, e(n.title), base, "", 'data-event="social_click" data-platform="medium"')}</h4><p>${e(n.summary)}</p></div></li>`,
          )
          .join("")}</ul>
        <p class="notes-more">${link(medium, "All writing on Medium", base, "text-link", 'data-event="social_click" data-platform="medium"')}${link(kaggle, "Notebooks on Kaggle", base, "text-link", 'data-event="social_click" data-platform="kaggle"')}${link(github, "Code on GitHub", base, "text-link", 'data-event="social_click" data-platform="github"')}</p>
      </section>
    </div>
  </section>`;
}

/* ---------- 05 Passport, the quiet contact, and the game after the credits ---------- */
function passport(content: Content, base: string) {
  const sp = spreads(content);
  return `<section id="passport" class="pp" aria-labelledby="pp-h">
    <div class="pp-stage">
      <header class="pp-head"><p class="eyebrow" id="pp-h">05 · Passport</p><p class="pp-count" aria-live="polite">Closed</p></header>
      <div class="pp-book">
        <picture class="pp-poster"><source media="(max-aspect-ratio: 9/10)" srcset="${base}assets/film/passport-phone.webp"><img src="${base}assets/film/passport.webp" width="1600" height="662" alt="" loading="lazy" decoding="async"></picture>
        <canvas aria-hidden="true"></canvas>
        <button type="button" class="pp-hit pp-hit-l" data-step="-1" aria-label="Previous spread"></button><button type="button" class="pp-hit pp-hit-r" data-step="1" aria-label="Next spread"></button>
      </div>
      <div class="pp-text">${sp.map((s, i) => `<section class="pp-spread" data-s="${i}" aria-label="${i ? `Spread ${i}: ${e(s.left)} and ${e(s.right)}` : "The closed passport"}">${s.html}</section>`).join("")}</div>
      <nav class="pp-nav" aria-label="Passport spreads"><button type="button" data-step="-1">← Previous</button><button type="button" data-step="1">Next →</button></nav>
    </div>
  </section>`;
}

function contact(content: Content, base: string) {
  const p = content.profile[0];
  const address = safeUrl(`mailto:${p.email}`);
  const starters = address
    ? [
        ["A problem AI should be solving", "Tell me what it costs you today"],
        ["Something to build together", "A prototype, a pilot or a product"],
        ["Just saying hello", "No agenda needed"],
      ]
        .map(([subject, say], i) => `<a class="starter" href="${e(address)}?subject=${encodeURIComponent(subject)}" data-event="contact_action"><b aria-hidden="true">${"ABC"[i]}</b><span>${e(subject)}</span><small>${e(say)}</small></a>`)
        .join("")
    : "";
  const social = content.social_links
    .map((s) => link(s.url, e(s.network), base, "social", `data-event="social_click" data-platform="${e(s.network.toLowerCase())}"`))
    .join("");
  return `<section id="contact" class="contact" aria-labelledby="contact-h">
    <div class="contact-inner">
      <p class="eyebrow">Onward · ${e(p.location)}</p>
      <h2 id="contact-h">What could we <em>build next?</em></h2>
      <p class="contact-lede">If there is a problem in your business that AI should be solving in production, I would like to hear about it. Pick a starting point, or write to me directly.</p>
      <div class="starters">${starters}</div>
      <div class="contact-bottom">${link(`mailto:${p.email}`, e(p.email), base, "contact-email", 'data-event="contact_action"')}${link(p.resume_url, "Download CV", base, "contact-cv", 'data-event="cv_download" download')}<div class="socials">${social}</div></div>
    </div>
    ${runwayArt(base)}
  </section>`;
}

/** The finale after the credits: the paper plane over a real city, as a game. */
function credits() {
  const cities = [
    ["bengaluru", "BLR", "Bengaluru"],
    ["delhi", "DEL", "Delhi"],
    ["dubai", "DXB", "Dubai"],
  ]
    .map(([id, short, name]) => `<button type="button" data-city="${id}" aria-pressed="${id === "dubai"}"><span class="mono">${short}</span>${name}</button>`)
    .join("");
  const stat = (name: string, label: string, unit: string) => `<div><span class="mono">${label}</span><strong data-hud="${name}">0</strong><span class="mono">${unit}</span></div>`;
  const result = (name: string, label: string) => `<div><dt class="mono">${label}</dt><dd data-over="${name}">0</dd></div>`;
  const right = `<svg class="icon" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12h16m-6-6 6 6-6 6"/></svg>`;
  return `<section id="credits" class="credits" aria-labelledby="credits-h">
  <div class="sky" data-sky data-city="dubai" data-sky-mode="attract">
    <canvas data-sky-canvas aria-label="A paper plane gliding over a city" role="img"></canvas>
    <div class="sky-poster" aria-hidden="true"></div>
    <div class="sky-shade" aria-hidden="true"></div>
    <p class="sky-loading mono" aria-hidden="true"><span data-sky-loading-label>Loading the city…</span><span class="sky-progress"><i data-sky-progress></i></span></p>
    <div class="sky-bar" data-interactive hidden><div class="sky-when" data-sky-when><button type="button" class="sky-when-toggle" data-sky-when-toggle aria-expanded="false" aria-controls="sky-when-menu"><span class="sky-when-icon" data-sky-when-icon aria-hidden="true"></span><span class="sky-when-text"><span class="mono" data-sky-when-sub>Now</span><span data-sky-when-label>Live sky</span></span></button><div class="sky-when-menu" id="sky-when-menu" role="group" aria-label="The sky over the city" hidden><button type="button" data-sky-time="live" aria-pressed="true">Live<span class="mono" data-sky-live>Now</span></button><button type="button" data-sky-time="morning" aria-pressed="false">Morning<span class="mono">Sunrise</span></button><button type="button" data-sky-time="afternoon" aria-pressed="false">Afternoon<span class="mono">High sun</span></button><button type="button" data-sky-time="evening" aria-pressed="false">Evening<span class="mono">Golden</span></button><button type="button" data-sky-time="dusk" aria-pressed="false">After sunset<span class="mono">Blue hour</span></button><button type="button" data-sky-time="night" aria-pressed="false">Night<span class="mono">Lights</span></button></div></div><div class="sky-cities" role="group" aria-label="Choose a city to fly over">${cities}</div></div>
    <div class="sky-speedlines" aria-hidden="true"></div>
    <div class="sky-clock" aria-hidden="true"><span class="mono">Time</span><strong data-hud="time">75</strong><span class="sky-meter" data-sky-meter><i></i></span><span class="mono sky-meter-label"><span class="sky-meter-full">Boost</span><span class="sky-meter-empty">Boost empty</span></span><span class="sky-bonus mono" data-sky-bonus></span></div>
    <div class="sky-hud" aria-hidden="true">${stat("score", "Score", "")}${stat("combo", "Combo", "")}${stat("rings", "Rings", "")}${stat("speed", "Speed", "km/h")}${stat("alt", "Height", "m")}${stat("vario", "Climb", "m/s")}<p class="sky-chip sky-lift mono">Rising air</p><p class="sky-chip sky-stall mono">Too slow, dive</p></div>
    <div class="sky-wind" data-sky-wind aria-hidden="true"><span class="sky-wind-dial"><svg viewBox="0 0 40 40" width="40" height="40"><circle cx="20" cy="20" r="18.5"/><path d="M20 7v26M20 7l-6.5 7.5M20 7l6.5 7.5" data-sky-wind-arrow/></svg></span><span class="sky-wind-text"><span class="sky-wind-speed"><strong data-sky-wind-speed>0</strong><span class="mono">km/h</span></span><span class="mono sky-wind-side" data-sky-wind-side>Wind</span></span></div>
    <p class="sky-count" data-sky-count aria-hidden="true" hidden></p>
    <div class="sky-pointer" data-sky-pointer aria-hidden="true" hidden><span class="sky-pointer-arrow"></span><span class="sky-pointer-ring"></span><span class="mono" data-sky-pointer-distance></span></div>
    <p class="sky-coach" data-sky-coach aria-hidden="true"></p>
    <div class="sky-controls" data-interactive hidden><p class="mono sky-help"><span class="kbd">↑↓</span> climb / dive <span class="kbd">←→</span> turn <span class="kbd">Space</span> boost <span class="kbd">R</span> restart · or aim with the mouse, or drag on a touch screen · Grab orbs: <b class="orb-boost">boost</b> <b class="orb-lift">updraft</b> <b class="orb-time">time</b> · <b class="orb-boost">gold rings</b>: cross at 110+ km/h · <b class="orb-lift">mint rings</b> lift you · Skim landmarks for a photo · Land gently to bank your time</p><button type="button" class="button button-ghost sky-boost-button" data-sky-boost aria-label="Hold to boost"><span>Boost</span></button><button type="button" class="button button-ghost" data-sky-sound aria-pressed="true">Sound on</button><button type="button" class="button button-ghost" data-sky-assist aria-pressed="true">Assist on</button><button type="button" class="button button-primary" data-sky-exit>Leave</button></div>
    <section class="sky-over glass" data-sky-over data-run="free" aria-label="Flight over" hidden><p class="mono" data-over="cause">Landed</p><h3 data-over="title">Flight over</h3><dl class="sky-over-free">${result("score", "Score")}${result("rings", "Rings")}${result("postcards", "Postcards")}${result("distance", "Distance")}${result("time", "Time aloft")}${result("best", "Best here")}</dl><dl class="sky-over-timed">${result("run-time", "Your time")}${result("run-best", "Best")}${result("run-target", "Par")}${result("run-progress", "Rings")}</dl><div class="sky-photos" data-sky-photos hidden><p class="mono">Photos from this flight · tap one to save a postcard</p><div data-sky-photo-list></div></div><p class="sky-stamps mono" data-over="stamps"></p><div class="sky-over-actions"><button type="button" class="button button-primary" data-sky-relaunch>Fly again</button><button type="button" class="button button-ghost sky-over-share" data-sky-share>Share my time</button><button type="button" class="button button-ghost sky-over-daily" data-sky-run="daily">Today's route</button><button type="button" class="button button-ghost sky-over-freeflight" data-sky-run="free">Free flight</button><button type="button" class="button button-ghost" data-sky-exit>Leave</button></div></section>
    <section class="sky-missions glass" data-sky-missions aria-label="Landmark missions" hidden><p class="mono">Landmark missions</p><h3>Pick a mission</h3><p class="sky-missions-lede">Bring it down on the mark, or tour the city for photos. Your best run flies with you next time.</p><div class="sky-mission-list" data-sky-mission-list></div><button type="button" class="button button-ghost" data-sky-missions-close>Close</button></section>
    <p class="sky-credit mono">Buildings, roads &amp; water: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors<span class="sr-only"> (opens in a new tab)</span></a></p>
    <p class="sr-only" data-sky-status role="status" aria-live="polite"></p>
    <div class="sky-invite">
      <p class="eyebrow mono">After the credits · Fly the journey</p>
      <h2 class="display sky-title" id="credits-h"><span class="line"><span class="line-inner">Bengaluru, Delhi, Dubai.</span></span><span class="line"><span class="line-inner"><em>From the cockpit.</em></span></span></h2>
      <p class="sky-lede">A paper plane over the real streets of all three cities. Beat the clock through rings, ride thermals with the birds, bring home photos of the landmarks, and land on the Burj Al Arab. The sky is the city's real one right now, weather and all, or pick morning, afternoon, evening or night.</p>
      <div class="sky-invite-actions" data-interactive hidden><button type="button" class="button button-primary" data-sky-play>Take the controls ${right}</button><button type="button" class="button button-ghost" data-sky-run="daily">Today's route<span class="sky-beat mono" data-sky-beat hidden></span></button><button type="button" class="button button-ghost" data-sky-missions-open>Missions</button></div>
    </div>
  </div>
  </section>`;
}

export function renderFilm(content: Content, base = "/") {
  const p = content.profile[0];
  if (!p) return '<main id="main"><section class="empty-page"><h1>More to come.</h1><p>This portfolio is being updated. Please check back soon.</p></section></main>';
  return `<main id="main">
  ${departures(content, base)}
  ${cabin(content, base)}
  ${work(content, base)}
  ${arrivals(content, base)}
  ${passport(content, base)}
  ${contact(content, base)}
  ${credits()}
  </main>
  <footer class="site-footer">
    <p class="footer-name">${e(p.name)}</p>
    <p>© ${new Date().getUTCFullYear()} · ${e(p.title)} · ${e(p.location)}</p>
    <p class="footer-credits">Earth imagery: NASA Visible Earth (Blue Marble and Earth at Night, public domain), prepared from the three-globe package (MIT). City data and the skyline above the fog © OpenStreetMap contributors. The cockpit, the cabin cutaway and the bags on the belt are 3D models built in Blender for this site, and the captain is modelled on me from the MakeHuman base mesh (CC0); the aircraft in flight, passport and project art are drawn in code. All are illustrations, not photographs.</p>
    <p class="footer-links"><a href="${base}privacy.html">Privacy &amp; analytics</a><a href="#departures">Back to the start ↑</a></p>
  </footer>`;
}
