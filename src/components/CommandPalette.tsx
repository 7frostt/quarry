"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  Database,
  Download,
  GitBranch,
  Link2,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Table2,
  Wrench,
} from "lucide-react";
import { cn, formatRowCount } from "@/lib/utils";
import type { PresetSchema, TableDef, WorkloadProfile } from "@/types/schema";

export interface CommandPaletteItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  icon: "table" | "preset" | "scale" | "workload" | "query" | "fix" | "audit" | "share" | "export" | "github";
  onSelect: () => void;
}

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  tables: TableDef[];
  presets: PresetSchema[];
  exampleQueries: string[];
  onFocusTable: (table: string) => void;
  onSelectPreset: (presetId: string) => void;
  onSetScale: (scale: number) => void;
  onSetWorkload: (workload: WorkloadProfile) => void;
  onRunQuery: (prompt: string) => void;
  onApplyAll: () => void;
  onResetFixes: () => void;
  onOpenGitHubImport: () => void;
  onOpenLockAuditor: () => void;
  onCopyShareLink: () => void;
  onCopyPrMarkdown: () => void;
  onToggleStressTest?: () => void;
  onToggleAgents?: () => void;
  onOpenShortcuts?: () => void;
}

function CommandIcon({ kind }: { kind: CommandPaletteItem["icon"] }) {
  const cls = "w-3.5 h-3.5 text-[#A1A1AA] shrink-0";
  switch (kind) {
    case "table":
      return <Table2 className={cls} aria-hidden="true" />;
    case "preset":
      return <Database className={cls} aria-hidden="true" />;
    case "scale":
      return <SlidersHorizontal className={cls} aria-hidden="true" />;
    case "workload":
      return <SlidersHorizontal className={cls} aria-hidden="true" />;
    case "query":
      return <Play className={cls} aria-hidden="true" />;
    case "fix":
      return <Wrench className={cls} aria-hidden="true" />;
    case "audit":
      return <ShieldAlert className={cls} aria-hidden="true" />;
    case "share":
      return <Link2 className={cls} aria-hidden="true" />;
    case "export":
      return <Download className={cls} aria-hidden="true" />;
    case "github":
      return <GitBranch className={cls} aria-hidden="true" />;
    default:
      return <ArrowRight className={cls} aria-hidden="true" />;
  }
}

export function CommandPalette({
  isOpen,
  onClose,
  tables,
  presets,
  exampleQueries,
  onFocusTable,
  onSelectPreset,
  onSetScale,
  onSetWorkload,
  onRunQuery,
  onApplyAll,
  onResetFixes,
  onOpenGitHubImport,
  onOpenLockAuditor,
  onCopyShareLink,
  onCopyPrMarkdown,
  onToggleStressTest,
  onToggleAgents,
  onOpenShortcuts,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      queueMicrotask(() => {
        setQuery("");
        setActiveIndex(0);
        inputRef.current?.focus();
      });
    }
  }, [isOpen]);

  const items: CommandPaletteItem[] = useMemo(() => {
    const list: CommandPaletteItem[] = [];

    for (const t of tables) {
      list.push({
        id: `table:${t.name}`,
        group: "Tables",
        label: `Go to table: ${t.name}`,
        hint: `${t.columns.length} cols`,
        icon: "table",
        onSelect: () => onFocusTable(t.name),
      });
    }

    for (const q of exampleQueries) {
      list.push({
        id: `query:${q}`,
        group: "Run Query Plan",
        label: q,
        hint: "EXPLAIN",
        icon: "query",
        onSelect: () => onRunQuery(q),
      });
    }

    list.push(
      {
        id: "action:apply-all",
        group: "Actions",
        label: "Run Swarm Fix (Apply All)",
        hint: "AI Cursors",
        icon: "fix",
        onSelect: onApplyAll,
      },
      ...(onToggleStressTest
        ? [
            {
              id: "action:stress-test",
              group: "Actions",
              label: "Toggle Chaos Traffic Stress Test",
              hint: "Live load burst",
              icon: "query" as const,
              onSelect: onToggleStressTest,
            },
          ]
        : []),
      ...(onToggleAgents
        ? [
            {
              id: "action:toggle-agents",
              group: "Actions",
              label: "Toggle Ambient Live Agents",
              hint: "Scout & Chaos",
              icon: "preset" as const,
              onSelect: onToggleAgents,
            },
          ]
        : []),
      {
        id: "action:reset-fixes",
        group: "Actions",
        label: "Reset All Fixes",
        hint: "Baseline",
        icon: "fix",
        onSelect: onResetFixes,
      },
      {
        id: "action:lock-auditor",
        group: "Actions",
        label: "Open Migration Lock Auditor",
        hint: "Zero-downtime DDL",
        icon: "audit",
        onSelect: onOpenLockAuditor,
      },
      {
        id: "action:github-import",
        group: "Actions",
        label: "Import Schema from GitHub URL",
        hint: "SQL / Prisma / Drizzle",
        icon: "github",
        onSelect: onOpenGitHubImport,
      },
      {
        id: "action:share-link",
        group: "Actions",
        label: "Copy Shareable State Link",
        hint: "#q=...",
        icon: "share",
        onSelect: onCopyShareLink,
      },
      {
        id: "action:pr-markdown",
        group: "Actions",
        label: "Export PR Audit Markdown",
        hint: "Clipboard",
        icon: "export",
        onSelect: onCopyPrMarkdown,
      },
      ...(onOpenShortcuts
        ? [
            {
              id: "action:shortcuts",
              group: "Actions",
              label: "Keyboard Shortcuts",
              hint: "?",
              icon: "audit" as const,
              onSelect: onOpenShortcuts,
            },
          ]
        : [])
    );

    for (const preset of presets) {
      list.push({
        id: `preset:${preset.id}`,
        group: "Presets",
        label: `Switch Preset: ${preset.label}`,
        hint: preset.dialect.toUpperCase(),
        icon: "preset",
        onSelect: () => onSelectPreset(preset.id),
      });
    }

    for (const stop of [1_000, 100_000, 1_000_000, 10_000_000]) {
      list.push({
        id: `scale:${stop}`,
        group: "Scale",
        label: `Set Scale: ${formatRowCount(stop)} base rows`,
        icon: "scale",
        onSelect: () => onSetScale(stop),
      });
    }

    for (const wl of [
      { id: "read-heavy" as const, label: "Workload: Read-Heavy (80/20)" },
      { id: "balanced" as const, label: "Workload: Balanced (50/50)" },
      { id: "write-heavy" as const, label: "Workload: Write-Heavy (20/80)" },
    ]) {
      list.push({
        id: `wl:${wl.id}`,
        group: "Workload",
        label: wl.label,
        icon: "workload",
        onSelect: () => onSetWorkload(wl.id),
      });
    }

    return list;
  }, [
    tables,
    exampleQueries,
    presets,
    onFocusTable,
    onRunQuery,
    onApplyAll,
    onResetFixes,
    onOpenLockAuditor,
    onOpenGitHubImport,
    onCopyShareLink,
    onCopyPrMarkdown,
    onToggleStressTest,
    onToggleAgents,
    onOpenShortcuts,
    onSelectPreset,
    onSetScale,
    onSetWorkload,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.group.toLowerCase().includes(q) ||
          (item.hint?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 16);
  }, [items, query]);

  const safeIndex = filtered.length > 0 ? Math.min(activeIndex, filtered.length - 1) : 0;

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (e.key === "Enter" && filtered[safeIndex]) {
        e.preventDefault();
        filtered[safeIndex].onSelect();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, filtered, safeIndex, onClose]);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 pt-[12vh] px-4"
          role="dialog"
          aria-modal="true"
          aria-label="Quarry Command Palette"
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -6, scale: 0.98 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            className="w-full max-w-lg rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_28px_72px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            {/* Search Header */}
            <div className="flex items-center gap-2.5 px-3.5 h-11 border-b border-white/[0.08]">
              <Search className="w-4 h-4 text-[#71717A] shrink-0" aria-hidden="true" />
              <label htmlFor="command-palette-input" className="sr-only">
                Search Quarry commands, tables, presets, and queries
              </label>
              <input
                ref={inputRef}
                id="command-palette-input"
                type="text"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                placeholder="Jump to table, preset, scale, or run action..."
                className="flex-1 bg-transparent text-xs sm:text-[13px] text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
              />
              <kbd className="font-mono text-[10px] text-[#71717A] px-1.5 py-0.5 rounded bg-white/[0.05] border border-white/[0.08]">
                ESC
              </kbd>
            </div>

            {/* Command List */}
            <div className="max-h-[340px] overflow-y-auto overscroll-contain p-1.5 space-y-0.5">
              {filtered.length === 0 ? (
                <div className="py-8 text-center space-y-1.5">
                  <RotateCcw className="w-4 h-4 text-[#71717A] mx-auto" aria-hidden="true" />
                  <p className="text-xs text-[#71717A]">
                    No matching commands for &ldquo;{query}&rdquo;
                  </p>
                </div>
              ) : (
                filtered.map((item, idx) => {
                  const isActive = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={() => {
                        item.onSelect();
                        onClose();
                      }}
                      className={cn(
                        "w-full text-left px-3 py-2 rounded-lg flex items-center justify-between gap-3 transition-colors",
                        isActive ? "bg-white/[0.1] text-[#FAFAFA]" : "text-[#D4D4D8] hover:bg-white/[0.05]"
                      )}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <CommandIcon kind={item.icon} />
                        <span className="text-xs font-medium truncate">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {item.hint && (
                          <span className="font-mono text-[10px] text-[#71717A] px-1.5 py-px rounded bg-white/[0.04] border border-white/[0.07]">
                            {item.hint}
                          </span>
                        )}
                        <span className="font-mono text-[10px] text-[#71717A] hidden sm:inline">
                          {item.group}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
