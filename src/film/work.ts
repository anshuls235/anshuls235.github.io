// 03 What I built: a baggage-claim belt that delivers three flagship case
// studies, each as a suitcase. It rolls in, stops, and its lid turns over to
// show the verified result on the lining while the art, drawn in code from
// the real counts, plays in the base. Then it closes and rolls on. Native
// scroll drives everything; the belt never traps the page, and the buttons
// jump between cases.
import { goTo, progressOf, yAt } from "./scroll";
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const C = { ink: "#090e12", ink2: "#0f181d", slate: "#263d44", slate2: "#1b2c32", teal: "#70ffdf", bone: "#e9e4d8", bone2: "#b7b3a8", bone3: "#6f716c" };
function rng(seed: number) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }

type Art = (g: CanvasRenderingContext2D, w: number, h: number, t: number) => void;
const ART: Record<string, Art> = {
  "automall-ai-search": drawSearch,
  "real-time-lead-scoring": drawScoring,
  "automall-conversational-ai": drawChat,
};

/** Binds the belt that markup.ts rendered. Returns a function that unbinds it. */
export function bindWork(section: HTMLElement, still: () => boolean) {
  const track = section.querySelector<HTMLElement>(".belt-track")!;
  const slats = section.querySelector<HTMLElement>(".belt-top i")!;
  const count = section.querySelector<HTMLElement>(".belt-count")!;
  const dots = [...section.querySelectorAll<HTMLButtonElement>(".belt-dot")];
  const cases = [...section.querySelectorAll<HTMLElement>(".case")];
  const arts = cases.map((c) => ART[c.dataset.slug!] ?? (() => {}));
  const canvases = cases.map((c) => c.querySelector("canvas")!);
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const sizes = canvases.map(() => ({ w: 1, h: 1 }));
  const bags = cases.map((c) => c.querySelector<HTMLElement>(".bag")!);
  const N = cases.length;
  if (!N) return () => {};
  // One case's slot of scroll, k to k+1: it rolls in around k, opens, plays
  // its art, and closes again before the next one rolls in.
  const OPEN = [0.12, 0.28], PLAY = [0.28, 0.72], CLOSE = [0.8, 0.9], FIRST = [0.03, 0.18, 0.66];
  const openOf = (k: number, s: number) =>
    (k === 0 ? ss(FIRST[0], FIRST[1], s) : ss(k + OPEN[0], k + OPEN[1], s)) * (k < N - 1 ? 1 - ss(k + CLOSE[0], k + CLOSE[1], s) : 1);
  const artOf = (k: number, s: number) => (k === 0 ? ss(FIRST[1], FIRST[2], s) : ss(k + PLAY[0], k + PLAY[1], s));
  const lastOpen = cases.map(() => -1);
  // When the lining runs longer than the lid (on phones, and on wide but
  // short screens), scroll carries the text up while the case stands open
  // so every line gets read and the button below is never cut off.
  const reads = cases.map((c) => c.querySelector<HTMLElement>(".case-read"));
  const rolls = cases.map((c) => c.querySelector<HTMLElement>(".case-roll"));
  const over = cases.map(() => 0);
  const lastRead = cases.map(() => -1);
  const measure = () => cases.forEach((_, i) => {
    const r = reads[i], l = rolls[i];
    over[i] = r && l ? Math.max(0, l.scrollHeight - r.clientHeight + (r.clientHeight < l.scrollHeight - 1 ? 6 : 0)) : 0;
    lastRead[i] = -1;
    if (l && !over[i]) { l.style.transform = ""; r!.style.setProperty("--fade-top", "0px"); r!.style.setProperty("--fade-bot", "0px"); }
  });
  const READ = [0.32, 0.7], FIRST_READ = [0.2, 0.6];
  const readOf = (k: number, s: number) => (k === 0 ? ss(FIRST_READ[0], FIRST_READ[1], s) : ss(k + READ[0], k + READ[1], s));
  let last = -1, current = -1, raf = 0;
  const draw = (i: number, t: number) => {
    const g = canvases[i].getContext("2d")!; const { w, h } = sizes[i];
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    arts[i](g, w, h, t);
  };
  const frame = (force = false) => {
    raf = 0;
    if (still()) {
      // Reduced motion: every case stands open in the page with its finished art.
      track.style.transform = ""; slats.style.transform = "";
      rolls.forEach((l) => l && (l.style.transform = ""));
      cases.forEach((c, i) => { c.removeAttribute("inert"); c.setAttribute("data-open", ""); bags[i].style.removeProperty("--open"); bags[i].style.removeProperty("--up"); draw(i, 1); });
      return;
    }
    const P = progressOf(section); if (P === last && !force) return; last = P;
    // Each case gets a slot of scroll: arrive, hold while the art plays, leave.
    const s = P * N;
    let x = 0;
    for (let i = 1; i < N; i++) x += ss(i - 0.1, i + 0.1, s);
    track.style.transform = `translate3d(${(-x * 100).toFixed(3)}%, 0, 0)`;
    // The belt is one rendered tile (500 by 1030 pixels) that repeats; it
    // runs on in step with the cases.
    const tile = (slats.offsetHeight * 500) / 1030 || 64;
    slats.style.transform = `translate3d(${(-((x * track.offsetWidth) % tile)).toFixed(1)}px, 0, 0)`;
    cases.forEach((c, i) => {
      if (Math.abs(i - x) > 1.05 && lastOpen[i] === 0) return;
      const o = Math.abs(i - x) > 1.05 ? 0 : openOf(i, s);
      if (Math.abs(o - lastOpen[i]) < 0.0005) return;
      lastOpen[i] = o;
      bags[i].style.setProperty("--open", o.toFixed(4));
      bags[i].style.setProperty("--up", Math.sin(o * Math.PI).toFixed(4));
      c.toggleAttribute("data-open", o > 0.55);
    });
    cases.forEach((_, i) => {
      if (!over[i] || Math.abs(i - x) > 1.05) return;
      const r = readOf(i, s);
      if (Math.abs(r - lastRead[i]) < 0.0005) return;
      lastRead[i] = r;
      rolls[i]!.style.transform = `translate3d(0, ${(-r * over[i]).toFixed(1)}px, 0)`;
      reads[i]!.style.setProperty("--fade-top", r > 0.02 ? "18px" : "0px");
      reads[i]!.style.setProperty("--fade-bot", r < 0.98 ? "22px" : "0px");
    });
    const idx = Math.min(N - 1, Math.round(x));
    if (idx !== current) {
      current = idx; count.textContent = `${idx + 1} of ${N}`;
      dots.forEach((d, i) => d.setAttribute("aria-current", i === idx ? "true" : "false"));
      cases.forEach((c, i) => c.toggleAttribute("inert", i !== idx));
    }
    canvases.forEach((_, i) => { if (Math.abs(i - x) <= 1.05) draw(i, artOf(i, s)); });
  };
  const schedule = () => { if (!raf) raf = requestAnimationFrame(() => frame()); };
  const ro = new ResizeObserver(() => {
    canvases.forEach((cv, i) => { const r = cv.getBoundingClientRect(); sizes[i] = { w: r.width, h: r.height }; cv.width = Math.max(1, Math.round(r.width * dpr)); cv.height = Math.max(1, Math.round(r.height * dpr)); });
    measure();
    frame(true);
  });
  canvases.forEach((c) => ro.observe(c));
  reads.forEach((r) => r && ro.observe(r));
  document.fonts?.ready.then(() => { measure(); frame(true); });
  // Jump to the moment a case is open and its art has finished playing.
  const go = (i: number) => {
    i = Math.max(0, Math.min(N - 1, i));
    if (still()) return cases[i].scrollIntoView();
    goTo(yAt(section, (i + (over[i] ? (i === 0 ? FIRST_READ[0] : READ[0]) : 0.76)) / N));
  };
  const onClick = (event: Event) => {
    const b = (event.target as Element).closest<HTMLButtonElement>("[data-step],[data-go]");
    if (!b) return;
    go(b.dataset.go !== undefined ? +b.dataset.go : Math.max(0, current) + +b.dataset.step!);
  };
  section.addEventListener("click", onClick);
  // A keyboard user tabbing into a case that sits off the belt gets carried to it.
  const onFocus = (event: FocusEvent) => {
    const c = (event.target as Element).closest<HTMLElement>(".case");
    if (c && !still() && +c.dataset.i! !== current) go(+c.dataset.i!);
  };
  section.addEventListener("focusin", onFocus);
  addEventListener("scroll", schedule, { passive: true });
  frame(true);
  return () => {
    ro.disconnect();
    removeEventListener("scroll", schedule);
    section.removeEventListener("click", onClick);
    section.removeEventListener("focusin", onFocus);
    cancelAnimationFrame(raf);
  };
}

/* —— Art 1: a bilingual query split into filters, routed by the cheapest path that can answer it */
function drawSearch(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const pad = Math.max(16, w * 0.05);
  // query pill: the text shrinks to fit, and the language badge steps aside
  // when there is no room for both
  const q = "7-seat hybrid SUV under AED 120k, with a sunroof";
  const typed = Math.round(q.length * ss(0.0, 0.22, t));
  const tight = h < 320;
  const pillY = tight ? 10 : h * 0.08, pillH = Math.max(36, h * 0.085), pillW = w - pad * 2;
  g.font = `500 10px "JetBrains Mono", monospace`; const badge = g.measureText("EN · AR").width + 14;
  let fs = Math.max(12, Math.min(16, w / 34));
  const fit = (room: number) => { g.font = `500 ${fs}px Inter, sans-serif`; while (fs > 9 && g.measureText(q).width > room) { fs -= 0.5; g.font = `500 ${fs}px Inter, sans-serif`; } };
  let showBadge = true; fit(pillW - 36 - badge);
  if (fs < 11) { showBadge = false; fs = Math.max(12, Math.min(16, w / 34)); fit(pillW - 30); }
  g.fillStyle = C.ink2; g.strokeStyle = "rgba(112,255,223,.35)"; g.lineWidth = 1;
  rr(g, pad, pillY, pillW, pillH, pillH / 2); g.fill(); g.stroke();
  g.fillStyle = C.bone; g.textBaseline = "middle";
  g.fillText(q.slice(0, typed) + (typed < q.length ? "▍" : ""), pad + (showBadge ? 18 : 15), pillY + pillH / 2);
  if (showBadge) { g.fillStyle = C.bone3; g.font = `500 10px "JetBrains Mono", monospace`; g.textAlign = "right"; g.fillText("EN · AR", w - pad - 18, pillY + pillH / 2); g.textAlign = "left"; }
  // chips: one row when they fit, two when they don't, never squashed
  const chips = ["7 seats", "Hybrid", "SUV", "≤ AED 120k", "Sunroof"];
  const chipY = pillY + pillH + (tight ? 12 : h * 0.07); const ct = ss(0.18, 0.36, t);
  g.font = `500 ${Math.max(11, Math.min(14, w / 40))}px Inter, sans-serif`;
  const widths = chips.map((c) => g.measureText(c).width + 26);
  const rowsOf: number[][] = [[]]; let used = 0;
  widths.forEach((cw, i) => { if (used && used + 8 + cw > pillW) { rowsOf.push([]); used = 0; } rowsOf[rowsOf.length - 1].push(i); used += (used ? 8 : 0) + cw; });
  const pos: { x: number; y: number }[] = [];
  rowsOf.forEach((row, r) => {
    const rw = row.reduce((a, i) => a + widths[i], 0) + 8 * (row.length - 1); let cx = (w - rw) / 2;
    row.forEach((i) => { pos[i] = { x: cx, y: chipY + r * (tight ? 34 : 36) }; cx += widths[i] + 8; });
  });
  chips.forEach((c, i) => {
    const cw = widths[i]; const sx = lerp(pad + 18 + i * 40, pos[i].x, ct); const sy = lerp(pillY + pillH / 2 - 14, pos[i].y, ct);
    g.globalAlpha = ss(0.18 + i * 0.02, 0.3 + i * 0.02, t);
    g.fillStyle = C.slate; rr(g, sx, sy, cw, 28, 14); g.fill();
    g.fillStyle = C.bone; g.fillText(c, sx + 13, sy + 14);
  });
  g.globalAlpha = 1;
  const chipBottom = chipY + (rowsOf.length - 1) * (tight ? 34 : 36);
  // routes
  const routes = [{ name: "Database", share: 0.52, col: C.bone }, { name: "Cache", share: 0.2, col: C.bone2 }, { name: "LLM", share: 0.28, col: C.teal }];
  const rt = ss(0.34, 0.6, t);
  const top = chipBottom + (tight ? 34 : 40), bot = Math.max(top + 28, Math.min(h * 0.66, h - 58)); const mid = w / 2;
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
    let l1 = "74 FROM THE TOP 16%", l2 = "91 FROM PHONE-QUALIFIED LEADS";
    if (g.measureText(l1).width + g.measureText(l2).width + 16 > bw) { l1 = "74 FROM TOP 16%"; l2 = "91 PHONE-QUALIFIED"; }
    g.fillStyle = C.teal; g.fillText(l1, pad, by + 26);
    g.fillStyle = C.bone2; g.textAlign = "right"; g.fillText(l2, w - pad, by + 26); g.textAlign = "left"; g.globalAlpha = 1;
  }
}

/* —— Art 3: conversations become 1,054 leads; 974 snap into the CRM */
const KINDS: [string, number, string][] = [["Sell", 416, C.bone], ["Buy, hot", 370, C.teal], ["Test drive", 203, C.bone2], ["Buy, cold", 65, "#5f7f86"]];
const CHAT = (() => { const r = rng(11); const out: { k: number; m: boolean }[] = []; KINDS.forEach(([, n], k) => { for (let i = 0; i < n; i++) out.push({ k, m: false }); }); shuffle(out, r).slice(0, 974).forEach((d) => (d.m = true)); return out; })();
function drawChat(g: CanvasRenderingContext2D, w: number, h: number, t: number) {
  const pad = Math.max(14, w * 0.04); const narrow = w < 480;
  // narrow but short (a phone lid, a small desktop case): phone on the left, grids beside it, legend along the bottom
  const short = narrow && h < 380;
  const ly = narrow ? h - pad - 8 : h - pad - 6;
  // phone with abstract chat
  const phX = pad, phY = narrow ? pad : 0;
  const phW = short ? w * 0.2 : narrow ? w * 0.34 : w * 0.22;
  const phH = short ? Math.max(40, ly - 50 - phY) : narrow ? h * 0.42 : h * 0.78;
  const phYc = narrow ? phY : (h - phH) / 2;
  g.fillStyle = C.ink2; g.strokeStyle = "rgba(233,228,216,.18)"; g.lineWidth = 1.2; rr(g, phX, phYc, phW, phH, 18); g.fill(); g.stroke();
  g.save(); rr(g, phX + 6, phYc + 22, phW - 12, phH - 34, 10); g.clip();
  const r = rng(3); const off = t * phH * 1.6;
  for (let i = 0; i < 30; i++) {
    const me = r() > 0.5; const bw = (0.35 + r() * 0.4) * (phW - 24); const bh = 12 + r() * 16; const y = phYc + phH - 20 - i * 30 + off;
    if (y < phYc - 40 || y > phYc + phH) continue;
    g.fillStyle = me ? C.slate : "rgba(233,228,216,.14)"; rr(g, me ? phX + phW - 12 - bw : phX + 12, y, bw, bh, 8); g.fill();
  }
  g.restore();
  g.font = `500 10px "JetBrains Mono", monospace`; g.fillStyle = C.bone3; g.fillText("9,247 SESSIONS", phX, phYc + phH + 18);
  // lead grid
  const lt = ss(0.15, 0.5, t), mt = ss(0.52, 0.85, t);
  const gx = short ? phX + phW + w * 0.05 : narrow ? pad : phX + phW + w * 0.06, gy = short ? phYc + 24 : narrow ? phYc + phH + 40 : phYc + 20;
  const gw = short ? (w - pad - gx) * 0.55 : narrow ? (w - pad * 2) * 0.55 : w * 0.34; let cols = narrow ? 30 : 34; let cell = gw / cols;
  const crmX = short ? gx + gw + w * 0.04 : narrow ? gx + gw + w * 0.06 : w - pad - w * 0.2, crmW = narrow ? w - pad - crmX : w * 0.2;
  if (narrow) { // on short canvases shrink the squares so the CRM box ends above the legend
    // fill the width with more columns first, so the squares stay as large as they can
    const lim = ly - 50 - gy; let n = 0;
    const fits = (c: number) => Math.max(Math.ceil(1054 / Math.floor(gw / c)) * c, Math.ceil(974 / Math.max(10, Math.floor(crmW / c))) * c + 6) <= lim;
    while (!fits(cell) && cell > 2 && n++ < 80) cell *= 0.97;
    cols = Math.max(short ? 20 : 30, Math.floor(gw / cell));
  }
  const crmCols = Math.max(10, Math.floor(crmW / cell));
  g.fillStyle = C.bone3; g.fillText("1,054 LEADS", gx, gy - 10);
  g.globalAlpha = ss(0.45, 0.55, t); g.fillText("SAP C4C", crmX, gy - 10);
  g.strokeStyle = "rgba(112,255,223,.4)"; rr(g, crmX - 5, gy - 4, crmW + 8, Math.ceil(974 / crmCols) * cell + 10, 6); g.stroke(); g.globalAlpha = 1;
  let mi = 0;
  CHAT.forEach((d, i) => {
    const a = ss(i / 1054 * 0.8, i / 1054 * 0.8 + 0.2, lt); if (a <= 0) return;
    const sx = phX + phW * 0.5, sy = phYc + phH * 0.5;
    let x = lerp(sx, gx + (i % cols) * cell, a), y = lerp(sy, gy + Math.floor(i / cols) * cell, a);
    if (d.m) { const k = mi++; const b = ss((k / 974) * 0.6, (k / 974) * 0.6 + 0.4, mt); x = lerp(x, crmX + (k % crmCols) * cell, b); y = lerp(y, gy + 3 + Math.floor(k / crmCols) * cell, b); }
    g.globalAlpha = d.m ? 1 : lerp(1, 0.55, mt);
    g.fillStyle = d.m || mt < 0.5 ? KINDS[d.k][2] : C.bone3; g.fillRect(x, y, cell - 1.2, cell - 1.2);
  });
  g.globalAlpha = 1;
  // legend
  let lx = narrow ? pad : gx;
  g.font = `500 10px "JetBrains Mono", monospace`;
  const items = KINDS.map(([name, n, col]) => ({ s: `${name.toUpperCase()} ${n}`, col }));
  const textW = items.reduce((a, it) => a + g.measureText(it.s).width + 12, 0);
  const right = narrow ? w - pad : crmX - 14; let gap = 26, rows = 1;
  if (textW + gap * (items.length - 1) > right - lx) { if (narrow) lx = pad; gap = (right - lx - textW) / (items.length - 1); if (gap < 10) { rows = 2; gap = 18; } }
  const x0 = lx;
  items.forEach((it, i) => {
    const y = rows === 2 && i < 2 ? ly - 16 : ly; if (rows === 2 && i === 2) lx = x0;
    g.fillStyle = it.col; g.fillRect(lx, y - 8, 8, 8); g.fillStyle = C.bone2; g.fillText(it.s, lx + 12, y); lx += g.measureText(it.s).width + 12 + gap;
  });
  g.globalAlpha = mt; g.fillStyle = C.teal; g.textAlign = "right"; g.fillText("974 MATCHED · 92%", narrow ? w - pad : crmX + crmW, narrow ? ly - 20 - (rows - 1) * 16 : gy + Math.ceil(974 / crmCols) * cell + 26); g.textAlign = "left"; g.globalAlpha = 1;
}

function rr(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) { if (w <= 0 || h <= 0) { g.beginPath(); return; } g.beginPath(); g.roundRect(x, y, w, h, Math.max(0, Math.min(r, h / 2, w / 2))); }
function bez(a: number, b: number, c: number, d: number, t: number) { const u = 1 - t; return u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d; }
function shuffle<T>(a: T[], r: () => number) { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; }
function car(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) {
  g.strokeStyle = col; g.lineWidth = 1.4; g.beginPath();
  g.moveTo(x, y + h * 0.8); g.lineTo(x, y + h * 0.5); g.lineTo(x + w * 0.22, y + h * 0.42); g.lineTo(x + w * 0.36, y + h * 0.1); g.lineTo(x + w * 0.72, y + h * 0.1); g.lineTo(x + w * 0.86, y + h * 0.45); g.lineTo(x + w, y + h * 0.52); g.lineTo(x + w, y + h * 0.8); g.closePath(); g.stroke();
  for (const cx of [0.24, 0.78]) { g.beginPath(); g.arc(x + w * cx, y + h * 0.82, h * 0.15, 0, Math.PI * 2); g.stroke(); }
}
