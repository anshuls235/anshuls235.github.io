// The colour of skin from what is in it: melanin in the upper layer, blood in the
// lower one. A two-layer Kubelka-Munk model over 31 wavelengths, worked out once
// at the start into a small table the skin shader reads. scripts/blender/pilot/flesh.py
// holds the same model and splits the scan's colours with it.
//
// Absorption of blood: S. Prahl, OMLC, from data by W. B. Gratzer and N. Kollias; of
// melanin and bloodless skin, and the scattering: S. Jacques, OMLC. CIE 1931, D65.
import * as THREE from "three";

const HBO2 = [266232, 466840, 480360, 246072, 102580, 62816, 44480, 33209, 26629, 23684, 20933, 20035, 24202, 39957, 53236, 43016, 32613, 44496, 50104, 14401, 3200, 1506, 942, 610, 442, 368, 320, 294, 278, 276, 290];
const HB = [223296, 303956, 407560, 528600, 413280, 103292, 23389, 16156, 14550, 16684, 20862, 25774, 31590, 39036, 46592, 53412, 53788, 45072, 37020, 28324, 14677, 9444, 6510, 5149, 4345, 3750, 3227, 2795, 2408, 2052, 1794];
const CX = [0.01431, 0.04351, 0.13438, 0.2839, 0.34828, 0.3362, 0.2908, 0.19536, 0.09564, 0.03201, 0.0049, 0.0093, 0.06327, 0.1655, 0.2904, 0.43345, 0.5945, 0.7621, 0.9163, 1.0263, 1.0622, 1.0026, 0.85445, 0.6424, 0.4479, 0.2835, 0.1649, 0.0874, 0.04677, 0.0227, 0.01136];
const CY = [0.000396, 0.00121, 0.004, 0.0116, 0.023, 0.038, 0.06, 0.09098, 0.13902, 0.20802, 0.323, 0.503, 0.71, 0.862, 0.954, 0.99495, 0.995, 0.952, 0.87, 0.757, 0.631, 0.503, 0.381, 0.265, 0.175, 0.107, 0.061, 0.032, 0.017, 0.00821, 0.0041];
const CZ = [0.06785, 0.2074, 0.6456, 1.3856, 1.74706, 1.77211, 1.6692, 1.28764, 0.81295, 0.46518, 0.272, 0.1582, 0.07825, 0.04216, 0.0203, 0.00875, 0.0039, 0.0021, 0.00165, 0.0011, 0.0008, 0.00034, 0.00019, 0.00005, 0.00002, 0, 0, 0, 0, 0, 0];
const D65 = [82.75, 91.49, 93.43, 86.68, 104.87, 117.01, 117.81, 114.86, 115.92, 108.81, 109.35, 107.8, 104.79, 107.69, 104.41, 104.05, 100, 96.33, 95.79, 88.69, 90.01, 89.6, 87.7, 83.29, 83.7, 80.03, 80.21, 82.28, 78.28, 69.72, 71.61];
const TO_RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.969266, 1.8760108, 0.041556], [0.0556434, -0.2040259, 1.0572252]];
const WEIGHT = TO_RGB.map((r) => {
  const w = D65.map((d, i) => d * (r[0] * CX[i] + r[1] * CY[i] + r[2] * CZ[i])), all = w.reduce((a, b) => a + b);
  return w.map((x) => x / all);
});
/** The ends of the table, as shares of volume. In between it runs on a log scale. */
export const MELANIN = [0.006, 0.16] as const, BLOOD = [0.002, 0.16] as const;

/** Linear colour of evenly lit skin. */
export function fleshColour(melanin: number, blood: number, oxygen = 0.72): [number, number, number] {
  const out: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 31; i++) {
    const nm = 400 + 10 * i, base = 7.84e7 * nm ** -3.255, scatter = 2.3 * (nm / 500) ** -1.421;
    const upper = 1.6 * (melanin * 6.6e10 * nm ** -3.33 + (1 - melanin) * base), lower = 1.6 * (blood * 5.356e-4 * (oxygen * HBO2[i] + (1 - oxygen) * HB[i]) + (1 - blood) * base);
    const f = 1 + lower / scatter, deep = f - Math.sqrt(f * f - 1), a = 1 + upper / scatter, b = Math.sqrt(a * a - 1), x = b * scatter * 0.06;
    const p = a * Math.sinh(x) + b * Math.cosh(x), r = Math.sinh(x) / p, t = b / p, all = r + (t * t * deep) / (1 - r * deep), seen = (0.47 * all) / (1 - 0.53 * all);
    for (let c = 0; c < 3; c++) out[c] += WEIGHT[c][i] * seen;
  }
  return out.map((v) => Math.max(0, v)) as [number, number, number];
}

const SIZE = 48;
/** The table as a picture: melanin across, blood down. */
export function fleshTable(): THREE.DataTexture {
  const d = new Uint16Array(SIZE * SIZE * 4), at = ([lo, hi]: readonly [number, number], i: number) => lo * (hi / lo) ** (i / (SIZE - 1));
  for (let j = 0, p = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) { for (const v of fleshColour(at(MELANIN, i), at(BLOOD, j))) d[p++] = THREE.DataUtils.toHalfFloat(v); d[p++] = THREE.DataUtils.toHalfFloat(1); }
  const t = new THREE.DataTexture(d, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
export const FLESH_GLSL = /* glsl */ `uniform sampler2D uFlesh; vec3 fleshColour(float melanin, float blood){ return texture2D(uFlesh, (clamp(vec2(melanin, blood), 0., 1.) * ${SIZE - 1}. + .5) / ${SIZE}.).rgb; }`;
