import {
  calcCompositeSortPenaltyMs,
  calcIndexedLookupMs,
  calcSeqScanMs,
  calcUnindexedJoinMs,
} from "@/lib/costEngine";
import { getHealthStatus } from "@/lib/utils";
import type {
  BottleneckIssue,
  IndexDef,
  QueryPlanSnapshot,
  QueryPlanStep,
  QueryScanType,
  QuerySimulationResult,
  SchemaModel,
  SimulationResult,
  TableDef,
} from "@/types/schema";

export interface ParsedQueryIntent {
  sql?: string;
  tables?: string[];
  filterColumns?: string[];
  sortColumn?: string;
  limit?: number;
}

function findMatchingTables(prompt: string, schema: SchemaModel): TableDef[] {
  const lower = prompt.toLowerCase();
  const matched: TableDef[] = [];

  for (const table of schema.tables) {
    const tLower = table.name.toLowerCase();
    const singular = tLower.endsWith("ies")
      ? tLower.slice(0, -3) + "y"
      : tLower.endsWith("s")
        ? tLower.slice(0, -1)
        : tLower;
    const spaced = tLower.replace(/_/g, " ");
    const spacedSingular = singular.replace(/_/g, " ");

    const candidates = [tLower, singular, spaced, spacedSingular];
    if (candidates.some((c) => c.length >= 3 && new RegExp(`\\b${c}\\b`, "i").test(lower))) {
      matched.push(table);
    }
  }

  return matched;
}

function estimateBuffers(rowsScanned: number, avgRowBytes: number, isIndexOnly: boolean): number {
  const bytesPerEntry = isIndexOnly ? 36 : avgRowBytes;
  return Math.max(2, Math.round((rowsScanned * bytesPerEntry) / 8192));
}

function formatRawExplain(steps: QueryPlanStep[], estimatedTimeMs: number, totalBuffers: number): string {
  const lines = steps.map((s) => {
    const indent = "  ".repeat(s.depth);
    const arrow = s.depth > 0 ? "->  " : "";
    const rel = s.relation ? ` on ${s.relation}` : "";
    const main = `${indent}${arrow}${s.nodeType}${rel}  (cost=${s.costRange} rows=${s.rowsReturned}) (actual time=0.04..${s.actualMs.toFixed(1)} rows=${s.rowsReturned} loops=1)`;
    const det = `${indent}      ${s.detail}\n${indent}      Buffers: shared hit=${s.sharedBuffers}`;
    return `${main}\n${det}`;
  });
  lines.push(`Planning Time: 0.42 ms`);
  lines.push(`Execution Time: ${estimatedTimeMs.toFixed(1)} ms`);
  lines.push(`Shared Buffers Read: ${totalBuffers.toLocaleString("en-US")} (8KB pages)`);
  return lines.join("\n");
}

function buildPlanSnapshot(
  primaryTable: TableDef,
  primaryRows: number,
  activeIndexes: IndexDef[],
  filterList: string[],
  whereClauses: string[],
  joinedParentTables: TableDef[],
  sortCol: string | undefined,
  limit: number,
  readWeight: number
): QueryPlanSnapshot {
  const leadingIndexedCols = new Set(
    activeIndexes.map((idx) => idx.columns[0]?.toLowerCase()).filter(Boolean)
  );

  const fullCompositeMatch = activeIndexes.find((idx) => {
    const idxCols = idx.columns.map((c) => c.toLowerCase());
    const needed = [...filterList.map((c) => c.toLowerCase())];
    if (sortCol && !needed.includes(sortCol.toLowerCase())) {
      needed.push(sortCol.toLowerCase());
    }
    if (needed.length === 0) return false;
    return needed.every((col) => idxCols.includes(col)) && leadingIndexedCols.has(idxCols[0]);
  });

  const matchingLeadingIndex = activeIndexes.find((idx) =>
    filterList.some((fc) => fc.toLowerCase() === idx.columns[0]?.toLowerCase())
  );

  const steps: QueryPlanStep[] = [];
  let scanType: QueryScanType = "Seq Scan";
  let estimatedRowsScanned = primaryRows;
  const rowsReturned = Math.min(primaryRows, limit);
  let estimatedTimeMs = calcSeqScanMs(primaryRows, primaryTable.avgRowBytes, readWeight);
  let notes = "";

  if (fullCompositeMatch) {
    scanType = "Index Scan";
    estimatedRowsScanned = rowsReturned;
    estimatedTimeMs = calcIndexedLookupMs(primaryRows, primaryTable.avgRowBytes);
    const leafBuffers = estimateBuffers(estimatedRowsScanned, primaryTable.avgRowBytes, true);
    const rootBuffers = leafBuffers + 3;

    steps.push({
      nodeType: "Limit",
      costRange: `0.43..${(estimatedTimeMs * 2.1).toFixed(2)}`,
      costPct: 100,
      rows: rowsReturned,
      rowsReturned,
      actualMs: estimatedTimeMs,
      sharedBuffers: rootBuffers,
      detail: `Limit first ${limit} matching tuples`,
      depth: 0,
      isWarning: false,
    });
    steps.push({
      nodeType: `Index Scan using ${fullCompositeMatch.name}`,
      relation: primaryTable.name,
      costRange: `0.43..${(estimatedTimeMs * 1.9).toFixed(2)}`,
      costPct: 92,
      rows: estimatedRowsScanned,
      rowsReturned,
      actualMs: Math.max(0.3, Math.round(estimatedTimeMs * 0.9 * 10) / 10),
      sharedBuffers: leafBuffers,
      detail: `Index Cond: (${filterList.join(", ") || fullCompositeMatch.columns.join(", ")})`,
      depth: 1,
      isWarning: false,
    });
    notes = `Covered efficiently by B-Tree index "${fullCompositeMatch.name}".`;
  } else if (matchingLeadingIndex) {
    const needsSort = Boolean(sortCol && !matchingLeadingIndex.columns.includes(sortCol));
    const sliceRows = Math.max(limit, Math.min(primaryRows, Math.round(primaryRows * 0.015)));
    estimatedRowsScanned = sliceRows;
    estimatedTimeMs = needsSort
      ? calcCompositeSortPenaltyMs(primaryRows, primaryTable.avgRowBytes, readWeight, true)
      : calcIndexedLookupMs(primaryRows, primaryTable.avgRowBytes);

    scanType = needsSort ? "Bitmap Heap Scan" : "Index Scan";
    const heapBuffers = estimateBuffers(sliceRows, primaryTable.avgRowBytes, false);

    if (needsSort) {
      steps.push({
        nodeType: "Limit",
        costRange: `${(estimatedTimeMs * 3.1).toFixed(2)}..${(estimatedTimeMs * 3.2).toFixed(2)}`,
        costPct: 100,
        rows: rowsReturned,
        rowsReturned,
        actualMs: estimatedTimeMs,
        sharedBuffers: heapBuffers + 4,
        detail: `Top-N heapsort on ${sortCol} DESC`,
        depth: 0,
        isWarning: estimatedTimeMs >= 50,
      });
      steps.push({
        nodeType: "Sort",
        costRange: `${(estimatedTimeMs * 2.9).toFixed(2)}..${(estimatedTimeMs * 3.1).toFixed(2)}`,
        costPct: 94,
        rows: sliceRows,
        rowsReturned,
        actualMs: Math.round(estimatedTimeMs * 0.95 * 10) / 10,
        sharedBuffers: heapBuffers + 2,
        detail: `Sort Key: ${primaryTable.name}.${sortCol} DESC (Method: top-N heapsort)`,
        depth: 1,
        isWarning: estimatedTimeMs >= 50,
      });
      steps.push({
        nodeType: "Bitmap Heap Scan",
        relation: primaryTable.name,
        costRange: `4.80..${(estimatedTimeMs * 2.1).toFixed(2)}`,
        costPct: 68,
        rows: sliceRows,
        rowsReturned: sliceRows,
        actualMs: Math.round(estimatedTimeMs * 0.65 * 10) / 10,
        sharedBuffers: heapBuffers,
        detail: `Recheck Cond: (${matchingLeadingIndex.columns[0]}) via ${matchingLeadingIndex.name}`,
        depth: 2,
        isWarning: false,
      });
      notes = `Leading index "${matchingLeadingIndex.name}" avoids a full table scan, but sorting by ${sortCol} still forces a heap sort. Add a composite index for < 5ms execution.`;
    } else {
      steps.push({
        nodeType: `Index Scan using ${matchingLeadingIndex.name}`,
        relation: primaryTable.name,
        costRange: `0.43..${(estimatedTimeMs * 2.4).toFixed(2)}`,
        costPct: 100,
        rows: estimatedRowsScanned,
        rowsReturned,
        actualMs: estimatedTimeMs,
        sharedBuffers: estimateBuffers(estimatedRowsScanned, primaryTable.avgRowBytes, true),
        detail: `Index Cond: (${matchingLeadingIndex.columns[0]})`,
        depth: 0,
        isWarning: false,
      });
      notes = `Uses index "${matchingLeadingIndex.name}" for fast selective lookup.`;
    }
  } else {
    const isJoin = joinedParentTables.length > 0;
    scanType = isJoin ? "Hash Join" : "Seq Scan";
    estimatedRowsScanned = primaryRows;
    estimatedTimeMs = isJoin
      ? calcUnindexedJoinMs(primaryRows, primaryTable.avgRowBytes, readWeight)
      : calcSeqScanMs(primaryRows, primaryTable.avgRowBytes, readWeight);
    const seqBuffers = estimateBuffers(primaryRows, primaryTable.avgRowBytes, false);

    steps.push({
      nodeType: sortCol ? "Limit + Sort (External Merge)" : "Limit",
      costRange: `${(estimatedTimeMs * 11.4).toFixed(0)}..${(estimatedTimeMs * 11.8).toFixed(0)}`,
      costPct: 100,
      rows: rowsReturned,
      rowsReturned,
      actualMs: estimatedTimeMs,
      sharedBuffers: seqBuffers + 12,
      detail: sortCol ? `Sort Key: ${primaryTable.name}.${sortCol} DESC` : `LIMIT ${limit}`,
      depth: 0,
      isWarning: estimatedTimeMs >= 50,
    });
    steps.push({
      nodeType: "Parallel Seq Scan",
      relation: primaryTable.name,
      costRange: `0.00..${(estimatedTimeMs * 10.2).toFixed(0)}`,
      costPct: 92,
      rows: primaryRows,
      rowsReturned: Math.max(rowsReturned, Math.round(primaryRows * 0.02)),
      actualMs: Math.round(estimatedTimeMs * 0.92 * 10) / 10,
      sharedBuffers: seqBuffers,
      detail:
        whereClauses.length > 0
          ? `Filter: (${whereClauses.join(" AND ")}) - No usable index`
          : `Full table scan across ${primaryRows.toLocaleString("en-US")} rows`,
      depth: 1,
      isWarning: true,
    });
    notes = `Missing index on ${primaryTable.name} (${filterList.join(", ") || "filter columns"}) forces PostgreSQL to sequentially scan all ${primaryRows.toLocaleString("en-US")} rows.`;
  }

  const totalSharedBuffers = steps[0]?.sharedBuffers ?? 4;

  return {
    scanType,
    estimatedRowsScanned,
    rowsReturned,
    estimatedTimeMs,
    totalSharedBuffers,
    status: getHealthStatus(estimatedTimeMs),
    steps,
    rawExplainText: formatRawExplain(steps, estimatedTimeMs, totalSharedBuffers),
    notes,
  };
}

export function buildBottleneckQueryPrompt(issue: BottleneckIssue): string {
  const cols = issue.columns.join(" and ");
  if (issue.type === "UNINDEXED_FK") {
    return `Fetch 50 most recent ${issue.table} filtered by ${cols}`;
  }
  if (issue.type === "MISSING_COMPOSITE_INDEX") {
    return `Fetch 50 most recent ${issue.table} filtered by ${cols} sorted by created_at`;
  }
  if (issue.type === "FULL_TABLE_SCAN") {
    return `Find ${issue.table} filtered by ${cols}`;
  }
  return `Query ${issue.table} by ${cols}`;
}

export function simulateQuery(
  prompt: string,
  schema: SchemaModel,
  simulation: SimulationResult,
  parsedOverride?: ParsedQueryIntent,
  source: "deterministic" | "llm" = "deterministic"
): QuerySimulationResult {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  let matchedTables: TableDef[] = [];
  if (parsedOverride?.tables && parsedOverride.tables.length > 0) {
    matchedTables = parsedOverride.tables
      .map((name) => schema.tables.find((t) => t.name.toLowerCase() === name.toLowerCase()))
      .filter((t): t is TableDef => Boolean(t));
  }

  if (matchedTables.length === 0) {
    matchedTables = findMatchingTables(trimmed, schema);
  }

  if (matchedTables.length === 0 && schema.tables.length > 0) {
    const sortedByRows = [...schema.tables].sort(
      (a, b) =>
        (simulation.tableMetrics[b.name]?.estimatedRows ?? 0) -
        (simulation.tableMetrics[a.name]?.estimatedRows ?? 0)
    );
    matchedTables = [sortedByRows[0]];
  }

  const primaryTable = [...matchedTables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedRows ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedRows ?? 0)
  )[0];

  const primaryMetric = simulation.tableMetrics[primaryTable.name];
  const primaryRows = primaryMetric?.estimatedRows ?? simulation.baseRowScale;
  const activeIndexes = primaryMetric?.activeIndexes ?? primaryTable.indexes;

  const limitMatch = lower.match(/\b(?:top|first|fetch|limit|last|recent)?\s*(\d{1,4})\b/);
  const limit = parsedOverride?.limit ?? (limitMatch ? Number(limitMatch[1]) : 50);

  const hasSortCue = /\b(recent|latest|newest|ordered|sorted|created_at|desc)\b/i.test(lower);
  const sortCol =
    parsedOverride?.sortColumn ??
    (hasSortCue
      ? primaryTable.columns.find((c) => /created_at|updated_at/i.test(c.name))?.name
      : undefined);

  const filterColumns = new Set<string>(parsedOverride?.filterColumns ?? []);

  for (const col of primaryTable.columns) {
    if (new RegExp(`\\b${col.name.toLowerCase()}\\b`).test(lower)) {
      filterColumns.add(col.name);
    }
  }

  const joinedParentTables: TableDef[] = [];
  for (const fk of schema.foreignKeys) {
    if (fk.sourceTable === primaryTable.name) {
      const parent = schema.tables.find((t) => t.name === fk.targetTable);
      if (parent && matchedTables.some((m) => m.name === parent.name)) {
        filterColumns.add(fk.sourceColumn);
        joinedParentTables.push(parent);
      }
    }
  }

  if (/\b(unpaid|paid|pending|open|active|completed|failed|cancelled)\b/i.test(lower)) {
    const statusCol = primaryTable.columns.find((c) => /^(status|state|visibility)$/i.test(c.name));
    if (statusCol) filterColumns.add(statusCol.name);
  }
  if (/\b(email|user@)\b/i.test(lower)) {
    const emailCol = primaryTable.columns.find((c) => /email/i.test(c.name));
    if (emailCol) filterColumns.add(emailCol.name);
  }
  if (/\b(slug|sku|handle)\b/i.test(lower)) {
    const keyCol = primaryTable.columns.find((c) => /^(slug|sku|handle)$/i.test(c.name));
    if (keyCol) filterColumns.add(keyCol.name);
  }
  if (/\b(fan-?out|follower|following)\b/i.test(lower)) {
    for (const c of primaryTable.columns) {
      if (/(follower_id|following_id)/.test(c.name)) filterColumns.add(c.name);
    }
  }

  const filterList = Array.from(filterColumns);
  const whereClauses = filterList.map((col) => {
    if (col === "status") {
      const val = /\bunpaid\b/i.test(lower)
        ? "'unpaid'"
        : /\bopen\b/i.test(lower)
          ? "'open'"
          : "'active'";
      return `${primaryTable.name}.${col} = ${val}`;
    }
    return `${primaryTable.name}.${col} = $1`;
  });

  const joinClause =
    joinedParentTables.length > 0 && /\b(with|details|join)\b/i.test(lower)
      ? joinedParentTables
          .map((p) => {
            const fk = schema.foreignKeys.find(
              (f) => f.sourceTable === primaryTable.name && f.targetTable === p.name
            );
            return fk
              ? `JOIN ${p.name} ON ${p.name}.${fk.targetColumn} = ${primaryTable.name}.${fk.sourceColumn}`
              : "";
          })
          .filter(Boolean)
          .join("\n")
      : "";

  const generatedSql =
    parsedOverride?.sql ??
    [
      `SELECT ${primaryTable.name}.*`,
      `FROM ${primaryTable.name}`,
      joinClause || null,
      whereClauses.length > 0 ? `WHERE ${whereClauses.join(" AND ")}` : null,
      sortCol ? `ORDER BY ${primaryTable.name}.${sortCol} DESC` : null,
      `LIMIT ${limit};`,
    ]
      .filter(Boolean)
      .join("\n");

  const readWeight =
    simulation.workload === "read-heavy"
      ? 1.35
      : simulation.workload === "write-heavy"
        ? 0.65
        : 1.0;

  // Current active plan snapshot
  const currentPlan = buildPlanSnapshot(
    primaryTable,
    primaryRows,
    activeIndexes,
    filterList,
    whereClauses,
    joinedParentTables,
    sortCol,
    limit,
    readWeight
  );

  // Baseline (Before Fix) plan snapshot using original schema indexes
  const beforePlan = buildPlanSnapshot(
    primaryTable,
    primaryRows,
    primaryTable.indexes,
    filterList,
    whereClauses,
    joinedParentTables,
    sortCol,
    limit,
    readWeight
  );

  const involvedTables = Array.from(
    new Set([primaryTable.name, ...joinedParentTables.map((t) => t.name)])
  );

  // Post-Fix (After Fix) plan snapshot applying all recommended indexes for involved tables
  const fixCols = Array.from(new Set([...filterList, ...(sortCol ? [sortCol] : [])]));
  const simulatedIdealIndexes: IndexDef[] = [
    ...activeIndexes,
    ...simulation.issues
      .filter(
        (i) =>
          !i.isApplied &&
          involvedTables.includes(i.table) &&
          i.actionKind === "add_index" &&
          i.fixIndex
      )
      .map((i) => i.fixIndex!),
    ...(fixCols.length > 0
      ? [
          {
            name: `idx_${primaryTable.name}_${fixCols.join("_")}`,
            table: primaryTable.name,
            columns: fixCols,
            unique: false,
            isVirtual: true,
          },
        ]
      : []),
  ];

  const afterPlan = buildPlanSnapshot(
    primaryTable,
    primaryRows,
    simulatedIdealIndexes,
    filterList,
    whereClauses,
    joinedParentTables,
    sortCol,
    limit,
    readWeight
  );

  const relatedIssueIds = simulation.issues
    .filter(
      (issue) =>
        !issue.isApplied &&
        involvedTables.includes(issue.table) &&
        issue.type !== "REDUNDANT_INDEX"
    )
    .map((issue) => issue.id);

  const speedupMultiplier =
    afterPlan.estimatedTimeMs > 0
      ? Math.max(1, Math.round((beforePlan.estimatedTimeMs / afterPlan.estimatedTimeMs) * 10) / 10)
      : 1;

  const bufferReductionPct =
    beforePlan.totalSharedBuffers > 0
      ? Math.max(
          0,
          Math.round(
            ((beforePlan.totalSharedBuffers - afterPlan.totalSharedBuffers) /
              beforePlan.totalSharedBuffers) *
              1000
          ) / 10
        )
      : 0;

  return {
    prompt: trimmed,
    sql: generatedSql,
    planSummary: `${currentPlan.scanType} on ${primaryTable.name}`,
    scanType: currentPlan.scanType,
    estimatedRowsScanned: currentPlan.estimatedRowsScanned,
    rowsReturned: currentPlan.rowsReturned,
    estimatedTimeMs: currentPlan.estimatedTimeMs,
    totalSharedBuffers: currentPlan.totalSharedBuffers,
    status: currentPlan.status,
    involvedTables,
    steps: currentPlan.steps,
    rawExplainText: currentPlan.rawExplainText,
    beforePlan,
    afterPlan,
    speedupMultiplier,
    bufferReductionPct,
    relatedIssueIds,
    source,
    notes: currentPlan.notes,
  };
}
