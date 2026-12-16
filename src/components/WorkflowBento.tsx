"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { Reveal } from "@/components/ui/Reveal";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { cn } from "@/lib/utils";

export function WorkflowBento() {
  const [hoveredStep, setHoveredStep] = useState<number | null>(null);

  return (
    <section id="how-it-works" className="relative border-t border-white/[0.07] py-20 sm:py-24">
      <div className="max-w-6xl mx-auto px-4 sm:px-6">
        <Reveal>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10">
            <div>
              <div className="font-mono text-[11px] text-[#71717A] uppercase tracking-[0.14em]">
                01-03 · Workflow
              </div>
              <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-3xl font-semibold tracking-[-0.03em] text-[#FAFAFA] mt-1.5">
                From raw DDL to indexed migration
              </h2>
            </div>
            <Link
              href="/studio"
              className="group text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
            >
              <span>Open interactive workspace</span>
              <ArrowRight
                className="w-3.5 h-3.5 transition-transform group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
          </div>
        </Reveal>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 01: Paste Schema */}
          <Reveal delay={0.04}>
            <div
              onMouseEnter={() => setHoveredStep(1)}
              onMouseLeave={() => setHoveredStep(null)}
              className="h-full"
            >
              <SpotlightCard showTicks hoverLift className="h-full p-5 flex flex-col justify-between gap-5">
                {/* Animated Micro-Illustration: DDL / Prisma Window */}
                <div className="rounded-lg bg-[#050507] border border-white/[0.07] p-3 font-mono text-[10.5px] space-y-2">
                  <div className="flex items-center justify-between border-b border-white/[0.06] pb-2">
                    <span className="text-[#71717A]">schema.sql</span>
                    <div className="flex items-center gap-1">
                      <span
                        className={cn(
                          "px-1.5 py-px rounded text-[9.5px] border transition-colors",
                          hoveredStep === 1
                            ? "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35"
                            : "bg-white/[0.04] text-[#A1A1AA] border-white/[0.08]"
                        )}
                      >
                        PostgreSQL
                      </span>
                      <span
                        className={cn(
                          "px-1.5 py-px rounded text-[9.5px] border transition-colors",
                          hoveredStep === 1
                            ? "bg-[#6366F1]/15 text-[#A5B4FC] border-[#6366F1]/35"
                            : "bg-white/[0.04] text-[#71717A] border-white/[0.08]"
                        )}
                      >
                        Prisma
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1 text-[#A1A1AA]">
                    <div>
                      <span className="text-[#93C5FD]">CREATE TABLE</span>{" "}
                      <span className="text-[#FAFAFA]">orders</span> (
                    </div>
                    <div className="pl-3">
                      customer_id <span className="text-[#71717A]">BIGINT REFERENCES</span>{" "}
                      <span className="text-[#34D399]">customers</span>
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-3 ml-1 align-middle bg-[#FAFAFA]/80 animate-pulse"
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-mono text-[11px] text-[#71717A]">01 / Paste Schema</div>
                  <h3 className="text-base font-semibold text-[#FAFAFA]">
                    Zero-config SQL &amp; Prisma AST
                  </h3>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    Drop in PostgreSQL DDL or Prisma models. Quarry maps tables, foreign keys, and tuple widths client-side with live syntax diagnostics.
                  </p>
                </div>
              </SpotlightCard>
            </div>
          </Reveal>

          {/* Card 02: Stress at Scale */}
          <Reveal delay={0.1}>
            <div
              onMouseEnter={() => setHoveredStep(2)}
              onMouseLeave={() => setHoveredStep(null)}
              className="h-full"
            >
              <SpotlightCard showTicks hoverLift className="h-full p-5 flex flex-col justify-between gap-5">
                {/* Animated Micro-Illustration: Logarithmic Heat Scrubber */}
                <div className="rounded-lg bg-[#050507] border border-white/[0.07] p-3 space-y-2.5 font-mono">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="text-[#71717A]">SCALE SIMULATOR</span>
                    <span
                      className={cn(
                        "tabular-nums font-semibold transition-colors",
                        hoveredStep === 2 ? "text-[#FB7185]" : "text-[#FBBF24]"
                      )}
                    >
                      {hoveredStep === 2 ? "10M rows · Critical" : "100K rows · Warning"}
                    </span>
                  </div>

                  <div className="grid grid-cols-5 gap-1.5 items-end h-9 pt-1">
                    {[
                      { h: "25%", color: "bg-[#10B981]/70" },
                      { h: "40%", color: "bg-[#10B981]/80" },
                      { h: "60%", color: "bg-[#F59E0B]/85" },
                      {
                        h: hoveredStep === 2 ? "82%" : "68%",
                        color: hoveredStep === 2 ? "bg-[#F43F5E]/80" : "bg-[#F59E0B]/70",
                      },
                      {
                        h: hoveredStep === 2 ? "100%" : "50%",
                        color: hoveredStep === 2 ? "bg-[#F43F5E]" : "bg-white/15",
                      },
                    ].map((bar, i) => (
                      <div
                        key={i}
                        style={{ height: bar.h }}
                        className={cn("rounded-sm transition-all duration-300", bar.color)}
                      />
                    ))}
                  </div>

                  <div className="flex items-center justify-between text-[9.5px] text-[#71717A] tabular-nums">
                    <span>1K</span>
                    <span>10K</span>
                    <span>100K</span>
                    <span>1M</span>
                    <span className={hoveredStep === 2 ? "text-[#FB7185] font-semibold" : ""}>
                      10M
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-mono text-[11px] text-[#71717A]">02 / Stress at Scale</div>
                  <h3 className="text-base font-semibold text-[#FAFAFA]">
                    Expose sequential-scan cliffs
                  </h3>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    Sweep logarithmically from 1K to 10M rows across Read-Heavy, Balanced, and Write-Heavy profiles to spot unindexed FKs and sort bottlenecks.
                  </p>
                </div>
              </SpotlightCard>
            </div>
          </Reveal>

          {/* Card 03: Ship the Migration */}
          <Reveal delay={0.16}>
            <div
              onMouseEnter={() => setHoveredStep(3)}
              onMouseLeave={() => setHoveredStep(null)}
              className="h-full"
            >
              <SpotlightCard showTicks hoverLift className="h-full p-5 flex flex-col justify-between gap-5">
                {/* Animated Micro-Illustration: Before/After Diff */}
                <div className="rounded-lg bg-[#050507] border border-white/[0.07] p-3 font-mono text-[10.5px] space-y-2">
                  <div
                    className={cn(
                      "rounded px-2 py-1.5 border transition-all duration-300 flex items-center justify-between",
                      hoveredStep === 3
                        ? "bg-white/[0.02] border-white/[0.06] text-[#71717A] line-through"
                        : "bg-[#190B10] border-[#F43F5E]/40 text-[#FB7185]"
                    )}
                  >
                    <span>- Seq Scan on orders</span>
                    <span className="tabular-nums">37,242 ms</span>
                  </div>
                  <div
                    className={cn(
                      "rounded px-2 py-1.5 border transition-all duration-300 flex items-center justify-between",
                      hoveredStep === 3
                        ? "bg-[#091812] border-[#10B981]/45 text-[#34D399]"
                        : "bg-white/[0.03] border-white/[0.08] text-[#A1A1AA]"
                    )}
                  >
                    <span>+ CREATE INDEX CONCURRENTLY</span>
                    <span className="tabular-nums">7.3 ms</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="font-mono text-[11px] text-[#71717A]">
                    03 / Ship the Migration
                  </div>
                  <h3 className="text-base font-semibold text-[#FAFAFA]">
                    Production-safe SQL diffs
                  </h3>
                  <p className="text-xs leading-relaxed text-[#A1A1AA]">
                    Apply virtual fixes in one click, verify EXPLAIN ANALYZE latency drops live, and download timestamped non-locking SQL migrations.
                  </p>
                </div>
              </SpotlightCard>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
