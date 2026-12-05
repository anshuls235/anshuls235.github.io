import { useEffect, useRef } from "react";

export default function Globe({ animate }: { animate: boolean }) {
  const fieldRef = useRef<HTMLDivElement>(null);
  const animateRef = useRef(animate);
  animateRef.current = animate;
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field || typeof OffscreenCanvas === "undefined") return;
    const canvas = document.createElement("canvas");
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.display = "block";
    field.prepend(canvas);
    const worker = new Worker(new URL("./globe.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    const offscreen = canvas.transferControlToOffscreen();
    const coarse = window.matchMedia("(pointer: coarse)").matches || window.innerWidth < 800;
    const post = (extra: Record<string, unknown> = {}) => {
      const flying = document.documentElement.classList.contains("is-flying");
      const next = document.getElementById("experience");
      const top = next?.getBoundingClientRect().top ?? window.innerHeight;
      const fade = flying ? 0 : Math.min(1, Math.max(0, top / (window.innerHeight * 0.85)));
      field.style.opacity = String(fade);
      worker.postMessage({
        type: "view",
        pull: Math.min(1.8, Math.max(0, window.scrollY / Math.max(window.innerHeight, 1))),
        live: fade > 0.04 && !document.hidden && !flying,
        animate: animateRef.current,
        width: window.innerWidth,
        height: window.innerHeight,
        dpr: window.devicePixelRatio || 1,
        ...extra,
      });
    };
    worker.postMessage(
      { type: "init", canvas: offscreen, width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1, coarse, animate },
      [offscreen],
    );
    const onPointer = (event: PointerEvent) => {
      post({
        pointerX: (event.clientX / window.innerWidth) * 2 - 1,
        pointerY: -((event.clientY / window.innerHeight) * 2 - 1),
      });
      worker.postMessage({ type: "kick" });
    };
    const onScroll = () => {
      post();
      worker.postMessage({ type: "kick" });
    };
    window.addEventListener("pointermove", onPointer, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    window.addEventListener("sky-play", onScroll);
    document.addEventListener("visibilitychange", onScroll);
    return () => {
      window.removeEventListener("pointermove", onPointer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      window.removeEventListener("sky-play", onScroll);
      document.removeEventListener("visibilitychange", onScroll);
      worker.terminate();
      workerRef.current = null;
      canvas.remove();
    };
  }, []);

  useEffect(() => {
    workerRef.current?.postMessage({ type: "view", animate });
    workerRef.current?.postMessage({ type: "kick" });
  }, [animate]);

  return (
    <div className="field" ref={fieldRef} aria-hidden="true">
      <div className="vignette" />
    </div>
  );
}
