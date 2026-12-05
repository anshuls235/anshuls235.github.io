// 01 Departures and 02 At the controls, as one scroll-driven shot list:
// globe wide shot → BLR→DEL → DEL→DXB → cut through cloud → alongside the
// aircraft → iris on the cockpit window → inside, looking out.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Earth } from "./earth";
import type { City } from "./cases";
import { progressOf } from "./scroll";
import { buildAircraft } from "./aircraft";
import { buildSky, SUN } from "./sky";
import { buildCockpit } from "./cockpit3d";

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;

type Key = [p: number, lon: number, lat: number, dist: number, shift: number];
const EARTH_KEYS: Key[] = [
  [0.0, 52, 26, 3.5, 0.34],
  [0.09, 74, 19, 2.4, 0.2],
  [0.28, 73, 22, 2.3, 0.2],
  [0.42, 62, 24, 2.0, 0.12],
  [0.5, 56.5, 25.0, 1.72, 0.0],
];

function earthAt(p: number) {
  for (let i = 0; i < EARTH_KEYS.length - 1; i++) {
    const a = EARTH_KEYS[i], b = EARTH_KEYS[i + 1];
    if (p <= b[0]) { const t = ss(a[0], b[0], p); return a.map((v, k) => (k === 0 ? p : lerp(v, b[k], t))) as Key; }
  }
  return EARTH_KEYS.at(-1)!;
}

export function mountFilm(root: HTMLElement, cities: City[], base: string, onFrame?: (p: number) => void) {
  const canvas = root.querySelector<HTMLCanvasElement>(".film-gl")!;
  const stage = root.querySelector<HTMLElement>(".film-stage")!;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  // Shader checks make every program compile synchronously; skip them.
  renderer.debug.checkShaderErrors = false;
  const dpr = Math.min(window.devicePixelRatio || 1, 2); // fixed for the session: no resolution pumping
  renderer.setPixelRatio(dpr);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const aniso = renderer.capabilities.getMaxAnisotropy();
  const loader = new THREE.TextureLoader();

  // —— Scene A: the globe
  const sceneA = new THREE.Scene(); sceneA.background = new THREE.Color("#090e12");
  const camA = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
  const earth = new Earth(cities, loader, base, aniso);
  sceneA.add(earth.root);
  {
    const n = 900, pos = new Float32Array(n * 3);
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < n; i++) { const v = new THREE.Vector3(rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1).normalize().multiplyScalar(30); pos.set([v.x, v.y, v.z], i * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    sceneA.add(new THREE.Points(g, new THREE.PointsMaterial({ color: "#b9c6c4", size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0.55, depthWrite: false })));
  }

  // —— Scene B: the aircraft over cloud
  const sceneB = new THREE.Scene();
  const camB = new THREE.PerspectiveCamera(30, 1, 0.02, 1500);
  const { group: skyGroup, deckMat } = buildSky();
  sceneB.add(skyGroup);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  sceneB.environment = pmrem.fromScene(envScene, 0.04).texture;
  sceneB.environmentIntensity = 0.55;
  const sunLight = new THREE.DirectionalLight("#ffd9b0", 3.2); sunLight.position.copy(SUN).multiplyScalar(10);
  const fill = new THREE.DirectionalLight("#c4d3d6", 1.15); fill.position.set(0.3, 0.6, 1);
  const hemi = new THREE.HemisphereLight("#9fb6bd", "#4a4038", 0.6);
  sceneB.add(sunLight, fill, hemi);
  const deck = buildCockpit();
  sceneB.add(deck.group, deck.light, deck.light.target);
  deck.group.visible = false;
  const aircraft = buildAircraft(aniso);
  const bank = new THREE.Group(); bank.add(aircraft); sceneB.add(bank);

  const labels = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>("[data-label]").forEach((el) => labels.set(el.dataset.label!, el));
  const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")];
  const title = root.querySelector<HTMLElement>(".film-title")!;
  const flash = root.querySelector<HTMLElement>(".film-flash")!;
  const iris = root.querySelector<HTMLElement>(".film-iris")!;
  const cockpit = root.querySelector<HTMLElement>(".cockpit")!;
  const caption = root.querySelector<HTMLElement>(".film-caption")!;

  let W = 1, H = 1, p = -1, dirty = true, raf = 0, upgraded = false;
  // Label widths, read once per resize so the frame loop never forces layout.
  const labelW = new Map<string, number>();
  const size = () => {
    const r = stage.getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height);
    for (const [id, el] of labels) labelW.set(id, el.offsetWidth);
    renderer.setSize(W, H, false);
    camA.aspect = camB.aspect = W / H; camA.updateProjectionMatrix(); camB.updateProjectionMatrix();
    dirty = true; schedule();
  };
  const progress = () => progressOf(root);
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };

  // On the poster frame the Earth turns on its tilted axis, west to east, and the
  // sunlight swings with the seasons as it goes round the Sun. It only moves
  // while that frame is on screen and the tab is visible; the first scroll
  // eases it back to the route.
  const DAY_S = 36, YEAR_S = 96, AXIS = 23.44;
  let turn = 0, year = 0, last = 0;
  const spinning = () => live && !document.hidden && p < 0.06;

  const winLocal = new THREE.Vector3(1.6, 0.075, 0.185);
  const eye = new THREE.Vector3(1.62, 0.1, 0);
  function frame() {
    raf = 0;
    const np = progress();
    const now = performance.now();
    const free = 1 - ss(0.0, 0.06, np);
    if (free >= 0.999 && live && !document.hidden) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      turn = (turn + (dt * 360) / DAY_S) % 360;
      year = (year + dt / YEAR_S) % 1;
      dirty = true;
    }
    last = now;
    if (np === p && !dirty) return;
    p = np; dirty = false;
    const narrow = W / H < 0.9;
    root.style.setProperty("--p", p.toFixed(4));

    // Title only on the poster frame
    const tOut = 1 - ss(0.015, 0.06, p);
    title.style.opacity = String(tOut); title.style.visibility = tOut < 0.01 ? "hidden" : "visible";

    // Chapter cards
    const windows: Record<string, [number, number]> = { bengaluru: [0.075, 0.185], delhi: [0.205, 0.31], dubai: [0.385, 0.475] };
    for (const c of cards) {
      const [a, b] = windows[c.dataset.card!];
      const o = ss(a, a + 0.02, p) * (1 - ss(b - 0.02, b, p));
      c.style.opacity = String(o); c.style.transform = `translate3d(0, ${(1 - o) * 14}px, 0)`;
      c.style.visibility = o < 0.01 ? "hidden" : "visible";
      c.toggleAttribute("inert", o < 0.5);
    }

    const inEarth = p < 0.5;
    if (inEarth) {
      const [, lon, lat, dist, shift] = earthAt(p);
      const free = 1 - ss(0.0, 0.06, p);
      const swing = turn > 180 ? turn - 360 : turn;
      earth.face(lon - swing * free, lat);
      earth.setLean(AXIS * free);
      const season = Math.sin(year * Math.PI * 2);
      earth.setSun(season * 18 * free, season * AXIS * free);
      const aspect = W / H;
      const sx = narrow ? 0 : shift;
      // On portrait screens, pull back so the region fits the width, and sit the
      // globe low under the title, then high above the chapter cards.
      const d = dist * (narrow ? Math.min(1.9, Math.max(1, 0.78 / aspect)) : 1);
      const sy = narrow ? lerp(-0.42, 0.1, ss(0.02, 0.08, p)) * (1 - ss(0.44, 0.5, p)) * d * 0.55 : 0;
      earth.root.position.set(sx * dist * 0.9, sy, 0);
      camA.position.set(0, 0, d); camA.lookAt(0, 0, 0);
      const l0 = ss(0.115, 0.255, p), l1 = ss(0.3, 0.44, p);
      earth.setLegs(l0, l1, p < 0.1 ? null : p < 0.28 ? { leg: 0, t: l0 } : { leg: 1, t: l1 });
      earth.setClouds(p * 0.015);
      renderer.render(sceneA, camA);
      const pts = earth.project(camA, W, H);
      const labelOn = 1 - ss(0.44, 0.48, p);
      for (const pt of pts) {
        const el = labels.get(pt.id)!;
        const show = pt.visible && labelOn > 0.01 && p > 0.03;
        el.style.opacity = show ? String(labelOn) : "0";
        // Near the right edge the name sits to the left of its dot instead.
        const w = labelW.get(pt.id) ?? 0;
        const flip = pt.x + w > W - 12;
        el.classList.toggle("is-flipped", flip);
        el.style.transform = `translate3d(${(flip ? pt.x - w : pt.x).toFixed(1)}px, ${pt.y.toFixed(1)}px, 0)`;
      }
      if (!upgraded && p > 0.02) { upgraded = true; earth.upgrade(loader, base, () => { dirty = true; schedule(); }); }
    } else {
      for (const el of labels.values()) el.style.opacity = "0";
      // Close-up: q runs 0..1 across the exterior shots
      const q = ss(0.5, 0.86, p);
      const roll = lerp(-0.42, -0.08, ss(0.0, 0.7, q));
      bank.rotation.set(roll, 0, lerp(0.05, 0.02, q));
      deckMat.uniforms.uOff.value.set(p * 9.0, 0.6);
      const inside = p > 0.865;
      aircraft.visible = !inside;
      if (!inside) {
        // three moves: rear quarter → alongside → on the cockpit window
        const A = new THREE.Vector3(-8.5, 1.6, 6.5), B = new THREE.Vector3(-0.6, 0.55, narrow ? 6.2 : 4.4), C = new THREE.Vector3(1.85, 0.16, 0.62);
        const tA = ss(0, 0.45, q), tB = ss(0.45, 1, q);
        const pos = A.clone().lerp(B, tA).lerp(C, tB);
        const look = new THREE.Vector3(-0.4, 0, 0).lerp(new THREE.Vector3(0.6, 0, 0), tA).lerp(winLocal.clone().applyEuler(bank.rotation), tB);
        camB.position.copy(pos); camB.up.set(0, 1, 0); camB.lookAt(look);
        camB.fov = lerp(30, 34, tB) * (narrow ? 1.6 : 1); camB.updateProjectionMatrix();
      } else {
        // Inside, in the captain's seat: start close to the glass looking out,
        // then settle back as the displays power up and the sun lands on the panel.
        const c = ss(0.865, 0.97, p);
        eye.set(1.62, 0.1, 0);
        camB.position.set(lerp(1.645, 1.618, c), lerp(0.1, 0.102, c), lerp(0.004, 0, c));
        camB.up.set(0, 1, 0);
        camB.lookAt(12, lerp(0.25, narrow ? -7.4 : -2.9, c), lerp(1.4, narrow ? 1.6 : 1.4, c));
        camB.fov = narrow ? lerp(70, 80, c) : lerp(50, 58, c); camB.updateProjectionMatrix();
        deck.update(eye, c, true);
      }
      if (!inside) deck.update(eye, 0, false);
      sunLight.intensity = inside ? 0 : 3.2; fill.intensity = inside ? 0.12 : 1.15; hemi.intensity = inside ? 0.28 : 0.6;
      sceneB.environmentIntensity = inside ? 0.18 : 0.55;
      renderer.render(sceneB, camB);
      // Iris on the cockpit side window (match cut)
      const w = winLocal.clone().applyEuler(bank.rotation).project(camB);
      const ix = (w.x * 0.5 + 0.5) * W, iy = (-w.y * 0.5 + 0.5) * H;
      const close = ss(0.8, 0.865, p), open = ss(0.865, 0.905, p);
      const maxR = Math.hypot(W, H);
      const r = inside ? 0 : lerp(maxR, 0, close);
      iris.style.setProperty("--ix", `${ix.toFixed(0)}px`); iris.style.setProperty("--iy", `${iy.toFixed(0)}px`);
      iris.style.setProperty("--ir", `${r.toFixed(0)}px`);
      iris.style.opacity = inside ? String(1 - open) : close > 0 ? "1" : "0";
      cockpit.style.opacity = String(open);
      cockpit.style.transform = `scale(${lerp(1.18, 1, open).toFixed(4)})`;
      cockpit.style.visibility = open < 0.01 ? "hidden" : "visible";
      cockpit.toggleAttribute("inert", open < 0.5);
    }
    const fl = ss(0.44, 0.495, p) * (1 - ss(0.505, 0.55, p));
    flash.style.opacity = String(fl);
    caption.style.opacity = String(ss(0.52, 0.56, p) * (1 - ss(0.76, 0.8, p)));
    onFrame?.(p);
    if (spinning()) schedule(); else last = 0;
  }

  const ro = new ResizeObserver(size); ro.observe(stage);
  addEventListener("scroll", schedule, { passive: true });
  document.addEventListener("visibilitychange", schedule);
  // The poster stays up until the textures are in, so the globe never draws black.
  let live = false;
  size();
  const reveal = () => { if (live) return; live = true; dirty = true; frame(); root.classList.add("is-live"); };
  return {
    render: () => { dirty = true; schedule(); },
    ready: reveal,
    destroy: () => {
      ro.disconnect(); removeEventListener("scroll", schedule); document.removeEventListener("visibilitychange", schedule); cancelAnimationFrame(raf);
      for (const sc of [sceneA, sceneB]) sc.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose()); });
      pmrem.dispose(); renderer.dispose(); renderer.forceContextLoss();
      root.classList.remove("is-live");
      for (const el of [title, flash, iris, cockpit, caption, ...cards, ...labels.values()]) { el.removeAttribute("style"); el.removeAttribute("inert"); }
    },
  };
}
