import { safeUrl } from "../lib/content";
import { track } from "../lib/analytics";
import { certYear } from "../lib/format";
import { careerYears, findSocial, journeyStops } from "../lib/story";
import type { Content } from "../lib/types";

export function Notes({ content }: { content: Content }) {
  const profile = content.profile[0];
  if (!profile) return null;
  const medium = findSocial(content, "Medium");
  const kaggle = findSocial(content, "Kaggle");
  const years = careerYears(content.experiences);
  const stops = journeyStops(content.experiences);
  const portrait = safeUrl(profile.image_url) ?? "/assets/portrait.webp";

  return (
    <section className="section tone-ink" id="notes" data-tone="ink" aria-labelledby="notes-heading">
      <div className="container">
        <div className="section-head reveal">
          <p className="eyebrow">05 — Field notes</p>
          <h2 id="notes-heading">
            <span>Between the</span>
            <span className="is-italic">shipped work.</span>
          </h2>
          {medium ? (
            <a
              className="btn"
              href={medium.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("social_click", { platform: "medium" })}
            >
              All writing <span className="sr-only">(opens in a new tab)</span>
            </a>
          ) : null}
        </div>
        <div className="postcards" id="writing">
          {content.publications.length ? (
            content.publications.map((post, index) => (
              <article key={post.id}>
                <p className="mono">
                  {String(index + 1).padStart(2, "0")} · {post.platform}
                  {post.published_on ? ` · ${post.published_on.slice(0, 4)}` : ""}
                </p>
                <h3>
                  <a
                    href={post.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => track("social_click", { platform: post.platform.toLowerCase() })}
                  >
                    {post.title}
                    <span className="sr-only"> (opens in a new tab)</span>
                  </a>
                </h3>
                <p>{post.summary}</p>
              </article>
            ))
          ) : (
            <p>New writing will appear here.</p>
          )}
        </div>
        {kaggle ? (
          <aside className="kaggle">
            <p className="mono">Kaggle</p>
            <h3>Curiosity has a notebook.</h3>
            <p>Data-science notebooks and experiments, packed and shared.</p>
            <a
              href={kaggle.url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => track("social_click", { platform: "kaggle" })}
            >
              Explore Kaggle <span className="sr-only">(opens in a new tab)</span>
            </a>
          </aside>
        ) : null}
        <div className="notes-grid">
          <article id="education" aria-labelledby="education-heading">
            <h3 id="education-heading">Always a student.</h3>
            {content.education.map((item) => (
              <div className="visa" key={item.id}>
                <p className="mono">
                  {item.start_year} — {item.end_year ?? "Present"}
                </p>
                <h4>{item.degree}</h4>
                <p>{item.institution}</p>
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    Institution <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
            ))}
            {content.certifications.map((item) => (
              <div className="visa" key={item.id}>
                <p className="mono">{certYear(item.issued_on)}</p>
                <h4>{item.title}</h4>
                <p>{item.issuer}</p>
                {item.url ? (
                  <a href={item.url} target="_blank" rel="noopener noreferrer">
                    View credential <span className="sr-only">(opens in a new tab)</span>
                  </a>
                ) : null}
              </div>
            ))}
          </article>
          <article className="about" id="about" aria-labelledby="about-heading">
            <div className="portrait">
              <img src={portrait} alt={`Portrait of ${profile.name}`} width="640" height="800" loading="lazy" decoding="async" />
            </div>
            <div>
              <p className="mono">Journal · {new Date().getUTCFullYear()}</p>
              <h3 id="about-heading">About</h3>
              <p>{profile.about}</p>
              <p className="focus-line">{profile.current_focus}</p>
              <dl className="scoreboard">
                <div>
                  <dt>Years</dt>
                  <dd>{String(years).padStart(2, "0")}</dd>
                </div>
                <div>
                  <dt>Cities</dt>
                  <dd>{String(stops.length).padStart(2, "0")}</dd>
                </div>
                <div>
                  <dt>Projects</dt>
                  <dd>{String(content.projects.length).padStart(2, "0")}</dd>
                </div>
              </dl>
            </div>
          </article>
        </div>
      </div>
    </section>
  );
}
