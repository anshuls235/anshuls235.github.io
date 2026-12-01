import { ContactStill } from "./Art";
import { track } from "../lib/analytics";
import { safeUrl } from "../lib/content";
import { mailHref } from "../lib/format";
import type { Profile, SocialLink } from "../lib/types";

const STARTERS = ["I have an AI idea", "Let’s collaborate", "Just saying hello"];

export function Contact({
  profile,
  social,
  reduced,
}: {
  profile: Profile;
  social: SocialLink[];
  reduced: boolean;
}) {
  const resume = safeUrl(profile.resume_url);
  return (
    <section className="section tone-bone contact" id="contact" data-tone="bone" aria-labelledby="contact-heading">
      <div className="container contact-grid">
        <div>
          <p className="eyebrow">06 — Last stop · {profile.location}</p>
          <h2 id="contact-heading">
            <span>Great things</span>
            <span className="is-italic">start with hello.</span>
          </h2>
          <p className="dek">Based in {profile.location}. Pick a conversation, or write in your own words.</p>
          <div className="starters">
            {STARTERS.map((subject) => {
              const href = mailHref(profile.email, subject);
              if (!href) return null;
              return (
                <a key={subject} href={href} onClick={() => track("contact_action")}>
                  {subject}
                  <span aria-hidden="true">↗</span>
                </a>
              );
            })}
          </div>
          <div className="contact-meta">
            <a href={mailHref(profile.email) ?? "#contact"} onClick={() => track("contact_action")}>
              {profile.email}
            </a>
            <div className="socials">
              {social.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => track("social_click", { platform: link.network.toLowerCase() })}
                >
                  {link.network}
                  <span className="sr-only"> (opens in a new tab)</span>
                </a>
              ))}
            </div>
            {resume ? (
              <a className="btn btn-fill" href={resume} download onClick={() => track("cv_download")}>
                Download CV
              </a>
            ) : null}
          </div>
        </div>
        <ContactStill reduced={reduced} />
      </div>
    </section>
  );
}
