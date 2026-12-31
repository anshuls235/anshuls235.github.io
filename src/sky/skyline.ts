// The far skyline: every building of 20 m or more as an oriented box
// (skyline.bin), drawn as one instanced mesh. A box disappears
// while the tile it belongs to is streamed in, so near the plane the detailed
// buildings stand alone, and beyond them the city carries on to the horizon
// instead of dissolving into a wall of haze.
import * as THREE from "three";
import { NIGHT_GLSL, withAtmosphere, type Atmosphere } from "./look";
import { ROOF_LIN, WALL_LIN } from "./tile-geom";
import type { CityId, CityIndex } from "./citydata";

const FILES: Partial<Record<CityId, string>> = { dubai: "skyline.bin", delhi: "skyline.bin", bengaluru: "skyline.bin" };
const STRIDE = 24;

export interface Skyline {
  mesh: THREE.Mesh;
  /** The far city at night: lit windows, roof outlines and aviation lights. */
  lights: THREE.Points;
  /** A tile has been streamed in (true) or dropped (false). */
  setTile(tx: number, tz: number, loaded: boolean): void;
  dispose(): void;
}

export function hasSkyline(id: CityId) {
  return id in FILES;
}

export async function loadSkyline(
  base: string,
  id: CityId,
  index: CityIndex,
  atmo: Atmosphere,
  groundAt: (x: number, z: number) => number = () => 0,
  scale: { value: number } = { value: 600 },
  quality = 2,
): Promise<Skyline | null> {
  const file = FILES[id];
  if (!file) return null;
  let buf: ArrayBuffer;
  try {
    const res = await fetch(`${base}assets/sky/${id}/${file}`);
    if (!res.ok) return null;
    buf = await res.arrayBuffer();
  } catch {
    return null;
  }
  const view = new DataView(buf);
  if (view.getUint32(0, true) !== 0x31594b53) return null; // "SKY1"
  const count = view.getUint32(4, true);

  // Which tiles are streamed in, one texel per tile.
  const cols = index.maxTx - index.minTx + 1;
  const rows = index.maxTz - index.minTz + 1;
  const maskData = new Uint8Array(cols * rows);
  const mask = new THREE.DataTexture(maskData, cols, rows, THREE.RedFormat, THREE.UnsignedByteType);
  mask.magFilter = mask.minFilter = THREE.NearestFilter;
  mask.needsUpdate = true;

  const place = new Float32Array(count * 4); // cx, cz, angle, tile index
  const size = new Float32Array(count * 3); // w, d, h
  const wall = new Float32Array(count * 3);
  const roof = new Float32Array(count * 3);
  const look = new Float32Array(count * 2); // style, seed
  const lift = new Float32Array(count); // the land it stands on
  const walls = WALL_LIN[id];
  const roofs = ROOF_LIN[id];
  for (let i = 0; i < count; i++) {
    const o = 8 + i * STRIDE;
    const cx = view.getFloat32(o, true);
    const cz = view.getFloat32(o + 4, true);
    place[i * 4] = cx;
    place[i * 4 + 1] = cz;
    lift[i] = groundAt(cx, cz);
    place[i * 4 + 2] = view.getFloat32(o + 8, true);
    const tx = view.getInt16(o + 20, true) - index.minTx;
    const tz = view.getInt16(o + 22, true) - index.minTz;
    place[i * 4 + 3] = tz * cols + tx;
    size[i * 3] = view.getUint16(o + 12, true) / 10;
    size[i * 3 + 1] = view.getUint16(o + 14, true) / 10;
    size[i * 3 + 2] = view.getUint16(o + 16, true) / 10;
    const style = view.getUint8(o + 18) & 3;
    const tint = view.getUint8(o + 19) & 7;
    const w = walls[style][tint];
    const r = roofs[tint];
    wall.set(w, i * 3);
    roof.set(r, i * 3);
    look[i * 2] = style;
    look[i * 2 + 1] = (((cx * 12.9898 + cz * 78.233) % 1) + 1) % 1;
  }

  // A unit box standing on the ground: x, z in [-0.5, 0.5], y in [0, 1], no floor.
  const box = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const bottom = 3; // BoxGeometry groups: +x, -x, +y, -y, +z, -z
  const idx = box.index!.array as ArrayLike<number>;
  const keepIdx: number[] = [];
  for (const g of box.groups) {
    if (g.materialIndex === bottom) continue;
    for (let k = g.start; k < g.start + g.count; k++) keepIdx.push(idx[k]);
  }
  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute("position", box.getAttribute("position"));
  geo.setAttribute("normal", box.getAttribute("normal"));
  geo.setIndex(keepIdx);
  geo.instanceCount = count;
  geo.setAttribute("sPlace", new THREE.InstancedBufferAttribute(place, 4));
  geo.setAttribute("sSize", new THREE.InstancedBufferAttribute(size, 3));
  geo.setAttribute("sWall", new THREE.InstancedBufferAttribute(wall, 3));
  geo.setAttribute("sRoof", new THREE.InstancedBufferAttribute(roof, 3));
  geo.setAttribute("sLook", new THREE.InstancedBufferAttribute(look, 2));
  geo.setAttribute("sBase", new THREE.InstancedBufferAttribute(lift, 1));
  // Bounds cover the whole city so the mesh is never culled.
  const [hx, hz] = index.half;
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), Math.hypot(hx, hz) + 1000);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-hx - 500, 0, -hz - 500), new THREE.Vector3(hx + 500, 1200, hz + 500));
  box.dispose();

  const material = withAtmosphere(
    new THREE.MeshStandardMaterial({ roughness: 0.8, metalness: 0 }),
    atmo,
    "skyline",
    (shader) => {
      shader.uniforms.uNight = atmo.uNight;
      shader.uniforms.uMask = { value: mask };
      shader.uniforms.uCols = { value: cols };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          attribute vec4 sPlace;
          attribute vec3 sSize;
          attribute vec3 sWall;
          attribute vec3 sRoof;
          attribute vec2 sLook;
          attribute float sBase;
          uniform sampler2D uMask;
          uniform float uCols;
          varying vec3 vSCol;
          varying float vSRoof;
          varying float vSGlass;
          varying float vSSeed;
          varying float vSY;
          varying float vSU;
          varying vec3 vSN;`,
        )
        .replace(
          "#include <beginnormal_vertex>",
          `#include <beginnormal_vertex>
          float sc = cos(sPlace.z), ss = sin(sPlace.z);
          objectNormal = vec3(objectNormal.x * sc - objectNormal.z * ss, objectNormal.y, objectNormal.x * ss + objectNormal.z * sc);`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vec3 sp = vec3(position.x * sSize.x, position.y * sSize.z, position.z * sSize.y);
          transformed = vec3(sp.x * sc - sp.z * ss + sPlace.x, sp.y + sBase, sp.x * ss + sp.z * sc + sPlace.y);
          vSY = sp.y;
          // Metres along the face, for the night window grid.
          vSU = abs(normal.x) > 0.5 ? sp.z : sp.x;
          vSRoof = step(0.5, normal.y);
          vSN = objectNormal;
          vSCol = mix(sWall, sRoof, vSRoof);
          float style = sLook.x;
          vSGlass = style < 0.5 ? 0.62 : style < 1.5 ? 0.18 : style < 2.5 ? 0.55 : 0.12;
          vSSeed = sLook.y;
          // Hidden while its own tile is streamed in.
          float ti = sPlace.w;
          float loaded = texelFetch(uMask, ivec2(int(mod(ti, uCols)), int(floor(ti / uCols))), 0).r;
          if (loaded > 0.5) transformed = vec3(0.0, -1.0e5, 0.0);`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform float uNight;
          varying vec3 vSCol;
          varying float vSRoof;
          varying float vSGlass;
          varying float vSSeed;
          varying float vSY;
          varying float vSU;
          varying vec3 vSN;
          ${NIGHT_GLSL}
          float sHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          // The facade at a distance: its glass and wall averaged, darker at the foot.
          vec3 glassTone = mix(vec3(0.10, 0.15, 0.19), vSCol * 0.4, 0.35);
          vec3 wallCol = mix(vSCol, glassTone, vSGlass) * 0.82 * (0.88 + vSSeed * 0.24);
          wallCol *= mix(0.5, 1.0, smoothstep(0.0, 18.0, vSY));
          // Up close (a tile still on its way in), the same window grid as the
          // detailed buildings, so a stand-in never reads as a blank block.
          {
            vec2 m = vec2(vSU + vSSeed * 37.0, vSY);
            vec2 cell = vSGlass > 0.5 ? vec2(1.6, 3.9) : vec2(3.2, 3.2);
            vec2 f = fract(m / cell);
            float pane = vSGlass > 0.5
              ? step(0.05, f.x) * step(f.x, 0.95) * step(0.16, f.y) * step(f.y, 0.98)
              : step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.84);
            float nearW = 1.0 - smoothstep(0.08, 0.25, max(fwidth(m.x) / cell.x, fwidth(m.y) / cell.y));
            vec3 paneCol = mix(vec3(0.10, 0.15, 0.19), vSCol * 0.4, 0.35);
            vec3 frameCol = vSCol * (0.88 + vSSeed * 0.24);
            vec3 nearCol = mix(frameCol, paneCol, pane) * mix(0.5, 1.0, smoothstep(0.0, 18.0, vSY));
            wallCol = mix(wallCol, nearCol, nearW * (1.0 - vSRoof));
          }
          diffuseColor.rgb = mix(wallCol, vSCol * 0.92, vSRoof);
          vec3 sNight = diffuseColor.rgb;
          diffuseColor.rgb *= 1.0 - uNight * 0.88;`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, 0.3, vSGlass * (1.0 - vSRoof));")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = 0.5 * vSGlass * (1.0 - vSRoof) * (1.0 - uNight * 0.8);")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          // By day: the sky in its glass, paler at the foot and bluer up high, as on the
          // detailed towers.
          if (uDay > 0.0 && vSRoof < 0.5) {
            vec3 dv = reflect(normalize(vAtmoPos - cameraPosition), normalize(vSN));
            float dh = max(dv.y, 0.0) + 0.3 * vSY / 260.0;
            vec3 dSky = textureCube(uSkyCube, normalize(vec3(dv.x, dh * 0.95 + 0.05, dv.z))).rgb;
            if (uSunDir.y < 0.3) dSky *= min(1.0, 0.9 / max(dSky.r, 0.01)); // a low sun in the glass glows, never burns white
            totalEmissiveRadiance += dSky * vSGlass * vSGlass * 1.15 * smoothstep(-4.0, 26.0, vSY) * uDay;
          }
          // Night: lit windows, one per bay and floor, fading to their average
          // with distance so the far city glows without sparkling.
          if (uNight > 0.01) {
            float share = (0.16 + 0.22 * fract(vSSeed * 13.0)) * (1.0 - vSRoof) * step(4.0, vSY);
            vec2 m = vec2(vSU + vSSeed * 37.0, vSY);
            vec2 cell = vec2(4.2, 3.6);
            vec2 id = floor(m / cell);
            vec2 f = fract(m / cell);
            float pane = step(0.18, f.x) * step(f.x, 0.86) * step(0.22, f.y) * step(f.y, 0.8);
            float lit = step(1.0 - share, sHash(id + vSSeed * 91.0)) * pane;
            float far = smoothstep(0.25, 0.75, max(fwidth(m.x) / cell.x, fwidth(m.y) / cell.y));
            // Far off, a tower is a dark mass with a faint warm glow, some busier
            // than others: spread evenly at full strength, the glow made every
            // stand-in read as a pale grey box against the darker detailed city.
            lit = mix(lit, share * 0.3 * mix(0.3, 1.0, fract(vSSeed * 29.0)), far);
            float tint = sHash(id + 5.0);
            vec3 warm = mix(vec3(1.0, 0.64, 0.32), vec3(0.95, 0.85, 0.7), tint);
            totalEmissiveRadiance += warm * lit * 0.75 * uNight;
            // The walls stand in the same evening light as the detailed buildings.
            totalEmissiveRadiance += sNight * nightLight(vSN, vSY) * (1.0 - 0.45 * vSGlass * (1.0 - vSRoof));
            vec3 sv = normalize(vAtmoPos - cameraPosition);
            if (vSRoof < 0.5) totalEmissiveRadiance += nightMirror(reflect(sv, vSN)) * vSGlass * (1.0 - vSRoof) * 0.22;
          }`,
        );
    },
    true,
  );

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = "skyline";

  const lights = buildNightLights(id, count, place, size, lift, look, mask, cols, atmo, scale, quality);

  return {
    mesh,
    lights,
    setTile(tx, tz, loaded) {
      const x = tx - index.minTx;
      const z = tz - index.minTz;
      if (x < 0 || z < 0 || x >= cols || z >= rows) return;
      const v = loaded ? 255 : 0;
      if (maskData[z * cols + x] === v) return;
      maskData[z * cols + x] = v;
      mask.needsUpdate = true;
    },
    dispose() {
      geo.dispose();
      material.dispose();
      lights.geometry.dispose();
      (lights.material as THREE.Material).dispose();
      mask.dispose();
    },
  };
}

/**
 * Each city's night colours for its far towers. Dubai: cool white offices,
 * warm homes and bright crown lights on its towers. Delhi: mostly warm,
 * low and sodium-lit. Bengaluru: the cool white of its tech parks over warm homes.
 */
const NIGHT_WINDOWS: Record<CityId, { warm: number; cool: number; share: number; crown: number; crownCols: number[] }> = {
  dubai: { warm: 0.45, cool: 0.55, share: 0.3, crown: 0.55, crownCols: [0xfff2d8, 0xffc070, 0x9fd8ff, 0xffffff] },
  delhi: { warm: 0.8, cool: 0.2, share: 0.22, crown: 0.15, crownCols: [0xffc070, 0xffe0b0] },
  bengaluru: { warm: 0.45, cool: 0.55, share: 0.26, crown: 0.3, crownCols: [0xc8e4ff, 0xffd090, 0xb8a8ff] },
};

/** Towers carry the night skyline; low blocks get fewer lights (the street carpet covers them). */
const tallness = (h: number) => (h < 30 ? 0.35 : h < 60 ? 0.7 : 1);

function buildNightLights(
  id: CityId,
  count: number,
  place: Float32Array,
  size: Float32Array,
  lift: Float32Array,
  look: Float32Array,
  mask: THREE.DataTexture,
  cols: number,
  atmo: Atmosphere,
  scale: { value: number },
  quality: number,
) {
  const style = NIGHT_WINDOWS[id];
  const budget = quality >= 2 ? 240000 : quality === 1 ? 150000 : 60000;
  // Lit windows a building would show, in proportion to its walls.
  let want = 0;
  for (let i = 0; i < count; i++) {
    const w = size[i * 3], d = size[i * 3 + 1], h = size[i * 3 + 2];
    want += (2 * (w + d) / 4.2) * Math.max(1, (h - 4) / 3.6) * style.share * tallness(h);
  }
  const keep = Math.min(1, budget * 0.85 / Math.max(want, 1));
  const pos: number[] = [];
  const col: number[] = [];
  const meta: number[] = []; // tile index, kind (0 window, 1 crown, 2 aviation), phase, nx
  const nrm: number[] = [];
  let seed = 7 + id.length * 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const c = new THREE.Color();
  const warmA = new THREE.Color(0xffb46a), warmB = new THREE.Color(0xffd7a0);
  const coolA = new THREE.Color(0xe8f0ff), coolB = new THREE.Color(0xc4dcff);
  const push = (lx: number, ly: number, lz: number, nx: number, nz: number, i: number, kind: number, cc: THREE.Color, k: number) => {
    const a = place[i * 4 + 2];
    const ca = Math.cos(a), sa = Math.sin(a);
    pos.push(lx * ca - lz * sa + place[i * 4], ly + lift[i], lx * sa + lz * ca + place[i * 4 + 1]);
    nrm.push(nx * ca - nz * sa, nx * sa + nz * ca);
    col.push(cc.r * k, cc.g * k, cc.b * k);
    meta.push(place[i * 4 + 3], kind, rnd());
  };
  for (let i = 0; i < count && pos.length / 3 < budget; i++) {
    const w = size[i * 3], d = size[i * 3 + 1], h = size[i * 3 + 2];
    const s = look[i * 2 + 1];
    const floors = Math.max(1, Math.floor((h - 4) / 3.6));
    const busy = 0.6 + 0.8 * ((s * 7.13) % 1);
    let n = (2 * (w + d) / 4.2) * floors * style.share * keep * busy * tallness(h);
    n = Math.floor(n) + (rnd() < n % 1 ? 1 : 0);
    // One colour family per building, as real towers have one lighting scheme.
    const coolBldg = rnd() < style.cool;
    for (let k = 0; k < n; k++) {
      const per = rnd() * 2 * (w + d);
      let lx: number, lz: number, nx: number, nz: number;
      const off = 0.9;
      if (per < w) { lx = per - w / 2; lz = d / 2 + off; nx = 0; nz = 1; }
      else if (per < w + d) { lx = w / 2 + off; lz = per - w - d / 2; nx = 1; nz = 0; }
      else if (per < 2 * w + d) { lx = per - w - d - w / 2; lz = -d / 2 - off; nx = 0; nz = -1; }
      else { lx = -w / 2 - off; lz = per - 2 * w - d - d / 2; nx = -1; nz = 0; }
      // Snapped to the floor grid, so lit windows line up as storeys.
      const fl = Math.floor(rnd() * floors);
      const ly = 4 + fl * 3.6 + 1.6;
      if (coolBldg) c.copy(coolA).lerp(coolB, rnd());
      else c.copy(warmA).lerp(warmB, rnd());
      push(lx, ly, lz, nx, nz, i, 0, c, 0.75 + rnd() * 0.5);
    }
    // Crown lights: the roofline of a tall tower traced in light.
    if (h > 90 && rnd() < style.crown * Math.min(1, h / 160)) {
      c.setHex(style.crownCols[Math.floor(rnd() * style.crownCols.length)]);
      const step = 5;
      const edges: [number, number, number, number, number, number][] = [
        [-w / 2, d / 2 + 0.6, w / 2, d / 2 + 0.6, 0, 1],
        [w / 2 + 0.6, d / 2, w / 2 + 0.6, -d / 2, 1, 0],
        [w / 2, -d / 2 - 0.6, -w / 2, -d / 2 - 0.6, 0, -1],
        [-w / 2 - 0.6, -d / 2, -w / 2 - 0.6, d / 2, -1, 0],
      ];
      for (const [x0, z0, x1, z1, nx, nz] of edges) {
        const len = Math.hypot(x1 - x0, z1 - z0);
        const m = Math.max(2, Math.round(len / step));
        for (let k = 0; k <= m; k++) {
          const t = k / m;
          push(x0 + (x1 - x0) * t, h - 0.8, z0 + (z1 - z0) * t, nx, nz, i, 1, c, 1.6);
        }
      }
    }
    // Aviation lights: a red lamp on top of every tall building, slowly pulsing.
    if (h > 150 || (h > 100 && rnd() < 0.3)) push(0, h + 2, 0, 0, 0, i, 2, c.setRGB(1, 0.08, 0.04), 2.2);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute("meta", new THREE.Float32BufferAttribute(meta, 3));
  geo.setAttribute("facing", new THREE.Float32BufferAttribute(nrm, 2));
  const mat = new THREE.ShaderMaterial({
    uniforms: { ...atmo, uMask: { value: mask }, uCols: { value: cols }, uScale: scale },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform sampler2D uMask;
      uniform float uCols;
      uniform float uScale;
      uniform float uTime;
      uniform float uFogDensity;
      uniform float uFogFalloff;
      attribute vec3 color;
      attribute vec3 meta;
      attribute vec2 facing;
      varying vec3 vColor;
      varying float vA;
      void main() {
        float ti = meta.x;
        float loaded = texelFetch(uMask, ivec2(int(mod(ti, uCols)), int(floor(ti / uCols))), 0).r;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float d = -mv.z;
        // A window is a few metres across; far off it never shrinks below a soft dot.
        float worldSize = meta.y > 1.5 ? 9.0 : meta.y > 0.5 ? 5.0 : 3.2;
        float px = uScale * worldSize / max(d, 1.0);
        gl_PointSize = clamp(px, 2.2, meta.y > 1.5 ? 7.0 : 5.0);
        // Below the minimum size the dot keeps its soft footprint and dims instead,
        // so a window never twinkles as it crosses pixels.
        float dim = pow(min(1.0, px / 2.2), 0.6);
        // Windows on the far side of a tower face away; fade them as they turn.
        vec3 toCam = normalize(cameraPosition - position);
        float face = length(facing) < 0.5 ? 1.0 : smoothstep(-0.05, 0.25, dot(vec3(facing.x, 0.0, facing.y), toCam));
        // Through the haze.
        vec3 dv = position - cameraPosition;
        float dist = length(dv);
        float rdy = dv.y / max(dist, 1.0);
        float b = uFogFalloff;
        float base = uFogDensity * exp(-max(cameraPosition.y, 0.0) * b);
        float amount = abs(rdy) < 0.0005 ? base * dist : base * (1.0 - exp(-dist * rdy * b)) / (rdy * b);
        float through = exp(-max(amount, 0.0) * 0.8);
        float blink = meta.y > 1.5 ? 0.25 + 0.75 * smoothstep(0.55, 0.9, 0.5 + 0.5 * sin(uTime * 2.4 + meta.z * 6.283)) : 1.0;
        // Close up the detailed tile has its own windows; these only take over past it.
        float near = smoothstep(500.0, 1100.0, d);
        vA = dim * face * through * blink * near * (1.0 - step(0.5, loaded));
        vColor = color;
        gl_Position = loaded > 0.5 || vA < 0.003 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        float a = exp(-r * r * 3.5) * vA;
        gl_FragColor = vec4(vColor * a * 1.6, 1.0);
      }`,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.name = "skyline-lights";
  points.visible = false;
  points.renderOrder = 3;
  return points;
}

/**
 * The height of the city's roofs anywhere on the map, from the same file: every
 * building of 20 m or more, whatever is streamed in. The daily route is planned
 * on this, so it comes out the same on every device, however much of the city
 * that device happens to have loaded.
 */
export async function skylineRoofs(base: string, id: CityId, groundAt: (x: number, z: number) => number): Promise<((x: number, z: number, radius: number) => number) | null> {
  const file = FILES[id];
  if (!file) return null;
  let buf: ArrayBuffer;
  try {
    const res = await fetch(`${base}assets/sky/${id}/${file}`);
    if (!res.ok) return null;
    buf = await res.arrayBuffer();
  } catch {
    return null;
  }
  const view = new DataView(buf);
  if (view.getUint32(0, true) !== 0x31594b53) return null;
  const count = view.getUint32(4, true);
  const CELL = 32;
  const key = (gx: number, gz: number) => (gx + 32768) * 65536 + (gz + 32768);
  const tops = new Map<number, number>();
  for (let i = 0; i < count; i++) {
    const o = 8 + i * STRIDE;
    const cx = view.getFloat32(o, true);
    const cz = view.getFloat32(o + 4, true);
    const w = view.getUint16(o + 12, true) / 10;
    const d = view.getUint16(o + 14, true) / 10;
    const top = groundAt(cx, cz) + view.getUint16(o + 16, true) / 10;
    const r = Math.hypot(w, d) / 2;
    for (let gx = Math.floor((cx - r) / CELL); gx <= Math.floor((cx + r) / CELL); gx++) {
      for (let gz = Math.floor((cz - r) / CELL); gz <= Math.floor((cz + r) / CELL); gz++) {
        const k = key(gx, gz);
        if ((tops.get(k) ?? -Infinity) < top) tops.set(k, top);
      }
    }
  }
  return (x, z, radius) => {
    let top = groundAt(x, z);
    for (let gx = Math.floor((x - radius) / CELL); gx <= Math.floor((x + radius) / CELL); gx++) {
      for (let gz = Math.floor((z - radius) / CELL); gz <= Math.floor((z + radius) / CELL); gz++) {
        const t = tops.get(key(gx, gz));
        if (t !== undefined && t > top) top = t;
      }
    }
    return top;
  };
}
