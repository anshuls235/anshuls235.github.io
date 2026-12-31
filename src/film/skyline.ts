// Dubai above the morning fog: the real towers round the Burj Khalifa, from map
// data (scripts/build-approach.ts), seen from the aircraft and then through the
// windshield. One mesh, one draw, no textures.
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { glb } from "./flightdeck";
import { CLOUD_TOP } from "./clouds";
import { DUSK, noise, SUN } from "./sky";

/** 1 unit is 10 m, as on the aircraft. The cloud lies 115 m above the streets. */
const FOG_M = 115;

export function buildSkyline(base: string, changed: () => void) {
  const group = new THREE.Group();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide, transparent: true,
    uniforms: { uSun: { value: SUN }, uDusk: DUSK, uFog: { value: CLOUD_TOP } },
    vertexShader: /* glsl */ `attribute vec4 color; varying vec3 vW, vN, vL; varying vec4 vC;
      void main(){ vC = color; vec4 l = vec4(position, 1.); vL = l.xyz; vec4 w = modelMatrix * l; vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `uniform vec3 uSun; uniform float uDusk, uFog; varying vec3 vW, vN, vL; varying vec4 vC; ${noise}
      vec3 air(vec3 d){ vec3 hor = mix(vec3(0.40, 0.44, 0.46), vec3(0.285, 0.225, 0.235), uDusk), warm = mix(vec3(1.0, 0.62, 0.34), vec3(1.0, 0.44, 0.15), uDusk); return mix(hor, warm, pow(max(dot(d, uSun), 0.), 3.) * .82); }
      void main(){
        vec3 V = normalize(vW - cameraPosition), N = normalize(vN); if (dot(N, V) > 0.) N = -N;
        float dist = length(vW - cameraPosition), glass = vC.a * step(.02, vC.a);
        // Floors and mullions at their true size, fading out before they shimmer; from
        // further off the bays, the recesses and the plant floors carry the building.
        vec2 side = normalize(vec2(-N.z, N.x) + 1e-5); float u = dot(vW.xz, side) * 10., y = (vW.y - uFog) * 10., id = fract(vC.r * 91.7 + vC.g * 37.3 + vC.a * 13.1);
        vec2 cell = vec2(u / 3.4, y / 3.9), px = fwidth(cell); float seen = 1. - smoothstep(.25, .9, max(px.x, px.y));
        vec2 g = smoothstep(vec2(.0), px + .06, abs(fract(cell) - .5) * 2. - .12);
        float pane = mix(.72, g.x * g.y, seen), jit = h(floor(cell) + floor(vC.r * 90.)), wall = 1. - smoothstep(.5, .9, abs(N.y));
        float bw = mix(9., 17., id), bay = u / bw, bpx = fwidth(bay), far1 = 1. - smoothstep(.30, .8, bpx);
        float rib = smoothstep(.34 - bpx, .34 + bpx, abs(fract(bay) - .5)) * far1 * wall;
        float deep = (id > .55 ? 1. - .40 * smoothstep(.40 - bpx * .4, .40 + bpx * .4, abs(fract(bay * .25 + id) - .5) * 1.0) * far1 : 1.);
        float fl = y / mix(8., 15., fract(id * 7.)), fpx = fwidth(fl), row = smoothstep(.30 - fpx, .30 + fpx, abs(fract(fl) - .5)) * (1. - smoothstep(.30, .8, fpx)) * wall;
        float band = (1. - .42 * smoothstep(.88, .95, fract(y / mix(48., 74., id) + vC.g * 7.)) * wall) * deep * mix(1., mix(1.34, .60, step(.5, fract(id * 3.7))), rib * .85) * (1. - .34 * row);
        // Lamps coming on behind a few of the windows.
        vec2 rm = vec2(floor(bay * 2.), floor(y / 7.8)); float lamp = step(.965, h(rm + floor(id * 90.))) * far1 * wall * step(y, 1200.);
        float sun = max(dot(N, uSun), 0.);
        vec3 key = mix(vec3(1.0, 0.80, 0.58), vec3(1.0, 0.56, 0.30), uDusk) * 2.1, sky = mix(vec3(0.20, 0.27, 0.34), vec3(0.24, 0.20, 0.27), uDusk);
        vec3 body = vC.rgb * band * mix(1., .55 + .45 * pane, glass);
        vec3 c = body * (sky * (.55 + .45 * max(N.y, 0.)) + air(N) * .22 + key * sun);
        // Glass mirrors the sky and, on the right face, the sun.
        vec3 R = reflect(V, normalize(N + (vec3(jit, h(floor(cell) + 7.), jit) - .5) * .05 * seen));
        float fr = .10 + .75 * pow(1. - max(dot(-V, N), 0.), 4.);
        vec3 mir = mix(air(R), mix(vec3(.05, .11, .16), vec3(.07, .12, .2), uDusk), smoothstep(-.02, .45, R.y));
        c = mix(c, mir * band, fr * glass * pane);
        c += vec3(1., .62, .30) * lamp * (.05 + .30 * smoothstep(.7, 1., uDusk)) * smoothstep(0., .6, vC.a + .4);
        c += key * pow(max(dot(R, uSun), 0.), 90.) * glass * pane * 1.6;
        // A thread of light where the sun grazes an edge.
        c += key * pow(1. - abs(dot(N, V)), 6.) * pow(max(dot(V, uSun), 0.), 4.) * .5;
        // The cloud: they rise out of it through torn, see-through wisps, then plain distance.
        float tear = fbm(vW.xz * .07 + vW.y * .11) * 6.5 - 2.4, f = smoothstep(-1.2, 5.2, vW.y - uFog - tear);
        vec3 A = air(V); c = mix(c, A * 1.04, (1. - f) * .8); c = mix(c, A, 1. - exp(-dist * .0017));
        if (f < .01) discard;
        gl_FragColor = vec4(c, f);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  let ready = false;
  void glb(new GLTFLoader(), `${base}assets/film/deck/dubai.glb`).then((g) => {
    const m = g.scene.getObjectByName("dubai") as THREE.Mesh; m.removeFromParent(); m.material = mat; m.frustumCulled = false;
    const holder = new THREE.Group(); holder.add(m); holder.scale.setScalar(0.1); group.add(holder); ready = true; changed();
  }).catch(() => {});
  return {
    group,
    /** Stand the Burj Khalifa at x, z from the aircraft, with the city turned by yaw. */
    place(x: number, z: number, yaw: number) { group.position.set(x, CLOUD_TOP - FOG_M / 10, z); group.rotation.y = yaw; },
    get ready() { return ready; },
  };
}
