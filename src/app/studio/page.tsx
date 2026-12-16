"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { QuarryWorkspace } from "@/components/QuarryWorkspace";
import { StudioSkeletonShell } from "@/components/ui/Skeleton";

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
  const authErrorParam = searchParams.get("auth_error");
  const resolvedScale = parseScaleParam(scaleParam, presetParam);

  return (
    <QuarryWorkspace
      key={`${presetParam ?? "default"}-${resolvedScale}`}
      initialPresetId={presetParam ?? undefined}
      initialBaseScale={resolvedScale}
      authError={authErrorParam}
    />
  );
}

export default function StudioPage() {
  return (
    <Suspense fallback={<StudioSkeletonShell />}>
      <StudioContent />
    </Suspense>
  );
}
