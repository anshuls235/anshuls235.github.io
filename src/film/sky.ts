// Golden-hour sky and the sea of cloud for the close-up (clouds.ts). Scrolling
// moves the cloud, so the aircraft appears to fly.
import * as THREE from "three";
import { buildClouds } from "./clouds";

export const noise = /* glsl */ `
float h(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.-2.*f);
  return mix(mix(h(i), h(i+vec2(1,0)), u.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), u.x), u.y); }
float fbm(vec2 p){ float a = .5, s = 0.; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 6; i++){ s += a * vn(p); p = m * p; a *= .5; } return s; }
float fbm3(vec2 p){ mat2 m = mat2(1.6, 1.2, -1.2, 1.6); float s = .5 * vn(p); p = m * p; s += .25 * vn(p); p = m * p; return s + .14 * vn(p); }`;

export const SUN = new THREE.Vector3(0.35, 0.13, -0.93).normalize();
/** 0 outside, 1 from the flight deck: a deeper, more golden hour through the glass. */
export const DUSK = { value: 0 };

export function buildSky(small: boolean) {
  const group = new THREE.Group();
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false,
    uniforms: { uSun: { value: SUN }, uDusk: DUSK },
    vertexShader: `varying vec3 vD; void main(){ vD = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }`,
    fragmentShader: /* glsl */ `uniform vec3 uSun; uniform float uDusk; varying vec3 vD; ${noise}
      void main(){ vec3 d = normalize(vD); float y = max(d.y, -0.1);
        vec3 zen = vec3(0.02, 0.05, 0.075); vec3 hor = vec3(0.36, 0.42, 0.45); vec3 warm = vec3(1.0, 0.58, 0.3);
        zen = mix(zen, vec3(0.045, 0.125, 0.25), uDusk); hor = mix(hor, vec3(0.285, 0.225, 0.235), uDusk); warm = mix(warm, vec3(1.0, 0.44, 0.15), uDusk);
        float s = max(dot(d, uSun), 0.);
        vec3 c = mix(hor, zen, pow(smoothstep(-0.02, 0.6, y), 0.55));
        c = mix(c, warm, pow(s, 3.) * smoothstep(0.40, 0.0, y) * 0.82);
        // High, thin cloud drawn out by the wind, lit from below by the low sun.
        vec2 k = d.xz / max(d.y + .07, .04); float ci = fbm(vec2(k.x * .5 + k.y * .22, k.y * 1.5) + 4.) * fbm(k * 2.4 + 11.);
        ci = smoothstep(.19, .46, ci) * smoothstep(.015, .11, d.y); c = mix(c, mix(vec3(.40, .29, .31), vec3(1.2, .66, .40), pow(s, 2.)), ci * .5);
        // From the flight deck, banks of cloud stand along the horizon, so the side windows look out on something.
        if (uDusk > .01 && d.y < .30) {
          // measured from the sun, so the pattern's seam lies behind everyone
          float az = atan(d.x * uSun.z - d.z * uSun.x, dot(d.xz, uSun.xz));
          for (int i = 0; i < 2; i++) {
            float f = float(i), k = mix(3.2, 6.1, f), rise = mix(.17, .09, f);
            vec2 q = vec2(az * k * 1.5 + f * 17., d.y * k * 3.4);
            float top = rise * smoothstep(.34, .74, fbm3(vec2(az * k * .8 + f * 31., 2.))) * 1.5;
            if (d.y > top * 1.6 + .03) continue; // clear sky above this bank
            float puff = fbm3(q * 2.2) * 1.05;
            float body = smoothstep(-.03, .045, top * (.45 + 1.1 * puff) - d.y);
            // lit where the billows turn to the sun, which stands low ahead
            float side = fbm3((q + vec2(sign(az) * -.2, .16)) * 2.2) * 1.05;
            float lit = clamp(.5 + (puff - side) * 1.7 + d.y * 1.4, 0., 1.);
            vec3 cl = mix(vec3(.36, .25, .26), mix(vec3(.80, .50, .38), vec3(1.2, .72, .42), pow(s, 2.)), lit);
            c = mix(c, mix(cl, c, .34 + .2 * f), body * uDusk * .85);
          }
        }
        c += vec3(1.0, 0.85, 0.6) * pow(s, 900.) * 6.0 + vec3(1.0, 0.7, 0.45) * pow(s, 60.) * 0.24;
        gl_FragColor = vec4(c, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1100, 48, 24), skyMat); sky.renderOrder = -1;
  group.add(sky);
  const off = { value: new THREE.Vector2() };
  const clouds = buildClouds({ value: SUN }, DUSK, off, small);
  group.add(clouds.mesh);
  return { group, off, clouds };
}
