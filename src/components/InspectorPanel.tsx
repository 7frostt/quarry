"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  CheckCircle2,
  Copy,
  RotateCcw,
  Wrench,
  X,
  AlertTriangle,
  Database,
} from "lucide-react";
import {
  cn,
  formatLatency,
  formatRowCount,
  formatSizeMb,
  getHealthColors,
  getSeverityColors,
} from "@/lib/utils";
import type { BottleneckIssue, SchemaModel, SimulationResult } from "@/types/schema";

interface InspectorPanelProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  schema: SchemaModel;
  simulation: SimulationResult;
  selectedTable: string | null;
  onSelectTable: (tableName: string | null) => void;
  onToggleFix: (issueId: string) => void;
  onApplyAll: () => void;
  onRevertAll: () => void;
}

export function InspectorPanel({
  isOpen,
  onCloseMobile,
  schema,
  simulation,
  selectedTable,
  onSelectTable,
  onToggleFix,
  onApplyAll,
  onRevertAll,
}: InspectorPanelProps) {
  const [activeTab, setActiveTab] = useState<"bottlenecks" | "table">("bottlenecks");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!isOpen) return null;

  const activeIssues = simulation.issues.filter((i) => !i.isApplied);
  const filteredIssues = selectedTable
    ? simulation.issues.filter((i) => i.table === selectedTable)
    : simulation.issues;

  const selectedTableDef = selectedTable
    ? schema.tables.find((t) => t.name === selectedTable) ?? null
    : null;
  const selectedMetrics = selectedTable
    ? simulation.tableMetrics[selectedTable] ?? null
    : null;

  const totalSavedPct =
    simulation.baselineTotalLatencyMs > 0
      ? Math.max(
          0,
          Math.round(
            ((simulation.baselineTotalLatencyMs - simulation.totalLatencyMs) /
              simulation.baselineTotalLatencyMs) *
              1000
          ) / 10
        )
      : 0;

  const handleCopySql = async (issue: BottleneckIssue) => {
    try {
      await navigator.clipboard.writeText(issue.fixSql);
      setCopiedId(issue.id);
      setTimeout(() => setCopiedId((prev) => (prev === issue.id ? null : prev)), 1600);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  return (
    <aside
      aria-label="Bottleneck and table inspector"
      className="fixed inset-y-[52px] right-0 z-30 w-full sm:w-[380px] lg:static lg:inset-auto lg:w-[380px] shrink-0 bg-[#0B0B0E] border-l border-white/[0.08] flex flex-col h-full overflow-hidden"
    >
      {/* Inspector Summary Header */}
      <div className="p-3.5 border-b border-white/[0.08] bg-[#0F0F13] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] space-y-3 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[11px] font-medium text-[#71717A] uppercase tracking-wider">
              Total Simulated Latency
            </div>
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mt-0.5">
              <span className="font-mono text-lg font-semibold tabular-nums text-[#FAFAFA] whitespace-nowrap">
                {formatLatency(simulation.totalLatencyMs)}
              </span>
              {simulation.appliedCount > 0 && totalSavedPct > 0 && (
                <span className="font-mono text-[11px] font-medium tabular-nums text-[#34D399] whitespace-nowrap">
                  -{totalSavedPct}% vs baseline
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {simulation.appliedCount > 0 && (
              <button
                type="button"
                onClick={onRevertAll}
                title="Revert all applied virtual fixes"
                className="h-8 px-2.5 rounded-md bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={onApplyAll}
              disabled={activeIssues.length === 0}
              className="h-8 px-3 rounded-md bg-[#6366F1] hover:bg-[#5558E6] disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activeIssues.length > 0
                  ? `Apply All (${activeIssues.length})`
                  : "All Fixed"}
              </span>
            </motion.button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close inspector"
              className="lg:hidden h-8 w-8 rounded-md bg-[#18181C] border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div role="tablist" aria-label="Inspector views" className="grid grid-cols-2 gap-1 p-0.5 rounded-md bg-[#050507] border border-white/[0.08]">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bottlenecks"}
            onClick={() => setActiveTab("bottlenecks")}
            className={cn(
              "relative py-1.5 px-2 rounded text-xs font-medium transition-colors flex items-center justify-center gap-1.5",
              activeTab === "bottlenecks"
                ? "text-[#FAFAFA]"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            {activeTab === "bottlenecks" && (
              <motion.span
                layoutId="inspector-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded bg-white/[0.09] border border-white/[0.08]"
              />
            )}
            <span className="relative z-10">Bottlenecks</span>
            <span className="relative z-10 font-mono text-[10px] tabular-nums px-1.5 py-px rounded bg-white/[0.08] text-[#D4D4D8]">
              {activeIssues.length}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "table"}
            onClick={() => setActiveTab("table")}
            className={cn(
              "relative py-1.5 px-2 rounded text-xs font-medium transition-colors flex items-center justify-center gap-1.5",
              activeTab === "table"
                ? "text-[#FAFAFA]"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            {activeTab === "table" && (
              <motion.span
                layoutId="inspector-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded bg-white/[0.09] border border-white/[0.08]"
              />
            )}
            <span className="relative z-10">Table Details</span>
            {selectedTable && (
              <span className="relative z-10 font-mono text-[10px] text-[#A5B4FC] truncate max-w-[85px]">
                {selectedTable}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto quarry-scroll p-3.5 space-y-3">
        {activeTab === "bottlenecks" ? (
          <>
            {selectedTable && (
              <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-[#18181D] border border-[#27272A] text-xs">
                <span className="text-[#A1A1AA]">
                  Filtered to{" "}
                  <strong className="font-mono text-[#FAFAFA]">{selectedTable}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onSelectTable(null)}
                  className="text-[11px] font-medium text-[#A5B4FC] hover:text-white"
                >
                  Show all tables
                </button>
              </div>
            )}

            {filteredIssues.length === 0 ? (
              <div className="rounded-lg border border-[#27272A] bg-[#0D0D10] p-5 text-center space-y-2">
                <CheckCircle2 className="w-6 h-6 text-[#10B981] mx-auto" aria-hidden="true" />
                <div className="text-sm font-medium text-[#FAFAFA]">
                  No bottlenecks detected
                </div>
                <p className="text-xs text-[#71717A]">
                  {selectedTable
                    ? `${selectedTable} has no active issues at ${formatRowCount(simulation.baseRowScale)} base rows.`
                    : "All tables are cleanly indexed for the current scale and workload."}
                </p>
              </div>
            ) : (
              filteredIssues.map((issue) => (
                <div
                  key={issue.id}
                  className={cn(
                    "rounded-lg border p-3 space-y-2.5 transition-colors",
                    issue.isApplied
                      ? "bg-[#091510] border-[#10B981]/35"
                      : "bg-[#151519] border-[#27272A]"
                  )}
                >
                  {/* Top row: severity + table */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className={cn(
                            "font-mono text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded border",
                            issue.isApplied
                              ? "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35"
                              : getSeverityColors(issue.severity)
                          )}
                        >
                          {issue.isApplied ? "Fixed" : issue.severity}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onSelectTable(issue.table);
                          }}
                          className="font-mono text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA] underline-offset-2 hover:underline"
                        >
                          {issue.table}
                        </button>
                      </div>
                      <h3 className="text-xs font-semibold text-[#FAFAFA] leading-snug">
                        {issue.title}
                      </h3>
                    </div>
                  </div>

                  <p className="text-[11.5px] leading-relaxed text-[#A1A1AA]">
                    {issue.explanation}
                  </p>

                  {/* Before -> After Latency Diff */}
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded bg-[#09090B] border border-[#27272A] font-mono text-[11px] tabular-nums">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[#FB7185] line-through opacity-85">
                        {formatLatency(issue.beforeMs)}
                      </span>
                      <span className="text-[#71717A]">-&gt;</span>
                      <span className="text-[#34D399] font-semibold">
                        {formatLatency(issue.afterMs)}
                      </span>
                    </div>
                    <span className="text-[#34D399] font-medium">
                      -{issue.reductionPct}%
                    </span>
                  </div>

                  {/* SQL Fix Snippet */}
                  <div className="relative group">
                    <pre className="font-mono text-[10.5px] leading-relaxed text-[#D4D4D8] bg-[#09090B] border border-[#27272A] rounded p-2 pr-8 overflow-x-auto">
                      {issue.fixSql}
                    </pre>
                    <button
                      type="button"
                      onClick={() => handleCopySql(issue)}
                      aria-label={`Copy SQL fix for ${issue.title}`}
                      className="absolute top-1.5 right-1.5 h-6 w-6 rounded bg-[#18181C] hover:bg-[#27272A] border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
                    >
                      {copiedId === issue.id ? (
                        <Check className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                      ) : (
                        <Copy className="w-3 h-3" aria-hidden="true" />
                      )}
                    </button>
                  </div>

                  {/* Apply / Revert CTA */}
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.97 }}
                    onClick={() => onToggleFix(issue.id)}
                    className={cn(
                      "w-full h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors border",
                      issue.isApplied
                        ? "bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399] border-[#10B981]/40"
                        : "bg-[#18181D] hover:bg-[#6366F1] text-[#FAFAFA] border-white/[0.08] hover:border-[#6366F1]"
                    )}
                  >
                    {issue.isApplied ? (
                      <>
                        <Check className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Applied (Click to Revert)</span>
                      </>
                    ) : (
                      <>
                        <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Apply Fix</span>
                      </>
                    )}
                  </motion.button>
                </div>
              ))
            )}
          </>
        ) : selectedTableDef && selectedMetrics ? (
          /* Table Details View */
          <div className="space-y-3.5">
            <div className="rounded-lg bg-[#151519] border border-[#27272A] p-3 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-mono text-sm font-semibold text-[#FAFAFA]">
                  {selectedTableDef.name}
                </h3>
                <span
                  className={cn(
                    "font-mono text-[11px] font-medium tabular-nums px-2 py-0.5 rounded border",
                    getHealthColors(selectedMetrics.status).pill
                  )}
                >
                  {formatLatency(selectedMetrics.estimatedLatencyMs)}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                <div className="bg-[#09090B] border border-[#27272A] rounded p-2">
                  <div className="text-[10px] text-[#71717A]">Est. Rows</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                    {formatRowCount(selectedMetrics.estimatedRows)}
                  </div>
                </div>
                <div className="bg-[#09090B] border border-[#27272A] rounded p-2">
                  <div className="text-[10px] text-[#71717A]">Heap Size</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                    {formatSizeMb(selectedMetrics.estimatedSizeMb)}
                  </div>
                </div>
                <div className="bg-[#09090B] border border-[#27272A] rounded p-2">
                  <div className="text-[10px] text-[#71717A]">Tuple Width</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                    {selectedMetrics.avgRowBytes} B
                  </div>
                </div>
              </div>
            </div>

            {/* Active Indexes */}
            <div className="rounded-lg bg-[#151519] border border-[#27272A] p-3 space-y-2">
              <div className="text-[11px] font-medium text-[#A1A1AA] uppercase tracking-wider">
                Active Indexes ({selectedMetrics.activeIndexes.length})
              </div>
              {selectedMetrics.activeIndexes.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-[#FB7185]">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>No indexes defined on this table.</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {selectedMetrics.activeIndexes.map((idx) => (
                    <div
                      key={idx.name}
                      className="flex items-center justify-between gap-2 px-2 py-1.5 rounded bg-[#09090B] border border-[#27272A] font-mono text-[11px]"
                    >
                      <div className="min-w-0">
                        <div className="text-[#FAFAFA] truncate">{idx.name}</div>
                        <div className="text-[10px] text-[#71717A]">
                          ({idx.columns.join(", ")})
                        </div>
                      </div>
                      <span
                        className={cn(
                          "text-[9.5px] px-1.5 py-0.5 rounded border shrink-0",
                          idx.isVirtual
                            ? "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35"
                            : "bg-[#27272A]/60 text-[#A1A1AA] border-[#3F3F46]"
                        )}
                      >
                        {idx.isPrimary ? "PK" : idx.isVirtual ? "VIRTUAL" : idx.unique ? "UNIQUE" : "BTREE"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Columns */}
            <div className="rounded-lg bg-[#151519] border border-[#27272A] p-3 space-y-2">
              <div className="text-[11px] font-medium text-[#A1A1AA] uppercase tracking-wider">
                Columns ({selectedTableDef.columns.length})
              </div>
              <div className="divide-y divide-[#1D1D21]">
                {selectedTableDef.columns.map((col) => (
                  <div
                    key={col.name}
                    className="py-1.5 flex items-center justify-between gap-2 text-xs font-mono"
                  >
                    <span className="text-[#FAFAFA] truncate">{col.name}</span>
                    <span className="text-[11px] text-[#71717A] shrink-0">
                      {col.type}
                      {col.nullable ? "" : " NOT NULL"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-[#27272A] bg-[#0D0D10] p-5 text-center space-y-2">
            <Database className="w-6 h-6 text-[#71717A] mx-auto" aria-hidden="true" />
            <div className="text-sm font-medium text-[#FAFAFA]">
              No table selected
            </div>
            <p className="text-xs text-[#71717A]">
              Click any table node on the ERD canvas to inspect its tuple size, heap footprint, and indexes.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-1.5">
              {schema.tables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => onSelectTable(t.name)}
                  className="font-mono text-[11px] px-2 py-1 rounded bg-[#18181D] hover:bg-[#222228] border border-[#27272A] text-[#D4D4D8]"
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
