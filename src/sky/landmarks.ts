// Hero landmarks modelled in Blender (scripts/blender/dubai_landmarks.py) and
// packed as one small quantized glTF. Every surface carries its base colour with
// baked ambient occlusion, and UVs in decimetres around and up the facade, so
// the shaders here draw mullions, floor lines and lit windows at true size.
// All patterns are box-filtered: with distance they settle into their average
// instead of shimmering.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { withAtmosphere, type Atmosphere } from "./look";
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

type Kind = "glass" | "metal" | "matte" | "sail" | "led" | "ledCool" | "windows" | "museum";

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
};

/** Glass whose frame is light stone rather than metal (linear colour). */
const STONE_FRAME: Record<string, string> = { glass_blue: "vec3(0.74, 0.64, 0.5)" };

/** Fin width, fin spacing, floor height (m) per glass. */
const FACADE: Record<string, [number, number, number]> = {
  bk_glass: [0.35, 1.6, 3.9],
  glass_blue: [0.95, 3.0, 3.6], // Princess Tower: a deep stone grid round each window
  glass_bronze: [0.35, 1.5, 3.7],
  cayan: [0.5, 3.0, 3.6],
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
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nattribute vec2 aMetre;\nvarying vec2 vMetre;\nvarying vec3 vLocal;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMetre = aMetre * 0.1;\nvLocal = position;");
      shader.fragmentShader = shader.fragmentShader.replace("#include <common>", `#include <common>\nuniform float uNight;\n${PATTERN_GLSL}`);
      fragment(shader);
    },
    true,
  );
}

function glassMaterial(atmo: Atmosphere, name: string) {
  const [finW, finGap, floorH] = FACADE[name];
  const stone = STONE_FRAME[name];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.1, metalness: 0.82 });
  const f = (v: number) => v.toFixed(3);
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
          float lit = litWindows(vMetre, vec2(${f(finGap * 4)}, ${f(floorH)}), 0.2);
          float tint = hash12(floor(vMetre / vec2(${f(finGap * 4)}, ${f(floorH)})) + 3.0);
          vec3 warm = mix(vec3(1.0, 0.66, 0.36), vec3(0.9, 0.82, 0.7), tint);
          totalEmissiveRadiance += (warm * lit * 0.5 + vec3(0.025, 0.04, 0.07)) * (1.0 - frame * 0.85) * uNight;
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

function matteMaterial(atmo: Atmosphere, key: string, roughness = 0.68) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness, metalness: 0 });
  return patch(m, atmo, key, (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
      // floodlights washing the walls up from the ground
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.82, 0.62) * 0.16 * exp(-vLocal.y / 60.0) * uNight;`,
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

function metalMaterial(atmo: Atmosphere, key: string) {
  return patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, metalness: 0.9 }), atmo, key, () => {});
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
  const materialFor = (name: string, cool: boolean): THREE.Material => {
    const kind = KIND[name] ?? "matte";
    const key = kind === "led" && cool ? "ledCool" : kind === "glass" ? `glass:${name}` : kind === "matte" ? `matte:${name}` : kind;
    let m = mats.get(key);
    if (!m) {
      if (kind === "glass") m = glassMaterial(atmo, name);
      else if (kind === "metal") m = metalMaterial(atmo, "metal");
      else if (kind === "museum") m = museumMaterial(atmo);
      else if (kind === "sail") m = sailMaterial(atmo);
      else if (kind === "windows") m = windowsMaterial(atmo);
      else if (kind === "led") m = ledMaterial(atmo, cool);
      else m = matteMaterial(atmo, `matte-${name}`, name === "white" || name === "marble" ? 0.5 : name === "teal" ? 0.45 : 0.75);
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
    node.traverse((o) => {
      const mesh = o as THREE.Mesh;
      if (!mesh.isMesh) return;
      const geo = mesh.geometry;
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
      mesh.material = materialFor(name, cool);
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
