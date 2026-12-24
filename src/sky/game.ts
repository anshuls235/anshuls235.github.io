// The last chapter's stage: the paper plane glides over a real city. Hands off,
// an autopilot hops between thermals. Take the controls and it is a game:
// beat the clock by flying through an endless course of rings threaded between
// the towers, and circle up through the climb rings over the thermals.
import * as THREE from "three";
import { createWorld, createGlider, cityWind, type Glider, type WindField } from "./glider";
import { BREEZE, prepareCity, type City, type CityId, type CityIndex } from "./citydata";
import { loadGround } from "./ground";
import { buildWorld, createBursts, createContrails, paperPlane, printPlane, type BuiltWorld } from "./world3d";
import { autopilot, assist, landingBrakes, launchPoint, launchSpots, type LaunchSpot, type PilotState } from "./pilot";
import { crossing, exitOf, nextGate, reachable, seeded, START_TIME, type Gate, type PickupKind } from "./course";
import { createSound, type Sound } from "./sound";
import { createMinimap, type MapState } from "./minimap";
import { skylineRoofs } from "./skyline";
import { breezeFrom, cityClock, compass, liveWeather, skyFor, SKY_PICKS, type SkyPick, type SkyState, type Weather } from "./skytime";
import { createWindLines } from "./windlines";
import { approachGates, along, gradeTouch, HEADWIND, onPad, padCredit, pathAt, PADS, padStart, type Pad, type Touch } from "./landing";
import { createLife, type Life } from "./life";
import { createPhotos, savePostcard } from "./photos";
import { gustAt, planGusts, seededBreeze, shear, windSide, type Gust } from "./wind";
import { atStop, DAILY_RINGS, dailySeed, decodeGhost, encodeGhost, formatDelta, formatTime, ghostAt, GHOST_HZ, MISS_PENALTY, missionsFor, missionStart, missionStops, ORB_CREDIT, parseShare, parTime, recordFrame, RUN_LIMIT, runKey, shareLink, utcDay, hashSeed, type Ghost, type Mission, type Place, type RunKind } from "./runs";

export interface SkyOptions {
  base: string;
}
export interface SkyControls {
  sync(): void;
  setCity(id: CityId): void;
  destroy(): void;
}

const STEP = 1 / 120;
const IDS: CityId[] = ["bengaluru", "delhi", "dubai"];
const COUNTDOWN = 3;
/** A gold ring pays its bonus only when crossed at least this fast (boost gets you there). */
const SPEED_RING_KMH = 110;
/** Seconds between rings before the combo multiplier lapses. */
const COMBO_WINDOW = 14;
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function stored(key: string, value?: number) {
  try {
    if (value === undefined) return Number(localStorage.getItem(key)) || 0;
    localStorage.setItem(key, String(Math.round(value)));
  } catch {
    /* Best scores are a nicety; private windows can refuse storage. */
  }
  return value ?? 0;
}

const PICKUP_COLOURS: Record<PickupKind, number> = { boost: 0xffb02e, lift: 0x7cf0b8, time: 0x8fb4ff };
/** A glowing orb to collect: boost (amber), updraft (mint), time (blue). */
function pickupMesh(kind: PickupKind) {
  const group = new THREE.Group();
  const core = new THREE.Mesh(new THREE.IcosahedronGeometry(2.6, 1), new THREE.MeshBasicMaterial({ color: PICKUP_COLOURS[kind], fog: false }));
  const halo = new THREE.Mesh(new THREE.IcosahedronGeometry(4.6, 1), new THREE.MeshBasicMaterial({ color: PICKUP_COLOURS[kind], transparent: true, opacity: 0.28, wireframe: true, fog: false }));
  group.add(core, halo);
  return group;
}
const disposeGroup = (o: THREE.Object3D) =>
  o.traverse((c) => {
    if (c instanceof THREE.Mesh) {
      c.geometry.dispose();
      (c.material as THREE.Material).dispose();
    }
  });

/** A ring to fly through: a bright core, a soft glow around it, and a faint film across it. */
function gateMesh(gate: Gate) {
  const climb = gate.kind === "climb";
  // Orange: fly through. Mint: climb or lift (an updraft). Gold: a speed ring.
  const colour = climb || gate.kind === "lift" ? 0x7cf0b8 : gate.kind === "speed" ? 0xffc83a : 0xff5a26;
  const tube = climb ? 2.2 : gate.kind === "ring" ? 1.2 : 1.6;
  const core = new THREE.Mesh(
    new THREE.TorusGeometry(gate.radius, tube, 12, climb ? 96 : 64),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.95, toneMapped: false }),
  );
  const glow = new THREE.Mesh(
    new THREE.TorusGeometry(gate.radius, tube * 3.2, 10, climb ? 96 : 64),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
  const film = new THREE.Mesh(
    new THREE.CircleGeometry(gate.radius - tube, 48),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }),
  );
  core.add(glow, film);
  core.position.set(gate.x, gate.y, gate.z);
  core.lookAt(gate.x + gate.nx, gate.y + gate.ny, gate.z + gate.nz);
  return core;
}

/** A landing mark: painted rings on the deck and a tall soft beam that shows it from far off. */
function padMesh(pad: Pad, deck: number) {
  const group = new THREE.Group();
  const paint = (inner: number, outer: number, opacity: number, color = 0xffffff) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(inner, outer, 56), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    m.rotation.x = -Math.PI / 2;
    return m;
  };
  const r = pad.radius;
  group.add(paint(0, r * 0.12, 0.95, 0xff5a26), paint(r * 0.32, r * 0.4, 0.85), paint(r * 0.62, r * 0.7, 0.7), paint(r * 0.93, r, 0.95, 0x7cf0b8));
  if (pad.long) {
    const lane = paint(r * 0.94, r, 0.6, 0x7cf0b8);
    lane.scale.y = pad.long;
    lane.rotation.z = -pad.heading;
    group.add(lane);
  }
  const height = 260;
  const beamGeo = new THREE.CylinderGeometry(r * 0.5, r * 0.96, height, 40, 1, true);
  const alpha = new Float32Array(beamGeo.attributes.position.count * 4);
  for (let i = 0; i < alpha.length / 4; i++) alpha.set([0.49, 0.94, 0.72, beamGeo.attributes.position.getY(i) > 0 ? 0 : 0.3], i * 4);
  beamGeo.setAttribute("color", new THREE.BufferAttribute(alpha, 4));
  const beam = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
  beam.position.y = height / 2;
  beam.name = "beam";
  group.add(beam);
  group.position.set(pad.x, deck + 0.35, pad.z);
  return group;
}

/** Cities are fetched and prepared once per page, whoever asks first. */
const cities = new Map<CityId, Promise<City>>();
function loadCity(base: string, id: CityId) {
  if (!cities.has(id))
    cities.set(
      id,
      Promise.all([
        fetch(`${base}assets/sky/${id}/index.json`),
        loadGround(base, id),
        fetch(`${base}assets/sky/${id}/bridges.bin`)
          .then((r) => (r.ok ? r.arrayBuffer() : null))
          .catch(() => null),
      ]).then(async ([response, ground, bridges]) => {
        if (!response.ok) throw new Error(`City ${id} unavailable`);
        return prepareCity((await response.json()) as CityIndex, ground, bridges);
      }),
    );
  const pending = cities.get(id)!;
  pending.catch(() => cities.delete(id));
  return pending;
}

export function initSky(root: HTMLElement, options: SkyOptions): SkyControls | null {
  const canvas = root.querySelector<HTMLCanvasElement>("[data-sky-canvas]");
  if (!canvas) return null;
  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  } catch {
    root.classList.add("is-unsupported");
    return null;
  }
  // Error checks make three.js compile every shader synchronously; skip them.
  // `?skydebug` turns them back on (and exposes renderer stats) while working on the look.
  const debug = new URLSearchParams(location.search).has("skydebug");
  renderer.debug.checkShaderErrors = debug;
  const fixedRes = new URLSearchParams(location.search).has("fixedres");
  const small = matchMedia("(max-width: 700px)").matches;
  const gl = renderer.getContext();
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const software = /swiftshader|llvmpipe|software/i.test(String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ""));
  // 2: shadows, reflective water and bloom; 1: none of those; 0: low resolution at 30 fps.
  const forcedRaw = debug ? new URLSearchParams(location.search).get("skyquality") : null;
  const forced = forcedRaw === null ? NaN : Number(forcedRaw);
  const quality = forced >= 0 && forced <= 2 ? forced : software ? 0 : small ? 1 : 2;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.5;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  // While the page scrolls past, the city renders lighter; full quality is for playing.
  let mode: "attract" | "play" = "attract";
  // Resolution is picked at entry, and once during flight preparation.
  // It never reallocates buffers because of a slow frame during gameplay.
  let baseRatio = 1;
  let renderScale = 1;
  /** Never below one render pixel per CSS pixel (unless software rendering). */
  const applyRatio = () => renderer.setPixelRatio(software ? baseRatio * renderScale : Math.max(Math.min(1, devicePixelRatio || 1), baseRatio * renderScale));
  let grabs = 0;
  let compiling = false; // a new city's shaders are compiling
  let preparingFlight = false; // a flight is loading behind the progress bar
  let built: BuiltWorld | null = null;
  const effective = () => (mode === "play" ? quality : Math.min(quality, 1));
  // The city's sky: live by default (the real sun over the city now, and its
  // weather), or a morning, afternoon, evening or night the visitor picks, remembered.
  const savedPick = stored("sky-pick");
  let pick: SkyPick = savedPick >= 1 && savedPick <= SKY_PICKS.length ? SKY_PICKS[savedPick - 1] : "live";
  let weather: Weather | null = null;
  const firstCity: CityId = IDS.includes(root.dataset.city as CityId) ? (root.dataset.city as CityId) : "dubai";
  let sky: SkyState = skyFor(pick, firstCity, null);
  let night = sky.night;
  const applyQuality = () => {
    const q = effective();
    // In play, phones get 2× (below that the city's thin lines, window bands, roads
    // and edges, alias and crawl on their dense screens) and desktops up to 1.75×.
    // Behind the page's text the city is softer and lighter: 1.25×.
    const maxDpr = mode === "play" ? (small ? 2 : 1.75) : 1.25;
    baseRatio = q === 0 ? 0.5 : Math.min(devicePixelRatio || 1, maxDpr);
    applyRatio();
    // Real sun shadows, building on building, when the machine can afford them.
    // At night the moon casts nothing worth the cost; that budget goes to the glow of the lights.
    renderer.shadowMap.enabled = q >= 2 && !night;
    if (built) built.sun.castShadow = renderer.shadowMap.enabled;
    built?.setQuality(q);
  };
  applyQuality();

  const scene = new THREE.Scene();
  if (debug) Object.assign(window, { skyRenderer: renderer, skyScene: scene });
  // A 4 m near plane: four times the depth precision of 1 m, so distant surfaces never fight.
  const camera = new THREE.PerspectiveCamera(62, 1, 4, 26000);
  // Debug only: a fixed viewpoint for comparing the look (`skyDebug.view`).
  let pin: { pos: THREE.Vector3; look: THREE.Vector3; fov: number } | null = null;
  const plane = paperPlane();
  printPlane(plane, renderer.capabilities.getMaxAnisotropy());
  scene.add(plane);
  const q = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector);
  const hud = new Map(Array.from(root.querySelectorAll<HTMLElement>("[data-hud]"), el => [el.dataset.hud, el]));
  let viewWidth = root.clientWidth;
  let viewHeight = root.clientHeight;
  const status = q("[data-sky-status]");
  const over = q("[data-sky-over]");
  const count = q("[data-sky-count]");
  const bonus = q("[data-sky-bonus]");
  const pointer = q("[data-sky-pointer]");
  const pointerDistance = q("[data-sky-pointer-distance]");
  const soundButton = q<HTMLButtonElement>("[data-sky-sound]");
  const meter = q("[data-sky-meter]");
  const coach = q("[data-sky-coach]");
  const boostRing = q("[data-sky-boost]");
  const streakUnit = hud.get("rings")?.nextElementSibling;
  const windBadge = q("[data-sky-wind]");
  const windArrow = q<HTMLElement>("[data-sky-wind-arrow]");
  const windSpeed = q("[data-sky-wind-speed]");
  const windSideLabel = q("[data-sky-wind-side]");
  let windTurn = 0; // the arrow's angle, unwrapped so it never spins the long way round
  let streak = 0;
  let flightStreak = 0;
  let bestStreak = 0;
  let streakTarget = 3;

  // Smooth tapering ribbon contrails from the wing tips
  const contrails = createContrails(96);
  scene.add(contrails.group);
  // Streaks that drift with the wind around the plane while you fly.
  const windLines = createWindLines(scene);
  const stillMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const bursts = createBursts();
  scene.add(bursts.points);
  let kick = 0; // a brief widening of the view when a ring is threaded
  // Postcards: fly close past a landmark to stamp it. A flight's stamps, and
  // every landmark ever stamped in this browser (the passport), per city.
  const stamped = new Set<string>();
  let labels: { name: string; sprite: THREE.Sprite }[] = [];
  type Spot = { name: string; x: number; z: number; height: number; radius: number };
  let spots: Spot[] = [];
  let labelTick = 0;
  let labelsDirty = true;
  const tagNdc = new THREE.Vector3();

  let world = createWorld();
  let glider: Glider = createGlider(world);
  let city: City | null = null;
  let assisted = true;
  let crashed = 0;
  const pilotState: PilotState = { leg: 0, climbing: false };
  let distance = 0;
  let ringsPassed = 0;
  let clock = START_TIME;
  let countdown = 0;
  let flightTime = 0;
  let visible = false;
  let frame = 0;
  let last = 0;
  let acc = 0;
  let elapsed = 0;
  let building = 0;
  let current: CityId = IDS.includes(root.dataset.city as CityId) ? (root.dataset.city as CityId) : "dubai";
  const keys = new Set<string>();
  const stick = { x: 0, y: 0, active: false, ox: 0, oy: 0 };
  const aim = { x: 0, y: 0, on: false };
  const input = { roll: 0, pitch: 0 };
  let sound: Sound | null = null;
  let muted = stored("sky-muted") === 1;

  // Boost, combos, near-miss skims and updrafts
  let boost = 1; // 0…1 of the booster's charge (a full tank lasts ~7 s)
  let boosting = false;
  let lowTime = 0;
  let gust = 0; // seconds of updraft left
  let combo = 0;
  let comboTimer = 0;
  let ringPoints = 0;
  let skimCooldown = 0;
  let skimTick = 0;
  const BOOST_THRUST = 430; // newtons at low speed, tapering to nothing near 240 km/h
  const BOOST_KICK = 6; // m/s added along the nose the moment the booster lights
  let emptyNagAt = -10;
  const multiplier = () => Math.min(5, 1 + Math.floor(combo / 3));

  // The course
  let gates: { gate: Gate; mesh: THREE.Mesh; orb: THREE.Group | null}[] = [];
  let tail = { x: 0, y: 0, z: 0, heading: 0 };
  let tailFrom = { x: 0, z: 0 };
  let rand = seeded(1);
  // A start the reader picked on the city map: kept for "Fly again" until the city changes.
  let chosenStart: { x: number; z: number; name: string } | null = null;

  // Timed runs (runs.ts): the daily route, the same twelve rings for everyone in a
  // city today, and landmark missions, short tours with photo stops. Both race a
  // stopwatch and the player's own best run, which flies along as a ghost.
  interface Run {
    kind: RunKind;
    key: string;
    seed: number;
    mission: Mission | null;
    stops: Place[];
    /** The next photo stop. */
    stop: number;
    /** Daily rings laid out so far, and rings dealt with (flown or missed). */
    made: number;
    done: number;
    missed: number;
    /** Seconds added (misses) or taken off (orbs, mission rings). */
    penalty: number;
    splits: number[];
    frames: number[];
    ghost: Ghost | null;
    par: number;
    finished: boolean;
    /** Set at the finish: the best time before this run (0 if none), and whether this run beat it. */
    before: number;
    record: boolean;
    /** A landing mission's pad and the height of its deck, and how the touchdown went. */
    pad: Pad | null;
    deck: number;
    touch: (Touch & { distance: number }) | null;
  }
  const freeRun = (): Run => ({ kind: "free", key: "", seed: 0, mission: null, stops: [], stop: 0, made: 0, done: 0, missed: 0, penalty: 0, splits: [], frames: [], ghost: null, par: 0, finished: false, before: 0, record: false, pad: null, deck: 0, touch: null });
  let run: Run = freeRun();
  let runChoice: { kind: RunKind; mission?: string } = { kind: "free" };
  let padMark: THREE.Group | null = null;
  /** Rolling to a stop after a good touchdown. */
  let rollout: { t: number; vx: number; vz: number; drag: number; touch: Touch; pad: boolean } | null = null;
  let landed: Touch | null = null; // how a free flight's landing went
  let life: Life | null = null;
  let flockHold = 0;
  let flocksRidden = 0;
  let sprayCooldown = 0;
  const photos = createPhotos();
  /** A photo to take on the next frame, of this place. */
  let snap: { name: string; x: number; y: number; z: number } | null = null;
  const timed = () => run.kind !== "free";
  /** A friend's time on today's route, from a shared link. */
  const friend = parseShare(location.search, utcDay(), IDS);
  let lastSkip = -10;
  let autofly = false; // debug only: the autopilot flies the course
  let warp = 1; // debug only: simulated seconds per real second
  const saved = (key: string, value?: string) => {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch {
      /* private mode or a full store: the run simply is not kept */
    }
    return null;
  };
  // The roofs the daily route is planned on: the whole city's, the same on every device.
  let skyRoof: Promise<((x: number, z: number, radius: number) => number) | null> = Promise.resolve(null);
  let skyRoofNow: ((x: number, z: number, radius: number) => number) | null = null;
  /** The city as the course planner sees it: for the daily route, fixed roofs and the city's usual breeze. */
  const courseCity = (c: City): City => {
    if (run.kind !== "daily" || !skyRoofNow) return c;
    const roofs = skyRoofNow;
    const roofAt = (x: number, z: number, radius: number) => {
      let top = roofs(x, z, radius);
      for (const lm of c.landmarks) if (Math.hypot(x - lm.x, z - lm.z) <= radius + lm.radius) top = Math.max(top, c.groundAt(lm.x, lm.z) + lm.height);
      return top;
    };
    return { ...c, roofAt, breeze: runBreeze(c) ?? { ...BREEZE[c.data.id] } };
  };
  const placesOf = (c: City): Place[] => [...c.landmarks, ...(c.index.postcards ?? [])];
  // The ghost: the same paper plane, see-through and tinted, flying the best run.
  const ghostPlane = paperPlane();
  ghostPlane.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    const m = (mesh.material as THREE.MeshStandardMaterial).clone();
    m.transparent = true;
    m.opacity = 0.55;
    m.depthWrite = false;
    m.color.set(0x7fdfd4);
    m.emissive.set(0x2a8f86);
    m.emissiveIntensity = 0.5;
    mesh.material = m;
    mesh.castShadow = false;
  });
  {
    // A soft teal beacon that stays the same size on screen, so the ghost reads from far away too.
    const dot = document.createElement("canvas");
    dot.width = dot.height = 64;
    const g = dot.getContext("2d")!;
    const fill = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    fill.addColorStop(0, "rgba(220,255,248,0.95)");
    fill.addColorStop(0.35, "rgba(112,255,223,0.55)");
    fill.addColorStop(1, "rgba(112,255,223,0)");
    g.fillStyle = fill;
    g.fillRect(0, 0, 64, 64);
    const beacon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(dot), transparent: true, depthWrite: false, sizeAttenuation: false }));
    beacon.scale.setScalar(0.06);
    beacon.renderOrder = 2;
    ghostPlane.add(beacon);
  }
  ghostPlane.visible = false;
  scene.add(ghostPlane);
  const minimap = createMinimap(root, options.base, (spot) => {
    chosenStart = Number.isFinite(spot.x) ? spot : null;
    relaunch();
    start();
  });
  root.addEventListener("sky-map-closed", () => start());
  root.addEventListener("sky-map-opened", () => {
    keys.clear();
    boostHeld = false;
    stick.active = false;
  });
  const mapState = (): MapState => {
    const p = glider.body.position;
    const v = glider.body.velocity;
    const next = gates[0]?.gate;
    return {
      x: p.x,
      z: p.z,
      heading: Math.atan2(v.x, -v.z),
      next: next ? { x: next.x, z: next.z, climb: next.kind === "climb" } : null,
      landmarks: city?.landmarks ?? [],
      postcards: city?.index.postcards ?? [],
      stamped,
    };
  };

  const say = (text: string) => {
    if (status) status.textContent = text;
  };
  const score = () => ringPoints + Math.round(distance / 10);
  const flash = (text: string, kind: "good" | "bad" | "postcard" = "good") => {
    if (!bonus) return;
    bonus.textContent = text;
    bonus.dataset.kind = kind;
    bonus.classList.remove("is-shown");
    void bonus.offsetWidth;
    bonus.classList.add("is-shown");
  };

  // A few one-time hints, each shown once in this browser, at the moment it helps.
  const coached = new Set<string>(((): string[] => {
    try {
      return JSON.parse(localStorage.getItem("sky-coach") ?? "[]") as string[];
    } catch {
      return [];
    }
  })());
  let coachUntil = 0;
  const touchFirst = matchMedia("(pointer: coarse)").matches;
  const hint = (key: string, text: string, seconds = 4.5, again = false) => {
    if (!coach || (!again && coached.has(key)) || elapsed < coachUntil - 1) return;
    coached.add(key);
    try {
      localStorage.setItem("sky-coach", JSON.stringify([...coached]));
    } catch {
      /* private mode: hints simply show again next time */
    }
    coach.textContent = text;
    coach.classList.add("is-shown");
    coachUntil = elapsed + seconds;
    say(text);
  };

  const cityData = (id: CityId) => loadCity(options.base, id);

  const passportKey = (id: CityId) => `sky-passport-${id}`;
  function passport(id: CityId): string[] {
    try {
      return JSON.parse(localStorage.getItem(passportKey(id)) ?? "[]") as string[];
    } catch {
      return [];
    }
  }
  function addToPassport(id: CityId, name: string) {
    try {
      const all = new Set(passport(id));
      all.add(name);
      localStorage.setItem(passportKey(id), JSON.stringify([...all]));
    } catch {
      /* A private window may refuse; the flight still counts it. */
    }
  }
  /** A floating tag over every landmark not yet stamped on this flight. */
  function buildLabels() {
    labels.forEach(({ sprite }) => {
      scene.remove(sprite);
      sprite.material.map?.dispose();
      sprite.material.dispose();
    });
    labels = [];
    if (!city) return;
    // Every 3D landmark, plus the named places the map knows: tombs, gates, temples, parks, stadiums.
    const seen = new Set<string>();
    spots = [...city.landmarks, ...(city.index.postcards ?? [])].filter((p) => !seen.has(p.name) && seen.add(p.name));
    for (const lm of spots) {
      const c = document.createElement("canvas");
      const g = c.getContext("2d")!;
      const text = lm.name.toUpperCase();
      g.font = "700 30px ui-monospace, Menlo, monospace";
      const w = Math.ceil(g.measureText(text).width) + 64;
      c.width = w;
      c.height = 52;
      g.fillStyle = "#ff4d1c";
      g.fillRect(0, 0, w, 52);
      g.fillStyle = "#0d0f1a";
      g.fillRect(0, 0, 40, 52);
      // A small envelope, drawn: canvas fonts may not carry the glyph.
      g.strokeStyle = "#fffaf0";
      g.lineWidth = 3;
      g.strokeRect(8, 16, 24, 18);
      g.beginPath();
      g.moveTo(8, 16);
      g.lineTo(20, 27);
      g.lineTo(32, 16);
      g.stroke();
      g.fillStyle = "#0d0f1a";
      g.font = "700 30px ui-monospace, Menlo, monospace";
      g.fillText(text, 52, 37);
      const tex = new THREE.CanvasTexture(c);
      tex.colorSpace = THREE.SRGBColorSpace;
      // Drawn over everything: a tag sliced by a tower in front of it looks broken.
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, sizeAttenuation: false, depthTest: false, depthWrite: false, transparent: true, toneMapped: false }));
      sprite.center.set(0.5, 0);
      sprite.scale.set((0.032 * w) / 52, 0.032, 1);
      sprite.position.set(lm.x, Math.min(Math.max(lm.height, 20), 600) + 30, lm.z);
      sprite.renderOrder = 8;
      sprite.visible = false;
      scene.add(sprite);
      labels.push({ name: lm.name, sprite });
    }
  }
  function nearestLandmark(x: number, z: number) {
    let best: { x: number; z: number } | null = null;
    let bestD = 2600;
    for (const lm of city?.landmarks ?? []) {
      const d = Math.hypot(lm.x - x, lm.z - z);
      if (d < bestD && d > 120) {
        bestD = d;
        best = lm;
      }
    }
    return best;
  }
  function nearestUnstamped(x: number, z: number) {
    if (!city) return null;
    let best: { x: number; z: number } | null = null;
    let bestD = 2600;
    for (const lm of spots) {
      if (stamped.has(lm.name)) continue;
      const d = Math.hypot(lm.x - x, lm.z - z);
      if (d < bestD) {
        bestD = d;
        best = { x: lm.x, z: lm.z };
      }
    }
    return best;
  }

  /**
   * The wind field. A daily route or a mission has its own seeded wind, the same
   * for everyone flying it; a free flight has today's real wind under the live
   * sky, or the city's usual breeze.
   */
  let air: WindField = (_p, out) => out.set(0, 0, 0);
  /** This flight's gusts, and the one blowing now (extra wind at 100 m, m/s). */
  let gusts: Gust[] = [];
  let gustNow = { x: 0, z: 0, level: 0 };
  function runBreeze(c: City) {
    if (run.kind === "daily") return seededBreeze(BREEZE[c.data.id], run.seed);
    // Landings are made into the wind, as they should be.
    if (run.pad) return { x: -Math.sin(run.pad.heading) * HEADWIND, z: Math.cos(run.pad.heading) * HEADWIND };
    if (run.kind === "mission") return seededBreeze(BREEZE[c.data.id], hashSeed(run.key));
    return null;
  }
  function applyWind() {
    if (!city) return;
    const live = pick === "live" ? breezeFrom(weather) : null;
    Object.assign(city.breeze, runBreeze(city) ?? live ?? BREEZE[city.data.id]);
    air = cityWind(city.breeze, city.thermals, city.obstacles, city.groundAt);
  }
  function windWords() {
    if (!city) return "";
    const kmh = Math.round(Math.hypot(city.breeze.x, city.breeze.z) * 3.6);
    const from = (Math.atan2(-city.breeze.x, city.breeze.z) * 180) / Math.PI;
    return `${kmh} km/h from the ${compass(from)}`;
  }
  function buildPhysics() {
    if (!city) return;
    glider.destroy();
    world = createWorld();
    glider = createGlider(world);
    applyWind();
    glider.setGround(city.groundAt);
    // An updraft orb is a burst of rising air around the plane, nothing more.
    glider.setWind((p, out) => {
      air(p, out);
      if (gust > 0) out.y += 7 * Math.min(1, gust);
      if (gustNow.level > 0 && city) {
        const k = shear(p.y - city.groundAt(p.x, p.z));
        out.x += gustNow.x * k;
        out.z += gustNow.z * k;
      }
      if (mode === "play" && countdown <= 0) {
        // Turbulence: smooth, layered gusts, stronger near the ground and among
        // towers (where the air is churned), gentle up high.
        const t = elapsed;
        const land = city ? city.groundAt(p.x, p.z) : 0;
        const low = 1 - Math.min(1, (p.y - land) / 220);
        const roofs = city ? Math.min(1, (city.roofAt(p.x, p.z, 40) - land) / Math.max(20, p.y - land)) : 0;
        const amp = 0.35 + 1.1 * low + 1.2 * roofs;
        out.x += amp * (Math.sin(p.x * 0.021 + t * 0.9) + 0.5 * Math.sin(p.z * 0.047 - t * 1.7));
        out.z += amp * (Math.sin(p.z * 0.019 + t * 1.1) + 0.5 * Math.sin(p.x * 0.043 + t * 1.9));
        out.y += amp * 0.6 * (Math.sin((p.x + p.z) * 0.033 + t * 1.3) + 0.4 * Math.sin(p.x * 0.09 - t * 2.6));
      }
      return out;
    });
  }

  async function buildScene() {
    if (!city) return;
    const ticket = ++building;
    sky = skyFor(pick, city.data.id, pick === "live" ? weather : null);
    night = sky.night;
    root.dataset.skyTheme = night ? "dark" : "light";
    const next = await buildWorld(city, renderer, options.base, sky, effective());
    if (ticket !== building) {
      next.dispose();
      return;
    }
    const start = launchPoint(city);
    await next.ensureAround(start.x, start.z);
    if (ticket !== building) {
      next.dispose();
      return;
    }
    if (built) {
      scene.remove(built.group);
      built.dispose();
    }
    built = next;
    built.setPlaying(mode === "play");
    built.sun.castShadow = renderer.shadowMap.enabled;
    scene.add(built.group);
    if (life) {
      scene.remove(life.group);
      life.dispose();
    }
    life = createLife(city, built.atmo, quality);
    life.setNight(night, sky.elev < 9);
    scene.add(life.group);
    buildLabels();
    scene.environment = built.environment;
    scene.environmentIntensity = built.environmentIntensity;
    // Shaders compile in parallel (KHR_parallel_shader_compile) instead of
    // stopping the page while it scrolls past.
    // It can never hold the city up: after 1.5 s the first frames compile what is left.
    // The loop pauses meanwhile, so nothing it would dispose is still being compiled.
    compiling = true;
    await Promise.race([
      Promise.resolve()
        .then(() => renderer.compileAsync(scene, camera))
        .catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 1500)),
    ]);
    compiling = false;
    if (ticket !== building) return;
    resize();
  }

  /* ---------------- Course ---------------- */
  function dropGate(entry: (typeof gates)[number]) {
    scene.remove(entry.mesh);
    disposeGroup(entry.mesh);
    if (entry.orb) {
      scene.remove(entry.orb);
      disposeGroup(entry.orb);
    }
  }
  function clearGates() {
    gates.forEach(dropGate);
    gates = [];
  }
  function clearPad() {
    if (!padMark) return;
    scene.remove(padMark);
    disposeGroup(padMark);
    padMark = null;
  }
  /** The approach: rings down the glide path to the pad, from this far out. */
  function layApproach(from?: number) {
    if (!run.pad) return;
    clearGates();
    for (const gate of approachGates(run.pad, run.deck, from)) {
      const mesh = gateMesh(gate);
      scene.add(mesh);
      gates.push({ gate, mesh, orb: null });
    }
    if (!padMark) scene.add((padMark = padMesh(run.pad, run.deck)));
    fillGates();
  }
  function fillGates() {
    if (!city) return;
    const daily = run.kind === "daily";
    const planner = courseCity(city);
    while (gates.length < 3 && !run.pad) {
      if (daily && run.made >= DAILY_RINGS) break;
      if (run.kind === "mission" && run.stop >= run.stops.length) break;
      // The daily route leans toward the nearest 3D landmark (the same for everyone);
      // a mission leads firmly to its next photo stop; free flight drifts to unstamped places.
      const difficulty = Math.min(1, (daily ? run.made : ringsPassed) / 18);
      const lure = run.kind === "mission" ? run.stops[run.stop] : daily ? nearestLandmark(tail.x, tail.z) : nearestUnstamped(tail.x, tail.z);
      const next = nextGate(planner, tail, rand, difficulty, lure, run.kind === "mission" ? 2.5 : 0.45);
      for (const gate of daily ? next.slice(0, DAILY_RINGS - run.made) : next) {
        run.made++;
        const mesh = gateMesh(gate);
        scene.add(mesh);
        let orb: THREE.Group | null = null;
        if (gate.pickup) {
          orb = pickupMesh(gate.pickup.kind);
          orb.position.set(gate.pickup.x, gate.pickup.y, gate.pickup.z);
          scene.add(orb);
        }
        gates.push({ gate, mesh, orb });
        tail = exitOf(gate, tailFrom);
        tailFrom = { x: gate.x, z: gate.z };
      }
    }
    // The next ring is bright; the ones after it wait, dimmer.
    gates.forEach(({ mesh }, i) => {
      (mesh.material as THREE.MeshBasicMaterial).opacity = i === 0 ? 0.95 : 0.35;
      mesh.scale.setScalar(i === 0 ? 1 : 0.9);
      mesh.children.forEach((c) => (c.visible = i === 0));
    });
  }
  function restartCourse() {
    clearGates();
    const p = glider.body.position;
    const v = glider.body.velocity;
    tail = { x: p.x, y: p.y, z: p.z, heading: Math.atan2(v.x, -v.z) };
    tailFrom = { x: p.x, z: p.z };
    fillGates();
  }

  /** Play flights start where prepareFlight chose; the background flight always at the classic opening. */
  let flightStart: LaunchSpot | null = null;
  function startSpot(c: City) {
    return mode === "play" && flightStart ? flightStart : launchPoint(c);
  }
  function launch() {
    if (!city) return;
    const start = startSpot(city);
    // The run decides the wind, and the plane leaves the hand moving with that air.
    if (mode === "play") setupRun(city);
    else {
      run = freeRun();
      root.dataset.run = "free";
    }
    applyWind();
    // Gusts by seconds into the flight: on a timed run the same ones for everyone.
    gusts = mode === "play" ? planGusts(timed() ? (run.kind === "daily" ? run.seed : hashSeed(run.key)) : Math.floor(Math.random() * 1e9) + 1) : [];
    gustNow = { x: 0, z: 0, level: 0 };
    // cannon's yaw turns the nose left; headings here turn right.
    glider.launch(start.x, start.y, start.z, -start.heading, 20);
    crashed = 0;
    pilotState.leg = 0;
    pilotState.climbing = false;
    distance = 0;
    ringsPassed = 0;
    flightTime = 0;
    contrails.reset();
    clock = START_TIME;
    boost = 1;
    boosting = false;
    lowTime = 0;
    gust = 0;
    combo = 0;
    comboTimer = 0;
    ringPoints = 0;
    skimCooldown = 0;
    stamped.clear();
    labelsDirty = true;
    glider.controls.thrust = 0;
    root.dataset.skyState = "flying";
    if (over) over.hidden = true;
    clearGates();
    clearPad();
    rollout = null;
    landed = null;
    flockHold = flocksRidden = sprayCooldown = 0;
    snap = null;
    photos.clear();
    if (mode === "play") {
      streak = flightStreak = 0;
      bestStreak = stored(`sky-streak-${city.data.id}`);
      streakTarget = Math.max(3, bestStreak + 1);
      rand = seeded(run.kind === "daily" ? run.seed : Math.floor(Math.random() * 1e9));
      if (timed()) clock = 0;
      lastSkip = -10;
      tail = { x: start.x, y: start.y, z: start.z, heading: start.heading };
      tailFrom = { x: start.x, z: start.z };
      if (run.pad) layApproach();
      else fillGates();
      countdown = COUNTDOWN;
    } else countdown = 0;
  }

  function setupRun(c: City) {
    const id = c.data.id;
    run = freeRun();
    if (runChoice.kind === "daily") {
      const day = utcDay();
      const key = runKey("daily", id, day);
      run = { ...run, kind: "daily", key, seed: dailySeed(id, day), ghost: decodeGhost(saved(`sky-ghost-${key}`)) };
    } else if (runChoice.kind === "mission") {
      const mission = missionsFor(id).find((m) => m.id === runChoice.mission);
      const stops = mission ? missionStops(mission, placesOf(c)) : null;
      const pad = mission?.land ? PADS.find((p) => p.id === mission.land) ?? null : null;
      if (mission && pad) {
        const key = runKey("mission", id, mission.id);
        run = { ...run, kind: "mission", key, mission, pad, deck: c.groundAt(pad.x, pad.z) + pad.height, par: 70, ghost: decodeGhost(saved(`sky-ghost-${key}`)) };
      } else if (mission && stops?.length) {
        const key = runKey("mission", id, mission.id);
        run = { ...run, kind: "mission", key, mission, stops, par: parTime(stops, missionStart(stops)), ghost: decodeGhost(saved(`sky-ghost-${key}`)) };
      } else runChoice = { kind: "free" };
    }
    root.dataset.run = run.kind;
  }

  /** Best time on a timed run, in seconds (0 if none yet). */
  const bestTime = (key: string) => stored(`sky-time-${key}`) / 10;

  /** The run reached its end: keep the time and the ghost if it is a best. */
  function finish() {
    if (!city) return;
    run.finished = true;
    const time = flightTime + run.penalty;
    clock = time;
    recordFrame(run.frames, glider.body.position, glider.body.quaternion);
    const best = bestTime(run.key);
    run.before = best;
    run.record = !best || time < best;
    if (run.record) {
      stored(`sky-time-${run.key}`, Math.round(time * 10));
      saved(`sky-ghost-${run.key}`, encodeGhost({ time, splits: run.splits, frames: run.frames }));
      // Yesterday's routes are gone: keep only today's ghosts.
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const k = localStorage.key(i);
          if (k?.startsWith("sky-ghost-daily-") && !k.endsWith(utcDay())) localStorage.removeItem(k);
        }
      } catch {
        /* nothing to tidy */
      }
    }
    crash(run.touch ? run.touch.words : run.kind === "daily" ? "Course complete" : "Mission complete");
  }

  function crash(cause: string) {
    crashed = elapsed || 0.001;
    root.dataset.skyState = "landed";
    if (!landed && !run.touch) sound?.land();
    if (mode !== "play" || !city) return;
    showPhotos();
    if (over) over.dataset.run = run.kind;
    if (timed()) return timedOver(cause);
    const key = `sky-best-${city.data.id}`;
    const best = Math.max(stored(key), score());
    stored(key, best);
    if (over) {
      const set = (name: string, text: string) => {
        const el = over.querySelector(`[data-over="${name}"]`);
        if (el) el.textContent = text;
      };
      set("cause", cause);
      set("title", landed ? "Landed" : "Flight over");
      set("score", String(score()));
      set("rings", `${ringsPassed} · ${flightStreak} clean`);
      set("distance", `${(distance / 1000).toFixed(1)} km`);
      set("time", `${Math.floor(flightTime / 60)}:${String(Math.floor(flightTime % 60)).padStart(2, "0")}`);
      set("best", String(best));
      const total = spots.length;
      const kept = passport(city.data.id);
      set("postcards", `${stamped.size}/${total}`);
      const stampsEl = over.querySelector<HTMLElement>('[data-over="stamps"]');
      if (stampsEl) {
        stampsEl.replaceChildren();
        if (kept.length) {
          stampsEl.append(`In your passport (${kept.length}/${total}): `);
          kept.forEach((name, i) => {
            const b = document.createElement(stamped.has(name) ? "b" : "span");
            b.textContent = name;
            stampsEl.append(i ? " · " : "", b);
          });
        }
      }
      over.hidden = false;
      over.querySelector<HTMLButtonElement>("[data-sky-relaunch]")?.focus();
    }
    say(`${cause}. Score ${score()}. Press R or Space to fly again.`);
  }

  const photosEl = q("[data-sky-photos]");
  /** The flight's photos on the results card, newest last; a tap saves one as a postcard. */
  function showPhotos() {
    if (!photosEl) return;
    const list = photosEl.querySelector("[data-sky-photo-list]");
    list?.replaceChildren(
      ...photos.shots.map((shot, i) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.skyPhoto = String(i);
        b.setAttribute("aria-label", `Save a postcard of ${shot.name}`);
        const name = document.createElement("span");
        name.textContent = shot.name;
        b.append(shot.canvas, name);
        return b;
      }),
    );
    photosEl.hidden = !photos.shots.length;
  }

  function timedOver(cause: string) {
    if (!over || !city) return;
    const set = (name: string, text: string, label?: string) => {
      const el = over.querySelector(`[data-over="${name}"]`);
      if (el) el.textContent = text;
      if (label && el?.previousElementSibling) el.previousElementSibling.textContent = label;
    };
    const time = flightTime + run.penalty;
    const best = bestTime(run.key);
    const daily = run.kind === "daily";
    let line = cause;
    if (run.finished && run.record) line = run.before ? `${cause} · New best, ${formatDelta(time - run.before)}` : `${cause} · Your first time`;
    else if (run.finished) line = `${cause} · ${formatDelta(time - run.before)} on your best`;
    if (run.finished && daily && friend && friend.city === city.data.id) line += time < friend.seconds ? ` · You beat ${formatTime(friend.seconds)}` : ` · ${formatTime(friend.seconds)} still stands`;
    set("cause", line);
    if (run.touch) line = `${line} · ${run.touch.distance.toFixed(1)} m from the middle`;
    set("cause", line);
    set("title", run.finished ? (daily ? "Route flown" : run.pad ? "Landed" : "Tour done") : "Flight over");
    set("run-time", run.finished ? formatTime(time) : "No finish", run.finished ? "Your time" : formatTime(time));
    set("run-best", best ? formatTime(best) : "None yet", "Best");
    if (daily) {
      set("run-target", friend && friend.city === city.data.id ? formatTime(friend.seconds) : `${run.missed}`, friend && friend.city === city.data.id ? "To beat" : "Missed");
      set("run-progress", `${run.done}/${DAILY_RINGS}`, "Rings");
    } else {
      set("run-target", formatTime(run.par), "Par");
      if (run.pad) set("run-progress", run.touch ? `${run.touch.distance.toFixed(1)} m` : "Off it", "From centre");
      else set("run-progress", `${run.stop}/${run.stops.length}`, "Photos");
    }
    const stampsEl = over.querySelector<HTMLElement>('[data-over="stamps"]');
    if (stampsEl) stampsEl.textContent = daily ? `${city.data.name} · ${utcDay()} · the same rings for everyone today` : run.pad ? `${run.pad.name}: closer to the middle takes seconds off` : `${run.mission?.title ?? ""}: ${run.stops.map((s) => s.name).join(" → ")}`;
    over.dataset.finished = String(run.finished);
    over.hidden = false;
    over.querySelector<HTMLButtonElement>("[data-sky-relaunch]")?.focus();
    say(`${line}. ${run.finished ? `Time ${formatTime(time)}.` : ""} Press R or Space to fly again.`);
  }

  async function shareTime() {
    if (!city || run.kind !== "daily" || !run.finished) return;
    const time = flightTime + run.penalty;
    const link = shareLink(location.href, city.data.id, utcDay(), time);
    const text = `I flew today's ${city.data.name} route in ${formatTime(time)}. Can you beat it?`;
    try {
      if (navigator.share) {
        await navigator.share({ title: "Paper plane: today's route", text, url: link });
        return;
      }
      await navigator.clipboard.writeText(`${text} ${link}`);
      flash("Link copied");
      say("Link copied. Send it to a friend.");
    } catch {
      /* the share sheet was closed */
    }
  }

  async function setCity(id: CityId) {
    current = id;
    root.dataset.city = id;
    root.querySelectorAll<HTMLButtonElement>("[data-city]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.city === id)));
    root.classList.add("is-loading");
    try {
      const next = await cityData(id);
      if (current !== id) return;
      city = next;
      flightStart = null;
      skyRoofNow = null;
      skyRoof = skylineRoofs(options.base, id, next.groundAt).catch(() => null);
      void skyRoof.then((f) => {
        if (current === id) skyRoofNow = f;
      });
      chosenStart = null;
      minimap.load(id);
      buildPhysics();
      // The live sky starts with the city's own weather when it comes quickly; otherwise clear, and it follows.
      weather = pick === "live" ? await Promise.race([liveWeather(id), new Promise<null>((r) => setTimeout(() => r(null), 1200))]) : null;
      if (current !== id) return;
      applyWind();
      await buildScene();
      if (current !== id) return;
      if (pick === "live" && !weather) refreshSky();
      syncTimeButtons();
      launch();
      if (mode === "attract") for (let i = 0; i < 120; i++) physics(STEP); // settle into trimmed glide right in front of the skyline
      else void prepareFlight();
      root.classList.remove("is-loading");
      root.classList.add("is-ready");
      say(`Flying over ${next.data.name}.`);
      syncDailyButton();
      if (missionsEl && !missionsEl.hidden) showMissions(true);
      render();
      start();
    } catch {
      root.classList.remove("is-loading");
      root.classList.add("is-unsupported");
    }
  }

  /* ---------------- Control ---------------- */
  function readInput() {
    const up = keys.has("ArrowUp") || keys.has("w");
    const down = keys.has("ArrowDown") || keys.has("s");
    const left = keys.has("ArrowLeft") || keys.has("a");
    const right = keys.has("ArrowRight") || keys.has("d");
    const keyed = up || down || left || right;
    // Keys win; then a finger or mouse drag; then where the mouse is aiming.
    const wantRoll = keyed ? (right ? 1 : 0) - (left ? 1 : 0) : stick.active ? stick.x : aim.on ? aim.x : 0;
    const wantPitch = keyed ? (up ? 1 : 0) - (down ? 1 : 0) : stick.active ? -stick.y : aim.on ? -aim.y : 0;
    // Smooth the stick a little so keys feel like a hand, not a switch.
    input.roll += (clamp(wantRoll, -1, 1) - input.roll) * 0.1;
    input.pitch += (clamp(wantPitch, -1, 1) - input.pitch) * 0.1;
    // Close to the ground the assist softens the stick, so a landing rounds out by itself.
    if (assisted && city && mode === "play") {
      const at = glider.body.position, over = run.pad && Math.hypot(at.x - run.pad.x, at.z - run.pad.z) < run.pad.radius * (run.pad.long ?? 1) + 12 ? run.deck : city.groundAt(at.x, at.z);
      const low = clamp((at.y - over - 1.5) / 6, 0, 1);
      if (low < 1) {
        input.pitch = Math.max(input.pitch, -0.12 - 0.88 * low);
        input.roll *= 0.45 + 0.55 * low;
      }
    }
    const firing = (keys.has(" ") || keys.has("Shift") || boostHeld) && boost > 0;
    if (assisted) {
      assist(glider, input, firing);
      if (run.pad && mode === "play" && !firing) landingBrakes(glider, glider.body.position.y - run.deck, Math.hypot(glider.body.position.x - run.pad.x, glider.body.position.z - run.pad.z), run.pad.radius * (run.pad.long ?? 1));
    }
    else {
      glider.controls.roll = input.roll;
      glider.controls.pitch = input.pitch * 0.8;
    }
    // A booster's push fades as airspeed builds (like a propeller's), so the dash
    // tops out around 200 km/h instead of running away.
    glider.controls.thrust = firing ? BOOST_THRUST * Math.max(0, 1 - glider.telemetry.airspeed / 66) : 0;
    if (firing && !boosting) {
      sound?.boost(true);
      // A shove the moment it lights, so a tap is felt at once, not seconds later.
      const bq = glider.body.quaternion;
      tmp.set(0, 0, -1).applyQuaternion(new THREE.Quaternion(bq.x, bq.y, bq.z, bq.w));
      const kickNow = BOOST_KICK * Math.min(1, boost / 0.15);
      glider.body.velocity.x += tmp.x * kickNow;
      glider.body.velocity.y += tmp.y * kickNow;
      glider.body.velocity.z += tmp.z * kickNow;
      kick = Math.max(kick, 0.7);
    }
    const wantsBoost = keys.has(" ") || keys.has("Shift") || boostHeld;
    if (wantsBoost && boost <= 0 && mode === "play" && elapsed - emptyNagAt > 3) {
      emptyNagAt = elapsed;
      flash("Boost empty: grab amber orbs", "bad");
      hint("empty", "Out of boost. Amber orbs, rings and close shaves refill it.");
    }
    if (!firing && boosting) sound?.boost(false);
    boosting = firing;
  }

  /* ---------------- Loop ---------------- */
  const camPos = new THREE.Vector3();
  const camLook = new THREE.Vector3();
  const camUp = new THREE.Vector3(0, 1, 0);
  const tmp = new THREE.Vector3();
  const prev = new THREE.Vector3();
  const probe = new THREE.Vector3();
  const planeUp = new THREE.Vector3();
  const tmpN = new THREE.Vector3();
  const prevPos = new THREE.Vector3();
  const prevQuat = new THREE.Quaternion();
  const shadowAt = new THREE.Vector3();
  const lightX = new THREE.Vector3();
  const lightY = new THREE.Vector3();
  const lightZ = new THREE.Vector3();

  /** Down. Gentle enough on open ground (or on the pad) and the plane rolls to a stop; otherwise it is over. */
  function touchdown(onDeck: boolean) {
    const v = glider.body.velocity, speed = Math.hypot(v.x, v.z), touch = gradeTouch(-v.y, glider.telemetry.bank);
    if (mode !== "play" || (!touch.smooth && !onDeck)) return crash("Touched down");
    if (run.kind !== "free" && !onDeck) return crash(run.pad ? "Down, but off the mark" : "Touched down");
    const room = onDeck && run.pad ? Math.max(4, run.pad.radius - Math.hypot(glider.body.position.x - run.pad.x, glider.body.position.z - run.pad.z)) : 16;
    rollout = { t: 0, vx: v.x, vz: v.z, drag: Math.max(1.6, speed / room), touch, pad: onDeck };
    glider.controls.thrust = 0;
    boosting = false;
    sound?.boost(false);
    sound?.land();
    kick = 0.6;
    bursts.emit(plane.position, tmpN.set(0, 1, 0), 3, 0xe8d3b0, 70);
    flash(touch.words, touch.smooth ? "good" : "bad");
  }
  function roll(dt: number) {
    if (!rollout || !city) return;
    const r = rollout, b = glider.body;
    r.t += dt;
    const slow = Math.exp(-dt * r.drag);
    r.vx *= slow;
    r.vz *= slow;
    const x = b.position.x + r.vx * dt, z = b.position.z + r.vz * dt;
    const y = (r.pad ? run.deck : city.groundAt(x, z)) + 0.78;
    // Something solid ahead: stop where it is.
    if (!r.pad && city.hits(x, y + 0.4, z)) r.vx = r.vz = 0;
    else b.position.set(x, b.position.y + (y - b.position.y) * Math.min(1, dt * 9), z);
    b.velocity.set(r.vx, 0, r.vz);
    b.angularVelocity.set(0, 0, 0);
    tmp.set(0, 0, -1).applyQuaternion(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    const level = new THREE.Quaternion().setFromAxisAngle(worldUp, Math.atan2(-tmp.x, -tmp.z));
    level.slerp(new THREE.Quaternion(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w), Math.exp(-dt * 6));
    b.quaternion.set(level.x, level.y, level.z, level.w);
    if (r.t < 1.7) return;
    rollout = null;
    const near = [...spots].sort((a, c) => Math.hypot(a.x - x, a.z - z) - Math.hypot(c.x - x, c.z - z)).find((s) => Math.hypot(s.x - x, s.z - z) > 30);
    if (near) snap = { name: r.pad && run.pad ? run.pad.name : "Landed", x: near.x, y: city.groundAt(near.x, near.z) + near.height * 0.5, z: near.z };
    if (r.pad && run.pad) {
      const distance = Math.hypot(b.position.x - run.pad.x, b.position.z - run.pad.z);
      run.touch = { ...r.touch, distance };
      run.penalty += padCredit(run.pad, distance);
      return finish();
    }
    landed = r.touch;
    // Bringing it down in one piece banks the time left on the clock.
    const banked = Math.round(clock) * 5;
    ringPoints += r.touch.points + banked;
    crash(`${r.touch.words} · +${r.touch.points + banked}`);
  }
  /** Too high, too far or too low for the pad: back up the glide path for another try. */
  function goAround() {
    if (!run.pad) return;
    const back = 900, at = along(run.pad, back);
    glider.launch(at.x, run.deck + pathAt(run.pad, back) + 7, at.z, -run.pad.heading, 21);
    contrails.reset();
    run.penalty += 10;
    boost = 1;
    lowTime = 0;
    layApproach(back);
    flash("Go around  +10s", "bad");
    say("Go around. Back on the approach, ten seconds added.");
    camReset = true;
  }

  function physics(dt: number) {
    if (!city) return;
    if (rollout) return roll(dt);
    if (crashed) {
      if (mode === "attract" && elapsed - crashed > 1.5) launch();
      return;
    }
    if (countdown > 0) {
      // Hold on the launch line until "Fly".
      countdown -= dt;
      if (countdown <= 0) {
        const start = startSpot(city);
        glider.launch(start.x, start.y, start.z, -start.heading, 20);
      }
      return;
    }
    if (mode === "attract") autopilot(glider, city, pilotState);
    else {
      if (autofly) {
        // Debug only: a stick that aims at the next ring (or photo stop), boosting when below its line.
        const p = glider.body.position;
        const g = gates[0]?.gate;
        const stop = run.kind === "mission" ? run.stops[run.stop] : undefined;
        const safe = (x: number, z: number) => city!.roofAt(x, z, 260) + 70;
        const off = stop ? Math.hypot(stop.x - p.x, stop.z - p.z) || 1 : 1;
        const to = stop ? { x: stop.x + ((stop.z - p.z) / off) * (stop.radius + 70), z: stop.z - ((stop.x - p.x) / off) * (stop.radius + 70), y: Math.max(city.groundAt(stop.x, stop.z) + stop.height + 150, safe(p.x + glider.body.velocity.x * 4, p.z + glider.body.velocity.z * 4)) } : g ? { x: g.x, y: g.kind === "climb" ? g.y + 40 : g.y, z: g.z } : run.pad ? { x: run.pad.x, y: run.deck, z: run.pad.z } : null;
        stick.active = !!to;
        if (to) {
          const dist = Math.hypot(to.x - p.x, to.z - p.z);
          const err = Math.atan2(Math.sin(Math.atan2(to.x - p.x, -(to.z - p.z)) - Math.atan2(glider.body.velocity.x, -glider.body.velocity.z)), Math.cos(Math.atan2(to.x - p.x, -(to.z - p.z)) - Math.atan2(glider.body.velocity.x, -glider.body.velocity.z)));
          const want = Math.atan2(to.y - p.y, Math.max(30, dist));
          stick.x = clamp(err * 1.8, -1, 1);
          stick.y = -clamp((want + 0.06) * 5, -1, 1);
          boostHeld = want > -0.05 && dist > 40;
        }
      }
      readInput();
    }
    prev.set(glider.body.position.x, glider.body.position.y, glider.body.position.z);
    gustNow = gustAt(gusts, city.breeze, flightTime);
    world.step(dt);
    flightTime += dt;
    const p = glider.body.position;
    // The ghost of this run, ten frames a second, kept if it turns out a best.
    if (mode === "play" && timed()) while (run.frames.length / 7 <= flightTime * GHOST_HZ) recordFrame(run.frames, p, glider.body.quaternion);
    distance += Math.hypot(p.x - prev.x, p.z - prev.z);
    // Collisions: the nose and both wing tips against real footprints, then the ground.
    syncPlane();
    const pad = mode === "play" ? run.pad : null;
    const overPad = !!pad && Math.hypot(p.x - pad.x, p.z - pad.z) < pad.radius * (pad.long ?? 1) + 5 && p.y > run.deck - 3;
    if (pad && onPad(pad, run.deck, p.x, p.y, p.z) >= 0) return touchdown(true);
    if (!overPad) for (const [x, y, z] of [[0, 0, -2.4], [-1.8, 0.15, 1.4], [1.8, 0.15, 1.4]]) {
      probe.set(x, y, z).applyQuaternion(plane.quaternion).add(plane.position);
      if (city.hits(probe.x, probe.y, probe.z)) return crash("Hit a building");
    }
    if (p.y < city.groundAt(p.x, p.z) + 0.8) return city.isWater(p.x, p.z) ? crash("Splashed down") : touchdown(false);
    if (Math.abs(p.x) > city.data.half[0] + 1500 || Math.abs(p.z) > city.data.half[1] + 1500) return crash("Flew off the map");
    if (mode !== "play") return;
    if (pad) {
      const past = (p.x - pad.x) * Math.sin(pad.heading) - (p.z - pad.z) * Math.cos(pad.heading);
      if (past > 260 || (pad.height > 50 && p.y < run.deck - 14) || Math.hypot(p.x - pad.x, p.z - pad.z) > 2400) return goAround();
    }
    if (boosting) boost = Math.max(0, boost - dt * 0.14);
    gust = Math.max(0, gust - dt);
    if (combo > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) {
        combo = 0;
        flash("Combo lapsed", "bad");
      }
    }
    skimCooldown = Math.max(0, skimCooldown - dt);
    sprayCooldown = Math.max(0, sprayCooldown - dt);
    // Risk-reward near-miss (checked at 10 Hz): skimming within 14 m of a taller skyscraper awards points & boost!
    if (++skimTick >= 12) {
      skimTick = 0;
      // Birds circle where the air is rising: turn with them for a moment.
      const flock = life?.flockAt(p) ?? -1;
      flockHold = flock >= 0 ? flockHold + dt * 12 : 0;
      if (flockHold > 1.6 && !(flocksRidden & (1 << flock))) {
        flocksRidden |= 1 << flock;
        const pts = 150 * multiplier();
        ringPoints += pts;
        boost = Math.min(1, boost + 0.3);
        if (!timed()) clock += 4;
        sound?.pickup("lift");
        flash(timed() ? `Riding with the ${life!.birds}` : `Riding with the ${life!.birds}  +${pts}  +4s`);
      }
      if (sprayCooldown <= 0 && life?.inFountain(p)) {
        sprayCooldown = 20;
        const pts = 200 * multiplier();
        ringPoints += pts;
        boost = 1;
        gust = Math.max(gust, 2.5);
        sound?.pickup("lift");
        bursts.emit(plane.position, tmpN.set(0, 1, 0), 5, 0xdff4ff, 120);
        flash(`Through the Dubai Fountain!  +${pts}`);
      }
      for (const lm of spots) {
        if (stamped.has(lm.name)) continue;
        if (Math.hypot(p.x - lm.x, p.z - lm.z) < lm.radius + 70 && p.y < city.groundAt(lm.x, lm.z) + lm.height + 130) {
          stamped.add(lm.name);
          labelsDirty = true;
          addToPassport(city.data.id, lm.name);
          const pts = 250 * multiplier();
          ringPoints += pts;
          if (!timed()) clock += 4;
          boost = Math.min(1, boost + 0.25);
          sound?.ring(true);
          bursts.emit(plane.position, tmpN.set(0, 1, 0), 6, 0xffd25a, 120);
          kick = 1;
          snap = { name: lm.name, x: lm.x, y: city.groundAt(lm.x, lm.z) + lm.height * 0.6, z: lm.z };
          if (run.kind !== "mission") flash(timed() ? `✉ Postcard: ${lm.name}` : `✉ Postcard: ${lm.name}  +${pts}  +4s`, "postcard");
          say(`Postcard stamped: ${lm.name}.`);
        }
      }
      // A mission's photo stop: close by the place, not high above it.
      const stop = run.kind === "mission" ? run.stops[run.stop] : undefined;
      if (stop && atStop(stop, p.x, p.z, p.y - city.groundAt(stop.x, stop.z))) {
        run.splits.push(flightTime);
        run.stop++;
        snap = { name: stop.name, x: stop.x, y: city.groundAt(stop.x, stop.z) + stop.height * 0.6, z: stop.z };
        const ghostSplit = run.ghost?.splits[run.stop - 1];
        sound?.ring(true);
        bursts.emit(plane.position, tmpN.set(0, 1, 0), 8, 0xffffff, 140);
        kick = 1;
        flash(`📷 ${stop.name}  ${formatTime(flightTime + run.penalty)}${ghostSplit !== undefined ? `  ${formatDelta(flightTime - ghostSplit)}` : ""}`, "postcard");
        say(`Photo stop: ${stop.name}.`);
        if (run.stop >= run.stops.length) return finish();
        // Rings now lead to the next stop.
        restartCourse();
      }
      if (skimCooldown <= 0 && p.y > city.groundAt(p.x, p.z) + 12 && city.roofAt(p.x, p.z, 14) > p.y + 4) {
        skimCooldown = 2.5;
        const pts = 75 * multiplier();
        ringPoints += pts;
        boost = Math.min(1, boost + 0.14);
        sound?.pickup("boost");
        flash(`Close shave! +${pts}`);
      }
    }
    if (timed()) {
      clock = flightTime + run.penalty;
      if (flightTime > RUN_LIMIT) return crash("Out of time");
    } else {
      clock -= dt;
      if (clock <= 0) {
        clock = 0;
        return crash("Out of time");
      }
    }
    const head = gates[0];
    if (!head) return;
    // Pickups: fly within a few metres of the orb.
    const pick = head.gate.pickup;
    if (pick && head.orb && Math.hypot(p.x - pick.x, p.y - pick.y, p.z - pick.z) < 11) {
      scene.remove(head.orb);
      disposeGroup(head.orb);
      head.orb = null;
      sound?.pickup(pick.kind);
      if (pick.kind === "boost") {
        boost = Math.min(1, boost + 0.5);
        flash("Boost charged");
      } else if (pick.kind === "lift") {
        gust = 3.5;
        flash("Updraft!");
      } else if (timed()) {
        run.penalty -= ORB_CREDIT;
        flash(`−${ORB_CREDIT}s`);
      } else {
        clock += 5;
        flash("+5s");
      }
    }
    const result = crossing(head.gate, prev, p);
    // Wandered off: a climb ring's thermal is left behind past 650 m, any other ring past 1.1 km.
    const strayed = Math.hypot(p.x - head.gate.x, p.z - head.gate.z) > (head.gate.kind === "climb" ? 650 : 1100);
    // Sunk below any glide that reaches the ring, and not climbing or boosting out of it, for 3 s.
    lowTime = !boosting && gust <= 0 && glider.body.velocity.y < 0.5 && !reachable(head.gate, p) ? lowTime + dt : 0;
    const tooLow = lowTime > 3;
    if (result === "through" || result === "perfect") {
      const perfect = result === "perfect";
      const kmh = glider.telemetry.airspeed * 3.6;
      const fast = head.gate.kind === "speed" && kmh >= SPEED_RING_KMH;
      ringsPassed++;
      streak++;
      const cleanBonus = streak === streakTarget && flightStreak < streakTarget;
      flightStreak = Math.max(streak, flightStreak);
      if (streak > bestStreak) {
        bestStreak = streak;
        stored(`sky-streak-${city.data.id}`, bestStreak);
      }
      if (cleanBonus) ringPoints += 150;
      combo++;
      comboTimer = COMBO_WINDOW;
      const extra = (perfect ? 2 : 0) + (fast ? 3 : 0);
      if (!timed()) clock += head.gate.bonus + extra;
      ringPoints += (100 + (perfect ? 50 : 0) + (fast ? 200 : 0)) * multiplier();
      boost = Math.min(1, boost + (perfect ? 0.3 : 0.15));
      // A lift ring is a gift of height: a strong updraft for six seconds (~40 m).
      if (head.gate.kind === "lift") gust = Math.max(gust, 6);
      sound?.ring(head.gate.kind === "climb" || perfect || fast);
      bursts.emit(head.mesh.position, tmpN.set(head.gate.nx, head.gate.ny, head.gate.nz), head.gate.radius, perfect || fast ? 0xffd25a : head.gate.kind === "climb" || head.gate.kind === "lift" ? 0x7cf0b8 : 0xff6a30, perfect || fast ? 140 : 90);
      kick = perfect ? 1 : 0.6;
      const label = head.gate.kind === "lift" ? "Updraft! " : head.gate.kind === "speed" ? (fast ? `Speed ${Math.round(kmh)} km/h! ` : `Too slow (${SPEED_RING_KMH}+ km/h) `) : perfect ? "Perfect! " : "";
      if (run.kind === "daily") {
        run.done++;
        run.splits.push(flightTime);
        const ghostSplit = run.ghost?.splits[run.done - 1];
        flash(`${label}Ring ${run.done}/${DAILY_RINGS}${ghostSplit !== undefined ? `  ${formatDelta(flightTime + run.penalty - ghostSplit)}` : ""}`);
      } else if (run.kind === "mission") {
        run.penalty -= 1;
        flash(`${label}−1s`);
      } else {
        if (cleanBonus) say(`${streak} rings without a miss. Clean run bonus, 150 points.`);
        flash(`${cleanBonus ? `${streak} clean! +150 pts  ` : ""}${label}+${head.gate.bonus + extra}s${multiplier() > 1 ? `  ×${multiplier()}` : ""}`);
      }
      dropGate(head);
      gates.shift();
      fillGates();
      lowTime = 0;
      if (run.kind === "daily" && run.done >= DAILY_RINGS) return finish();
    } else if (run.kind === "daily" && (result === "missed" || (strayed && elapsed - lastSkip > 5))) {
      // The daily route never changes: a missed ring costs time and the course goes on.
      sound?.miss();
      streak = 0;
      combo = 0;
      lastSkip = elapsed;
      run.done++;
      run.missed++;
      run.penalty += MISS_PENALTY;
      run.splits.push(flightTime);
      flash(`${result === "missed" ? "Missed" : "Lost the ring"}  +${MISS_PENALTY}s`, "bad");
      dropGate(head);
      gates.shift();
      fillGates();
      lowTime = 0;
      if (run.done >= DAILY_RINGS) return finish();
    } else if (run.pad) {
      // Rings on an approach only show the way down: a missed one is simply behind you.
      if (result === "missed" || strayed) {
        dropGate(head);
        gates.shift();
        fillGates();
      }
    } else if (run.kind === "daily" && tooLow) {
      // Sunk below the daily route: it never changes, so a rescue updraft lifts the
      // plane back toward it, for a few seconds on the clock.
      run.penalty += 3;
      gust = Math.max(gust, 6);
      lowTime = -3; // give the lift time to work before asking again
      sound?.pickup("lift");
      flash("Rescue updraft  +3s", "bad");
    } else if (run.kind === "mission" && (result === "missed" || strayed || tooLow)) {
      // A mission's rings only show the way: a fresh line from here to the stop.
      if (result === "missed") flash("Missed the ring", "bad");
      lowTime = 0;
      restartCourse();
    } else if (result === "missed" || strayed || tooLow) {
      sound?.miss();
      streak = 0;
      combo = 0;
      clock = Math.max(5, clock - 3);
      flash(result === "missed" ? "Missed  −3s" : tooLow ? "Too low  −3s" : "Lost the ring  −3s", "bad");
      lowTime = 0;
      restartCourse();
    }
  }

  function syncPlane() {
    const b = glider.body;
    plane.position.set(b.position.x, b.position.y, b.position.z);
    plane.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
  }

  function updateTrails() {
    contrails.update(plane, boosting);
  }

  let camReset = false;
  const camSide = new THREE.Vector3();
  const camWantPos = new THREE.Vector3();
  const camWantLook = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const camTargetUp = new THREE.Vector3();

  const sharp = { fov: 0, at: new THREE.Vector3(), quat: new THREE.Quaternion() };
  /** One extra frame from beside the plane, with the place behind it: a photo for the results card. */
  function takePhoto() {
    if (!snap || !built || !city) return;
    const s = snap, p = plane.position;
    snap = null;
    const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz) || 1, ux = dx / d, uz = dz / d;
    sharp.fov = camera.fov;
    sharp.at.copy(camera.position);
    sharp.quat.copy(camera.quaternion);
    const tall = s.y > p.y + 25;
    camera.position.set(p.x + ux * 10.5 - uz * 4.5, p.y + (tall ? -1.2 : 3.4), p.z + uz * 10.5 + ux * 4.5);
    camera.position.y = Math.max(camera.position.y, city.groundAt(camera.position.x, camera.position.z) + 1.4);
    camera.up.set(0, 1, 0);
    camera.fov = viewWidth < viewHeight ? 74 : 56;
    // The plane low on one side, the place filling the rest.
    camera.lookAt(p.x + (s.x - p.x) * 0.16 + uz * 1.5, p.y + clamp((s.y - p.y) * 0.16, -7, 9), p.z + (s.z - p.z) * 0.16 - ux * 1.5);
    camera.updateProjectionMatrix();
    const hidden = [...gates.map((g) => g.mesh), ...gates.flatMap((g) => (g.orb ? [g.orb] : [])), ...labels.filter((l) => l.sprite.visible).map((l) => l.sprite), ghostPlane, contrails.group, bursts.points].filter((o) => o.visible);
    hidden.forEach((o) => (o.visible = false));
    built.update(elapsed);
    built.render(scene, camera);
    photos.take(s.name, canvas!);
    hidden.forEach((o) => (o.visible = true));
    camera.fov = sharp.fov;
    camera.position.copy(sharp.at);
    camera.quaternion.copy(sharp.quat);
    camera.updateProjectionMatrix();
    sound?.shutter();
    root.classList.remove("is-snap");
    void root.offsetWidth;
    root.classList.add("is-snap");
    if (crashed) showPhotos();
  }

  function updateCamera(snapTo = false, dt = 1 / 60) {
    // Smoothing by time, not by frame, so the camera feels the same at any frame rate.
    const ease = (rate: number) => 1 - Math.exp(-rate * dt);
    const forward = tmp.set(0, 0, -1).applyQuaternion(plane.quaternion);
    forward.y *= 0.35;
    forward.normalize();
    const attract = mode === "attract";
    camSide.set(-forward.z, 0, forward.x);
    const swing = attract ? Math.sin(elapsed * 0.06) * 0.7 : 0;
    // Hands off, the plane sits in the right third, clear of the words.
    const frameRight = attract && viewWidth > 900 ? 1 : 0;
    const speed = glider.telemetry.airspeed;
    const back = attract ? -15 : -11 - Math.max(0, speed - 20) * 0.12;
    camWantPos
      .copy(plane.position)
      .addScaledVector(forward, back)
      .addScaledVector(camSide, swing * 8 - frameRight * 4);
    camWantPos.y += attract ? 4 : 3;
    // Subtle camera shake when firing the booster
    if (boosting && !crashed && !attract) {
      const amp = 0.22;
      camWantPos.x += Math.sin(elapsed * 53) * amp;
      camWantPos.y += Math.cos(elapsed * 67) * amp;
    }
    camWantLook
      .copy(plane.position)
      .addScaledVector(forward, 16)
      .addScaledVector(camSide, -frameRight * 9);
    camWantLook.y -= 1;
    if (snapTo || camReset) {
      camReset = false;
      camPos.copy(camWantPos);
      camLook.copy(camWantLook);
    } else {
      camPos.lerp(camWantPos, ease(attract ? 5 : 10));
      camLook.lerp(camWantLook, ease(14));
    }
    // Lean into turns: the camera banks with the plane, a little less than it does.
    planeUp.set(0, 1, 0).applyQuaternion(plane.quaternion);
    camTargetUp.copy(worldUp).lerp(planeUp, attract ? 0.15 : 0.45);
    camUp.lerp(camTargetUp, ease(5)).normalize();
    camera.up.copy(camUp);
    // Never let the camera dip into a rise behind the plane.
    if (city) camPos.y = Math.max(camPos.y, city.groundAt(camPos.x, camPos.z) + 1.5);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    if (pin) {
      camera.up.set(0, 1, 0);
      camera.position.copy(pin.pos);
      camera.lookAt(pin.look);
    }
    // Speed widens the view.
    kick = Math.max(0, kick - dt * 1.8);
    const fov = pin ? pin.fov : clamp(60 + (speed - 20) * 0.6 + (boosting ? 14 : 0), 56, 94) + kick * 7 + (viewWidth < viewHeight ? 12 : 0);
    if (Math.abs(camera.fov - fov) > 0.05) {
      camera.fov += (fov - camera.fov) * ease(5);
      camera.updateProjectionMatrix();
    }
    if (built) {
      // The shadow map covers the ground ahead of the plane, where the eye is. Its
      // centre moves in whole shadow texels so the edges do not crawl.
      if (pin) shadowAt.copy(pin.pos).lerp(pin.look, 0.35);
      else shadowAt.copy(plane.position).addScaledVector(forward.setY(0).normalize(), 160);
      shadowAt.y = city ? city.groundAt(shadowAt.x, shadowAt.z) : 0;
      // Snap in the light's own frame: whole texels across and up the shadow map.
      const texel = 680 / 2048;
      lightZ.copy(built.sunDirection).normalize();
      lightX.set(0, 1, 0).cross(lightZ).normalize();
      lightY.copy(lightZ).cross(lightX);
      const ax = Math.round(shadowAt.dot(lightX) / texel) * texel;
      const ay = Math.round(shadowAt.dot(lightY) / texel) * texel;
      const az = shadowAt.dot(lightZ);
      shadowAt.copy(lightX).multiplyScalar(ax).addScaledVector(lightY, ay).addScaledVector(lightZ, az);
      built.sun.target.position.copy(shadowAt);
      built.sun.position.copy(shadowAt).addScaledVector(built.sunDirection, 1200);
      built.sun.target.updateMatrixWorld();
    }
  }

  const screen = new THREE.Vector3();
  function updatePointer() {
    const head = gates[0];
    const stop = run.pad ? (head ? undefined : { ...run.pad, height: run.pad.height }) : run.kind === "mission" ? run.stops[run.stop] : undefined;
    if (!pointer || (!head && !stop) || mode !== "play" || crashed) {
      if (pointer) pointer.hidden = true;
      return;
    }
    pointer.hidden = false;
    const target = stop && city ? { x: stop.x, y: run.pad ? run.deck : city.groundAt(stop.x, stop.z) + Math.min(stop.height, 160) * 0.6, z: stop.z } : head!.gate;
    screen.set(target.x, target.y, target.z).project(camera);
    const behind = screen.z > 1;
    let x = screen.x;
    let y = screen.y;
    if (behind) {
      x = -x;
      y = -y;
    }
    const onScreen = !behind && Math.abs(x) < 0.9 && Math.abs(y) < 0.85;
    pointer.dataset.mode = onScreen ? "on" : "edge";
    if (!onScreen) {
      const scale = 0.88 / Math.max(Math.abs(x), Math.abs(y) / 0.95, 0.0001);
      x *= scale;
      y *= scale;
    }
    const w = viewWidth;
    const h = viewHeight;
    const angle = Math.atan2(-y, x);
    pointer.style.transform = `translate(${((x + 1) / 2) * w}px, ${((1 - y) / 2) * h}px)`;
    pointer.style.setProperty("--angle", `${angle}rad`);
    const p = glider.body.position;
    const metres = Math.hypot(target.x - p.x, target.y - p.y, target.z - p.z);
    if (stop) {
      if (pointerDistance) pointerDistance.textContent = `${run.pad ? "Land here" : `📷 ${stop.name}`} · ${metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(1)} km`}`;
      pointer.dataset.kind = "photo";
      return;
    }
    if (pointerDistance) pointerDistance.textContent = head!.gate.kind === "climb" ? `Climb to ${Math.round(head!.gate.y)} m` : `${Math.round(metres)} m`;
    pointer.dataset.kind = head!.gate.kind;
  }

  function updateHud() {
    const t = glider.telemetry;
    const set = (name: string, text: string) => {
      const el = hud.get(name);
      if (el && el.textContent !== text) el.textContent = text;
    };
    set("time", timed() ? formatTime(clock) : `${Math.ceil(clock)}`);
    set("score", `${score()}`);
    const ringsLabel = hud.get("rings")?.previousElementSibling;
    const ringsWord = run.pad ? "To the pad" : run.kind === "mission" ? "Photos" : "Rings";
    if (ringsLabel && ringsLabel.textContent !== ringsWord) ringsLabel.textContent = ringsWord;
    set("rings", run.pad ? `${Math.round(Math.hypot(glider.body.position.x - run.pad.x, glider.body.position.z - run.pad.z))}` : run.kind === "daily" ? `${run.done}/${DAILY_RINGS}` : run.kind === "mission" ? `${run.stop}/${run.stops.length}` : `${ringsPassed}`);
    const clean = run.kind === "daily" ? `${run.missed} missed` : run.pad ? "metres" : run.kind === "mission" ? "taken" : flightStreak >= streakTarget ? `Best ${flightStreak} clean` : `Clean ${streak}/${streakTarget}`;
    if (streakUnit && streakUnit.textContent !== clean) streakUnit.textContent = clean;
    const holding = countdown > 0;
    set("speed", `${holding ? 72 : Math.round(t.airspeed * 3.6)}`);
    // Height above the land under the plane, which is what a pilot feels.
    const land = city ? city.groundAt(glider.body.position.x, glider.body.position.z) : 0;
    set("alt", `${Math.max(0, Math.round((holding ? glider.body.position.y : t.altitude) - land))}`);
    set("vario", `${t.vario >= 0 ? "+" : "−"}${Math.abs(t.vario).toFixed(1)}`);
    root.classList.toggle("is-rising", t.vario - t.airVy > 1 && !crashed && countdown <= 0);
    root.classList.toggle("is-stalling", t.stalled && !crashed);
    root.classList.toggle("is-hurry", mode === "play" && !timed() && clock < 10 && !crashed);
    root.classList.toggle("is-boosting", boosting && !crashed);
    root.classList.toggle("is-gusting", gust > 0 && !crashed);
    const charge = boost.toFixed(3);
    if (meter) meter.style.setProperty("--charge", charge);
    if (boostRing) boostRing.style.setProperty("--charge", charge);
    root.classList.toggle("is-boost-empty", mode === "play" && boost <= 0.02);
    root.classList.toggle("is-boost-low", mode === "play" && boost > 0.02 && boost < 0.25);
    if (coach && coach.classList.contains("is-shown") && elapsed > coachUntil) coach.classList.remove("is-shown");
    // Hints for a first flight.
    if (mode === "play" && countdown <= 0 && !crashed) {
      if (flightTime > 8 && flightTime < 13 && city) {
        const where = run.kind === "daily" ? "Today's route wind" : run.kind === "mission" ? "This mission's wind" : pick === "live" && breezeFrom(weather) ? `Today's real wind over ${city.data.name}` : `The usual wind over ${city.data.name}`;
        hint("wind-push", `${where}: ${windWords()}. It drifts the plane, so aim a little upwind of each ring.`, 6);
      }
      if (run.kind === "daily" && flightTime > 0.3 && flightTime < 6) hint("daily", `Today's route: ${DAILY_RINGS} rings, the same for everyone. A missed ring adds ${MISS_PENALTY} seconds.${run.ghost ? " The see-through plane is your best run." : ""}`, 5.5);
      if (run.pad && flightTime > 0.3 && flightTime < 6) hint(`land-${run.pad.id}`, touchFirst ? "Follow the rings down. Drag down to descend, let go to flatten out just above the mark." : "Follow the rings down. Hold ↓ to descend, let go to flatten out just above the mark.", 7);
      else if (run.kind === "mission" && flightTime > 0.3 && flightTime < 6) hint(`mission-${run.mission?.id}`, `Photo stops: ${run.stops.map((s) => s.name).join(" → ")}. Fly close past each one.`, 6);
      if (flightTime > 0.3 && flightTime < 6) hint("steer", touchFirst ? "Drag anywhere to steer. Follow the arrow to the next ring." : "Steer with the arrow keys or the mouse. Follow the arrow to the next ring.");
      else if (flightTime > 7 && ringsPassed >= 1) hint("boost", touchFirst ? "Hold the Boost button for a burst of speed." : "Hold Space for a burst of speed. The bar under the clock shows what is left.");
      if (flightTime > 6 && gates[0]?.gate.kind === "speed") hint("speed", "Gold ring: cross it above 110 km/h. Boost into it!");
      if (run.kind === "free" && clock < 24 && ringsPassed > 2) hint("bank", "Running low on time? A gentle landing on open ground banks what is left.", 6);
      if (run.kind === "free" && flightTime > 16 && (life?.flockAt(glider.body.position) ?? -1) >= 0) hint("birds", `The ${life!.birds} are circling in rising air. Turn with them for lift.`, 5);
      if (t.stalled) hint("stall", "Too slow. Push the nose down a little to pick up speed.");
      if (flightTime > 6 && gates[0]?.gate.kind === "climb") hint("climb", "Mint ring: circle inside the rising air to climb, then fly through.");
    }
    set("combo", `×${multiplier()}`);
    if (city && windBadge) {
      // The wind where the plane is, gusts included, against its track: the arrow
      // points the way the air is pushing, so up (as on the heading-up map) is a tailwind.
      const p = glider.body.position;
      const k = shear(p.y - city.groundAt(p.x, p.z));
      const w = { x: (city.breeze.x + gustNow.x) * k, z: (city.breeze.z + gustNow.z) * k };
      const kmh = Math.round(Math.hypot(w.x, w.z) * 3.6);
      const v = glider.body.velocity;
      const { rel, side } = windSide(w, countdown > 0 ? flightStart?.heading ?? 0 : Math.atan2(v.x, -v.z));
      windTurn += Math.atan2(Math.sin(rel - windTurn), Math.cos(rel - windTurn));
      if (windArrow) windArrow.style.transform = `rotate(${((windTurn * 180) / Math.PI).toFixed(1)}deg)`;
      if (windSpeed && windSpeed.textContent !== `${kmh}`) windSpeed.textContent = `${kmh}`;
      const gusting = gustNow.level > 0.2 && countdown <= 0 && !crashed;
      const word = kmh < 2 ? "Calm" : gusting ? `Gust · ${side}` : side;
      if (windSideLabel && windSideLabel.textContent !== word) windSideLabel.textContent = word;
      windBadge.dataset.side = kmh < 2 ? "calm" : side === "Tailwind" ? "tail" : side === "Headwind" ? "head" : "cross";
      windBadge.classList.toggle("is-gust", gusting);
    }
    if (count) {
      const n = Math.ceil(countdown);
      const text = countdown > 0 ? String(n) : countdown > -0.6 && mode === "play" && flightTime < 0.8 ? "Fly!" : "";
      if (count.textContent !== text) count.textContent = text;
      count.hidden = !text;
    }
    if (mode === "play" && !crashed && countdown <= 0) sound?.wind(t.airspeed);
  }

  function render() {
    renderer.shadowMap.needsUpdate = true;
    syncPlane();
    updateCamera(true);
    built?.update(elapsed);
    life?.update(elapsed, 0, plane, 0);
    if (built) built.render(scene, camera);
    else renderer.render(scene, camera);
  }

  const cpu: number[] = [];
  function loop(now: number) {
    const began = performance.now();
    frameBody(now);
    if (debug) {
      cpu.push(performance.now() - began);
      if (cpu.length > 600) cpu.shift();
    }
  }
  function frameBody(now: number) {
    frame = 0;
    if (compiling || preparingFlight) {
      last = 0;
      frame = requestAnimationFrame(loop);
      return;
    }
    if (!visible || document.hidden || mode !== "play" || !city || minimap.isOpen) {
      last = 0;
      return;
    }
    const raw = last ? (now - last) / 1000 : STEP;
    // Software rendering is capped; hardware keeps the display cadence.
    if (quality === 0 && last && raw < 1 / 40) {
      frame = requestAnimationFrame(loop);
      return;
    }
    last = now;
    acc += Math.min(raw, 0.05) * warp;
    while (acc >= STEP) {
      prevPos.set(glider.body.position.x, glider.body.position.y, glider.body.position.z);
      prevQuat.set(glider.body.quaternion.x, glider.body.quaternion.y, glider.body.quaternion.z, glider.body.quaternion.w);
      physics(STEP);
      elapsed += STEP;
      acc -= STEP;
    }
    syncPlane();
    // Physics ticks at 120 Hz, frames at whatever the screen does: show the plane
    // between its last two states, so it glides instead of stepping unevenly.
    if (prevPos.distanceToSquared(plane.position) < 2500) {
      const t = acc / STEP;
      plane.position.lerpVectors(prevPos, plane.position, t);
      plane.quaternion.copy(prevQuat.slerp(plane.quaternion, t));
    }
    if (!crashed && !rollout && countdown <= 0) updateTrails();
    if (city) {
      const k = shear(plane.position.y - city.groundAt(plane.position.x, plane.position.z));
      const w = { x: (city.breeze.x + gustNow.x) * k, z: (city.breeze.z + gustNow.z) * k };
      windLines.update(Math.min(raw, 0.1), plane.position, w, gustNow.level, mode === "play" && !crashed && countdown <= 0 && !pin && !stillMotion.matches, night);
    }
    ghostPlane.visible = mode === "play" && timed() && !!run.ghost && !crashed && ghostAt(run.ghost, countdown > 0 ? 0 : flightTime + acc, ghostPlane.position, ghostPlane.quaternion);
    life?.update(elapsed, Math.min(raw, 0.1), plane, mode === "play" && !crashed && !rollout && countdown <= 0 && streak >= 4 ? 1 : 0);
    if (snap && mode === "play") takePhoto();
    updateCamera(false, Math.min(raw, 0.1));
    // Debug views stream around the near part of the frame, as play does around the plane.
    if (pin) built?.updateStream(pin.pos.x + (pin.look.x - pin.pos.x) * 0.3, pin.pos.z + (pin.look.z - pin.pos.z) * 0.3);
    else built?.updateStream(glider.body.position.x, glider.body.position.z);
    gates.forEach(({ mesh, gate, orb }, i) => {
      mesh.rotation.z = gate.kind === "climb" ? elapsed * 0.15 : elapsed * 0.4 + i;
      if (orb) {
        orb.rotation.set(elapsed * 1.3, elapsed * 0.9, 0);
        orb.scale.setScalar(1 + Math.sin(elapsed * 5) * 0.08);
      }
    });
    if (padMark && run.pad) {
      // The beam is for finding the pad from afar; up close it clears so the mark shows.
      const beam = padMark.getObjectByName("beam") as THREE.Mesh;
      (beam.material as THREE.MeshBasicMaterial).opacity = clamp((plane.position.distanceTo(padMark.position) - 70) / 420, 0, 1);
    }
    built?.update(elapsed);
    bursts.update(Math.min(raw, 0.05));
    // Tags for the five nearest unstamped places within reach, so the sky never fills with labels.
    // A tag that would land on top of a nearer one waits until the plane is close
    // enough to tell the two apart (Dubai Marina's towers stand shoulder to shoulder).
    if (++labelTick % 15 === 0 || labelsDirty) {
      labelsDirty = false;
      const near = labels
        .filter(({ name, sprite }) => mode === "play" && !crashed && !stamped.has(name) && sprite.position.distanceToSquared(plane.position) < 1800 * 1800)
        .sort((a, b) => a.sprite.position.distanceToSquared(plane.position) - b.sprite.position.distanceToSquared(plane.position))
        .slice(0, 12);
      // Float each tag just above the roofs around its place (tiles stream in, so re-check).
      if (city) {
        for (const l of near) {
          const spot = spots.find((p) => p.name === l.name);
          if (!spot) continue;
          const land = city.groundAt(spot.x, spot.z);
          const top = Math.max(spot.height + land, 20 + land, city.roofAt(spot.x, spot.z, spot.radius + 60));
          l.sprite.position.y = Math.min(top, 600 + land) + 30;
        }
      }
      camera.updateMatrixWorld();
      const px = camera.projectionMatrix.elements[0], py = camera.projectionMatrix.elements[5];
      const shown: [number, number, number, number][] = [];
      const keep: typeof labels = [];
      for (const l of near) {
        if (keep.length >= 5) break;
        tagNdc.copy(l.sprite.position).project(camera);
        if (tagNdc.z > 1) continue;
        // A tag already showing gets a little slack, so two near the edge don't swap back and forth.
        const pad = l.sprite.visible ? -0.01 : 0.01;
        const hw = (l.sprite.scale.x * px) / 2 + pad, h = l.sprite.scale.y * py + pad;
        const box: [number, number, number, number] = [tagNdc.x - hw, tagNdc.y, tagNdc.x + hw, tagNdc.y + h];
        if (shown.some(([x0, y0, x1, y1]) => box[0] < x1 && box[2] > x0 && box[1] < y1 && box[3] > y0)) continue;
        shown.push(box);
        keep.push(l);
      }
      for (const l of labels) l.sprite.visible = keep.includes(l);
    }
    if (mode === "play") {
      updateHud();
      minimap.update(mapState());
    }
    updatePointer();
    renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
    if (built) built.render(scene, camera);
    else renderer.render(scene, camera);
    // Debug only: grab consecutive frames, read straight after drawing.
    if (debug && grabs > 0) {
      grabs--;
      (window as unknown as { skyFrames: string[] }).skyFrames.push(canvas!.toDataURL("image/png"));
    }
    frame = requestAnimationFrame(loop);
  }
  function start() {
    if (!frame && visible && mode === "play" && !document.hidden && city) frame = requestAnimationFrame(loop);
  }

  /* ---------------- Size, visibility, input ---------------- */
  function resize() {
    const w = root.clientWidth;
    const h = root.clientHeight;
    if (!w || !h) return;
    viewWidth = w;
    viewHeight = h;
    renderer.setSize(w, h, false);
    built?.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (!frame && city) render();
  }
  const sizes = new ResizeObserver(resize);
  sizes.observe(root);
  const seen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    start();
  });
  seen.observe(root);

  /**
   * Before a flight: the whole ring of tiles at full detail, every shader
   * compiled and the night glow warmed up, behind a progress bar. Then the
   * countdown starts and nothing loads or compiles mid-flight.
   */
  const progressBar = q("[data-sky-progress]");
  const progressLabel = q("[data-sky-loading-label]");
  let preparing = 0;
  async function prepareFlight() {
    if (!built || !city) {
      // No city yet: its own load will start the flight; never leave the bar up.
      root.classList.remove("is-preparing");
      return;
    }
    const ticket = ++preparing;
    const world = built;
    root.classList.add("is-preparing");
    // The HUD shows this flight from the start, not the background flight's numbers.
    updateHud();
    if (progressLabel) progressLabel.textContent = `Preparing ${city.data.name}…`;
    const show = (f: number) => progressBar?.style.setProperty("--progress", (0.1 + f * 0.75).toFixed(3));
    show(0);
    preparingFlight = true;
    // Each flight starts somewhere random in the city, never where the last one did.
    const starts = launchSpots(city);
    const lastKey = `sky-launch-${city.data.id}`;
    const last = stored(lastKey) - 1;
    let pick = Math.floor(Math.random() * starts.length);
    if (pick === last && starts.length > 1) pick = (pick + 1 + Math.floor(Math.random() * (starts.length - 1))) % starts.length;
    // A timed run starts where it always does: the day's spot, or the mission's run-in.
    setupRun(city);
    if (run.kind === "daily") {
      const roofs = await skyRoof;
      if (ticket !== preparing) return;
      skyRoofNow = roofs;
    }
    const free = run.kind === "free";
    if (free && !chosenStart) stored(lastKey, pick + 1);
    const start = { ...starts[run.kind === "daily" ? run.seed % starts.length : pick] };
    if (run.pad) Object.assign(start, padStart(run.pad, run.deck), { name: run.mission?.title });
    else if (run.kind === "mission") {
      const m = missionStart(run.stops);
      const above = starts[0].y - city.groundAt(starts[0].x, starts[0].z);
      Object.assign(start, { x: m.x, z: m.z, heading: m.heading, y: above + city.groundAt(m.x, m.z), name: run.mission?.title });
    }
    if (free && chosenStart) {
      // The reader's own spot: face the nearest landmark or postcard worth flying to.
      const { x, z, name } = chosenStart;
      const targets = [...city.landmarks, ...(city.index.postcards ?? [])].filter((p) => Math.hypot(p.x - x, p.z - z) > 700);
      const aimAt = targets.reduce<{ x: number; z: number } | null>((a, b) => (!a || Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a), null);
      const above = start.y - city.groundAt(start.x, start.z);
      Object.assign(start, { x, z, y: above + city.groundAt(x, z), heading: aimAt ? Math.atan2(aimAt.x - x, -(aimAt.z - z)) : start.heading, name: name.replace(/^near /, "") });
    }
    if (progressLabel && start.name) progressLabel.textContent = `Preparing ${city.data.name}: ${start.name}…`;
    await world.prepare(start.x, start.z, show);
    if (ticket !== preparing || world !== built) return;
    // Tiles there are loaded now: start well clear of the nearby roofs.
    start.y = Math.max(start.y, courseCity(city).roofAt(start.x, start.z, 300) + 70);
    flightStart = start;
    launch();
    show(1);
    await Promise.race([
      Promise.resolve()
        .then(() => renderer.compileAsync(scene, camera))
        .catch(() => undefined),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    if (ticket !== preparing || world !== built) return;
    // Frames drawn behind the bar: the first compiles anything left and warms the
    // glow pipeline; the rest time this GPU on this city, so flight starts at a
    // resolution that holds 60 fps instead of discovering it by stuttering.
    syncPlane();
    updateCamera(true);
    const gl = renderer.getContext();
    const pixel = new Uint8Array(4);
    const timeFrame = () => {
      const t = performance.now();
      renderer.shadowMap.needsUpdate = renderer.shadowMap.enabled;
      world.render(scene, camera);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // waits for the GPU
      return performance.now() - t;
    };
    timeFrame();
    if (!fixedRes && !software) {
      renderScale = 1;
      applyRatio();
      resize();
      const times = [timeFrame(), timeFrame(), timeFrame(), timeFrame(), timeFrame()].sort((a, b) => a - b);
      const ms = times[2];
      // Cost scales with pixels: aim for ~12 ms of GPU time per frame.
      renderScale = Math.max(0.75, Math.min(1, Math.sqrt(14 / Math.max(ms, 1))));
      applyRatio();
      resize();
    }
    progressBar?.style.setProperty("--progress", "1");
    preparingFlight = false;
    root.classList.remove("is-preparing");
    if (progressLabel) progressLabel.textContent = "Loading the city…";
    // The countdown was held during preparation. Fly the exact course we warmed.
    updateHud();
  }

  /** Fly again: in play, from the next start spot (loading it behind the bar). */
  function relaunch() {
    launch();
    if (mode === "play") void prepareFlight();
  }

  function setMode(next: "attract" | "play") {
    mode = next;
    built?.setPlaying(next === "play");
    if (next !== "play" && preparing) {
      preparing++;
      preparingFlight = false;
      root.classList.remove("is-preparing");
    }
    root.dataset.skyMode = next;
    minimap.setVisible(next === "play");
    window.dispatchEvent(new CustomEvent("sky-play", { detail: next === "play" }));
    keys.clear();
    stick.active = false;
    aim.on = false;
    input.roll = input.pitch = 0;
    if (next === "play") {
      sound ??= createSound();
      sound?.setMuted(muted);
    } else sound?.wind(0);
    applyQuality();
    launch();
    if (next === "play") void prepareFlight();
    if (next === "play") {
      say(`You have the controls over ${city?.data.name ?? "the city"}. Fly through the rings before the clock runs out. Arrow keys or WASD, or aim with the mouse. Hold Space to boost, R to relaunch, Escape to land.`);
      q("[data-sky-exit]")?.focus();
    } else {
      boostHeld = false;
      updateHud();
      say("");
      syncDailyButton();
    }
    requestAnimationFrame(resize);
    start();
  }
  const onKey = (event: KeyboardEvent) => {
    if (mode !== "play") return;
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    if (minimap.isOpen) {
      if (event.type === "keydown" && (key === "Escape" || key === "m")) minimap.closeFull();
      return;
    }
    if (event.type === "keydown") {
      if (key === "Escape") return setMode("attract");
      if (key === "r" || (key === " " && crashed)) {
        event.preventDefault();
        relaunch();
        return;
      }
      if (key === "m" && !preparingFlight && minimap.openFull(mapState())) {
        keys.clear();
        boostHeld = false;
        return;
      }
      if (key === "n") return toggleSound();
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " "].includes(key)) event.preventDefault();
      keys.add(key);
    } else keys.delete(key);
  };
  const down = (event: PointerEvent) => {
    if (mode !== "play" || event.target !== canvas || event.pointerType === "mouse") return;
    stick.active = true;
    stick.ox = event.clientX;
    stick.oy = event.clientY;
    stick.x = stick.y = 0;
    canvas.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent) => {
    if (stick.active) {
      const reach = Math.min(innerWidth, innerHeight) * 0.18;
      stick.x = clamp((event.clientX - stick.ox) / reach, -1, 1);
      stick.y = clamp((event.clientY - stick.oy) / reach, -1, 1);
      return;
    }
    if (event.pointerType !== "mouse" || mode !== "play") return;
    // Mouse aim: the further from the centre, the harder the turn or climb.
    const box = canvas.getBoundingClientRect();
    const reach = Math.min(box.width, box.height) * 0.32;
    const dx = (event.clientX - box.left - box.width / 2) / reach;
    const dy = (event.clientY - box.top - box.height / 2) / reach;
    const dead = (v: number) => (Math.abs(v) < 0.08 ? 0 : clamp(v - Math.sign(v) * 0.08, -1, 1));
    aim.x = dead(dx);
    aim.y = dead(dy);
    aim.on = true;
  };
  const up = () => {
    stick.active = false;
  };
  const leave = () => {
    aim.on = false;
  };
  // The on-screen boost button, and the right mouse button, fire the booster while held.
  let boostHeld = false;
  const boostButton = q<HTMLButtonElement>("[data-sky-boost]");
  const holdBoost = (on: boolean) => (event: Event) => {
    if (on) event.preventDefault();
    boostHeld = on;
  };
  boostButton?.addEventListener("pointerdown", holdBoost(true));
  boostButton?.addEventListener("pointerup", holdBoost(false));
  boostButton?.addEventListener("pointerleave", holdBoost(false));
  boostButton?.addEventListener("pointercancel", holdBoost(false));
  canvas.addEventListener("contextmenu", (event) => mode === "play" && event.preventDefault());
  canvas.addEventListener("mousedown", (event) => event.button === 2 && mode === "play" && (boostHeld = true));
  canvas.addEventListener("mouseup", (event) => event.button === 2 && (boostHeld = false));
  function toggleSound() {
    muted = !muted;
    stored("sky-muted", muted ? 1 : 0);
    sound?.setMuted(muted);
    if (soundButton) {
      soundButton.setAttribute("aria-pressed", String(!muted));
      soundButton.textContent = muted ? "Sound off" : "Sound on";
    }
  }
  const click = (event: MouseEvent) => {
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>("button") : null;
    if (!target || !root.contains(target)) return;
    if (target.dataset.city) void setCity(target.dataset.city as CityId);
    if (target.hasAttribute("data-sky-when-toggle")) skyMenu(skyMenuEl?.hidden ?? false);
    if (target.dataset.skyTime) {
      skyMenu(false);
      const next = target.dataset.skyTime as SkyPick;
      if (SKY_PICKS.includes(next) && next !== pick) {
        pick = next;
        stored("sky-pick", SKY_PICKS.indexOf(pick) + 1);
        refreshSky();
        say(skyWords());
      }
    }
    if (target.hasAttribute("data-sky-play")) begin({ kind: "free" });
    if (target.dataset.skyRun) begin({ kind: target.dataset.skyRun === "daily" ? "daily" : "free" });
    if (target.dataset.skyMission) begin({ kind: "mission", mission: target.dataset.skyMission });
    if (target.hasAttribute("data-sky-missions-open")) showMissions(true);
    if (target.hasAttribute("data-sky-missions-close")) showMissions(false);
    if (target.hasAttribute("data-sky-share")) void shareTime();
    if (target.dataset.skyPhoto && city) {
      const shot = photos.shots[Number(target.dataset.skyPhoto)];
      if (shot) savePostcard(shot, city.data.name, location.host);
    }
    if (target.hasAttribute("data-sky-exit")) setMode("attract");
    if (target.hasAttribute("data-sky-relaunch")) relaunch();
    if (target.hasAttribute("data-sky-sound")) toggleSound();
    if (target.hasAttribute("data-sky-assist")) {
      assisted = !assisted;
      target.setAttribute("aria-pressed", String(assisted));
      target.textContent = `Assist ${assisted ? "on" : "off"}`;
      say(assisted ? "Assist on: up climbs, down dives, let go to level out." : "Assist off: the stick moves the elevons directly.");
    }
  };
  /** Start a flight of this kind: from the page, behind the progress bar; in play, straight away. */
  function begin(choice: { kind: RunKind; mission?: string }) {
    runChoice = choice;
    showMissions(false);
    if (mode === "play") {
      relaunch();
      return;
    }
    // Show the progress bar first, then do the heavy switch once it has painted.
    root.classList.add("is-preparing");
    progressBar?.style.setProperty("--progress", "0.04");
    if (progressLabel && city) progressLabel.textContent = `Preparing ${city.data.name}…`;
    requestAnimationFrame(() => setTimeout(() => setMode("play"), 0));
  }

  const missionsEl = q("[data-sky-missions]");
  function showMissions(open: boolean) {
    if (!missionsEl) return;
    missionsEl.hidden = !open;
    if (!open || !city) return;
    const list = missionsEl.querySelector("[data-sky-mission-list]");
    if (!list) return;
    list.replaceChildren(
      ...missionsFor(city.data.id).map((m) => {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.skyMission = m.id;
        const stops = missionStops(m, placesOf(city!));
        const best = bestTime(runKey("mission", city!.data.id, m.id));
        const title = document.createElement("strong");
        title.textContent = m.title;
        const route = document.createElement("span");
        route.className = "mono";
        route.textContent = m.land ? PADS.find((p) => p.id === m.land)?.note ?? "" : m.stops.join(" → ");
        const time = document.createElement("span");
        time.className = "mono sky-mission-time";
        time.textContent = best ? `Best ${formatTime(best)}` : m.land ? `Par ${formatTime(70)}` : stops ? `Par ${formatTime(parTime(stops, missionStart(stops)))}` : "";
        b.append(title, route, time);
        b.disabled = !stops;
        return b;
      }),
    );
    missionsEl.querySelector<HTMLButtonElement>("[data-sky-mission]")?.focus();
  }

  /** The daily-route button: a friend's time to beat, or your own best today. */
  function syncDailyButton() {
    const tag = root.querySelector<HTMLElement>("[data-sky-beat]");
    if (!tag) return;
    const id = city?.data.id ?? current;
    const mine = bestTime(runKey("daily", id, utcDay()));
    const text = friend && friend.city === id ? `Beat ${formatTime(friend.seconds)}` : mine ? `Best ${formatTime(mine)}` : "";
    tag.textContent = text;
    tag.hidden = !text;
  }

  const liveLabel = () => {
    const id = city?.data.id ?? current;
    const temp = weather && Number.isFinite(weather.tempC) ? ` · ${Math.round(weather.tempC)}°` : "";
    return `${cityClock(id)}${temp}`;
  };
  const skyWords = () =>
    pick === "live"
      ? `Live sky over ${city?.data.name ?? "the city"}: ${liveLabel()}${weather ? `, ${weather.label.toLowerCase()}` : ""}.`
      : `${pick[0].toUpperCase()}${pick.slice(1)} sky.`;
  const skyMenuEl = root.querySelector<HTMLElement>(".sky-when-menu");
  const skyToggle = root.querySelector<HTMLButtonElement>("[data-sky-when-toggle]");
  /** Opens or closes the short list of skies under the sky chip. */
  function skyMenu(open: boolean) {
    if (!skyMenuEl || !skyToggle || skyMenuEl.hidden === !open) return;
    skyMenuEl.hidden = !open;
    skyToggle.setAttribute("aria-expanded", String(open));
  }
  const skyMenuAway = (event: Event) => {
    if (skyMenuEl && !skyMenuEl.hidden && !(event.target instanceof Node && event.target.parentElement?.closest("[data-sky-when]"))) skyMenu(false);
  };
  const skyMenuKey = (event: KeyboardEvent) => {
    if (event.key === "Escape" && skyMenuEl && !skyMenuEl.hidden) {
      skyMenu(false);
      skyToggle?.focus();
    }
  };
  const SKY_ICONS: Record<"sun" | "low" | "dusk" | "moon", string> = {
    sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.3 5.3l1.6 1.6M17.1 17.1l1.6 1.6M5.3 18.7l1.6-1.6M17.1 6.9l1.6-1.6"/></svg>',
    low: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6.5 16a5.5 5.5 0 0 1 11 0M3 16h18M7 20h10M12 5v3M5.2 8.7l1.8 1.8M18.8 8.7 17 10.5"/></svg>',
    dusk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 17h18M7 21h10M6.5 17a5.5 5.5 0 0 1 11 0M12 4v5M9.6 6.8 12 9.2l2.4-2.4"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M19.5 14.6A7.8 7.8 0 0 1 9.4 4.5a7.8 7.8 0 1 0 10.1 10.1Z"/></svg>',
  };
  const SKY_NAMES: Record<SkyPick, [string, string]> = { live: ["Live sky", ""], morning: ["Morning", "Sunrise"], afternoon: ["Afternoon", "High sun"], evening: ["Evening", "Golden"], dusk: ["After sunset", "Blue hour"], night: ["Night", "Lights"] };
  const syncTimeButtons = () => {
    root.querySelectorAll<HTMLButtonElement>("[data-sky-time]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.skyTime === pick)));
    const [name, sub] = SKY_NAMES[pick];
    const label = root.querySelector<HTMLElement>("[data-sky-when-label]");
    if (label) label.textContent = name;
    const icon = root.querySelector<HTMLElement>("[data-sky-when-icon]");
    if (icon) icon.innerHTML = SKY_ICONS[sky.night ? (sky.dusk > 0.3 ? "dusk" : "moon") : sky.elev < 14 ? "low" : "sun"];
    const whenSub = root.querySelector<HTMLElement>("[data-sky-when-sub]");
    if (whenSub) {
      whenSub.textContent = pick === "live" ? cityClock(city?.data.id ?? current) : sub;
      if (pick === "live" && weather && Number.isFinite(weather.tempC)) {
        const temp = document.createElement("span");
        temp.className = "sky-temp";
        temp.textContent = ` · ${Math.round(weather.tempC)}°`;
        whenSub.append(temp);
      }
    }
    skyToggle?.setAttribute("aria-label", `Sky: ${pick === "live" ? `live, ${liveLabel()}` : name}. Change the sky`);
    const live = root.querySelector<HTMLElement>("[data-sky-live]");
    if (live) {
      const id = city?.data.id ?? current;
      live.textContent = cityClock(id);
      if (weather && Number.isFinite(weather.tempC)) {
        const temp = document.createElement("span");
        temp.className = "sky-temp";
        temp.textContent = ` · ${Math.round(weather.tempC)}°`;
        live.append(temp);
      }
      live.closest("button")?.setAttribute("title", weather ? `${weather.label} in ${city?.data.name ?? "the city"} now` : "The real sky over the city now");
    }
  };
  let skyTicket = 0;
  /** Works out the sky again (the sun moves, the weather changes) and hands it to the city. */
  function refreshSky() {
    const id = city?.data.id ?? current;
    if (pick === "live") {
      const ticket = ++skyTicket;
      void liveWeather(id).then((w) => {
        if (ticket !== skyTicket || pick !== "live" || (city?.data.id ?? current) !== id) return;
        weather = w;
        applySky();
      });
    } else skyTicket++;
    applySky();
  }
  /** Holds the frame on screen and lets it fade, so the city changes light instead of cutting to it. */
  function fadeSky() {
    if (!built || !city || mode !== "play" || document.hidden || stillMotion.matches) return;
    render();
    const held = document.createElement("canvas");
    held.width = canvas!.width;
    held.height = canvas!.height;
    held.className = "sky-held";
    held.setAttribute("aria-hidden", "true");
    held.getContext("2d")?.drawImage(canvas!, 0, 0);
    root.querySelector(".sky-held")?.remove();
    canvas!.after(held);
    // Two frames on, the new sky has been drawn underneath.
    requestAnimationFrame(() => requestAnimationFrame(() => held.classList.add("is-gone")));
    setTimeout(() => held.remove(), 1400);
  }
  function applySky() {
    applyWind();
    const was = sky;
    sky = skyFor(pick, city?.data.id ?? current, pick === "live" ? weather : null);
    night = sky.night;
    if (was.night !== night || Math.abs(was.dusk - sky.dusk) > 0.1 || Math.abs(was.elev - sky.elev) > 3) fadeSky();
    theme();
  }
  const skyTimer = setInterval(() => {
    if (pick === "live" && !document.hidden) refreshSky();
  }, 5 * 60_000);
  const theme = () => {
    built?.setSky(sky);
    life?.setNight(night, sky.elev < 9);
    syncTimeButtons();
    root.dataset.skyTheme = night ? "dark" : "light";
    applyQuality();
    if (built) {
      scene.environment = built.environment;
      scene.environmentIntensity = built.environmentIntensity;
    }
    if (city && !frame) render();
  };
  const contextLost = (event: Event) => {
    event.preventDefault();
    root.classList.add("is-unsupported");
  };
  window.addEventListener("keydown", onKey);
  window.addEventListener("keyup", onKey);
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("pointerleave", leave);
  canvas.addEventListener("webglcontextlost", contextLost);
  root.addEventListener("click", click);
  document.addEventListener("pointerdown", skyMenuAway);
  document.addEventListener("keydown", skyMenuKey);
  window.addEventListener("portfolio-theme-change", theme);
  syncTimeButtons();
  root.dataset.skyTheme = night ? "dark" : "light";
  document.addEventListener("visibilitychange", start);
  if (soundButton) {
    soundButton.setAttribute("aria-pressed", String(!muted));
    soundButton.textContent = muted ? "Sound off" : "Sound on";
  }

  if (debug) {
    Object.assign(window, {
      skyDebug: {
        landmarks: () => city?.landmarks ?? [],
        ground: (x: number, z: number) => city?.groundAt(x, z) ?? 0,
        mapPoint: (x: number, z: number) => minimap.clientPoint(x, z),
        cpu: () => {
          const sorted = [...cpu].sort((a, b) => a - b);
          return { p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * 0.95)], max: sorted.at(-1) };
        },
        grab: (n: number) => {
          (window as unknown as { skyFrames: string[] }).skyFrames = [];
          grabs = n;
        },
        view: (px: number, py: number, pz: number, tx: number, ty: number, tz: number, fov = 60) => {
          pin = { pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(tx, ty, tz), fov };
          plane.visible = false;
          countdown = 0;
          glider.launch(px, py + 400, pz, 0, 0);
        },
        run: () => ({ ...run, wind: { breeze: city?.breeze, gust: gustNow, gusts: gusts.length }, frames: run.frames.length, ghost: run.ghost ? { time: run.ghost.time, frames: run.ghost.frames.length / 7 } : null, flightTime, clock, crashed: !!crashed, gates: gates.map((g) => ({ x: Math.round(g.gate.x), y: Math.round(g.gate.y), z: Math.round(g.gate.z), kind: g.gate.kind })) }),
        begin: (kind: RunKind, mission?: string) => begin({ kind, mission }),
        life: () => ({ flock: life?.flockAt(glider.body.position), spray: life?.inFountain(glider.body.position), photos: photos.shots.map((s) => s.name), streak, rollout: !!rollout, touch: run.touch, landed }),
        snap: (name: string, x: number, y: number, z: number) => {
          snap = { name, x, y, z };
        },
        streak: (n: number) => {
          streak = n;
          for (let i = 0; i < 80; i++) life?.update(elapsed + 5 + i * 0.1, 0.1, plane, n >= 4 ? 1 : 0);
        },
        autofly: (on: boolean) => {
          autofly = on;
        },
        ghost: () => ({ visible: ghostPlane.visible, at: ghostPlane.position.toArray().map(Math.round), plane: plane.position.toArray().map(Math.round), has: !!run.ghost, timed: timed(), mode }),
        warp: (n: number) => {
          warp = Math.max(1, Math.min(40, n));
        },
        unpin: () => {
          pin = null;
          plane.visible = true;
        },
        thermal: (i: number) => city?.thermals[i],
        place: (x: number, y: number, z: number, heading: number) => {
          countdown = 0;
          glider.launch(x, y, z, -heading, 22);
          contrails.reset();
        },
      },
    });
  }

  if (friend) current = friend.city;
  void setCity(current);

  return {
    sync() {
      if (mode === "attract") {
        cancelAnimationFrame(frame);
        frame = 0;
        if (city) render();
      } else start();
    },
    setCity: (id) => void setCity(id),
    destroy() {
      clearInterval(skyTimer);
      document.removeEventListener("pointerdown", skyMenuAway);
      document.removeEventListener("keydown", skyMenuKey);
      skyTicket++;
      minimap.dispose();
      cancelAnimationFrame(frame);
      sizes.disconnect();
      seen.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKey);
      root.removeEventListener("click", click);
      window.removeEventListener("portfolio-theme-change", theme);
      document.removeEventListener("visibilitychange", start);
      if (mode === "play") window.dispatchEvent(new CustomEvent("sky-play", { detail: false }));
      sound?.stop();
      clearGates();
      contrails.dispose();
      windLines.dispose();
      bursts.dispose();
      clearPad();
      life?.dispose();
      labels.forEach(({ sprite }) => {
        sprite.material.map?.dispose();
        sprite.material.dispose();
      });
      built?.dispose();
      renderer.dispose();
    },
  };
}
