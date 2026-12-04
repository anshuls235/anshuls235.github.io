// 03b The hold: the bag tags drop onto their rail and swing to rest, once,
// the first time the rack comes into view. After that a tag only moves when a
// mouse brushes past it: it swings on its strap in the direction the pointer
// was travelling and settles, like a real tag. Keyboard focus shows an outline
// and nothing moves. Reduced motion, or a rack that is already on screen when
// this binds, simply shows the tags hanging still.
export function bindHold(section: HTMLElement, still: () => boolean) {
  const rack = section.querySelector<HTMLElement>(".hold-rack");
  if (!rack || typeof rack.animate !== "function") return () => {};
  const swings = [...rack.querySelectorAll<HTMLElement>(".tag-swing")];
  const anims: Animation[] = [];
  const offs: (() => void)[] = [];

  const brush = (ev: PointerEvent) => {
    if (ev.pointerType !== "mouse" || still()) return;
    const el = ev.currentTarget as HTMLElement;
    if (el.getAnimations().some((a) => a.playState === "running")) return;
    const r = el.getBoundingClientRect();
    const push = ev.movementX || (ev.clientX < r.left + r.width / 2 ? 3 : -3);
    const a = Math.max(-4.5, Math.min(4.5, -push * 0.4)) || 2;
    el.animate(
      [
        { transform: "rotate(0deg)" },
        { transform: `rotate(${a}deg)`, offset: 0.2 },
        { transform: `rotate(${-a * 0.55}deg)`, offset: 0.46 },
        { transform: `rotate(${a * 0.26}deg)`, offset: 0.7 },
        { transform: `rotate(${-a * 0.08}deg)`, offset: 0.88 },
        { transform: "rotate(0deg)" },
      ],
      { duration: 1600, easing: "cubic-bezier(.37,0,.63,1)" },
    );
  };
  swings.forEach((el) => {
    el.addEventListener("pointerenter", brush);
    offs.push(() => el.removeEventListener("pointerenter", brush));
  });

  let io: IntersectionObserver | null = null;
  if (!still() && rack.getBoundingClientRect().top >= innerHeight) {
    io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io?.disconnect();
      const cols = Math.max(1, getComputedStyle(rack).gridTemplateColumns.split(" ").length);
      swings.forEach((el, i) => {
        const dir = i % 2 ? -1 : 1;
        anims.push(el.animate(
          [
            { transform: `translateY(-90px) rotate(${-16 * dir}deg)`, opacity: 0 },
            { transform: `translateY(0) rotate(${9 * dir}deg)`, opacity: 1, offset: 0.3 },
            { transform: `rotate(${-5 * dir}deg)`, offset: 0.5 },
            { transform: `rotate(${2.6 * dir}deg)`, offset: 0.68 },
            { transform: `rotate(${-1.1 * dir}deg)`, offset: 0.84 },
            { transform: "rotate(0deg)" },
          ],
          { duration: 1500, delay: (i % cols) * 85 + Math.floor(i / cols) * 220, easing: "cubic-bezier(.3,.6,.4,1)", fill: "backwards" },
        ));
      });
    }, { threshold: 0.15 });
    io.observe(rack);
  }
  return () => { io?.disconnect(); anims.forEach((a) => a.cancel()); offs.forEach((f) => f()); };
}
