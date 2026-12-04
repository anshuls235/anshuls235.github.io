// 02 The cabin: the seat map lights once, zone by zone, as it comes into view;
// pointing at or focusing a cabin's list picks out its seats.
export function bindCabin(section: HTMLElement, still: () => boolean) {
  const plan = section.querySelector<HTMLElement>(".cabin-plan");
  if (!plan) return () => {};
  const pick = (zone: string | null) => {
    if (zone === null) delete plan.dataset.active;
    else plan.dataset.active = zone;
    section.querySelectorAll<HTMLElement>(".zone-list").forEach((el) => el.classList.toggle("is-active", el.dataset.zone === zone));
  };
  const enter = (event: Event) => { const z = (event.target as Element).closest<HTMLElement>(".zone-list"); if (z) pick(z.dataset.zone!); };
  const leave = () => pick(null);
  const lists = section.querySelector<HTMLElement>(".cabin-lists")!;
  lists.addEventListener("pointerover", enter);
  lists.addEventListener("focusin", enter);
  lists.addEventListener("pointerleave", leave);
  lists.addEventListener("focusout", leave);
  let io: IntersectionObserver | null = null;
  if (still()) section.classList.add("is-lit");
  else {
    // One cabin reveal: the seats light row by row from the flight deck aft.
    io = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      io?.disconnect();
      void import("gsap")
        .then(({ gsap }) => {
          section.classList.add("is-lit");
          gsap.fromTo(plan.querySelectorAll(".seat"), { opacity: 0.12, scale: 0.6 }, { opacity: 1, scale: 1, duration: 0.5, ease: "power2.out", stagger: { each: 0.025, from: "start" }, clearProps: "opacity,transform" });
          gsap.fromTo(plan.querySelectorAll(".zone-tag"), { opacity: 0, x: -8 }, { opacity: 1, x: 0, duration: 0.6, ease: "power2.out", stagger: 0.18, clearProps: "opacity,transform" });
        })
        .catch(() => section.classList.add("is-lit"));
    }, { threshold: 0.25 });
    io.observe(plan);
  }
  return () => {
    io?.disconnect();
    lists.removeEventListener("pointerover", enter);
    lists.removeEventListener("focusin", enter);
    lists.removeEventListener("pointerleave", leave);
    lists.removeEventListener("focusout", leave);
  };
}
