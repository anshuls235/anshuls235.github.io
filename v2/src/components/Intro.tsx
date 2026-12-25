import { useEffect, useState } from "react";

export function Intro({ reduced }: { reduced: boolean }) {
  const [done, setDone] = useState(() => reduced || (location.hash.length > 1 && location.hash !== "#home"));

  useEffect(() => {
    if (done) return;
    document.documentElement.classList.add("is-intro");
    const timer = window.setTimeout(() => setDone(true), 1680);
    return () => window.clearTimeout(timer);
  }, [done]);

  useEffect(() => {
    if (done) document.documentElement.classList.remove("is-intro");
  }, [done]);

  if (done) return null;
  return (
    <div className="intro" role="status" aria-live="polite">
      <p className="intro-mark">AS</p>
      <p className="mono intro-route">Bengaluru · Delhi · Dubai</p>
      <span className="intro-bar" />
    </div>
  );
}
