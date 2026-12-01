import { useState } from "react";
import { mediaFiles, mediaSlots, type MediaSlot } from "../content/media-slots";
import { CITIES, type CityId } from "../lib/story";
import type { VisualKind } from "../lib/types";

const COVERS = new Set([
  "automall-ai-search",
  "enterprise-knowledge",
  "ml-pipeline-optimization",
  "automall-conversational-ai",
  "expected-credit-loss",
  "recruitment-studio",
  "covid19-dashboard",
  "freshness-detector",
  "real-time-lead-scoring",
  "command-center-ask-ai",
  "qualification-bot",
  "test-drive-mcp",
  "genie-builder",
]);

function hash(value: string) {
  let seed = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    seed ^= value.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }
  return () => {
    seed += 0x6d2b79f5;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const tones: Record<VisualKind, [string, string, string]> = {
  search: ["#14343f", "#ff4d1c", "#f4efe6"],
  retrieval: ["#241c16", "#e7d3b1", "#ff4d1c"],
  pipeline: ["#161513", "#d7b06a", "#f4efe6"],
  chart: ["#10241c", "#f4efe6", "#d7b06a"],
  vision: ["#2a1412", "#ff4d1c", "#f4efe6"],
};

export function ProceduralCover({ kind, slug }: { kind: VisualKind; slug: string }) {
  const rand = hash(slug);
  const [bg, accent, paper] = tones[kind];
  const bars = Array.from({ length: 7 }, (_, i) => {
    const h = 18 + rand() * 58;
    return <rect key={i} x={18 + i * 16} y={88 - h} width="9" height={h} fill={i % 2 ? accent : paper} opacity={0.9} />;
  });
  return (
    <svg viewBox="0 0 160 120" role="img" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
      <rect width="160" height="120" fill={bg} />
      {kind === "chart" ? bars : null}
      {kind === "pipeline"
        ? [28, 52, 76].map((y, i) => (
            <rect key={y} x="18" y={y} width={70 + rand() * 60} height="10" rx="5" fill={i === 1 ? accent : paper} />
          ))
        : null}
      {kind === "search" || kind === "vision" ? (
        <>
          <circle cx="78" cy="58" r={kind === "vision" ? 28 : 34} fill="none" stroke={paper} strokeWidth="3" />
          <circle cx="78" cy="58" r="8" fill={accent} />
          <circle cx={108 + rand() * 10} cy={36} r="5" fill={accent} />
        </>
      ) : null}
      {kind === "retrieval"
        ? [0, 1, 2].map((i) => (
            <rect
              key={i}
              x={36 + i * 10}
              y={28 + i * 8}
              width="78"
              height="48"
              rx="4"
              fill={i === 2 ? paper : "#3a3128"}
              stroke={accent}
            />
          ))
        : null}
    </svg>
  );
}

export function Cover({
  slug,
  kind,
  remote,
}: {
  slug: string;
  kind: VisualKind;
  remote: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const src = !failed && remote ? remote : !failed && COVERS.has(slug) ? `/assets/work/${slug}-1200.webp` : null;
  if (!src) return <ProceduralCover kind={kind} slug={slug} />;
  return (
    <img
      src={src}
      alt=""
      width={1200}
      height={900}
      loading="lazy"
      decoding="async"
      sizes="(max-width: 800px) 92vw, 46vw"
      onError={() => setFailed(true)}
    />
  );
}

export function SlotVideo({ slot, reduced }: { slot: MediaSlot; reduced: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!mediaSlots[slot] || reduced || failed) return null;
  return (
    <video
      className="slot-video"
      src={mediaFiles[slot]}
      muted
      loop
      playsInline
      autoPlay
      preload="metadata"
      aria-hidden="true"
      onError={() => setFailed(true)}
    />
  );
}

export function CityPlate({ id, reduced }: { id: CityId; reduced: boolean }) {
  const city = CITIES[id];
  const slot: MediaSlot = id === "bengaluru" ? "cityBengaluru" : id === "delhi" ? "cityDelhi" : "cityDubai";
  const rand = hash(id);
  const buildings = Array.from({ length: 18 }, (_, i) => {
    const w = 6 + rand() * 10;
    const h = 16 + rand() * 48;
    const x = 8 + i * 8.2;
    return <rect key={i} x={x} y={112 - h} width={w} height={h} fill={i % 4 === 0 ? "#f4efe6" : "#1a120e"} opacity={0.88} />;
  });
  return (
    <div className={`plate plate-${id}`}>
      <SlotVideo slot={slot} reduced={reduced} />
      <svg viewBox="0 0 160 120" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`sky-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={city.dawn[0]} />
            <stop offset="0.55" stopColor={city.dawn[1]} />
            <stop offset="1" stopColor={city.dawn[2]} />
          </linearGradient>
        </defs>
        <rect width="160" height="120" fill={`url(#sky-${id})`} />
        <circle cx={id === "dubai" ? 28 : 118} cy={id === "dubai" ? 28 : 36} r="10" fill="#f4efe6" opacity={id === "dubai" ? 0.85 : 0.95} />
        {buildings}
        <rect y="108" width="160" height="12" fill="#120e0c" />
      </svg>
      <span className="plate-caption mono">
        {city.short}
        {city.pos ? ` · ${city.pos}` : ""}
      </span>
    </div>
  );
}

export function ContactStill({ reduced }: { reduced: boolean }) {
  return (
    <div className="plate plate-contact">
      <SlotVideo slot="contactLoop" reduced={reduced} />
      <svg viewBox="0 0 160 200" aria-hidden="true" preserveAspectRatio="xMidYMid slice">
        <rect width="160" height="200" fill="#16130f" />
        <rect y="150" width="160" height="50" fill="#2a2118" />
        <circle cx="80" cy="78" r="22" fill="#ff4d1c" opacity="0.9" />
        <rect x="76" y="98" width="8" height="52" fill="#d7b06a" />
        <rect x="48" y="146" width="64" height="6" rx="2" fill="#f4efe6" />
      </svg>
    </div>
  );
}
