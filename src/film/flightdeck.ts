// 02 At the controls: the flight deck and its pilot. Both are modelled in
// Blender (scripts/blender/cockpit). The room's light is
// baked, so it costs one texture read per pixel; the pilot, his chair and the
// displays are live. Everything here is a function of the scroll position,
// plus his head following the pointer, so nothing moves on its own. Colour,
// creases, worn edges and light are baked from procedural materials in Cycles;
// deck-light.ts adds what changes with the camera.
//
// Inside `room` the units are metres with the Blender axes turned to three's:
// x to the right, y up, -z ahead, the floor at 0.
import * as THREE from "three";
import { aimHead, BLINK_S, DEG, headAngle, headTurn, lidAt, lifeAt, lookAtPoint, PoseKeeper, SMILE_AT, SMILE_S, turnBy } from "./pose";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { buildGlass, DECK_SUN, deckLight, inCabin, LIGHT_GLSL, LIGHT_VERTEX, lightUniforms } from "./deck-light";
import { canvasTex, drawEICAS, drawND, drawPFD, drawSYS } from "./displays";

const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export { DECK_SUN };
/** Light in the baked picture is stored divided by this, so it can go past white,
    and to the power 2/3, so the dark corners keep their steps. */
const LIGHT_RANGE = 3;
/** The six displays: centre x, in metres. They share one plane. */
const SCREENS = [-0.79, -0.545, -0.165, 0.165, 0.545, 0.79];
/** The captain's hips, at the controls and with the chair run back. */
const SEAT_X = -0.54, SEAT_Y = 0.6, SEAT_AHEAD = -0.03, SEAT_BACK = -0.52, SEAT_IN = 0.06;
/** How far the folds of his smile show, 0 to 1. */
const creases = { value: 0 };

const air = deckLight();
/* A still surface: its baked look, plus the bright windshield mirrored in it. No
   live lights, so phones draw it quickly. The vertex colour holds how rough and
   how shiny each part is; on props it is the light itself. */
function stillMaterial(kind: "shell" | "panel" | "prop", maps: { light?: THREE.Texture; art?: THREE.Texture }) {
  return new THREE.ShaderMaterial({
    vertexColors: kind !== "panel",
    side: THREE.DoubleSide,
    uniforms: { uLight: { value: maps.light ?? null }, uArt: { value: maps.art ?? null }, ...lightUniforms(air) },
    defines: kind === "shell" ? { SHELL: 1 } : kind === "panel" ? { PANEL: 1 } : { PROP: 1 },
    vertexShader: /* glsl */ `${LIGHT_VERTEX}
      varying vec3 vC; varying vec2 vL; varying vec2 vA; varying vec3 vN;
      #ifdef PANEL
        attribute vec2 uv1;
      #endif
      void main(){
        #ifdef PANEL
          vA = uv; vL = uv1; vC = vec3(.42, .5, 0.);
        #elif defined(SHELL)
          vL = uv; vC = color.rgb;
        #else
          vC = color.rgb;
        #endif
        vN = mat3(uToRoom) * mat3(modelMatrix) * normal;
        vRoom = (uToRoom * modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: /* glsl */ `${LIGHT_GLSL}
      uniform sampler2D uLight, uArt; uniform float uPower;
      varying vec3 vC; varying vec2 vL; varying vec2 vA; varying vec3 vN;
      void main(){
        vec3 n = normalize(vN), v = normalize(uEye - vRoom), c; if (dot(n, v) < 0.) n = -n;
        float rough = vC.r, shiny = vC.g, open = 1.;
        #ifdef PROP
          c = vC * 2.; rough = .38; shiny = .45; open = min(1., .25 + dot(c, vec3(2.)));
        #else
          vec3 lit = pow(texture2D(uLight, vL).rgb, vec3(1.5)) * ${LIGHT_RANGE.toFixed(1)}; float y = dot(lit, vec3(.3, .55, .15));
          #ifdef PANEL
            vec3 base = texture2D(uArt, vA).rgb;
            lit = lit / (1. + .5 * lit); c = base * mix(vec3(dot(lit, vec3(.3, .55, .15))), lit, .55);
            // printed legends are lit from behind once the deck has power
            c += base * smoothstep(.30, .75, max(base.r, max(base.g, base.b))) * (.55 * uPower);
            open = min(1., .3 + 2. * y);
          #else
            c = lit;
            // Every crease and scuff in the picture also breaks up the sheen.
            vec3 px = dFdx(vRoom), py = dFdy(vRoom); float hx = dFdx(y), hy = dFdy(y), k = .010 / (y + .02);
            vec3 r1 = cross(py, n), r2 = cross(n, px); float det = dot(px, r1);
            n = normalize(n - (hx * r1 + hy * r2) * k / (abs(det) + 1e-9) * sign(det) * step(1e-9, abs(det)) * .5);
            open = min(1., .15 + 5. * y);
          #endif
        #endif
        if (shiny > .02) {
          float fr = .045 + .40 * pow(1. - max(dot(n, v), 0.), 5.);
          c += windowIn(vRoom, reflect(-v, n), rough) * fr * shiny * open * (1.5 - rough);
        }
        c *= .55 + .45 * uPower;
        c += cabinAir();
        c += (dh(gl_FragCoord.xy * .37) - .5) * .006 * (.25 + c); // finer than the picture's own steps
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/* A lit display under glass: the lamp behind the seats and a few fingerprints show on it. */
const displayMaterial = (map: THREE.Texture) => new THREE.ShaderMaterial({
  uniforms: { map: { value: map }, uOn: { value: 0 }, ...lightUniforms(air) }, toneMapped: false,
  vertexShader: `${LIGHT_VERTEX} varying vec2 vS; void main(){ vS = uv; vRoom = (uToRoom * modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
  fragmentShader: /* glsl */ `uniform sampler2D map; uniform float uOn; varying vec2 vS; ${LIGHT_GLSL}
    void main(){
      vec3 v = normalize(vRoom - uEye), r = vec3(v.x, v.y, -v.z); // the room behind, mirrored
      vec2 q = vRoom.xy * 38.; float print = smoothstep(.55, .9, dn(q)) * (.5 + .5 * sin(length(fract(q * .5) - .5) * 60.));
      float lamp = exp(-14. * dot(r.xy - vec2(.05, .16), r.xy - vec2(.05, .16)));
      vec3 c = texture2D(map, vS).rgb * uOn + vec3(1., .80, .60) * lamp * (.035 + .05 * print) + vec3(.012, .013, .014);
      vec2 e = abs(vS - .5); c *= 1. - .35 * smoothstep(.44, .5, max(e.x, e.y));
      gl_FragColor = vec4(c + cabinAir() * .5, 1.);
      #include <colorspace_fragment>
    }`,
});

/* What the captain's seat sees of the cockpit, rendered in Blender and kept as nine
   numbers a colour (scripts/blender/flight-deck/probe.py), in room axes. He, his
   clothes and his chair are lit by it, so they belong to the room they sit in. */
const PROBE = [[0.7882, 0.5344, 0.3825], [-0.0364, -0.0387, -0.0437], [-0.1101, -0.0534, 0.0094], [0.0042, 0.0138, 0.0194], [-0.0308, -0.0235, -0.0205], [-0.1374, -0.0532, -0.0309], [0.7841, 0.4885, 0.3138], [0.225, 0.1242, 0.0732], [0.2889, 0.1762, 0.1169]].map((c) => V(c[0], c[1], c[2]));
/** The same light with the room turned a quarter, as it stands in the film. */
function cabinProbe() {
  const [c, y, z, x, xy, yz, z2, xz, x2] = PROBE, k = Math.sqrt(3) / 2, mix = (a: THREE.Vector3, p: number, b: THREE.Vector3, q: number) => a.clone().multiplyScalar(p).addScaledVector(b, q);
  return new THREE.LightProbe(new THREE.SphericalHarmonics3().set([c.clone(), y.clone(), x.clone(), z.clone().negate(), yz.clone().negate(), xy.clone(), mix(z2, -0.5, x2, k), xz.clone().negate(), mix(z2, k, x2, 0.5)]), 0);
}

/* The captain and his chair: ordinary lit surfaces, with the low sun catching their
   edges. Skin also lets a little light through, redder where it turns away. */
type Look = { self?: number; rim?: number; edge?: number; round?: number; cloth?: boolean; skin?: boolean; hair?: boolean };
function drawnMaterial(params: THREE.MeshStandardMaterialParameters, { self = 0, rim = 0.05, edge = 0.8, round = 0, cloth = false, skin = false, hair = false }: Look = {}) {
  const m = new THREE.MeshStandardMaterial({ metalness: 0, ...params });
  m.onBeforeCompile = (s) => {
    inCabin(s, air);
    if (skin) s.uniforms.uCrease = creases;
    // His clothes: x and y of the fold in red and green, the shade inside it in blue.
    if (cloth) s.fragmentShader = s.fragmentShader
      .replace("#include <color_fragment>", "#include <color_fragment>\n vec3 fold = texture2D(normalMap, vNormalMapUv).xyz; diffuseColor.rgb *= mix(.42, 1.08, fold.b);")
      .replace("#include <normal_fragment_maps>", "vec2 tilt = (fold.xy * 2. - 1.) * normalScale; normal = normalize(tbn * vec3(tilt, sqrt(max(.05, 1. - dot(tilt, tilt)))));");
    // Low sun from behind leaves white sparks on lids, lips and hair tips seen edge on; `edge` draws that light instead.
    if (!cloth) s.fragmentShader = s.fragmentShader.replace("#include <lights_physical_pars_fragment>", THREE.ShaderChunk.lights_physical_pars_fragment.replace("vec3 irradiance = dotNL * directLight.color;", "vec3 irradiance = dotNL * directLight.color;\n irradiance *= smoothstep(.05, .4, dot(geometryNormal, geometryViewDir));"));
    // His skin: relief in red and green, how matt it is in blue.
    if (skin) s.fragmentShader = s.fragmentShader
      .replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n material.specularF90 = .3; { float hairy = smoothstep(.05, .16, dot(diffuseColor.rgb, vec3(.33))); material.specularColor *= hairy; material.specularF90 *= hairy; }")
      .replace("#include <roughnessmap_fragment>", "vec3 pore = texture2D(normalMap, vNormalMapUv).xyz; float roughnessFactor = pore.b;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        // The folds of a smile, from nose to mouth and under the eyes, drawn in his own skin's coordinates.
        float fx = abs(vMapUv.x - .5), fc = .070 + .045 * smoothstep(.53, .71, vMapUv.y), fd = (fx - fc) / .0125;
        float foldA = exp(-fd * fd) * smoothstep(.520, .560, vMapUv.y) * smoothstep(.735, .690, vMapUv.y) * ${hair ? "0." : "uCrease"};
        float ue = (vMapUv.y - (.4475 - .010 * pow((fx - .080) / .032, 2.))) / .0036, foldB = exp(-ue * ue) * smoothstep(.040, .055, fx) * smoothstep(.122, .105, fx) * ${hair ? "0." : "uCrease"};
        diffuseColor.rgb *= 1. - vec3(.20, .30, .32) * foldA - vec3(.10, .16, .17) * foldB;`)
      .replace("#include <normal_fragment_maps>", "vec2 tilt = (pore.xy * 2. - 1.) * normalScale; tilt.x += sign(vMapUv.x - .5) * fd * foldA * .55; normal = normalize(tbn * vec3(tilt, sqrt(max(.05, 1. - dot(tilt, tilt)))));")
      .replace("vec3 irradiance = dotNL * directLight.color;", "vec3 through = vec3(.34, .15, .09); vec3 irradiance = saturate((vec3(dot(geometryNormal, directLight.direction)) + through) / ((1. + through) * (1. + through))) * directLight.color;");
    // Hair is lit as one soft mass, with only a hint of each lock; the dark layer under the locks has no shine.
    if (round) s.fragmentShader = s.fragmentShader.replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(1., roughness, smoothstep(.0010, .0030, vColor.g));").replace("#include <lights_physical_fragment>", "#include <lights_physical_fragment>\n material.specularColor *= mix(.15, .42, smoothstep(.003, .016, vColor.g)) * smoothstep(.0010, .0030, vColor.g) * smoothstep(.75, 1.05, vColor.b / max(vColor.g, 1e-4)); material.specularF90 *= smoothstep(.75, 1.05, vColor.b / max(vColor.g, 1e-4));");
    // Each lock is a ribbon of many strands: they part toward the tips, and each has its own shade.
    if (round) s.fragmentShader = s.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>
        float strand = 0., far = 1.;
        if (vUv.x > .005) {
          float slot = floor(vUv.x * 64.), across = fract(vUv.x * 64.), along = vUv.y, wide = STRANDS * across + sin(along * 6. + slot) * .3, id = floor(wide), px = fwidth(vUv.x) * 64. * STRANDS;
          float r1 = fract(sin(id * 12.99 + slot * 78.23) * 43758.55), r2 = fract(sin(id * 39.35 + slot * 11.13) * 24634.63); strand = fract(wide) - .5;
          float tip = (.60 + .40 * r1) * (1. - .30 * pow(abs(across * 2. - 1.), 3.)), w = .66 * (1. - smoothstep(tip - .40, tip, along)) * smoothstep(-.02, .02 + .10 * r2, along);
          far = smoothstep(.5, 1.5, px);
          diffuseColor.a = mix(clamp((w - abs(strand)) / max(px, .04) + .5, 0., 1.), min(1., 2. * w), far);
          if (diffuseColor.a < .04) discard;
          diffuseColor.rgb *= mix(.45, 1.65, r2) * mix(.62 + .5 * cos(strand * 3.1), .72, far) * mix(.85, 1.1, smoothstep(0., .3, along));
        }`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        if (vUv.x > .005) { vec3 over = dFdx(vViewPosition) * dFdy(vUv).y - dFdy(vViewPosition) * dFdx(vUv).y; normal = normalize(normal + normalize(over + 1e-9) * strand * 1.1 * (1. - far)); }`);
    if (round) s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>\n objectNormal = normalize(mix(normalize(objectNormal), normalize(position), ${round.toFixed(2)}));`);
    s.fragmentShader = `uniform vec3 uSunV; ${skin ? "uniform float uCrease;" : ""}\n${s.fragmentShader}`.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       { // cloth pressed flat against cloth can hold a stray direction: only a surface that really turns away gets a rim, in the jacket's own blue
         float turned = ${cloth ? "smoothstep(.85, .45, abs(dot(normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition))), normalize(vViewPosition))))" : "1."};
         float f = turned * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 3.);
         totalEmissiveRadiance += diffuseColor.rgb * ${self.toFixed(2)} + mix(${cloth ? "vec3(.10,.12,.24)" : "vec3(.10,.42,.40)"}, vec3(1.,.62,.34), saturate(normal.y * .5 + .5)) * f * ${rim.toFixed(2)};
         // the low sun behind him, catching his edge
         totalEmissiveRadiance += vec3(1., .56, .24) * pow(1. - saturate(dot(normal, normalize(vViewPosition))), 2.2) * pow(saturate(dot(normal, uSunV) * .75 + .25), 2.) * saturate(-uSunV.z) * ${edge.toFixed(2)}${cloth ? " * turned" : ""}${round ? "" : " * (gl_FrontFacing ? smoothstep(-.10, .04, dot(normal, normalize(vViewPosition))) : 0.)"}; }`,
    );
  };
  if (round) { m.defines = { ...m.defines, USE_UV: "", STRANDS: "15." }; m.alphaToCoverage = true; }
  m.customProgramCacheKey = () => `drawn${self}${rim}${edge}${round}${cloth}${skin}${hair}`;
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
  /** He breathes and blinks while this is true, so the scene wants redrawing. */
  readonly alive: boolean;
  /** Hold him still, on a device that draws the scene too slowly. */
  rest(): void;
  /** q runs 0..1 through the scene. Sets the camera too. Returns true while something still settles. */
  update(q: number, camera: THREE.PerspectiveCamera, aspect: number, eye: THREE.Vector3): boolean;
  hide(): void;
  /** Pointer in -1..1 across the stage, or null when it leaves. */
  point(x: number, y: number, on: boolean): void;
  /** Degrees his head is turned from his chest, for the tests. */
  headAngle(): number | null;
  /** True when a tap lands on him: he winks back. */
  tap(ndcX: number, ndcY: number, camera: THREE.PerspectiveCamera): boolean;
}

export function buildFlightDeck(base: string, small: boolean, changed: () => void): FlightDeck {
  const group = new THREE.Group(), room = new THREE.Group();
  room.rotation.y = -Math.PI / 2;      // ahead becomes the film's +x
  room.position.set(0, -1.22, -SEAT_X); // the captain's eyes sit at the group's origin
  group.add(room);
  group.scale.setScalar(0.1);          // the film's unit is 10 m
  group.visible = false;

  const power = air.power; power.value = 0;
  const texLoader = new THREE.TextureLoader();
  const tex = (file: string, srgb = true) => {
    const t = texLoader.load(`${base}assets/film/deck/${file}`, changed);
    t.flipY = false; t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 4; return t;
  };
  const size = small ? "-1024" : "";
  const light = tex(`light${size}.webp`), art = tex(`panels${size}.webp`), hide = tex("seat.webp"), folds = tex("cloth.webp", false), pores = tex("skin.webp", false), face = tex(`face${size}.webp`), mane = tex(`hair${size}.webp`), combed = tex("hair-relief.webp", false), iris = tex("eye.webp");
  face.wrapS = pores.wrapS = THREE.RepeatWrapping;

  // Displays: one plane each, dark until the deck has power.
  const paint = (d: (g: CanvasRenderingContext2D, w: number, h: number) => void) => canvasTex(512, 512, d);
  const pfd = paint(drawPFD), nd = paint(drawND), eicas = paint(drawEICAS), sys = paint(drawSYS);
  const screens = [pfd, nd, eicas, sys, nd, pfd].map((map, i) => {
    const m = displayMaterial(map);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.215, 0.215), m);
    s.position.set(SCREENS[i], 0.7289, -0.8157); s.rotation.x = -Math.atan2(0.0292, 0.213);
    room.add(s);
    return m;
  });

  room.add(buildGlass(air));

  const swivel = new THREE.Group(); // the captain's chair and the captain
  swivel.position.set(SEAT_X, SEAT_Y, -SEAT_AHEAD);
  room.add(swivel);

  // Live light, for him and his chair only. The room's own light is baked.
  const sun = new THREE.DirectionalLight("#ffc48c", 0);
  sun.castShadow = true; sun.shadow.mapSize.set(small ? 512 : 1024, small ? 512 : 1024);
  const cam = sun.shadow.camera as THREE.OrthographicCamera;
  cam.left = cam.bottom = -0.085; cam.right = cam.top = 0.085; cam.near = 0.02; cam.far = 0.6;
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.0012; sun.shadow.radius = 3;
  const cabin = new THREE.DirectionalLight("#ffd9b8", 0);
  const room9 = cabinProbe();
  const lights = [room9, sun, sun.target, cabin, cabin.target];

  let mixer: THREE.AnimationMixer | null = null, keeper: PoseKeeper | null = null, clip = 0;
  let head: THREE.Bone | null = null, neck: THREE.Bone | null = null, chest: THREE.Bone | null = null;
  const headRest = new THREE.Quaternion();
  const eyes: { o: THREE.Object3D; rest: THREE.Quaternion; ahead: THREE.Vector3 }[] = [], shoulders: THREE.Bone[] = [];
  let faceMesh: THREE.SkinnedMesh | null = null, jacket: THREE.SkinnedMesh | null = null;
  const pilot = new THREE.Group();
  const body: THREE.Object3D[] = [];
  let ready = false;

  void (async () => {
    const loader = new GLTFLoader();
    const [deck, man] = await Promise.all([glb(loader, `${base}assets/film/deck/deck.glb`), glb(loader, `${base}assets/film/deck/pilot.glb`)]);
    deck.scene.updateMatrixWorld(true);
    const mats: Record<string, THREE.Material> = {
      shell: stillMaterial("shell", { light }), panels: stillMaterial("panel", { light, art }), props: stillMaterial("prop", {}),
      seat: drawnMaterial({ map: hide, color: new THREE.Color(0.62, 0.55, 0.5), roughness: 0.6 }, { rim: 0.03 }),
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
        if (m.morphTargetInfluences && !o.name.startsWith("body")) { faceMesh = m as THREE.SkinnedMesh; m.material = drawnMaterial({ map: face, normalMap: pores, normalScale: new THREE.Vector2(0.9, -0.9) }, { skin: true, edge: 0.3 }); }
        else if (o.name === "mane") m.material = drawnMaterial({ map: mane, normalMap: combed, normalScale: new THREE.Vector2(0.9, -0.9), side: THREE.DoubleSide }, { skin: true, hair: true, edge: 0.2 });
        else if (o.name.startsWith("teeth")) { m.material = new THREE.MeshBasicMaterial({ color: "#1a0f0d", side: THREE.DoubleSide }); m.castShadow = false; } // the dark behind closed lips
        else if (o.name === "hair") m.material = drawnMaterial({ vertexColors: true, color: new THREE.Color(0.56, 0.54, 0.57), roughness: 0.48, side: THREE.DoubleSide }, { rim: 0.05, edge: 0.1, round: 0.35 });
        else if (o.name.startsWith("eye")) { m.material = drawnMaterial({ map: iris, roughness: 0.3 }, { edge: 0, rim: 0 }); m.castShadow = false; eyes.push({ o, rest: o.quaternion.clone(), ahead: V(0, 0, 1) }); }
        else if (o.name.startsWith("body") && (jacket = m as THREE.SkinnedMesh)) m.material = drawnMaterial({ vertexColors: true, roughness: 0.76, side: THREE.DoubleSide, normalMap: folds, normalScale: new THREE.Vector2(1.15, -1.15) }, { rim: 0.08, edge: 0.45, cloth: true });
        body.push(m);
      }
      // The mesh and the bone are both called head; the loader may number one of them.
      if ((o as THREE.Bone).isBone && /^head(_\d+)?$/.test(o.name)) head = o as THREE.Bone;
      if (/^wrist/.test(o.name) && (o as THREE.Bone).isBone) o.scale.setScalar(0.92); // his hands come nearest the camera
      if (o.name === "neck02") neck = o as THREE.Bone;
      if (o.name === "spine01") chest = o as THREE.Bone;
      if (/^clavicle/.test(o.name) && (o as THREE.Bone).isBone) shoulders.push(o as THREE.Bone);
    });
    pilot.add(man.scene);
    pilot.rotation.y = Math.PI; pilot.position.set(0, -0.089, 0.007);
    swivel.add(pilot);
    mixer = new THREE.AnimationMixer(man.scene);
    clip = man.animations[0].duration;
    // In the bind pose he faces straight ahead: remember what that looks like from the chest.
    man.scene.updateMatrixWorld(true);
    if (head && chest) headRest.copy((head as THREE.Bone).getWorldQuaternion(new THREE.Quaternion())).invert().multiply((chest as THREE.Bone).getWorldQuaternion(new THREE.Quaternion()));
    pilot.updateMatrixWorld(true);
    for (const y of eyes) y.ahead.set(0, 0, 1).applyQuaternion(pilot.getWorldQuaternion(new THREE.Quaternion())).applyQuaternion(y.o.getWorldQuaternion(new THREE.Quaternion()).invert());
    mixer.clipAction(man.animations[0]).play();
    keeper = new PoseKeeper(mixer, [head, neck, chest, ...shoulders].flatMap((b) => (b ? [b as THREE.Bone] : [])));
    ready = true;
    changed();
  })().catch(() => {});

  const shots = (narrow: boolean, aspect: number): Shot[] => narrow
    ? [
        { eye: V(-0.1, 1.27, -0.5), look: V(-0.12, 1.16, -5), fov: 66 },
        { eye: V(-0.1, 1.33, 1.78), look: V(-0.27, 1.0, -0.6), fov: 62 },
        { eye: V(-0.22, 1.28, 1.80), look: V(-0.46, 0.95, 0.48), fov: 58 },
      ]
    : [
        { eye: V(-0.1, 1.27, -0.5), look: V(-0.14, 1.16, -5), fov: 54 },
        { eye: V(0.1, 1.36, 1.62), look: V(-0.1, 1.05, -0.6), fov: aspect > 2 ? 44 : 50 },
        { eye: V(0.04, 1.27, 2.0), look: V(aspect > 1.2 ? -0.18 : -0.38, 1.03, 0.26), fov: aspect > 2 ? 32.5 : 37.5 },
      ];

  const target = { x: 0, y: 0, on: 0 }, now = { x: 0, y: 0, on: 0 };
  let last = 0, wink = -1, alive = true, smile = 0, smiling = false, smileFrom = 0, smileAt = 0, blinkAt = -1e9;
  const gazeAt = V(0, 0, 0);
  const e = new THREE.Euler(), pilotQ = new THREE.Quaternion();
  const eyeP = V(0, 0, 0), lookP = V(0, 0, 0);

  return {
    group, lights,
    get ready() { return ready; },
    get alive() { return alive && ready && group.visible; },
    rest() { alive = false; },
    hide() { group.visible = false; sun.intensity = cabin.intensity = room9.intensity = 0; now.on = now.x = now.y = 0; },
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

      const back = ss(0.04, 0.42, q), close = ss(0.44, 0.76, q);
      // One clock for the whole turn. His eyes go first, then head, neck, chest and arms
      // (each starts a few frames later in the clip), and the chair swings round last.
      const turn = Math.min(1, Math.max(0, (q - 0.42) / 0.36));
      const lit = ss(0.05, 0.3, q);
      power.value = lit;
      screens.forEach((m, i) => { m.uniforms.uOn.value = Math.min(1, Math.max(0, lit * 1.7 - Math.abs(i - 2.5) * 0.14)) * 0.92; });

      // The chair runs back on its rails until his knees are past the console, then swivels toward the aisle.
      const slide = ss(0.13, 0.53, turn), spin = ss(0.39, 1, turn);
      swivel.position.z = -lerp(SEAT_AHEAD, SEAT_BACK, slide);
      swivel.position.x = SEAT_X + SEAT_IN * spin;
      swivel.rotation.y = -2.05 * spin;

      // Camera: at the glass, back between the seats, then in on him.
      const [a, b, c] = shots(narrow, aspect);
      eyeP.copy(a.eye).lerp(b.eye, back).lerp(c.eye, close); lookP.copy(a.look).lerp(b.look, back).lerp(c.look, close);
      air.eye.value.copy(eyeP);
      camera.up.set(0, 1, 0); camera.fov = lerp(lerp(a.fov, b.fov, back), c.fov, close);
      group.updateMatrixWorld(true); air.toRoom.value.copy(room.matrixWorld).invert();
      camera.position.copy(room.localToWorld(eyeP)); camera.lookAt(room.localToWorld(lookP)); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
      air.sunView.value.copy(DECK_SUN).transformDirection(room.matrixWorld).transformDirection(camera.matrixWorldInverse);

      sun.intensity = 3.6; cabin.intensity = lerp(0.7, 2.25, turn); room9.intensity = 1.5;
      const mid = room.localToWorld(V(SEAT_X, 1.0, lerp(0.1, 0.28, slide))), dir = (v: THREE.Vector3) => v.applyQuaternion(room.getWorldQuaternion(new THREE.Quaternion()));
      for (const l of [sun, cabin]) { l.target.position.copy(mid); l.target.updateMatrixWorld(); }
      sun.position.copy(mid).addScaledVector(dir(DECK_SUN.clone()), 0.35);
      cabin.position.copy(mid).addScaledVector(dir(V(1, 0.6, 0.85).normalize()), 0.3);

      let busy = false;
      if (ready && keeper) {
        keeper.begin(Math.min(0.9999, turn) * clip);
        // His head and eyes follow the pointer once he has turned round.
        const see = ss(0.72, 0.86, q), k = 1 - Math.exp(-dt * 7);
        const want = target.on * see;
        now.on += (want - now.on) * k; now.x += (target.x - now.x) * k; now.y += (target.y - now.y) * k;
        busy = Math.abs(want - now.on) > 0.004 || (now.on > 0.01 && Math.abs(target.x - now.x) + Math.abs(target.y - now.y) > 0.006);
        if (head) (head as THREE.Bone).scale.setScalar(0.96); // his true size beside his shoulders, as his bust has it
        pilot.updateMatrixWorld(true); pilot.getWorldQuaternion(pilotQ);
        const yaw = now.x * now.on, pitch = -now.y * now.on;
        // Breathing, blinking and the small shifts of someone sitting still, each set fresh from his pose.
        const life = lifeAt(t / 1000), calm = alive ? 1 : 0;
        const air2 = life.breath * calm;
        if (chest) turnBy(chest as THREE.Bone, new THREE.Quaternion().setFromEuler(e.set(-0.02 * air2, 0, 0)), pilotQ);
        for (const s of shoulders) turnBy(s, new THREE.Quaternion().setFromEuler(e.set(0, 0, (/L/.test(s.name.slice(-2)) ? 1 : -1) * 0.03 * air2)), pilotQ);
        const settle = ss(0.6, 0.8, q), tilt = 0.014 * settle - 0.02 * Math.sin(Math.PI * ss(0.6, 0.95, q));
        const go = headTurn(yaw * 0.26 + 0.38 * ss(0.02, 0.5, turn) + life.drift * calm, pitch * 0.14 + 0.06 * settle + (life.nod + 0.01 * life.breath) * calm); // meet the camera's eye, then follow the pointer
        aimHead(neck, head, go, pilotQ, tilt + life.lean * calm);
        gazeAt.copy(camera.position); const right = V(1, 0, 0).applyQuaternion(camera.quaternion), up = V(0, 1, 0).applyQuaternion(camera.quaternion), far = head ? (head as THREE.Bone).getWorldPosition(V(0, 0, 0)).distanceTo(camera.position) : 0.1;
        gazeAt.addScaledVector(right, far * (yaw * 0.35 + life.gazeX * calm)).addScaledVector(up, far * (-pitch * 0.3 + life.gazeY * calm));
        const meet = ss(0, 0.14, turn); // the eyes set off first
        for (const y of eyes) lookAtPoint(y.o, y.rest, y.ahead, gazeAt, meet, 24 * DEG); // both at one point, so they converge as eyes do
        if (head) { const h = (head as THREE.Bone).getWorldPosition(V(0, 0, 0)).applyMatrix4(air.toRoom.value); air.head.value.set(h.x, h.y + 0.11, h.z, 0.105); air.chest.value.set(h.x, h.y - 0.22, h.z, 0.20); }
        const hang = (jacket as THREE.SkinnedMesh | null)?.morphTargetInfluences; if (hang) hang[0] = 1 - ss(0.1, 0.75, turn); // his jacket falls differently with his hands on the controls
        const f = (faceMesh as THREE.SkinnedMesh | null)?.morphTargetInfluences;
        if (f) {
          // He is serious at the controls. The smile starts as his head arrives and takes 0.4 s, however the page is scrolled.
          const glad = q > SMILE_AT;
          if (glad !== smiling) { smiling = glad; smileFrom = smile; smileAt = t; if (glad) blinkAt = t + 40; }
          smile = Math.min(1, Math.max(0, smileFrom + ((smiling ? 1 : -1) * (t - smileAt)) / 1000 / SMILE_S)); // by the clock, so a slow device gets there too
          if (smile !== (smiling ? 1 : 0)) busy = true; // keep drawing until it has arrived, also where nothing else moves
          const since = (t - blinkAt) / 1000; if (since >= 0 && since < BLINK_S) busy = true;
          const blink = Math.max(lidAt(since), since > 1.6 ? life.blink * calm : 0); // no second blink on top of the smile's own
          if (wink >= 0) { wink += dt / 0.55; if (wink >= 1) wink = -1; else busy = true; }
          f[0] = smile * smile * (3 - 2 * smile);
          f[1] = blink; f[2] = Math.max(blink, wink >= 0 ? Math.min(1, Math.sin(Math.PI * wink) * 1.6) : 0);
          creases.value = f[0] * 0.3; // a hint of a fold: from the side a deeper one reads as a cut
        }
      }
      if (!busy) last = 0;
      return busy;
    },
  };
}
