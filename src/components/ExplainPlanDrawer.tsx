"use client";

import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Check, Copy, Layers, Terminal, Wrench, X } from "lucide-react";
import { cn, formatLatency, getHealthColors } from "@/lib/utils";
import type { QuerySimulationResult } from "@/types/schema";

interface ExplainPlanDrawerProps {
  queryResult: QuerySimulationResult;
  onClose: () => void;
  onApplyRelatedFixes: (issueIds: string[]) => void;
}

export function ExplainPlanDrawer({
  queryResult,
  onClose,
  onApplyRelatedFixes,
}: ExplainPlanDrawerProps) {
  const [compareMode, setCompareMode] = useState<"before" | "after">(
    queryResult.relatedIssueIds.length === 0 ? "after" : "before"
  );
  const [viewMode, setViewMode] = useState<"tree" | "raw">("tree");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const activeSnapshot =
    compareMode === "before"
      ? queryResult.beforePlan
      : queryResult.afterPlan;

  const healthColors = getHealthColors(activeSnapshot.status);
  const hasPendingFixes = queryResult.relatedIssueIds.length > 0;

  const handleCopyRaw = async () => {
    try {
      await navigator.clipboard.writeText(activeSnapshot.rawExplainText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <motion.div
      role="region"
      aria-label="EXPLAIN ANALYZE Execution Plan"
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 14 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      className="pointer-events-auto absolute inset-x-4 bottom-20 z-30 mx-auto max-w-4xl rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.88)] overflow-hidden flex flex-col max-h-[60vh]"
    >
      {/* Header */}
      <div className="px-4 py-2.5 bg-white/[0.025] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <span
            className={cn(
              "font-mono text-[10.5px] font-semibold px-2 py-0.5 rounded border shrink-0",
              healthColors.pill
            )}
          >
            {activeSnapshot.scanType}
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] shrink-0">
            {formatLatency(activeSnapshot.estimatedTimeMs)}
          </span>
          {queryResult.speedupMultiplier > 1.2 && (
            <span className="hidden sm:inline-flex font-mono text-[10.5px] tabular-nums text-[#34D399] bg-[#10B981]/10 border border-[#10B981]/30 px-2 py-0.5 rounded">
              {queryResult.speedupMultiplier}x faster · {queryResult.bufferReductionPct}% fewer heap pages
            </span>
          )}
          <span className="hidden md:inline font-mono text-[11px] text-[#71717A] truncate">
            {queryResult.prompt}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Before / After Toggle */}
          <div
            role="group"
            aria-label="Compare before and after index fix"
            className="inline-flex rounded-lg bg-[#050507] border border-white/[0.08] p-0.5"
          >
            {(
              [
                { id: "before", label: "Before Fix" },
                { id: "after", label: "After Fix" },
              ] as const
            ).map((opt) => {
              const active = compareMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCompareMode(opt.id)}
                  className={cn(
                    "relative px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap",
                    active ? "text-[#FAFAFA]" : "text-[#71717A] hover:text-[#D4D4D8]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="explain-mode-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-md bg-white/[0.11] border border-white/[0.1]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>

          {/* Visual Tree / Raw EXPLAIN Toggle */}
          <div
            role="group"
            aria-label="Plan view format"
            className="inline-flex rounded-lg bg-[#050507] border border-white/[0.08] p-0.5"
          >
            <button
              type="button"
              aria-pressed={viewMode === "tree"}
              onClick={() => setViewMode("tree")}
              className={cn(
                "px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                viewMode === "tree"
                  ? "bg-white/[0.11] text-[#FAFAFA]"
                  : "text-[#71717A] hover:text-[#D4D4D8]"
              )}
            >
              <Layers className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Tree</span>
            </button>
            <button
              type="button"
              aria-pressed={viewMode === "raw"}
              onClick={() => setViewMode("raw")}
              className={cn(
                "px-2 py-1 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                viewMode === "raw"
                  ? "bg-white/[0.11] text-[#FAFAFA]"
                  : "text-[#71717A] hover:text-[#D4D4D8]"
              )}
            >
              <Terminal className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Raw</span>
            </button>
          </div>

          {hasPendingFixes && (
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={() => {
                onApplyRelatedFixes(queryResult.relatedIssueIds);
                setCompareMode("after");
              }}
              className="h-7 px-2.5 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
            >
              <Wrench className="w-3 h-3" aria-hidden="true" />
              <span>Apply Index ({queryResult.relatedIssueIds.length})</span>
            </motion.button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Close execution plan drawer"
            className="h-7 w-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-3">
        {/* SQL Query & Telemetry Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-[1.4fr_1fr] gap-3">
          <pre className="font-mono text-[11px] leading-relaxed text-[#E4E4E7] bg-[#050507] border border-white/[0.08] rounded-lg p-2.5 whitespace-pre-wrap break-words">
            {queryResult.sql}
          </pre>

          <div className="grid grid-cols-3 gap-2">
            <div className="rounded-lg bg-[#050507] border border-white/[0.08] p-2.5">
              <div className="font-mono text-[9.5px] uppercase text-[#71717A]">Scanned</div>
              <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                {activeSnapshot.estimatedRowsScanned.toLocaleString("en-US")}
              </div>
              <div className="font-mono text-[10px] text-[#71717A]">
                -&gt; {activeSnapshot.rowsReturned} ret
              </div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-white/[0.08] p-2.5">
              <div className="font-mono text-[9.5px] uppercase text-[#71717A]">Buffers</div>
              <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                {activeSnapshot.totalSharedBuffers.toLocaleString("en-US")}
              </div>
              <div className="font-mono text-[10px] text-[#71717A]">8KB pages</div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-white/[0.08] p-2.5">
              <div className="font-mono text-[9.5px] uppercase text-[#71717A]">Tables</div>
              <div className="font-mono text-[11px] font-semibold text-[#FAFAFA] mt-0.5 truncate">
                {queryResult.involvedTables.join(", ")}
              </div>
              <div className="font-mono text-[10px] text-[#71717A]">
                {queryResult.source}
              </div>
            </div>
          </div>
        </div>

        {/* Visual Execution Plan Tree OR Raw EXPLAIN Text */}
        {viewMode === "tree" ? (
          <div className="rounded-lg bg-[#050507] border border-white/[0.08] p-3 space-y-2.5">
            {activeSnapshot.steps.map((step, i) => (
              <div
                key={`${step.nodeType}-${i}`}
                style={{ marginLeft: `${step.depth * 18}px` }}
                className={cn(
                  "rounded-lg border p-2.5 space-y-1.5",
                  step.isWarning
                    ? "bg-[#190B10]/60 border-[#F43F5E]/35"
                    : "bg-white/[0.025] border-white/[0.08]"
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {step.depth > 0 && (
                      <span className="font-mono text-xs text-[#71717A]" aria-hidden="true">
                        └─
                      </span>
                    )}
                    <span
                      className={cn(
                        "font-mono text-xs font-semibold",
                        step.isWarning ? "text-[#FB7185]" : "text-[#34D399]"
                      )}
                    >
                      {step.nodeType}
                      {step.relation ? ` on ${step.relation}` : ""}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums shrink-0">
                    <span className="text-[#A1A1AA]">
                      {step.sharedBuffers.toLocaleString("en-US")} bufs
                    </span>
                    <span className="text-[#FAFAFA] font-semibold">
                      {formatLatency(step.actualMs)}
                    </span>
                  </div>
                </div>

                {/* Cost % Bar */}
                <div className="flex items-center gap-2">
                  <div className="flex-1 h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                    <div
                      style={{ width: `${Math.max(4, step.costPct)}%` }}
                      className={cn(
                        "h-full rounded-full transition-all duration-300",
                        step.isWarning ? "bg-[#F43F5E]" : "bg-[#10B981]"
                      )}
                    />
                  </div>
                  <span className="font-mono text-[10px] tabular-nums text-[#71717A] w-14 text-right">
                    {step.costPct}% cost
                  </span>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-[10.5px] text-[#A1A1AA]">
                  <span>{step.detail}</span>
                  <span className="tabular-nums text-[#71717A]">
                    rows: {step.rows.toLocaleString("en-US")} -&gt; {step.rowsReturned}
                  </span>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="rounded-lg bg-[#050507] border border-white/[0.08] overflow-hidden">
            <div className="flex items-center justify-between px-3 py-1.5 bg-white/[0.025] border-b border-white/[0.07]">
              <span className="font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                EXPLAIN (ANALYZE, BUFFERS)
              </span>
              <button
                type="button"
                onClick={handleCopyRaw}
                className="h-6 px-2 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] font-mono text-[10px] text-[#D4D4D8] inline-flex items-center gap-1"
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                    <span className="text-[#34D399]">Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>Copy EXPLAIN</span>
                  </>
                )}
              </button>
            </div>
            <pre className="p-3 font-mono text-[11px] leading-relaxed text-[#E4E4E7] whitespace-pre-wrap break-words">
              {activeSnapshot.rawExplainText}
            </pre>
          </div>
        )}

        <p className="text-[11.5px] text-[#A1A1AA]">{activeSnapshot.notes}</p>
      </div>
    </motion.div>
  );
}
