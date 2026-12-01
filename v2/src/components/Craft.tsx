import { useState } from "react";
import { storyProjects, usesSkill } from "../lib/story";
import type { Content, Skill } from "../lib/types";

export function Craft({ content }: { content: Content }) {
  const projects = storyProjects(content);
  const categories = [...new Set(content.skills.map((skill) => skill.category))];
  const [active, setActive] = useState<Skill | null>(null);
  const used = active
    ? projects.filter((project) => usesSkill(project, active.name))
    : [];

  return (
    <section className="section tone-ink" id="skills" data-tone="ink" aria-labelledby="skills-heading">
      <div className="container">
        <div className="section-head reveal">
          <p className="eyebrow">02 — The toolkit</p>
          <h2 id="skills-heading">
            <span>What the route</span>
            <span className="is-italic">trained.</span>
          </h2>
          <p className="dek">
            {content.skills.length} skills across {categories.length} practices. Pick one to see the published work that used it.
          </p>
        </div>
        {categories.map((category) => {
          const skills = content.skills.filter((skill) => skill.category === category);
          return (
            <div className="craft-row" key={category}>
              <h3>{category}</h3>
              <div className="skill-cloud" role="group" aria-label={category}>
                {skills.map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    className="skill"
                    aria-pressed={active?.id === skill.id}
                    onClick={() => setActive((current) => (current?.id === skill.id ? null : skill))}
                  >
                    {skill.name}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
        <div className="skill-detail" aria-live="polite">
          {active ? (
            <>
              <p className="mono">{active.category}</p>
              <h3>{active.name}</h3>
              {used.length ? (
                <ul>
                  {used.map((project) => (
                    <li key={project.id}>
                      <a href={`#work/${project.slug}`}>{project.title}</a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p>In the toolkit. Not yet tied to a published project by name.</p>
              )}
            </>
          ) : (
            <p>Filled by the work, not by a logo wall. Choose a skill.</p>
          )}
        </div>
      </div>
    </section>
  );
}
