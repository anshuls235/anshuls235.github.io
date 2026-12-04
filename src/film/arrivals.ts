// 04 Arrivals: one restrained split-flap reveal. The final text is the real
// HTML the build rendered; the flaps only cycle a few characters on top of it,
// once, the first time the board comes into view. Screen readers get the
// final text throughout (the cycling copy is hidden from them).
const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

export function bindArrivals(section: HTMLElement, still: () => boolean) {
  const board = section.querySelector<HTMLElement>("[data-board]");
  if (!board || still()) { board?.classList.add("is-landed"); return () => {}; }
  let raf = 0;
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const cells = [...board.querySelectorAll<HTMLElement>("[data-flap]")].map((el, i) => {
      const text = el.textContent ?? "";
      const shadow = document.createElement("span");
      shadow.className = "flap-run";
      shadow.setAttribute("aria-hidden", "true");
      el.classList.add("is-flapping");
      el.append(shadow);
      const row = Math.floor(i / 3);
      return { el, shadow, text, start: row * 70 + (i % 3) * 40, len: 380 + text.length * 22 };
    });
    const t0 = performance.now();
    let seed = 11;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const tick = (now: number) => {
      const t = now - t0;
      let busy = false;
      for (const c of cells) {
        const k = (t - c.start) / c.len;
        if (k >= 1) { if (c.shadow.isConnected) { c.shadow.remove(); c.el.classList.remove("is-flapping"); } continue; }
        busy = true;
        const settled = Math.max(0, Math.floor(k * c.text.length));
        c.shadow.textContent = [...c.text].map((ch, j) => (j < settled || ch === " " || k < 0 ? (k < 0 ? " " : ch) : GLYPHS[Math.floor(rnd() * GLYPHS.length)])).join("");
      }
      if (busy) raf = requestAnimationFrame(tick);
      else board.classList.add("is-landed");
    };
    board.classList.add("is-arriving");
    raf = requestAnimationFrame(tick);
  }, { threshold: 0.3 });
  io.observe(board);
  return () => { io.disconnect(); cancelAnimationFrame(raf); };
}
