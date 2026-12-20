import { formatLatency, formatRowCount, formatSizeMb } from "@/lib/utils";
import type {
  BottleneckIssue,
  SchemaModel,
  SimulationResult,
  TableDef,
} from "@/types/schema";

export type AgentId = "scout" | "architect" | "chaos";

export interface AgentMeta {
  id: AgentId;
  name: string;
  role: string;
  color: string;
  bubbleClass: string;
  tagClass: string;
}

export const AGENT_META: Record<AgentId, AgentMeta> = {
  scout: {
    id: "scout",
    name: "Scout",
    role: "Query Profiler",
    color: "#38BDF8",
    bubbleClass: "bg-[#071520]/95 border-[#38BDF8]/45 text-[#E0F2FE]",
    tagClass: "text-[#38BDF8]",
  },
  architect: {
    id: "architect",
    name: "Architect",
    role: "Index Engineer",
    color: "#10B981",
    bubbleClass: "bg-[#061A14]/95 border-[#10B981]/45 text-[#D1FAE5]",
    tagClass: "text-[#34D399]",
  },
  chaos: {
    id: "chaos",
    name: "Chaos",
    role: "Load & Lock Guard",
    color: "#FB7185",
    bubbleClass: "bg-[#1D0A10]/95 border-[#FB7185]/45 text-[#FFE4E6]",
    tagClass: "text-[#FB7185]",
  },
};

export const AGENT_IDS: AgentId[] = ["scout", "architect", "chaos"];

export type AgentMood = "idle" | "scanning" | "fixing" | "warning" | "celebrating";

export interface AgentCursorState {
  id: AgentId;
  worldX: number;
  worldY: number;
  targetTable: string | null;
  targetColumn: string | null;
  message: string | null;
  messageSeq: number;
  visible: boolean;
  mood: AgentMood;
}

export interface AgentLogEntry {
  id: string;
  agent: AgentId | "user";
  text: string;
  table: string | null;
  timestamp: number;
}

export interface SwarmRunState {
  status: "idle" | "running" | "paused";
  totalSteps: number;
  completedSteps: number;
  currentIssueId: string | null;
  currentTable: string | null;
  currentLabel: string | null;
  estimatedTotalSec: number;
  remainingSec: number;
  speed: 1 | 2;
  baselineLatencyMs: number;
  baselineHealthScore: number;
}

export interface SwarmSummary {
  beforeLatencyMs: number;
  afterLatencyMs: number;
  reductionPct: number;
  beforeHealth: number;
  afterHealth: number;
  fixedCount: number;
}

export interface StressTelemetryState {
  active: boolean;
  remainingSec: number;
  qps: number;
  p99Ms: number;
  samples: number[];
}

export type CanvasUserAction =
  | "inspect"
  | "fix_table"
  | "start_swarm"
  | "start_stress"
  | "open_lock_auditor";

const NODE_WIDTH = 300;
const HEADER_HEIGHT = 56;
const ROW_HEIGHT = 28;

export function createInitialSwarmState(): SwarmRunState {
  return {
    status: "idle",
    totalSteps: 0,
    completedSteps: 0,
    currentIssueId: null,
    currentTable: null,
    currentLabel: null,
    estimatedTotalSec: 0,
    remainingSec: 0,
    speed: 1,
    baselineLatencyMs: 0,
    baselineHealthScore: 0,
  };
}

export function createInitialStressState(): StressTelemetryState {
  return {
    active: false,
    remainingSec: 0,
    qps: 0,
    p99Ms: 0,
    samples: [],
  };
}

export function calculateSwarmEtaSeconds(
  unfixedCount: number,
  totalRows: number,
  speed: 1 | 2 = 1
): number {
  if (unfixedCount <= 0) return 0;
  const raw = 3.5 + unfixedCount * 0.75 + Math.log10(Math.max(10, totalRows) + 10) * 0.25;
  const clamped = Math.min(11.5, Math.max(4.5, raw));
  return Math.round((clamped / speed) * 10) / 10;
}

export function resolveTableAnchor(
  nodePos: { x: number; y: number },
  table: TableDef,
  columnName: string | null,
  agent: AgentId,
  stepOffset = 0
): { worldX: number; worldY: number } {
  let rowY = 26;
  if (columnName) {
    const colIdx = table.columns.findIndex(
      (c) => c.name.toLowerCase() === columnName.toLowerCase()
    );
    if (colIdx >= 0) {
      rowY = HEADER_HEIGHT + colIdx * ROW_HEIGHT + 14;
    }
  }

  const driftX = ((stepOffset % 3) - 1) * 10;
  const driftY = (((stepOffset + 1) % 3) - 1) * 6;

  if (agent === "scout") {
    return {
      worldX: nodePos.x + 28 + driftX,
      worldY: nodePos.y + rowY + driftY,
    };
  }
  if (agent === "architect") {
    return {
      worldX: nodePos.x + Math.min(NODE_WIDTH - 34, 266) + driftX,
      worldY: nodePos.y + rowY + 4 + driftY,
    };
  }
  return {
    worldX: nodePos.x + 248 + driftX,
    worldY: nodePos.y + 18 + driftY,
  };
}

export function createInitialAgents(
  schema: SchemaModel,
  positions: Record<string, { x: number; y: number }>
): Record<AgentId, AgentCursorState> {
  const tables = schema.tables;
  const t0 = tables[0];
  const t1 = tables[Math.min(1, tables.length - 1)] ?? t0;
  const t2 = tables[Math.min(2, tables.length - 1)] ?? t0;

  const anchor = (table: TableDef | undefined, agent: AgentId, fallbackX: number, fallbackY: number) => {
    if (!table) return { worldX: fallbackX, worldY: fallbackY };
    const pos = positions[table.name] ?? { x: fallbackX, y: fallbackY };
    return resolveTableAnchor(pos, table, table.columns[1]?.name ?? null, agent, 0);
  };

  const scoutPos = anchor(t0, "scout", 120, 140);
  const archPos = anchor(t1, "architect", 460, 180);
  const chaosPos = anchor(t2, "chaos", 360, 60);

  return {
    scout: {
      id: "scout",
      worldX: scoutPos.worldX,
      worldY: scoutPos.worldY,
      targetTable: t0?.name ?? null,
      targetColumn: null,
      message: null,
      messageSeq: 0,
      visible: true,
      mood: "idle",
    },
    architect: {
      id: "architect",
      worldX: archPos.worldX,
      worldY: archPos.worldY,
      targetTable: t1?.name ?? null,
      targetColumn: null,
      message: null,
      messageSeq: 0,
      visible: true,
      mood: "idle",
    },
    chaos: {
      id: "chaos",
      worldX: chaosPos.worldX,
      worldY: chaosPos.worldY,
      targetTable: t2?.name ?? null,
      targetColumn: null,
      message: null,
      messageSeq: 0,
      visible: true,
      mood: "idle",
    },
  };
}

export function buildSwarmStepDialogue(
  issue: BottleneckIssue,
  schema: SchemaModel,
  simulation: SimulationResult,
  stepIndex: number
): {
  scoutLine: string;
  architectStartLine: string;
  architectDoneLine: string;
  chaosLine: string | null;
} {
  const tableDef = schema.tables.find((t) => t.name === issue.table);
  const tableMetric = simulation.tableMetrics[issue.table];
  const rowsStr = formatRowCount(tableMetric?.estimatedRows ?? simulation.baseRowScale);
  const cols = issue.columns.join(", ");
  const beforeStr = formatLatency(issue.beforeMs);
  const afterStr = formatLatency(issue.afterMs);

  if (issue.type === "REDUNDANT_INDEX") {
    const reclaimed = issue.reclaimedMb ? formatSizeMb(issue.reclaimedMb) : "RAM";
    return {
      scoutLine: `yo @Architect, ${issue.table}.${cols} overlaps a composite index (leftmost-prefix)`,
      architectStartLine: `dropping redundant ${issue.dropIndexName ?? "index"} CONCURRENTLY`,
      architectDoneLine: `clean. freed ${reclaimed} and lowered write overhead`,
      chaosLine: `nice catch, removing duplicate B-Tree lowers INSERT amplification`,
    };
  }

  if (issue.type === "MISSING_PRIMARY_KEY") {
    return {
      scoutLine: `@Architect, ${issue.table} has no PRIMARY KEY at ${rowsStr} rows`,
      architectStartLine: `adding identity PK on ${issue.table} for fast point lookups`,
      architectDoneLine: `done. ${beforeStr} -> ${afterStr}, replication-safe`,
      chaosLine: null,
    };
  }

  if (issue.type === "MISSING_COMPOSITE_INDEX") {
    return {
      scoutLine: `${issue.table}(${cols}) sorting ${rowsStr} rows without composite key (${beforeStr})`,
      architectStartLine: `building composite CONCURRENTLY index on (${cols})`,
      architectDoneLine: `clean. ${beforeStr} -> ${afterStr}, zero table locks`,
      chaosLine:
        tableDef && tableDef.avgRowBytes >= 280
          ? `heads up, ${issue.table} is ${tableDef.avgRowBytes}B/row; watch write tax (+${simulation.writeTaxPct}%)`
          : stepIndex % 2 === 1
            ? `index footprint now +${formatSizeMb(simulation.totalIndexMb)} total`
            : null,
    };
  }

  if (issue.type === "UNINDEXED_FK") {
    return {
      scoutLine: `yo @Architect, ${issue.table}.${cols} is doing a ${rowsStr}-row Seq Scan (${beforeStr})`,
      architectStartLine: `seeing it. building CONCURRENTLY index on ${cols} now`,
      architectDoneLine: `clean. dropped ${beforeStr} -> ${afterStr}, zero locks`,
      chaosLine:
        tableDef && tableDef.avgRowBytes >= 260 && stepIndex % 2 === 0
          ? `heads up, ${issue.table} is ${tableDef.avgRowBytes}B/row; write tax at +${simulation.writeTaxPct}%`
          : simulation.writeTaxPct >= 14 && stepIndex % 2 === 1
            ? `write tax creeping to +${simulation.writeTaxPct}%, keep indexes lean`
            : null,
    };
  }

  return {
    scoutLine: `${issue.table}.${cols} triggers full scan across ${rowsStr} rows (${beforeStr})`,
    architectStartLine: `indexing ${issue.table}(${cols}) without blocking writes`,
    architectDoneLine: `applied. ${beforeStr} -> ${afterStr}`,
    chaosLine:
      stepIndex % 2 === 1
        ? `checking lock budget on ${issue.table} (${rowsStr} rows)`
        : null,
  };
}

export function buildAmbientObservation(
  agent: "scout" | "chaos",
  schema: SchemaModel,
  simulation: SimulationResult,
  tick: number
): { table: string; column: string | null; text: string } | null {
  const unfixed = simulation.issues.filter((i) => !i.isApplied);

  if (unfixed.length > 0) {
    if (agent === "scout") {
      const issue = unfixed[tick % unfixed.length];
      const metric = simulation.tableMetrics[issue.table];
      const rowsStr = formatRowCount(metric?.estimatedRows ?? simulation.baseRowScale);
      if (issue.type === "REDUNDANT_INDEX") {
        return {
          table: issue.table,
          column: issue.columns[0] ?? null,
          text: `${issue.table}.${issue.columns[0]} looks redundant (leftmost-prefix rule)`,
        };
      }
      return {
        table: issue.table,
        column: issue.columns[0] ?? null,
        text: `${issue.table}.${issue.columns[0] ?? "id"} scanning ${rowsStr} rows (${formatLatency(issue.beforeMs)})`,
      };
    }

    const wideSorted = [...schema.tables].sort((a, b) => b.avgRowBytes - a.avgRowBytes);
    const wide = wideSorted[tick % Math.min(2, wideSorted.length)];
    if (wide) {
      const metric = simulation.tableMetrics[wide.name];
      const rowsStr = formatRowCount(metric?.estimatedRows ?? simulation.baseRowScale);
      return {
        table: wide.name,
        column: null,
        text: `${wide.name} is ${wide.avgRowBytes}B/row across ${rowsStr} rows (write tax +${simulation.writeTaxPct}%)`,
      };
    }
  }

  const healthyTable = schema.tables[tick % Math.max(1, schema.tables.length)];
  if (!healthyTable) return null;
  const metric = simulation.tableMetrics[healthyTable.name];
  return {
    table: healthyTable.name,
    column: null,
    text:
      agent === "scout"
        ? `${healthyTable.name} clean at ${formatLatency(metric?.estimatedLatencyMs ?? 1)}`
        : `all joins indexed; write tax steady at +${simulation.writeTaxPct}%`,
  };
}

export function analyzeUserCanvasPrompt(
  prompt: string,
  hoveredTable: string | null,
  schema: SchemaModel,
  simulation: SimulationResult
): {
  agent: AgentId;
  action: CanvasUserAction;
  targetTable: string | null;
  reply: string;
} {
  const lower = prompt.trim().toLowerCase();

  // Pick explicit mentioned table > hovered table > slowest table in simulation
  const mentionedTable = schema.tables.find((t) =>
    lower.includes(t.name.toLowerCase())
  )?.name;

  let slowestTable: string | null = null;
  let slowestMs = -1;
  for (const t of schema.tables) {
    const ms = simulation.tableMetrics[t.name]?.estimatedLatencyMs ?? 0;
    if (ms > slowestMs) {
      slowestMs = ms;
      slowestTable = t.name;
    }
  }

  const targetTable = mentionedTable ?? hoveredTable ?? slowestTable;
  const tableDef = targetTable
    ? schema.tables.find((t) => t.name === targetTable) ?? null
    : null;
  const metric = targetTable ? simulation.tableMetrics[targetTable] ?? null : null;
  const tableIssues = targetTable
    ? simulation.issues.filter((i) => !i.isApplied && i.table === targetTable)
    : [];

  if (/\b(stress|load|chaos|traffic|burst)\b/.test(lower)) {
    return {
      agent: "chaos",
      action: "start_stress",
      targetTable,
      reply: `launching live traffic burst across ${schema.foreignKeys.length} joins now`,
    };
  }

  if (/\b(lock|migration|downtime|alter)\b/.test(lower)) {
    return {
      agent: "chaos",
      action: "open_lock_auditor",
      targetTable,
      reply: `opening Migration Lock Auditor to check DDL lock levels`,
    };
  }

  if (/\b(swarm|fix all|optimize all)\b/.test(lower)) {
    const remaining = simulation.issues.filter((i) => !i.isApplied).length;
    return {
      agent: "architect",
      action: "start_swarm",
      targetTable,
      reply:
        remaining > 0
          ? `kicking off Swarm Fix across ${remaining} bottleneck(s)`
          : `all bottlenecks are already indexed and healthy`,
    };
  }

  if (/\b(fix|index|optimize|patch)\b/.test(lower)) {
    if (!targetTable) {
      return {
        agent: "architect",
        action: "inspect",
        targetTable: null,
        reply: `hover or name a table and I will index it CONCURRENTLY`,
      };
    }
    if (tableIssues.length > 0) {
      const top = tableIssues[0];
      return {
        agent: "architect",
        action: "fix_table",
        targetTable,
        reply: `on it. applying ${tableIssues.length} fix(es) on ${targetTable} (${formatLatency(top.beforeMs)} -> ${formatLatency(top.afterMs)})`,
      };
    }
    return {
      agent: "architect",
      action: "fix_table",
      targetTable,
      reply: `${targetTable} has no flagged issues; toggling leading column check`,
    };
  }

  if (!tableDef || !metric) {
    return {
      agent: "scout",
      action: "inspect",
      targetTable: null,
      reply: `schema health is ${simulation.healthScore}/100 (${formatLatency(simulation.totalLatencyMs)} total)`,
    };
  }

  if (tableIssues.length > 0) {
    const top = tableIssues[0];
    return {
      agent: "scout",
      action: "inspect",
      targetTable,
      reply: `${targetTable}: ${formatRowCount(metric.estimatedRows)} rows, ${tableDef.avgRowBytes}B/row, ${formatLatency(metric.estimatedLatencyMs)}. Top issue: ${top.columns.join(", ")} (${top.type.replaceAll("_", " ").toLowerCase()})`,
    };
  }

  return {
    agent: "scout",
    action: "inspect",
    targetTable,
    reply: `${targetTable} looks clean: ${formatRowCount(metric.estimatedRows)} rows, ${metric.indexCount} idx, ${formatLatency(metric.estimatedLatencyMs)}`,
  };
}
