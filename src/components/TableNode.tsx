"use client";

import { memo } from "react";
import { Handle, Position, type NodeProps } from "@xyflow/react";
import { Table2, AlertTriangle, CheckCircle2, KeyRound, Link2 } from "lucide-react";
import { cn, formatLatency, formatRowCount, getHealthColors } from "@/lib/utils";
import type { TableDef, TableMetrics } from "@/types/schema";

export interface TableNodeData extends Record<string, unknown> {
  table: TableDef;
  metrics: TableMetrics;
  isSelected: boolean;
  isHighlightedByQuery: boolean;
  layoutDirection: "LR" | "TB";
}

function TableNodeComponent({ data }: NodeProps) {
  const { table, metrics, isSelected, isHighlightedByQuery } =
    data as TableNodeData;

  const colors = getHealthColors(metrics.status);
  const indexedSet = new Set(metrics.indexedColumnSet.map((c) => c.toLowerCase()));
  const sourcePos = Position.Right;
  const targetPos = Position.Left;

  const borderClass = isSelected
    ? "border-[#6366F1] ring-2 ring-[#6366F1]/40"
    : isHighlightedByQuery
      ? "border-[#06B6D4] ring-2 ring-[#06B6D4]/35"
      : metrics.status === "critical"
        ? "border-[#F43F5E]/75 node-critical-pulse"
        : metrics.status === "warning"
          ? "border-[#F59E0B]/70"
          : "border-[#27272A] hover:border-[#3F3F46]";

  return (
    <div
      className={cn(
        "w-[300px] rounded-lg bg-[#111113] border transition-colors duration-200 select-none overflow-hidden shadow-[0_10px_30px_rgba(0,0,0,0.65)]",
        borderClass
      )}
    >
      {/* Table Header */}
      <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#16161A] border-b border-[#27272A]">
        <div className="flex items-center gap-2 min-w-0">
          <Table2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
          <span className="font-mono text-[13px] font-semibold text-[#FAFAFA] truncate">
            {table.name}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span
            className="font-mono text-[11px] tabular-nums text-[#A1A1AA] bg-[#09090B] border border-[#27272A] px-1.5 py-0.5 rounded"
            title={`${metrics.estimatedRows.toLocaleString("en-US")} estimated rows`}
          >
            {formatRowCount(metrics.estimatedRows)} rows
          </span>
          <span
            className={cn(
              "font-mono text-[11px] font-medium tabular-nums px-1.5 py-0.5 rounded border",
              colors.pill
            )}
          >
            {formatLatency(metrics.estimatedLatencyMs)}
          </span>
        </div>
      </div>

      {/* Column List */}
      <div className="divide-y divide-[#1D1D21]">
        {table.columns.map((col) => {
          const isIndexed = indexedSet.has(col.name.toLowerCase());
          const handleTargetId = `${table.name}.${col.name}-target`;
          const handleSourceId = `${table.name}.${col.name}-source`;

          return (
            <div
              key={col.name}
              className="relative flex items-center justify-between gap-2 px-3 h-[28px] text-xs hover:bg-[#18181D] transition-colors"
            >
              <Handle
                type="target"
                position={targetPos}
                id={handleTargetId}
                className="!w-2 !h-2 !bg-[#3F3F46] !border-[#09090B] !-left-[5px] opacity-70"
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
                <span className="font-mono text-[10px] text-[#71717A] max-w-[78px] truncate">
                  {col.type}
                </span>
                {col.isPrimaryKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                    PK
                  </span>
                )}
                {col.isForeignKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#6366F1]/15 text-[#A5B4FC] border border-[#6366F1]/30">
                    FK
                  </span>
                )}
                {col.isUnique && !col.isPrimaryKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#06B6D4]/15 text-[#67E8F9] border border-[#06B6D4]/30">
                    UNIQ
                  </span>
                )}
                {isIndexed && !col.isPrimaryKey && (
                  <span className="font-mono text-[9px] font-semibold px-1 py-px rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35">
                    IDX
                  </span>
                )}
              </div>

              <Handle
                type="source"
                position={sourcePos}
                id={handleSourceId}
                className="!w-2 !h-2 !bg-[#3F3F46] !border-[#09090B] !-right-[5px] opacity-70"
              />
            </div>
          );
        })}
      </div>

      {/* Footer Status Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-[#0D0D10] border-t border-[#27272A] text-[10.5px]">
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
