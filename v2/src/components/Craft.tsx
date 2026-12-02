import { useEffect, useRef, useState } from "react";
import { storyProjects, usesSkill } from "../lib/story";
import type { Content, Skill } from "../lib/types";

function Constellation({ skills }: { skills: Skill[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const section = canvas?.parentElement;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !section || !ctx) return;
    const nodes = skills.slice(0, 48).map(() => ({
      x: 0.12 + Math.random() * 0.76,
      y: 0.1 + Math.random() * 0.8,
      vx: (Math.random() - 0.5) * 0.00035,
      vy: (Math.random() - 0.5) * 0.00035,
    }));
    let raf = 0;
    let visible = true;
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
    });
    seen.observe(section);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!visible) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      if (canvas.width !== Math.floor(width * ratio)) {
        canvas.width = Math.floor(width * ratio);
        canvas.height = Math.floor(height * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, width, height);
      if (!visible) return;
      if (!document.documentElement.classList.contains("reduce")) {
        nodes.forEach((node) => {
          node.x += node.vx;
          node.y += node.vy;
          if (node.x < 0.05 || node.x > 0.95) node.vx *= -1;
          if (node.y < 0.06 || node.y > 0.94) node.vy *= -1;
        });
      }
      ctx.strokeStyle = "rgba(232, 168, 74, 0.45)";
      ctx.lineWidth = 1;
      for (let i = 0; i < nodes.length; i += 1) {
        for (let j = i + 1; j < nodes.length; j += 1) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.hypot(dx, dy);
          if (dist > 0.16) continue;
          ctx.globalAlpha = 1 - dist / 0.16;
          ctx.beginPath();
          ctx.moveTo(nodes[i].x * width, nodes[i].y * height);
          ctx.lineTo(nodes[j].x * width, nodes[j].y * height);
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = "#f0c27a";
      nodes.forEach((node) => {
        ctx.beginPath();
        ctx.arc(node.x * width, node.y * height, 2.1, 0, Math.PI * 2);
        ctx.fill();
      });
    };
    const nudge = (event: PointerEvent) => {
      const box = section.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width;
      const y = (event.clientY - box.top) / box.height;
      nodes.forEach((node) => {
        const dx = node.x - x;
        const dy = node.y - y;
        const dist = Math.hypot(dx, dy);
        if (dist < 0.14 && dist > 0) {
          node.vx += (dx / dist) * 0.0009;
          node.vy += (dy / dist) * 0.0009;
        }
      });
    };
    draw();
    section.addEventListener("pointermove", nudge);
    return () => {
      cancelAnimationFrame(raf);
      seen.disconnect();
      section.removeEventListener("pointermove", nudge);
    };
  }, [skills]);
  return <canvas ref={ref} className="constellation" aria-hidden="true" />;
}

export function Craft({ content }: { content: Content }) {
  const projects = storyProjects(content);
  const categories = [...new Set(content.skills.map((skill) => skill.category))];
  const [active, setActive] = useState<Skill | null>(null);
  const used = active
    ? projects.filter((project) => usesSkill(project, active.name))
    : [];

  return (
    <section className="section tone-ink" id="skills" data-tone="ink" aria-labelledby="skills-heading">
      <Constellation skills={content.skills} />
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
