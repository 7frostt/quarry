"use client";

import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2,
  FastForward,
  Pause,
  Play,
  RotateCcw,
  X,
  Zap,
} from "lucide-react";
import { AGENT_IDS, AGENT_META } from "@/lib/agentSwarm";
import { useSwarmSlice, type SwarmStore } from "@/lib/swarmStore";
import { cn, formatLatency } from "@/lib/utils";

interface SwarmHudPillProps {
  swarmStore: SwarmStore;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onInstant: () => void;
  onCancel: () => void;
  onDismissSummary: () => void;
  onRevertAndReplay: () => void;
}

function SwarmHudPillComponent({
  swarmStore,
  onTogglePause,
  onToggleSpeed,
  onInstant,
  onCancel,
  onDismissSummary,
  onRevertAndReplay,
}: SwarmHudPillProps) {
  const { swarmState, swarmSummary } = useSwarmSlice(swarmStore, "swarm");
  const isActive = swarmState.status !== "idle";
  const progressPct =
    swarmState.totalSteps > 0
      ? Math.min(100, Math.round((swarmState.completedSteps / swarmState.totalSteps) * 100))
      : 0;

  return (
    <div className="pointer-events-none absolute top-[62px] left-4 right-4 z-[26] flex justify-center overflow-hidden">
      <AnimatePresence mode="wait">
        {isActive ? (
          <motion.div
            key="swarm-active-hud"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto bg-[#0B0B0F] border border-white/[0.12] rounded-full pl-3 pr-2 py-1.5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_12px_30px_rgba(0,0,0,0.85)] flex items-center gap-2.5 max-w-[calc(100%-2rem)]"
          >
            <div className="flex items-center -space-x-1 shrink-0" aria-hidden="true">
              {AGENT_IDS.map((id) => (
                <span
                  key={id}
                  style={{ backgroundColor: AGENT_META[id].color }}
                  className={cn(
                    "w-2.5 h-2.5 rounded-full border border-[#050507]",
                    swarmState.status === "running" && "animate-pulse"
                  )}
                />
              ))}
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <span className="text-[11px] font-medium text-[#FAFAFA] truncate max-w-[180px] sm:max-w-[240px]">
                Fixing{" "}
                <span className="font-mono tabular-nums">
                  {Math.min(swarmState.completedSteps + 1, swarmState.totalSteps)}/{swarmState.totalSteps}
                </span>
                {swarmState.currentLabel ? (
                  <span className="text-[#A1A1AA] font-mono text-[10.5px]">
                    {" "}
                    · {swarmState.currentLabel}
                  </span>
                ) : null}
              </span>

              <span className="font-mono text-[10.5px] tabular-nums text-[#34D399] whitespace-nowrap shrink-0">
                Est. {swarmState.remainingSec.toFixed(1)}s
              </span>

              <div className="hidden sm:block w-14 h-1.5 rounded-full bg-white/[0.08] overflow-hidden shrink-0">
                <div
                  style={{ width: `${Math.max(5, progressPct)}%` }}
                  className="h-full rounded-full bg-[#10B981] transition-[width] duration-200"
                />
              </div>
            </div>

            <div className="h-4 w-px bg-white/[0.1] shrink-0" aria-hidden="true" />

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={onTogglePause}
                title={swarmState.status === "paused" ? "Resume Swarm Fix" : "Pause Swarm Fix"}
                aria-label={swarmState.status === "paused" ? "Resume Swarm Fix" : "Pause Swarm Fix"}
                className="h-6 w-6 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-[#D4D4D8] hover:text-white inline-flex items-center justify-center transition-colors"
              >
                {swarmState.status === "paused" ? (
                  <Play className="w-3 h-3" aria-hidden="true" />
                ) : (
                  <Pause className="w-3 h-3" aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                onClick={onToggleSpeed}
                title="Toggle Swarm speed (1x / 2x)"
                aria-pressed={swarmState.speed === 2}
                className={cn(
                  "h-6 px-2 rounded-full font-mono text-[10px] font-semibold inline-flex items-center gap-0.5 border transition-colors",
                  swarmState.speed === 2
                    ? "bg-white/[0.16] text-white border-white/25"
                    : "bg-white/[0.05] text-[#A1A1AA] border-white/[0.08] hover:text-white"
                )}
              >
                <FastForward className="w-2.5 h-2.5" aria-hidden="true" />
                <span>{swarmState.speed}×</span>
              </button>

              <button
                type="button"
                onClick={onInstant}
                title="Apply all remaining fixes immediately"
                className="h-6 px-2.5 rounded-full bg-white hover:bg-zinc-200 text-[#050505] text-[10.5px] font-semibold inline-flex items-center gap-1 transition-colors"
              >
                <Zap className="w-2.5 h-2.5" aria-hidden="true" />
                <span>Instant</span>
              </button>

              <button
                type="button"
                onClick={onCancel}
                aria-label="Cancel Swarm Fix"
                className="h-6 w-6 rounded-full hover:bg-white/[0.1] text-[#71717A] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        ) : swarmSummary ? (
          <motion.div
            key="swarm-summary-pill"
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="pointer-events-auto bg-[#071A14] border border-[#10B981]/40 rounded-full pl-3 pr-2 py-1.5 shadow-[0_12px_30px_rgba(0,0,0,0.85)] flex items-center gap-2.5 max-w-[calc(100%-2rem)]"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#34D399] shrink-0" aria-hidden="true" />
            <span className="font-mono text-[11px] tabular-nums text-[#D1FAE5] truncate">
              {formatLatency(swarmSummary.beforeLatencyMs)} →{" "}
              {formatLatency(swarmSummary.afterLatencyMs)}
              <span className="text-[#34D399] font-semibold">
                {" "}
                · -{swarmSummary.reductionPct}%
              </span>
              <span className="hidden sm:inline text-[#A7F3D0]">
                {" "}
                · Health {swarmSummary.beforeHealth} → {swarmSummary.afterHealth}
              </span>
            </span>

            <button
              type="button"
              onClick={onRevertAndReplay}
              className="h-6 px-2.5 rounded-full bg-white/[0.1] hover:bg-white/[0.18] border border-white/[0.14] text-[10.5px] font-medium text-[#FAFAFA] inline-flex items-center gap-1 whitespace-nowrap transition-colors shrink-0"
            >
              <RotateCcw className="w-2.5 h-2.5" aria-hidden="true" />
              <span>Revert &amp; Replay</span>
            </button>

            <button
              type="button"
              onClick={onDismissSummary}
              aria-label="Dismiss Swarm summary"
              className="h-6 w-6 rounded-full hover:bg-white/[0.1] text-[#A7F3D0] hover:text-white inline-flex items-center justify-center transition-colors shrink-0"
            >
              <X className="w-3 h-3" aria-hidden="true" />
            </button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

export const SwarmHudPill = memo(SwarmHudPillComponent);
