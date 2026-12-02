declare module "portfolio-sky" {
  export interface SkyControls {
    sync(): void;
    setCity(id: "bengaluru" | "delhi" | "dubai"): void;
    destroy(): void;
  }
  export function initSky(
    root: HTMLElement,
    options: { base: string; isStill: () => boolean },
  ): SkyControls | null;
}
