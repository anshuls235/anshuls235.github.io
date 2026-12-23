// Golden-hour sky and a cloud deck for the close-up. The deck is opaque and
// procedural; scrolling moves the noise, so the aircraft appears to fly.
import * as THREE from "three";

/** Height of the cloud deck under the aircraft. */
export const DECK_Y = -9;
export const noise = /* glsl */ `
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 6; i++){ s += a * vn(p); p = m * p; a *= .5; } return s; }`;

export const SUN = new THREE.Vector3(0.35, 0.13, -0.93).normalize();
/** 0 outside, 1 from the flight deck: a deeper, more golden hour through the glass. */
export const DUSK = { value: 0 };

export function buildSky() {
  const group = new THREE.Group();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: SUN }, uDusk: DUSK },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: /* glsl */ `uniform vec3 uSun; uniform float uDusk; varying vec3 vD;
      void main(){ vec3 d = normalize(vD); float y = max(d.y, -0.1);
        vec3 zen = vec3(0.02, 0.05, 0.075); vec3 hor = vec3(0.36, 0.42, 0.45); vec3 warm = vec3(1.0, 0.58, 0.3);
        zen = mix(zen, vec3(0.035, 0.11, 0.20), uDusk); hor = mix(hor, vec3(0.62, 0.36, 0.26), uDusk); warm = mix(warm, vec3(1.0, 0.44, 0.15), uDusk);
        float s = max(dot(d, uSun), 0.);
        vec3 c = mix(hor, zen, pow(smoothstep(-0.02, 0.6, y), 0.55));
        c = mix(c, warm, pow(s, 3.) * smoothstep(0.45, 0.0, y) * 0.9);
        c += vec3(1.0, 0.85, 0.6) * pow(s, 900.) * 6.0 + vec3(1.0, 0.7, 0.45) * pow(s, 40.) * 0.35;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), skyMat); sky.renderOrder = -1;
  group.add(sky);
  const deckMat = new THREE.ShaderMaterial({
    uniforms: { uSun: { value: SUN }, uDusk: DUSK, uOff: { value: new THREE.Vector2() } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform vec3 uSun; uniform float uDusk; uniform vec2 uOff; varying vec3 vW; ${noise}
      void main(){
        vec2 p = vW.xz * 0.045 + uOff;
        float dist = length(vW - cameraPosition);
        // Billows: a soft base, carved by folded noise that fades before it can shimmer.
        vec2 w = vec2(vn(p * 1.7 + 3.1), vn(p * 1.7 + 9.4)) * .55;
        float near = 1. - smoothstep(30., 170., dist);
        vec2 sd = normalize(uSun.xz) * .075;
        float d = fbm(p + w), puff = 1. - abs(2. * vn(p * 5.2 + w * 3.) - 1.), puff2 = 1. - abs(2. * vn((p + sd * .5) * 5.2 + w * 3.) - 1.);
        float fine = 1. - abs(2. * vn(p * 15.) - 1.);
        d += ((puff - .5) * .10 + (fine - .5) * .035) * near;
        float d2 = fbm(p + w + sd) + (puff2 - .5) * .10 * near;
        float cov = smoothstep(0.36, 0.60, d);
        float shade = clamp((d - d2) * 5.0 + 0.5, 0., 1.);
        vec3 lit = mix(vec3(0.33, 0.36, 0.40), vec3(1.0, 0.82, 0.62), shade);
        lit = mix(lit, mix(vec3(0.22, 0.18, 0.25), vec3(1.0, 0.60, 0.36), shade), uDusk);
        vec3 gap = mix(vec3(0.05, 0.08, 0.10), vec3(0.10, 0.09, 0.14), uDusk);
        vec3 c = mix(gap, lit * (0.6 + 0.6 * d), cov);
        vec3 V = normalize(vW - cameraPosition);
        vec3 haze = mix(mix(vec3(0.36, 0.42, 0.45), vec3(0.62, 0.36, 0.26), uDusk), mix(vec3(1.0, 0.6, 0.32), vec3(1.0, 0.44, 0.15), uDusk), pow(max(dot(V, uSun), 0.), 3.) * 0.9);
        c = mix(c, haze, 1. - exp(-dist * 0.0075));
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(2100, 2100, 1, 1), deckMat);
  deck.rotation.x = -Math.PI / 2; deck.position.y = DECK_Y;
  group.add(deck);
  return { group, deckMat, skyMat };
}
