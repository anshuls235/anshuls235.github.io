import type { Content } from "../lib/types";
// The six pages of the travel record, drawn on canvas from published content,
// plus the same content as HTML for each spread.
import type { Spread } from "./passport";
const esc = (s: string | null | undefined) => (s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const PW = 1024, PH = Math.round(1024 * 1.73 / 1.22);
const INK = "#21353b", SOFT = "#7c8580", TEAL = "#167a68", PAPER = "#ede6d5";

async function fonts() {
  await Promise.all(['400 40px "Instrument Serif"', 'italic 400 40px "Instrument Serif"', '500 20px "JetBrains Mono"', '600 20px "JetBrains Mono"', '500 20px Inter'].map((f) => document.fonts.load(f).catch(() => null)));
}
function page(n: number, header = true) {
  const c = document.createElement("canvas"); c.width = PW; c.height = PH; const g = c.getContext("2d")!;
  g.fillStyle = PAPER; g.fillRect(0, 0, PW, PH);
  // security-style background: a custom rosette and fine wave lines, drawn for this record only
  g.save(); g.globalAlpha = 0.16; g.strokeStyle = "#6fa79b"; g.lineWidth = 1.1;
  for (let k = 0; k < 46; k++) { g.beginPath(); for (let x = 0; x <= PW; x += 8) { const y = 120 + k * 30 + Math.sin(x / 70 + k * 0.5) * 10 + Math.sin(x / 23 + k) * 3; if (x) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  g.translate(PW / 2, PH * 0.55); g.globalAlpha = 0.12; g.strokeStyle = "#3f7d86";
  for (let k = 0; k < 36; k++) { g.beginPath(); for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.02) { const r = 300 + 40 * Math.sin(a * 9 + k * 0.17) + 18 * Math.sin(a * 23); const x = Math.cos(a + k * 0.0872) * r, y = Math.sin(a + k * 0.0872) * r * 0.86; if (a) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); }
  g.restore();
  // gutter shading toward the spine
  if (header) {
    g.fillStyle = SOFT; g.font = '500 20px "JetBrains Mono"'; g.textAlign = "left"; g.fillText("TRAVEL RECORD · ANSHUL SHARMA", 70, 78); g.textAlign = "right"; g.fillText(String(n).padStart(2, "0"), PW - 70, 78); g.textAlign = "left";
    g.fillStyle = "rgba(33,53,59,.18)"; g.fillRect(70, 96, PW - 140, 2);
  }
  return [c, g] as const;
}
function label(g: CanvasRenderingContext2D, x: number, y: number, l: string, v: string, size = 44) {
  g.fillStyle = SOFT; g.font = '500 19px "JetBrains Mono"'; g.fillText(l.toUpperCase(), x, y);
  g.fillStyle = INK; g.font = `400 ${size}px "Instrument Serif"`; g.fillText(v, x, y + size * 1.05);
}
function wrap(g: CanvasRenderingContext2D, text: string, x: number, y: number, max: number, lh: number) {
  const words = text.split(" "); let line = "";
  for (const w of words) { if (g.measureText(line + w).width > max && line) { g.fillText(line.trim(), x, y); y += lh; line = ""; } line += w + " "; }
  g.fillText(line.trim(), x, y); return y + lh;
}
function stamp(g: CanvasRenderingContext2D, x: number, y: number, rot: number, color: string, code: string, city: string, date: string, note: string, shape: "rect" | "oval") {
  g.save(); g.translate(x, y); g.rotate(rot); g.strokeStyle = color; g.fillStyle = color; g.globalAlpha = 0.82; g.lineWidth = 5;
  if (shape === "rect") { g.beginPath(); g.roundRect(-190, -120, 380, 240, 18); g.stroke(); g.lineWidth = 2; g.beginPath(); g.roundRect(-176, -106, 352, 212, 12); g.stroke(); }
  else { g.beginPath(); g.ellipse(0, 0, 210, 140, 0, 0, Math.PI * 2); g.stroke(); g.lineWidth = 2; g.beginPath(); g.ellipse(0, 0, 192, 122, 0, 0, Math.PI * 2); g.stroke(); }
  g.textAlign = "center"; g.font = '600 24px "JetBrains Mono"'; g.fillText(`DEPARTED FOR ${city.toUpperCase()}`, 0, -58);
  g.font = '400 92px "Instrument Serif"'; g.fillText(code, 0, 26);
  g.font = '600 26px "JetBrains Mono"'; g.fillText(date, 0, 70); g.font = '500 18px "JetBrains Mono"'; g.fillText(note, 0, 100);
  g.restore();
}

export async function buildPages(content: Content, base: string) {
  await fonts();
  const p = content.profile[0], edu = content.education[0], certs = content.certifications;
  const img = new Image(); img.src = `${base}assets/portrait-small.webp`; await img.decode().catch(() => null);
  const out: HTMLCanvasElement[] = [];
  { // 0: inside cover
    const [c, g] = page(0, false); g.fillStyle = "#2a4349"; g.fillRect(0, 0, PW, PH);
    g.globalAlpha = 0.08; g.strokeStyle = "#cfc6b0"; for (let k = 0; k < 60; k++) { g.beginPath(); g.arc(PW / 2, PH / 2, 20 + k * 11, 0, Math.PI * 2); g.stroke(); } g.globalAlpha = 1;
    g.fillStyle = "#d7cfba"; g.textAlign = "center"; g.font = 'italic 400 64px "Instrument Serif"';
    wrap(g, "Every move here was for the work: the next problem worth solving.", PW / 2, PH * 0.42, PW - 220, 76);
    g.font = '500 20px "JetBrains Mono"'; g.fillText("A PERSONAL RECORD · NOT A TRAVEL DOCUMENT", PW / 2, PH - 90); out.push(c);
  }
  { // 1: holder page
    const [c, g] = page(1);
    g.fillStyle = INK; g.font = '400 66px "Instrument Serif"'; g.fillText("Holder", 70, 190);
    const ix = 70, iy = 240, iw = 330, ih = 420;
    g.save(); g.beginPath(); g.roundRect(ix, iy, iw, ih, 10); g.clip();
    if (img.naturalWidth) { g.filter = "grayscale(1) contrast(1.08)"; const s = Math.max(iw / img.naturalWidth, ih / img.naturalHeight); g.drawImage(img, ix + (iw - img.naturalWidth * s) / 2, iy, img.naturalWidth * s, img.naturalHeight * s); g.filter = "none"; }
    g.globalCompositeOperation = "multiply"; g.fillStyle = "#c9d8d2"; g.fillRect(ix, iy, iw, ih); g.restore();
    label(g, 450, 280, "Name", p.name, 54);
    label(g, 450, 400, "Occupation", p.title, 40);
    label(g, 450, 510, "Home base", p.location, 40);
    label(g, 450, 620, "Record opened", "August 2015", 40);
    label(g, 70, 760, "Current focus", p.current_focus, 40);
    g.fillStyle = INK; g.font = '400 30px Inter';
    wrap(g, p.introduction, 70, 900, PW - 140, 44);
    g.fillStyle = TEAL; g.font = '600 22px "JetBrains Mono"'; g.fillText("BLR → DEL → DXB", 70, PH - 110);
    g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(PW - 380, PH - 120); g.bezierCurveTo(PW - 330, PH - 170, PW - 290, PH - 90, PW - 230, PH - 140); g.bezierCurveTo(PW - 190, PH - 170, PW - 170, PH - 110, PW - 90, PH - 130); g.stroke();
    g.fillStyle = SOFT; g.font = '500 17px "JetBrains Mono"'; g.fillText("HOLDER'S MARK", PW - 380, PH - 80); out.push(c);
  }
  { // 2: education
    const [c, g] = page(2);
    g.fillStyle = INK; g.font = '400 66px "Instrument Serif"'; g.fillText("Education", 70, 190);
    label(g, 70, 290, "Institution", edu.institution, 52);
    label(g, 70, 420, "Degree", edu.degree.replace(" · ", ", "), 42);
    label(g, 70, 540, "Years", `${edu.start_year} to ${edu.end_year}`, 42);
    stamp(g, PW / 2 + 40, 960, -0.12, "#6e4f3a", "DTU", "Delhi", "2011 to 2015", "WHERE THE ENGINEERING STARTED", "oval");
    out.push(c);
  }
  { // 3: certifications
    const [c, g] = page(3);
    g.fillStyle = INK; g.font = '400 66px "Instrument Serif"'; g.fillText("Visas for new fields", 70, 190);
    let y = 300;
    for (const cert of certs) { label(g, 70, y, `${cert.issuer} · ${(cert.issued_on ?? "").slice(0, 4)}`, cert.title, 50); y += 150; }
    // endorsement block
    g.save(); g.translate(PW / 2, 1010); g.rotate(0.06); g.strokeStyle = TEAL; g.fillStyle = TEAL; g.globalAlpha = 0.85; g.lineWidth = 5;
    g.beginPath(); g.roundRect(-330, -150, 660, 300, 6); g.stroke(); g.setLineDash([10, 8]); g.lineWidth = 2; g.beginPath(); g.roundRect(-312, -132, 624, 264, 4); g.stroke(); g.setLineDash([]);
    g.textAlign = "center"; g.font = '600 26px "JetBrains Mono"'; g.fillText("ENDORSED FOR", 0, -70); g.font = '400 70px "Instrument Serif"'; g.fillText("Machine learning", 0, 10);
    g.font = '600 24px "JetBrains Mono"'; g.fillText("2018 · 2019", 0, 70); g.restore();
    out.push(c);
  }
  { // 4: departures
    const [c, g] = page(4);
    g.fillStyle = INK; g.font = '400 66px "Instrument Serif"'; g.fillText("Departures", 70, 190);
    stamp(g, 320, 500, -0.16, "#2d5e78", "BLR", "Bengaluru", "AUG 2015", "SAP LABS INDIA", "rect");
    stamp(g, 640, 980, 0.1, "#6e4f3a", "DEL", "Delhi NCR", "AUG 2016", "SAP · S&P GLOBAL · GARTNER", "oval");
    out.push(c);
  }
  { // 5: the Dubai arrival mark
    const [c, g] = page(5);
    g.fillStyle = INK; g.font = '400 66px "Instrument Serif"'; g.fillText("Arrival", 70, 190);
    g.save(); g.translate(PW / 2, PH * 0.52); g.rotate(-0.07);
    g.strokeStyle = TEAL; g.fillStyle = TEAL; g.globalAlpha = 0.9;
    g.lineWidth = 8; g.beginPath(); g.arc(0, 0, 330, 0, Math.PI * 2); g.stroke();
    g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 300, 0, Math.PI * 2); g.stroke(); g.beginPath(); g.arc(0, 0, 214, 0, Math.PI * 2); g.stroke();
    // ring text
    const ring = "ARRIVED · DUBAI · UNITED ARAB EMIRATES · ARRIVED · DUBAI · UNITED ARAB EMIRATES · ";
    g.font = '600 30px "JetBrains Mono"'; g.textAlign = "center";
    for (let i = 0; i < ring.length; i++) { const a = (i / ring.length) * Math.PI * 2 - Math.PI / 2; g.save(); g.rotate(a + Math.PI / 2); g.fillText(ring[i], 0, -246); g.restore(); }
    // skyline and a landing plane
    g.lineWidth = 4; g.beginPath(); g.moveTo(-150, 100);
    const sky: [number, number][] = [[-150, 60], [-120, 60], [-120, 20], [-90, 20], [-90, 70], [-60, 70], [-60, -10], [-40, -10], [-40, 50], [-12, 50], [-6, -150], [0, -190], [6, -150], [12, 50], [40, 50], [40, 0], [70, 0], [70, 70], [100, 70], [100, 30], [130, 30], [130, 100]];
    for (const [x, y] of sky) g.lineTo(x, y); g.lineTo(150, 100); g.stroke();
    g.beginPath(); g.moveTo(-170, 110); g.lineTo(170, 110); g.stroke();
    g.font = '400 110px "Instrument Serif"'; g.fillText("DXB", 0, 186);
    g.font = '600 28px "JetBrains Mono"'; g.fillText("JUL 2025", 0, -122 - 90);
    g.restore();
    g.fillStyle = INK; g.font = '400 30px Inter'; g.textAlign = "left";
    wrap(g, "Al-Futtaim Automotive, then SAP as a Forward Deployed AI Engineer. Still here, building what comes next.", 70, PH - 210, PW - 140, 44);
    out.push(c);
  }
  return out;
}

export function spreads(content: Content): Spread[] {
  const p = content.profile[0], edu = content.education[0], certs = content.certifications;
  return [
    { left: "", right: "", html: `<p class="pp-closed">${esc(p.name)}'s travel record: where the work has taken me. Scroll, or use Next, to open it.</p>` },
    { left: "Inside cover", right: "Holder", html: `<div><h3>Holder</h3><p>${esc(p.name)}, ${esc(p.title)}. Home base ${esc(p.location)}. Current focus: ${esc(p.current_focus)}.</p></div>` },
    { left: "Education", right: "Certifications", html: `<div><h3>Education</h3><p><a href="${esc(edu.url)}" rel="noopener">${esc(edu.institution)}</a>, ${esc(edu.degree)}, ${edu.start_year} to ${edu.end_year}.</p></div><div><h3>Certifications</h3><ul>${certs.map((c) => `<li><a href="${esc(c.url)}" rel="noopener">${esc(c.issuer)} ${esc(c.title)}</a>, ${(c.issued_on ?? "").slice(0, 4)}</li>`).join("")}</ul></div>` },
    { left: "Departures", right: "Arrival", html: `<div><h3>Departures</h3><p>Bengaluru, August 2015. Delhi NCR, August 2016.</p></div><div><h3>Arrival</h3><p>Dubai, July 2025. Al-Futtaim Automotive, then SAP.</p></div>` },
  ];
}
