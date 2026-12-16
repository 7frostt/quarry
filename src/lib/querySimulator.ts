import {
  calcCompositeSortPenaltyMs,
  calcIndexedLookupMs,
  calcSeqScanMs,
  calcUnindexedJoinMs,
} from "@/lib/costEngine";
import { getHealthStatus } from "@/lib/utils";
import type {
  QueryPlanStep,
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

export function simulateQuery(
  prompt: string,
  schema: SchemaModel,
  simulation: SimulationResult,
  parsedOverride?: ParsedQueryIntent,
  source: "deterministic" | "llm" = "deterministic"
): QuerySimulationResult {
  const trimmed = prompt.trim();
  const lower = trimmed.toLowerCase();

  // 1. Identify primary and joined tables
  let matchedTables: TableDef[] = [];
  if (parsedOverride?.tables && parsedOverride.tables.length > 0) {
    matchedTables = parsedOverride.tables
      .map((name) => schema.tables.find((t) => t.name.toLowerCase() === name.toLowerCase()))
      .filter((t): t is TableDef => Boolean(t));
  }

  if (matchedTables.length === 0) {
    matchedTables = findMatchingTables(trimmed, schema);
  }

  // Fallback to largest/most-bottlenecked table if prompt didn't name a table explicitly
  if (matchedTables.length === 0 && schema.tables.length > 0) {
    const sortedByRows = [...schema.tables].sort(
      (a, b) =>
        (simulation.tableMetrics[b.name]?.estimatedRows ?? 0) -
        (simulation.tableMetrics[a.name]?.estimatedRows ?? 0)
    );
    matchedTables = [sortedByRows[0]];
  }

  // Choose primary table (prefer the highest-row child table when multiple tables match)
  const primaryTable = [...matchedTables].sort(
    (a, b) =>
      (simulation.tableMetrics[b.name]?.estimatedRows ?? 0) -
      (simulation.tableMetrics[a.name]?.estimatedRows ?? 0)
  )[0];

  const primaryMetric = simulation.tableMetrics[primaryTable.name];
  const primaryRows = primaryMetric?.estimatedRows ?? simulation.baseRowScale;
  const activeIndexes = primaryMetric?.activeIndexes ?? primaryTable.indexes;

  // 2. Extract limit, sort column, and filter columns
  const limitMatch = lower.match(/\b(?:top|first|fetch|limit|last|recent)?\s*(\d{1,4})\b/);
  const limit = parsedOverride?.limit ?? (limitMatch ? Number(limitMatch[1]) : 50);

  const hasSortCue = /\b(recent|latest|newest|ordered|sorted|created_at|desc)\b/i.test(lower);
  const sortCol =
    parsedOverride?.sortColumn ??
    (hasSortCue
      ? primaryTable.columns.find((c) => /created_at|updated_at/i.test(c.name))?.name
      : undefined);

  const filterColumns = new Set<string>(parsedOverride?.filterColumns ?? []);

  // Match explicit column names mentioned in prompt
  for (const col of primaryTable.columns) {
    if (new RegExp(`\\b${col.name.toLowerCase()}\\b`).test(lower)) {
      filterColumns.add(col.name);
    }
  }

  // Infer FK filter if another table is mentioned in prompt (e.g., "for a customer", "for an organization", "in a project")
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

  // Infer semantic filter columns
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

  // 3. Evaluate index coverage against activeIndexes (including applied fixes!)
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

  // 4. Generate SQL string
  const whereClauses = filterList.map((col) => {
    if (col === "status") {
      const val = /\bunpaid\b/i.test(lower)
        ? "'unpaid'"
        : /\bopen\b/i.test(lower)
          ? "'open'"
          : "'active'";
      return `${primaryTable.name}.${col} = ${val}`;
    }
    if (col === "email") return `${primaryTable.name}.${col} = $1`;
    return `${primaryTable.name}.${col} = $1`;
  });

  const joinClause =
    joinedParentTables.length > 0 && /\b(with|details|join)\b/i.test(lower)
      ? joinedParentTables
          .map((p) => {
            const fk = schema.foreignKeys.find(
              (f) => f.sourceTable === primaryTable.name && f.targetTable === p.name
            );
            return fk ? `JOIN ${p.name} ON ${p.name}.${fk.targetColumn} = ${primaryTable.name}.${fk.sourceColumn}` : "";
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

  // 5. Build deterministic EXPLAIN ANALYZE plan steps
  const readWeight = simulation.workload === "read-heavy" ? 1.35 : simulation.workload === "write-heavy" ? 0.65 : 1.0;
  const steps: QueryPlanStep[] = [];
  let scanType: QuerySimulationResult["scanType"] = "Seq Scan";
  let estimatedRowsScanned = primaryRows;
  let estimatedTimeMs = calcSeqScanMs(primaryRows, primaryTable.avgRowBytes, readWeight);
  let notes = "";

  if (fullCompositeMatch) {
    scanType = "Index Scan";
    estimatedRowsScanned = Math.min(primaryRows, limit);
    estimatedTimeMs = calcIndexedLookupMs(primaryRows, primaryTable.avgRowBytes);
    steps.push({
      nodeType: "Limit",
      costRange: `0.43..${(estimatedTimeMs * 2.1).toFixed(2)}`,
      rows: limit,
      actualMs: estimatedTimeMs,
      detail: `Limit first ${limit} matching tuples`,
      depth: 0,
      isWarning: false,
    });
    steps.push({
      nodeType: `Index Scan using ${fullCompositeMatch.name}`,
      relation: primaryTable.name,
      costRange: `0.43..${(estimatedTimeMs * 1.9).toFixed(2)}`,
      rows: estimatedRowsScanned,
      actualMs: Math.max(0.3, Math.round((estimatedTimeMs * 0.9) * 10) / 10),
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

    if (needsSort) {
      steps.push({
        nodeType: "Limit",
        costRange: `${(estimatedTimeMs * 3.1).toFixed(2)}..${(estimatedTimeMs * 3.2).toFixed(2)}`,
        rows: limit,
        actualMs: estimatedTimeMs,
        detail: `Top-N heapsort on ${sortCol} DESC`,
        depth: 0,
        isWarning: estimatedTimeMs >= 50,
      });
      steps.push({
        nodeType: "Sort",
        costRange: `${(estimatedTimeMs * 2.9).toFixed(2)}..${(estimatedTimeMs * 3.1).toFixed(2)}`,
        rows: sliceRows,
        actualMs: Math.round(estimatedTimeMs * 0.95 * 10) / 10,
        detail: `Sort Key: ${primaryTable.name}.${sortCol} DESC (Method: top-N heapsort)`,
        depth: 1,
        isWarning: estimatedTimeMs >= 50,
      });
      steps.push({
        nodeType: "Bitmap Heap Scan",
        relation: primaryTable.name,
        costRange: `4.80..${(estimatedTimeMs * 2.1).toFixed(2)}`,
        rows: sliceRows,
        actualMs: Math.round(estimatedTimeMs * 0.65 * 10) / 10,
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
        rows: estimatedRowsScanned,
        actualMs: estimatedTimeMs,
        detail: `Index Cond: (${matchingLeadingIndex.columns[0]})`,
        depth: 0,
        isWarning: false,
      });
      notes = `Uses index "${matchingLeadingIndex.name}" for fast selective lookup.`;
    }
  } else {
    // Full Seq Scan / Unindexed Join
    const isJoin = joinedParentTables.length > 0;
    scanType = isJoin ? "Hash Join" : "Seq Scan";
    estimatedRowsScanned = primaryRows;
    estimatedTimeMs = isJoin
      ? calcUnindexedJoinMs(primaryRows, primaryTable.avgRowBytes, readWeight)
      : calcSeqScanMs(primaryRows, primaryTable.avgRowBytes, readWeight);

    steps.push({
      nodeType: sortCol ? "Limit + Sort (External Merge)" : "Limit",
      costRange: `${(estimatedTimeMs * 11.4).toFixed(0)}..${(estimatedTimeMs * 11.8).toFixed(0)}`,
      rows: Math.min(limit, primaryRows),
      actualMs: estimatedTimeMs,
      detail: sortCol ? `Sort Key: ${primaryTable.name}.${sortCol} DESC` : `LIMIT ${limit}`,
      depth: 0,
      isWarning: estimatedTimeMs >= 50,
    });
    steps.push({
      nodeType: "Parallel Seq Scan",
      relation: primaryTable.name,
      costRange: `0.00..${(estimatedTimeMs * 10.2).toFixed(0)}`,
      rows: primaryRows,
      actualMs: Math.round(estimatedTimeMs * 0.92 * 10) / 10,
      detail:
        whereClauses.length > 0
          ? `Filter: (${whereClauses.join(" AND ")}) - No usable index`
          : `Full table scan across ${primaryRows.toLocaleString("en-US")} rows`,
      depth: 1,
      isWarning: true,
    });
    notes = `Missing index on ${primaryTable.name} (${filterList.join(", ") || "filter columns"}) forces PostgreSQL to sequentially scan all ${primaryRows.toLocaleString("en-US")} rows.`;
  }

  const involvedTables = Array.from(
    new Set([primaryTable.name, ...joinedParentTables.map((t) => t.name)])
  );

  const relatedIssueIds = simulation.issues
    .filter((issue) => !issue.isApplied && involvedTables.includes(issue.table))
    .map((issue) => issue.id);

  return {
    prompt: trimmed,
    sql: generatedSql,
    planSummary: `${scanType} on ${primaryTable.name}`,
    scanType,
    estimatedRowsScanned,
    estimatedTimeMs,
    status: getHealthStatus(estimatedTimeMs),
    involvedTables,
    steps,
    relatedIssueIds,
    source,
    notes,
  };
}
