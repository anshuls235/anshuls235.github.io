// "From Here to What's Next": every word of the film as HTML. The build
// prerenders this from the saved snapshot, so the first frame, search engines,
// reduced-motion visitors and browsers without WebGL all get the whole story.
// WebGL and canvas layers are added on top by the other modules here.
import type { Content, Project } from "../lib/types";
import { escapeHtml as e, safeUrl } from "../lib/content";
import { CASES, CITIES, cityOf } from "./cases";
import { spreads } from "./passport-pages";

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
      <div class="film-labels" aria-hidden="true">${cities.map((c) => `<span class="city-label" data-label="${c.id}"><i></i><b>${c.code}</b> ${e(c.name)}</span>`).join("")}</div>
      <div class="film-title">
        <p class="eyebrow">${e(p.name)} · ${e(p.title)}</p>
        <h1 id="film-h">From here<br><em>to what's next.</em></h1>
        <p class="lede">${e(route)}. ${words[years] ?? years} years, from enterprise code to AI in production.</p>
        <p class="cue"><span aria-hidden="true">↓</span> Scroll to depart</p>
      </div>
      <ol class="film-cards" aria-label="The route, city by city">${cards.join("")}</ol>
      <p class="film-caption" aria-hidden="true">Approaching Dubai</p>
      <div class="film-flash" aria-hidden="true"></div>
      <div class="film-iris" aria-hidden="true"></div>
      <div class="cockpit" id="controls">
        <svg class="cockpit-frame" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
          <defs><linearGradient id="gs" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#121b20"/><stop offset="1" stop-color="#070b0e"/></linearGradient></defs>
          <path fill="#090e12" fill-rule="evenodd" d="M0 0H1600V900H0Z
            M652 168 Q722 150 784 148 Q792 148 792 158 L790 428 Q790 438 780 438 L610 452 Q598 452 599 440 L624 196 Q628 174 652 168Z
            M948 168 Q878 150 816 148 Q808 148 808 158 L810 428 Q810 438 820 438 L990 452 Q1002 452 1001 440 L976 196 Q972 174 948 168Z
            M574 196 Q578 184 566 186 L392 236 Q378 240 375 254 L338 448 Q336 462 350 461 L560 446 Q572 445 573 433Z
            M1026 196 Q1022 184 1034 186 L1208 236 Q1222 240 1225 254 L1262 448 Q1264 462 1250 461 L1040 446 Q1028 445 1027 433Z
            M340 262 Q342 252 330 255 L230 290 Q218 295 216 308 L196 470 Q195 480 206 480 L306 474 Q316 473 318 463Z
            M1260 262 Q1258 252 1270 255 L1370 290 Q1382 295 1384 308 L1404 470 Q1405 480 1394 480 L1294 474 Q1284 473 1282 463Z"/>
          <path fill="url(#gs)" d="M0 560 C 260 500 520 470 800 466 C 1080 470 1340 500 1600 560 V900 H0Z"/>
          <path d="M0 560 C 260 500 520 470 800 466 C 1080 470 1340 500 1600 560" fill="none" stroke="#263d44" stroke-width="2"/>
          <path d="M0 574 C 260 514 520 484 800 480 C 1080 484 1340 514 1600 574" fill="none" stroke="#70ffdf" stroke-opacity=".18" stroke-width="1"/>
        </svg>
        <div class="cockpit-panel">
          <figure class="crew-card">
            <img src="${base}assets/portrait.webp" srcset="${base}assets/portrait-small.webp 400w, ${base}assets/portrait.webp 655w" sizes="(max-width: 700px) 30vw, 180px" width="655" height="840" alt="Portrait of ${e(p.name)}" loading="lazy" decoding="async">
            <figcaption><span>${e(p.name)}</span><span>${e(p.location)}</span></figcaption>
          </figure>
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

/* ---------- 02 The cabin: skills as seat clusters ---------- */
function cabin(content: Content) {
  const order: string[] = [];
  for (const s of [...content.skills].sort((a, b) => a.sort_order - b.sort_order)) if (!order.includes(s.category)) order.push(s.category);
  const zones = order.map((cat) => ({ cat, skills: content.skills.filter((s) => s.category === cat).sort((a, b) => a.sort_order - b.sort_order) }));
  let row = 1;
  const lists = zones.map((z, i) => {
    const rows = Math.ceil(z.skills.length / 4);
    const label = `Rows ${pad(row)} to ${pad(row + rows - 1)}`;
    const seats = Array.from({ length: rows }, (_, r) =>
      `<span class="srow">${z.skills.slice(r * 4, r * 4 + 4).map((_, k) => `<span class="seat" data-seat="${pad(row + r)}${"ABCD"[k]}"></span>`).join("")}</span>`,
    ).join("");
    row += rows;
    return {
      plan: `<div class="zone" data-zone="${i}"><p class="zone-tag">${e(z.cat)}</p><div class="seats">${seats}</div></div>`,
      list: `<section class="zone-list" data-zone="${i}" tabindex="0" aria-labelledby="zone-${i}"><h3 id="zone-${i}"><span>${label}</span>${e(z.cat)}</h3><ul>${z.skills.map((s) => `<li>${e(s.name)}</li>`).join("")}</ul></section>`,
    };
  });
  return `<section id="cabin" class="cabin" aria-labelledby="cabin-h">
    <div class="cabin-inner">
      <header class="cabin-head">
        <p class="eyebrow">02 · Behind the flight deck</p>
        <h2 id="cabin-h">The cabin: <em>${content.skills.length} tools, seated by how they work together.</em></h2>
        <p class="cabin-intro">Each seat is a skill I use in production. Choose a cabin to light its rows.</p>
      </header>
      <div class="cabin-plan" aria-hidden="true"><div class="fuselage"><span class="nose"></span>${lists.map((l) => l.plan).join("")}<span class="tail"></span></div></div>
      <div class="cabin-lists">${lists.map((l) => l.list).join("")}</div>
    </div>
  </section>`;
}

/* ---------- 03 What I built: the belt, then the rest of the hold ---------- */
function work(content: Content) {
  const bySlug = new Map(content.projects.map((p) => [p.slug, p]));
  const cases = CASES.filter((c) => bySlug.has(c.slug));
  const flagship = new Set(cases.map((c) => c.slug));
  const rest = [...content.projects].filter((p) => !flagship.has(p.slug)).sort((a, b) => a.sort_order - b.sort_order);
  const belt = `<section id="work" class="work" aria-labelledby="work-h" data-cases="${cases.length}">
    <div class="belt-stage">
      <header class="belt-head">
        <p class="eyebrow" id="work-h">03 · What I built</p>
        <p class="belt-sign"><span>Baggage claim</span> <b>DXB</b> <span class="belt-count" aria-live="polite">1 of ${cases.length}</span></p>
      </header>
      <div class="belt-track">${cases
        .map((c, i) => {
          const p = bySlug.get(c.slug)!;
          return `<article class="case" data-i="${i}" data-slug="${e(c.slug)}" aria-labelledby="case-${i}">
          <div class="case-copy">
            <p class="case-tag"><span>${e(p.organization)}</span><span>${e(p.category)}</span></p>
            <p class="case-result"><strong>${e(c.result)}</strong> ${e(c.resultLine)}</p>
            <h3 id="case-${i}">${e(p.title)}</h3>
            <p class="case-sum">${e((p.problem ?? p.summary).split(". ")[0].replace(/\.$/, ""))}.</p>
            <p class="case-caveat">${e(c.caveat)}</p>
            <ul class="case-tech">${p.technologies.slice(0, 5).map((t) => `<li>${e(t)}</li>`).join("")}</ul>
            <button type="button" class="case-open" data-project="${e(p.slug)}">Read the case study <span aria-hidden="true">→</span></button>
          </div>
          <figure class="case-art"><canvas aria-hidden="true"></canvas><figcaption>${e(c.label)}</figcaption></figure>
        </article>`;
        })
        .join("")}</div>
      <div class="belt" aria-hidden="true"><div class="belt-slats"></div></div>
      <nav class="belt-nav" aria-label="Case studies">
        <button type="button" data-step="-1" aria-label="Previous case study">←</button>
        ${cases.map((c, i) => `<button type="button" class="belt-dot" data-go="${i}" aria-label="Case ${i + 1}: ${e(bySlug.get(c.slug)!.title)}"></button>`).join("")}
        <button type="button" data-step="1" aria-label="Next case study">→</button>
      </nav>
    </div>
  </section>`;
  const card = (p: Project) => `<li><button type="button" class="hold-card" data-project="${e(p.slug)}">
      <span class="hold-meta">${e(p.organization || "Independent")} · ${e(p.category)}</span>
      <span class="hold-title">${e(p.title)}</span>
      <span class="hold-sum">${e(p.summary)}</span>
      <span class="hold-more" aria-hidden="true">Open →</span>
    </button></li>`;
  const hold = rest.length
    ? `<section id="hold" class="hold" aria-labelledby="hold-h">
      <header class="hold-head"><p class="eyebrow">03 · Also in the hold</p><h2 id="hold-h">${rest.length} more projects, <em>packed light.</em></h2></header>
      <ul class="hold-grid">${rest.map(card).join("")}</ul>
    </section>`
    : "";
  return belt + hold;
}

/* ---------- 04 Arrivals board ---------- */
function arrivals(content: Content, base: string) {
  const exps = [...content.experiences].sort((a, b) => b.start_date.localeCompare(a.start_date));
  const code = (loc: string) => CITIES.find((c) => c.id === cityOf(loc))!.code;
  const rows = exps.map((x) => {
    const now = !x.end_date;
    const remark = x.highlights[0] ?? "First posting, straight out of university.";
    return `<tr${now ? ' class="is-now"' : ""}>
      <td data-h="Dates"><span class="flap" data-flap>${e(month(x.start_date))}</span></td>
      <td data-h="City"><span class="flap" data-flap>${code(x.location)}</span></td>
      <th scope="row" data-h="Employer">${e(x.company)}</th>
      <td data-h="Role">${e(x.position)}</td>
      <td data-h="Remarks" class="remarks">${e(remark)}</td>
      <td data-h="Status"><span class="flap status" data-flap>${now ? "Here now" : "Landed"}</span></td>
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
        <table>
          <caption class="sr-only">Career history, most recent first</caption>
          <thead><tr><th scope="col">Dates</th><th scope="col">City</th><th scope="col">Employer</th><th scope="col">Role</th><th scope="col">Remarks</th><th scope="col">Status</th></tr></thead>
          <tbody>${rows.join("")}</tbody>
        </table>
      </div>
      <section id="notes" class="notes" aria-labelledby="notes-h">
        <header class="notes-head"><h3 id="notes-h">Notes from the road</h3><p>Things I wrote down so others could skip the detour.</p></header>
        <ul class="notes-list">${notes
          .map(
            (n, i) => `<li class="note"><p class="note-meta"><span>Note ${pad(i + 1)}</span><span>${e(n.platform)}${n.published_on ? ` · ${yr(n.published_on)}` : ""}</span></p><h4>${link(n.url, e(n.title), base, "", 'data-event="social_click" data-platform="medium"')}</h4><p>${e(n.summary)}</p></li>`,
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
        .map(([subject, say]) => `<a class="starter" href="${e(address)}?subject=${encodeURIComponent(subject)}" data-event="contact_action"><span>${e(subject)}</span><small>${e(say)}</small></a>`)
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
    <div class="sky-cities" role="group" aria-label="Choose a city to fly over" data-interactive hidden>${cities}</div>
    <div class="sky-cities sky-time" role="group" aria-label="Time of day in the city" data-interactive hidden><button type="button" data-sky-time="day" aria-pressed="false"><span class="mono">Sun</span>Light</button><button type="button" data-sky-time="night" aria-pressed="true"><span class="mono">Lights</span>Dark</button></div>
    <div class="sky-speedlines" aria-hidden="true"></div>
    <div class="sky-clock" aria-hidden="true"><span class="mono">Time</span><strong data-hud="time">75</strong><span class="sky-meter" data-sky-meter><i></i></span><span class="mono sky-meter-label">Boost</span><span class="sky-bonus mono" data-sky-bonus></span></div>
    <div class="sky-hud" aria-hidden="true">${stat("score", "Score", "")}${stat("combo", "Combo", "")}${stat("rings", "Rings", "")}${stat("speed", "Speed", "km/h")}${stat("alt", "Height", "m")}${stat("vario", "Climb", "m/s")}<p class="sky-chip sky-lift mono">Rising air</p><p class="sky-chip sky-stall mono">Too slow, dive</p></div>
    <p class="sky-count" data-sky-count aria-hidden="true" hidden></p>
    <div class="sky-pointer" data-sky-pointer aria-hidden="true" hidden><span class="sky-pointer-arrow"></span><span class="sky-pointer-ring"></span><span class="mono" data-sky-pointer-distance></span></div>
    <div class="sky-controls" data-interactive hidden><p class="mono sky-help"><span class="kbd">↑↓</span> climb / dive <span class="kbd">←→</span> turn <span class="kbd">Space</span> boost <span class="kbd">R</span> restart · or aim with the mouse, or drag on a touch screen · Grab orbs: <b class="orb-boost">boost</b> <b class="orb-lift">updraft</b> <b class="orb-time">time</b> · <b class="orb-boost">gold rings</b>: cross at 110+ km/h · <b class="orb-lift">mint rings</b> lift you · Skim landmarks for postcards</p><button type="button" class="button button-ghost sky-boost-button" data-sky-boost>Hold to boost</button><button type="button" class="button button-ghost" data-sky-sound aria-pressed="true">Sound on</button><button type="button" class="button button-ghost" data-sky-assist aria-pressed="true">Assist on</button><button type="button" class="button button-primary" data-sky-exit>Land</button></div>
    <section class="sky-over glass" data-sky-over aria-label="Flight over" hidden><p class="mono" data-over="cause">Landed</p><h3>Flight over</h3><dl>${result("score", "Score")}${result("rings", "Rings")}${result("postcards", "Postcards")}${result("distance", "Distance")}${result("time", "Time aloft")}${result("best", "Best here")}</dl><p class="sky-stamps mono" data-over="stamps"></p><div class="sky-over-actions"><button type="button" class="button button-primary" data-sky-relaunch>Fly again</button><button type="button" class="button button-ghost" data-sky-exit>Land</button></div></section>
    <p class="sky-credit mono">Buildings, roads &amp; water: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors<span class="sr-only"> (opens in a new tab)</span></a></p>
    <p class="sr-only" data-sky-status role="status" aria-live="polite"></p>
    <div class="sky-invite">
      <p class="eyebrow mono">After the credits · Fly the journey</p>
      <h2 class="display sky-title" id="credits-h"><span class="line"><span class="line-inner">Bengaluru, Delhi, Dubai.</span></span><span class="line"><span class="line-inner"><em>From the cockpit.</em></span></span></h2>
      <p class="sky-lede">A paper plane over the real streets of all three cities. Beat the clock through rings, ride thermals and skim landmarks for postcards. Light or dark, your choice is remembered.</p>
      <div class="sky-invite-actions" data-interactive hidden><button type="button" class="button button-primary" data-sky-play>Take the controls ${right}</button></div>
    </div>
  </div>
  </section>`;
}

export function renderFilm(content: Content, base = "/") {
  const p = content.profile[0];
  if (!p) return '<main id="main"><section class="empty-page"><h1>More to come.</h1><p>This portfolio is being updated. Please check back soon.</p></section></main>';
  return `<main id="main">
  ${departures(content, base)}
  ${cabin(content)}
  ${work(content)}
  ${arrivals(content, base)}
  ${passport(content, base)}
  ${contact(content, base)}
  ${credits()}
  </main>
  <footer class="site-footer">
    <p class="footer-name">${e(p.name)}</p>
    <p>© ${new Date().getUTCFullYear()} · ${e(p.title)} · ${e(p.location)}</p>
    <p class="footer-credits">Earth imagery: NASA Visible Earth (Blue Marble and Earth at Night, public domain), prepared from the three-globe package (MIT). City data © OpenStreetMap contributors. The aircraft, passport, cabin and project art are drawn in code for this site and are illustrations, not photographs.</p>
    <p class="footer-links"><a href="${base}privacy.html">Privacy &amp; analytics</a><a href="#departures">Back to the start ↑</a></p>
  </footer>`;
}
