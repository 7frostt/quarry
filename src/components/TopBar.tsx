"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { Code2, Download, PanelRightClose, PanelRightOpen, Database } from "lucide-react";
import { cn } from "@/lib/utils";
import type { PresetSchema } from "@/types/schema";

interface TopBarProps {
  presets: PresetSchema[];
  activePresetId: string;
  isCustomSchema: boolean;
  onSelectPreset: (presetId: string) => void;
  onOpenEditor: () => void;
  onOpenExport: () => void;
  appliedCount: number;
  healthScore: number;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
}

export function TopBar({
  presets,
  activePresetId,
  isCustomSchema,
  onSelectPreset,
  onOpenEditor,
  onOpenExport,
  appliedCount,
  healthScore,
  isInspectorOpen,
  onToggleInspector,
}: TopBarProps) {
  const scoreColor =
    healthScore >= 80
      ? "text-[#10B981] border-[#10B981]/35 bg-[#10B981]/10"
      : healthScore >= 50
        ? "text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10"
        : "text-[#F43F5E] border-[#F43F5E]/35 bg-[#F43F5E]/10";

  return (
    <header className="h-[52px] shrink-0 bg-[#0B0B0E]/95 backdrop-blur-md border-b border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)] px-3 sm:px-4 flex items-center justify-between gap-2 z-30">
      {/* Left: Brand & Preset Selector */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
        <Link
          href="/"
          aria-label="Back to Quarry home"
          className="flex items-center gap-2 shrink-0 group rounded-md focus-visible:outline-none"
        >
          <div className="w-7 h-7 rounded-md bg-[#18181D] border border-[#27272A] group-hover:border-[#3F3F46] flex items-center justify-center transition-colors">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
            >
              <rect x="2" y="2" width="5" height="5" rx="1" stroke="#6366F1" strokeWidth="1.5" />
              <rect x="9" y="9" width="5" height="5" rx="1" stroke="#10B981" strokeWidth="1.5" />
              <path d="M7 4.5H11.5V9" stroke="#A1A1AA" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </div>
          <span className="hidden sm:inline text-sm font-semibold tracking-tight text-[#FAFAFA] group-hover:text-white transition-colors">
            Quarry
          </span>
        </Link>

        <div className="h-4 w-px bg-[#27272A] hidden sm:block" aria-hidden="true" />

        <div className="flex items-center gap-1.5 min-w-0 flex-1 sm:flex-initial">
          <Database className="w-3.5 h-3.5 text-[#71717A] shrink-0 hidden md:block" aria-hidden="true" />
          <label htmlFor="preset-selector" className="sr-only">
            Select schema preset
          </label>
          <select
            id="preset-selector"
            value={isCustomSchema ? "__custom__" : activePresetId}
            onChange={(e) => {
              if (e.target.value !== "__custom__") {
                onSelectPreset(e.target.value);
              }
            }}
            className="h-8 w-full max-w-[130px] sm:w-auto sm:max-w-[230px] rounded-md bg-[#18181C] border border-[#27272A] hover:border-[#3F3F46] px-2 sm:px-2.5 text-xs font-medium text-[#FAFAFA] truncate transition-colors"
          >
            {presets.map((preset) => (
              <option key={preset.id} value={preset.id} className="bg-[#111113] text-[#FAFAFA]">
                {preset.label}
              </option>
            ))}
            {isCustomSchema && (
              <option value="__custom__" className="bg-[#111113] text-[#A5B4FC]">
                Custom Schema
              </option>
            )}
          </select>
        </div>
      </div>

      {/* Right: Actions & Global Health Score */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenEditor}
          aria-label="Edit Schema"
          className="h-8 px-2 sm:px-3 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
        >
          <Code2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          <span className="hidden sm:inline">Edit Schema</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenExport}
          aria-label="Export Migration SQL"
          className="h-8 px-2 sm:px-3 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          <span className="hidden md:inline">Export Migration SQL</span>
          <span className="hidden sm:inline md:hidden">Export</span>
          {appliedCount > 0 && (
            <span className="font-mono text-[10px] tabular-nums px-1.5 py-px rounded bg-[#6366F1]/20 text-[#A5B4FC] border border-[#6366F1]/40">
              {appliedCount}
            </span>
          )}
        </motion.button>

        <div
          className={cn(
            "h-8 px-2 sm:px-2.5 rounded-md border inline-flex items-center gap-1.5 whitespace-nowrap",
            scoreColor
          )}
          title="Live Schema Health Score (0-100)"
        >
          <span className="text-[11px] font-medium text-[#A1A1AA] hidden lg:inline">
            Health
          </span>
          <span className="font-mono text-xs font-semibold tabular-nums">
            {healthScore}/100
          </span>
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-expanded={isInspectorOpen}
          aria-label={isInspectorOpen ? "Collapse inspector panel" : "Expand inspector panel"}
          className="h-8 w-8 rounded-md bg-[#18181C] hover:bg-[#222228] border border-[#27272A] hover:border-[#3F3F46] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
        >
          {isInspectorOpen ? (
            <PanelRightClose className="w-4 h-4" aria-hidden="true" />
          ) : (
            <PanelRightOpen className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
}
