// What moves in the air besides you. Black kites, brahminy kites and gulls wheel
// in the same rising air the glider uses, as real ones do, so a circling flock
// marks a real thermal; a few fall in beside the plane on a good run. In the
// evening the Dubai Fountain plays on its lake below the Burj Khalifa.
import * as THREE from "three";
import { thermalCore } from "./glider";
import type { City, CityId } from "./citydata";
import { withAtmosphere, type Atmosphere } from "./look";

const KIND: Record<CityId, { name: string; body: number; tip: number; belly: number; span: number }> = {
  delhi: { name: "black kites", body: 0x5a4030, tip: 0x2c211b, belly: 0x86664a, span: 1.55 },
  bengaluru: { name: "brahminy kites", body: 0x9a4c22, tip: 0x33241d, belly: 0xefe6d6, span: 1.4 },
  dubai: { name: "gulls", body: 0xeef0ee, tip: 0x3a4046, belly: 0xffffff, span: 1.45 },
};
const PER = 13, FLOCKS = 3, ESCORT = 4;

/** One soaring bird, wings along x, flying toward −z. Drawn larger than life so it reads from the plane. */
function birdGeometry(k: (typeof KIND)[CityId]) {
  const pos: number[] = [], col: number[] = [];
  const body = new THREE.Color(k.body), tip = new THREE.Color(k.tip), belly = new THREE.Color(k.belly);
  const tri = (a: number[], b: number[], c: number[], x: THREE.Color, y: THREE.Color, z: THREE.Color) => { pos.push(...a, ...b, ...c); for (const q of [x, y, z]) col.push(q.r, q.g, q.b); };
  for (const s of [-1, 1]) {
    const root0 = [0, 0.05, -0.34], root1 = [0, 0.05, 0.3], mid0 = [s * 0.72, 0.17, -0.42], mid1 = [s * 0.7, 0.15, 0.12], end = [s * 1.5, 0.08, 0.06];
    tri(root0, mid0, mid1, body, body, body);
    tri(root0, mid1, root1, body, body, belly);
    tri(mid0, end, mid1, body, tip, body);
    tri([0, 0.05, 0.26], [s * 0.26, 0.05, 0.86], [0, 0.05, 0.74], belly, tip, body);
  }
  for (const s of [-1, 1]) {
    tri([0, 0.02, -0.74], [s * 0.13, 0.03, -0.1], [0, -0.12, 0], belly, belly, belly);
    tri([0, -0.12, 0], [s * 0.13, 0.03, -0.1], [0, 0.03, 0.6], belly, belly, body);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  g.scale(k.span, k.span, k.span);
  return g;
}

export interface Life {
  group: THREE.Group;
  /** Call once a frame. `escort` 0…1: how much the plane has earned company. */
  update(time: number, dt: number, plane: THREE.Object3D, escort: number): void;
  /** The flock the plane is circling with, or -1. */
  flockAt(p: { x: number; y: number; z: number }): number;
  birds: string;
  setNight(night: boolean, evening: boolean): void;
  /** In the spray of the fountain? */
  inFountain(p: { x: number; y: number; z: number }): boolean;
  dispose(): void;
}

export function createLife(city: City, atmo: Atmosphere, quality: number): Life {
  const group = new THREE.Group(), id = city.data.id, kind = KIND[id];
  const geo = birdGeometry(kind), count = PER * FLOCKS + ESCORT;
  const phase = new Float32Array(count).map((_, i) => (i * 0.618) % 1), flap = new THREE.InstancedBufferAttribute(new Float32Array(count), 1);
  geo.setAttribute("aPhase", new THREE.InstancedBufferAttribute(phase, 1));
  geo.setAttribute("aFlap", flap);
  const uBeat = { value: 0 };
  const mat = withAtmosphere(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), atmo, "birds", (shader) => {
    shader.uniforms.uBeat = uBeat;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aPhase;\nattribute float aFlap;\nuniform float uBeat;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n{ float w = abs(position.x); transformed.y += w * (0.1 + aFlap * 0.62 * sin(uBeat * 11.0 + aPhase * 40.0 - w * 0.7)); transformed.x *= 1.0 - aFlap * 0.08; }");
  });
  const birds = new THREE.InstancedMesh(geo, mat, count);
  birds.name = "birds";
  birds.frustumCulled = false;
  birds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  group.add(birds);

  type Flock = { t: City["thermals"][number]; y: number };
  let flocks: Flock[] = [], pickAt = -9;
  const m = new THREE.Matrix4(), pos = new THREE.Vector3(), quat = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(1e-4, 1e-4, 1e-4), euler = new THREE.Euler(0, 0, 0, "YXZ");
  const mates = Array.from({ length: ESCORT }, () => ({ at: new THREE.Vector3(), seen: false }));
  const want = new THREE.Vector3(), flat = new THREE.Quaternion();
  let company = 0;

  /* The Dubai Fountain: a long line of jets on the lake south of the Burj Khalifa. */
  const burj = id === "dubai" ? city.landmarks.find((l) => l.name === "Burj Khalifa") : undefined;
  let fountain: { points: THREE.Points; geo: THREE.BufferGeometry; mat: THREE.ShaderMaterial } | null = null;
  const jets: { x: number; z: number }[] = [];
  let playing = false;
  function buildFountain() {
    if (!burj || fountain) return;
    jets.length = 0;
    // Jets go only where the map has water, along the lake's long side.
    const N = 46;
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1) - 0.5;
      const x = FOUNTAIN.x + Math.cos(FOUNTAIN.turn) * u * FOUNTAIN.length - Math.sin(FOUNTAIN.turn) * (u * u - 0.08) * FOUNTAIN.bow, z = FOUNTAIN.z + Math.sin(FOUNTAIN.turn) * u * FOUNTAIN.length + Math.cos(FOUNTAIN.turn) * (u * u - 0.08) * FOUNTAIN.bow;
      if (city.isWater(x, z)) jets.push({ x, z });
    }
    if (jets.length < 24) return; // the lake's map tile is not in yet
    const each = quality >= 2 ? 90 : quality === 1 ? 55 : 24, n = jets.length * each;
    const base = new Float32Array(n * 3), seed = new Float32Array(n * 3);
    jets.forEach((j, i) => { const y = city.groundAt(j.x, j.z) + 0.5; for (let k = 0; k < each; k++) { const o = (i * each + k) * 3; base[o] = j.x; base[o + 1] = y; base[o + 2] = j.z; seed[o] = Math.random(); seed[o + 1] = Math.random(); seed[o + 2] = i / jets.length; } });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(base, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 3));
    const sm = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uShow: { value: 0 }, uNight: atmo.uNight },
      transparent: true, depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 seed; uniform float uTime; uniform float uShow; varying float vA; varying float vUp;
        void main() {
          // The line dances: waves run along it, then every jet fires together.
          float i = seed.z, t = uTime;
          float wave = 0.5 + 0.5 * sin(i * 14.0 - t * 1.5), pulse = pow(0.5 + 0.5 * sin(t * 0.42), 3.0), fan = 0.5 + 0.5 * sin(i * 3.14159 * 6.0 + t * 0.9);
          float top = mix(18.0 + 52.0 * wave * fan, 120.0, pulse) * uShow;
          float life = sqrt(2.0 * top / 9.81) * 2.0 + 0.01, f = fract(uTime / life + seed.x), s = f * life;
          float v = 9.81 * life * 0.5, h = v * s - 4.905 * s * s;
          float sway = sin(t * 0.8 + i * 9.0) * (1.0 - pulse) * 0.16;
          float spread = (seed.y - 0.5) * (0.6 + s * 1.5);
          vec3 p = position + vec3(spread + sway * h, h, sin(seed.x * 90.0) * (0.4 + s * 0.8) + sway * h * 0.6);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = uShow * smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.7, 1.0, f)); vUp = clamp(h / 60.0, 0.0, 1.0);
          gl_PointSize = clamp((900.0 + 1500.0 * f) / -mv.z, 1.2, 46.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight; varying float vA; varying float vUp;
        void main() {
          float a = smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)) * vA * 0.34;
          vec3 lit = mix(vec3(1.0, 0.74, 0.42), vec3(1.0, 0.95, 0.88), vUp);
          gl_FragColor = vec4(mix(vec3(0.95, 0.97, 1.0), lit * 1.5, uNight), a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    const points = new THREE.Points(g, sm);
    points.frustumCulled = false;
    group.add(points);
    fountain = { points, geo: g, mat: sm };
  }

  const heading = (dx: number, dz: number) => Math.atan2(-dx, -dz);
  return {
    group,
    birds: kind.name,
    setNight(night, evening) { playing = night || evening; },
    update(time, dt, plane, escort) {
      uBeat.value = time;
      if (time - pickAt > 4 || time < pickAt) {
        // The three nearest thermals get the birds. Distance keeps the change out of sight.
        pickAt = time;
        const near = [...city.thermals].sort((a, b) => (a.x - plane.position.x) ** 2 + (a.z - plane.position.z) ** 2 - (b.x - plane.position.x) ** 2 - (b.z - plane.position.z) ** 2).slice(0, FLOCKS);
        const kept = flocks.filter((f) => near.includes(f.t));
        for (const t of near) if (!kept.some((f) => f.t === t)) kept.push({ t, y: (t.base ?? 0) + Math.min(t.top * 0.62, 210) });
        flocks = kept.slice(0, FLOCKS);
      }
      let i = 0;
      for (const f of flocks) for (let b = 0; b < PER; b++, i++) {
        const s = phase[i], y = f.y + (s - 0.5) * 90 + Math.sin(time * 0.13 + s * 50) * 14, core = thermalCore(f.t, y, city.breeze);
        const r = 24 + ((b * 7) % PER) * 4.2, w = (9.5 / r) * (0.85 + s * 0.3), a = time * w + s * 6.283 * 5;
        pos.set(core.x + Math.cos(a) * r, y, core.z + Math.sin(a) * r);
        euler.set(0.05, heading(-Math.sin(a), Math.cos(a)), -0.42);
        flap.array[i] = Math.max(0, Math.sin(time * 0.5 + s * 30) - 0.86) * 6;
        birds.setMatrixAt(i, m.compose(pos, quat.setFromEuler(euler), one));
      }
      for (; i < PER * FLOCKS; i++) birds.setMatrixAt(i, m.compose(pos, quat, none));
      // Company on a clean run: they slide in off each wing, and peel away when it ends.
      company += (escort - company) * Math.min(1, dt * 0.8);
      euler.setFromQuaternion(plane.quaternion, "YXZ");
      const yaw = euler.y, roll = euler.z;
      flat.setFromEuler(euler.set(0, yaw, 0));
      mates.forEach((mate, k) => {
        const side = k % 2 ? 1 : -1, row = 1 + (k >> 1), away = (1 - company) * 90;
        want.set(side * (3.6 + row * 3.1 + away), 0.4 + row * 0.7 + Math.sin(time * 0.9 + k * 2) * 0.5 + away * 0.35, 0.6 + row * 2.7 + Math.sin(time * 0.6 + k) * 0.7 + away * 0.3).applyQuaternion(flat);
        // Kept relative to the plane, so they never fall behind however few frames are drawn.
        if (!mate.seen) mate.at.copy(want);
        mate.seen = company > 0.02;
        mate.at.lerp(want, 1 - Math.exp(-dt * 5));
        flap.array[i] = 0.4 + 0.4 * Math.max(0, Math.sin(time * 0.7 + k * 1.7));
        birds.setMatrixAt(i, m.compose(pos.copy(mate.at).add(plane.position), quat.setFromEuler(euler.set(0, yaw, roll * 0.8)), company > 0.02 ? one : none));
        i++;
      });
      birds.instanceMatrix.needsUpdate = true;
      flap.needsUpdate = true;
      if (burj && playing && !fountain && Math.hypot(plane.position.x - burj.x, plane.position.z - burj.z) < 2600) buildFountain();
      if (fountain) {
        const u = fountain.mat.uniforms;
        u.uTime.value = time;
        u.uShow.value += ((playing ? 1 : 0) - (u.uShow.value as number)) * Math.min(1, dt * 0.6);
        fountain.points.visible = (u.uShow.value as number) > 0.01;
      }
    },
    flockAt(p) {
      for (let k = 0; k < flocks.length; k++) {
        const f = flocks[k], c = thermalCore(f.t, p.y, city.breeze);
        if (Math.abs(p.y - f.y) < 75 && Math.hypot(p.x - c.x, p.z - c.z) < 85) return k;
      }
      return -1;
    },
    inFountain(p) {
      if (!fountain?.points.visible) return false;
      return p.y < city.groundAt(p.x, p.z) + 75 && jets.some((j) => Math.hypot(j.x - p.x, j.z - p.z) < 14);
    },
    dispose() {
      geo.dispose(); mat.dispose(); birds.dispose();
      fountain?.geo.dispose(); fountain?.mat.dispose();
    },
  };
}
/** Laid along the lake south of the tower; build() keeps only the jets that fall on the map's water. */
const FOUNTAIN = { x: 6690, z: -6705, length: 300, turn: 0.1, bow: 60 };
