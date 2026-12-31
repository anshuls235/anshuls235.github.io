// The captain's head: his own bust (scripts/blender/pilot/captain/bust6.py), carried by the
// bones that carry his body. Its shape, colour, beard and hair are left as the bust has them.
// What moves is small and drawn in the shaders: lids that slide over the picture of his eyes,
// eyes that turn, lips that lift at the corners, a jaw that gives. flightdeck.ts says when.
//
// Inside the shaders `position` is in the bust's own metres: x to his left, y up, z ahead.
import * as THREE from "three";
import { LIGHT_GLSL, type DeckLight } from "../deck-light";
import { CAPTAIN_GLSL, captainLight, type CaptainLight } from "./light";

/** Everything his face can do, 0 to 1 unless it says otherwise. */
export interface Look { smile: number; open: number; brow: number; squint: number; lidL: number; lidR: number; pupil: number }
export interface Captain {
  light: CaptainLight;
  look: Look;
  /** Turn his eyes to a place in the world; k from 0 (straight ahead) to 1. */
  gaze(at: THREE.Vector3, k: number): void;
  /** Put the head on the bones as they stand now. Call it once a frame, after posing. */
  settle(): void;
  parts: THREE.Object3D[];
}

/** full: every hair and the sharp picture. light: phones. */
export function tier(small: boolean): boolean {
  const ask = new URLSearchParams(location.search).get("captain");
  return ask === "full" ? true : ask === "light" ? false : !small && !matchMedia("(pointer: coarse)").matches;
}

/** Fetch a file that sits beside its own .gz, and unzip it with the browser's own tools where it has them. */
export async function unzipped(url: string): Promise<ArrayBuffer> {
  if ("DecompressionStream" in window) {
    try {
      const res = await fetch(url + ".gz");
      if (res.ok) {
        const raw = await res.arrayBuffer(), head = new Uint8Array(raw, 0, 2);
        // A host may already have unzipped it on the way.
        return head[0] === 0x1f && head[1] === 0x8b ? await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer() : raw;
      }
    } catch { /* the plain file, then */ }
  }
  const res = await fetch(url); if (!res.ok) throw new Error(url);
  return res.arrayBuffer();
}

/** head.bin: a line of JSON, then plain numbers. */
interface Eye { x0: number; x1: number; iris: [number, number]; z: number }
interface Head { eyes: [Eye, Eye]; mouth: { x0: number; x1: number; y: number; z: number }; curves: number[][]; band: number[]; unit: number; arrays: Record<string, [string, number, number, number]> }
const KIND = { i1: Int8Array, i2: Int16Array, u1: Uint8Array, u2: Uint16Array } as const;
function reader(buf: ArrayBuffer) {
  const size = new DataView(buf).getUint32(0, true), meta = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, size))) as Head;
  return { meta, get(name: string) { const [t, n, , at] = meta.arrays[name]; return new KIND[t as keyof typeof KIND](buf, 4 + size + at, n); } };
}

/** Where the bust sits on the head bone (metres), and how large he is beside his body. */
const SEAT = { from: new THREE.Vector3(-0.0124, 0.2969, 0.0907), to: new THREE.Vector3(-0.0006, 0.0160, 0.0965), turn: new THREE.Euler(-0.01, -0.045, -0.005), size: 1.035 };
/** The furthest his eyes turn in his head, in radians: aside, and up or down. */
const EYE_ASIDE = 0.42, EYE_UP = 0.2;

const DEFORM = /* glsl */ `
  uniform mat4 uBase, uTop, uToRoom; uniform vec4 uFace, uMouth; varying vec3 vRoom;
  float bump(vec3 p, vec3 c, float r){ vec3 d = p - c; return exp(-dot(d, d) / (r * r)); }
  // The face moved, still in the bust's own metres. w: how far a place goes with the head.
  vec3 moved(vec3 r, float w){
    vec3 p = r; float front = smoothstep(.03, .08, r.z), mid = (uMouth.x + uMouth.y) * .5;
    for (int i = 0; i < 2; i++) { float s = i == 0 ? -1. : 1.;
      p += uFace.x * front * bump(r, vec3(i == 0 ? uMouth.x : uMouth.y, uMouth.z, uMouth.w - .010), .015) * vec3(s * .0034, .0044, -.0018); // corners out and up
      p += uFace.x * front * bump(r, vec3(mid + s * .034, uMouth.z + .034, uMouth.w - .016), .017) * vec3(s * .0008, .0022, .0020);           // cheeks lift
      p += uFace.z * front * bump(r, vec3(mid + s * .031, .312, .092), .020) * vec3(0., .0042, .0006); }                                    // brows
    float jaw = smoothstep(uMouth.z + .003, uMouth.z - .020, r.y) * smoothstep(-.01, .06, r.z) * w; p.y -= uFace.y * .75 * jaw; p.z -= uFace.y * .30 * jaw;
    return p; }
  vec3 inWorld(vec3 r, float w){ vec4 p = vec4(moved(r, w), 1.); return mix((uBase * p).xyz, (uTop * p).xyz, w); }`;

/* What slides over the picture of his face: each lid is the bust's own skin, drawn down along the
   edge the bust has there; the eye under it is drawn new, so it can turn. */
const FACE = /* glsl */ `
  uniform sampler2D uFaceTex, uCurve; uniform vec4 uEyeX, uIris, uGaze, uLid, uMouth, uFace; varying vec3 vRest; varying vec4 vMask;
  float curveY(float row, float u){ return texture2D(uCurve, vec2(clamp(u, .004, .996), (row + .5) / 5.)).r * .1 + .26; }
  float faceLod = 0., restPx = 0., glintsOn = 0., cloth = 0.; vec4 eyeInfo = vec4(0.); // where on the eyeball, how much of an eye this is, how much of that is iris
  vec3 faceAt(vec2 p){ vec2 px = vec2(p.x / .24 * 2048. + 1024., 1024. - (p.y - .2847169) / .24 * 2048.); return textureLod(uFaceTex, vec2((px.x - 400.) / 1024., 1. - (px.y - 680.) / 1024.), faceLod).rgb; }
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y); }
  vec3 eyeball(vec2 p, vec2 c, vec2 rest, float up, float lo){
    vec2 d = p - c; float r = length(d), k = r / .0057, a = atan(d.y, d.x);
    vec3 white = mix(vec3(.50, .435, .40), vec3(.40, .20, .17), smoothstep(.0055, .0125, abs(p.x - rest.x)) * .55);
    float fib = vn(vec2(a * 9., k * 3.)) * .6 + vn(vec2(a * 23., k * 5.)) * .4;
    vec3 iris = mix(vec3(.020, .011, .007), vec3(.062, .032, .017), fib * smoothstep(1., .45, k)) * mix(1., .45, smoothstep(.70, 1., k));
    iris = mix(vec3(.004), iris, smoothstep(uLid.z - .05, uLid.z + .05, k));
    eyeInfo.w = 1. - smoothstep(.95, 1.05, k); vec2 g = p - mix(rest, c, .5); // the lamp and the window, mirrored small
    glintsOn = smoothstep(.00105, .00065, length((g - vec2(-.0018, .0021)) * vec2(1., .8))) + .12 * smoothstep(.0009, .0004, length(g - vec2(.0022, -.0016)));
    return mix(iris, white, smoothstep(.90, 1.10, k)) * mix(.22, 1., smoothstep(-.0002, .0042, up - p.y)) * mix(.62, 1., smoothstep(0., .0016, p.y - lo)); }
  vec3 faceColour(vec3 base){
    restPx = max(length(dFdx(vRest.xy)), length(dFdy(vRest.xy))); faceLod = max(0., log2(max(restPx * 8533., 1e-4))); // before any branch, so there are no seams
    base *= 1. - .10 * vMask.y; if (vMask.z > .5 || vRest.y < BAND.z - BAND.w * normalize(vRest.xz - BAND.xy).y) { cloth = 1.; return vec3(.012, .015, .024); } // the neckband of his shirt, and all below it
    base = mix(vec3(.38, .175, .102), base, smoothstep(.170, .196, vRest.y)); // below his collar the bust was wearing a shirt
    if (vRest.z < .045 || vMask.w < .9) return base;
    vec2 p = vRest.xy; vec3 col = base;
    for (int e = 0; e < 2; e++) {
      float x0 = e == 0 ? uEyeX.x : uEyeX.z, x1 = e == 0 ? uEyeX.y : uEyeX.w, row = e == 0 ? 0. : 2., u = (p.x - x0) / (x1 - x0), box = smoothstep(-.20, -.06, u) * smoothstep(1.20, 1.06, u);
      if (box <= 0.) continue;
      float up = curveY(row, u), lo = curveY(row + 1., u), gap = max(up - lo, 0.) * step(0., u) * step(u, 1.), b = e == 0 ? uLid.x : uLid.y, U = up - gap * b * .88, L = lo + gap * (b * .12 + uLid.w * .22 * (1. - b));
      const float T = .0085, B = .0075; vec2 s = p; float w = box;
      if (p.y >= (U + L) * .5) { float t = (p.y - U) / (up + T - U); w *= 1. - smoothstep(.8, 1., t); s.y = t > 1. ? p.y : up + max(t, 0.) * T; }
      else { float t = (L - p.y) / (L - lo + B); w *= 1. - smoothstep(.75, 1., t); s.y = t > 1. ? p.y : lo - max(t, 0.) * B; }
      vec3 lid = faceAt(s) * mix(1., .42, b * exp(-pow((p.y - (U + L) * .5) / .00055, 2.)) * step(0., u) * step(u, 1.)); col = mix(col, lid, w);
      float aa = restPx * .8 + .00012, inside = smoothstep(-aa, aa, U - p.y) * smoothstep(-aa, aa, p.y - L) * smoothstep(0., .03, u) * smoothstep(1., .97, u) * smoothstep(.0002, .0010, U - L);
      if (inside > 0.) { vec2 rc = e == 0 ? uIris.xy : uIris.zw, c = rc + (e == 0 ? uGaze.xy : uGaze.zw); col = mix(col, eyeball(p, c, rc, U, L), inside); eyeInfo.xy = p - mix(rc, c, .5); eyeInfo.z = inside; glintsOn *= inside; }
    }
    float m = uFace.y, mu = (p.x - uMouth.x) / (uMouth.y - uMouth.x); // lips a little apart
    if (m > .00005 && mu > 0. && mu < 1.) {
      float M = curveY(4., mu), h = m * sqrt(max(0., 1. - pow(2. * mu - 1., 2.))), U = M + h * .25, L = M - h * .75, w = 1.; vec2 s = p;
      if (p.y > U) { float t = (p.y - U) / (.012 - h * .25); s.y = M + t * .012; w = 1. - smoothstep(.8, 1., t); } else if (p.y < L) { float t = (L - p.y) / (.017 - h * .75); s.y = M - t * .017; w = 1. - smoothstep(.8, 1., t); }
      if (p.y > U || p.y < L) col = mix(col, faceAt(s), w);
      float aa = restPx + .0002; col = mix(col, vec3(.030, .008, .008), smoothstep(-aa, aa, U - p.y) * smoothstep(-aa, aa, p.y - L));
    }
    return col; }`;

/* The light on him. The bust's colours already hold the soft shade of a face, so the light stays broad. */
const LIT = /* glsl */ `
  vec3 fall(vec3 p, vec3 n, vec3 wrap, out vec3 toLamp, out float lamp, out vec2 sun){
    toLamp = LAMP_AT - p; float far = length(toLamp); toLamp /= far; lamp = 2.2 / (far * far); sun = sunSeen(p, n);
    vec3 e = roomLight(n) * AMBIENT + uLampC * LAMPS * lamp * clamp((dot(n, toLamp) + wrap) / (1. + wrap), 0., 1.);
    e += uRimC * RIMS * clamp((dot(n, RIM_D) + wrap * .6) / (1. + wrap * .6), 0., 1.) + uSunC * uPower * SUNS * clamp((dot(n, SUN_AT) + wrap * .6) / (1. + wrap * .6), 0., 1.) * mix(sun.x, sun.y, .5);
    return e; }`;
const POWERS = { AMBIENT: "vec3(.50, .54, .59)", LAMPS: "vec3(1.0, 1.05, 1.13)", RIMS: ".7", SUNS: ".8" };

export async function buildCaptain(base: string, small: boolean, air: DeckLight, probe: THREE.Vector3[], body: THREE.SkinnedMesh, bone: THREE.Bone, neck: THREE.Bone, changed: () => void): Promise<Captain> {
  const full = tier(small), dir = `${base}assets/film/captain/`, loader = new THREE.TextureLoader();
  const { meta, get } = reader(await unzipped(`${dir}head.bin`)), unit = meta.unit * 32767;
  const pictures: Promise<void>[] = []; // he is shown once all of these are in, never half drawn
  const tex = (file: string, srgb = true) => { let done = () => {}; pictures.push(new Promise((r) => { done = r; })); const t = loader.load(dir + file, () => { changed(); done(); }, undefined, () => done()); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = full ? 8 : 4; return t; };
  const light = captainLight(probe, air), [a, b] = meta.eyes, m = meta.mouth, V4 = (...n: number[]) => new THREE.Vector4(...n);
  const curve = new THREE.DataTexture(Uint16Array.from(meta.curves.flat(), (y) => THREE.DataUtils.toHalfFloat((y - 0.26) * 10)), 128, 5, THREE.RedFormat, THREE.HalfFloatType); curve.magFilter = curve.minFilter = THREE.LinearFilter; curve.needsUpdate = true;
  const u = {
    ...light.uniforms, uBase: { value: new THREE.Matrix4() }, uTop: { value: new THREE.Matrix4() }, uFace: { value: V4(0, 0, 0, 0) }, uMouth: { value: V4(m.x0, m.x1, m.y, m.z) },
    uColour: { value: tex(full ? "color.webp" : "color-1024.webp") }, uRelief: { value: tex("normal.webp", false) }, uFaceTex: { value: tex("face.webp") }, uCurve: { value: curve },
    uEyeX: { value: V4(a.x0, a.x1, b.x0, b.x1) }, uIris: { value: V4(...a.iris, ...b.iris) }, uGaze: { value: V4(0, 0, 0, 0) }, uLid: { value: V4(0.11, 0.11, 0.42, 0) }, uPx: { value: 1 },
  };
  const add = (g: THREE.BufferGeometry, m: THREE.Material, name: string) => { const o = new THREE.Mesh(g, m); o.name = name; o.frustumCulled = false; o.castShadow = true; body.parent!.add(o); return o; };

  // —— skin, and the shape of his hair
  const skin = new THREE.BufferGeometry(), at3 = (n: string, k: number) => { const s = get(n), o = new Float32Array(s.length); for (let i = 0; i < s.length; i++) o[i] = s[i] * k; return new THREE.BufferAttribute(o, 3); };
  skin.setAttribute("position", at3("pos", meta.unit)); skin.setAttribute("normal", new THREE.BufferAttribute(get("nor"), 3, true)); skin.setAttribute("uv", new THREE.BufferAttribute(get("uv"), 2, true)); skin.setAttribute("aMask", new THREE.BufferAttribute(get("mask"), 4, true)); skin.setIndex(new THREE.BufferAttribute(get("tri"), 1));
  const face = add(skin, new THREE.ShaderMaterial({
    uniforms: u, defines: { ...POWERS, BAND: `vec4(${meta.band.map((x) => x.toFixed(5)).join()})` },
    vertexShader: `${DEFORM} attribute vec4 aMask; varying vec3 vRest, vN; varying vec4 vMask; varying vec2 vUv;
      void main(){ vec3 p = inWorld(position, aMask.w), t1 = normalize(cross(normal, abs(normal.y) < .9 ? vec3(0., 1., 0.) : vec3(1., 0., 0.))), t2 = cross(normal, t1);
        vN = mat3(uToRoom) * normalize(cross(inWorld(position + t1 * .0015, aMask.w) - p, inWorld(position + t2 * .0015, aMask.w) - p));
        vRest = position; vMask = aMask; vUv = uv; vRoom = (uToRoom * vec4(p, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `#include <common>\n#include <packing>\n${LIGHT_GLSL}\n${CAPTAIN_GLSL}\n${FACE}\n${LIT}
      uniform mat4 uTop, uToRoom; uniform sampler2D uColour, uRelief; varying vec3 vN; varying vec2 vUv;
      void main(){
        vec3 v = normalize(uEye - vRoom), n = normalize(vN), colour = faceColour(texture2D(uColour, vUv).rgb);
        vec3 px = dFdx(vRoom), py = dFdy(vRoom); vec2 ux = dFdx(vUv), uy = dFdy(vUv); vec3 a = cross(py, n), b = cross(n, px), t = a * ux.x + b * uy.x, c = a * ux.y + b * uy.y; float s = inversesqrt(max(max(dot(t, t), dot(c, c)), 1e-20));
        vec2 r = (texture2D(uRelief, vUv).xy * 2. - 1.) * .55; n = normalize(n + (t * r.x + c * r.y) * s);
        if (eyeInfo.z > 0.) { vec2 k = eyeInfo.xy / mix(.0125, .0088, eyeInfo.w); vec3 ball = normalize(mat3(uToRoom) * mat3(uTop) * vec3(k, sqrt(max(.05, 1. - dot(k, k))))); n = normalize(mix(n, ball, eyeInfo.z)); }
        float rough = mix(dot(vMask.xyz, vec3(.66, .80, 1.)) / max(.001, vMask.x + vMask.y + vMask.z), .22, eyeInfo.z), ar = rough * rough; vec3 l; float lamp; vec2 sun;
        vec3 col = colour * fall(vRoom, n, vec3(.34, .13, .08) * vMask.x + .06, l, lamp, sun) * .31831;
        // shine: the lamp is wide, so it leaves a patch and not a spot
        vec3 refl = reflect(-v, n), q = onLamp(vRoom, refl); vec2 k = clamp(q.xy, -1., 1.); vec3 lr = normalize(LAMP_AT + LAMP_W * k.x + LAMP_H * k.y - vRoom); float f0 = .04;
        col += uLampC * lamp * schlick(f0, dot(v, normalize(lr + v))) * glint(n, v, lr, ar + .04) * mix(.55, .05, eyeInfo.z) + uSunC * uPower * sun.x * min(schlick(f0, dot(v, normalize(SUN_AT + v))), .3) * glint(n, v, SUN_AT, ar + .05) * .5;
        col += roomLight(refl) * min(schlick(f0, max(dot(n, v), 0.)), .16) * mix(.10, .12, eyeInfo.z);
        col += glintsOn * uLampC * .22;
        col = mix(vec3(dot(col, vec3(.3, .6, .1))), col, mix(.92, 1., cloth)); // the film's own tone curve would push his skin to orange
        gl_FragColor = vec4(col + cabinAir() * mix(.4, 1., cloth), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), "face");
  // in the sun's shadow picture he has to stand as he is drawn
  face.customDepthMaterial = new THREE.ShaderMaterial({ uniforms: u, side: THREE.DoubleSide, vertexShader: `${DEFORM} attribute vec4 aMask; void main(){ gl_Position = projectionMatrix * viewMatrix * vec4(inWorld(position, aMask.w), 1.); }`, fragmentShader: `#include <packing>\n void main(){ gl_FragColor = packDepthToRGBA(gl_FragCoord.z); }` });

  // —— his hair and beard, a blade a hair
  const blade = new THREE.InstancedBufferGeometry(), each = (n: string, w: number, norm = true) => new THREE.InstancedBufferAttribute(get(n), w, norm), count = meta.arrays.root[1] / 3;
  blade.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, -1, 0.35, 0, 1, 0.35, 0, -1, 0.7, 0, 1, 0.7, 0, 0, 1, 0]), 3)); blade.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4, 4, 3, 5, 4, 5, 6]);
  blade.setAttribute("iRoot", each("root", 3)); blade.setAttribute("iNormal", each("rnor", 3)); blade.setAttribute("iDir", each("rdir", 3)); blade.setAttribute("iColour", each("rcol", 4)); blade.setAttribute("iShape", each("rshp", 2));
  const hair = add(blade, new THREE.ShaderMaterial({
    uniforms: u, defines: { ...POWERS, UNIT: unit.toFixed(6) }, side: THREE.DoubleSide,
    vertexShader: `${DEFORM} attribute vec3 iRoot, iNormal, iDir; attribute vec4 iColour; attribute vec2 iShape; uniform float uPx; varying vec3 vC, vN, vT; varying float vS;
      void main(){
        float len = iShape.x * .05, seed = iShape.y, t = position.y, beard = iColour.a, curl = (seed - .5) * mix(.7, .8, beard), lift = mix(.12, .42, beard) * (.4 + 1.2 * fract(seed * 7.3) * fract(seed * 7.3));
        vec3 r = iRoot * UNIT, n = normalize(iNormal), d = normalize(iDir), side = normalize(cross(n, d)), p = r - n * .0006;
        p += d * len * t + n * len * (lift * t - lift * .75 * t * t) + side * len * curl * t * t * .35 + side * position.x * mix(.00020, .00013, beard) * (1. - t * .85) * uPx;
        vec3 w = inWorld(p, 1.); mat3 turn = mat3(uToRoom) * mat3(uTop); vN = normalize(turn * n); vT = normalize(turn * (d + n * (lift - 1.5 * lift * t)));
        vC = pow(iColour.rgb, vec3(2.2)) * .9 * mix(.75, 1.25, fract(seed * 13.7)); vS = t; vRoom = (uToRoom * vec4(w, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
    fragmentShader: `#include <common>\n#include <packing>\n${LIGHT_GLSL}\n${CAPTAIN_GLSL}\n${LIT} varying vec3 vC, vN, vT; varying float vS;
      float along(vec3 l, vec3 v, float e){ float d = dot(normalize(vT), normalize(l + v)); return pow(sqrt(max(0., 1. - d * d)), e); }
      void main(){ vec3 n = normalize(vN), v = normalize(uEye - vRoom), l; float lamp; vec2 sun; vec3 c = vC * fall(vRoom, n, vec3(.25), l, lamp, sun) * .31831 * mix(.75, 1.12, vS);
        c += (uLampC * lamp * clamp(dot(n, l) * .8 + .2, 0., 1.) * along(l, v, 60.) + uSunC * uPower * sun.y * clamp(dot(n, SUN_AT) * .8 + .2, 0., 1.) * along(SUN_AT, v, 40.)) * .006;
        gl_FragColor = vec4(c + roomLight(n) * .0045 + cabinAir() * .4, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }), "hair"); hair.castShadow = false;
  // From afar a hair is finer than a pixel and would only sparkle: draw fewer and wider ones, and from further still none, since the bust has its hair as a shape too.
  const eye = new THREE.Vector3(), here = new THREE.Vector3(), frame = new THREE.Vector2();
  hair.onBeforeRender = (renderer, _s, camera) => {
    const tall = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(frame).y, pixel = (2 * here.setFromMatrixPosition(bone.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld))) / (camera.projectionMatrix.elements[5] * tall * u.uTop.value.getMaxScaleOnAxis());
    u.uPx.value = Math.min(6, Math.max(full ? 1 : 1.5, (0.55 * pixel) / 0.0003)); blade.instanceCount = Math.round((count / Math.max(1, u.uPx.value)) * Math.min(1, Math.max(0, (0.0016 - pixel) / 0.0007))); (hair.material as THREE.ShaderMaterial).uniformsNeedUpdate = true;
  };

  bare(body, bone);

  // —— the bust on the bones: one place that goes with the head, one with the root of the neck, met half way down
  const seat = new THREE.Matrix4().compose(SEAT.to, new THREE.Quaternion().setFromEuler(SEAT.turn), new THREE.Vector3().setScalar(SEAT.size)).multiply(new THREE.Matrix4().makeTranslation(-SEAT.from.x, -SEAT.from.y, -SEAT.from.z));
  const { bones, boneInverses } = body.skeleton, low = boneInverses[bones.indexOf(neck)].clone().multiply(boneInverses[bones.indexOf(bone)].clone().invert()).multiply(seat);
  const look: Look = { smile: 0, open: 0, brow: 0, squint: 0, lidL: 0, lidR: 0, pupil: 0.42 }, v = new THREE.Vector3(), back = new THREE.Matrix4(); let up = 0;
  const place = () => { u.uTop.value.multiplyMatrices(bone.matrixWorld, seat); u.uBase.value.multiplyMatrices(neck.matrixWorld, low); };
  await Promise.all(pictures);
  return {
    light, look, parts: [face, hair],
    gaze(at, k) {
      place(); back.copy(u.uTop.value).invert(); v.copy(at).applyMatrix4(back); const { clamp } = THREE.MathUtils;
      const aim = (i: Eye) => clamp(Math.atan2(v.x - i.iris[0], v.z - i.z), -EYE_ASIDE, EYE_ASIDE) * k; up = clamp(Math.atan2(v.y - a.iris[1], Math.hypot(v.x, v.z - a.z)), -EYE_UP, EYE_UP) * k;
      u.uGaze.value.set(Math.sin(aim(a)) * 0.0125, Math.sin(up) * 0.0125, Math.sin(aim(b)) * 0.0125, Math.sin(up) * 0.0125);
    },
    settle() {
      place(); const { clamp } = THREE.MathUtils, rest = 0.11 + clamp(-up * 0.9, -0.14, 0.25) + look.squint * 0.12; // lids ride with the eyes
      u.uFace.value.set(look.smile, look.open, look.brow, 0); u.uLid.value.set(clamp(Math.max(look.lidL, rest), -0.08, 1), clamp(Math.max(look.lidR, rest), -0.08, 1), look.pupil, look.squint);
    },
  };
}

/** The jacket's mesh carries a plain patch of neck: leave it out, his own neck runs down to his shirt. */
function bare(body: THREE.SkinnedMesh, head: THREE.Bone) {
  const g = body.geometry, p = g.attributes.position, c = g.attributes.color, to = body.skeleton.boneInverses[body.skeleton.bones.indexOf(head)].clone().multiply(body.bindMatrix), v = new THREE.Vector3(), out = new Uint8Array(p.count);
  for (let i = 0; i < p.count; i++) {
    if (!(c.getX(i) > 0.12 && c.getX(i) > c.getY(i) * 1.6)) continue; // skin, not cloth or the zip
    v.fromBufferAttribute(p, i).applyMatrix4(to); if (Math.abs(v.x) < 0.11 && v.y > -0.24) out[i] = 1;
  }
  const t = g.index!.array, keep: number[] = [];
  for (let i = 0; i < t.length; i += 3) if (out[t[i]] + out[t[i + 1]] + out[t[i + 2]] < 2) keep.push(t[i], t[i + 1], t[i + 2]);
  g.setIndex(keep);
}
