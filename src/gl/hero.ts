// Prologue: a banded gas giant at dusk, a ring of orbiting particles and
// a paper plane circling it. It recedes as the about card slides over, and
// comes back for the last chapter.
import * as THREE from "three";
import { NOISE } from "./noise";
import { paperPlaneGeometry, paperPlaneMaterial, Contrail } from "./plane";
import { clamp, damp, smooth, type Frame, type Layer, type Placement, hex } from "./types";
import { GLOW } from "./sky";
import { heroBeats, pinProgress } from "../motion/beats";

const GOLD = hex("#f2b45a");
const HOT = hex("#ff5a24");
const CREAM = hex("#fff1dc");
const INK_GOLD = hex("#9a5a12");
const INK_HOT = hex("#c2380e");
const INK = hex("#2a2320");

// Shared by every ring material: where the planet is, how big, and where the
// sun is, so the planet can cast its shadow across the ring.
const SHADOW = {
  centre: { value: new THREE.Vector3() },
  radius: { value: 1 },
  sun: { value: new THREE.Vector3(1, 0, 0) },
};

/** The sun breaking over the limb: a hot core with an anamorphic streak. */
function flareMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uTime;
      varying vec2 vUv;
      void main() {
        vec2 p = (vUv - 0.5) * vec2(2.0, 2.0);
        float r = length(p);
        float core = exp(-r * r * 900.0) * 1.4 + exp(-r * r * 60.0) * 0.16 + exp(-r * 7.0) * 0.05;
        float streak = exp(-abs(p.y) * 320.0) * exp(-abs(p.x) * 3.2) * 0.7;
        float flicker = 0.92 + 0.08 * sin(uTime * 1.7) * sin(uTime * 2.9);
        vec3 col = vec3(1.0, 0.86, 0.62) * core + vec3(1.0, 0.62, 0.3) * streak;
        gl_FragColor = vec4(col * flicker * uOpacity, 1.0);
      }`,
  });
}

function planetMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uLightDir: { value: new THREE.Vector3(-0.6, 0.45, 0.65).normalize() },
      uLight: { value: 0 },
      uPole: { value: new THREE.Vector3(0, 1, 0) },
      uSunObj: { value: new THREE.Vector3(-0.6, 0.45, 0.65).normalize() },
    },
    vertexShader: /* glsl */ `
      varying vec3 vObj;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vObj = position;
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uOpacity;
      uniform vec3 uLightDir;
      uniform float uLight;
      uniform vec3 uPole;
      uniform vec3 uSunObj;
      varying vec3 vObj;
      varying vec3 vN;
      varying vec3 vView;
      ${NOISE}
      void main() {
        // A ringed gas giant: soft bands of gold, amber, rose and cream that
        // flow at different speeds by latitude, lit low from one side.
        vec3 p = normalize(vObj);
        vec3 pole = normalize(uPole);
        float lat = dot(p, pole);
        vec3 e1 = normalize(cross(pole, abs(pole.x) < 0.9 ? vec3(1.0, 0.0, 0.0) : vec3(0.0, 0.0, 1.0)));
        vec3 e2 = cross(pole, e1);
        float lon = atan(dot(p, e2), dot(p, e1));
        float rho = sqrt(max(1.0 - lat * lat, 0.0));
        // Neighbouring bands drift against each other.
        float drift = uTime * (0.035 + 0.025 * sin(lat * 7.0));
        vec3 q = vec3(cos(lon + drift) * rho, lat, sin(lon + drift) * rho);
        // Domain-warped flow: long, smooth eddies stretched along the bands.
        vec3 w = vec3(fbm(q * vec3(1.6, 4.5, 1.6) + vec3(0.0, uTime * 0.01, 3.0)),
                      fbm(q * vec3(1.6, 4.5, 1.6) + vec3(5.2, 1.3, uTime * 0.012)), 0.0);
        float v = lat * 6.0 + 0.7 * sin(lat * 2.6 + 0.4) + w.x * 0.28 + 0.08 * fbm(q * vec3(3.0, 16.0, 3.0) + vec3(w.y * 2.0, 0.0, 1.0));
        // Band widths vary: noise along latitude decides where belts and
        // zones fall, so no two neighbours are the same width or tone.
        float t1 = smoothstep(0.18, 0.82, 0.5 + 0.62 * snoise(vec3(v * 0.62, 1.7, 0.3)) + 0.18 * sin(v * 1.9 + 0.6));
        float t2 = 0.5 + 0.5 * snoise(vec3(v * 1.7, 4.1, w.y * 0.7));
        vec3 amber = vec3(0.88, 0.57, 0.3);
        vec3 gold = vec3(0.97, 0.76, 0.46);
        vec3 rose = vec3(0.8, 0.53, 0.46);
        vec3 cream = vec3(0.99, 0.90, 0.74);
        vec3 base = mix(mix(amber, rose, t1), mix(gold, cream, t1), smoothstep(0.2, 0.8, t2));
        // Fine streaks within each band, never hard-edged.
        base *= 0.95 + 0.07 * fbm(q * vec3(4.0, 40.0, 4.0) + vec3(w.x, 0.0, uTime * 0.02));
        // One long-lived storm, an oval eddy riding its belt.
        float sl = lon + uTime * 0.05 - 2.2;
        sl = mod(sl + 3.14159, 6.28318) - 3.14159;
        vec2 sd = vec2(sl * rho * 2.4, (lat + 0.34) * 7.5) + w.xy * 0.18;
        float storm = exp(-dot(sd, sd) * 1.6);
        float swirl = 0.5 + 0.5 * sin(length(sd) * 9.0 - atan(sd.y, sd.x) * 2.0);
        base = mix(base, mix(vec3(0.78, 0.38, 0.27), cream, swirl * 0.35), storm * 0.8);
        // Deep violet towards the poles, like the dusk sky reflected.
        base = mix(base, vec3(0.34, 0.22, 0.38), smoothstep(0.55, 0.95, abs(lat)) * 0.75);

        vec3 N = normalize(vN);
        float lit = dot(N, uLightDir);
        float mu = max(dot(N, vView), 0.0);
        float fres = pow(1.0 - mu, 3.0);
        vec3 sunCol = vec3(1.0, 0.88, 0.7);
        float wrap = clamp((lit + 0.2) / 1.2, 0.0, 1.0);
        // The rings shade the planet: follow the sun ray to the ring plane.
        vec3 L = normalize(uSunObj);
        float lp = dot(L, pole);
        float shadow = 0.0;
        if (abs(lp) > 0.002) {
          float tt = -lat / lp;
          float r = length(p + tt * L);
          float rt = (r - 1.4) / 0.7;
          shadow = step(0.0, tt) * smoothstep(-0.04, 0.04, rt) * (1.0 - smoothstep(0.92, 1.0, rt));
          // The Cassini-like gap in the ring lets a line of light through.
          shadow *= 1.0 - (1.0 - smoothstep(0.0, 0.015, abs(rt - 0.62) - 0.025)) * 0.8;
        }
        vec3 col = base * (sunCol * 1.0 * pow(wrap, 1.35) * (1.0 - 0.6 * shadow) + vec3(0.06, 0.045, 0.11));
        // Gas giants darken gently towards the limb.
        col *= 0.78 + 0.22 * pow(mu, 0.35);
        // A warm ember line along the terminator.
        col += vec3(1.0, 0.42, 0.2) * smoothstep(0.22, 0.0, abs(lit - 0.0)) * 0.07;
        // A soft sheen where the sun catches the cloud tops.
        vec3 H = normalize(uLightDir + vView);
        col += sunCol * pow(max(dot(N, H), 0.0), 24.0) * 0.08 * (1.0 - shadow);
        // Air at the limb: pale gold on the day side, rose towards the night.
        float sunward = smoothstep(-0.3, 0.6, lit);
        vec3 air = mix(vec3(1.0, 0.45, 0.42), vec3(1.0, 0.86, 0.64), sunward);
        col += air * (fres * 0.7 + fres * fres * 0.4) * (0.15 + 0.85 * sunward);
        gl_FragColor = vec4(col, uOpacity);
      }`,
  });
}

function atmosphereMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 1 }, uLightDir: { value: new THREE.Vector3(-0.6, 0.45, 0.65).normalize() }, uLight: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        vN = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uLightDir;
      uniform float uLight;
      varying vec3 vN;
      varying vec3 vView;
      void main() {
        float rim = pow(max(0.0, 0.66 + dot(normalize(vN), vView)), 4.0);
        float side = smoothstep(-0.55, 0.8, dot(normalize(vN), uLightDir));
        vec3 col = mix(vec3(1.0, 0.42, 0.4), vec3(1.0, 0.8, 0.56), side);
        float k = mix(0.22 + 0.78 * side, 0.8 * (0.15 + 0.85 * side), uLight);
        gl_FragColor = vec4(col * rim * k, rim * uOpacity);
      }`,
  });
}

/** A banded, translucent ring disk under the particles, for structure. */
function diskMaterial(inner: number, outer: number) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: { uOpacity: { value: 1 }, uTime: { value: 0 }, uInner: { value: inner }, uOuter: { value: outer }, uColor: { value: GOLD.clone() }, uLight: { value: 0 }, uCentre: SHADOW.centre, uR: SHADOW.radius, uSun: SHADOW.sun },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      varying vec3 vWorld;
      void main() {
        vP = position.xy;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform float uTime;
      uniform float uInner;
      uniform float uOuter;
      uniform vec3 uColor;
      uniform float uLight;
      uniform vec3 uCentre;
      uniform float uR;
      uniform vec3 uSun;
      varying vec2 vP;
      varying vec3 vWorld;
      ${NOISE}
      void main() {
        vec3 rel = vWorld - uCentre;
        float along = dot(rel, uSun);
        float shade = along > 0.0 ? 1.0 : smoothstep(uR * 0.94, uR * 1.08, length(rel - along * uSun));
        float r = length(vP);
        float t = (r - uInner) / (uOuter - uInner);
        float bands = 0.5 + 0.5 * sin(t * 62.0 + snoise(vec3(t * 9.0, 0.0, 1.0)) * 4.0);
        bands = mix(bands, 1.0, 0.25) * (0.55 + 0.45 * snoise(vec3(t * 23.0, 2.0, 0.0)));
        float gap = smoothstep(0.0, 0.015, abs(t - 0.62) - 0.025);
        float edge = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.82, 1.0, t));
        float a = clamp(bands, 0.0, 1.0) * gap * edge;
        vec3 col = mix(uColor, vec3(1.0, 0.9, 0.75), smoothstep(0.6, 1.0, bands) * 0.5);
        float k = mix(0.42, 0.5, uLight) * mix(mix(0.08, 1.0, uLight), 1.0, shade);
        // A hairline of light along the outer edge of the bright band.
        a += smoothstep(0.012, 0.0, abs(t - 0.58)) * 0.9 * shade * (1.0 - uLight);
        gl_FragColor = vec4(col * a * k * uOpacity, a * k * uOpacity);
      }`,
  });
}

/** Instanced camera-facing quads orbiting in a disk. */
function ring(count: number, inner: number, outer: number, thickness: number, sizes: [number, number], seed: number) {
  const base = new THREE.PlaneGeometry(1, 1);
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.index = base.index;
  geometry.setAttribute("position", base.getAttribute("position"));
  geometry.setAttribute("uv", base.getAttribute("uv"));
  const params = new Float32Array(count * 4);
  const extra = new Float32Array(count * 2);
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < count; i++) {
    // Bias towards a few bright bands, like real rings.
    const pick = rand();
    const centre = pick < 0.45 ? 0.3 : pick < 0.8 ? 0.78 : rand();
    const spread = pick < 0.8 ? 0.16 : 0.5;
    const t = Math.min(1, Math.max(0, centre + (rand() + rand() + rand() - 1.5) * spread));
    const r = inner + (outer - inner) * t;
    params.set([r, rand() * Math.PI * 2, sizes[0] + (sizes[1] - sizes[0]) * Math.pow(rand(), 4), rand()], i * 4);
    extra.set([(rand() - 0.5) * thickness * (0.3 + r / outer), rand()], i * 2);
  }
  geometry.setAttribute("aParams", new THREE.InstancedBufferAttribute(params, 4));
  geometry.setAttribute("aExtra", new THREE.InstancedBufferAttribute(extra, 2));
  geometry.instanceCount = count;
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 1 },
      uScatter: { value: 0 },
      uA: { value: GOLD.clone() },
      uB: { value: HOT.clone() },
      uC: { value: CREAM.clone() },
      uInner: { value: inner },
      uOuter: { value: outer },
      uMouse: { value: new THREE.Vector2() },
      uUnit: { value: 1 },
      uCentre: SHADOW.centre,
      uR: SHADOW.radius,
      uSun: SHADOW.sun,
    },
    vertexShader: /* glsl */ `
      attribute vec4 aParams;
      attribute vec2 aExtra;
      uniform float uTime;
      uniform float uScatter;
      uniform float uInner;
      uniform float uOuter;
      uniform vec2 uMouse;
      uniform float uUnit;
      uniform vec3 uCentre;
      uniform float uR;
      uniform vec3 uSun;
      varying vec2 vUv;
      varying float vSeed;
      varying float vFade;
      void main() {
        float r = aParams.x;
        float speed = 0.55 * pow(r, -1.5);
        float a = aParams.y + uTime * speed;
        float wob = sin(a * 3.0 + aExtra.y * 40.0 + uTime * 0.6) * 0.025;
        float rr = r + wob + uScatter * (aExtra.y - 0.3) * 1.6;
        vec3 p = vec3(cos(a) * rr, aExtra.x + uScatter * (aExtra.y - 0.5) * 1.2, sin(a) * rr);
        // The pointer stirs the dust like a hand through smoke.
        vec4 world = modelMatrix * vec4(p, 1.0);
        vec4 mv = viewMatrix * world;
        // The planet throws its shadow across the ring; dust facing the sun
        // scatters more light.
        vec3 rel = world.xyz - uCentre;
        float along = dot(rel, uSun);
        float lit = along > 0.0 ? 1.0 : smoothstep(uR * 0.94, uR * 1.08, length(rel - along * uSun));
        float glow = 0.75 + 0.55 * max(0.0, dot(normalize(rel), uSun));
        vec2 d = mv.xy - uMouse;
        float rad = 0.7 * uUnit;
        float push = exp(-dot(d, d) / (rad * rad)) * 0.4 * uUnit;
        mv.xy += normalize(d + 0.0001) * push;
        float tw = 0.65 + 0.35 * sin(uTime * (1.0 + aExtra.y * 3.0) + aExtra.y * 60.0);
        // A few grains catch the sun and flash, like ice in a real ring.
        float glint = step(0.92, aExtra.y) * pow(max(0.0, sin(uTime * 1.1 + aExtra.y * 310.0)), 28.0) * 3.0;
        mv.xy += position.xy * aParams.z * tw * uUnit;
        vUv = uv;
        vSeed = aParams.w;
        vFade = smoothstep(uInner - 0.05, uInner + 0.25, r) * (1.0 - smoothstep(uOuter - 0.4, uOuter + 0.05, r)) * tw * mix(0.12, glow, lit) * (1.0 + glint * lit);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      uniform vec3 uA;
      uniform vec3 uB;
      uniform vec3 uC;
      varying vec2 vUv;
      varying float vSeed;
      varying float vFade;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        a *= a;
        vec3 col = vSeed < 0.6 ? uA : (vSeed < 0.82 ? uB : uC);
        col *= 0.75 + 1.6 * smoothstep(0.35, 0.0, d) * step(0.95, vSeed);
        gl_FragColor = vec4(col * a * vFade * uOpacity, a * vFade * uOpacity);
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  return { mesh, material, geometry, count };
}

export function createHero(scene: THREE.Scene, camera: THREE.PerspectiveCamera, tier: number): Layer {
  const root = new THREE.Group();
  const spin = new THREE.Group();
  root.add(spin);
  scene.add(root);

  const pMat = planetMaterial();
  const planet = new THREE.Mesh(new THREE.SphereGeometry(1, tier > 1 ? 112 : 64, tier > 1 ? 80 : 48), pMat);
  spin.add(planet);
  const aMat = atmosphereMaterial();
  const atmosphere = new THREE.Mesh(new THREE.SphereGeometry(1.2, 64, 48), aMat);
  atmosphere.renderOrder = 1;
  const fMat = flareMaterial();
  const flare = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fMat);
  flare.scale.set(5.2, 5.2, 1);
  flare.renderOrder = 5;
  root.add(flare);
  spin.add(atmosphere);

  const tilt = new THREE.Group();
  tilt.rotation.set(0.34, 0, -0.32);
  spin.add(tilt);
  const many = tier >= 2 ? 1 : 0.55;
  const main = ring(Math.round(14000 * many), 1.4, 2.1, 0.04, [0.011, 0.04], 7);
  const dust = ring(Math.round(2600 * many), 1.25, 2.7, 0.35, [0.01, 0.045], 13);
  dust.material.uniforms.uA.value.copy(hex("#ffd9a0"));
  const dMat = diskMaterial(1.4, 2.1);
  const disk = new THREE.Mesh(new THREE.RingGeometry(1.4, 2.1, 160, 1), dMat);
  disk.rotation.x = -Math.PI / 2;
  tilt.add(disk, main.mesh, dust.mesh);

  // The paper plane on an inclined orbit, trailing a contrail.
  const orbit = new THREE.Group();
  orbit.rotation.set(0.42, 0, 0.36);
  spin.add(orbit);
  const planeMat = paperPlaneMaterial();
  const plane = new THREE.Mesh(paperPlaneGeometry(), planeMat);
  plane.scale.setScalar(0.17);
  orbit.add(plane);
  const trail = new Contrail(90, 0.05);
  root.add(trail.mesh);

  const hero = () => document.querySelector<HTMLElement>("#home");
  const about = () => document.querySelector<HTMLElement>("#about");
  const contact = () => document.querySelector<HTMLElement>("#contact");
  let els = { hero: hero(), about: about(), contact: contact() };
  const anchor = new THREE.Vector3();
  const head = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const lightDir = new THREE.Vector3();
  const mouseWorld = new THREE.Vector2();
  const far = new THREE.Vector2(999, 999);
  const next = new THREE.Vector3();
  const probe = new THREE.Vector3();
  let rx = 0;
  let ry = 0;
  let planeAngle = 0;
  const invSpin = new THREE.Quaternion();

  function setTheme(light: boolean) {
    const blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
    for (const r of [main, dust]) {
      r.material.blending = blending;
      r.material.needsUpdate = true;
      r.material.uniforms.uA.value.copy(light ? INK_GOLD : r === dust ? hex("#ffd9a0") : GOLD);
      r.material.uniforms.uB.value.copy(light ? INK_HOT : HOT);
      r.material.uniforms.uC.value.copy(light ? INK : CREAM);
    }
    trail.color = light ? INK_GOLD : new THREE.Color(1, 0.72, 0.36);
    (trail.mesh.material as THREE.ShaderMaterial).blending = blending;
    (trail.mesh.material as THREE.ShaderMaterial).needsUpdate = true;
    dMat.blending = blending;
    dMat.needsUpdate = true;
    dMat.uniforms.uColor.value.copy(light ? INK_GOLD : GOLD);
    dMat.uniforms.uLight.value = light ? 1 : 0;
    pMat.uniforms.uLight.value = aMat.uniforms.uLight.value = planeMat.uniforms.uLight.value = light ? 1 : 0;
  }

  return {
    setTheme,
    rebind() {
      els = { hero: hero(), about: about(), contact: contact() };
    },
    update(f: Frame, place: Placement) {
      const { width: W, height: H } = f;
      const mobile = W < 760;
      // Phones and upright tablets stack the planet above the headline; the
      // stylesheet leaves the same band free (see .hero padding).
      const stacked = mobile || (W < 1100 && H > W);
      const heroRect = els.hero?.getBoundingClientRect();
      const aboutRect = els.about?.getBoundingClientRect();
      const contactRect = els.contact?.getBoundingClientRect();
      // The opening stage is pinned: the planet rises through its beats and is
      // gone by the time the ink apron has covered the stage. Without the pin
      // (reduced motion) it simply drifts off as the about chapter slides over.
      const pinned = !!heroRect && heroRect.height - H > 8;
      const stageP = pinned ? pinProgress(els.hero!, H) : 0;
      const beats = heroBeats(stageP);
      const rise = pinned ? beats.rise : 0;
      const span = (heroRect?.height ?? H) + (aboutRect?.height ?? H) * 0.85;
      const p = pinned ? 0 : heroRect ? clamp(-heroRect.top / span) : 1;
      const out = pinned ? smooth(0.84, 0.98, stageP) + (heroRect!.bottom < H * 0.98 ? 1 : 0) : smooth(0.78, 1, p);
      // The last chapter brings the planet back, rising behind the hello.
      const back = contactRect ? smooth(H * 1.05, H * 0.35, contactRect.top) * smooth(-H * 0.1, H * 0.5, contactRect.bottom) : 0;
      const weight = Math.max(1 - out, back);
      root.visible = weight > 0.002;
      if (!root.visible) {
        GLOW.strength = 0;
        return;
      }

      let x: number, y: number, z: number, radius: number;
      const returning = back > 1 - out;
      // When the planet comes back for the last chapter it is whole again:
      // ring gathered, sun rising over its top edge.
      const pv = returning ? 0.08 : p;
      if (returning) {
        const rise = smooth(0, 1, back);
        x = mobile ? W * 0.56 : W * 0.8;
        y = (contactRect?.top ?? 0) + H * (mobile ? 0.2 : 0.32) + (1 - rise) * H * 0.15;
        z = -2.5;
        radius = Math.min(W * (mobile ? 0.3 : 0.16), H * 0.24);
      } else {
        const e = smooth(0, 1, p);
        // On a phone or an upright tablet the planet fills the band between
        // the header and the headline, clear of both.
        const band = Math.min(W * 0.24, H * 0.12);
        x = stacked ? W * (mobile ? 0.64 : 0.62) : W * (0.7 + 0.06 * e);
        y = stacked ? 76 + band * 1.2 - H * 0.1 * e : H * (0.46 - 0.08 * e);
        z = -5.5 * e;
        radius = (stacked ? band : Math.min(W * 0.2, H * 0.3)) * (1 - 0.25 * e);
        // The rise: centre stage, up and closer, above the name.
        const rx2 = W * 0.5;
        const ry2 = H * (stacked ? 0.4 : 0.37);
        const rr2 = stacked ? Math.min(W * 0.34, H * 0.2) : Math.min(W * 0.24, H * 0.29);
        x += (rx2 - x) * rise;
        y += (ry2 - y) * rise;
        radius += (rr2 - radius) * rise;
      }
      place.at(x, y, z, anchor);
      root.position.copy(anchor);
      const scale = radius * place.unit(z);
      root.scale.setScalar(scale);

      rx = damp(rx, f.mouse.y * 0.22 + pv * 0.5, 3, f.dt || 1 / 60);
      ry = damp(ry, f.mouse.x * 0.35, 3, f.dt || 1 / 60);
      spin.rotation.set(rx * 0.6, ry + f.time * 0.03, 0);
      // The ring starts nearly edge-on, a bright line across the disc, and
      // swings open as the planet rises.
      tilt.rotation.x = returning ? 0.34 : 0.1 + 0.36 * rise;
      tilt.rotation.z = returning ? -0.28 : -0.32 + pv * 0.5 + 0.2 * rise;
      // A low sun over the viewer's left shoulder lights most of the disc and
      // leaves a sliver of night, with its cities, on the far side. The pointer
      // swings it a little, so the terminator breathes as you move.
      if (f.light) lightDir.set(0.8 + f.mouse.x * 0.35, 0.45 + f.mouse.y * 0.3, 0.12 + f.mouse.x * 0.2).normalize();
      else if (returning) lightDir.set(-0.35 + f.mouse.x * 0.3, 0.62 + f.mouse.y * 0.15, 0.55).normalize();
      else lightDir.set(-0.78 + 0.48 * rise + f.mouse.x * 0.3, 0.45 + 0.05 * rise + f.mouse.y * 0.2, 0.42 + 0.43 * rise).normalize();
      pMat.uniforms.uLightDir.value.copy(lightDir);
      // The ring plane and the sun in the planet's own frame, for bands and ring shadow.
      pMat.uniforms.uPole.value.set(0, 1, 0).applyEuler(tilt.rotation);
      invSpin.copy(spin.quaternion).invert();
      pMat.uniforms.uSunObj.value.copy(lightDir).applyQuaternion(invSpin);
      SHADOW.centre.value.copy(anchor);
      SHADOW.radius.value = scale;
      SHADOW.sun.value.copy(lightDir);
      // The flare rides the sunlit limb.
      const lx = lightDir.x, ly = lightDir.y;
      const ll = Math.hypot(lx, ly) || 1;
      flare.position.set((lx / ll) * 1.0, (ly / ll) * 1.0, 0.4);
      flare.visible = false;
      // Warm the sky behind the planet: a soft sunset glow at dusk, a wide
      // golden-hour bloom when it rises again behind the hello.
      GLOW.x = x;
      GLOW.y = y;
      GLOW.radius = radius * (returning ? 2.2 : 1.6);
      GLOW.strength = (f.light ? 0 : 1) * weight * (returning ? 1.15 : mobile ? 0.7 : 0.9);
      fMat.uniforms.uTime.value = f.time;
      fMat.uniforms.uOpacity.value = weight * (1 - smooth(0, 0.6, pv)) * (0.65 + 0.35 * clamp(-lightDir.z * 2));
      aMat.uniforms.uLightDir.value.copy(lightDir);
      pMat.uniforms.uTime.value = f.time;
      pMat.uniforms.uOpacity.value = aMat.uniforms.uOpacity.value = weight;
      dMat.uniforms.uOpacity.value = weight * (1 - smooth(0, 0.5, pv));

      // The pointer in the planet's view space, for the dust to part around.
      place.at(f.pointer.x, f.pointer.y, z, probe);
      mouseWorld.set(probe.x - camera.position.x, probe.y - camera.position.y);
      const scatter = pv * 0.6 + Math.min(0.4, Math.abs(f.velocity) * 0.004);
      for (const r of [main, dust]) {
        r.material.uniforms.uTime.value = f.time;
        r.material.uniforms.uOpacity.value = weight * (f.light ? 0.85 : 1);
        r.material.uniforms.uScatter.value = scatter;
        r.material.uniforms.uMouse.value.copy(f.pointer.inside ? mouseWorld : far);
        r.material.uniforms.uUnit.value = scale;
        r.geometry.instanceCount = f.tier === 0 ? Math.round(r.count * 0.45) : r.count;
      }

      // Fly the plane around its orbit, banking into the turn.
      planeAngle += (f.dt || 0) * 0.42;
      const a = planeAngle;
      const R = 2.05;
      plane.position.set(Math.cos(a) * R, Math.sin(a * 2) * 0.08, -Math.sin(a) * R);
      next.set(Math.cos(a + 0.05) * R, Math.sin((a + 0.05) * 2) * 0.08, -Math.sin(a + 0.05) * R);
      orbit.updateWorldMatrix(true, false);
      plane.lookAt(orbit.localToWorld(next));
      plane.rotateZ(-0.5);
      planeMat.uniforms.uOpacity.value = weight;
      plane.updateWorldMatrix(true, false);
      head.set(0, 0, -0.3).applyMatrix4(plane.matrixWorld);
      root.worldToLocal(head);
      toCam.copy(camera.position).sub(anchor).normalize();
      trail.push(head, toCam);
      trail.opacity = weight * (f.light ? 0.8 : 0.9);
    },
    destroy() {
      scene.remove(root);
      planet.geometry.dispose();
      atmosphere.geometry.dispose();
      flare.geometry.dispose();
      fMat.dispose();
      pMat.dispose();
      aMat.dispose();
      disk.geometry.dispose();
      dMat.dispose();
      main.geometry.dispose();
      main.material.dispose();
      dust.geometry.dispose();
      dust.material.dispose();
      plane.geometry.dispose();
      planeMat.dispose();
      trail.dispose();
    },
  };
}
