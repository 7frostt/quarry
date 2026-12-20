"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Link2,
  Plus,
  Table2,
} from "lucide-react";
import { cn, formatLatency, formatRowCount, getHealthColors } from "@/lib/utils";
import type { TableDef, TableMetrics } from "@/types/schema";

export interface TableNodeData extends Record<string, unknown> {
  table: TableDef;
  metrics: TableMetrics;
  isSelected: boolean;
  isHighlightedByQuery: boolean;
  isHoveredFromInspector: boolean;
  layoutDirection: "LR" | "TB";
  customIndexedColumns: string[];
  onToggleColumnIndex?: (tableName: string, columnName: string) => void;
  activeAgentAction?: "scanning" | "fixing" | "stressed" | null;
}

function TableNodeComponent({ data }: NodeProps) {
  const {
    table,
    metrics,
    isSelected,
    isHighlightedByQuery,
    isHoveredFromInspector,
    customIndexedColumns,
    onToggleColumnIndex,
    activeAgentAction,
  } = data as TableNodeData;

  const colors = getHealthColors(metrics.status);
  const indexedSet = new Set(metrics.indexedColumnSet.map((c) => c.toLowerCase()));
  const customSet = new Set((customIndexedColumns ?? []).map((c) => c.toLowerCase()));
  const sourcePos = Position.Right;
  const targetPos = Position.Left;

  const borderClass =
    activeAgentAction === "fixing"
      ? "border-[#10B981]/85 shadow-[0_0_0_1px_rgba(16,185,129,0.28),0_14px_32px_rgba(0,0,0,0.78)]"
      : activeAgentAction === "scanning"
        ? "border-[#38BDF8]/80 shadow-[0_0_0_1px_rgba(56,189,248,0.24),0_14px_32px_rgba(0,0,0,0.78)]"
        : activeAgentAction === "stressed"
          ? "border-[#FB7185] shadow-[0_0_0_1px_rgba(251,113,133,0.32),0_14px_32px_rgba(0,0,0,0.78)]"
          : isSelected || isHoveredFromInspector
            ? "border-white/65 ring-2 ring-white/15"
            : isHighlightedByQuery
              ? "border-white/50 ring-2 ring-white/15"
              : metrics.status === "critical"
                ? "border-[#EF4444]/75 shadow-[0_0_0_1px_rgba(239,68,68,0.2),0_12px_28px_rgba(0,0,0,0.72)]"
                : metrics.status === "warning"
                  ? "border-[#F59E0B]/65"
                  : "border-white/[0.1] hover:border-white/25";

  return (
    <div
      className={cn(
        "relative w-[300px] rounded-xl bg-[#0B0B0F] border transition-colors duration-150 select-none overflow-hidden shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_14px_32px_rgba(0,0,0,0.75)]",
        borderClass
      )}
    >
      {activeAgentAction === "fixing" && (
        <div
          aria-hidden="true"
          className="absolute top-0 left-0 right-0 h-[2px] bg-[#10B981]/25 overflow-hidden z-10"
        >
          <div className="quarry-skeleton-sweep h-full w-full bg-gradient-to-r from-transparent via-[#34D399] to-transparent" />
        </div>
      )}
      {/* Table Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-white/[0.03] border-b border-white/[0.07]">
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <span className="font-mono text-[13px] font-semibold text-[#FAFAFA] truncate">
            {table.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="font-mono text-[10.5px] tabular-nums text-[#A1A1AA] bg-[#050507] border border-white/[0.08] px-1.5 py-0.5 rounded"
            title={`${metrics.estimatedRows.toLocaleString("en-US")} estimated rows`}
          >
            {formatRowCount(metrics.estimatedRows)}
          </span>
          <span
            className={cn(
              "font-mono text-[10.5px] font-medium tabular-nums px-1.5 py-0.5 rounded border whitespace-nowrap",
              colors.pill
            )}
          >
            {formatLatency(metrics.estimatedLatencyMs)}
          </span>
        </div>
      </div>

      {/* Column List with Direct Click-to-Index */}
      <div className="divide-y divide-white/[0.05]">
        {table.columns.map((col) => {
          const lowerName = col.name.toLowerCase();
          const isIndexed = indexedSet.has(lowerName);
          const isCustomIndexed = customSet.has(lowerName);
          const canToggle = !col.isPrimaryKey && !col.isUnique && Boolean(onToggleColumnIndex);
          const handleTargetId = `${table.name}.${col.name}-target`;
          const handleSourceId = `${table.name}.${col.name}-source`;

          return (
            <div
              key={col.name}
              className="group relative flex items-center justify-between gap-2 px-3 h-[28px] text-xs hover:bg-white/[0.04] transition-colors"
            >
              <Handle
                type="target"
                position={targetPos}
                id={handleTargetId}
                className="!w-2 !h-2 !bg-[#52525B] !border-[#050507] !-left-[5px] opacity-80"
              />

              <div className="flex items-center gap-1.5 min-w-0">
                {col.isPrimaryKey ? (
                  <KeyRound className="w-3 h-3 text-[#F59E0B] shrink-0" aria-hidden="true" />
                ) : col.isForeignKey ? (
                  <Link2
                    className={cn(
                      "w-3 h-3 shrink-0",
                      isIndexed ? "text-[#10B981]" : "text-[#F43F5E]"
                    )}
                    aria-hidden="true"
                  />
                ) : (
                  <span className="w-3 shrink-0" />
                )}
                <span
                  className={cn(
                    "font-mono text-[11.5px] truncate",
                    col.isPrimaryKey ? "text-[#FAFAFA] font-medium" : "text-[#D4D4D8]"
                  )}
                >
                  {col.name}
                </span>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canToggle && (!isIndexed || isCustomIndexed) && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleColumnIndex?.(table.name, col.name);
                    }}
                    title={
                      isCustomIndexed
                        ? `Remove virtual index on ${table.name}.${col.name}`
                        : `Add virtual index on ${table.name}.${col.name}`
                    }
                    className={cn(
                      "nodrag font-mono text-[9.5px] px-1.5 py-px rounded border inline-flex items-center gap-0.5 transition-opacity",
                      isCustomIndexed
                        ? "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/40 opacity-100"
                        : "bg-white/[0.08] hover:bg-white text-[#FAFAFA] hover:text-[#050505] border-white/[0.15] opacity-0 group-hover:opacity-100"
                    )}
                  >
                    {!isCustomIndexed && <Plus className="w-2.5 h-2.5" aria-hidden="true" />}
                    <span>{isCustomIndexed ? "IDX ×" : "Index"}</span>
                  </button>
                )}

                <span
                  className={cn(
                    "font-mono text-[10px] text-[#71717A] max-w-[74px] truncate",
                    canToggle && !isIndexed ? "group-hover:hidden" : ""
                  )}
                >
                  {col.type}
                </span>
                {col.isPrimaryKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                    PK
                  </span>
                )}
                {col.isForeignKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-white/[0.07] text-[#D4D4D8] border border-white/[0.12]">
                    FK
                  </span>
                )}
                {col.isUnique && !col.isPrimaryKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-white/[0.07] text-[#FAFAFA] border border-white/[0.14]">
                    UNIQ
                  </span>
                )}
                {isIndexed && !col.isPrimaryKey && !isCustomIndexed && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35">
                    IDX
                  </span>
                )}
              </div>

              <Handle
                type="source"
                position={sourcePos}
                id={handleSourceId}
                className="!w-2 !h-2 !bg-[#52525B] !border-[#050507] !-right-[5px] opacity-80"
              />
            </div>
          );
        })}
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#070709] border-t border-white/[0.06] text-[10.5px]">
        <span className="font-mono text-[#71717A] tabular-nums">
          {metrics.indexCount} {metrics.indexCount === 1 ? "index" : "indexes"} · {table.avgRowBytes}B/row
        </span>
        {metrics.bottleneckCount > 0 ? (
          <span
            className={cn(
              "inline-flex items-center gap-1 font-medium",
              metrics.status === "critical" ? "text-[#FB7185]" : "text-[#FBBF24]"
            )}
          >
            <AlertTriangle className="w-3 h-3" aria-hidden="true" />
            {metrics.bottleneckCount} {metrics.bottleneckCount === 1 ? "issue" : "issues"}
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 font-medium text-[#34D399]">
            <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
            Indexed
          </span>
        )}
      </div>
    </div>
  );
}

export const TableNode = memo(TableNodeComponent);
