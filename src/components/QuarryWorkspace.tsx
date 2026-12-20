"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { ReactFlowProvider } from "@xyflow/react";
import { toPng } from "html-to-image";
import { Upload } from "lucide-react";

import { Skeleton } from "@/components/ui/Skeleton";
import { TopBar } from "@/components/TopBar";
import { SchemaCanvas } from "@/components/SchemaCanvas";
import { QueryBar } from "@/components/QueryBar";
import { ScaleDock } from "@/components/ScaleDock";
import { InspectorPanel } from "@/components/InspectorPanel";
import { ExplainPlanDrawer } from "@/components/ExplainPlanDrawer";
import { CommandPalette } from "@/components/CommandPalette";
import { KeyboardShortcutsModal } from "@/components/KeyboardShortcutsModal";
import { SwarmHudPill } from "@/components/SwarmHudPill";
import { StressTelemetryCard } from "@/components/StressTelemetryCard";
import {
  SchemaEditorModal,
  type SchemaModalTab,
} from "@/components/SchemaEditorModal";
import { MigrationExportModal } from "@/components/MigrationExportModal";
import { CloudWorkspacesModal } from "@/components/CloudWorkspacesModal";
import { useSupabaseAuth } from "@/hooks/useSupabaseAuth";
import { useAgentSwarm } from "@/hooks/useAgentSwarm";
import { PRESET_SCHEMAS } from "@/lib/presets";
import { parseSchema } from "@/lib/parser";
import { importLocalSchemaFile } from "@/lib/localFileImport";
import { runSimulation } from "@/lib/costEngine";
import { computeDagreLayout } from "@/lib/layout";
import {
  buildBottleneckQueryPrompt,
  simulateQuery,
  type ParsedQueryIntent,
} from "@/lib/querySimulator";
import { decodeShareHash, encodeShareHash } from "@/lib/shareUrl";
import { generatePrAuditMarkdown } from "@/lib/prMarkdown";
import type {
  CloudWorkspaceRecord,
  PublicWorkspaceSnapshot,
} from "@/lib/supabase/types";
import type {
  BottleneckIssue,
  IndexDef,
  QuerySimulationResult,
  SchemaDialect,
  SchemaModel,
  WorkloadProfile,
} from "@/types/schema";

interface FixHistorySnapshot {
  appliedFixIds: string[];
  customIndexes: IndexDef[];
}

function resolvePreset(presetId?: string) {
  if (!presetId) return PRESET_SCHEMAS[0];
  const lower = presetId.toLowerCase();
  const aliasMap: Record<string, string> = {
    saas: "multi-tenant-saas",
    ecommerce: "ecommerce-orders",
    social: "high-write-social-feed",
  };
  const targetId = aliasMap[lower] ?? lower;
  return PRESET_SCHEMAS.find((p) => p.id === targetId) ?? PRESET_SCHEMAS[0];
}

function buildInitialSchema(presetId?: string): SchemaModel {
  const preset = resolvePreset(presetId);
  const parsed = parseSchema(preset.sql, preset.dialect, preset.label);
  if (!parsed.schema) {
    throw new Error("Failed to parse default preset schema.");
  }
  return parsed.schema;
}

const PRESET_TABLE_COUNTS: Record<string, number> = Object.fromEntries(
  PRESET_SCHEMAS.map((p) => [
    p.id,
    parseSchema(p.sql, p.dialect, p.label).schema?.tables.length ?? 5,
  ])
);

interface QuarryWorkspaceProps {
  initialPresetId?: string;
  initialBaseScale?: number;
  initialCloudWorkspace?: PublicWorkspaceSnapshot;
  authError?: string | null;
}

export function QuarryWorkspace({
  initialPresetId,
  initialBaseScale = 1_000_000,
  initialCloudWorkspace,
  authError,
}: QuarryWorkspaceProps) {
  const { supabase, user, isConfigured, signInWithGoogle } = useSupabaseAuth();

  const resolvedPreset = useMemo(() => resolvePreset(initialPresetId), [initialPresetId]);

  const initialBootstrap = useMemo(() => {
    if (initialCloudWorkspace) {
      const dialectMap: Record<string, SchemaDialect> = {
        postgres: "postgres",
        sql: "postgres",
        prisma: "prisma",
        drizzle: "drizzle",
      };
      const dialect = dialectMap[initialCloudWorkspace.schema_format] ?? "postgres";
      const parsed = parseSchema(
        initialCloudWorkspace.schema_code,
        dialect,
        initialCloudWorkspace.name
      );
      if (parsed.schema) {
        return {
          schema: parsed.schema,
          isCustom: true,
          baseScale: initialCloudWorkspace.base_scale || 1_000_000,
          workload: initialCloudWorkspace.workload || ("balanced" as WorkloadProfile),
          appliedIds: Array.isArray(initialCloudWorkspace.applied_fixes)
            ? initialCloudWorkspace.applied_fixes
            : [],
        };
      }
    }
    return {
      schema: buildInitialSchema(resolvedPreset.id),
      isCustom: false,
      baseScale: initialBaseScale,
      workload: "balanced" as WorkloadProfile,
      appliedIds: [] as string[],
    };
  }, [initialCloudWorkspace, resolvedPreset.id, initialBaseScale]);

  const [activePresetId, setActivePresetId] = useState<string>(resolvedPreset.id);
  const [isCustomSchema, setIsCustomSchema] = useState<boolean>(initialBootstrap.isCustom);
  const [schema, setSchema] = useState<SchemaModel>(initialBootstrap.schema);
  const [activeCloudWorkspace, setActiveCloudWorkspace] =
    useState<CloudWorkspaceRecord | null>(null);
  const [sharedShortId, setSharedShortId] = useState<string | null>(
    initialCloudWorkspace?.short_id ?? null
  );
  const effectiveCloudShortId = activeCloudWorkspace?.short_id ?? sharedShortId;

  const [baseRowScale, setBaseRowScale] = useState<number>(initialBootstrap.baseScale);
  const [workload, setWorkload] = useState<WorkloadProfile>(initialBootstrap.workload);
  const [appliedFixIds, setAppliedFixIds] = useState<Set<string>>(
    () => new Set(initialBootstrap.appliedIds)
  );
  const [customIndexes, setCustomIndexes] = useState<IndexDef[]>([]);
  const [undoStack, setUndoStack] = useState<FixHistorySnapshot[]>([]);
  const [redoStack, setRedoStack] = useState<FixHistorySnapshot[]>([]);

  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [hoveredTable, setHoveredTable] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [focusTableRequest, setFocusTableRequest] = useState<{
    table: string;
    seq: number;
  } | null>(null);

  const [layoutDirection, setLayoutDirection] = useState<"LR" | "TB">("LR");
  const [initialPositions, setInitialPositions] = useState<
    Record<string, { x: number; y: number }>
  >(() =>
    computeDagreLayout(
      initialBootstrap.schema.tables,
      initialBootstrap.schema.foreignKeys,
      "LR"
    )
  );
  const [layoutResetKey, setLayoutResetKey] = useState<number>(0);
  const [fitViewTrigger, setFitViewTrigger] = useState<number>(0);
  const [showMiniMap, setShowMiniMap] = useState<boolean>(true);

  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [inspectorTab, setInspectorTab] = useState<"bottlenecks" | "table">("bottlenecks");
  const [editorState, setEditorState] = useState<{
    open: boolean;
    tab: SchemaModalTab;
  }>({ open: false, tab: "editor" });
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isCloudModalOpen, setIsCloudModalOpen] = useState<boolean>(false);
  const [isPaletteOpen, setIsPaletteOpen] = useState<boolean>(false);
  const [isShortcutsOpen, setIsShortcutsOpen] = useState<boolean>(false);
  const [isSwitchingPreset, setIsSwitchingPreset] = useState<boolean>(false);
  const [isCanvasFileDragging, setIsCanvasFileDragging] = useState<boolean>(false);
  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [audioEnabled, setAudioEnabled] = useState<boolean>(false);
  const [toast, setToast] = useState<{ message: string; canUndo?: boolean } | null>(null);

  const switchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const localFileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasDragDepthRef = useRef<number>(0);
  const swarmResetRef = useRef<
    | ((
        nextSchema: SchemaModel,
        nextPositions: Record<string, { x: number; y: number }>,
        sourceLabel?: string,
        options?: { isFileUpload?: boolean }
      ) => void)
    | null
  >(null);
  const swarmReactiveRef = useRef<{
    reactToManualFix: (tableName: string, columnName: string, savedMs: number) => void;
    reactToReset: () => void;
    reactToQueryPlan: (result: QuerySimulationResult) => void;
  } | null>(null);

  useEffect(() => {
    return () => {
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const showToast = useCallback((message: string, canUndo = false) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ message, canUndo });
    toastTimerRef.current = setTimeout(() => setToast(null), 3200);
  }, []);

  useEffect(() => {
    if (authError) {
      queueMicrotask(() => {
        showToast("Google sign-in was cancelled or failed. Continuing in Guest Mode.");
      });
    }
  }, [authError, showToast]);

  // Hydrate shared #q=... state if present in URL on mount
  useEffect(() => {
    if (typeof window === "undefined" || initialCloudWorkspace) return;
    const hash = window.location.hash;
    if (!hash || !hash.includes("q=")) return;
    const decoded = decodeShareHash(hash);
    if (!decoded) return;

    const parsed = parseSchema(decoded.source, decoded.dialect, decoded.schemaName);
    if (!parsed.schema) return;

    queueMicrotask(() => {
      if (decoded.presetId && PRESET_SCHEMAS.some((p) => p.id === decoded.presetId)) {
        setActivePresetId(decoded.presetId);
        setIsCustomSchema(false);
      } else {
        setIsCustomSchema(true);
      }
      setSchema(parsed.schema!);
      setBaseRowScale(decoded.baseRowScale);
      setWorkload(decoded.workload);
      setAppliedFixIds(new Set(decoded.appliedFixIds));
      setCustomIndexes(decoded.customIndexes);
      setInitialPositions(
        computeDagreLayout(parsed.schema!.tables, parsed.schema!.foreignKeys, "LR")
      );
      setLayoutResetKey((n) => n + 1);
      showToast("Restored shared schema state");
    });
  }, [initialCloudWorkspace, showToast]);

  const [activeQueryPrompt, setActiveQueryPrompt] = useState<string | null>(null);
  const [activeQueryOverride, setActiveQueryOverride] = useState<{
    intent?: ParsedQueryIntent;
    source: "deterministic" | "llm";
  } | null>(null);
  const [isQueryLoading, setIsQueryLoading] = useState<boolean>(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  const simulation = useMemo(() => {
    return runSimulation(schema, baseRowScale, workload, appliedFixIds, customIndexes);
  }, [schema, baseRowScale, workload, appliedFixIds, customIndexes]);

  const queryResult: QuerySimulationResult | null = useMemo(() => {
    if (!activeQueryPrompt) return null;
    return simulateQuery(
      activeQueryPrompt,
      schema,
      simulation,
      activeQueryOverride?.intent,
      activeQueryOverride?.source ?? "deterministic"
    );
  }, [activeQueryPrompt, activeQueryOverride, schema, simulation]);

  const activePreset = useMemo(
    () => PRESET_SCHEMAS.find((p) => p.id === activePresetId) ?? PRESET_SCHEMAS[0],
    [activePresetId]
  );

  const exampleQueries = isCustomSchema ? [] : activePreset.exampleQueries;

  const commitFixState = useCallback(
    (nextFixIds: Set<string>, nextCustomIndexes: IndexDef[], toastMsg?: string) => {
      setUndoStack((prev) => [
        ...prev.slice(-24),
        {
          appliedFixIds: Array.from(appliedFixIds),
          customIndexes,
        },
      ]);
      setRedoStack([]);
      setAppliedFixIds(nextFixIds);
      setCustomIndexes(nextCustomIndexes);
      if (toastMsg) showToast(toastMsg, true);
    },
    [appliedFixIds, customIndexes, showToast]
  );

  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevSnapshot = undoStack[undoStack.length - 1];
    setRedoStack((prev) => [
      ...prev.slice(-24),
      { appliedFixIds: Array.from(appliedFixIds), customIndexes },
    ]);
    setUndoStack((prev) => prev.slice(0, -1));
    setAppliedFixIds(new Set(prevSnapshot.appliedFixIds));
    setCustomIndexes(prevSnapshot.customIndexes);
    showToast("Undid last index change");
  }, [undoStack, appliedFixIds, customIndexes, showToast]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextSnapshot = redoStack[redoStack.length - 1];
    setUndoStack((prev) => [
      ...prev.slice(-24),
      { appliedFixIds: Array.from(appliedFixIds), customIndexes },
    ]);
    setRedoStack((prev) => prev.slice(0, -1));
    setAppliedFixIds(new Set(nextSnapshot.appliedFixIds));
    setCustomIndexes(nextSnapshot.customIndexes);
    showToast("Redid index change");
  }, [redoStack, appliedFixIds, customIndexes, showToast]);

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = PRESET_SCHEMAS.find((p) => p.id === presetId);
      if (!preset) return;
      const parsed = parseSchema(preset.sql, preset.dialect, preset.label);
      if (!parsed.schema) return;

      setActivePresetId(preset.id);
      setIsCustomSchema(false);
      setActiveCloudWorkspace(null);
      setSharedShortId(null);
      setSchema(parsed.schema);
      setAppliedFixIds(new Set());
      setCustomIndexes([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedTable(null);
      setHoveredTable(null);
      setHoveredEdgeId(null);
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      setQueryError(null);
      const nextPos = computeDagreLayout(
        parsed.schema.tables,
        parsed.schema.foreignKeys,
        layoutDirection
      );
      setInitialPositions(nextPos);
      setLayoutResetKey((n) => n + 1);
      swarmResetRef.current?.(parsed.schema, nextPos, preset.label);
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
      setIsSwitchingPreset(true);
      switchTimerRef.current = setTimeout(() => {
        setIsSwitchingPreset(false);
      }, 240);
    },
    [layoutDirection]
  );

  const handleApplyCustomSchema = useCallback(
    (
      nextSchema: SchemaModel,
      options?: { sourceLabel?: string; isFileUpload?: boolean }
    ) => {
      setIsCustomSchema(true);
      setActiveCloudWorkspace(null);
      setSharedShortId(null);
      setSchema(nextSchema);
      setAppliedFixIds(new Set());
      setCustomIndexes([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedTable(null);
      setHoveredTable(null);
      setHoveredEdgeId(null);
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      setQueryError(null);
      const nextPos = computeDagreLayout(
        nextSchema.tables,
        nextSchema.foreignKeys,
        layoutDirection
      );
      setInitialPositions(nextPos);
      setLayoutResetKey((n) => n + 1);
      swarmResetRef.current?.(
        nextSchema,
        nextPos,
        options?.sourceLabel ?? nextSchema.name,
        options?.isFileUpload ? { isFileUpload: true } : undefined
      );
      if (!options?.isFileUpload) {
        showToast(`Loaded ${nextSchema.name}`);
      }
    },
    [layoutDirection, showToast]
  );

  const handleLoadCloudWorkspace = useCallback(
    (record: CloudWorkspaceRecord) => {
      const dialectMap: Record<string, SchemaDialect> = {
        postgres: "postgres",
        sql: "postgres",
        prisma: "prisma",
        drizzle: "drizzle",
      };
      const dialect = dialectMap[record.schema_format] ?? "postgres";
      const parsed = parseSchema(record.schema_code, dialect, record.name);
      if (!parsed.schema) {
        showToast("Could not parse saved cloud schema.");
        return;
      }

      setIsCustomSchema(true);
      setActiveCloudWorkspace(record);
      setSharedShortId(null);
      setSchema(parsed.schema);
      setBaseRowScale(record.base_scale || 1_000_000);
      setWorkload(record.workload || "balanced");
      setAppliedFixIds(new Set(Array.isArray(record.applied_fixes) ? record.applied_fixes : []));
      setCustomIndexes([]);
      setUndoStack([]);
      setRedoStack([]);
      setSelectedTable(null);
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      const nextPos = computeDagreLayout(
        parsed.schema.tables,
        parsed.schema.foreignKeys,
        layoutDirection
      );
      setInitialPositions(nextPos);
      setLayoutResetKey((n) => n + 1);
      swarmResetRef.current?.(parsed.schema, nextPos, record.name);
      showToast(`Loaded cloud snapshot "${record.name}"`);
    },
    [layoutDirection, showToast]
  );

  const handleAutoLayout = useCallback(
    (dir: "LR" | "TB" = layoutDirection) => {
      setInitialPositions(computeDagreLayout(schema.tables, schema.foreignKeys, dir));
      setLayoutResetKey((n) => n + 1);
    },
    [schema, layoutDirection]
  );

  const handleFitView = useCallback(() => {
    setFitViewTrigger((n) => n + 1);
  }, []);

  const handleToggleDirection = useCallback(() => {
    const nextDir = layoutDirection === "LR" ? "TB" : "LR";
    setLayoutDirection(nextDir);
    setInitialPositions(computeDagreLayout(schema.tables, schema.foreignKeys, nextDir));
    setLayoutResetKey((n) => n + 1);
  }, [layoutDirection, schema]);

  const handleHoverIssue = useCallback((tableName: string | null, edgeId: string | null) => {
    setHoveredTable(tableName);
    setHoveredEdgeId(edgeId);
  }, []);

  const handleFocusTable = useCallback((tableName: string) => {
    setSelectedTable(tableName);
    setFocusTableRequest((prev) => ({
      table: tableName,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleDoubleClickTable = useCallback(
    (tableName: string) => {
      setIsInspectorOpen(true);
      setInspectorTab("table");
      handleFocusTable(tableName);
    },
    [handleFocusTable]
  );

  const handleToggleFix = useCallback(
    (issueId: string) => {
      const next = new Set(appliedFixIds);
      const removing = next.has(issueId);
      if (removing) {
        next.delete(issueId);
      } else {
        next.add(issueId);
      }
      commitFixState(
        next,
        customIndexes,
        removing ? "Reverted fix" : "Applied virtual fix"
      );
      if (!removing) {
        const issue = simulation.issues.find((i) => i.id === issueId);
        if (issue) {
          swarmReactiveRef.current?.reactToManualFix(
            issue.table,
            issue.columns[0] ?? "id",
            Math.max(0, issue.beforeMs - issue.afterMs)
          );
        }
      }
    },
    [appliedFixIds, customIndexes, commitFixState, simulation.issues]
  );

  const handleToggleColumnIndex = useCallback(
    (tableName: string, columnName: string) => {
      const idxName = `idx_${tableName}_${columnName}_manual`;
      const exists = customIndexes.some(
        (i) => i.table === tableName && i.columns[0]?.toLowerCase() === columnName.toLowerCase()
      );
      if (exists) {
        const nextCustom = customIndexes.filter(
          (i) =>
            !(
              i.table === tableName &&
              i.columns[0]?.toLowerCase() === columnName.toLowerCase()
            )
        );
        commitFixState(appliedFixIds, nextCustom, `Removed index on ${tableName}.${columnName}`);
      } else {
        const nextCustom: IndexDef[] = [
          ...customIndexes,
          {
            name: idxName,
            table: tableName,
            columns: [columnName],
            unique: false,
            isVirtual: true,
          },
        ];
        commitFixState(appliedFixIds, nextCustom, `Indexed ${tableName}.${columnName}`);
        swarmReactiveRef.current?.reactToManualFix(tableName, columnName, 0);
      }
    },
    [appliedFixIds, customIndexes, commitFixState]
  );

  const handleApplyAll = useCallback(() => {
    const actionableIds = simulation.issues
      .filter((i) => i.type !== "REDUNDANT_INDEX")
      .map((i) => i.id);
    commitFixState(new Set(actionableIds), customIndexes, "Applied all recommended fixes");
  }, [simulation.issues, customIndexes, commitFixState]);

  const handleApplySingleIssueSilent = useCallback((issueId: string) => {
    setAppliedFixIds((prev) => {
      if (prev.has(issueId)) return prev;
      const next = new Set(prev);
      next.add(issueId);
      return next;
    });
  }, []);

  const handleRevertAll = useCallback(() => {
    commitFixState(new Set(), [], "Reset all virtual indexes");
    swarmReactiveRef.current?.reactToReset();
  }, [commitFixState]);

  const handleOpenLockAuditorFromSwarm = useCallback(() => {
    setEditorState({ open: true, tab: "auditor" });
  }, []);

  const swarm = useAgentSwarm({
    schema,
    simulation,
    initialPositions,
    appliedFixIds,
    customIndexes,
    audioEnabled,
    onApplyIssueById: handleApplySingleIssueSilent,
    onApplyAllInstant: handleApplyAll,
    onRevertAll: handleRevertAll,
    onToggleColumnIndex: handleToggleColumnIndex,
    onOpenLockAuditor: handleOpenLockAuditorFromSwarm,
  });

  useEffect(() => {
    swarmResetRef.current = swarm.resetSwarmForSchema;
    swarmReactiveRef.current = {
      reactToManualFix: swarm.reactToManualFix,
      reactToReset: swarm.reactToReset,
      reactToQueryPlan: swarm.reactToQueryPlan,
    };
  }, [
    swarm.resetSwarmForSchema,
    swarm.reactToManualFix,
    swarm.reactToReset,
    swarm.reactToQueryPlan,
  ]);

  const isAnyModalOpen =
    editorState.open ||
    isExportOpen ||
    isCloudModalOpen ||
    isPaletteOpen ||
    isShortcutsOpen;

  const unfixedIssueCount = useMemo(
    () => simulation.issues.filter((i) => !i.isApplied).length,
    [simulation.issues]
  );

  const handleApplyRelatedFixes = useCallback(
    (issueIds: string[]) => {
      const next = new Set(appliedFixIds);
      for (const id of issueIds) {
        next.add(id);
      }
      commitFixState(next, customIndexes, `Applied ${issueIds.length} query fix(es)`);
    },
    [appliedFixIds, customIndexes, commitFixState]
  );

  const handleRunQuery = useCallback(
    async (prompt: string) => {
      setIsQueryLoading(true);
      setQueryError(null);
      setActiveQueryPrompt(prompt);
      setActiveQueryOverride(null);

      try {
        const res = await fetch("/api/analyze-query", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            prompt,
            schema,
            baseRowScale,
            workload,
            appliedFixIds: Array.from(appliedFixIds),
          }),
        });

        if (res.ok) {
          const data = (await res.json()) as QuerySimulationResult;
          setActiveQueryOverride({
            intent: {
              sql: data.sql,
              tables: data.involvedTables,
            },
            source: data.source,
          });
          swarmReactiveRef.current?.reactToQueryPlan(data);
        } else {
          const fallbackPlan = simulateQuery(prompt, schema, simulation);
          swarmReactiveRef.current?.reactToQueryPlan(fallbackPlan);
        }
      } catch {
        const fallbackPlan = simulateQuery(prompt, schema, simulation);
        swarmReactiveRef.current?.reactToQueryPlan(fallbackPlan);
      } finally {
        setIsQueryLoading(false);
      }
    },
    [schema, simulation, baseRowScale, workload, appliedFixIds]
  );

  const handleInspectPlan = useCallback(
    (issue: BottleneckIssue) => {
      const prompt = buildBottleneckQueryPrompt(issue);
      handleRunQuery(prompt);
    },
    [handleRunQuery]
  );

  const handleClearQuery = useCallback(() => {
    setActiveQueryPrompt(null);
    setActiveQueryOverride(null);
    setQueryError(null);
  }, []);

  // Global keyboard shortcuts: Cmd/Ctrl+K, Cmd/Ctrl+S, Cmd/Ctrl+Z, ?, F, Esc
  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField =
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable) ||
        (target?.tagName === "INPUT" &&
          (target as HTMLInputElement).type !== "range");

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setIsPaletteOpen((prev) => !prev);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setIsCloudModalOpen(true);
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !isTextField) {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }

      if (e.key === "Escape") {
        if (isShortcutsOpen) {
          setIsShortcutsOpen(false);
          return;
        }
        if (isPaletteOpen) {
          setIsPaletteOpen(false);
          return;
        }
        if (editorState.open) {
          setEditorState((prev) => ({ ...prev, open: false }));
          return;
        }
        if (isExportOpen) {
          setIsExportOpen(false);
          return;
        }
        if (isCloudModalOpen) {
          setIsCloudModalOpen(false);
          return;
        }
        if (activeQueryPrompt) {
          handleClearQuery();
        }
        return;
      }

      if (!isTextField && !e.metaKey && !e.ctrlKey && !e.altKey) {
        if (e.key === "?") {
          e.preventDefault();
          setIsShortcutsOpen((prev) => !prev);
          return;
        }
        if ((e.key === "f" || e.key === "F") && !isAnyModalOpen) {
          e.preventDefault();
          handleFitView();
        }
      }
    };

    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [
    handleUndo,
    handleRedo,
    handleFitView,
    handleClearQuery,
    isShortcutsOpen,
    isPaletteOpen,
    editorState.open,
    isExportOpen,
    isCloudModalOpen,
    isAnyModalOpen,
    activeQueryPrompt,
  ]);

  const handleShareStateless = useCallback(async () => {
    const hash = encodeShareHash({
      v: 2,
      source: schema.rawSource,
      schemaName: schema.name,
      dialect: schema.dialect,
      baseRowScale,
      workload,
      appliedFixIds: Array.from(appliedFixIds),
      customIndexes,
      presetId: isCustomSchema ? undefined : activePresetId,
    });

    if (typeof window !== "undefined") {
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${window.location.search}${hash}`
      );
      const fullUrl = window.location.href;
      try {
        await navigator.clipboard.writeText(fullUrl);
      } catch {
        // Ignore clipboard failure
      }
      setShareCopied(true);
      setTimeout(() => setShareCopied(false), 1800);
      showToast("Stateless shareable link copied");
    }
  }, [
    schema,
    baseRowScale,
    workload,
    appliedFixIds,
    customIndexes,
    isCustomSchema,
    activePresetId,
    showToast,
  ]);

  const handleShareCloud = useCallback(async () => {
    if (!effectiveCloudShortId || typeof window === "undefined") return;
    const url = `${window.location.origin}/s/${effectiveCloudShortId}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Ignore clipboard failure
    }
    setShareCopied(true);
    setTimeout(() => setShareCopied(false), 1800);
    showToast(`Copied cloud short link /s/${effectiveCloudShortId}`);
  }, [effectiveCloudShortId, showToast]);

  const handleCopyPrMarkdown = useCallback(async () => {
    const md = generatePrAuditMarkdown(schema, simulation);
    try {
      await navigator.clipboard.writeText(md);
      showToast("Copied GitHub PR Audit Markdown");
    } catch {
      showToast("Clipboard unavailable for PR Markdown");
    }
  }, [schema, simulation, showToast]);

  const handleExportPng = useCallback(async () => {
    if (!canvasRef.current) return;
    try {
      const dataUrl = await toPng(canvasRef.current, {
        backgroundColor: "#050505",
        pixelRatio: 2,
        filter: (node) => {
          if (node instanceof HTMLElement) {
            if (node.classList.contains("react-flow__controls")) return false;
            if (node.classList.contains("react-flow__minimap")) return false;
          }
          return true;
        },
      });

      const img = new Image();
      img.onload = () => {
        const outCanvas = document.createElement("canvas");
        const footerH = 44;
        outCanvas.width = img.width;
        outCanvas.height = img.height + footerH;
        const ctx = outCanvas.getContext("2d");
        if (!ctx) return;

        ctx.fillStyle = "#050505";
        ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
        ctx.drawImage(img, 0, 0);

        ctx.fillStyle = "#0B0B0E";
        ctx.fillRect(0, img.height, outCanvas.width, footerH);
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.beginPath();
        ctx.moveTo(0, img.height + 0.5);
        ctx.lineTo(outCanvas.width, img.height + 0.5);
        ctx.stroke();

        ctx.fillStyle = "#A1A1AA";
        ctx.font = "600 18px monospace";
        ctx.fillText(
          `Quarry ERD · ${schema.name} · Health ${simulation.healthScore}/100`,
          24,
          img.height + 28
        );

        const link = document.createElement("a");
        const slug = schema.name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
        link.download = `quarry_${slug}_erd.png`;
        link.href = outCanvas.toDataURL("image/png");
        link.click();
        showToast("Exported high-DPI ERD snapshot (.png)");
      };
      img.src = dataUrl;
    } catch {
      showToast("Failed to render ERD PNG snapshot");
    }
  }, [schema.name, simulation.healthScore, showToast]);

  const handleToggleMiniMap = useCallback(() => setShowMiniMap((prev) => !prev), []);
  const handleToggleAudio = useCallback(() => setAudioEnabled((prev) => !prev), []);
  const handleToggleInspector = useCallback(() => setIsInspectorOpen((prev) => !prev), []);
  const handleCloseInspectorMobile = useCallback(() => setIsInspectorOpen(false), []);
  const handleOpenEditor = useCallback(() => setEditorState({ open: true, tab: "editor" }), []);
  const handleOpenGitHubImport = useCallback(() => setEditorState({ open: true, tab: "github" }), []);
  const handleOpenCloudModal = useCallback(() => setIsCloudModalOpen(true), []);
  const handleOpenExportSql = useCallback(() => setIsExportOpen(true), []);
  const handleOpenAutoLayout = useCallback(() => handleAutoLayout(), [handleAutoLayout]);

  const handleTriggerLocalFileUpload = useCallback(() => {
    localFileInputRef.current?.click();
  }, []);

  const handleLocalFileSelected = useCallback(
    async (file: File) => {
      const result = await importLocalSchemaFile(file);
      if (!result.ok) {
        showToast(result.error);
        return;
      }

      handleApplyCustomSchema(result.schema, {
        sourceLabel: result.filename,
        isFileUpload: true,
      });
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
      setIsSwitchingPreset(true);
      switchTimerRef.current = setTimeout(() => {
        setIsSwitchingPreset(false);
      }, 240);
      showToast(
        `Loaded ${result.filename} · ${result.schema.tables.length} tables detected`
      );
    },
    [handleApplyCustomSchema, showToast]
  );

  const handleCanvasDragEnter = useCallback((e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    canvasDragDepthRef.current += 1;
    setIsCanvasFileDragging(true);
  }, []);

  const handleCanvasDragOver = useCallback((e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  }, []);

  const handleCanvasDragLeave = useCallback((e: React.DragEvent<HTMLElement>) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault();
    canvasDragDepthRef.current = Math.max(0, canvasDragDepthRef.current - 1);
    if (canvasDragDepthRef.current === 0) {
      setIsCanvasFileDragging(false);
    }
  }, []);

  const handleCanvasDrop = useCallback(
    (e: React.DragEvent<HTMLElement>) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      canvasDragDepthRef.current = 0;
      setIsCanvasFileDragging(false);
      const file = e.dataTransfer.files?.[0];
      if (file) {
        void handleLocalFileSelected(file);
      }
    },
    [handleLocalFileSelected]
  );

  return (
    <MotionConfig reducedMotion="user">
      <div className="fixed inset-0 w-screen h-dvh max-w-full max-h-dvh overflow-hidden flex flex-col bg-[#050505] text-[#FAFAFA]">
        <input
          ref={localFileInputRef}
          type="file"
          accept=".sql,.prisma,.ts,.txt"
          aria-label="Upload local schema file"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) {
              void handleLocalFileSelected(file);
            }
          }}
        />
        <TopBar
          presets={PRESET_SCHEMAS}
          activePresetId={activePresetId}
          isCustomSchema={isCustomSchema}
          customSchemaName={activeCloudWorkspace?.name || schema.name}
          tableCount={schema.tables.length}
          presetTableCounts={PRESET_TABLE_COUNTS}
          onSelectPreset={handleSelectPreset}
          onOpenEditor={handleOpenEditor}
          onTriggerLocalFileUpload={handleTriggerLocalFileUpload}
          onOpenGitHubImport={handleOpenGitHubImport}
          onOpenCloudWorkspaces={handleOpenCloudModal}
          onSaveSnapshot={handleOpenCloudModal}
          onOpenExportSql={handleOpenExportSql}
          onCopyPrMarkdown={handleCopyPrMarkdown}
          onExportPng={handleExportPng}
          onShareStateless={handleShareStateless}
          onShareCloud={handleShareCloud}
          activeCloudShortId={effectiveCloudShortId}
          shareCopied={shareCopied}
          appliedCount={simulation.appliedCount}
          healthScore={simulation.healthScore}
          isInspectorOpen={isInspectorOpen}
          onToggleInspector={handleToggleInspector}
          onAuthNotice={showToast}
        />

        <main className="flex flex-1 min-h-0 min-w-0 w-full relative overflow-hidden">
          <section
            aria-label="Database schema diagram"
            onDragEnter={handleCanvasDragEnter}
            onDragOver={handleCanvasDragOver}
            onDragLeave={handleCanvasDragLeave}
            onDrop={handleCanvasDrop}
            className="relative flex-1 min-w-0 min-h-0 h-full overflow-hidden"
          >
            <ReactFlowProvider>
              <SchemaCanvas
                canvasRef={canvasRef}
                schema={schema}
                simulation={simulation}
                initialPositions={initialPositions}
                layoutResetKey={layoutResetKey}
                fitViewTrigger={fitViewTrigger}
                selectedTable={selectedTable}
                onSelectTable={setSelectedTable}
                onDoubleClickTable={handleDoubleClickTable}
                highlightedTables={queryResult?.involvedTables ?? []}
                hoveredTable={hoveredTable}
                hoveredEdgeId={hoveredEdgeId}
                focusTableRequest={focusTableRequest}
                showMiniMap={showMiniMap}
                layoutDirection={layoutDirection}
                customIndexes={customIndexes}
                onToggleColumnIndex={handleToggleColumnIndex}
                swarmStore={swarm.store}
                isModalOpen={isAnyModalOpen}
                onRegisterPositionsGetter={swarm.registerPositionsGetter}
                onNodeDragStartTable={swarm.handleNodeDragStart}
                onNodeDragStopTable={swarm.handleNodeDragStop}
                onUserCanvasChat={swarm.handleUserCanvasChat}
              />
            </ReactFlowProvider>

            <QueryBar
              key={`${activePresetId}-${isCustomSchema ? schema.name : "preset"}`}
              exampleQueries={exampleQueries}
              hasActivePlan={Boolean(queryResult)}
              isLoading={isQueryLoading}
              errorMessage={queryError}
              onRunQuery={handleRunQuery}
              onClearQuery={handleClearQuery}
              onOpenCommandPalette={() => setIsPaletteOpen(true)}
            />

            <SwarmHudPill
              swarmStore={swarm.store}
              onTogglePause={swarm.togglePauseSwarm}
              onCancel={swarm.cancelSwarm}
              onDismissSummary={swarm.dismissSwarmSummary}
              onRevertAndReplay={swarm.revertAndReplaySwarm}
            />

            <StressTelemetryCard
              swarmStore={swarm.store}
              unfixedCount={unfixedIssueCount}
              onStop={swarm.stopStressTest}
              onRunSwarmFix={swarm.startSwarmFix}
            />

            <AnimatePresence>
              {queryResult && (
                <ExplainPlanDrawer
                  key={queryResult.prompt}
                  queryResult={queryResult}
                  onClose={handleClearQuery}
                  onApplyRelatedFixes={handleApplyRelatedFixes}
                />
              )}
            </AnimatePresence>

            <ScaleDock
              baseRowScale={baseRowScale}
              totalEstimatedRows={simulation.totalEstimatedRows}
              onChangeBaseScale={setBaseRowScale}
              workload={workload}
              onChangeWorkload={setWorkload}
              layoutDirection={layoutDirection}
              onToggleDirection={handleToggleDirection}
              onAutoLayout={handleOpenAutoLayout}
              onFitView={handleFitView}
              showMiniMap={showMiniMap}
              onToggleMiniMap={handleToggleMiniMap}
              swarmStore={swarm.store}
              onToggleStressTest={swarm.toggleStressTest}
              onToggleAgentsEnabled={swarm.toggleAgentsEnabled}
              audioEnabled={audioEnabled}
              onToggleAudio={handleToggleAudio}
              onFocusTable={handleFocusTable}
            />

            {/* Subtle Toast with Undo shortcut */}
            <AnimatePresence>
              {toast && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  transition={{ duration: 0.16 }}
                  className="pointer-events-auto absolute bottom-20 left-1/2 -translate-x-1/2 z-40 rounded-full bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.12] px-3.5 py-1.5 shadow-[0_12px_32px_rgba(0,0,0,0.85)] flex items-center gap-2.5 text-xs text-[#FAFAFA] max-w-[90vw]"
                >
                  <span className="truncate">{toast.message}</span>
                  {toast.canUndo && undoStack.length > 0 && (
                    <button
                      type="button"
                      onClick={handleUndo}
                      className="font-mono text-[10.5px] text-[#34D399] hover:text-white underline underline-offset-2 shrink-0"
                    >
                      Undo (⌘Z)
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>

            {isSwitchingPreset && (
              <div
                aria-hidden="true"
                className="absolute inset-0 z-30 bg-[#050505]/85 backdrop-blur-sm flex items-center justify-center p-6 pointer-events-none"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 max-w-3xl w-full items-center">
                  <Skeleton className="h-36 rounded-lg" />
                  <Skeleton className="h-6 rounded hidden sm:block" />
                  <Skeleton className="h-44 rounded-lg" />
                </div>
              </div>
            )}

            {isCanvasFileDragging && (
              <div className="pointer-events-none absolute inset-4 z-40 rounded-2xl bg-[#050507]/90 border-2 border-dashed border-[#34D399]/75 flex flex-col items-center justify-center gap-2.5 text-center shadow-[0_24px_64px_rgba(0,0,0,0.85)]">
                <div className="w-12 h-12 rounded-xl bg-[#10B981]/15 border border-[#10B981]/40 flex items-center justify-center">
                  <Upload className="w-6 h-6 text-[#34D399]" aria-hidden="true" />
                </div>
                <div className="text-base font-semibold text-[#FAFAFA]">
                  Drop schema file to analyze in Quarry
                </div>
                <div className="font-mono text-[11px] text-[#A1A1AA]">
                  Supports PostgreSQL DDL, Prisma &amp; Drizzle (max 2 MB)
                </div>
              </div>
            )}
          </section>

          <InspectorPanel
            isOpen={isInspectorOpen}
            onCloseMobile={handleCloseInspectorMobile}
            schema={schema}
            simulation={simulation}
            selectedTable={selectedTable}
            activeTab={inspectorTab}
            onChangeTab={setInspectorTab}
            onSelectTable={setSelectedTable}
            onFocusTable={handleFocusTable}
            onHoverIssue={handleHoverIssue}
            onInspectPlan={handleInspectPlan}
            onToggleFix={handleToggleFix}
            onApplyAll={swarm.startSwarmFix}
            onRevertAll={handleRevertAll}
            swarmStore={swarm.store}
            swarmEtaSec={swarm.projectedSwarmEtaSec}
          />
        </main>

        <CommandPalette
          isOpen={isPaletteOpen}
          onClose={() => setIsPaletteOpen(false)}
          tables={schema.tables}
          presets={PRESET_SCHEMAS}
          exampleQueries={exampleQueries}
          onFocusTable={handleFocusTable}
          onSelectPreset={handleSelectPreset}
          onSetScale={setBaseRowScale}
          onSetWorkload={setWorkload}
          onRunQuery={handleRunQuery}
          onApplyAll={swarm.startSwarmFix}
          onResetFixes={handleRevertAll}
          onOpenGitHubImport={() => setEditorState({ open: true, tab: "github" })}
          onOpenLockAuditor={() => setEditorState({ open: true, tab: "auditor" })}
          onCopyShareLink={effectiveCloudShortId ? handleShareCloud : handleShareStateless}
          onCopyPrMarkdown={handleCopyPrMarkdown}
          onToggleStressTest={swarm.toggleStressTest}
          onToggleAgents={swarm.toggleAgentsEnabled}
          onOpenShortcuts={() => setIsShortcutsOpen(true)}
        />

        <KeyboardShortcutsModal
          isOpen={isShortcutsOpen}
          onClose={() => setIsShortcutsOpen(false)}
        />

        {editorState.open && (
          <SchemaEditorModal
            key={`${schema.rawSource}-${editorState.tab}`}
            initialSource={schema.rawSource}
            initialTab={editorState.tab}
            baseRowScale={baseRowScale}
            onClose={() => setEditorState((prev) => ({ ...prev, open: false }))}
            onApplySchema={handleApplyCustomSchema}
            onOpenLockAuditor={swarm.reactToLockAuditorOpen}
          />
        )}

        {isCloudModalOpen && (
          <CloudWorkspacesModal
            supabase={supabase}
            user={user}
            isConfigured={isConfigured}
            activeCloudWorkspace={activeCloudWorkspace}
            currentSchemaName={schema.name}
            currentDialect={schema.dialect}
            currentRawSource={schema.rawSource}
            currentBaseScale={baseRowScale}
            currentWorkload={workload}
            currentAppliedFixes={Array.from(appliedFixIds)}
            currentHealthScore={simulation.healthScore}
            onClose={() => setIsCloudModalOpen(false)}
            onSignInGoogle={() => {
              signInWithGoogle("/studio");
            }}
            onSavedWorkspace={(record) => {
              setActiveCloudWorkspace(record);
              setSharedShortId(null);
              showToast(`Saved "${record.name}" (/s/${record.short_id})`);
            }}
            onLoadWorkspace={handleLoadCloudWorkspace}
            onDeletedWorkspace={(deletedId) => {
              if (activeCloudWorkspace?.id === deletedId) {
                setActiveCloudWorkspace(null);
              }
            }}
          />
        )}

        <MigrationExportModal
          isOpen={isExportOpen}
          schema={schema}
          simulation={simulation}
          onClose={() => setIsExportOpen(false)}
          onApplyAll={handleApplyAll}
        />
      </div>
    </MotionConfig>
  );
}
