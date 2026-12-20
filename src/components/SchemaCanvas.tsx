"use client";

import { memo, useCallback, useEffect, useMemo, useRef, type RefObject } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  useNodesState,
  useReactFlow,
  type Edge,
  type Node,
  type NodeMouseHandler,
  type OnNodeDrag,
  type NodeTypes,
  type EdgeTypes,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import { TableNode, type TableNodeData } from "@/components/TableNode";
import { RelationshipEdge, type RelationshipEdgeData } from "@/components/RelationshipEdge";
import { AgentCursorLayer } from "@/components/AgentCursorLayer";
import { UserCursorChat } from "@/components/UserCursorChat";
import { useSwarmSlice, type SwarmStore } from "@/lib/swarmStore";
import type { IndexDef, SchemaModel, SimulationResult } from "@/types/schema";

// Strictly module-scoped so React Flow never remounts nodes/edges on drag frames
const nodeTypes: NodeTypes = {
  tableNode: TableNode,
};

const edgeTypes: EdgeTypes = {
  relationshipEdge: RelationshipEdge,
};

const CANVAS_FIT_PADDING = {
  top: "74px",
  bottom: "80px",
  left: "44px",
  right: "44px",
} as const;

interface SchemaCanvasProps {
  canvasRef?: RefObject<HTMLDivElement | null>;
  schema: SchemaModel;
  simulation: SimulationResult;
  initialPositions: Record<string, { x: number; y: number }>;
  layoutResetKey: number;
  fitViewTrigger: number;
  selectedTable: string | null;
  onSelectTable: (tableName: string | null) => void;
  onDoubleClickTable: (tableName: string) => void;
  highlightedTables: string[];
  hoveredTable: string | null;
  hoveredEdgeId: string | null;
  focusTableRequest: { table: string; seq: number } | null;
  showMiniMap: boolean;
  layoutDirection: "LR" | "TB";
  customIndexes: IndexDef[];
  onToggleColumnIndex: (tableName: string, columnName: string) => void;
  swarmStore: SwarmStore;
  isModalOpen: boolean;
  onRegisterPositionsGetter: (getter: () => Record<string, { x: number; y: number }>) => void;
  onNodeDragStartTable: (tableName: string) => void;
  onNodeDragStopTable: () => void;
  onUserCanvasChat: (
    prompt: string,
    hoveredTable: string | null,
    worldPos: { x: number; y: number }
  ) => void;
}

function SchemaCanvasComponent({
  canvasRef,
  schema,
  simulation,
  initialPositions,
  layoutResetKey,
  fitViewTrigger,
  selectedTable,
  onSelectTable,
  onDoubleClickTable,
  highlightedTables,
  hoveredTable,
  hoveredEdgeId,
  focusTableRequest,
  showMiniMap,
  layoutDirection,
  customIndexes,
  onToggleColumnIndex,
  swarmStore,
  isModalOpen,
  onRegisterPositionsGetter,
  onNodeDragStartTable,
  onNodeDragStopTable,
  onUserCanvasChat,
}: SchemaCanvasProps) {
  const { activeNodeActions, isStressTesting } = useSwarmSlice(
    swarmStore,
    "canvasSignals"
  );
  const { fitView, getNodes } = useReactFlow();
  const internalContainerRef = useRef<HTMLDivElement | null>(null);
  const hoveredTableRef = useRef<string | null>(null);
  const prevLayoutResetRef = useRef<number>(layoutResetKey);
  const prevFitTriggerRef = useRef<number>(fitViewTrigger);
  const prevFocusSeqRef = useRef<number>(0);

  const setContainerRef = useCallback(
    (node: HTMLDivElement | null) => {
      internalContainerRef.current = node;
      if (canvasRef) {
        canvasRef.current = node;
      }
    },
    [canvasRef]
  );

  useEffect(() => {
    onRegisterPositionsGetter(() => {
      const map: Record<string, { x: number; y: number }> = {};
      for (const n of getNodes()) {
        map[n.id] = { x: n.position.x, y: n.position.y };
      }
      return map;
    });
  }, [onRegisterPositionsGetter, getNodes]);

  const highlightedSet = useMemo(() => new Set(highlightedTables), [highlightedTables]);

  const buildNodeData = useCallback(
    (table: SchemaModel["tables"][number]): TableNodeData => {
      const customColsForTable = customIndexes
        .filter((idx) => idx.table === table.name)
        .map((idx) => idx.columns[0])
        .filter(Boolean);

      return {
        table,
        metrics: simulation.tableMetrics[table.name],
        isSelected: selectedTable === table.name,
        isHighlightedByQuery: highlightedSet.has(table.name),
        isHoveredFromInspector: hoveredTable === table.name,
        layoutDirection,
        customIndexedColumns: customColsForTable,
        onToggleColumnIndex,
        activeAgentAction: activeNodeActions[table.name] ?? null,
      };
    },
    [
      simulation.tableMetrics,
      selectedTable,
      highlightedSet,
      hoveredTable,
      layoutDirection,
      customIndexes,
      onToggleColumnIndex,
      activeNodeActions,
    ]
  );

  const [nodes, setNodes, onNodesChange] = useNodesState<Node<TableNodeData>>(
    schema.tables.map((table) => ({
      id: table.name,
      type: "tableNode",
      position: initialPositions[table.name] ?? { x: 0, y: 0 },
      data: buildNodeData(table),
    }))
  );

  // Reset positions ONLY when switching presets, applying new schema, or clicking Auto-Layout/Direction
  useEffect(() => {
    if (prevLayoutResetRef.current !== layoutResetKey) {
      prevLayoutResetRef.current = layoutResetKey;
      setNodes(
        schema.tables.map((table) => ({
          id: table.name,
          type: "tableNode",
          position: initialPositions[table.name] ?? { x: 0, y: 0 },
          data: buildNodeData(table),
        }))
      );
      const timer = setTimeout(() => {
        fitView({ padding: CANVAS_FIT_PADDING, duration: 280 });
      }, 40);
      return () => clearTimeout(timer);
    }
  }, [layoutResetKey, schema.tables, initialPositions, buildNodeData, setNodes, fitView]);

  // Patch node data in-place when telemetry or selection changes, preserving dragged {x, y} positions
  useEffect(() => {
    if (prevLayoutResetRef.current !== layoutResetKey) return;
    setNodes((prev) => {
      const tableMap = new Map(schema.tables.map((t) => [t.name, t]));
      return prev.map((existing) => {
        const table = tableMap.get(existing.id);
        if (!table) return existing;
        return {
          ...existing,
          data: buildNodeData(table),
        };
      });
    });
  }, [schema.tables, buildNodeData, setNodes, layoutResetKey]);

  // Explicit Fit View button trigger
  useEffect(() => {
    if (prevFitTriggerRef.current !== fitViewTrigger) {
      prevFitTriggerRef.current = fitViewTrigger;
      const timer = setTimeout(() => {
        fitView({ padding: CANVAS_FIT_PADDING, duration: 280 });
      }, 30);
      return () => clearTimeout(timer);
    }
  }, [fitViewTrigger, fitView]);

  // Focus single node request (from Command Palette or Inspector click)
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
          isStressTesting,
        },
      };
    });
  }, [schema.foreignKeys, simulation.edgeMetrics, hoveredEdgeId, hoveredTable, isStressTesting]);

  const handleNodeClick: NodeMouseHandler<Node<TableNodeData>> = useCallback(
    (_event, node) => {
      onSelectTable(node.id);
    },
    [onSelectTable]
  );

  const handleNodeDoubleClick: NodeMouseHandler<Node<TableNodeData>> = useCallback(
    (_event, node) => {
      onDoubleClickTable(node.id);
    },
    [onDoubleClickTable]
  );

  const handleNodeDragStart: OnNodeDrag<Node<TableNodeData>> = useCallback(
    (_event, node) => {
      onNodeDragStartTable(node.id);
    },
    [onNodeDragStartTable]
  );

  const handleNodeDragStop: OnNodeDrag<Node<TableNodeData>> = useCallback(() => {
    onNodeDragStopTable();
  }, [onNodeDragStopTable]);

  // ZERO React setState on hover: stored strictly in a ref for '/' cursor chat targeting
  const handleNodeMouseEnter: NodeMouseHandler<Node<TableNodeData>> = useCallback(
    (_event, node) => {
      hoveredTableRef.current = node.id;
    },
    []
  );

  const handleNodeMouseLeave: NodeMouseHandler<Node<TableNodeData>> = useCallback(() => {
    hoveredTableRef.current = null;
  }, []);

  const handlePaneClick = useCallback(() => {
    onSelectTable(null);
  }, [onSelectTable]);

  const getMiniMapNodeStroke = useCallback(
    (node: Node<TableNodeData>) => {
      const metric = simulation.tableMetrics[node.id];
      if (!metric) return "#3F3F46";
      if (metric.status === "critical") return "#EF4444";
      if (metric.status === "warning") return "#F59E0B";
      return "#10B981";
    },
    [simulation.tableMetrics]
  );

  const getMiniMapNodeColor = useCallback(() => "#14141A", []);

  return (
    <div
      ref={setContainerRef}
      className="relative w-full h-full bg-[#050505] overflow-hidden"
    >
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        onNodeDragStart={handleNodeDragStart}
        onNodeDragStop={handleNodeDragStop}
        onNodeMouseEnter={handleNodeMouseEnter}
        onNodeMouseLeave={handleNodeMouseLeave}
        onPaneClick={handlePaneClick}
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
          className="!bottom-4 !left-4"
        />
        {showMiniMap && (
          <MiniMap
            position="bottom-right"
            pannable
            zoomable
            width={160}
            height={100}
            bgColor="#09090D"
            nodeColor={getMiniMapNodeColor}
            nodeStrokeColor={getMiniMapNodeStroke}
            nodeStrokeWidth={2.5}
            nodeBorderRadius={4}
            maskColor="rgba(5, 5, 8, 0.72)"
            maskStrokeColor="rgba(255, 255, 255, 0.22)"
            maskStrokeWidth={1.5}
            className="!hidden xl:!block !bottom-[64px] !right-4 !bg-[#09090D] !border !border-white/[0.08] !rounded-xl !overflow-hidden !shadow-2xl"
          />
        )}
        <AgentCursorLayer swarmStore={swarmStore} />
      </ReactFlow>

      <UserCursorChat
        containerRef={internalContainerRef}
        hoveredTableRef={hoveredTableRef}
        isModalOpen={isModalOpen}
        onSubmitUserChat={onUserCanvasChat}
      />

      {/* Subtle peripheral radial vignette */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_58%,rgba(5,5,5,0.55)_100%)]"
      />
    </div>
  );
}

export const SchemaCanvas = memo(SchemaCanvasComponent);
