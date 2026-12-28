// The captain's hair, beard, brows and lashes. The file holds guide hairs, a few
// points each; the graphics chip grows more hairs round every guide as it draws, so
// nothing is built or sorted on the page. A hair is never thinner than a pixel: far
// away it fades instead, and fewer, fuller hairs are drawn. Phones get the same
// guides as narrow ribbons with several hairs drawn on each.
import * as THREE from "three";
import { LIGHT_GLSL } from "../deck-light";
import { CAPTAIN_GLSL, type CaptainLight } from "./light";
import type { Pack } from "./pack";
import type { Skin } from "./skin";

/** Hairs per guide at arm's length, hairs a real head has for each guide drawn. */
const MOST = 7, REAL = 11;

export interface Hair { parts: THREE.Mesh[]; dispose(): void }

const VERTEX = /* glsl */ `
  #include <common>
  #include <packing>
  precision highp sampler2D;
  uniform sampler2D uGuides; uniform mat4 uToRoom; uniform float uTall, uGuideN, uSpread, uThick, uEach;
  #ifdef ON_SKIN
    uniform sampler2D uMoved; uniform vec3 uBalls[2];
  #endif
  varying vec3 vRoom, vT, vOut; varying vec4 vHair; varying float vU, vSun, vFade, vWho;
  ${LIGHT_GLSL.replace(/varying vec3 vRoom;/g, "")}
  ${CAPTAIN_GLSL}
  const int K = POINTS, COLS = COLUMNS;
  vec4 at(int g, int k){ return texelFetch(uGuides, ivec2((g % COLS) * (K + 1) + k, g / COLS), 0); }
  float h1(float n){ return fract(sin(n * 78.233 + 3.17) * 43758.5453); }
  void main(){
    int G = int(uGuideN), g = gl_InstanceID % G, c = gl_InstanceID / G; float id = float(g) + float(c) * 7919.; vec4 own = at(g, K); vec3 root = at(g, 0).xyz;
    float len = c == 0 ? 1. : .68 + .32 * h1(id), s = position.x * len * float(K - 1); int i = min(int(s), K - 2); float f = s - float(i);
    vec4 b = at(g, i), d = at(g, i + 1); vec3 a = i > 0 ? at(g, i - 1).xyz : 2. * b.xyz - d.xyz, e = i < K - 2 ? at(g, i + 2).xyz : 2. * d.xyz - b.xyz;
    vec3 m0 = .5 * (d.xyz - a), m1 = .5 * (e - b.xyz); float f2 = f * f, f3 = f2 * f;
    vec3 p = (2. * f3 - 3. * f2 + 1.) * b.xyz + (f3 - 2. * f2 + f) * m0 + (3. * f2 - 2. * f3) * d.xyz + (f3 - f2) * m1, t = (6. * f2 - 6. * f) * (b.xyz - d.xyz) + (3. * f2 - 4. * f + 1.) * m0 + (3. * f2 - 2. * f) * m1;
    vec3 out_ = normalize(root - vec3(.001, .055, 0.)), side = normalize(cross(out_, vec3(.13, .96, .24))), along = cross(out_, side);
    // the ones that grew beside it lean together toward the tip
    if (c > 0) { float w = 6.2832 * h1(id + .3), r = sqrt(h1(id + .7)) * uSpread; vec3 o = (side * cos(w) + along * sin(w)) * r; p += o * mix(1., .42, position.x) + out_ * (h1(id + .9) - .55) * uSpread * .7 * position.x; p += (side * sin(position.x * 5. + id) + along * cos(position.x * 4. + id * 1.7)) * uSpread * .12 * position.x; }
    #ifdef ON_SKIN
      vec3 move = texture2D(uMoved, own.xy).xyz; float kind = own.z;
      if (kind > 1.5) { vec3 c0 = uBalls[int(kind - 1.5)], r0 = root - c0, r1 = r0 + move; float turn = atan(r1.y, r1.z) - atan(r0.y, r0.z), cs = cos(turn), sn = sin(turn); vec3 q = p - root; p = root + move + vec3(q.x, q.y * cs + q.z * sn, q.z * cs - q.y * sn); t = vec3(t.x, t.y * cs + t.z * sn, t.z * cs - t.y * sn); }
      else p += move;
      vHair = vec4(1., own.w, kind, position.x);
    #else
      vHair = vec4(mix(b.w, d.w, f), own.x, own.y, position.x);
    #endif
    vec4 w4 = modelMatrix * vec4(p, 1.); mat3 M = mat3(uToRoom) * mat3(modelMatrix); vRoom = (uToRoom * w4).xyz; vT = normalize(M * t); vOut = normalize(M * normalize(mix(out_, normalize(p - vec3(.001, .055, 0.)), .6)));
    vec4 mv = viewMatrix * w4; vec4 clip = projectionMatrix * mv, ahead = projectionMatrix * (mv + viewMatrix * vec4(mat3(modelMatrix) * normalize(t) * .004, 0.)); vec2 wide = vec2(projectionMatrix[1][1] / projectionMatrix[0][0], 1.);
    vec2 dir = (ahead.xy / ahead.w - clip.xy / clip.w) * wide; dir = length(dir) > 1e-7 ? normalize(dir) : vec2(1., 0.);
    float px = length(modelMatrix[0].xyz) * projectionMatrix[1][1] * uTall * .5 / clip.w;     // pixels in a metre of him, here
    float each = uEach;
    #ifdef ON_SKIN
      if (own.z > 1.5) { each = min(each, 1.6); if (c > 0) each = 0.; }
    #endif
    #ifdef ON_SKIN
      float fade = own.z > 1.5 ? smoothstep(2200., 4500., px) : own.z > .5 ? mix(.46, .86, smoothstep(1500., 5000., px)) : mix(.50, 1., smoothstep(1500., 6000., px));
    #else
      float fade = 1.; each *= mix(.34, 1., own.y); // finer hairs along his hairline
    #endif
    float thick = uThick * each * (1. - .72 * position.x * position.x) * (.75 + .5 * h1(id + .1)), r = thick * px, drawn = max(r, .62); vFade = min(1., r / drawn) * fade;
    #ifndef ON_SKIN
      vFade = max(vFade, mix(.12, .5, own.y));
    #endif
    vU = position.y; vWho = h1(id + .45);
    clip.xy += vec2(-dir.y, dir.x) / wide * position.y * drawn * 2. / uTall * clip.w; gl_Position = clip;
    vSun = sunSeen(vRoom + vOut * .006, vOut).y;
  }`;

const FRAGMENT = /* glsl */ `
  #include <common>
  #include <packing>
  ${LIGHT_GLSL}
  ${CAPTAIN_GLSL}
  varying vec3 vT, vOut; varying vec4 vHair; varying float vU, vSun, vFade, vWho;
  float lobe(float th, float shift, float wide){ float x = (th - shift) / wide; return exp(-x * x); }
  // One light on one hair: a bright line off the surface, a broader brown one that went in and came back, and light passing through.
  vec3 strand(vec3 t, vec3 v, vec3 l, vec3 colour, float seed, vec3 n){
    float tl = dot(t, l), tv = dot(t, v), th = (asin(clamp(tl, -1., 1.)) + asin(clamp(tv, -1., 1.))) * .5, cl = sqrt(max(0., 1. - tl * tl)); vec3 lp = normalize(l - t * tl + 1e-4), vp = normalize(v - t * tv + 1e-4); float phi = dot(lp, vp), half_ = sqrt(max(0., .5 + .5 * phi));
    float jit = (seed - .5) * .06; vec3 o = vec3(.022, .0185, .0155) * lobe(th, -.055 + jit, .14) * half_ + colour * 4. * lobe(th, .085 + jit, .21) * (.35 + .65 * half_) * .30;
    o += pow(colour * 9., vec3(1.15)) * .42 * pow(max(0., -phi), 3.) * lobe(th, .03, .20);
    return (o * smoothstep(-.35, .35, dot(n, l)) + colour * .30 * clamp((dot(n, l) + .45) / 1.45, 0., 1.)) * cl; }
  void main(){
    vec3 v = normalize(uEye - vRoom), t = normalize(vT), n = normalize(vOut + .45 * (v - t * dot(t, v))); float seed = vHair.y, tip = vHair.w, a = vFade;
    #ifdef CARD
      // several hairs on one ribbon, running together toward the tip
      float x = vU * .5 + .5, id = seed * 91.; float lines = 0.; for (int k = 0; k < 4; k++) { float c0 = fract(sin(id + float(k) * 12.98) * 437.5) * .8 + .1, w = .16 * (1. - .75 * tip) + .012; lines = max(lines, smoothstep(w, w * .35, abs(x - mix(c0, .5, tip * .55)))); } a *= lines * smoothstep(1., .86, tip);
    #else
      a *= smoothstep(1., .55, abs(vU) * step(.99, vFade)) * smoothstep(1.02, .8, tip);
    #endif
    // each hair picks its own pixels, so hairs lying over one another add up
    #ifndef ON_SKIN
    { float h = fract(52.9829189 * fract(dot(gl_FragCoord.xy + floor(seed * 211.) * vec2(5.13, 3.71) + floor(vWho * 97.) * vec2(2.17, 7.31), vec2(.06711056, .00583715)))); a = mix(a, clamp((a - h) * 1.6 + .5, 0., 1.), smoothstep(.15, .85, vHair.z)); } // softer along his hairline, where single hairs lie on bare skin
    #endif
    if (a < .05) discard;
    float deep = vHair.x * vHair.x, ao = .10 + .90 * deep; vec3 colour = mix(vec3(.0066, .0051, .0044), vec3(.0098, .0072, .0058), seed * seed);
    #ifdef ON_SKIN
      ao = vHair.z > .5 && vHair.z < 1.5 ? .34 : mix(.32, .42, tip); colour *= vHair.z > 1.5 ? .4 : vHair.z > .5 ? .42 : .40;
    #endif
    vec3 l = LAMP_AT - vRoom; float far = length(l); l /= far;
    vec3 c = strand(t, v, l, colour, seed, n) * uLampC * (2.2 / (far * far)) * ao * 1.25;
    #ifdef ON_SKIN
      const float back = .12;      // short hair lies in the shade of its neighbours: little of the light behind him gets through
    #else
      const float back = 1.;
    #endif
    c += strand(t, v, SUN_AT, colour, seed, n) * uSunC * uPower * vSun * ao * 1.5 * back;
    c += strand(t, v, RIM_D, colour, seed, n) * uRimC * ao * 1.1 * back;
    vec3 r = reflect(-v, normalize(n)); c += (colour * .32 * roomLight(n) + vec3(.0034, .0030, .0026) * roomLight(r) * (.4 + .6 * abs(dot(t, normalize(vec3(.8, .2, .5)))))) * ao;
    #ifdef ON_SKIN
      float haze = vHair.z < .5 ? .3 : .8; if (vHair.z < .5) c *= .55;  // his beard is near black, whatever the sun does
    #else
      const float haze = 1.;
    #endif
    gl_FragColor = vec4(c + cabinAir() * haze, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** A flat strip: x runs root to tip, y from edge to edge. */
function ribbon(steps: number) {
  const g = new THREE.InstancedBufferGeometry(), p: number[] = [], t: number[] = [];
  for (let i = 0; i <= steps; i++) { p.push(i / steps, -1, 0, i / steps, 1, 0); if (i < steps) { const a = i * 2; t.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
  g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); g.setIndex(t); return g;
}

/** Guides laid out as a picture of numbers: each hair's points in a row, then a spare one for what belongs to the whole hair. */
function guides(pack: Pack, name: string, extra: (i: number, k: number) => number, whole: (i: number) => number[]) {
  const { k: unit, points: K } = pack.meta[name] as { k: number; points: number }, root = pack.real(`${name}Root`), step = pack.whole(`${name}Step`), n = root.length / 3, cols = Math.max(1, Math.floor(1024 / (K + 1))), W = cols * (K + 1), H = Math.ceil(n / cols), d = new Float32Array(W * H * 4);
  for (let i = 0; i < n; i++) {
    let o = (Math.floor(i / cols) * W + (i % cols) * (K + 1)) * 4; const p = [root[i * 3], root[i * 3 + 1], root[i * 3 + 2]];
    for (let k = 0; k < K; k++, o += 4) { if (k) for (let c = 0; c < 3; c++) p[c] += step[(i * (K - 1) + k - 1) * 3 + c] * unit; d.set(p, o); d[o + 3] = extra(i, k); }
    d.set(whole(i), o);
  }
  const t = new THREE.DataTexture(d, W, H, THREE.RGBAFormat, THREE.FloatType); t.needsUpdate = true; return { t, n, K, cols };
}

export function buildHair(pack: Pack, skin: Skin, light: CaptainLight, bone: THREE.Object3D, full: boolean): Hair {
  const ao = pack.whole("hairAo"), seed = pack.whole("hairSeed"), edge = pack.whole("hairEdge"), uv = pack.real("faceUv"), kind = pack.whole("faceKind"), K0 = (pack.meta.hair as { points: number }).points;
  const head = guides(pack, "hair", (i, k) => ao[i * K0 + k] / 255, (i) => [seed[i] / 255, edge[i] / 255, 0, 0]), face = guides(pack, "face", () => 1, (i) => [uv[i * 2], uv[i * 2 + 1], kind[i], (Math.sin(i * 12.9898) * 43758.5453) % 1 * 0.5 + 0.5]);
  const tall = { value: 900 }, balls = (pack.meta.eyes as number[][]).map((e) => new THREE.Vector3(e[0], e[1], e[2])), made: { mesh: THREE.Mesh; g: THREE.InstancedBufferGeometry; n: number; most: number; each: { value: number }; fuller: boolean; thick: number }[] = [];
  const make = (d: typeof head, name: string, steps: number, most: number, spread: number, thick: number, onSkin: boolean) => {
    const g = ribbon(steps), each = { value: 1 }; g.instanceCount = d.n * most;
    const m = new THREE.ShaderMaterial({
      uniforms: { ...light.uniforms, uGuides: { value: d.t }, uGuideN: { value: d.n }, uTall: tall, uSpread: { value: spread }, uThick: { value: thick }, uEach: each, ...(onSkin ? { uMoved: { value: skin.moved }, uBalls: { value: balls } } : {}) },
      defines: { POINTS: d.K, COLUMNS: d.cols, ...(onSkin ? { ON_SKIN: "" } : {}), ...(full || onSkin ? {} : { CARD: "" }) }, vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, alphaToCoverage: true,
    });
    const mesh = new THREE.Mesh(g, m); mesh.name = name; mesh.frustumCulled = false; mesh.renderOrder = 1; bone.add(mesh); made.push({ mesh, g, n: d.n, most, each, fuller: full || onSkin, thick });
  };
  make(head, "hair", full ? 11 : 6, full ? MOST : 1, 0.0021, full ? 0.00006 : 0.00075, false);
  make(face, "whiskers", full ? 5 : 3, full ? 3 : 1, 0.0007, 0.000036, true);
  // How many to draw goes by how large he is on the screen: fewer, fuller ones from afar.
  const p = new THREE.Vector3(), q = new THREE.Vector3(), size = new THREE.Vector2();
  for (const m of made) m.mesh.onBeforeRender = (renderer, _s, camera) => {
    const to = renderer.getRenderTarget(); tall.value = to ? to.height : renderer.getDrawingBufferSize(size).y;
    const mm = (m.mesh.matrixWorld.getMaxScaleOnAxis() * camera.projectionMatrix.elements[5] * tall.value * 0.5) / Math.max(1e-4, m.mesh.getWorldPosition(p).distanceTo(camera.getWorldPosition(q))) / 1000; // pixels in a millimetre of him
    if (m.fuller) m.each.value = Math.min(9, Math.max(1, (m.mesh.name === "hair" ? 0.7 : 0.25) / (m.thick * 1000 * mm))); // wide enough to fill about a pixel
    m.g.instanceCount = m.n * (m.fuller ? Math.min(m.most, Math.max(1, Math.round(REAL / m.each.value))) : 1);
    (m.mesh.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };
  return {
    parts: made.map((m) => m.mesh),
    dispose() { for (const m of made) { m.g.dispose(); (m.mesh.material as THREE.Material).dispose(); } head.t.dispose(); face.t.dispose(); },
  };
}
