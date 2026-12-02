// The skills chapter's controls work with or without WebGL: topic buttons and
// a detail panel. The constellation (src/gl/model.ts) reads and writes the
// same selection through this module.
import { escapeHtml as e } from "../lib/content";

export interface Graph {
  topics: string[];
  nodes: { id: number; label: string; topic: number; hub: boolean; projects: string[] }[];
  links: [number, number][];
  projects: Record<string, { name: string; place: string }>;
}

type Listener = () => void;
export const modelState = {
  topic: -1,
  node: -1,
  hover: -1,
  listeners: new Set<Listener>(),
  set(topic: number, node = -1) {
    this.topic = topic;
    this.node = node;
    this.listeners.forEach((l) => l());
  },
};

export function readGraph(): Graph | null {
  const el = document.querySelector<HTMLElement>("[data-model]");
  try {
    return el?.dataset.graph ? (JSON.parse(el.dataset.graph) as Graph) : null;
  } catch {
    return null;
  }
}

export function initModelUi() {
  const graph = readGraph();
  const detail = document.querySelector<HTMLElement>("[data-model-detail]");
  const buttons = [...document.querySelectorAll<HTMLButtonElement>(".topic[data-topic]")];
  if (!graph || !detail) return () => {};
  const initial = detail.innerHTML;
  const projectLinks = (slugs: string[]) =>
    slugs.length
      ? `<div class="model-projects">${slugs
          .map((slug) => graph.projects[slug])
          .map((p, i) => (p ? `<a href="#work/${e(slugs[i])}" data-project="${e(slugs[i])}" data-cursor="Open">${e(p.name)}<span>${e(p.place)}</span></a>` : ""))
          .join("")}</div>`
      : `<p class="mono">In the toolkit, not yet in published work.</p>`;
  function render() {
    buttons.forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.topic) === modelState.topic)));
    const node = graph!.nodes[modelState.node];
    if (node && !node.hub) {
      detail!.innerHTML = `<p class="mono">${e(graph!.topics[node.topic])} · skill</p><h3>${e(node.label)}</h3>${projectLinks(node.projects)}`;
      return;
    }
    if (modelState.topic < 0) {
      detail!.innerHTML = initial;
      return;
    }
    const hub = graph!.nodes.find((n) => n.hub && n.topic === modelState.topic);
    const skills = graph!.nodes.filter((n) => !n.hub && n.topic === modelState.topic);
    detail!.innerHTML = `<p class="mono">Topic ${String(modelState.topic + 1).padStart(2, "0")} · ${skills.length} skills</p><h3>${e(graph!.topics[modelState.topic])}</h3><ul>${skills
      .map((s) => `<li${s.projects.length ? ' class="is-shipped"' : ""}>${e(s.label)}</li>`)
      .join("")}</ul>${projectLinks(hub?.projects.slice(0, 5) ?? [])}`;
  }
  const onClick = (event: Event) => {
    const b = (event.currentTarget as HTMLElement).dataset.topic;
    const t = Number(b);
    modelState.set(modelState.topic === t && modelState.node < 0 ? -1 : t);
  };
  buttons.forEach((b) => b.addEventListener("click", onClick));
  modelState.listeners.add(render);
  return () => {
    buttons.forEach((b) => b.removeEventListener("click", onClick));
    modelState.listeners.delete(render);
    modelState.topic = modelState.node = modelState.hover = -1;
  };
}
