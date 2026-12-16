"use client";

import { useEffect, useMemo, useRef } from "react";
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
import type { SchemaModel, SimulationResult } from "@/types/schema";

const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  relationshipEdge: RelationshipEdge,
};

interface SchemaCanvasProps {
  schema: SchemaModel;
  simulation: SimulationResult;
  nodePositions: Record<string, { x: number; y: number }>;
  onUpdateNodePositions: (updater: (prev: Record<string, { x: number; y: number }>) => Record<string, { x: number; y: number }>) => void;
  selectedTable: string | null;
  onSelectTable: (tableName: string | null) => void;
  highlightedTables: string[];
  layoutDirection: "LR" | "TB";
  layoutTrigger: number;
}

export function SchemaCanvas({
  schema,
  simulation,
  nodePositions,
  onUpdateNodePositions,
  selectedTable,
  onSelectTable,
  highlightedTables,
  layoutDirection,
  layoutTrigger,
}: SchemaCanvasProps) {
  const { fitView } = useReactFlow();
  const prevTriggerRef = useRef<number>(layoutTrigger);

  useEffect(() => {
    if (prevTriggerRef.current !== layoutTrigger) {
      prevTriggerRef.current = layoutTrigger;
      const timer = setTimeout(() => {
        fitView({ padding: 0.3, duration: 280 });
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [layoutTrigger, fitView]);

  const highlightedSet = useMemo(() => new Set(highlightedTables), [highlightedTables]);

  const nodes: Node<TableNodeData>[] = useMemo(() => {
    return schema.tables.map((table) => {
      const metrics = simulation.tableMetrics[table.name];
      const pos = nodePositions[table.name] ?? { x: 0, y: 0 };
      return {
        id: table.name,
        type: "tableNode",
        position: pos,
        data: {
          table,
          metrics,
          isSelected: selectedTable === table.name,
          isHighlightedByQuery: highlightedSet.has(table.name),
          layoutDirection,
        },
      };
    });
  }, [schema.tables, simulation.tableMetrics, nodePositions, selectedTable, highlightedSet, layoutDirection]);

  const edges: Edge<RelationshipEdgeData>[] = useMemo(() => {
    return schema.foreignKeys.map((fk) => {
      const metrics = simulation.edgeMetrics[fk.id];
      return {
        id: fk.id,
        type: "relationshipEdge",
        // Connect parent PK (targetTable.targetColumn) -> child FK (sourceTable.sourceColumn)
        source: fk.targetTable,
        sourceHandle: `${fk.targetTable}.${fk.targetColumn}-source`,
        target: fk.sourceTable,
        targetHandle: `${fk.sourceTable}.${fk.sourceColumn}-target`,
        data: {
          metrics,
        },
      };
    });
  }, [schema.foreignKeys, simulation.edgeMetrics]);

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
    <div className="w-full h-full bg-[#09090B]">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={handleNodesChange}
        onNodeClick={(_event, node) => onSelectTable(node.id)}
        onPaneClick={() => onSelectTable(null)}
        fitView
        fitViewOptions={{ padding: 0.3 }}
        minZoom={0.25}
        maxZoom={1.75}
        proOptions={{ hideAttribution: false }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={20}
          size={1}
          color="#1E1E24"
        />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          nodeColor={(node) => {
            const metric = simulation.tableMetrics[node.id];
            return metric ? getHealthColors(metric.status).hex : "#27272A";
          }}
          maskColor="rgba(9, 9, 11, 0.72)"
          className="!hidden xl:!block !w-[138px] !h-[92px] !bottom-[14px] !right-[14px]"
        />
      </ReactFlow>
    </div>
  );
}
