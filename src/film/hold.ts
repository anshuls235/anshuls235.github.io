// 03b The hold: the bag tags drop onto their rail and swing to rest, once,
// the first time the rack comes into view. Nothing moves after that except
// the tag a visitor hovers or focuses (CSS). Reduced motion, or a rack that is
// already on screen when this binds, simply shows the tags hanging still.
export function bindHold(section: HTMLElement, still: () => boolean) {
  const rack = section.querySelector<HTMLElement>(".hold-rack");
  if (!rack || still() || typeof rack.animate !== "function" || rack.getBoundingClientRect().top < innerHeight) return () => {};
  const swings = [...rack.querySelectorAll<HTMLElement>(".tag-swing")];
  const anims: Animation[] = [];
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const cols = Math.max(1, getComputedStyle(rack).gridTemplateColumns.split(" ").length);
    swings.forEach((el, i) => {
      const dir = i % 2 ? -1 : 1;
      const a = el.animate(
        [
          { transform: `translateY(-90px) rotate(${-16 * dir}deg)`, opacity: 0 },
          { transform: `translateY(0) rotate(${9 * dir}deg)`, opacity: 1, offset: 0.3 },
          { transform: `rotate(${-5 * dir}deg)`, offset: 0.5 },
          { transform: `rotate(${2.6 * dir}deg)`, offset: 0.68 },
          { transform: `rotate(${-1.1 * dir}deg)`, offset: 0.84 },
          { transform: "rotate(0deg)" },
        ],
        { duration: 1500, delay: (i % cols) * 85 + Math.floor(i / cols) * 220, easing: "cubic-bezier(.3,.6,.4,1)", fill: "backwards" },
      );
      anims.push(a);
    });
  }, { threshold: 0.15 });
  io.observe(rack);
  return () => { io.disconnect(); anims.forEach((a) => a.cancel()); };
}
