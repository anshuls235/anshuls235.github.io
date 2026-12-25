import { useState } from "react";
import { Cover } from "./Art";
import { Arrow } from "./Chrome";
import { safeUrl } from "../lib/content";
import { pad } from "../lib/format";
import { headlineMetric, projectPlace, storyProjects } from "../lib/story";
import type { Content } from "../lib/types";

export function Work({ content }: { content: Content }) {
  const projects = storyProjects(content);
  const featured = projects.filter((project) => project.featured);
  const categories = [...new Set(projects.map((project) => project.category))];
  const [filter, setFilter] = useState("All");
  const visible = filter === "All" ? projects : projects.filter((project) => project.category === filter);

  return (
    <section className="tone-bone work" id="projects" data-tone="bone" aria-labelledby="work-heading">
      {featured.length ? (
        <div className="reel-stage">
          <div className="container reel-head">
            <div>
              <p className="eyebrow">03 — Selected</p>
              <h2 id="work-heading">
                <span>Work that</span>
                <span className="is-italic">reached someone.</span>
              </h2>
            </div>
            <p className="mono" data-reel-progress>
              01 / {pad(featured.length)}
            </p>
          </div>
          <div className="reel-window">
            <div className="reel-track">
              {featured.map((project, index) => {
                const metric = headlineMetric(project.summary);
                return (
                  <a className="case" href={`#work/${project.slug}`} key={project.id}>
                    <figure>
                      <Cover slug={project.slug} kind={project.visual_kind} remote={safeUrl(project.image_url)} />
                    </figure>
                    <div className="case-body">
                      <p className="mono">
                        {pad(index + 1)} — {project.category}
                      </p>
                      <h3>{project.title}</h3>
                      <p>{project.summary}</p>
                      {metric ? <p className="metric">{metric}</p> : null}
                      <span className="more">
                        Read the notes <Arrow />
                      </span>
                    </div>
                  </a>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <div className="container section-head">
          <p className="eyebrow">03 — Selected</p>
          <h2 id="work-heading">Work</h2>
        </div>
      )}
      <div className="container work-index">
        <div className="index-head">
          <h3>All of it, in the order it happened.</h3>
          <div className="filters" role="group" aria-label="Filter projects">
            {["All", ...categories].map((category) => (
              <button
                key={category}
                type="button"
                aria-pressed={filter === category}
                onClick={() => setFilter(category)}
              >
                {category}
              </button>
            ))}
          </div>
        </div>
        {visible.length ? (
          <div className="index-list">
            {visible.map((project, index) => (
              <a className="work-row" href={`#work/${project.slug}`} key={project.id}>
                <span className="mono">{pad(index + 1)}</span>
                <strong>{project.title}</strong>
                <span>{projectPlace(project, content)}</span>
                <span className="mono hide-sm">{project.category}</span>
                <span className="metric-sm">{headlineMetric(project.summary)}</span>
              </a>
            ))}
          </div>
        ) : (
          <p className="empty">Selected work is being updated. Please check back soon.</p>
        )}
      </div>
    </section>
  );
}
