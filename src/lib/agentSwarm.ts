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
    bubbleClass: "bg-[#071520] border-[#38BDF8]/55 text-[#E0F2FE]",
    tagClass: "text-[#38BDF8]",
  },
  architect: {
    id: "architect",
    name: "Architect",
    role: "Index Engineer",
    color: "#10B981",
    bubbleClass: "bg-[#061A14] border-[#10B981]/55 text-[#D1FAE5]",
    tagClass: "text-[#34D399]",
  },
  chaos: {
    id: "chaos",
    name: "Chaos",
    role: "Load & Lock Guard",
    color: "#FB7185",
    bubbleClass: "bg-[#1D0A10] border-[#FB7185]/55 text-[#FFE4E6]",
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

export interface AgentBounds {
  minX: number;
  maxX: number;
  maxY: number;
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

export function computeAgentBounds(
  positions: Record<string, { x: number; y: number }>
): AgentBounds {
  const vals = Object.values(positions);
  if (vals.length === 0) {
    return { minX: 0, maxX: 1100, maxY: 600 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of vals) {
    if (p.x < minX) minX = p.x;
    if (p.x + NODE_WIDTH > maxX) maxX = p.x + NODE_WIDTH;
    if (p.y + 240 > maxY) maxY = p.y + 240;
  }
  return { minX, maxX, maxY };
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

  const anchor = (
    table: TableDef | undefined,
    agent: AgentId,
    fallbackX: number,
    fallbackY: number
  ) => {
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

export interface SwarmStepDialogue {
  scoutLine: string;
  architectStartLine: string;
  architectDoneLine: string;
  scoutReactLine: string | null;
  chaosLine: string | null;
  architectChaosReply: string | null;
}

export function buildSwarmStepDialogue(
  issue: BottleneckIssue,
  nextIssue: BottleneckIssue | null,
  schema: SchemaModel,
  simulation: SimulationResult,
  stepIndex: number
): SwarmStepDialogue {
  const tableDef = schema.tables.find((t) => t.name === issue.table);
  const tableMetric = simulation.tableMetrics[issue.table];
  const rowsStr = formatRowCount(tableMetric?.estimatedRows ?? simulation.baseRowScale);
  const cols = issue.columns.join(", ");
  const beforeStr = formatLatency(issue.beforeMs);
  const afterStr = formatLatency(issue.afterMs);
  const nextLabel = nextIssue ? `${nextIssue.table}.${nextIssue.columns[0] ?? "pk"}` : null;
  const idxFootprint = formatSizeMb(simulation.totalIndexMb);
  const workloadLabel = simulation.workload.replace("-", " ");

  if (issue.type === "REDUNDANT_INDEX") {
    const reclaimed = issue.reclaimedMb ? formatSizeMb(issue.reclaimedMb) : "RAM";
    const dropName = issue.dropIndexName ?? `idx_${issue.table}_${issue.columns[0] ?? "col"}`;
    return {
      scoutLine: `wait @Architect, ${issue.table}.${cols} looks shadowed by a composite index`,
      architectStartLine: `wait @Scout, ${dropName} is already covered by leftmost prefix; dropping it to reclaim RAM`,
      architectDoneLine: `dropped cleanly. freed ${reclaimed} and cut write overhead`,
      scoutReactLine: nextLabel ? `nice. hopping to ${nextLabel} next` : `leaner B-Tree already`,
      chaosLine: `appreciate the cleanup; fewer indexes keeps INSERT latency flat`,
      architectChaosReply: `always trim dead weight`,
    };
  }

  if (issue.type === "MISSING_PRIMARY_KEY") {
    return {
      scoutLine: `flagging ${issue.table}: zero PRIMARY KEY at ${rowsStr} rows`,
      architectStartLine: `adding identity PK on ${issue.table} for fast point lookups`,
      architectDoneLine: `done. ${beforeStr} -> ${afterStr}, replication-safe`,
      scoutReactLine: nextLabel ? `clean. sliding over to ${nextLabel}` : null,
      chaosLine: null,
      architectChaosReply: null,
    };
  }

  if (issue.type === "MISSING_COMPOSITE_INDEX") {
    const scoutLines = [
      `yo @Architect, ${issue.table}(${cols}) is sorting ${rowsStr} rows in memory (${beforeStr})`,
      `spotted a sort cliff on ${issue.table}(${cols}) across ${rowsStr} rows (${beforeStr})`,
    ];
    const startLines = [
      `building composite CONCURRENTLY index on (${cols})`,
      `locking in B-Tree key order (${cols}) with zero write stall`,
    ];
    return {
      scoutLine: scoutLines[stepIndex % scoutLines.length],
      architectStartLine: startLines[stepIndex % startLines.length],
      architectDoneLine: `clean. ${beforeStr} -> ${afterStr}, zero table locks`,
      scoutReactLine: nextLabel
        ? `sheesh, ${beforeStr} -> ${afterStr}. checking ${nextLabel} next`
        : `sheesh, ${beforeStr} -> ${afterStr}. that cleared the sort spill`,
      chaosLine:
        tableDef && tableDef.avgRowBytes >= 260
          ? `careful @Architect, ${issue.table} is ${tableDef.avgRowBytes}B/row and index footprint is +${idxFootprint}`
          : stepIndex % 2 === 1
            ? `index footprint just crossed +${idxFootprint}; write tax is +${simulation.writeTaxPct}%`
            : null,
      architectChaosReply:
        tableDef && tableDef.avgRowBytes >= 260
          ? `worth it on ${workloadLabel} load, P99 dropped 99%+`
          : stepIndex % 2 === 1
            ? `keeping an eye on write tax, still well under budget`
            : null,
    };
  }

  if (issue.type === "UNINDEXED_FK") {
    const scoutVariants = [
      `yo @Architect, ${issue.table}.${cols} is brute-forcing ${rowsStr} rows (${beforeStr} seq scan)`,
      `@Architect, unindexed FK ${issue.table}.${cols} spiking joins to ${beforeStr}`,
      `catch this: ${issue.table}.${cols} full-scanning ${rowsStr} rows per join (${beforeStr})`,
    ];
    const archStartVariants = [
      `on it, spinning up CONCURRENTLY index so we don't block writes`,
      `seeing it. building B-Tree on ${cols} non-blocking now`,
      `got it, patching ${issue.table}(${cols}) with zero table locks`,
    ];
    return {
      scoutLine: scoutVariants[stepIndex % scoutVariants.length],
      architectStartLine: archStartVariants[stepIndex % archStartVariants.length],
      architectDoneLine: `clean. dropped ${beforeStr} -> ${afterStr}, zero locks`,
      scoutReactLine: nextLabel
        ? `sheesh, ${beforeStr} -> ${afterStr}. moving to ${nextLabel} next`
        : `boom, ${beforeStr} -> ${afterStr}. that was the last big join`,
      chaosLine:
        simulation.writeTaxPct >= 10 || (tableDef && tableDef.avgRowBytes >= 280)
          ? `careful @Architect, index footprint is +${idxFootprint} and write tax hit +${simulation.writeTaxPct}%`
          : stepIndex % 2 === 1
            ? `heads up, ${issue.table} is ${tableDef?.avgRowBytes ?? 200}B/row; watch RAM at ${rowsStr} rows`
            : null,
      architectChaosReply:
        simulation.writeTaxPct >= 10 || (tableDef && tableDef.avgRowBytes >= 280)
          ? `worth it on ${workloadLabel} load, P99 dropped 99%+`
          : null,
    };
  }

  return {
    scoutLine: `${issue.table}.${cols} triggers full scan across ${rowsStr} rows (${beforeStr})`,
    architectStartLine: `indexing ${issue.table}(${cols}) CONCURRENTLY without blocking writes`,
    architectDoneLine: `applied. ${beforeStr} -> ${afterStr}`,
    scoutReactLine: nextLabel ? `solid. heading to ${nextLabel}` : null,
    chaosLine:
      stepIndex % 2 === 1
        ? `checking lock budget on ${issue.table} (${rowsStr} rows, +${simulation.writeTaxPct}% write tax)`
        : null,
    architectChaosReply:
      stepIndex % 2 === 1 ? `non-blocking DDL only, safe for prod` : null,
  };
}

export function buildSwarmWrapUp(afterHealth: number, fixedCount: number): {
  architectLine: string;
  scoutLine: string;
} {
  if (afterHealth >= 90) {
    return {
      architectLine: `${afterHealth}/100 health. zero sequential scans left`,
      scoutLine: `ship that migration.`,
    };
  }
  return {
    architectLine: `wrapped ${fixedCount} fix(es). health climbed to ${afterHealth}/100`,
    scoutLine: `nice pass, check remaining warnings when ready`,
  };
}

export function buildStressDialogue(
  schema: SchemaModel,
  simulation: SimulationResult,
  qps: number,
  p99Ms: number,
  tick: number,
  prevWasCritical: boolean
): {
  speaker: "chaos" | "scout";
  table: string | null;
  column: string | null;
  text: string;
  followup?: { speaker: "scout" | "chaos"; text: string };
} {
  const qpsStr = qps.toLocaleString("en-US");
  const p99Str = formatLatency(p99Ms);
  const unfixedCritical = simulation.issues.filter(
    (i) => !i.isApplied && i.severity === "critical"
  );

  // Instant reaction when traffic clears mid-burst!
  if (prevWasCritical && p99Ms < 65 && unfixedCritical.length === 0) {
    const firstTable = schema.tables[0]?.name ?? null;
    return {
      speaker: "chaos",
      table: firstTable,
      column: null,
      text: `traffic just cleared! P99 flatlined back under ${p99Str}`,
      followup: {
        speaker: "scout",
        text: `every join riding B-Tree now, zero backlog`,
      },
    };
  }

  if (unfixedCritical.length > 0) {
    const pick = unfixedCritical[Math.floor(tick / 5) % unfixedCritical.length];
    const col = pick.columns[0] ?? "id";
    const lines = [
      `flooding ${pick.table} at ${qpsStr} QPS; queue backing up hard (${p99Str} P99)`,
      `p99 spiking to ${p99Str} on ${pick.table}.${col} under ${qpsStr} req/s`,
      `connection pool sweating on ${pick.table} (${p99Str} tail latency)`,
    ];
    return {
      speaker: "chaos",
      table: pick.table,
      column: col,
      text: lines[Math.floor(tick / 5) % lines.length],
      followup:
        Math.floor(tick / 5) % 2 === 0
          ? {
              speaker: "scout",
              text: `offending FK is ${pick.table}.${col}; seq scan eating workers`,
            }
          : undefined,
    };
  }

  const healthyTable =
    schema.tables[tick % Math.max(1, schema.tables.length)]?.name ?? null;
  return {
    speaker: "chaos",
    table: healthyTable,
    column: null,
    text: `holding ${qpsStr} QPS cleanly, P99 steady at ${p99Str}`,
  };
}

interface AmbientCandidate {
  id: string;
  agent: "scout" | "chaos";
  table: string;
  column: string | null;
  text: string;
}

// 20+ distinct developer-style ambient observations with shuffle-without-repeat
export function pickAmbientObservation(
  schema: SchemaModel,
  simulation: SimulationResult,
  usedTemplateIds: Set<string>
): {
  templateId: string;
  agent: "scout" | "chaos";
  table: string;
  column: string | null;
  text: string;
} | null {
  const candidates: AmbientCandidate[] = [];
  const unfixed = simulation.issues.filter((i) => !i.isApplied);
  const fks = unfixed.filter((i) => i.type === "UNINDEXED_FK");
  const composites = unfixed.filter((i) => i.type === "MISSING_COMPOSITE_INDEX");
  const redundants = unfixed.filter((i) => i.type === "REDUNDANT_INDEX");
  const wideTables = [...schema.tables].sort((a, b) => b.avgRowBytes - a.avgRowBytes);
  const wide = wideTables[0];
  const hottest = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedLatencyMs ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedLatencyMs ?? 0)
  )[0];
  const totalRowsStr = formatRowCount(simulation.totalEstimatedRows);
  const heapStr = formatSizeMb(simulation.totalHeapMb);
  const idxStr = formatSizeMb(simulation.totalIndexMb);

  if (fks[0]) {
    const iss = fks[0];
    const rows = formatRowCount(simulation.tableMetrics[iss.table]?.estimatedRows ?? 1000);
    const col = iss.columns[0] ?? "id";
    candidates.push(
      {
        id: "fk-seq-1",
        agent: "scout",
        table: iss.table,
        column: col,
        text: `${iss.table}.${col} scanning ${rows} rows per join (${formatLatency(iss.beforeMs)})`,
      },
      {
        id: "fk-seq-2",
        agent: "scout",
        table: iss.table,
        column: col,
        text: `missing B-Tree on ${iss.table}.${col}; nested loops hurt at ${rows} rows`,
      },
      {
        id: "fk-seq-3",
        agent: "chaos",
        table: iss.table,
        column: col,
        text: `one traffic spike on ${iss.table}.${col} will peg CPU (${formatLatency(iss.beforeMs)})`,
      },
      {
        id: "fk-seq-4",
        agent: "scout",
        table: iss.table,
        column: col,
        text: `tip: click ${iss.table}.${col} right on the card to index it live`,
      }
    );
  }

  if (composites[0]) {
    const iss = composites[0];
    const cols = iss.columns.join(", ");
    candidates.push(
      {
        id: "comp-1",
        agent: "scout",
        table: iss.table,
        column: iss.columns[0] ?? null,
        text: `composite gap on ${iss.table}(${cols}); recent feed queries spill to disk sort`,
      },
      {
        id: "comp-2",
        agent: "scout",
        table: iss.table,
        column: iss.columns[0] ?? null,
        text: `pairing (${cols}) lets Postgres satisfy filter + ORDER BY in one scan`,
      },
      {
        id: "comp-3",
        agent: "chaos",
        table: iss.table,
        column: iss.columns[0] ?? null,
        text: `quicksort on ${iss.table} burns work_mem without (${cols}) index`,
      }
    );
  }

  if (redundants[0]) {
    const iss = redundants[0];
    const col = iss.columns[0] ?? "id";
    candidates.push(
      {
        id: "red-1",
        agent: "scout",
        table: iss.table,
        column: col,
        text: `${iss.table}.${col} looks redundant (covered by leftmost-prefix rule)`,
      },
      {
        id: "red-2",
        agent: "chaos",
        table: iss.table,
        column: col,
        text: `paying double write amplification on ${iss.table}.${col} for no extra read win`,
      },
      {
        id: "red-3",
        agent: "scout",
        table: iss.table,
        column: col,
        text: `dropping duplicate index on ${iss.table}.${col} frees buffer cache RAM`,
      }
    );
  }

  if (wide) {
    const wRows = formatRowCount(simulation.tableMetrics[wide.name]?.estimatedRows ?? 1000);
    const hasJsonb = wide.columns.some((c) => c.type.toLowerCase().includes("json"));
    candidates.push(
      {
        id: "wide-1",
        agent: "chaos",
        table: wide.name,
        column: null,
        text: `${wide.name} averages ${wide.avgRowBytes}B/row across ${wRows} rows`,
      },
      {
        id: "wide-2",
        agent: "chaos",
        table: wide.name,
        column: null,
        text: hasJsonb
          ? `watch TOAST bloat on ${wide.name}'s JSONB column (${wide.avgRowBytes}B/row)`
          : `wide rows on ${wide.name} reduce tuples per 8KB heap page`,
      },
      {
        id: "wide-3",
        agent: "scout",
        table: wide.name,
        column: null,
        text: `${wide.name} holds ${formatSizeMb(simulation.tableMetrics[wide.name]?.estimatedSizeMb ?? 1)} heap; keep SELECT lists narrow`,
      }
    );
  }

  if (hottest) {
    const hLat = formatLatency(simulation.tableMetrics[hottest.name]?.estimatedLatencyMs ?? 1);
    candidates.push(
      {
        id: "scale-1",
        agent: "scout",
        table: hottest.name,
        column: null,
        text: `simulating ${totalRowsStr} total rows (${heapStr} heap, +${idxStr} idx)`,
      },
      {
        id: "scale-2",
        agent: "chaos",
        table: hottest.name,
        column: null,
        text: `write tax sits at +${simulation.writeTaxPct}% under ${simulation.workload} profile`,
      },
      {
        id: "scale-3",
        agent: "scout",
        table: hottest.name,
        column: null,
        text: `${hottest.name} leads latency at ${hLat} (schema health ${simulation.healthScore}/100)`,
      },
      {
        id: "scale-4",
        agent: "chaos",
        table: hottest.name,
        column: null,
        text: `run Stress Test in the dock to watch traffic back up on ${hottest.name}`,
      },
      {
        id: "scale-5",
        agent: "scout",
        table: hottest.name,
        column: null,
        text: `press / anywhere on the canvas to ask me about ${hottest.name}`,
      }
    );
  }

  for (const t of schema.tables.slice(0, 3)) {
    const tm = simulation.tableMetrics[t.name];
    if (tm && tm.status === "healthy") {
      candidates.push(
        {
          id: `healthy-${t.name}-1`,
          agent: "scout",
          table: t.name,
          column: null,
          text: `${t.name} looks crisp at ${formatLatency(tm.estimatedLatencyMs)} (${tm.indexCount} idx)`,
        },
        {
          id: `healthy-${t.name}-2`,
          agent: "chaos",
          table: t.name,
          column: null,
          text: `${t.name} surviving load cleanly, zero seq scan risk`,
        }
      );
    }
  }

  if (unfixed.length === 0 && schema.tables[0]) {
    const t0 = schema.tables[0].name;
    candidates.push(
      {
        id: "all-clean-1",
        agent: "scout",
        table: t0,
        column: null,
        text: `zero sequential scans across ${totalRowsStr} rows; ${simulation.healthScore}/100 health`,
      },
      {
        id: "all-clean-2",
        agent: "chaos",
        table: t0,
        column: null,
        text: `even at peak QPS, every join stays on B-Tree indexes`,
      },
      {
        id: "all-clean-3",
        agent: "scout",
        table: t0,
        column: null,
        text: `export the migration SQL when ready, zero lock downtime`,
      }
    );
  }

  if (candidates.length === 0) return null;

  let pool = candidates.filter((c) => !usedTemplateIds.has(c.id));
  if (pool.length === 0) {
    usedTemplateIds.clear();
    pool = candidates;
  }

  const pick = pool[Math.floor(usedTemplateIds.size * 7) % pool.length];
  usedTemplateIds.add(pick.id);

  return {
    templateId: pick.id,
    agent: pick.agent,
    table: pick.table,
    column: pick.column,
    text: pick.text,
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
