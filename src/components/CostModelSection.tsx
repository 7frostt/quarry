"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import { Terminal } from "lucide-react";
import {
  calcCompositeSortPenaltyMs,
  calcIndexedLookupMs,
  calcUnindexedJoinMs,
  calcWritePenaltyMs,
} from "@/lib/costEngine";
import { cn, formatLatency } from "@/lib/utils";
import { Reveal } from "@/components/ui/Reveal";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { Skeleton } from "@/components/ui/Skeleton";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import type { WorkloadProfile } from "@/types/schema";

const WORKLOADS: { id: WorkloadProfile; label: string; ratio: string; readWeight: number; writeWeight: number }[] = [
  { id: "read-heavy", label: "Read-Heavy", ratio: "80/20", readWeight: 1.35, writeWeight: 0.4 },
  { id: "balanced", label: "Balanced", ratio: "50/50", readWeight: 1.0, writeWeight: 1.0 },
  { id: "write-heavy", label: "Write-Heavy", ratio: "20/80", readWeight: 0.65, writeWeight: 1.75 },
];

export function CostModelSection() {
  const [workload, setWorkload] = useState<WorkloadProfile>("balanced");
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleWorkloadChange = (next: WorkloadProfile) => {
    if (next === workload) return;
    setWorkload(next);
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsUpdating(true);
    timerRef.current = setTimeout(() => setIsUpdating(false), 230);
  };

  const activeConfig = WORKLOADS.find((w) => w.id === workload) ?? WORKLOADS[1];
  const tupleBytes = 368;

  const rows = [
    {
      operation: "B-Tree Index Lookup",
      complexity: "O(log2 N)",
      at1k: calcIndexedLookupMs(1_000, tupleBytes),
      at10m: calcIndexedLookupMs(10_000_000, tupleBytes),
      note: "Tree traversal + heap page fetch",
      tone: "emerald" as const,
    },
    {
      operation: "Unindexed FK Join",
      complexity: "O(N)",
      at1k: calcUnindexedJoinMs(1_000, tupleBytes, activeConfig.readWeight),
      at10m: calcUnindexedJoinMs(10_000_000, tupleBytes, activeConfig.readWeight),
      note: "Sequential scan + >50K child join amplification",
      tone: "rose" as const,
    },
    {
      operation: "Missing Composite Sort",
      complexity: "O(K log K)",
      at1k: calcCompositeSortPenaltyMs(1_000, tupleBytes, activeConfig.readWeight, true),
      at10m: calcCompositeSortPenaltyMs(10_000_000, tupleBytes, activeConfig.readWeight, true),
      note: "Leading FK slice heap fetch + top-N filesort",
      tone: "amber" as const,
    },
    {
      operation: "Write Amplification",
      complexity: "O(I * log N)",
      at1k: calcWritePenaltyMs(6, 1_000, tupleBytes, activeConfig.writeWeight),
      at10m: calcWritePenaltyMs(6, 10_000_000, tupleBytes, activeConfig.writeWeight),
      note: `6 B-Tree indexes under ${activeConfig.label} (${activeConfig.ratio})`,
      tone: workload === "write-heavy" ? ("amber" as const) : ("neutral" as const),
    },
  ];

  const max10m = Math.max(...rows.map((r) => r.at10m), 1);

  return (
    <section id="engine" className="relative border-t border-white/[0.07] py-20 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
        <Reveal className="lg:col-span-5 space-y-4">
          <div className="font-mono text-[11px] text-[#71717A] uppercase tracking-[0.14em]">
            Deterministic Cost Model
          </div>
          <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#FAFAFA]">
            Real query math, not random numbers
          </h2>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Local seed databases hide slow schemas. With 500 rows, an unindexed foreign key finishes in 1 ms. At 10M rows, that exact same join forces PostgreSQL to scan gigabytes of heap pages.
          </p>
          <p className="text-sm text-[#A1A1AA] leading-relaxed">
            Quarry computes deterministic B-Tree (<code className="font-mono text-xs text-[#E4E4E7]">O(log2 N)</code>) versus Sequential Scan (<code className="font-mono text-xs text-[#E4E4E7]">O(N)</code>) curves weighted by tuple byte width, wide <code className="font-mono text-xs text-[#E4E4E7]">JSONB</code> columns, and PostgreSQL leftmost-prefix index rules.
          </p>

          <div className="pt-2 space-y-2.5 text-xs text-[#D4D4D8] font-mono">
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
              <span>5 deterministic bottleneck detectors</span>
            </div>
            <div className="flex items-center gap-2">
              <Terminal className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
              <span>Zero database credentials or sign-in required</span>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.08} className="lg:col-span-7">
          <SpotlightCard showTicks className="overflow-hidden bg-[#0A0A0D]/90">
            {/* Header with live Workload Switch */}
            <div className="px-4 py-3 bg-white/[0.02] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="text-xs font-mono text-[#FAFAFA] font-medium">
                  Cost Engine Scaling Profile
                </div>
                <div className="text-[10.5px] font-mono text-[#71717A]">
                  368B tuple width · {activeConfig.label} ({activeConfig.ratio})
                </div>
              </div>

              <div
                role="group"
                aria-label="Cost model workload profile"
                className="inline-flex rounded-md bg-[#050507] border border-white/[0.08] p-0.5"
              >
                {WORKLOADS.map((opt) => {
                  const active = workload === opt.id;
                  return (
                    <motion.button
                      key={opt.id}
                      type="button"
                      whileTap={{ scale: 0.96 }}
                      aria-pressed={active}
                      onClick={() => handleWorkloadChange(opt.id)}
                      className={cn(
                        "relative px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap",
                        active ? "text-[#FAFAFA]" : "text-[#71717A] hover:text-[#D4D4D8]"
                      )}
                    >
                      {active && (
                        <motion.span
                          layoutId="cost-workload-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded bg-white/[0.11] border border-white/[0.1]"
                        />
                      )}
                      <span className="relative z-10">{opt.label}</span>
                    </motion.button>
                  );
                })}
              </div>
            </div>

            <div className="divide-y divide-white/[0.05]">
              {rows.map((row) => {
                const barWidthPct = Math.max(2, Math.round((row.at10m / max10m) * 100));
                const barColor =
                  row.tone === "emerald"
                    ? "bg-[#10B981]"
                    : row.tone === "rose"
                      ? "bg-[#F43F5E]"
                      : row.tone === "amber"
                        ? "bg-[#F59E0B]"
                        : "bg-white/40";
                const textColor =
                  row.tone === "emerald"
                    ? "text-[#34D399]"
                    : row.tone === "rose"
                      ? "text-[#FB7185]"
                      : row.tone === "amber"
                        ? "text-[#FBBF24]"
                        : "text-[#D4D4D8]";

                return (
                  <div
                    key={row.operation}
                    className="p-4 hover:bg-white/[0.02] transition-colors space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs font-semibold text-[#FAFAFA]">
                            {row.operation}
                          </span>
                          <span className="font-mono text-[10px] text-[#71717A] px-1.5 py-px rounded bg-white/[0.04] border border-white/[0.07]">
                            {row.complexity}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#71717A] mt-0.5">{row.note}</div>
                      </div>

                      {isUpdating ? (
                        <div className="flex items-center gap-3">
                          <Skeleton className="w-14 h-5" />
                          <Skeleton className="w-20 h-5" />
                        </div>
                      ) : (
                        <div className="flex items-center gap-4 font-mono text-xs tabular-nums">
                          <div className="text-right">
                            <div className="text-[9.5px] text-[#71717A] uppercase">1K</div>
                            <span className="text-[#34D399]">{formatLatency(row.at1k)}</span>
                          </div>
                          <div className="text-right min-w-[78px]">
                            <div className="text-[9.5px] text-[#71717A] uppercase">10M</div>
                            <RollingNumber
                              value={row.at10m}
                              format={formatLatency}
                              className={cn("font-semibold", textColor)}
                            />
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Animated Proportional Latency Bar */}
                    <div className="h-1.5 w-full rounded-full bg-white/[0.05] overflow-hidden">
                      <motion.div
                        initial={{ width: 0 }}
                        whileInView={{ width: `${barWidthPct}%` }}
                        animate={{ width: `${barWidthPct}%` }}
                        viewport={{ once: true, amount: 0.3 }}
                        transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                        className={cn("h-full rounded-full", barColor)}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </SpotlightCard>
        </Reveal>
      </div>
    </section>
  );
}
