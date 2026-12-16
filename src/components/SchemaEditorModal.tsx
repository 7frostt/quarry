"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  FileCode2,
  GitBranch,
  Loader2,
  ShieldAlert,
  Wrench,
  X,
} from "lucide-react";
import { auditMigrationLocks } from "@/lib/lockAuditor";
import { parseSchema } from "@/lib/parser";
import {
  DANGEROUS_MIGRATION_PRESETS,
  DRIZZLE_EXAMPLE_SCHEMA,
  GITHUB_SAMPLE_REPOS,
  PRISMA_EXAMPLE_SCHEMA,
} from "@/lib/presets";
import { cn, formatLatency } from "@/lib/utils";
import type { SchemaDialect, SchemaModel } from "@/types/schema";

export type SchemaModalTab = "editor" | "github" | "auditor";

interface SchemaEditorModalProps {
  initialSource: string;
  initialTab?: SchemaModalTab;
  baseRowScale: number;
  onClose: () => void;
  onApplySchema: (schema: SchemaModel) => void;
}

export function SchemaEditorModal({
  initialSource,
  initialTab = "editor",
  baseRowScale,
  onClose,
  onApplySchema,
}: SchemaEditorModalProps) {
  const [activeTab, setActiveTab] = useState<SchemaModalTab>(initialTab);
  const [source, setSource] = useState(initialSource);
  const [dialectMode, setDialectMode] = useState<SchemaDialect | "auto">("auto");
  const [customSchemaTitle, setCustomSchemaTitle] = useState<string | undefined>(undefined);

  // GitHub Importer state
  const [githubUrl, setGithubUrl] = useState(GITHUB_SAMPLE_REPOS[0].url);
  const [isFetchingGh, setIsFetchingGh] = useState(false);
  const [ghError, setGhError] = useState<string | null>(null);
  const [ghFiles, setGhFiles] = useState<string[] | null>(null);

  // Migration Lock Auditor state
  const [migrationSql, setMigrationSql] = useState(DANGEROUS_MIGRATION_PRESETS[0].sql);
  const [showSafeRewrite, setShowSafeRewrite] = useState(false);
  const [copiedRewrite, setCopiedRewrite] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const parsed = useMemo(() => {
    return parseSchema(source, dialectMode, customSchemaTitle);
  }, [source, dialectMode, customSchemaTitle]);

  const lockAudit = useMemo(() => {
    return auditMigrationLocks(migrationSql, baseRowScale);
  }, [migrationSql, baseRowScale]);

  const canApply = Boolean(parsed.schema && parsed.errors.length === 0);

  const handleGitHubFetch = async (urlToFetch: string, filePath?: string) => {
    if (urlToFetch === "local://drizzle-example") {
      setSource(DRIZZLE_EXAMPLE_SCHEMA);
      setDialectMode("drizzle");
      setCustomSchemaTitle("Drizzle ORM SaaS");
      setActiveTab("editor");
      return;
    }

    setIsFetchingGh(true);
    setGhError(null);
    if (!filePath) setGhFiles(null);

    try {
      const res = await fetch("/api/import-github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlToFetch.trim(), filePath }),
      });

      const data = (await res.json()) as {
        mode?: "file" | "select";
        content?: string;
        filename?: string;
        dialect?: SchemaDialect;
        repoLabel?: string;
        files?: string[];
        error?: string;
      };

      if (!res.ok) {
        setGhError(data.error || `GitHub import failed (HTTP ${res.status}).`);
        return;
      }

      if (data.mode === "select" && data.files) {
        setGhFiles(data.files);
        return;
      }

      if (data.mode === "file" && data.content) {
        const importedDialect = data.dialect ?? "auto";
        const importedTitle = data.repoLabel
          ? `${data.repoLabel} (${data.filename ?? "schema"})`
          : undefined;
        const immediateParsed = parseSchema(data.content, importedDialect, importedTitle);
        setSource(data.content);
        setDialectMode(importedDialect);
        setCustomSchemaTitle(importedTitle);

        if (immediateParsed.schema && immediateParsed.errors.length === 0) {
          onApplySchema(immediateParsed.schema);
          onClose();
        } else {
          setActiveTab("editor");
        }
      }
    } catch {
      setGhError("Network error while reaching /api/import-github.");
    } finally {
      setIsFetchingGh(false);
    }
  };

  const handleCopyRewrite = async () => {
    if (!lockAudit.rewrittenSql) return;
    try {
      await navigator.clipboard.writeText(lockAudit.rewrittenSql);
      setCopiedRewrite(true);
      setTimeout(() => setCopiedRewrite(false), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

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
      <div className="w-full max-w-[820px] max-h-[88vh] bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.09] rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden">
        {/* Header with 3-Tab Switcher */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <h2 id="schema-editor-title" className="text-sm font-semibold text-[#FAFAFA]">
              Schema &amp; Migration Studio
            </h2>
            <div
              role="tablist"
              aria-label="Schema tools"
              className="inline-flex rounded-lg bg-[#050507] border border-white/[0.08] p-0.5"
            >
              {(
                [
                  { id: "editor", label: "Schema Editor", icon: FileCode2 },
                  { id: "github", label: "GitHub Import", icon: GitBranch },
                  { id: "auditor", label: "Lock Auditor", icon: ShieldAlert },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setActiveTab(tab.id)}
                    className={cn(
                      "relative px-2.5 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors",
                      active ? "text-[#FAFAFA]" : "text-[#71717A] hover:text-[#D4D4D8]"
                    )}
                  >
                    {active && (
                      <motion.span
                        layoutId="editor-modal-tab"
                        transition={{ type: "spring", stiffness: 420, damping: 32 }}
                        className="absolute inset-0 rounded-md bg-white/[0.11] border border-white/[0.1]"
                      />
                    )}
                    <Icon className="relative z-10 w-3.5 h-3.5" aria-hidden="true" />
                    <span className="relative z-10">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="h-7 w-7 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* TAB 1: SCHEMA EDITOR (PostgreSQL / Prisma / Drizzle TS) */}
        {activeTab === "editor" && (
          <>
            <div className="px-4 py-2 border-b border-white/[0.07] bg-[#070709] flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="dialect-select" className="text-xs text-[#A1A1AA]">
                  Format:
                </label>
                <select
                  id="dialect-select"
                  value={dialectMode}
                  onChange={(e) => setDialectMode(e.target.value as SchemaDialect | "auto")}
                  className="h-7 rounded-md bg-white/[0.04] border border-white/[0.09] px-2 text-xs text-[#FAFAFA]"
                >
                  <option value="auto" className="bg-[#0B0B0E]">
                    Auto ({parsed.dialect.toUpperCase()})
                  </option>
                  <option value="postgres" className="bg-[#0B0B0E]">
                    PostgreSQL DDL
                  </option>
                  <option value="prisma" className="bg-[#0B0B0E]">
                    Prisma schema.prisma
                  </option>
                  <option value="drizzle" className="bg-[#0B0B0E]">
                    Drizzle ORM (TS)
                  </option>
                </select>

                <span className="font-mono text-[10px] uppercase px-2 py-0.5 rounded bg-white/[0.06] border border-white/[0.1] text-[#D4D4D8]">
                  {parsed.dialect === "drizzle"
                    ? "Drizzle TS"
                    : parsed.dialect === "prisma"
                      ? "Prisma"
                      : "PostgreSQL DDL"}
                </span>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSource(PRISMA_EXAMPLE_SCHEMA);
                    setDialectMode("prisma");
                    setCustomSchemaTitle("Custom Prisma Schema");
                  }}
                  className="h-7 px-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8] transition-colors"
                >
                  Load Prisma Example
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSource(DRIZZLE_EXAMPLE_SCHEMA);
                    setDialectMode("drizzle");
                    setCustomSchemaTitle("Drizzle ORM SaaS");
                  }}
                  className="h-7 px-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8] transition-colors"
                >
                  Load Drizzle Example
                </button>
              </div>
            </div>

            <div className="flex-1 min-h-[280px] flex flex-col p-4 gap-3 overflow-hidden">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[#71717A]">
                  Paste PostgreSQL DDL, Prisma models, or Drizzle <code className="font-mono text-[#D4D4D8]">pgTable()</code> definitions.
                </span>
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

              <label htmlFor="schema-source-textarea" className="sr-only">
                Schema source code
              </label>
              <textarea
                id="schema-source-textarea"
                value={source}
                onChange={(e) => {
                  setSource(e.target.value);
                  setCustomSchemaTitle(undefined);
                }}
                spellCheck={false}
                placeholder="Paste PostgreSQL CREATE TABLE statements, Prisma models, or Drizzle pgTable() definitions..."
                className="flex-1 w-full rounded-lg bg-[#050507] border border-white/[0.09] focus:border-white/35 focus:outline-none p-3 font-mono text-xs leading-relaxed text-[#FAFAFA] resize-none"
              />

              {parsed.errors.length > 0 && (
                <div
                  role="alert"
                  className="rounded-lg bg-[#190B10] border border-[#F43F5E]/40 p-2.5 space-y-1 max-h-24 overflow-y-auto"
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
                <div className="rounded-lg bg-[#1A1307] border border-[#F59E0B]/35 p-2.5 space-y-1 max-h-20 overflow-y-auto">
                  {parsed.warnings.map((w, i) => (
                    <div key={i} className="text-xs text-[#FBBF24]">
                      {w}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 px-4 py-3 border-t border-white/[0.08] bg-white/[0.02]">
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-medium text-[#D4D4D8]"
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
                className="h-8 px-4 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-xs font-semibold transition-colors"
              >
                Parse &amp; Visualize
              </button>
            </div>
          </>
        )}

        {/* TAB 2: GITHUB URL AUTO-IMPORTER */}
        {activeTab === "github" && (
          <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-5">
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-[#FAFAFA]">
                Import Schema from Public GitHub Repository or File
              </h3>
              <p className="text-xs text-[#A1A1AA]">
                Paste a repository URL (<code className="font-mono text-[#D4D4D8]">github.com/owner/repo</code>) to auto-discover Prisma, Drizzle TS, or SQL files, or paste a direct <code className="font-mono text-[#D4D4D8]">/blob/</code> file link.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (githubUrl.trim() && !isFetchingGh) {
                  handleGitHubFetch(githubUrl);
                }
              }}
              className="flex flex-col sm:flex-row gap-2"
            >
              <label htmlFor="github-import-url" className="sr-only">
                GitHub repository or file URL
              </label>
              <input
                id="github-import-url"
                type="url"
                value={githubUrl}
                onChange={(e) => setGithubUrl(e.target.value)}
                placeholder="https://github.com/owner/repo or .../blob/main/prisma/schema.prisma"
                className="flex-1 h-9 rounded-lg bg-[#050507] border border-white/[0.1] focus:border-white/35 focus:outline-none px-3 font-mono text-xs text-[#FAFAFA]"
              />
              <button
                type="submit"
                disabled={!githubUrl.trim() || isFetchingGh}
                className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-45 text-[#050505] text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0 transition-colors"
              >
                {isFetchingGh ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    <span>Scanning...</span>
                  </>
                ) : (
                  <>
                    <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Fetch Schema</span>
                  </>
                )}
              </button>
            </form>

            {ghError && (
              <div
                role="alert"
                className="rounded-lg bg-[#190B10] border border-[#F43F5E]/40 px-3 py-2.5 text-xs text-[#FB7185]"
              >
                {ghError}
              </div>
            )}

            {ghFiles && ghFiles.length > 0 && (
              <div className="rounded-xl bg-[#050507] border border-white/[0.09] p-3 space-y-2">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-[#A1A1AA]">
                  Multiple schema files discovered. Pick one to visualize:
                </div>
                <div className="space-y-1 max-h-44 overflow-y-auto">
                  {ghFiles.map((file) => (
                    <button
                      key={file}
                      type="button"
                      disabled={isFetchingGh}
                      onClick={() => handleGitHubFetch(githubUrl, file)}
                      className="w-full text-left px-3 py-2 rounded-lg bg-white/[0.03] hover:bg-white/[0.08] border border-white/[0.07] font-mono text-xs text-[#FAFAFA] flex items-center justify-between gap-2 transition-colors"
                    >
                      <span className="truncate">{file}</span>
                      <span className="text-[10.5px] text-[#34D399] shrink-0">Import</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2.5 pt-2 border-t border-white/[0.07]">
              <div className="font-mono text-[10.5px] uppercase tracking-wider text-[#71717A]">
                Quick-Load Samples
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {GITHUB_SAMPLE_REPOS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    disabled={isFetchingGh}
                    onClick={() => {
                      setGithubUrl(sample.url);
                      handleGitHubFetch(sample.url);
                    }}
                    className="text-left rounded-xl bg-white/[0.025] hover:bg-white/[0.06] border border-white/[0.08] hover:border-white/20 p-3 space-y-1 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[10px] px-1.5 py-px rounded bg-white/[0.07] text-[#D4D4D8]">
                        {sample.dialectLabel}
                      </span>
                    </div>
                    <div className="text-xs font-medium text-[#FAFAFA] truncate pt-1">
                      {sample.label}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: PRODUCTION LOCK & ZERO-DOWNTIME MIGRATION AUDITOR */}
        {activeTab === "auditor" && (
          <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs text-[#71717A] mr-1">Dangerous Presets:</span>
                {DANGEROUS_MIGRATION_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setMigrationSql(preset.sql);
                      setShowSafeRewrite(false);
                    }}
                    className="h-7 px-2.5 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11px] font-medium text-[#D4D4D8] transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 font-mono text-xs tabular-nums">
                <span className="text-[#71717A]">Risk Score:</span>
                <span
                  className={cn(
                    "px-2 py-0.5 rounded border font-semibold",
                    lockAudit.riskScore >= 60
                      ? "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/35"
                      : lockAudit.riskScore > 0
                        ? "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35"
                        : "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35"
                  )}
                >
                  {lockAudit.riskScore}/100
                </span>
                {lockAudit.estimatedTotalLockMs > 0 && (
                  <span className="text-[#FB7185]">
                    ~{formatLatency(lockAudit.estimatedTotalLockMs)} lock
                  </span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="migration-audit-input"
                  className="font-mono text-[10.5px] uppercase tracking-wider text-[#71717A]"
                >
                  Migration SQL to Audit
                </label>
                <textarea
                  id="migration-audit-input"
                  value={migrationSql}
                  onChange={(e) => {
                    setMigrationSql(e.target.value);
                    setShowSafeRewrite(false);
                  }}
                  spellCheck={false}
                  rows={7}
                  className="w-full rounded-lg bg-[#050507] border border-white/[0.09] focus:border-white/35 focus:outline-none p-3 font-mono text-xs leading-relaxed text-[#FAFAFA] resize-none"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[10.5px] uppercase tracking-wider text-[#71717A]">
                    Detected Lock Hazards ({lockAudit.findings.length})
                  </span>
                  {lockAudit.findings.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setShowSafeRewrite((prev) => !prev)}
                      className="h-7 px-2.5 rounded-md bg-white hover:bg-zinc-200 text-[#050505] text-[11px] font-semibold inline-flex items-center gap-1 transition-colors"
                    >
                      <Wrench className="w-3 h-3" aria-hidden="true" />
                      <span>
                        {showSafeRewrite ? "Hide Safe Rewrite" : "Rewrite as Zero-Downtime SQL"}
                      </span>
                    </button>
                  )}
                </div>

                {lockAudit.findings.length === 0 ? (
                  <div className="rounded-lg bg-[#091812] border border-[#10B981]/35 p-4 text-xs text-[#34D399] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Zero blocking locks or missing timeout guards detected.</span>
                  </div>
                ) : (
                  <div className="space-y-2 max-h-[210px] overflow-y-auto pr-1">
                    {lockAudit.findings.map((finding) => (
                      <div
                        key={finding.id}
                        className="rounded-lg bg-white/[0.025] border border-white/[0.08] p-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={cn(
                              "font-mono text-[9.5px] font-semibold px-1.5 py-px rounded border",
                              finding.severity === "critical"
                                ? "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/35"
                                : finding.severity === "high"
                                  ? "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35"
                                  : "bg-white/[0.07] text-[#D4D4D8] border-white/[0.14]"
                            )}
                          >
                            {finding.lockLevel}
                          </span>
                          {finding.estimatedLockMs > 0 && (
                            <span className="font-mono text-[10.5px] tabular-nums text-[#FB7185]">
                              ~{formatLatency(finding.estimatedLockMs)} stall
                            </span>
                          )}
                        </div>
                        <div className="text-xs font-semibold text-[#FAFAFA]">
                          {finding.title}
                        </div>
                        <p className="text-[11px] text-[#A1A1AA] leading-relaxed">
                          {finding.impact}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {showSafeRewrite && lockAudit.rewrittenSql && (
              <div className="rounded-lg bg-[#050507] border border-[#10B981]/35 overflow-hidden">
                <div className="flex items-center justify-between px-3 py-2 bg-[#091812] border-b border-[#10B981]/25">
                  <span className="font-mono text-[10.5px] font-semibold text-[#34D399]">
                    ZERO-DOWNTIME REWRITE
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyRewrite}
                    className="h-6 px-2 rounded bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] font-mono text-[10px] text-[#FAFAFA] inline-flex items-center gap-1"
                  >
                    {copiedRewrite ? (
                      <>
                        <Check className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                        <span className="text-[#34D399]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" aria-hidden="true" />
                        <span>Copy Safe SQL</span>
                      </>
                    )}
                  </button>
                </div>
                <pre className="p-3 font-mono text-[11px] leading-relaxed text-[#E4E4E7] whitespace-pre-wrap break-words">
                  {lockAudit.rewrittenSql}
                </pre>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
