import { formatLatency, formatRowCount, formatSizeMb } from "@/lib/utils";
import type {
  BottleneckIssue,
  QuerySimulationResult,
  SchemaModel,
  SimulationResult,
  TableDef,
  WorkloadProfile,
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
  isTyping?: boolean;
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
  minY: number;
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

export interface AgentBeat {
  agent: AgentId;
  table: string | null;
  column: string | null;
  text: string;
  mood: AgentMood;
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

// Keep every bubble concise & demo-readable (~85 chars max)
function clipLine(text: string, maxLen = 84): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

// Per-category shuffle-bag picker (guarantees zero back-to-back repeats)
function pickFromPool<T extends { id: string }>(
  pool: T[],
  usedIds: Set<string>,
  seed = 0
): T {
  let available = pool.filter((item) => !usedIds.has(item.id));
  if (available.length === 0) {
    for (const item of pool) {
      usedIds.delete(item.id);
    }
    available = pool;
  }
  const idx = Math.abs(usedIds.size * 7 + seed * 3) % available.length;
  const chosen = available[idx] ?? pool[0];
  usedIds.add(chosen.id);
  return chosen;
}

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
    return { minX: 0, maxX: 1100, minY: 0, maxY: 600 };
  }
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of vals) {
    if (p.x < minX) minX = p.x;
    if (p.x + NODE_WIDTH > maxX) maxX = p.x + NODE_WIDTH;
    if (p.y < minY) minY = p.y;
    if (p.y + 240 > maxY) maxY = p.y + 240;
  }
  return { minX, maxX, minY, maxY };
}

export function calculateSwarmEtaSeconds(
  unfixedCount: number,
  totalRows: number
): number {
  if (unfixedCount <= 0) return 0;
  const raw = 2.8 + unfixedCount * 0.62 + Math.log10(Math.max(10, totalRows) + 10) * 0.2;
  return Math.round(Math.min(9.2, Math.max(4.8, raw)) * 10) / 10;
}

// Spread landing edges around the node so staggered bubbles don't obscure each other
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

  const approxH = HEADER_HEIGHT + Math.max(1, table.columns.length) * ROW_HEIGHT + 24;
  const driftX = ((stepOffset % 3) - 1) * 10;
  const driftY = (((stepOffset + 1) % 3) - 1) * 6;

  if (agent === "scout") {
    return {
      worldX: nodePos.x + 18 + driftX,
      worldY: nodePos.y + rowY + driftY,
    };
  }
  if (agent === "architect") {
    return {
      worldX: nodePos.x + Math.min(NODE_WIDTH - 22, 278) + driftX,
      worldY: nodePos.y + Math.min(approxH - 20, rowY + 18) + driftY,
    };
  }
  return {
    worldX: nodePos.x + 246 + driftX,
    worldY: (stepOffset % 2 === 0 ? nodePos.y + 14 : nodePos.y + approxH - 16) + driftY,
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
      isTyping: false,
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
      isTyping: false,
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
      isTyping: false,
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
  stepIndex: number,
  usedIds: Set<string> = new Set()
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
    const redScout = pickFromPool(
      [
        { id: "rs-1", text: `@Architect, ${issue.table}.${cols} is shadowed by a composite` },
        { id: "rs-2", text: `duplicate B-Tree on ${issue.table}.${cols}; safe to drop` },
        { id: "rs-3", text: `leftmost prefix already covers ${issue.table}.${cols}` },
      ],
      usedIds,
      stepIndex
    );
    const redStart = pickFromPool(
      [
        { id: "ra-1", text: `leftmost-prefix covers ${dropName}; reclaiming ${reclaimed}` },
        { id: "ra-2", text: `dropping redundant ${dropName} CONCURRENTLY` },
        { id: "ra-3", text: `cleaning duplicate ${dropName}; saving ${reclaimed} RAM` },
      ],
      usedIds,
      stepIndex
    );
    const redChaos = pickFromPool(
      [
        { id: "rc-1", text: `fewer indexes = faster INSERTs, love to see it` },
        { id: "rc-2", text: `trimmed dead weight; write amplification dropping` },
        { id: "rc-3", text: `reclaimed ${reclaimed} shared buffers without a lock` },
      ],
      usedIds,
      stepIndex
    );
    return {
      scoutLine: clipLine(redScout.text),
      architectStartLine: clipLine(redStart.text),
      architectDoneLine: clipLine(`dropped. freed ${reclaimed} and cut write overhead`),
      scoutReactLine: nextLabel ? clipLine(`clean. hopping to ${nextLabel} next`) : null,
      chaosLine: clipLine(redChaos.text),
      architectChaosReply: clipLine(`leaner B-Trees always win`),
    };
  }

  if (issue.type === "MISSING_PRIMARY_KEY") {
    return {
      scoutLine: clipLine(`@Architect, ${issue.table} has no PK at ${rowsStr} rows`),
      architectStartLine: clipLine(`adding identity PK on ${issue.table} for fast lookups`),
      architectDoneLine: clipLine(`done. ${beforeStr} -> ${afterStr}, replication-safe`),
      scoutReactLine: nextLabel ? clipLine(`nice. checking ${nextLabel}`) : null,
      chaosLine: null,
      architectChaosReply: null,
    };
  }

  if (issue.type === "MISSING_COMPOSITE_INDEX") {
    const sc = pickFromPool(
      [
        { id: "cs-1", text: `${issue.table}(${cols}) sorting ${rowsStr} rows (${beforeStr})` },
        { id: "cs-2", text: `sort cliff on ${issue.table}(${cols}), spilling work_mem` },
        { id: "cs-3", text: `filter + ORDER BY missing composite on ${issue.table}` },
      ],
      usedIds,
      stepIndex
    );
    const ar = pickFromPool(
      [
        { id: "ca-1", text: `building composite (${cols}) CONCURRENTLY` },
        { id: "ca-2", text: `locking key order (${cols}), zero write stall` },
      ],
      usedIds,
      stepIndex
    );
    const ad = pickFromPool(
      [
        { id: "cd-1", text: `clean. ${beforeStr} -> ${afterStr}, zero locks` },
        { id: "cd-2", text: `done. sort spill eliminated (${afterStr})` },
      ],
      usedIds,
      stepIndex
    );
    const chaosLine =
      tableDef && tableDef.avgRowBytes >= 260
        ? clipLine(`${issue.table} is ${tableDef.avgRowBytes}B/row; idx now +${idxFootprint}`)
        : stepIndex % 2 === 1
          ? clipLine(`idx footprint +${idxFootprint}, write tax +${simulation.writeTaxPct}%`)
          : null;
    return {
      scoutLine: clipLine(sc.text),
      architectStartLine: clipLine(ar.text),
      architectDoneLine: clipLine(ad.text),
      scoutReactLine: nextLabel
        ? clipLine(`sheesh, ${beforeStr} -> ${afterStr}. onto ${nextLabel}`)
        : clipLine(`${beforeStr} -> ${afterStr}. sort spill gone`),
      chaosLine,
      architectChaosReply: chaosLine
        ? clipLine(`worth it on ${workloadLabel} load, P99 dropped 99%+`)
        : null,
    };
  }

  if (issue.type === "UNINDEXED_FK") {
    const sc = pickFromPool(
      [
        { id: "fks-1", text: `yo @Architect, ${issue.table}.${cols} raw-scanning ${rowsStr}` },
        { id: "fks-2", text: `unindexed FK ${issue.table}.${cols} spiking to ${beforeStr}` },
        { id: "fks-3", text: `${issue.table}.${cols} brute-forcing joins (${beforeStr})` },
        { id: "fks-4", text: `nested loop cliff on ${issue.table}.${cols} (${rowsStr})` },
      ],
      usedIds,
      stepIndex
    );
    const ar = pickFromPool(
      [
        { id: "fka-1", text: `on it; building CONCURRENTLY so writes don't stall` },
        { id: "fka-2", text: `spinning up B-Tree on ${cols}, zero table locks` },
        { id: "fka-3", text: `patching ${issue.table}(${cols}) non-blocking now` },
        { id: "fka-4", text: `got it, indexing ${cols} with O(log N) lookup` },
      ],
      usedIds,
      stepIndex
    );
    const ad = pickFromPool(
      [
        { id: "fkd-1", text: `clean. ${beforeStr} -> ${afterStr}, zero locks` },
        { id: "fkd-2", text: `shipped. dropped ${beforeStr} -> ${afterStr}` },
        { id: "fkd-3", text: `B-Tree live on ${cols} (${afterStr})` },
      ],
      usedIds,
      stepIndex
    );
    const chaosLine =
      simulation.writeTaxPct >= 10 || (tableDef && tableDef.avgRowBytes >= 280)
        ? clipLine(`careful: idx +${idxFootprint}, write tax +${simulation.writeTaxPct}%`)
        : stepIndex % 2 === 1
          ? clipLine(`${issue.table} is ${tableDef?.avgRowBytes ?? 200}B/row; watching RAM`)
          : null;
    return {
      scoutLine: clipLine(sc.text),
      architectStartLine: clipLine(ar.text),
      architectDoneLine: clipLine(ad.text),
      scoutReactLine: nextLabel
        ? clipLine(`sheesh, ${beforeStr} -> ${afterStr}. next: ${nextLabel}`)
        : clipLine(`boom, ${beforeStr} -> ${afterStr}. last hot join cleared`),
      chaosLine,
      architectChaosReply: chaosLine
        ? clipLine(`worth it on ${workloadLabel}, P99 down 99%+`)
        : null,
    };
  }

  return {
    scoutLine: clipLine(`${issue.table}.${cols} full-scanning ${rowsStr} (${beforeStr})`),
    architectStartLine: clipLine(`indexing ${issue.table}(${cols}) CONCURRENTLY`),
    architectDoneLine: clipLine(`applied. ${beforeStr} -> ${afterStr}`),
    scoutReactLine: nextLabel ? clipLine(`solid. heading to ${nextLabel}`) : null,
    chaosLine:
      stepIndex % 2 === 1
        ? clipLine(`checking lock budget on ${issue.table} (+${simulation.writeTaxPct}%)`)
        : null,
    architectChaosReply:
      stepIndex % 2 === 1 ? clipLine(`non-blocking DDL only, safe for prod`) : null,
  };
}

export function buildSwarmWrapUp(
  afterHealth: number,
  afterLatencyMs: number,
  writeTaxPct: number,
  fixedCount: number,
  usedIds: Set<string> = new Set()
): {
  architectLine: string;
  followupAgent: "scout" | "chaos";
  followupLine: string;
} {
  if (afterHealth >= 90) {
    const a = pickFromPool(
      [
        { id: "wu-a1", text: `${afterHealth}/100 health. zero sequential scans left` },
        { id: "wu-a2", text: `all ${fixedCount} fixes live. ${formatLatency(afterLatencyMs)} total` },
        { id: "wu-a3", text: `${afterHealth}/100 locked in. zero table locks used` },
      ],
      usedIds
    );
    const fu = pickFromPool(
      [
        { id: "wu-s1", agent: "scout" as const, text: `ship that migration.` },
        {
          id: "wu-c1",
          agent: "chaos" as const,
          text: `fine, ${formatLatency(afterLatencyMs)} is clean. watching +${writeTaxPct}% write tax`,
        },
        {
          id: "wu-s2",
          agent: "scout" as const,
          text: `prod DBA can actually sleep tonight`,
        },
      ],
      usedIds
    );
    return {
      architectLine: clipLine(a.text),
      followupAgent: fu.agent,
      followupLine: clipLine(fu.text),
    };
  }
  return {
    architectLine: clipLine(`wrapped ${fixedCount} fix(es). health now ${afterHealth}/100`),
    followupAgent: "scout",
    followupLine: clipLine(`check remaining warnings when ready`),
  };
}

export function buildMidStressSwarmLines(phase: "start" | "cleared"): {
  beat1?: AgentBeat;
  beat2?: AgentBeat;
} {
  if (phase === "start") {
    return {
      beat1: {
        agent: "chaos",
        table: null,
        column: null,
        text: clipLine(`mid-flight indexing? bold move`),
        mood: "warning",
      },
      beat2: {
        agent: "architect",
        table: null,
        column: null,
        text: clipLine(`zero-lock CONCURRENTLY; watch red packets clear`),
        mood: "fixing",
      },
    };
  }
  return {
    beat1: {
      agent: "chaos",
      table: null,
      column: null,
      text: clipLine(`okay wow P99 just fell off a cliff`),
      mood: "celebrating",
    },
  };
}

export function buildStressDialogue(
  schema: SchemaModel,
  simulation: SimulationResult,
  qps: number,
  p99Ms: number,
  tick: number,
  prevWasCritical: boolean,
  usedIds: Set<string> = new Set()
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

  if (prevWasCritical && p99Ms < 65 && unfixedCritical.length === 0) {
    const firstTable = schema.tables[0]?.name ?? null;
    const cleared = pickFromPool(
      [
        { id: "st-cl-1", text: `traffic just cleared; P99 flatlined at ${p99Str}` },
        { id: "st-cl-2", text: `okay wow P99 just fell off a cliff (${p99Str})` },
      ],
      usedIds,
      tick
    );
    return {
      speaker: "chaos",
      table: firstTable,
      column: null,
      text: clipLine(cleared.text),
      followup: {
        speaker: "scout",
        text: clipLine(`every join riding B-Tree now, zero backlog`),
      },
    };
  }

  if (unfixedCritical.length > 0) {
    const pick = unfixedCritical[Math.floor(tick / 5) % unfixedCritical.length];
    const col = pick.columns[0] ?? "id";
    const line = pickFromPool(
      [
        { id: "st-h1", text: `flooding ${pick.table} at ${qpsStr} QPS; queue backing up` },
        { id: "st-h2", text: `p99 spiking to ${p99Str} on ${pick.table}.${col}` },
        { id: "st-h3", text: `pool sweating on ${pick.table} (${p99Str} tail)` },
        { id: "st-h4", text: `0 FK index on ${pick.table}.${col}? let's watch it melt` },
        { id: "st-h5", text: `${qpsStr} req/s hammering unindexed ${pick.table}` },
      ],
      usedIds,
      tick
    );
    return {
      speaker: "chaos",
      table: pick.table,
      column: col,
      text: clipLine(line.text),
      followup:
        Math.floor(tick / 5) % 2 === 0
          ? {
              speaker: "scout",
              text: clipLine(`offending FK is ${pick.table}.${col}; seq scan eating workers`),
            }
          : undefined,
    };
  }

  const healthyTable =
    schema.tables[tick % Math.max(1, schema.tables.length)]?.name ?? null;
  const calm = pickFromPool(
    [
      { id: "st-ok-1", text: `holding ${qpsStr} QPS cleanly, P99 at ${p99Str}` },
      { id: "st-ok-2", text: `zero backlog at ${qpsStr} req/s (${p99Str})` },
    ],
    usedIds,
    tick
  );
  return {
    speaker: "chaos",
    table: healthyTable,
    column: null,
    text: clipLine(calm.text),
  };
}

// ---------- REACTIVE USER ACTION BUILDERS ----------

export function buildScaleReaction(
  baseRowScale: number,
  schema: SchemaModel,
  simulation: SimulationResult,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2?: AgentBeat } | null {
  const unfixed = simulation.issues.filter((i) => !i.isApplied);
  const hottest = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedLatencyMs ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedLatencyMs ?? 0)
  )[0];
  const scaleStr = formatRowCount(baseRowScale);
  const totalStr = formatLatency(simulation.totalLatencyMs);

  if (baseRowScale >= 1_000_000 && unfixed.length > 0 && hottest) {
    const hLat = formatLatency(simulation.tableMetrics[hottest.name]?.estimatedLatencyMs ?? 1);
    const cLine = pickFromPool(
      [
        { id: "sc-hi-1", text: `cranking to ${scaleStr}? hope you like ${totalStr} timeouts` },
        { id: "sc-hi-2", text: `${scaleStr} rows with ${unfixed.length} traps; bold move` },
        { id: "sc-hi-3", text: `at ${scaleStr} rows, unindexed joins start melting CPU` },
      ],
      usedIds
    );
    const sLine = pickFromPool(
      [
        { id: "sc-hs-1", text: `yup, ${hottest.name} just blew past ${hLat}` },
        { id: "sc-hs-2", text: `${hottest.name} is leading latency at ${hLat}` },
      ],
      usedIds
    );
    return {
      beat1: { agent: "chaos", table: hottest.name, column: null, text: clipLine(cLine.text), mood: "warning" },
      beat2: { agent: "scout", table: hottest.name, column: null, text: clipLine(sLine.text), mood: "scanning" },
    };
  }

  if (baseRowScale <= 10_000 && unfixed.length > 0) {
    const target = hottest?.name ?? schema.tables[0]?.name ?? null;
    const sLine = pickFromPool(
      [
        { id: "sc-lo-1", text: `everything looks fast at ${scaleStr}; that hides prod outages` },
        { id: "sc-lo-2", text: `tiny ${scaleStr} seed masks ${unfixed.length} seq scan trap(s)` },
      ],
      usedIds
    );
    return {
      beat1: { agent: "scout", table: target, column: null, text: clipLine(sLine.text), mood: "scanning" },
    };
  }

  return null;
}

export function buildWorkloadReaction(
  workload: WorkloadProfile,
  schema: SchemaModel,
  simulation: SimulationResult,
  usedIds: Set<string>
): { beat1: AgentBeat } {
  const mostIndexed = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.indexCount ?? 0) -
      (simulation.tableMetrics[a.name]?.indexCount ?? 0)
  )[0];
  const target = mostIndexed?.name ?? schema.tables[0]?.name ?? null;

  if (workload === "write-heavy") {
    const line = pickFromPool(
      [
        { id: "wl-w1", text: `write-heavy: extra idx on ${target ?? "tables"} taxes INSERTs` },
        { id: "wl-w2", text: `20/80 writes; write tax now +${simulation.writeTaxPct}%` },
      ],
      usedIds
    );
    return {
      beat1: { agent: "chaos", table: target, column: null, text: clipLine(line.text), mood: "warning" },
    };
  }

  if (workload === "read-heavy") {
    const line = pickFromPool(
      [
        { id: "wl-r1", text: `read-heavy: composite covering indexes pay off huge` },
        { id: "wl-r2", text: `80/20 reads; B-Tree depth matters most at scale` },
      ],
      usedIds
    );
    return {
      beat1: { agent: "architect", table: target, column: null, text: clipLine(line.text), mood: "fixing" },
    };
  }

  const line = pickFromPool(
    [
      { id: "wl-b1", text: `balanced 50/50 OLTP; weigh read gains vs write tax` },
      { id: "wl-b2", text: `balanced mode: keeping indexes lean on hot tables` },
    ],
    usedIds
  );
  return {
    beat1: { agent: "scout", table: target, column: null, text: clipLine(line.text), mood: "scanning" },
  };
}

export function buildSchemaLoadHuddle(
  schema: SchemaModel,
  simulation: SimulationResult,
  sourceLabel: string | undefined,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2: AgentBeat } {
  const unfixed = simulation.issues.filter((i) => !i.isApplied);
  const worst = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedLatencyMs ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedLatencyMs ?? 0)
  )[0];
  const worstName = worst?.name ?? schema.tables[0]?.name ?? null;
  const worstLat = formatLatency(
    worst ? simulation.tableMetrics[worst.name]?.estimatedLatencyMs ?? 1 : 1
  );
  const tag = sourceLabel ? `${sourceLabel} loaded` : "fresh schema loaded";

  if (simulation.healthScore >= 90 || unfixed.length === 0) {
    return {
      beat1: {
        agent: "scout",
        table: worstName,
        column: null,
        text: clipLine(`${tag}: ${schema.tables.length} tables scanned`),
        mood: "celebrating",
      },
      beat2: {
        agent: "architect",
        table: worstName,
        column: null,
        text: clipLine(`actually super clean; ${simulation.healthScore}/100 out of the gate`),
        mood: "celebrating",
      },
    };
  }

  const sLine = pickFromPool(
    [
      { id: "hl-s1", text: `${tag}: ${schema.tables.length}t, ${unfixed.length} bottlenecks found` },
      { id: "hl-s2", text: `scanned ${schema.tables.length} tables; ${unfixed.length} traps spotted` },
    ],
    usedIds
  );
  const aLine = pickFromPool(
    [
      { id: "hl-a1", text: `worst is ${worstName} (${worstLat}). ready for Swarm Fix` },
      { id: "hl-a2", text: `${worstName} hits ${worstLat}; hit Apply All to patch safely` },
    ],
    usedIds
  );
  return {
    beat1: { agent: "scout", table: worstName, column: null, text: clipLine(sLine.text), mood: "scanning" },
    beat2: { agent: "architect", table: worstName, column: null, text: clipLine(aLine.text), mood: "idle" },
  };
}

export function buildManualFixReaction(
  tableName: string,
  columnName: string,
  savedMs: number,
  usedIds: Set<string>
): AgentBeat {
  const savedText = savedMs >= 5 ? `shaved ${formatLatency(savedMs)}` : "instant B-Tree ready";
  const line = pickFromPool(
    [
      { id: "mf-1", text: `clean manual idx on ${tableName}.${columnName}; ${savedText}` },
      { id: "mf-2", text: `nice surgical fix on ${tableName}.${columnName} (${savedText})` },
      { id: "mf-3", text: `zero-lock index live on ${tableName}.${columnName}` },
    ],
    usedIds
  );
  return {
    agent: "architect",
    table: tableName,
    column: columnName,
    text: clipLine(line.text),
    mood: "celebrating",
  };
}

export function buildResetReaction(
  baselineHealth: number,
  firstTable: string | null,
  usedIds: Set<string>
): AgentBeat {
  const line = pickFromPool(
    [
      { id: "rst-1", text: `resetting to ${baselineHealth}/100 health? my favorite part` },
      { id: "rst-2", text: `back to raw unindexed chaos (${baselineHealth}/100)` },
      { id: "rst-3", text: `wiped virtual indexes; ready to break things again` },
    ],
    usedIds
  );
  return {
    agent: "chaos",
    table: firstTable,
    column: null,
    text: clipLine(line.text),
    mood: "warning",
  };
}

export function buildFileDropHuddle(
  filename: string,
  schema: SchemaModel,
  simulation: SimulationResult,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2: AgentBeat; beat3: AgentBeat } {
  const unfixed = simulation.issues.filter((i) => !i.isApplied);
  const unfixedFks = unfixed.filter((i) => i.type === "UNINDEXED_FK").length;
  const worst = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedLatencyMs ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedLatencyMs ?? 0)
  )[0];
  const worstName = worst?.name ?? schema.tables[0]?.name ?? null;
  const worstLat = formatLatency(
    worst ? simulation.tableMetrics[worst.name]?.estimatedLatencyMs ?? 1 : 1
  );
  const worstRows = formatRowCount(
    worst ? simulation.tableMetrics[worst.name]?.estimatedRows ?? simulation.baseRowScale : simulation.baseRowScale
  );

  const sLine = pickFromPool(
    [
      {
        id: "fd-s1",
        text: `oh nice, ${filename}: ${schema.tables.length} tables, ${unfixedFks} unindexed FKs`,
      },
      {
        id: "fd-s2",
        text: `parsed ${filename} (${schema.tables.length}t, ${unfixed.length} bottlenecks)`,
      },
      {
        id: "fd-s3",
        text: `fresh drop ${filename}: spotted ${unfixedFks} hot FK gap(s)`,
      },
    ],
    usedIds
  );

  if (simulation.healthScore >= 90 || unfixed.length === 0) {
    return {
      beat1: {
        agent: "scout",
        table: worstName,
        column: null,
        text: clipLine(sLine.text),
        mood: "celebrating",
      },
      beat2: {
        agent: "chaos",
        table: worstName,
        column: null,
        text: clipLine(`${simulation.healthScore}/100 already? try cranking scale to 10M`),
        mood: "idle",
      },
      beat3: {
        agent: "architect",
        table: worstName,
        column: null,
        text: clipLine(`clean DDL in ${filename}; ready for stress testing`),
        mood: "celebrating",
      },
    };
  }

  const cLine = pickFromPool(
    [
      { id: "fd-c1", text: `${worstName} is taking ${worstLat} at ${worstRows} rows, oof` },
      { id: "fd-c2", text: `yikes, ${worstName} is wide open (${worstLat} seq scan)` },
      { id: "fd-c3", text: `one spike on ${worstName} and ${worstLat} turns ugly` },
    ],
    usedIds
  );
  const aLine = pickFromPool(
    [
      { id: "fd-a1", text: `queued ${unfixed.length} CONCURRENTLY fix(es). hit Apply All` },
      { id: "fd-a2", text: `fix plan ready for ${worstName} + ${Math.max(0, unfixed.length - 1)} more` },
      { id: "fd-a3", text: `say the word and Swarm patches all ${unfixed.length} traps` },
    ],
    usedIds
  );

  return {
    beat1: { agent: "scout", table: worstName, column: null, text: clipLine(sLine.text), mood: "scanning" },
    beat2: { agent: "chaos", table: worstName, column: null, text: clipLine(cLine.text), mood: "warning" },
    beat3: { agent: "architect", table: worstName, column: null, text: clipLine(aLine.text), mood: "fixing" },
  };
}

export function buildLockAuditorReaction(
  schema: SchemaModel,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2: AgentBeat } {
  const target = schema.tables[0]?.name ?? null;
  const cLine = pickFromPool(
    [
      { id: "la-c1", text: `ACCESS EXCLUSIVE locks stall every read & write in prod` },
      { id: "la-c2", text: `one bad ALTER TABLE can queue 1000s of connections` },
      { id: "la-c3", text: `checking DDL for silent table-rewrite lock outages` },
    ],
    usedIds
  );
  const aLine = pickFromPool(
    [
      { id: "la-a1", text: `always pair CONCURRENTLY, NOT VALID, and lock_timeout` },
      { id: "la-a2", text: `split constraint adds + validate so traffic flows cleanly` },
      { id: "la-a3", text: `non-blocking rewrites keep P99 flat during deploys` },
    ],
    usedIds
  );
  return {
    beat1: { agent: "chaos", table: target, column: null, text: clipLine(cLine.text), mood: "warning" },
    beat2: { agent: "architect", table: target, column: null, text: clipLine(aLine.text), mood: "fixing" },
  };
}

export function buildQueryPlanReaction(
  result: QuerySimulationResult,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2?: AgentBeat } {
  const primary = result.involvedTables[0] ?? null;
  const latStr = formatLatency(result.estimatedTimeMs);
  const buffers = result.totalSharedBuffers.toLocaleString("en-US");

  if (result.scanType === "Seq Scan" || result.status !== "healthy") {
    const line = pickFromPool(
      [
        { id: "qp-bad-1", text: `${result.scanType} reading ${buffers} 8KB pages (${latStr})` },
        { id: "qp-bad-2", text: `${result.scanType} on ${primary ?? "table"} (${buffers} buffers)` },
        { id: "qp-bad-3", text: `cost spike: ${latStr} & ${buffers} pages; open Plan drawer` },
      ],
      usedIds
    );
    const beat2 =
      result.speedupMultiplier > 1.5
        ? {
            agent: "architect" as const,
            table: primary,
            column: null,
            text: clipLine(
              pickFromPool(
                [
                  { id: "qp-sp-1", text: `${result.speedupMultiplier}x faster once indexed (${result.bufferReductionPct}% fewer pages)` },
                  { id: "qp-sp-2", text: `indexing cuts that ${result.speedupMultiplier}x faster post-fix` },
                ],
                usedIds
              ).text
            ),
            mood: "fixing" as const,
          }
        : undefined;
    return {
      beat1: { agent: "scout", table: primary, column: null, text: clipLine(line.text), mood: "warning" },
      beat2,
    };
  }

  const line = pickFromPool(
    [
      { id: "qp-ok-1", text: `clean ${result.scanType}: only ${buffers} pages (${latStr})` },
      { id: "qp-ok-2", text: `fast B-Tree hit (${latStr}), ${buffers} buffers touched` },
      { id: "qp-ok-3", text: `tight index path on ${primary ?? "table"} (${latStr})` },
    ],
    usedIds
  );
  return {
    beat1: { agent: "scout", table: primary, column: null, text: clipLine(line.text), mood: "celebrating" },
  };
}

export function buildIdleMiniDialogue(
  schema: SchemaModel,
  simulation: SimulationResult,
  usedIds: Set<string>
): { beat1: AgentBeat; beat2: AgentBeat } | null {
  const unfixed = simulation.issues.filter((i) => !i.isApplied);
  const redundant = unfixed.find((i) => i.type === "REDUNDANT_INDEX");
  const wide = [...schema.tables].sort((a, b) => b.avgRowBytes - a.avgRowBytes)[0];
  const hottest = [...schema.tables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedLatencyMs ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedLatencyMs ?? 0)
  )[0];
  const t0 = hottest?.name ?? schema.tables[0]?.name ?? null;

  if (unfixed.length === 0 || simulation.healthScore >= 100) {
    const pair = pickFromPool(
      [
        {
          id: "id-100-1",
          a: "architect" as const,
          b: "chaos" as const,
          t1: `${simulation.healthScore}/100 health. prod DBA can actually sleep tonight`,
          t2: `still waiting for you to crank it to 10M tho`,
        },
        {
          id: "id-100-2",
          a: "scout" as const,
          b: "architect" as const,
          t1: `zero seq scans left across ${formatRowCount(simulation.totalEstimatedRows)} rows`,
          t2: `export the CONCURRENTLY script whenever you're ready`,
        },
        {
          id: "id-100-3",
          a: "chaos" as const,
          b: "scout" as const,
          t1: `alright, even max QPS looks boring on ${t0 ?? "these tables"}`,
          t2: `boring in production is literally the goal`,
        },
      ],
      usedIds
    );
    return {
      beat1: { agent: pair.a, table: t0, column: null, text: clipLine(pair.t1), mood: "celebrating" },
      beat2: { agent: pair.b, table: t0, column: null, text: clipLine(pair.t2), mood: "idle" },
    };
  }

  const pairs: Array<{
    id: string;
    a: AgentId;
    b: AgentId;
    table: string | null;
    col: string | null;
    t1: string;
    t2: string;
    m1: AgentMood;
    m2: AgentMood;
  }> = [];

  if (redundant) {
    const reclaimed = redundant.reclaimedMb ? formatSizeMb(redundant.reclaimedMb) : "RAM";
    pairs.push({
      id: "id-red-1",
      a: "scout",
      b: "architect",
      table: redundant.table,
      col: redundant.columns[0] ?? null,
      t1: `yo, ${redundant.table}.${redundant.columns[0]} overlaps a composite`,
      t2: `yup, leftmost-prefix covers it. dropping saves ${reclaimed}`,
      m1: "scanning",
      m2: "fixing",
    });
  }

  if (wide) {
    const wLat = formatLatency(simulation.tableMetrics[wide.name]?.estimatedLatencyMs ?? 1);
    const hasJsonb = wide.columns.some((c) => c.type.toLowerCase().includes("json"));
    pairs.push(
      {
        id: "id-wd-1",
        a: "chaos",
        b: "scout",
        table: wide.name,
        col: null,
        t1: hasJsonb
          ? `${wide.name} stuffing JSONB at ${wide.avgRowBytes}B/row, oof`
          : `${wide.name} at ${wide.avgRowBytes}B/row eats 8KB pages fast`,
        t2: `yup, full scans on ${wide.name} already cost ${wLat}`,
        m1: "warning",
        m2: "scanning",
      },
      {
        id: "id-wt-1",
        a: "chaos",
        b: "architect",
        table: wide.name,
        col: null,
        t1: `write tax at +${simulation.writeTaxPct}% across +${formatSizeMb(simulation.totalIndexMb)} idx`,
        t2: `still way cheaper than ${wLat} seq scans under load`,
        m1: "warning",
        m2: "idle",
      }
    );
  }

  if (hottest && unfixed[0]) {
    const iss = unfixed[0];
    const col = iss.columns[0] ?? "id";
    pairs.push(
      {
        id: "id-hot-1",
        a: "scout",
        b: "chaos",
        table: iss.table,
        col,
        t1: `${iss.table}.${col} hits ${formatLatency(iss.beforeMs)} unindexed`,
        t2: `hit Stress Test and watch that edge light up red`,
        m1: "scanning",
        m2: "warning",
      },
      {
        id: "id-hot-2",
        a: "chaos",
        b: "architect",
        table: iss.table,
        col,
        t1: `${unfixed.length} open traps at ${simulation.healthScore}/100 health`,
        t2: `one Swarm Fix takes us past 90/100 zero-lock`,
        m1: "warning",
        m2: "fixing",
      }
    );
  }

  if (pairs.length === 0) return null;
  const chosen = pickFromPool(pairs, usedIds);
  return {
    beat1: {
      agent: chosen.a,
      table: chosen.table,
      column: chosen.col,
      text: clipLine(chosen.t1),
      mood: chosen.m1,
    },
    beat2: {
      agent: chosen.b,
      table: chosen.table,
      column: chosen.col,
      text: clipLine(chosen.t2),
      mood: chosen.m2,
    },
  };
}

interface AmbientCandidate {
  id: string;
  agent: "scout" | "chaos";
  table: string;
  column: string | null;
  text: string;
}

// 24+ distinct developer-style ambient observations using shuffle-bag queue
export function pickAmbientObservation(
  schema: SchemaModel,
  simulation: SimulationResult,
  usedIds: Set<string>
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
  const wide = [...schema.tables].sort((a, b) => b.avgRowBytes - a.avgRowBytes)[0];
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
      { id: "amb-fk-1", agent: "scout", table: iss.table, column: col, text: `${iss.table}.${col} scanning ${rows} rows per join` },
      { id: "amb-fk-2", agent: "scout", table: iss.table, column: col, text: `missing B-Tree on ${iss.table}.${col} (${formatLatency(iss.beforeMs)})` },
      { id: "amb-fk-3", agent: "chaos", table: iss.table, column: col, text: `one spike on ${iss.table}.${col} will peg CPU` },
      { id: "amb-fk-4", agent: "scout", table: iss.table, column: col, text: `tip: click ${iss.table}.${col} on card to index live` },
      { id: "amb-fk-5", agent: "chaos", table: iss.table, column: col, text: `unindexed FK at ${rows} rows? bold choice` }
    );
  }

  if (composites[0]) {
    const iss = composites[0];
    const cols = iss.columns.join(", ");
    candidates.push(
      { id: "amb-cp-1", agent: "scout", table: iss.table, column: iss.columns[0] ?? null, text: `composite gap on ${iss.table}(${cols})` },
      { id: "amb-cp-2", agent: "scout", table: iss.table, column: iss.columns[0] ?? null, text: `(${cols}) lets Postgres skip in-mem sort` },
      { id: "amb-cp-3", agent: "chaos", table: iss.table, column: iss.columns[0] ?? null, text: `quicksort burning work_mem on ${iss.table}` }
    );
  }

  if (redundants[0]) {
    const iss = redundants[0];
    const col = iss.columns[0] ?? "id";
    candidates.push(
      { id: "amb-rd-1", agent: "scout", table: iss.table, column: col, text: `${iss.table}.${col} shadowed by leftmost-prefix` },
      { id: "amb-rd-2", agent: "chaos", table: iss.table, column: col, text: `double write tax on redundant ${iss.table}.${col}` },
      { id: "amb-rd-3", agent: "scout", table: iss.table, column: col, text: `drop duplicate ${iss.table}.${col} to free RAM` }
    );
  }

  if (wide) {
    const wRows = formatRowCount(simulation.tableMetrics[wide.name]?.estimatedRows ?? 1000);
    const hasJsonb = wide.columns.some((c) => c.type.toLowerCase().includes("json"));
    candidates.push(
      { id: "amb-wd-1", agent: "chaos", table: wide.name, column: null, text: `${wide.name} averages ${wide.avgRowBytes}B/row (${wRows} rows)` },
      { id: "amb-wd-2", agent: "scout", table: wide.name, column: null, text: hasJsonb ? `${wide.name} has JSONB (${wide.avgRowBytes}B); seq scans hurt` : `wide rows on ${wide.name} shrink 8KB page density` },
      { id: "amb-wd-3", agent: "scout", table: wide.name, column: null, text: `${wide.name} holds ${formatSizeMb(simulation.tableMetrics[wide.name]?.estimatedSizeMb ?? 1)} heap` },
      { id: "amb-wd-4", agent: "chaos", table: wide.name, column: null, text: `watch TOAST bloat on ${wide.name} under heavy churn` }
    );
  }

  if (hottest) {
    const hLat = formatLatency(simulation.tableMetrics[hottest.name]?.estimatedLatencyMs ?? 1);
    candidates.push(
      { id: "amb-sc-1", agent: "scout", table: hottest.name, column: null, text: `${totalRowsStr} rows (${heapStr} heap, +${idxStr} idx)` },
      { id: "amb-sc-2", agent: "chaos", table: hottest.name, column: null, text: `write tax +${simulation.writeTaxPct}% on ${simulation.workload} load` },
      { id: "amb-sc-3", agent: "scout", table: hottest.name, column: null, text: `${hottest.name} leads latency at ${hLat}` },
      { id: "amb-sc-4", agent: "chaos", table: hottest.name, column: null, text: `try Stress Test to watch ${hottest.name} back up` },
      { id: "amb-sc-5", agent: "scout", table: hottest.name, column: null, text: `press / on canvas to ask about ${hottest.name}` },
      { id: "amb-sc-6", agent: "chaos", table: hottest.name, column: null, text: `schema health sitting at ${simulation.healthScore}/100` }
    );
  }

  for (const t of schema.tables.slice(0, 3)) {
    const tm = simulation.tableMetrics[t.name];
    if (tm && tm.status === "healthy") {
      candidates.push(
        { id: `amb-ok-${t.name}-1`, agent: "scout", table: t.name, column: null, text: `${t.name} crisp at ${formatLatency(tm.estimatedLatencyMs)}` },
        { id: `amb-ok-${t.name}-2`, agent: "chaos", table: t.name, column: null, text: `${t.name} shrugging off load cleanly` }
      );
    }
  }

  if (unfixed.length === 0 && schema.tables[0]) {
    const t0 = schema.tables[0].name;
    candidates.push(
      { id: "amb-cl-1", agent: "scout", table: t0, column: null, text: `zero seq scans across ${totalRowsStr} rows` },
      { id: "amb-cl-2", agent: "chaos", table: t0, column: null, text: `even peak QPS stays flat on B-Tree` },
      { id: "amb-cl-3", agent: "scout", table: t0, column: null, text: `export migration SQL when ready` }
    );
  }

  if (candidates.length === 0) return null;
  const chosen = pickFromPool(candidates, usedIds);
  return {
    templateId: chosen.id,
    agent: chosen.agent,
    table: chosen.table,
    column: chosen.column,
    text: clipLine(chosen.text),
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
      reply: clipLine(`firing load burst across ${schema.foreignKeys.length} joins`),
    };
  }

  if (/\b(lock|migration|downtime|alter)\b/.test(lower)) {
    return {
      agent: "chaos",
      action: "open_lock_auditor",
      targetTable,
      reply: clipLine(`opening Lock Auditor to check DDL safety`),
    };
  }

  if (/\b(swarm|fix all|optimize all)\b/.test(lower)) {
    const remaining = simulation.issues.filter((i) => !i.isApplied).length;
    return {
      agent: "architect",
      action: "start_swarm",
      targetTable,
      reply: clipLine(
        remaining > 0
          ? `starting Swarm Fix on ${remaining} bottleneck(s)`
          : `already 100% indexed and clean`
      ),
    };
  }

  if (/\b(fix|index|optimize|patch)\b/.test(lower)) {
    if (!targetTable) {
      return {
        agent: "architect",
        action: "inspect",
        targetTable: null,
        reply: clipLine(`hover or name a table to index CONCURRENTLY`),
      };
    }
    if (tableIssues.length > 0) {
      const top = tableIssues[0];
      return {
        agent: "architect",
        action: "fix_table",
        targetTable,
        reply: clipLine(
          `applying ${tableIssues.length} fix(es) on ${targetTable} (${formatLatency(top.beforeMs)} -> ${formatLatency(top.afterMs)})`
        ),
      };
    }
    return {
      agent: "architect",
      action: "fix_table",
      targetTable,
      reply: clipLine(`${targetTable} looks clean; checking leading column`),
    };
  }

  if (!tableDef || !metric) {
    return {
      agent: "scout",
      action: "inspect",
      targetTable: null,
      reply: clipLine(
        `health ${simulation.healthScore}/100 (${formatLatency(simulation.totalLatencyMs)} total)`
      ),
    };
  }

  if (tableIssues.length > 0) {
    const top = tableIssues[0];
    return {
      agent: "scout",
      action: "inspect",
      targetTable,
      reply: clipLine(
        `${targetTable}: ${formatRowCount(metric.estimatedRows)}, ${tableDef.avgRowBytes}B/row, ${formatLatency(metric.estimatedLatencyMs)} (${top.columns[0]})`
      ),
    };
  }

  return {
    agent: "scout",
    action: "inspect",
    targetTable,
    reply: clipLine(
      `${targetTable} clean: ${formatRowCount(metric.estimatedRows)}, ${metric.indexCount} idx, ${formatLatency(metric.estimatedLatencyMs)}`
    ),
  };
}
