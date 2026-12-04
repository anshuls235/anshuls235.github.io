import { test } from "node:test";
import assert from "node:assert/strict";
import { newestFirst } from "../src/film/markup";
import type { Content, Project } from "../src/lib/types";

const p = (slug: string, sort_order: number, organization: string | null, start_date: string | null = null, end_date: string | null = null) =>
  ({ slug, sort_order, organization, start_date, end_date }) as unknown as Project;
const jobs = [
  { company: "Acme", start_date: "2025-07-01" },
  { company: "Beta", start_date: "2024-04-01" },
  { company: "Beta", start_date: "2022-07-01" },
] as unknown as Content["experiences"];

test("bag tags run newest first, undated ones by employer, then the rest", () => {
  const out = newestFirst(
    [
      p("solo", 0, null),
      p("beta-old", 1, "Beta"),
      p("acme-undated", 2, "Acme"),
      p("acme-june", 3, "Acme", "2026-06-28"),
      p("acme-oct", 4, "Acme", "2026-10-19"),
      p("acme-ended", 5, "Acme", null, "2026-08-01"),
      p("beta-second", 6, "Beta"),
    ],
    jobs,
  ).map((x) => x.slug);
  assert.deepEqual(out, ["acme-oct", "acme-ended", "acme-june", "acme-undated", "beta-old", "beta-second", "solo"]);
});
