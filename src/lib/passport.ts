import { escapeHtml as e, safeUrl } from "./content";
import type { Content } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");
const emblem = '<svg viewBox="0 0 100 100" fill="none" aria-hidden="true"><circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="33" stroke-dasharray="1.5 2"/><ellipse cx="50" cy="50" rx="15" ry="27"/><path d="M23 50h54m-49-14h44M28 64h44M50 23v54M26 62l56-30-18 28-12-6-6 14-5-11z"/></svg>';

export function renderPassport(content: Content, base: string) {
  const profile = content.profile[0];
  if (!profile) return "";
  const credentials = [
    ...content.education.map((x) => ({ type: "Academic record", year: `${x.start_year} – ${x.end_year ?? "Present"}`, title: x.degree, place: x.institution, url: x.url, cta: "Visit institution" })),
    ...content.certifications.map((x) => ({ type: "Credential", year: x.issued_on?.slice(0, 4) ?? "Undated", title: x.title, place: x.issuer, url: x.url, cta: "View credential" })),
  ];
  const pages = credentials.map((x, i) => {
    const href = safeUrl(x.url, base);
    return `<article class="ep-page" data-passport-page aria-label="${e(x.type)} ${pad(i + 1)}"><p class="ep-meta mono"><span>${e(x.type)}</span><span>NO. ${pad(i + 1)}</span></p>
      <div class="ep-stamp" aria-hidden="true">${emblem}<span>FILED<br>RECORD</span></div>
      <div class="ep-entry"><p class="ep-year mono">${e(x.year)}</p><h4>${e(x.title)}</h4><p>${e(x.place)}</p>${href ? `<a class="ep-link" href="${e(href)}"${href.startsWith("https:") ? ' target="_blank" rel="noopener noreferrer"' : ""}>${x.cta} <span aria-hidden="true">↗&#xfe0e;</span></a>` : ""}</div>
      <span class="ep-folio mono" aria-hidden="true">FOLIO ${pad(i + 1)} / ${pad(credentials.length)}</span>
    </article>`;
  }).join("");
  const graduation = content.education[0]?.end_year;
  const graduated = graduation ? `<div><dt class="mono">Graduated</dt><dd>${e(String(graduation))}</dd></div>` : "";
  const image = `<img src="${e(base)}assets/portrait.webp" srcset="${e(base)}assets/portrait-small.webp 320w, ${e(base)}assets/portrait.webp 655w" sizes="(max-width: 620px) 76px, 110px" alt="Portrait of ${e(profile.name)}" width="655" height="840" loading="lazy" decoding="async">`;
  return `<section class="ep-passport education" id="education" data-passport aria-labelledby="education-heading">
    <div class="ep-stage" data-passport-stage>
      <header class="ep-heading"><img class="ep-portrait-mini" src="${e(base)}assets/portrait-small.webp" alt="" width="320" height="410" loading="lazy" decoding="async"><p class="mono">Travel document <span aria-hidden="true">/</span> 05.2</p><h3 class="display" id="education-heading">Always a <em>student.</em></h3><p>My education and credentials, bound in one booklet.</p></header>
      <div class="ep-scene">
        <div class="ep-book">
          <div class="ep-underlay" aria-hidden="true"></div>
          <div class="ep-id"><p class="ep-meta mono"><span>Passport</span><span>PERSONAL FILE</span></p><div class="ep-bio">${image}<dl><div><dt class="mono">Name</dt><dd>${e(profile.name)}</dd></div>${graduated}<div><dt class="mono">Based in</dt><dd>${e(profile.location)}</dd></div></dl></div><p class="ep-mrz mono" aria-hidden="true">P&lt;${e(profile.name.toUpperCase().replace(/\s+/g, "<"))}&lt;&lt;&lt;&lt;&lt;</p></div>
          <div class="ep-pages">${pages || '<p class="ep-page ep-empty">Academic records are being updated.</p>'}</div>
          <div class="ep-leaf" aria-hidden="true"><div></div><div></div></div>
          <div class="ep-cover" aria-hidden="true"><div class="ep-front"><span class="mono">Personal travel document</span><strong>Passport</strong>${emblem}<i class="mono">A.S. · Field notes</i><small class="mono">Scroll to open ↓</small></div><div class="ep-inner"><span class="mono">${e(profile.name)} · Portfolio</span>${emblem}<i class="mono">Foundations &amp; credentials</i></div></div>
        </div>
      </div>
      ${credentials.length ? '<nav class="ep-controls" data-passport-controls hidden aria-label="Passport pages"><button type="button" data-passport-prev aria-label="Previous passport page">←</button><output data-passport-status aria-live="off" class="mono">Cover</output><span class="sr-only" role="status" aria-atomic="true" data-passport-announcement></span><button type="button" data-passport-next aria-label="Next passport page">→</button></nav>' : ""}
    </div>
  </section>`;
}
