// The look of the city: one atmosphere for everything (haze that takes the
// colour of the sky behind it, brighter toward the sun), a facade shader that
// draws windows, glass and night lights on plain extruded buildings, and water
// that reflects the sky with a sun glitter. All of it is shader work on a few
// materials, so the city stays a handful of draw calls per tile.
import * as THREE from "three";
import { DAY_MIRROR_GLSL, DAY_SHADE_GLSL, PATCH_GLSL, dayUniforms, type DayUniforms } from "./day";
import { cityMirrorGlsl } from "./citytop";
import { BAYS, CELLS, RIPPLE, ROOMS, TEX, WINDOWS } from "./facade-paint";

export interface Atmosphere extends DayUniforms {
  uSkyCube: { value: THREE.Texture | null };
  uFogDensity: { value: number };
  uFogFalloff: { value: number };
  uSunDir: { value: THREE.Vector3 };
  uSunGlow: { value: THREE.Color };
  uNight: { value: number };
  uTime: { value: number };
  /** How much of the sky's light fills shadows (reflections stay at full strength). */
  uFill: { value: number };
  /** Horizontal distance (m) over which streamed content dissolves into the haze,
   *  so tiles arriving at the edge of the loaded area are never seen popping in. */
  uEdge: { value: THREE.Vector2 };
  /** The cartoon look, 0…1: banded sunlight, ink edges, painted glass, livelier colour. */
  uToon: { value: number };
  /** 1 just after sunset, easing to 0 when the last light has gone. */
  uDusk: { value: number };
  /** What lights a wall after sunset: the sky, the moon, the street below, the afterglow and where it stands. */
  uNSky: { value: THREE.Color };
  uNMoon: { value: THREE.Color };
  uNMoonDir: { value: THREE.Vector3 };
  uNBounce: { value: THREE.Color };
  uNAfter: { value: THREE.Color };
  uNAfterDir: { value: THREE.Vector3 };
  /** What glass mirrors after sunset: the sky low down and overhead. */
  uNRim: { value: THREE.Color };
  uNZenith: { value: THREE.Color };
  /** The city's own lamps: two colours of homes, two of offices, two of roofline light. */
  uNHomeA: { value: THREE.Color };
  uNHomeB: { value: THREE.Color };
  uNOfficeA: { value: THREE.Color };
  uNOfficeB: { value: THREE.Color };
  uNCrownA: { value: THREE.Color };
  uNCrownB: { value: THREE.Color };
  /** Share of tube-lit homes, and of buildings with a lit crown, lit edges, and lights washing up the walls. */
  uNShare: { value: THREE.Vector4 };
}

export function createAtmosphere(): Atmosphere {
  return {
    ...dayUniforms(),
    uSkyCube: { value: null },
    uFogDensity: { value: 0.00018 },
    uFogFalloff: { value: 0.0016 },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) },
    uSunGlow: { value: new THREE.Color(1, 0.8, 0.6) },
    uNight: { value: 0 },
    uTime: { value: 0 },
    uFill: { value: 0.35 },
    uEdge: { value: new THREE.Vector2(2000, 3500) },
    uToon: { value: 1 },
    uDusk: { value: 0 },
    uNSky: { value: new THREE.Color(0, 0, 0) },
    uNMoon: { value: new THREE.Color(0, 0, 0) },
    uNMoonDir: { value: new THREE.Vector3(0, 1, 0) },
    uNBounce: { value: new THREE.Color(0, 0, 0) },
    uNAfter: { value: new THREE.Color(0, 0, 0) },
    uNAfterDir: { value: new THREE.Vector3(-1, 0, 0) },
    uNRim: { value: new THREE.Color(0, 0, 0) },
    uNZenith: { value: new THREE.Color(0, 0, 0) },
    uNHomeA: { value: new THREE.Color(1, 0.6, 0.3) },
    uNHomeB: { value: new THREE.Color(1, 0.8, 0.55) },
    uNOfficeA: { value: new THREE.Color(0.82, 0.92, 1) },
    uNOfficeB: { value: new THREE.Color(1, 0.86, 0.66) },
    uNCrownA: { value: new THREE.Color(1, 1, 1) },
    uNCrownB: { value: new THREE.Color(1, 0.8, 0.5) },
    uNShare: { value: new THREE.Vector4(0.1, 0.3, 0.2, 0.4) },
  };
}

/** Height fog integrated along the view ray, coloured by the sky in that direction. */
export const ATMOS_GLSL = /* glsl */ `
uniform samplerCube uSkyCube;
uniform float uFogDensity;
uniform float uFogFalloff;
uniform vec3 uSunDir;
uniform vec3 uSunGlow;
uniform vec2 uEdge;
vec3 skyToward(vec3 rd) {
  vec3 d = normalize(vec3(rd.x, max(rd.y, 0.0) * 0.6 + 0.015, rd.z));
  return textureCube(uSkyCube, d).rgb;
}
vec3 applyAtmos(vec3 col, vec3 wpos) {
  vec3 ro = cameraPosition;
  vec3 dv = wpos - ro;
  float dist = length(dv);
  vec3 rd = dv / max(dist, 0.001);
  float b = uFogFalloff;
  float base = uFogDensity * exp(-max(ro.y, 0.0) * b);
  float amount = abs(rd.y) < 0.0005 ? base * dist : base * (1.0 - exp(-dist * rd.y * b)) / (rd.y * b);
  float fog = 1.0 - exp(-max(amount, 0.0));
  float toward = pow(max(dot(rd, uSunDir), 0.0), 6.0);
  vec3 haze = skyToward(rd) + uSunGlow * toward * 0.35;
  #ifndef NO_EDGE
    fog = max(fog, smoothstep(uEdge.x, uEdge.y, length(dv.xz)));
  #endif
  return mix(col, haze, fog);
}
`;

type Shader = THREE.WebGLProgramParametersWithUniforms;

/**
 * Cartoon shading. Sunlight falls in three clean tones (lit, turned away, in
 * shade), with a soft step between them so no edge can alias, and colours are
 * lifted toward the bright, flat paint of the trees.
 */
export const TOON_GLSL = /* glsl */ `
uniform float uToon;
float toonBand(float x) {
  // Turned away 0, grazing 0.25, lit 0.7, facing the sun 1. Flat ground under a
  // low morning sun still lands in the lit tone, not the shade.
  float banded = 0.25 * smoothstep(0.0, 0.04, x) + 0.45 * smoothstep(0.12, 0.16, x) + 0.3 * smoothstep(0.5, 0.56, x);
  return mix(x, banded, uToon);
}
vec3 toonGrade(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, max(mix(vec3(l), c, 1.24), 0.0), uToon);
}
`;
/**
 * The city after sunset, in the same paint as by day. Walls keep their own
 * colour under a blue sky light, the moon falls in the same three clean tones as
 * the sun so every tower still has a light side and a dark side, the west faces
 * hold the afterglow for a while, and the lit streets warm the lowest floors.
 */
export const NIGHT_GLSL = /* glsl */ `
uniform float uDusk;
uniform vec3 uNSky;
uniform vec3 uNMoon;
uniform vec3 uNMoonDir;
uniform vec3 uNBounce;
uniform vec3 uNAfter;
uniform vec3 uNAfterDir;
uniform vec3 uNRim;
uniform vec3 uNZenith;
vec3 nightLight(vec3 n, float y) {
  float m = dot(n, uNMoonDir);
  float moon = 0.35 * smoothstep(-0.3, -0.24, m) + 0.65 * smoothstep(0.24, 0.3, m);
  float w = dot(n, uNAfterDir);
  float west = 0.4 * smoothstep(0.02, 0.07, w) + 0.6 * smoothstep(0.55, 0.61, w);
  return uNSky * (0.8 + 0.2 * n.y) + uNMoon * moon + uNAfter * west + uNBounce * exp(-max(y, 0.0) / 22.0) * (1.0 - 0.7 * n.y);
}
vec3 nightMirror(vec3 rd) {
  vec3 c = mix(uNRim, uNZenith, smoothstep(-0.04, 0.42, rd.y));
  float w = max(dot(normalize(vec3(rd.x, 0.0, rd.z)), uNAfterDir), 0.0);
  return c + uNAfter * 1.3 * w * w * w * exp(-max(rd.y, 0.0) * 5.0);
}
`;

const toonChunk = (name: "lights_physical_pars_fragment" | "lights_lambert_pars_fragment") =>
  THREE.ShaderChunk[name].replace(
    "float dotNL = saturate( dot( geometryNormal, directLight.direction ) );\n\tvec3 irradiance = dotNL * directLight.color;",
    "float dotNL = toonBand( saturate( dot( geometryNormal, directLight.direction ) ) );\n\tvec3 irradiance = dotNL * directLight.color;",
  );

/**
 * Adds the atmosphere to a built-in material, applied before tone mapping so
 * the haze matches the (HDR) sky exactly. `extra` can patch the shader further.
 */
export function withAtmosphere<T extends THREE.Material>(material: T, atmo: Atmosphere, key: string, extra?: (shader: Shader) => void, noEdge = false): T {
  (material as unknown as { fog: boolean }).fog = false;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, atmo);
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAtmoPos;")
      .replace(
        "#include <project_vertex>",
        `#include <project_vertex>
        vec4 atmoW = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          atmoW = instanceMatrix * atmoW;
        #endif
        vAtmoPos = (modelMatrix * atmoW).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", `#include <common>\n${noEdge ? "#define NO_EDGE\n" : ""}varying vec3 vAtmoPos;\nuniform float uFill;\n${ATMOS_GLSL}\n${TOON_GLSL}\n${DAY_SHADE_GLSL}`)
      .replace("#include <lights_physical_pars_fragment>", toonChunk("lights_physical_pars_fragment"))
      .replace("#include <lights_lambert_pars_fragment>", toonChunk("lights_lambert_pars_fragment"))
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP )\n  iblIrradiance *= uFill;\n#endif")
      .replace("#include <tonemapping_fragment>", "gl_FragColor.rgb = applyAtmos(dayShade(toonGrade(gl_FragColor.rgb), vAtmoPos), vAtmoPos);\n#include <tonemapping_fragment>");
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `sky-atmo-day-${key}`;
  return material;
}

let facadeArray: THREE.DataArrayTexture | null = null;
/**
 * The facades as a mipmapped texture array, one layer per style (painted by
 * paintFacades, in the tile worker when there is one). Being a real texture,
 * the GPU filters it: windows settle into a steady average with distance
 * instead of shimmering, by day and by night.
 */
export function facadeTextures(data: Uint8Array<ArrayBuffer>) {
  if (facadeArray) return facadeArray;
  facadeArray = new THREE.DataArrayTexture(data, TEX, TEX, BAYS.length);
  facadeArray.wrapS = facadeArray.wrapT = THREE.RepeatWrapping;
  facadeArray.magFilter = THREE.LinearFilter;
  facadeArray.minFilter = THREE.LinearMipmapLinearFilter;
  facadeArray.generateMipmaps = true;
  facadeArray.anisotropy = 4;
  facadeArray.needsUpdate = true;
  return facadeArray;
}

let roomTex: THREE.DataTexture | null = null;
/** Which rooms are lit after dark, one texel per window (painted by paintRooms). */
export function roomTexture(data: Uint8Array<ArrayBuffer>) {
  if (roomTex) return roomTex;
  roomTex = new THREE.DataTexture(data, ROOMS, ROOMS);
  roomTex.wrapS = roomTex.wrapT = THREE.RepeatWrapping;
  roomTex.magFilter = THREE.LinearFilter;
  roomTex.minFilter = THREE.LinearMipmapLinearFilter;
  roomTex.generateMipmaps = true;
  roomTex.anisotropy = 4;
  roomTex.needsUpdate = true;
  return roomTex;
}

/**
 * Lit rooms, crisp up close and calm far away: each window reads its own texel,
 * and once windows get smaller than a pixel the texture's mipmaps take over.
 */
export const ROOMS_GLSL = /* glsl */ `
uniform sampler2D uRooms;
uniform vec3 uNHomeA;
uniform vec3 uNHomeB;
uniform vec3 uNOfficeA;
uniform vec3 uNOfficeB;
uniform vec3 uNCrownA;
uniform vec3 uNCrownB;
uniform vec4 uNShare;
// The part of a pixel of width w at x that lies between a and b: an exact box filter.
float spanCover(float x, float a, float b, float w) {
  return clamp((min(x + w * 0.5, b) - max(x - w * 0.5, a)) / w, 0.0, 1.0);
}
// at: window coordinates (bays, floors); px: how many windows one pixel spans.
vec4 roomAt(vec2 at, float px) {
  vec2 uv = mix(floor(at) + 0.5, at, smoothstep(0.7, 1.4, px)) / ${ROOMS.toFixed(1)};
  return textureGrad(uRooms, uv, dFdx(at) * (1.25 / ${ROOMS.toFixed(1)}), dFdy(at) * (1.25 / ${ROOMS.toFixed(1)}));
}
`;

/**
 * Plain extruded buildings, dressed by the facade texture: glass that reflects
 * the sky, a plinth and contact shading at the base, textured roofs, and the
 * baked night patterns as lit windows. Every value comes from a filtered
 * texture or a slow gradient, so nothing shimmers as the plane moves.
 */
export function createBuildingMaterial(atmo: Atmosphere, facadeData: Uint8Array<ArrayBuffer>, roomData: Uint8Array<ArrayBuffer>) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const facades = facadeTextures(facadeData);
  const rooms = roomTexture(roomData);
  const win = (i: number) => `vec4(${WINDOWS[i].map((v) => v.toFixed(3)).join(", ")})`;
  return withAtmosphere(material, atmo, "buildings-v7", (shader) => {
    shader.uniforms.uNight = atmo.uNight;
    shader.uniforms.uFacade = { value: facades };
    shader.uniforms.uRooms = { value: rooms };
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
        attribute vec3 info;
        attribute vec4 edge;
        varying vec2 vFacade;
        varying vec3 vInfo;
        varying vec4 vEdge;
        varying vec3 vWN;`,
      )
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vFacade = uv;
        vInfo = info;
        vEdge = edge;
        vWN = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `${cityMirrorGlsl(8, 1.78)}\n${DAY_MIRROR_GLSL}\nvoid main() {`)
      .replace(
        "#include <common>",
        `#include <common>
        precision highp sampler2DArray;
        uniform sampler2DArray uFacade;
        uniform float uNight;
        varying vec2 vFacade;
        varying vec3 vInfo;
        varying vec4 vEdge;
        varying vec3 vWN;
        float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        ${NIGHT_GLSL}
        ${ROOMS_GLSL}
        vec3 gDay = vec3(0.0);
        float gGlass = 0.0;
        float gReflect = 0.0;
        vec3 gGlow = vec3(0.0);`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        {
          float style = floor(vInfo.x + 0.5);
          float seed = vInfo.z;
          vec3 base = diffuseColor.rgb;
          if (vWN.y < 0.5) {
            float y = vFacade.y;
            float layer = min(style, 3.0);
            vec2 bay = style < 0.5 ? vec2(${BAYS[0][0]}, ${BAYS[0][1]}) : style < 1.5 ? vec2(${BAYS[1][0]}, ${BAYS[1][1]}) : style < 2.5 ? vec2(${BAYS[2][0]}, ${BAYS[2][1]}) : vec2(${BAYS[3][0]}, ${BAYS[3][1]});
            bay.x *= 0.85 + seed * 0.35;
            // Each building starts somewhere else in the pattern.
            vec2 uvT = (vec2(vFacade.x, y) / bay + floor(seed * vec2(37.0, 53.0))) / ${CELLS.toFixed(1)};
            // A slight blur bias: the thinnest lines (floor slabs, lit bands) can
            // never be finer than a pixel, so they cannot snap between pixels and crawl.
            vec4 t = texture(uFacade, vec3(uvT, layer), 0.75);
            float plinth = 1.0 - smoothstep(4.0, 4.4, y);
            float glassAmt = style > 3.5 ? 0.0 : mix(t.r, style == 0.0 || style == 2.0 ? 0.7 : 0.1, plinth);
            gGlass = glassAmt;
            gReflect = (style < 0.5 ? 1.0 : style < 1.5 ? 0.15 : style < 2.5 ? 0.8 : 0.1) * (1.0 - uNight * 0.8) * (1.0 - 0.6 * uToon) * (1.0 - uDay);
            vec3 glass = style < 0.5 || (style > 1.5 && style < 2.5)
              ? mix(vec3(0.10, 0.15, 0.19), base * 0.4, 0.35)
              : vec3(0.05, 0.055, 0.06);
            // Cartoon glass is painted: a clear sky blue (tinted by the building) with
            // two diagonal sheen stripes, instead of a photographic mirror.
            vec3 paintGlass = mix(vec3(0.32, 0.55, 0.72), base, 0.25) * (style < 0.5 || (style > 1.5 && style < 2.5) ? 1.0 : 0.55);
            float sh = fract((vFacade.x + y * 0.7) / 46.0 + seed);
            float sw = max(fwidth(sh) * 1.2, 0.004);
            float sheen = (smoothstep(0.08 - sw, 0.08, sh) - smoothstep(0.2, 0.2 + sw, sh)) + 0.6 * (smoothstep(0.26 - sw, 0.26, sh) - smoothstep(0.3, 0.3 + sw, sh));
            paintGlass *= 1.0 + 0.55 * sheen * (1.0 - uNight);
            glass = mix(glass, paintGlass * (1.0 - uNight * 0.6), uToon);
            // By day the panes are dark, clear glass and the light on them is what
            // they mirror (below), not paint.
            glass = mix(glass, mix(vec3(0.03, 0.055, 0.08), base * 0.3, 0.3), uDay);
            float detail = mix(mix(t.g, 0.85, plinth) * 1.15, mix(0.92 + 0.2 * t.g, 1.0, plinth), uToon * 0.6);
            diffuseColor.rgb = mix(base, glass, glassAmt) * detail;
            diffuseColor.rgb *= 0.88 + seed * 0.24;
            diffuseColor.rgb *= mix(0.42, 1.0, smoothstep(0.0, 18.0, y));
            // A parapet band at the roofline.
            diffuseColor.rgb *= 1.0 + 0.22 * step(vInfo.y - 1.1, y);
            // Corners: inside corners trap shade, outside corners catch a thin bright edge.
            float s0 = vFacade.x - vEdge.x;
            float s1 = vEdge.y - s0;
            float inner = max(vEdge.z * (1.0 - smoothstep(0.0, 3.0, s0)), vEdge.w * (1.0 - smoothstep(0.0, 3.0, s1)));
            float outer = max((1.0 - vEdge.z) * (1.0 - smoothstep(0.0, 0.35, s0)), (1.0 - vEdge.w) * (1.0 - smoothstep(0.0, 0.35, s1)));
            diffuseColor.rgb *= (1.0 - inner * 0.35) * (1.0 + outer * 0.25 * (1.0 - uToon));
            // Cartoon ink: a dark line down every outside corner and along the roofline,
            // about half a metre wide but never thinner than a pixel, fading out before
            // it would be wider than a few metres so far towers don't turn into outlines.
            {
              float px = max(fwidth(vFacade.x), fwidth(y));
              float w = max(0.45, px * 1.1);
              float fadeInk = 1.0 - smoothstep(1.6, 4.0, px);
              float c0 = (1.0 - vEdge.z) * (1.0 - smoothstep(w * 0.6, w, s0));
              float c1 = (1.0 - vEdge.w) * (1.0 - smoothstep(w * 0.6, w, s1));
              float roofLine = smoothstep(vInfo.y - w, vInfo.y - w * 0.6, y);
              float ink = max(max(c0, c1), roofLine) * fadeInk * uToon;
              diffuseColor.rgb = mix(diffuseColor.rgb, base * 0.16, ink * 0.85);
            }
            // Depth in the wall: windows sit back from the frame, so the sun casts a
            // shadow along the top and one side of each pane, a lit sill catches it
            // underneath, and balconies throw a band of shade over the floor below.
            // All of it from the sun's real angle, faded out before it gets finer
            // than a few pixels so nothing crawls.
            vec2 fc = vec2(vFacade.x, y) / bay;
            vec2 wid = floor(fc);
            vec2 fw = fract(fc);
            float nearD = 1.0 - smoothstep(0.06, 0.2, max(fwidth(fc.x), fwidth(fc.y)));
            vec4 W = style < 0.5 ? ${win(0)} : style < 1.5 ? ${win(1)} : style < 2.5 ? ${win(2)} : ${win(3)};
            float wall3d = (1.0 - plinth) * (style > 3.5 ? 0.0 : 1.0);
            float inWin = step(W.x, fw.x) * step(fw.x, W.y) * step(W.z, fw.y) * step(fw.y, W.w) * wall3d;
            vec3 sd = normalize(uSunDir);
            float ndl = dot(vWN, sd);
            float sunlit = smoothstep(0.0, 0.08, ndl) * (1.0 - uNight);
            vec3 tg = vec3(-vWN.z, 0.0, vWN.x);
            float setBack = style < 0.5 ? 0.14 : style < 1.5 ? 0.4 : style < 2.5 ? 0.22 : 0.32;
            float throwK = setBack / max(ndl, 0.18);
            float topSh = min(sd.y * throwK / bay.y, 0.5);
            float sideSh = clamp(dot(sd, tg) * throwK / bay.x, -0.4, 0.4);
            float shTop = step(W.w - topSh, fw.y);
            float shSide = sideSh > 0.0 ? step(fw.x, W.x + sideSh) : step(W.y + sideSh, fw.x);
            float reveal = inWin * mix(step(W.w - 0.06, fw.y) * 0.5, max(shTop, shSide), sunlit);
            float sill = step(W.z - 0.04, fw.y) * step(fw.y, W.z) * step(W.x, fw.x) * step(fw.x, W.y) * wall3d;
            diffuseColor.rgb *= 1.0 - reveal * 0.5 * nearD;
            diffuseColor.rgb *= 1.0 + sill * (0.12 + 0.3 * sunlit) * nearD;
            if (style > 0.5 && style < 1.5 || style > 2.5) {
              float jut = style < 1.5 ? 1.3 : 0.6;
              float bal = min(sd.y * jut / max(ndl, 0.18) / bay.y, 0.7);
              float under = step(1.0 - bal, fw.y) * sunlit + step(0.94, fw.y) * 0.4 * (1.0 - sunlit);
              float slabTop = step(fw.y, 0.05) * sunlit;
              diffuseColor.rgb *= (1.0 - under * 0.42 * wall3d * nearD) * (1.0 + slabTop * 0.3 * wall3d * nearD);
            }
            if (uDay > 0.0 && style < 3.5) {
              // From a way off single windows melt into a flat wall, so tall buildings keep
              // a larger order: stacks of bays standing a little forward, a line every few floors.
              float tallD = smoothstep(24.0, 50.0, vInfo.y) * (1.0 - plinth) * (1.0 - 0.6 * glassAmt) * uDay;
              vec2 g4 = fc / vec2(4.0, 5.0) + seed * 7.0;
              vec2 gw = max(fwidth(g4), vec2(1e-4));
              float stack = (smoothstep(0.0, gw.x + 0.02, abs(fract(g4.x) - 0.5) - 0.22) - 0.5) * (1.0 - smoothstep(0.25, 0.6, gw.x));
              float belt = (1.0 - smoothstep(0.05, 0.05 + gw.y, fract(g4.y))) * (1.0 - smoothstep(0.2, 0.5, gw.y));
              diffuseColor.rgb *= 1.0 + tallD * (0.2 * stack - 0.22 * belt);
              // Walls turned from the sun stand in the blue light of the open sky, dimmer and warmer as the sun goes down.
              gDay = diffuseColor.rgb * mix(vec3(0.24, 0.23, 0.25), vec3(0.3, 0.42, 0.62), smoothstep(0.1, 0.45, uSunDir.y)) * (1.0 - smoothstep(0.0, 0.15, ndl)) * (0.55 + 0.45 * smoothstep(0.0, 60.0, y)) * uDay;
            }
            if (uDay > 0.0 && glassAmt > 0.02) {
              bool mirror = style < 0.5 || (style > 1.5 && style < 2.5);
              vec3 vd = normalize(vAtmoPos - cameraPosition);
              // No two panes hang quite true, so each holds the sky a little differently.
              vec2 pane = floor(fc / vec2(2.0, 1.0)) + floor(seed * 97.0);
              vec3 pn = normalize(vWN + (tg * (dHash(pane) - 0.5) * 0.05 + vec3(0.0, dHash(pane + 41.0) - 0.5, 0.0) * 0.035) * nearD);
              vec3 rd = reflect(vd, pn);
              float face = 1.0 - max(-dot(vd, pn), 0.0);
              float shine = mirror ? 0.6 + 0.4 * face * face * face : 0.16 + 0.5 * face * face * face;
              vec3 tintG = uDayGlass[int(min(floor(fract(seed * 23.7) * 4.0), 3.0))];
              vec3 m = dayMirror(vAtmoPos, rd, y / max(vInfo.y, 140.0), seed) * (mirror ? tintG : vec3(0.9, 0.95, 1.0));
              // The sun caught in the glass: a hard flash that runs across the panes
              // as you pass, inside a broad warm sheen.
              float s = max(dot(rd, sd), 0.0);
              m += uDaySun * (pow(s, 900.0) * 1.6 + pow(s, 60.0) * 0.14) * (mirror ? 1.0 : 0.6);
              float bars = mix(1.0, 0.5 + 0.6 * smoothstep(0.3, 0.75, t.g), nearD);
              // Streets are darker canyons: the lowest floors mirror less sky.
              gDay += m * shine * glassAmt * bars * (1.0 - reveal * 0.45 * nearD) * mix(0.5, 1.0, smoothstep(0.0, 26.0, y)) * uDay;
            }
            if (uNight > 0.5) {
              bool office = style < 0.5 || (style > 1.5 && style < 2.5);
              vec3 wall = diffuseColor.rgb;
              float top = vInfo.y - y;
              float h1 = fract(seed * 19.7), h2 = fract(seed * 43.3), h3 = fract(seed * 71.9);
              float tower = smoothstep(45.0, 80.0, vInfo.y);
              vec3 vd = normalize(vAtmoPos - cameraPosition);
              // The painted wall under the evening's own light.
              // Glass keeps less of that wash and deepens toward the ground, so a tower
              // of glass runs from the sky's blue at the top to dark at its foot.
              float rise = smoothstep(0.0, max(vInfo.y, 60.0), y);
              // Painted glass is already blue: under a blue sky it would turn to cobalt, so it greys a little.
              vec3 lit0 = nightLight(vWN, y);
              gGlow = mix(wall, vec3(dot(wall, vec3(0.3, 0.5, 0.2))) * vec3(0.92, 1.0, 1.06), 0.6 * glassAmt) * lit0 * mix(1.0, 0.42 + 0.4 * rise, glassAmt * (office ? 1.0 : 0.4));
              // Glass holds a dim picture of the sky it faces, stronger at a slant.
              float slant = 1.0 - abs(dot(vd, vWN));
              if (glassAmt > 0.02) gGlow += nightMirror(reflect(vd, vWN)) * glassAmt * (0.55 + 0.6 * rise) * (office ? 0.2 + 0.6 * slant * slant : 0.1 + 0.25 * slant * slant);

              // Lit rooms.
              vec2 mpp = max(fwidth(vec2(vFacade.x, y)), vec2(1e-4)); // metres to a pixel
              vec2 fp = mpp / bay;
              float px = max(fp.x, fp.y);
              vec4 room = roomAt(fc + floor(seed * vec2(181.0, 227.0)), px);
              float cover = mix(spanCover(fw.x, W.x, W.y, fp.x) * spanCover(fw.y, W.z, W.w, fp.y), (W.y - W.x) * (W.w - W.z), smoothstep(0.55, 1.0, px));
              float lit = (office ? room.r : room.g) * cover * wall3d;
              // Some buildings are busier than others.
              lit *= 0.55 + 0.45 * smoothstep(0.1, 0.7, h3);
              vec3 lamp = office
                ? mix(uNOfficeA, uNOfficeB, step(0.45, h1) * 0.6 + room.b * 0.4)
                : mix(mix(uNHomeA, uNHomeB, room.b), vec3(0.8, 0.9, 1.0), 1.0 - smoothstep(uNShare.x, uNShare.x + 0.06, fract(room.b * 7.0)));
              float close = 1.0 - smoothstep(0.03, 0.09, px);
              if (close > 0.0 && lit > 0.0) {
                // Up close a lit window is a room: a bright ceiling, a back wall, a darker
                // floor, and a blind drawn part of the way down.
                float inward = max(-dot(vd, vWN), 0.08);
                vec2 slide = vec2(dot(vd, tg), vd.y) * (4.0 / inward);
                vec2 back = vec2(fw.x * bay.x, fw.y * bay.y) + slide;
                float ceil_ = step(bay.y * 0.98, back.y);
                float floor_ = step(back.y, bay.y * 0.02);
                float side_ = max(step(back.x, -bay.x * 0.6), step(bay.x * 1.6, back.x));
                float inside = mix(mix(mix(0.72, 0.52, side_), 1.35, ceil_), 0.34, floor_);
                float v = (fw.y - W.z) / (W.w - W.z);
                float blind = step(1.0 - room.a * 0.75, v);
                inside = mix(inside, 0.8, blind);
                lit *= mix(1.0, inside, close);
              }
              // The window frames stay dark in front of the light.
              if (office) lit *= mix(0.8, 0.35 + 0.65 * smoothstep(0.3, 0.75, t.g), nearD);
              gGlow += lamp * lit * (office ? 0.85 : 1.05);

              // Shop fronts and lobbies along the street, unit by unit.
              if (plinth > 0.0 && style < 3.5) {
                float unit = floor(vFacade.x / 7.0 + seed * 91.0);
                float uh = bHash(vec2(unit, seed * 57.0));
                float front = plinth * smoothstep(0.35, 0.6, y) * (1.0 - smoothstep(3.2, 3.6, y));
                float pier = spanCover(fract(vFacade.x / 7.0 + seed * 91.0), 0.06, 0.94, max(mpp.x / 7.0, 1e-4));
                gGlow += mix(uNHomeB, mix(uNOfficeA, uNHomeA, step(0.7, uh)), step(0.45, uh)) * front * pier * step(0.3, uh) * (0.5 + 0.7 * uh);
              }

              if (style < 3.5) {
                // Lamps at the foot of the building wash up its walls between the windows.
                if (h2 > 1.0 - uNShare.w && y < 90.0) {
                  float beam = 0.5 + 0.5 * cos(fc.x * 1.5708);
                  beam = 0.35 + 0.65 * beam * beam * beam;
                  float wash = beam * exp(-max(y - 3.0, 0.0) / (9.0 + 16.0 * tower)) * (1.0 - glassAmt * 0.75);
                  gGlow += wall * mix(uNHomeB, uNOfficeB, h3) * wash * 0.9;
                }
                // A tall building's crown: light washing down from the roofline, and the
                // roofline itself drawn in light, never finer than a pixel.
                if (tower > 0.0) {
                  vec3 crownCol = mix(uNCrownA, uNCrownB, step(0.5, fract(seed * 131.0)));
                  float crown = step(1.0 - uNShare.y, h1) * tower;
                  float lineW = max(0.5, mpp.y * 1.2);
                  float line = (1.0 - smoothstep(lineW, lineW * 1.5, top)) * min(1.0, 0.7 / lineW);
                  gGlow += crownCol * crown * (wall * exp(-top / 7.0) * 0.8 + line * mix(0.45, 0.9, smoothstep(0.03, 0.2, mpp.y)));
                  // And on a few, the corners too, from the street to the roof.
                  float edgeW = max(0.45, mpp.x * 1.2);
                  float edgeLine = max((1.0 - vEdge.z) * (1.0 - smoothstep(edgeW, edgeW * 1.5, s0)), (1.0 - vEdge.w) * (1.0 - smoothstep(edgeW, edgeW * 1.5, s1)));
                  gGlow += crownCol * step(1.0 - uNShare.z, fract(seed * 211.0)) * smoothstep(70.0, 110.0, vInfo.y) * edgeLine * min(1.0, 0.6 / edgeW) * 0.8;
                }
              }
              diffuseColor.rgb = wall * 0.12;
            }
          } else {
            vec2 r = vFacade * 0.35;
            float n = bHash(floor(r)) * 0.6 + bHash(floor(r * 3.1)) * 0.4;
            // Roofs keep their large plant blocks, never pixel noise.
            diffuseColor.rgb = base * (0.86 + 0.2 * n);
            if (uNight > 0.5) {
              gGlow = diffuseColor.rgb * nightLight(vWN, vInfo.y);
              diffuseColor.rgb *= 0.12;
            }
          }
        }`,
      )
      .replace(
        "#include <roughnessmap_fragment>",
        `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, mix(0.35, 0.06, gReflect), gGlass);`,
      )
      .replace(
        "#include <metalnessmap_fragment>",
        `#include <metalnessmap_fragment>
        metalnessFactor = 0.92 * gReflect * gGlass;`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += gGlow * uNight + gDay;`,
      );
  });
}

let normalTex: THREE.DataTexture | null = null;
/** A tileable ripple normal map (painted in the worker), sampled at several scales so the sea never repeats. */
export function rippleNormals(data: Uint8Array<ArrayBuffer>) {
  if (normalTex) return normalTex;
  normalTex = new THREE.DataTexture(data, RIPPLE, RIPPLE);
  normalTex.wrapS = normalTex.wrapT = THREE.RepeatWrapping;
  normalTex.magFilter = THREE.LinearFilter;
  normalTex.minFilter = THREE.LinearMipmapLinearFilter;
  normalTex.generateMipmaps = true;
  normalTex.needsUpdate = true;
  return normalTex;
}

/**
 * Daylight on water, for the sea and for every river and lake painted in the ground.
 * It mirrors the real sky and the towers that really stand behind it, broken up by
 * three sizes of ripple and by wind: smooth slicks beside ruffled patches.
 */
export const WATER_GLSL = /* glsl */ `
uniform sampler2D uNormals;
uniform vec3 uWaterLight;
vec2 wRot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
vec3 wRipple(vec2 uv) { return texture2D(uNormals, uv).xyz * 2.0 - 1.0; }
// deep: the water's own colour. still: 0 open sea, 1 a sheltered pool.
vec3 dayWater(vec3 wp, vec3 deep, float still, float time) {
  vec2 p = wp.xz;
  vec3 toE = cameraPosition - wp;
  float dist = length(toE);
  vec3 v = toE / dist;
  // Wind lies in long lanes: ruffled here, slick there.
  float wind = smoothstep(0.25, 0.8, dayPatch(wRot(p, 0.7) / vec2(260.0, 90.0) + time * 0.006));
  vec3 n = wRipple(wRot(p, 0.4) / 53.0 + vec2(time * 0.011, time * 0.004)) * 0.8;
  n += wRipple(wRot(p, 2.6) / 173.0 - vec2(time * 0.005, time * 0.003)) * 0.6;
  if (dist < 1800.0) n += wRipple(wRot(p, 1.9) / 13.0 - vec2(time * 0.02, time * 0.015)) * (1.0 - dist / 1800.0);
  if (dist < 420.0) n += wRipple(wRot(p, 0.9) / 3.7 + vec2(time * 0.05, time * 0.03)) * 0.8 * (1.0 - dist / 420.0);
  float rough = mix(0.035, 0.15, wind) * mix(1.0, 0.35, still);
  float calm = rough * mix(1.0, 0.22, smoothstep(150.0, 3000.0, dist));
  n = normalize(vec3(n.x * calm, 1.0, n.y * calm));
  float ndv = max(dot(n, v), 0.0);
  // Ruffled water never quite reaches a mirror at a slant.
  float fres = 0.025 + 0.975 * pow(1.0 - ndv, 4.0) * mix(0.95, 0.66, wind);
  vec3 r = reflect(-v, n);
  r.y = abs(r.y) + 0.005;
  vec3 sky = textureCube(uSkyCube, normalize(vec3(r.x, r.y + 0.03 + 0.05 * wind, r.z))).rgb;
  vec4 city = dist < 5200.0 ? cityMirror(wp, r) : vec4(0.0);
  float fade = 1.0 - smoothstep(3200.0, 5200.0, dist);
  sky = sky * (1.0 - city.a * fade) + city.rgb * fade;
  // Light that went into the water and came back: greener where it is thin.
  vec3 body = deep * uWaterLight * (0.62 + 0.38 * ndv);
  float drift = dayPatch(wRot(p, 0.7) / vec2(210.0, 620.0) + time * 0.004);
  body *= 0.9 + 0.22 * drift;
  float s = max(dot(r, uSunDir), 0.0);
  // The sun's road: a hard sparkle on the ripples inside a broad glow.
  float glint = pow(s, 420.0) * 5.0 * (1.0 - smoothstep(300.0, 3000.0, dist) * 0.7) + pow(s, 48.0) * 0.16 * (0.5 + wind);
  return body * (1.0 - fres) + sky * fres * 0.94 + uCitySun * 3.1416 * glint * (1.0 - city.a * fade);
}
`;

/**
 * Tiles are painted with flat water: rivers, pools and the shallows off a beach.
 * This finds that paint, takes it out of the ground, and gives back water in its
 * place, with the bed showing through the shallows and a broken line of foam where
 * the sea meets the sand.
 */
export const SHORE_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uPaintWater;
uniform vec3 uPaintPool;
uniform vec3 uPaintShallow;
vec3 shoreWater(inout vec4 ground) {
  vec3 g = ground.rgb;
  float river = 1.0 - smoothstep(0.012, 0.04, distance(g, uPaintWater));
  float pool = 1.0 - smoothstep(0.02, 0.06, distance(g, uPaintPool));
  float shallow = 1.0 - smoothstep(0.03, 0.3, distance(g, uPaintShallow));
  float w = max(river, max(pool, shallow));
  if (w < 0.01) return vec3(0.0);
  vec2 p = vAtmoPos.xz;
  // The bed: pale sand near the beach, seen through a little green water.
  float bars = dayPatch(wRot(p, 0.5) / vec2(38.0, 13.0)) * 0.5 + dayPatch(p / 90.0 + 3.0) * 0.5;
  vec3 bed = mix(uDeep, uPaintShallow * vec3(0.62, 0.62, 0.6), 0.3 + 0.4 * bars);
  vec3 deep = uDeep * river + mix(uDeep, uPaintPool, 0.35) * pool * (1.0 - river) + bed * shallow * (1.0 - max(river, pool));
  vec3 col = dayWater(vAtmoPos, deep / max(river + pool * (1.0 - river) + shallow * (1.0 - max(river, pool)), 0.01), pool, uTime);
  // Foam, thickest where a wave has just run up, only on the sea's own edge.
  float edge = smoothstep(0.12, 0.4, shallow) * (1.0 - smoothstep(0.55, 0.97, shallow)) * (1.0 - max(river, pool));
  float wash = dayPatch(p / 11.0 + vec2(uTime * 0.12, -uTime * 0.07)) * 0.6 + dayPatch(p / 3.1 - uTime * 0.1) * 0.4;
  col = mix(col, (uCitySky + uCitySun * max(uSunDir.y, 0.1)) * 0.85, edge * smoothstep(0.42, 0.62, wash) * 0.8 * (1.0 - smoothstep(900.0, 2200.0, distance(cameraPosition, vAtmoPos))));
  ground.rgb *= 1.0 - w;
  return col * w;
}
`;

/** Sea and lakes: sky reflection by Fresnel, a sun glitter path, and depth colour. */
export function createWaterMaterial(atmo: Atmosphere, deep: THREE.Color, sunColor: THREE.Color, ripples: Uint8Array<ArrayBuffer>) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...atmo,
      uNormals: { value: rippleNormals(ripples) },
      uDeep: { value: deep },
      uSunColor: { value: sunColor },
      uWaterLight: atmo.uWaterLight,
      // The city map, for the light the shore throws on the water at night (world3d.ts fills these in).
      uNightMap: { value: null as THREE.Texture | null },
      uNightRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      uCarpetOn: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uDeep;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uNight;
      uniform float uDusk;
      uniform sampler2D uNightMap;
      uniform vec4 uNightRect;
      uniform float uCarpetOn;
      uniform vec3 uNHomeB;
      uniform vec3 uNOfficeA;
      uniform float uDay;
      varying vec3 vWP;
      ${ATMOS_GLSL}
      // How much lit city stands at this spot of the map.
      float shoreLight(vec2 at) {
        vec2 uv = (at - uNightRect.xy) / uNightRect.zw;
        if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return 0.0;
        vec3 m = textureLod(uNightMap, uv, 1.5).rgb;
        float l = dot(m, vec3(0.3333));
        float water = smoothstep(0.12, 0.17, m.b - m.r) * (1.0 - smoothstep(0.2, 0.3, l));
        return (0.35 * smoothstep(0.15, 0.2, l) + 0.65 * smoothstep(0.26, 0.6, l)) * (1.0 - water);
      }
      vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
      ${PATCH_GLSL}
      ${cityMirrorGlsl(12, 1.5)}
      ${WATER_GLSL}
      vec3 ripple(vec2 uv) { return texture2D(uNormals, uv).xyz * 2.0 - 1.0; }
      void main() {
        if (uDay > 0.5) {
          gl_FragColor = vec4(applyAtmos(dayWater(vWP, uDeep, 0.0, uTime), vWP), 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          return;
        }
        vec2 p = vWP.xz;
        float dist = length(cameraPosition - vWP);
        vec3 n = ripple(rot(p, 0.4) / 53.0 + vec2(uTime * 0.011, uTime * 0.004));
        // The fine chop only where it can be seen.
        if (dist < 1800.0) n += ripple(rot(p, 1.9) / 13.0 - vec2(uTime * 0.02, uTime * 0.015)) * (1.0 - dist / 1800.0);
        // Calm the ripples with distance so the horizon does not sparkle.
        float calm = mix(0.42, 0.04, smoothstep(120.0, 3000.0, dist));
        n = normalize(vec3(n.x * calm, 1.0, n.y * calm));
        vec3 v = normalize(cameraPosition - vWP);
        float ndv = max(dot(n, v), 0.0);
        float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
        vec3 r = reflect(-v, n);
        r.y = abs(r.y);
        vec3 sky = textureCube(uSkyCube, r).rgb;
        // A broad, soft glitter path rather than needle-sharp highlights: those
        // sparkle on and off between pixels as the ripples move.
        float sunR = max(dot(r, uSunDir), 0.0);
        float glint = pow(sunR, 220.0) * 6.0 * (1.0 - smoothstep(300.0, 3000.0, dist) * 0.7) + pow(sunR, 40.0) * 0.6;
        // Water reflects the sky but is never brighter than a mirror of it, and keeps
        // its own colour: at grazing angles real sea is a darker, bluer sky.
        float refl = clamp(fres, 0.0, 1.0) * 0.72;
        vec3 body = uDeep * (0.45 + 0.35 * ndv) * (1.0 + uDusk * 2.4);
        vec3 col = mix(body, sky * mix(vec3(1.0), uDeep * 2.6 + 0.35, 0.45), refl) + uSunColor * glint * (1.0 - uNight * 0.85);
        if (uNight > 0.5 && uCarpetOn > 0.5) {
          // The lit shore beyond lies on the water as soft, broken colour: looked up on
          // the real map, along the line of sight, so open sea stays dark.
          vec2 away = normalize(p - cameraPosition.xz);
          float near = 2.0 * shoreLight(p + away * 100.0);
          float far = 2.0 * shoreLight(p + away * 340.0);
          float broken = clamp(0.75 + (n.x + n.z) * 0.6, 0.4, 1.1);
          col += (uNHomeB * near * 0.11 + uNOfficeA * far * 0.05) * broken * (0.25 + 0.75 * (1.0 - ndv));
        }
        gl_FragColor = vec4(applyAtmos(col, vWP), 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * Renders the sky (and a ground below it) into a small cube once: the haze reads
 * its colour, and PMREM turns it into the reflections on glass and water.
 */
export function captureSky(renderer: THREE.WebGLRenderer, scene: THREE.Scene, size = 128) {
  const target = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  const camera = new THREE.CubeCamera(1, 30000, target);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  camera.update(renderer, scene);
  renderer.toneMapping = tone;
  return target;
}
