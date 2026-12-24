// Paints the facade texture array: one 512² layer per building style, packing
// glass (R), detail shading (G) and two night lighting patterns (B, A). No
// three.js here, so the tile worker can paint it off the main thread.
/** Bay width and floor height (metres) per facade style. */
export const BAYS: [number, number][] = [
  [1.6, 3.9], // glass curtain wall
  [3.4, 3.1], // residential tower
  [2.6, 3.8], // office ribbon windows
  [3.0, 3.3], // mid-rise
];
/** Window rectangle within a bay per style: x0, x1, y0, y1 (fractions; y from the floor up). */
export const WINDOWS: [number, number, number, number][] = [
  [0.05, 0.95, 0.16, 0.98],
  [0.17, 0.83, 0.3, 0.86],
  [0.02, 0.98, 0.36, 0.94],
  [0.27, 0.73, 0.3, 0.8],
];
export const CELLS = 8; // each texture layer holds 8 bays × 8 floors
export const TEX = 512;

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;

export function paintFacades(): Uint8Array<ArrayBuffer> {
  let g: Ctx;
  if (typeof OffscreenCanvas !== "undefined") g = new OffscreenCanvas(TEX, TEX).getContext("2d", { willReadFrequently: true })!;
  else {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = TEX;
    g = canvas.getContext("2d", { willReadFrequently: true })!;
  }
  const layers = BAYS.length;
  const data = new Uint8Array(TEX * TEX * 4 * layers);
  let s = 11;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const cell = TEX / CELLS;
  for (let layer = 0; layer < layers; layer++) {
    // Paint each channel as greyscale in turn, then pack.
    const paint = (draw: () => void) => {
      g.fillStyle = "#000";
      g.fillRect(0, 0, TEX, TEX);
      g.fillStyle = "#fff";
      draw();
      return g.getImageData(0, 0, TEX, TEX).data;
    };
    // Window rectangle within a cell: x0, x1, y0, y1 (fractions; y from the floor up).
    const win = WINDOWS[layer];
    // Canvas rows become texture rows bottom-up (no flip), so y here runs up a floor.
    const rectOf = (cx: number, cy: number): [number, number, number, number] => [
      cx * cell + win[0] * cell,
      cy * cell + win[2] * cell,
      (win[1] - win[0]) * cell,
      (win[3] - win[2]) * cell,
    ];
    const glass = paint(() => {
      for (let cy = 0; cy < CELLS; cy++) for (let cx = 0; cx < CELLS; cx++) g.fillRect(...rectOf(cx, cy));
    });
    const detail = paint(() => {
      g.fillStyle = "#d8d8d8";
      g.fillRect(0, 0, TEX, TEX);
      for (let cy = 0; cy < CELLS; cy++) {
        // A floor slab line at the bottom of every floor.
        g.fillStyle = "#8a8a8a";
        g.fillRect(0, cy * cell, TEX, 3);
        for (let cx = 0; cx < CELLS; cx++) {
          const v = 150 + Math.floor(rand() * 90);
          g.fillStyle = `rgb(${v},${v},${v})`;
          const [x, y, w, h] = rectOf(cx, cy);
          g.fillRect(x, y, w, h);
          if (layer === 0 || layer === 2) {
            // Mullions inside the glass.
            g.fillStyle = "#6a6a6a";
            for (const f of layer === 2 ? [0.33, 0.66] : [0.5]) g.fillRect(x + w * f - 1, y, 2, h);
          }
          if (layer === 1 && cx % 2 === 0) {
            // Balcony fronts on alternate bays.
            g.fillStyle = "#f2f2f2";
            g.fillRect(cx * cell + cell * 0.1, cy * cell + cell * 0.26, cell * 0.8, cell * 0.06);
          }
        }
      }
    });
    const lit = (busy: boolean) =>
      paint(() => {
        let run: [number, number] | null = null;
        for (let cy = 0; cy < CELLS; cy++) {
          if (layer === 0 || layer === 2) {
            // Offices: one tenant's run of rooms lit here, another there, and the odd
            // run carried up to the next floor, never a whole floor at once (that
            // reads as a stripe right round the tower).
            if (rand() > (busy ? 0.62 : 0.42)) {
              run = null;
              continue;
            }
            const runs = rand() < (busy ? 0.5 : 0.25) ? 2 : 1;
            for (let r = 0; r < runs; r++) {
              if (!(r === 0 && run && rand() < 0.4)) run = [Math.floor(rand() * CELLS), 2 + Math.floor(rand() * (busy ? 4 : 3))];
              for (let k = 0; k < run[1]; k++) if (rand() > 0.15) g.fillRect(...rectOf((run[0] + k) % CELLS, cy));
            }
          } else {
            // Homes: a window here, a pair there.
            for (let cx = 0; cx < CELLS; cx++) {
              if (rand() > (busy ? 0.32 : 0.16)) continue;
              const v = 150 + Math.floor(rand() * 105);
              g.fillStyle = `rgb(${v},${v},${v})`;
              g.fillRect(...rectOf(cx, cy));
              if (rand() < 0.4 && cx < CELLS - 1) g.fillRect(...rectOf(++cx, cy));
            }
            g.fillStyle = "#fff";
          }
        }
      });
    const sparse = lit(false);
    const busy = lit(true);
    const base = layer * TEX * TEX * 4;
    for (let i = 0; i < TEX * TEX; i++) {
      data[base + i * 4] = glass[i * 4];
      data[base + i * 4 + 1] = detail[i * 4];
      data[base + i * 4 + 2] = sparse[i * 4];
      data[base + i * 4 + 3] = busy[i * 4];
    }
  }
  return data;
}

export const ROOMS = 256;
/**
 * Who is in after dark: one texel per window, 256 bays by 256 floors, so the
 * pattern never repeats on a tower. R: office light, G: light in homes, B: how
 * warm or cool that room's lamp is, A: how far its blind or curtain is drawn.
 * Offices light up by tenant (a run of rooms, now and then the same run on the
 * floor above, many dark, never a whole floor at once: that reads as a stripe); homes by flat, with a stairwell
 * lit all the way up here and there. As a mipmapped texture it settles into the
 * right average with distance instead of sparkling.
 */
export function paintRooms(): Uint8Array<ArrayBuffer> {
  const n = ROOMS;
  const data = new Uint8Array(n * n * 4);
  let s = 4711;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const row = { lit: new Float32Array(n), tone: new Float32Array(n), blind: new Float32Array(n) };
  for (let y = 0; y < n; y++) {
    if (y === 0 || rand() > 0.16) {
      row.lit.fill(0);
      const busy = rand() < 0.5 ? 0.1 : 0.34;
      for (let x = 0; x < n; ) {
        const len = 2 + Math.floor(rand() * rand() * 14);
        const on = rand() < busy;
        const k = 0.25 + rand() * 0.75;
        const tone = rand();
        const blind = rand() * 0.7;
        for (let i = 0; i < len && x < n; i++, x++) {
          row.lit[x] = on && rand() > 0.07 ? k * (0.75 + rand() * 0.25) : 0;
          row.tone[x] = tone;
          row.blind[x] = Math.max(0, blind + (rand() - 0.5) * 0.4);
        }
      }
    }
    for (let x = 0; x < n; x++) {
      const o = (y * n + x) * 4;
      data[o] = Math.round(255 * row.lit[x]);
      data[o + 2] = Math.round(255 * row.tone[x]);
      data[o + 3] = Math.round(255 * Math.min(1, row.blind[x]));
    }
  }
  // Homes: flats two or three windows wide stand above one another in stacks.
  for (let block = 0; block < n; block += 32) {
    for (let x = 0; x < n; ) {
      const wide = Math.min(n - x, rand() < 0.12 ? 1 : 2 + Math.floor(rand() * 2));
      const stairs = wide === 1;
      for (let y = block; y < block + 32; y++) {
        const on = stairs ? rand() < 0.9 : rand() < 0.48;
        const k = stairs ? 0.42 : 0.4 + rand() * 0.6;
        for (let i = 0; i < wide; i++) {
          // Not every room of a flat has its lamp on.
          data[(y * n + x + i) * 4 + 1] = on && (stairs || rand() < 0.78) ? Math.round(255 * k * (0.85 + rand() * 0.15)) : 0;
        }
      }
      x += wide;
    }
  }
  return data;
}

export const RIPPLE = 256;
/** A tileable ripple normal map: a few octaves of waves, as RGBA bytes. */
export function paintRipples(): Uint8Array<ArrayBuffer> {
  const n = RIPPLE;
  const h = new Float32Array(n * n);
  let s = 7;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let o = 0; o < 5; o++) {
    const f = 2 ** (o + 1);
    const waves = Array.from({ length: 6 }, () => [rand() * 6.283, Math.round(1 + rand() * 3), Math.round(rand() * 4) - 2]);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        for (const [p, kx, ky] of waves) h[y * n + x] += Math.sin(((x * kx + y * ky) * f * 6.283) / n + p) / f ** 1.2;
      }
    }
  }
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dx = h[y * n + ((x + 1) % n)] - h[y * n + ((x + n - 1) % n)];
      const dy = h[((y + 1) % n) * n + x] - h[((y + n - 1) % n) * n + x];
      const i = (y * n + x) * 4;
      data[i] = Math.max(0, Math.min(255, 128 + dx * 40));
      data[i + 1] = Math.max(0, Math.min(255, 128 + dy * 40));
      data[i + 2] = 255;
      data[i + 3] = 255;
    }
  }
  return data;
}
