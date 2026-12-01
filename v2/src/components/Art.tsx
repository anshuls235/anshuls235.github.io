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
  search: ["#0c1424", "#e8a84a", "#f4efe6"],
  retrieval: ["#101828", "#f2d7a2", "#e8a84a"],
  pipeline: ["#0b1018", "#e8a84a", "#f4efe6"],
  chart: ["#101820", "#f4efe6", "#e8a84a"],
  vision: ["#141820", "#e8a84a", "#f4efe6"],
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

const CHAPTERS: Record<CityId, { webp: string; jpg: string; width: number; height: number }> = {
  bengaluru: { webp: "/media/section-lattice.webp", jpg: "/media/section-lattice.jpg", width: 2560, height: 1428 },
  delhi: { webp: "/media/section-desert.webp", jpg: "/media/section-desert.jpg", width: 2560, height: 1428 },
  dubai: { webp: "/media/section-coast.webp", jpg: "/media/section-coast.jpg", width: 2560, height: 1448 },
};

export function CityPlate({ id }: { id: CityId }) {
  const city = CITIES[id];
  const plate = CHAPTERS[id];
  return (
    <div className={`plate plate-${id}`}>
      <div className="plate-shift">
        <picture>
          <source srcSet={plate.webp} type="image/webp" />
          <img src={plate.jpg} alt="" width={plate.width} height={plate.height} loading="lazy" decoding="async" />
        </picture>
      </div>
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
        <rect width="160" height="200" fill="#0c1424" />
        <rect y="150" width="160" height="50" fill="#070910" />
        <circle cx="80" cy="78" r="22" fill="#e8a84a" opacity="0.92" />
        <rect x="76" y="98" width="8" height="52" fill="#c9d0dc" />
        <rect x="48" y="146" width="64" height="6" rx="2" fill="#f4efe6" />
      </svg>
    </div>
  );
}
