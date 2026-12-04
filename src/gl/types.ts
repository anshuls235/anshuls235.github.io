import * as THREE from "three";

/** Everything a layer needs to draw one frame. */
export interface Frame {
  /** Seconds of animated time (frozen when motion is paused). */
  time: number;
  /** Seconds since the last frame, clamped. 0 when motion is paused. */
  dt: number;
  width: number;
  height: number;
  /** Device pixels per CSS pixel actually rendered. */
  dpr: number;
  /** Page scroll in CSS pixels. */
  scroll: number;
  /** Smoothed scroll speed, CSS pixels per frame at 60 fps. */
  velocity: number;
  /** Smoothed pointer, -1..1 on both axes, y up. */
  mouse: THREE.Vector2;
  /** Raw pointer in CSS pixels. */
  pointer: { x: number; y: number; inside: boolean };
  light: boolean;
  still: boolean;
  /** 0 (low) to 3 (high). */
  tier: number;
}

export interface Placement {
  /** World position for a screen point at depth z. */
  at(x: number, y: number, z: number, out: THREE.Vector3): THREE.Vector3;
  /** World units per CSS pixel at depth z. */
  unit(z: number): number;
}

export interface Layer {
  update(frame: Frame, place: Placement): void;
  setTheme?(light: boolean): void;
  /** Re-read the DOM after the page re-renders. */
  rebind?(): void;
  destroy(): void;
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
export const damp = (current: number, target: number, lambda: number, dt: number) =>
  current + (target - current) * (1 - Math.exp(-lambda * dt));

// The stage renders in display space (no output encoding pass), so colours are
// kept as the sRGB values they are written in.
export function hex(value: string): THREE.Color {
  return new THREE.Color(value).convertLinearToSRGB();
}
