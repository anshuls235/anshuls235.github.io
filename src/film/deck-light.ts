// The light on the flight deck that depends on where you look from: the low sun's
// beams in the cabin air, the bright windshield mirrored in anything with a sheen,
// and the dust on the glass. All of it is worked out exactly from the two panes,
// so there are no extra passes, no noise and nothing that moves on its own.
import * as THREE from "three";

/** Where the sun stands: ahead, a little to the left and low. The bake uses the same. */
const AZ = (-13 * Math.PI) / 180, EL = (5 * Math.PI) / 180;
export const DECK_SUN = new THREE.Vector3(Math.sin(AZ) * Math.cos(EL), Math.sin(EL), -Math.cos(AZ) * Math.cos(EL)).normalize();

/** The windshield's plane in room metres: a point on it, and its own right and up. */
const LEAN = (34 * Math.PI) / 180;
export const PANE = { o: new THREE.Vector3(0, 0.98, -1.3), u: new THREE.Vector3(1, 0, 0), v: new THREE.Vector3(0, Math.cos(LEAN), Math.sin(LEAN)) };
const N = PANE.u.clone().cross(PANE.v); // towards the cabin

export interface DeckLight {
  eye: { value: THREE.Vector3 };      // the camera, in room metres
  toRoom: { value: THREE.Matrix4 };   // world to room metres
  power: { value: number };
  sunView: { value: THREE.Vector3 };  // the sun as the camera sees it
  head: { value: THREE.Vector4 };     // what the captain keeps out of the beam: centre and radius
  chest: { value: THREE.Vector4 };
}
export const deckLight = (): DeckLight => ({
  eye: { value: new THREE.Vector3() }, toRoom: { value: new THREE.Matrix4() }, power: { value: 0 }, sunView: { value: new THREE.Vector3(0, 0, -1) },
  head: { value: new THREE.Vector4(0, 0, 0, 0) }, chest: { value: new THREE.Vector4(0, 0, 0, 0) },
});
export const lightUniforms = (l: DeckLight) => ({ uEye: l.eye, uToRoom: l.toRoom, uPower: l.power, uSunV: l.sunView, uHead: l.head, uChest: l.chest });

const v3 = (v: THREE.Vector3) => `vec3(${v.x.toFixed(6)},${v.y.toFixed(6)},${v.z.toFixed(6)})`;
export const LIGHT_VERTEX = /* glsl */ `uniform mat4 uToRoom; varying vec3 vRoom;`;
export const LIGHT_GLSL = /* glsl */ `
  uniform vec3 uEye; uniform vec4 uHead, uChest; varying vec3 vRoom;
  const vec3 SUN_D = ${v3(DECK_SUN)}, PO = ${v3(PANE.o)}, PU = ${v3(PANE.u)}, PV = ${v3(PANE.v)}, PN = ${v3(N)};
  float dh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float dn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
    return mix(mix(dh(i), dh(i + vec2(1, 0)), f.x), mix(dh(i + vec2(0, 1)), dh(i + vec2(1, 1)), f.x), f.y); }
  // Follow d from p to the windshield: where on it, in metres.
  vec2 onPane(vec3 p, vec3 d){ vec3 h = p + d * (dot(PO - p, PN) / dot(d, PN)) - PO; return vec2(dot(h, PU), dot(h, PV)); }
  vec2 slab(float a, float d, float lo, float hi){ float k = 1. / (abs(d) < 1e-5 ? 1e-5 : d); float x = (lo - a) * k, y = (hi - a) * k; return vec2(min(x, y), max(x, y)); }
  // How much of the ray lies in the shadow a ball throws down the beam.
  float shade(vec4 ball, vec3 ro, vec3 rd, vec2 seg){
    if (ball.w <= 0.) return 0.;
    vec3 o = ro - ball.xyz, a = o - SUN_D * dot(o, SUN_D), b = rd - SUN_D * dot(rd, SUN_D);
    float A = dot(b, b), B = dot(a, b), D = B * B - A * (dot(a, a) - ball.w * ball.w);
    if (D <= 0. || A < 1e-6) return 0.;
    float s = sqrt(D), t0 = max(seg.x, (-B - s) / A), t1 = min(seg.y, (-B + s) / A), mid = .5 * (t0 + t1);
    return dot(ro + rd * mid - ball.xyz, SUN_D) < 0. ? max(0., t1 - t0) : 0.;
  }
  // Light scattered toward the eye by the cabin air between it and this point.
  vec3 cabinAir(){
    vec3 rd = vRoom - uEye; float len = length(rd); rd /= len;
    float mu = max(dot(rd, SUN_D), 0.);
    vec2 a = onPane(uEye, SUN_D), b = onPane(uEye + rd, SUN_D) - a;
    vec2 y = slab(a.y, b.y, .05, .57), l = slab(a.x, b.x, -.90, -.045), r = slab(a.x, b.x, .045, .90);
    vec2 sl = vec2(max(0., max(y.x, l.x)), min(len, min(y.y, l.y))), sr = vec2(max(0., max(y.x, r.x)), min(len, min(y.y, r.y)));
    float L = max(0., sl.y - sl.x), R = max(0., sr.y - sr.x);
    if (L > 0.) { L = max(0., L - shade(uHead, uEye, rd, sl) - shade(uChest, uEye, rd, sl)); vec2 q = a + b * .5 * (sl.x + sl.y); L *= .62 + .76 * dn(q * vec2(9., 13.)) * dn(q * vec2(23., 31.) + 4.); }
    if (R > 0.) { vec2 q = a + b * .5 * (sr.x + sr.y); R *= .62 + .76 * dn(q * vec2(9., 13.)) * dn(q * vec2(23., 31.) + 4.); }
    float phase = .05 + .30 * mu * mu * mu * mu + .85 * pow(mu, 30.);
    return vec3(1., .58, .28) * ((L + R) * .16 * phase + .0035 * len * (.3 + mu * mu));
  }
  // The bright glass mirrored in a surface. rough 0..1 softens its edges.
  vec3 windowIn(vec3 p, vec3 r, float rough){
    float down = -dot(r, PN); if (down <= .02) return vec3(0.);
    vec2 h = onPane(p, r); float w = .015 + rough * .55;
    float x = max(smoothstep(-.93 - w, -.93 + w, h.x) * (1. - smoothstep(-.045 - w, -.045 + w, h.x)), smoothstep(.045 - w, .045 + w, h.x) * (1. - smoothstep(.93 - w, .93 + w, h.x)));
    float y = smoothstep(.05 - w, .05 + w, h.y) * (1. - smoothstep(.58 - w, .58 + w, h.y));
    float s = max(dot(r, SUN_D), 0.);
    vec3 sky = mix(vec3(.95, .52, .34), vec3(.50, .42, .44), clamp(h.y * 1.6, 0., 1.)) + vec3(2.2, 1.1, .45) * pow(s, mix(60., 5., rough)) * (1. - .7 * rough);
    return sky * x * y * smoothstep(.02, .2, down);
  }`;

/** Adds the cabin air to one of three's own materials. */
export function inCabin(s: THREE.WebGLProgramParametersWithUniforms, l: DeckLight, k = 1) {
  Object.assign(s.uniforms, lightUniforms(l));
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${LIGHT_VERTEX}`).replace("#include <project_vertex>", `#include <project_vertex>\n vRoom = (uToRoom * modelMatrix * vec4(transformed, 1.)).xyz;`);
  s.fragmentShader = s.fragmentShader.replace("#include <common>", `#include <common>\n${LIGHT_GLSL}`).replace("#include <opaque_fragment>", `#include <opaque_fragment>\n gl_FragColor.rgb += cabinAir() * ${k.toFixed(2)};`);
}

/** The two front panes. They add light only: dust and wiper arcs that show against the sun. */
export function buildGlass(l: DeckLight) {
  const g = new THREE.BufferGeometry(), at = (x: number, y: number) => PANE.o.clone().addScaledVector(PANE.u, x).addScaledVector(PANE.v, y).addScaledVector(N, 0.004);
  const q = [[-0.99, 0.02], [-0.04, 0.02], [-0.04, 0.6], [-0.99, 0.62], [0.04, 0.02], [0.99, 0.02], [0.99, 0.62], [0.04, 0.6]];
  g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(q.flatMap(([x, y]) => at(x, y).toArray())), 3));
  g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(q.flat()), 2));
  g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: lightUniforms(l),
    vertexShader: `${LIGHT_VERTEX} varying vec2 vG; void main(){ vG = uv; vRoom = (uToRoom * modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: /* glsl */ `uniform float uPower; varying vec2 vG; ${LIGHT_GLSL}
      void main(){
        vec3 v = normalize(vRoom - uEye); float mu = max(dot(v, SUN_D), 0.);
        vec2 g = vec2(abs(vG.x), vG.y), px = fwidth(vG) * 260.; float seen = 1. - smoothstep(.5, 1.6, max(px.x, px.y));
        // specks and a greasy film, wiped clean in an arc by the blades
        float film = dn(g * vec2(5., 9.) + step(0., vG.x) * 7.) * .55 + dn(vG * vec2(34., 12.)) * .45;
        float speck = smoothstep(.80, .97, dn(vG * 130.)) + smoothstep(.86, .98, dn(vG * 260.)) * seen;
        float r = length(g - vec2(.13, -.02)), arc = smoothstep(.70, .725, r) + (1. - smoothstep(.17, .185, r));
        float rings = .5 + .5 * sin(r * 520.) * seen;
        float dirt = film * (.25 + .75 * arc) + speck * (.25 + .5 * arc) + smoothstep(.02, .0, abs(r - .712)) * .5 + rings * .08;
        float light = .015 + .10 * pow(mu, 12.) + .55 * pow(mu, 200.);
        gl_FragColor = vec4(vec3(1., .66, .38) * dirt * light * uPower + cabinAir() * .35, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 3; return mesh;
}
