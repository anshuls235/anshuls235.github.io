// Boats under way: yachts and dhows off Dubai's coast and in the Marina, abras
// crossing the Creek, small boats on the rivers and lakes of Delhi and
// Bengaluru. Each one cruises on, looks ahead for land and turns away from it,
// and leaves a wake. Two instanced draws for the hulls, one for the wakes.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { withAtmosphere, type Atmosphere } from "./look";
import type { City } from "./citydata";

interface Boat {
  kind: 0 | 1; // 0 yacht or dhow (big), 1 abra or small boat
  slot: number;
  x: number;
  z: number;
  yaw: number;
  want: number;
  speed: number;
  scale: number;
  look: number;
  live: boolean;
}

function tinted(g: THREE.BufferGeometry, rgb: [number, number, number]) {
  g = g.toNonIndexed();
  const n = g.getAttribute("position").count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set(rgb, i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g;
}

function yachtGeometry() {
  // A pointed hull, a cabin and a flybridge; white, so the instance colour shows.
  const hull = new THREE.CylinderGeometry(1, 1, 20, 6, 1);
  hull.rotateX(Math.PI / 2);
  hull.scale(2.8, 1.1, 1);
  hull.translate(0, 1.0, 0);
  return mergeGeometries([
    tinted(hull, [1, 1, 1]),
    tinted(new THREE.BoxGeometry(4.0, 2.0, 8.5).translate(0, 2.8, -1.5), [1, 1, 1]),
    tinted(new THREE.BoxGeometry(4.1, 0.7, 6).translate(0, 2.6, -0.8), [0.08, 0.1, 0.13]),
    tinted(new THREE.BoxGeometry(3.2, 1.1, 4.2).translate(0, 4.3, -2.2), [1, 1, 1]),
  ])!;
}

function smallBoatGeometry() {
  // An abra: a long low wooden hull and a flat canopy on posts.
  const hull = new THREE.CylinderGeometry(1, 1, 9, 6, 1);
  hull.rotateX(Math.PI / 2);
  hull.scale(1.2, 0.5, 1);
  hull.translate(0, 0.45, 0);
  return mergeGeometries([
    tinted(hull, [1, 1, 1]),
    tinted(new THREE.BoxGeometry(2.2, 0.12, 5.6).translate(0, 2.0, 0), [0.85, 0.82, 0.74]),
    tinted(new THREE.BoxGeometry(1.9, 1.0, 5.0).translate(0, 1.4, 0), [0.25, 0.17, 0.1]),
  ])!;
}

function wakeGeometry() {
  // A soft V spreading behind the boat: bright at the stern, fading out.
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array([0, 0, 0, -1, 0, -1, 1, 0, -1]);
  const alpha = new Float32Array([0.7, 0, 0]);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("alpha", new THREE.BufferAttribute(alpha, 1));
  return g;
}

export interface Boats {
  group: THREE.Group;
  update(dt: number, camX: number, camZ: number): void;
  setNight(night: boolean): void;
  dispose(): void;
  stats(): number;
}

export function createBoats(city: City, atmo: Atmosphere, quality: number): Boats {
  const id = city.data.id;
  let rs = 4271;
  const rand = () => ((rs = (rs * 16807) % 2147483647) / 2147483647);
  const group = new THREE.Group();
  const mat = withAtmosphere(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.1 }), atmo, "boats");
  const big = id === "dubai" ? (quality === 0 ? 14 : quality === 1 ? 36 : 56) : 0;
  const small = id === "dubai" ? (quality === 0 ? 8 : 24) : quality === 0 ? 4 : 14;
  const bigMesh = new THREE.InstancedMesh(yachtGeometry(), mat, Math.max(1, big));
  const smallMesh = new THREE.InstancedMesh(smallBoatGeometry(), mat, Math.max(1, small));
  for (const m of [bigMesh, smallMesh]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.frustumCulled = false;
    group.add(m);
  }
  bigMesh.count = big;
  smallMesh.count = small;
  const wakeMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uNight: atmo.uNight },
    vertexShader: /* glsl */ `
      attribute float alpha;
      varying float vA;
      void main() {
        vA = alpha;
        vec4 w = instanceMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * modelViewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uNight;
      varying float vA;
      void main() {
        gl_FragColor = vec4(vec3(1.0), vA * (uNight > 0.5 ? 0.18 : 0.42));
      }`,
  });
  const total = big + small;
  const wakes = new THREE.InstancedMesh(wakeGeometry(), wakeMat, Math.max(1, total));
  wakes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  wakes.frustumCulled = false;
  wakes.count = total;
  wakes.renderOrder = 1;
  group.add(wakes);

  const color = new THREE.Color();
  const boats: Boat[] = [];
  for (let i = 0; i < big; i++) {
    boats.push({ kind: 0, slot: i, x: 0, z: 0, yaw: 0, want: 0, speed: 0, scale: 1, look: rand(), live: false });
    // Mostly white yachts, some wooden dhows.
    bigMesh.setColorAt(i, color.setHex(rand() < 0.25 ? 0x8a5a32 : rand() < 0.15 ? 0x1f2a3a : 0xfafaf6));
  }
  for (let i = 0; i < small; i++) {
    boats.push({ kind: 1, slot: i, x: 0, z: 0, yaw: 0, want: 0, speed: 0, scale: 1, look: rand(), live: false });
    smallMesh.setColorAt(i, color.setHex(id === "dubai" ? 0x9a6a3c : rand() < 0.5 ? 0x2f6db0 : 0xc44a2a));
  }
  for (const m of [bigMesh, smallMesh]) if (m.instanceColor) m.instanceColor.needsUpdate = true;

  const wet = (x: number, z: number) => city.isWater(x, z);
  const open = (x: number, z: number, r: number) => wet(x, z) && wet(x + r, z) && wet(x - r, z) && wet(x, z + r) && wet(x, z - r);

  function spawn(b: Boat, camX: number, camZ: number, avoidNear: boolean) {
    // Closer water gets more boats, so a narrow marina or creek in view is not left empty.
    const R = b.kind === 0 ? 2600 : 1100;
    for (let i = 0; i < 60; i++) {
      const a = rand() * Math.PI * 2;
      const d = (avoidNear ? 0.45 + rand() * 0.55 : rand()) * R;
      const x = camX + Math.sin(a) * d, z = camZ + Math.cos(a) * d;
      if (!open(x, z, b.kind === 0 ? 30 : 10)) continue;
      // Small boats (abras, water taxis) keep mostly to the marina, the creek and canals.
      if (b.kind === 1 && i < 50 && rand() < 0.8 && open(x, z, 140)) continue;
      b.x = x;
      b.z = z;
      b.yaw = b.want = rand() * Math.PI * 2;
      b.scale = b.kind === 0 ? 0.8 + rand() * 0.7 : 0.9 + rand() * 0.3;
      b.speed = b.kind === 0 ? 4 + rand() * 5 : 2 + rand() * 2;
      b.live = true;
      return true;
    }
    b.live = false;
    return false;
  }

  const m4 = new THREE.Matrix4();
  function put(mesh: THREE.InstancedMesh, slot: number, x: number, y: number, z: number, yaw: number, sx: number, sy: number, sz: number) {
    const e = m4.elements;
    const c = Math.cos(yaw), s = Math.sin(yaw);
    e[0] = c * sx; e[1] = 0; e[2] = -s * sx; e[3] = 0;
    e[4] = 0; e[5] = sy; e[6] = 0; e[7] = 0;
    e[8] = s * sz; e[9] = 0; e[10] = c * sz; e[11] = 0;
    e[12] = x; e[13] = y; e[14] = z; e[15] = 1;
    mesh.setMatrixAt(slot, m4);
  }

  const TURNS = [0.45, -0.45, 0.9, -0.9, 1.5, -1.5, Math.PI];
  let lastX = NaN, lastZ = NaN;
  function update(dt: number, camX: number, camZ: number) {
    dt = Math.min(dt, 0.1);
    // A restart or city switch moves the camera far in one frame: fill the new view at once.
    const jumped = !((camX - lastX) ** 2 + (camZ - lastZ) ** 2 < 600 * 600);
    lastX = camX;
    lastZ = camZ;
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      const mesh = b.kind === 0 ? bigMesh : smallMesh;
      const far = b.kind === 0 ? 3200 : 1500;
      if (jumped) b.live = false;
      if (!b.live || (b.x - camX) ** 2 + (b.z - camZ) ** 2 > far * far) {
        // Water tiles may still be loading: try again a little later rather than every frame.
        if (!b.live && !jumped && (b.look -= dt) > 0) continue;
        if (!spawn(b, camX, camZ, b.live)) {
          b.look = 0.7 + rand() * 0.6;
          put(mesh, b.slot, 0, -1000, 0, 0, 1, 1, 1);
          put(wakes, i, 0, -1000, 0, 0, 1, 1, 1);
          continue;
        }
      }
      // Look ahead now and then; steer away from land before reaching it.
      b.look -= dt;
      if (b.look <= 0) {
        b.look = 0.5 + rand() * 0.3;
        const ahead = b.kind === 0 ? 90 : 35;
        const clear = (yaw: number) => wet(b.x + Math.sin(yaw) * ahead, b.z + Math.cos(yaw) * ahead) && wet(b.x + Math.sin(yaw) * ahead * 0.5, b.z + Math.cos(yaw) * ahead * 0.5);
        if (!clear(b.want)) {
          const turn = TURNS.find((t) => clear(b.yaw + t * (rand() < 0.5 ? 1 : -1)));
          if (turn !== undefined) b.want = b.yaw + turn;
        } else if (rand() < 0.04) b.want = b.yaw + (rand() - 0.5) * 0.8;
      }
      let dy = b.want - b.yaw;
      dy -= Math.round(dy / (Math.PI * 2)) * Math.PI * 2;
      const rate = b.kind === 0 ? 0.35 : 0.6;
      b.yaw += Math.max(-rate * dt, Math.min(rate * dt, dy));
      const nx = b.x + Math.sin(b.yaw) * b.speed * dt, nz = b.z + Math.cos(b.yaw) * b.speed * dt;
      if (wet(nx, nz)) {
        b.x = nx;
        b.z = nz;
      } else b.want = b.yaw + Math.PI; // ran aground: back off and come round
      const sc = b.scale;
      put(mesh, b.slot, b.x, 0.05, b.z, b.yaw, sc, sc, sc);
      const len = (b.kind === 0 ? 10 : 4.5) * sc;
      const wl = 18 + b.speed * (b.kind === 0 ? 9 : 6);
      // The wake starts at the stern and opens to about a third of its length.
      put(wakes, i, b.x - Math.sin(b.yaw) * len, 0.12, b.z - Math.cos(b.yaw) * len, b.yaw, wl * 0.32, 1, wl);
    }
    bigMesh.instanceMatrix.needsUpdate = true;
    smallMesh.instanceMatrix.needsUpdate = true;
    wakes.instanceMatrix.needsUpdate = true;
  }

  return {
    group,
    update,
    setNight() {},
    dispose() {
      bigMesh.geometry.dispose();
      smallMesh.geometry.dispose();
      wakes.geometry.dispose();
      bigMesh.dispose();
      smallMesh.dispose();
      wakes.dispose();
      mat.dispose();
      wakeMat.dispose();
    },
    stats: () => boats.filter((b) => b.live).length,
  };
}
