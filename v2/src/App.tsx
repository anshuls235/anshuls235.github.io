import { NotFound, Privacy } from "./components/Privacy";
import { Site } from "./components/Site";
import { useContent } from "./hooks/useContent";
import { usePathname, useReducedMotion } from "./hooks/useReducedMotion";

export function App() {
  const path = usePathname();
  const reduced = useReducedMotion();
  const { content, source } = useContent();

  return (
    <>
      <div className="grain" aria-hidden="true" />
      {path.endsWith("/privacy") ? (
        <Privacy />
      ) : path === "/" ? (
        <Site content={content} source={source} reduced={reduced} />
      ) : (
        <NotFound />
      )}
    </>
  );
}
