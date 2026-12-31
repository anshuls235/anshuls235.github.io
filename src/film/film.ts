// 01 Departures and 02 At the controls, as one scroll-driven shot list:
// globe wide shot → BLR→DEL → DEL→DXB → cut through cloud → alongside the
// aircraft → iris on the cockpit window → inside, looking out → back between
// the seats → the captain turns his chair and looks round at you.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { Earth } from "./earth";
import type { City } from "./cases";
import { DECK_SVH, OUTSIDE_SVH, progressOf } from "./scroll";
import { buildAircraft } from "./aircraft";
import { buildSky, DUSK, SUN } from "./sky";
import { buildSkyline } from "./skyline";
import { buildFlightDeck, DECK_SUN, type FlightDeck } from "./flightdeck";
import type { Place } from "./countries";

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;
/** The light on the aircraft outside. The flight deck brings its own. */
const OUT = { sun: 7, env: 1.25, exposure: 0.92 };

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

export function mountFilm(root: HTMLElement, cities: City[], base: string, places: Place[], onFrame?: (p: number) => void) {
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
  const earth = new Earth(cities, places, loader, base, aniso, () => { dirty = true; schedule(); });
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
  const { group: skyGroup, off: cloudOff, clouds } = buildSky(Math.min(root.clientWidth, innerHeight) < 700);
  sceneB.add(skyGroup);
  // The aircraft is lit by the sky it flies in: the glow at the sun's side, blue above, warm cloud below.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene(); envScene.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, uniforms: { uSun: { value: SUN.clone() } },
    vertexShader: `varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform vec3 uSun; varying vec3 vD; void main(){ vec3 d = normalize(vD); float s = max(dot(d, uSun), 0.);
      vec3 sky = mix(vec3(.62, .43, .36), vec3(.16, .25, .40), pow(smoothstep(-.02, .75, d.y), .6)); sky = mix(sky, vec3(1.9, .92, .42), pow(s, 3.) * smoothstep(.55, 0., d.y)) + vec3(6., 3.4, 1.6) * pow(s, 60.);
      vec3 cloud = mix(vec3(.34, .27, .30), vec3(1.15, .62, .38), pow(s, 2.)); gl_FragColor = vec4(mix(cloud, sky, smoothstep(-.10, .02, d.y)), 1.); }`,
  })));
  const envOut = pmrem.fromScene(envScene, 0.01).texture, envRoom = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  sceneB.environment = envOut;
  const sunLight = new THREE.DirectionalLight("#ffb274", OUT.sun); sunLight.position.copy(SUN).multiplyScalar(10);
  sunLight.castShadow = true; sunLight.shadow.mapSize.set(1024, 1024); sunLight.shadow.bias = -0.0004; sunLight.shadow.normalBias = 0.012;
  { const c = sunLight.shadow.camera; c.left = c.bottom = -2.5; c.right = c.top = 2.5; c.near = 1; c.far = 20; }
  sceneB.add(sunLight);
  // The flight deck loads once the trip is under way, so the globe never waits for it.
  // Tests open the page with ?probe and read every head angle that was drawn.
  const probe = new URLSearchParams(location.search).has("probe") ? ((window as unknown as { __head: { angles: number[]; q: number[] } }).__head = { angles: [] as number[], q: [] as number[] }) : null;
  let deck: FlightDeck | null = null, warmed = false;
  const city = { at: null as ReturnType<typeof buildSkyline> | null };
  const sunOutside = SUN.clone(), sunInside = new THREE.Vector3(-DECK_SUN.z, DECK_SUN.y, DECK_SUN.x);
  function loadDeck() {
    if (deck) return;
    const small = Math.min(W, H) < 700 || (navigator as { deviceMemory?: number }).deviceMemory === 4;
    deck = buildFlightDeck(base, small, () => {
      if (deck?.ready && !warmed) { warmed = true; deck.group.visible = true; renderer.compile(sceneB, camB); deck.hide(); }
      dirty = true; schedule();
    });
    sceneB.add(deck.group, ...deck.lights);
    city.at = buildSkyline(base, () => { renderer.compile(sceneB, camB); dirty = true; schedule(); });
    sceneB.add(city.at.group);
  }
  const aircraft = buildAircraft(aniso);
  const bank = new THREE.Group(); bank.add(aircraft); sceneB.add(bank);
  aircraft.traverse((o) => { o.castShadow = o.receiveShadow = true; });

  const labels = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>("[data-label]").forEach((el) => labels.set(el.dataset.label!, el));
  const cards = [...root.querySelectorAll<HTMLElement>("[data-card]")];
  const title = root.querySelector<HTMLElement>(".film-title")!;
  const flash = root.querySelector<HTMLElement>(".film-flash")!;
  const iris = root.querySelector<HTMLElement>(".film-iris")!;
  const cockpit = root.querySelector<HTMLElement>(".cockpit")!;
  const caption = root.querySelector<HTMLElement>(".film-caption")!;
  const tags = [...root.querySelectorAll<HTMLElement>(".globe-tag")];
  let tagW: number[] = [], titleBox = { right: 0, bottom: 0 };

  let W = 1, H = 1, p = -1, raw = -1, dirty = true, raf = 0, upgraded = false;
  // Label widths, read once per resize so the frame loop never forces layout.
  const labelW = new Map<string, number>();
  const size = () => {
    const r = stage.getBoundingClientRect(); W = Math.round(r.width); H = Math.round(r.height);
    for (const [id, el] of labels) labelW.set(id, el.offsetWidth);
    tagW = tags.map((el) => el.offsetWidth);
    const t = title.getBoundingClientRect();
    titleBox = { right: t.right - r.left, bottom: t.bottom - r.top };
    renderer.setSize(W, H, false);
    camA.aspect = camB.aspect = W / H; camA.updateProjectionMatrix(); camB.updateProjectionMatrix();
    dirty = true; schedule();
  };
  const progress = () => progressOf(root);
  const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
  // While he sits there he breathes, blinks and looks about: about 30 drawings a
  // second, only on screen, and none on a device that can't keep that up.
  let onScreen = true, beat = 0, drawnAt = 0, slow = 0, fence: WebGLSync | null = null;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const seen = new IntersectionObserver((es) => { onScreen = es[es.length - 1].isIntersecting; if (onScreen) schedule(); }); seen.observe(stage);
  const unfence = () => { if (fence) { gl.deleteSync(fence); fence = null; } };
  const keepAlive = () => {
    if (beat || !deck?.alive || !onScreen || document.hidden) return;
    // The next drawing waits until the graphics chip has finished this one.
    unfence(); fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); drawnAt = performance.now();
    const wait = () => {
      beat = 0;
      const done = !fence || gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED, took = performance.now() - drawnAt;
      if (!done && took < 400) { beat = window.setTimeout(wait, 12); return; }
      slow = Math.max(0, slow + (took >= 400 ? 6 : took > 75 ? 1 : -1));
      if (slow > 11) deck?.rest();
      unfence(); dirty = true; schedule();
    };
    beat = window.setTimeout(wait, 26);
  };

  // On the poster frame the Earth turns on its tilted axis, west to east, and the
  // sunlight swings with the seasons as it goes round the Sun. It only moves
  // while that frame is on screen and the tab is visible; the first scroll
  // eases it back to the route.
  const DAY_S = 36, YEAR_S = 96, AXIS = 23.44;
  let turn = 0, year = 0, last = 0, clock = 0, liveAt = 0;

  // The opening shot frames the whole Earth: beside the title on wide screens,
  // under it on phones. Returns the camera distance and where the globe sits.
  const T16 = Math.tan((16 * Math.PI) / 180);
  function openShot(narrow: boolean) {
    let R: number, cx: number, cy: number;
    if (!narrow) {
      R = Math.min(H * 0.41, W * 0.27);
      cx = Math.max(W * 0.69, titleBox.right + R + 28);
      if (cx + R > W - 20) { R = Math.max(H * 0.26, (W - 20 - titleBox.right - 28) / 2); cx = W - 20 - R; }
      cy = H * 0.54;
    } else {
      const room = H - titleBox.bottom - 28;
      R = Math.min(W * 0.46, room * 0.47);
      cx = W / 2; cy = Math.min(H - R - 18, titleBox.bottom + 22 + R + (room - 2 * R) * 0.5);
    }
    const k = (R / (H / 2)) * T16, d = Math.sqrt(1 + 1 / (k * k)), hh = d * T16;
    return { d, x: ((cx - W / 2) / (H / 2)) * hh, y: (-(cy - H / 2) / (H / 2)) * hh };
  }
  const openSun = new THREE.Vector3();
  const spinning = () => live && !document.hidden && p < 0.06;

  const winLocal = new THREE.Vector3(1.6, 0.075, 0.185);
  const eye = new THREE.Vector3(1.62, 0.1, 0);
  // Country names follow the globe as it turns. A name shows once its country
  // faces you, and gives way to a name already placed rather than overlap it.
  const placed: number[][] = [];
  function placeTags(on: number) {
    if (on <= 0.001) { for (const el of tags) if (el.style.opacity !== "0") el.style.opacity = "0"; return; }
    const pts = earth.places(camA, W, H);
    const order = pts.map((_, i) => i).sort((a, b) => (places[b].home ? 1 : 0) - (places[a].home ? 1 : 0) || pts[b].facing - pts[a].facing);
    placed.length = 0;
    for (const i of order) {
      const pt = pts[i], el = tags[i], w = tagW[i] ?? 80;
      const a = ss(0.28, 0.55, pt.facing) * on;
      const box = [pt.x - 10, pt.y - 11, pt.x - 10 + w, pt.y + 11];
      const clash = placed.some((b) => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      const show = a > 0.02 && !clash && box[1] > 64 && box[2] < W - 4 && box[3] < H - 4;
      if (show) placed.push(box);
      el.style.opacity = show ? a.toFixed(3) : "0";
      if (show) el.style.transform = `translate3d(${(pt.x - 9).toFixed(1)}px, ${(pt.y - 9).toFixed(1)}px, 0)`;
    }
  }

  function frame() {
    raf = 0;
    const np = progress();
    const now = performance.now();
    const free = 1 - ss(0.0, 0.06, (np * (OUTSIDE_SVH + DECK_SVH)) / 1000);
    if (free >= 0.999 && live && !document.hidden) {
      const dt = last ? Math.min(0.1, (now - last) / 1000) : 0;
      turn = (turn + (dt * 360) / DAY_S) % 360;
      clock += dt;
      year = (year + dt / YEAR_S) % 1;
      dirty = true;
    }
    last = now;
    // A picture that arrives while the film is scrolled away waits: the observer above draws it on the way back.
    if (np === raw && (!dirty || !onScreen)) return;
    // The outside keeps its own 0..0.865 clock; past that q runs 0..1 on the flight deck.
    const svh = np * (OUTSIDE_SVH + DECK_SVH), q01 = Math.min(1, Math.max(0, (svh - OUTSIDE_SVH) / DECK_SVH));
    raw = np; p = svh <= OUTSIDE_SVH ? svh / 1000 : 0.8651 + q01 * 0.1349; dirty = false;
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
      // On the opening shot the sun sits over the viewer's shoulder, so the face
      // turned toward you is in daylight, and still drifts with the seasons.
      if (free > 0) {
        openSun.set(-0.62 + season * 0.1, 0.38 + Math.sin((season * AXIS * Math.PI) / 180) * 0.5, 0.69).normalize();
        const base = new THREE.Vector3().copy(earth.sun).applyAxisAngle(new THREE.Vector3(0, 1, 0), (season * 18 * free * Math.PI) / 180);
        earth.setSunVec(base.lerp(openSun, free));
      }
      const aspect = W / H;
      const sx = narrow ? 0 : shift;
      // On portrait screens, pull back so the region fits the width, and sit the
      // globe high above the chapter cards.
      const dK = dist * (narrow ? Math.min(1.9, Math.max(1, 0.78 / aspect)) : 1);
      const syK = narrow ? lerp(-0.42, 0.1, ss(0.02, 0.08, p)) * (1 - ss(0.44, 0.5, p)) * dK * 0.55 : 0;
      const o = openShot(narrow), k = ss(0.0, 0.09, p);
      const d = lerp(o.d, dK, k);
      earth.root.position.set(lerp(o.x, sx * dist * 0.9, k), lerp(o.y, syK, k), 0);
      camA.position.set(0, 0, d); camA.lookAt(0, 0, 0);
      const grow = liveAt ? Math.min(1, (now - liveAt) / 2600) : 0;
      earth.setTrips(free, grow, clock);
      const l0 = ss(0.115, 0.255, p), l1 = ss(0.3, 0.44, p);
      earth.setLegs(l0, l1, p < 0.1 ? null : p < 0.28 ? { leg: 0, t: l0 } : { leg: 1, t: l1 });
      earth.setClouds(p * 0.015);
      earth.drawMarks(renderer);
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
      placeTags(free * ss(0.25, 0.75, grow));
      if (p > 0.08) loadDeck();
      if (!upgraded && p > 0.02) { upgraded = true; earth.upgrade(loader, base, () => { dirty = true; schedule(); }); }
    } else {
      loadDeck();
      for (const el of labels.values()) el.style.opacity = "0";
      placeTags(0);
      // Close-up: q runs 0..1 across the exterior shots
      const q = ss(0.5, 0.86, p);
      const roll = lerp(-0.42, -0.08, ss(0.0, 0.7, q));
      bank.rotation.set(roll, 0, lerp(0.05, 0.02, q));
      cloudOff.value.set(p * 150, 20);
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
        // Inside: the deck owns the camera from here.
        eye.set(1.62, 0.1, 0);
        const busy = deck?.update(q01, camB, W / H, eye);
        if (probe) { const a = deck?.headAngle(); if (a != null) { probe.angles.push(a); probe.q.push(q01); } }
        if (busy) { dirty = true; schedule(); } else keepAlive();
      }
      if (!inside) deck?.hide();
      if (inside) city.at?.place(640, 70, 1.9); else city.at?.place(138, -350, 1.9);
      // From the flight deck most of the sky is behind the room: draw it last, so it costs only the panes.
      skyGroup.children.forEach((o, i) => { o.renderOrder = inside ? 6 - i : i - 1; });
      if (city.at) city.at.group.children.forEach((o) => o.traverse((m) => { m.renderOrder = inside ? 4 : 0; }));
      SUN.copy(inside ? sunInside : sunOutside); DUSK.value = inside ? 1 : 0.62;
      sunLight.visible = !inside; renderer.toneMappingExposure = inside ? 1 : OUT.exposure;
      sceneB.environment = inside ? envRoom : envOut; sceneB.environmentIntensity = inside ? 0.14 : OUT.env;
      camB.updateMatrixWorld(); clouds.draw(renderer, camB, W, H, inside);
      renderer.render(sceneB, camB);
      // Iris on the cockpit side window (match cut)
      const w = winLocal.clone().applyEuler(bank.rotation).project(camB);
      const ix = (w.x * 0.5 + 0.5) * W, iy = (-w.y * 0.5 + 0.5) * H;
      const close = ss(0.8, 0.865, p), open = deck?.ready ? ss(0, 0.1, q01) : 0, copy = ss(0.62, 0.76, q01);
      const maxR = Math.hypot(W, H);
      const r = inside ? 0 : lerp(maxR, 0, close);
      iris.style.setProperty("--ix", `${ix.toFixed(0)}px`); iris.style.setProperty("--iy", `${iy.toFixed(0)}px`);
      iris.style.setProperty("--ir", `${r.toFixed(0)}px`);
      iris.style.opacity = inside ? String(1 - open) : close > 0 ? "1" : "0";
      cockpit.style.opacity = String(copy);
      cockpit.style.transform = `translate3d(0, ${((1 - copy) * 26).toFixed(1)}px, 0)`;
      cockpit.style.visibility = copy < 0.01 ? "hidden" : "visible";
      cockpit.toggleAttribute("inert", copy < 0.5);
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
  // On the flight deck he looks where you point, and winks if you tap him.
  const ndc = (ev: PointerEvent) => { const r = stage.getBoundingClientRect(); return [((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2] as const; };
  const onMove = (ev: PointerEvent) => { if (p > 0.95 && ev.pointerType === "mouse") { const [x, y] = ndc(ev); deck?.point(x, y, true); } };
  const onLeave = () => { if (p > 0.95) deck?.point(0, 0, false); };
  const onTap = (ev: MouseEvent) => { if (p > 0.95 && !(ev.target as Element).closest("a,button,.cockpit-panel")) { const [x, y] = ndc(ev as PointerEvent); deck?.tap(x, y, camB); } };
  stage.addEventListener("pointermove", onMove, { passive: true });
  stage.addEventListener("pointerleave", onLeave);
  stage.addEventListener("click", onTap);
  // The poster stays up until the textures are in, so the globe never draws black.
  let live = false;
  size();
  const reveal = () => { if (live) return; live = true; liveAt = performance.now(); dirty = true; frame(); root.classList.add("is-live"); };
  return {
    render: () => { dirty = true; schedule(); },
    ready: reveal,
    destroy: () => {
      ro.disconnect(); seen.disconnect(); clearTimeout(beat); unfence(); removeEventListener("scroll", schedule); stage.removeEventListener("pointermove", onMove); stage.removeEventListener("pointerleave", onLeave); stage.removeEventListener("click", onTap); SUN.copy(sunOutside); document.removeEventListener("visibilitychange", schedule); cancelAnimationFrame(raf);
      for (const sc of [sceneA, sceneB]) sc.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); const mat = m.material as THREE.Material | THREE.Material[] | undefined; (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose()); });
      pmrem.dispose(); clouds.dispose(); renderer.dispose(); renderer.forceContextLoss();
      root.classList.remove("is-live");
      for (const el of [title, flash, iris, cockpit, caption, ...cards, ...labels.values(), ...tags]) { el.removeAttribute("style"); el.removeAttribute("inert"); }
    },
  };
}
