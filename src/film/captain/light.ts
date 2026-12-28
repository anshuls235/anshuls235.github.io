// The light the captain sits in, in one place, for his skin, eyes and hair alike.
// Everything is in room metres (x right, y up, -z ahead), the frame the cockpit was
// baked in: the room itself as nine numbers a colour, the low sun with its shadow,
// the lamp behind the seats as a real rectangle, and a soft rim from the side window.
import * as THREE from "three";
import type { DeckLight } from "../deck-light";
import { DECK_SUN } from "../deck-light";

export interface CaptainLight {
  uniforms: Record<string, THREE.IUniform>;
  /** After the renderer has drawn the sun's shadow, point the shaders at it. */
  shadow(sun: THREE.DirectionalLight, room: THREE.Object3D): void;
}
/** The lamp behind the seats: centre, half its width, half its height (metres). */
export const LAMP = { at: new THREE.Vector3(0.62, 1.86, 1.72), wide: new THREE.Vector3(0.42, 0, -0.30), tall: new THREE.Vector3(-0.10, 0.17, -0.14) };

export function captainLight(probe: THREE.Vector3[], air: DeckLight): CaptainLight {
  const empty = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); empty.needsUpdate = true;
  const u = {
    uProbe: { value: probe }, uToRoom: air.toRoom, uEye: air.eye, uPower: air.power, uHead: air.head, uChest: air.chest,
    uSunC: { value: new THREE.Vector3(2.1, 1.28, 0.68) }, uLampC: { value: new THREE.Vector3(3.9, 3.35, 2.8) }, uRimC: { value: new THREE.Vector3(1, 0.7, 0.45) }, uRoomK: { value: 2.35 },
    uShadow: { value: empty as THREE.Texture }, uShadowM: { value: new THREE.Matrix4() }, uShadowOn: { value: 0 },
  };
  return {
    uniforms: u,
    shadow(sun, room) {
      const map = sun.shadow.map; if (!map) return;
      u.uShadow.value = map.texture; u.uShadowOn.value = 1; u.uShadowM.value.multiplyMatrices(sun.shadow.matrix, room.matrixWorld);
    },
  };
}

const v3 = (v: THREE.Vector3) => `vec3(${v.x.toFixed(5)},${v.y.toFixed(5)},${v.z.toFixed(5)})`;
/** Needs `uToRoom` in the vertex shader and `vRoom` as a varying; deck-light's LIGHT_GLSL comes first where the cabin air is wanted. */
export const CAPTAIN_GLSL = /* glsl */ `
  uniform vec3 uProbe[9]; uniform vec3 uSunC, uLampC, uRimC; uniform float uRoomK, uShadowOn, uPower; uniform sampler2D uShadow; uniform mat4 uShadowM;
  const vec3 LAMP_AT = ${v3(LAMP.at)}, LAMP_W = ${v3(LAMP.wide)}, LAMP_H = ${v3(LAMP.tall)}, RIM_D = normalize(vec3(-.80, .34, -.42)), SUN_AT = ${v3(DECK_SUN)};
  // The room's light falling on a surface that faces n.
  vec3 roomLight(vec3 n){
    vec3 r = uProbe[0] * .886227 + (uProbe[1] * n.y + uProbe[2] * n.z + uProbe[3] * n.x) * 1.023328
      + (uProbe[4] * n.x * n.y + uProbe[5] * n.y * n.z + uProbe[7] * n.x * n.z) * .858086 + uProbe[6] * (.743125 * n.z * n.z - .247708) + uProbe[8] * .429043 * (n.x * n.x - n.y * n.y);
    r = max(r, vec3(0.)); float y = dot(r, vec3(.3, .6, .1)); return mix(r, vec3(1.04, 1., .93) * y, .42) * uRoomK; // the camera is set for skin, not for sunset
  }
  // How much of the sun gets here: x crisp, y soft. Twelve looks at the shadow picture on two rings.
  vec2 sunSeen(vec3 p, vec3 n){
    if (uShadowOn < .5) return vec2(1.);
    vec4 s = uShadowM * vec4(p + n * .004, 1.); vec3 q = s.xyz / s.w; if (any(greaterThan(abs(q.xy - .5), vec2(.5))) || q.z > 1.) return vec2(1.);
    float a = 0., b = 0.; q.z -= .0022;
    for (int i = 0; i < 6; i++) { float t = float(i) * 1.0472 + .4; vec2 d = vec2(cos(t), sin(t));
      a += step(q.z, unpackRGBAToDepth(texture2D(uShadow, q.xy + d * .0011))); b += step(q.z, unpackRGBAToDepth(texture2D(uShadow, q.xy + d.yx * .0038))); }
    return vec2(a, b) / 6.;
  }
  // The lamp as a rectangle: where on it a ray r from p passes, in half-widths.
  vec3 onLamp(vec3 p, vec3 r){ vec3 n = normalize(cross(LAMP_W, LAMP_H)); float k = dot(r, n), t = dot(LAMP_AT - p, n) / (abs(k) < 1e-4 ? 1e-4 : k); vec3 h = p + r * t - LAMP_AT; return vec3(dot(h, LAMP_W) / dot(LAMP_W, LAMP_W), dot(h, LAMP_H) / dot(LAMP_H, LAMP_H), t); }
  // A highlight's shape (GGX) with its shadowing, times the cosine.
  float glint(vec3 n, vec3 v, vec3 l, float a){ vec3 h = normalize(l + v); float nl = max(dot(n, l), 0.), nv = max(dot(n, v), .05), nh = max(dot(n, h), 0.), a2 = a * a, d = nh * nh * (a2 - 1.) + 1.;
    return a2 / (3.14159 * d * d) * .5 / (nl * sqrt(nv * nv * (1. - a2) + a2) + nv * sqrt(nl * nl * (1. - a2) + a2) + 1e-4) * nl; }
  float schlick(float f0, float c){ float x = 1. - clamp(c, 0., 1.), x2 = x * x; return f0 + (1. - f0) * x2 * x2 * x; }`;
