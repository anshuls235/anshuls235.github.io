// What makes a hand look like skin and a jacket look like cloth from a metre away:
// the wrinkles over each knuckle, the fold under it, blood nearer the surface at
// the joints and fingertips, faint veins, pores in the shine; and a fine twill in
// the fabric. All worked out from where the finger bones are, so there is no extra
// picture to load. His head has its own materials and is not touched by any of it.
import * as THREE from "three";

/**
 * Marks the hands on the body mesh, once, from its skeleton at rest.
 * aHand: distance from the nearest finger joint in finger widths (signed, along the
 * finger), how much the skin faces the back of the hand, and how near a fingertip.
 * aSkin: 1 on the hands, 0 on cloth.
 */
export function markHands(mesh: THREE.SkinnedMesh) {
  const g = mesh.geometry, pos = g.getAttribute("position"), nor = g.getAttribute("normal"), col = g.getAttribute("color");
  const si = g.getAttribute("skinIndex"), sw = g.getAttribute("skinWeight"), bones = mesh.skeleton.bones;
  const at = mesh.skeleton.boneInverses.map((m) => new THREE.Vector3().setFromMatrixPosition(m.clone().invert()).applyMatrix4(mesh.bindMatrixInverse));
  const find = (side: string, f: number, k: number) => bones.findIndex((b) => b.name.replace(/[^\w]/g, "") === `finger${f}${k}${side}`);
  const info = new Map<number, { joints: THREE.Vector3[]; dirs: THREE.Vector3[]; back: THREE.Vector3; tip: number }>();
  for (const side of ["L", "R"]) {
    const J = [1, 2, 3, 4, 5].map((f) => [1, 2, 3].map((k) => find(side, f, k)));
    if (J.flat().some((i) => i < 0)) continue;
    const p = (f: number, k: number) => at[J[f][k]];
    const along = p(2, 1).clone().sub(p(2, 0)).normalize(), across = p(4, 0).clone().sub(p(1, 0)).normalize();
    const back = along.clone().cross(across).normalize();
    // Fingers at rest curl toward the palm: the back is the other way.
    const curl = p(2, 2).clone().sub(p(2, 1)).normalize().sub(along);
    if (curl.dot(back) > 0) back.negate();
    J.forEach((ids) => {
      const joints = ids.map((i) => at[i]);
      const dirs = [joints[1].clone().sub(joints[0]).normalize(), joints[2].clone().sub(joints[1]).normalize(), joints[2].clone().sub(joints[1]).normalize()];
      ids.forEach((i) => info.set(i, { joints, dirs, back, tip: joints[2].distanceTo(joints[1]) }));
    });
    const wrist = bones.findIndex((b) => b.name.replace(/[^\w]/g, "") === `wrist${side}`);
    if (wrist >= 0) info.set(wrist, { joints: J.slice(1).map((ids) => at[ids[0]]), dirs: J.slice(1).map((ids) => at[ids[1]].clone().sub(at[ids[0]]).normalize()), back, tip: 0 });
  }
  const hand = new Float32Array(pos.count * 3), skin = new Float32Array(pos.count), v = new THREE.Vector3(), n = new THREE.Vector3(), d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    // Skin is the only warm colour on him below the collar; it is on the hands where a hand bone leads.
    let who = 0, most = 0;
    for (let k = 0; k < 4; k++) if (sw.getComponent(i, k) > most) { most = sw.getComponent(i, k); who = si.getComponent(i, k); }
    const f = info.get(who), warm = col.getX(i) > 0.2 && col.getX(i) > col.getZ(i) * 1.6;
    if (!f || !warm) continue;
    v.fromBufferAttribute(pos, i); n.fromBufferAttribute(nor, i).normalize(); skin[i] = 1;
    let best = 9, near = 9;
    f.joints.forEach((j, k) => {
      d.copy(v).sub(j);
      if (f.tip || k < 5) { const r = d.length(); if (r < near) { near = r; best = d.dot(f.dirs[k]) / 0.0095; } }
    });
    hand[i * 3] = best; hand[i * 3 + 1] = n.dot(f.back);
    hand[i * 3 + 2] = f.tip ? THREE.MathUtils.smoothstep(d.copy(v).sub(f.joints[2]).dot(f.dirs[2]), 0.008, 0.024) : 0;
  }
  g.setAttribute("aHand", new THREE.BufferAttribute(hand, 3));
  g.setAttribute("aSkin", new THREE.BufferAttribute(skin, 1));
}

const NOISE = /* glsl */ `
float n3h(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
float n3(vec3 p){ vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(n3h(i), n3h(i + vec3(1,0,0)), f.x), mix(n3h(i + vec3(0,1,0)), n3h(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(n3h(i + vec3(0,0,1)), n3h(i + vec3(1,0,1)), f.x), mix(n3h(i + vec3(0,1,1)), n3h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;

/** Adds skin and cloth to the body's material. Call from its onBeforeCompile, before other changes to the same chunks. */
export function skinAndCloth(s: THREE.WebGLProgramParametersWithUniforms) {
  s.vertexShader = s.vertexShader
    .replace("#include <common>", "#include <common>\nattribute vec3 aHand; attribute float aSkin; varying vec3 vHand; varying float vSkin; varying vec3 vRest;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\n vHand = aHand; vSkin = aSkin; vRest = position;");
  s.fragmentShader = s.fragmentShader
    .replace("#include <common>", `#include <common>\nvarying vec3 vHand; varying float vSkin; varying vec3 vRest; float bodyRelief = 0.; ${NOISE}
      // Height of the skin or the cloth here, in millimetres or so; its slope tilts the light.
      float relief(vec3 q, vec3 h, float skin, float px){
        float fine = 1. - smoothstep(.0012, .0035, px);
        if (skin < .5) {
          if (px > .003) return .6; // from here cloth is only its own folds
          // twill: slanted ribs, and thread a little thicker here than there
          float rib = sin((q.x + q.y * .92 + q.z * .7) * 1900.) * (1. - smoothstep(.0008, .0022, px));
          return .16 * rib + .5 * n3(q * 260.) * fine + .7 * n3(q * 70.);
        }
        if (px > .004) return .4;
        float wave = (n3(q * 240.) - .5) * .9, seen = 1. - smoothstep(.0007, .0017, px); // from further off a crease is finer than a pixel
        // back of the knuckle: a bundle of short wrinkles; front: one deep fold
        float knuckle = exp(-h.x * h.x * 3.2), back = smoothstep(.05, .5, h.y), front = smoothstep(.05, -.4, h.y);
        float wrinkles = -abs(sin(h.x * 7.5 + wave * 1.6)) * knuckle * back;
        float fold = -exp(-pow(h.x * 6. + wave, 2.)) * front - .5 * exp(-pow(h.x * 6. + 2.4 + wave, 2.)) * front;
        return (1.1 * wrinkles + 1.6 * fold) * seen + (.55 * n3(q * 420.) + .35 * n3(q * 900.)) * fine + .5 * n3(q * 150.) * (.3 + .7 * seen);
      }`)
    .replace("#include <color_fragment>", `#include <color_fragment>
      {
        float px = length(fwidth(vRest)); bodyRelief = relief(vRest, vHand, vSkin, px);
        if (vSkin > .5) {
          float knuckle = exp(-vHand.x * vHand.x * 1.8), back = smoothstep(.05, .5, vHand.y);
          float mottle = n3(vRest * 95.) * .6 + n3(vRest * 33.) * .4;
          vec3 c = diffuseColor.rgb;
          c *= mix(vec3(.86, .82, .80), vec3(1.12, 1.10, 1.08), mottle);
          // warmer over the joints, at the tips and in the palm; the back of the hand holds more sun
          c = mix(c, c * vec3(1.05, .93, .89), clamp(knuckle * .75 * back + vHand.z * .55 + (1. - back) * .25, 0., 1.));
          c *= mix(1., .92, back * (1. - knuckle));
          // veins on the back, only a change of tone
          vec3 q = vRest * vec3(60., 60., 34.); float ridge = abs(n3(q + n3(q * .6) * 1.4) - .5);
          c = mix(c, c * vec3(.84, .92, .97), (1. - smoothstep(.015, .07, ridge)) * back * (1. - knuckle) * (1. - vHand.z) * .55);
          float dent = bodyRelief;
          c *= 1. - .30 * smoothstep(-.15, -1.3, dent);
          diffuseColor.rgb = c * vec3(.98, 1.07, 1.14); // the tone of his face
        } else {
          diffuseColor.rgb *= 1. + (bodyRelief - .6) * .22;
        }
      }`)
    .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
      if (vSkin > .5) roughnessFactor = clamp(.46 + .20 * n3(vRest * 420.) - .06 * vHand.z, .3, .8);`)
    .replace("#include <lights_physical_fragment>", `{
        // tilt the surface by the slope of its relief, without a picture of it
        float h = bodyRelief * (vSkin > .5 ? .00042 : .00030);
        vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition); vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
        float det = dot(sx, r1); vec3 g = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
        // the scene is a tenth of life size
        normal = normalize(abs(det) * normal + clamp(g * .1, -abs(det) * .8, abs(det) * .8));
      }
      #include <lights_physical_fragment>`)
    .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
      // a little light passes through skin and comes out red
      if (vSkin > .5) totalEmissiveRadiance += diffuseColor.rgb * vec3(.035, .014, .010);`);
}
