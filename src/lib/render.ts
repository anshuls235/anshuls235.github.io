import { workArt } from "./work-art";
import { renderPassport } from "./passport";
// The whole site as one HTML string. The build prerenders it from the saved
// snapshot (so search engines and no-JS visitors get every word), and the page
// re-renders it when live content arrives. Motion and WebGL are layered on top
// by src/motion and src/gl; nothing here depends on them.
import type { Content, Project, Profile } from "./types";
import { escapeHtml as e, safeUrl } from "./content";
import { careerChapters } from "./experience";
import { CITIES, fullCircle, journeyStops, modelTopics, projectPlace, storyProjects, type CityId } from "./story";

const icon = (path: string, cls = "icon") =>
  `<svg class="${cls}" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const arrow = icon("M6 18 18 6M8.5 6H18v9.5");
const right = icon("M4 12h16m-6-6 6 6-6 6");
const down = icon("M12 4v16m-6-6 6 6 6-6");
const pad = (n: number) => String(n).padStart(2, "0");
const planeGlyph = `<svg class="plane-glyph" viewBox="-16 -12 36 24" aria-hidden="true"><path d="M-14 -10 18 0 -14 10 -7 0Z"/><path class="fold" d="M-7 0H18"/></svg>`;

function link(url: string | null, label: string, base: string, cls = "", attrs = "") {
  const href = safeUrl(url, base);
  if (!href) return "";
  const external = href.startsWith("https:");
  return `<a class="${cls}" href="${e(href)}" ${external ? 'target="_blank" rel="noopener noreferrer"' : ""} ${attrs}>${label}${external ? '<span class="sr-only"> (opens in a new tab)</span>' : ""}</a>`;
}
function date(value: string | null) {
  if (!value) return "Present";
  return new Intl.DateTimeFormat("en", { month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(value));
}
function year(value: string | null) {
  return value ? value.slice(0, 4) : "now";
}
/** "1 yr", "8 yrs 10 mos": how long a stop lasted. */
function stay(start: string, end: string | null) {
  const to = end ? new Date(end) : new Date("2026-11-25");
  const months = Math.max(1, (to.getUTCFullYear() - new Date(start).getUTCFullYear()) * 12 + to.getUTCMonth() - new Date(start).getUTCMonth());
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y} yr${y > 1 ? "s" : ""}` : "", m ? `${m} mo${m > 1 ? "s" : ""}` : ""].filter(Boolean).join(" ");
}
/** A display heading: one masked line per "\n", so each line can rise into view. */
function lines(text: string) {
  return text
    .split("\n")
    .map((line) => `<span class="line"><span class="line-inner">${line}</span></span>`)
    .join("");
}
function head(n: string, eyebrow: string, title: string, id: string, extra = "") {
  return `<header class="section-head"><p class="eyebrow mono" data-reveal><span class="eyebrow-n">${n}</span><span class="eyebrow-rule" aria-hidden="true"></span>${eyebrow}</p><h2 class="display" id="${id}" data-lines>${lines(title)}</h2>${extra}</header>`;
}

/** The headline number a published summary leads with, used as a card metric. */
export function headlineMetric(summary: string) {
  const money = summary.match(/(?:AED|US\$|\$|€|£)\s?[\d.,]+\s?[MKB]?/);
  if (money) return money[0].replace(/\s(?=[MKB]$)/, "");
  const percents = summary.match(/\d+(?:\.\d+)?%/g);
  if (percents) return percents.at(-1)!;
  const count = summary.match(/\d{1,3}(?:,\d{3})+|\d{3,}/);
  return count ? count[0] : "";
}

/** A short name for a project, from its slug: "automall-ai-search" → "Automall AI search". */
export function shortName(slug: string) {
  const words: Record<string, string> = { ai: "AI", ml: "ML", mcp: "MCP", covid19: "COVID-19" };
  return slug
    .split("-")
    .map((w, i) => words[w] ?? (i ? w : w[0].toUpperCase() + w.slice(1)))
    .join(" ");
}

/** The visual a project's card and notes draw: a published image, or its shader. */
function visualKind(project: Project) {
  return project.slug === "automall-conversational-ai" ? "retrieval" : project.visual_kind;
}

/** How long a project ran, in the unit that reads best: "5 days", "6 weeks", "4 months". */
function span(start: string, end: string | null) {
  const days = Math.max(1, Math.round(((end ? new Date(end) : new Date("2026-11-25")).getTime() - new Date(start).getTime()) / 864e5) + 1);
  if (days < 21) return `${days} day${days > 1 ? "s" : ""}`;
  if (days < 92) return `${Math.round(days / 7)} weeks`;
  return `${Math.round(days / 30.4)} months`;
}
/** What the notes themselves say about where a project stands, quoted, never inferred. */
function standing(project: Project) {
  const said = project.outcomes.join(" ");
  if (/local prototype/i.test(said)) return "Local prototype";
  if (/not yet in production/i.test(said)) return "Not yet in production";
  if (/pre-production/i.test(said)) return "Pre-production";
  return "";
}
const CAT_KEY: Record<string, string> = { "Generative AI": "gen", "Machine learning": "ml", "ML engineering": "ops", "Data visualization": "viz" };
/** The opened bag: the project's own illustration in layers, its headline
 * figure, how long it ran and every tool in it as a luggage sticker. All of it
 * repeats facts written out below, so it is decoration to a screen reader. */
function unpacked(project: Project, metric: string) {
  const cat = CAT_KEY[project.category] ?? "gen";
  const stamp = standing(project);
  const when = project.start_date
    ? `<div class="unpack-trip"><span class="unpack-k mono">Flight time</span><div class="unpack-path"><span>${date(project.start_date)}</span><svg viewBox="0 0 120 30" preserveAspectRatio="none"><path class="unpack-arc" d="M4 26 Q60 -6 116 26"/></svg><span>${project.end_date ? date(project.end_date) : "Now"}</span></div><strong>${span(project.start_date, project.end_date)}</strong></div>`
    : "";
  const fig = metric
    ? `<div class="unpack-fig"><span class="unpack-k mono">Headline figure</span><strong>${e(metric)}</strong></div>`
    : `<div class="unpack-fig is-word"><span class="unpack-k mono">Built at</span><strong>${e(project.organization || "Independent")}</strong></div>`;
  return `<figure class="detail-art unpack cat-${cat}" aria-hidden="true">
    <div class="unpack-art">${workArt(project.slug)}</div>
    <div class="unpack-side">${fig}${when}
      <div class="unpack-bag"><span class="unpack-k mono">In the bag · ${project.technologies.length} tools</span><ul class="unpack-stickers">${project.technologies.map((t) => `<li>${e(t)}</li>`).join("")}</ul></div>
    </div>${stamp ? `<span class="unpack-stamp mono">${e(stamp)}</span>` : ""}
  </figure>`;
}

export function renderProjectDetail(project: Project, content: Content, base: string) {
  const blocks = [
    ["The context", project.problem],
    ["The approach", project.approach],
  ];
  const links = content.project_links.filter((l) => l.project_id === project.id);
  const image = safeUrl(project.image_url, base);
  const metric = headlineMetric(project.summary);
  const visual = image
    ? `<figure class="detail-art"><img src="${e(image)}" alt="${e(project.image_alt || project.title)}" loading="lazy" width="720" height="450"></figure>`
    : unpacked(project, metric);
  return `<p class="eyebrow mono">${e(project.category)} / ${e(project.organization || "Independent project")}</p><h2 id="detail-title">${e(project.title)}</h2>${visual}<p class="detail-intro">${e(project.description)}</p><dl class="project-facts">${project.role ? `<div><dt class="mono">My role</dt><dd>${e(project.role)}</dd></div>` : ""}${project.start_date ? `<div><dt class="mono">Timeline</dt><dd>${date(project.start_date)} to ${date(project.end_date)}</dd></div>` : ""}<div><dt class="mono">Stack</dt><dd>${e(project.technologies.join(" · "))}</dd></div></dl>${blocks
    .filter(([, body]) => body)
    .map(([title, body]) => `<section><h3>${title}</h3><p>${e(body)}</p></section>`)
    .join("")}${project.responsibilities.length ? `<section><h3>My contribution</h3><ul>${project.responsibilities.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>` : ""}${project.outcomes.length ? `<section><h3>Documented outcomes</h3><ul>${project.outcomes.map((x) => `<li>${e(x)}</li>`).join("")}</ul></section>` : ""}${links.length ? `<div class="detail-links">${links.map((l) => link(l.url, `${e(l.label)} ${arrow}`, base, "button button-ghost", `data-event="project_link" data-project-id="${project.id}" data-link-id="${l.id}" data-platform="${e(l.kind)}"`)).join("")}</div>` : ""}`;
}

function impactStories(projects: Project[]) {
  return [
    ["automall-ai-search", "Search-attributed revenue"],
    ["automall-conversational-ai", "Conversation-attributed revenue"],
    ["real-time-lead-scoring", "Pilot opportunity share"],
  ].flatMap(([slug, label]) => {
    const project = projects.find((p) => p.slug === slug && p.outcomes.length);
    return project ? [{ project, label }] : [];
  });
}

/** "AED 2.3M" → prefix "AED ", number 2.3, decimals 1, suffix "M": what a counter needs. */
function countable(metric: string) {
  const m = metric.match(/^(\D*?)([\d.,]+)(\D*)$/);
  if (!m) return null;
  const value = Number(m[2].replace(/,/g, ""));
  if (!Number.isFinite(value)) return null;
  const decimals = (m[2].split(".")[1] ?? "").length;
  return { prefix: m[1], value, decimals, suffix: m[3], grouped: m[2].includes(",") };
}
function counter(metric: string) {
  const c = countable(metric);
  if (!c) return e(metric);
  return `<span data-count="${c.value}" data-decimals="${c.decimals}" data-prefix="${e(c.prefix)}" data-suffix="${e(c.suffix)}"${c.grouped ? " data-grouped" : ""}>${e(metric)}</span>`;
}

/** Results as an arrivals board: what landed, from which project, as reported. */
export function renderImpact(projects: Project[]) {
  const stories = impactStories(projects);
  if (!stories.length) return "";
  return `<section class="impact chapter" id="impact" aria-labelledby="impact-heading" data-chapter="impact">
  <div class="impact-reveal" data-iris><div class="container">
    ${head("04", "What it changed", "Arrivals.", "impact-heading", `<p class="section-intro" data-reveal>Work only matters once someone uses it. Three of the projects you just passed, and what they reported when they landed.</p>`)}
    <div class="board glass" data-board>
      <div class="board-top mono" aria-hidden="true"><span><i class="board-dot"></i>Arrivals · Results</span><span>Dubai <b data-clock>--:--</b></span></div>
      ${stories
        .map(({ project, label }, i) => {
          const metric = headlineMetric(project.summary);
          return `<article class="arrival"><span class="arrival-flight mono" aria-hidden="true">AS ${pad(i + 1)}${pad(i * 3 + 4)}</span><div class="arrival-metric"><strong class="metric">${counter(metric)}</strong><p class="mono">${e(label)}</p></div><div class="arrival-what"><h3><a href="#work/${e(project.slug)}" data-project="${e(project.slug)}" data-cursor="Read">${e(project.title)}</a></h3><p class="impact-result">${e(project.summary)}</p></div><span class="arrival-status mono"><i aria-hidden="true"></i>Landed</span></article>`;
        })
        .join("")}
    </div>
    <p class="impact-scope mono" data-reveal>Sales figures show attributed revenue, not causal uplift. Lead scoring reports early pilot opportunities, not sales. Open the project notes for measurement periods, methods and limitations.</p>
  </div></div></section>`;
}

const TAGLINES: Record<CityId, string> = {
  bengaluru: "Where it started: shipping code inside enterprise systems.",
  delhi: "Where the developer became a data scientist.",
  dubai: "Where the models met the market.",
};

/** The career as a flight: a boarding pass per city, flown over a 3D map as you scroll. */
export function renderJourney(experiences: Content["experiences"], passenger = "") {
  const stops = journeyStops(experiences);
  if (!stops.length) return '<p class="empty-state">Experience details will be added soon.</p>';
  const circle = fullCircle(stops);
  const role = (r: Content["experiences"][number]) =>
    r.highlights.length
      ? `<li class="role"><details><summary><span class="role-name">${e(r.position)}</span><span class="mono role-dates">${date(r.start_date)} — ${r.end_date ? date(r.end_date) : "Now"}</span><span class="role-toggle" aria-hidden="true"></span></summary><div class="role-log"><p class="mono">Flight log · ${e(r.company)} · ${e(r.location)}</p><ul>${r.highlights.map((h) => `<li>${e(h)}</li>`).join("")}</ul></div></details></li>`
      : `<li class="role"><div class="role-static"><span class="role-name">${e(r.position)}</span><span class="mono role-dates">${date(r.start_date)} — ${r.end_date ? date(r.end_date) : "Now"}</span></div></li>`;
  const pass = (i: number, city: string, from: [string, string], to: [string, string], start: string, end: string | null, title: string, line: string, body: string, gate: string, extra = "") => {
    const flight = `AS ${year(start)}`;
    const seat = `${pad(i + 1)}${"ACDF"[i % 4]}`;
    return `<li class="stop${extra}" data-stop="${i}" data-city="${city}"><article class="pass glass">
      <header class="pass-band mono"><span>${planeGlyph} AS AIR · Boarding pass</span><span>Career class</span></header>
      <div class="pass-route"><div><span class="mono">From</span><strong>${from[0]}</strong><span>${from[1]}</span></div><div class="pass-path" aria-hidden="true"><i></i>${planeGlyph}<span class="mono">${stay(start, end)}</span></div><div class="pass-to"><span class="mono">To</span><strong>${to[0]}</strong><span>${to[1]}</span></div></div>
      <dl class="pass-meta"><div><dt class="mono">Passenger</dt><dd>${e(passenger)}</dd></div><div><dt class="mono">Flight</dt><dd>${flight}</dd></div><div><dt class="mono">Gate</dt><dd>${gate}</dd></div><div><dt class="mono">Boarded</dt><dd>${date(start)}</dd></div><div><dt class="mono">${end ? "Until" : "Status"}</dt><dd>${end ? date(end) : "Now"}</dd></div><div><dt class="mono">Seat</dt><dd>${seat}</dd></div></dl>
      <div class="pass-title"><h3>${title}</h3><p>${line}</p></div>
      ${body}
      <footer class="pass-stub mono" aria-hidden="true"><span>${flight}</span><span class="barcode"></span><span>${from[0]} → ${to[0]}</span></footer>
    </article></li>`;
  };
  const passes = stops.map((s, i) => {
    const chapters = s.chapters.filter((c) => !(circle && c === circle && i === stops.length - 1));
    const next = stops[i + 1];
    const to: [string, string] = next ? [CITIES[next.city].short, CITIES[next.city].name] : circle ? [e(circle.company.split(" ")[0]), date(circle.start)] : ["—", "Next"];
    const end = next ? next.start : circle ? circle.start : s.end;
    const body = chapters.map((c) => `<div class="pass-chapter"><h4>${e(c.company)}</h4><ol class="roles">${c.roles.map(role).join("")}</ol></div>`).join("");
    return pass(i, s.city, [CITIES[s.city].short, CITIES[s.city].name], to, s.start, end, e(CITIES[s.city].name), TAGLINES[s.city], body, e(chapters[0]?.company.split(" ")[0] ?? "—"));
  });
  if (circle) {
    const root = e(circle.company.split(" ")[0]);
    const last = stops.at(-1)!;
    passes.push(
      pass(
        stops.length,
        last.city,
        [root, `${CITIES[stops[0].city].name} · ${year(stops[0].start)}`],
        [root, `${CITIES[last.city].name} · ${year(circle.start)}`],
        circle.start,
        null,
        `Back to ${e(circle.company)}.`,
        `The company where I wrote my first production code, ${year(stops[0].start)} in ${CITIES[stops[0].city].name}, is where I now take AI to customers in the field.`,
        `<div class="pass-chapter"><h4>${e(circle.company)} · ${e(CITIES[last.city].name)}</h4><ol class="roles">${circle.roles.map(role).join("")}</ol></div>`,
        root,
        " is-circle",
      ),
    );
  }
  const first = Number(year(stops[0].start));
  const finalYear = Number(year(circle?.start ?? stops.at(-1)!.start));
  const route = [...stops.map((s) => CITIES[s.city].short), ...(circle ? ["SAP"] : [])];
  const years = [...stops.map((s) => year(s.start)), ...(circle ? [year(circle.start)] : [])];
  return `<div class="journey-stage" aria-hidden="true"><div class="journey-hud"><p class="mono">Year</p><strong class="journey-year" data-journey-year data-first="${first}" data-final="${finalYear}">${first}</strong><ol class="journey-route mono">${route.map((code, i) => `<li data-route="${i}"><span>${code}</span><i>${years[i]}</i></li>`).join("")}</ol><p class="journey-hint mono" data-interactive hidden>Scroll to fly the route</p></div></div><ol class="stops" data-steps="${passes.length}">${passes.join("")}</ol>`;
}

/** Expertise as a constellation: topics as hubs, skills around them, and edges between skills that shipped together. */
export function renderModel(content: Content) {
  const topics = modelTopics(content);
  if (!topics.length) return '<div class="container"><p class="empty-state">Expertise details are being updated.</p></div>';
  const nodes: { id: number; label: string; topic: number; hub: boolean; projects: string[] }[] = [];
  topics.forEach((t, i) => {
    nodes.push({ id: nodes.length, label: t.name, topic: i, hub: true, projects: t.projects.map((p) => p.slug) });
    t.skills.forEach((skill) => nodes.push({ id: nodes.length, label: skill.name, topic: i, hub: false, projects: skill.projects }));
  });
  const links = new Map<string, [number, number]>();
  const skills = nodes.filter((n) => !n.hub);
  for (const project of content.projects) {
    const used = skills.filter((n) => n.projects.includes(project.slug)).map((n) => n.id);
    for (let i = 0; i < used.length; i++) for (let j = i + 1; j < used.length; j++) links.set(`${used[i]}-${used[j]}`, [used[i], used[j]]);
  }
  const projects = Object.fromEntries(storyProjects(content).map((p) => [p.slug, { name: shortName(p.slug), place: projectPlace(p, content).label }]));
  const graph = { topics: topics.map((t) => t.name), nodes, links: [...links.values()], projects };
  const shipped = skills.filter((n) => n.projects.length).length;
  return `<div class="container model-grid">
    <div class="model-copy">${head("02", "What the journey trained", "The model\nbehind the <em>work.</em>", "skills-heading")}
      <p class="section-intro" data-reveal>${topics.length} topics, ${skills.length} skills, and an edge wherever two skills shipped in the same project. Pick a topic, or hover a star, to see the work behind it.</p>
      <div class="topics" role="group" aria-label="Topics" data-reveal>${topics.map((t, i) => `<button type="button" class="topic" data-topic="${i}" aria-pressed="false"><span class="mono">${pad(i + 1)}</span>${e(t.name)}<b class="mono">${t.skills.length}</b></button>`).join("")}</div>
      <div class="model-detail glass" data-model-detail aria-live="polite"><p class="mono">${shipped} of ${skills.length} skills appear in published work. Bright stars shipped; faint ones are in the toolkit.</p></div>
    </div>
    <div class="model-stage" data-model data-graph="${e(JSON.stringify(graph))}"><p class="model-hint mono" aria-hidden="true" data-interactive hidden>Hover a star · click to focus · drag to tilt</p><p class="model-tip mono" data-model-tip aria-hidden="true"></p></div>
  </div>
  <div class="sr-only">${topics.map((t) => `<h3>${e(t.name)}</h3><ul>${t.skills.map((s) => `<li>${e(s.name)}${s.projects.length ? `: used in ${s.projects.map((slug) => e(shortName(slug))).join(", ")}` : ""}</li>`).join("")}</ul>`).join("")}</div>`;
}

function workCard(project: Project, index: number, total: number, place: string) {
  const metric = headlineMetric(project.summary);
  const kind = visualKind(project);
  return `<article class="work-card" id="project-${e(project.slug)}" data-index="${index}" data-kind="${e(kind)}">
    <a class="work-media kind-${e(kind)}" href="#work/${e(project.slug)}" data-project="${e(project.slug)}" data-work-media="${index}" data-cursor="View" tabindex="-1" aria-hidden="true">${workArt(project.slug)}<span class="work-count mono">${pad(index + 1)}<i>/${pad(total)}</i></span>${metric ? `<strong class="work-metric">${e(metric)}</strong>` : `<strong class="work-metric is-word">${e(shortName(project.slug))}</strong>`}<span class="work-kind mono">${e(kind)}</span></a>
    <div class="work-info"><p class="mono work-place">${e(place)}</p><h3><a href="#work/${e(project.slug)}" data-project="${e(project.slug)}" data-cursor="View">${e(project.title)}</a></h3><p class="work-summary">${e(project.summary)}</p><ul class="tags" aria-label="Technologies">${project.technologies
      .slice(0, 4)
      .map((t) => `<li>${e(t)}</li>`)
      .join("")}</ul><a class="work-open mono" href="#work/${e(project.slug)}" data-project="${e(project.slug)}">Read the notes ${right}<span class="sr-only"> for ${e(project.title)}</span></a></div>
  </article>`;
}

/** The chapter list that the rail, the nav and the WebGL stage share. */
export const CHAPTERS = [
  ["home", "Hello"],
  ["about", "About"],
  ["experience", "Journey"],
  ["skills", "Model"],
  ["projects", "Work"],
  ["impact", "Impact"],
  ["notes", "Notes"],
  ["contact", "Let’s talk"],
] as const;

function rail(hasImpact: boolean) {
  const chapters = CHAPTERS.filter(([id]) => hasImpact || id !== "impact");
  return `<nav class="rail" aria-label="Chapters" data-rail data-interactive hidden><ol>${chapters.map(([id, label], i) => `<li><a href="#${id}" data-rail-link="${id}"><span class="rail-label mono"><span>${pad(i)}</span>${label}</span><span class="rail-tick" aria-hidden="true"></span></a></li>`).join("")}</ol></nav>`;
}

/** The finale: the paper plane over a real city, as a game you can fly. */
function renderSky() {
  const cities = (["bengaluru", "delhi", "dubai"] as CityId[]).map((id) => `<button type="button" data-city="${id}" aria-pressed="${id === "dubai"}"><span class="mono">${CITIES[id].short}</span>${e(CITIES[id].name)}</button>`).join("");
  const stat = (name: string, label: string, unit: string) => `<div><span class="mono">${label}</span><strong data-hud="${name}">0</strong><span class="mono">${unit}</span></div>`;
  const result = (name: string, label: string) => `<div><dt class="mono">${label}</dt><dd data-over="${name}">0</dd></div>`;
  return `<div class="sky" data-sky data-city="dubai" data-sky-mode="attract" data-cursor="Fly">
    <canvas data-sky-canvas aria-label="A paper plane gliding over a city" role="img"></canvas>
    <div class="sky-poster" aria-hidden="true"></div>
    <div class="sky-shade" aria-hidden="true"></div>
    <p class="sky-loading mono" aria-hidden="true"><span data-sky-loading-label>Loading the city…</span><span class="sky-progress"><i data-sky-progress></i></span></p>
    <div class="sky-bar" data-interactive hidden><div class="sky-when" data-sky-when><button type="button" class="sky-when-toggle" data-sky-when-toggle aria-expanded="false" aria-controls="sky-when-menu"><span class="sky-when-icon" data-sky-when-icon aria-hidden="true"></span><span class="sky-when-text"><span class="mono" data-sky-when-sub>Now</span><span data-sky-when-label>Live sky</span></span></button><div class="sky-when-menu" id="sky-when-menu" role="group" aria-label="The sky over the city" hidden><button type="button" data-sky-time="live" aria-pressed="true">Live<span class="mono" data-sky-live>Now</span></button><button type="button" data-sky-time="morning" aria-pressed="false">Morning<span class="mono">Sunrise</span></button><button type="button" data-sky-time="afternoon" aria-pressed="false">Afternoon<span class="mono">High sun</span></button><button type="button" data-sky-time="evening" aria-pressed="false">Evening<span class="mono">Golden</span></button><button type="button" data-sky-time="dusk" aria-pressed="false">After sunset<span class="mono">Blue hour</span></button><button type="button" data-sky-time="night" aria-pressed="false">Night<span class="mono">Lights</span></button></div></div><div class="sky-cities" role="group" aria-label="Choose a city to fly over">${cities}</div></div>
    <div class="sky-speedlines" aria-hidden="true"></div>
    <div class="sky-clock" aria-hidden="true"><span class="mono">Time</span><strong data-hud="time">75</strong><span class="sky-meter" data-sky-meter><i></i></span><span class="mono sky-meter-label">Boost</span><span class="sky-bonus mono" data-sky-bonus></span></div>
    <div class="sky-hud" aria-hidden="true">${stat("score", "Score", "")}${stat("combo", "Combo", "")}${stat("rings", "Rings", "")}${stat("speed", "Speed", "km/h")}${stat("alt", "Height", "m")}${stat("vario", "Climb", "m/s")}<p class="sky-chip sky-lift mono">Rising air</p><p class="sky-chip sky-stall mono">Too slow — dive</p></div>
    <p class="sky-count" data-sky-count aria-hidden="true" hidden></p>
    <div class="sky-pointer" data-sky-pointer aria-hidden="true" hidden><span class="sky-pointer-arrow"></span><span class="sky-pointer-ring"></span><span class="mono" data-sky-pointer-distance></span></div>
    <div class="sky-controls" data-interactive hidden><p class="mono sky-help"><span class="kbd">↑↓</span> climb / dive <span class="kbd">←→</span> turn <span class="kbd">Space</span> boost <span class="kbd">R</span> restart · or aim with the mouse · Grab orbs: <b class="orb-boost">boost</b> <b class="orb-lift">updraft</b> <b class="orb-time">time</b> · <b class="orb-boost">gold rings</b>: cross at 110+ km/h · <b class="orb-lift">mint rings</b> lift you · Skim landmarks for postcards</p><button type="button" class="button button-ghost sky-boost-button" data-sky-boost>Hold to boost</button><button type="button" class="button button-ghost" data-sky-sound aria-pressed="true">Sound on</button><button type="button" class="button button-ghost" data-sky-assist aria-pressed="true">Assist on</button><button type="button" class="button button-primary" data-sky-exit>Land &amp; talk</button></div>
    <section class="sky-over glass" data-sky-over aria-label="Flight over" hidden><p class="mono" data-over="cause">Landed</p><h3>Flight over</h3><dl>${result("score", "Score")}${result("rings", "Rings")}${result("postcards", "Postcards")}${result("distance", "Distance")}${result("time", "Time aloft")}${result("best", "Best here")}</dl><p class="sky-stamps mono" data-over="stamps"></p><div class="sky-over-actions"><button type="button" class="button button-primary" data-sky-relaunch>Fly again</button><button type="button" class="button button-ghost" data-sky-exit>Land &amp; talk</button></div></section>
    <p class="sky-credit mono">Buildings, roads &amp; water: <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors<span class="sr-only"> (opens in a new tab)</span></a></p>
    <p class="sr-only" data-sky-status role="status" aria-live="polite"></p>
    <div class="sky-invite">
      <p class="eyebrow mono"><span class="eyebrow-n">07</span><span class="eyebrow-rule" aria-hidden="true"></span>Bonus chapter · Fly the journey</p>
      <h3 class="display sky-title">${lines("Bengaluru, Delhi, Dubai.\n<em>From the cockpit.</em>")}</h3>
      <p class="sky-lede">A paper plane over the real streets of all three cities. Beat the clock through rings, ride thermals and skim landmarks for postcards.</p>
      <div class="sky-invite-actions" data-interactive hidden><button type="button" class="button button-primary" data-sky-play data-magnetic>Take the controls ${right}</button></div>
    </div>
  </div>`;
}

function score(value: number | string, label: string) {
  return `<div class="stat"><strong class="stat-value"><span data-count="${value}">${value}</span></strong><p class="mono">${label}</p></div>`;
}

export function renderSite(content: Content, base = "/") {
  const p = content.profile[0];
  if (!p) return '<main id="main"><section class="container empty-page"><p class="eyebrow mono">PORTFOLIO</p><h1>More to come.</h1><p>This portfolio is being updated. Please check back soon.</p></section></main>';
  const social = content.social_links
    .map((s) => link(s.url, `${e(s.network)} ${arrow}`, base, "social", `data-event="social_click" data-platform="${e(s.network.toLowerCase())}" data-magnetic`))
    .join("");
  const showcase = storyProjects(content);
  const places = showcase.map((x) => projectPlace(x, content));
  const chapters = careerChapters(content.experiences);
  const stops = journeyStops(content.experiences);
  const firstYear = content.experiences.map((x) => Number(x.start_date.slice(0, 4))).sort()[0];
  const years = firstYear ? new Date().getUTCFullYear() - firstYear : 0;
  const stories = impactStories(content.projects);
  const tickerItems = [
    ...stops.map((s) => `${CITIES[s.city].name} · ${year(s.start)}`),
    ...stories.map(({ project, label }) => `${headlineMetric(project.summary)} ${label.toLowerCase()}`),
    ...p.current_focus.split("·").map((x) => x.trim()),
  ].filter(Boolean);
  const ticker = tickerItems.map((t) => `<span>${e(t)}</span><i aria-hidden="true">✦</i>`).join("");
  const hello = p.name.split(" ")[0];
  const impact = renderImpact(content.projects);
  const medium = content.social_links.find((s) => s.network === "Medium")?.url ?? null;
  const kaggle = content.social_links.find((s) => s.network === "Kaggle")?.url ?? null;
  const firstCity = stops[0] ? CITIES[stops[0].city].name : "";
  const lastCity = stops.at(-1) ? CITIES[stops.at(-1)!.city].name : "";
  const route = [...new Set(stops.map((st) => CITIES[st.city].name))];
  // The headline's first line ends on the word the hero is about; set it in italics.
  const headline = e(p.headline)
    .split("\n")
    .map((line, i) => (i === 0 ? line.replace(/(\S+)$/, "<em>$1</em>") : line));
  const address = safeUrl(`mailto:${p.email}`);
  const starters = address
    ? [["I have an AI idea", "Tell me what you’re building"], ["Let’s collaborate", "Work together on something"], ["Just saying hello", "No agenda needed"]]
        .map(([subject, say]) => `<a class="starter glass" href="${e(address)}?subject=${encodeURIComponent(subject)}" data-event="contact_action" data-cursor="Write"><span class="starter-subject">${e(subject)}</span><span class="mono">${e(say)}</span>${arrow}</a>`)
        .join("")
    : "";
  const count = showcase.length;
  const countWord = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen", "Twenty"][count] ?? String(count);

  return `${rail(Boolean(impact))}<main id="main" class="story">
  <section class="hero chapter" id="home" aria-labelledby="hero-heading" data-chapter="home">
    <div class="hero-pin">
    <img class="hero-orbit-fallback" src="${base}assets/orbit-poster.webp" srcset="${base}assets/orbit-poster-sm.webp 550w, ${base}assets/orbit-poster.webp 1000w" sizes="(max-width: 760px) 600px, 1100px" width="1000" height="1000" fetchpriority="high" alt="" aria-hidden="true">
    <div class="hero-inner container">
      <p class="hero-kicker mono" data-intro><span class="live-dot" aria-hidden="true"></span>Hi, I’m ${e(hello)} <span class="hero-kicker-rule" aria-hidden="true"></span> ${e(p.title)}</p>
      <h1 class="hero-title display" id="hero-heading" data-hero-lines>${headline.map((l) => `<span class="line"><span class="line-inner">${l}</span></span>`).join("<br> ")}</h1>
      <div class="hero-foot">
        <p class="hero-description" data-intro>${e(p.introduction)}</p>
        <div class="hero-actions" data-intro><a class="button button-primary" href="#projects" data-magnetic>Explore my work ${down}</a>${link(p.resume_url, `Download CV ${arrow}`, base, "button button-ghost", 'data-event="cv_download" download data-magnetic')}</div>
      </div>
    </div>
    <aside class="now-card glass" aria-label="Now" data-intro><p class="mono"><span class="live-dot" aria-hidden="true"></span>Now · ${e(p.location)} <b data-clock>--:--</b></p><p class="now-focus">${e(p.current_focus)}</p><a class="mono now-link" href="#contact">Open to conversations ${right}</a></aside>
    <div class="hero-bottom container" data-intro><a class="scroll-cue mono" data-orbit-cue href="#about"><span class="scroll-cue-line" aria-hidden="true"></span>Scroll to reveal</a><p class="mono hero-coords" aria-hidden="true">25.20° N · 55.27° E</p><button class="motion-toggle mono" data-motion-toggle type="button" aria-pressed="false" data-interactive hidden>Pause motion</button></div>
    <div class="hero-stage container" aria-hidden="true">
      <p class="hero-readouts mono" data-hero-readouts><span>Ring <b data-ro="ring">04°</b></span><span>Sunlit <b data-ro="lit">38%</b></span><span>Climb <b data-ro="climb">000</b></span></p>
      <p class="hero-caption mono" data-hero-caption>${route.map((c) => e(c)).join(" <i>→</i> ")}</p>
      <p class="hero-mark display" data-hero-mark>${e(hello)} <em>${e(p.name.split(" ").slice(1).join(" ") || hello)}</em></p>
    </div>
    <div class="hero-apron" data-hero-apron aria-hidden="true"></div>
    </div>
    <div id="orbit" class="orbit-scroll-target" aria-hidden="true"></div>
  </section>
  <div class="ticker" aria-hidden="true"><div class="ticker-track">${ticker}</div></div>
  <section class="about chapter" id="about" aria-labelledby="about-heading" data-chapter="about">
    <div class="container about-grid">
      <article class="about-card glass">
        <p class="eyebrow mono" data-reveal><span class="eyebrow-n">00</span><span class="eyebrow-rule" aria-hidden="true"></span>Journal · ${new Date().getUTCFullYear()}</p>
        <h2 class="display about-heading" id="about-heading" data-lines>${lines("Engineering\nmeets <em>curiosity.</em>")}</h2>
        <p class="about-copy" data-words>${e(p.about)}</p>
        <p class="mono about-focus" data-reveal>${e(p.current_focus)}</p>
      </article>
      <div class="stats" data-reveal>${score(years, "Years shipping")}${score(stops.length, "Cities")}${score(chapters.length, "Career epochs")}${score(content.projects.length, "Projects")}</div>
    </div>
  </section>
  <section class="journey chapter" id="experience" aria-labelledby="experience-heading" data-chapter="experience">
    <div class="container journey-head">${head("01", "The journey", "Three cities.\nOne <em>flight path.</em>", "experience-heading", `<p class="section-intro" data-reveal>${firstCity && lastCity ? `${e(firstCity)} to ${e(lastCity)}` : "A career"}, ${years} years, one direction: from writing enterprise code to putting AI in front of the people who use it.</p>`)}</div>
    <div class="container journey-body" data-journey>${renderJourney(content.experiences, p.name)}</div>
  </section>
  <section class="model chapter" id="skills" aria-labelledby="skills-heading" data-chapter="skills">
    ${renderModel(content)}
  </section>
  <section class="work chapter" id="projects" aria-labelledby="work-heading" data-chapter="projects">
    <div class="work-pin" data-work>
      <div class="container work-top">${head("03", "What I built along the way", "Selected <em>work.</em>", "work-heading")}<p class="section-intro" data-reveal>In the order it happened, from side projects in ${e(CITIES.delhi.name)} to agents in ${e(lastCity || CITIES.dubai.name)}. Scroll through the collection, or swipe the cards on a phone. Open any project to read the case study.</p></div>
      <div class="work-track" data-work-track><div class="work-rail" data-work-rail>${
        showcase.map((x, i) => workCard(x, i, count, places[i].label)).join("") || '<p class="empty-state">Selected work is being updated. Please check back soon.</p>'
      }<div class="work-end"><p class="display">${lines(`${countWord}\n<em>landings.</em>`)}</p><a class="button button-ghost" href="${impact ? "#impact" : "#notes"}" data-magnetic>${impact ? "See what changed" : "Read the notes"} ${down}</a></div></div></div>
      <div class="container work-status" data-interactive hidden><p class="mono" data-work-position aria-live="polite">01 / ${pad(count)}</p><span class="work-progress" aria-hidden="true"><i data-work-progress></i></span><p class="mono work-hint">Scroll to travel</p></div>
    </div>
    <noscript><div class="container work-plain"><p class="notice">Expanded case studies need JavaScript. These project links work without it.</p><p>${content.project_links.map((l) => link(l.url, `${e(l.label)} ${arrow}`, base, "text-link")).join(" · ")}</p></div></noscript>
  </section>
  ${impact}
  <section class="notes chapter" id="notes" aria-labelledby="writing-heading" data-chapter="notes">
    <div class="container">
      ${head("05", "Between flights", "Postcards,\npassport, <em>notebook.</em>", "writing-heading", `<p class="section-intro" data-reveal>What I write down, where I learned, and what I tinker with when the laptop should be closed.</p>`)}
      <div class="postcards" id="writing">${content.publications.map((a, i) => `<article class="postcard glass" data-reveal data-tilt><span class="stamp" aria-hidden="true"><b>${e(CITIES[i % 2 ? "delhi" : "dubai"].short)}</b><i>AS Air</i></span><span class="postmark" aria-hidden="true">${e(CITIES[i % 2 ? "delhi" : "dubai"].short)}<br>${a.published_on ? new Date(a.published_on).getUTCFullYear() : "new"}</span><p class="mono postcard-meta"><span>Note ${pad(i + 1)} · ${e(a.platform)}</span></p><h3>${link(a.url, `${e(a.title)} ${arrow}`, base, "", 'data-event="social_click" data-platform="medium" data-cursor="Read"')}</h3><p>${e(a.summary)}</p></article>`).join("") || '<p class="empty-state">New writing will appear here.</p>'}
        <aside class="postcard tag-card" data-reveal data-tilt><span class="tag-hole" aria-hidden="true"></span><p class="mono">Checked bag · KGL</p><h3>Curiosity has a notebook.</h3><p>Data-science notebooks and experiments, packed and shared on Kaggle.</p><div class="tag-actions">${link(kaggle, `Explore Kaggle ${arrow}`, base, "button button-ghost", 'data-event="social_click" data-platform="kaggle"')}${link(medium, `All writing ${arrow}`, base, "button button-ghost", 'data-event="social_click" data-platform="medium"')}</div></aside>
      </div>
      ${renderPassport(content, base)}
    </div>
  </section>
  <section class="contact chapter" id="contact" aria-labelledby="contact-heading" data-chapter="contact">
    <div class="container contact-inner">
      <p class="eyebrow mono" data-reveal><span class="eyebrow-n">06</span><span class="eyebrow-rule" aria-hidden="true"></span>Last stop · ${e(p.location)}</p>
      <h2 class="display contact-heading" id="contact-heading" data-lines>${lines("Great things\nstart with <em>hello.</em>")}</h2>
      <p class="contact-lede" data-reveal>That paper plane has flown the whole journey with you. Send one back: pick a conversation starter, or write to me directly.</p>
      <div class="starters" data-reveal>${starters}</div>
      <div class="contact-bottom" data-reveal>${link(`mailto:${p.email}`, e(p.email), base, "contact-email", 'data-event="contact_action" data-cursor="Write"')}<div class="socials">${social}</div></div>
    </div>
    ${renderSky()}
  </section>
  </main><footer class="site-footer"><div class="container footer-inner"><p class="footer-name display">${e(p.name)}</p><p class="mono">© ${new Date().getUTCFullYear()} · ${e(p.title)} · ${e(p.location)}</p><div class="footer-links mono"><a href="${base}privacy.html">Privacy &amp; analytics</a><a href="#home">Back to top ↑</a></div></div></footer>`;
}

export function metadata(p: Profile, site: string, base: string) {
  const title = `${p.name} · ${p.title}`;
  return `<title>${e(title)}</title><meta name="description" content="${e(p.introduction)}"><link rel="canonical" href="${e(site)}"><meta property="og:type" content="website"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(p.introduction)}"><meta property="og:url" content="${e(site)}"><meta property="og:image" content="${e(new URL(base + "assets/social-preview.png", site).href)}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta name="twitter:card" content="summary_large_image">`;
}
