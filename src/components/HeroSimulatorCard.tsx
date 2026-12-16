"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Check,
  Copy,
  KeyRound,
  Link2,
  RefreshCw,
  RotateCcw,
  Table2,
  Wrench,
} from "lucide-react";
import { calcIndexedLookupMs, calcUnindexedJoinMs } from "@/lib/costEngine";
import { cn, formatLatency, formatRowCount } from "@/lib/utils";
import { RollingNumber } from "@/components/ui/RollingNumber";
import { Skeleton } from "@/components/ui/Skeleton";
import { SpotlightCard } from "@/components/ui/SpotlightCard";

const HERO_SCALES = [
  { id: 1_000 as const, label: "1K" },
  { id: 100_000 as const, label: "100K" },
  { id: 10_000_000 as const, label: "10M" },
];

type HeroScale = (typeof HERO_SCALES)[number]["id"];

export function HeroSimulatorCard() {
  const [baseScale, setBaseScale] = useState<HeroScale>(10_000_000);
  const [isFixed, setIsFixed] = useState<boolean>(false);
  const [isSimulating, setIsSimulating] = useState<boolean>(true);
  const [hoveredNode, setHoveredNode] = useState<"customers" | "orders" | null>(null);
  const [copiedSql, setCopiedSql] = useState<boolean>(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setIsSimulating(false), 380);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const triggerShimmer = (duration = 260) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setIsSimulating(true);
    timerRef.current = setTimeout(() => {
      setIsSimulating(false);
    }, duration);
  };

  const handleScaleChange = (nextScale: HeroScale) => {
    if (nextScale === baseScale) return;
    setBaseScale(nextScale);
    triggerShimmer(260);
  };

  const handleRerun = () => {
    triggerShimmer(320);
  };

  const handleCopySql = async () => {
    try {
      await navigator.clipboard.writeText(
        "CREATE INDEX CONCURRENTLY idx_orders_customer_id ON orders (customer_id);"
      );
      setCopiedSql(true);
      setTimeout(() => setCopiedSql(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const customerRows = baseScale;
  const orderRows = baseScale * 3;
  const ordersTupleBytes = 368;

  const seqScanMs = calcUnindexedJoinMs(orderRows, ordersTupleBytes, 1.0);
  const indexScanMs = calcIndexedLookupMs(orderRows, ordersTupleBytes);
  const activeMs = isFixed ? indexScanMs : seqScanMs;
  const isCritical = activeMs > 300;
  const isWarning = activeMs >= 50 && activeMs <= 300;
  const reductionPct = Math.max(
    1,
    Math.round(((seqScanMs - indexScanMs) / seqScanMs) * 1000) / 10
  );

  const tone = isCritical
    ? {
        glow: "rgba(244, 63, 94, 0.16)",
        border: "border-[#F43F5E]/65",
        pill: "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/40",
        stroke: "#F43F5E",
        dot: "bg-[#F43F5E]",
        edgeText: "text-[#FB7185] bg-[#190B10]/95 border-[#F43F5E]/45",
      }
    : isWarning
      ? {
          glow: "rgba(245, 158, 11, 0.14)",
          border: "border-[#F59E0B]/65",
          pill: "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40",
          stroke: "#F59E0B",
          dot: "bg-[#F59E0B]",
          edgeText: "text-[#FBBF24] bg-[#1A1307]/95 border-[#F59E0B]/45",
        }
      : {
          glow: "rgba(16, 185, 129, 0.16)",
          border: "border-[#10B981]/55",
          pill: "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35",
          stroke: "#10B981",
          dot: "bg-[#10B981]",
          edgeText: "text-[#34D399] bg-[#091812]/95 border-[#10B981]/45",
        };

  return (
    <div className="relative max-w-4xl mx-auto">
      {/* Dynamic Volumetric Ambient Lighting */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-x-10 -inset-y-8 rounded-full blur-3xl transition-colors duration-700"
        style={{
          background: `radial-gradient(ellipse at 50% 45%, ${tone.glow}, rgba(255,255,255,0.035) 55%, transparent 75%)`,
        }}
      />

      <SpotlightCard showTicks className="relative overflow-hidden bg-[#0A0A0D]/90">
        {/* Studio Window Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-white/[0.02] border-b border-white/[0.07]">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5" aria-hidden="true">
              <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
              <span className="w-2.5 h-2.5 rounded-full bg-white/15" />
            </div>
            <span className="font-mono text-[10.5px] tracking-wider uppercase text-[#71717A] hidden sm:inline">
              PostgreSQL 16 · Deterministic Cost Engine
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Shared-Element Spring Scale Switch */}
            <div
              role="group"
              aria-label="Simulated base row scale"
              className="inline-flex items-center rounded-md bg-[#050507] border border-white/[0.08] p-0.5"
            >
              {HERO_SCALES.map((stop) => {
                const active = baseScale === stop.id;
                return (
                  <motion.button
                    key={stop.id}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    aria-pressed={active}
                    onClick={() => handleScaleChange(stop.id)}
                    className={cn(
                      "relative px-2.5 py-1 rounded text-xs font-mono tabular-nums transition-colors",
                      active ? "text-[#FAFAFA] font-semibold" : "text-[#71717A] hover:text-[#D4D4D8]"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="hero-scale-pill"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded bg-white/[0.11] border border-white/[0.1]"
                      />
                    )}
                    <span className="relative z-10">{stop.label} rows</span>
                  </motion.button>
                );
              })}
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.96 }}
              onClick={handleRerun}
              aria-label="Re-run simulation"
              className="h-7 px-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-mono text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw
                className={cn("w-3 h-3", isSimulating && "animate-spin")}
                aria-hidden="true"
              />
              <span className="hidden sm:inline">Re-run</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.97 }}
              onClick={() => setIsFixed((prev) => !prev)}
              className={cn(
                "h-7 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 border transition-colors",
                isFixed
                  ? "bg-[#10B981]/15 hover:bg-[#10B981]/25 text-[#34D399] border-[#10B981]/40"
                  : "btn-sheen bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] border-transparent font-semibold"
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "w-1.5 h-1.5 rounded-full transition-colors",
                  isFixed ? "bg-[#10B981]" : tone.dot
                )}
              />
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
            </motion.button>
          </div>
        </div>

        {/* Interactive ERD Stage */}
        <div className="p-4 sm:p-6 bg-[#060608]/80 space-y-5">
          <div className="grid grid-cols-1 md:grid-cols-[1fr_180px_1.22fr] items-center gap-4">
            {/* Parent Table: customers */}
            <div
              onMouseEnter={() => setHoveredNode("customers")}
              onMouseLeave={() => setHoveredNode(null)}
              className={cn(
                "rounded-lg bg-[#0F0F13] border transition-colors duration-200 overflow-hidden shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]",
                hoveredNode === "customers"
                  ? "border-white/30"
                  : "border-white/[0.09]"
              )}
            >
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white/[0.03] border-b border-white/[0.07]">
                <div className="flex items-center gap-2">
                  <Table2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  <span className="font-mono text-[13px] font-semibold text-[#FAFAFA]">
                    customers
                  </span>
                </div>
                {isSimulating ? (
                  <Skeleton className="w-16 h-5" />
                ) : (
                  <span className="font-mono text-[11px] tabular-nums text-[#A1A1AA] bg-[#050507] border border-white/[0.08] px-2 py-0.5 rounded">
                    {formatRowCount(customerRows)} rows
                  </span>
                )}
              </div>

              <div className="divide-y divide-white/[0.05] text-xs font-mono">
                <div className="flex items-center justify-between px-3.5 py-2">
                  <span className="flex items-center gap-1.5 text-[#FAFAFA]">
                    <KeyRound className="w-3 h-3 text-[#F59E0B]" aria-hidden="true" />
                    id
                  </span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#71717A]">BIGINT</span>
                    <span className="text-[9.5px] px-1.5 py-px rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                      PK
                    </span>
                  </div>
                </div>
                <div className="flex items-center justify-between px-3.5 py-2">
                  <span className="text-[#D4D4D8] pl-4">email</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[#71717A]">VARCHAR</span>
                    <span className="text-[9.5px] px-1.5 py-px rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/30">
                      UNIQ
                    </span>
                  </div>
                </div>
              </div>

              <div className="px-3.5 py-1.5 bg-[#08080B] border-t border-white/[0.06] flex items-center justify-between font-mono text-[10px] text-[#71717A]">
                <span>2 indexes · 96B/row</span>
                <span className={cn("transition-opacity", hoveredNode === "customers" ? "opacity-100 text-[#D4D4D8]" : "opacity-70")}>
                  {hoveredNode === "customers" ? "Target PK ready" : "Indexed"}
                </span>
              </div>
            </div>

            {/* Animated SVG Data-Flow Beam */}
            <div className="flex md:flex-col items-center justify-center gap-2 py-1">
              <div className="hidden md:block w-full relative">
                <svg
                  viewBox="0 0 180 28"
                  className="w-full h-7 overflow-visible"
                  aria-hidden="true"
                >
                  {/* Base hairline track */}
                  <line
                    x1="0"
                    y1="14"
                    x2="180"
                    y2="14"
                    stroke="rgba(255,255,255,0.1)"
                    strokeWidth="1.5"
                  />
                  {/* Animated energy beam */}
                  <line
                    x1="0"
                    y1="14"
                    x2="180"
                    y2="14"
                    stroke={isSimulating ? "#52525B" : tone.stroke}
                    strokeWidth={hoveredNode ? "2.8" : "2.2"}
                    strokeLinecap="round"
                    strokeDasharray={!isFixed && !isSimulating ? "6 6" : "24 12"}
                    style={{
                      animation: isSimulating
                        ? undefined
                        : `beam-flow ${isFixed ? "0.85s" : "1.1s"} linear infinite`,
                      transition: "stroke 0.3s ease, stroke-width 0.2s ease",
                    }}
                  />
                  <circle
                    cx="4"
                    cy="14"
                    r="3"
                    fill={isSimulating ? "#52525B" : tone.stroke}
                  />
                  <circle
                    cx="176"
                    cy="14"
                    r="3"
                    fill={isSimulating ? "#52525B" : tone.stroke}
                  />
                </svg>
              </div>

              {isSimulating ? (
                <Skeleton className="w-28 h-6 rounded" />
              ) : (
                <span
                  className={cn(
                    "font-mono text-[10.5px] font-medium tabular-nums px-2.5 py-0.5 rounded border whitespace-nowrap transition-colors",
                    tone.edgeText
                  )}
                >
                  {isFixed ? "Index Join" : "Seq Scan Join"}
                </span>
              )}
            </div>

            {/* Child Table: orders */}
            <div
              onMouseEnter={() => setHoveredNode("orders")}
              onMouseLeave={() => setHoveredNode(null)}
              className={cn(
                "rounded-lg bg-[#0F0F13] border transition-colors duration-300 overflow-hidden shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]",
                isSimulating
                  ? "border-white/[0.09]"
                  : hoveredNode === "orders"
                    ? "border-white/40"
                    : tone.border
              )}
            >
              <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 bg-white/[0.03] border-b border-white/[0.07]">
                <div className="flex items-center gap-2 shrink-0">
                  <Table2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <span className="font-mono text-[13px] font-semibold text-[#FAFAFA]">
                    orders
                  </span>
                </div>

                {isSimulating ? (
                  <Skeleton className="w-32 h-5" />
                ) : (
                  <span
                    className={cn(
                      "font-mono text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded border whitespace-nowrap shrink-0 transition-colors",
                      tone.pill
                    )}
                  >
                    {isFixed ? "Index Scan" : "Seq Scan"} ·{" "}
                    <RollingNumber value={activeMs} format={formatLatency} />
                  </span>
                )}
              </div>

              <div className="divide-y divide-white/[0.05] text-xs font-mono">
                <div className="flex items-center justify-between px-3.5 py-2">
                  <span className="flex items-center gap-1.5 text-[#FAFAFA]">
                    <KeyRound className="w-3 h-3 text-[#F59E0B]" aria-hidden="true" />
                    id
                  </span>
                  <span className="text-[9.5px] px-1.5 py-px rounded bg-[#F59E0B]/15 text-[#FBBF24] border border-[#F59E0B]/30">
                    PK
                  </span>
                </div>

                <div className="flex items-center justify-between px-3.5 py-2">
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
                    <span className="text-[9.5px] px-1.5 py-px rounded bg-white/[0.06] text-[#A1A1AA] border border-white/[0.1]">
                      FK
                    </span>
                    {isFixed && (
                      <motion.span
                        initial={{ scale: 0.75, opacity: 0 }}
                        animate={{ scale: 1, opacity: 1 }}
                        transition={{ type: "spring", stiffness: 450, damping: 24 }}
                        className="text-[9.5px] px-1.5 py-px rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35"
                      >
                        IDX
                      </motion.span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between px-3.5 py-2 text-[#A1A1AA]">
                  <span className="pl-4">status, created_at</span>
                  {isSimulating ? (
                    <Skeleton className="w-16 h-4" />
                  ) : (
                    <span className="text-[10.5px] text-[#71717A] tabular-nums">
                      {formatRowCount(orderRows)} rows
                    </span>
                  )}
                </div>
              </div>

              <div className="px-3.5 py-1.5 bg-[#08080B] border-t border-white/[0.06] flex items-center justify-between font-mono text-[10px] text-[#71717A]">
                <span>368B/row · JSONB payload</span>
                <span className={cn(hoveredNode === "orders" ? "text-[#FAFAFA]" : "")}>
                  {hoveredNode === "orders"
                    ? isFixed
                      ? "B-Tree depth: ~24"
                      : "Full heap scan active"
                    : isFixed
                      ? "B-Tree indexed"
                      : "Unindexed FK"}
                </span>
              </div>
            </div>
          </div>

          {/* Wrapped Syntax-Highlighted SQL Footer (Zero Horizontal Scrollbar) */}
          <div className="rounded-lg bg-[#0A0A0D] border border-white/[0.07] p-3.5 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
              <span className="text-[#71717A] uppercase tracking-wider">
                {isFixed ? "Applied Migration SQL" : "Recommended Index Migration"}
              </span>
              {isSimulating ? (
                <Skeleton className="w-36 h-4" />
              ) : (
                <span className="tabular-nums text-[#34D399]">
                  {formatLatency(seqScanMs)} -&gt; {formatLatency(indexScanMs)} (-{reductionPct}%)
                </span>
              )}
            </div>

            {isSimulating ? (
              <Skeleton className="w-full h-10 rounded-md" />
            ) : (
              <div className="flex items-start justify-between gap-3 rounded-md bg-[#050507] border border-white/[0.07] px-3 py-2.5">
                <code className="font-mono text-[11.5px] leading-relaxed whitespace-pre-wrap break-words text-[#E4E4E7]">
                  <span className="text-[#93C5FD]">CREATE INDEX CONCURRENTLY</span>{" "}
                  <span className="text-[#34D399]">idx_orders_customer_id</span>{" "}
                  <span className="text-[#A1A1AA]">ON</span>{" "}
                  <span className="text-[#FAFAFA]">orders</span>{" "}
                  <span className="text-[#FBBF24]">(customer_id)</span>;
                </code>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.95 }}
                  onClick={handleCopySql}
                  aria-label="Copy recommended index SQL"
                  className="shrink-0 h-7 px-2.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-mono text-[#D4D4D8] inline-flex items-center gap-1.5 transition-colors"
                >
                  {copiedSql ? (
                    <motion.span
                      initial={{ scale: 0.8 }}
                      animate={{ scale: 1 }}
                      transition={{ type: "spring", stiffness: 450, damping: 22 }}
                      className="inline-flex items-center gap-1 text-[#34D399]"
                    >
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>Copied</span>
                    </motion.span>
                  ) : (
                    <>
                      <Copy className="w-3 h-3 text-[#A1A1AA]" aria-hidden="true" />
                      <span>Copy</span>
                    </>
                  )}
                </motion.button>
              </div>
            )}
          </div>
        </div>
      </SpotlightCard>
    </div>
  );
}
