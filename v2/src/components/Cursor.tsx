import { useEffect, useRef } from "react";

const MAGNET = ".btn, .nav-hello, .theme-toggle, .skill, .box-button";

export function Cursor({ enabled }: { enabled: boolean }) {
  const dot = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fine = window.matchMedia("(pointer: fine)").matches;
    if (!enabled || !fine) return;
    const root = document.documentElement;
    root.classList.add("has-cursor");
    const point = { x: window.innerWidth / 2, y: window.innerHeight / 2 };
    const follow = { x: point.x, y: point.y };
    let raf = 0;
    let magnet: HTMLElement | null = null;

    const paint = () => {
      raf = requestAnimationFrame(paint);
      follow.x += (point.x - follow.x) * 0.18;
      follow.y += (point.y - follow.y) * 0.18;
      if (dot.current) dot.current.style.transform = `translate(${point.x}px, ${point.y}px)`;
      if (ring.current) ring.current.style.transform = `translate(${follow.x}px, ${follow.y}px)`;
    };
    const move = (event: PointerEvent) => {
      point.x = event.clientX;
      point.y = event.clientY;
      const next = (event.target as Element | null)?.closest?.(MAGNET) as HTMLElement | null;
      if (magnet && magnet !== next) magnet.style.transform = "";
      magnet = next;
      if (magnet) {
        const box = magnet.getBoundingClientRect();
        const dx = event.clientX - (box.left + box.width / 2);
        const dy = event.clientY - (box.top + box.height / 2);
        magnet.style.transform = `translate(${dx * 0.22}px, ${dy * 0.22}px)`;
        ring.current?.classList.add("is-hot");
      } else ring.current?.classList.remove("is-hot");
    };
    const leave = () => {
      if (magnet) magnet.style.transform = "";
      magnet = null;
    };
    raf = requestAnimationFrame(paint);
    window.addEventListener("pointermove", move, { passive: true });
    window.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(raf);
      root.classList.remove("has-cursor");
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerleave", leave);
      if (magnet) magnet.style.transform = "";
    };
  }, [enabled]);

  if (!enabled) return null;
  return (
    <div className="cursor" aria-hidden="true">
      <div className="cursor-ring" ref={ring} />
      <div className="cursor-dot" ref={dot} />
    </div>
  );
}
