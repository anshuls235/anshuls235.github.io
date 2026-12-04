import { ScrollTrigger } from "gsap/ScrollTrigger";
import { smoothScroller } from "./core";

const clamp = (n: number) => Math.max(0, Math.min(1, n));
const smooth = (n: number) => n * n * (3 - 2 * n);
const pad = (n: number) => String(n).padStart(2, "0");

/** A scroll-sampled book, with no elapsed-time motion or continuously ticking work. */
export function bindPassport() {
  const root = document.querySelector<HTMLElement>("[data-passport]");
  const stage = root?.querySelector<HTMLElement>("[data-passport-stage]");
  const controls = root?.querySelector<HTMLElement>("[data-passport-controls]");
  const status = controls?.querySelector<HTMLOutputElement>("[data-passport-status]");
  const announcement = controls?.querySelector<HTMLElement>("[data-passport-announcement]");
  const prev = controls?.querySelector<HTMLButtonElement>("[data-passport-prev]");
  const next = controls?.querySelector<HTMLButtonElement>("[data-passport-next]");
  const pages = [...(root?.querySelectorAll<HTMLElement>("[data-passport-page]") ?? [])];
  if (!root || !stage || !controls || !status || !prev || !next || pages.length === 0) return () => {};
  const height = window.matchMedia("(min-height: 530px)");
  let trigger: ScrollTrigger | undefined;
  let chosen = -2;
  let activeManual = false;

  const frame = (self: ScrollTrigger) => {
    const beat = self.progress * pages.length;
    const t = beat % 1;
    const step = Math.min(pages.length - 1, Math.floor(beat));
    const cover = smooth(clamp(beat / .72));
    const turning = step > 0 && t < .59 && beat < pages.length;
    const fold = turning ? smooth(clamp(t / .59)) : 0;
    const visible = beat < .40 ? -1 : step > 0 && turning && fold < .54 ? step - 1 : step;

    root.style.setProperty("--ep-cover-angle", `${(-174 * cover).toFixed(2)}deg`);
    root.style.setProperty("--ep-leaf-angle", `${(-174 * fold).toFixed(2)}deg`);
    root.style.setProperty("--ep-leaf-show", turning ? "visible" : "hidden");
    root.style.setProperty("--ep-turn-shadow", (turning ? Math.sin(fold * Math.PI) : 0).toFixed(3));
    root.style.setProperty("--ep-book-shift", `${((-1 + cover) * 25).toFixed(2)}%`);
    root.style.setProperty("--ep-mobile-cover", `${(-155 * cover).toFixed(2)}deg`);
    if (visible === chosen) return;
    chosen = visible;
    root.dataset.passportOpen = String(chosen >= 0);
    for (let i = 0; i < pages.length; i++) {
      const show = i === visible || (i === 0 && visible < 0);
      const readable = i === visible;
      if (!readable && pages[i].contains(document.activeElement)) next.focus({ preventScroll: true });
      pages[i].toggleAttribute("data-passport-visible", show);
      pages[i].inert = !readable;
    }
    status.value = chosen < 0 ? "Cover" : `${pad(chosen + 1)} / ${pad(pages.length)}`;
    prev.setAttribute("aria-disabled", String(chosen < 0));
    next.setAttribute("aria-disabled", String(chosen >= pages.length - 1));
  };

  const stop = () => {
    trigger?.kill();
    trigger = undefined;
    root.removeAttribute("data-passport-active");
    root.removeAttribute("data-passport-open");
    for (const prop of ["--ep-cover-angle", "--ep-mobile-cover", "--ep-leaf-angle", "--ep-leaf-show", "--ep-turn-shadow", "--ep-book-shift", "--ep-scroll"]) root.style.removeProperty(prop);
    controls.hidden = true;
    pages.forEach((page) => {
      page.inert = false;
      page.removeAttribute("data-passport-visible");
    });
    chosen = -2;
  };

  const mount = () => {
    stop();
    if (!height.matches) return;
    root.style.setProperty("--ep-scroll", `${Math.min(300, 53 * pages.length)}svh`);
    root.dataset.passportActive = "";
    controls.hidden = false;
    trigger = ScrollTrigger.create({
      trigger: root,
      start: () => `top ${getComputedStyle(stage).top}`,
      end: () => `+=${Math.max(1, root.offsetHeight - stage.offsetHeight)}`,
      invalidateOnRefresh: true,
      onUpdate: frame,
      onRefresh: frame,
    });
    frame(trigger);
  };

  const jump = (delta: number) => {
    if (!trigger || activeManual) return;
    const target = chosen + delta;
    if (target < -1 || target >= pages.length) return;
    const progress = target < 0 ? .015 : (target + .82) / pages.length;
    const top = Math.round(trigger.start + (trigger.end - trigger.start) * progress);
    activeManual = true;
    const lenis = smoothScroller();
    if (lenis) lenis.scrollTo(top, { immediate: true });
    else window.scrollTo({ top, behavior: "instant" });
    ScrollTrigger.update();
    if (announcement) announcement.textContent = target < 0 ? "Passport cover" : `Passport page ${target + 1} of ${pages.length}: ${pages[target].querySelector("h4")?.textContent ?? ""}`;
    activeManual = false;
  };

  const back = () => jump(-1);
  const onward = () => jump(1);
  height.addEventListener("change", mount);
  prev.addEventListener("click", back);
  next.addEventListener("click", onward);
  mount();
  return () => {
    height.removeEventListener("change", mount);
    prev.removeEventListener("click", back);
    next.removeEventListener("click", onward);
    stop();
  };
}
