// The last pass: film grain, chromatic aberration that grows with scroll
// speed, and a soft vignette. Runs after tone mapping, in display space.
import * as THREE from "three";

export const FinishShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrain: { value: 0.035 },
    uAberration: { value: 0.0009 },
    uVignette: { value: 0.32 },
    uLight: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform vec2 uRes;
    uniform float uGrain;
    uniform float uAberration;
    uniform float uVignette;
    uniform float uLight;
    varying vec2 vUv;
    float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 c = vUv - 0.5;
      float r2 = dot(c, c);
      vec2 off = c * r2 * uAberration * 8.0;
      vec4 base = texture2D(tDiffuse, vUv);
      vec3 col = vec3(texture2D(tDiffuse, vUv + off).r, base.g, texture2D(tDiffuse, vUv - off).b);
      float n = hash(vUv * uRes + fract(uTime * 13.7) * 100.0) - 0.5;
      col += n * uGrain * mix(1.0, 0.6, uLight);
      col *= 1.0 - uVignette * smoothstep(0.15, 0.75, r2 * 2.0) * mix(1.0, 0.35, uLight);
      gl_FragColor = vec4(col, 1.0);
    }`,
};
