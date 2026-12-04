// Chapter 01: the career as a flight path. A dotted map of the region,
// tilted in 3D, with light pillars at Bengaluru, Delhi NCR and Dubai. As you
// scroll through the boarding passes, each leg draws itself and the paper
// plane flies it; the last pass loops back to where it started.
import * as THREE from "three";
import { CITIES, type CityId } from "../lib/story";
import { paperPlaneGeometry, paperPlaneMaterial, Contrail } from "./plane";
import { clamp, damp, smooth, type Frame, type Layer, type Placement, hex } from "./types";

const W = 4; // map width in units
const LON0 = 65;
const LAT0 = 21;
const K = W / 58;
const project = (lon: number, lat: number) => new THREE.Vector2((lon - LON0) * K, (lat - LAT0) * K);
const IDS: CityId[] = ["bengaluru", "delhi", "dubai"];

function arcCurve(a: THREE.Vector2, b: THREE.Vector2, lift: number) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  const d = a.distanceTo(b);
  return new THREE.QuadraticBezierCurve3(new THREE.Vector3(a.x, a.y, 0.02), new THREE.Vector3(mid.x, mid.y, d * lift), new THREE.Vector3(b.x, b.y, 0.02));
}

function arcMaterial(color: THREE.Color, dashed: boolean) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uDraw: { value: 0 }, uOpacity: { value: 1 }, uColor: { value: color }, uTime: { value: 0 }, uDashed: { value: dashed ? 1 : 0 } },
    vertexShader: /* glsl */ `
      varying float vT;
      void main() {
        vT = uv.x;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDraw;
      uniform float uOpacity;
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uDashed;
      varying float vT;
      void main() {
        if (vT > uDraw) discard;
        float headGlow = smoothstep(0.12, 0.0, uDraw - vT) * step(uDraw, 0.999);
        float flow = 0.65 + 0.35 * sin(vT * 60.0 - uTime * 6.0);
        float dash = mix(1.0, step(0.45, fract(vT * 34.0 - uTime * 0.6)), uDashed);
        vec3 col = uColor * (0.9 * flow + 2.6 * headGlow);
        gl_FragColor = vec4(col, uOpacity * dash);
      }`,
  });
}

export function createJourney(scene: THREE.Scene, camera: THREE.PerspectiveCamera, base: string): Layer {
  const root = new THREE.Group();
  const tilt = new THREE.Group();
  const map = new THREE.Group();
  root.add(tilt);
  tilt.add(map);
  root.visible = false;
  scene.add(root);

  const cities = IDS.map((id) => project(CITIES[id].lon, CITIES[id].lat));
  const pointUniforms = {
    uTime: { value: 0 },
    uOpacity: { value: 0 },
    uPx: { value: 2 },
    uDpr: { value: 1 },
    uCities: { value: cities },
    uLit: { value: [0, 0, 0] },
    uRipple: { value: [0, 0, 0] },
    uLight: { value: 0 },
    // Map-space bounds of the land data, so the dots fade out before its edges.
    uBounds: { value: new THREE.Vector4((36 - LON0) * K, (0 - LAT0) * K, (94 - LON0) * K, (41.7 - LAT0) * K) },
  };
  const pointMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: pointUniforms,
    vertexShader: /* glsl */ `
      attribute float aRand;
      uniform float uTime;
      uniform float uPx;
      uniform float uDpr;
      uniform vec2 uCities[3];
      uniform float uLit[3];
      uniform float uRipple[3];
      uniform vec4 uBounds;
      varying float vEdge;
      varying float vGlow;
      varying float vWave;
      varying float vRand;
      varying float vSweep;
      varying float vSun;
      void main() {
        vec3 p = position;
        float glow = 0.0;
        float wave = 0.0;
        for (int i = 0; i < 3; i++) {
          float d = distance(p.xy, uCities[i]);
          glow += uLit[i] * exp(-d * d * 26.0);
          float r = uRipple[i] * 2.2;
          wave += step(0.001, uRipple[i]) * (1.0 - uRipple[i]) * smoothstep(0.08, 0.0, abs(d - r));
        }
        // A scan of light rolls across the land, raising the dots it passes.
        float band = p.x * 0.8 - p.y * 0.45 - (mod(uTime * 0.32, 4.6) - 2.3);
        float sweep = exp(-band * band * 18.0);
        p.z += glow * 0.05 + wave * 0.08 + sweep * 0.035;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        // Size moves only with a city's glow or a ripple, never with the passing
        // scan, and never below 1.6 px: sub-pixel dots crawl and sparkle.
        gl_PointSize = max(1.6, uPx * uDpr * (0.85 + glow * 0.9 + wave * 1.2) * (10.0 / -mv.z));
        vSweep = sweep;
        // Warm light falls from the north-west, so the map has relief and depth.
        vSun = smoothstep(-2.2, 1.2, -p.x * 0.4 + p.y * 0.9);
        vec2 e = min(position.xy - uBounds.xy, uBounds.zw - position.xy);
        vEdge = smoothstep(0.0, 0.9, e.x) * smoothstep(0.0, 0.7, e.y);
        vGlow = glow;
        vWave = wave;
        vRand = aRand;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uLight;
      uniform float uTime;
      varying float vEdge;
      varying float vGlow;
      varying float vWave;
      varying float vRand;
      varying float vSweep;
      varying float vSun;
      void main() {
        if (vEdge < 0.01) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float a = smoothstep(1.0, 0.55, d);
        vec3 dim = mix(mix(vec3(0.86, 0.7, 0.54), vec3(1.0, 0.86, 0.62), vSun), vec3(0.3, 0.25, 0.2), uLight);
        vec3 gold = mix(vec3(1.0, 0.7, 0.32), vec3(0.65, 0.38, 0.08), uLight);
        vec3 hot = mix(vec3(1.0, 0.36, 0.12), vec3(0.8, 0.22, 0.05), uLight);
        float tw = 1.0;
        vec3 col = mix(dim * tw, gold * (0.85 + 0.35 * vGlow), clamp(vGlow, 0.0, 1.0));
        col = mix(col, hot * 1.6, clamp(vWave, 0.0, 1.0));
        col += gold * vSweep * 0.55 * (1.0 - uLight * 0.6);
        float alpha = a * uOpacity * vEdge * mix(0.95, 0.85, uLight) * (0.6 + 0.4 * clamp(vGlow + vWave + vSweep, 0.0, 1.0)) / 0.6;
        gl_FragColor = vec4(col, alpha);
      }`,
  });
  let points: THREE.Points | null = null;
  void fetch(`${base}assets/gl/land.bin`)
    .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error("land"))))
    .then((buffer) => {
      const raw = new Int16Array(buffer);
      const n = raw.length / 2;
      const pos = new Float32Array(n * 3);
      const rand = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (raw[i * 2] / 100 - LON0) * K;
        pos[i * 3 + 1] = (raw[i * 2 + 1] / 100 - LAT0) * K;
        rand[i] = Math.random();
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geometry.setAttribute("aRand", new THREE.BufferAttribute(rand, 1));
      points = new THREE.Points(geometry, pointMaterial);
      points.frustumCulled = false;
      map.add(points);
    })
    .catch(() => {});

  // Light pillars and pulse rings at each city.
  const pillarMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: { uOpacity: { value: 1 }, uColor: { value: hex("#f2b45a") } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float a = pow(1.0 - vUv.y, 2.2) * smoothstep(0.0, 0.5, 1.0 - abs(vUv.x - 0.5) * 2.0);
        gl_FragColor = vec4(uColor * 1.15, a * uOpacity * 0.8);
      }`,
  });
  const ringMaterial = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 }, uColor: { value: hex("#f2b45a") } },
    vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity; uniform float uTime; uniform vec3 uColor; varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float r = fract(uTime * 0.45);
        float ring = smoothstep(0.06, 0.0, abs(d - r)) * (1.0 - r);
        float core = smoothstep(0.16, 0.0, d);
        gl_FragColor = vec4(uColor * (ring + core * 1.3), (ring + core) * uOpacity);
      }`,
  });
  const beacons = cities.map((c) => {
    const g = new THREE.Group();
    g.position.set(c.x, c.y, 0);
    const pMat = pillarMaterial.clone();
    const pillar = new THREE.Mesh(new THREE.PlaneGeometry(0.05, 0.7), pMat);
    pillar.position.z = 0.35;
    pillar.rotation.x = Math.PI / 2;
    const pillar2 = pillar.clone();
    pillar2.rotation.y = Math.PI / 2;
    const rMat = ringMaterial.clone();
    const ring = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.5), rMat);
    ring.position.z = 0.01;
    g.add(pillar, pillar2, ring);
    map.add(g);
    return { g, pMat, rMat, lit: 0 };
  });

  // Legs between stops, built from the boarding passes on the page.
  type Leg = { mesh: THREE.Mesh; mat: THREE.ShaderMaterial; curve: THREE.QuadraticBezierCurve3; stop: number };
  let legs: Leg[] = [];
  let stopCities: number[] = [];
  let stopEls: HTMLElement[] = [];
  let body: HTMLElement | null = null;
  let stage: HTMLElement | null = null;
  function build() {
    legs.forEach((l) => {
      map.remove(l.mesh);
      l.mesh.geometry.dispose();
      l.mat.dispose();
    });
    legs = [];
    body = document.querySelector<HTMLElement>("[data-journey]");
    stage = body?.querySelector<HTMLElement>(".journey-stage") ?? null;
    stopEls = [...(body?.querySelectorAll<HTMLElement>("[data-stop]") ?? [])];
    stopCities = stopEls.map((el) => IDS.indexOf(el.dataset.city as CityId));
    for (let i = 1; i < stopEls.length; i++) {
      const from = stopCities[i - 1];
      const to = stopCities[i];
      const circle = stopEls[i].classList.contains("is-circle");
      if (from < 0 || to < 0) continue;
      if (from === to && !circle) continue;
      // Full circle: a dashed mint loop back to where the career began.
      const origin = circle ? stopCities[0] : from;
      const target = circle ? to : to;
      const a = cities[circle ? to : origin];
      const b = cities[circle ? stopCities[0] : target];
      const curve = arcCurve(a, b, circle ? 0.55 : 0.35);
      const mat = arcMaterial(hex(circle ? "#7cf0b8" : "#ffb45c"), circle);
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, 96, circle ? 0.007 : 0.011, 6, false), mat);
      map.add(mesh);
      legs.push({ mesh, mat, curve, stop: i });
    }
  }
  build();

  const planeMat = paperPlaneMaterial();
  const plane = new THREE.Mesh(paperPlaneGeometry(), planeMat);
  plane.scale.setScalar(0.09);
  map.add(plane);
  const trail = new Contrail(60, 0.025);
  map.add(trail.mesh);
  const anchor = new THREE.Vector3();
  const focus = new THREE.Vector2(cities[0].x, cities[0].y);
  const tmp = new THREE.Vector3();
  const tangent = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const inv = new THREE.Matrix4();
  let weight = 0;
  let ry = 0;

  return {
    rebind: build,
    setTheme(light) {
      pointUniforms.uLight.value = light ? 1 : 0;
      const blend = light ? THREE.NormalBlending : THREE.AdditiveBlending;
      for (const m of [...beacons.flatMap((b) => [b.pMat, b.rMat]), ...legs.map((l) => l.mat)]) {
        m.blending = blend;
        m.needsUpdate = true;
      }
      planeMat.uniforms.uLight.value = light ? 1 : 0;
    },
    update(f: Frame, place: Placement) {
      if (!body || !stage) return;
      const H = f.height;
      const rect = body.getBoundingClientRect();
      const target = smooth(H * 0.95, H * 0.45, rect.top) * smooth(H * 0.05, H * 0.6, rect.bottom);
      weight = f.still ? target : damp(weight, target, 6, f.dt || 1 / 60);
      root.visible = weight > 0.003;
      if (!root.visible) return;

      // Where the reader is among the passes: 0 at the first, n-1 at the last.
      let t = 0;
      const mid = H * 0.55;
      for (let i = 0; i < stopEls.length; i++) {
        const r = stopEls[i].getBoundingClientRect();
        const c = r.top + r.height / 2;
        if (c < mid) {
          const next = stopEls[i + 1]?.getBoundingClientRect();
          const nc = next ? next.top + next.height / 2 : c + 1;
          t = i + (next ? clamp((mid - c) / Math.max(1, nc - c)) : 0);
        }
      }

      const s = stage.getBoundingClientRect();
      const mobile = f.width < 960;
      const cx = s.left + s.width * (mobile ? 0.5 : 0.52);
      const cy = s.top + s.height * (mobile ? 0.58 : 0.46);
      const z = 0;
      place.at(cx, cy, z, anchor);
      root.position.copy(anchor);
      const px = Math.min(s.width * (mobile ? 1.25 : 1.3), s.height * 1.6);
      root.scale.setScalar((px / W) * place.unit(z));
      ry = damp(ry, f.mouse.x * 0.18, 3, f.dt || 1 / 60);
      tilt.rotation.set(-0.72 + f.mouse.y * 0.08 + (1 - weight) * 0.3, ry, 0);

      pointUniforms.uOpacity.value = weight;
      pointUniforms.uTime.value = f.time;
      pointUniforms.uDpr.value = f.dpr;
      pointUniforms.uPx.value = (px / W) * 0.025 * 0.72;

      // Light up each city as its pass arrives.
      const lit = [0, 0, 0];
      const ripple = [0, 0, 0];
      stopCities.forEach((c, i) => {
        if (c < 0) return;
        const on = smooth(i - 0.35, i + 0.05, t);
        lit[c] = Math.max(lit[c], on);
        if (on > 0 && on < 1) ripple[c] = Math.max(ripple[c], on);
      });
      beacons.forEach((b, i) => {
        b.lit = f.still ? lit[i] : damp(b.lit, lit[i], 5, f.dt || 1 / 60);
        b.pMat.uniforms.uOpacity.value = weight * (0.15 + 0.85 * b.lit);
        b.rMat.uniforms.uOpacity.value = weight * (0.2 + 0.8 * b.lit);
        b.rMat.uniforms.uTime.value = f.time + i * 0.33;
        b.g.scale.setScalar(0.7 + 0.5 * b.lit);
      });
      pointUniforms.uLit.value = beacons.map((b) => b.lit);
      pointUniforms.uRipple.value = ripple;

      // Draw each leg and find the plane's place on the newest one.
      let head: THREE.Vector3 | null = null;
      let currentCity = stopCities[0] ?? 0;
      for (const leg of legs) {
        const draw = smooth(leg.stop - 0.85, leg.stop - 0.1, t);
        leg.mat.uniforms.uDraw.value = draw;
        leg.mat.uniforms.uOpacity.value = weight;
        leg.mat.uniforms.uTime.value = f.time;
        if (draw > 0) {
          const u = Math.min(draw, 0.999);
          leg.curve.getPointAt(u, tmp);
          leg.curve.getTangentAt(u, tangent);
          head = tmp.clone();
          tmp.add(tangent);
          plane.position.copy(head);
          plane.lookAt(map.localToWorld(tmp.clone()));
          if (draw >= 0.999) currentCity = stopCities[leg.stop];
        }
      }
      if (!head) {
        const c = cities[currentCity];
        head = new THREE.Vector3(c.x, c.y, 0.12 + Math.sin(f.time * 2) * 0.01);
        plane.position.copy(head);
        plane.rotation.set(0, 0, f.time * 0.5);
        plane.updateMatrixWorld();
        plane.lookAt(map.localToWorld(tmp.set(c.x + Math.cos(f.time) * 0.3, c.y + Math.sin(f.time) * 0.3, 0.12)));
      }
      planeMat.uniforms.uOpacity.value = weight;

      // Keep the action near the middle of the stage.
      const fx = clamp(head.x, -1.2, 1.2) * 0.45;
      const fy = clamp(head.y, -1, 1) * 0.45;
      focus.x = f.still ? fx : damp(focus.x, fx, 2.5, f.dt || 1 / 60);
      focus.y = f.still ? fy : damp(focus.y, fy, 2.5, f.dt || 1 / 60);
      map.position.set(-focus.x, -focus.y, 0);

      map.updateMatrixWorld();
      inv.copy(map.matrixWorld).invert();
      toCam.copy(camera.position).applyMatrix4(inv).sub(head).normalize();
      trail.push(head, toCam);
      trail.opacity = weight;
    },
    destroy() {
      scene.remove(root);
      points?.geometry.dispose();
      pointMaterial.dispose();
      legs.forEach((l) => {
        l.mesh.geometry.dispose();
        l.mat.dispose();
      });
      beacons.forEach((b) => b.g.children.forEach((c) => (c as THREE.Mesh).geometry.dispose()));
      planeMat.dispose();
      trail.dispose();
    },
  };
}
