import { useEffect, useRef } from "react";
import { getLenis } from "../motion/scroll";
import "../sky.css";

interface SkyControls {
  destroy(): void;
}

const CITIES = [
  ["bengaluru", "BLR", "Bengaluru"],
  ["delhi", "DEL", "Delhi NCR"],
  ["dubai", "DXB", "Dubai"],
] as const;

function Stat({ name, label, unit }: { name: string; label: string; unit: string }) {
  return (
    <div>
      <span className="mono">{label}</span>
      <strong data-hud={name}>0</strong>
      {unit ? <span className="mono">{unit}</span> : null}
    </div>
  );
}

export function Flight({ reduced }: { reduced: boolean }) {
  const rootRef = useRef<HTMLDivElement>(null);
  const reducedRef = useRef(reduced);
  reducedRef.current = reduced;

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    let dead = false;
    let sky: SkyControls | null = null;
    const onPlay = (event: Event) => {
      const flying = (event as CustomEvent<boolean>).detail;
      document.documentElement.classList.toggle("is-flying", flying);
      const lenis = getLenis();
      if (flying) lenis?.stop();
      else lenis?.start();
    };
    window.addEventListener("sky-play", onPlay);
    const loader = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        loader.disconnect();
        void import("portfolio-sky").then(({ initSky }) => {
          if (dead) return;
          sky = initSky(root, { base: import.meta.env.BASE_URL, isStill: () => reducedRef.current });
        });
      },
      { rootMargin: "400px" },
    );
    loader.observe(root);
    return () => {
      dead = true;
      loader.disconnect();
      window.removeEventListener("sky-play", onPlay);
      document.documentElement.classList.remove("is-flying");
      sky?.destroy();
    };
  }, []);

  return (
    <section className="flight-chapter" id="flight" data-tone="ink" aria-labelledby="flight-heading">
      <div className="sky" ref={rootRef} data-sky data-city="dubai" data-sky-mode="attract">
        <canvas data-sky-canvas aria-label="A paper plane gliding over a city" />
        <div className="sky-poster" aria-hidden="true" />
        <div className="sky-shade" aria-hidden="true" />
        <p className="sky-loading mono">
          <span data-sky-loading-label>Loading the city…</span>
          <span className="sky-progress">
            <i data-sky-progress />
          </span>
        </p>
        <div className="sky-cities" role="group" aria-label="Choose a city to fly over">
          {CITIES.map(([id, code, name]) => (
            <button key={id} type="button" data-city={id} aria-pressed={id === "dubai"}>
              <span className="mono">{code}</span>
              {name}
            </button>
          ))}
        </div>
        <div className="sky-speedlines" aria-hidden="true" />
        <div className="sky-clock" aria-hidden="true">
          <span className="mono">Time</span>
          <strong data-hud="time">75</strong>
          <span className="sky-meter" data-sky-meter>
            <i />
          </span>
          <span className="mono sky-meter-label">Boost</span>
          <span className="sky-bonus mono" data-sky-bonus />
        </div>
        <div className="sky-hud" aria-hidden="true">
          <Stat name="score" label="Score" unit="" />
          <Stat name="combo" label="Combo" unit="" />
          <Stat name="rings" label="Rings" unit="" />
          <Stat name="speed" label="Speed" unit="km/h" />
          <Stat name="alt" label="Height" unit="m" />
          <Stat name="vario" label="Climb" unit="m/s" />
          <p className="sky-chip sky-lift mono">Rising air</p>
          <p className="sky-chip sky-stall mono">Too slow — dive</p>
        </div>
        <p className="sky-count" data-sky-count aria-hidden="true" hidden />
        <div className="sky-pointer" data-sky-pointer aria-hidden="true" hidden>
          <span className="sky-pointer-arrow" />
          <span className="sky-pointer-ring" />
          <span className="mono" data-sky-pointer-distance />
        </div>
        <div className="sky-controls">
          <p className="mono sky-help">
            <span className="kbd">↑↓</span> climb <span className="kbd">←→</span> turn <span className="kbd">Space</span> boost <span className="kbd">R</span> restart · or aim with the mouse
          </p>
          <button type="button" className="box-button sky-boost-button" data-sky-boost>
            Hold to boost
          </button>
          <button type="button" className="box-button" data-sky-sound aria-pressed="true">
            Sound on
          </button>
          <button type="button" className="box-button" data-sky-assist aria-pressed="true">
            Assist on
          </button>
          <button type="button" className="box-button box-button-primary" data-sky-exit>
            Land
          </button>
        </div>
        <section className="sky-over" data-sky-over aria-label="Flight over" hidden>
          <p className="mono" data-over="cause">
            Landed
          </p>
          <h3>Flight over</h3>
          <dl>
            <div>
              <dt className="mono">Score</dt>
              <dd data-over="score">0</dd>
            </div>
            <div>
              <dt className="mono">Rings</dt>
              <dd data-over="rings">0</dd>
            </div>
            <div>
              <dt className="mono">Postcards</dt>
              <dd data-over="postcards">0</dd>
            </div>
            <div>
              <dt className="mono">Distance</dt>
              <dd data-over="distance">0</dd>
            </div>
            <div>
              <dt className="mono">Time aloft</dt>
              <dd data-over="time">0</dd>
            </div>
            <div>
              <dt className="mono">Best here</dt>
              <dd data-over="best">0</dd>
            </div>
          </dl>
          <p className="sky-stamps mono" data-over="stamps" />
          <div className="sky-over-actions">
            <button type="button" className="box-button box-button-primary" data-sky-relaunch>
              Fly again
            </button>
            <button type="button" className="box-button" data-sky-exit>
              Land
            </button>
          </div>
        </section>
        <p className="sky-credit mono">
          Buildings, roads and water:{" "}
          <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">
            © OpenStreetMap contributors
          </a>
        </p>
        <p className="sr-only" data-sky-status role="status" />
        <div className="container sky-card">
          <p className="eyebrow">06 — The flight</p>
          <h2 id="flight-heading">
            <span>Take the</span>
            <span className="is-italic">controls.</span>
          </h2>
          <p className="dek">
            A paper plane over the real streets of Bengaluru, Delhi and Dubai. Rings, thermals, boost, and a clock. The same machine as the live site, flown from here.
          </p>
          <div className="sky-invite">
            <button type="button" className="btn btn-fill" data-sky-play>
              Fly this city
            </button>
            <p className="mono">Hands off, it glides. Take over and beat the clock.</p>
          </div>
        </div>
      </div>
    </section>
  );
}
