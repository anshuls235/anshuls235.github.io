// Textures the game paints itself, so it ships no generated imagery:
// a 2×2 atlas of cumulus (alpha is the cloud, red is how lit it is) and the
// boarding-pass print folded into the paper plane.
import * as THREE from "three";

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Smooth value noise on a small lattice, for the cloud's ragged edges. */
function valueNoise(rand: () => number, size = 32) {
  const grid = Array.from({ length: size * size }, rand);
  const at = (x: number, y: number) => grid[((y % size) + size) % size * size + (((x % size) + size) % size)];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
}

export function cloudAtlasTexture() {
  const S = 256;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = S * 2;
  const ctx = canvas.getContext("2d")!;
  const img = ctx.createImageData(S * 2, S * 2);
  for (let q = 0; q < 4; q++) {
    const rand = seeded(97 + q * 131);
    const noise = valueNoise(rand);
    // A flat-bottomed heap of puffs, taller in the middle.
    const puffs: [number, number, number][] = [];
    const n = 11 + q * 2;
    for (let i = 0; i < n; i++) {
      const x = 0.18 + 0.64 * rand();
      const hump = 1 - Math.abs(x - 0.5) * 1.6;
      const r = 0.08 + 0.12 * rand() * (0.6 + hump);
      const y = 0.66 - r * 0.5 - rand() * 0.28 * hump;
      puffs.push([x, y, r]);
    }
    const density = (u: number, v: number) => {
      let d = 0;
      for (const [x, y, r] of puffs) {
        const dx = (u - x) / r;
        const dy = (v - y) / r;
        d += Math.exp(-(dx * dx + dy * dy) * 1.6);
      }
      // Flatten the base like real cumulus.
      return d * (1 - smooth(0.66, 0.76, v));
    };
    const ox = (q % 2) * S;
    const oy = Math.floor(q / 2) * S;
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        const ragged = noise(u * 14, v * 14) * 0.5 + noise(u * 31, v * 31) * 0.25;
        const d = density(u, v) + (ragged - 0.38) * 0.55;
        const edge = Math.min(1, u, v, 1 - u, 1 - v) * 12;
        const alpha = smooth(0.32, 0.95, d) * Math.min(1, edge);
        // Lit from above: brighter where density falls away upwards.
        const above = density(u, v - 0.035);
        const light = Math.max(0, Math.min(1, 0.35 + (d - above) * 1.6 + (0.7 - v) * 0.9 + ragged * 0.2));
        const i = ((oy + y) * S * 2 + ox + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(light * 255);
        img.data[i + 3] = Math.round(alpha * 255);
      }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  return tex;
}

/**
 * The day's clouds, in the same 2 x 2 layout: heaps of round billows, each lit
 * as a ball (big ones first, smaller ones budding off their tops), standing on a
 * flat base. Red is the light on them, alpha the cloud.
 */
export function dayCloudAtlasTexture() {
  const S = 256;
  const data = new Uint8Array(S * 2 * S * 2 * 4);
  for (let q = 0; q < 4; q++) {
    const rand = seeded(311 + q * 173);
    const balls: [number, number, number][] = [];
    const base = 0.7;
    const wide = 3 + (q % 3);
    for (let i = 0; i < wide; i++) {
      const u = wide === 1 ? 0.5 : i / (wide - 1);
      const hump = 1 - Math.abs(u - 0.42 - 0.16 * (q % 2)) * 1.3;
      const r = 0.085 + 0.1 * Math.max(0, hump) + 0.02 * rand();
      balls.push([0.24 + 0.52 * u, base - r * (0.62 + 0.5 * Math.max(0, hump)), r]);
    }
    for (let round = 0; round < 2; round++) {
      const from = balls.length;
      for (let i = 0; i < from; i++) {
        const [x, y, r] = balls[i];
        for (let k = 0; k < (round ? 3 : 8); k++) {
          const a = -Math.PI * (0.02 + 0.96 * rand());
          const rr = r * (0.3 + 0.24 * rand());
          balls.push([x + Math.cos(a) * r * 0.86, y + Math.sin(a) * r * 0.86, rr]);
        }
      }
    }
    const ox = (q % 2) * S;
    const oy = Math.floor(q / 2) * S;
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const u = x / S;
        const v = y / S;
        let top = -1;
        let light = 0;
        let edge = -1;
        for (const [bx, by, r] of balls) {
          const dx = u - bx;
          const dy = v - by;
          const d2 = dx * dx + dy * dy;
          const inside = (r - Math.sqrt(d2)) * S;
          if (inside > edge) edge = inside;
          if (d2 >= r * r) continue;
          const z = Math.sqrt(r * r - d2);
          if (z + r * 0.4 <= top) continue;
          top = z + r * 0.4;
          // A ball lit from above and a little to one side.
          light = Math.max(0, (-dy * 0.8 - dx * 0.2 + z * 0.55) / r) * 0.6 + 0.5 * smooth(base, base - 0.36, v);
        }
        const foot = smooth(base + 0.012, base - 0.02, v);
        const alpha = smooth(-0.5, 2.5, edge) * foot;
        // The underside sinks into its own shade.
        const under = smooth(base + 0.02, base - 0.26, v);
        const i = ((oy + y) * S * 2 + ox + x) * 4;
        data[i] = Math.round(255 * Math.min(1, (0.18 + 0.82 * light) * (0.42 + 0.58 * under)));
        data[i + 1] = data[i + 2] = data[i];
        data[i + 3] = Math.round(alpha * 255);
      }
    }
  }
  // Rows run top down, like a canvas; flipped so v goes up as in the other atlas.
  const tex = new THREE.DataTexture(data, S * 2, S * 2);
  tex.flipY = true;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function smooth(a: number, b: number, x: number) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The sheet the plane was folded from: a boarding pass for the whole route. */
export function boardingPassTexture() {
  const W = 1024;
  const H = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  // Paper with a faint fibre.
  c.fillStyle = "#fbf6ec";
  c.fillRect(0, 0, W, H);
  const rand = seeded(7);
  c.globalAlpha = 0.06;
  for (let i = 0; i < 900; i++) {
    c.fillStyle = rand() > 0.5 ? "#c9b89a" : "#ffffff";
    c.fillRect(rand() * W, rand() * H, 1 + rand() * 3, 1);
  }
  c.globalAlpha = 1;
  // The sheet runs nose (top) to tail (bottom); wings span left to right.
  c.fillStyle = "#e8742a";
  c.fillRect(0, H * 0.86, W, H * 0.05);
  c.fillStyle = "#f2b45a";
  c.fillRect(0, H * 0.91, W, H * 0.012);
  c.fillStyle = "#1d1a17";
  c.textAlign = "center";
  c.font = "600 34px system-ui, sans-serif";
  c.fillText("BOARDING PASS", W / 2, H * 0.36);
  c.font = "700 92px Georgia, serif";
  c.fillText("BLR · DEL · DXB", W / 2, H * 0.48);
  c.font = "500 28px ui-monospace, monospace";
  c.fillStyle = "#6b6158";
  c.fillText("PASSENGER  A. SHARMA     SEAT  1A     GATE  ∞", W / 2, H * 0.56);
  // Barcode along the trailing edge.
  let x = W * 0.22;
  while (x < W * 0.78) {
    const w = 2 + Math.floor(rand() * 6);
    c.fillStyle = "#1d1a17";
    c.fillRect(x, H * 0.64, w, H * 0.1);
    x += w + 2 + Math.floor(rand() * 5);
  }
  // Fold creases.
  c.strokeStyle = "rgba(120, 100, 80, 0.25)";
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(W / 2, 0);
  c.lineTo(W / 2, H);
  c.moveTo(W * 0.32, 0);
  c.lineTo(W * 0.32, H);
  c.moveTo(W * 0.68, 0);
  c.lineTo(W * 0.68, H);
  c.stroke();
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
