"use client";

import { useState } from "react";
import { Play, Search, X, ChevronDown, ChevronUp, Wrench, Loader2 } from "lucide-react";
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
  const [isPlanExpanded, setIsPlanExpanded] = useState(true);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    setIsPlanExpanded(true);
    onRunQuery(input.trim());
  };

  const handleChipClick = (chip: string) => {
    setInput(chip);
    setIsPlanExpanded(true);
    onRunQuery(chip);
  };

  const healthColors = queryResult ? getHealthColors(queryResult.status) : null;

  return (
    <div className="pointer-events-none absolute top-3 left-3 right-3 z-20 flex flex-col items-center">
      <div className="pointer-events-auto w-full max-w-[680px]">
        {/* Search Input Bar */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-1.5 bg-[#111113]/95 backdrop-blur-sm border border-[#27272A] focus-within:border-[#6366F1] rounded-lg p-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.65)] transition-colors"
        >
          <Search className="w-4 h-4 text-[#71717A] ml-2 shrink-0" aria-hidden="true" />
          <label htmlFor="query-stress-input" className="sr-only">
            Natural language query stress test
          </label>
          <input
            id="query-stress-input"
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Test a query... e.g., 'Fetch 50 most recent unpaid orders for a customer'"
            className="flex-1 min-w-0 bg-transparent text-xs sm:text-[13px] text-[#FAFAFA] placeholder:text-[#71717A] px-1.5 py-1.5 focus:outline-none"
          />
          {queryResult && (
            <button
              type="button"
              onClick={() => {
                setInput("");
                onClearQuery();
              }}
              aria-label="Clear query plan"
              className="h-7 w-7 rounded text-[#71717A] hover:text-[#FAFAFA] hover:bg-[#1E1E24] inline-flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="h-7 px-3 rounded-md bg-[#6366F1] hover:bg-[#5558E6] disabled:opacity-45 text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
            )}
            <span>Simulate</span>
          </button>
        </form>

        {/* Example Query Chips */}
        {!queryResult && exampleQueries.length > 0 && (
          <div className="mt-1.5 flex flex-wrap items-center justify-center gap-1.5">
            {exampleQueries.slice(0, 3).map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => handleChipClick(q)}
                className="text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA] bg-[#111113]/90 hover:bg-[#18181C] border border-[#27272A] hover:border-[#3F3F46] rounded-md px-2 py-1 transition-colors truncate max-w-[260px]"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        {/* Error banner */}
        {errorMessage && (
          <div
            role="alert"
            className="mt-2 rounded-lg bg-[#190B10] border border-[#F43F5E]/40 px-3 py-2 text-xs text-[#FB7185]"
          >
            {errorMessage}
          </div>
        )}

        {/* Simulated EXPLAIN ANALYZE Plan Card */}
        {queryResult && healthColors && (
          <div className="mt-2 rounded-lg bg-[#111113]/95 border border-[#27272A] shadow-[0_16px_40px_rgba(0,0,0,0.75)] overflow-hidden">
            {/* Plan Summary Header */}
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#16161A] border-b border-[#27272A]">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className={cn(
                    "font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded border shrink-0",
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
                  <button
                    type="button"
                    onClick={() => onApplyRelatedFixes(queryResult.relatedIssueIds)}
                    className="h-6 px-2 rounded bg-[#6366F1] hover:bg-[#5558E6] text-white text-[11px] font-medium inline-flex items-center gap-1 transition-colors"
                  >
                    <Wrench className="w-3 h-3" aria-hidden="true" />
                    <span>Fix Query ({queryResult.relatedIssueIds.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsPlanExpanded((prev) => !prev)}
                  aria-expanded={isPlanExpanded}
                  aria-label={isPlanExpanded ? "Collapse execution plan" : "Expand execution plan"}
                  className="h-6 w-6 rounded text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#222228] inline-flex items-center justify-center"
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
              <div className="p-3 space-y-2.5 max-h-[260px] overflow-y-auto quarry-scroll">
                {/* Generated SQL */}
                <pre className="font-mono text-[11px] leading-relaxed text-[#E4E4E7] bg-[#09090B] border border-[#27272A] rounded-md p-2.5 overflow-x-auto">
                  {queryResult.sql}
                </pre>

                {/* EXPLAIN ANALYZE Tree */}
                <div className="bg-[#09090B] border border-[#27272A] rounded-md p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-[10px] font-mono text-[#71717A] uppercase tracking-wider mb-1">
                    <span>EXPLAIN (ANALYZE, COSTS)</span>
                    <span>
                      Tables: {queryResult.involvedTables.join(", ")}
                    </span>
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
