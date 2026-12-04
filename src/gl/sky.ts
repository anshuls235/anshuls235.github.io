// The sky behind everything. The opening stage gets the full Dubai dusk:
// indigo overhead through violet and rose to a warm band at the horizon, with
// a glow behind the planet. Once the stage hands off, the ground goes quiet:
// tinted ink with slow haze, so the colour belongs to each chapter's media.
// Golden hour returns for the last chapter, where the planet comes back.
import * as THREE from "three";
import { NOISE } from "./noise";
import { hex, smooth, type Frame } from "./types";

interface Palette {
  top: THREE.Color;
  mid: THREE.Color;
  low: THREE.Color;
  horizon: THREE.Color;
  glow: THREE.Color;
  /** How much of the sunset band burns along the bottom edge. */
  warm: number;
}
const palette = (top: string, mid: string, low: string, horizon: string, glow: string, warm = 1): Palette => ({
  warm,
  top: hex(top),
  mid: hex(mid),
  low: hex(low),
  horizon: hex(horizon),
  glow: hex(glow),
});

// Lower tones stay deep enough that cream text keeps AA contrast over them.
const DUSK = palette("#0f0c2b", "#211a4d", "#3a1f57", "#5c2a4f", "#ff9450");
// Ink: near black with a trace of the dusk's violet, warmest at the foot.
const INK = palette("#08070c", "#0b0a10", "#0f0d15", "#15111a", "#ff9450", 0.08);
const INK_BLUE = palette("#06070d", "#090b14", "#0d0f1b", "#141320", "#ff9a5c", 0.1);
const GOLDEN = palette("#151036", "#2f1d56", "#552555", "#7f3445", "#ffa052");

/** Which palette each chapter of the page asks for, in page order. */
const CHAPTERS: [string, Palette][] = [
  ["#home", DUSK],
  ["#about", INK],
  ["#experience", INK_BLUE],
  ["#skills", INK],
  ["#projects", INK],
  ["#impact", INK],
  ["#notes", INK],
  ["#contact", GOLDEN],
];

/** Where the warm glow sits, in CSS pixels; set by the planet each frame. */
export const GLOW = { x: 0, y: 0, radius: 300, strength: 0 };

export function createSky(scene: THREE.Scene) {
  const material = new THREE.ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uTop: { value: DUSK.top.clone() },
      uMid: { value: DUSK.mid.clone() },
      uLow: { value: DUSK.low.clone() },
      uHorizon: { value: DUSK.horizon.clone() },
      uGlowColor: { value: DUSK.glow.clone() },
      uWarm: { value: 1 },
      uGlow: { value: new THREE.Vector4(0.7, 0.55, 0.3, 0) },
      uAspect: { value: 1 },
      uTime: { value: 0 },
      uDrift: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = vec4(position.xy, 0.9999, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uLow;
      uniform vec3 uHorizon;
      uniform vec3 uGlowColor;
      uniform float uWarm;
      uniform vec4 uGlow;
      uniform float uAspect;
      uniform float uTime;
      uniform float uDrift;
      varying vec2 vUv;
      ${NOISE}
      void main() {
        float y = vUv.y;
        vec3 col = mix(uHorizon, uLow, smoothstep(0.0, 0.26, y));
        col = mix(col, uMid, smoothstep(0.2, 0.62, y));
        col = mix(col, uTop, smoothstep(0.58, 1.0, y));
        // Slow haze: long soft bands that drift sideways and lift with the scroll.
        vec2 p = vec2(vUv.x * uAspect, y + uDrift);
        float haze = snoise(vec3(p * vec2(0.9, 2.2), uTime * 0.02)) * 0.6 + snoise(vec3(p * vec2(2.3, 4.5) + 7.0, uTime * 0.035)) * 0.4;
        col *= 0.92 + 0.12 * haze;
        col += uHorizon * smoothstep(0.3, 0.0, y) * (0.08 + 0.06 * haze) * uWarm;
        // The last of the sun along the horizon: a rose band with an ember edge.
        col += vec3(0.22, 0.07, 0.05) * smoothstep(0.32, 0.0, y) * (0.85 + 0.15 * haze) * uWarm;
        col += uGlowColor * vec3(0.6, 0.38, 0.2) * exp(-y * 20.0) * 0.22 * uWarm;
        // The sun behind the planet warms the sky around it.
        vec2 d = (vUv - uGlow.xy) * vec2(uAspect, 1.0);
        float r = length(d) / max(uGlow.z, 0.01);
        float glow = exp(-r * r * 1.8) * 0.34 + exp(-r * 1.5) * 0.12;
        col += uGlowColor * glow * uGlow.w;
        gl_FragColor = vec4(col, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material);
  mesh.frustumCulled = false;
  mesh.renderOrder = -100;
  scene.add(mesh);

  // Page positions of each chapter's middle, read again whenever the page moves under us.
  let anchors: { y: number; palette: Palette }[] = [];
  let stale = true;
  let age = 0;
  function measure() {
    anchors = [];
    for (const [selector, p] of CHAPTERS) {
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const top = r.top + scrollY;
      if (selector === "#home") {
        // The opening stage holds its dusk through the rise and goes to ink
        // under the apron, so the hand-off leaves no band of colour behind.
        const vh = innerHeight;
        const travel = Math.max(0, r.height - vh);
        anchors.push({ y: top + vh * 0.5, palette: p });
        if (travel > 8) {
          anchors.push({ y: top + travel * 0.8 + vh * 0.5, palette: p });
          anchors.push({ y: top + travel + vh * 0.5, palette: INK });
        }
        continue;
      }
      anchors.push({ y: top + r.height * 0.5, palette: p });
    }
    anchors.sort((a, b) => a.y - b.y);
    stale = false;
  }

  const keys: Exclude<keyof Palette, "warm">[] = ["top", "mid", "low", "horizon", "glow"];
  const uniformFor: Record<Exclude<keyof Palette, "warm">, string> = { top: "uTop", mid: "uMid", low: "uLow", horizon: "uHorizon", glow: "uGlowColor" };

  return {
    mesh,
    rebind() {
      stale = true;
    },
    update(f: Frame) {
      if (stale || ++age > 90) {
        age = 0;
        measure();
      }
      const u = material.uniforms;
      u.uTime.value = f.time;
      u.uAspect.value = f.width / f.height;
      u.uDrift.value = (f.scroll / f.height) * 0.08;
      // Blend between the two chapters around the middle of the screen.
      const mid = f.scroll + f.height * 0.5;
      let a = anchors[0]?.palette ?? DUSK;
      let b = a;
      let t = 0;
      for (let i = 0; i < anchors.length - 1; i++) {
        if (mid >= anchors[i].y && mid < anchors[i + 1].y) {
          a = anchors[i].palette;
          b = anchors[i + 1].palette;
          t = smooth(anchors[i].y, anchors[i + 1].y, mid);
          break;
        }
        if (i === anchors.length - 2 && mid >= anchors[i + 1].y) a = b = anchors[i + 1].palette;
      }
      for (const k of keys) (u[uniformFor[k]].value as THREE.Color).copy(a[k]).lerp(b[k], t);
      u.uWarm.value = a.warm + (b.warm - a.warm) * t;
      u.uGlow.value.set(GLOW.x / f.width, 1 - GLOW.y / f.height, GLOW.radius / f.height, GLOW.strength);
    },
    destroy() {
      scene.remove(mesh);
      mesh.geometry.dispose();
      material.dispose();
    },
  };
}
