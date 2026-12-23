// The flight deck's live displays, painted on canvases: a horizon, the
// BLR to DEL to DXB route, the engines and a page for the systems he builds.
import * as THREE from "three";

const TEAL = "#70ffdf", BONE = "#e9e4d8", AMBER = "#ffbf5a", MAGENTA = "#ff6ad5";

export function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
const mono = (px: number, weight = 600) => `${weight} ${px}px "JetBrains Mono", ui-monospace, monospace`;

export function drawPFD(g: CanvasRenderingContext2D, w: number, h: number) {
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

export function drawND(g: CanvasRenderingContext2D, w: number, h: number) {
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

export function drawEICAS(g: CanvasRenderingContext2D, w: number, h: number) {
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


/** The sixth display: his own stack drawn like an aircraft system page. */
export function drawSYS(g: CanvasRenderingContext2D, w: number, h: number) {
  g.fillStyle = "#05090b"; g.fillRect(0, 0, w, h);
  g.font = mono(20); g.textAlign = "center"; g.fillStyle = BONE; g.fillText("SYSTEMS", w / 2, 38);
  const box = (x: number, y: number, t: string, on = true) => {
    g.strokeStyle = on ? "#6bffb0" : "rgba(233,228,216,.6)"; g.lineWidth = 3; g.beginPath(); g.roundRect(x - 62, y - 24, 124, 48, 8); g.stroke();
    g.fillStyle = on ? "#6bffb0" : BONE; g.font = mono(20); g.fillText(t, x, y + 7);
  };
  g.strokeStyle = "#6bffb0"; g.lineWidth = 3; g.beginPath();
  for (const [x0, y0, x1, y1] of [[110, 130, 256, 214], [256, 130, 256, 214], [402, 130, 256, 214], [256, 262, 256, 326], [256, 374, 256, 422]]) { g.moveTo(x0, y0); g.lineTo(x1, y1); }
  g.stroke();
  box(110, 106, "DATA"); box(256, 106, "RAG"); box(402, 106, "TOOLS"); box(256, 238, "LLM"); box(256, 350, "AGENT"); box(256, 446, "PEOPLE", false);
}
