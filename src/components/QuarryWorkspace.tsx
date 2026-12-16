"use client";

import { useCallback, useMemo, useState } from "react";
import { ReactFlowProvider } from "@xyflow/react";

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

  const [layoutDirection, setLayoutDirection] = useState<"LR" | "TB">("LR");
  const [nodePositions, setNodePositions] = useState<
    Record<string, { x: number; y: number }>
  >(() => computeDagreLayout(initialSchema.tables, initialSchema.foreignKeys, "LR"));
  const [layoutTrigger, setLayoutTrigger] = useState<number>(0);

  const [isInspectorOpen, setIsInspectorOpen] = useState<boolean>(true);
  const [isEditorOpen, setIsEditorOpen] = useState<boolean>(false);
  const [isExportOpen, setIsExportOpen] = useState<boolean>(false);

  const [activeQueryPrompt, setActiveQueryPrompt] = useState<string | null>(null);
  const [activeQueryOverride, setActiveQueryOverride] = useState<{
    intent?: ParsedQueryIntent;
    source: "deterministic" | "llm";
  } | null>(null);
  const [isQueryLoading, setIsQueryLoading] = useState<boolean>(false);
  const [queryError, setQueryError] = useState<string | null>(null);

  // Live deterministic simulation
  const simulation = useMemo(() => {
    return runSimulation(schema, baseRowScale, workload, appliedFixIds);
  }, [schema, baseRowScale, workload, appliedFixIds]);

  // Live reactive EXPLAIN ANALYZE plan (re-calculates instantly when slider or fixes change)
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
      setActiveQueryPrompt(null);
      setActiveQueryOverride(null);
      setQueryError(null);
      setNodePositions(
        computeDagreLayout(parsed.schema.tables, parsed.schema.foreignKeys, layoutDirection)
      );
      setLayoutTrigger((n) => n + 1);
    },
    [layoutDirection]
  );

  const handleApplyCustomSchema = useCallback(
    (nextSchema: SchemaModel) => {
      setIsCustomSchema(true);
      setSchema(nextSchema);
      setAppliedFixIds(new Set());
      setSelectedTable(null);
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

  const handleToggleDirection = useCallback(() => {
    const nextDir = layoutDirection === "LR" ? "TB" : "LR";
    setLayoutDirection(nextDir);
    setNodePositions(computeDagreLayout(schema.tables, schema.foreignKeys, nextDir));
    setLayoutTrigger((n) => n + 1);
  }, [layoutDirection, schema]);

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
    <div className="h-screen w-screen flex flex-col bg-[#09090B] text-[#FAFAFA] overflow-hidden">
      <TopBar
        presets={PRESET_SCHEMAS}
        activePresetId={activePresetId}
        isCustomSchema={isCustomSchema}
        onSelectPreset={handleSelectPreset}
        onOpenEditor={() => setIsEditorOpen(true)}
        onOpenExport={() => setIsExportOpen(true)}
        appliedCount={simulation.appliedCount}
        healthScore={simulation.healthScore}
        isInspectorOpen={isInspectorOpen}
        onToggleInspector={() => setIsInspectorOpen((prev) => !prev)}
      />

      <main className="flex-1 min-h-0 flex relative overflow-hidden">
        {/* Center Interactive ERD Canvas */}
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
          />
        </section>

        {/* Right Inspector Panel */}
        <InspectorPanel
          isOpen={isInspectorOpen}
          onCloseMobile={() => setIsInspectorOpen(false)}
          schema={schema}
          simulation={simulation}
          selectedTable={selectedTable}
          onSelectTable={setSelectedTable}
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
  );
}
