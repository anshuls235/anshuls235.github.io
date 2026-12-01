import { useEffect, useState } from "react";
import { Arrow } from "./Chrome";
import { safeUrl } from "../lib/content";
import { mailHref } from "../lib/format";
import { placeCaption } from "../lib/story";
import { track } from "../lib/analytics";
import type { Profile } from "../lib/types";

function useNarrow() {
  const [narrow, setNarrow] = useState(() => window.matchMedia("(max-width: 800px)").matches);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 800px)");
    const sync = () => setNarrow(query.matches);
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  return narrow;
}

function HeroFilm({ reduced }: { reduced: boolean }) {
  const narrow = useNarrow();
  const [ready, setReady] = useState(false);
  const poster = narrow ? "/media/hero-poster-mobile.jpg" : "/media/hero-poster.jpg";

  return (
    <div className="hero-film" aria-hidden="true">
      <picture>
        <source media="(max-width: 800px)" srcSet="/media/hero-poster-mobile.jpg" />
        <img
          src="/media/hero-poster.jpg"
          alt=""
          width={narrow ? 1080 : 1920}
          height={narrow ? 1920 : 1080}
          decoding="async"
          fetchPriority="high"
        />
      </picture>
      {reduced ? null : (
        <video
          key={narrow ? "mobile" : "desktop"}
          muted
          autoPlay
          playsInline
          loop
          preload="metadata"
          poster={poster}
          className={ready ? "is-ready" : undefined}
          ref={(node) => {
            if (node) node.muted = true;
          }}
          onPlaying={() => setReady(true)}
        >
          {narrow ? (
            <>
              <source src="/media/hero-loop-mobile.webm" type="video/webm" />
              <source src="/media/hero-loop-mobile.mp4" type="video/mp4" />
            </>
          ) : (
            <>
              <source src="/media/hero-loop.webm" type="video/webm" />
              <source src="/media/hero-loop.mp4" type="video/mp4" />
            </>
          )}
        </video>
      )}
    </div>
  );
}

export function Hero({
  profile,
  paused,
  reduced,
  onToggle,
}: {
  profile: Profile;
  paused: boolean;
  reduced: boolean;
  onToggle: () => void;
}) {
  const lines = profile.headline.split("\n").map((line) => line.trim()).filter(Boolean);
  const place = placeCaption(profile.location);
  const resume = safeUrl(profile.resume_url);
  const focus = profile.current_focus.split("·").map((part) => part.trim()).filter(Boolean);

  return (
    <>
      <section className="hero" id="home" data-tone="ink" aria-labelledby="hero-heading">
        <HeroFilm reduced={reduced || paused} />
        <div className="hero-scrim" />
        <div className="container hero-layout">
          <div className="hero-copy">
            <p className="eyebrow">{profile.title}</p>
            <h1 id="hero-heading">
              {profile.name.split(" ").map((part) => (
                <span key={part}>{part}</span>
              ))}
            </h1>
            <p className="lead">
              {lines.map((line, index) => (
                <span key={line} className={index === 0 ? "is-italic" : undefined}>
                  {line}
                </span>
              ))}
            </p>
            <p className="dek">{profile.introduction}</p>
            <div className="hero-actions">
              <a className="btn btn-fill" href="#projects">
                See the work <Arrow />
              </a>
              {resume ? (
                <a
                  className="btn"
                  href={resume}
                  download
                  onClick={() => track("cv_download")}
                >
                  Download CV
                </a>
              ) : null}
            </div>
          </div>
          <div className="hero-foot">
            <p className="mono">{place.code} · {profile.location}</p>
            <a className="scroll-cue" href="#experience">
              The route <i />
            </a>
            {reduced ? null : (
              <button
                className="text-btn"
                type="button"
                aria-pressed={paused}
                onClick={onToggle}
              >
                {paused ? "Play motion" : "Pause motion"}
              </button>
            )}
          </div>
        </div>
      </section>
      {focus.length ? (
        <div className="marquee" aria-hidden="true">
          <div className="marquee-track">
            {[0, 1].map((copy) => (
              <p key={copy}>
                {focus.map((item) => (
                  <span key={`${copy}-${item}`}>
                    {item}
                    <i />
                  </span>
                ))}
              </p>
            ))}
          </div>
        </div>
      ) : null}
      <section className="thesis" id="thesis" data-tone="ink" aria-label="Current focus">
        <div className="container thesis-inner">
          <p className="eyebrow">Now · {profile.location}</p>
          <ul className="focus-list">
            {focus.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
          {mailHref(profile.email) ? (
            <a
              className="thesis-mail"
              href={mailHref(profile.email)!}
              onClick={() => track("contact_action")}
            >
              {profile.email}
            </a>
          ) : null}
        </div>
      </section>
    </>
  );
}
