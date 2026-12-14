// The far skyline: every building of 20 m or more as an oriented box
// (scripts/build-skyline.ts), drawn as one instanced mesh. A box disappears
// while the tile it belongs to is streamed in, so near the plane the detailed
// buildings stand alone, and beyond them the city carries on to the horizon
// instead of dissolving into a wall of haze.
import * as THREE from "three";
import { withAtmosphere, type Atmosphere } from "./look";
import { ROOF_LIN, WALL_LIN } from "./tile-geom";
import type { CityId, CityIndex } from "./citydata";

const FILES: Partial<Record<CityId, string>> = { dubai: "skyline.bin", delhi: "skyline.bin", bengaluru: "skyline.bin" };
const STRIDE = 24;

export interface Skyline {
  mesh: THREE.Mesh;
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
          varying float vSU;`,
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
          diffuseColor.rgb = mix(wallCol, vSCol * 0.92, vSRoof) * (1.0 - uNight * 0.93);`,
        )
        .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix(0.85, 0.3, vSGlass * (1.0 - vSRoof));")
        .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor = 0.5 * vSGlass * (1.0 - vSRoof) * (1.0 - uNight * 0.8);")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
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
            lit = mix(lit, share * 0.1 * mix(0.3, 1.0, fract(vSSeed * 29.0)), far);
            float tint = sHash(id + 5.0);
            vec3 warm = mix(vec3(1.0, 0.64, 0.32), vec3(0.95, 0.85, 0.7), tint);
            totalEmissiveRadiance += (warm * lit * 0.55 + vec3(0.012, 0.018, 0.03) * (1.0 - vSRoof)) * uNight;
          }`,
        );
    },
    true,
  );

  const mesh = new THREE.Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.name = "skyline";

  return {
    mesh,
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
      mask.dispose();
    },
  };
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
