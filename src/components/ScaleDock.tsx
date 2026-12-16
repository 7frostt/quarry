"use client";

import { motion } from "framer-motion";
import { LayoutGrid, ArrowRightLeft } from "lucide-react";
import { SCALE_STOPS } from "@/lib/costEngine";
import { cn, formatRowCount } from "@/lib/utils";
import type { WorkloadProfile } from "@/types/schema";

interface ScaleDockProps {
  baseRowScale: number;
  totalEstimatedRows: number;
  onChangeBaseScale: (scale: number) => void;
  workload: WorkloadProfile;
  onChangeWorkload: (profile: WorkloadProfile) => void;
  layoutDirection: "LR" | "TB";
  onToggleDirection: () => void;
  onAutoLayout: () => void;
}

const WORKLOAD_OPTIONS: { id: WorkloadProfile; label: string; ratio: string }[] = [
  { id: "read-heavy", label: "Read-Heavy", ratio: "80/20" },
  { id: "balanced", label: "Balanced", ratio: "50/50" },
  { id: "write-heavy", label: "Write-Heavy", ratio: "20/80" },
];

export function ScaleDock({
  baseRowScale,
  totalEstimatedRows,
  onChangeBaseScale,
  workload,
  onChangeWorkload,
  layoutDirection,
  onToggleDirection,
  onAutoLayout,
}: ScaleDockProps) {
  const logValue = Math.log10(Math.max(1000, baseRowScale));

  return (
    <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-20 flex justify-center">
      <div className="pointer-events-auto bg-[#0B0B0E]/90 backdrop-blur-xl border border-white/[0.09] rounded-lg px-3.5 py-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06),0_14px_36px_rgba(0,0,0,0.75)] flex flex-col lg:flex-row items-stretch lg:items-center gap-3 lg:gap-4 max-w-[690px] w-full">
        {/* Logarithmic Row Scale Slider */}
        <div className="flex-1 min-w-[220px]">
          <div className="flex items-center justify-between gap-2 mb-1.5">
            <label
              htmlFor="row-scale-slider"
              className="text-[11px] font-medium text-[#A1A1AA]"
            >
              Base Table Scale
            </label>
            <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
              <span className="text-[#FAFAFA] font-semibold">
                {formatRowCount(baseRowScale)} base
              </span>
              <span className="text-[#71717A]">
                ({formatRowCount(totalEstimatedRows)} total rows)
              </span>
            </div>
          </div>

          <input
            id="row-scale-slider"
            type="range"
            min={3}
            max={7}
            step={0.05}
            value={logValue}
            onChange={(e) => {
              const exp = Number(e.target.value);
              const raw = Math.round(Math.pow(10, exp));
              // Snap neatly to exact stops when close
              const closestStop = SCALE_STOPS.find(
                (stop) => Math.abs(Math.log10(stop) - exp) < 0.06
              );
              onChangeBaseScale(closestStop ?? raw);
            }}
            className="w-full quarry-slider"
            aria-valuetext={`${formatRowCount(baseRowScale)} base rows`}
          />

          <div className="flex items-center justify-between mt-1">
            {SCALE_STOPS.map((stop) => {
              const isActive = Math.abs(Math.log10(stop) - logValue) < 0.12;
              return (
                <button
                  key={stop}
                  type="button"
                  onClick={() => onChangeBaseScale(stop)}
                  className={cn(
                    "font-mono text-[10px] tabular-nums px-1 py-0.5 rounded transition-colors",
                    isActive
                      ? "text-[#A5B4FC] font-semibold bg-[#6366F1]/15"
                      : "text-[#71717A] hover:text-[#D4D4D8]"
                  )}
                >
                  {formatRowCount(stop)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden lg:block h-9 w-px bg-[#27272A]" aria-hidden="true" />

        {/* Workload Profile Toggle */}
        <div className="flex items-center justify-between lg:justify-start gap-2">
          <div
            role="group"
            aria-label="Workload profile"
            className="inline-flex rounded-md bg-[#050507] border border-white/[0.08] p-0.5"
          >
            {WORKLOAD_OPTIONS.map((opt) => {
              const active = workload === opt.id;
              return (
                <motion.button
                  key={opt.id}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  aria-pressed={active}
                  onClick={() => onChangeWorkload(opt.id)}
                  className={cn(
                    "relative px-2.5 py-1 rounded text-[11px] font-medium transition-colors whitespace-nowrap",
                    active ? "text-white" : "text-[#A1A1AA] hover:text-[#FAFAFA]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-workload-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded bg-[#6366F1]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                  <span className="relative z-10 hidden sm:inline font-mono text-[10px] opacity-80 ml-1">
                    {opt.ratio}
                  </span>
                </motion.button>
              );
            })}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={onToggleDirection}
              title={`Switch layout direction (current: ${layoutDirection})`}
              className="h-7 px-2 rounded-md bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-[11px] font-mono text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
            >
              <ArrowRightLeft className="w-3 h-3" aria-hidden="true" />
              <span>{layoutDirection}</span>
            </button>
            <button
              type="button"
              onClick={onAutoLayout}
              title="Re-run Dagre auto-layout"
              className="h-7 px-2.5 rounded-md bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-[11px] font-medium text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
            >
              <LayoutGrid className="w-3 h-3 text-[#A1A1AA]" aria-hidden="true" />
              <span className="hidden sm:inline">Layout</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
