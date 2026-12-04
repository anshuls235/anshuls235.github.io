// Chapter 03: the work as a WebGL gallery. A plane sits exactly behind each
// project card and paints a live, procedural picture of the kind of system
// it was (search, retrieval, pipeline, forecasting, vision). Hover ripples
// the signal and splits its colour; scrolling bends the planes.
import * as THREE from "three";
import { NOISE } from "./noise";
import { damp, type Frame } from "./types";

const KINDS: Record<string, number> = { search: 0, retrieval: 1, pipeline: 2, chart: 3, vision: 4 };

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uKind;
uniform float uSeed;
uniform float uHover;
uniform vec2 uMouse;
uniform float uVel;
uniform vec2 uSize;
uniform float uOpacity;
uniform float uLight;
varying vec2 vUv;
${NOISE}
float box(vec2 p, vec2 b) { vec2 d = abs(p) - b; return length(max(d, 0.0)) + min(max(d.x, d.y), 0.0); }
float line(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
vec3 GOLD = vec3(1.0, 0.7, 0.32);
vec3 HOT = vec3(1.0, 0.36, 0.13);
vec3 MINT = vec3(1.0, 0.86, 0.62);
vec3 CREAM = vec3(1.0, 0.95, 0.86);

vec3 scene(vec2 uv) {
  float aspect = uSize.x / uSize.y;
  vec2 p = vec2((uv.x - 0.5) * aspect, uv.y - 0.5);
  float t = uTime + uSeed * 10.0;
  // A slow, warm signal field behind every picture.
  float n = fbm(vec3(p * 1.6, t * 0.05 + uSeed * 3.0));
  vec3 col = mix(vec3(0.045, 0.04, 0.055), vec3(0.17, 0.085, 0.075), smoothstep(-0.4, 0.6, n));
  col += GOLD * 0.18 * smoothstep(0.9, 0.0, length(p - vec2(-0.5, 0.45)));
  col += HOT * 0.08 * smoothstep(0.8, 0.0, length(p - vec2(0.6, -0.5)));
  // Faint lattice.
  vec2 g = abs(fract(p * 12.0) - 0.5);
  col += vec3(1.0, 0.9, 0.7) * 0.025 * smoothstep(0.03, 0.0, min(g.x, g.y));

  if (uKind < 0.5) {
    // Search: ranked results, a query scanning down, the top hit lights up.
    float scan = fract(t * 0.16);
    float qy = 0.42 - scan * 0.84;
    for (int i = 0; i < 7; i++) {
      float fi = float(i);
      float y = 0.3 - fi * 0.085;
      float len = 0.35 + 0.45 * hash12(vec2(fi, uSeed * 7.0)) * (1.0 - fi * 0.08);
      float d = box(p - vec2(-aspect * 0.5 + 0.12 + len * 0.5, y), vec2(len * 0.5, 0.016));
      float hit = smoothstep(0.07, 0.0, abs(qy - y));
      float on = smoothstep(0.004, 0.0, d);
      vec3 c = i == 0 ? GOLD : CREAM * 0.35;
      col += c * on * (0.5 + 0.9 * hit);
    }
    col += GOLD * smoothstep(0.004, 0.0, abs(p.y - qy)) * 0.6 * step(abs(p.x), aspect * 0.46);
    float ring = abs(length(p - vec2(aspect * 0.3, 0.22)) - 0.09);
    col += HOT * smoothstep(0.006, 0.0, ring) * 1.2;
    col += HOT * smoothstep(0.008, 0.0, line(p, vec2(aspect * 0.3 + 0.063, 0.157), vec2(aspect * 0.3 + 0.13, 0.09)));
  } else if (uKind < 1.5) {
    // Retrieval: an embedding space; a query point pulls its nearest chunks.
    vec2 q = vec2(sin(t * 0.3) * 0.25 * aspect, cos(t * 0.23) * 0.18);
    float glow = 0.0;
    for (int i = 0; i < 26; i++) {
      float fi = float(i);
      vec2 c = vec2(hash12(vec2(fi, uSeed + 1.0)) - 0.5, hash12(vec2(fi + 9.0, uSeed + 2.0)) - 0.5) * vec2(aspect * 0.85, 0.8);
      c += 0.02 * vec2(sin(t + fi), cos(t * 0.8 + fi));
      float d = length(c - q);
      float near = smoothstep(0.3, 0.12, d);
      glow += smoothstep(0.016, 0.0, length(p - c)) * (0.4 + 1.6 * near);
      col += mix(CREAM * 0.25, GOLD, near) * smoothstep(0.012, 0.0, length(p - c)) * (0.5 + near);
      col += GOLD * near * 0.55 * smoothstep(0.003, 0.0, line(p, q, c)) * (0.6 + 0.4 * sin(t * 4.0 - d * 30.0));
    }
    float qd = length(p - q);
    col += HOT * (smoothstep(0.03, 0.0, qd) * 2.0 + smoothstep(0.0, 0.2, 0.2 - qd) * 0.25);
    col += HOT * smoothstep(0.006, 0.0, abs(qd - fract(t * 0.5) * 0.3)) * (1.0 - fract(t * 0.5));
  } else if (uKind < 2.5) {
    // Pipeline: lanes of stages with packets flowing through them.
    for (int l = 0; l < 4; l++) {
      float fl = float(l);
      float y = 0.27 - fl * 0.18;
      float wave = sin(p.x * 3.0 + fl * 1.7 + t * 0.3) * 0.02;
      float lane = smoothstep(0.004, 0.0, abs(p.y - y - wave));
      col += CREAM * 0.12 * lane;
      for (int k = 0; k < 4; k++) {
        float fk = float(k);
        vec2 node = vec2((-0.36 + fk * 0.24) * aspect, y + sin(((-0.36 + fk * 0.24) * aspect) * 3.0 + fl * 1.7 + t * 0.3) * 0.02);
        float nd = box(p - node, vec2(0.035, 0.024));
        col += mix(GOLD, MINT, step(2.5, fk)) * (smoothstep(0.004, 0.0, abs(nd)) * 0.9 + smoothstep(0.0, -0.02, nd) * 0.15);
      }
      for (int k = 0; k < 5; k++) {
        float fk = float(k);
        float x = (fract(t * (0.08 + 0.03 * fl) + fk * 0.2 + hash12(vec2(fl, uSeed)) ) - 0.5) * aspect;
        vec2 pk = vec2(x, y + sin(x * 3.0 + fl * 1.7 + t * 0.3) * 0.02);
        col += HOT * smoothstep(0.014, 0.0, length(p - pk)) * 1.6;
        col += HOT * 0.25 * smoothstep(0.05, 0.0, length((p - pk) * vec2(0.35, 1.0)));
      }
    }
  } else if (uKind < 3.5) {
    // Forecast: bars rising, a confidence band and a live line.
    float base = -0.3;
    for (int i = 0; i < 14; i++) {
      float fi = float(i);
      float x = (-0.42 + fi * 0.064) * aspect;
      float h = 0.12 + 0.38 * (0.5 + 0.5 * sin(fi * 0.55 + uSeed * 4.0)) * (0.75 + 0.25 * sin(t * 0.7 + fi));
      float d = box(p - vec2(x, base + h * 0.5), vec2(0.016 * aspect, h * 0.5));
      col += mix(CREAM * 0.18, GOLD * 0.7, step(10.5, fi)) * smoothstep(0.003, 0.0, d);
    }
    float fx = p.x / aspect;
    float curve = 0.05 + 0.18 * sin(fx * 5.0 + uSeed * 3.0 + t * 0.4) * 0.5 + fx * 0.25;
    float band = smoothstep(0.08, 0.0, abs(p.y - curve));
    col += HOT * 0.12 * band * step(0.1, fx);
    col += GOLD * smoothstep(0.006, 0.0, abs(p.y - curve)) * (step(fx, 0.1) + step(0.1, fx) * step(0.5, fract(fx * 40.0))) * 1.4;
    float px = 0.1 + 0.3 * fract(t * 0.12);
    col += HOT * smoothstep(0.02, 0.0, length(p - vec2(px * aspect, 0.05 + 0.18 * sin(px * 5.0 + uSeed * 3.0 + t * 0.4) * 0.5 + px * 0.25))) * 2.0;
    col += CREAM * 0.15 * smoothstep(0.002, 0.0, abs(p.y - base));
  } else {
    // Vision: a pixel field, a scanning beam and boxes locking onto shapes.
    vec2 cell = floor(uv * vec2(48.0 * aspect, 48.0));
    float v = fbm(vec3(cell * 0.06, uSeed * 5.0 + t * 0.04));
    vec2 f = fract(uv * vec2(48.0 * aspect, 48.0)) - 0.5;
    float px = smoothstep(0.45, 0.3, max(abs(f.x), abs(f.y)));
    col += mix(vec3(0.15, 0.1, 0.06), MINT * 0.5, smoothstep(0.1, 0.5, v)) * px * 0.55;
    float beam = fract(t * 0.18);
    col += MINT * smoothstep(0.02, 0.0, abs(uv.y - beam)) * 0.7;
    for (int i = 0; i < 3; i++) {
      float fi = float(i);
      vec2 c = vec2(hash12(vec2(fi, uSeed)) - 0.5, hash12(vec2(fi + 4.0, uSeed)) - 0.5) * vec2(aspect * 0.6, 0.5);
      vec2 b = vec2(0.09 + 0.05 * hash12(vec2(fi + 2.0, uSeed)), 0.08);
      float lock = smoothstep(0.0, 0.15, fract(t * 0.2 + fi * 0.33));
      float d = abs(box(p - c, b * (1.0 + (1.0 - lock) * 0.8)));
      col += mix(HOT, GOLD, lock) * smoothstep(0.004, 0.0, d) * (0.6 + lock);
    }
  }
  // Vignette inside the frame.
  col *= 1.0 - 0.55 * smoothstep(0.35, 0.8, length(uv - 0.5));
  return col;
}

void main() {
  vec2 uv = vUv;
  float aspect = uSize.x / uSize.y;
  vec2 m = uMouse;
  vec2 d = (uv - m) * vec2(aspect, 1.0);
  float r = length(d);
  // Hover: a ripple from the pointer and a gentle lens bulge.
  float ripple = sin(r * 42.0 - uTime * 7.0) * exp(-r * 4.0) * 0.012 * uHover;
  uv += normalize(d + 1e-5) * ripple / vec2(aspect, 1.0);
  uv = mix(uv, m + (uv - m) * 0.92, uHover * exp(-r * 3.0));
  float split = 0.004 * uHover + min(0.012, abs(uVel) * 0.0006);
  vec3 col = scene(uv);
  if (split > 0.0006) {
    col.r = scene(uv + vec2(split, 0.0)).r;
    col.b = scene(uv - vec2(split, 0.0)).b;
  }
  col += GOLD * 0.12 * uHover * exp(-r * 5.0);
  // A glint of light sweeps the glass every few seconds, and on hover it
  // follows the pointer.
  float diag = (vUv.x * aspect + vUv.y) * 0.5;
  float sweepAt = mix(fract((uTime + uSeed * 7.0) * 0.11) * 3.0 - 1.0, (m.x * aspect + m.y) * 0.5, uHover);
  col += vec3(1.0, 0.86, 0.62) * exp(-pow((diag - sweepAt) * 9.0, 2.0)) * mix(0.05, 0.16, uHover) * (1.0 - uLight * 0.7);
  // Lens falloff, so each picture reads as lit from within.
  col *= 1.0 - 0.35 * pow(length((vUv - 0.5) * vec2(1.0, 1.15)), 2.0) * (1.0 - uLight);
  // Rounded corners to match the card, with a warm rim of light on the edge.
  vec2 q = abs(vUv - 0.5) * uSize;
  float rad = 18.0;
  float corner = box(q, uSize * 0.5 - rad) - rad;
  float rim = smoothstep(-6.0, -0.5, corner) * (0.25 + 0.75 * exp(-r * 2.2) * uHover);
  col += mix(GOLD, CREAM, 0.3) * rim * mix(0.18, 0.5, uHover) * (1.0 - uLight * 0.8);
  float alpha = smoothstep(1.0, -1.0, corner) * uOpacity;
  gl_FragColor = vec4(col, alpha);
}
`;

const VERT = /* glsl */ `
uniform float uVel;
uniform float uHover;
uniform vec2 uSize;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec3 p = position;
  // Bend with the scroll: the middle of the card trails its edges.
  float bend = sin(uv.x * 3.14159) * clamp(uVel, -40.0, 40.0) * 0.004;
  p.y += bend;
  p.z += uHover * 0.02;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`;

interface Card {
  el: HTMLElement;
  mesh: THREE.Mesh;
  mat: THREE.ShaderMaterial;
  hover: number;
  mouse: THREE.Vector2;
  inside: boolean;
}

export function createGallery() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, -10, 10);
  const geometry = new THREE.PlaneGeometry(1, 1, 24, 6);
  let cards: Card[] = [];
  let rail: HTMLElement | null = null;
  let railVel = 0;
  let lastRail = 0;

  function bind() {
    cards.forEach((c) => {
      scene.remove(c.mesh);
      c.mat.dispose();
    });
    rail = document.querySelector<HTMLElement>("[data-work-rail]");
    cards = [...document.querySelectorAll<HTMLElement>("[data-work-media]")].map((el, i) => {
      const card = el.closest<HTMLElement>(".work-card");
      const kind = KINDS[card?.dataset.kind ?? "search"] ?? 0;
      const mat = new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        uniforms: {
          uTime: { value: 0 },
          uKind: { value: kind },
          uSeed: { value: (i * 0.618) % 1 },
          uHover: { value: 0 },
          uMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uVel: { value: 0 },
          uSize: { value: new THREE.Vector2(1, 1) },
          uOpacity: { value: 1 },
          uLight: { value: 0 },
        },
        vertexShader: VERT,
        fragmentShader: FRAG,
      });
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.frustumCulled = false;
      scene.add(mesh);
      const c: Card = { el, mesh, mat, hover: 0, mouse: new THREE.Vector2(0.5, 0.5), inside: false };
      el.addEventListener("pointerenter", () => (c.inside = true));
      el.addEventListener("pointerleave", () => (c.inside = false));
      return c;
    });
  }
  bind();

  return {
    scene,
    camera,
    rebind: bind,
    /** True when any card is on screen (so the pass is worth running). */
    update(f: Frame) {
      const { width: W, height: H } = f;
      camera.left = -W / 2;
      camera.right = W / 2;
      camera.top = H / 2;
      camera.bottom = -H / 2;
      camera.updateProjectionMatrix();
      const transform = rail ? getComputedStyle(rail).transform : "none";
      const railX = transform && transform !== "none" ? new DOMMatrixReadOnly(transform).m41 : 0;
      const dv = railX - lastRail;
      lastRail = railX;
      railVel = f.still ? 0 : damp(railVel, dv + f.velocity * 0.3, 8, f.dt || 1 / 60);
      let any = false;
      for (const c of cards) {
        const r = c.el.getBoundingClientRect();
        const visible = r.right > -50 && r.left < W + 50 && r.bottom > -50 && r.top < H + 50 && r.width > 0;
        c.mesh.visible = visible;
        if (!visible) continue;
        any = true;
        c.mesh.position.set(r.left + r.width / 2 - W / 2, H / 2 - (r.top + r.height / 2), 0);
        c.mesh.scale.set(r.width, r.height, 1);
        const u = c.mat.uniforms;
        u.uSize.value.set(r.width, r.height);
        u.uTime.value = f.time;
        const mx = (f.pointer.x - r.left) / r.width;
        const my = 1 - (f.pointer.y - r.top) / r.height;
        if (c.inside) c.mouse.set(mx, my);
        c.hover = f.still ? (c.inside ? 1 : 0) : damp(c.hover, c.inside ? 1 : 0, 6, f.dt || 1 / 60);
        u.uHover.value = c.hover;
        u.uMouse.value.lerp(c.mouse, f.still ? 1 : 0.15);
        u.uVel.value = railVel;
        // Cards fade in as they enter from the right edge of the screen.
        const edge = Math.min(1, Math.max(0, (W - r.left) / (W * 0.25)));
        u.uOpacity.value = edge;
      }
      return any;
    },
    destroy() {
      cards.forEach((c) => c.mat.dispose());
      geometry.dispose();
    },
  };
}
