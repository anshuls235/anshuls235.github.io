// The land under each city: a coarse height grid (metres above the city's base)
// baked from the Copernicus GLO-30 elevation model by scripts/build-ground.py.
// Everything that stands on the ground (tile maps, buildings, trees, water,
// landmarks) is lifted by groundAt(), and the game measures crashes against it.

export interface GroundGrid {
  cell: number;
  cols: number;
  rows: number;
  /** World x and z of sample (0, 0); rows run south. */
  x0: number;
  z0: number;
  h: Float32Array;
}

/** Bilinear height at a world point; flat 0 with no grid, clamped at its edges. */
export function groundAt(g: GroundGrid | null | undefined, x: number, z: number): number {
  if (!g) return 0;
  const fx = Math.min(g.cols - 1.001, Math.max(0, (x - g.x0) / g.cell));
  const fz = Math.min(g.rows - 1.001, Math.max(0, (z - g.z0) / g.cell));
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const tx = fx - c;
  const tz = fz - r;
  const i = r * g.cols + c;
  const h = g.h;
  return (h[i] * (1 - tx) + h[i + 1] * tx) * (1 - tz) + (h[i + g.cols] * (1 - tx) + h[i + g.cols + 1] * tx) * tz;
}

/** Where a footprint stands: the lowest ground under its corners, so no wall floats. */
export function groundUnder(g: GroundGrid | null | undefined, ring: ArrayLike<number>): number {
  if (!g) return 0;
  let low = Infinity;
  for (let i = 0; i + 1 < ring.length; i += 2) low = Math.min(low, groundAt(g, ring[i], ring[i + 1]));
  return Number.isFinite(low) ? low : 0;
}

/** The part of the grid that covers one square (plus a cell of margin), for a tile worker. */
export function groundPatch(g: GroundGrid | null | undefined, x0: number, z0: number, size: number): GroundGrid | null {
  if (!g) return null;
  const c0 = Math.max(0, Math.floor((x0 - g.x0) / g.cell) - 1);
  const r0 = Math.max(0, Math.floor((z0 - g.z0) / g.cell) - 1);
  const c1 = Math.min(g.cols - 1, Math.ceil((x0 + size - g.x0) / g.cell) + 1);
  const r1 = Math.min(g.rows - 1, Math.ceil((z0 + size - g.z0) / g.cell) + 1);
  const cols = c1 - c0 + 1;
  const rows = r1 - r0 + 1;
  if (cols < 2 || rows < 2) return null;
  const h = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) h.set(g.h.subarray((r0 + r) * g.cols + c0, (r0 + r) * g.cols + c0 + cols), r * cols);
  return { cell: g.cell, cols, rows, x0: g.x0 + c0 * g.cell, z0: g.z0 + r0 * g.cell, h };
}

export interface GroundMeta {
  cell: number;
  cols: number;
  rows: number;
  x0: number;
  z0: number;
}

/** Decodes ground.bin (heights in decimetres, rows running south) with its ground.json. */
export function groundFrom(meta: GroundMeta, bin: ArrayBuffer): GroundGrid | null {
  if (bin.byteLength !== meta.cols * meta.rows * 2) return null;
  const dm = new Int16Array(bin);
  const h = new Float32Array(dm.length);
  for (let i = 0; i < dm.length; i++) h[i] = dm[i] / 10;
  return { cell: meta.cell, cols: meta.cols, rows: meta.rows, x0: meta.x0, z0: meta.z0, h };
}

/** Fetches a city's ground; a city without one (or a failed fetch) stays flat. */
export async function loadGround(base: string, id: string): Promise<GroundGrid | null> {
  try {
    const [meta, bin] = await Promise.all([
      fetch(`${base}assets/sky/${id}/ground.json`).then((r) => (r.ok ? (r.json() as Promise<GroundMeta>) : null)),
      fetch(`${base}assets/sky/${id}/ground.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)),
    ]);
    return meta && bin ? groundFrom(meta, bin) : null;
  } catch {
    return null;
  }
}
