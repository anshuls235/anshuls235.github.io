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
        gsap.utils.toArray<HTMLElement>(".section-head h2, .sky-card h2").forEach((heading) => {
          if (heading.getBoundingClientRect().top < window.innerHeight * 0.8) return;
          gsap.from(heading.querySelectorAll("span"), {
            y: 48,
            opacity: 0,
            duration: 0.9,
            stagger: 0.08,
            ease: "power3.out",
            scrollTrigger: { trigger: heading, start: "top 86%" },
          });
        });
        gsap.utils.toArray<HTMLElement>(".plate, .case figure, .impact-card").forEach((el) => {
          gsap.from(el, {
            clipPath: "inset(14% 14% 14% 14%)",
            scale: 0.94,
            duration: 1.15,
            ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 88%" },
          });
        });
        gsap.utils.toArray<HTMLElement>(".city-code").forEach((el) => {
          gsap.fromTo(
            el,
            { y: 24 },
            {
              y: -36,
              ease: "none",
              scrollTrigger: { trigger: el, start: "top bottom", end: "bottom top", scrub: true },
            },
          );
        });
        document.querySelectorAll<HTMLElement>(".impact-num").forEach((el) => {
          const text = el.textContent || "";
          const match = text.match(/[\d,.]+/);
          if (!match || match.index === undefined) return;
          const target = Number.parseFloat(match[0].replace(/,/g, ""));
          if (!Number.isFinite(target)) return;
          const prefix = text.slice(0, match.index);
          const suffix = text.slice(match.index + match[0].length);
          const counter = { n: 0 };
          gsap.to(counter, {
            n: target,
            duration: 1.5,
            ease: "power2.out",
            scrollTrigger: { trigger: el, start: "top 82%" },
            onUpdate: () => {
              const shown = target >= 100 ? Math.round(counter.n).toLocaleString("en-US") : counter.n.toFixed(2);
              el.textContent = `${prefix}${shown}${suffix}`;
            },
          });
        });
        const cards = gsap.utils.toArray<HTMLElement>(".case");
        const tilt = (event: PointerEvent) => {
          const card = (event.currentTarget as HTMLElement);
          const box = card.getBoundingClientRect();
          const x = (event.clientX - box.left) / box.width - 0.5;
          const y = (event.clientY - box.top) / box.height - 0.5;
          card.style.transform = `rotateY(${x * 8}deg) rotateX(${-y * 8}deg)`;
        };
        const reset = (event: PointerEvent) => {
          (event.currentTarget as HTMLElement).style.transform = "";
        };
        cards.forEach((card) => {
          card.addEventListener("pointermove", tilt);
          card.addEventListener("pointerleave", reset);
        });
        return () => {
          cards.forEach((card) => {
            card.removeEventListener("pointermove", tilt);
            card.removeEventListener("pointerleave", reset);
          });
        };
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
