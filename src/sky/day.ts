// The city in daylight, from sunrise to sunset. The painted sky fades in as the sun
// climbs past about ten degrees; below that the low sun colours a scattering sky, and
// the blue hour and the night keep exactly the look they had. Each city has its own air: Dubai's clear blue over a pale
// coastal haze, Delhi's soft winter sun in thick gold dust, Bengaluru's washed
// deep blue with big white clouds sailing over it.
import * as THREE from "three";
import type { CityId } from "./tileformat";

type Rgb = [number, number, number];

export interface DayLook {
  /** The sky, linear light: overhead, half way down, on the horizon, and the glow round the sun. */
  zenith: Rgb;
  mid: Rgb;
  horizon: Rgb;
  glow: Rgb;
  /** How high the pale band on the horizon reaches (larger is lower). */
  band: number;
  /** Haze against the city's usual air. */
  haze: number;
  /** Sunlight, the light of the sky in the shade, and light back off the ground. */
  sun: number;
  sky: number;
  bounce: number;
  /** Clouds: size, strength, how many more or fewer, and how dark their shadows lie on the city. */
  cloud: [number, number, number];
  shade: number;
  /** Bare ground: open soil, its darker and lighter patches, what grows on it, and paving between buildings. */
  soil: number;
  soilDark: number;
  soilLight: number;
  scrub: number;
  /** Share of open ground with something growing on it, 0 to 1. */
  growth: number;
  pave: number;
  /** Tints of mirror glass, one per tower. */
  glass: [Rgb, Rgb, Rgb, Rgb];
  water: number;
}

export const DAY_LOOK: Record<CityId, DayLook> = {
  dubai: {
    zenith: [0.06, 0.24, 0.7], mid: [0.2, 0.5, 0.96], horizon: [1.3, 1.5, 1.6], glow: [1, 0.86, 0.62], band: 9,
    haze: 1.15, sun: 0xffeed6, sky: 0x78b0f4, bounce: 0xc4b49c,
    cloud: [0.9, 0.85, -0.1], shade: 0.25,
    soil: 0xe2cda6, soilDark: 0xd2b98e, soilLight: 0xefdfc0, scrub: 0xb7a878, growth: 0.12, pave: 0xc9c2b4,
    glass: [[0.86, 0.97, 1.08], [1.02, 1.02, 1.0], [0.72, 1.0, 1.02], [1.12, 0.94, 0.74]],
    water: 0x12718a,
  },
  delhi: {
    zenith: [0.08, 0.29, 0.7], mid: [0.34, 0.64, 0.92], horizon: [2.0, 1.56, 1.02], glow: [1, 0.76, 0.42], band: 8.5,
    haze: 1.12, sun: 0xffe0b0, sky: 0x9ab4dc, bounce: 0xb0946c,
    cloud: [1.25, 0.6, -0.14], shade: 0.12,
    soil: 0xbba78a, soilDark: 0xa39077, soilLight: 0xcfbfa4, scrub: 0x7c8650, growth: 0.5, pave: 0xb4aca0,
    glass: [[0.92, 0.98, 1.04], [1.04, 1.0, 0.92], [0.84, 1.0, 0.98], [1.06, 0.94, 0.8]],
    water: 0x465c48,
  },
  bengaluru: {
    zenith: [0.035, 0.15, 0.52], mid: [0.13, 0.36, 0.82], horizon: [1.05, 1.32, 1.52], glow: [1, 0.92, 0.76], band: 12,
    haze: 0.8, sun: 0xfff4e2, sky: 0x7aaef0, bounce: 0xa08466,
    cloud: [1.75, 1.0, 0.12], shade: 0.42,
    soil: 0xa9724e, soilDark: 0x8f5a3c, soilLight: 0xbd8a64, scrub: 0x5f8a3c, growth: 0.6, pave: 0xa8a299,
    glass: [[0.84, 0.96, 1.1], [0.76, 1.0, 1.0], [1.0, 1.02, 1.02], [0.8, 0.9, 1.12]],
    water: 0x34584c,
  },
};

/** How much of the day look there is: none at sunset and by night, all of it once the sun is well up. */
export const dayAmount = (elev: number, night: boolean) => (night ? 0 : THREE.MathUtils.smoothstep(elev, 8, 15));

/**
 * How much of the real daylight look the city itself wears: clear glass, the city's own
 * soil, soft clouds. All of it from sunrise to the last of the sun; the sky keeps its own
 * low-sun scattering (dayAmount), and after sunset the painted night takes over.
 */
export const realLight = (night: boolean) => (night ? 0 : 1);
/** The painted look (flat bands of light, ink edges): by day only a trace, at night all of it. */
export const paintLook = (night: boolean) => (night ? 1 : 0.08);

export interface DayUniforms {
  uDay: { value: number };
  /** Clouds as glass and water see them: white at noon, gold at sunset. */
  uDayCloudCol: { value: THREE.Color };
  /** Sunlight on glass, HDR. */
  uDaySun: { value: THREE.Color };
  /** Cloud shadows: how dark, and how far the clouds have drifted (m). */
  uDayShade: { value: number };
  uDayDrift: { value: THREE.Vector2 };
  uDayGlass: { value: THREE.Color[] };
  /** The city from above, for reflections (citytop.ts), and the light its walls stand in. */
  uCityTop: { value: THREE.Texture | null };
  uCityRect: { value: THREE.Vector4 };
  uCitySun: { value: THREE.Color };
  uCitySky: { value: THREE.Color };
  /** Daylight inside the water, and the ripples on it. */
  uWaterLight: { value: THREE.Color };
}

export const dayUniforms = (): DayUniforms => ({
  uDay: { value: 0 },
  uDayCloudCol: { value: new THREE.Color(1.35, 1.36, 1.38) },
  uDaySun: { value: new THREE.Color(1, 1, 1) },
  uDayShade: { value: 0 },
  uDayDrift: { value: new THREE.Vector2() },
  uDayGlass: { value: [0, 1, 2, 3].map(() => new THREE.Color(1, 1, 1)) },
  uCityTop: { value: null },
  uCityRect: { value: new THREE.Vector4(0, 0, 1, 0) },
  uCitySun: { value: new THREE.Color(1, 1, 1) },
  uCitySky: { value: new THREE.Color(0.4, 0.45, 0.5) },
  uWaterLight: { value: new THREE.Color(1, 1, 1) },
});

/**
 * Soft patches made of a few sine waves bent by each other: no texture, no
 * hash (phones run out of digits), and nothing in it finer than its scale.
 */
export const PATCH_GLSL = /* glsl */ `
float dayPatch(vec2 p) {
  return 0.5 + 0.25 * (sin(p.x + 1.7 * sin(p.y * 0.73 + 0.4)) + sin(p.y * 1.13 + 1.9 * sin(p.x * 0.61 + 2.1)));
}
`;

/** Cloud shadows sliding over the city, laid on everything alike. */
export const DAY_SHADE_GLSL = /* glsl */ `
uniform float uDay;
uniform float uDayShade;
uniform vec2 uDayDrift;
${PATCH_GLSL}
vec3 dayShade(vec3 c, vec3 wpos) {
  if (uDay * uDayShade < 0.004) return c;
  // The shadow leans away from the sun with height, as the light does.
  vec2 p = (wpos.xz - uDayDrift - uSunDir.xz / max(uSunDir.y, 0.25) * wpos.y) / 330.0;
  float s = smoothstep(0.6, 0.74, dayPatch(p) * 0.8 + 0.2 * dayPatch(p * 3.1 + 5.0));
  return c * mix(vec3(1.0), vec3(0.42, 0.5, 0.64), s * uDayShade * uDay);
}
`;

/** What a pane of glass mirrors by day: the real sky with its clouds, and the city across the street. Needs cityMirrorGlsl. */
export const DAY_MIRROR_GLSL = /* glsl */ `
uniform vec3 uDaySun;
uniform vec3 uDayCloudCol;
uniform vec3 uDayGlass[4];
float dHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 dayMirror(vec3 p, vec3 rd, float rise, float seed) {
  // A little higher in the sky for every floor up, so a tower runs from the pale
  // horizon at its foot to deep blue at its crown.
  float h = max(rd.y, 0.0) + 0.42 * rise;
  vec3 c = textureCube(uSkyCube, normalize(vec3(rd.x, h * 0.95 + 0.07, rd.z))).rgb;
  // Clouds, seen on their own flat deck.
  vec2 cp = rd.xz / (h + 0.16) * 2.6 + uDayDrift / 900.0 + seed * 3.0;
  // Under a high sun they stand crisp in the glass; at evening they are soft.
  float low = 1.0 - smoothstep(0.2, 0.4, uSunDir.y);
  float cl = smoothstep(0.55 - 0.05 * low, 0.63 + 0.07 * low, dayPatch(cp) * 0.72 + 0.28 * dayPatch(cp * 2.7 + 3.0));
  c = mix(c, uDayCloudCol, cl * 0.7 * smoothstep(0.03, 0.14, h));
  // The city across the street, from where it really stands.
  // Past two kilometres or so nobody can tell, so far towers skip the walk.
  float away = 1.0 - smoothstep(1700.0, 2300.0, distance(cameraPosition, p));
  // Seen from above, glass holds the street below, not the tower opposite: a picture of it there reads as looking through the wall.
  away *= smoothstep(-0.07, 0.0, rd.y);
  if (uCityRect.w < 1.5 || uSunDir.y > 0.3) {
    // By day, and on phones: made-up roofs opposite, by bearing. They slide past as you move, and cost next to nothing.
    float az = atan(rd.z, rd.x) * 13.0 + seed * 17.0;
    float k = dHash(vec2(floor(az), floor(seed * 31.0)));
    float roof = (0.015 + 0.13 * k * k) * step(0.14, fract(az)), soft = max(fwidth(h), 0.003);
    vec3 wall = mix(mix(vec3(0.16, 0.24, 0.32), vec3(0.4, 0.44, 0.46), k), (uCitySky + uCitySun * 0.35) * mix(vec3(0.2, 0.3, 0.4), vec3(0.5, 0.55, 0.58), k), low);
    c = mix(c, wall, (1.0 - smoothstep(roof - soft, roof + soft, h)) * 0.8);
    away = 0.0;
  }
  vec4 other = away > 0.0 ? cityMirror(p, vec3(rd.x, rd.y + 0.02, rd.z)) * away : vec4(0.0);
  if (rd.y < 0.0) {
    // Looking down into the glass: streets and roofs, in the same light.
    vec3 ground = (uCitySky * 0.8 + uCitySun * max(uSunDir.y, 0.05)) * vec3(0.17, 0.18, 0.18);
    c = mix(c, ground, smoothstep(0.0, -0.06, rd.y) * 0.85 * low);
  }
  return c * (1.0 - other.a * 0.92) + other.rgb * 0.92;
}
`;

/** The day sky, painted over the scattering model as the sun climbs. */
export const DAY_SKY_GLSL = /* glsl */ `
uniform float uDayMix;
uniform vec3 uDayZenith;
uniform vec3 uDayMid;
uniform vec3 uDayHorizon;
uniform vec3 uDayGlow;
uniform float uDayBand;
uniform float uDayDisc;
vec3 daySky(vec3 d, vec3 sunDir) {
  float h = max(d.y, 0.0);
  vec3 c = mix(uDayMid, uDayZenith, smoothstep(0.02, 0.72, h));
  c = mix(c, uDayHorizon, exp(-h * uDayBand));
  float s = max(dot(d, sunDir), 0.0);
  // Warm air round the sun, a tight bright ring, then the disc itself.
  c += uDayGlow * (0.22 * pow(s, 6.0) + 0.35 * pow(s, 40.0) + 1.1 * pow(s, 400.0));
  c += vec3(1.0, 0.95, 0.85) * 14.0 * smoothstep(0.99955, 0.99975, s) * uDayDisc;
  return c;
}
`;

/** Adds the day sky to three.js's Sky material. */
export function patchSky(material: THREE.ShaderMaterial, look: DayLook) {
  Object.assign(material.uniforms, {
    uDayMix: { value: 0 },
    uDayZenith: { value: new THREE.Color(...look.zenith) },
    uDayMid: { value: new THREE.Color(...look.mid) },
    uDayHorizon: { value: new THREE.Color(...look.horizon) },
    uDayGlow: { value: new THREE.Color(...look.glow) },
    uDayBand: { value: look.band },
    uDayDisc: { value: 1 },
  });
  material.fragmentShader = material.fragmentShader
    .replace("void main() {", `${DAY_SKY_GLSL}\nvoid main() {`)
    .replace("gl_FragColor = vec4( retColor, 1.0 );", "if (uDayMix > 0.0) retColor = mix(retColor, daySky(direction, vSunDirection), uDayMix);\ngl_FragColor = vec4( retColor, 1.0 );");
}

const tmp = new THREE.Color();
/** The day sky under today's weather: cloud and haze grey it, a low sun warms its horizon. */
export function tuneDaySky(material: THREE.ShaderMaterial, look: DayLook, day: number, cloud: number, haze: number, low: number) {
  const u = material.uniforms;
  u.uDayMix.value = day;
  // Fair-weather clouds leave the blue alone; a full cover turns it all pale grey.
  const grey = Math.min(1, THREE.MathUtils.smoothstep(cloud, 0.3, 1) * 0.85 + (haze - 1) * 0.12);
  const to = (name: string, c: Rgb, g: number) => (u[name].value as THREE.Color).setRGB(...c).lerp(tmp.setRGB(g * 0.96, g, g * 1.05), grey);
  to("uDayZenith", look.zenith, 0.42);
  to("uDayMid", look.mid, 0.58);
  to("uDayHorizon", look.horizon, 0.8);
  (u.uDayHorizon.value as THREE.Color).lerp(tmp.setRGB(1.9, 1.32, 0.86), low * 0.95 * (1 - grey));
  (u.uDayMid.value as THREE.Color).lerp(tmp.setRGB(0.5, 0.65, 0.88), low * 0.4 * (1 - grey));
  (u.uDayGlow.value as THREE.Color).setRGB(...look.glow).multiplyScalar(1 - 0.85 * grey);
  u.uDayBand.value = look.band / (1 + 0.35 * (haze - 1));
}

/**
 * Bare ground by day. The map paints every bit of land it knows nothing about in
 * one sand colour; here that paint, and only that paint, turns into the city's
 * own soil, with what grows on it, and paving where the streets run close
 * together (read from the tile's own street map). Roads, parks, water and
 * roofs keep the colours the map gave them.
 */
export const DAY_GROUND_GLSL = /* glsl */ `
uniform vec3 uGroundPaint;
uniform vec3 uSoil;
uniform vec3 uSoilDark;
uniform vec3 uSoilLight;
uniform vec3 uScrub;
uniform vec3 uPave;
uniform float uGrowth;
uniform float uRipple;
vec3 dayGround(vec3 c, vec2 p, float town, float dist) {
  vec3 r = c / uGroundPaint;
  float m = (r.r + r.g + r.b) / 3.0;
  float spread = (max(r.r, max(r.g, r.b)) - min(r.r, min(r.g, r.b))) / max(m, 0.001);
  float bare = (1.0 - smoothstep(0.1, 0.28, spread)) * smoothstep(0.3, 0.5, m) * (1.0 - smoothstep(1.35, 1.7, m));
  if (bare <= 0.0) return c;
  // Metres to a pixel along the ground, roughly: patterns fade out before they get that fine.
  float px = max(fwidth(p.x), fwidth(p.y));
  float big = dayPatch(p / 95.0);
  float mid = dayPatch(p / 31.0 + 4.0);
  float fine = mix(dayPatch(p / 7.0 + 9.0), 0.5, smoothstep(2.0, 6.0, px));
  vec3 soil = mix(uSoil, uSoilDark, smoothstep(0.52, 0.6, big * 0.65 + mid * 0.35));
  soil = mix(soil, uSoilLight, smoothstep(0.6, 0.68, dayPatch(p / 60.0 + 11.0) * 0.6 + mid * 0.4) * 0.8);
  // Wind ripples on open sand.
  float w = p.x * 0.42 + p.y * 0.9 + 2.2 * sin(p.x * 0.05 + 1.3 * sin(p.y * 0.031));
  soil *= 1.0 + uRipple * (1.0 - smoothstep(0.7, 2.2, px)) * (0.055 * sin(w * 0.9)) * (1.0 - town);
  // Grass and scrub in tufts: thick here, thin there.
  float grow = smoothstep(0.62, 0.7, big * 0.2 + mid * 0.42 + fine * 0.38 + (uGrowth - 0.5) * 0.36);
  soil = mix(soil, uScrub * (0.86 + 0.28 * fine), grow * (1.0 - 0.75 * town));
  // Paving in big slabs, a slightly different grey each.
  vec2 slab = p / 9.0;
  float joint = max(smoothstep(0.96, 0.985, fract(slab.x)), smoothstep(0.96, 0.985, fract(slab.y))) * (1.0 - smoothstep(0.35, 0.9, px));
  float tone = mix(fract(sin(dot(mod(floor(slab), 64.0), vec2(12.99, 78.23))) * 437.5), 0.5, smoothstep(2.0, 6.0, px));
  vec3 pave = uPave * (0.93 + 0.12 * tone) * (1.0 - 0.16 * joint);
  float paved = smoothstep(0.34, 0.5, town + (mid - 0.5) * 0.3);
  vec3 g = mix(soil, pave, paved);
  // The map's own shading (contact shadows, grain) stays on top.
  return mix(c, g * clamp(m, 0.0, 1.12), bare);
}
`;

const lin = (h: number) => new THREE.Color(h);
/** Uniforms for DAY_GROUND_GLSL. ground: the flat colour the map paints bare land in. */
export function dayGroundUniforms(city: CityId, ground: number) {
  const d = DAY_LOOK[city];
  return {
    uGroundPaint: { value: lin(ground) },
    uSoil: { value: lin(d.soil) },
    uSoilDark: { value: lin(d.soilDark) },
    uSoilLight: { value: lin(d.soilLight) },
    uScrub: { value: lin(d.scrub) },
    uPave: { value: lin(d.pave) },
    uGrowth: { value: d.growth },
    uRipple: { value: city === "dubai" ? 1 : 0 },
  };
}
