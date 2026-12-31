// Trees with leaves on them. A crown is a few overlapping lumps wrapped in one
// small painted sheet of leaves: the sheet's gaps are cut away, so edges are
// ragged and light shows through, and its slopes catch the sun leaf by leaf.
// Flowering trees keep green leaves among the blossom. Palms get real fronds,
// each a drooping spine with leaflets. All of it stays two draw calls a tile.
import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { withAtmosphere, type Atmosphere } from "./look";
import type { CityId } from "./tileformat";

/** Seeded random numbers, 0 to 1. */
const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;

const LEAF = 256;
/**
 * A tile of leaves laid over each other: r, g the way each one leans, b how
 * light it is, alpha where there are leaves at all.
 */
export function paintLeaves(size = LEAF) {
  const rand = seeded(77);
  const px = new Uint8Array(size * size * 4);
  for (let i = 0; i < px.length; i += 4) px.set([128, 128, 40, 0], i);
  const leaves = 950;
  for (let n = 0; n < leaves; n++) {
    const depth = n / leaves; // later leaves lie on top, and are lighter
    const cx = rand() * size, cy = rand() * size;
    // Leaves grow in sprays, so neighbours point roughly the same way.
    const turn = Math.sin((cx / size) * Math.PI * 4) * 1.4 + Math.cos((cy / size) * Math.PI * 4) * 1.4 + (rand() - 0.5) * 1.8;
    const long = size * (0.026 + 0.02 * rand());
    const wide = long * (0.38 + 0.16 * rand());
    const c = Math.cos(turn), s = Math.sin(turn);
    const tiltX = (rand() - 0.5) * 1.3, tiltY = (rand() - 0.5) * 1.3;
    const tone = 70 + 120 * depth + 50 * rand();
    const r = Math.ceil(long);
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        const u = (dx * c + dy * s) / long;
        const v = (-dx * s + dy * c) / wide;
        // Pointed at both ends.
        if (Math.abs(v) > 1 - u * u) continue;
        const x = (((cx + dx) | 0) + size) % size;
        const y = (((cy + dy) | 0) + size) % size;
        const o = (y * size + x) * 4;
        // Each half of a leaf folds up from its rib.
        const fold = v > 0 ? 0.35 : -0.35;
        px[o] = 128 + 127 * Math.max(-1, Math.min(1, tiltX - s * fold));
        px[o + 1] = 128 + 127 * Math.max(-1, Math.min(1, tiltY + c * fold));
        px[o + 2] = Math.min(255, tone * (Math.abs(v) < 0.12 ? 1.12 : 1));
        px[o + 3] = 255;
      }
  }
  return px;
}

let leafTex: THREE.DataTexture | null = null;
function leafTexture() {
  if (leafTex) return leafTex;
  leafTex = new THREE.DataTexture(paintLeaves(), LEAF, LEAF);
  leafTex.wrapS = leafTex.wrapT = THREE.RepeatWrapping;
  leafTex.magFilter = THREE.LinearFilter;
  leafTex.minFilter = THREE.LinearMipmapLinearFilter;
  leafTex.generateMipmaps = true;
  leafTex.anisotropy = 2;
  leafTex.needsUpdate = true;
  return leafTex;
}

/** One lump of a crown: a ball pushed about, with its faces mapped flat onto the leaf sheet. */
function lump(r: number, detail: number, x: number, y: number, z: number, seed: number, mid: THREE.Vector3) {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const pos = g.getAttribute("position") as THREE.BufferAttribute;
  const nor = g.getAttribute("normal") as THREE.BufferAttribute;
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const v = new THREE.Vector3(), n = new THREE.Vector3(), f = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    if (i % 3 === 0) {
      f.set(0, 0, 0);
      for (let k = 0; k < 3; k++) f.add(v.fromBufferAttribute(pos, i + k));
    }
    v.fromBufferAttribute(pos, i);
    const bump = 1 + 0.16 * Math.sin(v.x * 3.1 + seed) * Math.sin(v.y * 2.7 + seed * 1.7) + 0.12 * Math.sin(v.z * 4.3 + seed * 2.3);
    v.multiplyScalar(r * bump);
    v.y *= 0.86;
    v.add(n.set(x, y, z));
    pos.setXYZ(i, v.x, v.y, v.z);
    // Light falls on the crown as a whole as well as on the lump.
    n.copy(v).sub(mid).normalize().multiplyScalar(0.55).add(f.clone().normalize().multiplyScalar(0.25)).add(new THREE.Vector3(v.x - x, v.y - y, v.z - z).normalize().multiplyScalar(0.6)).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
    const ax = Math.abs(f.x), ay = Math.abs(f.y), az = Math.abs(f.z);
    const k = 1 / 4.2; // metres of crown to one sheet of leaves
    if (ay > ax && ay > az) uv.setXY(i, v.x * k, v.z * k);
    else if (ax > az) uv.setXY(i, v.z * k, v.y * k);
    else uv.setXY(i, v.x * k, v.y * k);
  }
  return g;
}

/** A palm frond: a spine that rises, bends over and hangs, with a blade either side. uv.x runs across, uv.y along. */
function frond(turn: number, lift: number, long: number, wide: number, parts: number, sides = [-1, 0, 1]) {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], index: number[] = [];
  let x = 0.15, y = 8.45, a = lift;
  const c = Math.cos(turn), s = Math.sin(turn);
  for (let i = 0; i <= parts; i++) {
    const t = i / parts;
    const w = wide * (0.35 + 0.65 * Math.sin(Math.min(1, t * 1.5 + 0.12) * Math.PI * 0.72));
    for (const side of sides) {
      const z = side * w;
      // The blades hang from the spine like a shallow roof.
      const yy = y - Math.abs(side) * w * 0.42;
      pos.push(x * c - z * s, yy, x * s + z * c);
      const nx = -Math.sin(a), ny = Math.cos(a), nz = side * 0.45;
      const l = Math.hypot(nx, ny, nz);
      nor.push((nx * c - nz * s) / l, ny / l, (nx * s + nz * c) / l);
      uv.push(side, t);
    }
    x += (Math.cos(a) * long) / parts;
    y += (Math.sin(a) * long) / parts;
    a -= (1.75 + 0.35 * lift) / parts;
  }
  for (let i = 0; i < parts; i++)
    for (let k = 0; k < sides.length - 1; k++) {
      const n = sides.length, o = i * n + k;
      index.push(o, o + n, o + 1, o + 1, o + n, o + n + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

const merge = (parts: THREE.BufferGeometry[]) => {
  const g = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return g;
};

/** Leaves by the sheet, blossom among them, and light coming through against the sun. */
const crownShader = (palm: boolean, far: boolean) => (shader: THREE.WebGLProgramParametersWithUniforms, atmo: Atmosphere) => {
  shader.uniforms.uLeaf = { value: palm ? null : leafTexture() };
  shader.uniforms.uNight = atmo.uNight;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying vec2 vLeafUv;\nvarying float vLeafY;\nvarying float vLeafSeed;\nvarying vec3 vLeafN;")
    .replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      vLeafUv = uv;
      vLeafY = position.y;
      #ifdef USE_INSTANCING
        vLeafSeed = fract(instanceMatrix[3].x * 0.137 + instanceMatrix[3].z * 0.071);
      #else
        vLeafSeed = 0.0;
      #endif
      ${palm ? "" : "vLeafUv += vec2(vLeafSeed, vLeafSeed * 7.0);"}
      vLeafN = objectNormal;`,
    );
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D uLeaf;\nuniform float uNight;\nvarying vec2 vLeafUv;\nvarying float vLeafY;\nvarying float vLeafSeed;\nvarying vec3 vLeafN;\nvec3 gLeafN = vec3(0.0);\nvec3 gThrough = vec3(0.0);")
    .replace(
      "#include <color_fragment>",
      palm
        ? `#include <color_fragment>
        {
          // Leaflets: thin blades slanting out from the spine, drawn as gaps between them up close.
          float along = vLeafUv.y * 26.0 - abs(vLeafUv.x) * 1.6;
          float px = ${far ? "1.0" : "fwidth(along)"};
          float gap = abs(fract(along) - 0.5) * 2.0;
          float close = 1.0 - smoothstep(0.25, 0.7, px);
          ${far ? "" : `if (close > 0.0 && abs(vLeafUv.x) > 0.07 && gap < 0.42 * close * smoothstep(0.0, 0.5, abs(vLeafUv.x) + 0.2)) discard;
          if (abs(vLeafUv.x) > 0.55 + 0.45 * gap + (1.0 - close)) discard;`}
          float spine = 1.0 - smoothstep(0.03, 0.09, abs(vLeafUv.x));
          // Old fronds hang low and dry out; the young ones in the middle are fresh.
          float dry = smoothstep(7.6, 6.2, vLeafY) * (0.35 + 0.5 * vLeafSeed);
          diffuseColor.rgb = mix(diffuseColor.rgb * (0.62 + 0.3 * gap * close + 0.2 * vLeafUv.y), vec3(0.32, 0.24, 0.11), dry * 0.7);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.42, 0.2), spine * 0.6);
          vec3 toE = normalize(cameraPosition - vAtmoPos);
          gThrough = diffuseColor.rgb * vec3(1.1, 1.0, 0.4) * pow(max(dot(-toE, uSunDir), 0.0), 3.0) * uSunGlow * 1.4 * (1.0 - uNight);
        }`
        : `#include <color_fragment>
        {
          vec4 leaf = texture2D(uLeaf, vLeafUv);
          float px = max(fwidth(vLeafUv.x), fwidth(vLeafUv.y)) * ${LEAF.toFixed(1)};
          float close = 1.0 - smoothstep(1.2, 5.0, px);
          vec3 toE = normalize(cameraPosition - vAtmoPos);
          // Gaps between the leaves: many toward the outline, few in the thick of it.
          float ndv = abs(dot(normalize(vLeafN), toE));
          ${far ? "" : "if (leaf.a < mix(0.0, mix(0.98, 0.3, smoothstep(0.05, 0.55, ndv)), close) * step(0.001, close)) discard;"}
          vec3 c = diffuseColor.rgb;
          // Gulmohar, jacaranda and laburnum: blossom over green leaves, thickest on top.
          float bloom = smoothstep(0.02, 0.1, max(c.r, c.b) - c.g);
          if (bloom > 0.0) {
            float big = texture2D(uLeaf, vLeafUv * 0.23 + 0.31).b;
            float open_ = ${far ? "0.72" : "0.9"} * smoothstep(0.34, 0.62, big * 0.55 + leaf.b * 0.35 + 0.05 * (vLeafY - 5.5));
            c = mix(vec3(dot(c, vec3(0.35, 0.45, 0.2))), c, ${far ? "0.5" : "0.68"}) * 0.8; // real petals, not paint
            c = mix(c, mix(vec3(0.055, 0.12, 0.03), c * mix(vec3(0.75), vec3(1.2), leaf.b), open_), bloom);
          }
          c = mix(c, vec3(dot(c, vec3(0.3, 0.55, 0.15))) * vec3(1.05, 1.08, 0.72), 0.3 * (1.0 - bloom)); // leaves are duller than paint
          // Each tree a little its own green, sunlit leaves yellower than the shaded ones.
          c *= mix(vec3(0.82, 0.9, 0.85), vec3(1.18, 1.08, 0.86), vLeafSeed);
          float deep = mix(0.62, leaf.b * 1.35, mix(0.35, 1.0, close));
          // The underside and the hollows between lumps are dark.
          float under = 0.42 + 0.58 * smoothstep(3.0, 7.6, vLeafY);
          diffuseColor.rgb = c * deep * under * 1.28;
          gLeafN = vec3(leaf.r - 0.5, 0.0, leaf.g - 0.5) * close * 1.1;
          gThrough = c * vec3(1.2, 1.05, 0.35) * pow(max(dot(-toE, uSunDir), 0.0), 3.0) * (1.0 - ndv * 0.7) * uSunGlow * 1.2 * (1.0 - uNight);
        }`,
    )
    .replace("#include <normal_fragment_maps>", palm ? "#include <normal_fragment_maps>" : "#include <normal_fragment_maps>\nnormal = normalize(normal + gLeafN);")
    .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += gThrough;");
};

/** Shared trees (`light` ones for phones have fewer sides): palms in Dubai, flowering gulmohar and jacaranda and rain trees in Bengaluru, lush avenues in Delhi. */
export function createTreePrototypes(cityId: CityId, atmo: Atmosphere, light = false) {
  const palm = cityId === "dubai";
  let crown: THREE.BufferGeometry;
  let midCrown: THREE.BufferGeometry;
  let trunk: THREE.BufferGeometry;
  if (palm) {
    trunk = new THREE.CylinderGeometry(0.2, 0.34, 8.6, 6, 1, true).translate(0, 4.3, 0);
    crown = merge([
      ...Array.from({ length: 6 }, (_, i) => frond((i / 6) * Math.PI * 2, 0.62 + 0.12 * (i % 3), 3.9, 0.66, light ? 3 : 4)),
      ...Array.from({ length: 6 }, (_, i) => frond(((i + 0.5) / 6) * Math.PI * 2, 0.05 - 0.1 * (i % 2), 3.6, 0.7, light ? 2 : 3)),
    ]);
    midCrown = merge(Array.from({ length: 6 }, (_, i) => frond((i / 6) * Math.PI * 2, 0.45 - 0.35 * (i % 2), 3.9, 0.95, 2, [-1, 1])));
  } else {
    trunk = new THREE.CylinderGeometry(0.22, 0.45, 4.4, 6, 1, true).translate(0, 2.2, 0);
    const mid = new THREE.Vector3(0, 4.9, 0);
    crown = merge([
      lump(light ? 3.15 : 2.9, light ? 0 : 1, 0, 6.5, 0, 1, mid),
      lump(2.65, 0, 1.9, 5.3, 1.0, 2.4, mid),
      lump(2.55, 0, -1.8, 5.5, 0.3, 4.1, mid),
    ]);
    midCrown = lump(4.25, 0, 0, 6, 0, 1.7, mid);
  }
  // From further off a trunk is a few pixels: three sides, no ends.
  const midTrunk = palm ? new THREE.CylinderGeometry(0.2, 0.34, 8.6, 3, 1, true).translate(0, 4.3, 0) : new THREE.CylinderGeometry(0.22, 0.45, 4.4, 3, 1, true).translate(0, 2.2, 0);
  // Cutting leaves out costs the graphics chip its shortcut for hidden pixels, so only
  // the trees beside the plane do it; the rest are solid, with the leaves painted on.
  const leaves = (far: boolean) =>
    withAtmosphere(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, side: palm ? THREE.DoubleSide : THREE.FrontSide }), atmo, `${palm ? "palm" : "tree"}-crown-${far ? "far" : "near"}`, (shader) => crownShader(palm, far)(shader, atmo));
  const crownMat = leaves(false);
  const midCrownMat = leaves(true);
  const trunkMat = withAtmosphere(new THREE.MeshStandardMaterial({ color: palm ? 0x8a6f4e : 0x5a4636, roughness: 1 }), atmo, "tree-trunk-v2", (shader) => {
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying float vBarkY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvBarkY = position.y;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vBarkY;")
      // Rings where old fronds came off, and shade under the crown.
      .replace("#include <color_fragment>", `#include <color_fragment>
      { float k = vBarkY * ${palm ? "3.2" : "1.1"}; float px = fwidth(k); diffuseColor.rgb *= 1.0 - ${palm ? "0.35" : "0.12"} * smoothstep(0.55, 0.95, fract(k)) * (1.0 - smoothstep(0.3, 0.8, px)); diffuseColor.rgb *= 1.0 - 0.5 * smoothstep(${palm ? "6.5, 8.6" : "1.8, 4.0"}, vBarkY); }`);
  });

  // Bengaluru features signature gulmohar (fiery orange-crimson) and jacaranda (violet) blossom.
  const palette = palm
    ? [0x587a36, 0x65883e, 0x4e6e2e, 0x60823a, 0x537331, 0x6a8d42, 0x587a36, 0x62853c]
    : cityId === "bengaluru"
      ? [0x2d6928, 0x3b7a31, 0x488435, 0x265c23, 0x558d3c, 0x34722c, 0xc4562f, 0x9a7cc9]
      : [0x356b2a, 0x447a32, 0x518236, 0x2d5c24, 0x5e8a3b, 0x3d722e, 0x4b7d34, 0xd49b28];

  return {
    crown,
    midCrown,
    trunk,
    midTrunk,
    crownMat,
    midCrownMat,
    trunkMat,
    palette,
    setNight(isNight: boolean) {
      crownMat.color.setHex(isNight ? 0xd8cdb4 : 0xffffff);
      midCrownMat.color.copy(crownMat.color);
      trunkMat.color.setHex(isNight ? 0x6a5a4c : palm ? 0x8a6f4e : 0x5a4636);
    },
    dispose() {
      midCrown.dispose();
      crown.dispose();
      trunk.dispose();
      midTrunk.dispose();
      crownMat.dispose();
      midCrownMat.dispose();
      trunkMat.dispose();
    },
  };
}
