"use client";

import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Activity, Square, Wrench } from "lucide-react";
import { useSwarmSlice, type SwarmStore } from "@/lib/swarmStore";
import { cn, formatLatency } from "@/lib/utils";

interface StressTelemetryCardProps {
  swarmStore: SwarmStore;
  unfixedCount: number;
  onStop: () => void;
  onRunSwarmFix: () => void;
}

function StressTelemetryCardComponent({
  swarmStore,
  unfixedCount,
  onStop,
  onRunSwarmFix,
}: StressTelemetryCardProps) {
  const stressState = useSwarmSlice(swarmStore, "stress");
  const { swarmState } = useSwarmSlice(swarmStore, "swarm");
  const isSwarmIdle = swarmState.status === "idle";

  const samples = stressState.samples;
  const maxVal = Math.max(50, ...samples);
  const w = 200;
  const h = 44;

  const linePoints =
    samples.length > 1
      ? samples
          .map((val, idx) => {
            const px = (idx / (samples.length - 1)) * w;
            const py = h - 4 - Math.min(1, val / maxVal) * (h - 8);
            return `${px.toFixed(1)},${py.toFixed(1)}`;
          })
          .join(" ")
      : `0,${h - 6} ${w},${h - 6}`;

  const areaPoints = `0,${h} ${linePoints} ${w},${h}`;

  const severity =
    stressState.p99Ms > 300
      ? "critical"
      : stressState.p99Ms > 50
        ? "warning"
        : "healthy";

  const strokeColor =
    severity === "critical"
      ? "#FB7185"
      : severity === "warning"
        ? "#FBBF24"
        : "#34D399";

  return (
    <AnimatePresence>
      {stressState.active && (
        <motion.div
          key="stress-telemetry-card"
          initial={{ opacity: 0, x: -12, scale: 0.97 }}
          animate={{ opacity: 1, x: 0, scale: 1 }}
          exit={{ opacity: 0, x: -10, scale: 0.97 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-[118px] left-4 z-[26] w-[212px] rounded-xl bg-[#0B0B0F] border border-white/[0.11] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_14px_34px_rgba(0,0,0,0.85)] p-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span
                style={{ backgroundColor: strokeColor }}
                className="w-2 h-2 rounded-full animate-pulse shrink-0"
                aria-hidden="true"
              />
              <span className="font-mono text-[9.5px] font-semibold tracking-wider text-[#E4E4E7] uppercase truncate">
                Live Load Burst
              </span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-mono text-[10px] tabular-nums text-[#71717A]">
                {stressState.remainingSec}s
              </span>
              <button
                type="button"
                onClick={onStop}
                aria-label="Stop Stress Test"
                className="h-5 w-5 rounded bg-white/[0.06] hover:bg-white/[0.14] text-[#D4D4D8] inline-flex items-center justify-center transition-colors"
              >
                <Square className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 font-mono">
            <div className="rounded-lg bg-[#050507] border border-white/[0.06] px-2 py-1.5">
              <div className="text-[9px] uppercase text-[#71717A] flex items-center gap-1">
                <Activity className="w-2.5 h-2.5" aria-hidden="true" />
                <span>QPS</span>
              </div>
              <div className="text-[12px] font-semibold tabular-nums text-[#FAFAFA] mt-0.5">
                {stressState.qps.toLocaleString("en-US")}/s
              </div>
            </div>
            <div className="rounded-lg bg-[#050507] border border-white/[0.06] px-2 py-1.5">
              <div className="text-[9px] uppercase text-[#71717A]">P99 Latency</div>
              <div
                className={cn(
                  "text-[12px] font-semibold tabular-nums mt-0.5",
                  severity === "critical"
                    ? "text-[#FB7185]"
                    : severity === "warning"
                      ? "text-[#FBBF24]"
                      : "text-[#34D399]"
                )}
              >
                {formatLatency(stressState.p99Ms)}
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-[#050507] border border-white/[0.06] p-1.5 overflow-hidden">
            <svg
              viewBox={`0 0 ${w} ${h}`}
              className="w-full h-11 overflow-visible"
              aria-label="Live P99 latency sparkline"
            >
              <defs>
                <linearGradient id="stress-spark-fill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={strokeColor} stopOpacity="0.28" />
                  <stop offset="100%" stopColor={strokeColor} stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <polygon points={areaPoints} fill="url(#stress-spark-fill)" />
              <polyline
                points={linePoints}
                fill="none"
                stroke={strokeColor}
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </div>

          {unfixedCount > 0 && isSwarmIdle && (
            <button
              type="button"
              onClick={onRunSwarmFix}
              className="w-full h-7 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
            >
              <Wrench className="w-3 h-3" aria-hidden="true" />
              <span>Run Swarm Fix ({unfixedCount})</span>
            </button>
          )}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export const StressTelemetryCard = memo(StressTelemetryCardComponent);
