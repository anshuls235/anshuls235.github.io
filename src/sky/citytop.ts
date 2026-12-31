// The city seen from straight above, as a picture of how high everything stands and
// how light its walls are. Water and glass look their reflections up in it: a ray
// leaves the surface, walks across the picture, and stops at the first roof higher
// than itself. One small draw every few hundred metres of flight, and no second
// rendering of the city.
import * as THREE from "three";
import type { Atmosphere } from "./look";

/** Metres across the picture, and how far the plane may stray from its middle before a new one. */
const SPAN = 5600;
const STRAY = 420;

/** For any shader that reflects the city. cityMirror gives colour already weighted by how much city is there. */
export const cityMirrorGlsl = (steps: number, grow: number) => /* glsl */ `
uniform sampler2D uCityTop;
uniform vec4 uCityRect; // west and north edges, metres across, then 1 once it is drawn, 2 where glass may use it too
uniform vec3 uCitySun;
uniform vec3 uCitySky;
vec4 cityMirror(vec3 p, vec3 r) {
  float hl = length(r.xz);
  if (uCityRect.w < 0.5 || hl < 0.06) return vec4(0.0);
  vec2 d = r.xz / hl;
  float slope = r.y / hl;
  // Walls we see in the mirror face back along the ray: in the sun or out of it.
  vec3 wallLight = uCitySky + uCitySun * max(dot(-d, uSunDir.xz), 0.0);
  float texel = uCityRect.z / ${(1024).toFixed(1)};
  vec3 c = vec3(0.0);
  float left = 1.0;
  float t = 16.0;
  for (int i = 0; i < ${steps}; i++) {
    vec2 q = (p.xz + d * t - uCityRect.xy) / uCityRect.z;
    if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) break;
    vec4 m = textureLod(uCityTop, q, max(log2(t * ${(grow - 1).toFixed(3)} / texel) - 0.5, 0.0));
    if (m.g > 0.01) {
      float top = sqrt(m.a / m.g * 100.0); // leans toward the tallest, which is what the eye picks out
      float y = p.y + slope * t;
      float hit = min(m.g * 2.0, 1.0) * (1.0 - smoothstep(top * 0.93 - 1.0, top + 1.0, y));
      vec3 wall = m.r / m.g * mix(vec3(0.86, 1.0, 1.12), vec3(1.14, 1.0, 0.82), clamp(m.b / m.g, 0.0, 1.0));
      // Floors and bays, only as a change of tone, and darker at the foot.
      wall *= (0.82 + 0.18 * sin(y * 0.8)) * mix(0.55, 1.0, smoothstep(0.0, 40.0, y));
      c += left * hit * wall;
      left *= 1.0 - hit;
      if (left < 0.04) break;
    }
    t *= ${grow.toFixed(3)};
  }
  return vec4(c * wallLight, 1.0 - left);
}
`;

const FRAG = /* glsl */ `
varying vec4 vTop;
void main() { gl_FragColor = vTop; }`;

export function createCityTop(renderer: THREE.WebGLRenderer, atmo: Atmosphere, blocks: THREE.InstancedBufferGeometry | null, solids: THREE.Object3D, glass: boolean) {
  const target = new THREE.WebGLRenderTarget(1024, 1024, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
  });
  const at = { value: new THREE.Vector3(0, 0, SPAN) };
  const view = /* glsl */ `
    uniform vec3 uAt;
    varying vec4 vTop;
    vec4 above(vec3 w) { return vec4((w.xz - uAt.xy) / uAt.z * 2.0 - 1.0, 0.9 - w.y / 1100.0, 1.0); }`;
  const blockMat = new THREE.ShaderMaterial({
    uniforms: { uAt: at },
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: `${view}
      attribute vec4 sPlace; attribute vec3 sSize; attribute vec3 sWall; attribute vec2 sLook; attribute float sBase;
      void main() {
        float sc = cos(sPlace.z), ss = sin(sPlace.z);
        vec3 p = vec3(position.x * sSize.x, position.y * sSize.z, position.z * sSize.y);
        vec3 w = vec3(p.x * sc - p.z * ss + sPlace.x, p.y + sBase, p.x * ss + p.z * sc + sPlace.y);
        // Towers of glass are darker than walls of stone.
        float glass = sLook.x < 0.5 ? 0.62 : sLook.x < 1.5 ? 0.18 : sLook.x < 2.5 ? 0.55 : 0.12;
        float l = dot(sWall, vec3(0.3, 0.5, 0.2)) * mix(1.75, 1.15, glass);
        vTop = vec4(l, 1.0, clamp(0.5 + (sWall.r - sWall.b) * 2.0, 0.0, 1.0), (sBase + sSize.z) * (sBase + sSize.z) / 100.0);
        gl_Position = above(w);
      }`,
    fragmentShader: FRAG,
  });
  const solidMat = new THREE.ShaderMaterial({
    uniforms: { uAt: at },
    side: THREE.DoubleSide,
    blending: THREE.NoBlending,
    vertexShader: `${view}
      void main() { vec3 w = (modelMatrix * vec4(position, 1.0)).xyz; vTop = vec4(0.55, 1.0, 0.5, w.y * w.y / 100.0); gl_Position = above(w); }`,
    fragmentShader: FRAG,
  });
  const scene = new THREE.Scene();
  scene.matrixWorldAutoUpdate = false;
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, world?: THREE.Matrix4) => {
    const m = new THREE.Mesh(geo, mat);
    m.frustumCulled = false;
    m.matrixAutoUpdate = false;
    if (world) m.matrixWorld.copy(world);
    scene.add(m);
  };
  if (blocks) add(blocks, blockMat);
  solids.updateMatrixWorld(true);
  solids.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) add(o.geometry, solidMat, o.matrixWorld);
  });
  const camera = new THREE.OrthographicCamera();
  const clear = new THREE.Color();
  let cx = Infinity;
  let cz = Infinity;
  atmo.uCityTop.value = target.texture;
  return {
    /** Draws the picture again if the plane has left the middle of the last one. */
    update(x: number, z: number) {
      if (Math.hypot(x - cx, z - cz) < STRAY) return;
      cx = x;
      cz = z;
      at.value.set(x - SPAN / 2, z - SPAN / 2, SPAN);
      const was = renderer.getRenderTarget();
      const alpha = renderer.getClearAlpha();
      const auto = renderer.autoClear;
      const shadows = renderer.shadowMap.autoUpdate;
      renderer.getClearColor(clear);
      renderer.shadowMap.autoUpdate = false;
      renderer.autoClear = true;
      renderer.setClearColor(0x000000, 0);
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(was);
      renderer.setClearColor(clear, alpha);
      renderer.autoClear = auto;
      renderer.shadowMap.autoUpdate = shadows;
      atmo.uCityRect.value.set(at.value.x, at.value.y, SPAN, glass ? 2 : 1);
    },
    dispose() {
      target.dispose();
      blockMat.dispose();
      solidMat.dispose();
      atmo.uCityRect.value.w = 0;
    },
  };
}
