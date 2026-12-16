"use client";

import { useEffect, useMemo, useRef, type RefObject } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useReactFlow,
  type Edge,
  type Node,
  type OnNodesChange,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { TableNode, type TableNodeData } from "@/components/TableNode";
import { RelationshipEdge, type RelationshipEdgeData } from "@/components/RelationshipEdge";
import { getHealthColors } from "@/lib/utils";
import type { IndexDef, SchemaModel, SimulationResult } from "@/types/schema";

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  relationshipEdge: RelationshipEdge,
};

const CANVAS_FIT_PADDING = {
  top: "78px",
  bottom: "88px",
  left: "48px",
  right: "48px",
} as const;

interface SchemaCanvasProps {
  canvasRef?: RefObject<HTMLDivElement | null>;
  schema: SchemaModel;
  simulation: SimulationResult;
  nodePositions: Record<string, { x: number; y: number }>;
  onUpdateNodePositions: (
    updater: (
      prev: Record<string, { x: number; y: number }>
    ) => Record<string, { x: number; y: number }>
  ) => void;
  selectedTable: string | null;
  onSelectTable: (tableName: string | null) => void;
  highlightedTables: string[];
  hoveredTable: string | null;
  hoveredEdgeId: string | null;
  focusTableRequest: { table: string; seq: number } | null;
  showMiniMap: boolean;
  layoutDirection: "LR" | "TB";
  layoutTrigger: number;
  customIndexes: IndexDef[];
  onToggleColumnIndex: (tableName: string, columnName: string) => void;
}

export function SchemaCanvas({
  canvasRef,
  schema,
  simulation,
  nodePositions,
  onUpdateNodePositions,
  selectedTable,
  onSelectTable,
  highlightedTables,
  hoveredTable,
  hoveredEdgeId,
  focusTableRequest,
  showMiniMap,
  layoutDirection,
  layoutTrigger,
  customIndexes,
  onToggleColumnIndex,
}: SchemaCanvasProps) {
  const { fitView } = useReactFlow();
  const prevTriggerRef = useRef<number>(layoutTrigger);
  const prevFocusSeqRef = useRef<number>(0);

  useEffect(() => {
    if (prevTriggerRef.current !== layoutTrigger) {
      prevTriggerRef.current = layoutTrigger;
      const timer = setTimeout(() => {
        fitView({ padding: CANVAS_FIT_PADDING, duration: 280 });
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [layoutTrigger, fitView]);

  useEffect(() => {
    if (focusTableRequest && focusTableRequest.seq !== prevFocusSeqRef.current) {
      prevFocusSeqRef.current = focusTableRequest.seq;
      fitView({
        nodes: [{ id: focusTableRequest.table }],
        padding: 0.55,
        duration: 320,
        maxZoom: 1.05,
      });
    }
  }, [focusTableRequest, fitView]);

  const highlightedSet = useMemo(() => new Set(highlightedTables), [highlightedTables]);

  const nodes: Node<TableNodeData>[] = useMemo(() => {
    return schema.tables.map((table) => {
      const metrics = simulation.tableMetrics[table.name];
      const pos = nodePositions[table.name] ?? { x: 0, y: 0 };
      const customColsForTable = customIndexes
        .filter((idx) => idx.table === table.name)
        .map((idx) => idx.columns[0])
        .filter(Boolean);

      return {
        id: table.name,
        type: "tableNode",
        position: pos,
        data: {
          table,
          metrics,
          isSelected: selectedTable === table.name,
          isHighlightedByQuery: highlightedSet.has(table.name),
          isHoveredFromInspector: hoveredTable === table.name,
          layoutDirection,
          customIndexedColumns: customColsForTable,
          onToggleColumnIndex,
        },
      };
    });
  }, [
    schema.tables,
    simulation.tableMetrics,
    nodePositions,
    selectedTable,
    highlightedSet,
    hoveredTable,
    layoutDirection,
    customIndexes,
    onToggleColumnIndex,
  ]);

  const edges: Edge<RelationshipEdgeData>[] = useMemo(() => {
    return schema.foreignKeys.map((fk) => {
      const metrics = simulation.edgeMetrics[fk.id];
      const isHighlighted =
        hoveredEdgeId === fk.id ||
        (hoveredTable !== null &&
          (fk.sourceTable === hoveredTable || fk.targetTable === hoveredTable));

      return {
        id: fk.id,
        type: "relationshipEdge",
        source: fk.targetTable,
        sourceHandle: `${fk.targetTable}.${fk.targetColumn}-source`,
        target: fk.sourceTable,
        targetHandle: `${fk.sourceTable}.${fk.sourceColumn}-target`,
        data: {
          metrics,
          isHighlighted,
        },
      };
    });
  }, [schema.foreignKeys, simulation.edgeMetrics, hoveredEdgeId, hoveredTable]);

  const handleNodesChange: OnNodesChange<Node<TableNodeData>> = (changes) => {
    const positionChanges = changes.getByType("position");
    if (positionChanges.length === 0) return;

    onUpdateNodePositions((prev) => {
      const nextMap: Record<string, { x: number; y: number }> = { ...prev };
      for (const change of positionChanges) {
        if (change.position) {
          nextMap[change.id] = change.position;
        }
      }
      return nextMap;
    });
  };

  return (
    <div ref={canvasRef} className="relative w-full h-full bg-[#050505]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onNodeClick={(_event, node) => onSelectTable(node.id)}
        onPaneClick={() => onSelectTable(null)}
        fitView
        fitViewOptions={{ padding: CANVAS_FIT_PADDING }}
        minZoom={0.25}
        maxZoom={1.75}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#1C1C22"
        />
        <Controls
          position="bottom-left"
          showInteractive={false}
          className="!bottom-5 !left-5"
        />
        {showMiniMap && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            nodeColor={(node) => {
              const metric = simulation.tableMetrics[node.id];
              return metric ? getHealthColors(metric.status).hex : "#27272A";
            }}
            maskColor="rgba(5, 5, 5, 0.72)"
            className="!hidden xl:!block !w-[148px] !h-[96px] !bottom-20 !right-5"
          />
        )}
      </ReactFlow>

      {/* Subtle peripheral radial vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(5,5,5,0.55)_100%)]"
      />
    </div>
  );
}
