// 02 At the controls: the flight deck, built in code. Real depth (extruded,
// bevelled window frames, a glareshield and an instrument panel), low sun that
// comes through the glass and lands as window-shaped light on the panel (a
// shadow-casting light), and glass displays that power up as you settle in:
// a horizon, the BLR → DEL → DXB route on the nav display, engine gauges and
// the autopilot panel. Built in metres around the eye, then scaled into the
// film's scene (1 unit = 10 m). No third-party model and no real cockpit's
// layout or branding.
import * as THREE from "three";

const TEAL = "#70ffdf", BONE = "#e9e4d8", AMBER = "#ffbf5a", MAGENTA = "#ff6ad5";

function rounded(pts: [number, number][], r: number, path: THREE.Path) {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const p = pts[i], a = pts[(i + n - 1) % n], b = pts[(i + 1) % n];
    const da = Math.hypot(a[0] - p[0], a[1] - p[1]), db = Math.hypot(b[0] - p[0], b[1] - p[1]);
    const ra = Math.min(r, da / 2) / da, rb = Math.min(r, db / 2) / db;
    const s: [number, number] = [p[0] + (a[0] - p[0]) * ra, p[1] + (a[1] - p[1]) * ra];
    const e: [number, number] = [p[0] + (b[0] - p[0]) * rb, p[1] + (b[1] - p[1]) * rb];
    if (i === 0) path.moveTo(s[0], s[1]); else path.lineTo(s[0], s[1]);
    path.quadraticCurveTo(p[0], p[1], e[0], e[1]);
  }
  path.closePath();
  return path;
}
const frame = (outer: [number, number][], holes: [number, number][][]) => {
  const s = rounded(outer, 0.05, new THREE.Shape()) as THREE.Shape;
  for (const h of holes) s.holes.push(rounded(h, 0.07, new THREE.Path()));
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.014, bevelSize: 0.016, bevelSegments: 3, curveSegments: 8 });
};

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const mono = (px: number, weight = 600) => `${weight} ${px}px "JetBrains Mono", ui-monospace, monospace`;

function drawPFD(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#05090b"; g.fillRect(0, 0, w, h);
  g.save(); g.beginPath(); g.roundRect(54, 58, w - 108, h - 116, 18); g.clip();
  g.translate(w / 2, h / 2); g.rotate(-0.035);
  const sky = g.createLinearGradient(0, -h / 2, 0, 0); sky.addColorStop(0, "#1f6f9e"); sky.addColorStop(1, "#4aa6d6");
  g.fillStyle = sky; g.fillRect(-w, -h, w * 2, h + 10);
  g.fillStyle = "#7a5130"; g.fillRect(-w, 10, w * 2, h);
  g.strokeStyle = "#fff"; g.lineWidth = 3; g.beginPath(); g.moveTo(-w, 10); g.lineTo(w, 10); g.stroke();
  g.lineWidth = 2.5; g.font = mono(15); g.fillStyle = "#fff"; g.textAlign = "left";
  for (const d of [-20, -10, 10, 20]) { const y = 10 - d * 5.2; const l = Math.abs(d) === 10 ? 70 : 100; g.beginPath(); g.moveTo(-l / 2, y); g.lineTo(l / 2, y); g.stroke(); g.fillText(String(Math.abs(d)), l / 2 + 8, y + 5); }
  g.restore();
  // aircraft symbol
  g.strokeStyle = "#000"; g.lineWidth = 9; g.fillStyle = AMBER;
  const wing = (s: number) => { g.beginPath(); g.moveTo(w / 2 + s * 40, h / 2 + 8); g.lineTo(w / 2 + s * 110, h / 2 + 8); g.lineTo(w / 2 + s * 110, h / 2 + 18); g.lineTo(w / 2 + s * 52, h / 2 + 18); g.lineTo(w / 2 + s * 52, h / 2 + 34); g.lineTo(w / 2 + s * 40, h / 2 + 34); g.closePath(); g.stroke(); g.fill(); };
  wing(-1); wing(1);
  g.fillRect(w / 2 - 7, h / 2 + 4, 14, 14);
  // tapes
  g.fillStyle = "rgba(20,28,32,.92)"; g.fillRect(8, 70, 70, h - 140); g.fillRect(w - 78, 70, 70, h - 140);
  g.font = mono(18); g.fillStyle = "#fff"; g.textAlign = "center";
  for (let i = -3; i <= 3; i++) { g.fillText(String(280 + i * -10), 43, h / 2 + i * 44 + 6); g.fillText(String(36000 + i * -100).slice(0, 3), w - 43, h / 2 + i * 44 + 6); }
  g.strokeStyle = AMBER; g.lineWidth = 3; g.strokeRect(10, h / 2 - 18, 66, 34); g.strokeRect(w - 76, h / 2 - 18, 66, 34);
  // heading
  g.fillStyle = "rgba(20,28,32,.92)"; g.fillRect(110, h - 50, w - 220, 40);
  g.fillStyle = "#fff"; g.font = mono(17); for (let i = -2; i <= 2; i++) g.fillText(String(27 + i).padStart(2, "0"), w / 2 + i * 64, h - 22);
  g.fillStyle = TEAL; g.font = mono(16); g.fillText("CMD  LNAV  VNAV", w / 2, 36);
}

function drawND(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#05090b"; g.fillRect(0, 0, w, h);
  const cx = w / 2, cy = h * 0.86, R = h * 0.72;
  g.strokeStyle = "rgba(233,228,216,.75)"; g.lineWidth = 2.5;
  g.beginPath(); g.arc(cx, cy, R, Math.PI * 1.2, Math.PI * 1.8); g.stroke();
  g.lineWidth = 2;
  for (let a = -54; a <= 54; a += 6) { const r0 = a % 30 === 0 ? R - 22 : R - 12; const t = (a - 90) * Math.PI / 180; g.beginPath(); g.moveTo(cx + Math.cos(t) * r0, cy + Math.sin(t) * r0); g.lineTo(cx + Math.cos(t) * R, cy + Math.sin(t) * R); g.stroke(); }
  g.setLineDash([6, 8]); g.beginPath(); g.arc(cx, cy, R / 2, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); g.setLineDash([]);
  // route: BLR (behind), DEL, DXB ahead
  const pts: [string, number, number][] = [["BLR", cx + 40, cy + 6], ["DEL", cx - 70, cy - R * 0.45], ["DXB", cx + 30, cy - R * 0.9]];
  g.strokeStyle = MAGENTA; g.lineWidth = 4; g.beginPath(); pts.forEach(([, x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
  g.font = mono(20); g.textAlign = "left";
  for (const [n, x, y] of pts) {
    g.strokeStyle = n === "DXB" ? MAGENTA : BONE; g.lineWidth = 3;
    g.beginPath(); g.moveTo(x, y - 10); g.lineTo(x + 10, y); g.lineTo(x, y + 10); g.lineTo(x - 10, y); g.closePath(); g.stroke();
    g.fillStyle = n === "DXB" ? MAGENTA : BONE; g.fillText(n, x + 16, y + 7);
  }
  // own ship
  g.strokeStyle = "#fff"; g.lineWidth = 4; g.beginPath(); g.moveTo(cx, cy - 22); g.lineTo(cx - 14, cy + 14); g.moveTo(cx, cy - 22); g.lineTo(cx + 14, cy + 14); g.stroke();
  g.fillStyle = TEAL; g.font = mono(18); g.textAlign = "left"; g.fillText("GS 482  TAS 476", 18, 32);
  g.textAlign = "right"; g.fillStyle = MAGENTA; g.fillText("DXB", w - 18, 32); g.fillStyle = BONE; g.fillText("0412 Z", w - 18, 58);
  g.fillStyle = "#6bffb0"; g.font = mono(15); g.textAlign = "left"; g.fillText("WXR  TERR", 18, h - 18);
}

function drawEICAS(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#05090b"; g.fillRect(0, 0, w, h);
  const dial = (x: number, y: number, v: number, label: string) => {
    const r = 58, a0 = Math.PI * 0.75, a1 = a0 + Math.PI * 1.5 * v;
    g.strokeStyle = "rgba(233,228,216,.6)"; g.lineWidth = 4; g.beginPath(); g.arc(x, y, r, a0, Math.PI * 2.25); g.stroke();
    g.strokeStyle = "#ff5a3c"; g.beginPath(); g.arc(x, y, r, Math.PI * 2.1, Math.PI * 2.25); g.stroke();
    g.fillStyle = "rgba(112,255,223,.18)"; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r - 4, a0, a1); g.closePath(); g.fill();
    g.strokeStyle = TEAL; g.lineWidth = 4; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a1) * (r - 4), y + Math.sin(a1) * (r - 4)); g.stroke();
    g.fillStyle = "#fff"; g.font = mono(22); g.textAlign = "center"; g.fillText((v * 100).toFixed(1), x + 30, y + 44);
    g.fillStyle = "rgba(233,228,216,.7)"; g.font = mono(14); g.fillText(label, x, y - r - 12);
  };
  dial(w * 0.3, 120, 0.86, "N1"); dial(w * 0.7, 120, 0.86, "N1");
  dial(w * 0.3, 300, 0.71, "EGT"); dial(w * 0.7, 300, 0.71, "EGT");
  g.fillStyle = TEAL; g.font = mono(17); g.textAlign = "left";
  g.fillText("FUEL  18.4 T", 30, h - 70);
  g.fillStyle = "#6bffb0"; g.fillText("ALL SYSTEMS NORMAL", 30, h - 36);
}

function drawMCP(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#1a2226"; g.fillRect(0, 0, w, h);
  const cells: [string, string][] = [["SPD", "280"], ["HDG", "095"], ["ALT", "36000"], ["V/S", "+0000"]];
  const cw = w / cells.length;
  cells.forEach(([k, v], i) => {
    const x = i * cw;
    g.fillStyle = "rgba(233,228,216,.65)"; g.font = mono(17, 500); g.textAlign = "left"; g.fillText(k, x + 22, h / 2 + 6);
    g.fillStyle = "#07090a"; g.fillRect(x + 72, 16, cw - 130, h - 32);
    g.fillStyle = AMBER; g.font = mono(36, 700); g.textAlign = "center"; g.fillText(v, x + 72 + (cw - 130) / 2, h / 2 + 13);
    g.fillStyle = "#2a3438"; g.beginPath(); g.arc(x + cw - 30, h / 2, 14, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "rgba(255,255,255,.18)"; g.lineWidth = 2; g.stroke();
  });
}

export function buildCockpit() {
  const group = new THREE.Group();
  const deck = new THREE.Group(); // metres; the eye is at the origin, the captain's seat
  deck.position.z = 0.36; // the deck's centre line sits to the captain's right
  group.add(deck);

  const frameMat = new THREE.MeshStandardMaterial({ color: "#253034", roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide });
  const shellMat = new THREE.MeshStandardMaterial({ color: "#1b2327", roughness: 0.8, metalness: 0.05, side: THREE.DoubleSide });
  const matteMat = new THREE.MeshStandardMaterial({ color: "#1d2428", roughness: 0.95, metalness: 0 });
  const panelMat = new THREE.MeshStandardMaterial({ color: "#20292d", roughness: 0.75, metalness: 0.1 });
  const bezelMat = new THREE.MeshStandardMaterial({ color: "#0d1214", roughness: 0.5, metalness: 0.2 });
  const ledMat = new THREE.MeshBasicMaterial({ color: "#3fbfa6", transparent: true, opacity: 0.7 });
  const add = (m: THREE.Mesh, cast = true, receive = true) => { m.castShadow = cast; m.receiveShadow = receive; deck.add(m); return m; };

  // Windshield frame: two panes either side of the centre post, sloped back.
  const front = new THREE.Mesh(frame(
    [[-2.4, -1.4], [2.4, -1.4], [2.4, 1.7], [-2.4, 1.7]],
    [
      [[-0.88, -0.15], [-0.045, -0.19], [-0.045, 0.34], [-0.76, 0.42]],
      [[0.045, -0.19], [0.88, -0.15], [0.76, 0.42], [0.045, 0.34]],
    ],
  ), frameMat);
  front.geometry.rotateY(-Math.PI / 2);
  front.geometry.rotateZ(0.42);
  front.position.set(0.9, 0, 0);
  add(front);

  // Side walls with a sliding window and a rear quarter window.
  const sideGeo = frame(
    [[-1.9, -1.4], [0.92, -1.4], [0.92, 1.7], [-1.9, 1.7]],
    [
      [[0.06, -0.13], [0.74, -0.15], [0.66, 0.31], [0.08, 0.31]],
      [[-0.64, -0.08], [-0.08, -0.1], [-0.08, 0.26], [-0.6, 0.24]],
    ],
  );
  const left = add(new THREE.Mesh(sideGeo, frameMat));
  left.position.set(0, 0, -0.98); left.rotation.y = -0.13;
  const right = add(new THREE.Mesh(sideGeo, frameMat));
  right.position.set(0, 0, 0.98); right.rotation.y = 0.13; right.scale.z = -1;

  // Roof and the eyebrow over the windshield.
  const roof = add(new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.06, 2.6), shellMat));
  roof.position.set(-0.4, 0.62, 0);

  // Glareshield: a matte slab with a rounded lip, the autopilot panel on its face
  // and a teal light strip underneath.
  const glare = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 2.0), matteMat));
  glare.position.set(0.68, -0.09, 0);
  const lip = add(new THREE.Mesh(new THREE.CylinderGeometry(0.032, 0.032, 2.0, 20), matteMat));
  lip.rotation.x = Math.PI / 2; lip.position.set(0.43, -0.1, 0);
  const mcpTex = canvasTex(1024, 90, drawMCP);
  const mcpMat = new THREE.MeshBasicMaterial({ map: mcpTex, toneMapped: false });
  const mcp = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.052), mcpMat);
  mcp.geometry.rotateY(-Math.PI / 2);
  mcp.position.set(0.424, -0.16, 0);
  deck.add(mcp);
  const mcpBox = add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 2.0), matteMat));
  mcpBox.position.set(0.456, -0.155, 0);
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.002, 0.002, 1.2), ledMat);
  led.position.set(0.427, -0.195, 0);
  deck.add(led);

  // Instrument panel, tilted away, with five glass displays in bezels.
  const panel = add(new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 2.1), panelMat));
  panel.position.set(0.76, -0.52, 0); panel.rotation.z = -0.2;
  const screens: THREE.MeshBasicMaterial[] = [];
  const pfd = canvasTex(512, 512, drawPFD), nd = canvasTex(512, 512, drawND), eicas = canvasTex(512, 512, drawEICAS);
  const slots: [number, THREE.Texture][] = [[-0.62, pfd], [-0.34, nd], [0, eicas], [0.34, nd], [0.62, pfd]];
  for (const [z, tex] of slots) {
    const bezel = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.25, 0.25), bezelMat);
    bezel.position.set(-0.026, 0.07, z); bezel.castShadow = false; bezel.receiveShadow = true;
    panel.add(bezel);
    const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: 0x000000 });
    screens.push(m);
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.22), m);
    s.geometry.rotateY(-Math.PI / 2);
    s.position.set(-0.035, 0.07, z);
    panel.add(s);
  }

  // Centre pedestal with the thrust levers, for taller (phone) views.
  const ped = add(new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.34), panelMat));
  ped.position.set(0.25, -0.72, 0);
  for (const dz of [-0.06, 0.06]) {
    const lever = add(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, 0.03), frameMat));
    lever.position.set(0.22, -0.58, dz); lever.rotation.z = 0.35;
    const knob = add(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, 0.06), matteMat));
    knob.position.set(0.2, -0.52, dz);
  }

  // Faint glass: a cool sheen on each windshield pane.
  const sheen = canvasTex(256, 256, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, h);
    gr.addColorStop(0, "rgba(255,255,255,0)"); gr.addColorStop(0.42, "rgba(255,255,255,0)"); gr.addColorStop(0.5, "rgba(255,255,255,.55)"); gr.addColorStop(0.56, "rgba(255,255,255,0)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
  const glassMat = new THREE.MeshBasicMaterial({ map: sheen, transparent: true, opacity: 0.05, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  for (const s of [-1, 1]) {
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.6), glassMat);
    pane.geometry.rotateY(-Math.PI / 2); pane.geometry.rotateZ(0.42);
    pane.position.set(0.86, 0.08, s * 0.44);
    deck.add(pane);
  }

  group.scale.setScalar(0.1);

  // Low sun from the left and a little ahead, the same side as the film's sun,
  // so light falls through the glass in the shape of the windows.
  const light = new THREE.DirectionalLight("#ffd2a6", 0);
  light.castShadow = true;
  light.shadow.mapSize.set(1024, 1024);
  const sc = light.shadow.camera as THREE.OrthographicCamera;
  sc.left = -0.2; sc.right = 0.2; sc.top = 0.2; sc.bottom = -0.2; sc.near = 0.05; sc.far = 1.2;
  light.shadow.bias = -0.0004; light.shadow.normalBias = 0.0008;
  const sunDir = new THREE.Vector3(0.55, 0.62, -0.56).normalize();
  const fillLight = new THREE.PointLight("#9fd9e0", 0, 0.25, 2);
  fillLight.position.set(0.03, 0.01, 0.036);
  group.add(fillLight);

  const target = new THREE.Vector3();
  return {
    group,
    light,
    /** Place the deck at the eye (world units) and set how settled we are, 0..1. */
    update(eye: THREE.Vector3, power: number, on: boolean) {
      group.position.copy(eye);
      group.visible = on;
      light.intensity = on ? 5.5 : 0;
      fillLight.intensity = on ? 0.02 : 0;
      target.set(0.05, -0.04, 0.03).add(eye);
      light.target.position.copy(target);
      light.position.copy(target).addScaledVector(sunDir, 0.6);
      light.target.updateMatrixWorld();
      // Displays power up one after another as the camera settles.
      screens.forEach((m, i) => m.color.setScalar(Math.min(1, Math.max(0, power * 1.6 - i * 0.12))));
      mcpMat.color.setScalar(0.35 + 0.65 * Math.min(1, power * 1.4));
    },
  };
}
