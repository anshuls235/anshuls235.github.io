import type { Content } from "../lib/types";
// 03 What I built: a baggage-claim belt that delivers three flagship case
// studies. Each case leads with its verified result and carries its own art,
// drawn in code from the real counts. Native scroll drives everything; the
// belt never traps the page, and the buttons jump between cases.
const esc = (s: string | null | undefined) => (s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = { ink: "#090e12", ink2: "#0f181d", slate: "#263d44", slate2: "#1b2c32", teal: "#70ffdf", bone: "#e9e4d8", bone2: "#b7b3a8", bone3: "#6f716c" };
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

interface Case { slug: string; result: string; resultLine: string; caveat: string; art: (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void; label: string }

const CASES: Case[] = [
  {
    slug: "automall-ai-search", label: "Concept art drawn from the real routing shares. The query is illustrative.",
    result: "AED 1.99M", resultLine: "in attributed invoiced sales from about 322,000 searches, for roughly US$195 of LLM spend.",
    caveat: "Last-touch attribution checked against SAP billing documents, as of 3 Nov 2026. Not proof of causation.",
    art: drawSearch,
  },
  {
    slug: "real-time-lead-scoring", label: "Each dot is one of the 2,006 pilot leads. Counts are real; positions are illustrative.",
    result: "45%", resultLine: "of all sales opportunities came from the 16% of leads the model scored highest, with no qualifying call.",
    caveat: "Lexus pilot, 14 Sep to 21 Oct 2026. First results; too early to see the effect on sales.",
    art: drawScoring,
  },
  {
    slug: "automall-conversational-ai", label: "Each square is one of the 1,054 leads. Counts are real; the chat is abstract.",
    result: "AED 1.33M", resultLine: "in attributed invoiced sales from a WhatsApp assistant whose leads matched real CRM records 92% of the time.",
    caveat: "Attribution by lead match, checked against SAP billing documents, as of 3 Nov 2026. Not proof of causation.",
    art: drawChat,
  },
];

export function mountWork(section: HTMLElement, content: Content) {
  const bySlug = Object.fromEntries(content.projects.map((p) => [p.slug, p]));
  section.innerHTML = `
    <div class="belt-stage">
      <header class="belt-head">
        <p class="eyebrow" id="work-h">03 · What I built</p>
        <p class="belt-sign"><span>Baggage claim</span> <b>DXB</b> <span class="belt-count" aria-live="polite">1 of 3</span></p>
      </header>
      <div class="belt-track">${CASES.map((c, i) => {
        const p = bySlug[c.slug];
        return `<article class="case" data-i="${i}" aria-labelledby="case-${i}">
          <div class="case-copy">
            <p class="case-tag"><span>${esc(p.organization)}</span><span>${esc(p.category)}</span></p>
            <p class="case-result"><strong>${esc(c.result)}</strong> ${esc(c.resultLine)}</p>
            <h3 id="case-${i}">${esc(p.title)}</h3>
            <p class="case-sum">${esc((p.problem ?? "").split(". ")[0])}.</p>
            <p class="case-caveat">${esc(c.caveat)}</p>
            <ul class="case-tech">${p.technologies.slice(0, 5).map((t: string) => `<li>${esc(t)}</li>`).join("")}</ul>
          </div>
          <figure class="case-art"><canvas aria-hidden="true"></canvas><figcaption>${esc(c.label)}</figcaption></figure>
        </article>`;
      }).join("")}</div>
      <div class="belt" aria-hidden="true"><div class="belt-slats"></div></div>
      <nav class="belt-nav" aria-label="Case studies">
        <button type="button" data-step="-1" aria-label="Previous case study">←</button>
        ${CASES.map((_, i) => `<button type="button" class="belt-dot" data-go="${i}" aria-label="Case ${i + 1}: ${esc(bySlug[CASES[i].slug].title)}"></button>`).join("")}
        <button type="button" data-step="1" aria-label="Next case study">→</button>
      </nav>
    </div>`;
  const track = section.querySelector<HTMLElement>(".belt-track")!;
  const slats = section.querySelector<HTMLElement>(".belt-slats")!;
  const count = section.querySelector<HTMLElement>(".belt-count")!;
  const dots = [...section.querySelectorAll<HTMLButtonElement>(".belt-dot")];
  const cases = [...section.querySelectorAll<HTMLElement>(".case")];
  const canvases = cases.map((c) => c.querySelector("canvas")!);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sizes = canvases.map(() => ({ w: 1, h: 1 }));
  const N = CASES.length;
  // Each case gets a slot of scroll: arrive, hold while the art plays, leave.
  const slot = (P: number) => P * N;
  let last = -1, current = 0, raf = 0;
  const progress = () => { const r = section.getBoundingClientRect(); return Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight))); };
  const frame = (force = false) => {
    raf = 0;
    const P = progress(); if (P === last && !force) return; last = P;
    const s = slot(P);
    // belt position: hold each case for the middle 70% of its slot
    let x = 0;
    for (let i = 1; i < N; i++) x += ss(i - 0.16, i + 0.16, s);
    track.style.transform = `translate3d(${(-x * 100).toFixed(3)}%, 0, 0)`;
    slats.style.transform = `translate3d(${(-(x * 37) % 1 * 64).toFixed(1)}px, 0, 0)`;
    const idx = Math.min(N - 1, Math.round(x));
    if (idx !== current) { current = idx; count.textContent = `${idx + 1} of ${N}`; }
    dots.forEach((d, i) => d.setAttribute("aria-current", i === idx ? "true" : "false"));
    cases.forEach((c, i) => c.toggleAttribute("inert", i !== idx));
    canvases.forEach((cv, i) => {
      const t = ss(i - 0.05, i + 0.75, s);
      if (Math.abs(i - x) > 1.05) return;
      const g = cv.getContext("2d")!; const { w, h } = sizes[i];
      g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      CASES[i].art(g, w, h, t);
    });
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => frame()); };
  const ro = new ResizeObserver(() => {
    canvases.forEach((cv, i) => { const r = cv.getBoundingClientRect(); sizes[i] = { w: r.width, h: r.height }; cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr); });
    frame(true);
  });
  canvases.forEach((c) => ro.observe(c));
  // Jump to the moment a case's art has finished playing.
  const go = (i: number) => {
    i = Math.max(0, Math.min(N - 1, i));
    const top = section.getBoundingClientRect().top + scrollY;
    const y = top + ((i + 0.62) / N) * (section.offsetHeight - innerHeight);
    scrollTo({ top: y, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  };
  section.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) => b.addEventListener("click", () => go(current + +b.dataset.step!)));
  dots.forEach((d) => d.addEventListener("click", () => go(+d.dataset.go!)));
  window.addEventListener("scroll", schedule, { passive: true });
  frame(true);
}

/* —— Art 1: a bilingual query split into filters, routed by the cheapest path that can answer it */
function drawSearch(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const pad = Math.max(16, w * 0.05);
  g.font = `500 ${Math.max(12, Math.min(16, w / 34))}px Inter, sans-serif`;
  // query pill
  const q = "7-seat hybrid SUV under AED 120k, with a sunroof";
  const typed = Math.round(q.length * ss(0.0, 0.22, t));
  const pillY = h * 0.08, pillH = Math.max(36, h * 0.085);
  g.fillStyle = C.ink2; g.strokeStyle = "rgba(112,255,223,.35)"; g.lineWidth = 1;
  rr(g, pad, pillY, w - pad * 2, pillH, pillH / 2); g.fill(); g.stroke();
  g.fillStyle = C.bone; g.textBaseline = "middle";
  g.fillText(q.slice(0, typed) + (typed < q.length ? "▍" : ""), pad + 18, pillY + pillH / 2);
  g.fillStyle = C.bone3; g.font = `500 10px "JetBrains Mono", monospace`; g.textAlign = "right";
  g.fillText("EN · AR", w - pad - 18, pillY + pillH / 2); g.textAlign = "left";
  // chips
  const chips = ["7 seats", "Hybrid", "SUV", "≤ AED 120k", "Sunroof"];
  const chipY = pillY + pillH + h * 0.07; const ct = ss(0.18, 0.36, t);
  g.font = `500 ${Math.max(11, Math.min(14, w / 40))}px Inter, sans-serif`;
  const widths = chips.map((c) => g.measureText(c).width + 26);
  const total = widths.reduce((a, b) => a + b, 0) + 8 * (chips.length - 1);
  let cx = (w - Math.min(total, w - pad * 2)) / 2; const sc = Math.min(1, (w - pad * 2) / total);
  const chipCenters: number[] = [];
  chips.forEach((c, i) => {
    const cw = widths[i] * sc; const sx = lerp(pad + 18 + i * 40, cx, ct); const sy = lerp(pillY + pillH / 2 - 14, chipY, ct);
    g.globalAlpha = ss(0.18 + i * 0.02, 0.3 + i * 0.02, t);
    g.fillStyle = C.slate; rr(g, sx, sy, cw, 28, 14); g.fill();
    g.fillStyle = C.bone; g.fillText(c, sx + 13 * sc, sy + 14);
    chipCenters.push(sx + cw / 2); cx += cw + 8 * sc;
  });
  g.globalAlpha = 1;
  // routes
  const routes = [{ name: "Database", share: 0.52, col: C.bone }, { name: "Cache", share: 0.2, col: C.bone2 }, { name: "LLM", share: 0.28, col: C.teal }];
  const rt = ss(0.34, 0.6, t);
  const top = chipY + 40, bot = h * 0.66; const mid = w / 2;
  const nodeX = [w * 0.2, w * 0.5, w * 0.8];
  routes.forEach((r, i) => {
    const lw = 2 + r.share * 26;
    g.strokeStyle = r.col; g.globalAlpha = 0.22 + 0.5 * rt; g.lineWidth = lw * rt + 1; g.lineCap = "round";
    g.beginPath(); g.moveTo(mid, top); g.bezierCurveTo(mid, lerp(top, bot, 0.5), nodeX[i], lerp(top, bot, 0.45), nodeX[i], lerp(top, bot, rt)); g.stroke();
    // packets: deterministic along the curve, count by share
    g.globalAlpha = 1; g.fillStyle = r.col;
    const n = Math.round(r.share * 22);
    for (let k = 0; k < n; k++) {
      const u = ((k / n + t * 2.2) % 1) * rt;
      const x = bez(mid, mid, nodeX[i], nodeX[i], u), y = bez(top, lerp(top, bot, 0.5), lerp(top, bot, 0.45), lerp(top, bot, 1), u);
      if (rt > 0.05) { g.beginPath(); g.arc(x, y, 2.2, 0, Math.PI * 2); g.fill(); }
    }
    g.globalAlpha = ss(0.5, 0.62, t);
    g.font = `400 ${Math.max(22, Math.min(40, w / 14))}px "Instrument Serif", serif`; g.textAlign = "center";
    g.fillStyle = r.col; g.fillText(`${Math.round(r.share * 100)}%`, nodeX[i], bot + 22);
    g.font = `500 10px "JetBrains Mono", monospace`; g.fillStyle = C.bone2; g.fillText(r.name.toUpperCase(), nodeX[i], bot + 48);
    g.textAlign = "left"; g.globalAlpha = 1;
  });
  // results grid
  const gt = ss(0.62, 0.95, t);
  const cols = w < 420 ? 6 : 9, rows = 2, gy = bot + 70, gw = (w - pad * 2 - (cols - 1) * 8) / cols, gh = Math.min(gw * 0.62, (h - gy - 8) / rows - 8);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const k = r * cols + c; const a = ss(k / (cols * rows) * 0.7, k / (cols * rows) * 0.7 + 0.3, gt); if (a <= 0 || gh < 10) continue;
    const x = pad + c * (gw + 8), y = gy + r * (gh + 8) + (1 - a) * 10;
    g.globalAlpha = a; g.fillStyle = C.slate2; rr(g, x, y, gw, gh, 6); g.fill();
    car(g, x + gw * 0.12, y + gh * 0.3, gw * 0.76, gh * 0.5, k % 3 === 1 ? C.teal : C.bone2);
  }
  g.globalAlpha = 1;
}

/* —— Art 2: 2,006 leads, ranked; the top 321 go straight to a sales executive */
const LEADS = (() => { const r = rng(42); const a = Array.from({ length: 2006 }, (_, i) => ({ i, s: Math.pow(r(), 1.6), x: r(), y: r(), o: false, rank: 0 }));
  const sorted = [...a].sort((p, q) => q.s - p.s); sorted.forEach((d, k) => (d.rank = k));
  const r2 = rng(7); const top = sorted.slice(0, 321), rest = sorted.slice(321);
  shuffle(top, r2).slice(0, 74).forEach((d) => (d.o = true)); shuffle(rest, r2).slice(0, 91).forEach((d) => (d.o = true));
  return a; })();
function drawScoring(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const pad = Math.max(14, w * 0.04);
  const sortT = ss(0.12, 0.45, t), sendT = ss(0.48, 0.72, t), oppT = ss(0.72, 0.95, t);
  const narrow = w < 480;
  const areaW = narrow ? w - pad * 2 : w * 0.64, areaH = narrow ? h * 0.5 : h * 0.72, ax = pad, ay = pad + 10;
  const cols = narrow ? 46 : 62; const cell = Math.min(areaW / cols, areaH / Math.ceil(2006 / cols));
  const exX = narrow ? pad : w * 0.72, exY = narrow ? ay + areaH + 46 : ay + 26, exW = narrow ? w - pad * 2 : w * 0.28 - pad, exH = narrow ? h * 0.15 : areaH * 0.62;
  const exCols = Math.max(8, Math.floor(exW / (cell * 1.25)));
  g.font = `500 10px "JetBrains Mono", monospace`; g.fillStyle = C.bone3;
  g.fillText(sortT < 0.5 ? "2,006 DIGITAL LEADS" : "RANKED BY SCORE  →", ax, ay - 2);
  g.globalAlpha = ss(0.45, 0.55, t); g.fillText("SALES EXECUTIVE", exX, exY - 10);
  g.strokeStyle = "rgba(112,255,223,.4)"; g.lineWidth = 1; rr(g, exX - 6, exY - 2, exW + 6, exH, 8); g.stroke(); g.globalAlpha = 1;
  for (const d of LEADS) {
    const rank = d.rank; const top = rank < 321;
    const sx = ax + d.x * areaW, sy = ay + 6 + d.y * (areaH - 6);
    const col = rank % cols, row = Math.floor(rank / cols);
    let x = lerp(sx, ax + col * cell, sortT), y = lerp(sy, ay + 6 + row * cell, sortT);
    if (top) { const ec = rank % exCols, er = Math.floor(rank / exCols); x = lerp(x, exX + ec * cell * 1.25, sendT); y = lerp(y, exY + 8 + er * cell * 1.25, sendT); }
    const r = Math.max(0.9, cell * 0.34);
    let fill = top ? (sortT > 0.3 ? C.teal : C.bone2) : C.bone3;
    g.globalAlpha = top ? 1 : lerp(0.7, 0.45, sendT);
    if (d.o && oppT > 0) { g.globalAlpha = 1; fill = top ? C.teal : C.bone; g.strokeStyle = fill; g.lineWidth = 1; g.beginPath(); g.arc(x, y, r + 2.2 * oppT, 0, Math.PI * 2); g.stroke(); }
    g.fillStyle = fill; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.globalAlpha = 1;
  // opportunity bar
  const by = h - pad - 34, bw = w - pad * 2; const a = oppT;
  if (a > 0) {
    g.globalAlpha = a; g.font = `500 10px "JetBrains Mono", monospace`; g.fillStyle = C.bone2;
    g.fillText("165 SALES OPPORTUNITIES", pad, by - 8);
    g.fillStyle = C.teal; g.fillRect(pad, by, bw * (74 / 165) * a, 10);
    g.fillStyle = C.bone3; g.fillRect(pad + bw * (74 / 165) * a + 3, by, bw * (91 / 165) * a - 3, 10);
    g.fillStyle = C.teal; g.fillText("74 FROM THE TOP 16%", pad, by + 26);
    g.fillStyle = C.bone2; g.textAlign = "right"; g.fillText("91 FROM PHONE-QUALIFIED LEADS", w - pad, by + 26); g.textAlign = "left"; g.globalAlpha = 1;
  }
}

/* —— Art 3: conversations become 1,054 leads; 974 snap into the CRM */
const KINDS: [string, number, string][] = [["Sell", 416, C.bone], ["Buy, hot", 370, C.teal], ["Test drive", 203, C.bone2], ["Buy, cold", 65, "#5f7f86"]];
const CHAT = (() => { const r = rng(11); const out: { k: number; m: boolean }[] = []; KINDS.forEach(([, n], k) => { for (let i = 0; i < n; i++) out.push({ k, m: false }); }); shuffle(out, r).slice(0, 974).forEach((d) => (d.m = true)); return out; })();
function drawChat(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const pad = Math.max(14, w * 0.04); const narrow = w < 480;
  // phone with abstract chat
  const phW = narrow ? w * 0.34 : w * 0.22, phH = narrow ? h * 0.42 : h * 0.78, phX = pad, phY = (narrow ? pad : (h - phH) / 2);
  g.fillStyle = C.ink2; g.strokeStyle = "rgba(233,228,216,.18)"; g.lineWidth = 1.2; rr(g, phX, phY, phW, phH, 18); g.fill(); g.stroke();
  g.save(); rr(g, phX + 6, phY + 22, phW - 12, phH - 34, 10); g.clip();
  const r = rng(3); const off = t * phH * 1.6;
  for (let i = 0; i < 30; i++) {
    const me = r() > 0.5; const bw = (0.35 + r() * 0.4) * (phW - 24); const bh = 12 + r() * 16; const y = phY + phH - 20 - i * 30 + off;
    if (y < phY - 40 || y > phY + phH) continue;
    g.fillStyle = me ? C.slate : "rgba(233,228,216,.14)"; rr(g, me ? phX + phW - 12 - bw : phX + 12, y, bw, bh, 8); g.fill();
  }
  g.restore();
  g.font = `500 10px "JetBrains Mono", monospace`; g.fillStyle = C.bone3; g.fillText("9,247 SESSIONS", phX, phY + phH + 18);
  // lead grid
  const lt = ss(0.15, 0.5, t), mt = ss(0.52, 0.85, t);
  const gx = narrow ? pad : phX + phW + w * 0.06, gy = narrow ? phY + phH + 40 : phY + 20;
  const gw = narrow ? (w - pad * 2) * 0.55 : w * 0.34, cols = narrow ? 30 : 34; const cell = gw / cols;
  const crmX = narrow ? gx + gw + w * 0.06 : w - pad - w * 0.2, crmW = narrow ? w - pad - crmX : w * 0.2, crmCols = Math.max(10, Math.floor(crmW / cell));
  g.fillStyle = C.bone3; g.fillText("1,054 LEADS", gx, gy - 10);
  g.globalAlpha = ss(0.45, 0.55, t); g.fillText("SAP C4C", crmX, gy - 10);
  g.strokeStyle = "rgba(112,255,223,.4)"; rr(g, crmX - 5, gy - 4, crmW + 8, Math.ceil(974 / crmCols) * cell + 10, 6); g.stroke(); g.globalAlpha = 1;
  let mi = 0;
  CHAT.forEach((d, i) => {
    const a = ss(i / 1054 * 0.8, i / 1054 * 0.8 + 0.2, lt); if (a <= 0) return;
    const sx = phX + phW * 0.5, sy = phY + phH * 0.5;
    let x = lerp(sx, gx + (i % cols) * cell, a), y = lerp(sy, gy + Math.floor(i / cols) * cell, a);
    if (d.m) { const k = mi++; const b = ss((k / 974) * 0.6, (k / 974) * 0.6 + 0.4, mt); x = lerp(x, crmX + (k % crmCols) * cell, b); y = lerp(y, gy + 3 + Math.floor(k / crmCols) * cell, b); }
    g.globalAlpha = d.m ? 1 : lerp(1, 0.55, mt);
    g.fillStyle = d.m || mt < 0.5 ? KINDS[d.k][2] : C.bone3; g.fillRect(x, y, cell - 1.2, cell - 1.2);
  });
  g.globalAlpha = 1;
  // legend
  const ly = narrow ? h - pad - 8 : h - pad - 6; let lx = narrow ? pad : gx;
  g.font = `500 10px "JetBrains Mono", monospace`;
  for (const [name, n, col] of KINDS) { g.fillStyle = col; g.fillRect(lx, ly - 8, 8, 8); g.fillStyle = C.bone2; const s = `${name.toUpperCase()} ${n}`; g.fillText(s, lx + 12, ly); lx += g.measureText(s).width + 26; }
  g.globalAlpha = mt; g.fillStyle = C.teal; g.textAlign = "right"; g.fillText("974 MATCHED · 92%", narrow ? w - pad : crmX + crmW, narrow ? ly - 20 : gy + Math.ceil(974 / crmCols) * cell + 26); g.textAlign = "left"; g.globalAlpha = 1;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { if (w <= 0 || h <= 0) { g.beginPath(); return; } g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); }
function bez(a: number, b: number, c: number, d: number, t: number) { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; }
function shuffle<T>(a: T[], r: () => number) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function car(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath();
  g.moveTo(x, y + h * 0.8); g.lineTo(x, y + h * 0.5); g.lineTo(x + w * 0.22, y + h * 0.42); g.lineTo(x + w * 0.36, y + h * 0.1); g.lineTo(x + w * 0.72, y + h * 0.1); g.lineTo(x + w * 0.86, y + h * 0.45); g.lineTo(x + w, y + h * 0.52); g.lineTo(x + w, y + h * 0.8); g.closePath(); g.stroke();
  for (const cx of [0.24, 0.78]) { g.beginPath(); g.arc(x + w * cx, y + h * 0.82, h * 0.15, 0, Math.PI * 2); g.stroke(); }
}
