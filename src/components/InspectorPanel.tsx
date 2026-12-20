"use client";

import { memo, useState, useSyncExternalStore } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Database,
  RotateCcw,
  Wrench,
  X,
} from "lucide-react";
import {
  cn,
  formatLatency,
  formatRowCount,
  formatSizeMb,
  getHealthColors,
  getSeverityColors,
} from "@/lib/utils";
import { generateMigrationSql } from "@/lib/costEngine";
import { RollingNumber } from "@/components/ui/RollingNumber";
import type { SwarmStore } from "@/lib/swarmStore";
import type { BottleneckIssue, SchemaModel, SimulationResult } from "@/types/schema";

interface InspectorPanelProps {
  isOpen: boolean;
  onCloseMobile: () => void;
  schema: SchemaModel;
  simulation: SimulationResult;
  selectedTable: string | null;
  activeTab: "bottlenecks" | "table";
  onChangeTab: (tab: "bottlenecks" | "table") => void;
  onSelectTable: (tableName: string | null) => void;
  onFocusTable: (tableName: string) => void;
  onHoverIssue: (tableName: string | null, edgeId: string | null) => void;
  onInspectPlan: (issue: BottleneckIssue) => void;
  onToggleFix: (issueId: string) => void;
  onApplyAll: () => void;
  onRevertAll: () => void;
  swarmStore: SwarmStore;
  swarmEtaSec?: number;
}

type SeverityFilter = "all" | "critical" | "warning";

const SwarmApplyAllButton = memo(function SwarmApplyAllButton({
  swarmStore,
  activeIssueCount,
  swarmEtaSec,
  onApplyAll,
}: {
  swarmStore: SwarmStore;
  activeIssueCount: number;
  swarmEtaSec: number;
  onApplyAll: () => void;
}) {
  const isSwarmRunning = useSyncExternalStore(
    (cb) => swarmStore.subscribe("swarm", cb),
    () => swarmStore.getSlice("swarm").swarmState.status !== "idle",
    () => false
  );

  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.97 }}
      onClick={onApplyAll}
      disabled={activeIssueCount === 0 || isSwarmRunning}
      title={
        activeIssueCount > 0 && swarmEtaSec > 0
          ? `Run Swarm Fix (~${swarmEtaSec.toFixed(1)}s)`
          : undefined
      }
      className="h-7 px-2.5 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-[11px] font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
    >
      <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
      <span>
        {isSwarmRunning
          ? "Swarming..."
          : activeIssueCount > 0
            ? `Apply All (${activeIssueCount})`
            : "All Fixed"}
      </span>
    </motion.button>
  );
});

const SwarmCardShimmer = memo(function SwarmCardShimmer({
  swarmStore,
  issueId,
}: {
  swarmStore: SwarmStore;
  issueId: string;
}) {
  const isTarget = useSyncExternalStore(
    (cb) => swarmStore.subscribe("swarm", cb),
    () => swarmStore.getSlice("swarm").swarmState.currentIssueId === issueId,
    () => false
  );

  if (!isTarget) return null;
  return (
    <div
      aria-hidden="true"
      className="absolute top-0 left-0 right-0 h-[2px] bg-[#10B981]/25 overflow-hidden z-10"
    >
      <div className="quarry-skeleton-sweep h-full w-full bg-gradient-to-r from-transparent via-[#34D399] to-transparent" />
    </div>
  );
});

function InspectorPanelComponent({
  isOpen,
  onCloseMobile,
  schema,
  simulation,
  selectedTable,
  activeTab,
  onChangeTab,
  onSelectTable,
  onFocusTable,
  onHoverIssue,
  onInspectPlan,
  onToggleFix,
  onApplyAll,
  onRevertAll,
  swarmStore,
  swarmEtaSec = 0,
}: InspectorPanelProps) {
  const [severityFilter, setSeverityFilter] = useState<SeverityFilter>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [copiedAllSql, setCopiedAllSql] = useState(false);

  if (!isOpen) return null;

  const activeIssues = simulation.issues.filter((i) => !i.isApplied);

  const tableScopedIssues = selectedTable
    ? simulation.issues.filter((i) => i.table === selectedTable)
    : simulation.issues;

  const filteredIssues = tableScopedIssues.filter((issue) => {
    if (severityFilter === "critical") return issue.severity === "critical";
    if (severityFilter === "warning") return issue.severity !== "critical";
    return true;
  });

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

  const handleCopyAllMigrationSql = async () => {
    try {
      const sql = generateMigrationSql(schema, simulation);
      await navigator.clipboard.writeText(sql);
      setCopiedAllSql(true);
      setTimeout(() => setCopiedAllSql(false), 1600);
    } catch {
      // Clipboard fallback ignored silently
    }
  };

  return (
    <aside
      aria-label="Bottleneck and table inspector"
      className="fixed top-[52px] bottom-0 right-0 z-30 w-full sm:w-[330px] lg:static lg:inset-auto lg:w-[330px] xl:w-[376px] shrink-0 h-full min-h-0 flex flex-col overflow-hidden bg-[#0B0B0F] border-l border-white/[0.08]"
    >
      {/* Sleek Telemetry Header */}
      <div className="p-3.5 border-b border-white/[0.08] bg-white/[0.02] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] space-y-2.5 shrink-0">
        <div className="space-y-1">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[10.5px] font-mono text-[#71717A] uppercase tracking-wider whitespace-nowrap">
              Total Simulated Latency
            </div>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close inspector"
              className="lg:hidden h-6 w-6 rounded-md bg-white/[0.04] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <RollingNumber
                  value={simulation.totalLatencyMs}
                  format={formatLatency}
                  className="font-mono text-lg font-semibold tabular-nums text-[#FAFAFA] whitespace-nowrap"
                />
                {simulation.appliedCount > 0 && totalSavedPct > 0 && (
                  <span className="font-mono text-[10.5px] font-medium tabular-nums text-[#34D399] whitespace-nowrap">
                    -{totalSavedPct}% vs baseline
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {simulation.appliedCount > 0 && (
                <>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={() => void handleCopyAllMigrationSql()}
                    title="Copy combined migration SQL to clipboard"
                    className={cn(
                      "h-7 px-2 rounded-lg border text-[11px] font-medium inline-flex items-center gap-1 transition-colors",
                      copiedAllSql
                        ? "bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]"
                        : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] text-[#D4D4D8] hover:text-[#FAFAFA]"
                    )}
                  >
                    {copiedAllSql ? (
                      <>
                        <Check className="w-3 h-3" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>SQL</span>
                      </>
                    )}
                  </motion.button>
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    onClick={onRevertAll}
                    title="Revert all applied virtual fixes"
                    className="h-7 px-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-medium text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset</span>
                  </motion.button>
                </>
              )}
              <SwarmApplyAllButton
                swarmStore={swarmStore}
                activeIssueCount={activeIssues.length}
                swarmEtaSec={swarmEtaSec}
                onApplyAll={onApplyAll}
              />
            </div>
          </div>
        </div>

        {/* Storage, RAM & Index Write-Tax Telemetry Strip */}
        <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#050507] border border-white/[0.07] p-1.5 font-mono">
          <div className="min-w-0 px-1.5 py-0.5">
            <div className="text-[9.5px] uppercase text-[#71717A] truncate">Table Heap</div>
            <div className="text-[11px] font-semibold tabular-nums text-[#FAFAFA] truncate">
              {formatSizeMb(simulation.totalHeapMb)}
            </div>
          </div>
          <div className="min-w-0 px-1.5 py-0.5 border-l border-white/[0.06]">
            <div className="text-[9.5px] uppercase text-[#71717A] truncate">Index Footprint</div>
            <div
              className={cn(
                "text-[11px] font-semibold tabular-nums truncate",
                simulation.indexToHeapRatioPct >= 50
                  ? "text-[#FBBF24]"
                  : "text-[#D4D4D8]"
              )}
            >
              +{formatSizeMb(simulation.totalIndexMb)}
            </div>
          </div>
          <div className="min-w-0 px-1.5 py-0.5 border-l border-white/[0.06]">
            <div className="text-[9.5px] uppercase text-[#71717A] truncate">Write Tax</div>
            <div
              className={cn(
                "text-[11px] font-semibold tabular-nums truncate",
                simulation.writeTaxPct >= 30
                  ? "text-[#FB7185]"
                  : simulation.writeTaxPct >= 18
                    ? "text-[#FBBF24]"
                    : "text-[#34D399]"
              )}
            >
              +{simulation.writeTaxPct}%
            </div>
          </div>
        </div>

        {/* Spring Tab Switcher */}
        <div
          role="tablist"
          aria-label="Inspector views"
          className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#050507] border border-white/[0.08]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bottlenecks"}
            onClick={() => onChangeTab("bottlenecks")}
            className={cn(
              "relative py-1.5 px-2 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5",
              activeTab === "bottlenecks"
                ? "text-[#FAFAFA]"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            {activeTab === "bottlenecks" && (
              <motion.span
                layoutId="inspector-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-md bg-white/[0.1] border border-white/[0.1]"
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
            onClick={() => onChangeTab("table")}
            className={cn(
              "relative py-1.5 px-2 rounded-md text-xs font-medium transition-colors flex items-center justify-center gap-1.5",
              activeTab === "table"
                ? "text-[#FAFAFA]"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            {activeTab === "table" && (
              <motion.span
                layoutId="inspector-tab-pill"
                transition={{ type: "spring", stiffness: 420, damping: 32 }}
                className="absolute inset-0 rounded-md bg-white/[0.1] border border-white/[0.1]"
              />
            )}
            <span className="relative z-10">Table Details</span>
            {selectedTable && (
              <span className="relative z-10 font-mono text-[10px] text-[#E4E4E7] truncate max-w-[85px]">
                {selectedTable}
              </span>
            )}
          </button>
        </div>

        {/* Severity Filter Pills */}
        {activeTab === "bottlenecks" && (
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1" role="group" aria-label="Filter bottlenecks by severity">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "critical", label: "Critical" },
                  { id: "warning", label: "Warning" },
                ] as const
              ).map((pill) => {
                const active = severityFilter === pill.id;
                return (
                  <button
                    key={pill.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSeverityFilter(pill.id)}
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors border",
                      active
                        ? "bg-white/[0.12] text-[#FAFAFA] border-white/[0.16]"
                        : "bg-transparent text-[#71717A] hover:text-[#D4D4D8] border-transparent hover:bg-white/[0.04]"
                    )}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {selectedTable && (
              <button
                type="button"
                onClick={() => onSelectTable(null)}
                className="font-mono text-[10.5px] text-[#D4D4D8] hover:text-white bg-white/[0.06] border border-white/[0.1] rounded-full px-2 py-0.5 truncate max-w-[140px]"
                title="Clear table filter"
              >
                {selectedTable} ×
              </button>
            )}
          </div>
        )}
      </div>

      {/* Rock-Solid Scrollable List (Zero Framer Motion layout/transform animations on cards) */}
      <div className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-2.5">
        {activeTab === "bottlenecks" ? (
          filteredIssues.length === 0 ? (
            <div className="rounded-xl border border-white/[0.08] bg-[#070709] p-5 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-[#10B981] mx-auto" aria-hidden="true" />
              <div className="text-sm font-medium text-[#FAFAFA]">
                No matching bottlenecks
              </div>
              <p className="text-xs text-[#71717A]">
                {selectedTable
                  ? `${selectedTable} has no matching issues at ${formatRowCount(simulation.baseRowScale)} base rows.`
                  : "All tables are cleanly indexed for the current filter and scale."}
              </p>
            </div>
          ) : (
            filteredIssues.map((issue) => {
              const railColor = issue.isApplied
                ? "bg-[#10B981]"
                : issue.severity === "critical"
                  ? "bg-[#F43F5E]"
                  : "bg-[#F59E0B]";

              return (
                <div
                  key={issue.id}
                  onMouseEnter={() => onHoverIssue(issue.table, issue.affectedEdgeId ?? null)}
                  onMouseLeave={() => onHoverIssue(null, null)}
                  className={cn(
                    "relative rounded-xl border overflow-hidden transition-colors duration-150",
                    issue.isApplied
                      ? "bg-[#081510]/90 border-[#10B981]/35 hover:border-[#10B981]/55"
                      : "bg-white/[0.025] border-white/[0.08] hover:border-white/[0.18] hover:bg-white/[0.04]"
                  )}
                >
                  <SwarmCardShimmer swarmStore={swarmStore} issueId={issue.id} />
                  <div
                    aria-hidden="true"
                    className={cn("absolute left-0 top-0 bottom-0 w-[2.5px]", railColor)}
                  />

                  <div className="pl-3.5 pr-3 py-2.5 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={cn(
                              "font-mono text-[9.5px] font-semibold uppercase px-1.5 py-px rounded border",
                              issue.isApplied
                                ? "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35"
                                : getSeverityColors(issue.severity)
                            )}
                          >
                            {issue.isApplied
                              ? "Fixed"
                              : issue.type === "REDUNDANT_INDEX"
                                ? "Redundant"
                                : issue.severity}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectTable(issue.table);
                              onFocusTable(issue.table);
                            }}
                            className="font-mono text-[10.5px] text-[#A1A1AA] hover:text-[#FAFAFA] bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] rounded px-1.5 py-px transition-colors truncate max-w-[165px]"
                            title={`Focus ${issue.table} on canvas`}
                          >
                            {issue.table}.{issue.columns[0] ?? "id"}
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            onSelectTable(issue.table);
                            onFocusTable(issue.table);
                          }}
                          className="block text-left text-xs font-semibold text-[#FAFAFA] hover:text-white leading-snug truncate w-full"
                        >
                          {issue.title}
                        </button>
                      </div>

                      {issue.type !== "REDUNDANT_INDEX" && (
                        <button
                          type="button"
                          onClick={() => onInspectPlan(issue)}
                          title="Inspect EXPLAIN ANALYZE plan"
                          className="shrink-0 h-6 px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] font-mono text-[10px] text-[#D4D4D8] inline-flex items-center gap-1 transition-colors"
                        >
                          <Activity className="w-3 h-3 text-[#A1A1AA]" aria-hidden="true" />
                          <span>Plan</span>
                        </button>
                      )}
                    </div>

                    <p className="text-[11px] leading-relaxed text-[#A1A1AA] line-clamp-2">
                      {issue.explanation}
                    </p>

                    <div className="flex items-center justify-between gap-2 px-2 py-1 rounded-md bg-[#050507] border border-white/[0.07] font-mono text-[10.5px] tabular-nums">
                      {issue.type === "REDUNDANT_INDEX" && issue.reclaimedMb !== undefined ? (
                        <>
                          <span className="text-[#FBBF24]">
                            Reclaim {issue.reclaimedMb.toFixed(1)} MB
                          </span>
                          <span className="text-[#34D399] font-semibold">
                            -{issue.writeTaxDeltaPct}% write tax
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="flex items-center gap-1.5">
                            <span className="text-[#FB7185] line-through opacity-85">
                              {formatLatency(issue.beforeMs)}
                            </span>
                            <span className="text-[#71717A]">-&gt;</span>
                            <span className="text-[#34D399] font-semibold">
                              {formatLatency(issue.afterMs)}
                            </span>
                          </div>
                          <span className="text-[#34D399] font-semibold">
                            -{issue.reductionPct}%
                          </span>
                        </>
                      )}
                    </div>

                    {/* Non-Overlapping Wrapped SQL Code Box */}
                    <div className="rounded-lg bg-[#050507] border border-white/[0.08] overflow-hidden">
                      <div className="flex items-center justify-between px-2.5 py-1 bg-white/[0.025] border-b border-white/[0.06]">
                        <span className="font-mono text-[9.5px] uppercase tracking-wider text-[#71717A]">
                          Migration SQL
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopySql(issue)}
                          aria-label={`Copy SQL fix for ${issue.title}`}
                          className="h-5 px-1.5 rounded bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[10px] font-mono text-[#D4D4D8] inline-flex items-center gap-1 transition-colors"
                        >
                          {copiedId === issue.id ? (
                            <>
                              <Check className="w-2.5 h-2.5 text-[#10B981]" aria-hidden="true" />
                              <span className="text-[#34D399]">Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-2.5 h-2.5 text-[#A1A1AA]" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                      <code className="block px-2.5 py-1.5 font-mono text-[10.5px] leading-relaxed text-[#E4E4E7] whitespace-pre-wrap break-words">
                        {issue.fixSql}
                      </code>
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleFix(issue.id)}
                      className={cn(
                        "w-full h-7 rounded-lg text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 transition-colors duration-150 border",
                        issue.isApplied
                          ? "bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399] border-[#10B981]/40"
                          : "bg-white/[0.07] hover:bg-white text-[#FAFAFA] hover:text-[#050505] border-white/[0.1] hover:border-white"
                      )}
                    >
                      {issue.isApplied ? (
                        <>
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Applied · Undo</span>
                        </>
                      ) : (
                        <>
                          <Wrench className="w-3 h-3" aria-hidden="true" />
                          <span>Apply Fix</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })
          )
        ) : selectedTableDef && selectedMetrics ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-white/[0.025] border border-white/[0.08] p-3 space-y-2.5">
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
                <div className="bg-[#050507] border border-white/[0.08] rounded-lg p-2">
                  <div className="text-[10px] text-[#71717A]">Est. Rows</div>
                  <div className="font-mono text-xs font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                    {formatRowCount(selectedMetrics.estimatedRows)}
                  </div>
                </div>
                <div className="bg-[#050507] border border-white/[0.08] rounded-lg p-2">
                  <div className="text-[10px] text-[#71717A]">Heap / Idx</div>
                  <div className="font-mono text-[11px] font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                    {formatSizeMb(selectedMetrics.estimatedSizeMb)}
                  </div>
                </div>
                <div className="bg-[#050507] border border-white/[0.08] rounded-lg p-2">
                  <div className="text-[10px] text-[#71717A]">Idx Footprint</div>
                  <div className="font-mono text-[11px] font-semibold tabular-nums text-[#D4D4D8] mt-0.5">
                    +{formatSizeMb(selectedMetrics.indexSizeMb)}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.08] p-3 space-y-2">
              <div className="text-[10.5px] font-mono text-[#A1A1AA] uppercase tracking-wider">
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
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#050507] border border-white/[0.08] font-mono text-[11px]"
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
                            : "bg-white/[0.06] text-[#A1A1AA] border-white/[0.1]"
                        )}
                      >
                        {idx.isPrimary ? "PK" : idx.isVirtual ? "VIRTUAL" : idx.unique ? "UNIQUE" : "BTREE"}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="rounded-xl bg-white/[0.025] border border-white/[0.08] p-3 space-y-2">
              <div className="text-[10.5px] font-mono text-[#A1A1AA] uppercase tracking-wider">
                Columns ({selectedTableDef.columns.length})
              </div>
              <div className="divide-y divide-white/[0.06]">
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
          <div className="rounded-xl border border-white/[0.08] bg-[#070709] p-5 text-center space-y-2">
            <Database className="w-6 h-6 text-[#71717A] mx-auto" aria-hidden="true" />
            <div className="text-sm font-medium text-[#FAFAFA]">No table selected</div>
            <p className="text-xs text-[#71717A]">
              Click any table node on the ERD canvas to inspect its tuple size, heap footprint, and indexes.
            </p>
            <div className="pt-2 flex flex-wrap justify-center gap-1.5">
              {schema.tables.map((t) => (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => {
                    onSelectTable(t.name);
                    onFocusTable(t.name);
                  }}
                  className="font-mono text-[11px] px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#D4D4D8]"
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

export const InspectorPanel = memo(InspectorPanelComponent);
