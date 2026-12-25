export type VisualKind = "search" | "retrieval" | "pipeline" | "chart" | "vision";

export interface Profile {
  id: string;
  slug: string;
  name: string;
  title: string;
  headline: string;
  introduction: string;
  about: string;
  location: string;
  email: string;
  image_url: string | null;
  resume_url: string | null;
  current_focus: string;
  status: "published";
  sort_order: number;
}

export interface Project {
  id: string;
  slug: string;
  title: string;
  category: string;
  summary: string;
  description: string;
  role: string | null;
  organization: string | null;
  start_date: string | null;
  end_date: string | null;
  problem: string | null;
  approach: string | null;
  responsibilities: string[];
  outcomes: string[];
  technologies: string[];
  image_url: string | null;
  image_alt: string | null;
  visual_kind: VisualKind;
  featured: boolean;
  status: "published";
  sort_order: number;
}

export interface ProjectLink {
  id: string;
  project_id: string;
  kind: string;
  label: string;
  url: string;
  status: "published";
  sort_order: number;
}

export interface Experience {
  id: string;
  slug: string;
  company: string;
  position: string;
  location: string;
  start_date: string;
  end_date: string | null;
  highlights: string[];
  status: "published";
  sort_order: number;
}

export interface Education {
  id: string;
  institution: string;
  degree: string;
  start_year: number;
  end_year: number | null;
  url: string | null;
  status: "published";
  sort_order: number;
}

export interface Skill {
  id: string;
  name: string;
  category: string;
  status: "published";
  sort_order: number;
}

export interface Certification {
  id: string;
  title: string;
  issuer: string;
  issued_on: string | null;
  url: string | null;
  status: "published";
  sort_order: number;
}

export interface Publication {
  id: string;
  slug: string;
  title: string;
  summary: string;
  platform: string;
  published_on: string | null;
  url: string;
  featured: boolean;
  status: "published";
  sort_order: number;
}

export interface SocialLink {
  id: string;
  network: string;
  url: string;
  status: "published";
  sort_order: number;
}

export interface Content {
  profile: Profile[];
  projects: Project[];
  project_links: ProjectLink[];
  experiences: Experience[];
  education: Education[];
  skills: Skill[];
  certifications: Certification[];
  publications: Publication[];
  social_links: SocialLink[];
}

export const TABLES = [
  "profile",
  "projects",
  "project_links",
  "experiences",
  "education",
  "skills",
  "certifications",
  "publications",
  "social_links",
] as const;

export type TableName = (typeof TABLES)[number];
