// The outer crescent of Palm Jumeirah where it runs past the edge of the map
// data: without it, Atlantis The Palm stands on open water. The arc enters
// the map's west edge where the crescent's two arms leave the data, and
// passes through Atlantis at its far end.
import * as THREE from "three";
import { withAtmosphere, type Atmosphere } from "./look";

/** A ribbon of sand with soft shallows on both sides, outside the map's west edge. */
export function buildDubaiCrescent(half: [number, number], atmo: Atmosphere, groundDay: number) {
  const edge = -half[0];
  // Circle through the two arms at the map edge and Atlantis (-8959, 619).
  const cx = -7263;
  const cz = 1750;
  const r = 2040;
  const a0 = Math.atan2(-200 - cz, edge - cx); // north arm at the edge
  const a1 = Math.atan2(3700 - cz, edge - cx); // south arm at the edge
  // Go round the west side, from the north arm to the south arm.
  const start = a0 < 0 ? a0 + Math.PI * 2 : a0;
  const end = a1;
  const span = start - end;
  const steps = 96;
  // Across the ribbon: shallows, beach, sand, beach, shallows (metres from the centre line).
  const across = [-190, -120, -95, 95, 120, 190];
  const alpha = [0, 1, 1, 1, 1, 0];
  const sand = new THREE.Color(groundDay);
  const beach = new THREE.Color(0xe9dcbc);
  const shallow = new THREE.Color(0x46b8b2);
  const tone = [shallow, beach, sand, sand, beach, shallow];

  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const n = across.length;
  for (let i = 0; i <= steps; i++) {
    const a = start - (span * i) / steps;
    const ox = Math.cos(a);
    const oz = Math.sin(a);
    // Taper the last stretch at each end so it meets the map's own arm cleanly.
    const t = i / steps;
    const ends = Math.min(1, Math.min(t, 1 - t) * 30 + 0.55);
    for (let k = 0; k < n; k++) {
      const rr = r + across[k] * ends;
      // Keep every point outside the map, so it never doubles the data's arm.
      const x = Math.min(edge - 1, cx + ox * rr);
      pos.push(x, 0.4, cz + oz * rr);
      col.push(tone[k].r, tone[k].g, tone[k].b, alpha[k]);
    }
    if (i < steps) {
      for (let k = 0; k < n - 1; k++) {
        const p = i * n + k;
        index.push(p, p + n, p + 1, p + 1, p + n, p + n + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 4));
  // Wind every triangle to face up (counter-clockwise seen from above).
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i] * 3, index[i + 1] * 3, index[i + 2] * 3];
    const cross = (pos[b] - pos[a]) * (pos[c + 2] - pos[a + 2]) - (pos[b + 2] - pos[a + 2]) * (pos[c] - pos[a]);
    if (cross > 0) [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
  }
  geo.setIndex(index);
  const up: number[] = [];
  for (let i = 0; i < pos.length / 3; i++) up.push(0, 1, 0);
  geo.setAttribute("normal", new THREE.Float32BufferAttribute(up, 3));

  const mat = withAtmosphere(
    new THREE.MeshLambertMaterial({
      vertexColors: true,
      // Same layered blending as the map's ground: colour only, in the opaque pass.
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
    }),
    atmo,
    "palm-crescent",
  );
  const mesh = new THREE.Mesh(geo, mat);
  mesh.renderOrder = -1;
  mesh.receiveShadow = true;
  mesh.name = "palm-crescent";
  // Night: dimmed like the map's ground tiles.
  const nightTint = new THREE.Color(0x22252f);
  const dayTint = new THREE.Color(0xffffff);

  return {
    mesh,
    setNight(isNight: boolean) {
      mat.color.copy(isNight ? nightTint : dayTint);
    },
    dispose() {
      geo.dispose();
      mat.dispose();
    },
  };
}
