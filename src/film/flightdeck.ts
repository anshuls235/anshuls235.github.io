// 02 At the controls: the flight deck and its pilot. Both are modelled in
// Blender (scripts/blender/flight_deck.py and pilot.py). The room's light is
// baked, so it costs one texture read per pixel; the pilot, his chair and the
// displays are live. Everything here is a function of the scroll position,
// plus his head following the pointer, so nothing moves on its own.
//
// Inside `room` the units are metres with the Blender axes turned to three's:
// x to the right, y up, -z ahead, the floor at 0.
import * as THREE from "three";
import { aimHead, headAngle, headTurn, PoseKeeper, turnBy } from "./pose";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { canvasTex, drawEICAS, drawND, drawPFD, drawSYS } from "./displays";

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Light in the light map is stored divided by this, so it can go past white. */
const LIGHT_RANGE = 6;
/** Where the sun stands for the baked light: ahead, to the left and low. */
export const DECK_SUN = V(-0.4975, 0.2588, -0.828).normalize();
/** The six displays: centre x, in metres. They share one plane. */
const SCREENS = [-0.79, -0.545, -0.165, 0.165, 0.545, 0.79];
/** The captain's hips, at the controls and with the chair run back. */
const SEAT_X = -0.54, SEAT_Y = 0.6, SEAT_AHEAD = 0.1, SEAT_BACK = -0.34;

const eyeU = { value: new THREE.Vector3() }; // the camera, in room metres
/* A still surface: colour times baked light, plus a cheap sheen from a sky that is
   warm where the sun is. No live lights, so phones draw it quickly. */
function stillMaterial(kind: "shell" | "panel" | "prop", maps: { light?: THREE.Texture; art?: THREE.Texture }, power: { value: number }) {
  return new THREE.ShaderMaterial({
    vertexColors: kind !== "panel",
    side: THREE.DoubleSide,
    uniforms: { uLight: { value: maps.light ?? null }, uArt: { value: maps.art ?? null }, uSun: { value: DECK_SUN }, uPower: power, uEye: eyeU },
    defines: kind === "shell" ? { SHELL: 1 } : kind === "panel" ? { PANEL: 1 } : { PROP: 1 },
    vertexShader: /* glsl */ `
      varying vec3 vC; varying vec2 vL; varying vec2 vA; varying vec3 vN; varying vec3 vP;
      #ifdef PANEL
        attribute vec2 uv1;
      #endif
      void main(){
        #ifdef PANEL
          vA = uv; vL = uv1; vC = vec3(1.);
        #elif defined(SHELL)
          vL = uv; vC = color.rgb;
        #else
          vC = color.rgb;
        #endif
        vN = normalize(normal); vP = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uLight, uArt; uniform vec3 uSun; uniform float uPower; uniform vec3 uEye;
      varying vec3 vC; varying vec2 vL; varying vec2 vA; varying vec3 vN; varying vec3 vP;
      void main(){
        vec3 base = vC, lit = vec3(1.);
        #ifdef PANEL
          base = texture2D(uArt, vA).rgb;
        #endif
        #ifdef PROP
          base = vC * 2.;
        #else
          lit = texture2D(uLight, vL).rgb * ${LIGHT_RANGE.toFixed(1)};
        #endif
        #ifdef PANEL
          lit = lit / (1. + .7 * lit); lit = mix(vec3(dot(lit, vec3(.3, .55, .15))), lit, .3);
        #endif
        vec3 c = base * lit;
        #ifdef PANEL
          // printed legends are lit from behind once the deck has power
          float ink = smoothstep(.30, .75, max(base.r, max(base.g, base.b)));
          c += base * ink * (.55 * uPower);
        #endif
        #ifndef PROP
          // a soft sheen from the sky ahead and the lamp behind
          vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
          vec3 v = normalize(uEye - vP), r = reflect(-v, n);
          float fr = .03 + .11 * pow(1. - max(dot(n, v), 0.), 5.);
          vec3 env = mix(vec3(.10,.12,.13), vec3(1.5,1.0,.68), smoothstep(.25, .95, dot(r, uSun))) + vec3(.35,.45,.5) * smoothstep(.2, .8, -r.z) * step(0., r.y);
          c += env * fr * (.35 + .65 * min(1., dot(lit, vec3(.4))));
        #endif
        c *= .55 + .45 * uPower;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/* The pilot is drawn like his portrait on the site: his own colours carry most of
   the light, the cockpit's sun and glow shape him, and a rim lifts him off the deck. */
const SKIN = new THREE.Color(0.68, 0.655, 0.66); // takes the drawn face down to the light of the cabin
function drawnMaterial(params: THREE.MeshStandardMaterialParameters, self: number, rim: number, round = 0, second?: { map: THREE.Texture; k: { value: number } }) {
  const m = new THREE.MeshStandardMaterial({ metalness: 0, ...params });
  if (second || params.map) m.toneMapped = false; // his painted colours stay as painted
  m.onBeforeCompile = (s) => {
    if (second) {
      s.uniforms.map2 = { value: second.map }; s.uniforms.k2 = second.k;
      s.fragmentShader = `uniform sampler2D map2; uniform float k2;\n${s.fragmentShader}`.replace("#include <map_fragment>", "diffuseColor *= mix(texture2D(map, vMapUv), texture2D(map2, vMapUv), k2);");
    }
    // Hair is lit as one soft mass, with only a hint of each lock.
    if (round) s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n objectNormal = normalize(mix(normalize(objectNormal), normalize(position), ${round.toFixed(2)}));`);
    s.fragmentShader = s.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       { float f = pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
         totalEmissiveRadiance += diffuseColor.rgb * ${self.toFixed(2)} + mix(vec3(.10,.42,.40), vec3(1.,.62,.34), saturate(normal.y * .5 + .5)) * f * ${rim.toFixed(2)}; }`,
    );
  };
  m.customProgramCacheKey = () => `drawn${self}${rim}${round}${second ? 2 : 1}`;
  return m;
}

export async function glb(loader: GLTFLoader, url: string) {
  let buf: ArrayBuffer | null = null;
  if ("DecompressionStream" in window) {
    try {
      const res = await fetch(url + ".gz");
      if (res.ok) {
        const raw = await res.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
        // A host may already have unzipped it on the way.
        buf = head[0] === 0x1f && head[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : raw;
      }
    } catch { buf = null; }
  }
  if (!buf) { const res = await fetch(url); if (!res.ok) throw new Error(url); buf = await res.arrayBuffer(); }
  return loader.parseAsync(buf, "");
}

type Shot = { eye: THREE.Vector3; look: THREE.Vector3; fov: number };

export interface FlightDeck {
  group: THREE.Group;
  lights: THREE.Object3D[];
  readonly ready: boolean;
  /** q runs 0..1 through the scene. Sets the camera too. Returns true while something still settles. */
  update(q: number, camera: THREE.PerspectiveCamera, aspect: number, eye: THREE.Vector3): boolean;
  hide(): void;
  /** Pointer in -1..1 across the stage, or null when it leaves. */
  point(x: number, y: number, on: boolean): void;
  /** True when a tap lands on him: he winks back. */
  /** Degrees his head is turned from his chest, for the tests. */
  headAngle(): number | null;
  /** Degrees his head is turned from his chest, for the tests. */
  headAngle(): number | null;
  tap(ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera): boolean;
}

export function buildFlightDeck(base: string, small: boolean, changed: () => void): FlightDeck {
  const group = new THREE.Group(), room = new THREE.Group();
  room.rotation.y = -Math.PI / 2;      // ahead becomes the film's +x
  room.position.set(0, -1.22, -SEAT_X); // the captain's eyes sit at the group's origin
  group.add(room);
  group.scale.setScalar(0.1);          // the film's unit is 10 m
  group.visible = false;

  const power = { value: 0 };
  const texLoader = new THREE.TextureLoader();
  const tex = (file: string, srgb = true) => {
    const t = texLoader.load(`${base}assets/film/deck/${file}`, changed);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
  };
  const size = small ? "-1024" : "";
  const light = tex(`light${size}.webp`), art = tex(`panels${size}.webp`), face = tex("face.webp"), laugh = tex("smile.webp"), iris = tex("eye.webp");
  face.wrapS = laugh.wrapS = THREE.RepeatWrapping;
  const smiling = { value: 0 }; // crossfades the straight face and the smile, both painted from his photos

  // Displays: one plane each, dark until the deck has power.
  const paint = (d: (g: CanvasRenderingContext2D, w: number, h: number) => void) => canvasTex(512, 512, d);
  const pfd = paint(drawPFD), nd = paint(drawND), eicas = paint(drawEICAS), sys = paint(drawSYS);
  const screens = [pfd, nd, eicas, sys, nd, pfd].map((map, i) => {
    const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, color: 0 });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.215, 0.215), m);
    s.position.set(SCREENS[i], 0.7289, -0.8157); s.rotation.x = -Math.atan2(0.0292, 0.213);
    room.add(s);
    return m;
  });

  const swivel = new THREE.Group(); // the captain's chair and the captain
  swivel.position.set(SEAT_X, SEAT_Y, -SEAT_AHEAD);
  room.add(swivel);

  // Live light, for him and his chair only. The room's own light is baked.
  const sun = new THREE.DirectionalLight("#ffc48c", 0);
  sun.castShadow = true; sun.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024);
  const cam = sun.shadow.camera as THREE.OrthographicCamera;
  cam.left = cam.bottom = -0.085; cam.right = cam.top = 0.085; cam.near = 0.02; cam.far = 0.6;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.0012; sun.shadow.radius = 3;
  const cabin = new THREE.DirectionalLight("#ffd9b8", 0), glow = new THREE.DirectionalLight("#7fe9dc", 0);
  const lights = [sun, sun.target, cabin, cabin.target, glow, glow.target];

  let mixer: THREE.AnimationMixer | null = null, keeper: PoseKeeper | null = null, clip = 0;
  let head: THREE.Bone | null = null, neck: THREE.Bone | null = null, chest: THREE.Bone | null = null;
  const headRest = new THREE.Quaternion();
  const eyes: { o: THREE.Object3D; rest: THREE.Quaternion }[] = [];
  let faceMesh: THREE.SkinnedMesh | null = null;
  const pilot = new THREE.Group();
  const body: THREE.Object3D[] = [];
  let ready = false;

  void (async () => {
    const loader = new GLTFLoader();
    const [deck, man] = await Promise.all([glb(loader, `${base}assets/film/deck/deck.glb`), glb(loader, `${base}assets/film/deck/pilot.glb`)]);
    deck.scene.updateMatrixWorld(true);
    const mats: Record<string, THREE.Material> = {
      shell: stillMaterial("shell", { light }, power), panels: stillMaterial("panel", { light, art }, power), props: stillMaterial("prop", {}, power),
      seat: drawnMaterial({ vertexColors: true, roughness: 0.62 }, 0.42, 0.05),
    };
    for (const name of ["shell", "panels", "props", "seat"]) {
      const m = deck.scene.getObjectByName(name) as THREE.Mesh;
      m.material = mats[name]; m.frustumCulled = false;
      m.castShadow = name === "shell" || name === "seat"; m.receiveShadow = name === "seat";
      (name === "seat" ? swivel : room).add(m);
    }
    man.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true;
        if (m.morphTargetInfluences) { faceMesh = m as THREE.SkinnedMesh; m.material = drawnMaterial({ map: face, color: SKIN, roughness: 0.75 }, 0.5, 0.06, 0, { map: laugh, k: smiling }); }
        else if (o.name.startsWith("teeth")) { m.material = drawnMaterial({ map: laugh, color: SKIN, roughness: 0.6, side: THREE.DoubleSide }, 0.5, 0); m.castShadow = false; }
        else if (o.name === "hair") m.material = drawnMaterial({ vertexColors: true, color: new THREE.Color(0.42, 0.5, 0.68), roughness: 0.72, side: THREE.DoubleSide }, 0.16, 0.07, 0.6);
        else if (o.name.startsWith("eye")) { m.material = drawnMaterial({ map: iris, roughness: 0.2 }, 0.34, 0); m.castShadow = false; eyes.push({ o, rest: o.quaternion.clone() }); }
        else m.material = drawnMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }, 0.20, 0.08);
        body.push(m);
      }
      // The mesh and the bone are both called head; the loader may number one of them.
      if ((o as THREE.Bone).isBone && /^head(_\d+)?$/.test(o.name)) head = o as THREE.Bone;
      if (o.name === "neck02") neck = o as THREE.Bone;
      if (o.name === "spine01") chest = o as THREE.Bone;
    });
    pilot.add(man.scene);
    pilot.rotation.y = Math.PI; pilot.position.set(0, -0.089, 0.007);
    swivel.add(pilot);
    mixer = new THREE.AnimationMixer(man.scene);
    clip = man.animations[0].duration;
    // In the bind pose he faces straight ahead: remember what that looks like from the chest.
    man.scene.updateMatrixWorld(true);
    if (head && chest) headRest.copy((head as THREE.Bone).getWorldQuaternion(new THREE.Quaternion())).invert().multiply((chest as THREE.Bone).getWorldQuaternion(new THREE.Quaternion()));
    mixer.clipAction(man.animations[0]).play();
    keeper = new PoseKeeper(mixer, [head, neck].flatMap((b) => (b ? [b as THREE.Bone] : [])));
    ready = true;
    changed();
  })().catch(() => {});

  const shots = (narrow: boolean, aspect: number): Shot[] => narrow
    ? [
        { eye: V(-0.1, 1.27, -0.5), look: V(-0.12, 1.16, -5), fov: 66 },
        { eye: V(-0.1, 1.33, 1.78), look: V(-0.27, 1.0, -0.6), fov: 62 },
        { eye: V(-0.24, 1.28, 1.62), look: V(-0.5, 0.88, 0.3), fov: 56 },
      ]
    : [
        { eye: V(-0.1, 1.27, -0.5), look: V(-0.14, 1.16, -5), fov: 54 },
        { eye: V(0.1, 1.36, 1.62), look: V(-0.1, 1.05, -0.6), fov: aspect > 2 ? 44 : 50 },
        { eye: V(0.02, 1.27, 1.86), look: V(aspect > 1.2 ? -0.22 : -0.42, 1.03, 0.1), fov: aspect > 2 ? 31.5 : 36.5 },
      ];

  const target = { x: 0, y: 0, on: 0 }, now = { x: 0, y: 0, on: 0 };
  let last = 0, wink = -1;
  const e = new THREE.Euler(), pilotQ = new THREE.Quaternion();
  const eyeP = V(0, 0, 0), lookP = V(0, 0, 0);

  return {
    group, lights,
    get ready() { return ready; },
    hide() { group.visible = false; sun.intensity = cabin.intensity = glow.intensity = 0; now.on = now.x = now.y = 0; },
    point(x, y, on) { target.x = x; target.y = y; target.on = on ? 1 : 0; changed(); },
    headAngle() { if (!head || !chest) return null; head.updateWorldMatrix(true, false); chest.updateWorldMatrix(true, false); return headAngle(head, chest, headRest); },
    tap(nx, ny, camera) {
      if (!ready || wink >= 0) return false;
      const r = new THREE.Raycaster(); r.setFromCamera(new THREE.Vector2(nx, ny), camera);
      const c = V(0, 0, 0); head!.getWorldPosition(c);
      if (r.ray.distanceToPoint(c) > 0.034) return false;
      wink = 0; changed(); return true;
    },
    update(q, camera, aspect, eye) {
      const narrow = aspect < 0.9;
      group.visible = true; group.position.copy(eye);
      const t = performance.now(), dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016; last = t;

      const back = ss(0.04, 0.42, q), close = ss(0.44, 0.76, q), turn = ss(0.42, 0.78, q);
      const lit = ss(0.05, 0.3, q);
      power.value = lit;
      screens.forEach((m, i) => m.color.setScalar(Math.min(1, Math.max(0, lit * 1.7 - Math.abs(i - 2.5) * 0.14)) * 0.92));

      // The chair runs back on its rails, then swivels toward the aisle.
      const slide = ss(0.0, 0.42, turn), spin = ss(0.16, 1, turn);
      swivel.position.z = -lerp(SEAT_AHEAD, SEAT_BACK, slide);
      swivel.rotation.y = -1.91 * spin;

      // Camera: at the glass, back between the seats, then in on him.
      const [a, b, c] = shots(narrow, aspect);
      eyeP.copy(a.eye).lerp(b.eye, back).lerp(c.eye, close); lookP.copy(a.look).lerp(b.look, back).lerp(c.look, close);
      eyeU.value.copy(eyeP);
      camera.up.set(0, 1, 0); camera.fov = lerp(lerp(a.fov, b.fov, back), c.fov, close);
      group.updateMatrixWorld(true);
      camera.position.copy(room.localToWorld(eyeP)); camera.lookAt(room.localToWorld(lookP)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();

      sun.intensity = 3.6; cabin.intensity = lerp(0.9, 2.1, turn); glow.intensity = 0.3;
      const mid = room.localToWorld(V(SEAT_X, 1.0, 0.1)), dir = (v: THREE.Vector3) => v.applyQuaternion(room.getWorldQuaternion(new THREE.Quaternion()));
      for (const l of [sun, cabin, glow]) { l.target.position.copy(mid); l.target.updateMatrixWorld(); }
      sun.position.copy(mid).addScaledVector(dir(DECK_SUN.clone()), 0.35);
      cabin.position.copy(mid).addScaledVector(dir(V(0.7, 0.55, 1).normalize()), 0.3);
      glow.position.copy(mid).addScaledVector(dir(V(0.35, -0.5, -0.8).normalize()), 0.3);

      let busy = false;
      if (ready && keeper) {
        keeper.begin(Math.min(0.9999, spin * 0.75 + slide * 0.25) * clip);
        // His head and eyes follow the pointer once he has turned round.
        const see = ss(0.72, 0.86, q), k = 1 - Math.exp(-dt * 7);
        const want = target.on * see;
        now.on += (want - now.on) * k; now.x += (target.x - now.x) * k; now.y += (target.y - now.y) * k;
        busy = Math.abs(want - now.on) > 0.004 || (now.on > 0.01 && Math.abs(target.x - now.x) + Math.abs(target.y - now.y) > 0.006);
        if (head) (head as THREE.Bone).scale.setScalar(1.08); // a drawn figure reads better with a touch more head
        pilot.updateMatrixWorld(true); pilot.getWorldQuaternion(pilotQ);
        const yaw = now.x * now.on, pitch = -now.y * now.on;
        const go = headTurn(yaw * 0.26 + 0.26 * spin, pitch * 0.14); // meet the camera's eye, then follow the pointer
        aimHead(neck, head, go, pilotQ);
        // The eyes reach the camera a little before the head does.
        const lead = ss(0.45, 0.7, turn) - ss(0.7, 1, turn);
        for (const y of eyes) { y.o.quaternion.copy(y.rest); y.o.updateMatrixWorld(true); turnBy(y.o, new THREE.Quaternion().setFromEuler(e.set(pitch * 0.12, yaw * 0.26 - lead * 0.35, 0, "YXZ")), pilotQ); }
        const f = (faceMesh as THREE.SkinnedMesh | null)?.morphTargetInfluences;
        if (f) {
          const blink = Math.max(0, 1 - Math.abs(turn - 0.5) / 0.07);
          if (wink >= 0) { wink += dt / 0.55; if (wink >= 1) wink = -1; else busy = true; }
          f[0] = smiling.value = ss(0.55, 0.74, q); // he is already smiling as he comes round
          f[1] = blink; f[2] = Math.max(blink, wink >= 0 ? Math.min(1, Math.sin(Math.PI * wink) * 1.6) : 0);
        }
      }
      if (!busy) last = 0;
      return busy;
    },
  };
}
