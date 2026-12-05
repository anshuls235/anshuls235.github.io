// Where Anshul has lived (home) and been, read from the travel_places table in
// Supabase (and the bundled snapshot when it can't be reached). Each row's
// map_code lights that country's shape in public/assets/earth/country-ids.webp;
// lon/lat is where its name tag and flight line meet the country.
import type { TravelPlace } from "../lib/types";
import { COUNTRY_CODES } from "./country-codes";

export interface Place { name: string; label: string; lon: number; lat: number; home: boolean; origin: boolean; id: number }

const ID = new Map(COUNTRY_CODES.map((c, i) => [c, i + 1]));

export function toPlaces(rows: TravelPlace[]): Place[] {
  return rows.map((r) => ({
    name: r.name, label: r.label, lon: r.lon, lat: r.lat,
    home: r.kind === "home", origin: r.flight_origin, id: ID.get(r.map_code) ?? 0,
  }));
}

/** The 512-entry palette the globe shader reads: R lights home, G visited. */
export function palette(places: Place[]): Uint8Array<ArrayBuffer> {
  const data = new Uint8Array(256 * 2 * 4);
  for (const p of places) {
    if (!p.id) continue;
    const o = p.id * 4;
    data[o + (p.home ? 0 : 1)] = 255;
    data[o + 3] = 255;
  }
  return data;
}
