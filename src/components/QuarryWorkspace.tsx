"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MotionConfig } from "framer-motion";
import { ReactFlowProvider } from "@xyflow/react";

import { Skeleton } from "@/components/ui/Skeleton";
import { TopBar } from "@/components/TopBar";
import { SchemaCanvas } from "@/components/SchemaCanvas";
import { QueryBar } from "@/components/QueryBar";
import { ScaleDock } from "@/components/ScaleDock";
import { InspectorPanel } from "@/components/InspectorPanel";
import { SchemaEditorModal } from "@/components/SchemaEditorModal";
import { MigrationExportModal } from "@/components/MigrationExportModal";
import { PRESET_SCHEMAS } from "@/lib/presets";
import { parseSchema } from "@/lib/parser";
import { runSimulation } from "@/lib/costEngine";
import { computeDagreLayout } from "@/lib/layout";
import { simulateQuery, type ParsedQueryIntent } from "@/lib/querySimulator";
import type {
  QuerySimulationResult,
  SchemaModel,
  WorkloadProfile,
} from "@/types/schema";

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
}

export function QuarryWorkspace({
  initialPresetId,
  initialBaseScale = 1_000_000,
}: QuarryWorkspaceProps) {
  const resolvedPreset = useMemo(() => resolvePreset(initialPresetId), [initialPresetId]);
  const initialSchema = useMemo(
    () => buildInitialSchema(resolvedPreset.id),
    [resolvedPreset.id]
  );

  const [activePresetId, setActivePresetId] = useState<string>(resolvedPreset.id);
  const [isCustomSchema, setIsCustomSchema] = useState<boolean>(false);
  const [schema, setSchema] = useState<SchemaModel>(initialSchema);

  const [baseRowScale, setBaseRowScale] = useState<number>(initialBaseScale);
  const [workload, setWorkload] = useState<WorkloadProfile>("balanced");
  const [appliedFixIds, setAppliedFixIds] = useState<Set<string>>(() => new Set());
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [hoveredTable, setHoveredTable] = useState<string | null>(null);
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  const [focusTableRequest, setFocusTableRequest] = useState<{
    table: string;
    seq: number;
  } | null>(null);

  const [layoutDirection, setLayoutDirection] = useState<"LR" | "TB">("LR");
  const [nodePositions, setNodePositions] = useState<
    Record<string, { x: number; y: number }>
  >(() => computeDagreLayout(initialSchema.tables, initialSchema.foreignKeys, "LR"));
  const [layoutTrigger, setLayoutTrigger] = useState<number>(0);
  const [showMiniMap, setShowMiniMap] = useState<boolean>(false);

  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);
  const [isSwitchingPreset, setIsSwitchingPreset] = useState<boolean>(false);
  const switchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
    };
  }, []);

  const [activeQueryPrompt, setActiveQueryPrompt] = useState<string | null>(null);
  const [activeQueryOverride, setActiveQueryOverride] = useState<{
    intent?: ParsedQueryIntent;
    source: "deterministic" | "llm";
  } | null>(null);
  const [isQueryLoading, setIsQueryLoading] = useState<boolean>(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  const simulation = useMemo(() => {
    return runSimulation(schema, baseRowScale, workload, appliedFixIds);
  }, [schema, baseRowScale, workload, appliedFixIds]);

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

  const handleSelectPreset = useCallback(
    (presetId: string) => {
      const preset = PRESET_SCHEMAS.find((p) => p.id === presetId);
      if (!preset) return;
      const parsed = parseSchema(preset.sql, preset.dialect, preset.label);
      if (!parsed.schema) return;

      setActivePresetId(preset.id);
      setIsCustomSchema(false);
      setSchema(parsed.schema);
      setAppliedFixIds(new Set());
      setSelectedTable(null);
      setHoveredTable(null);
      setHoveredEdgeId(null);
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      setQueryError(null);
      setNodePositions(
        computeDagreLayout(parsed.schema.tables, parsed.schema.foreignKeys, layoutDirection)
      );
      setLayoutTrigger((n) => n + 1);
      if (switchTimerRef.current) clearTimeout(switchTimerRef.current);
      setIsSwitchingPreset(true);
      switchTimerRef.current = setTimeout(() => {
        setIsSwitchingPreset(false);
      }, 240);
    },
    [layoutDirection]
  );

  const handleApplyCustomSchema = useCallback(
    (nextSchema: SchemaModel) => {
      setIsCustomSchema(true);
      setSchema(nextSchema);
      setAppliedFixIds(new Set());
      setSelectedTable(null);
      setHoveredTable(null);
      setHoveredEdgeId(null);
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      setQueryError(null);
      setNodePositions(
        computeDagreLayout(nextSchema.tables, nextSchema.foreignKeys, layoutDirection)
      );
      setLayoutTrigger((n) => n + 1);
    },
    [layoutDirection]
  );

  const handleAutoLayout = useCallback(
    (dir: "LR" | "TB" = layoutDirection) => {
      setNodePositions(computeDagreLayout(schema.tables, schema.foreignKeys, dir));
      setLayoutTrigger((n) => n + 1);
    },
    [schema, layoutDirection]
  );

  const handleFitView = useCallback(() => {
    setLayoutTrigger((n) => n + 1);
  }, []);

  const handleToggleDirection = useCallback(() => {
    const nextDir = layoutDirection === "LR" ? "TB" : "LR";
    setLayoutDirection(nextDir);
    setNodePositions(computeDagreLayout(schema.tables, schema.foreignKeys, nextDir));
    setLayoutTrigger((n) => n + 1);
  }, [layoutDirection, schema]);

  const handleHoverIssue = useCallback((tableName: string | null, edgeId: string | null) => {
    setHoveredTable(tableName);
    setHoveredEdgeId(edgeId);
  }, []);

  const handleFocusTable = useCallback((tableName: string) => {
    setFocusTableRequest((prev) => ({
      table: tableName,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleToggleFix = useCallback((issueId: string) => {
    setAppliedFixIds((prev) => {
      const next = new Set(prev);
      if (next.has(issueId)) {
        next.delete(issueId);
      } else {
        next.add(issueId);
      }
      return next;
    });
  }, []);

  const handleApplyAll = useCallback(() => {
    setAppliedFixIds(new Set(simulation.issues.map((i) => i.id)));
  }, [simulation.issues]);

  const handleRevertAll = useCallback(() => {
    setAppliedFixIds(new Set());
  }, []);

  const handleApplyRelatedFixes = useCallback((issueIds: string[]) => {
    setAppliedFixIds((prev) => {
      const next = new Set(prev);
      for (const id of issueIds) {
        next.add(id);
      }
      return next;
    });
  }, []);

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
        }
      } catch {
        // Local deterministic fallback is already active via activeQueryPrompt
      } finally {
        setIsQueryLoading(false);
      }
    },
    [schema, baseRowScale, workload, appliedFixIds]
  );

  const handleClearQuery = useCallback(() => {
    setActiveQueryPrompt(null);
    setActiveQueryOverride(null);
    setQueryError(null);
  }, []);

  return (
    <MotionConfig reducedMotion="user">
      <div className="h-screen w-screen flex flex-col bg-[#050505] text-[#FAFAFA] overflow-hidden">
        <TopBar
          presets={PRESET_SCHEMAS}
          activePresetId={activePresetId}
          isCustomSchema={isCustomSchema}
          tableCount={schema.tables.length}
          presetTableCounts={PRESET_TABLE_COUNTS}
          onSelectPreset={handleSelectPreset}
          onOpenEditor={() => setIsEditorOpen(true)}
          onOpenExport={() => setIsExportOpen(true)}
          appliedCount={simulation.appliedCount}
          healthScore={simulation.healthScore}
          isInspectorOpen={isInspectorOpen}
          onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
        />

        <main className="flex-1 min-h-0 flex relative overflow-hidden">
          <section
            aria-label="Database schema diagram"
            className="flex-1 min-w-0 h-full relative"
          >
            <ReactFlowProvider>
              <SchemaCanvas
                schema={schema}
                simulation={simulation}
                nodePositions={nodePositions}
                onUpdateNodePositions={setNodePositions}
                selectedTable={selectedTable}
                onSelectTable={setSelectedTable}
                highlightedTables={queryResult?.involvedTables ?? []}
                hoveredTable={hoveredTable}
                hoveredEdgeId={hoveredEdgeId}
                focusTableRequest={focusTableRequest}
                showMiniMap={showMiniMap}
                layoutDirection={layoutDirection}
                layoutTrigger={layoutTrigger}
              />
            </ReactFlowProvider>

            <QueryBar
              key={`${activePresetId}-${isCustomSchema ? schema.name : "preset"}`}
              exampleQueries={exampleQueries}
              queryResult={queryResult}
              isLoading={isQueryLoading}
              errorMessage={queryError}
              onRunQuery={handleRunQuery}
              onClearQuery={handleClearQuery}
              onApplyRelatedFixes={handleApplyRelatedFixes}
            />

            <ScaleDock
              baseRowScale={baseRowScale}
              totalEstimatedRows={simulation.totalEstimatedRows}
              onChangeBaseScale={setBaseRowScale}
              workload={workload}
              onChangeWorkload={setWorkload}
              layoutDirection={layoutDirection}
              onToggleDirection={handleToggleDirection}
              onAutoLayout={() => handleAutoLayout()}
              onFitView={handleFitView}
              showMiniMap={showMiniMap}
              onToggleMiniMap={() => setShowMiniMap((prev) => !prev)}
            />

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
          </section>

          <InspectorPanel
            isOpen={isInspectorOpen}
            onCloseMobile={() => setIsInspectorOpen(false)}
            schema={schema}
            simulation={simulation}
            selectedTable={selectedTable}
            onSelectTable={setSelectedTable}
            onFocusTable={handleFocusTable}
            onHoverIssue={handleHoverIssue}
            onToggleFix={handleToggleFix}
            onApplyAll={handleApplyAll}
            onRevertAll={handleRevertAll}
          />
        </main>

        {isEditorOpen && (
          <SchemaEditorModal
            key={schema.rawSource}
            initialSource={schema.rawSource}
            onClose={() => setIsEditorOpen(false)}
            onApplySchema={handleApplyCustomSchema}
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
