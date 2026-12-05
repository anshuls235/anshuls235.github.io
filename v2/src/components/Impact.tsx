import { headlineMetric, impactStories } from "../lib/story";
import type { Project } from "../lib/types";

export function Impact({ projects }: { projects: Project[] }) {
  const stories = impactStories(projects);
  if (!stories.length) return null;
  return (
    <section className="section tone-ember" id="impact" data-tone="ember" aria-labelledby="impact-heading">
      <div className="container">
        <div className="section-head reveal">
          <p className="eyebrow">04 — What it changed</p>
          <h2 id="impact-heading">
            <span>Arrivals,</span>
            <span className="is-italic">as reported.</span>
          </h2>
        </div>
        <ol className="impacts">
          {stories.map(({ project, label }, index) => (
            <li className="impact-card" key={project.id}>
              <p className="mono">
                {String(index + 1).padStart(2, "0")} — {label}
              </p>
              <p className="impact-num">{headlineMetric(project.summary) || "—"}</p>
              <h3>
                <a href={`#work/${project.slug}`}>{project.title}</a>
              </h3>
              <p>{project.summary}</p>
            </li>
          ))}
        </ol>
        <p className="caveat">
          Sales figures show attributed revenue, not causal uplift. Lead scoring reports early pilot opportunities, not sales. Open the project notes for measurement periods, methods and limitations.
        </p>
      </div>
    </section>
  );
}
