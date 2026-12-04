// A single demand-driven Three.js stage on the same GSAP clock as Lenis.
// The poster remains visible until the first successful frame.
import * as THREE from "three";
import gsap from "gsap";
import { createHero } from "./hero";
import { createJourney } from "./journey";
import { createModel } from "./model";
import { hex, type Frame, type Layer, type Placement } from "./types";

export interface StageOptions { base: string; still: () => boolean }
export interface StageControls { rebind(): void; invalidate(): void; destroy(): void }

const FOV = 35;
const DISTANCE = 10;
const PIXELS = 3.8e6;

export function createStage(canvas: HTMLCanvasElement, options: StageOptions): StageControls | null {
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({canvas, antialias:true, powerPreference:"high-performance", alpha:false, stencil:false});
  } catch { return null; }
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setClearColor(hex("#090e12"));
  const gl = renderer.getContext();
  const ext = gl.getExtension("WEBGL_debug_renderer_info");
  const software = /swiftshader|llvmpipe|software/i.test(String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ""));
  const root = document.documentElement;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 80);
  camera.position.set(0, 0, DISTANCE);
  const layers: Layer[] = [createHero(scene), createJourney(scene, camera, options.base), createModel(scene, camera)];
  const mouse = new THREE.Vector2();
  const pointer = {x:-9999,y:-9999,inside:false};
  const frame: Frame = {time:14,dt:0,width:1,height:1,dpr:1,scroll:0,velocity:0,mouse,pointer,light:false,still:false,tier:2};
  const tan = Math.tan(THREE.MathUtils.degToRad(FOV/2));
  const place: Placement = {
    at(x,y,z,out) {
      const half = tan*(DISTANCE-z);
      return out.set((x/frame.width*2-1)*half*(frame.width/frame.height),(1-y/frame.height*2)*half,z);
    },
    unit(z) { return 2*tan*(DISTANCE-z)/frame.height; },
  };
  let dirty = true;
  let lost = false;
  let lastScroll = -1;
  let lastDraw = 0;
  let sky: HTMLElement | null = null;
  const invalidate = () => { dirty = true; };
  function resize() {
    const w = canvas.clientWidth || innerWidth;
    const h = canvas.clientHeight || innerHeight;
    if (!w || !h || (w === frame.width && h === frame.height && canvas.width > 300)) return;
    const dpr = Math.min(devicePixelRatio || 1, software ? 1 : 2, Math.sqrt(PIXELS/(w*h)));
    renderer.setDrawingBufferSize(w,h,dpr);
    Object.assign(frame,{width:w,height:h,dpr});
    camera.aspect=w/h;
    camera.updateProjectionMatrix();
    invalidate();
  }

  function draw() {
    if (lost || document.hidden || root.classList.contains("is-flying")) return;
    const current = scrollY;
    if (!dirty && current === lastScroll) return;
    const now = performance.now();
    if (software && now-lastDraw < 55) return;
    lastDraw = now;
    lastScroll = current;
    dirty = false;
    const r = sky?.getBoundingClientRect();
    if (r && r.top <= 0 && r.bottom >= frame.height) return;
    frame.scroll = current;
    // Render poses, not clocks. The same scroll position produces the same image.
    frame.still = options.still();
    frame.dt = 0;
    for (const layer of layers) layer.update(frame, place);
    renderer.autoClear = true;
    renderer.render(scene, camera);
    if (!root.classList.contains("has-gl")) {
      canvas.classList.add("is-live");
      root.classList.add("has-gl");
    }
  }
  const onPointer = (ev: PointerEvent) => {
    if (options.still() || (ev.pointerType !== "mouse" && !ev.buttons)) return;
    Object.assign(pointer,{x:ev.clientX,y:ev.clientY,inside:true});
    invalidate();
  };
  const leave = () => { pointer.inside = false; invalidate(); };
  const onLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    canvas.classList.remove("is-live");
    root.classList.remove("has-gl");
  };
  const onRestored = () => { lost=false; frame.width=0; resize(); };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);
  canvas.addEventListener("webglcontextlost",onLost);
  canvas.addEventListener("webglcontextrestored",onRestored);
  document.addEventListener("visibilitychange",invalidate);
  window.addEventListener("sky-play",invalidate);
  document.addEventListener("click",invalidate);
  window.addEventListener("pointermove",onPointer,{passive:true});
  document.documentElement.addEventListener("pointerleave",leave);
  resize();
  sky = document.querySelector("[data-sky]");
  gsap.ticker.add(draw);
  return {
    invalidate,
    rebind() {
      layers.forEach((layer)=>layer.rebind?.());
      sky = document.querySelector("[data-sky]");
      invalidate();
    },
    destroy() {
      gsap.ticker.remove(draw);
      ro.disconnect();
      canvas.removeEventListener("webglcontextlost",onLost);
      canvas.removeEventListener("webglcontextrestored",onRestored);
      document.removeEventListener("visibilitychange",invalidate);
      window.removeEventListener("sky-play",invalidate);
      document.removeEventListener("click",invalidate);
      window.removeEventListener("pointermove",onPointer);
      document.documentElement.removeEventListener("pointerleave",leave);
      layers.forEach((layer)=>layer.destroy());
      renderer.dispose();
      root.classList.remove("has-gl");
      canvas.classList.remove("is-live");
    },
  };
}
