"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronDown,
  ChevronUp,
  Loader2,
  Play,
  Search,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import { cn, formatLatency, getHealthColors } from "@/lib/utils";
import type { QuerySimulationResult } from "@/types/schema";

interface QueryBarProps {
  exampleQueries: string[];
  queryResult: QuerySimulationResult | null;
  isLoading: boolean;
  errorMessage: string | null;
  onRunQuery: (prompt: string) => void;
  onClearQuery: () => void;
  onApplyRelatedFixes: (issueIds: string[]) => void;
}

export function QueryBar({
  exampleQueries,
  queryResult,
  isLoading,
  errorMessage,
  onRunQuery,
  onClearQuery,
  onApplyRelatedFixes,
}: QueryBarProps) {
  const [input, setInput] = useState("");
  const [isExamplesOpen, setIsExamplesOpen] = useState(false);
  const [isPlanExpanded, setIsPlanExpanded] = useState(true);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        if (exampleQueries.length > 0) {
          setIsExamplesOpen(true);
        }
      } else if (e.key === "Escape") {
        setIsExamplesOpen(false);
        inputRef.current?.blur();
      }
    };
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsExamplesOpen(false);
      }
    };

    window.addEventListener("keydown", handleGlobalKeyDown);
    window.addEventListener("mousedown", handleOutside);
    return () => {
      window.removeEventListener("keydown", handleGlobalKeyDown);
      window.removeEventListener("mousedown", handleOutside);
    };
  }, [exampleQueries.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    setIsExamplesOpen(false);
    setIsPlanExpanded(true);
    onRunQuery(input.trim());
  };

  const handleSelectExample = (example: string) => {
    setInput(example);
    setIsExamplesOpen(false);
    setIsPlanExpanded(true);
    onRunQuery(example);
  };

  const healthColors = queryResult ? getHealthColors(queryResult.status) : null;

  return (
    <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex flex-col items-center">
      <div ref={containerRef} className="pointer-events-auto relative w-full max-w-[560px]">
        {/* Slim Floating Glass Command Bar */}
        <form
          onSubmit={handleSubmit}
          className="h-10 flex items-center gap-1.5 bg-[#0B0B0E]/85 backdrop-blur-xl border border-white/[0.09] focus-within:border-white/25 rounded-xl px-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.75)] transition-colors"
        >
          <Search className="w-3.5 h-3.5 text-[#71717A] ml-1 shrink-0" aria-hidden="true" />
          <label htmlFor="query-stress-input" className="sr-only">
            Natural language query stress test
          </label>
          <input
            ref={inputRef}
            id="query-stress-input"
            type="text"
            value={input}
            onFocus={() => {
              if (!queryResult && exampleQueries.length > 0) {
                setIsExamplesOpen(true);
              }
            }}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Test a slow query... (e.g. unpaid orders for a customer)"
            className="flex-1 min-w-0 bg-transparent text-xs text-[#FAFAFA] placeholder:text-[#71717A] px-1.5 py-1 focus:outline-none"
          />

          {!queryResult && !input && (
            <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] font-mono text-[10px] text-[#71717A] shrink-0">
              ⌘K
            </kbd>
          )}

          {exampleQueries.length > 0 && (
            <button
              type="button"
              onClick={() => setIsExamplesOpen((prev) => !prev)}
              aria-expanded={isExamplesOpen}
              className={cn(
                "h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 border",
                isExamplesOpen
                  ? "bg-white/[0.1] text-[#FAFAFA] border-white/[0.14]"
                  : "bg-white/[0.03] hover:bg-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA] border-white/[0.07]"
              )}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Examples</span>
            </button>
          )}

          {queryResult && (
            <button
              type="button"
              onClick={() => {
                setInput("");
                onClearQuery();
              }}
              aria-label="Clear query plan"
              className="h-7 w-7 rounded-md text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.07] inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={!input.trim() || isLoading}
            className="h-7 px-3 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
            )}
            <span>Simulate</span>
          </motion.button>
        </form>

        {/* Focused Examples Popover (hidden by default so canvas stays uncluttered) */}
        <AnimatePresence>
          {isExamplesOpen && exampleQueries.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.985 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="mt-2 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5"
            >
              <div className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                Example Stress Queries
              </div>
              {exampleQueries.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSelectExample(q)}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-white/[0.06] flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="truncate">{q}</span>
                  <span className="font-mono text-[10px] text-[#71717A] shrink-0">Run</span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {/* Error banner */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-2 rounded-xl bg-[#190B10]/95 border border-[#F43F5E]/40 px-3 py-2 text-xs text-[#FB7185]"
          >
            {errorMessage}
          </div>
        )}

        {/* Simulated EXPLAIN ANALYZE Plan Card */}
        {queryResult && healthColors && (
          <div className="mt-2 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.09] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-white/[0.025] border-b border-white/[0.08]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "font-mono text-[10.5px] font-semibold px-1.5 py-0.5 rounded border shrink-0",
                    healthColors.pill
                  )}
                >
                  {queryResult.scanType}
                </span>
                <span className="font-mono text-xs text-[#FAFAFA] font-semibold tabular-nums shrink-0">
                  {formatLatency(queryResult.estimatedTimeMs)}
                </span>
                <span className="font-mono text-[11px] text-[#A1A1AA] tabular-nums truncate">
                  {queryResult.estimatedRowsScanned.toLocaleString("en-US")} rows scanned
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {queryResult.relatedIssueIds.length > 0 && (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => onApplyRelatedFixes(queryResult.relatedIssueIds)}
                    className="h-6 px-2.5 rounded-md bg-white hover:bg-zinc-200 text-[#050505] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                  >
                    <Wrench className="w-3 h-3" aria-hidden="true" />
                    <span>Fix Query ({queryResult.relatedIssueIds.length})</span>
                  </motion.button>
                )}
                <button
                  type="button"
                  onClick={() => setIsPlanExpanded((prev) => !prev)}
                  aria-expanded={isPlanExpanded}
                  aria-label={isPlanExpanded ? "Collapse execution plan" : "Expand execution plan"}
                  className="h-6 w-6 rounded text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/[0.08] inline-flex items-center justify-center"
                >
                  {isPlanExpanded ? (
                    <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            </div>

            {isPlanExpanded && (
              <div className="p-3 space-y-2.5 max-h-[260px] overflow-y-auto overscroll-contain">
                {/* Generated SQL */}
                <pre className="font-mono text-[11px] leading-relaxed text-[#E4E4E7] bg-[#050507] border border-white/[0.08] rounded-lg p-2.5 whitespace-pre-wrap break-words">
                  {queryResult.sql}
                </pre>

                {/* EXPLAIN ANALYZE Tree */}
                <div className="bg-[#050507] border border-white/[0.08] rounded-lg p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A] uppercase tracking-wider mb-1">
                    <span>EXPLAIN (ANALYZE, COSTS)</span>
                    <span>Tables: {queryResult.involvedTables.join(", ")}</span>
                  </div>
                  {queryResult.steps.map((step, i) => (
                    <div
                      key={`${step.nodeType}-${i}`}
                      style={{ paddingLeft: `${step.depth * 14}px` }}
                      className="font-mono text-[11px] leading-snug"
                    >
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span
                          className={cn(
                            "font-semibold",
                            step.isWarning ? "text-[#FB7185]" : "text-[#34D399]"
                          )}
                        >
                          {step.depth > 0 ? "-> " : ""}
                          {step.nodeType}
                          {step.relation ? ` on ${step.relation}` : ""}
                        </span>
                        <span className="text-[#71717A] tabular-nums">
                          (cost={step.costRange} rows={step.rows.toLocaleString("en-US")}) (actual time={formatLatency(step.actualMs)})
                        </span>
                      </div>
                      <div className="text-[#A1A1AA] text-[10.5px] pl-3">
                        {step.detail}
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-[11.5px] text-[#A1A1AA]">{queryResult.notes}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
