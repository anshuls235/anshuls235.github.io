// Postcards: which named places the game marks for a detour. Picking purely by
// score crowds them into the old centres (that is where the famous, well-tagged
// places are), so the picker first takes the best place in every district of
// the city, then fills the rest by score.

export interface PostcardPick {
  name: string;
  x: number;
  z: number;
  radius: number;
  height: number;
  kind: string;
  score: number;
  /** Has a Wikipedia or Wikidata link in the map data. */
  wiki: boolean;
}

export interface PostcardOptions {
  cap: number;
  /** District size for the first, spreading round, metres. */
  cell: number;
  /** No two postcards (or a postcard and a modelled landmark) closer than this. */
  spacing: number;
  perKind: number;
  minScore: number;
}

export const POSTCARD_DEFAULTS: PostcardOptions = { cap: 44, cell: 5000, spacing: 420, perKind: 12, minScore: 3 };

/** Pitches, courts and college grounds are tagged like stadiums and parks but are no detour. */
const SMALL_SPORT = /\b(court|courts|ground|grounds|field|pitch|college|school|club|academy|institute|university|nursery|playground|play area|tot lot|cricket net)\b/i;

export function worthAPostcard(p: PostcardPick): boolean {
  if (p.kind === "stadium") return p.wiki || (/\b(stadium|arena)\b/i.test(p.name) && !SMALL_SPORT.test(p.name));
  if (p.kind === "park") return p.wiki || (p.radius >= 150 && !SMALL_SPORT.test(p.name));
  if (p.kind === "market") return p.wiki;
  return true;
}

export function pickPostcards(picks: PostcardPick[], taken: { x: number; z: number; name: string }[], options: Partial<PostcardOptions> = {}): PostcardPick[] {
  const o = { ...POSTCARD_DEFAULTS, ...options };
  const ranked = picks.filter((p) => p.score >= o.minScore && worthAPostcard(p)).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const chosen: PostcardPick[] = [];
  const perKind = new Map<string, number>();
  const names = new Set(taken.map((t) => t.name));
  const fits = (p: PostcardPick) =>
    !names.has(p.name) &&
    (perKind.get(p.kind) ?? 0) < o.perKind &&
    !chosen.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < o.spacing) &&
    !taken.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < o.spacing);
  const take = (p: PostcardPick) => {
    chosen.push(p);
    names.add(p.name);
    perKind.set(p.kind, (perKind.get(p.kind) ?? 0) + 1);
  };
  // Round one: the best place in each district, best districts first.
  const cells = new Map<string, PostcardPick[]>();
  for (const p of ranked) {
    const key = `${Math.floor(p.x / o.cell)}:${Math.floor(p.z / o.cell)}`;
    const list = cells.get(key) ?? [];
    list.push(p);
    cells.set(key, list);
  }
  const districts = [...cells.values()].sort((a, b) => b[0].score - a[0].score);
  for (const list of districts) {
    if (chosen.length >= o.cap) break;
    const best = list.find(fits);
    if (best) take(best);
  }
  // Then the rest by score, wherever they are.
  for (const p of ranked) {
    if (chosen.length >= o.cap) break;
    if (!chosen.includes(p) && fits(p)) take(p);
  }
  return chosen;
}
