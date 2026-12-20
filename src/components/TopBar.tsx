"use client";

import { memo, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Check,
  ChevronDown,
  Cloud,
  Code2,
  Database,
  Download,
  FileCode,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Link2,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Upload,
} from "lucide-react";
import { AuthButton } from "@/components/AuthButton";
import { cn } from "@/lib/utils";
import type { PresetSchema } from "@/types/schema";

interface TopBarProps {
  presets: PresetSchema[];
  activePresetId: string;
  isCustomSchema: boolean;
  customSchemaName?: string;
  tableCount: number;
  presetTableCounts: Record<string, number>;
  onSelectPreset: (presetId: string) => void;
  onOpenEditor: () => void;
  onTriggerLocalFileUpload: () => void;
  onOpenGitHubImport: () => void;
  onOpenCloudWorkspaces: () => void;
  onSaveSnapshot: () => void;
  onOpenExportSql: () => void;
  onCopyPrMarkdown: () => void;
  onExportPng: () => void;
  onShareStateless: () => void;
  onShareCloud: () => void;
  activeCloudShortId: string | null;
  shareCopied: boolean;
  appliedCount: number;
  healthScore: number;
  isInspectorOpen: boolean;
  onToggleInspector: () => void;
  onAuthNotice: (msg: string) => void;
}

function TopBarComponent({
  presets,
  activePresetId,
  isCustomSchema,
  customSchemaName,
  tableCount,
  presetTableCounts,
  onSelectPreset,
  onOpenEditor,
  onTriggerLocalFileUpload,
  onOpenGitHubImport,
  onOpenCloudWorkspaces,
  onSaveSnapshot,
  onOpenExportSql,
  onCopyPrMarkdown,
  onExportPng,
  onShareStateless,
  onShareCloud,
  activeCloudShortId,
  shareCopied,
  appliedCount,
  healthScore,
  isInspectorOpen,
  onToggleInspector,
  onAuthNotice,
}: TopBarProps) {
  const [isPresetMenuOpen, setIsPresetMenuOpen] = useState(false);
  const [isExportMenuOpen, setIsExportMenuOpen] = useState(false);
  const [isShareMenuOpen, setIsShareMenuOpen] = useState(false);
  const presetMenuRef = useRef<HTMLDivElement>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const shareMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPresetMenuOpen && !isExportMenuOpen && !isShareMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (presetMenuRef.current && !presetMenuRef.current.contains(target)) {
        setIsPresetMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(target)) {
        setIsExportMenuOpen(false);
      }
      if (shareMenuRef.current && !shareMenuRef.current.contains(target)) {
        setIsShareMenuOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsPresetMenuOpen(false);
        setIsExportMenuOpen(false);
        setIsShareMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isPresetMenuOpen, isExportMenuOpen, isShareMenuOpen]);

  const activePreset = presets.find((p) => p.id === activePresetId) ?? presets[0];
  const activeLabel = isCustomSchema
    ? customSchemaName || "Custom Schema"
    : activePreset.label;

  const healthMeta =
    healthScore >= 80
      ? {
          text: "text-[#34D399]",
          bar: "bg-[#10B981]",
          border: "border-[#10B981]/30 bg-[#10B981]/[0.08]",
        }
      : healthScore >= 50
        ? {
            text: "text-[#FBBF24]",
            bar: "bg-[#F59E0B]",
            border: "border-[#F59E0B]/30 bg-[#F59E0B]/[0.08]",
          }
        : {
            text: "text-[#FB7185]",
            bar: "bg-[#F43F5E]",
            border: "border-[#F43F5E]/30 bg-[#F43F5E]/[0.08]",
          };

  return (
    <header className="h-[52px] w-full max-w-full min-w-0 shrink-0 bg-[#0B0B0F] border-b border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] px-3 flex items-center justify-between gap-2 z-40">
      {/* Left: Brand & Custom Animated Preset Switcher */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Link
          href="/"
          aria-label="Back to Quarry home"
          className="flex items-center gap-2 shrink-0 group rounded-md focus-visible:outline-none"
        >
          <div className="w-7 h-7 rounded-md bg-white/[0.04] border border-white/[0.1] group-hover:border-white/25 flex items-center justify-center transition-colors">
            <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <rect x="2" y="2" width="5" height="5" rx="1" stroke="#FAFAFA" strokeWidth="1.5" />
              <rect x="9" y="9" width="5" height="5" rx="1" stroke="#10B981" strokeWidth="1.5" />
              <path d="M7 4.5H11.5V9" stroke="#A1A1AA" strokeWidth="1.3" strokeLinecap="round" />
            </svg>
          </div>
          <span className="hidden sm:inline text-sm font-semibold tracking-tight text-[#FAFAFA] group-hover:text-white transition-colors">
            Quarry
          </span>
        </Link>

        <div className="h-4 w-px bg-white/[0.1] hidden sm:block" aria-hidden="true" />

        {/* Custom Glass Preset Dropdown */}
        <div ref={presetMenuRef} className="relative min-w-0 max-w-[185px] sm:max-w-[200px]">
          <button
            type="button"
            aria-haspopup="listbox"
            aria-expanded={isPresetMenuOpen}
            onClick={() => {
              setIsExportMenuOpen(false);
              setIsShareMenuOpen(false);
              setIsPresetMenuOpen((prev) => !prev);
            }}
            className="h-8 max-w-full rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.09] hover:border-white/20 px-2 sm:px-2.5 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
          >
            <Database className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0 hidden sm:block" aria-hidden="true" />
            <span className="truncate">{activeLabel}</span>
            <span className="hidden md:inline font-mono text-[10px] tabular-nums text-[#71717A] px-1.5 py-px rounded bg-white/[0.05] border border-white/[0.07] shrink-0">
              {tableCount}t
            </span>
            <ChevronDown
              className={cn(
                "w-3.5 h-3.5 text-[#71717A] shrink-0 transition-transform duration-150",
                isPresetMenuOpen && "rotate-180 text-[#FAFAFA]"
              )}
              aria-hidden="true"
            />
          </button>

          <AnimatePresence>
            {isPresetMenuOpen && (
              <motion.div
                role="listbox"
                aria-label="Schema presets"
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
                className="absolute left-0 mt-2 w-[290px] sm:w-[320px] rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] p-1.5 z-50"
              >
                <div className="px-2.5 py-1.5 font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                  Schema Presets
                </div>
                <div className="space-y-0.5">
                  {presets.map((preset) => {
                    const isActive = !isCustomSchema && preset.id === activePresetId;
                    const count = presetTableCounts[preset.id] ?? 5;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        role="option"
                        aria-selected={isActive}
                        onClick={() => {
                          setIsPresetMenuOpen(false);
                          onSelectPreset(preset.id);
                        }}
                        className={cn(
                          "w-full text-left rounded-lg px-2.5 py-2 transition-colors flex items-start justify-between gap-2",
                          isActive
                            ? "bg-white/[0.09] text-[#FAFAFA]"
                            : "hover:bg-white/[0.05] text-[#D4D4D8]"
                        )}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-medium truncate">
                              {preset.label}
                            </span>
                            <span className="font-mono text-[10px] tabular-nums text-[#71717A] px-1.5 py-px rounded bg-white/[0.05]">
                              {count} tables
                            </span>
                          </div>
                          <p className="text-[11px] text-[#71717A] truncate mt-0.5">
                            {preset.subtitle}
                          </p>
                        </div>
                        {isActive && (
                          <Check className="w-3.5 h-3.5 text-[#10B981] shrink-0 mt-0.5" aria-hidden="true" />
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1.5 pt-1.5 border-t border-white/[0.08] space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setIsPresetMenuOpen(false);
                      onTriggerLocalFileUpload();
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs font-medium text-[#FAFAFA] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Upload className="w-3.5 h-3.5 text-[#34D399]" aria-hidden="true" />
                      <span>Upload local file...</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#71717A]">.sql / .prisma / .ts</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPresetMenuOpen(false);
                      onOpenGitHubImport();
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs font-medium text-[#FAFAFA] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <GitBranch className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>Import from GitHub...</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#71717A]">SQL / Prisma / Drizzle</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsPresetMenuOpen(false);
                      onOpenCloudWorkspaces();
                    }}
                    className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs font-medium text-[#FAFAFA] flex items-center justify-between gap-2 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <Cloud className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                      <span>My Cloud Workspaces...</span>
                    </span>
                    <span className="font-mono text-[10px] text-[#71717A]">Supabase</span>
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Right: Edit, Save, Share, Export Dropdown, Health Meter, Auth, Inspector Toggle */}
      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0 shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onOpenEditor}
          title="Edit Schema"
          aria-label="Edit Schema"
          className="h-8 px-2 xl:px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Code2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          <span className="hidden xl:inline">Edit Schema</span>
        </motion.button>

        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={onSaveSnapshot}
          title="Save Snapshot (Cmd+S / Ctrl+S)"
          aria-label="Save cloud snapshot"
          className="h-8 w-8 2xl:w-auto 2xl:px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#FAFAFA] inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
        >
          <Save className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
          <span className="hidden 2xl:inline">Save</span>
        </motion.button>

        {/* Share Button (Cloud Short Link + Stateless Hash) */}
        <div ref={shareMenuRef} className="relative">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => {
              if (activeCloudShortId) {
                setIsExportMenuOpen(false);
                setIsPresetMenuOpen(false);
                setIsShareMenuOpen((prev) => !prev);
              } else {
                onShareStateless();
              }
            }}
            title="Share workspace link"
            aria-label="Share workspace link"
            className={cn(
              "h-8 px-2 2xl:px-2.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
              shareCopied
                ? "bg-[#10B981]/15 border-[#10B981]/40 text-[#34D399]"
                : "bg-white/[0.04] hover:bg-white/[0.08] border-white/[0.08] hover:border-white/20 text-[#FAFAFA]"
            )}
          >
            {shareCopied ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span className="hidden 2xl:inline">Copied</span>
              </>
            ) : (
              <>
                <Link2 className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                <span className="hidden 2xl:inline">Share</span>
              </>
            )}
          </motion.button>

          <AnimatePresence>
            {isShareMenuOpen && activeCloudShortId && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14 }}
                className="absolute right-0 mt-2 w-60 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5 z-50"
              >
                <button
                  type="button"
                  onClick={() => {
                    setIsShareMenuOpen(false);
                    onShareCloud();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2 transition-colors"
                >
                  <Cloud className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium">Copy Cloud Short Link</div>
                    <div className="font-mono text-[10px] text-[#71717A]">
                      /s/{activeCloudShortId}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsShareMenuOpen(false);
                    onShareStateless();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2 transition-colors"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium">Copy Stateless Link</div>
                    <div className="font-mono text-[10px] text-[#71717A]">
                      Compressed #q= URL
                    </div>
                  </div>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Export Dropdown */}
        <div ref={exportMenuRef} className="relative">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            aria-haspopup="menu"
            aria-expanded={isExportMenuOpen}
            aria-label="Export options"
            onClick={() => {
              setIsPresetMenuOpen(false);
              setIsShareMenuOpen(false);
              setIsExportMenuOpen((prev) => !prev);
            }}
            className="h-8 px-2 lg:px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
            <span className="hidden lg:inline">Export</span>
            {appliedCount > 0 && (
              <span className="font-mono text-[10px] tabular-nums px-1.5 py-px rounded bg-white/[0.12] text-[#FAFAFA] border border-white/[0.14]">
                {appliedCount}
              </span>
            )}
            <ChevronDown className="w-3 h-3 text-[#71717A] hidden lg:block" aria-hidden="true" />
          </motion.button>

          <AnimatePresence>
            {isExportMenuOpen && (
              <motion.div
                role="menu"
                aria-label="Export menu"
                initial={{ opacity: 0, y: 6, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 4, scale: 0.98 }}
                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                className="absolute right-0 mt-2 w-64 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5 z-50"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onOpenExportSql();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2.5 transition-colors"
                >
                  <FileCode className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium">Download Migration SQL</div>
                    <div className="text-[10.5px] text-[#71717A]">
                      Zero-downtime .sql script
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onCopyPrMarkdown();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2.5 transition-colors"
                >
                  <FileText className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium">Copy PR Audit Markdown</div>
                    <div className="text-[10.5px] text-[#71717A]">
                      Health, latency &amp; SQL summary
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setIsExportMenuOpen(false);
                    onExportPng();
                  }}
                  className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2.5 transition-colors"
                >
                  <ImageIcon className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
                  <div>
                    <div className="font-medium">Export ERD Snapshot (PNG)</div>
                    <div className="text-[10.5px] text-[#71717A]">
                      High-DPI dark-mode diagram
                    </div>
                  </div>
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {/* Micro Progress Bar Health Badge */}
        <div
          className={cn(
            "h-8 px-2 rounded-lg border inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
            healthMeta.border
          )}
          title={`Schema Health Score: ${healthScore}/100`}
        >
          <span className="text-[11px] font-medium text-[#A1A1AA] hidden 2xl:inline">
            Health
          </span>
          <div className="hidden lg:block w-7 h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
            <div
              style={{ width: `${Math.max(4, healthScore)}%` }}
              className={cn("h-full rounded-full transition-all duration-300", healthMeta.bar)}
            />
          </div>
          <span className={cn("font-mono text-xs font-semibold tabular-nums", healthMeta.text)}>
            {healthScore}/100
          </span>
        </div>

        {/* Auth Control */}
        <div className="hidden sm:block">
          <AuthButton
            compact
            nextPath="/studio"
            onOpenWorkspaces={onOpenCloudWorkspaces}
            onSaveSnapshot={onSaveSnapshot}
            onAuthNotice={onAuthNotice}
          />
        </div>

        <button
          type="button"
          onClick={onToggleInspector}
          aria-expanded={isInspectorOpen}
          aria-label={isInspectorOpen ? "Collapse inspector panel" : "Expand inspector panel"}
          className="h-8 w-8 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] hover:border-white/20 text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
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

export const TopBar = memo(TopBarComponent);
