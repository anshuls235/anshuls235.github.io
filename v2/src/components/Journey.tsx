import { CityPlate } from "./Art";
import { monthYear, yearSpan } from "../lib/format";
import { CITIES, journeyStops, type CityId } from "../lib/story";
import type { Experience } from "../lib/types";

export function Journey({
  experiences,
  years,
  reduced,
}: {
  experiences: Experience[];
  years: number;
  reduced: boolean;
}) {
  const stops = journeyStops(experiences);
  const first = stops[0] ? CITIES[stops[0].city].name : "";
  const last = stops.at(-1) ? CITIES[stops.at(-1)!.city].name : "";
  const title =
    stops.length === 3 ? "Three cities.\nOne direction." : stops.length ? `${stops.length} cities.\nOne direction.` : "The route.";

  return (
    <section className="section tone-bone" id="experience" data-tone="bone" aria-labelledby="experience-heading">
      <div className="container">
        <div className="section-head reveal">
          <p className="eyebrow">01 — The route</p>
          <h2 id="experience-heading">
            {title.split("\n").map((line) => (
              <span key={line}>{line}</span>
            ))}
          </h2>
          <p className="dek">
            {first && last ? `${first} to ${last}. ` : ""}
            {years ? `${years} years` : "A career"} from enterprise software to production AI, told in the order it happened.
          </p>
        </div>
        {stops.map((stop) => (
          <article className="city" key={stop.city} id={`city-${stop.city}`}>
            <div className="city-visual">
              <p className="city-code">{CITIES[stop.city].short}</p>
              <CityPlate id={stop.city as CityId} reduced={reduced} />
              <p className="mono city-years">{yearSpan(stop.start, stop.end)}</p>
              <p className="city-name">{CITIES[stop.city].name}</p>
            </div>
            <ol className="roles">
              {stop.roles.map((role) => (
                <li className="role" key={role.id} id={role.slug}>
                  <p className="mono">
                    {monthYear(role.start_date)} — {monthYear(role.end_date)}
                    {role.end_date ? null : <span className="now">Now</span>}
                  </p>
                  <h3>{role.position}</h3>
                  <p className="company">{role.company}</p>
                  {role.highlights.length ? (
                    <ul>
                      {role.highlights.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ol>
          </article>
        ))}
      </div>
    </section>
  );
}
