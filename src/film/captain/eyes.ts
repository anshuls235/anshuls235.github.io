// The captain's eyes. Each is a ball with a cornea on the front, drawn twice: the
// ball itself, where every line of sight is bent by the cornea before it meets the
// iris, and a clear wet shell over it that holds the reflections, the tear along the
// lower lid and the catch-light. The lids' edges come in as two curves an eye, so the
// eye knows its own shade as they move. Lengths are millimetres round the ball.
import * as THREE from "three";
import { LIGHT_GLSL } from "../deck-light";
import { CAPTAIN_GLSL, type CaptainLight } from "./light";

/** Points along each lid, from -15 to 15 mm. */
export const LID_POINTS = 16;
/** How far the line of sight stands off the eye's own axis, toward the nose. */
export const KAPPA = (4.2 * Math.PI) / 180;
const CORNEA_R = 7.9;

export interface Eyes {
  /** Turn these to look about; +z is ahead. */
  balls: THREE.Object3D[];
  /** Pupil radius in mm. */
  pupil: { value: number };
  /** Lay the lids' curves for the face shapes in force. */
  lids(weights: Record<string, number>): void;
}

/** The surface of the eye: distance from the axis against distance ahead, in mm. */
export function eyeProfile(r: number, limbus: number) {
  const edge = Math.sqrt(r * r - limbus * limbus), top = edge + Math.sqrt(CORNEA_R * CORNEA_R - limbus * limbus) * -1 + CORNEA_R, middle = top - CORNEA_R;
  // The ball and the cornea meet in a shallow furrow, eased over 1.6 mm.
  return (d: number) => { const ball = Math.sqrt(Math.max(0, r * r - d * d)); if (d >= limbus + 0.8) return ball; const dome = middle + Math.sqrt(Math.max(0, CORNEA_R * CORNEA_R - d * d)), k = Math.min(1, Math.max(0, (limbus + 0.8 - d) / 1.6)), s = k * k * (3 - 2 * k); return ball + (dome - ball) * s; };
}

function eyeGeometry(r: number, limbus: number) {
  const z = eyeProfile(r, limbus), rings = 40, turns = 48, pos: number[] = [], flat: number[] = [], nor: number[] = [], tri: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const a = (i / rings) ** 1.1 * 1.9, d = a < Math.PI / 2 ? Math.sin(a) * r : Math.sin(a) * r, front = a < 1.2, h = front ? z(d) : Math.cos(a) * r, e = 0.02, slope = front ? (z(d + e) - z(Math.max(0, d - e))) / (d + e - Math.max(0, d - e)) : 0;
    for (let j = 0; j <= turns; j++) {
      const t = (j / turns) * Math.PI * 2, x = Math.cos(t), y = Math.sin(t);
      pos.push(x * d, y * d, h); flat.push(Math.cos(a) * r);
      if (front) { const l = Math.hypot(slope, 1); nor.push((-slope * x) / l, (-slope * y) / l, 1 / l); } else nor.push(x * Math.sin(a), y * Math.sin(a), Math.cos(a));
      if (i < rings && j < turns) { const p = i * (turns + 1) + j, q = p + turns + 1; tri.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("ball", new THREE.Float32BufferAttribute(flat, 1)); g.setIndex(tri);
  return g;
}

/** Two small curved patches, one at each corner of the lids; `side` is 1 for his left eye. */
function cornerGeometry(side: number) {
  const pos: number[] = [], flat: number[] = [], nor: number[] = [], tri: number[] = [], n = 6;
  for (const out of [1, -1]) {
    const base = pos.length / 3;
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
      const x = 8 + (i / n) * 7, y = -6 + (j / n) * 12, z = (out > 0 ? 7 - 0.27 * (x - 8) : 9) - 0.035 * y * y; pos.push(x * out * side, y, z); flat.push(z); nor.push(0.25 * out * side, 0, 0.97);
      if (i < n && j < n) { const p = base + i * (n + 1) + j, q = p + n + 1; tri.push(p, q, p + 1, p + 1, q, q + 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute("ball", new THREE.Float32BufferAttribute(flat, 1)); g.setIndex(tri);
  return g;
}

const VERTEX = /* glsl */ `
  uniform mat4 uToRoom, uToEye; attribute float ball; varying vec3 vRoom, vN, vP, vS, vEyeV;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.); vRoom = (uToRoom * w).xyz; vN = mat3(uToRoom) * mat3(modelMatrix) * normal; vP = position;
    vS = (uToEye * vec4(position, 1.)).xyz;                 // the same spot, but in the socket: it does not turn with the eye
    vEyeV = (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;
    vec4 c = projectionMatrix * viewMatrix * w, b = projectionMatrix * viewMatrix * modelMatrix * vec4(position.xy, ball, 1.);
    gl_Position = vec4(c.xy, b.z / b.w * c.w, c.w);       // the lids ride over the cornea, so it never pokes through them
  }`;
const SHADE = /* glsl */ `
  uniform float uLid[${LID_POINTS * 2}]; uniform float uSide; varying vec3 vN, vP, vS, vEyeV;
  vec2 lidsAt(float x){ float t = clamp((x + 15.) / 30., 0., 1.) * ${LID_POINTS - 1}.; int i = int(min(floor(t), ${LID_POINTS - 2}.)); float f = t - float(i); return vec2(mix(uLid[i], uLid[i + 1], f), mix(uLid[i + ${LID_POINTS}], uLid[i + ${LID_POINTS + 1}], f)); }
  float eh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float en(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(eh(i), eh(i + vec2(1, 0)), f.x), mix(eh(i + vec2(0, 1)), eh(i + vec2(1, 1)), f.x), f.y); }
  // Shade under the lids: the upper one hangs over like an awning, the lower one is a low step.
  vec3 lidShade(vec3 s, vec2 lid){ float u = max(lid.x - s.y, 0.), d = max(s.y - lid.y, 0.), c = min(min(s.x + 13., 13. - s.x), 6.);
    float a = (1. - .85 * exp(-u / .6)) * (1. - .45 * exp(-d / .45)) * (1. - .55 * exp(-u / 1.7)) * (1. - .30 * exp(-u / 4.5)) * (1. - .38 * exp(-d / 1.0)) * smoothstep(-1., 5., c); return pow(vec3(clamp(a, 0., 1.)), vec3(.78, 1.05, 1.12)); }`;

export function buildEyes(balls: number[][], iris: number, lidCurves: Float32Array, lidShapes: string[], light: CaptainLight, bone: THREE.Object3D, full: boolean): Eyes {
  const pupil = { value: 1.9 }, out: THREE.Object3D[] = [], curves: { value: Float32Array }[] = [];
  balls.forEach(([x, y, z, r], k) => {
    const socket = new THREE.Object3D(), eye = new THREE.Object3D(), R = r * 1000; socket.position.set(x, y, z); socket.scale.setScalar(0.001); bone.add(socket); socket.add(eye); eye.name = `ball${k}`;
    const lid = { value: new Float32Array(LID_POINTS * 2) }, toEye = { value: eye.matrix }; curves.push(lid);
    const uniforms = { ...light.uniforms, uLid: lid, uToEye: toEye, uSide: { value: x > 0 ? 1 : -1 }, uPupil: pupil, uIris: { value: iris }, uBall: { value: R } };
    const g = eyeGeometry(R, iris + 0.15);
    const ball = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms, defines: full ? { FULL: "" } : {}, vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <packing>
        ${LIGHT_GLSL}
        ${CAPTAIN_GLSL}
        ${SHADE}
        uniform float uPupil, uIris, uBall;
        void main(){
          vec3 n = normalize(vN), N = normalize(vP), v = normalize(uEye - vRoom), look = normalize(vP - vEyeV); vec2 lid = lidsAt(vS.x); vec3 shade = lidShade(vS, lid); float d = length(vP.xy);
          // —— the white: never white. Yellowish, bluer near the iris, red toward the corners, with veins that thin out toward the front
          float corner = smoothstep(4., 11., abs(vS.x)), nose = smoothstep(8., 11.5, -vS.x * uSide);
          vec3 sclera = mix(vec3(.156, .147, .141), vec3(.140, .104, .090), corner * .7); vec2 q = vec2(atan(vP.y, abs(vP.x)) * 9., d * .55); float warp = en(q * 1.3 + uSide * 3.) * 2.2, thread = abs(en(vec2(q.x * 1.5 + warp, q.y * .7) + 9.) - .5), thin = abs(en(vec2(q.x * 3.7 + warp * 1.7, q.y * 1.3) + 31.) - .5);
          float veins = (smoothstep(.045, .0, thread) * .65 + smoothstep(.03, .0, thin) * .35) * smoothstep(uIris + .8, uIris + 5.5, d); sclera *= 1. - vec3(.10, .52, .50) * veins;
          vec3 soft = normalize(n + .25 * v), l = LAMP_AT - vRoom; float far = length(l); l /= far; vec2 sun = sunSeen(vRoom, n);
          vec3 lamp = uLampC * (2.2 / (far * far)); float wrapped = clamp((dot(n, l) + .35) / 1.82, 0., 1.);
          vec3 white = sclera * (roomLight(soft) + lamp * wrapped * 1.05 + uSunC * uPower * sun.x * max(dot(n, SUN_AT), 0.) + uRimC * max(dot(n, RIM_D), 0.)) * .31831;
          // —— the iris: the line of sight bends at the cornea, then runs on to a shallow bowl behind it
          vec3 face = normalize(vec3(vP.xy / ${CORNEA_R.toFixed(1)}, sqrt(max(.02, 1. - dot(vP.xy, vP.xy) / ${(CORNEA_R * CORNEA_R).toFixed(2)})))), into = refract(look, face, 1. / 1.336); float plane = sqrt(uBall * uBall - uIris * uIris) - .55; vec2 hit = vP.xy + into.xy * ((plane - vP.z) / min(into.z, -.2)); float rad = length(hit) / uIris, ang = atan(hit.y, hit.x);
          float hole = uPupil / uIris, across = clamp((rad - hole) / (1. - hole), 0., 1.); // fibres stretch as the pupil opens
          float fibre = en(vec2(ang * 26., across * 2.2 + 4.)) * .6 + en(vec2(ang * 61., across * 4. + 8.)) * .4, ring = smoothstep(.20, .34, across + (en(vec2(ang * 9., 2.)) - .5) * .12), crypt = smoothstep(.72, .9, en(vec2(ang * 7., across * 5.))) * smoothstep(.1, .4, across);
          vec3 brown = mix(vec3(.0100, .0060, .0042), vec3(.0060, .0040, .0032), ring); brown *= .45 + 1.15 * fibre; brown *= 1. - .5 * crypt; brown *= 1. - .82 * smoothstep(.72, 1.02, rad);
          vec3 il = normalize((vec4(l, 0.) * uToRoom * modelMatrix0).xyz); float pool = pow(clamp(.5 - .5 * dot(normalize(hit + 1e-4), il.xy), 0., 1.), 2.) * smoothstep(.2, .9, rad); // light crossing the front lands on the far side
          vec3 inside = brown * (roomLight(n) * .9 + lamp * (.35 + 1.9 * pool) * clamp(dot(n, l) + .25, 0., 1.)) * .31831 * 1.6; inside = mix(vec3(.0025, .002, .002), inside, smoothstep(hole - .035, hole + .03, rad));
          float limbus = smoothstep(uIris + .55, uIris - .75, d + (en(vec2(ang * 5., 1.)) - .5) * .25); vec3 c = mix(white, inside, limbus);
          // —— the pink corner by the nose
          vec2 cq = vec2(-vS.x * uSide - 11.2, vS.y - mix(lid.y, lid.x, .42)); float flesh = nose * smoothstep(2.7, 1.2, length(cq * vec2(1., 1.25)) + (en(vS.xy * 1.4) - .5) * .8); c = mix(c, vec3(.17, .082, .068) * (roomLight(n) + lamp * wrapped) * .31831, max(flesh, .35 * nose));
          c *= shade;
          // toward the nose the lids run together to a point: skin takes over from the eye there
          { float n0 = smoothstep(8.4, 13., -vS.x * uSide), low = mix(lid.y, lid.x, .36), hi2 = mix(lid.x, low + .3, n0 * n0 * (3. - 2. * n0)), lo2 = mix(lid.y, low - .3, n0); float past = max(vS.y - hi2, lo2 - vS.y); c = mix(c, vec3(.150, .076, .052) * (roomLight(vec3(0., .2, .9)) + lamp * .7) * .31831 * (1. - .35 * smoothstep(1.2, .0, past)), smoothstep(-.12, .22, past)); }
          // the wet rim of the lower lid, before the skin starts
          float rim = smoothstep(.75, .15, vS.y - lid.y); c = mix(c, vec3(.18, .098, .082) * (roomLight(vec3(0., .8, .6)) + lamp * .6) * .31831 * .8, rim * .55);
          gl_FragColor = vec4(c + cabinAir(), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`.replace("(vec4(l, 0.) * uToRoom * modelMatrix0).xyz", "l * uTurn").replace("uniform float uPupil, uIris, uBall;", "uniform float uPupil, uIris, uBall; uniform mat3 uTurn;"),
    }));
    const turn = { value: new THREE.Matrix3() }; (ball.material as THREE.ShaderMaterial).uniforms.uTurn = turn;
    const m = new THREE.Matrix4();
    ball.onBeforeRender = () => { m.multiplyMatrices(light.uniforms.uToRoom.value as THREE.Matrix4, ball.matrixWorld); turn.value.setFromMatrix4(m); const e = turn.value.elements, s = Math.hypot(e[0], e[1], e[2]) || 1; for (let i = 0; i < 9; i++) e[i] /= s; };
    // —— the clear shell: tears and cornea. It only adds light.
    const shell = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <packing>
        ${LIGHT_GLSL}
        ${CAPTAIN_GLSL}
        ${SHADE}
        uniform float uIris;
        void main(){
          vec3 n = normalize(vN), v = normalize(uEye - vRoom); vec2 lid = lidsAt(vS.x); float up = lid.x - vS.y, dn = vS.y - lid.y, d = length(vP.xy);
          // off the cornea the film is uneven; at the lower lid it climbs into a small curved bead
          float rough = smoothstep(uIris - .3, uIris + 1.2, d); n = normalize(n + rough * .10 * (vec3(en(vS.xy * 2.1), en(vS.xy * 2.1 + 5.), en(vS.xy * 2.1 + 11.)) - .5)); float bead = smoothstep(.55, .0, dn); vec3 nb = normalize(n + vec3(0., 1.1, 0.) * bead);
          vec3 r = reflect(-v, n), rb = reflect(-v, nb), at = onLamp(vRoom, r), ab = onLamp(vRoom, rb); float f = schlick(.025, dot(n, v));
          // the lamp, seen in the eye as the long rectangle it is, cut by the lid and softened by lashes
          float w = .30 + .5 * rough, box = at.z > 0. ? smoothstep(1. + w, 1. - w, abs(at.x)) * smoothstep(1. + w, 1. - w, abs(at.y)) : 0.; float open = smoothstep(.2, 2.0, up + 1.2 * r.y * 0.) * smoothstep(-.1, .5, dn);
          vec3 c = uLampC * box * f * 6. * (1. - .72 * rough) * open;
          c += (roomLight(r) * .32 * smoothstep(.9, -.3, r.y) + windowIn(vRoom, r, .12 + .5 * rough) * uPower * .9) * f * open;
          float wide = ab.z > 0. ? smoothstep(2.6, .4, abs(ab.x)) * smoothstep(3.4, .4, abs(ab.y)) : 0.; c += (uLampC * wide * 1.7 + roomLight(rb) * .25) * schlick(.025, dot(nb, v)) * bead * (.55 + .9 * en(vec2(vS.x * 1.3, 3.))) * smoothstep(.0, .12, dn);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    // —— the corners: flesh behind the ball, where the lids run on past it
    const flesh = new THREE.Mesh(cornerGeometry(x > 0 ? 1 : -1), new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uToEye: { value: new THREE.Matrix4() } }, side: THREE.DoubleSide, vertexShader: VERTEX,
      fragmentShader: /* glsl */ `
        #include <common>
        #include <packing>
        ${LIGHT_GLSL}
        ${CAPTAIN_GLSL}
        ${SHADE}
        void main(){
          vec3 l = LAMP_AT - vRoom; float far = length(l); vec3 lamp = uLampC * (2.2 / (far * far)); vec2 lid = lidsAt(vS.x);
          vec3 c = vec3(.105, .050, .036) * (roomLight(normalize(vN)) + lamp * .5) * .31831 * mix(.55, 1., smoothstep(0., 1.6, min(lid.x - vS.y, vS.y - lid.y)));
          gl_FragColor = vec4(c + cabinAir(), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })); flesh.frustumCulled = false; socket.add(flesh);
    shell.renderOrder = 2; ball.frustumCulled = shell.frustumCulled = false; eye.add(ball, shell); out.push(eye);
  });
  const each = LID_POINTS * 2, shapes = lidShapes.length + 1;
  return {
    balls: out, pupil,
    lids(weights) {
      for (let k = 0; k < 2; k++) { const o = curves[k].value, base = k * shapes * each; for (let i = 0; i < each; i++) o[i] = lidCurves[base + i]; lidShapes.forEach((s, j) => { const w = weights[s]; if (w) for (let i = 0; i < each; i++) o[i] += lidCurves[base + (j + 1) * each + i] * w; }); }
    },
  };
}
