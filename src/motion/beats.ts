// The opening stage's beats. One scroll moment: the planet rises out of the
// Dubai dusk while its ring swings open, the name resolves under it, and the
// page hands off to ink. Both the DOM and the WebGL planet read these windows
// from the same progress, so they never drift apart.

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** 0 before a, 1 after b, linear between. */
export const range = (p: number, a: number, b: number) => clamp01((p - a) / (b - a));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const smoothstep = (t: number) => t * t * (3 - 2 * t);

/** How far a pinned stage has been scrolled through, 0 to 1. */
export function pinProgress(el: Element | null, vh = innerHeight) {
  if (!el) return 1;
  const r = el.getBoundingClientRect();
  const travel = r.height - vh;
  if (travel < 8) return clamp01(-r.top / Math.max(1, vh));
  return clamp01(-r.top / travel);
}

export interface HeroBeats {
  /** The opening copy steps aside. */
  copyOut: number;
  /** The planet rises, grows and turns to face the sun. */
  rise: number;
  /** The name resolves under it. */
  mark: number;
  /** Ink washes up from below and the stage hands off. */
  apron: number;
}

export function heroBeats(p: number): HeroBeats {
  return {
    copyOut: smoothstep(range(p, 0.015, 0.25)),
    rise: smoothstep(range(p, 0.008, 0.61)),
    mark: easeOutCubic(range(p, 0.22, 0.52)),
    apron: smoothstep(range(p, 0.82, 1)),
  };
}
