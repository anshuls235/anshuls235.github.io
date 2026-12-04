// One WebGL canvas behind the whole page. Each chapter owns a layer that is
// anchored to its part of the page and fades in and out with the scroll;
// project cards get DOM-synced planes; bloom, grain and chromatic aberration
// finish the frame. Resolution adapts to the frame rate.
import * as THREE from "three";
import gsap from "gsap";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { createHero } from "./hero";
import { createJourney } from "./journey";
import { createModel } from "./model";
import { createGallery } from "./gallery";
import { FinishShader } from "./post";
import { createSky } from "./sky";
import { damp, hex, type Frame, type Layer, type Placement } from "./types";

export interface StageOptions {
  base: string;
  still: () => boolean;
}
export interface StageControls {
  rebind(): void;
  invalidate(): void;
  destroy(): void;
}

const FOV = 35;
const DISTANCE = 10;
const DPR = [0.75, 1, 1.5, 1.5];
// Above this many drawn pixels a frame costs more than it shows (a Retina
// laptop at 2x is ~6M), so the pixel ratio is capped to stay under it.
const PIXEL_BUDGET = 3.4e6;

function starfield(count: number) {
  const pos = new Float32Array(count * 3);
  const info = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const u = Math.random() * 2 - 1;
    const a = Math.random() * Math.PI * 2;
    const r = 18 + Math.random() * 30;
    const s = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * s * r, u * r, Math.sin(a) * s * r - 25], i * 3);
    info.set([Math.pow(Math.random(), 6) * 2.4 + 0.6, Math.random()], i * 2);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  geometry.setAttribute("aInfo", new THREE.BufferAttribute(info, 2));
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uDpr: { value: 1 }, uLight: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute vec2 aInfo;
      uniform float uTime;
      uniform float uDpr;
      varying float vTw;
      varying float vSeed;
      varying float vY;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        vY = gl_Position.y / gl_Position.w;
        // A slow, shallow twinkle: tiny points that change size or brightness
        // quickly read as flicker on a dense screen.
        vTw = 0.78 + 0.22 * sin(uTime * (0.35 + aInfo.y * 0.8) + aInfo.y * 50.0);
        vSeed = aInfo.y;
        gl_PointSize = max(1.0, aInfo.x * uDpr);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uLight;
      uniform float uOpacity;
      varying float vTw;
      varying float vSeed;
      varying float vY;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        float a = smoothstep(1.0, 0.0, d);
        vec3 col = vSeed > 0.85 ? vec3(0.85, 0.62, 0.38) : vec3(0.72, 0.72, 0.8);
        col = mix(col, vec3(0.35, 0.28, 0.22), uLight);
        // Stars thin out towards the warm horizon, as they do at dusk.
        float sky = smoothstep(-0.75, 0.35, vY);
        gl_FragColor = vec4(col, a * vTw * uOpacity * mix(0.8, 0.35, uLight) * sky);
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  return { points, material, geometry };
}

export function createStage(canvas: HTMLCanvasElement, options: StageOptions): StageControls | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance", alpha: false, stencil: false });
  } catch {
    return null;
  }
  renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has("gldebug");
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : "");
  const params = new URLSearchParams(location.search);
  // `?fullgl` runs the full scene even on a software renderer (for recordings).
  const software = !params.has("fullgl") && /swiftshader|llvmpipe|software|basic render/i.test(gpu);
  // Without a graphics card every frame is drawn on the CPU and would starve
  // the page, so the scene holds a still frame and redraws only on scroll,
  // pointer or theme changes, at most a few times a second. `?lite` forces it.
  const lite = software || params.has("lite");
  const coarse = matchMedia("(pointer: coarse)").matches;
  let tier = software ? 0 : coarse || innerWidth < 760 ? 1 : 2;
  const forced = new URLSearchParams(location.search).get("tier");
  if (forced && /^[0-3]$/.test(forced)) tier = Number(forced);
  const root = document.documentElement;
  const light = () => root.dataset.theme === "light";

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 120);
  camera.position.set(0, 0, DISTANCE);
  const sky = createSky(scene);
  const stars = starfield(tier >= 2 ? 2600 : 1400);
  scene.add(stars.points);

  const layers: Layer[] = [createHero(scene, camera, tier), createJourney(scene, camera, options.base), createModel(scene, camera)];
  const gallery = createGallery();

  let width = 1;
  let height = 1;
  // MSAA matters most at 1x; on dense screens the pixels do the smoothing.
  const startRatio = Math.min(DPR[tier], Math.max(1, devicePixelRatio || 1));
  const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: tier >= 2 ? (startRatio > 1.2 ? 2 : 4) : 0 });
  const composer = new EffectComposer(renderer, target);
  const mainPass = new RenderPass(scene, camera);
  const galleryPass = new RenderPass(gallery.scene, gallery.camera);
  galleryPass.clear = false;
  galleryPass.clearDepth = true;
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.85, 0.6, 0.3);
  const finish = new ShaderPass(FinishShader);
  composer.addPass(mainPass);
  composer.addPass(galleryPass);
  composer.addPass(bloom);
  composer.addPass(finish);
  const GLX = new URLSearchParams(location.search).get("glx") || "";
  if (GLX.includes("nofinish")) finish.enabled = false;
  if (GLX.includes("nostars")) stars.points.visible = false;
  if (GLX.includes("nogallery")) galleryPass.enabled = false;
  if (GLX.includes("nolayers")) scene.children.forEach((c) => { if (c !== stars.points && c !== sky.mesh) c.visible = false; });

  const tan = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
  const place: Placement = {
    at(x, y, z, out) {
      const d = DISTANCE - z;
      const half = tan * d;
      return out.set(((x / width) * 2 - 1) * half * (width / height), (1 - (y / height) * 2) * half, z);
    },
    unit(z) {
      return (2 * tan * (DISTANCE - z)) / height;
    },
  };

  function applyTheme() {
    const isLight = light();
    renderer.setClearColor(hex(isLight ? "#f1ece2" : "#1b1440"), 1);
    sky.mesh.visible = !isLight;
    layers.forEach((l) => l.setTheme?.(isLight));
    stars.material.uniforms.uLight.value = isLight ? 1 : 0;
    bloom.threshold = isLight ? 0.98 : 0.8;
    bloom.strength = isLight ? 0.3 : 0.62;
    bloom.radius = isLight ? 0.3 : 0.5;
    finish.uniforms.uVignette.value = isLight ? 0.32 : 0.12;
    finish.uniforms.uLight.value = isLight ? 1 : 0;
    dirty = true;
  }

  function resize() {
    width = Math.max(1, canvas.clientWidth || innerWidth);
    height = Math.max(1, canvas.clientHeight || innerHeight);
    const budget = Math.sqrt(PIXEL_BUDGET / (width * height));
    const dpr = Math.max(1, Math.min(DPR[tier], devicePixelRatio || 1, budget));
    renderer.setPixelRatio(tier === 0 ? DPR[0] : dpr);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(renderer.getPixelRatio());
    composer.setSize(width, height);
    const pr = renderer.getPixelRatio();
    // Bloom works from its own half-size mips; off at the lowest tier.
    bloom.enabled = tier > 0;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    finish.uniforms.uRes.value.set(width * pr, height * pr);
    stars.material.uniforms.uDpr.value = pr;
    sky.rebind();
    dirty = true;
  }

  // Pointer, scroll speed and the state of the page.
  const mouse = new THREE.Vector2();
  const mouseTarget = new THREE.Vector2();
  const pointer = { x: -9999, y: -9999, inside: false };
  const onPointer = (ev: PointerEvent) => {
    pointer.x = ev.clientX;
    pointer.y = ev.clientY;
    pointer.inside = true;
    mouseTarget.set((ev.clientX / width) * 2 - 1, -((ev.clientY / height) * 2 - 1));
    if (options.still()) dirty = true;
  };
  const onLeave = () => {
    pointer.inside = false;
    mouseTarget.set(0, 0);
  };
  window.addEventListener("pointermove", onPointer, { passive: true });
  document.documentElement.addEventListener("pointerleave", onLeave);
  const onScroll = () => (dirty = true);
  window.addEventListener("scroll", onScroll, { passive: true });
  // If the GPU drops the context (sleep, driver reset, memory pressure), show
  // the CSS sky instead of a frozen or black canvas, and pick up again when
  // the browser restores it.
  let lost = false;
  const onLost = (ev: Event) => {
    ev.preventDefault();
    lost = true;
    canvas.classList.remove("is-live");
    root.classList.remove("has-gl");
  };
  const onRestored = () => {
    lost = false;
    resize();
    applyTheme();
    dirty = true;
    canvas.classList.add("is-live");
    root.classList.add("has-gl");
  };
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  const ro = new ResizeObserver(() => resize());
  ro.observe(canvas);
  const onTheme = () => applyTheme();
  window.addEventListener("portfolio-theme-change", onTheme);
  new MutationObserver(onTheme).observe(root, { attributes: true, attributeFilter: ["data-theme"] });

  // The city game has its own renderer: stand down while it fills the screen.
  let skyCover = 0;
  let skyObserver: IntersectionObserver | null = null;
  function watchSky() {
    skyObserver?.disconnect();
    const sky = document.querySelector("[data-sky]");
    if (!sky) return;
    skyObserver = new IntersectionObserver((entries) => entries.forEach((e) => (skyCover = e.intersectionRatio)), { threshold: [0, 0.25, 0.5, 0.75, 0.9, 1] });
    skyObserver.observe(sky);
  }
  watchSky();

  let dirty = true;
  let time = 0;
  let last = performance.now();
  let lastScroll = scrollY;
  let velocity = 0;
  let paceFrames = 0;
  let paceTime = 0;
  let slow = 0;
  let dropped = false;
  const frame: Frame = { time: 0, dt: 0, width: 1, height: 1, dpr: 1, scroll: 0, velocity: 0, mouse, pointer, light: false, still: false, tier };

  function setTier(next: number) {
    if (next === tier) return;
    tier = next;
    frame.tier = tier;
    resize();
  }

  let lastDraw = 0;
  function tick() {
    const now = performance.now();
    if (lite && now - lastDraw < 180) return;
    const rawDt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const still = options.still() || lite;
    const flying = root.classList.contains("is-flying");
    if (lost || document.hidden || flying || skyCover > 0.85) return;
    const sy = scrollY;
    const dy = sy - lastScroll;
    lastScroll = sy;
    if (still) {
      if (!dirty && dy === 0) return;
      velocity = 0;
    } else velocity = damp(velocity, dy / Math.max(0.25, rawDt * 60), 10, rawDt);
    dirty = false;
    lastDraw = now;
    const dt = still ? 0 : rawDt;
    time = still ? 14 : time + dt;
    mouse.x = still ? mouseTarget.x : damp(mouse.x, mouseTarget.x, 4, dt);
    mouse.y = still ? mouseTarget.y : damp(mouse.y, mouseTarget.y, 4, dt);
    Object.assign(frame, { time, dt, width, height, dpr: renderer.getPixelRatio(), scroll: sy, velocity, light: light(), still, tier });

    // Global parallax: the sky drifts with the page and the pointer.
    stars.points.rotation.set(sy * 0.00004 + mouse.y * 0.03, sy * 0.00012 + time * 0.004 + mouse.x * 0.05, 0);
    stars.material.uniforms.uTime.value = time;
    stars.material.uniforms.uDpr.value = renderer.getPixelRatio();
    camera.position.x = mouse.x * 0.12;
    camera.position.y = mouse.y * 0.08;

    for (const layer of layers) layer.update(frame, place);
    sky.update(frame);
    galleryPass.enabled = gallery.update(frame);
    // Grain changes at film rate, not at the display's 120 Hz, so it reads as
    // texture rather than shimmer.
    finish.uniforms.uTime.value = Math.floor(time * 24) / 24;
    composer.render(rawDt);

    // Adapt: below ~48 fps drop a tier; with lots of headroom, step back up once.
    if (!still) {
      paceFrames++;
      paceTime += rawDt;
      if (paceTime > 2) {
        const fps = paceFrames / paceTime;
        paceFrames = 0;
        paceTime = 0;
        // Step down once, and only after a sustained slump: changing the
        // resolution mid-scroll is itself a visible jump, so it never steps
        // back up and never oscillates.
        if (fps < 40) {
          if (++slow >= 3 && tier > 0 && !dropped) {
            slow = 0;
            dropped = true;
            setTier(tier - 1);
          }
        } else slow = 0;
      }
    }
  }

  resize();
  applyTheme();
  if (params.has("gldebug")) (window as unknown as { __gl: unknown }).__gl = { setTier, tier: () => tier };
  let alive = true;
  // Compile every program before the first frame so the reveal never hitches.
  void renderer
    .compileAsync(scene, camera)
    .catch(() => {})
    .then(() => {
      if (!alive) return;
      gsap.ticker.add(tick);
      dirty = true;
      tick();
      canvas.classList.add("is-live");
      root.classList.add("has-gl");
    });

  return {
    rebind() {
      layers.forEach((l) => l.rebind?.());
      sky.rebind();
      gallery.rebind();
      watchSky();
      dirty = true;
    },
    invalidate() {
      dirty = true;
    },
    destroy() {
      alive = false;
      gsap.ticker.remove(tick);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("portfolio-theme-change", onTheme);
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      skyObserver?.disconnect();
      layers.forEach((l) => l.destroy());
      sky.destroy();
      gallery.destroy();
      stars.geometry.dispose();
      stars.material.dispose();
      composer.dispose();
      renderer.dispose();
      canvas.classList.remove("is-live");
      root.classList.remove("has-gl");
    },
  };
}
