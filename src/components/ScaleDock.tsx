"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "framer-motion";
import {
  Activity,
  ArrowRightLeft,
  Bot,
  LayoutGrid,
  Map as MapIcon,
  Maximize2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { AgentCommsPopover } from "@/components/AgentCommsPopover";
import { SCALE_STOPS } from "@/lib/costEngine";
import type { AgentLogEntry } from "@/lib/agentSwarm";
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
  onFitView: () => void;
  showMiniMap: boolean;
  onToggleMiniMap: () => void;
  isStressTesting: boolean;
  onToggleStressTest: () => void;
  agentsEnabled: boolean;
  onToggleAgentsEnabled: () => void;
  audioEnabled: boolean;
  onToggleAudio: () => void;
  commsLog: AgentLogEntry[];
  onFocusTable: (tableName: string) => void;
}

const WORKLOAD_OPTIONS: { id: WorkloadProfile; label: string; ratio: string }[] = [
  { id: "read-heavy", label: "Read", ratio: "80/20 Read-Heavy" },
  { id: "balanced", label: "Balanced", ratio: "50/50 Balanced" },
  { id: "write-heavy", label: "Write", ratio: "20/80 Write-Heavy" },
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
  onFitView,
  showMiniMap,
  onToggleMiniMap,
  isStressTesting,
  onToggleStressTest,
  agentsEnabled,
  onToggleAgentsEnabled,
  audioEnabled,
  onToggleAudio,
  commsLog,
  onFocusTable,
}: ScaleDockProps) {
  const logValue = Math.log10(Math.max(1000, baseRowScale));
  const [isCommsOpen, setIsCommsOpen] = useState(false);
  const commsRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isCommsOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (commsRef.current && !commsRef.current.contains(e.target as Node)) {
        setIsCommsOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIsCommsOpen(false);
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isCommsOpen]);

  return (
    <div className="pointer-events-none absolute bottom-4 left-4 right-4 z-20 flex justify-center">
      <div className="pointer-events-auto bg-[#0B0B0E]/85 backdrop-blur-xl border border-white/[0.09] rounded-2xl lg:rounded-full px-3 py-2 lg:py-0 lg:h-11 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_16px_40px_rgba(0,0,0,0.85)] flex flex-col lg:flex-row items-stretch lg:items-center gap-2 xl:gap-3 max-w-full xl:max-w-max">
        {/* Inline Scale Label + Single-Line Telemetry + Slider */}
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-2 shrink-0 whitespace-nowrap">
            <label
              htmlFor="row-scale-slider"
              className="text-[11px] font-medium text-[#71717A]"
            >
              Scale
            </label>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-[#FAFAFA]">
              {formatRowCount(baseRowScale)}
            </span>
            <span className="font-mono text-[10.5px] tabular-nums text-[#71717A] hidden sm:inline">
              · {formatRowCount(totalEstimatedRows)} rows
            </span>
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
              const closestStop = SCALE_STOPS.find(
                (stop) => Math.abs(Math.log10(stop) - exp) < 0.06
              );
              onChangeBaseScale(closestStop ?? raw);
            }}
            className="w-20 xl:w-28 quarry-slider shrink-0"
            aria-valuetext={`${formatRowCount(baseRowScale)} base rows`}
          />
        </div>

        <div className="hidden lg:block h-5 w-px bg-white/[0.1]" aria-hidden="true" />

        {/* Workload & Canvas Tools */}
        <div className="flex items-center justify-between lg:justify-start gap-2.5">
          <div
            role="group"
            aria-label="Workload profile"
            className="inline-flex rounded-full bg-[#050507] border border-white/[0.08] p-0.5"
          >
            {WORKLOAD_OPTIONS.map((opt) => {
              const active = workload === opt.id;
              return (
                <motion.button
                  key={opt.id}
                  type="button"
                  whileTap={{ scale: 0.96 }}
                  aria-pressed={active}
                  title={opt.ratio}
                  onClick={() => onChangeWorkload(opt.id)}
                  className={cn(
                    "relative px-2.5 py-1 rounded-full text-[11px] font-medium transition-colors whitespace-nowrap",
                    active ? "text-[#FAFAFA]" : "text-[#71717A] hover:text-[#D4D4D8]"
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId="studio-workload-pill"
                      transition={{ type: "spring", stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-full bg-white/[0.12] border border-white/[0.12]"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </motion.button>
              );
            })}
          </div>

          <div className="h-5 w-px bg-white/[0.1] hidden sm:block" aria-hidden="true" />

          <div className="flex items-center gap-1 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleDirection}
              title={`Layout direction: ${layoutDirection}`}
              aria-label={`Switch layout direction (current ${layoutDirection})`}
              className="h-7 px-2 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[10.5px] font-mono text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
            >
              <ArrowRightLeft className="w-3 h-3" aria-hidden="true" />
              <span>{layoutDirection}</span>
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onAutoLayout}
              title="Re-run Dagre auto-layout"
              aria-label="Auto-layout diagram"
              className="h-7 w-7 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
            >
              <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onFitView}
              title="Fit schema to viewport"
              aria-label="Fit diagram to view"
              className="h-7 w-7 rounded-full bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
            >
              <Maximize2 className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleMiniMap}
              aria-pressed={showMiniMap}
              title={showMiniMap ? "Hide minimap" : "Show minimap"}
              aria-label={showMiniMap ? "Hide minimap" : "Show minimap"}
              className={cn(
                "hidden xl:inline-flex h-7 w-7 rounded-full border items-center justify-center transition-colors",
                showMiniMap
                  ? "bg-white/[0.14] text-[#FAFAFA] border-white/[0.2]"
                  : "bg-white/[0.04] hover:bg-white/[0.09] text-[#A1A1AA] hover:text-[#FAFAFA] border-white/[0.08]"
              )}
            >
              <MapIcon className="w-3.5 h-3.5" aria-hidden="true" />
            </motion.button>
          </div>

          <div className="h-5 w-px bg-white/[0.1] hidden sm:block" aria-hidden="true" />

          {/* Stress Test, Live Agents & Micro-SFX */}
          <div className="flex items-center gap-1 shrink-0">
            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleStressTest}
              aria-pressed={isStressTesting}
              title={isStressTesting ? "Stop Chaos Traffic Stress Test" : "Run Chaos Traffic Stress Test"}
              className={cn(
                "h-7 px-2 rounded-full border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
                isStressTesting
                  ? "bg-[#FB7185]/20 border-[#FB7185]/50 text-[#FFE4E6] shadow-[0_0_16px_rgba(251,113,133,0.22)]"
                  : "bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-[#D4D4D8] hover:text-[#FAFAFA]"
              )}
            >
              <Activity
                className={cn(
                  "w-3 h-3",
                  isStressTesting ? "text-[#FB7185] animate-pulse" : "text-[#A1A1AA]"
                )}
                aria-hidden="true"
              />
              <span className="hidden xl:inline">Stress</span>
            </motion.button>

            <div ref={commsRef} className="relative">
              <motion.button
                type="button"
                whileTap={{ scale: 0.95 }}
                onClick={() => setIsCommsOpen((prev) => !prev)}
                aria-expanded={isCommsOpen}
                title="Live Agents & Comms Log (Press / on canvas to chat)"
                className={cn(
                  "h-7 px-2 rounded-full border text-[11px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
                  isCommsOpen
                    ? "bg-white/[0.14] border-white/[0.22] text-[#FAFAFA]"
                    : "bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-[#D4D4D8] hover:text-[#FAFAFA]"
                )}
              >
                <Bot className="w-3 h-3 text-[#A1A1AA]" aria-hidden="true" />
                <span className="hidden 2xl:inline">Agents</span>
                <span
                  className={cn(
                    "w-1.5 h-1.5 rounded-full shrink-0",
                    agentsEnabled ? "bg-[#34D399]" : "bg-[#52525B]"
                  )}
                  aria-hidden="true"
                />
              </motion.button>

              <AgentCommsPopover
                isOpen={isCommsOpen}
                agentsEnabled={agentsEnabled}
                onToggleAgentsEnabled={onToggleAgentsEnabled}
                commsLog={commsLog}
                onFocusTable={onFocusTable}
                onClose={() => setIsCommsOpen(false)}
              />
            </div>

            <motion.button
              type="button"
              whileTap={{ scale: 0.95 }}
              onClick={onToggleAudio}
              aria-pressed={audioEnabled}
              title={audioEnabled ? "Mute Agent Micro-SFX" : "Enable Agent Micro-SFX"}
              aria-label={audioEnabled ? "Mute Agent Micro-SFX" : "Enable Agent Micro-SFX"}
              className={cn(
                "h-7 w-7 rounded-full border inline-flex items-center justify-center transition-colors",
                audioEnabled
                  ? "bg-white/[0.14] text-[#FAFAFA] border-white/[0.22]"
                  : "bg-white/[0.04] hover:bg-white/[0.09] text-[#71717A] hover:text-[#FAFAFA] border-white/[0.08]"
              )}
            >
              {audioEnabled ? (
                <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </motion.button>
          </div>
        </div>
      </div>
    </div>
  );
}
