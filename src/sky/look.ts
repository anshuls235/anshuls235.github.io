// The look of the city: one atmosphere for everything (haze that takes the
// colour of the sky behind it, brighter toward the sun), a facade shader that
// draws windows, glass and night lights on plain extruded buildings, and water
// that reflects the sky with a sun glitter. All of it is shader work on a few
// materials, so the city stays a handful of draw calls per tile.
import * as THREE from "three";
import { BAYS, CELLS, RIPPLE, TEX, WINDOWS } from "./facade-paint";

export interface Atmosphere {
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
}

export function createAtmosphere(): Atmosphere {
  return {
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
      .replace("#include <common>", `#include <common>\n${noEdge ? "#define NO_EDGE\n" : ""}varying vec3 vAtmoPos;\nuniform float uFill;\n${ATMOS_GLSL}\n${TOON_GLSL}`)
      .replace("#include <lights_physical_pars_fragment>", toonChunk("lights_physical_pars_fragment"))
      .replace("#include <lights_lambert_pars_fragment>", toonChunk("lights_lambert_pars_fragment"))
      .replace("#include <lights_fragment_maps>", "#include <lights_fragment_maps>\n#if defined( RE_IndirectDiffuse ) && defined( USE_ENVMAP )\n  iblIrradiance *= uFill;\n#endif")
      .replace("#include <tonemapping_fragment>", "gl_FragColor.rgb = applyAtmos(toonGrade(gl_FragColor.rgb), vAtmoPos);\n#include <tonemapping_fragment>");
    extra?.(shader);
  };
  material.customProgramCacheKey = () => `sky-atmo-toon-${key}`;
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

/**
 * Plain extruded buildings, dressed by the facade texture: glass that reflects
 * the sky, a plinth and contact shading at the base, textured roofs, and the
 * baked night patterns as lit windows. Every value comes from a filtered
 * texture or a slow gradient, so nothing shimmers as the plane moves.
 */
export function createBuildingMaterial(atmo: Atmosphere, facadeData: Uint8Array<ArrayBuffer>) {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  const facades = facadeTextures(facadeData);
  const win = (i: number) => `vec4(${WINDOWS[i].map((v) => v.toFixed(3)).join(", ")})`;
  return withAtmosphere(material, atmo, "buildings-v5", (shader) => {
    shader.uniforms.uNight = atmo.uNight;
    shader.uniforms.uFacade = { value: facades };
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
            gReflect = (style < 0.5 ? 1.0 : style < 1.5 ? 0.15 : style < 2.5 ? 0.8 : 0.1) * (1.0 - uNight * 0.8) * (1.0 - 0.6 * uToon);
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
            // Night: dark walls, and one of the two baked lighting patterns.
            diffuseColor.rgb *= 1.0 - uNight * 0.82;
            // Lit windows are the brightest detail on screen, so far away they settle
            // into their average glow sooner (a blurrier texture level) than the walls do.
            vec4 tn = texture(uFacade, vec3(uvT, layer), 2.0);
            bool office = style < 0.5 || (style > 1.5 && style < 2.5);
            float near = 1.0 - smoothstep(0.08, 0.3, length(fwidth(uvT * ${TEX.toFixed(1)})) / 8.0);
            vec2 litPair = mix(tn.ba, t.ba, near);
            // Each stretch of facade the pattern covers (8 bays by 8 floors) takes its
            // own night: the busier or quieter pattern, and some stretches mostly dark,
            // so the repeat never lines up into one long lit band across a tower.
            vec2 zone = floor((fc + floor(seed * vec2(37.0, 53.0))) / ${CELLS.toFixed(1)});
            float zh = bHash(zone + seed * 17.0);
            float zoneOn = office ? mix(0.18, 1.0, smoothstep(0.2, 0.55, fract(zh * 13.7))) : mix(0.4, 1.0, smoothstep(0.15, 0.6, fract(zh * 9.3)));
            float lit = mix(litPair.x, litPair.y, step(0.5, office ? zh : seed)) * zoneOn * (1.0 - plinth) * (style > 3.5 ? 0.0 : 1.0);
            // Every lit window has its own lamp: some bright, some behind blinds, a few
            // off, so a floor reads as rooms rather than a stripe. Far away it settles
            // to the average so nothing sparkles.
            float wh = bHash(wid + seed * 61.0);
            float own = mix(0.3 + 0.7 * wh, 0.65, 1.0 - nearD) * mix(step(0.12, wh), 1.0, 1.0 - nearD);
            lit *= own;
            // Homes in warm white, offices in cooler white; a few rooms lit by a TV or LED.
            vec3 warm = office ? mix(vec3(0.86, 0.92, 1.0), vec3(1.0, 0.84, 0.62), step(0.6, fract(seed * 5.0))) : mix(vec3(1.0, 0.68, 0.38), vec3(1.0, 0.84, 0.64), fract(seed * 7.0));
            warm = mix(warm, vec3(0.72, 0.82, 1.0), step(0.86, bHash(wid + 11.0)) * nearD);
            // Shops glow along the street.
            float shops = plinth * (office ? 0.6 : 0.3) * step(0.55, fract(seed * 3.0));
            warm = mix(warm, vec3(0.92, 0.9, 0.85), step(0.82, bHash(wid + 3.0)) * nearD);
            gGlow = warm * lit * (office ? 0.55 : 0.8) + vec3(1.0, 0.78, 0.5) * shops;
          } else {
            vec2 r = vFacade * 0.35;
            float n = bHash(floor(r)) * 0.6 + bHash(floor(r * 3.1)) * 0.4;
            // Roofs keep their large plant blocks, never pixel noise.
            diffuseColor.rgb = base * (0.86 + 0.2 * n) * (1.0 - uNight * 0.75);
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
        totalEmissiveRadiance += gGlow * uNight;`,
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

/** Sea and lakes: sky reflection by Fresnel, a sun glitter path, and depth colour. */
export function createWaterMaterial(atmo: Atmosphere, deep: THREE.Color, sunColor: THREE.Color, ripples: Uint8Array<ArrayBuffer>) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...atmo,
      uNormals: { value: rippleNormals(ripples) },
      uDeep: { value: deep },
      uSunColor: { value: sunColor },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWP;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWP = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uNormals;
      uniform vec3 uDeep;
      uniform vec3 uSunColor;
      uniform float uTime;
      uniform float uNight;
      varying vec3 vWP;
      ${ATMOS_GLSL}
      vec2 rot(vec2 p, float a) { float c = cos(a), s = sin(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
      vec3 ripple(vec2 uv) { return texture2D(uNormals, uv).xyz * 2.0 - 1.0; }
      void main() {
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
        vec3 body = uDeep * (0.45 + 0.35 * ndv);
        vec3 col = mix(body, sky * mix(vec3(1.0), uDeep * 2.6 + 0.35, 0.45), refl) + uSunColor * glint * (1.0 - uNight * 0.85);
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
