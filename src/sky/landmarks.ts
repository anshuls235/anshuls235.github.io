// Hero landmarks modelled in Blender (scripts/blender/dubai_landmarks.py) and
// packed as one small quantized glTF. Every surface carries its base colour with
// baked ambient occlusion, and UVs in decimetres around and up the facade, so
// the shaders here draw mullions, floor lines and lit windows at true size.
// All patterns are box-filtered: with distance they settle into their average
// instead of shimmering.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { NIGHT_GLSL, withAtmosphere, type Atmosphere } from "./look";
import type { CityId, CityLandmark } from "./citydata";

/** Cities that have Blender models, and the file that holds them. */
const MODELS: Partial<Record<CityId, string>> = { dubai: "landmarks.glb", delhi: "landmarks.glb", bengaluru: "landmarks.glb" };

/** Facing of each model (radians about the vertical), from the real buildings. */
const YAW: Record<string, number> = {
  "Burj Al Arab": 0.75, // the sail faces the beach
  "Ain Dubai": -1.37, // along its base in the map data, face-on to JBR
  "Atlantis The Palm": 0.8, // looking down the Palm's trunk
  "Museum of the Future": 0.8, // the ring stands along Sheikh Zayed Road
  "JW Marriott Marquis": 0.92, // the twin towers as the map data has them
  "Princess Tower": -0.714, // square to its footprint in the map data
};

type Kind = "glass" | "metal" | "matte" | "sail" | "led" | "ledCool" | "windows" | "museum" | "frame";

const KIND: Record<string, Kind> = {
  bk_glass: "glass",
  glass_blue: "glass",
  glass_bronze: "glass",
  cayan: "glass",
  bk_steel: "metal",
  steel: "museum",
  pod: "metal",
  white: "matte",
  stone: "matte",
  teal: "matte",
  green: "matte",
  sand: "matte",
  paving: "matte",
  helipad: "matte",
  sail: "sail",
  coral: "windows",
  // Delhi and Bengaluru (scripts/blender/india_landmarks.py): stone walls are matte
  // with floodlights; the government buildings' windowed ranges light up at night
  rb_windows: "windows",
  vs_windows: "windows",
  hc_windows: "windows",
  led: "led",
  // Dubai Frame and Emirates Towers
  frame_gold: "frame",
  frame_glass: "glass",
  et_glass: "glass",
  et_alu: "metal",
  // Chinnaswamy's roof carries solar panels
  solar: "metal",
};

/** Glass whose frame is light stone rather than metal (linear colour). */
const STONE_FRAME: Record<string, string> = { glass_blue: "vec3(0.74, 0.64, 0.5)" };

/** Fin width, fin spacing, floor height (m) per glass. */
const FACADE: Record<string, [number, number, number]> = {
  bk_glass: [0.35, 1.6, 3.9],
  glass_blue: [0.95, 3.0, 3.6], // Princess Tower: a deep stone grid round each window
  glass_bronze: [0.35, 1.5, 3.7],
  cayan: [0.5, 3.0, 3.6],
  frame_glass: [0.3, 1.5, 4.0],
  et_glass: [0.45, 1.8, 4.2],
};

const PATTERN_GLSL = /* glsl */ `
varying vec2 vMetre;
varying vec3 vLocal;
// Share of [x - fw/2, x + fw/2] covered by bars [0, w) repeating every p: an
// exact box filter, so a pattern averages out instead of aliasing far away.
float barInt(float x, float p, float w) { return floor(x / p) * w + min(mod(x, p), w); }
float bars(float x, float p, float w) {
  float fw = max(fwidth(x), 1e-4);
  return (barInt(x + 0.5 * fw, p, w) - barInt(x - 0.5 * fw, p, w)) / fw;
}
float hash12(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
// Lit windows: one value per bay and floor; with distance it fades to the
// average so the facade never sparkles.
float litWindows(vec2 m, vec2 cell, float share) {
  vec2 id = floor(m / cell);
  float lit = step(1.0 - share, hash12(id + 17.0));
  float far = smoothstep(0.25, 0.9, max(fwidth(m.x) / cell.x, fwidth(m.y) / cell.y));
  return mix(lit, share, far);
}
`;

function patch(material: THREE.MeshStandardMaterial, atmo: Atmosphere, key: string, fragment: (shader: THREE.WebGLProgramParametersWithUniforms) => void) {
  return withAtmosphere(
    material,
    atmo,
    `lm-${key}`,
    (shader) => {
      shader.uniforms.uNight = atmo.uNight;
      shader.uniforms.uTime = atmo.uTime;
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 aMetre;\nattribute float aHeight;\nvarying vec2 vMetre;\nvarying vec3 vLocal;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMetre = aMetre * 0.1;\nvLocal = vec3(position.x, aHeight, position.z);");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uNight;\nuniform float uTime;\n${NIGHT_GLSL}\n${PATTERN_GLSL}`);
      fragment(shader);
    },
    true,
  );
}

/**
 * Burj Khalifa at night: the facade washed in cool white light that brightens
 * toward the crown, with a slow band of light climbing the tower every few
 * seconds, as its LED facade does. Smooth and slow, never a flash.
 */
const BK_NIGHT = /* glsl */ `
  float bkY = vLocal.y;
  float climb = fract(uTime / 16.0) * 1050.0 - 120.0;
  float band = exp(-pow((bkY - climb) / 70.0, 2.0));
  float crown = smoothstep(380.0, 760.0, bkY);
  vec3 bkCool = vec3(0.62, 0.74, 1.0);
  // Every floor drawn in a fine line of light, closer to white toward the top.
  float bkLine = bars(vMetre.y, 3.9, 0.9);
  totalEmissiveRadiance += bkCool * (0.035 + 0.1 * crown + bkLine * (0.12 + 0.3 * crown) + 0.55 * band) * (1.0 - fins * 0.5) * uNight;
`;

function glassMaterial(atmo: Atmosphere, name: string) {
  const [finW, finGap, floorH] = FACADE[name];
  const stone = STONE_FRAME[name];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.82 });
  const f = (v: number) => v.toFixed(3);
  const room = stone ? finGap : finGap * 2; // one lit room between the fins
  return patch(m, atmo, `glass-${name}`, (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float fins = bars(vMetre.x, ${f(finGap)}, ${f(finW)});
        float floors = bars(vMetre.y, ${f(floorH)}, ${stone ? "1.0" : "0.5"});
        float frame = max(fins, floors);
        vec3 glassCol = diffuseColor.rgb;
        // At night the glass mirrors only a dark sky: no brighter than the towers round it.
        diffuseColor.rgb = mix(glassCol * 0.78 * (1.0 - uNight * 0.6), ${stone ? `${stone} * clamp(glassCol.b / 0.42, 0.4, 1.1) * (1.0 - uNight * 0.7)` : "glassCol * 1.3 + 0.04"}, frame);`,
      )
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ${stone ? "0.8" : "0.42"}, frame);`)
      .replace("#include <metalnessmap_fragment>", `#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, ${stone ? "0.0" : "0.55"}, frame);`)
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uNight > 0.01) {
          float lit = litWindows(vMetre, vec2(${f(room)}, ${f(floorH)}), ${name === "bk_glass" ? "0.12" : "0.2"});
          lit *= 0.45 + 0.55 * hash12(floor(vMetre / vec2(${f(room)}, ${f(floorH)})) + 41.0);
          float tint = hash12(floor(vMetre / vec2(${f(room)}, ${f(floorH)})) + 3.0);
          vec3 warm = mix(vec3(1.0, 0.68, 0.38), vec3(0.95, 0.93, 0.88), tint);
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          vec3 vd = normalize(vAtmoPos - cameraPosition);
          float slant = 1.0 - abs(dot(vd, wn));
          // The tower stands in the evening's light like the buildings round it, its
          // glass holding a dim picture of the sky, its rooms lit behind the frame.
          totalEmissiveRadiance += (vec3(dot(glassCol, vec3(0.3, 0.5, 0.2))) * 0.4 + frame * 0.25) * nightLight(wn, vLocal.y) + nightMirror(reflect(vd, wn)) * (0.22 + 0.6 * slant * slant) * (1.0 - frame * 0.7);
          totalEmissiveRadiance += warm * lit * ${name === "bk_glass" ? "0.4" : "0.75"} * (1.0 - frame * 0.85) * uNight;
          ${name === "bk_glass" ? BK_NIGHT : ""}
        }`,
      );
  });
}

function windowsMaterial(atmo: Atmosphere) {
  // Painted walls with punched windows (Atlantis).
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0 });
  return patch(m, atmo, "windows", (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float win = bars(vMetre.x + 0.6, 3.2, 1.6) * bars(vMetre.y + 0.4, 3.4, 1.8);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.02, 0.04, 0.06), win);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        if (uNight > 0.01) {
          float lit = litWindows(vMetre, vec2(3.2, 3.4), 0.45);
          totalEmissiveRadiance += vec3(1.0, 0.74, 0.46) * lit * win * 1.2 * uNight;
          totalEmissiveRadiance += vec3(1.0, 0.62, 0.38) * 0.10 * exp(-vLocal.y / 35.0) * uNight;
        }`,
      );
  });
}

/**
 * Floodlights by surface: the monuments' stone glows gold from lamps at its
 * foot, marble and white walls a clean white, gilded domes bright; lawns and
 * paving stay dark. [r, g, b, strength, how high the light reaches (m)].
 */
const FLOOD: Record<string, [number, number, number, number, number]> = {
  redstone: [1.0, 0.8, 0.55, 1.5, 70],
  redstone_dk: [1.0, 0.8, 0.55, 1.4, 70],
  buffstone: [1.0, 0.82, 0.58, 0.9, 60],
  pinkstone: [1.0, 0.8, 0.6, 1.3, 60],
  pinkstone_dk: [1.0, 0.8, 0.6, 1.2, 60],
  stone: [1.0, 0.82, 0.6, 0.7, 60],
  sand: [1.0, 0.82, 0.6, 0.5, 40],
  granite: [1.0, 0.8, 0.52, 0.5, 34],
  palace: [1.0, 0.82, 0.58, 0.7, 40],
  palace_dk: [1.0, 0.82, 0.58, 0.8, 40],
  basilica: [1.0, 0.84, 0.62, 0.7, 60],
  marble: [0.92, 0.95, 1.0, 0.55, 60],
  white: [1.0, 0.86, 0.64, 0.6, 16],
  // Connaught Place: the shops behind the colonnade, lit all along the arcade
  cp_shade: [1.0, 0.74, 0.42, 2.6, 1000],
  gold: [1.0, 0.82, 0.5, 1.8, 1000],
  dome_copper: [1.0, 0.85, 0.65, 0.7, 60],
  saffron: [1.0, 0.8, 0.55, 0.8, 40],
  teal: [0.9, 0.95, 1.0, 0.5, 60],
  concrete: [0.88, 0.92, 1.0, 0.9, 220],
  pylon: [0.88, 0.92, 1.0, 1.1, 220],
  cable: [0.9, 0.94, 1.0, 1.4, 1000],
  // Chinnaswamy under its own floodlights, the flag on the Red Fort
  roof_white: [0.92, 0.95, 1.0, 0.5, 1000],
  seats: [0.92, 0.95, 1.0, 0.7, 40],
  flag_green: [1.0, 0.95, 0.85, 0.8, 1000],
};

function matteMaterial(atmo: Atmosphere, key: string, roughness = 0.68, name = "", rooms = false) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  const [r, g, b, k, reach] = FLOOD[name] ?? [1.0, 0.82, 0.62, 0.12, 60];
  const f = (v: number) => v.toFixed(3);
  return patch(m, atmo, key, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      // floodlights washing the walls up from the ground, roofs left in the dark above them
      float matteUp = max(inverseTransformDirection(normal, viewMatrix).y, 0.0);
      diffuseColor.rgb *= 1.0 - 0.5 * matteUp * uNight;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(${f(r)}, ${f(g)}, ${f(b)}) * ${f(k)} * (0.3 + 0.7 * exp(-max(vLocal.y, 0.0) / ${f(reach)})) * (1.0 - 0.75 * matteUp) * uNight;${
        rooms
          ? `
      if (uNight > 0.01 && matteUp < 0.5) {
        // punched windows, dark or lit, that only show once the lights come on
        float win = bars(vMetre.x + 0.6, 3.2, 1.6) * bars(vMetre.y + 0.4, 3.4, 1.8);
        float lit = litWindows(vMetre, vec2(3.2, 3.4), 0.5);
        diffuseColor.rgb *= 1.0 - 0.7 * win * uNight;
        totalEmissiveRadiance = mix(totalEmissiveRadiance, vec3(0.012, 0.014, 0.022) + vec3(1.0, 0.7, 0.38) * lit * 0.85, win * uNight);
      }`
          : ""
      }`,
    );
  });
}

function sailMaterial(atmo: Atmosphere) {
  // Burj Al Arab's fabric front: white by day, washed in cool light at night.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0 });
  return patch(m, atmo, "sail", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      if (uNight > 0.01) {
        float t = clamp(vLocal.y / 210.0, 0.0, 1.0);
        // Floodlit from the base: the fabric stays a pale, faintly blue white,
        // with a soft colour wash that is strongest low down and fades upward,
        // and the fabric's panel seams showing through.
        float seams = max(bars(vMetre.y, 9.0, 0.5), bars(vMetre.x, 14.0, 0.4) * 0.6);
        vec3 fabric = vec3(0.42, 0.47, 0.6) * (0.16 + 0.1 * (1.0 - t));
        vec3 wash = mix(vec3(0.3, 0.42, 1.0), vec3(0.7, 0.42, 0.95), smoothstep(0.15, 0.85, t));
        vec3 glow = fabric + wash * 0.16 * (1.0 - t) * (1.0 - t);
        totalEmissiveRadiance += glow * (1.0 - seams * 0.35) * uNight;
      }`,
    );
  });
}

function metalMaterial(atmo: Atmosphere, key: string, spire = false) {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.9 }), atmo, key, (shader) => {
    // Burj Khalifa's steel: the spire lit white at night, brightest at the top.
    if (spire)
      shader.fragmentShader = shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(0.8, 0.88, 1.0) * 0.9 * smoothstep(640.0, 820.0, vLocal.y) * uNight;
        diffuseColor.rgb *= 1.0 - uNight * 0.7;`,
      );
  });
}

function museumMaterial(atmo: Atmosphere) {
  // Brushed stainless with window strokes that glow at night.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.92 });
  return patch(m, atmo, "museum", (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float stroke = bars(vMetre.x + 2.0 * sin(vMetre.y * 0.9), 4.0, 0.9) * step(0.45, hash12(floor(vMetre / vec2(4.0, 7.0)) + 9.0));
        stroke = mix(stroke, 0.12, smoothstep(0.3, 1.0, fwidth(vMetre.x) / 4.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.16, 0.2), stroke);`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += vec3(1.0, 0.86, 0.66) * stroke * 1.6 * uNight;`,
      );
  });
}

/**
 * Dubai Frame's gold panels: brushed gold cut with the Expo 2020 pattern of
 * rings of small circles, one ring to each 6 m panel. By night the frame is
 * washed gold from below and the cut circles glow, steady, never flashing.
 * The circles are filtered by their size on screen, so far away they settle
 * into an even gold instead of shimmering.
 */
function frameMaterial(atmo: Atmosphere) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.62 });
  return patch(m, atmo, "frame-gold", (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        vec2 fq = mod(vMetre, vec2(6.0)) - 3.0;
        float fStep = 6.2831853 / 12.0;
        float fA = (floor(atan(fq.y, fq.x) / fStep) + 0.5) * fStep;
        float fD = length(fq - vec2(cos(fA), sin(fA)) * 2.1);
        float fW = max(max(fwidth(vMetre.x), fwidth(vMetre.y)), 1e-4);
        float cut = 1.0 - smoothstep(0.42 - fW, 0.42 + fW, fD);
        cut = mix(cut, 0.185, smoothstep(0.2, 0.7, fW / 0.84));
        float seam = bars(vMetre.y, 6.0, 0.08) * 0.5;
        diffuseColor.rgb *= (1.0 - cut * 0.62) * (1.0 - seam * 0.35);`,
      )
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.85, cut);")
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        float fWash = 0.22 + 0.16 * exp(-max(vLocal.y, 0.0) / 60.0);
        totalEmissiveRadiance += (diffuseColor.rgb * fWash + vec3(1.0, 0.78, 0.42) * cut * 0.75) * uNight;`,
      );
  });
}

function ledMaterial(atmo: Atmosphere, cool: boolean) {
  // Painted white by day; the lines of light on the buildings at night.
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0 });
  return patch(m, atmo, cool ? "led-cool" : "led-warm", (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      totalEmissiveRadiance += ${cool ? "vec3(0.7, 0.85, 1.0)" : "vec3(1.0, 0.84, 0.6)"} * 3.2 * uNight;`,
    );
  });
}

export interface LandmarkModels {
  group: THREE.Group;
  /** Names of the landmarks drawn from models (the procedural ones skip these). */
  names: Set<string>;
  dispose(): void;
}

/**
 * Loads the city's Blender landmarks, if it has any, and places each at its
 * spot in the city index. Resolves to null if the city has none or the file
 * cannot be loaded, so the procedural landmarks stand in.
 */
export async function loadLandmarkModels(
  base: string,
  id: CityId,
  landmarks: CityLandmark[],
  atmo: Atmosphere,
  groundAt: (x: number, z: number) => number = () => 0,
): Promise<LandmarkModels | null> {
  const file = MODELS[id];
  if (!file) return null;
  let gltf: Awaited<ReturnType<GLTFLoader["loadAsync"]>>;
  try {
    gltf = await new GLTFLoader().loadAsync(`${base}assets/sky/${id}/${file}`);
  } catch (error) {
    console.warn("Landmark models could not be loaded; using the simple shapes.", error);
    return null;
  }

  const mats = new Map<string, THREE.Material>();
  const materialFor = (name: string, cool: boolean, rooms = false): THREE.Material => {
    const kind = KIND[name] ?? "matte";
    const key = rooms ? `rooms:${name}` : kind === "led" && cool ? "ledCool" : kind === "glass" ? `glass:${name}` : kind === "matte" ? `matte:${name}` : kind === "metal" && name === "bk_steel" ? "bk_steel" : kind;
    let m = mats.get(key);
    if (!m) {
      if (kind === "glass") m = glassMaterial(atmo, name);
      else if (kind === "metal") m = metalMaterial(atmo, name === "bk_steel" ? "bk_steel" : "metal", name === "bk_steel");
      else if (kind === "museum") m = museumMaterial(atmo);
      else if (kind === "frame") m = frameMaterial(atmo);
      else if (kind === "sail") m = sailMaterial(atmo);
      else if (kind === "windows") m = windowsMaterial(atmo);
      else if (kind === "led") m = ledMaterial(atmo, cool);
      else m = matteMaterial(atmo, `matte-${name}${rooms ? "-rooms" : ""}`, name === "white" || name === "marble" ? 0.5 : name === "teal" ? 0.45 : 0.75, name, rooms);
      mats.set(key, m);
    }
    return m;
  };

  // The loader turns spaces in node names into underscores.
  const byName = new Map(landmarks.map((l) => [THREE.PropertyBinding.sanitizeNodeName(l.name), l]));
  const group = new THREE.Group();
  const names = new Set<string>();
  const geometries: THREE.BufferGeometry[] = [];

  for (const node of [...gltf.scene.children]) {
    const lm = byName.get(node.name);
    if (!lm) continue;
    names.add(lm.name);
    const holder = new THREE.Group();
    holder.name = lm.name;
    holder.position.set(lm.x, groundAt(lm.x, lm.z), lm.z);
    holder.rotation.y = YAW[lm.name] ?? lm.yaw ?? 0;
    const cool = lm.name === "Ain Dubai";
    // The models are stored small and scaled up; the night lighting needs real
    // heights above the ground, so each vertex keeps its height in metres.
    node.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    // Packing merged the government buildings' windowed walls into the stone of the
    // same colour. They are still a mesh of their own, the smaller of the two, so
    // their windows can light up again; by day they stay plain stone.
    const walls = new Map<string, THREE.Mesh[]>();
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const name = mesh.isMesh ? (mesh.material as THREE.Material).name : "";
      if (name === "granite" || name === "buffstone") walls.set(name, [...(walls.get(name) ?? []), mesh]);
    });
    const windowed = new Set<THREE.Object3D>();
    for (const list of walls.values()) {
      if (list.length < 2) continue;
      windowed.add(list.reduce((a, b) => (a.geometry.getAttribute("position").count < b.geometry.getAttribute("position").count ? a : b)));
    }
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry;
      const pos = geo.getAttribute("position");
      const heights = new Float32Array(pos.count);
      for (let i = 0; i < pos.count; i++) heights[i] = v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).y;
      geo.setAttribute("aHeight", new THREE.BufferAttribute(heights, 1));
      const uv = geo.getAttribute("uv");
      if (uv) {
        geo.setAttribute("aMetre", uv);
        geo.deleteAttribute("uv");
      } else {
        geo.setAttribute("aMetre", new THREE.BufferAttribute(new Int16Array(geo.getAttribute("position").count * 2), 2));
      }
      const src = mesh.material as THREE.Material;
      const name = src.name;
      src.dispose();
      mesh.material = materialFor(name, cool, windowed.has(mesh));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      geometries.push(geo);
    });
    holder.add(node);
    group.add(holder);
  }

  if (names.size === 0) return null;
  return {
    group,
    names,
    dispose() {
      geometries.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
