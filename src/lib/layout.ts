import dagre from "dagre";
import type { ForeignKeyDef, TableDef } from "@/types/schema";

const NODE_WIDTH = 300;
const HEADER_HEIGHT = 56;
const ROW_HEIGHT = 28;
const FOOTER_HEIGHT = 30;

export function estimateTableNodeHeight(table: TableDef): number {
  return HEADER_HEIGHT + Math.max(1, table.columns.length) * ROW_HEIGHT + FOOTER_HEIGHT;
}

export function computeDagreLayout(
  tables: TableDef[],
  foreignKeys: ForeignKeyDef[],
  direction: "LR" | "TB" = "LR"
): Record<string, { x: number; y: number }> {
  const graph = new dagre.graphlib.Graph();
  graph.setDefaultEdgeLabel(() => ({}));
  graph.setGraph({
    rankdir: direction,
    nodesep: direction === "LR" ? 96 : 100,
    ranksep: direction === "LR" ? 172 : 130,
    edgesep: 48,
    marginx: 48,
    marginy: 48,
  });

  for (const table of tables) {
    graph.setNode(table.name, {
      width: NODE_WIDTH,
      height: estimateTableNodeHeight(table),
    });
  }

  // Direct edges from parent (targetTable) -> child (sourceTable) so root entities sit left/top
  for (const fk of foreignKeys) {
    if (fk.targetTable !== fk.sourceTable) {
      graph.setEdge(fk.targetTable, fk.sourceTable);
    }
  }

  dagre.layout(graph);

  const positions: Record<string, { x: number; y: number }> = {};
  for (const table of tables) {
    const node = graph.node(table.name);
    if (node) {
      positions[table.name] = {
        x: Math.round(node.x - NODE_WIDTH / 2),
        y: Math.round(node.y - estimateTableNodeHeight(table) / 2),
      };
    } else {
      positions[table.name] = { x: 0, y: 0 };
    }
  }

  return positions;
}
