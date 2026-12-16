"use client";

import { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, FileCode2, X } from "lucide-react";
import { parseSchema } from "@/lib/parser";
import { PRISMA_EXAMPLE_SCHEMA } from "@/lib/presets";
import type { SchemaDialect, SchemaModel } from "@/types/schema";

interface SchemaEditorModalProps {
  initialSource: string;
  onClose: () => void;
  onApplySchema: (schema: SchemaModel) => void;
}

export function SchemaEditorModal({
  initialSource,
  onClose,
  onApplySchema,
}: SchemaEditorModalProps) {
  const [source, setSource] = useState(initialSource);
  const [dialectMode, setDialectMode] = useState<SchemaDialect | "auto">("auto");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const parsed = useMemo(() => {
    return parseSchema(source, dialectMode);
  }, [source, dialectMode]);

  const canApply = Boolean(parsed.schema && parsed.errors.length === 0);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="schema-editor-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[780px] max-h-[88vh] bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.09] rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.85)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <FileCode2 className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
            <h2 id="schema-editor-title" className="text-sm font-semibold text-[#FAFAFA]">
              Edit Schema (PostgreSQL DDL or Prisma)
            </h2>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setSource(PRISMA_EXAMPLE_SCHEMA);
                setDialectMode("prisma");
              }}
              className="h-7 px-2.5 rounded bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-[11px] font-medium text-[#D4D4D8] transition-colors"
            >
              Load Prisma Example
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close schema editor"
              className="h-7 w-7 rounded bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Dialect selector & live status bar */}
        <div className="px-4 py-2 border-b border-[#27272A] bg-[#0D0D10] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <label htmlFor="dialect-select" className="text-xs text-[#A1A1AA]">
              Syntax:
            </label>
            <select
              id="dialect-select"
              value={dialectMode}
              onChange={(e) => setDialectMode(e.target.value as SchemaDialect | "auto")}
              className="h-7 rounded bg-[#18181C] border border-[#27272A] px-2 text-xs text-[#FAFAFA]"
            >
              <option value="auto">Auto-detect ({parsed.dialect.toUpperCase()})</option>
              <option value="postgres">PostgreSQL DDL</option>
              <option value="prisma">Prisma schema.prisma</option>
            </select>
          </div>

          <div className="text-xs">
            {parsed.errors.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 text-[#FB7185]">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                {parsed.errors.length} syntax {parsed.errors.length === 1 ? "error" : "errors"}
              </span>
            ) : parsed.schema ? (
              <span className="inline-flex items-center gap-1.5 text-[#34D399] font-mono text-[11px] tabular-nums">
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                Valid {parsed.dialect.toUpperCase()}: {parsed.schema.tables.length} tables,{" "}
                {parsed.schema.foreignKeys.length} relations
              </span>
            ) : null}
          </div>
        </div>

        {/* Editor Textarea */}
        <div className="flex-1 min-h-[280px] flex flex-col p-4 gap-3 overflow-hidden">
          <label htmlFor="schema-source-textarea" className="sr-only">
            PostgreSQL DDL or Prisma schema source
          </label>
          <textarea
            id="schema-source-textarea"
            value={source}
            onChange={(e) => setSource(e.target.value)}
            spellCheck={false}
            placeholder="Paste PostgreSQL CREATE TABLE / CREATE INDEX statements or Prisma model blocks..."
            className="flex-1 w-full rounded-lg bg-[#050507] border border-white/[0.09] focus:border-white/35 focus:outline-none p-3 font-mono text-xs leading-relaxed text-[#FAFAFA] resize-none"
          />

          {/* Inline Validation Errors / Warnings */}
          {parsed.errors.length > 0 && (
            <div
              role="alert"
              className="rounded-lg bg-[#190B10] border border-[#F43F5E]/40 p-2.5 space-y-1 max-h-28 overflow-y-auto quarry-scroll"
            >
              {parsed.errors.map((err, i) => (
                <div key={i} className="text-xs text-[#FB7185] font-mono">
                  {err.line ? `Line ${err.line}: ` : ""}
                  {err.message}
                </div>
              ))}
            </div>
          )}

          {parsed.errors.length === 0 && parsed.warnings.length > 0 && (
            <div className="rounded-lg bg-[#1A1307] border border-[#F59E0B]/35 p-2.5 space-y-1 max-h-24 overflow-y-auto quarry-scroll">
              {parsed.warnings.map((w, i) => (
                <div key={i} className="text-xs text-[#FBBF24]">
                  {w}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-[#27272A] bg-[#141417]">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 rounded-md bg-[#18181C] hover:bg-[#222228] border border-[#27272A] text-xs font-medium text-[#D4D4D8]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canApply}
            onClick={() => {
              if (parsed.schema) {
                onApplySchema(parsed.schema);
                onClose();
              }
            }}
            className="h-8 px-4 rounded-md bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-xs font-semibold transition-colors"
          >
            Parse &amp; Visualize
          </button>
        </div>
      </div>
    </div>
  );
}
