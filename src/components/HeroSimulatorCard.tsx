"use client";

import { useState } from "react";
import { Check, KeyRound, Link2, RotateCcw, Table2, Wrench } from "lucide-react";
import { calcIndexedLookupMs, calcUnindexedJoinMs } from "@/lib/costEngine";
import { cn, formatLatency, formatRowCount } from "@/lib/utils";

export function HeroSimulatorCard() {
  const [baseScale, setBaseScale] = useState<1_000 | 10_000_000>(10_000_000);
  const [isFixed, setIsFixed] = useState<boolean>(false);

  // Realistic multiplier: customers = 1x, orders = 3x (consistent with presets.ts)
  const customerRows = baseScale;
  const orderRows = baseScale * 3;
  const ordersTupleBytes = 368; // includes shipping_address JSONB

  const seqScanMs = calcUnindexedJoinMs(orderRows, ordersTupleBytes, 1.0);
  const indexScanMs = calcIndexedLookupMs(orderRows, ordersTupleBytes);
  const activeMs = isFixed ? indexScanMs : seqScanMs;
  const isCritical = activeMs > 300;
  const isWarning = activeMs >= 50 && activeMs <= 300;
  const reductionPct = Math.max(
    1,
    Math.round(((seqScanMs - indexScanMs) / seqScanMs) * 1000) / 10
  );

  const statusTone = isCritical
    ? {
        border: "border-[#F43F5E]/70",
        pill: "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/40",
        stroke: "#F43F5E",
        edgeText: "text-[#FB7185] bg-[#190B10] border-[#F43F5E]/45",
      }
    : isWarning
      ? {
          border: "border-[#F59E0B]/70",
          pill: "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40",
          stroke: "#F59E0B",
          edgeText: "text-[#FBBF24] bg-[#1A1307] border-[#F59E0B]/45",
        }
      : {
          border: "border-[#10B981]/55",
          pill: "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35",
          stroke: "#10B981",
          edgeText: "text-[#34D399] bg-[#091812] border-[#10B981]/45",
        };

  return (
    <div className="rounded-xl bg-[#0B0B0D] border border-[#1F1F23] shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden">
      {/* Interactive Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 bg-[#101013] border-b border-[#1F1F23]">
        <div
          role="group"
          aria-label="Simulated row scale"
          className="inline-flex rounded-md bg-[#050505] border border-[#1F1F23] p-0.5"
        >
          <button
            type="button"
            aria-pressed={baseScale === 1_000}
            onClick={() => setBaseScale(1_000)}
            className={cn(
              "px-2.5 py-1 rounded text-xs font-mono tabular-nums transition-colors",
              baseScale === 1_000
                ? "bg-[#1C1C21] text-[#FAFAFA] font-semibold"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            1K rows
          </button>
          <button
            type="button"
            aria-pressed={baseScale === 10_000_000}
            onClick={() => setBaseScale(10_000_000)}
            className={cn(
              "px-2.5 py-1 rounded text-xs font-mono tabular-nums transition-colors",
              baseScale === 10_000_000
                ? "bg-[#1C1C21] text-[#FAFAFA] font-semibold"
                : "text-[#71717A] hover:text-[#D4D4D8]"
            )}
          >
            10M rows
          </button>
        </div>

        <button
          type="button"
          onClick={() => setIsFixed((prev) => !prev)}
          className={cn(
            "h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border transition-colors",
            isFixed
              ? "bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399] border-[#10B981]/40"
              : "bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] border-transparent"
          )}
        >
          {isFixed ? (
            <>
              <RotateCcw className="w-3 h-3" aria-hidden="true" />
              <span>Index Applied (Revert)</span>
            </>
          ) : (
            <>
              <Wrench className="w-3 h-3" aria-hidden="true" />
              <span>Apply Index Fix</span>
            </>
          )}
        </button>
      </div>

      {/* Mini ERD Canvas */}
      <div className="p-4 sm:p-5 bg-[#050505] space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-[0.78fr_auto_1.22fr] items-center gap-3">
          {/* Parent Table: customers */}
          <div className="rounded-lg bg-[#111113] border border-[#27272A] overflow-hidden">
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#16161A] border-b border-[#27272A]">
              <div className="flex items-center gap-1.5">
                <Table2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold text-[#FAFAFA]">
                  customers
                </span>
              </div>
              <span className="font-mono text-[10.5px] tabular-nums text-[#A1A1AA]">
                {formatRowCount(customerRows)}
              </span>
            </div>
            <div className="divide-y divide-[#1A1A1F] text-[11px] font-mono">
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-[#FAFAFA]">
                  <KeyRound className="w-3 h-3 text-[#F59E0B]" aria-hidden="true" />
                  id
                </span>
                <span className="text-[9.5px] px-1 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                  PK
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="text-[#D4D4D8] pl-4">email</span>
                <span className="text-[9.5px] px-1 rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">
                  UNIQ
                </span>
              </div>
            </div>
          </div>

          {/* Join Edge Indicator */}
          <div className="flex sm:flex-col items-center justify-center gap-1.5 px-1">
            <div className="hidden sm:block w-16 h-px relative">
              <svg width="64" height="8" viewBox="0 0 64 8" className="overflow-visible" aria-hidden="true">
                <line
                  x1="0"
                  y1="4"
                  x2="64"
                  y2="4"
                  stroke={statusTone.stroke}
                  strokeWidth="2"
                  strokeDasharray={!isFixed && (isCritical || isWarning) ? "5 4" : undefined}
                />
              </svg>
            </div>
            <span
              className={cn(
                "font-mono text-[10px] font-medium tabular-nums px-2 py-0.5 rounded border whitespace-nowrap transition-colors",
                statusTone.edgeText
              )}
            >
              {isFixed ? "Index Join" : "Seq Scan Join"}
            </span>
          </div>

          {/* Child Table: orders */}
          <div
            className={cn(
              "rounded-lg bg-[#111113] border transition-colors duration-200 overflow-hidden",
              statusTone.border
            )}
          >
            <div className="flex items-center justify-between gap-2 px-3 py-2 bg-[#16161A] border-b border-[#27272A]">
              <div className="flex items-center gap-1.5 min-w-0">
                <Table2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                <span className="font-mono text-xs font-semibold text-[#FAFAFA] truncate">
                  orders
                </span>
              </div>
              <span
                className={cn(
                  "font-mono text-[10.5px] font-semibold tabular-nums px-1.5 py-0.5 rounded border shrink-0 transition-colors",
                  statusTone.pill
                )}
              >
                {isFixed ? "Index Scan" : "Seq Scan"} · {formatLatency(activeMs)}
              </span>
            </div>

            <div className="divide-y divide-[#1A1A1F] text-[11px] font-mono">
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-[#FAFAFA]">
                  <KeyRound className="w-3 h-3 text-[#F59E0B]" aria-hidden="true" />
                  id
                </span>
                <span className="text-[9.5px] px-1 rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                  PK
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-1.5">
                <span className="flex items-center gap-1.5 text-[#FAFAFA]">
                  <Link2
                    className={cn(
                      "w-3 h-3 transition-colors",
                      isFixed ? "text-[#10B981]" : "text-[#F43F5E]"
                    )}
                    aria-hidden="true"
                  />
                  customer_id
                </span>
                <div className="flex items-center gap-1">
                  <span className="text-[9.5px] px-1 rounded bg-[#18181D] text-[#A1A1AA] border border-[#27272A]">
                    FK
                  </span>
                  {isFixed && (
                    <span className="text-[9.5px] px-1 rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35">
                      IDX
                    </span>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between px-3 py-1.5 text-[#A1A1AA]">
                <span className="pl-4">status, created_at</span>
                <span className="text-[10px] text-[#71717A] tabular-nums">
                  {formatRowCount(orderRows)} rows
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Live SQL Diff Strip */}
        <div className="rounded-lg bg-[#0D0D10] border border-[#1F1F23] p-3 space-y-2">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="font-mono text-[#71717A]">
              {isFixed ? "APPLIED MIGRATION" : "RECOMMENDED FIX"}
            </span>
            <span className="font-mono tabular-nums text-[#34D399]">
              {formatLatency(seqScanMs)} -&gt; {formatLatency(indexScanMs)} (-{reductionPct}%)
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 font-mono text-[11px] text-[#E4E4E7] bg-[#050505] border border-[#1F1F23] rounded px-2.5 py-2 overflow-x-auto">
            <code className="whitespace-nowrap">
              CREATE INDEX CONCURRENTLY idx_orders_customer_id ON orders (customer_id);
            </code>
            {isFixed && (
              <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
