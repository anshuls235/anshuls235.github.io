// The captain's head: skin, eyes, hair and what makes them live, put on the rig that
// carries his body. flightdeck.ts poses the bones; everything on the head is here.
import * as THREE from "three";
import { LIGHT_GLSL, type DeckLight } from "../deck-light";
import { buildEyes, KAPPA, type Eyes } from "./eyes";
import { buildHair } from "./hair";
import { CAPTAIN_GLSL, captainLight, type CaptainLight } from "./light";
import { buildMouth } from "./mouth";
import { Pack, unzipped } from "./pack";
import { buildSkin, type Skin } from "./skin";

export interface Captain {
  head: THREE.SkinnedMesh;
  light: CaptainLight;
  skin: Skin;
  eyes: Eyes;
  /** Set a face shape by name, 0 to 1. */
  shape(name: string, amount: number): void;
  /** Once every shape is set: carry them to the lids' shade. */
  settle(): void;
  parts: THREE.Object3D[];
}
export { KAPPA };

/** full: strands, big maps, light through the skin drawn for real. light: phones. */
export function tier(small: boolean): boolean {
  const ask = new URLSearchParams(location.search).get("captain");
  return ask === "full" ? true : ask === "light" ? false : !small && !matchMedia("(pointer: coarse)").matches;
}

export async function buildCaptain(base: string, small: boolean, air: DeckLight, probe: THREE.Vector3[], body: THREE.SkinnedMesh, bone: THREE.Bone, changed: () => void): Promise<Captain> {
  const full = tier(small), dir = `${base}assets/film/captain/`, loader = new THREE.TextureLoader();
  const pack = new Pack(await unzipped(`${dir}captain.bin`));
  const tex = (file: string) => { const t = loader.load(dir + file, changed); t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.anisotropy = full ? 8 : 4; t.wrapS = THREE.RepeatWrapping; return t; };
  /** The small picture first; the sharp one takes its place when it has come. */
  const growing = (name: string) => {
    const t = tex(`${name}-1024.webp`);
    if (full) loader.load(`${dir}${name}.webp`, (big) => { const put = () => { t.dispose(); t.image = big.image; t.needsUpdate = true; changed(); }; if (t.image) put(); else setTimeout(put, 400); });
    return t;
  };
  const light = captainLight(probe, air), toHead = new THREE.Matrix4().fromArray(pack.meta.toHead as number[]), fromHead = toHead.clone().invert();

  // —— skin: laid out round the head bone in metres, then turned into the body's own numbers so both share one skeleton
  const pos = pack.real("pos"), nor = pack.real("nor"), v = new THREE.Vector3(), n = pos.length / 3, turn = new THREE.Matrix3().setFromMatrix4(fromHead);
  const place = (a: Float32Array) => { for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix4(fromHead).toArray(a, i); return a; };
  const aim = (a: Float32Array) => { for (let i = 0; i < a.length; i += 3) v.fromArray(a, i).applyMatrix3(turn).normalize().toArray(a, i); return a; };
  const g = new THREE.BufferGeometry();
  const front = pos.slice(); place(pos); aim(nor);
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.BufferAttribute(nor, 3)); g.setAttribute("uv", new THREE.BufferAttribute(pack.real("uv"), 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(pack.whole("jnt"), 4)); g.setAttribute("skinWeight", new THREE.BufferAttribute(pack.whole("wgt"), 4, true)); const inner = mouthLast(pack.whole("tri") as Uint16Array, front); g.setIndex(new THREE.BufferAttribute(inner.tri, 1));
  const names = pack.meta.shapes as string[], tri = g.index!.array, flatN = faceNormals(pos, tri);
  g.morphTargetsRelative = true; g.morphAttributes.position = []; g.morphAttributes.normal = [];
  for (const name of names) {
    const at = pack.whole(`m_${name}_i`), by = pack.real(`m_${name}`), d = new Float32Array(n * 3), moved = pos.slice();
    for (let i = 0; i < at.length; i++) { v.fromArray(by, i * 3).applyMatrix3(turn); const p = at[i] * 3; d[p] = v.x; d[p + 1] = v.y; d[p + 2] = v.z; moved[p] += v.x; moved[p + 1] += v.y; moved[p + 2] += v.z; }
    // the surface turns as it moves, so folds catch the light
    const dn = faceNormals(moved, tri); for (let i = 0; i < dn.length; i++) dn[i] -= flatN[i];
    g.morphAttributes.position.push(new THREE.BufferAttribute(d, 3)); g.morphAttributes.normal.push(new THREE.BufferAttribute(dn, 3));
  }
  const maps = { tone: growing("tone"), flesh: growing("flesh"), relief: growing("relief"), depth: tex("depth.webp"), folds: tex("folds.webp") };
  const skin = buildSkin(maps, light, toHead, full), head = new THREE.SkinnedMesh(g, skin.material);
  head.name = "face"; head.frustumCulled = false; head.castShadow = true; head.receiveShadow = false; head.updateMorphTargets(); head.morphTargetInfluences = names.map(() => 0);
  head.position.copy(body.position); head.quaternion.copy(body.quaternion); head.scale.copy(body.scale); body.parent!.add(head); head.bind(body.skeleton, body.bindMatrix); skin.attach(head, bone);
  // the inside of his cheeks, for the sliver that shows past the corners of an open mouth: the same surface seen from behind, dark
  g.addGroup(inner.start, inner.tri.length - inner.start, 0);
  const cheeks = new THREE.SkinnedMesh(g, [new THREE.MeshBasicMaterial({ color: 0x32160f, side: THREE.BackSide, polygonOffset: true, polygonOffsetFactor: 3, polygonOffsetUnits: 24 })]); cheeks.name = "cheeks"; cheeks.frustumCulled = false; cheeks.visible = false; cheeks.morphTargetInfluences = head.morphTargetInfluences;
  cheeks.position.copy(head.position); cheeks.quaternion.copy(head.quaternion); cheeks.scale.copy(head.scale); body.parent!.add(cheeks); cheeks.bind(body.skeleton, body.bindMatrix);

  tuck(body, toHead);

  // —— his scalp: dark where hair stands on it, skin where the hairline thins
  const cap = new THREE.BufferGeometry(); cap.setAttribute("position", new THREE.BufferAttribute(pack.real("capPos"), 3)); cap.setAttribute("normal", new THREE.BufferAttribute(pack.real("capNor"), 3)); cap.setAttribute("over", new THREE.BufferAttribute(pack.whole("capOver"), 1)); cap.setIndex(new THREE.BufferAttribute(pack.whole("capTri"), 1));
  const under = new THREE.Mesh(cap, scalpMaterial(light)); under.name = "under"; under.castShadow = true; under.frustumCulled = false; bone.add(under);
  const hair = buildHair(pack, skin, light, bone, full);

  const weights: Record<string, number> = {};
  const eyes = buildEyes(pack.meta.eyes as number[][], pack.meta.iris as number, pack.real("lids"), pack.meta.lidShapes as string[], light, bone, full);
  const mouth = buildMouth(pack, light, bone), parts: THREE.Object3D[] = [head, cheeks, under, mouth.mesh, ...hair.parts];
  return { head, light, skin, eyes, parts, shape(name, amount) { const i = names.indexOf(name); weights[name] = amount; if (name === "smile") { mouth.open(amount); cheeks.visible = mouth.mesh.visible; } if (i >= 0) head.morphTargetInfluences![i] = amount; }, settle() { eyes.lids(weights); } };
}

/** The jacket's mesh carries a plain patch of neck: sink it, so the real skin runs down to his shirt; and tone his hands. */
function tuck(body: THREE.SkinnedMesh, toHead: THREE.Matrix4) {
  const g = body.geometry, p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, back = toHead.clone().invert(), v = new THREE.Vector3(), d = new THREE.Vector3(), turn = new THREE.Matrix3().setFromMatrix4(toHead);
  for (let i = 0; i < p.count; i++) {
    if (!(c.getX(i) > 0.12 && c.getX(i) > c.getY(i) * 1.6)) continue; // skin, not cloth or the zip
    c.setXYZ(i, c.getX(i) * 0.9, c.getY(i) * 1.1, c.getZ(i) * 1.04); // his hands, in the tone of his face
    v.fromBufferAttribute(p, i).applyMatrix4(toHead); if (Math.abs(v.x) > 0.11 || v.y > -0.05 || v.y < -0.24) continue;
    d.fromBufferAttribute(n, i).applyMatrix3(turn).normalize(); v.addScaledVector(d, -0.007).applyMatrix4(back); p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = c.needsUpdate = true;
}

function scalpMaterial(light: CaptainLight) {
  return new THREE.ShaderMaterial({ uniforms: light.uniforms, side: THREE.DoubleSide,
    vertexShader: `uniform mat4 uToRoom; attribute float over; varying vec3 vRoom, vN; varying float vOver; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vRoom = (uToRoom * w).xyz; vN = mat3(uToRoom) * mat3(modelMatrix) * normal; vOver = over * .1; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `#include <common>\n#include <packing>\n${LIGHT_GLSL}\n${CAPTAIN_GLSL}\n varying vec3 vN; varying float vOver;
      void main(){ vec3 n = normalize(vN); vec3 c = mix(vec3(.24, .135, .088), vec3(.020, .0135, .010), smoothstep(-6., 4., vOver)); if (vOver < -11.) c = vec3(.045, .018, .012); // the ear's own dark
        vec3 l = LAMP_AT - vRoom; float far = length(l); l /= far;
        c *= (roomLight(n) * mix(.8, .35, smoothstep(-6., 4., vOver)) + uLampC * (2.2 / (far * far)) * clamp((dot(n, l) + .2) / 1.2, 0., 1.) * .7) * .31831; gl_FragColor = vec4(c + cabinAir(), 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`, });
}

/** Faces round the mouth moved to the end of the list, so they can be drawn on their own; places in metres round the head bone. */
function mouthLast(tri: Uint16Array, at: Float32Array) {
  const near = (i: number) => Math.abs(at[i * 3]) < 0.062 && at[i * 3 + 1] > -0.062 && at[i * 3 + 1] < (Math.abs(at[i * 3]) > 0.025 ? 0.022 : -0.012) && at[i * 3 + 2] > 0.03, rest: number[] = [], mouth: number[] = [];
  for (let t = 0; t < tri.length; t += 3) (near(tri[t]) && near(tri[t + 1]) && near(tri[t + 2]) ? mouth : rest).push(tri[t], tri[t + 1], tri[t + 2]);
  return { tri: Uint16Array.from([...rest, ...mouth]), start: rest.length };
}

/** Smooth normals of a mesh, by area. */
function faceNormals(p: Float32Array, tri: ArrayLike<number>) {
  const o = new Float32Array(p.length);
  for (let t = 0; t < tri.length; t += 3) {
    const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3, ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], wx = p[c] - p[a], wy = p[c + 1] - p[a + 1], wz = p[c + 2] - p[a + 2];
    const x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    for (const i of [a, b, c]) { o[i] += x; o[i + 1] += y; o[i + 2] += z; }
  }
  for (let i = 0; i < o.length; i += 3) { const l = Math.hypot(o[i], o[i + 1], o[i + 2]) || 1; o[i] /= l; o[i + 1] /= l; o[i + 2] /= l; }
  return o;
}
