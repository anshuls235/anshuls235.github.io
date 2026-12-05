import { useEffect, useState } from "react";
import { configuredProject, fetchContent, loadFallback } from "../lib/content";
import type { Content } from "../lib/types";

export type ContentSource = "fallback" | "live" | "stale";

export function useContent() {
  const [content, setContent] = useState<Content>(() => loadFallback());
  const [source, setSource] = useState<ContentSource>("fallback");

  useEffect(() => {
    const config = configuredProject();
    if (!config) {
      setSource("stale");
      return;
    }
    let cancel = false;
    fetchContent(config)
      .then((fresh) => {
        if (cancel) return;
        setContent((current) => {
          if (JSON.stringify(current) === JSON.stringify(fresh)) return current;
          return fresh;
        });
        setSource("live");
      })
      .catch(() => {
        if (!cancel) setSource("stale");
      });
    return () => {
      cancel = true;
    };
  }, []);

  return { content, source };
}
