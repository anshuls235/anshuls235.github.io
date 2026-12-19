import type { Content, Experience, Project } from "./types";

export type CityId = "bengaluru" | "delhi" | "dubai";

export const CITIES: Record<
  CityId,
  { name: string; short: string; pos: string; dawn: [string, string, string] }
> = {
  bengaluru: {
    name: "Bengaluru",
    short: "BLR",
    pos: "12.97° N",
    dawn: ["#f6c7a2", "#e15a32", "#241820"],
  },
  delhi: {
    name: "Delhi NCR",
    short: "DEL",
    pos: "28.46° N",
    dawn: ["#ead4b0", "#c56a3a", "#2c2824"],
  },
  dubai: {
    name: "Dubai",
    short: "DXB",
    pos: "25.20° N",
    dawn: ["#1a2744", "#c6a15a", "#07080b"],
  },
};

export function cityOf(location: string): CityId | null {
  const value = location.toLowerCase();
  if (/bengaluru|bangalore/.test(value)) return "bengaluru";
  if (/gurugram|gurgaon|delhi|noida/.test(value)) return "delhi";
  if (/dubai|uae|emirates/.test(value)) return "dubai";
  return null;
}

export interface Stop {
  city: CityId;
  start: string;
  end: string | null;
  roles: Experience[];
}

export function journeyStops(experiences: Experience[]): Stop[] {
  const stops: Stop[] = [];
  const oldest = [...experiences].sort((a, b) => a.start_date.localeCompare(b.start_date));
  for (const role of oldest) {
    const city = cityOf(role.location);
    if (!city) continue;
    let stop = stops.at(-1);
    if (stop?.city !== city) {
      stop = { city, start: role.start_date, end: role.end_date, roles: [] };
      stops.push(stop);
    }
    stop.end = role.end_date === null || stop.end === null ? null : [stop.end, role.end_date].sort().at(-1)!;
    stop.roles.push(role);
  }
  return stops;
}

interface Chapter {
  company: string;
  roles: Experience[];
}

function careerChapters(experiences: Experience[]): Chapter[] {
  const chapters: Chapter[] = [];
  for (const role of experiences) {
    const previous = chapters.at(-1);
    if (previous?.company.trim().toLocaleLowerCase() === role.company.trim().toLocaleLowerCase())
      previous.roles.push(role);
    else chapters.push({ company: role.company, roles: [role] });
  }
  return chapters;
}

function chapterIndex(project: Project, chapters: Chapter[]) {
  const org = (project.organization ?? "").trim().toLowerCase();
  if (!org) return -1;
  return chapters.findIndex((chapter) => chapter.company.trim().toLowerCase() === org);
}

export function storyProjects(content: Content): Project[] {
  const chapters = careerChapters(content.experiences).reverse();
  const delhiStart = chapters.findIndex((chapter) =>
    chapter.roles.some((role) => cityOf(role.location) === "delhi"),
  );
  const firstGartner = chapters.findIndex((chapter) => /gartner/i.test(chapter.company));
  const independentAt = firstGartner >= 0 ? firstGartner - 0.5 : Math.max(0, delhiStart);
  const rank = (project: Project) => {
    const index = chapterIndex(project, chapters);
    return index >= 0 ? index : independentAt;
  };
  return content.projects
    .map((project, published) => ({ project, published }))
    .sort((a, b) => {
      const left = rank(a.project);
      const right = rank(b.project);
      if (left !== right) return left - right;
      const da = a.project.start_date;
      const db = b.project.start_date;
      if (da && db && da !== db) return da.localeCompare(db);
      if (!da !== !db) return da ? 1 : -1;
      return a.published - b.published;
    })
    .map(({ project }) => project);
}

export function projectPlace(project: Project, content: Content) {
  const org = (project.organization ?? "").trim().toLowerCase();
  const role = content.experiences.find((item) => item.company.trim().toLowerCase() === org);
  const city = role ? cityOf(role.location) : null;
  const place = city ? CITIES[city].name : null;
  return place && project.organization
    ? `${place} · ${project.organization}`
    : project.organization || "Independent";
}

const ALIASES: Record<string, string[]> = {
  llms: ["llama2 70b", "mistral 7b", "mixtral 8x7b", "azure openai"],
  "agentic ai": ["mcp", "langgraph"],
  "azure aks": ["kubernetes"],
  "semantic search": ["rag"],
};

export function usesSkill(project: Project, skill: string) {
  const name = skill.trim().toLowerCase();
  const names = [name, ...(ALIASES[name] ?? [])];
  return project.technologies.some((tech) => {
    const value = tech.trim().toLowerCase();
    return names.some((alias) => value === alias || (alias.length > 3 && value.startsWith(`${alias} `)));
  });
}

export function headlineMetric(summary: string) {
  const money = summary.match(/(?:AED|US\$|\$|€|£)\s?[\d.,]+\s?[MKB]?/);
  if (money) return money[0].replace(/\s(?=[MKB]$)/, "");
  const percents = summary.match(/\d+(?:\.\d+)?%/g);
  if (percents) return percents.at(-1)!;
  const count = summary.match(/\d{1,3}(?:,\d{3})+|\d{3,}/);
  return count ? count[0] : "";
}

export function impactStories(projects: Project[]) {
  return (
    [
      ["automall-ai-search", "Search-attributed revenue"],
      ["automall-conversational-ai", "Conversation-attributed revenue"],
      ["real-time-lead-scoring", "Pilot opportunity share"],
    ] as const
  ).flatMap(([slug, label]) => {
    const project = projects.find((item) => item.slug === slug && item.outcomes.length);
    return project ? [{ project, label }] : [];
  });
}

export function careerYears(experiences: Experience[], now = new Date()) {
  const first = experiences
    .map((role) => Number(role.start_date.slice(0, 4)))
    .filter((year) => Number.isFinite(year))
    .sort((a, b) => a - b)[0];
  return first ? now.getUTCFullYear() - first : 0;
}

export function findSocial(content: Content, network: string) {
  return (
    content.social_links.find((link) => link.network.toLowerCase() === network.toLowerCase()) ??
    null
  );
}

export function placeCaption(location: string) {
  const city = cityOf(location);
  if (!city) return { code: "NOW", label: location, pos: "" };
  return { code: CITIES[city].short, label: CITIES[city].name, pos: CITIES[city].pos };
}
