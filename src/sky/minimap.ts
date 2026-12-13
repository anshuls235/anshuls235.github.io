// The corner map and the full city map. Both draw from two small baked files per
// city (scripts/build-minimap.mjs): map.webp, a radar-style picture of the whole
// playable area, and map.json, its extent, the city's outline and district names.
// The corner map turns with the plane, as a car's satnav does; the full map
// stays north-up, pans and zooms, and a tap on it picks where the next flight starts.
import type { CityId } from "./citydata";

export interface MapData {
  extent: [number, number, number, number];
  size: [number, number];
  border: number[][];
  areas: { name: string; x: number; z: number }[];
}

export type Place = { name: string; x: number; z: number; kind?: string };

export interface MapState {
  x: number;
  z: number;
  heading: number;
  next: { x: number; z: number; climb: boolean } | null;
  landmarks: Place[];
  postcards: Place[];
  stamped: Set<string>;
}

export interface Minimap {
  /** Debug: where a world point sits on screen in the open full map (CSS px). */
  clientPoint(x: number, z: number): [number, number];
  load(id: CityId): void;
  update(state: MapState): void;
  openFull(state: MapState): boolean;
  closeFull(): void;
  readonly isOpen: boolean;
  setVisible(on: boolean): void;
  dispose(): void;
}

const TEAL = "#7fdfd4";
const GOLD = "#ffb02e";
const MINT = "#7cf0b8";
const INK = "#091310";
const FONT = 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif';

export function createMinimap(root: HTMLElement, base: string, onPick: (spot: { x: number; z: number; name: string }) => void): Minimap {
  const corner = document.createElement("button");
  corner.type = "button";
  corner.className = "sky-minimap";
  corner.setAttribute("aria-label", "Open the city map to see where you are or choose where to start");
  corner.hidden = true;
  const small = document.createElement("canvas");
  const key = document.createElement("span");
  key.className = "sky-minimap-key mono";
  key.textContent = "Map";
  corner.append(small, key);

  const full = document.createElement("section");
  full.className = "sky-mapfull";
  full.setAttribute("aria-label", "City map");
  full.hidden = true;
  full.innerHTML = `<canvas></canvas>
    <header class="sky-mapfull-head"><p class="mono" data-map-city></p><p class="sky-mapfull-hint">Tap anywhere inside the city to start a flight there</p><button type="button" class="sky-mapfull-close" data-map-close aria-label="Close the map">✕</button></header>
    <div class="sky-mapfull-zoom"><button type="button" data-map-zoom="1" aria-label="Zoom in">+</button><button type="button" data-map-zoom="-1" aria-label="Zoom out">−</button></div>
    <footer class="sky-mapfull-foot"><p data-map-pick>Pick a spot on the map</p><div><button type="button" class="button button-ghost" data-map-random>Surprise me</button><button type="button" class="button button-primary" data-map-go disabled>Start here</button></div></footer>`;
  root.append(corner, full);
  const big = full.querySelector("canvas")!;
  const pickLabel = full.querySelector<HTMLElement>("[data-map-pick]")!;
  const goButton = full.querySelector<HTMLButtonElement>("[data-map-go]")!;
  const cityLabel = full.querySelector<HTMLElement>("[data-map-city]")!;

  let data: MapData | null = null;
  let image: HTMLImageElement | null = null;
  let loadedId: CityId | null = null;
  let cityName = "";
  let open = false;
  let visible = false;
  let tick = 0;
  let last: MapState | null = null;
  let pick: { x: number; z: number; name: string } | null = null;
  // Full-map view: centre in world metres and pixels per metre.
  const view = { cx: 0, cz: 0, ppm: 0.02, fit: 0.02, fcx: 0, fcz: 0 };

  const NAMES: Record<CityId, string> = { dubai: "Dubai", delhi: "Delhi", bengaluru: "Bengaluru" };

  function load(id: CityId) {
    if (loadedId === id) return;
    loadedId = id;
    cityName = NAMES[id];
    data = null;
    image = null;
    const dir = `${base}assets/sky/${id}/`;
    fetch(`${dir}map.json`)
      .then((r) => (r.ok ? (r.json() as Promise<MapData>) : null))
      .then((d) => {
        if (loadedId !== id || !d) return;
        const img = new Image();
        img.decoding = "async";
        img.onload = () => {
          if (loadedId !== id) return;
          data = d;
          image = img;
          if (last) draw(last);
        };
        img.src = `${dir}map.webp`;
      })
      .catch(() => undefined);
  }

  const mpp = () => (data!.extent[2] - data!.extent[0]) / data!.size[0];

  function sizeCanvas(c: HTMLCanvasElement) {
    const dpr = Math.min(2, devicePixelRatio || 1);
    const w = Math.round(c.clientWidth * dpr);
    const h = Math.round(c.clientHeight * dpr);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    return dpr;
  }

  function outline(g: CanvasRenderingContext2D, toX: (x: number) => number, toZ: (z: number) => number) {
    if (!data) return;
    g.beginPath();
    for (const ring of data.border) {
      g.moveTo(toX(ring[0]), toZ(ring[1]));
      for (let i = 2; i < ring.length; i += 2) g.lineTo(toX(ring[i]), toZ(ring[i + 1]));
      g.closePath();
    }
  }

  function arrow(g: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(0, -size);
    g.lineTo(size * 0.72, size * 0.78);
    g.lineTo(0, size * 0.38);
    g.lineTo(-size * 0.72, size * 0.78);
    g.closePath();
    g.fillStyle = "#f2f3ed";
    g.strokeStyle = INK;
    g.lineWidth = size * 0.22;
    g.stroke();
    g.fill();
    g.restore();
  }

  function diamond(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
    g.beginPath();
    g.moveTo(x, y - r);
    g.lineTo(x + r, y);
    g.lineTo(x, y + r);
    g.lineTo(x - r, y);
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    g.lineWidth = Math.max(1, r * 0.35);
    g.strokeStyle = INK;
    g.stroke();
  }

  /** The corner map: plane in the middle, nose up, about 2.4 km across its radius. */
  function draw(s: MapState) {
    if (!data || !image || !visible) return;
    const dpr = sizeCanvas(small);
    const g = small.getContext("2d")!;
    const W = small.width;
    const R = W / 2;
    const metresAcross = 4800;
    const k = W / metresAcross; // canvas px per metre
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.clip();
    g.fillStyle = "#0b1216";
    g.fillRect(0, 0, W, W);
    // World to canvas: centre on the plane, turn so its heading points up.
    g.translate(R, R);
    g.rotate(-s.heading);
    g.scale(k, k);
    g.translate(-s.x, -s.z);
    const m = mpp();
    g.imageSmoothingEnabled = true;
    g.drawImage(image, data.extent[0], data.extent[1], data.size[0] * m, data.size[1] * m);
    // The city's edge, and the map's own edge where the flight ends.
    outline(g, (x) => x, (z) => z);
    g.lineWidth = 2.2 * dpr / k;
    g.strokeStyle = "rgba(127, 223, 212, 0.85)";
    g.stroke();
    const [x0, z0, x1, z1] = data.extent;
    g.setLineDash([10 * dpr / k, 8 * dpr / k]);
    g.strokeStyle = "rgba(255, 106, 48, 0.9)";
    g.lineWidth = 2 * dpr / k;
    g.strokeRect(x0, z0, x1 - x0, z1 - z0);
    g.setLineDash([]);
    g.restore();
    // Markers in screen space (they stay upright).
    const toScreen = (x: number, z: number): [number, number] => {
      const dx = x - s.x;
      const dz = z - s.z;
      const c = Math.cos(-s.heading);
      const sn = Math.sin(-s.heading);
      return [R + (dx * c - dz * sn) * k, R + (dx * sn + dz * c) * k];
    };
    g.save();
    g.beginPath();
    g.arc(R, R, R, 0, Math.PI * 2);
    g.clip();
    for (const p of s.postcards) {
      const [px, py] = toScreen(p.x, p.z);
      if (Math.hypot(px - R, py - R) > R) continue;
      g.beginPath();
      g.arc(px, py, 3 * dpr, 0, Math.PI * 2);
      g.fillStyle = s.stamped.has(p.name) ? "rgba(255, 210, 90, 0.45)" : "#ffd25a";
      g.fill();
    }
    for (const p of s.landmarks) {
      const [px, py] = toScreen(p.x, p.z);
      if (Math.hypot(px - R, py - R) > R - 2) continue;
      diamond(g, px, py, 4.5 * dpr, s.stamped.has(p.name) ? "rgba(242, 243, 237, 0.5)" : "#f2f3ed");
    }
    g.restore();
    // The next ring: a dot, or an arrow on the rim when it is out of view.
    if (s.next) {
      const [nx, ny] = toScreen(s.next.x, s.next.z);
      const d = Math.hypot(nx - R, ny - R);
      const colour = s.next.climb ? MINT : GOLD;
      if (d < R - 8 * dpr) {
        g.beginPath();
        g.arc(nx, ny, 6 * dpr, 0, Math.PI * 2);
        g.lineWidth = 3 * dpr;
        g.strokeStyle = colour;
        g.stroke();
      } else {
        const a = Math.atan2(ny - R, nx - R);
        const ex = R + Math.cos(a) * (R - 9 * dpr);
        const ey = R + Math.sin(a) * (R - 9 * dpr);
        g.save();
        g.translate(ex, ey);
        g.rotate(a + Math.PI / 2);
        g.beginPath();
        g.moveTo(0, -7 * dpr);
        g.lineTo(6 * dpr, 5 * dpr);
        g.lineTo(-6 * dpr, 5 * dpr);
        g.closePath();
        g.fillStyle = colour;
        g.fill();
        g.restore();
      }
    }
    // North on the rim.
    const na = -s.heading - Math.PI / 2;
    const nx = R + Math.cos(na) * (R - 10 * dpr);
    const ny = R + Math.sin(na) * (R - 10 * dpr);
    g.beginPath();
    g.arc(nx, ny, 8 * dpr, 0, Math.PI * 2);
    g.fillStyle = "rgba(9, 19, 16, 0.85)";
    g.fill();
    g.fillStyle = "#f2f3ed";
    g.font = `700 ${10 * dpr}px ${FONT}`;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("N", nx, ny + 0.5 * dpr);
    arrow(g, R, R, 0, 9 * dpr);
  }

  /* ---------------- Full map ---------------- */
  function fitView() {
    if (!data) return;
    const dpr = sizeCanvas(big);
    const [x0, z0, x1, z1] = data.extent;
    const pad = 24 * dpr;
    const top = 70 * dpr;
    const bottom = 96 * dpr;
    const fit = Math.min((big.width - pad * 2) / (x1 - x0), (big.height - top - bottom) / (z1 - z0));
    view.fit = fit;
    view.ppm = fit;
    view.cx = (x0 + x1) / 2;
    view.cz = (z0 + z1) / 2 - ((top - bottom) / 2) / fit;
    view.fcx = view.cx;
    view.fcz = view.cz;
  }

  const toBigX = (x: number) => big.width / 2 + (x - view.cx) * view.ppm;
  const toBigZ = (z: number) => big.height / 2 + (z - view.cz) * view.ppm;
  const fromBig = (px: number, py: number): [number, number] => [view.cx + (px - big.width / 2) / view.ppm, view.cz + (py - big.height / 2) / view.ppm];

  function drawFull() {
    if (!data || !image || !open) return;
    const dpr = sizeCanvas(big);
    const g = big.getContext("2d")!;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = "#070c0f";
    g.fillRect(0, 0, big.width, big.height);
    const [x0, z0, x1, z1] = data.extent;
    g.imageSmoothingEnabled = true;
    g.drawImage(image, toBigX(x0), toBigZ(z0), (x1 - x0) * view.ppm, (z1 - z0) * view.ppm);
    outline(g, toBigX, toBigZ);
    g.lineWidth = 2.5 * dpr;
    g.strokeStyle = "rgba(127, 223, 212, 0.9)";
    g.stroke();
    g.setLineDash([8 * dpr, 6 * dpr]);
    g.strokeStyle = "rgba(255, 106, 48, 0.85)";
    g.lineWidth = 2 * dpr;
    g.strokeRect(toBigX(x0), toBigZ(z0), (x1 - x0) * view.ppm, (z1 - z0) * view.ppm);
    g.setLineDash([]);
    const s = last;
    const zoom = view.ppm / view.fit;
    // Names: placed in order of importance, and a name that would overlap one
    // already placed is left out, so the map never turns into a pile of text.
    const boxes: number[][] = [];
    const free = (x0: number, y0: number, x1: number, y1: number) => {
      for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
      return true;
    };
    if (pick) boxes.push([toBigX(pick.x) - 16 * dpr, toBigZ(pick.z) - 16 * dpr, toBigX(pick.x) + 16 * dpr, toBigZ(pick.z) + 16 * dpr]);
    if (s) boxes.push([toBigX(s.x) - 13 * dpr, toBigZ(s.z) - 13 * dpr, toBigX(s.x) + 13 * dpr, toBigZ(s.z) + 13 * dpr]);
    // Phones get smaller names, so a whole city still fits a narrow screen.
    const small = big.width / dpr < 620;
    const areaSize = Math.min(small ? 12 : 15, (small ? 8.5 : 10.5) + zoom) * dpr;
    const label = (text: string, x: number, y: number, size: number, weight: number, fill: string, left: boolean) => {
      g.font = `${weight} ${size}px ${FONT}`;
      const w = g.measureText(text).width;
      const pad = 3 * dpr;
      const x0 = left ? x : x - w / 2;
      if (x0 < pad || x0 + w > big.width - pad) return;
      if (!free(x0 - pad, y - size / 2 - pad, x0 + w + pad, y + size / 2 + pad)) return;
      boxes.push([x0 - pad, y - size / 2 - pad, x0 + w + pad, y + size / 2 + pad]);
      g.textAlign = left ? "left" : "center";
      g.lineWidth = 3 * dpr;
      g.strokeStyle = "rgba(7, 12, 15, 0.88)";
      g.strokeText(text, x, y);
      g.fillStyle = fill;
      g.fillText(text, x, y);
    };
    g.textBaseline = "middle";
    const areas = () => {
      for (const a of data!.areas) label(a.name.toUpperCase(), toBigX(a.x), toBigZ(a.z), areaSize, 600, "rgba(220, 232, 230, 0.8)", false);
    };
    if (s) {
      for (const p of s.postcards) {
        g.beginPath();
        g.arc(toBigX(p.x), toBigZ(p.z), 3.2 * dpr, 0, Math.PI * 2);
        g.fillStyle = s.stamped.has(p.name) ? "rgba(255, 210, 90, 0.5)" : "#ffd25a";
        g.fill();
      }
      for (const p of s.landmarks) diamond(g, toBigX(p.x), toBigZ(p.z), 5.5 * dpr, "#f2f3ed");
      const names = () => {
        for (const p of s.landmarks) label(p.name, toBigX(p.x) + 9 * dpr, toBigZ(p.z), (small ? 10 : 11.5) * dpr, 700, "#f2f3ed", true);
      };
      // Zoomed out, districts tell you where you are; zoomed in, the landmarks do.
      if (zoom > 1.6) { names(); areas(); } else { areas(); names(); }
      arrow(g, toBigX(s.x), toBigZ(s.z), s.heading, 11 * dpr);
    } else areas();
    if (pick) {
      const px = toBigX(pick.x), py = toBigZ(pick.z);
      g.beginPath();
      g.arc(px, py, 14 * dpr, 0, Math.PI * 2);
      g.fillStyle = "rgba(127, 223, 212, 0.25)";
      g.fill();
      g.beginPath();
      g.arc(px, py, 6 * dpr, 0, Math.PI * 2);
      g.fillStyle = TEAL;
      g.fill();
      g.lineWidth = 2.5 * dpr;
      g.strokeStyle = INK;
      g.stroke();
    }
  }

  function inBounds(x: number, z: number) {
    if (!data) return false;
    const [x0, z0, x1, z1] = data.extent;
    // A start needs room to turn before the map's edge.
    return x > x0 + 2200 && x < x1 - 2200 && z > z0 + 2200 && z < z1 - 2200;
  }
  function insideCity(x: number, z: number) {
    if (!data) return false;
    return data.border.some((ring) => {
      let hit = false;
      for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
        const zi = ring[i + 1], zj = ring[j + 1];
        if (zi > z !== zj > z && x < ((ring[j] - ring[i]) * (z - zi)) / (zj - zi) + ring[i]) hit = !hit;
      }
      return hit;
    });
  }

  function nameFor(x: number, z: number) {
    const near = (list: Place[], within: number) => {
      let best: Place | null = null;
      let bd = within;
      for (const p of list) {
        const d = Math.hypot(p.x - x, p.z - z);
        if (d < bd) {
          bd = d;
          best = p;
        }
      }
      return best;
    };
    const spot = near([...(last?.landmarks ?? []), ...(last?.postcards ?? [])], 900);
    if (spot) return `near ${spot.name}`;
    const area = near(data?.areas ?? [], 2600);
    return area ? area.name : "this spot";
  }

  function choose(px: number, py: number) {
    const [x, z] = fromBig(px, py);
    if (!inBounds(x, z) || !insideCity(x, z)) {
      pick = null;
      pickLabel.textContent = "That's outside the city. Pick a spot inside the line.";
      goButton.disabled = true;
    } else {
      const name = nameFor(x, z);
      pick = { x, z, name };
      pickLabel.textContent = name === "this spot" ? "Start here" : name.startsWith("near ") ? `Start ${name}` : `Start in ${name}`;
      goButton.disabled = false;
    }
    drawFull();
  }

  // Pan with a drag, zoom with the wheel, a pinch or the buttons; a tap picks.
  const pointers = new Map<number, { x: number; y: number }>();
  let downAt: { x: number; y: number; t: number } | null = null;
  let pinch = 0;
  const clampView = () => {
    if (!data) return;
    view.ppm = Math.max(view.fit, Math.min(view.fit * 12, view.ppm));
    const [x0, z0, x1, z1] = data.extent;
    view.cx = Math.max(x0, Math.min(x1, view.cx));
    view.cz = Math.max(z0, Math.min(z1, view.cz));
    // You can pan only as far as zooming in opened up, so zoomed all the way
    // out the whole city sits back in the middle.
    const room = 1 - view.fit / view.ppm;
    const rx = ((x1 - x0) / 2) * room + 600, rz = ((z1 - z0) / 2) * room + 600;
    view.cx = Math.max(view.fcx - rx, Math.min(view.fcx + rx, view.cx));
    view.cz = Math.max(view.fcz - rz, Math.min(view.fcz + rz, view.cz));
  };
  const zoomAt = (px: number, py: number, f: number) => {
    const [wx, wz] = fromBig(px, py);
    view.ppm *= f;
    clampView();
    view.cx = wx - (px - big.width / 2) / view.ppm;
    view.cz = wz - (py - big.height / 2) / view.ppm;
    clampView();
    drawFull();
  };
  const local = (e: PointerEvent | WheelEvent) => {
    const r = big.getBoundingClientRect();
    const dpr = big.width / r.width;
    return { x: (e.clientX - r.left) * dpr, y: (e.clientY - r.top) * dpr };
  };
  big.addEventListener("pointerdown", (e) => {
    big.setPointerCapture(e.pointerId);
    const p = local(e);
    pointers.set(e.pointerId, p);
    if (pointers.size === 1) downAt = { ...p, t: performance.now() };
    else {
      downAt = null;
      const [a, b] = [...pointers.values()];
      pinch = Math.hypot(a.x - b.x, a.y - b.y);
    }
  });
  big.addEventListener("pointermove", (e) => {
    const prev = pointers.get(e.pointerId);
    if (!prev) return;
    const p = local(e);
    if (pointers.size === 2) {
      pointers.set(e.pointerId, p);
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch > 0) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, d / pinch);
      pinch = d;
      return;
    }
    if (downAt && Math.hypot(p.x - downAt.x, p.y - downAt.y) < 8 * (big.width / big.clientWidth)) return;
    downAt = null;
    view.cx -= (p.x - prev.x) / view.ppm;
    view.cz -= (p.y - prev.y) / view.ppm;
    pointers.set(e.pointerId, p);
    clampView();
    drawFull();
  });
  const release = (e: PointerEvent) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (downAt && pointers.size === 0 && performance.now() - downAt.t < 600) choose(downAt.x, downAt.y);
    downAt = null;
    pinch = 0;
  };
  big.addEventListener("pointerup", release);
  big.addEventListener("pointercancel", (e) => {
    pointers.delete(e.pointerId);
    downAt = null;
  });
  big.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015));
    },
    { passive: false },
  );
  full.addEventListener("click", (e) => {
    const t = e.target as HTMLElement;
    const z = t.closest<HTMLElement>("[data-map-zoom]");
    if (z) zoomAt(big.width / 2, big.height / 2, z.dataset.mapZoom === "1" ? 1.6 : 1 / 1.6);
    if (t.closest("[data-map-close]")) closeFull();
    if (t.closest("[data-map-go]") && pick) {
      const chosen = pick;
      closeFull();
      onPick(chosen);
    }
    if (t.closest("[data-map-random]")) {
      closeFull();
      onPick({ x: NaN, z: NaN, name: "" });
    }
  });
  corner.addEventListener("click", () => {
    if (last && !open) openFull(last);
  });
  const onResize = () => {
    if (!open) return;
    fitView();
    drawFull();
  };
  window.addEventListener("resize", onResize);

  function openFull(s: MapState) {
    if (!data || !image) return false;
    last = s;
    open = true;
    full.hidden = false;
    root.classList.add("is-map-open");
    cityLabel.textContent = cityName;
    pick = null;
    pickLabel.textContent = "Pick a spot on the map";
    goButton.disabled = true;
    fitView();
    // Start zoomed in around the plane, so the reader sees where they are first.
    view.ppm = view.fit * 1.8;
    view.cx = s.x;
    view.cz = s.z;
    clampView();
    drawFull();
    full.querySelector<HTMLButtonElement>("[data-map-close]")?.focus();
    root.dispatchEvent(new CustomEvent("sky-map-opened"));
    return true;
  }
  function closeFull() {
    if (!open) return;
    open = false;
    full.hidden = true;
    root.classList.remove("is-map-open");
    corner.focus({ preventScroll: true });
    root.dispatchEvent(new CustomEvent("sky-map-closed"));
  }

  return {
    load,
    clientPoint(x: number, z: number): [number, number] {
      const r = big.getBoundingClientRect();
      const k = r.width / (big.width || 1);
      return [r.left + toBigX(x) * k, r.top + toBigZ(z) * k];
    },
    update(s: MapState) {
      last = s;
      // A dozen redraws a second is plenty for a map that moves this slowly.
      if (++tick % 5 === 0) draw(s);
    },
    openFull,
    closeFull,
    get isOpen() {
      return open;
    },
    setVisible(on: boolean) {
      visible = on;
      corner.hidden = !on;
      if (!on) closeFull();
      else if (last) draw(last);
    },
    dispose() {
      window.removeEventListener("resize", onResize);
      corner.remove();
      full.remove();
    },
  };
}
