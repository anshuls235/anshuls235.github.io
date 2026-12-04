// 05 Passport: a custom travel record (not a government document) that opens
// and turns its pages with scroll. Cover boards with leather grain and debossed
// foil lettering, a sewn page block with visible edges, and two paper leaves
// that curl around the spine. Real shadows follow the lifting paper. Every
// spread is also real HTML below the book.
import * as THREE from "three";
import { goTo, progressOf, yAt } from "./scroll";

const W = 1.25, H = 1.76, SEG = 44, ROWS = 6;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = THREE.MathUtils.lerp;


export interface Spread { left: string; right: string; html: string }

function canvas(w: number, h: number) { const c = document.createElement("canvas"); c.width = w; c.height = h; return [c, c.getContext("2d")!] as const; }
function noise2(seed: number, size: number, oct: number[]) {
  const out = new Float32Array(size * size);
  let s = seed; const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (const cell of oct) {
    const n = Math.ceil(size / cell) + 1; const grid = Float32Array.from({ length: n * n }, r);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const gx = x / cell, gy = y / cell, ix = Math.floor(gx), iy = Math.floor(gy), fx = gx - ix, fy = gy - iy;
      const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
      const at = (a: number, b: number) => grid[((b % (n - 1)) * n) + (a % (n - 1))];
      out[y * size + x] += (at(ix, iy) * (1 - u) + at(ix + 1, iy) * u) * (1 - v) + (at(ix, iy + 1) * (1 - u) + at(ix + 1, iy + 1) * u) * v;
    }
  }
  return out;
}

/** Cover maps: leather colour, a normal map that combines pebble grain with
 *  debossed lettering, and roughness that makes the foil catch light. */
function coverMaps() {
  const CW = 1024, CH = Math.round(1024 * H / W);
  const [tc, tg] = canvas(CW, CH); // lettering mask
  tg.fillStyle = "#000"; tg.fillRect(0, 0, CW, CH); tg.fillStyle = "#fff"; tg.textAlign = "center";
  tg.font = `600 46px "JetBrains Mono", monospace`; tg.fillText("T R A V E L   R E C O R D", CW / 2, CH * 0.2);
  // emblem: a paper plane over a route of three cities
  tg.save(); tg.translate(CW / 2, CH * 0.47); tg.lineWidth = 7; tg.strokeStyle = "#fff";
  tg.beginPath(); tg.arc(0, 0, 170, 0, Math.PI * 2); tg.stroke(); tg.lineWidth = 3; tg.beginPath(); tg.arc(0, 0, 150, 0, Math.PI * 2); tg.stroke();
  tg.lineWidth = 6; tg.setLineDash([14, 12]); tg.beginPath(); tg.moveTo(-95, 70); tg.quadraticCurveTo(-20, -10, 40, 40); tg.quadraticCurveTo(80, 70, 100, -40); tg.stroke(); tg.setLineDash([]);
  for (const [x, y] of [[-95, 70], [40, 40], [100, -40]]) { tg.beginPath(); tg.arc(x, y, 14, 0, Math.PI * 2); tg.fill(); }
  tg.translate(-10, -70); tg.rotate(-0.3); tg.beginPath(); tg.moveTo(-70, 10); tg.lineTo(75, -32); tg.lineTo(-8, 36); tg.closePath(); tg.fill();
  tg.restore();
  tg.font = `400 92px "Instrument Serif", serif`; tg.fillText("Anshul Sharma", CW / 2, CH * 0.76);
  tg.font = `600 30px "JetBrains Mono", monospace`; tg.fillText("BLR  ·  DEL  ·  DXB", CW / 2, CH * 0.82);
  tg.font = `500 22px "JetBrains Mono", monospace`; tg.fillText("A PERSONAL RECORD · NOT A TRAVEL DOCUMENT", CW / 2, CH * 0.92);
  const mask = tg.getImageData(0, 0, CW, CH).data;
  const [, bg] = canvas(CW, CH); bg.filter = "blur(2.2px)"; bg.drawImage(tc, 0, 0); const soft = bg.getImageData(0, 0, CW, CH).data;
  const G = 512, grain = noise2(17, G, [3, 7, 19]);
  const [cc, cg] = canvas(CW, CH), [nc, ng] = canvas(CW, CH), [rc, rgc] = canvas(CW, CH);
  const col = cg.createImageData(CW, CH), nor = ng.createImageData(CW, CH), rou = rgc.createImageData(CW, CH);
  const hgt = new Float32Array(CW * CH);
  const tone = noise2(5, G, [160, 60]);
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const gi = (y % G) * G + (x % G); const i = y * CW + x;
    const e = soft[i * 4] / 255;
    hgt[i] = grain[gi] * 0.55 * (1 - e * 0.8) - e * 1.4;
  }
  for (let y = 0; y < CH; y++) for (let x = 0; x < CW; x++) {
    const i = y * CW + x; const xl = Math.max(0, x - 1), xr = Math.min(CW - 1, x + 1), yu = Math.max(0, y - 1), yd = Math.min(CH - 1, y + 1);
    const dx = (hgt[y * CW + xr] - hgt[y * CW + xl]) * 1.6, dy = (hgt[yd * CW + x] - hgt[yu * CW + x]) * 1.6;
    const len = Math.hypot(dx, dy, 1);
    nor.data.set([((-dx / len) * 0.5 + 0.5) * 255, ((dy / len) * 0.5 + 0.5) * 255, (1 / len * 0.5 + 0.5) * 255, 255], i * 4);
    const m = mask[i * 4] / 255; const gi = (y % G) * G + (x % G);
    const t = tone[gi] * 0.5;
    const base = [31 + t * 14 + grain[gi] * 5, 52 + t * 18 + grain[gi] * 6, 58 + t * 18 + grain[gi] * 6];
    const foil = [206, 197, 172];
    col.data.set([lerp(base[0], foil[0], m), lerp(base[1], foil[1], m), lerp(base[2], foil[2], m), 255], i * 4);
    const r = lerp(0.62 + grain[gi] * 0.1, 0.28, m) * 255; rou.data.set([r, r, r, 255], i * 4);
  }
  cg.putImageData(col, 0, 0); ng.putImageData(nor, 0, 0); rgc.putImageData(rou, 0, 0);
  const tex = (c: HTMLCanvasElement, srgb: boolean) => { const t = new THREE.CanvasTexture(c); t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.anisotropy = 8; return t; };
  return { map: tex(cc, true), normalMap: tex(nc, false), roughnessMap: tex(rc, false) };
}

function edgeTexture() {
  const [c, g] = canvas(64, 256); g.fillStyle = "#e4dcc8"; g.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 3) { g.fillStyle = y % 6 ? "#cfc6b0" : "#d9d0bb"; g.fillRect(0, y, 64, 1); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

/** A sheet of paper whose profile is integrated each frame from its turn angle. */
class Leaf {
  readonly group = new THREE.Group();
  readonly geo: THREE.BufferGeometry;
  private front: THREE.Mesh; private back: THREE.Mesh;
  constructor(frontMap: THREE.Texture, backMap: THREE.Texture, readonly yRight: number, readonly yLeft: number) {
    const pos = new Float32Array((SEG + 1) * (ROWS + 1) * 3), uv: number[] = [], idx: number[] = [];
    for (let r = 0; r <= ROWS; r++) for (let i = 0; i <= SEG; i++) uv.push(i / SEG, 1 - r / ROWS);
    for (let r = 0; r < ROWS; r++) for (let i = 0; i < SEG; i++) { const a = r * (SEG + 1) + i, b = a + SEG + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    this.geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); this.geo.setIndex(idx);
    const paper = (map: THREE.Texture, side: THREE.Side) => new THREE.MeshStandardMaterial({ map, side, roughness: 0.86, metalness: 0, shadowSide: THREE.DoubleSide });
    backMap.wrapS = THREE.RepeatWrapping; backMap.repeat.x = -1; backMap.offset.x = 1;
    this.front = new THREE.Mesh(this.geo, paper(frontMap, THREE.FrontSide));
    this.back = new THREE.Mesh(this.geo, paper(backMap, THREE.BackSide));
    for (const m of [this.front, this.back]) { m.receiveShadow = true; this.group.add(m); }
    this.set(0);
  }
  set(theta: number) {
    const p = this.geo.attributes.position as THREE.BufferAttribute;
    const curl = -0.95 * Math.sin(theta); const lift = Math.sin(theta) * 0.0;
    const y0 = lerp(this.yRight, this.yLeft, theta / Math.PI) + lift;
    const w = (W - 0.03) / SEG; let x = 0, y = 0;
    const xs = [0], ys = [0];
    for (let i = 1; i <= SEG; i++) { const s = (i - 0.5) / SEG; const phi = theta + curl * Math.pow(s, 1.25); x += Math.cos(phi) * w; y += Math.sin(phi) * w; xs.push(x); ys.push(y); }
    for (let r = 0; r <= ROWS; r++) { const z = -(H - 0.04) / 2 + (r / ROWS) * (H - 0.04); for (let i = 0; i <= SEG; i++) p.setXYZ(r * (SEG + 1) + i, xs[i] + 0.004, y0 + ys[i], z); }
    p.needsUpdate = true; this.geo.computeVertexNormals(); this.geo.computeBoundingSphere();
    const moving = theta > 0.02 && theta < Math.PI - 0.02;
    this.front.castShadow = this.back.castShadow = moving;
  }
}

/** Binds the passport that markup.ts rendered. Returns a function that unbinds it. */
export function bindPassport(section: HTMLElement, pages: () => Promise<HTMLCanvasElement[]>, still: () => boolean, gl: boolean) {
  const cv = section.querySelector<HTMLCanvasElement>(".pp-book canvas")!;
  const bookEl = section.querySelector<HTMLElement>(".pp-book")!;
  const count = section.querySelector<HTMLElement>(".pp-count")!;
  const spreadEls = [...section.querySelectorAll<HTMLElement>(".pp-spread")];
  // Scroll stops: closed, then each spread held open.
  const STOPS = [0.04, 0.34, 0.64, 0.94];
  let k = -1;
  // Step from the spread showing now, so one press always turns one page.
  const go = (dir: number) => {
    const P = progressOf(section);
    const cur = P < 0.2 ? 0 : P < 0.5 ? 1 : P < 0.8 ? 2 : 3;
    goTo(yAt(section, STOPS[Math.max(0, Math.min(STOPS.length - 1, cur + dir))]));
  };
  const setSpread = (next: number) => {
    if (next === k) return; k = next;
    count.textContent = k === 0 ? "Closed" : `Spread ${k} of 3`;
    section.dataset.spread = String(k);
    spreadEls.forEach((el, i) => (el.hidden = i !== k));
  };
  const showSpread = (P: number) => setSpread(P < 0.2 ? 0 : P < 0.5 ? 1 : P < 0.8 ? 2 : 3);
  const onClick = (event: Event) => { const b = (event.target as Element).closest<HTMLButtonElement>("[data-step]"); if (b) go(+b.dataset.step!); };
  section.addEventListener("click", onClick);
  const onKey = (event: KeyboardEvent) => {
    if (!(event.target as Element).closest(".pp-book")) return;
    if (event.key === "ArrowRight") { event.preventDefault(); go(1); }
    if (event.key === "ArrowLeft") { event.preventDefault(); go(-1); }
  };
  section.addEventListener("keydown", onKey);
  const cleanups: (() => void)[] = [() => { section.removeEventListener("click", onClick); section.removeEventListener("keydown", onKey); }];
  const destroy = () => cleanups.forEach((f) => f());
  if (still() || !gl) {
    // Reduced motion or no WebGL: the poster shows the open record and every
    // spread's text stands in the page at once.
    section.classList.add("pp-nogl");
    spreadEls.forEach((el) => (el.hidden = false));
    return destroy;
  }
  showSpread(progressOf(section));
  let started = false, alive = true;
  const io = new IntersectionObserver(async ([e]) => { if (!e.isIntersecting || started) return; started = true; io.disconnect(); await start(); }, { rootMargin: "100% 0px" });
  io.observe(section);
  cleanups.push(() => { alive = false; io.disconnect(); });
  return destroy;

  async function start() {
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true }); } catch { section.classList.add("pp-nogl"); return; }
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = true;
    const scene = new THREE.Scene(); scene.background = new THREE.Color("#090e12");
    const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 30);
    const key = new THREE.DirectionalLight("#fff3e2", 2.6); key.position.set(-1.6, 3.4, 1.4); key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2, near: 0.5, far: 8 });
    key.shadow.bias = -0.0004; key.shadow.normalBias = 0.012; key.shadow.radius = 6;
    scene.add(key, new THREE.HemisphereLight("#bcd0d0", "#141a1c", 0.55));
    const rim = new THREE.DirectionalLight("#70ffdf", 0.25); rim.position.set(2, 1, -2); scene.add(rim);
    const table = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: "#0d1418", roughness: 0.92 }));
    table.rotation.x = -Math.PI / 2; table.receiveShadow = true; scene.add(table);

    const canv = await pages(); if (!alive) { renderer.dispose(); return; } const cover = coverMaps();
    const pageTex = canv.map((c) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); return t; });
    const edge = edgeTexture();
    const edgeMat = new THREE.MeshStandardMaterial({ map: edge, roughness: 0.9 });
    const leather = new THREE.MeshStandardMaterial({ ...cover, roughness: 1, normalScale: new THREE.Vector2(1.1, 1.1) } as THREE.MeshStandardMaterialParameters);
    const leatherEdge = new THREE.MeshStandardMaterial({ color: "#1c2f34", roughness: 0.7 });
    const liner = new THREE.MeshStandardMaterial({ color: "#2a4349", roughness: 0.8 });
    const book = new THREE.Group(); scene.add(book);
    const T = 0.016, BLOCK = 0.03;
    // back board + right half of the page block (its top is page 5)
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, T, H).translate(W / 2, T / 2, 0), [leatherEdge, leatherEdge, liner, leatherEdge, leatherEdge, leatherEdge]);
    const rightBlock = new THREE.Mesh(new THREE.BoxGeometry(W - 0.03, BLOCK, H - 0.04).translate((W - 0.03) / 2 + 0.004, T + BLOCK / 2, 0),
      [edgeMat, edgeMat, new THREE.MeshStandardMaterial({ map: pageTex[5], roughness: 0.86 }), edgeMat, edgeMat, edgeMat]);
    const topR = T + BLOCK;
    // front board carries the left half of the block; it hinges at the spine
    const hinge = topR + 0.0016;
    const pivot = new THREE.Group(); pivot.position.set(0, hinge, 0);
    const leftBlock = new THREE.Mesh(new THREE.BoxGeometry(W - 0.03, BLOCK, H - 0.04).translate((W - 0.03) / 2 + 0.004, 0.0016 + BLOCK / 2, 0),
      [edgeMat, edgeMat, edgeMat, new THREE.MeshStandardMaterial({ map: pageTex[0], roughness: 0.86 }), edgeMat, edgeMat]);
    const front = new THREE.Mesh(new THREE.BoxGeometry(W, T, H).translate(W / 2, 0.0016 + BLOCK + T / 2, 0), [leatherEdge, leatherEdge, leather, liner, leatherEdge, leatherEdge]);
    pivot.add(leftBlock, front);
    // spine: a rounded strip that closes the gap at x = 0
    const spine = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, H, 24, 1, true, Math.PI, Math.PI), leatherEdge);
    spine.rotation.x = Math.PI / 2; spine.scale.set(0.022, 1, (T * 2 + BLOCK * 2) / 2 + 0.002); spine.position.set(0, (T * 2 + BLOCK * 2 + 0.003) / 2, 0);
    for (const m of [back, rightBlock, leftBlock, front, spine]) { m.castShadow = true; m.receiveShadow = true; }
    // two leaves rest on the right block; after turning they rest on the left block
    const leaves = [new Leaf(pageTex[1], pageTex[2], topR + 0.0010, topR + 0.0004), new Leaf(pageTex[3], pageTex[4], topR + 0.0006, topR + 0.0008)];
    // the uppermost unturned leaf must sit above the other one
    leaves[0].group.position.y = 0.0; book.add(back, rightBlock, pivot, spine, ...leaves.map((l) => l.group));
    // flip the inside-cover page so it reads correctly once the board is open
    pageTex[0].wrapS = pageTex[0].wrapT = THREE.RepeatWrapping; pageTex[0].repeat.set(-1, -1); pageTex[0].offset.set(1, 1);

    let w = 1, h = 1, last = -1, raf = 0;
    const resize = () => { const r = bookEl.getBoundingClientRect(); w = r.width; h = r.height; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); last = -1; schedule(); };
    const frame = () => {
      raf = 0; const P = progressOf(section); if (P === last) return; last = P;
      showSpread(P);
      const c = ss(0.06, 0.3, P), l1 = ss(0.38, 0.6, P), l2 = ss(0.68, 0.9, P);
      pivot.rotation.z = c * Math.PI;
      // the board lifts a hair as it swings so it never grazes the leaves
      pivot.position.y = hinge + Math.sin(c * Math.PI) * 0.004;
      leaves[0].set(l1 * Math.PI); leaves[1].set(l2 * Math.PI);
      const open = ss(0.04, 0.3, P);
      const aspect = w / h; const fit = aspect < 1 ? 1 / aspect : 1;
      const dist = (lerp(5.0, 5.0, open) + Math.sin(c * Math.PI) * 0.9) * Math.min(2.4, Math.max(1, fit * lerp(0.95, 1.12, open)));
      const cx = lerp(W / 2, 0, open);
      const tilt = lerp(0.95, 1.05, open);
      cam.position.set(cx + lerp(0.25, 0, open), Math.sin(tilt) * dist, Math.cos(tilt) * dist * 0.62);
      cam.lookAt(cx, 0, lerp(-0.05, -0.22, open));
      book.rotation.y = lerp(-0.12, 0, open);
      renderer.render(scene, cam);
    };
    const schedule = () => { if (!raf) raf = requestAnimationFrame(frame); };
    if (!alive) return;
    const ro = new ResizeObserver(resize); ro.observe(bookEl);
    addEventListener("scroll", schedule, { passive: true });
    resize();
    frame();
    section.classList.add("pp-live");
    cleanups.push(() => {
      ro.disconnect(); removeEventListener("scroll", schedule); cancelAnimationFrame(raf);
      scene.traverse((o) => { const m = o as THREE.Mesh; m.geometry?.dispose(); });
      pageTex.forEach((t) => t.dispose());
      renderer.dispose(); renderer.forceContextLoss();
    });
  }
}
