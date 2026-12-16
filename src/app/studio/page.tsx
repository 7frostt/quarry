"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { QuarryWorkspace } from "@/components/QuarryWorkspace";

function parseScaleParam(raw: string | null, presetParam: string | null): number {
  if (raw) {
    const lower = raw.toLowerCase();
    const map: Record<string, number> = {
      "1k": 1_000,
      "10k": 10_000,
      "100k": 100_000,
      "1m": 1_000_000,
      "10m": 10_000_000,
    };
    if (map[lower]) return map[lower];
    const num = Number(raw);
    if (!Number.isNaN(num) && num >= 1_000 && num <= 10_000_000) {
      return Math.round(num);
    }
  }
  if (presetParam?.toLowerCase() === "saas") {
    return 10_000_000;
  }
  return 1_000_000;
}

function StudioContent() {
  const searchParams = useSearchParams();
  const presetParam = searchParams.get("preset");
  const scaleParam = searchParams.get("scale");
  const resolvedScale = parseScaleParam(scaleParam, presetParam);

  return (
    <QuarryWorkspace
      key={`${presetParam ?? "default"}-${resolvedScale}`}
      initialPresetId={presetParam ?? undefined}
      initialBaseScale={resolvedScale}
    />
  );
}

export default function StudioPage() {
  return (
    <Suspense
      fallback={
        <div className="h-screen w-screen bg-[#09090B] flex items-center justify-center text-xs font-mono text-[#71717A]">
          Initializing Quarry Studio...
        </div>
      }
    >
      <StudioContent />
    </Suspense>
  );
}
