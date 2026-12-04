import type { Content } from "../lib/types";
// HTML layers for the film: city labels, the three chapter cards and the cockpit.
// Everything a visitor reads lives here as real text, not in the canvas.
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const yr = (d: string | null) => (d ? d.slice(0, 4) : "now");

export function renderFilmHtml(root: HTMLElement, content: Content, cities: { id: string; name: string; code: string }[], base: string) {
  const labels = root.querySelector(".film-labels")!;
  labels.innerHTML = cities.map((c) => `<span class="city-label" data-label="${c.id}"><i></i><b>${c.code}</b> ${esc(c.name)}</span>`).join("");
  const exps = [...content.experiences].sort((a, b) => a.start_date.localeCompare(b.start_date));
  const cityOf = (loc: string) => (/bengaluru|bangalore/i.test(loc) ? "bengaluru" : /gurugram|delhi|noida/i.test(loc) ? "delhi" : "dubai");
  const blurbs: Record<string, string> = {
    bengaluru: "Where it started: shipping code inside enterprise systems.",
    delhi: "Where the developer became a data scientist.",
    dubai: "Where the models met the market.",
  };
  const cards = cities.map((c, i) => {
    const roles = exps.filter((e) => cityOf(e.location) === c.id);
    // merge consecutive rows at the same employer into one line
    const lines: { company: string; roles: string[]; start: string; end: string | null }[] = [];
    for (const r of roles) {
      const last = lines.at(-1);
      if (last && last.company === r.company) { if (!last.roles.includes(r.position)) last.roles.push(r.position); last.end = r.end_date; }
      else lines.push({ company: r.company, roles: [r.position], start: r.start_date, end: r.end_date });
    }
    const span = `${yr(roles[0].start_date)} to ${yr(roles[roles.length - 1].end_date)}`;
    return `<li class="card" data-card="${c.id}">
      <p class="card-leg">${i === 0 ? "Origin" : `Arrived from ${cities[i - 1].code}`} · ${span}</p>
      <h2><span>${c.code}</span> ${esc(c.name)}</h2>
      <p class="card-blurb">${esc(blurbs[c.id])}</p>
      <ul>${lines.map((l) => `<li><b>${esc(l.company)}</b><span>${esc(l.roles.join(" → "))}</span><time>${yr(l.start)} to ${yr(l.end)}</time></li>`).join("")}</ul>
    </li>`;
  });
  root.querySelector(".film-cards")!.innerHTML = cards.join("");
  const p = content.profile[0];
  root.querySelector(".cockpit")!.innerHTML = `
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
        <img src="${base}assets/portrait.webp" srcset="${base}assets/portrait-small.webp 400w, ${base}assets/portrait.webp 655w" sizes="(max-width: 700px) 30vw, 180px" width="655" height="840" alt="Portrait of ${esc(p.name)}">
        <figcaption><span>${esc(p.name)}</span><span>${esc(p.location)}</span></figcaption>
      </figure>
      <div class="cockpit-copy">
        <p class="eyebrow">02 · At the controls</p>
        <h2>${esc(p.title)}</h2>
        <p>${esc(p.about)}</p>
        <dl><dt>Current focus</dt><dd>${esc(p.current_focus)}</dd></dl>
        <p class="fine">Not a pilot. The cockpit is a metaphor for the seat I like best: close to the controls of the work.</p>
      </div>
    </div>`;
}
