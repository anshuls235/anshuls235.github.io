import { useEffect, useState } from "react";
import { lockScroll, unlockScroll } from "../motion/scroll";
import type { Profile } from "../lib/types";

const LINKS = [
  ["experience", "Journey"],
  ["skills", "Craft"],
  ["projects", "Work"],
  ["impact", "Impact"],
  ["notes", "Notes"],
  ["flight", "Flight"],
] as const;

export function Nav({
  profile,
  showImpact,
}: {
  profile: Profile;
  showImpact: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("home");
  const [dark, setDark] = useState(() => document.documentElement.dataset.theme !== "light");
  const links = LINKS.filter(([id]) => showImpact || id !== "impact");

  useEffect(() => {
    if (!open) return;
    lockScroll();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      unlockScroll();
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    const nodes = [...document.querySelectorAll<HTMLElement>("[data-tone]")];
    const observer = new IntersectionObserver(
      (entries) => {
        const hit = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        const node = hit?.target as HTMLElement | undefined;
        if (!node) return;
        if (node.id) setActive(node.id);
        if (node.dataset.tone) document.documentElement.dataset.tone = node.dataset.tone;
      },
      { rootMargin: "-8% 0px -78% 0px", threshold: [0, 0.15, 0.4] },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [showImpact]);

  return (
    <header className={`nav${open ? " is-open" : ""}`}>
      <a className="wordmark" href="#home" onClick={() => setOpen(false)}>
        <span className="mark">AS</span>
        <span className="wordmark-text">
          <strong>{profile.name}</strong>
          <small>{profile.location}</small>
        </span>
      </a>
      <button
        className="menu-toggle"
        type="button"
        aria-expanded={open}
        aria-controls="site-nav"
        aria-label={open ? "Close menu" : "Open menu"}
        onClick={() => setOpen((value) => !value)}
      >
        <span />
        <span />
      </button>
      <nav id="site-nav" className="nav-links" aria-label="Main">
        {links.map(([id, label]) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={active === id ? "location" : undefined}
            onClick={() => setOpen(false)}
          >
            {label}
          </a>
        ))}
        <a className="nav-hello" href="#contact" onClick={() => setOpen(false)}>
          Hello
        </a>
        <button
          className="theme-toggle"
          type="button"
          aria-pressed={dark}
          aria-label={`Switch to ${dark ? "day" : "night"} city`}
          onClick={() => {
            const next = dark ? "light" : "dark";
            document.documentElement.dataset.theme = next;
            try {
              localStorage.setItem("portfolio-theme", next);
            } catch {
              /* Theme still applies for this visit. */
            }
            window.dispatchEvent(new Event("portfolio-theme-change"));
            setDark(next === "dark");
          }}
        >
          {dark ? "Night" : "Day"}
        </button>
      </nav>
    </header>
  );
}

export function Footer({ name }: { name: string }) {
  return (
    <footer className="site-footer">
      <div className="container footer-row">
        <a href="#home" className="mark">
          AS<span className="sr-only">, back to the top</span>
        </a>
        <p>© {new Date().getUTCFullYear()} {name}</p>
        <div className="footer-links">
          <a href="/privacy">Privacy</a>
          <a href="#home">Top</a>
        </div>
      </div>
    </footer>
  );
}

export function Progress() {
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".progress");
    if (!bar) return;
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      bar.style.transform = `scaleX(${max > 0 ? window.scrollY / max : 0})`;
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return <span className="progress" aria-hidden="true" />;
}

export function Arrow() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
      <path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}
