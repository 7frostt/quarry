"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import {
  Check,
  Cloud,
  Copy,
  Edit3,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import type { CloudWorkspaceRecord } from "@/lib/supabase/types";
import { cn, formatRowCount } from "@/lib/utils";
import type { SchemaDialect, WorkloadProfile } from "@/types/schema";

interface CloudWorkspacesModalProps {
  supabase: SupabaseClient | null;
  user: User | null;
  isConfigured: boolean;
  activeCloudWorkspace: CloudWorkspaceRecord | null;
  currentSchemaName: string;
  currentDialect: SchemaDialect;
  currentRawSource: string;
  currentBaseScale: number;
  currentWorkload: WorkloadProfile;
  currentAppliedFixes: string[];
  currentHealthScore: number;
  onClose: () => void;
  onSignInGoogle: () => void;
  onSavedWorkspace: (record: CloudWorkspaceRecord) => void;
  onLoadWorkspace: (record: CloudWorkspaceRecord) => void;
  onDeletedWorkspace: (deletedId: string) => void;
}

function generateShortId(): string {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

export function CloudWorkspacesModal({
  supabase,
  user,
  isConfigured,
  activeCloudWorkspace,
  currentSchemaName,
  currentDialect,
  currentRawSource,
  currentBaseScale,
  currentWorkload,
  currentAppliedFixes,
  currentHealthScore,
  onClose,
  onSignInGoogle,
  onSavedWorkspace,
  onLoadWorkspace,
  onDeletedWorkspace,
}: CloudWorkspacesModalProps) {
  const [nameInput, setNameInput] = useState(
    activeCloudWorkspace?.name || currentSchemaName
  );
  const [workspaces, setWorkspaces] = useState<CloudWorkspaceRecord[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(Boolean(supabase && user));
  const [isSaving, setIsSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedShortId, setCopiedShortId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  const fetchWorkspaces = useCallback(async () => {
    if (!supabase || !user) return;
    const { data, error } = await supabase
      .from("workspaces")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false });

    if (error) {
      setErrorMsg(error.message);
    } else {
      setWorkspaces((data ?? []) as CloudWorkspaceRecord[]);
    }
    setIsLoadingList(false);
  }, [supabase, user]);

  useEffect(() => {
    if (!supabase || !user) return;
    let active = true;
    supabase
      .from("workspaces")
      .select("*")
      .eq("user_id", user.id)
      .order("updated_at", { ascending: false })
      .then(({ data, error }) => {
        if (!active) return;
        if (error) setErrorMsg(error.message);
        else setWorkspaces((data ?? []) as CloudWorkspaceRecord[]);
        setIsLoadingList(false);
      });
    return () => {
      active = false;
    };
  }, [supabase, user]);

  const handleSaveSnapshot = async (asNew: boolean) => {
    if (!supabase || !user) return;
    setIsSaving(true);
    setErrorMsg(null);

    const payload = {
      user_id: user.id,
      name: nameInput.trim() || currentSchemaName || "Untitled Schema",
      schema_format: currentDialect,
      schema_code: currentRawSource,
      base_scale: currentBaseScale,
      workload: currentWorkload,
      applied_fixes: currentAppliedFixes,
      health_score: currentHealthScore,
      is_public: true,
    };

    try {
      if (!asNew && activeCloudWorkspace) {
        const { data, error } = await supabase
          .from("workspaces")
          .update(payload)
          .eq("id", activeCloudWorkspace.id)
          .select()
          .single();
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        const saved = data as CloudWorkspaceRecord;
        onSavedWorkspace(saved);
        await fetchWorkspaces();
      } else {
        const { data, error } = await supabase
          .from("workspaces")
          .insert({
            ...payload,
            short_id: generateShortId(),
          })
          .select()
          .single();
        if (error) {
          setErrorMsg(error.message);
          return;
        }
        const saved = data as CloudWorkspaceRecord;
        onSavedWorkspace(saved);
        await fetchWorkspaces();
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleRename = async (id: string) => {
    if (!supabase || !renameDraft.trim()) {
      setRenamingId(null);
      return;
    }
    const { error } = await supabase
      .from("workspaces")
      .update({ name: renameDraft.trim() })
      .eq("id", id);
    if (error) {
      setErrorMsg(error.message);
    } else {
      setRenamingId(null);
      await fetchWorkspaces();
    }
  };

  const handleDelete = async (id: string) => {
    if (!supabase) return;
    const { error } = await supabase.from("workspaces").delete().eq("id", id);
    if (error) {
      setErrorMsg(error.message);
    } else {
      onDeletedWorkspace(id);
      setWorkspaces((prev) => prev.filter((w) => w.id !== id));
    }
  };

  const handleCopyShortUrl = async (shortId: string) => {
    const url = `${window.location.origin}/s/${shortId}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShortId(shortId);
      setTimeout(() => setCopiedShortId(null), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cloud-workspaces-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-[680px] max-h-[85vh] bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.09] rounded-xl shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.88)] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/[0.08] bg-white/[0.02]">
          <div className="flex items-center gap-2">
            <Cloud className="w-4 h-4 text-[#FAFAFA]" aria-hidden="true" />
            <h2 id="cloud-workspaces-title" className="text-sm font-semibold text-[#FAFAFA]">
              Cloud Workspaces
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close cloud workspaces"
            className="h-7 w-7 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4 space-y-4">
          {!isConfigured ? (
            <div className="rounded-xl bg-[#050507] border border-white/[0.08] p-6 text-center space-y-2.5">
              <Cloud className="w-6 h-6 text-[#71717A] mx-auto" aria-hidden="true" />
              <div className="text-sm font-semibold text-[#FAFAFA]">
                Running in Guest Mode
              </div>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto leading-relaxed">
                Supabase credentials are not configured in this environment. Set{" "}
                <code className="font-mono text-[#FAFAFA]">NEXT_PUBLIC_SUPABASE_URL</code> and{" "}
                <code className="font-mono text-[#FAFAFA]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>{" "}
                and run <code className="font-mono text-[#FAFAFA]">supabase/schema.sql</code> to enable cloud saves and <code className="font-mono text-[#FAFAFA]">/s/[short_id]</code> links.
              </p>
            </div>
          ) : !user ? (
            <div className="rounded-xl bg-[#050507] border border-white/[0.08] p-6 text-center space-y-3">
              <Cloud className="w-6 h-6 text-[#FAFAFA] mx-auto" aria-hidden="true" />
              <div className="text-sm font-semibold text-[#FAFAFA]">
                Sign in with Google to save cloud snapshots
              </div>
              <p className="text-xs text-[#A1A1AA] max-w-md mx-auto">
                Save your schema, simulated scale, and applied index fixes to Postgres and generate clean short links (<code className="font-mono text-[#FAFAFA]">/s/abc123</code>).
              </p>
              <button
                type="button"
                onClick={onSignInGoogle}
                className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>Continue with Google</span>
              </button>
            </div>
          ) : (
            <>
              {/* Save Snapshot Box */}
              <div className="rounded-xl bg-[#050507] border border-white/[0.08] p-3.5 space-y-3">
                <div className="flex items-center justify-between text-[11px] font-mono text-[#71717A]">
                  <span>SAVE CURRENT STUDIO STATE</span>
                  <span>
                    {currentDialect.toUpperCase()} · {formatRowCount(currentBaseScale)} · Health {currentHealthScore}/100
                  </span>
                </div>

                <div className="flex flex-col sm:flex-row gap-2">
                  <label htmlFor="cloud-workspace-name" className="sr-only">
                    Workspace name
                  </label>
                  <input
                    id="cloud-workspace-name"
                    type="text"
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    placeholder="Workspace snapshot name..."
                    className="flex-1 h-9 rounded-lg bg-[#0B0B0E] border border-white/[0.1] focus:border-white/35 focus:outline-none px-3 text-xs text-[#FAFAFA]"
                  />

                  {activeCloudWorkspace && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleSaveSnapshot(false)}
                      className="h-9 px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] text-xs font-medium text-[#FAFAFA] inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <Check className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                      )}
                      <span>Update</span>
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => handleSaveSnapshot(true)}
                    className="h-9 px-3.5 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-45 text-[#050505] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                  >
                    {isSaving ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Save New</span>
                  </button>
                </div>
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="rounded-lg bg-[#190B10] border border-[#F43F5E]/40 px-3 py-2 text-xs text-[#FB7185]"
                >
                  {errorMsg}
                </div>
              )}

              {/* Saved Workspaces List */}
              <div className="space-y-2">
                <div className="font-mono text-[10.5px] uppercase tracking-wider text-[#71717A]">
                  Saved Snapshots ({workspaces.length})
                </div>

                {isLoadingList ? (
                  <div className="py-8 flex items-center justify-center gap-2 text-xs text-[#71717A]">
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Loading workspaces...</span>
                  </div>
                ) : workspaces.length === 0 ? (
                  <div className="rounded-xl border border-white/[0.07] bg-[#050507] p-6 text-center text-xs text-[#71717A]">
                    No saved snapshots yet. Click Save New above to store this schema in Supabase.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {workspaces.map((ws) => {
                      const isCurrent = activeCloudWorkspace?.id === ws.id;
                      const isRenaming = renamingId === ws.id;

                      return (
                        <div
                          key={ws.id}
                          className={cn(
                            "rounded-xl border p-3 flex flex-wrap items-center justify-between gap-3 transition-colors",
                            isCurrent
                              ? "bg-white/[0.05] border-white/25"
                              : "bg-white/[0.02] border-white/[0.08] hover:border-white/[0.16]"
                          )}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            {isRenaming ? (
                              <form
                                onSubmit={(e) => {
                                  e.preventDefault();
                                  handleRename(ws.id);
                                }}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  type="text"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  autoFocus
                                  className="h-7 px-2 rounded bg-[#050507] border border-white/25 text-xs text-[#FAFAFA] focus:outline-none"
                                />
                                <button
                                  type="submit"
                                  className="h-7 px-2 rounded bg-white text-[#050505] text-[11px] font-semibold"
                                >
                                  Save
                                </button>
                              </form>
                            ) : (
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                                  {ws.name}
                                </span>
                                {isCurrent && (
                                  <span className="font-mono text-[9.5px] px-1.5 py-px rounded bg-[#10B981]/15 text-[#34D399] border border-[#10B981]/35">
                                    Active
                                  </span>
                                )}
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] text-[#71717A]">
                              <span className="uppercase">{ws.schema_format}</span>
                              <span>·</span>
                              <span>{formatRowCount(ws.base_scale)} rows</span>
                              <span>·</span>
                              <span>Health {ws.health_score}/100</span>
                              <span>·</span>
                              <span className="text-[#A1A1AA]">/s/{ws.short_id}</span>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onLoadWorkspace(ws);
                                onClose();
                              }}
                              className="h-7 px-2.5 rounded-md bg-white/[0.08] hover:bg-white text-[#FAFAFA] hover:text-[#050505] text-[11px] font-medium transition-colors"
                            >
                              Load
                            </button>
                            <button
                              type="button"
                              onClick={() => handleCopyShortUrl(ws.short_id)}
                              title="Copy short share URL"
                              className="h-7 px-2 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[11px] font-mono text-[#D4D4D8] inline-flex items-center gap-1"
                            >
                              {copiedShortId === ws.short_id ? (
                                <Check className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                              ) : (
                                <Copy className="w-3 h-3" aria-hidden="true" />
                              )}
                              <span>Link</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setRenamingId(ws.id);
                                setRenameDraft(ws.name);
                              }}
                              aria-label={`Rename ${ws.name}`}
                              className="h-7 w-7 rounded-md bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center"
                            >
                              <Edit3 className="w-3 h-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDelete(ws.id)}
                              aria-label={`Delete ${ws.name}`}
                              className="h-7 w-7 rounded-md bg-white/[0.04] hover:bg-[#190B10] border border-white/[0.08] hover:border-[#F43F5E]/40 text-[#A1A1AA] hover:text-[#FB7185] inline-flex items-center justify-center"
                            >
                              <Trash2 className="w-3 h-3" aria-hidden="true" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
