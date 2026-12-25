import { useEffect, useRef } from "react";
import { Cover } from "./Art";
import { track } from "../lib/analytics";
import { safeUrl } from "../lib/content";
import { monthYear } from "../lib/format";
import { lockScroll, unlockScroll } from "../motion/scroll";
import type { Content, Project } from "../lib/types";

export function Study({
  project,
  content,
  onClose,
}: {
  project: Project | null;
  content: Content;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const tracked = useRef<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (project && !dialog.open) dialog.showModal();
    if (!project && dialog.open) dialog.close();
  }, [project]);

  useEffect(() => {
    if (!project) {
      tracked.current = null;
      return;
    }
    lockScroll();
    if (tracked.current !== project.id) {
      tracked.current = project.id;
      track("project_view", {
        project_id: project.id,
        path: `${location.pathname}#work/${project.slug}`,
      });
    }
    return () => unlockScroll();
  }, [project]);

  const links = project ? content.project_links.filter((link) => link.project_id === project.id) : [];

  return (
    <dialog
      ref={ref}
      className="study"
      aria-labelledby="study-title"
      data-lenis-prevent
      onClose={onClose}
      onClick={(event) => {
        const dialog = ref.current;
        if (!dialog) return;
        const rect = dialog.getBoundingClientRect();
        const inside =
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom;
        if (!inside) onClose();
      }}
    >
      {project ? (
        <div className="study-body">
          <div className="study-bar">
            <p className="mono">
              {project.category}
              {project.organization ? ` / ${project.organization}` : ""}
            </p>
            <button type="button" onClick={onClose}>
              Close <span aria-hidden="true">×</span>
            </button>
          </div>
          <figure>
            <Cover slug={project.slug} kind={project.visual_kind} remote={safeUrl(project.image_url)} />
          </figure>
          <h2 id="study-title">{project.title}</h2>
          <p className="study-lead">{project.description}</p>
          <dl className="facts">
            {project.role ? (
              <div>
                <dt>Role</dt>
                <dd>{project.role}</dd>
              </div>
            ) : null}
            {project.start_date ? (
              <div>
                <dt>Timeline</dt>
                <dd>
                  {monthYear(project.start_date)} – {monthYear(project.end_date)}
                </dd>
              </div>
            ) : null}
            <div>
              <dt>Stack</dt>
              <dd>{project.technologies.join(" · ")}</dd>
            </div>
          </dl>
          {project.problem ? (
            <section>
              <h3>The context</h3>
              <p>{project.problem}</p>
            </section>
          ) : null}
          {project.approach ? (
            <section>
              <h3>The approach</h3>
              <p>{project.approach}</p>
            </section>
          ) : null}
          {project.responsibilities.length ? (
            <section>
              <h3>My contribution</h3>
              <ul>
                {project.responsibilities.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {project.outcomes.length ? (
            <section>
              <h3>Documented outcomes</h3>
              <ul>
                {project.outcomes.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {links.length ? (
            <div className="study-links">
              {links.map((link) => (
                <a
                  key={link.id}
                  className="btn"
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() =>
                    track("project_link", {
                      project_id: project.id,
                      link_id: link.id,
                      platform: link.kind,
                    })
                  }
                >
                  {link.label}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </dialog>
  );
}
