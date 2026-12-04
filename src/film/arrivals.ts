// 04 Arrivals: a real split-flap board. markup.ts renders every cell with its
// final character, so the board reads with no script, with reduced motion and
// for screen readers (they get plain words, never the cells). Here, once, the
// first time the board comes into view, each cell starts blank and flips
// through the drum to its letter. When the last leaf lands the board sits still.
const DRUM = " ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789&-.";
const STEP = 62; // ms per leaf; the last one lands slower

type Cell = { el: HTMLElement; t: HTMLElement; u: HTMLElement; to: string; row: number; col: number };

export function bindArrivals(section: HTMLElement, still: () => boolean) {
  const board = section.querySelector<HTMLElement>("[data-board]");
  if (!board) return () => {};
  const land = () => board.classList.add("is-landed");
  // Only blank the board while it is still below the fold, so nobody ever
  // sees its words vanish. If it is already in view, it simply stays put.
  const below = board.getBoundingClientRect().top > innerHeight;
  if (still() || !below || typeof board.animate !== "function") { land(); return () => {}; }

  const cells: Cell[] = [];
  board.querySelectorAll("tbody tr").forEach((tr, row) => {
    tr.querySelectorAll<HTMLElement>(".c").forEach((el, col) => {
      if (el.classList.contains("sp")) return;
      const t = el.querySelector<HTMLElement>(".t")!, u = el.querySelector<HTMLElement>(".u")!;
      cells.push({ el, t, u, to: t.textContent ?? " ", row, col });
    });
  });
  for (const c of cells) c.t.textContent = c.u.textContent = " ";

  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const timers: number[] = [];
  const anims = new Set<Animation>();
  let left = cells.length;

  const settle = (c: Cell) => {
    c.t.textContent = c.u.textContent = c.to;
    c.el.querySelector(".lf")?.remove();
    if (--left === 0) land();
  };

  // One leaf per cell, reused for every step: its front is the top half of
  // the old character, its back the bottom half of the new one.
  const run = (c: Cell, seq: string[]) => {
    const leaf = document.createElement("b");
    leaf.className = "lf";
    const f = document.createElement("i"), k = document.createElement("i");
    f.className = "f"; k.className = "k";
    leaf.append(f, k);
    c.el.append(leaf);
    let i = 0;
    const next = () => {
      if (i >= seq.length - 1) return settle(c);
      const from = seq[i], to = seq[++i], last = i === seq.length - 1;
      f.textContent = from; k.textContent = to;
      c.t.textContent = to; // the new top half shows behind the falling leaf
      const a = leaf.animate([{ transform: "rotateX(0deg)" }, { transform: "rotateX(-180deg)" }], {
        duration: last ? STEP * 1.7 : STEP,
        easing: last ? "cubic-bezier(.45,0,.6,1.35)" : "cubic-bezier(.5,0,.9,.55)",
      });
      anims.add(a);
      a.onfinish = () => { anims.delete(a); c.u.textContent = to; next(); };
    };
    next();
  };

  const start = () => {
    board.classList.add("is-arriving");
    for (const c of cells) {
      const ti = DRUM.indexOf(c.to);
      const n = 3 + Math.floor(rnd() * 6);
      const seq = [" "];
      for (let s = n; s > 0; s--) seq.push(ti > 0 ? DRUM[(ti - s + DRUM.length * 2) % DRUM.length] : DRUM[1 + Math.floor(rnd() * 36)]);
      seq.push(c.to);
      const delay = c.row * 110 + c.col * 16 + rnd() * 90;
      timers.push(window.setTimeout(() => run(c, seq.filter((ch, j) => j === 0 || ch !== seq[j - 1])), delay));
    }
  };

  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    start();
  }, { threshold: 0.25 });
  io.observe(board);

  return () => {
    io.disconnect();
    timers.forEach(clearTimeout);
    anims.forEach((a) => a.cancel());
    for (const c of cells) { c.t.textContent = c.u.textContent = c.to; c.el.querySelector(".lf")?.remove(); }
    land();
  };
}
