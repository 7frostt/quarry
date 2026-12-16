"use client";

import { useEffect, useState } from "react";
import { Check, Copy, Download, FileCode, Wrench, X } from "lucide-react";
import { generateMigrationSql } from "@/lib/costEngine";
import type { SchemaModel, SimulationResult } from "@/types/schema";

interface MigrationExportModalProps {
  isOpen: boolean;
  schema: SchemaModel;
  simulation: SimulationResult;
  onClose: () => void;
  onApplyAll: () => void;
}

export function MigrationExportModal({
  isOpen,
  schema,
  simulation,
  onClose,
  onApplyAll,
}: MigrationExportModalProps) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const migrationSql = generateMigrationSql(schema, simulation);

  const handleCopy = async () => {
    if (!migrationSql) return;
    try {
      await navigator.clipboard.writeText(migrationSql);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownload = () => {
    if (!migrationSql) return;
    const blob = new Blob([migrationSql], { type: "text/sql;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const slug = schema.name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
    a.href = url;
    a.download = `quarry_migration_${slug}.sql`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="migration-export-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[740px] max-h-[86vh] bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.09] rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <FileCode className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
            <h2 id="migration-export-title" className="text-sm font-semibold text-[#FAFAFA]">
              Export PostgreSQL Migration SQL
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close migration export"
            className="h-7 w-7 rounded bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 p-4 overflow-y-auto quarry-scroll">
          {!migrationSql ? (
            <div className="rounded-lg border border-[#27272A] bg-[#09090B] p-8 text-center space-y-3">
              <div className="text-sm font-medium text-[#FAFAFA]">
                No fixes applied yet
              </div>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Apply one or more bottleneck fixes in the Inspector Panel to generate a production-safe PostgreSQL migration script.
              </p>
              {simulation.issues.length > 0 && (
                <button
                  type="button"
                  onClick={onApplyAll}
                  className="h-8 px-3.5 rounded-md bg-white hover:bg-zinc-200 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Wrench className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Apply All {simulation.issues.length} Fixes Now</span>
                </button>
              )}
            </div>
          ) : (
            <pre className="rounded-lg bg-[#09090B] border border-[#27272A] p-4 font-mono text-xs leading-relaxed text-[#E4E4E7] overflow-x-auto">
              {migrationSql}
            </pre>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 px-4 py-3 border-t border-[#27272A] bg-[#141417]">
          <span className="font-mono text-[11px] text-[#71717A] tabular-nums">
            {simulation.appliedCount} {simulation.appliedCount === 1 ? "statement" : "statements"} ready
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!migrationSql}
              onClick={handleCopy}
              className="h-8 px-3 rounded-md bg-[#18181C] hover:bg-[#222228] disabled:opacity-40 border border-[#27272A] text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                  <span>Copy SQL</span>
                </>
              )}
            </button>
            <button
              type="button"
              disabled={!migrationSql}
              onClick={handleDownload}
              className="h-8 px-3.5 rounded-md bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Download .sql</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
