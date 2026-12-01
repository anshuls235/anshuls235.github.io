import { useEffect } from "react";
import { scrollToId, setLenis } from "./scroll";

export function useCinematic(enabled: boolean, revision: number) {
  useEffect(() => {
    if (!enabled) return;
    let dead = false;
    let destroy = () => {};

    void (async () => {
      const [{ default: gsap }, { ScrollTrigger }, { default: Lenis }] = await Promise.all([
        import("gsap"),
        import("gsap/ScrollTrigger"),
        import("lenis"),
      ]);
      if (dead) return;
      gsap.registerPlugin(ScrollTrigger);

      const lenis = new Lenis({
        lerp: 0.085,
        smoothWheel: true,
        syncTouch: false,
        autoRaf: false,
        anchors: false,
      });
      setLenis(lenis);
      lenis.on("scroll", ScrollTrigger.update);
      const tick = (time: number) => {
        lenis.raf(time * 1000);
      };
      gsap.ticker.add(tick);
      gsap.ticker.lagSmoothing(0);

      const mm = gsap.matchMedia();
      mm.add("(min-width: 980px)", () => {
        const thesis = document.querySelector("#thesis");
        const pin = thesis
          ? ScrollTrigger.create({
              trigger: thesis,
              start: "top top",
              end: "+=70%",
              pin: true,
            })
          : null;
        const stage = document.querySelector<HTMLElement>(".reel-stage");
        const track = document.querySelector<HTMLElement>(".reel-track");
        const windowEl = document.querySelector<HTMLElement>(".reel-window");
        let tween: gsap.core.Tween | null = null;
        if (stage && track && windowEl && track.scrollWidth > stage.clientWidth + 8) {
          windowEl.classList.add("is-locked");
          tween = gsap.to(track, {
            x: () => -(track.scrollWidth - window.innerWidth),
            ease: "none",
            scrollTrigger: {
              trigger: stage,
              pin: true,
              scrub: 0.65,
              invalidateOnRefresh: true,
              end: () => `+=${Math.max(track.scrollWidth - window.innerWidth, 1)}`,
              onUpdate: (self) => {
                const label = document.querySelector<HTMLElement>("[data-reel-progress]");
                const cards = track.querySelectorAll(".case").length;
                if (!label || cards < 2) return;
                const index = Math.round(self.progress * (cards - 1)) + 1;
                label.textContent = `${String(index).padStart(2, "0")} / ${String(cards).padStart(2, "0")}`;
              },
            },
          });
        }
        return () => {
          pin?.kill();
          tween?.scrollTrigger?.kill();
          tween?.kill();
          windowEl?.classList.remove("is-locked");
          if (track) gsap.set(track, { clearProps: "transform" });
        };
      });

      const ctx = gsap.context(() => {
        gsap.utils.toArray<HTMLElement>(".plate-shift").forEach((el) => {
          gsap.fromTo(
            el,
            { yPercent: -7 },
            {
              yPercent: 7,
              ease: "none",
              scrollTrigger: {
                trigger: el.closest(".city") ?? el,
                start: "top bottom",
                end: "bottom top",
                scrub: true,
              },
            },
          );
        });
        gsap.utils.toArray<HTMLElement>(".reveal").forEach((el) => {
          if (el.getBoundingClientRect().top < window.innerHeight * 0.92) return;
          gsap.from(el, {
            y: 32,
            opacity: 0,
            duration: 1.05,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 88%" },
          });
        });
      });

      const refresh = () => ScrollTrigger.refresh();
      const onLoad = () => {
        refresh();
        restoreHash();
      };
      window.addEventListener("load", onLoad);
      let allowHashRestore = true;
      const stopHashRestore = () => {
        allowHashRestore = false;
      };
      window.addEventListener("wheel", stopHashRestore, { passive: true });
      window.addEventListener("touchstart", stopHashRestore, { passive: true });
      const restoreHash = () => {
        if (!allowHashRestore) return;
        const hash = window.location.hash;
        if (!hash || hash.startsWith("#work/")) return;
        const id = decodeURIComponent(hash.slice(1));
        if (!document.getElementById(id)) return;
        ScrollTrigger.refresh();
        scrollToId(id, true);
      };
      requestAnimationFrame(restoreHash);
      const settled = window.setTimeout(restoreHash, 450);
      void document.fonts?.ready.then(() => {
        refresh();
        restoreHash();
      });

      destroy = () => {
        window.clearTimeout(settled);
        window.removeEventListener("load", onLoad);
        window.removeEventListener("wheel", stopHashRestore);
        window.removeEventListener("touchstart", stopHashRestore);
        ctx.revert();
        mm.revert();
        gsap.ticker.remove(tick);
        lenis.destroy();
        setLenis(null);
      };
    })();

    return () => {
      dead = true;
      destroy();
    };
  }, [enabled, revision]);
}
