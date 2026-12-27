import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { Contact } from "./Contact";
import { Craft } from "./Craft";
import { Cursor } from "./Cursor";
import { Flight } from "./Flight";
import { Footer, Nav, Progress } from "./Chrome";
import { Hero } from "./Hero";
import { Intro } from "./Intro";
import { Impact } from "./Impact";
import { Journey } from "./Journey";
import { Notes } from "./Notes";
import { Study } from "./Study";
import { Work } from "./Work";
import { trackPageView } from "../lib/analytics";
import { careerYears, impactStories } from "../lib/story";
import type { Content } from "../lib/types";
import type { ContentSource } from "../hooks/useContent";
import { useHash } from "../hooks/useReducedMotion";
import { useCinematic } from "../motion/useCinematic";
import { scrollToId } from "../motion/scroll";

const Globe = lazy(() => import("../scene/Globe"));

function useMeta(content: Content) {
  const profile = content.profile[0];
  useEffect(() => {
    if (!profile) return;
    const title = `${profile.name} — ${profile.title}`;
    document.title = title;
    const set = (selector: string, value: string) => {
      document.querySelector(selector)?.setAttribute("content", value);
    };
    set('meta[name="description"]', profile.introduction);
    set('meta[property="og:title"]', title);
    set('meta[property="og:description"]', profile.introduction);
    set('meta[name="twitter:title"]', title);
    set('meta[name="twitter:description"]', profile.introduction);
    const site = (import.meta.env.VITE_SITE_URL || window.location.origin).replace(/\/$/, "");
    set('meta[property="og:url"]', `${site}/`);
    set('meta[property="og:image"]', `${site}/media/og.jpg`);
    set('meta[name="twitter:image"]', `${site}/media/og.jpg`);
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement("link");
      canonical.rel = "canonical";
      document.head.appendChild(canonical);
    }
    canonical.href = `${site}/`;
  }, [profile]);
}

export function Site({
  content,
  source,
  reduced,
}: {
  content: Content;
  source: ContentSource;
  reduced: boolean;
}) {
  const profile = content.profile[0];
  const hash = useHash();
  const [paused, setPaused] = useState(false);
  const [missing, setMissing] = useState(false);
  const [staleNote, setStaleNote] = useState(false);
  const returnTo = useRef("#projects");
  const opener = useRef<HTMLElement | null>(null);
  const slug = hash.match(/^#work\/([a-z0-9-]+)$/)?.[1] ?? null;
  const project = slug ? content.projects.find((item) => item.slug === slug) ?? null : null;
  const showImpact = impactStories(content.projects).length > 0;
  const revision = content.projects.map((item) => item.slug).join("|");

  useMeta(content);
  useCinematic(!reduced, revision.length);

  useEffect(() => {
    trackPageView();
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle("reduce", reduced || paused);
  }, [reduced, paused]);

  useEffect(() => {
    if (source !== "stale") return;
    setStaleNote(true);
    const timer = window.setTimeout(() => setStaleNote(false), 7000);
    return () => window.clearTimeout(timer);
  }, [source]);

  useEffect(() => {
    if (!slug || project) return;
    setMissing(true);
    history.replaceState(null, "", "#projects");
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, [slug, project]);

  useEffect(() => {
    if (!missing) return;
    const timer = window.setTimeout(() => setMissing(false), 6000);
    return () => window.clearTimeout(timer);
  }, [missing]);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const anchor = (event.target as Element | null)?.closest?.("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href");
      if (!href?.startsWith("#") || href.length < 2) return;
      if (href.startsWith("#work/")) {
        const next = href.slice("#work/".length);
        if (!/^[a-z0-9-]+$/.test(next)) return;
        event.preventDefault();
        returnTo.current = window.location.hash.startsWith("#work/")
          ? "#projects"
          : window.location.hash || "#projects";
        opener.current = anchor;
        history.pushState(null, "", href);
        window.dispatchEvent(new PopStateEvent("popstate"));
        return;
      }
      const target = document.getElementById(href.slice(1));
      if (!target) return;
      event.preventDefault();
      if (!reduced) {
        document.documentElement.classList.add("is-turning");
        window.setTimeout(() => document.documentElement.classList.remove("is-turning"), 720);
      }
      history.pushState(null, "", href);
      scrollToId(target.id);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [reduced]);

  const closeProject = useCallback(() => {
    if (window.location.hash.startsWith("#work/")) {
      history.replaceState(null, "", returnTo.current || "#projects");
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
    opener.current?.focus();
  }, []);

  if (!profile) {
    return (
      <main className="privacy" id="main">
        <p className="eyebrow">Portfolio</p>
        <h1>More to come.</h1>
        <p>This portfolio is being updated. Please check back soon.</p>
      </main>
    );
  }

  return (
    <>
      <a className="skip" href="#main">
        Skip to content
      </a>
      <Intro reduced={reduced} />
      <Cursor enabled={!reduced && !paused} />
      <div className="veil" aria-hidden="true" />
      <Progress />
      <div className="field-fallback" aria-hidden="true" />
      <Suspense fallback={null}>
        <Globe animate={!reduced && !paused} />
      </Suspense>
      <Nav profile={profile} showImpact={showImpact} />
      <main id="main" data-source={source}>
        <Hero
          profile={profile}
          paused={paused}
          reduced={reduced}
          onToggle={() => setPaused((value) => !value)}
        />
        <Journey experiences={content.experiences} years={careerYears(content.experiences)} />
        <Craft content={content} />
        <Work content={content} />
        <Impact projects={content.projects} />
        <Notes content={content} />
        <Flight reduced={reduced || paused} />
        <Contact profile={profile} social={content.social_links} reduced={reduced} />
      </main>
      <Footer name={profile.name} />
      <Study project={project} content={content} onClose={closeProject} />
      <p className="status" role="status">
        {staleNote ? "Showing a saved portfolio while the latest version is unavailable." : ""}
        {missing ? "This project is no longer published." : ""}
      </p>
    </>
  );
}
