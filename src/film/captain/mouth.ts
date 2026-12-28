// What shows when he laughs: teeth, gum, tongue and the dark behind them, built by
// scripts/blender/pilot/captain/mouth.py where his smile will be. They stay still in
// the head and are drawn only while his lips are parted.
import * as THREE from "three";
import { LIGHT_GLSL } from "../deck-light";
import { CAPTAIN_GLSL, type CaptainLight } from "./light";
import type { Pack } from "./pack";

export function buildMouth(pack: Pack, light: CaptainLight, bone: THREE.Object3D): { mesh: THREE.Mesh; open(amount: number): void } {
  const g = new THREE.BufferGeometry(), kind = pack.whole("teethKind"), ao = pack.whole("teethAo"), what = new Float32Array(kind.length * 2);
  for (let i = 0; i < kind.length; i++) { what[i * 2] = kind[i]; what[i * 2 + 1] = ao[i] / 255; }
  const by = pack.real("lipMove"), move = new Float32Array(kind.length * 3); move.set(by, move.length - by.length); // the inside of his lips goes with them
  g.setAttribute("move", new THREE.BufferAttribute(move, 3));
  g.setAttribute("position", new THREE.BufferAttribute(pack.real("teethPos"), 3)); g.setAttribute("normal", new THREE.BufferAttribute(pack.real("teethNor"), 3)); g.setAttribute("what", new THREE.BufferAttribute(what, 2)); g.setIndex(new THREE.BufferAttribute(pack.whole("teethTri"), 1));
  const parted = { value: 0 };
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { ...light.uniforms, uParted: parted }, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform mat4 uToRoom; uniform float uParted; attribute vec2 what; attribute vec3 move; varying vec3 vRoom, vN, vP; varying vec2 vWhat;
      void main(){ vec4 w = modelMatrix * vec4(position + move * uParted, 1.); vRoom = (uToRoom * w).xyz; vN = mat3(uToRoom) * mat3(modelMatrix) * normal; vP = position * 1000.; vWhat = what; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <packing>
      ${LIGHT_GLSL}
      ${CAPTAIN_GLSL}
      uniform float uParted; varying vec3 vN, vP; varying vec2 vWhat;
      void main(){
        vec3 v = normalize(uEye - vRoom), n = normalize(vN); if (!gl_FrontFacing) n = -n; float kind = floor(vWhat.x + .5);
        // teeth: warm ivory, a little clearer at the biting edge; gum; tongue; the dark
        vec3 c = kind < .5 ? vec3(.41, .345, .245) : kind < 1.5 ? vec3(.30, .105, .090) : kind < 2.5 ? vec3(.030, .010, .008) : kind < 3.5 ? vec3(.20, .070, .062) : vec3(.33, .125, .105);
        vec3 l = LAMP_AT - vRoom; float far = length(l); l /= far; vec3 lamp = uLampC * (2.2 / (far * far));
        float soft = clamp((dot(n, l) + .4) / 1.4, 0., 1.), shut = mix(.25, 1., uParted) * vWhat.y;
        vec3 col = c * (roomLight(normalize(n + .4 * v)) * .92 + lamp * soft * .95) * .31831 * shut;
        if (kind < 1.5 || kind > 2.5) col += (roomLight(reflect(-v, n)) * .5 * schlick(.045, max(dot(n, v), 0.)) + lamp * glint(n, v, l, .10) * schlick(.045, max(dot(normalize(l + v), v), 0.)) * .32) * shut * (kind > .5 ? .22 : 1.);
        if (kind > 1.5 && kind < 2.5) col = mix(col, vec3(.34, .17, .09), smoothstep(-8., 2., vP.y)); // above his mouth the dark sits behind his cheeks: skin-coloured, so a hairline gap between two faces is no black dot
        gl_FragColor = vec4(col + cabinAir(), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  }));
  mesh.name = "teeth"; mesh.frustumCulled = false; mesh.visible = false; bone.add(mesh);
  return { mesh, open(amount) { mesh.visible = amount > 0.03; parted.value = amount; } };
}
