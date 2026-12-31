// High-performance streamed 3D city renderer:
// - Worker-painted 512x512 per-tile ground & night street-light maps (1 quad/tile, zero Z-fighting, baked drop-shadows)
// - Native RepeatWrapping photographic facades + city-authentic palettes + base AO
// - 17 bespoke multi-coloured 3D landmarks (Burj Khalifa, Burj Al Arab, Ain Dubai, Atlantis, Museum of the Future,
//   Cayan Twist, Vidhana Soudha, High Court, Chinnaswamy Cricket Stadium, India Gate, Rashtrapati Bhavan,
//   Parliament House, Connaught Place, Jama Masjid, Red Fort, Humayun's Tomb, Spire Towers)
// - Flowering Gulmohar/Jacaranda canopy in Bengaluru, instanced superyachts in Dubai, 1-draw-call clouds.
import * as THREE from "three";
import { createTreePrototypes } from "./trees";
import { boardingPassTexture, cloudAtlasTexture } from "./procedural";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { ATMOS_GLSL, SHORE_GLSL, WATER_GLSL, captureSky, createAtmosphere, createBuildingMaterial, createWaterMaterial, withAtmosphere, type Atmosphere } from "./look";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { FXAAShader } from "three/examples/jsm/shaders/FXAAShader.js";
import { DAY_GROUND_GLSL, DAY_LOOK, dayAmount, dayGroundUniforms, paintLook, patchSky, realLight, tuneDaySky } from "./day";
import { thermalCore } from "./glider";
import { launchPoint } from "./pilot";
import type { City, CityId, CityLandmark } from "./citydata";
import { decodeTile, TILE_SIZE } from "./tileformat";
import { buildTileGeometry, waterPaints, type BuiltTileData, type TileLod } from "./tile-geom";
import { loadBridgeNet, type BridgeNetIndex } from "./bridges";
import { createTraffic } from "./traffic";
import { createBoats } from "./boats";
import { unpackLanes } from "./lanes";
import { paintFacades, paintRipples, paintRooms } from "./facade-paint";
import { loadLandmarkModels } from "./landmarks";
import { cityMirrorGlsl, createCityTop } from "./citytop";
import { loadSkyline } from "./skyline";
import { NIGHT_ROAD_PAINT } from "./tile-geom";
import type { SkyState } from "./skytime";
import type { WorkerMessageIn, WorkerResponse } from "./tile-worker";

// Sun, haze and water per city: a low golden sun so towers throw long shadows
// and glass catches the light.
const LOOK: Record<
  CityId,
  {
    sun: [number, number]; // elevation, azimuth (degrees)
    groundDay: number;
    fog: number; // haze density at sea level, per metre
    falloff: number; // haze thins with height, per metre
    water: number;
    waterNight: number;
    turbidity: number;
    rayleigh: number;
    mie: number;
    /** Sunlight colour (defaults to a low golden sun). */
    sunColor?: number;
  }
> = {
  // Dubai: a clear mid-afternoon sun over pale sand, and the Gulf's shallow turquoise.
  dubai: { sun: [30, 250], groundDay: 0xd9c49c, fog: 0.00006, falloff: 0.0009, water: 0x1a8b94, waterNight: 0x0c2a3e, turbidity: 2.6, rayleigh: 1.4, mie: 0.004, sunColor: 0xffdcb4 },
  bengaluru: { sun: [17, 235], groundDay: 0x9e947c, fog: 0.000052, falloff: 0.0011, water: 0x2c4f48, waterNight: 0x0b1c2c, turbidity: 2.6, rayleigh: 1.9, mie: 0.004 },
  delhi: { sun: [13, 228], groundDay: 0xb8a585, fog: 0.00007, falloff: 0.0010, water: 0x3a5550, waterNight: 0x0c1f2c, turbidity: 4.5, rayleigh: 1.3, mie: 0.006 },
};

const TILE_NIGHT_GLOW = 1.1;
const BRIDGE_GLOW = 0.075;
/** Tint of the painted ground after sunset: darker than the buildings that stand on it, never black. */
const NIGHT_GROUND = 0xb4b8c4;
const nightGround = (day: number) => new THREE.Color(day).multiply(new THREE.Color(NIGHT_GROUND)).getHex();
/** Night haze: Dubai's air is clear, Delhi's thick with smog, Bengaluru's in between. */
const NIGHT_HAZE: Record<CityId, number> = { dubai: 1.1, delhi: 1.6, bengaluru: 1.3 };

function seeded(seed: number) {
  let s = (Math.abs(seed) % 2147483646) || 1;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/**
 * Each city's night sky. Overhead it is deep blue; low down the city's own light
 * lifts the haze into a dome: Dubai's clear amber over the desert, Delhi's thick
 * smoggy orange that swallows most stars, Bengaluru's cooler violet with a warm rim.
 */
export const NIGHT_SKY: Record<CityId, { zenith: [number, number, number]; mid: [number, number, number]; dome: [number, number, number]; rim: [number, number, number]; domeH: number; stars: number; below: [number, number, number] }> = {
  dubai: { zenith: [0.004, 0.007, 0.022], mid: [0.012, 0.018, 0.045], dome: [0.095, 0.052, 0.022], rim: [0.15, 0.085, 0.035], domeH: 11.0, stars: 1, below: [0.03, 0.022, 0.018] },
  delhi: { zenith: [0.006, 0.007, 0.018], mid: [0.022, 0.018, 0.03], dome: [0.09, 0.048, 0.02], rim: [0.12, 0.064, 0.03], domeH: 7.0, stars: 0.35, below: [0.035, 0.025, 0.02] },
  bengaluru: { zenith: [0.005, 0.006, 0.022], mid: [0.020, 0.018, 0.052], dome: [0.07, 0.042, 0.06], rim: [0.13, 0.08, 0.05], domeH: 8.0, stars: 0.7, below: [0.028, 0.022, 0.026] },
};

type Rgb = [number, number, number];
/**
 * The blue hour, the half hour or so after the sun has gone: a deep blue sky that
 * is still lighter than the buildings, with the last colour low in the west.
 * Dubai's is clear and golden, Delhi's a thick dusty orange, Bengaluru's violet.
 */
const DUSK_SKY: Record<CityId, { zenith: Rgb; mid: Rgb; low: Rgb; west: Rgb }> = {
  dubai: { zenith: [0.022, 0.05, 0.15], mid: [0.07, 0.115, 0.26], low: [0.17, 0.17, 0.27], west: [0.95, 0.4, 0.13] },
  delhi: { zenith: [0.03, 0.05, 0.115], mid: [0.1, 0.11, 0.17], low: [0.28, 0.19, 0.15], west: [0.95, 0.38, 0.1] },
  bengaluru: { zenith: [0.026, 0.045, 0.15], mid: [0.085, 0.095, 0.26], low: [0.23, 0.16, 0.27], west: [0.92, 0.34, 0.2] },
};
/**
 * What the buildings are lit by after sunset, and the city's own lamps. Dubai:
 * bright, cool white offices, gold homes, rooflines traced in light. Delhi: sodium
 * amber off the streets, tube-lit homes, few lit crowns. Bengaluru: cool white tech
 * floors over warm homes, a violet sky, a lit roofline here and there.
 * share: tube-lit homes, lit crowns, lit corners, walls washed by lamps.
 */
const NIGHT_CITY: Record<CityId, { sky: Rgb; moon: Rgb; bounce: Rgb; homeA: Rgb; homeB: Rgb; officeA: Rgb; officeB: Rgb; crownA: Rgb; crownB: Rgb; share: [number, number, number, number] }> = {
  dubai: { sky: [0.034, 0.05, 0.095], moon: [0.05, 0.07, 0.125], bounce: [0.26, 0.16, 0.075], homeA: [1, 0.56, 0.24], homeB: [1, 0.76, 0.46], officeA: [0.84, 0.94, 1], officeB: [1, 0.8, 0.5], crownA: [0.85, 0.94, 1], crownB: [1, 0.76, 0.42], share: [0.06, 0.32, 0.16, 0.4] },
  delhi: { sky: [0.045, 0.05, 0.085], moon: [0.05, 0.06, 0.09], bounce: [0.36, 0.18, 0.06], homeA: [1, 0.52, 0.2], homeB: [1, 0.74, 0.42], officeA: [0.86, 0.95, 1], officeB: [1, 0.8, 0.54], crownA: [1, 0.72, 0.36], crownB: [1, 0.86, 0.62], share: [0.24, 0.2, 0.05, 0.4] },
  bengaluru: { sky: [0.042, 0.044, 0.11], moon: [0.052, 0.062, 0.12], bounce: [0.27, 0.16, 0.09], homeA: [1, 0.55, 0.26], homeB: [1, 0.78, 0.5], officeA: [0.78, 0.92, 1], officeB: [0.95, 0.95, 0.88], crownA: [0.72, 0.88, 1], crownB: [1, 0.78, 0.48], share: [0.14, 0.3, 0.1, 0.35] },
};
/** How much more light the sky gives while the blue hour lasts. */
const DUSK_FILL: Record<CityId, { sky: Rgb; after: Rgb }> = {
  dubai: { sky: [0.06, 0.1, 0.21], after: [0.34, 0.15, 0.07] },
  delhi: { sky: [0.09, 0.095, 0.14], after: [0.34, 0.14, 0.055] },
  bengaluru: { sky: [0.07, 0.085, 0.195], after: [0.32, 0.13, 0.09] },
};

function createNightSky(moonDir: THREE.Vector3, cityId: CityId = "dubai") {
  const ds = DUSK_SKY[cityId];
  const ns = NIGHT_SKY[cityId];
  const v3 = (a: [number, number, number]) => new THREE.Vector3(...a);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      moon: { value: moonDir.clone().normalize() },
      uZenith: { value: v3(ns.zenith) },
      uMid: { value: v3(ns.mid) },
      uDome: { value: v3(ns.dome) },
      uRim: { value: v3(ns.rim) },
      uDomeH: { value: ns.domeH },
      uBelow: { value: v3(ns.below) },
      uDusk: { value: 0 },
      uWestDir: { value: new THREE.Vector3(-1, 0, 0) },
      uDZenith: { value: v3(ds.zenith) },
      uDMid: { value: v3(ds.mid) },
      uDLow: { value: v3(ds.low) },
      uDWest: { value: v3(ds.west) },
    },
    vertexShader: "varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform vec3 moon; uniform vec3 uZenith; uniform vec3 uMid; uniform vec3 uDome; uniform vec3 uRim; uniform float uDomeH; uniform vec3 uBelow; varying vec3 vDir;
      uniform float uDusk; uniform vec3 uWestDir; uniform vec3 uDZenith; uniform vec3 uDMid; uniform vec3 uDLow; uniform vec3 uDWest;
      void main(){
        float h = max(vDir.y, 0.0);
        vec3 c = mix(uMid, uZenith, smoothstep(0.08, 0.75, h));
        // The city's light, scattered back by the haze: brightest right on the horizon.
        c += uDome * exp(-h * uDomeH);
        c += uRim * exp(-h * uDomeH * 4.0) * 0.6;
        if (uDusk > 0.0) {
          // The blue hour: blue overhead, paler low down, the last of the sun in the west.
          vec3 d = mix(uDMid, uDZenith, smoothstep(0.05, 0.7, h));
          d = mix(d, uDLow, exp(-h * 9.0) * 0.85);
          float w = dot(normalize(vec3(vDir.x, 0.0, vDir.z) + 1e-5), uWestDir) * 0.5 + 0.5;
          d += uDWest * pow(w, 4.0) * exp(-h * mix(10.0, 6.0, w)) * (0.25 + 0.75 * uDusk);
          c = mix(c, d, uDusk);
        }
        float m = max(dot(vDir, moon), 0.0);
        c += vec3(0.95, 0.95, 1.0) * pow(m, 1400.0) * 9.0;  // the disc
        c += vec3(0.30, 0.34, 0.48) * pow(m, 24.0) * 0.22;  // the halo
        if (vDir.y < 0.0) c = mix(c, mix(uBelow, uDMid * 0.35, uDusk), smoothstep(0.0, 0.1, -vDir.y));
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(14000, 40, 20), material);
  const stars = new THREE.BufferGeometry();
  const pts: number[] = [];
  const sizes: number[] = [];
  const rand = seeded(3);
  const starCount = Math.round(1800 * ns.stars);
  for (let i = 0; i < starCount; i++) {
    const y = 0.08 + rand() * 0.92;
    const a = rand() * Math.PI * 2;
    const r = Math.sqrt(1 - y * y);
    pts.push(Math.cos(a) * r * 13000, y * 13000, Math.sin(a) * r * 13000);
    sizes.push(rand() < 0.08 ? 2.6 : 1.2 + rand() * 0.8);
  }
  stars.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  stars.setAttribute("size", new THREE.Float32BufferAttribute(sizes, 1));
  const starMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDusk: material.uniforms.uDusk },
    vertexShader: `attribute float size; varying float vH; void main(){ vH = normalize(position).y; gl_PointSize = size; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uDusk; varying float vH; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, d) * smoothstep(0.05, 0.35, vH) * (1.0 - uDusk); gl_FragColor = vec4(vec3(0.85, 0.9, 1.0), a); }`,
  });
  const starField = new THREE.Points(stars, starMat);
  const group = new THREE.Group();
  group.add(dome, starField);
  return {
    group,
    /** How much of the blue hour is left (1 just after sunset, 0 at night), and the bearing the sun went down on. */
    setDusk(amount: number, west: THREE.Vector3) {
      material.uniforms.uDusk.value = amount;
      material.uniforms.uWestDir.value.set(west.x, 0, west.z).normalize();
    },
    dispose: () => [dome.geometry, material, stars, starMat].forEach((d) => d.dispose()),
  };
}

let glowTex: THREE.CanvasTexture | null = null;
function softCircleTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, "rgba(255,255,255,1)");
  grad.addColorStop(0.5, "rgba(255,255,255,0.65)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

/** Paint vertex colors onto a BufferGeometry and convert to non-indexed for single-draw-call merging. */
function coloredPart(geo: THREE.BufferGeometry, hex: number): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  if (g.attributes.uv) g.deleteAttribute("uv");
  const count = g.attributes.position.count;
  const col = new Float32Array(count * 3);
  const c = new THREE.Color(hex);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < count; i++) {
    // Subtle ground-contact shading near y=0
    const y = pos.getY(i);
    const ao = y < 12 ? 0.68 + 0.32 * Math.max(0, y / 12) : 1.0;
    col[i * 3] = c.r * ao;
    col[i * 3 + 1] = c.g * ao;
    col[i * 3 + 2] = c.b * ao;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}

/**
 * Builds bespoke, multi-coloured 3D architectural sculptures for all 21 landmarks across
 * Dubai, Bengaluru, and Delhi so each city is unmistakably recognizable on sight!
 */
function buildLandmarks(landmarks: CityLandmark[], atmo: Atmosphere, modelled: Set<string> | undefined, groundAt: (x: number, z: number) => number) {
  const uNight = atmo.uNight;
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const beacons: THREE.Sprite[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  const beaconMat = keep(
    new THREE.SpriteMaterial({
      map: softCircleTexture(),
      color: 0xff3b1f,
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );

  function addBeacon(lm: CityLandmark, h: number) {
    const sp = new THREE.Sprite(beaconMat);
    sp.position.set(lm.x, groundAt(lm.x, lm.z) + h + 6, lm.z);
    sp.scale.set(20, 20, 1);
    group.add(sp);
    beacons.push(sp);
  }

  for (const lm of landmarks) {
    const parts: THREE.BufferGeometry[] = [];
    const h = lm.height;
    const r = lm.radius;
    const add = (geo: THREE.BufferGeometry, color = lm.color) => parts.push(coloredPart(geo, color));

    if (lm.kind === "burj") {
      // Burj Khalifa (828 m): gleaming Y-shaped 12-tier spiralling setbacks + chrome needle spire
      const tiers = 12;
      for (let t = 0; t < tiers; t++) {
        const frac = t / tiers;
        const th = (h * 0.76) / tiers;
        const y = frac * h * 0.76;
        const cr = r * 0.28 * (1 - frac * 0.76);
        add(new THREE.CylinderGeometry(cr * 0.92, cr, th, 9).translate(0, y + th / 2, 0), 0xd8e6f2);
        for (let w = 0; w < 3; w++) {
          const wingMax = 0.96 - ((w * 0.22 + t * 0.05) % 0.88);
          if (frac > wingMax) continue;
          const a = (w * Math.PI * 2) / 3 + 0.35;
          const wl = r * (0.95 - frac * 0.76);
          const ww = Math.max(4.5, cr * 0.88);
          add(new THREE.BoxGeometry(ww, th, wl).translate(0, y + th / 2, wl * 0.45).rotateY(a), t % 2 ? 0xc6daec : 0xdde9f5);
        }
      }
      add(new THREE.CylinderGeometry(0.7, r * 0.08, h * 0.26, 8).translate(0, h * 0.87, 0), 0xf0f6fc);
    } else if (lm.kind === "sail") {
      // Burj Al Arab (321 m): sandy island + billowing white sail + royal-blue atrium + helipad!
      add(new THREE.CylinderGeometry(r * 1.35, r * 1.5, 4, 18).translate(0, 2, 0), 0xe8d8b4);
      const segs = 9;
      for (let i = 0; i < segs; i++) {
        const f = i / segs;
        const sh = (h * 0.84) / segs;
        const belly = Math.sin(f * Math.PI * 0.92 + 0.12) * r * 0.95 + r * 0.22;
        const width = r * 0.52 * (1 - f * 0.52);
        add(new THREE.BoxGeometry(width, sh, belly).translate(0, 4 + f * h * 0.84 + sh / 2, belly * 0.18), 0xfaf8f2);
        add(new THREE.BoxGeometry(width * 0.55, sh * 0.9, belly * 0.35).translate(0, 4 + f * h * 0.84 + sh / 2, -belly * 0.25), 0x2d6da8);
      }
      // Spine mast + Skyview restaurant bar + green helipad disc
      add(new THREE.CylinderGeometry(1.0, 3.4, h, 8).translate(0, h / 2, -r * 0.28), 0xffffff);
      add(new THREE.BoxGeometry(r * 1.15, 7, 12).translate(0, h * 0.62, -r * 0.05), 0xe6eef6);
      add(new THREE.CylinderGeometry(13, 13, 2.5, 18).translate(0, h * 0.66, r * 0.62), 0x2a8c5a);
    } else if (lm.kind === "wheel") {
      // Ain Dubai (250 m): giant white observation wheel + 4 A-frame support legs + rim capsules!
      const hubY = h * 0.54;
      const wheelR = h * 0.45;
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const leg = new THREE.CylinderGeometry(1.6, 2.4, hubY * 1.08, 6);
          leg.translate(0, hubY / 2, 0);
          leg.rotateZ(sx * -0.22);
          leg.rotateX(sz * 0.14);
          leg.translate(sx * hubY * 0.11, 0, sz * hubY * 0.07);
          add(leg, 0xf6f6f2);
        }
      }
      add(new THREE.TorusGeometry(wheelR, 3.2, 8, 36).translate(0, hubY, 0), 0xffffff);
      add(new THREE.CylinderGeometry(6, 6, 14, 12).rotateX(Math.PI / 2).translate(0, hubY, 0), 0xeaeef2);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI;
        add(new THREE.CylinderGeometry(0.65, 0.65, wheelR * 2, 4).rotateZ(a).translate(0, hubY, 0), 0xdce4ec);
      }
    } else if (lm.kind === "atlantis") {
      // Atlantis The Palm: twin coral-rose stepped towers + grand Arabian keyhole bridge arch!
      const archW = r * 0.55;
      const wingW = r * 0.65;
      // Left & right stepped coral wings
      for (const side of [-1, 1]) {
        add(new THREE.BoxGeometry(wingW, h * 0.72, 26).translate(side * (archW * 0.5 + wingW * 0.45), h * 0.36, 0), 0xe6ac92);
        add(new THREE.BoxGeometry(wingW * 0.6, h * 0.92, 22).translate(side * (archW * 0.5 + wingW * 0.22), h * 0.46, 0), 0xebbaa2);
        add(new THREE.ConeGeometry(7, 18, 8).translate(side * (archW * 0.5 + wingW * 0.22), h * 0.92 + 9, 0), 0x2b8c96);
      }
      // Upper bridge spanning the open keyhole arch
      add(new THREE.BoxGeometry(archW + 16, h * 0.32, 24).translate(0, h * 0.76, 0), 0xeec2ac);
      add(new THREE.CylinderGeometry(9, 10, 16, 10).translate(0, h * 0.95, 0), 0xe6ac92);
      add(new THREE.ConeGeometry(8, 16, 10).translate(0, h * 1.08, 0), 0x2b8c96);
    } else if (lm.kind === "torus") {
      // Museum of the Future (78 m): emerald green mound + gleaming stainless-steel elliptical torus!
      add(new THREE.CylinderGeometry(r * 0.75, r * 1.25, 16, 20).scale(1.3, 1, 0.85).translate(0, 8, 0), 0x3b7a36);
      const torus = new THREE.TorusGeometry(h * 0.42, h * 0.16, 14, 32);
      torus.scale(1.38, 0.95, 0.52);
      torus.translate(0, 14 + h * 0.44, 0);
      add(torus, 0xe4ecf2);
    } else if (lm.kind === "twist") {
      // Cayan Tower (306 m): 18 stacked floor slabs twisting smoothly through 90 degrees!
      const slabs = 18;
      const sh = h / slabs;
      for (let i = 0; i < slabs; i++) {
        const f = i / slabs;
        add(
          new THREE.BoxGeometry(r * 1.35, sh * 0.96, r * 1.35)
            .rotateY(f * (Math.PI / 2))
            .translate(0, i * sh + sh / 2, 0),
          i % 2 ? 0xc2d5e6 : 0xd4e3f0,
        );
      }
    } else if (lm.kind === "vidhana") {
      // Vidhana Soudha (52 m): grand white Mysore granite palace + colonnade + 4 corner domes + gold Gopuram!
      const baseH = h * 0.52;
      add(new THREE.BoxGeometry(r * 1.9, baseH, r * 1.15).translate(0, baseH / 2, 0), 0xf2ece0);
      // Grand ceremonial eastern steps & portico
      add(new THREE.BoxGeometry(r * 0.75, baseH * 0.95, r * 0.35).translate(0, baseH * 0.48, r * 0.68), 0xfaf6ec);
      add(new THREE.BoxGeometry(r * 0.85, 5, r * 0.35).translate(0, 2.5, r * 0.95), 0xe6dfd0);
      // Central stepped Dravidian Gopuram dome + gold emblem finial
      add(new THREE.CylinderGeometry(r * 0.22, r * 0.26, h * 0.24, 12).translate(0, baseH + h * 0.12, r * 0.15), 0xf6f0e4);
      add(new THREE.SphereGeometry(r * 0.21, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, baseH + h * 0.24, r * 0.15), 0xfbf8f0);
      add(new THREE.ConeGeometry(3.2, 9, 8).translate(0, h + 3, r * 0.15), 0xe8b932);
      // Four corner domes
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          add(new THREE.CylinderGeometry(r * 0.1, r * 0.11, h * 0.16, 10).translate(sx * r * 0.78, baseH + h * 0.08, sz * r * 0.42), 0xf2ece0);
          add(new THREE.SphereGeometry(r * 0.1, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(sx * r * 0.78, baseH + h * 0.16, sz * r * 0.42), 0xfaf6ec);
        }
      }
    } else if (lm.kind === "highcourt") {
      // Attara Kacheri (Karnataka High Court): iconic Pompeian brick-red neoclassical colonnade!
      add(new THREE.BoxGeometry(r * 1.85, h * 0.82, r * 0.75).translate(0, h * 0.41, 0), 0xb83828);
      add(new THREE.BoxGeometry(r * 0.65, h, r * 0.88).translate(0, h * 0.5, 0), 0xc44230);
      add(new THREE.BoxGeometry(r * 1.9, 2.2, r * 0.8).translate(0, h * 0.84, 0), 0xf2ece2);
    } else if (lm.kind === "stadium") {
      // M. Chinnaswamy Cricket Stadium: emerald oval turf + 22-yard pitch + white roof ring + 4 floodlight towers!
      add(new THREE.CylinderGeometry(r * 0.78, r * 0.78, 1.2, 28).translate(0, 0.8, 0), 0x288236);
      add(new THREE.BoxGeometry(4.5, 1.4, 22).translate(0, 0.9, 0), 0xd8c396); // 22-yard cricket pitch!
      const stands = new THREE.CylinderGeometry(r * 1.02, r * 0.84, h * 0.52, 28, 1, true);
      stands.translate(0, h * 0.26, 0);
      add(stands, 0xd8d4cc);
      const roofRing = new THREE.TorusGeometry(r * 0.93, r * 0.14, 6, 28);
      roofRing.rotateX(Math.PI / 2);
      roofRing.scale(1, 1, 0.35);
      roofRing.translate(0, h * 0.54, 0);
      add(roofRing, 0xf7f5f0);
      // 4 iconic tall floodlight towers
      for (const a of [0.78, 2.35, 3.92, 5.5]) {
        const fx = Math.cos(a) * r * 1.06;
        const fz = Math.sin(a) * r * 1.06;
        add(new THREE.CylinderGeometry(0.9, 1.8, h * 1.35, 6).translate(fx, h * 0.675, fz), 0xdde2e8);
        add(new THREE.BoxGeometry(9, 6, 2.5).rotateY(-a + Math.PI / 2).translate(fx, h * 1.35, fz), 0xfffbe8);
      }
    } else if (lm.kind === "indiagate") {
      // India Gate (44 m) + Ceremonial Chhatri Canopy in warm Bharatpur ochre-red sandstone!
      const w = r * 1.45;
      const d = r * 0.58;
      const archH = h * 0.62;
      // Plinth
      add(new THREE.BoxGeometry(d * 1.6, 2.5, w * 1.3).translate(0, 1.25, 0), 0xc67c4e);
      // The arch itself: one extruded face with a round-headed opening, so it reads
      // as a gate from any side (the path runs east-west, through it).
      const archW = w * 0.36;
      const shape = new THREE.Shape();
      shape.moveTo(-w / 2, 0);
      shape.lineTo(w / 2, 0);
      shape.lineTo(w / 2, h * 0.78);
      shape.lineTo(-w / 2, h * 0.78);
      shape.closePath();
      const hole = new THREE.Path();
      hole.moveTo(-archW / 2, 0);
      hole.lineTo(archW / 2, 0);
      hole.lineTo(archW / 2, archH - archW / 2);
      hole.absarc(0, archH - archW / 2, archW / 2, 0, Math.PI, false);
      hole.lineTo(-archW / 2, 0);
      shape.holes.push(hole);
      const arch = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 14 });
      arch.translate(0, 2.5, -d / 2).rotateY(Math.PI / 2);
      add(arch, 0xd99660);
      // Cornice and the stepped attic above.
      add(new THREE.BoxGeometry(d * 1.12, h * 0.05, w * 1.05).translate(0, 2.5 + h * 0.8, 0), 0xc98452);
      add(new THREE.BoxGeometry(d * 0.86, h * 0.12, w * 0.78).translate(0, 2.5 + h * 0.88, 0), 0xde9e68);
      add(new THREE.BoxGeometry(d * 0.6, h * 0.06, w * 0.5).translate(0, 2.5 + h * 0.97, 0), 0xc98452);
      // Sandstone Canopy 150 m east on the axis
      add(new THREE.CylinderGeometry(9, 11, 3, 12).translate(145, 1.5, 0), 0xc67c4e);
      for (const a of [0.8, 2.35, 3.92, 5.5]) {
        add(new THREE.CylinderGeometry(0.7, 0.8, 14, 6).translate(145 + Math.cos(a) * 6, 8.5, Math.sin(a) * 6), 0xd99660);
      }
      add(new THREE.SphereGeometry(7.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(145, 15.5, 0), 0xde9e68);
    } else if (lm.kind === "rashtrapati") {
      // Rashtrapati Bhavan + Raisina Hill podium + iconic dark copper Lutyens dome!
      const baseH = h * 0.42;
      add(new THREE.BoxGeometry(r * 1.5, 6, r * 1.8).translate(0, 3, 0), 0xb85c42); // red sandstone podium
      add(new THREE.BoxGeometry(r * 1.25, baseH, r * 1.55).translate(0, 6 + baseH / 2, 0), 0xe2be96); // cream sandstone colonnade
      // Drum + dark copper-patina Lutyens dome!
      add(new THREE.CylinderGeometry(r * 0.22, r * 0.24, h * 0.24, 16).translate(0, 6 + baseH + h * 0.12, 0), 0xd99664);
      add(new THREE.SphereGeometry(r * 0.22, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 6 + baseH + h * 0.24, 0), 0x3b4846);
      // North & South Secretariat flank domes
      for (const sz of [-1, 1]) {
        add(new THREE.BoxGeometry(r * 0.95, baseH * 0.85, r * 0.55).translate(r * 1.15, 3 + baseH * 0.42, sz * r * 0.95), 0xd99664);
        add(new THREE.SphereGeometry(r * 0.13, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(r * 1.15, 3 + baseH * 0.85, sz * r * 0.95), 0xc46b4c);
      }
    } else if (lm.kind === "parliament") {
      // Sansad Bhavan (Parliament House): iconic circular colonnaded sandstone drum!
      add(new THREE.CylinderGeometry(r, r * 1.03, 4, 32).translate(0, 2, 0), 0xb85c42);
      add(new THREE.CylinderGeometry(r * 0.95, r * 0.95, h * 0.72, 32).translate(0, 4 + h * 0.36, 0), 0xe6c69e);
      add(new THREE.CylinderGeometry(r * 0.32, r * 0.34, h * 0.28, 20).translate(0, 4 + h * 0.72, 0), 0xd69464);
    } else if (lm.kind === "connaught") {
      // Connaught Place: concentric crisp-white Georgian colonnade rings + Central Park + Tricolour flag!
      add(new THREE.CylinderGeometry(r * 0.58, r * 0.58, 1.2, 32).translate(0, 0.8, 0), 0x337832);
      for (const ringR of [r * 0.72, r * 0.98]) {
        const ring = new THREE.TorusGeometry(ringR, 11, 6, 36);
        ring.rotateX(Math.PI / 2);
        ring.scale(1, 1, 1.2);
        ring.translate(0, 11, 0);
        add(ring, 0xf7f4ec);
      }
      // 60 m Central Park flagpole + Tricolour
      add(new THREE.CylinderGeometry(0.45, 0.8, 60, 6).translate(0, 30, 0), 0xe0e4e8);
      add(new THREE.BoxGeometry(16, 3.5, 0.8).translate(8, 57, 0), 0xff671f);
      add(new THREE.BoxGeometry(16, 3.5, 0.8).translate(8, 53.5, 0), 0xffffff);
      add(new THREE.BoxGeometry(16, 3.5, 0.8).translate(8, 50, 0), 0x046a38);
    } else if (lm.kind === "mosque") {
      // Jama Masjid: red-sandstone shahi courtyard + 3 white-marble onion domes + twin 44 m minarets!
      add(new THREE.BoxGeometry(r * 1.6, 5, r * 1.6).translate(0, 2.5, 0), 0xb84836);
      add(new THREE.BoxGeometry(r * 1.2, h * 0.45, r * 0.45).translate(0, 5 + h * 0.225, -r * 0.45), 0xc4523e);
      for (const [ox, sc] of [[0, 1.0], [-r * 0.36, 0.72], [r * 0.36, 0.72]] as const) {
        add(new THREE.SphereGeometry(r * 0.18 * sc, 14, 10).scale(1, 1.25, 1).translate(ox, 5 + h * 0.5 + r * 0.14 * sc, -r * 0.45), 0xfaf8f2);
      }
      for (const sx of [-1, 1]) {
        add(new THREE.CylinderGeometry(2.2, 3.2, h, 10).translate(sx * r * 0.58, h / 2, -r * 0.45), 0xc85842);
        add(new THREE.SphereGeometry(2.8, 8, 8).translate(sx * r * 0.58, h + 1.5, -r * 0.45), 0xfaf8f2);
      }
    } else if (lm.kind === "redfort") {
      // Red Fort (Lal Qila): long crimson-red sandstone ramparts + octagonal bastions + marble chhatris!
      add(new THREE.BoxGeometry(r * 0.36, h * 0.72, r * 2.1).translate(0, h * 0.36, 0), 0xa8382a);
      add(new THREE.BoxGeometry(r * 0.48, h * 0.92, r * 0.55).translate(r * 0.08, h * 0.46, 0), 0xb64232);
      for (const sz of [-1, 1]) {
        add(new THREE.CylinderGeometry(r * 0.16, r * 0.18, h * 0.88, 10).translate(r * 0.14, h * 0.44, sz * r * 0.34), 0xb64232);
        add(new THREE.SphereGeometry(r * 0.14, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2).translate(r * 0.14, h * 0.9, sz * r * 0.34), 0xfaf8f2);
      }
    } else if (lm.kind === "tomb") {
      // Humayun's Tomb: red-sandstone charbagh mausoleum + gleaming white-marble Persian double dome!
      add(new THREE.BoxGeometry(r * 1.6, 6, r * 1.6).translate(0, 3, 0), 0xc46046);
      add(new THREE.BoxGeometry(r * 0.95, h * 0.48, r * 0.95).translate(0, 6 + h * 0.24, 0), 0xc85c42);
      add(new THREE.CylinderGeometry(r * 0.24, r * 0.25, h * 0.18, 14).translate(0, 6 + h * 0.54, 0), 0xd89668);
      add(new THREE.SphereGeometry(r * 0.25, 16, 12).scale(1, 1.15, 1).translate(0, 6 + h * 0.72, 0), 0xfbf9f4);
    } else if (lm.kind === "frame") {
      // Dubai Frame: two legs, a bridge across the top and a low gallery at the foot
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(9, h, 15).translate(sx * (r - 4.5), h / 2, 0));
      add(new THREE.BoxGeometry(r * 2, 10.5, 15).translate(0, h - 5.25, 0));
      add(new THREE.BoxGeometry(r * 2, 8, 15).translate(0, 4, 0));
    } else if (lm.kind === "twin") {
      // Emirates Towers: two triangular towers and the Boulevard between them
      for (const sx of [-1, 1]) add(new THREE.CylinderGeometry(r * 0.08, r * 0.5, h, 3).translate(sx * r, h / 2, 0));
      add(new THREE.BoxGeometry(r * 2, 10, 30).translate(0, 5, 0));
    } else if (lm.kind === "block") {
      // A long four-storey range with a domed tower in the middle
      const d = lm.depth ?? r * 0.3;
      add(new THREE.BoxGeometry(r * 2, h * 0.42, d * 2).translate(0, h * 0.21, 0), lm.color);
      add(new THREE.BoxGeometry(26, h * 0.2, 26).translate(0, h * 0.52, 0), lm.color);
      add(new THREE.SphereGeometry(11, 16, 10).translate(0, h * 0.75, 0), lm.color);
    } else {
      // Landmark Spire Tower
      add(new THREE.BoxGeometry(r * 1.3, h * 0.55, r * 1.3).translate(0, h * 0.275, 0), lm.color);
      add(new THREE.BoxGeometry(r * 0.95, h * 0.28, r * 0.95).translate(0, h * 0.69, 0), lm.color);
      add(new THREE.CylinderGeometry(0.6, r * 0.22, h * 0.2, 8).translate(0, h * 0.9, 0), 0xf0f4f8);
    }

    const merged = modelled?.has(lm.name) ? null : mergeGeometries(parts, false);
    parts.forEach((g) => g.dispose());
    if (!merged) {
      if (modelled?.has(lm.name) && h >= 95 && lm.kind !== "frame" && lm.kind !== "twin") addBeacon(lm, h);
      continue;
    }
    keep(merged);

    const supertall = lm.kind === "burj" || lm.kind === "sail" || lm.kind === "wheel";
    const glassy = lm.kind === "burj" || lm.kind === "spire" || lm.kind === "twist" || lm.kind === "torus";
    const mat = keep(
      withAtmosphere(
        new THREE.MeshStandardMaterial({ vertexColors: true, roughness: glassy ? 0.16 : 0.7, metalness: glassy ? 0.75 : 0.04 }),
        atmo,
        `landmark-${glassy ? "glass" : "stone"}-${supertall ? 1 : 0}`,
        (shader) => {
          shader.uniforms.uNight = uNight;
          shader.vertexShader = shader.vertexShader
            .replace("#include <common>", "#include <common>\nvarying vec3 vLmPos;")
            .replace("#include <begin_vertex>", "#include <begin_vertex>\nvLmPos = position;");
          shader.fragmentShader = shader.fragmentShader
            .replace("#include <common>", "#include <common>\nuniform float uNight;\nvarying vec3 vLmPos;")
            .replace(
              "#include <emissivemap_fragment>",
              `#include <emissivemap_fragment>
              if (uNight > 0.01) {
                float band = smoothstep(0.50, 0.92, sin(vLmPos.y * 0.45));
                vec3 accent = ${glassy ? "vec3(0.80, 0.90, 1.0)" : "vec3(1.0, 0.78, 0.45)"};
                totalEmissiveRadiance += accent * (0.12 + band * 0.3) * uNight;
              }`,
            );
        },
        true,
      ),
    );

    const mesh = new THREE.Mesh(merged, mat);
    mesh.position.set(lm.x, groundAt(lm.x, lm.z), lm.z);
    if (lm.yaw) mesh.rotation.y = lm.yaw;
    group.add(mesh);

    if (h >= 95 && lm.kind !== "frame" && lm.kind !== "twin") addBeacon(lm, h);
  }

  return { group, beacons, dispose: () => disposables.forEach((d) => d.dispose()) };
}

/** Fallback distant land skirt outside the streamed tile ring so the horizon is seamless. */
/** One texel per tile: 255 where a streamed tile's own painted ground is down. */
interface TileGroundMask {
  tex: THREE.DataTexture;
  set(tx: number, tz: number, on: boolean): void;
}

function createTileGroundMask(index: City["index"]): TileGroundMask {
  const cols = index.maxTx - index.minTx + 1;
  const rows = index.maxTz - index.minTz + 1;
  const data = new Uint8Array(cols * rows);
  const tex = new THREE.DataTexture(data, cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  tex.userData = { minTx: index.minTx, minTz: index.minTz, cols, rows };
  return {
    tex,
    set(tx, tz, on) {
      const x = tx - index.minTx;
      const z = tz - index.minTz;
      if (x < 0 || z < 0 || x >= cols || z >= rows) return;
      const v = on ? 255 : 0;
      if (data[z * cols + x] === v) return;
      data[z * cols + x] = v;
      tex.needsUpdate = true;
    },
  };
}

function createBaseGround(city: City, night: boolean, atmo: Atmosphere, tileMask: TileGroundMask | null, tileSize: number, overviewUrl?: string, mapDir?: string) {
  const look = LOOK[city.data.id];
  // The far city's lights at night, read from the city map (roads bright, blocks
  // a shade lighter than open land, water blue): past the streamed tiles the
  // whole city lies out to the horizon as a carpet of street light.
  const carpet = {
    uNightMap: { value: new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1) as THREE.Texture },
    uNightRect: { value: new THREE.Vector4(0, 0, 1, 1) },
    uCarpetOn: { value: 0 },
    uRoadMajor: { value: new THREE.Color() },
    uRoadMinor: { value: new THREE.Color() },
  };
  {
    const paint = NIGHT_ROAD_PAINT[city.data.id];
    carpet.uRoadMajor.value.setRGB(paint.major[0] / 255, paint.major[1] / 255, paint.major[2] / 255, THREE.SRGBColorSpace);
    carpet.uRoadMinor.value.setRGB(paint.minor[0] / 255, paint.minor[1] / 255, paint.minor[2] / 255, THREE.SRGBColorSpace);
    carpet.uNightMap.value.needsUpdate = true;
  }
  const [hx, hz] = city.data.half;
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  let alphaMap: THREE.DataTexture | null = null;
  if (city.sea) {
    const { cols, rows, mask } = city.sea;
    // The land/sea picture is kept small: the full 10 m mask of a whole city is
    // larger than a phone will hold (Safari drops a canvas past 16.7 million
    // pixels, leaving every bit of land past the streamed tiles as sea). Every
    // 2 x 2 (or more) cells become one, land only if all of them are land, so
    // the base never pokes out past a tile's own coastline.
    const step = Math.max(2, Math.ceil(Math.max(cols, rows) / 4096));
    const w = Math.ceil(cols / step);
    const h = Math.ceil(rows / step);
    const land = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let all = 1;
        for (let dy = 0; dy < step && all; dy++) {
          const r = Math.min(rows - 1, y * step + dy);
          for (let dx = 0; dx < step; dx++) {
            if (mask[r * cols + Math.min(cols - 1, x * step + dx)]) {
              all = 0;
              break;
            }
          }
        }
        land[y * w + x] = all;
      }
    }
    // A light 3 x 3 blur: the coast is a soft gradient the land fades along,
    // not a staircase that sparkles in the distance.
    const px = new Uint8Array(w * h * 2);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sum = 0;
        for (let dy = -1; dy <= 1; dy++) {
          const yy = Math.max(0, Math.min(h - 1, y + dy)) * w;
          for (let dx = -1; dx <= 1; dx++) sum += land[yy + Math.max(0, Math.min(w - 1, x + dx))];
        }
        const v = Math.round((sum * 255) / 9);
        // The canvas this replaces was drawn top row first and flipped on upload.
        const o = ((h - 1 - y) * w + x) * 2;
        px[o] = v;
        px[o + 1] = v;
      }
    }
    alphaMap = keep(new THREE.DataTexture(px, w, h, THREE.RGFormat, THREE.UnsignedByteType));
    alphaMap.generateMipmaps = true;
    alphaMap.minFilter = THREE.LinearMipmapLinearFilter;
    alphaMap.magFilter = THREE.LinearFilter;
    alphaMap.anisotropy = 16; // three.js caps it at what the device offers
    alphaMap.needsUpdate = true;
  }

  const baseMat = keep(
    withAtmosphere(
      // Matte (Lambert): ground has no sheen; a rough "standard" surface still
      // brightens toward white at grazing angles to a low sun.
      new THREE.MeshLambertMaterial({
        color: night ? nightGround(look.groundDay) : look.groundDay,
        alphaMap,
        // Blended, but kept in the opaque pass (so it draws in order, after the sea
        // and before the tiles): custom blending is applied even when not "transparent".
        blending: THREE.CustomBlending,
        blendSrc: THREE.SrcAlphaFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        // Blend colour only: the canvas's own alpha must stay 1, or the page's
        // cream background shows through the soft coastline as white streaks.
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      }),
      atmo,
      "base-ground",
      (shader) => {
        Object.assign(shader.uniforms, carpet, dayGroundUniforms(city.data.id, look.groundDay));
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", `${DAY_GROUND_GLSL}\nvoid main() {`)
          .replace(
            "#include <common>",
            "#include <common>\nuniform sampler2D uNightMap;\nuniform vec4 uNightRect;\nuniform float uCarpetOn;\nuniform float uNight;\nuniform vec3 uRoadMajor;\nuniform vec3 uRoadMinor;",
          )
          .replace(
            "#include <map_fragment>",
            `#include <map_fragment>
            if (uDay > 0.0) {
              // Past the streamed tiles the city map says where the streets are.
              float town = 0.0;
              vec2 dUv = (vAtmoPos.xz - uNightRect.xy) / uNightRect.zw;
              if (uCarpetOn > 0.5 && dUv.x > 0.0 && dUv.y > 0.0 && dUv.x < 1.0 && dUv.y < 1.0)
                town = smoothstep(0.13, 0.24, dot(textureLod(uNightMap, dUv, 3.0).rgb, vec3(0.3333)));
              diffuseColor.rgb = mix(diffuseColor.rgb, dayGround(diffuseColor.rgb, vAtmoPos.xz, town, length(cameraPosition - vAtmoPos)), uDay);
            }`,
          )
          .replace(
            "#include <emissivemap_fragment>",
            `#include <emissivemap_fragment>
            if (uNight * uCarpetOn > 0.01) {
              vec2 nUv = (vAtmoPos.xz - uNightRect.xy) / uNightRect.zw;
              if (nUv.x > 0.0 && nUv.y > 0.0 && nUv.x < 1.0 && nUv.y < 1.0) {
                vec3 m = texture2D(uNightMap, nUv).rgb;
                float l = dot(m, vec3(0.3333));
                float water = smoothstep(0.12, 0.17, m.b - m.r) * (1.0 - smoothstep(0.2, 0.3, l));
                float road = smoothstep(0.26, 0.62, l);
                float blocks = smoothstep(0.15, 0.2, l) * (1.0 - smoothstep(0.2, 0.4, l));
                vec3 lightCol = mix(uRoadMinor, uRoadMajor, smoothstep(0.4, 0.75, l));
                totalEmissiveRadiance += (lightCol * road * 0.5 + uRoadMinor * blocks * 0.045) * (1.0 - water) * uNight;
              }
            }`,
          );
        // Under a streamed tile the base is only an underlay for the tile's soft
        // coastline. Its mask is filtered by the long axis of each pixel's footprint,
        // so at a low angle narrow water (a frond gap, a marina) blurs into sand
        // bars across the sea. There it is sampled by the short axis instead, which
        // keeps the coast where the tile has it.
        if (!alphaMap) return;
        // Past the streamed tiles, far land is seen at a low angle. A plain lookup
        // blurs the coast by the long axis of each pixel's footprint, so a thin
        // strip of land (a palm frond, a creek bank) turns to sea and its houses
        // stand in the water. The hardware's anisotropic filter keeps it, as long
        // as the footprint is no more stretched than it can take (16 to 1).
        const farCoast = `
            vec2 gX = dFdx(vAlphaMapUv), gY = dFdy(vAlphaMapUv);
            float lX = length(gX), lY = length(gY);
            if (lX > lY * 16.0) gX *= lY * 16.0 / lX;
            else if (lY > lX * 16.0) gY *= lX * 16.0 / lY;
            diffuseColor.a = opacity * textureGrad(alphaMap, vAlphaMapUv, gX, gY).g;`;
        // Debug: \`?skycoast=0\` keeps the old plain lookup, to compare.
        const oldCoast = typeof location !== "undefined" && new URLSearchParams(location.search).get("skycoast") === "0";
        if (!tileMask) {
          if (!oldCoast) shader.fragmentShader = shader.fragmentShader.replace("#include <alphamap_fragment>", farCoast);
          return;
        }
        const u = tileMask.tex.userData as { minTx: number; minTz: number; cols: number; rows: number };
        shader.uniforms.uTileMask = { value: tileMask.tex };
        shader.uniforms.uTileInfo = { value: new THREE.Vector4(u.minTx, u.minTz, u.cols, u.rows) };
        shader.uniforms.uTileSize = { value: tileSize };
        shader.fragmentShader = shader.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform sampler2D uTileMask;\nuniform vec4 uTileInfo;\nuniform float uTileSize;")
          .replace(
            "#include <alphamap_fragment>",
            `${oldCoast ? "#include <alphamap_fragment>" : farCoast}
            vec2 aSize = vec2(textureSize(alphaMap, 0));
            vec2 aDx = dFdx(vAlphaMapUv) * aSize;
            vec2 aDy = dFdy(vAlphaMapUv) * aSize;
            float aLod = max(0.0, log2(max(1e-4, min(length(aDx), length(aDy)))));
            float aSharp = textureLod(alphaMap, vAlphaMapUv, aLod).g;
            ivec2 tCell = ivec2(floor(vAtmoPos.xz / uTileSize) - uTileInfo.xy);
            if (tCell.x >= 0 && tCell.y >= 0 && tCell.x < int(uTileInfo.z) && tCell.y < int(uTileInfo.w)
                && texelFetch(uTileMask, tCell, 0).r > 0.5) diffuseColor.a = opacity * aSharp;`,
          );
      },
    ),
  );
  // The whole map's ground, following the land (a 250 m mesh is plenty for
  // its gentle rises; the streamed tiles carry the detail up close).
  const segX = city.ground ? Math.ceil((hx * 2) / 250) : 1;
  const segZ = city.ground ? Math.ceil((hz * 2) / 250) : 1;
  const baseGeo = keep(new THREE.PlaneGeometry(hx * 2, hz * 2, segX, segZ));
  baseGeo.rotateX(-Math.PI / 2);
  if (city.ground) liftToGround(baseGeo, city.groundAt, 0, 0);
  const basePlane = new THREE.Mesh(baseGeo, baseMat);
  basePlane.position.y = 0.2;

  const surroundMat = keep(
    withAtmosphere(
      new THREE.MeshLambertMaterial({
        color: night ? nightGround(look.groundDay) : look.groundDay,
        side: THREE.DoubleSide,
      }),
      atmo,
      "surround-ground",
      (shader) => {
        Object.assign(shader.uniforms, dayGroundUniforms(city.data.id, look.groundDay));
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", `${DAY_GROUND_GLSL}\nvoid main() {`)
          .replace("#include <map_fragment>", "#include <map_fragment>\nif (uDay > 0.0) diffuseColor.rgb = mix(diffuseColor.rgb, dayGround(diffuseColor.rgb, vAtmoPos.xz, 0.0, 9000.0), uDay);");
      },
    ),
  );
  const far = 16000;
  const step = 500;
  const quads: number[] = [];
  // Past the map the land carries on at the height of the map's edge.
  const edgeY = (x: number, z: number) => 0.15 + city.groundAt(Math.max(-hx, Math.min(hx, x)), Math.max(-hz, Math.min(hz, z)));
  const quad = (x0: number, z0: number, x1: number, z1: number) =>
    quads.push(x0, edgeY(x0, z0), z0, x1, edgeY(x1, z0), z0, x1, edgeY(x1, z1), z1, x0, edgeY(x0, z0), z0, x1, edgeY(x1, z1), z1, x0, edgeY(x0, z1), z1);
  // Land carries on past the map only where the edge is solid land for a good
  // stretch: an island or a palm frond cut by the map's edge would otherwise
  // run out to the horizon as a long strip of sand across the sea.
  const solid = (along: number, edge: "n" | "s" | "w" | "e") => {
    let land = 0;
    let n = 0;
    for (let d = -900; d <= 900; d += 100) {
      for (const inset of [60, 400, 900]) {
        const a = Math.max(-(edge === "n" || edge === "s" ? hx : hz) + 30, Math.min((edge === "n" || edge === "s" ? hx : hz) - 30, along + d));
        const p: [number, number] =
          edge === "n" ? [a, -hz + inset] : edge === "s" ? [a, hz - inset] : edge === "w" ? [-hx + inset, a] : [hx - inset, a];
        n++;
        if (!city.isWater(p[0], p[1])) land++;
      }
    }
    return land / n > 0.9;
  };
  for (let x = -hx; x < hx; x += step) {
    const x1 = Math.min(hx, x + step);
    if (solid((x + x1) / 2, "n")) quad(x, -hz - far, x1, -hz);
    if (solid((x + x1) / 2, "s")) quad(x, hz, x1, hz + far);
  }
  for (let z = -hz; z < hz; z += step) {
    const z1 = Math.min(hz, z + step);
    if (solid((z + z1) / 2, "w")) quad(-hx - far, z, -hx, z1);
    if (solid((z + z1) / 2, "e")) quad(hx, z, hx + far, z1);
  }
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    if (!city.isWater(sx * (hx - 60), sz * (hz - 60))) {
      quad(
        Math.min(sx * hx, sx * (hx + far)),
        Math.min(sz * hz, sz * (hz + far)),
        Math.max(sx * hx, sx * (hx + far)),
        Math.max(sz * hz, sz * (hz + far)),
      );
    }
  }
  const group = new THREE.Group();
  group.add(basePlane);
  if (quads.length) {
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute("position", new THREE.Float32BufferAttribute(quads, 3));
    geo.computeVertexNormals();
    group.add(new THREE.Mesh(geo, surroundMat));
  }

  // Inland cities lay a picture of the whole map under the streamed tiles,
  // painted from those tiles, so past the loaded area the city still reads as
  // streets, parks and rooftops rather than bare earth.
  let nightNow = night;
  let hasOverview = false;
  const baseColour = () => (hasOverview ? (nightNow ? NIGHT_GROUND : 0xffffff) : nightNow ? nightGround(look.groundDay) : look.groundDay);
  if (overviewUrl && !city.sea) {
    new THREE.TextureLoader().load(overviewUrl, (tex) => {
      if (disposed) return tex.dispose();
      keep(tex);
      const idx = city.index;
      const ts = idx.tileSize;
      const minX = idx.minTx * ts;
      const maxZ = (idx.maxTz + 1) * ts;
      const w = (idx.maxTx - idx.minTx + 1) * ts;
      const h = (idx.maxTz - idx.minTz + 1) * ts;
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      tex.repeat.set((2 * hx) / w, (2 * hz) / h);
      tex.offset.set((-hx - minX) / w, (maxZ - hz) / h);
      baseMat.map = tex;
      baseMat.needsUpdate = true;
      hasOverview = true;
      baseMat.color.setHex(baseColour());
    });
  }
  let disposed = false;
  if (mapDir) {
    fetch(`${mapDir}map.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { extent?: [number, number, number, number] } | null) => {
        if (!info?.extent || disposed) return;
        const [x0, z0, x1, z1] = info.extent;
        new THREE.TextureLoader().load(`${mapDir}map.webp`, (tex) => {
          if (disposed) return tex.dispose();
          keep(tex);
          // Raw values: the shader reads the map's colours as data, not as light.
          tex.colorSpace = THREE.NoColorSpace;
          tex.flipY = false;
          tex.anisotropy = 8;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          carpet.uNightMap.value = tex;
          carpet.uNightRect.value.set(x0, z0, x1 - x0, z1 - z0);
          carpet.uCarpetOn.value = 1;
        });
      })
      .catch(() => {});
  }

  return {
    group,
    carpet,
    setNight(isNight: boolean) {
      nightNow = isNight;
      baseMat.color.setHex(baseColour());
      surroundMat.color.setHex(isNight ? nightGround(look.groundDay) : look.groundDay);
    },
    dispose: () => {
      disposed = true;
      disposables.forEach((d) => d.dispose());
    },
  };
}

/** Raises a flat ground mesh (laid out around ox, oz) onto the land, and shades its slopes. */
function liftToGround(geo: THREE.BufferGeometry, groundAt: (x: number, z: number) => number, ox: number, oz: number, lift = 0) {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, groundAt(ox + pos.getX(i), oz + pos.getZ(i)) + lift);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
}

/** Single-draw-call cumulus clouds capping thermals (replaces 80 individual Sprites with 1 Points!). */
let cloudAtlas: Promise<THREE.Texture> | null = null;
const dayClouds = new Map<string, Promise<THREE.Texture>>();
/**
 * Four real cumulus, grown as volumes and pictured from sixteen sides, each lit from
 * six directions ahead of time (scripts/build-clouds.py). So a cloud stands still in the
 * world, shows its other side as you go round it, and takes the sun from wherever it is.
 */
function dayCloudTexture(url: string) {
  let p = dayClouds.get(url);
  if (!p) {
    p = new THREE.TextureLoader().loadAsync(url).then((tex) => {
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = 4;
      return tex;
    });
    dayClouds.set(url, p);
    p.catch(() => dayClouds.delete(url));
  }
  return p;
}
/**
 * Four cumulus in a 2×2 atlas, painted procedurally on first use: alpha is
 * the cloud, the grey is how lit each part is.
 */
function cloudTexture() {
  cloudAtlas ??= Promise.resolve(cloudAtlasTexture());
  return cloudAtlas;
}

/**
 * Cumulus over every thermal (so clouds tell a pilot where the lift is) and a
 * scattered layer across the city: upright quads in one draw call, standing in the
 * world and never leaning with the plane, lit
 * from the sun's side and fading into the haze.
 */
function createClouds(city: City, atmo: Atmosphere, atlas: THREE.Texture, base: string) {
  const rand = seeded(city.data.id.length * 131 + 7);
  const items: [number, number, number, number, number, number][] = []; // x, y, z, size, variant, rank (-1: always there)
  for (const t of city.thermals) {
    // The cloud base sits well above the thermal's top, so it caps the lift without walling it in.
    const top = Math.min(t.top + 160, 1200);
    const land = t.base ?? 0;
    const core = thermalCore(t, top + land, city.breeze);
    for (let i = 0; i < 2; i++) items.push([core.x + (rand() - 0.5) * 180, land + top + rand() * 60, core.z + (rand() - 0.5) * 180, 300 + rand() * 220, Math.floor(rand() * 4), -1]);
  }
  const [hx, hz] = city.data.half;
  // A deck of clouds: the weather decides how many of them are out (rank below the cover).
  for (let i = 0; i < 150; i++) {
    items.push([(rand() - 0.5) * (hx * 2 + 9000), 700 + rand() * 600, (rand() - 0.5) * (hz * 2 + 9000), 380 + rand() * 520, Math.floor(rand() * 4), rand()]);
  }
  const n = items.length;
  const centre = new Float32Array(n * 4 * 3);
  const corner = new Float32Array(n * 4 * 2);
  const meta = new Float32Array(n * 4 * 3);
  const index: number[] = [];
  items.forEach(([x, y, z, size, v, rank], i) => {
    for (let k = 0; k < 4; k++) {
      const o = i * 4 + k;
      centre.set([x, y, z], o * 3);
      corner.set([k === 0 || k === 3 ? -1 : 1, k < 2 ? -1 : 1], o * 2);
      meta.set([size, v, rank], o * 3);
    }
    const b = i * 4;
    index.push(b, b + 1, b + 2, b, b + 2, b + 3);
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(centre, 3));
  geo.setAttribute("corner", new THREE.BufferAttribute(corner, 2));
  geo.setAttribute("meta", new THREE.BufferAttribute(meta, 3));
  geo.setIndex(index);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 40000);
  const uniforms = { ...atmo, uAtlas: { value: atlas }, uDayA: { value: null as THREE.Texture | null }, uDayB: { value: null as THREE.Texture | null }, uDaySkyC: { value: new THREE.Color(0.5, 0.6, 0.8) }, uSunOn: { value: 2 }, uDayCloud: { value: new THREE.Vector3(...DAY_LOOK[city.data.id].cloud) }, uLight: { value: new THREE.Color(1, 0.93, 0.84) }, uShade: { value: new THREE.Color(0.42, 0.47, 0.58) }, uCover: { value: 0.47 }, uGrey: { value: 0 }, uCityGlow: { value: new THREE.Vector3(...NIGHT_SKY[city.data.id].rim) }, uDrift: { value: new THREE.Vector2() }, uSpan: { value: new THREE.Vector2(hx * 2 + 9000, hz * 2 + 9000) } };
  // The daytime clouds come in on their own; until both pictures are here there are none.
  let dayIn = false;
  Promise.all(["a", "b"].map((k) => dayCloudTexture(`${base}assets/sky/clouds-${k}.webp`)))
    .then(([a, b]) => {
      uniforms.uDayA.value = a;
      uniforms.uDayB.value = b;
      dayIn = true;
      mesh.visible = true;
    })
    .catch(() => {});
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform vec3 uSunDir;
      attribute vec2 corner;
      attribute vec3 meta;
      uniform float uCover;
      uniform float uGrey;
      uniform float uDay;
      uniform vec3 uDayCloud;
      uniform vec2 uDrift;
      uniform vec2 uSpan;
      varying vec2 vUv;
      varying vec3 vWP;
      varying float vFade;
      varying float vCrown;
      varying float vTurn;
      varying float vSide;
      varying float vShape;
      varying vec3 vSunAt;
      void main() {
        // The cloud deck drifts with the wind and wraps round the map; the caps over thermals stay put.
        vec3 at = position;
        if (meta.z >= 0.0) at.xz = mod(at.xz + uDrift + uSpan * 0.5, uSpan) - uSpan * 0.5;
        // Near the edge of the map they thin out, so none pops up or vanishes as it wraps.
        vec2 rim = uSpan * 0.5 - abs(at.xz);
        float inside_ = meta.z < 0.0 ? 1.0 : smoothstep(0.0, 900.0, min(rim.x, rim.y));
        // Each picture stands upright in the world and faces where the plane is, not where
        // it looks: a turn or a bank swings the clouds across the view with the horizon.
        vec3 toE = cameraPosition - at;
        float dist = max(length(toE), 1.0);
        vec3 toward = toE / dist;
        vec3 right = normalize(vec3(toward.z, 0.0, -toward.x) + vec3(1e-5, 0.0, 0.0));
        vec3 up = normalize(mix(vec3(0.0, 1.0, 0.0), cross(toward, right), 0.5));
        // Clouds beyond today's cover shrink away; under a grey sky they spread out.
        // By day each city has its own: big sails over Bengaluru, a few thin ones over Delhi.
        float cover = uCover + uDayCloud.z * uDay * (1.0 - uGrey);
        float out_ = meta.z < 0.0 ? 1.0 : 1.0 - smoothstep(cover - 0.05, cover, meta.z);
        float size = meta.x * out_ * (1.0 + 0.5 * uGrey) * mix(1.0, uDayCloud.x, uDay * step(0.0, meta.z));
        float v = meta.y;
        if (uDay > 0.5) {
          // Four shapes, each with its own heading, some mirrored. Which of the sixteen
          // pictures we see follows from which side of the cloud we are on.
          float turn = fract(meta.x * 3.17) < 0.5 ? -1.0 : 1.0;
          at += (right * corner.x * 0.68 + up * corner.y * 0.51) * size;
          vUv = vec2(corner.x * turn, corner.y) * 0.5 + 0.5;
          vTurn = turn;
          vSide = mod((atan(toward.x, toward.z) / 6.2831853 * turn + fract(meta.x * 7.31)) * 16.0, 16.0);
          vShape = v;
        } else {
          at += (right * corner.x + up * corner.y) * size * 0.6;
          vec2 cell = vec2(mod(v, 2.0), 1.0 - floor(v / 2.0));
          vUv = (cell + corner * 0.5 + 0.5) * 0.5;
          vTurn = 1.0;
          vSide = vShape = 0.0;
        }
        vWP = at;
        vSunAt = vec3(dot(uSunDir, right), dot(uSunDir, up), dot(uSunDir, toward));
        // A broad highlight on the sunward shoulder and a shaded cloud base.
        vCrown = 0.5 + 0.32 * corner.y + 0.18 * vSunAt.x * corner.x;
        // They hold until the plane is nearly in them, so you fly past them, and only then thin out.
        vFade = smoothstep(size * 0.3, size * 0.75, dist) * inside_;
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform sampler2D uDayA;
      uniform sampler2D uDayB;
      uniform vec3 uDaySkyC;
      uniform float uSunOn;
      uniform float uDay;
      uniform vec3 uDayCloud;
      uniform vec3 uLight;
      uniform vec3 uShade;
      uniform float uNight;
      uniform float uDusk;
      uniform vec3 uNAfterDir;
      uniform float uGrey;
      uniform vec3 uCityGlow;
      varying vec2 vUv;
      varying vec3 vWP;
      varying float vFade;
      varying float vCrown;
      varying float vTurn;
      ${"" /* atmosphere functions */}
      ATMOS
      varying float vSide;
      varying float vShape;
      varying vec3 vSunAt;
      vec2 cloudCell(float side) {
        float cell = floor(vShape + 0.5) * 16.0 + side;
        return (vec2(mod(cell, 8.0), 7.0 - floor(cell / 8.0)) + vUv) / 8.0;
      }
      void main() {
        vec3 rd = normalize(vWP - cameraPosition);
        float toward = pow(max(dot(rd, uSunDir), 0.0), 4.0);
        if (uDay > 0.5) {
          // The two pictures nearest to where we stand, melting from one to the next as we pass.
          float near_ = floor(vSide), blend_ = smoothstep(0.15, 0.85, vSide - near_);
          vec2 c0 = cloudCell(near_), c1 = cloudCell(mod(near_ + 1.0, 16.0));
          vec4 A = mix(texture2D(uDayA, c0), texture2D(uDayA, c1), blend_);
          vec3 B = mix(texture2D(uDayB, c0), texture2D(uDayB, c1), blend_).rgb;
          // Thick at heart and thin at the edge, so the sky shows through the fringes.
          float a = smoothstep(0.02, 1.0, A.a); a *= (0.35 + 0.65 * a) * vFade;
          if (a < 0.01) discard;
          // The sun as the picture sees it: right, up, and out toward the viewer.
          // Lit from straight behind us a cloud goes flat, so the light always comes from a little above and aside.
          vec3 L = normalize(normalize(vSunAt) + vec3(0.25, 0.35, 0.0));
          vec3 w = L * L;
          float side = L.x * vTurn > 0.0 ? A.r : A.g;
          float lit = w.x * side + w.y * (L.y > 0.0 ? A.b : 0.12) + w.z * (L.z > 0.0 ? B.r : B.g);
          // Against the sun the thin edges light up.
          lit += toward * (1.0 - A.a) * 1.2;
          // The baked light is flat in the thick of a cloud: stretch it, so billows turn.
          lit = pow(lit, 1.35) * 1.2;
          lit *= mix(1.0, 0.62 + 0.5 * smoothstep(0.1, 0.9, B.b), w.z * step(0.0, L.z));
          vec3 col = uLight * lit * uSunOn + uDaySkyC * (0.24 + 0.95 * B.b);
          col = mix(col, uDaySkyC * (0.75 + 0.5 * B.b) + uLight * 0.12, uGrey * 0.8);
          gl_FragColor = vec4(applyAtmos(col, vWP), a * mix(1.0, uDayCloud.y, 1.0 - uGrey));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        vec4 t = texture2D(uAtlas, vUv);
        float a = t.a * vFade;
        if (a < 0.01) discard;
        float light = t.r;
        vec3 lit = mix(uShade, uLight * (1.3 + toward * 1.8), smoothstep(0.0, 0.85, light) * (0.65 + 0.55 * vCrown));
        // At night: moonlit tops, and bases lit orange by the city below.
        // Dark shapes against the glow, their bellies faintly lit by the city's light.
        vec3 nightLit = mix(uCityGlow * 0.32, vec3(0.035, 0.042, 0.07), smoothstep(0.35, 0.8, vCrown)) * (0.55 + 0.45 * light);
        // In the blue hour they still hold some sky, and a blush on the side of the sunset.
        float blush = pow(max(dot(normalize(vec3(rd.x, 0.0, rd.z)), uNAfterDir), 0.0), 2.0);
        nightLit = mix(nightLit, mix(vec3(0.15, 0.13, 0.22), vec3(0.2, 0.22, 0.36), vCrown) * (0.6 + 0.4 * light) + vec3(0.5, 0.2, 0.1) * blush * (1.0 - vCrown * 0.6), uDusk);
        lit = mix(lit, mix(uShade, uLight, 0.55 + 0.25 * light) * 0.95, uGrey * 0.7);
        lit = mix(lit * 1.6, nightLit, uNight);
        vec3 col = applyAtmos(lit, vWP);
        gl_FragColor = vec4(col, a * mix(0.92, 0.78, uNight));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  mat.fragmentShader = mat.fragmentShader.replace("ATMOS", "#define NO_EDGE\n" + ATMOS_GLSL);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  const tmp = new THREE.Color();
  return {
    mesh,
    drifted: uniforms.uDrift.value,
    /** Carries the cloud deck downwind, far slower than the plane flies: on a windy day it would keep up with you. */
    drift(dt: number) {
      const k = dt * Math.min(0.5, 2 / Math.max(0.01, Math.hypot(city.breeze.x, city.breeze.z)));
      uniforms.uDrift.value.x = (uniforms.uDrift.value.x + city.breeze.x * k) % uniforms.uSpan.value.x;
      uniforms.uDrift.value.y = (uniforms.uDrift.value.y + city.breeze.z * k) % uniforms.uSpan.value.y;
    },
    /** cover 0…1, low: sun near the horizon 0…1. */
    setSky(cover: number, low: number, isNight: boolean, day: number) {
      uniforms.uCover.value = 0.35 + 0.66 * cover;
      uniforms.uGrey.value = isNight ? 0 : Math.pow(cover, 1.6);
      // At sunrise and sunset the clouds take the low light: gold above, rose-grey below.
      uniforms.uLight.value.setRGB(1, 0.93, 0.84).lerp(tmp.setRGB(1, 0.62, 0.38), low * 0.9);
      uniforms.uShade.value.setRGB(0.42, 0.47, 0.58).lerp(tmp.setRGB(0.52, 0.38, 0.42), low * 0.7);
      if (day > 0) {
        // Whiter at noon; at sunset the light on them is gold and the sky in their shade is lilac.
        uniforms.uLight.value.setRGB(1, 0.97, 0.92).lerp(tmp.setRGB(1.0, 0.63, 0.37), low);
        uniforms.uSunOn.value = 3 - 1.1 * low;
        uniforms.uDaySkyC.value.setRGB(0.44, 0.56, 0.78).lerp(tmp.setRGB(0.4, 0.37, 0.52), low).lerp(tmp.setRGB(0.56, 0.6, 0.66), uniforms.uGrey.value * 0.8);
      }
      mesh.visible = isNight || dayIn;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Rain: a few thousand streaks in a box that follows the camera, one draw call. */
function createRain() {
  const n = 3000;
  const seed = new Float32Array(n * 2 * 3);
  const end = new Float32Array(n * 2);
  const rand = seeded(91);
  for (let i = 0; i < n; i++) {
    const x = rand(), y = rand(), z = rand();
    for (let k = 0; k < 2; k++) {
      seed.set([x, y, z], (i * 2 + k) * 3);
      end[i * 2 + k] = k;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(seed, 3));
  geo.setAttribute("end", new THREE.BufferAttribute(end, 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
  const uniforms = { uTime: { value: 0 }, uOrigin: { value: new THREE.Vector3() }, uAmount: { value: 0 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uOrigin;
      attribute float end;
      varying float vA;
      void main() {
        vec3 box = vec3(220.0, 140.0, 220.0);
        vec3 p = position * box;
        p.y = mod(p.y - uTime * 38.0, box.y);
        // Wrap the box around the camera so it is always raining where you are.
        vec3 w = uOrigin + mod(p - uOrigin + box * 0.5, box) - box * 0.5;
        w.y = uOrigin.y + p.y - box.y * 0.5;
        w += vec3(1.5, 5.5, 0.8) * end;
        vA = 0.35 + 0.65 * end;
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uAmount;
      varying float vA;
      void main() {
        gl_FragColor = vec4(vec3(0.78, 0.82, 0.88), vA * 0.32 * uAmount);
      }`,
  });
  const lines = new THREE.LineSegments(geo, mat);
  lines.frustumCulled = false;
  lines.renderOrder = 3;
  lines.visible = false;
  return {
    lines,
    setAmount(a: number) {
      uniforms.uAmount.value = 0.4 + 0.6 * a;
      lines.visible = a > 0;
    },
    follow(camera: THREE.Camera, time: number) {
      if (!lines.visible) return;
      uniforms.uOrigin.value.copy(camera.position);
      uniforms.uTime.value = time;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}

/** Drifting flecks show the leaning column at flying height, under its cloud cap. */
function thermalTracers(city: City, atmo: Atmosphere) {
  const geo = new THREE.InstancedBufferGeometry();
  const rand = seeded(473);
  const seeds = Float32Array.from({ length: 64 * 3 }, rand);
  geo.setAttribute("position", new THREE.BufferAttribute(seeds, 3));
  const columns = city.thermals.flatMap(t => [t.x, t.z, t.radius, t.top]);
  geo.setAttribute("column", new THREE.InstancedBufferAttribute(new Float32Array(columns), 4));
  geo.setAttribute("strength", new THREE.InstancedBufferAttribute(Float32Array.from(city.thermals, t => t.strength), 1));
  geo.setAttribute("land", new THREE.InstancedBufferAttribute(Float32Array.from(city.thermals, t => t.base ?? 0), 1));
  geo.instanceCount = city.thermals.length;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: atmo.uTime, uBreeze: { value: new THREE.Vector2(city.breeze.x, city.breeze.z) } },
    transparent: true,
    depthWrite: false,
    vertexShader: `
      uniform float uTime;
      uniform vec2 uBreeze;
      attribute vec4 column;
      attribute float strength;
      attribute float land;
      varying float alpha;
      void main() {
        float phase = fract(position.y + uTime * strength / column.w);
        float y = phase * column.w;
        vec2 core = column.xy + uBreeze * (y / max(0.5, strength));
        float theta = position.x * 6.283 + uTime * 0.09;
        vec2 xz = core + vec2(cos(theta), sin(theta)) * sqrt(position.z) * column.z * 0.85;
        vec4 mv = viewMatrix * vec4(xz.x, y + land, xz.y, 1.0);
        float dist = length(mv.xyz);
        alpha = smoothstep(0.0, 0.08, phase) * (1.0 - smoothstep(0.91, 1.0, phase))
              * smoothstep(6.0, 24.0, dist) * (1.0 - smoothstep(120.0, 340.0, dist));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp(480.0 / max(1.0, dist), 3.0, 9.0);
      }`,
    fragmentShader: `
      varying float alpha;
      void main() {
        vec2 p = (gl_PointCoord - 0.5) * vec2(2.8, 2.0);
        float soft = 1.0 - smoothstep(0.1, 1.0, dot(p, p));
        gl_FragColor = vec4(0.72, 0.96, 0.76, soft * alpha * 0.7);
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false; // Positions are displaced to their city's columns in the shader.
  points.visible = false;
  // The columns lean with the wind of the moment (live wind can change it).
  points.onBeforeRender = () => mat.uniforms.uBreeze.value.set(city.breeze.x, city.breeze.z);
  return { points, dispose() { geo.dispose(); mat.dispose(); } };
}

interface ActiveTile {
  key: string;
  tx: number;
  tz: number;
  lod: TileLod;
  group: THREE.Group;
  disposables: { dispose(): void }[];
  groundMat?: THREE.MeshLambertMaterial;
}

export interface BuiltWorld {
  atmo: Atmosphere;
  group: THREE.Group;
  sun: THREE.DirectionalLight;
  sunDirection: THREE.Vector3;
  /** Image-based light for every standard material: the sky above, the city below. */
  environment: THREE.Texture | null;
  environmentIntensity: number;
  setSky(sky: SkyState): void;
  setPlaying(playing: boolean): void;
  setQuality(quality: number): void;
  ensureAround(x: number, z: number): Promise<void>;
  /** Load every tile in view at full detail before flying, reporting 0…1. */
  prepare(x: number, z: number, onProgress: (done: number) => void): Promise<void>;
  updateStream(x: number, z: number): void;
  update(time: number): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  setSize(width: number, height: number): void;
  dispose(): void;
}

const sharedRawCache = new Map<string, ArrayBuffer>();
const sharedRawOrder: string[] = [];
const sharedInFlight = new Map<string, Promise<ArrayBuffer | null>>();
let sharedWorker: Worker | null = null;
const sharedPending = new Map<number, (resp: WorkerResponse) => void>();
const sentSeaCities = new Set<CityId>();
let sharedNextJobId = 1;

function getSharedWorker(): Worker | null {
  if (sharedWorker) return sharedWorker;
  try {
    if (typeof Worker !== "undefined") {
      sharedWorker = new Worker(new URL("./tile-worker.ts", import.meta.url), { type: "module" });
      sharedWorker.onmessage = (e: MessageEvent<WorkerResponse>) => {
        const resolve = sharedPending.get(e.data.id);
        if (resolve) {
          sharedPending.delete(e.data.id);
          resolve(e.data);
        }
      };
      sharedWorker.onerror = () => {
        sharedWorker?.terminate();
        sharedWorker = null;
        sentSeaCities.clear();
      };
    }
  } catch {
    sharedWorker = null;
  }
  return sharedWorker;
}

type Painted = { facade: Uint8Array<ArrayBuffer>; ripples: Uint8Array<ArrayBuffer>; rooms: Uint8Array<ArrayBuffer> };
let facadeJob: Promise<Painted> | null = null;
/** The facade and ripple textures' pixels, painted in the worker so the page never waits on them. */
function facadePixels() {
  facadeJob ??= new Promise((resolve) => {
    const worker = getSharedWorker();
    const local = () => ({ facade: paintFacades(), ripples: paintRipples(), rooms: paintRooms() });
    if (!worker) return resolve(local());
    const id = sharedNextJobId++;
    sharedPending.set(id, (resp) => resolve(resp.facade && resp.ripples && resp.rooms ? { facade: resp.facade, ripples: resp.ripples, rooms: resp.rooms } : local()));
    const msg: WorkerMessageIn = { kind: "facade", id };
    worker.postMessage(msg);
  });
  return facadeJob;
}

export async function buildWorld(
  city: City,
  renderer: THREE.WebGLRenderer,
  base: string,
  initialSky: SkyState,
  initialQuality: number,
): Promise<BuiltWorld> {
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);

  const id = city.data.id;
  const look = LOOK[id];
  let night = initialSky.night;
  let skyNow = initialSky;
  let quality = initialQuality;
  let disposed = false;

  const atmo = createAtmosphere();
  // ?skytoon=0 shows the earlier, photographic shading, for comparison.
  const toonFixed = typeof location !== "undefined" && new URLSearchParams(location.search).has("skytoon");
  if (toonFixed) atmo.uToon.value = Number(new URLSearchParams(location.search).get("skytoon")) || 0;
  atmo.uFogDensity.value = look.fog;
  atmo.uFogFalloff.value = look.falloff;
  const uNight = atmo.uNight;
  uNight.value = night ? 1 : 0;
  {
    const n = NIGHT_CITY[id];
    atmo.uNHomeA.value.setRGB(...n.homeA);
    atmo.uNHomeB.value.setRGB(...n.homeB);
    atmo.uNOfficeA.value.setRGB(...n.officeA);
    atmo.uNOfficeB.value.setRGB(...n.officeB);
    atmo.uNCrownA.value.setRGB(...n.crownA);
    atmo.uNCrownB.value.setRGB(...n.crownB);
    atmo.uNShare.value.set(...n.share);
  }

  // ---------- Sun, sky and the captured environment ----------
  // The sun sits behind the visitor's left shoulder on the opening line, so the
  // first view of the city is lit, with shadows falling away to the right.
  const opening = launchPoint(city).heading;
  const fx = Math.sin(opening);
  const fz = -Math.cos(opening);
  // Mostly from the side: one face lit, the next in shade, so every building reads as a solid.
  const turn = 1.25;
  const azimuth = THREE.MathUtils.radToDeg(Math.atan2(fx * Math.cos(turn) - fz * Math.sin(turn), fx * Math.sin(turn) + fz * Math.cos(turn)));
  // The sun stands where it really is over the city (north is -z, east +x).
  const dirFrom = (e: number, b: number) => new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - e), THREE.MathUtils.degToRad(180 - b));
  const daySunDir = dirFrom(skyNow.night ? 30 : skyNow.elev, skyNow.bearing);
  const moonDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(azimuth + 160));
  const sunDirection = (night ? moonDir : daySunDir).clone();
  atmo.uSunDir.value.copy(daySunDir);

  /** The day sky's air: hazier and whiter as the cloud and dust thicken. */
  const tuneSky = (sky: Sky, st: SkyState, dir: THREE.Vector3) => {
    const u = sky.material.uniforms;
    u.turbidity.value = look.turbidity * (1 + 0.35 * (st.haze - 1)) + st.cloud * st.cloud * 7;
    u.rayleigh.value = look.rayleigh * (1 - 0.55 * st.cloud);
    u.mieCoefficient.value = look.mie * (1 + 1.5 * st.cloud);
    u.mieDirectionalG.value = 0.86;
    u.sunPosition.value.copy(dir);
    tuneDaySky(sky.material, DAY_LOOK[id], dayAmount(st.elev, st.night), st.cloud, st.haze, 1 - THREE.MathUtils.smoothstep(st.elev, 3, 32));
  };
  const makeSky = (scale: number, st: SkyState, dir: THREE.Vector3) => {
    const sky = new Sky();
    sky.scale.setScalar(scale);
    patchSky(sky.material, DAY_LOOK[id]);
    tuneSky(sky, st, dir);
    return sky;
  };
  const daySky = makeSky(20000, skyNow, daySunDir);
  // The sky is drawn first and writes no depth; the ground layers paint over it.
  daySky.renderOrder = -10;
  daySky.visible = !night;
  group.add(daySky);
  keep(daySky.geometry);
  keep(daySky.material);
  const dusk = keep(createNightSky(moonDir, id));
  dusk.group.children.forEach((c) => (c.renderOrder = -10));
  dusk.group.visible = night;
  group.add(dusk.group);

  // The environment: the sky above and a stand-in for the city below, captured
  // once per theme. The haze reads it; PMREM makes it the light on glass.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ground = new THREE.Color();
  const capture = (st: SkyState) => {
    const isNight = st.night;
    const scene = new THREE.Scene();
    const sky = isNight ? createNightSky(moonDir, id) : null;
    sky?.setDusk(st.dusk, dirFrom(0, st.bearing));
    const skyMesh = isNight ? null : makeSky(10000, st, dirFrom(st.elev, st.bearing));
    if (sky) {
      // No stars in the reflection: at this cube size each one fills a texel, and
      // the sea mirrors them as soft grey squares scattered over the water.
      sky.group.traverse((o) => {
        if ((o as THREE.Points).isPoints) o.visible = false;
      });
      scene.add(sky.group);
    }
    if (skyMesh) {
      // The sun's disc would fill a whole texel here; glass and water add their own flash of it.
      skyMesh.material.uniforms.uDayDisc.value = 0;
      scene.add(skyMesh);
    }
    ground.setHex(isNight ? 0x1a1410 : look.groundDay).multiplyScalar(isNight ? 1 : 0.55);
    const floor = new THREE.Mesh(new THREE.CircleGeometry(20000, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: ground }));
    floor.position.y = -40;
    scene.add(floor);
    const cube = captureSky(renderer, scene, quality === 0 ? 32 : 64);
    const env = pmrem.fromCubemap(cube.texture).texture;
    sky?.dispose();
    skyMesh?.geometry.dispose();
    skyMesh?.material.dispose();
    floor.geometry.dispose();
    floor.material.dispose();
    return { cube, env };
  };
  // Only the sky on screen is captured; others wait until they are asked for.
  // The live sky moves slowly, so a handful of captures cover a whole visit.
  const envs = new Map<string, ReturnType<typeof capture>>();
  const envKey = (st: SkyState) => (st.night ? `night:${Math.round(st.dusk * 8)}:${st.dusk > 0 ? Math.round(st.bearing / 20) : 0}` : `${Math.round(st.elev / 3)}:${Math.round(st.bearing / 20)}:${Math.round(st.cloud * 4)}:${Math.round(st.haze * 2)}`);
  const envFor = (st: SkyState) => {
    const key = envKey(st);
    let hit = envs.get(key);
    if (!hit) {
      hit = capture(st);
      envs.set(key, hit);
      if (envs.size > 6) {
        const [oldKey, old] = envs.entries().next().value!;
        envs.delete(oldKey);
        old.cube.dispose();
        old.env.dispose();
      }
    }
    return hit;
  };
  keep({
    dispose() {
      for (const e of envs.values()) {
        e.cube.dispose();
        e.env.dispose();
      }
      envs.clear();
    },
  });

  // ---------- Lights ----------
  const sunColor = look.sunColor ?? 0xffc68a;
  const sun = new THREE.DirectionalLight(sunColor, 6.5);
  sun.position.copy(sunDirection).multiplyScalar(900);
  sun.shadow.mapSize.set(2048, 2048);
  const shadowCam = sun.shadow.camera as THREE.OrthographicCamera;
  shadowCam.left = shadowCam.bottom = -340;
  shadowCam.right = shadowCam.top = 340;
  shadowCam.near = 50;
  shadowCam.far = 2600;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.9;
  group.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0x9fc0e8, 0x6b5a44, 0.28);
  group.add(hemi);

  // ---------- Shared materials ----------
  const painted = await facadePixels();
  const buildingMat = keep(createBuildingMaterial(atmo, painted.facade, painted.rooms));
  const railMat = keep(withAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }), atmo, "rails"));
  // Bridge decks glow warm at night where their lamps light the road (uv.x carries the glow).
  const bridgeGlowTex = keep(new THREE.DataTexture(new Uint8Array([0, 0, 0, 255, 255, 255, 255, 255]), 2, 1));
  bridgeGlowTex.magFilter = bridgeGlowTex.minFilter = THREE.LinearFilter;
  bridgeGlowTex.colorSpace = THREE.SRGBColorSpace;
  bridgeGlowTex.needsUpdate = true;
  const bridgeMat = keep(
    withAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, emissive: 0xffd2a0, emissiveMap: bridgeGlowTex, emissiveIntensity: night ? BRIDGE_GLOW : 0 }), atmo, "bridges"),
  );
  const sunHdr = new THREE.Color(sunColor).multiplyScalar(6.5);
  const waterMat = keep(createWaterMaterial(atmo, new THREE.Color(night ? look.waterNight : look.water), sunHdr, painted.ripples));

  const tileSize = city.index.tileSize || TILE_SIZE;
  const sharedTilePlane = keep(new THREE.PlaneGeometry(tileSize, tileSize, city.ground ? 16 : 1, city.ground ? 16 : 1));
  sharedTilePlane.rotateX(-Math.PI / 2);
  // The ground maps arrive as ImageBitmaps, which WebGL uploads without flipping
  // (UNPACK_FLIP_Y is ignored for them): row 0, the tile's north edge, lands at
  // v = 0. Flip the quad's v so north stays north, or each tile's roads, parks
  // and coastline sit mirrored under its buildings.
  const tileUv = sharedTilePlane.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < tileUv.count; i++) tileUv.setY(i, 1 - tileUv.getY(i));

  // The ground is three layers within half a metre of each other: sea, the whole
  // city's base, then each tile's painted map. Depth cannot tell them apart far
  // away, so they are simply painted in order over the sky: sea and base write
  // no depth; only the tile ground (the top layer) writes it, with a normal test.
  // (No "always pass" depth tricks: phone GPUs that render in tiles and skip
  // hidden surfaces get those wrong, in flashing square blocks.)
  waterMat.depthWrite = false;
  const seaPlane = new THREE.Mesh(keep(new THREE.PlaneGeometry(60000, 60000)), waterMat);
  seaPlane.rotation.x = -Math.PI / 2;
  seaPlane.renderOrder = -3;
  group.add(seaPlane);

  const tileGroundMask = createTileGroundMask(city.index);
  keep(tileGroundMask.tex);
  const baseGround = keep(createBaseGround(city, night, atmo, tileGroundMask, tileSize, id === "dubai" ? undefined : `${base}assets/sky/${id}/overview.jpg`, `${base}assets/sky/${id}/`));
  baseGround.group.traverse((o) => {
    o.renderOrder = -2;
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m) m.depthWrite = false;
  });
  // A group's own render order sorts everything inside it first; keep it neutral.
  baseGround.group.renderOrder = 0;
  group.add(baseGround.group);
  Object.assign(waterMat.uniforms, { uNightMap: baseGround.carpet.uNightMap, uNightRect: baseGround.carpet.uNightRect, uCarpetOn: baseGround.carpet.uCarpetOn });
  const treeProto = keep(createTreePrototypes(id, atmo, quality < 2));
  treeProto.setNight(night);
  // Landmarks modelled in Blender where the city has them; the rest are built here.
  const models = await loadLandmarkModels(base, id, city.landmarks, atmo, city.groundAt);
  if (models) {
    keep(models);
    group.add(models.group);
  }
  const landmarks = keep(buildLandmarks(city.landmarks, atmo, models?.names, city.groundAt));
  group.add(landmarks.group);
  // The rest of the city as simple towers out to the horizon, where it has them.
  const skylineScale = { value: 600 };
  const skyline = await loadSkyline(base, id, city.index, atmo, city.groundAt, skylineScale, quality);
  const cityTop = quality > 0 ? keep(createCityTop(renderer, atmo, (skyline?.mesh.geometry as THREE.InstancedBufferGeometry | undefined) ?? null, landmarks.group, quality > 1)) : null;
  if (skyline) {
    keep(skyline);
    group.add(skyline.mesh, skyline.lights);
  }
  landmarks.group.traverse((o) => {
    o.castShadow = true;
    o.receiveShadow = true;
  });
  // The city moving: traffic and trains on the real roads and lines, boats on the water.
  // ?skytraffic=0 leaves it still, for comparison.
  const still = typeof location !== "undefined" && new URLSearchParams(location.search).get("skytraffic") === "0";
  const traffic = still ? null : keep(createTraffic(id, atmo, quality));
  if (traffic) group.add(traffic.group);
  const boats = still ? null : keep(createBoats(city, atmo, quality));
  if (boats) group.add(boats.group);
  let lastMove = -1;
  if (typeof location !== "undefined" && location.search.includes("skydebug")) Object.assign(window, { skyTraffic: traffic, skyBoats: boats });
  const clouds = keep(createClouds(city, atmo, await cloudTexture(), base));
  group.add(clouds.mesh);
  const rain = keep(createRain());
  group.add(rain.lines);
  const lift = keep(thermalTracers(city, atmo));
  group.add(lift.points);

  // Street lamps: glowing points, sized in metres so they shrink with distance,
  // never below a steady 1.5 px (smaller points shimmer as they cross pixels).
  const lampUniforms = { uScale: skylineScale };
  const lampMat = keep(
    new THREE.ShaderMaterial({
      uniforms: lampUniforms,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uScale;
        attribute float kind;
        varying float vFade;
        varying vec3 vColor;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float d = -mv.z;
          float px = uScale * (kind > 1.5 ? 2.4 : 1.8) / max(d, 1.0);
          // Below 3 px a lamp keeps a 3 px footprint and dims with the light it
          // would really cover, so distant lamps glow softly instead of twinkling.
          vFade = smoothstep(4500.0, 900.0, d) * min(1.0, (px * px) / 9.0);
          gl_PointSize = clamp(px, 3.0, 16.0);
          vColor = kind > 1.5 ? vec3(1.0, 0.78, 0.5) : vec3(1.0, 0.6, 0.26);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vFade;
        varying vec3 vColor;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float a = exp(-r * r * 4.0) * vFade;
          gl_FragColor = vec4(vColor * a * 2.2, a);
        }`,
    }),
  );
  lampMat.visible = night;

  let post: { composer: EffectComposer; pass: RenderPass; bloom?: UnrealBloomPass; output: OutputPass; fxaa: ShaderPass } | null = null;
  const activeTiles = new Map<string, ActiveTile>();
  const environment = { current: envFor(skyNow).env };

  const tint = new THREE.Color();
  const warm = new THREE.Color();
  const shadeTint = new THREE.Color();
  function applyTheme(st: SkyState) {
    skyNow = st;
    const isNight = st.night;
    night = isNight;
    uNight.value = isNight ? 1 : 0;
    const dir = isNight ? moonDir : dirFrom(st.elev, st.bearing);
    if (!isNight) {
      daySunDir.copy(dir);
      tuneSky(daySky, st, dir);
    }
    daySky.visible = !isNight;
    dusk.group.visible = isNight;
    atmo.uDusk.value = isNight ? st.dusk : 0;
    if (isNight) {
      const west = dirFrom(0, st.bearing);
      dusk.setDusk(st.dusk, west);
      const n = NIGHT_CITY[id];
      const more = DUSK_FILL[id];
      const k = st.dusk;
      atmo.uNMoonDir.value.copy(moonDir);
      atmo.uNAfterDir.value.set(west.x, 0, west.z).normalize();
      atmo.uNSky.value.setRGB(n.sky[0] + more.sky[0] * k, n.sky[1] + more.sky[1] * k, n.sky[2] + more.sky[2] * k);
      atmo.uNMoon.value.setRGB(...n.moon).multiplyScalar(1 - 0.35 * k);
      atmo.uNBounce.value.setRGB(...n.bounce).multiplyScalar(1 - 0.35 * k);
      atmo.uNAfter.value.setRGB(...more.after).multiplyScalar(k * k);
      const ns = NIGHT_SKY[id];
      const ds = DUSK_SKY[id];
      const between = (a: Rgb, b: Rgb, to: THREE.Color) => to.setRGB(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k);
      between([ns.mid[0] + ns.dome[0] * 0.6, ns.mid[1] + ns.dome[1] * 0.8, ns.mid[2] * 1.6 + ns.dome[2]], [ds.low[0] * 0.75, ds.low[1], ds.low[2] * 1.1], atmo.uNRim.value);
      between([ns.mid[0] * 1.6, ns.mid[1] * 1.8, ns.mid[2] * 2], ds.mid, atmo.uNZenith.value);
    }
    sunDirection.copy(dir);
    atmo.uSunDir.value.copy(dir);
    const set = envFor(st);
    atmo.uSkyCube.value = set.cube.texture;
    environment.current = set.env;
    // low: 1 with the sun on the horizon, 0 once it is well up. grey: how overcast.
    const low = isNight ? 0 : 1 - THREE.MathUtils.smoothstep(st.elev, 3, 32);
    const grey = Math.pow(st.cloud, 1.6);
    tint.setHex(sunColor).lerp(warm.setHex(0xff8f4d), low * 0.75).lerp(warm.setHex(0xdde3ea), grey * 0.7);
    const strength = isNight ? 0.35 : 6.5 * (0.4 + 0.6 * THREE.MathUtils.smoothstep(st.elev, 1, 20)) * (1 - 0.62 * grey) * (1 - 0.25 * st.rain);
    if (isNight) atmo.uSunGlow.value.set(0x000000);
    else atmo.uSunGlow.value.setHex(0xffc890).lerp(warm.setHex(0xff7a3c), low).multiplyScalar(1 - 0.8 * grey);
    const day = realLight(isNight);
    const dl = DAY_LOOK[id];
    atmo.uDay.value = day;
    if (!toonFixed) atmo.uToon.value = paintLook(isNight);
    // A low sun comes in under the clouds, so their shadows leave the city.
    atmo.uDayShade.value = dl.shade * (1 - grey) * (st.cloud > 0.02 ? 1 : 0) * (1 - 0.8 * low);
    atmo.uDayCloudCol.value.setRGB(1.35, 1.36, 1.38).lerp(warm.setRGB(1.5, 0.86, 0.55), low * (1 - 0.7 * grey));
    dl.glass.forEach((c, i) => atmo.uDayGlass.value[i].setRGB(...c));
    if (day > 0) {
      // By day the sun is near white and the shade is filled by the blue of the sky.
      tint.lerp(warm.setHex(dl.sun).lerp(shadeTint.setHex(0xffa55c), low * 0.9).lerp(shadeTint.setHex(0xdde3ea), grey * 0.7), day);
    }
    atmo.uFogDensity.value = (1 + (dl.haze * (1 + 0.3 * low) - 1) * day) * look.fog * (isNight ? NIGHT_HAZE[id] : 1) * st.haze * (1 + 0.7 * st.cloud * st.cloud) * (1 + 1.2 * st.rain);
    atmo.uFill.value = isNight ? 0.55 : 0.26 + 0.34 * grey + 0.06 * low;
    sun.color.copy(isNight ? warm.setHex(0x8ea4ff) : tint);
    sun.intensity = strength * (1 + (0.08 + 0.2 * low) * day);
    atmo.uDaySun.value.copy(tint).multiplyScalar(6.5 * (1 - 0.85 * grey));
    // What the city's walls, its mirror images and the water stand in.
    atmo.uCitySun.value.copy(sun.color).multiplyScalar(sun.intensity / Math.PI);
    sunHdr.copy(sun.color).multiplyScalar(isNight ? 0.2 : strength);
    hemi.color.setHex(isNight ? 0x3a4a80 : 0x9fc0e8);
    if (!isNight) hemi.color.lerp(warm.setHex(0xf0b48c), low * 0.45).lerp(warm.setHex(0xc9ced6), grey * 0.8);
    hemi.groundColor.setHex(isNight ? 0x3a2414 : 0x6b5a44);
    hemi.intensity = isNight ? 0.35 : 0.35 + 0.45 * grey;
    if (day > 0) {
      hemi.color.lerp(warm.setHex(dl.sky).lerp(shadeTint.setHex(id === "delhi" ? 0xccab94 : 0xb8abc0), low * 0.75).lerp(shadeTint.setHex(0xc9ced6), grey * 0.8), day);
      hemi.groundColor.lerp(warm.setHex(dl.bounce), day);
      hemi.intensity += (1.5 - 0.7 * low) * day * (1 - 0.8 * grey);
      atmo.uCitySky.value.copy(hemi.color).multiplyScalar(hemi.intensity / Math.PI + 0.12);
      // Daylight reaches into the water with the sun's height; a low sun mostly skims off it.
      atmo.uWaterLight.value.copy(atmo.uCitySky.value).add(shadeTint.copy(atmo.uCitySun.value).multiplyScalar(Math.max(0.05, dir.y)));
    }
    if (isNight) {
      // Trees, streets, bridges and landmarks stand in the same light as the buildings (NIGHT_GLSL).
      hemi.color.copy(atmo.uNSky.value).multiplyScalar(Math.PI);
      hemi.groundColor.copy(atmo.uNBounce.value).multiplyScalar(0.5 * Math.PI);
      hemi.intensity = 1;
      sun.color.copy(atmo.uNMoon.value).multiplyScalar(Math.PI);
      sun.intensity = 1;
    }
    // Under cloud the shadows go soft.
    const shadow = sun.shadow as THREE.LightShadow & { intensity?: number };
    if ("intensity" in shadow) shadow.intensity = 1 - 0.65 * grey;
    clouds.setSky(st.cloud, low, isNight, day);
    rain.setAmount(st.rain);
    (waterMat.uniforms.uDeep.value as THREE.Color).setHex(isNight ? look.waterNight : look.water).lerp(warm.setHex(dl.water), day);
    for (const t of activeTiles.values()) {
      if (t.groundMat) {
        t.groundMat.color.setHex(isNight ? NIGHT_GROUND : 0xffffff);
        t.groundMat.emissiveIntensity = isNight ? TILE_NIGHT_GLOW : 0;
      }
    }
    baseGround.setNight(isNight);
    treeProto.setNight(isNight);
    lampMat.visible = isNight;
    if (skyline) skyline.lights.visible = isNight;
    traffic?.setNight(isNight);
    bridgeMat.emissiveIntensity = isNight ? BRIDGE_GLOW : 0;
    renderer.toneMappingExposure = isNight ? 0.85 : 0.5 + 0.1 * low + 0.08 * grey;
  }
  applyTheme(skyNow);

  // ---------- Web Worker + tile streamer ----------
  const tileGroup = new THREE.Group();
  group.add(tileGroup);
  const workerInstance = getSharedWorker();
  if (workerInstance && !sentSeaCities.has(id)) {
    sentSeaCities.add(id);
    const seaMsg: WorkerMessageIn = {
      kind: "sea",
      cityId: id,
      sea: city.sea ? { half: city.data.half, cell: city.sea.cell, cols: city.sea.cols, rows: city.sea.rows, mask: city.sea.mask } : null,
      ground: city.ground,
      bridges: city.bridges,
      tileSize,
    };
    workerInstance.postMessage(seaMsg);
  }

  let localBridges: BridgeNetIndex | null | undefined;
  function buildInWorker(buffer: ArrayBuffer, lod: TileLod, needCollision: boolean): Promise<WorkerResponse> {
    const worker = getSharedWorker();
    if (worker) {
      return new Promise((resolve) => {
        const reqId = sharedNextJobId++;
        sharedPending.set(reqId, resolve);
        const copy = buffer.slice(0);
        const msg: WorkerMessageIn = { kind: "build", id: reqId, cityId: id, lod, quality, tileSize, needCollision, buffer: copy };
        worker.postMessage(msg, [copy]);
      });
    }
    const decoded = decodeTile(buffer, tileSize);
    const sea = city.sea ? { half: city.data.half, cell: city.sea.cell, cols: city.sea.cols, rows: city.sea.rows, mask: city.sea.mask } : null;
    localBridges ??= loadBridgeNet(city.bridges, tileSize);
    const data = buildTileGeometry(decoded, id, lod, tileSize, sea, quality, city.ground, localBridges);
    return Promise.resolve({ id: 0, data, collision: needCollision ? decoded : undefined });
  }

  const buildingTile = new Map<string, TileLod>();
  const maxAniso = Math.min(4, renderer.capabilities.getMaxAnisotropy());

  async function fetchTileRaw(tx: number, tz: number): Promise<ArrayBuffer | null> {
    const key = `${tx},${tz}`;
    if (!city.tileSet.has(key)) return null;
    const cacheKey = `${id}:${key}`;
    const cached = sharedRawCache.get(cacheKey);
    if (cached) return cached;
    let p = sharedInFlight.get(cacheKey);
    if (!p) {
      p = fetch(`${base}assets/sky/${id}/t_${tx}_${tz}.bin`)
        .then((res) => (res.ok ? res.arrayBuffer() : null))
        .catch(() => null);
      sharedInFlight.set(cacheKey, p);
    }
    const buf = await p;
    sharedInFlight.delete(cacheKey);
    if (buf && !disposed) {
      sharedRawCache.set(cacheKey, buf);
      sharedRawOrder.push(cacheKey);
      while (sharedRawOrder.length > 160) sharedRawCache.delete(sharedRawOrder.shift()!);
    }
    return buf;
  }

  const tmpMat = new THREE.Matrix4();
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpAxis = new THREE.Vector3(0, 1, 0);
  const tmpColor = new THREE.Color();
  const tmpSize = new THREE.Vector2();
  const groundKey = "ground-tile-v2";
  // Rivers, lakes and shallows are painted into the tiles; by day that paint turns into water.
  const paint = waterPaints(id);
  const inlandWater = {
    uNormals: waterMat.uniforms.uNormals,
    uTime: atmo.uTime,
    uDeep: waterMat.uniforms.uDeep,
    uPaintWater: { value: new THREE.Color(paint.water) },
    uPaintPool: { value: new THREE.Color(paint.pool) },
    // Only a city by the sea has shallows; elsewhere this matches nothing.
    uPaintShallow: { value: city.sea ? new THREE.Color(paint.shallow) : new THREE.Color(-9, -9, -9) },
  };
  const groundDetail = (shader: THREE.WebGLProgramParametersWithUniforms) => {
    // Fine grain in world space, so the ground holds up when the plane skims low.
    Object.assign(shader.uniforms, dayGroundUniforms(id, look.groundDay), inlandWater);
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nfloat gHash(vec2 p){return fract(sin(dot(p, vec2(41.3, 289.1))) * 15731.743);}")
      .replace("void main() {", `${DAY_GROUND_GLSL}\n${cityMirrorGlsl(16, 1.34)}\n${WATER_GLSL}\n${SHORE_GLSL}\nvoid main() {`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gWater;")
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec3 gWater = vec3(0.0);
        if (uDay > 0.5) gWater = shoreWater(diffuseColor);
        {
          vec2 q = vAtmoPos.xz;
          float n = gHash(floor(q * 0.8)) * 0.5 + gHash(floor(q * 0.21)) * 0.5;
          float near = 1.0 - smoothstep(200.0, 900.0, length(cameraPosition - vAtmoPos));
          if (uDay > 0.0) {
            #ifdef USE_EMISSIVEMAP
              // The tile's street map, blurred to about a block: how built-up it is here.
              float lod = log2(float(textureSize(emissiveMap, 0).x)) - 3.6;
              float town = smoothstep(0.0015, 0.011, dot(textureLod(emissiveMap, vEmissiveMapUv, lod).rgb, vec3(0.3333)));
            #else
              float town = 0.0;
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, dayGround(diffuseColor.rgb, q, town, length(cameraPosition - vAtmoPos)), uDay);
          }
          float lawn = smoothstep(0.012, 0.05, diffuseColor.g - max(diffuseColor.r, diffuseColor.b)) * uDay;
          if (lawn > 0.0) {
            // Grass: worn and dry in places, greener where water lies, mown in faint lanes,
            // and rough as grass is when you skim over it. The painted crowns of far woods stay.
            float gd = length(cameraPosition - vAtmoPos), gp = max(fwidth(q.x), fwidth(q.y));
            float big = dayPatch(q / 47.0), mid = dayPatch(q / 13.0 + 5.0), small_ = mix(dayPatch(q / 3.1 + 2.0), 0.5, smoothstep(0.8, 2.6, gp));
            float blade = mix(gHash(floor(q * 3.0)) * 0.6 + gHash(floor(q * 7.0)) * 0.4, 0.5, smoothstep(0.12, 0.5, gp));
            float wet = big * 0.5 + mid * 0.32 + small_ * 0.18;
            vec3 grass = mix(vec3(0.150, 0.168, 0.062), vec3(0.066, 0.118, 0.032), smoothstep(0.32, 0.68, wet));
            grass = mix(grass, vec3(0.265, 0.225, 0.120), smoothstep(0.66, 0.84, 1.0 - wet) * 0.7);
            grass *= (0.92 + 0.66 * blade) * (0.94 + 0.12 * step(0.5, fract((q.x + q.y * 0.35) / 9.0)) * (1.0 - smoothstep(1.0, 3.0, gp)));
            #ifdef USE_MAP
              // Keep the paint's own light and dark (tree shade, paths beneath), only softer.
              float was = dot(diffuseColor.rgb, vec3(0.33)), mean = dot(textureLod(map, vMapUv, 5.0).rgb, vec3(0.33));
              grass *= clamp(mix(1.0, was / max(mean, 0.01), 0.35), 0.6, 1.4);
            #endif
            diffuseColor.rgb = mix(diffuseColor.rgb, grass, lawn * mix(0.94, 0.55, smoothstep(500.0, 1500.0, gd)));
          }
          diffuseColor.rgb *= 1.0 + (n - 0.5) * 0.14 * near;
        }`,
      );
  };

  function assembleTileGroup(data: BuiltTileData): ActiveTile {
    const g = new THREE.Group();
    const tileDisposables: { dispose(): void }[] = [];
    const track = <T extends { dispose(): void }>(d: T) => (tileDisposables.push(d), d);
    let groundMat: THREE.MeshLambertMaterial | undefined;

    if (data.groundBitmap) {
      const gTex = track(new THREE.CanvasTexture(data.groundBitmap));
      gTex.colorSpace = THREE.SRGBColorSpace;
      gTex.flipY = false; // ignored for ImageBitmaps anyway; the quad's UVs do it
      gTex.anisotropy = maxAniso;
      gTex.wrapS = gTex.wrapT = THREE.ClampToEdgeWrapping;
      let nTex: THREE.CanvasTexture | null = null;
      if (data.nightBitmap) {
        nTex = track(new THREE.CanvasTexture(data.nightBitmap));
        nTex.colorSpace = THREE.SRGBColorSpace;
        nTex.flipY = false;
        nTex.wrapS = nTex.wrapT = THREE.ClampToEdgeWrapping;
      }
      groundMat = track(
        withAtmosphere(
          new THREE.MeshLambertMaterial({
            map: gTex,
            color: night ? NIGHT_GROUND : 0xffffff,
            emissive: 0xffffff,
            emissiveMap: nTex,
            emissiveIntensity: night ? TILE_NIGHT_GLOW : 0,
            // The sea is cut out of the map: blend over the sea and base below,
            // still in the opaque pass and in order (colour only, see the base).
            blending: THREE.CustomBlending,
            blendSrc: THREE.SrcAlphaFactor,
            blendDst: THREE.OneMinusSrcAlphaFactor,
            blendSrcAlpha: THREE.ZeroFactor,
            blendDstAlpha: THREE.OneFactor,
          }),
          atmo,
          groundKey,
          groundDetail,
        ),
      );
      const cx = (data.tx + 0.5) * tileSize;
      const cz = (data.tz + 0.5) * tileSize;
      let plane = sharedTilePlane;
      if (city.ground) {
        // The tile's map laid over the land: a 16 x 16 grid (62 m squares) is
        // finer than the 120 m height data, so every rise shows without seams.
        plane = track(sharedTilePlane.clone());
        liftToGround(plane, city.groundAt, cx, cz, 0.45);
      }
      const quad = new THREE.Mesh(plane, groundMat);
      quad.position.set(cx, city.ground ? 0 : 0.45, cz);
      quad.receiveShadow = true;
      quad.renderOrder = -1;
      g.add(quad);
    }

    if (data.buildings) {
      const b = data.buildings;
      const geo = track(new THREE.BufferGeometry());
      geo.setIndex(new THREE.BufferAttribute(b.index, 1));
      geo.setAttribute("position", new THREE.BufferAttribute(b.pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(b.nrm, 3));
      geo.setAttribute("uv", new THREE.BufferAttribute(b.uv, 2));
      geo.setAttribute("color", new THREE.BufferAttribute(b.color, 3));
      geo.setAttribute("info", new THREE.BufferAttribute(b.info, 3));
      geo.setAttribute("edge", new THREE.BufferAttribute(b.edge, 4));
      const mesh = new THREE.Mesh(geo, buildingMat);
      mesh.castShadow = data.lod === 0;
      mesh.receiveShadow = data.lod < 2;
      g.add(mesh);
    }
    if (data.rails) {
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.BufferAttribute(data.rails.pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(data.rails.color, 3));
      geo.computeVertexNormals();
      const rails = new THREE.Mesh(geo, railMat);
      rails.castShadow = rails.receiveShadow = true;
      g.add(rails);
    }
    if (data.bridges) {
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.BufferAttribute(data.bridges.pos, 3));
      geo.setAttribute("color", new THREE.BufferAttribute(data.bridges.color, 3));
      const gl = data.bridges.glow;
      const uv = new Float32Array(gl.length * 2);
      for (let i = 0; i < gl.length; i++) {
        uv[i * 2] = 0.25 + 0.5 * gl[i];
        uv[i * 2 + 1] = 0.5;
      }
      geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const decks = new THREE.Mesh(geo, bridgeMat);
      decks.castShadow = data.lod === 0;
      decks.receiveShadow = true;
      g.add(decks);
    }
    if (data.trees && data.trees.length >= 5 && quality > 0) {
      // no trees on a stadium's field or in its stands
      const fields = city.landmarks.filter((lm) => lm.kind === "stadium");
      const spots: number[] = [];
      for (let i = 0; i < data.trees.length; i += 5) {
        const x = data.trees[i];
        const z = data.trees[i + 1];
        if (fields.some((lm) => Math.hypot(x - lm.x, z - lm.z) < lm.radius + 4)) continue;
        for (let k = 0; k < 5; k++) spots.push(data.trees[i + k]);
      }
      const trees = spots.length === data.trees.length ? data.trees : new Float32Array(spots);
      const count = trees.length / 5;
      if (count > 0) {
        const crowns = track(new THREE.InstancedMesh(data.lod === 0 ? treeProto.crown : treeProto.midCrown, data.lod === 0 ? treeProto.crownMat : treeProto.midCrownMat, count));
        const trunks = track(new THREE.InstancedMesh(data.lod === 0 ? treeProto.trunk : treeProto.midTrunk, treeProto.trunkMat, count));
        for (let i = 0; i < count; i++) {
          const x = trees[i * 5];
          const z = trees[i * 5 + 1];
          const s = trees[i * 5 + 2];
          const yaw = trees[i * 5 + 3];
          const cIdx = trees[i * 5 + 4] | 0;
          tmpPos.set(x, city.groundAt(x, z) + 0.45, z);
          tmpQuat.setFromAxisAngle(tmpAxis, yaw);
          tmpScale.set(s, s * 1.05, s);
          tmpMat.compose(tmpPos, tmpQuat, tmpScale);
          crowns.setMatrixAt(i, tmpMat);
          trunks.setMatrixAt(i, tmpMat);
          crowns.setColorAt(i, tmpColor.setHex(treeProto.palette[cIdx % treeProto.palette.length]));
        }
        crowns.instanceMatrix.needsUpdate = true;
        trunks.instanceMatrix.needsUpdate = true;
        if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
        crowns.computeBoundingSphere();
        trunks.computeBoundingSphere();
        crowns.castShadow = true;
        g.add(crowns, trunks);
      }
    }
    if (data.lights && data.lights.length >= 4) {
      const n = data.lights.length / 4;
      const pos = new Float32Array(n * 3);
      const kind = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = data.lights[i * 4], z = data.lights[i * 4 + 1];
        pos[i * 3] = x;
        pos[i * 3 + 1] = 9 + data.lights[i * 4 + 3] + city.groundAt(x, z);
        pos[i * 3 + 2] = z;
        kind[i] = data.lights[i * 4 + 2];
      }
      const geo = track(new THREE.BufferGeometry());
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("kind", new THREE.BufferAttribute(kind, 1));
      const lamps = new THREE.Points(geo, lampMat);
      lamps.renderOrder = 3;
      g.add(lamps);
    }
    return { key: `${data.tx},${data.tz}`, tx: data.tx, tz: data.tz, lod: data.lod, group: g, disposables: tileDisposables, groundMat };
  }

  function disposeTile(tile: ActiveTile) {
    tileGroup.remove(tile.group);
    skyline?.setTile(tile.tx, tile.tz, false);
    tileGroundMask.set(tile.tx, tile.tz, false);
    tile.disposables.forEach((d) => d.dispose());
  }

  async function loadTileAtLod(tx: number, tz: number, lod: TileLod) {
    const key = `${tx},${tz}`;
    const existing = activeTiles.get(key);
    if (existing && existing.lod === lod) return;
    if (buildingTile.get(key) === lod) return;
    buildingTile.set(key, lod);
    const buf = await fetchTileRaw(tx, tz);
    if (!buf || disposed) {
      buildingTile.delete(key);
      return;
    }
    const needCollision = !city.hasTile(tx, tz);
    const resp = await buildInWorker(buf, lod, needCollision);
    buildingTile.delete(key);
    if (disposed) {
      resp.data.groundBitmap?.close();
      resp.data.nightBitmap?.close();
      return;
    }
    if (resp.collision && !city.hasTile(tx, tz)) city.addTile(resp.collision);
    // Uploading a tile (a 1k ground map, a few hundred thousand vertices) takes a
    // few milliseconds; tiles queue up and go in one per frame, so flight never stalls.
    if (direct) install(resp.data);
    else ready.push(resp.data);
  }

  const ready: BuiltTileData[] = [];
  let direct = false;
  function install(data: BuiltTileData) {
    const key = `${data.tx},${data.tz}`;
    const prev = activeTiles.get(key);
    if (prev) disposeTile(prev);
    const next = assembleTileGroup(data);
    activeTiles.set(key, next);
    if (traffic && (data.lanes || !traffic.hasFullTile(key))) traffic.addTile(key, data.lanes ? unpackLanes(data.lanes) : null, data.lod < 2);
    tileGroup.add(next.group);
    skyline?.setTile(data.tx, data.tz, true);
    if (next.groundMat) tileGroundMask.set(data.tx, data.tz, true);
  }

  let lastStreamX = Infinity;
  let lastStreamZ = Infinity;
  const ringRadius = () => (quality === 0 ? 1 : quality === 1 ? 3 : 4);
  // Everything streamed is fully hazed out before the edge of the loaded ring.
  const setEdge = () => {
    // With the far skyline the city is there all the way out: only the air hazes it.
    if (skyline) {
      atmo.uEdge.value.set(1e6, 2e6);
      return;
    }
    const end = (ringRadius() - 0.5) * tileSize;
    atmo.uEdge.value.set(end * 0.5, end);
  };
  setEdge();

  function desiredTiles(x: number, z: number) {
    const cx = Math.floor(x / tileSize);
    const cz = Math.floor(z / tileSize);
    const maxR = ringRadius();
    const wanted: { tx: number; tz: number; dist: number; lod: TileLod }[] = [];
    for (let dx = -maxR; dx <= maxR; dx++) {
      for (let dz = -maxR; dz <= maxR; dz++) {
        // Distance from the plane to the tile's nearest edge, in tiles.
        const fx = x / tileSize - (cx + dx + 0.5);
        const fz = z / tileSize - (cz + dz + 0.5);
        const dist = Math.hypot(Math.max(0, Math.abs(fx) - 0.5), Math.max(0, Math.abs(fz) - 0.5));
        if (dist > maxR - 0.4) continue;
        const tx = cx + dx;
        const tz = cz + dz;
        if (!city.tileSet.has(`${tx},${tz}`)) continue;
        let lod: TileLod = quality === 0 ? (dist < 0.1 ? 1 : 2) : dist < 0.55 ? 0 : dist < 1.6 ? 1 : 2;
        // Hysteresis: a tile near a boundary keeps its detail, so it does not pop back and forth.
        const cur = activeTiles.get(`${tx},${tz}`)?.lod;
        if (quality > 0 && cur !== undefined && cur !== lod) {
          const edge = Math.min(Math.abs(dist - 0.55), Math.abs(dist - 1.6));
          if (edge < 0.25) lod = cur;
        }
        wanted.push({ tx, tz, dist, lod });
      }
    }
    wanted.sort((a, b) => a.dist - b.dist);
    return wanted;
  }

  function updateStream(x: number, z: number) {
    if (disposed) return;
    if (Math.hypot(x - lastStreamX, z - lastStreamZ) < 120) return;
    lastStreamX = x;
    lastStreamZ = z;
    const wanted = desiredTiles(x, z);
    const keepKeys = new Set<string>(wanted.map((w) => `${w.tx},${w.tz}`));
    const cx = Math.floor(x / tileSize);
    const cz = Math.floor(z / tileSize);
    const unloadR = ringRadius() + 1.5;
    for (const [key, tile] of activeTiles) {
      if (!keepKeys.has(key) && Math.hypot(tile.tx - cx, tile.tz - cz) > unloadR) {
        disposeTile(tile);
        activeTiles.delete(key);
        city.removeTile(tile.tx, tile.tz);
        traffic?.removeTile(key);
      }
    }
    let queued = 0;
    for (const w of wanted) {
      const key = `${w.tx},${w.tz}`;
      const cur = activeTiles.get(key);
      if (cur && cur.lod === w.lod) continue;
      if (buildingTile.get(key) === w.lod) continue;
      void loadTileAtLod(w.tx, w.tz, w.lod);
      if (++queued >= 4) break;
    }
  }

  async function ensureAround(x: number, z: number) {
    lastStreamX = x;
    lastStreamZ = z;
    // The tile under the plane goes in at once; the ring around it streams in a
    // tile per frame, so the page never freezes while the city appears.
    const wanted = desiredTiles(x, z);
    direct = true;
    await Promise.all(wanted.filter((w) => w.dist < 0.01).map((w) => loadTileAtLod(w.tx, w.tz, w.lod)));
    direct = false;
    for (const w of wanted) if (w.dist >= 0.01) void loadTileAtLod(w.tx, w.tz, w.lod);
  }

  async function prepare(x: number, z: number, onProgress: (done: number) => void) {
    lastStreamX = x;
    lastStreamZ = z;
    for (const d of ready.splice(0)) install(d);
    const wanted = desiredTiles(x, z).filter((w) => activeTiles.get(`${w.tx},${w.tz}`)?.lod !== w.lod);
    let done = 0;
    onProgress(wanted.length ? 0 : 1);
    direct = true;
    await Promise.all(
      wanted.map((w) =>
        loadTileAtLod(w.tx, w.tz, w.lod).then(() => {
          done++;
          onProgress(done / wanted.length);
        }),
      ),
    );
    direct = false;
    for (const d of ready.splice(0)) install(d);
  }

  return {
    atmo,
    group,
    sun,
    sunDirection,
    prepare,
    get environment() {
      return environment.current;
    },
    get environmentIntensity() {
      // Full-strength reflections by day (look.ts turns the flat fill down separately);
      // at night glass mirrors mostly darkness.
      return night ? 0.35 : 1;
    },
    setPlaying(playing) { lift.points.visible = playing; },
    setSky(st: SkyState) {
      applyTheme(st);
    },
    setQuality(nextQ: number) {
      if (nextQ !== quality) lastStreamX = Infinity;
      quality = nextQ;
      setEdge();
      traffic?.setQuality(nextQ);
    },
    ensureAround,
    updateStream,
    update(time: number) {
      atmo.uTime.value = time;
      const next = ready.shift();
      if (next && !disposed) install(next);
      const pulse = 0.45 + 0.55 * Math.sin(time * 3.4);
      for (const b of landmarks.beacons) {
        b.visible = night;
        if (night) {
          const s = 15 + pulse * 10;
          b.scale.set(s, s, 1);
        }
      }
    },
    render(scene, camera) {
      const cam = camera as THREE.PerspectiveCamera;
      rain.follow(cam, atmo.uTime.value);
      const now = atmo.uTime.value;
      const dt = lastMove < 0 ? 0 : Math.max(0, now - lastMove);
      lastMove = now;
      traffic?.update(dt, cam.position.x, cam.position.y, cam.position.z);
      boats?.update(dt, cam.position.x, cam.position.z);
      clouds.drift(dt);
      atmo.uDayDrift.value.copy(clouds.drifted);
      if (!night) cityTop?.update(cam.position.x, cam.position.z);
      if (night) {
        // Even on phones the city needs a single-sample target: the canvas used
        // for direct daylight rendering has MSAA. Only the final quad touches it.
        if (!post) {
          const size = renderer.getSize(tmpSize);
          // No multisampling here (it halves the frame rate on integrated GPUs);
          // a cheap FXAA pass after tone mapping smooths the edges instead.
          const target = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType });
          const composer = new EffectComposer(renderer, target);
          composer.setPixelRatio(renderer.getPixelRatio());
          composer.setSize(size.x, size.y);
          const pass = new RenderPass(scene, camera);
          const output = new OutputPass();
          const fxaa = new ShaderPass(FXAAShader);
          composer.addPass(pass);
          composer.addPass(output);
          composer.addPass(fxaa);
          const px = renderer.getPixelRatio();
          fxaa.material.uniforms.resolution.value.set(1 / (size.x * px), 1 / (size.y * px));
          post = { composer, pass, output, fxaa };
        }
        if (quality >= 2 && !post.bloom) {
          const size = renderer.getSize(tmpSize);
          post.bloom = new UnrealBloomPass(size, 0.75, 0.55, 0.55);
          post.composer.insertPass(post.bloom, 1);
        }
        if (post.bloom) post.bloom.enabled = quality >= 2;
        post.pass.scene = scene;
        post.pass.camera = camera;
        lampUniforms.uScale.value = renderer.getDrawingBufferSize(tmpSize).y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
        daySky.position.copy(camera.position);
        dusk.group.position.copy(camera.position);
        post.composer.render();
        return;
      }
      lampUniforms.uScale.value = renderer.getDrawingBufferSize(tmpSize).y / (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2));
      daySky.position.copy(camera.position);
      dusk.group.position.copy(camera.position);
      renderer.render(scene, camera);
    },
    setSize(width: number, height: number) {
      if (!post) return;
      const px = renderer.getPixelRatio();
      post.composer.setPixelRatio(px);
      post.composer.setSize(width, height);
      post.fxaa.material.uniforms.resolution.value.set(1 / (width * px), 1 / (height * px));
    },
    dispose() {
      disposed = true;
      pmrem.dispose();
      for (const d of ready.splice(0)) {
        d.groundBitmap?.close();
        d.nightBitmap?.close();
      }
      for (const tile of activeTiles.values()) disposeTile(tile);
      activeTiles.clear();
      if (post) {
        post.output.dispose();
        post.fxaa.dispose();
        post.bloom?.dispose();
        post.composer.dispose();
      }
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * The site's paper plane, folded: a dart with two wing facets either side of a
 * crease, a keel folded down the middle, and the brand's orange on the folded-up
 * wingtips and trailing edge. Flat shading lets every fold catch the sun.
 */
export function paperPlane() {
  // White and a light grey: they tint the printed boarding-pass texture (set later).
  const paper = new THREE.Color(0xffffff);
  const shade = new THREE.Color(0xe6e2da);
  const orange = new THREE.Color(0xff4d1c);
  const positions: number[] = [];
  const colors: number[] = [];
  const tri = (a: number[], b: number[], c: number[], col: THREE.Color) => {
    positions.push(...a, ...b, ...c);
    for (let i = 0; i < 3; i++) colors.push(col.r, col.g, col.b);
  };
  const nose = [0, 0.05, -1.95];
  const rear = [0, 0.05, 1.0];
  const keelBottom = [0, -0.46, 0.95];
  const keelFront = [0, -0.08, -1.2];
  for (const s of [-1, 1]) {
    const crease = [s * 0.5, 0.11, 1.0];
    const tip = [s * 1.28, 0.22, 1.0];
    const winglet = [s * 1.36, 0.58, 1.0];
    const wingletFront = [s * 1.3, 0.24, 0.25];
    const edgeIn = [s * 0.5, 0.1, 0.82];
    const edgeOut = [s * 1.22, 0.21, 0.84];
    tri(nose, crease, rear, s < 0 ? paper : shade);
    tri(nose, tip, crease, s < 0 ? shade : paper);
    tri(tip, winglet, wingletFront, orange);
    // The trailing-edge stripe.
    tri(edgeIn, edgeOut, tip, orange);
    tri(edgeIn, tip, crease, orange);
  }
  tri(nose, rear, keelBottom, shade);
  tri(nose, keelBottom, keelFront, paper);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  // The sheet seen from above: the print is laid flat across the wings, nose to tail.
  const uvs: number[] = [];
  for (let i = 0; i < positions.length; i += 3) uvs.push((positions[i] + 1.4) / 2.8, 1 - (positions[i + 2] + 1.95) / 2.95);
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.75, flatShading: true, emissive: 0xfff4e2, emissiveIntensity: 0.18 }),
  );
  mesh.castShadow = true;
  const plane = new THREE.Group();
  plane.add(mesh);
  mesh.scale.setScalar(1.45);
  return plane;
}

/** Print the boarding pass (painted procedurally) onto the paper plane. */
export function printPlane(plane: THREE.Object3D, anisotropy: number) {
  const tex = boardingPassTexture();
  tex.anisotropy = Math.min(8, anisotropy);
  plane.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (m && "map" in m) {
      m.map = tex;
      m.emissiveMap = tex;
      m.needsUpdate = true;
    }
  });
}

/**
 * Wingtip vapour: two ribbons that taper and fade with age, and fade out near
 * the camera so a trail never smears across the screen.
 */
export function createContrails(length = 72) {
  const group = new THREE.Group();
  const uniforms = { uOpacity: { value: 0.4 } };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      attribute float age;
      varying float vAge;
      varying float vNear;
      void main() {
        vAge = age;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNear = smoothstep(6.0, 26.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying float vAge;
      varying float vNear;
      void main() {
        float a = pow(1.0 - vAge, 1.6) * smoothstep(0.0, 0.04, vAge) * vNear * uOpacity;
        gl_FragColor = vec4(vec3(1.0, 0.99, 0.97), a);
        #include <colorspace_fragment>
      }`,
  });
  const ages = new Float32Array(length * 2);
  for (let i = 0; i < length; i++) ages[i * 2] = ages[i * 2 + 1] = i / (length - 1);
  const ribbons = [0, 1].map(() => {
    const pos = new Float32Array(length * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i < length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("age", new THREE.BufferAttribute(ages, 1));
    geo.setIndex(idx);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.frustumCulled = false;
    group.add(mesh);
    return { geo, pos };
  });
  const tip = new THREE.Vector3();
  const right = new THREE.Vector3();
  let count = 0;
  return {
    group,
    reset() {
      count = 0;
    },
    update(plane: THREE.Object3D, boosting: boolean) {
      right.set(1, 0, 0).applyQuaternion(plane.quaternion);
      uniforms.uOpacity.value += ((boosting ? 0.75 : 0.42) - uniforms.uOpacity.value) * 0.1;
      const halfW = boosting ? 0.2 : 0.1;
      for (let s = 0; s < 2; s++) {
        const arr = ribbons[s].pos;
        arr.copyWithin(6, 0, (length - 1) * 6);
        tip.set(s ? 1.95 : -1.95, 0.75, 1.45).applyQuaternion(plane.quaternion).add(plane.position);
        arr[0] = tip.x - right.x * halfW;
        arr[1] = tip.y - right.y * halfW;
        arr[2] = tip.z - right.z * halfW;
        arr[3] = tip.x + right.x * halfW;
        arr[4] = tip.y + right.y * halfW;
        arr[5] = tip.z + right.z * halfW;
        if (count < length) {
          for (let i = Math.max(1, count); i < length; i++) arr.copyWithin(i * 6, 0, 6);
        }
        // The trail spreads as it ages, like vapour.
        for (let i = 1; i < length; i++) {
          const grow = 1 + (i / length) * 0.04;
          const mx = (arr[i * 6] + arr[i * 6 + 3]) * 0.5;
          const my = (arr[i * 6 + 1] + arr[i * 6 + 4]) * 0.5;
          const mz = (arr[i * 6 + 2] + arr[i * 6 + 5]) * 0.5;
          for (let k = 0; k < 2; k++) {
            arr[i * 6 + k * 3] = mx + (arr[i * 6 + k * 3] - mx) * grow;
            arr[i * 6 + k * 3 + 1] = my + (arr[i * 6 + k * 3 + 1] - my) * grow;
            arr[i * 6 + k * 3 + 2] = mz + (arr[i * 6 + k * 3 + 2] - mz) * grow;
          }
        }
        (ribbons[s].geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      count = Math.min(length, count + 1);
    },
    dispose() {
      ribbons.forEach((r) => r.geo.dispose());
      mat.dispose();
    },
  };
}

/**
 * A burst of sparks when the plane threads a ring: one draw call, a pool of
 * particles flung outward from the ring's rim, fading as they fall.
 */
export function createBursts(max = 240) {
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const life = new Float32Array(max);
  const col = new Float32Array(max * 3);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geo.setAttribute("life", new THREE.BufferAttribute(life, 1));
  geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float life;
      attribute vec3 color;
      varying float vLife;
      varying vec3 vColor;
      void main() {
        vLife = life;
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = life > 0.0 ? min(64.0, 900.0 * (0.4 + life) / -mv.z) : 0.0;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vLife;
      varying vec3 vColor;
      void main() {
        if (vLife <= 0.0) discard;
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.0, d) * vLife;
        gl_FragColor = vec4(vColor * a * 1.6, a);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  let next = 0;
  let live = false;
  const c = new THREE.Color();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3();
  const n = new THREE.Vector3();
  return {
    points,
    emit(at: THREE.Vector3, normal: THREE.Vector3, radius: number, hex: number, count = 90) {
      n.copy(normal).normalize();
      side.set(0, 1, 0).cross(n);
      if (side.lengthSq() < 0.01) side.set(1, 0, 0);
      side.normalize();
      up.copy(n).cross(side).normalize();
      for (let i = 0; i < count; i++) {
        const k = next;
        next = (next + 1) % max;
        const a = Math.random() * Math.PI * 2;
        const ox = Math.cos(a) * radius;
        const oy = Math.sin(a) * radius;
        pos[k * 3] = at.x + side.x * ox + up.x * oy;
        pos[k * 3 + 1] = at.y + side.y * ox + up.y * oy;
        pos[k * 3 + 2] = at.z + side.z * ox + up.z * oy;
        const sp = 6 + Math.random() * 14;
        vel[k * 3] = (side.x * Math.cos(a) + up.x * Math.sin(a)) * sp + n.x * 8;
        vel[k * 3 + 1] = (side.y * Math.cos(a) + up.y * Math.sin(a)) * sp + n.y * 8;
        vel[k * 3 + 2] = (side.z * Math.cos(a) + up.z * Math.sin(a)) * sp + n.z * 8;
        life[k] = 1;
        live = true;
        c.setHex(hex).lerp(new THREE.Color(0xffffff), Math.random() * 0.5);
        col.set([c.r, c.g, c.b], k * 3);
      }
    },
    update(dt: number) {
      if (!live) return;
      live = false;
      for (let k = 0; k < max; k++) {
        if (life[k] <= 0) continue;
        life[k] = Math.max(0, life[k] - dt * 1.1);
        live ||= life[k] > 0;
        vel[k * 3 + 1] -= 9 * dt;
        pos[k * 3] += vel[k * 3] * dt;
        pos[k * 3 + 1] += vel[k * 3 + 1] * dt;
        pos[k * 3 + 2] += vel[k * 3 + 2] * dt;
      }
      geo.attributes.position.needsUpdate = true;
      geo.attributes.life.needsUpdate = true;
      geo.attributes.color.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
