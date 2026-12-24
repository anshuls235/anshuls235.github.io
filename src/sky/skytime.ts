// The city's sky: where the sun really is over the city right now (or at a
// time the visitor picks), and the weather there, from Open-Meteo.
import type { CityId } from "./tileformat";

export type SkyPick = "live" | "morning" | "afternoon" | "evening" | "night" | "dusk";
/** Remembered by place in this list, so new skies go at the end. */
export const SKY_PICKS: SkyPick[] = ["live", "morning", "afternoon", "evening", "night", "dusk"];

export interface Weather {
  /** WMO weather code. */
  code: number;
  /** Cloud cover, 0…1. */
  cloud: number;
  /** Visibility in metres. */
  visibility: number;
  /** Rain now, mm per hour. */
  rain: number;
  tempC: number;
  label: string;
  /** Wind at 10 m: speed in km/h and the compass bearing it blows from (0 north, 90 east). */
  windKmh?: number;
  windFrom?: number;
}

export interface SkyState {
  pick: SkyPick;
  night: boolean;
  /** The blue hour after sunset: 1 as the sun goes, 0 once the last light has (and by day). */
  dusk: number;
  /** Sun (or moon, at night) height above the horizon, degrees. */
  elev: number;
  /** Compass bearing of the sun, degrees (0 north, 90 east). */
  bearing: number;
  /** Cloud cover 0…1. */
  cloud: number;
  /** Haze: how much thicker the air is than on a clear day (1 = clear). */
  haze: number;
  /** Rain 0…1. */
  rain: number;
}

/** Where the city's own clock and centre are. */
export const CITY_PLACE: Record<CityId, { lat: number; lon: number; zone: string }> = {
  dubai: { lat: 25.2048, lon: 55.2708, zone: "Asia/Dubai" },
  delhi: { lat: 28.6139, lon: 77.209, zone: "Asia/Kolkata" },
  bengaluru: { lat: 12.9716, lon: 77.5946, zone: "Asia/Kolkata" },
};

const RAD = Math.PI / 180;

/** The sun's height and compass bearing at a place and moment (accurate to a fraction of a degree). */
export function sunAt(lat: number, lon: number, when: Date): { elev: number; bearing: number } {
  const d = when.getTime() / 86400000 + 2440587.5 - 2451545.0;
  const g = ((357.529 + 0.98560028 * d) % 360) * RAD;
  const q = (280.459 + 0.98564736 * d) % 360;
  const L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD;
  const e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L));
  const dec = Math.asin(Math.sin(e) * Math.sin(L));
  const gmst = (((18.697374558 + 24.06570982441908 * d) % 24) + 24) % 24;
  const ha = (gmst * 15 + lon) * RAD - ra;
  const phi = lat * RAD;
  const elev = Math.asin(Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(ha));
  const az = Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(phi) - Math.sin(phi) * Math.cos(ha));
  return { elev: elev / RAD, bearing: ((az / RAD) % 360 + 360) % 360 };
}

/** The fixed skies the visitor can pick: a soft morning, a high afternoon sun, a low golden evening. */
const PRESET: Record<Exclude<SkyPick, "live">, { elev: number; bearing: number }> = {
  morning: { elev: 18, bearing: 112 },
  afternoon: { elev: 44, bearing: 205 },
  evening: { elev: 5, bearing: 246 },
  dusk: { elev: -5, bearing: 246 },
  night: { elev: -24, bearing: 0 },
};

const CLEAR: Weather = { code: 0, cloud: 0.12, visibility: 24000, rain: 0, tempC: NaN, label: "" };

/** Below this the street lights are on and the sky is the night sky. */
const DUSK = -3;

export function skyFor(pick: SkyPick, city: CityId, weather: Weather | null, when = new Date()): SkyState {
  const w = pick === "live" && weather ? weather : CLEAR;
  const sun = pick === "live" ? sunAt(CITY_PLACE[city].lat, CITY_PLACE[city].lon, when) : PRESET[pick];
  const night = sun.elev < DUSK;
  // The last light is gone by the time the sun is 13 degrees down.
  const dusk = night ? Math.min(1, Math.max(0, (sun.elev + 13) / 9)) : 0;
  // Fixed skies keep a few fair-weather clouds; the live sky takes the real cover.
  const cloud = pick === "live" ? w.cloud : 0.18;
  const haze = Math.min(5, Math.max(1, 20000 / Math.max(1500, w.visibility)));
  const rain = Math.min(1, w.rain / 4) * (w.rain > 0.05 ? 1 : 0);
  return { pick, night, dusk, elev: night ? Math.max(sun.elev, -90) : Math.max(1.2, sun.elev), bearing: sun.bearing, cloud, haze, rain };
}

/** Plain words for a WMO weather code. */
export function describe(code: number, cloud: number): string {
  if (code >= 95) return "Storm";
  if (code >= 80) return "Showers";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 51 && code <= 67) return code >= 61 ? "Rain" : "Drizzle";
  if (code === 45 || code === 48) return "Fog";
  if (code === 3 || cloud > 0.8) return "Cloudy";
  if (code === 2 || cloud > 0.35) return "Some cloud";
  return "Clear";
}

/** The city's local time, as the city reads it. */
export function cityClock(city: CityId, when = new Date()): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: CITY_PLACE[city].zone, hour: "numeric", minute: "2-digit", hour12: true }).format(when).replace(" ", " ").toUpperCase();
}

const cache = new Map<CityId, { at: number; weather: Weather | null }>();
const inflight = new Map<CityId, Promise<Weather | null>>();

/**
 * The city's weather now, from Open-Meteo (no key; only the city's own
 * coordinates are sent). Kept for 15 minutes; on any failure the sky stays clear.
 */
export function liveWeather(city: CityId): Promise<Weather | null> {
  const hit = cache.get(city);
  if (hit && Date.now() - hit.at < 15 * 60_000) return Promise.resolve(hit.weather);
  const running = inflight.get(city);
  if (running) return running;
  const { lat, lon } = CITY_PLACE[city];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,cloud_cover,visibility,precipitation,wind_speed_10m,wind_direction_10m&timezone=auto`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  const job = fetch(url, { signal: controller.signal, credentials: "omit", referrerPolicy: "no-referrer" })
    .then((r) => (r.ok ? r.json() : null))
    .then((j: { current?: Record<string, number> } | null) => {
      const c = j?.current;
      if (!c || typeof c.weather_code !== "number") return null;
      const cloud = Math.min(1, Math.max(0, (c.cloud_cover ?? 0) / 100));
      const weather: Weather = {
        code: c.weather_code,
        cloud,
        visibility: Number.isFinite(c.visibility) ? c.visibility : 24000,
        rain: Math.max(0, c.precipitation ?? 0),
        tempC: c.temperature_2m ?? NaN,
        label: describe(c.weather_code, cloud),
        windKmh: Number.isFinite(c.wind_speed_10m) ? c.wind_speed_10m : undefined,
        windFrom: Number.isFinite(c.wind_direction_10m) ? c.wind_direction_10m : undefined,
      };
      return weather;
    })
    .catch(() => null)
    .then((weather) => {
      clearTimeout(timer);
      cache.set(city, { at: Date.now(), weather });
      inflight.delete(city);
      return weather;
    });
  inflight.set(city, job);
  return job;
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
/** "NW" for a wind from 315°. */
export function compass(from: number) {
  return POINTS[Math.round((((from % 360) + 360) % 360) / 45) % 8];
}

/**
 * The breeze the plane flies in, from today's real wind. The forecast gives the
 * wind at 10 m; the breeze is the wind at 100 m, about 1.58 times stronger by the
 * power law for towns (wind.ts shear), and capped at about 31 km/h so a paper
 * plane can still make way against it, gusts and height included.
 * North is -z and east is +x in the game, and the wind blows away from where it comes from.
 */
export function breezeFrom(weather: Weather | null): { x: number; z: number } | null {
  if (!weather || !Number.isFinite(weather.windKmh) || !Number.isFinite(weather.windFrom)) return null;
  const speed = Math.min(8.5, (weather.windKmh! / 3.6) * 10 ** 0.2);
  const to = ((weather.windFrom! + 180) * Math.PI) / 180;
  return { x: Math.sin(to) * speed, z: -Math.cos(to) * speed };
}
