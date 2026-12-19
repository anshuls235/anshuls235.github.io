export function Privacy() {
  return (
    <main className="privacy" id="main">
      <a className="text-btn" href="/">
        ← Back to the portfolio
      </a>
      <p className="eyebrow">A smaller data footprint</p>
      <h1>Privacy, by design.</h1>
      <p>
        This portfolio uses minimal, optional first-party analytics to understand which work visitors find useful. Analytics runs only when configured; the site works without it. The cinematic version uses the same endpoint and the same choices as the original site.
      </p>
      <h2>What may be collected</h2>
      <p>
        Page and project views; project, profile, CV and contact link clicks; time of the event; the page path without its query string; referring domain; and simple campaign labels (UTM source, medium and campaign). Email contents, search queries, contact details and full referring URLs are never sent by the analytics client.
      </p>
      <p>
        A random session marker lives only in this page’s memory for up to 30 minutes. It is not saved in cookies or browser storage. Reloading a page starts a new marker, so session counts are approximate, not a count of unique people.
      </p>
      <h2>What is left out</h2>
      <p>
        No advertising cookies, persistent visitor identifiers, fingerprints, precise location, or named visitor profiles. This application does not store raw or hashed IP addresses or user-agent strings. The hosting and database providers necessarily receive network requests and may retain operational logs under their own policies.
      </p>
      <h2>Your choices</h2>
      <p>
        Do Not Track and Global Privacy Control disable analytics requests. Blocking JavaScript or the analytics endpoint also prevents tracking and does not prevent reading this site.
      </p>
      <h2>Storage and access</h2>
      <p>
        Analytics is sent to a Supabase Edge Function and stored in private database tables. It is available only to the site owner for portfolio reporting. Analytics is retained for historical portfolio reporting. Automatic deletion is currently disabled. No analytics is sold or made publicly readable. Client-side measurement cannot guarantee that every visit is counted.
      </p>
      <h2>External links</h2>
      <p>
        Links to GitHub, LinkedIn, Medium, Kaggle and other sites open services with their own privacy practices. No embedded third-party social widgets, tracking pixels, remote fonts or video players are used here.
      </p>
      <h2>Questions</h2>
      <p>
        Email <a href="mailto:anshuls235@gmail.com">anshuls235@gmail.com</a> about this site or its privacy practices.
      </p>
      <p className="mono">Last updated: 1 December 2026.</p>
    </main>
  );
}

export function NotFound() {
  return (
    <main className="privacy" id="main">
      <p className="eyebrow">404</p>
      <h1>This page is not on the route.</h1>
      <p>
        <a href="/">Return to the portfolio</a>
      </p>
    </main>
  );
}
