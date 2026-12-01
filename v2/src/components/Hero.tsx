import { SlotVideo } from "./Art";
import { Arrow } from "./Chrome";
import { safeUrl } from "../lib/content";
import { mailHref } from "../lib/format";
import { placeCaption } from "../lib/story";
import { track } from "../lib/analytics";
import type { Profile } from "../lib/types";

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
        <div className="container hero-grid">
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
          <aside className="finder" aria-hidden="true">
            <SlotVideo slot="heroLoop" reduced={reduced || paused} />
            <i />
            <span>{place.code} / Night approach</span>
            <span>{place.pos || profile.location}</span>
          </aside>
        </div>
        <div className="container hero-foot">
          <p className="mono">{profile.location}</p>
          <a className="scroll-cue" href="#experience">
            Scroll <i />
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
