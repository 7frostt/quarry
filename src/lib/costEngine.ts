import type {
  BottleneckIssue,
  EdgeMetrics,
  IndexDef,
  SchemaModel,
  SimulationResult,
  TableDef,
  TableMetrics,
  WorkloadProfile,
} from "@/types/schema";
import { formatLatency, formatRowCount, getHealthStatus } from "@/lib/utils";

export const SCALE_STOPS = [1_000, 10_000, 100_000, 1_000_000, 10_000_000] as const;

const WORKLOAD_WEIGHTS: Record<
  WorkloadProfile,
  { readWeight: number; writeWeight: number; maxIndexesBeforeWarn: number }
> = {
  "read-heavy": { readWeight: 1.35, writeWeight: 0.4, maxIndexesBeforeWarn: 6 },
  balanced: { readWeight: 1.0, writeWeight: 1.0, maxIndexesBeforeWarn: 5 },
  "write-heavy": { readWeight: 0.65, writeWeight: 1.75, maxIndexesBeforeWarn: 4 },
};

const HOT_FILTER_COLUMNS = new Set([
  "email",
  "status",
  "slug",
  "sku",
  "handle",
  "category",
  "action",
  "state",
]);

function roundMs(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * O(log2 N) B-Tree lookup latency in milliseconds.
 * ~0.8 ms at 1K rows up to ~6.2 ms at 10M+ rows.
 */
export function calcIndexedLookupMs(rows: number, avgRowBytes: number): number {
  const logDepth = Math.log2(Math.max(100, rows));
  const widthFactor = 1 + Math.min(0.6, avgRowBytes / 900);
  return roundMs(Math.max(0.4, (logDepth * 0.24 - 0.8) * widthFactor));
}

/**
 * O(N) sequential scan latency in milliseconds.
 * ~1.4 ms at 1K rows, ~45 ms at 100K rows, ~480 ms at 1M rows, ~4,800 ms at 10M rows.
 */
export function calcSeqScanMs(rows: number, avgRowBytes: number, readWeight: number): number {
  const widthFactor = Math.max(0.75, Math.min(2.2, avgRowBytes / 180));
  const baseMs = (rows / 1_000_000) * 440 * widthFactor * readWeight;
  return roundMs(Math.max(1.1, baseMs));
}

/**
 * Unindexed foreign-key nested-loop / hash join penalty.
 * Escalates sharply once child rows exceed 50,000.
 */
export function calcUnindexedJoinMs(
  childRows: number,
  avgRowBytes: number,
  readWeight: number
): number {
  const seqMs = calcSeqScanMs(childRows, avgRowBytes, readWeight);
  const joinAmplification = childRows > 50_000 ? 1.38 : 1.05;
  return roundMs(seqMs * joinAmplification);
}

/**
 * Filter + sort on timestamp/status without a composite index.
 * If the leading FK is indexed, PostgreSQL still must fetch heap pages and filesort.
 */
export function calcCompositeSortPenaltyMs(
  rows: number,
  avgRowBytes: number,
  readWeight: number,
  hasLeadingFkIndex: boolean
): number {
  const widthFactor = Math.max(0.8, Math.min(2.0, avgRowBytes / 200));
  if (hasLeadingFkIndex) {
    // Heap fetch + top-N sort across matching tenant/parent slice (~6% of full scan)
    const sliceMs = (rows / 1_000_000) * 42 * widthFactor * readWeight;
    return roundMs(Math.max(1.4, sliceMs));
  }
  return roundMs(calcSeqScanMs(rows, avgRowBytes, readWeight) * 1.25);
}

/**
 * Write amplification cost from maintaining excess B-Tree indexes on INSERT/UPDATE.
 */
export function calcWritePenaltyMs(
  indexCount: number,
  rows: number,
  avgRowBytes: number,
  writeWeight: number
): number {
  const treeHeight = Math.log2(Math.max(1000, rows)) / 20;
  const wideFactor = avgRowBytes > 300 ? 1.25 : 1.0;
  return roundMs(Math.max(2.0, indexCount * 7.5 * treeHeight * writeWeight * wideFactor));
}

function hasLeadingIndex(indexes: IndexDef[], column: string): boolean {
  const target = column.toLowerCase();
  return indexes.some((idx) => idx.columns[0]?.toLowerCase() === target);
}

function hasCompositeIndexCovering(indexes: IndexDef[], cols: string[]): boolean {
  const expected = cols.map((c) => c.toLowerCase());
  return indexes.some((idx) => {
    if (idx.columns.length < expected.length) return false;
    return expected.every((col, i) => idx.columns[i]?.toLowerCase() === col);
  });
}

function estimateIndexSizeMb(rows: number, idx: IndexDef): number {
  // B-Tree page + tuple pointer + key columns (~22B + 14B per column, ~30% fill overhead)
  const bytesPerEntry = (22 + Math.max(1, idx.columns.length) * 14) * 1.3;
  return Math.round(((rows * bytesPerEntry) / (1024 * 1024)) * 10) / 10;
}

function getEffectiveIndexes(
  table: TableDef,
  activeIssues: BottleneckIssue[],
  extraVirtualIndexes: IndexDef[]
): IndexDef[] {
  let result = [...table.indexes];
  for (const extra of extraVirtualIndexes) {
    if (extra.table === table.name && !result.some((i) => i.name === extra.name)) {
      result.push({ ...extra, isVirtual: true });
    }
  }
  for (const issue of activeIssues) {
    if (issue.table !== table.name) continue;
    if (issue.actionKind === "add_index" && issue.fixIndex) {
      if (!result.some((i) => i.name === issue.fixIndex!.name)) {
        result.push({ ...issue.fixIndex, isVirtual: true });
      }
    } else if (issue.actionKind === "add_pk") {
      if (!result.some((i) => i.isPrimary)) {
        result.push({
          name: `${table.name}_pkey`,
          table: table.name,
          columns: ["id"],
          unique: true,
          isPrimary: true,
          isVirtual: true,
        });
      }
    } else if (issue.actionKind === "drop_index" && issue.dropIndexName) {
      result = result.filter((i) => i.name !== issue.dropIndexName);
    }
  }
  return result;
}

function detectRedundantIndexes(
  table: TableDef,
  candidateIndexes: IndexDef[],
  rows: number,
  workload: WorkloadProfile
): BottleneckIssue[] {
  const redundant: BottleneckIssue[] = [];
  const { writeWeight } = WORKLOAD_WEIGHTS[workload];

  for (const idxA of candidateIndexes) {
    if (idxA.isPrimary || idxA.unique || idxA.columns.length === 0) continue;
    const colsA = idxA.columns.map((c) => c.toLowerCase());

    const coveringComposite = candidateIndexes.find((idxB) => {
      if (idxB.name === idxA.name || idxB.columns.length <= idxA.columns.length) return false;
      const colsB = idxB.columns.map((c) => c.toLowerCase());
      return colsA.every((col, pos) => colsB[pos] === col);
    });

    if (coveringComposite) {
      const reclaimedMb = estimateIndexSizeMb(rows, idxA);
      const beforeMs = calcWritePenaltyMs(candidateIndexes.length, rows, table.avgRowBytes, writeWeight);
      const afterMs = calcWritePenaltyMs(
        Math.max(1, candidateIndexes.length - 1),
        rows,
        table.avgRowBytes,
        writeWeight
      );
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const writeTaxDeltaPct = Math.round(4.2 * writeWeight * 10) / 10;

      redundant.push({
        id: `redundant:${table.name}:${idxA.name}`,
        type: "REDUNDANT_INDEX",
        severity: "medium",
        table: table.name,
        columns: idxA.columns,
        title: `Redundant index ${idxA.name} shadowed by ${coveringComposite.name}`,
        explanation: `PostgreSQL leftmost-prefix rules allow ${coveringComposite.name} (${coveringComposite.columns.join(", ")}) to serve (${idxA.columns.join(", ")}) lookups. Dropping ${idxA.name} reclaims ${reclaimedMb.toFixed(1)} MB and cuts write tax by ${writeTaxDeltaPct}%.`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `DROP INDEX CONCURRENTLY IF EXISTS ${idxA.name};`,
        actionKind: "drop_index",
        dropIndexName: idxA.name,
        reclaimedMb,
        writeTaxDeltaPct,
        isApplied: false,
      });
    }
  }

  return redundant;
}

function detectTableIssues(
  table: TableDef,
  schema: SchemaModel,
  baseRowScale: number,
  workload: WorkloadProfile
): BottleneckIssue[] {
  const issues: BottleneckIssue[] = [];
  const rows = Math.round(baseRowScale * table.rowMultiplier);
  const { readWeight, writeWeight, maxIndexesBeforeWarn } = WORKLOAD_WEIGHTS[workload];
  const hasPk = table.columns.some((c) => c.isPrimaryKey);

  // 1. MISSING_PRIMARY_KEY
  if (!hasPk) {
    const beforeMs = calcSeqScanMs(rows, table.avgRowBytes, readWeight);
    const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
    const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
    issues.push({
      id: `pk:${table.name}`,
      type: "MISSING_PRIMARY_KEY",
      severity: "critical",
      table: table.name,
      columns: ["id"],
      title: `Missing primary key on ${table.name}`,
      explanation: `Without a primary key, point lookups, replication, and row updates scan all ${formatRowCount(rows)} rows sequentially.`,
      beforeMs,
      afterMs,
      reductionPct,
      fixSql: `ALTER TABLE ${table.name} ADD COLUMN id BIGSERIAL PRIMARY KEY;`,
      actionKind: "add_pk",
      isApplied: false,
    });
  }

  // 2. UNINDEXED_FK
  const tableFks = schema.foreignKeys.filter((fk) => fk.sourceTable === table.name);
  const unindexedFkCols = new Set<string>();

  for (const fk of tableFks) {
    if (!hasLeadingIndex(table.indexes, fk.sourceColumn)) {
      unindexedFkCols.add(fk.sourceColumn.toLowerCase());
      const beforeMs = calcUnindexedJoinMs(rows, table.avgRowBytes, readWeight);
      const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const idxName = `idx_${table.name}_${fk.sourceColumn}`;

      issues.push({
        id: `fk:${table.name}.${fk.sourceColumn}`,
        type: "UNINDEXED_FK",
        severity: "critical",
        table: table.name,
        columns: [fk.sourceColumn],
        title: `Unindexed FK ${table.name}.${fk.sourceColumn}`,
        explanation: `Joining ${fk.targetTable} to ${table.name} (${formatRowCount(rows)} rows) triggers a full sequential scan because ${fk.sourceColumn} lacks a leading B-Tree index.`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `CREATE INDEX CONCURRENTLY ${idxName} ON ${table.name} (${fk.sourceColumn});`,
        actionKind: "add_index",
        fixIndex: {
          name: idxName,
          table: table.name,
          columns: [fk.sourceColumn],
          unique: false,
          isVirtual: true,
        },
        affectedEdgeId: fk.id,
        isApplied: false,
      });
    }
  }

  // 3. MISSING_COMPOSITE_INDEX
  const colNames = new Set(table.columns.map((c) => c.name.toLowerCase()));
  const timestampCol = table.columns.find((c) =>
    /^(created_at|updated_at|occurred_at|timestamp)$/i.test(c.name)
  )?.name;
  const statusCol = table.columns.find((c) => /^(status|state|visibility)$/i.test(c.name))?.name;

  // Check self/pair join fan-out tables like follows(follower_id, following_id)
  if (tableFks.length >= 2) {
    const fkCols = tableFks.map((fk) => fk.sourceColumn);
    const hasFollowerPair =
      colNames.has("follower_id") && colNames.has("following_id");
    if (hasFollowerPair && !hasCompositeIndexCovering(table.indexes, ["follower_id", "following_id"])) {
      const beforeMs = calcSeqScanMs(rows, table.avgRowBytes, readWeight);
      const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const idxName = `idx_${table.name}_follower_following`;
      issues.push({
        id: `comp:${table.name}:follower_following`,
        type: "MISSING_COMPOSITE_INDEX",
        severity: "high",
        table: table.name,
        columns: ["follower_id", "following_id"],
        title: `Missing composite index on ${table.name} (follower_id, following_id)`,
        explanation: `Feed fan-out lookups scanning ${formatRowCount(rows)} rows require an index-only covering pair on (follower_id, following_id).`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `CREATE INDEX CONCURRENTLY ${idxName} ON ${table.name} (follower_id, following_id);`,
        actionKind: "add_index",
        fixIndex: {
          name: idxName,
          table: table.name,
          columns: ["follower_id", "following_id"],
          unique: false,
          isVirtual: true,
        },
        isApplied: false,
      });
    } else if (fkCols.length === 2 && !timestampCol && !hasCompositeIndexCovering(table.indexes, fkCols)) {
      // Join table like order_items(order_id, product_id)
      const beforeMs = calcCompositeSortPenaltyMs(rows, table.avgRowBytes, readWeight, false);
      const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const idxName = `idx_${table.name}_${fkCols.join("_")}`;
      issues.push({
        id: `comp:${table.name}:${fkCols.join("_")}`,
        type: "MISSING_COMPOSITE_INDEX",
        severity: "high",
        table: table.name,
        columns: fkCols,
        title: `Missing composite index on ${table.name} (${fkCols.join(", ")})`,
        explanation: `Line-item lookups across ${formatRowCount(rows)} rows benefit from a covering composite index on (${fkCols.join(", ")}).`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `CREATE INDEX CONCURRENTLY ${idxName} ON ${table.name} (${fkCols.join(", ")});`,
        actionKind: "add_index",
        fixIndex: {
          name: idxName,
          table: table.name,
          columns: fkCols,
          unique: false,
          isVirtual: true,
        },
        isApplied: false,
      });
    }
  }

  // Tenant/Owner FK + optional status + created_at composite index
  if (tableFks.length > 0 && timestampCol) {
    const primaryFk =
      tableFks.find((fk) =>
        /(organization_id|tenant_id|customer_id|project_id|post_id|author_id|order_id|workspace_id)/i.test(
          fk.sourceColumn
        )
      ) ?? tableFks[0];

    const compCols = statusCol
      ? [primaryFk.sourceColumn, statusCol, timestampCol]
      : [primaryFk.sourceColumn, timestampCol];

    if (!hasCompositeIndexCovering(table.indexes, compCols)) {
      const hasFkIdx = hasLeadingIndex(table.indexes, primaryFk.sourceColumn);
      const beforeMs = calcCompositeSortPenaltyMs(
        rows,
        table.avgRowBytes,
        readWeight,
        hasFkIdx
      );
      const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const idxName = `idx_${table.name}_${compCols.join("_")}`;
      const sqlCols = compCols
        .map((c) => (c === timestampCol ? `${c} DESC` : c))
        .join(", ");

      issues.push({
        id: `comp:${table.name}:${compCols.join("_")}`,
        type: "MISSING_COMPOSITE_INDEX",
        severity: "high",
        table: table.name,
        columns: compCols,
        title: `Missing composite index on ${table.name} (${compCols.join(", ")})`,
        explanation: `Time-ordered queries filtered by ${primaryFk.sourceColumn}${statusCol ? ` and ${statusCol}` : ""} trigger expensive heap sorts across ${formatRowCount(rows)} rows.`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `CREATE INDEX CONCURRENTLY ${idxName} ON ${table.name} (${sqlCols});`,
        actionKind: "add_index",
        fixIndex: {
          name: idxName,
          table: table.name,
          columns: compCols,
          unique: false,
          isVirtual: true,
        },
        isApplied: false,
      });
    }
  }

  // 4. FULL_TABLE_SCAN on unindexed hot filter columns
  for (const col of table.columns) {
    const lower = col.name.toLowerCase();
    if (
      HOT_FILTER_COLUMNS.has(lower) &&
      !col.isPrimaryKey &&
      !col.isUnique &&
      !col.isForeignKey &&
      !hasLeadingIndex(table.indexes, col.name)
    ) {
      // Skip status if a composite index covering status was already suggested and this table has a primary FK
      if (lower === "status" && tableFks.length > 0 && timestampCol) {
        continue;
      }

      const beforeMs = calcSeqScanMs(rows, table.avgRowBytes, readWeight);
      const afterMs = calcIndexedLookupMs(rows, table.avgRowBytes);
      const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);
      const idxName = `idx_${table.name}_${col.name}`;

      issues.push({
        id: `scan:${table.name}.${col.name}`,
        type: "FULL_TABLE_SCAN",
        severity: "high",
        table: table.name,
        columns: [col.name],
        title: `Full table scan on ${table.name}.${col.name}`,
        explanation: `Filtering by ${col.name} scans ${formatRowCount(rows)} rows${table.hasWidePayload ? " (inflated by wide JSONB/TEXT tuples)" : ""} with no leading index.`,
        beforeMs,
        afterMs,
        reductionPct,
        fixSql: `CREATE INDEX CONCURRENTLY ${idxName} ON ${table.name} (${col.name});`,
        actionKind: "add_index",
        fixIndex: {
          name: idxName,
          table: table.name,
          columns: [col.name],
          unique: false,
          isVirtual: true,
        },
        isApplied: false,
      });
    }
  }

  // 5. WRITE_AMPLIFICATION
  const secondaryIndexes = table.indexes.filter((idx) => !idx.isPrimary);
  if (table.indexes.length > maxIndexesBeforeWarn && secondaryIndexes.length > 0) {
    const dropCandidate = secondaryIndexes[secondaryIndexes.length - 1];
    const beforeMs = calcWritePenaltyMs(table.indexes.length, rows, table.avgRowBytes, writeWeight);
    const afterMs = calcWritePenaltyMs(
      Math.max(1, table.indexes.length - 1),
      rows,
      table.avgRowBytes,
      writeWeight
    );
    const reductionPct = Math.max(1, Math.round(((beforeMs - afterMs) / beforeMs) * 1000) / 10);

    issues.push({
      id: `write:${table.name}:${dropCandidate.name}`,
      type: "WRITE_AMPLIFICATION",
      severity: "medium",
      table: table.name,
      columns: dropCandidate.columns,
      title: `Write amplification on ${table.name} (${table.indexes.length} indexes)`,
      explanation: `Maintaining ${table.indexes.length} B-Tree indexes under a ${workload} workload slows INSERT and UPDATE throughput across ${formatRowCount(rows)} rows.`,
      beforeMs,
      afterMs,
      reductionPct,
      fixSql: `DROP INDEX CONCURRENTLY IF EXISTS ${dropCandidate.name};`,
      actionKind: "drop_index",
      dropIndexName: dropCandidate.name,
      isApplied: false,
    });
  }

  return issues;
}

function computeTableLatencyMs(
  table: TableDef,
  activeIndexes: IndexDef[],
  activeIssuesForTable: BottleneckIssue[],
  baseRowScale: number,
  workload: WorkloadProfile
): number {
  const rows = Math.round(baseRowScale * table.rowMultiplier);
  const { readWeight, writeWeight } = WORKLOAD_WEIGHTS[workload];
  const baseLookup = calcIndexedLookupMs(rows, table.avgRowBytes);

  if (activeIssuesForTable.length === 0) {
    // Healthy table: fast B-Tree read + modest write overhead
    const writeBase = workload === "write-heavy" ? Math.max(1.5, activeIndexes.length * 1.4) : 0.4;
    return roundMs(baseLookup + writeBase);
  }

  // Dominant bottleneck drives primary query latency, secondary issues add weighted tail latency
  const sortedLatencies = activeIssuesForTable
    .map((issue) => issue.beforeMs)
    .sort((a, b) => b - a);

  let total = sortedLatencies[0];
  for (let i = 1; i < sortedLatencies.length; i++) {
    total += sortedLatencies[i] * 0.22;
  }

  if (workload === "write-heavy" && activeIndexes.length > 4) {
    total += calcWritePenaltyMs(activeIndexes.length - 3, rows, table.avgRowBytes, writeWeight);
  } else if (table.hasWidePayload && activeIssuesForTable.some((i) => i.severity === "critical")) {
    total *= 1.08 * Math.min(1.2, readWeight);
  }

  return roundMs(Math.max(baseLookup, total));
}

function severityRank(severity: BottleneckIssue["severity"]): number {
  if (severity === "critical") return 0;
  if (severity === "high") return 1;
  return 2;
}

export function runSimulation(
  schema: SchemaModel,
  baseRowScale: number,
  workload: WorkloadProfile,
  appliedFixIds: Set<string>,
  extraVirtualIndexes: IndexDef[] = []
): SimulationResult {
  // 1. Detect baseline issues for every table
  const rawIssues: BottleneckIssue[] = [];
  for (const table of schema.tables) {
    rawIssues.push(...detectTableIssues(table, schema, baseRowScale, workload));
  }

  // Mark applied state on baseline issues so we can also detect newly-overlapping redundant indexes
  const baseAppliedIssues = rawIssues
    .filter((issue) => appliedFixIds.has(issue.id))
    .map((issue) => ({ ...issue, isApplied: true }));

  for (const table of schema.tables) {
    const rows = Math.round(baseRowScale * table.rowMultiplier);
    const indexesBeforeDrop = getEffectiveIndexes(table, baseAppliedIssues, extraVirtualIndexes);
    rawIssues.push(...detectRedundantIndexes(table, indexesBeforeDrop, rows, workload));
  }

  // Mark applied state while keeping stable severity/impact order so cards never jump while scrolling
  const issues = rawIssues
    .map((issue) => ({
      ...issue,
      isApplied: appliedFixIds.has(issue.id),
    }))
    .sort((a, b) => {
      const sevDiff = severityRank(a.severity) - severityRank(b.severity);
      if (sevDiff !== 0) return sevDiff;
      const latDiff = b.beforeMs - a.beforeMs;
      if (latDiff !== 0) return latDiff;
      return a.id.localeCompare(b.id);
    });

  const appliedIssues = issues.filter((i) => i.isApplied);

  // 2. Compute per-table metrics (both baseline and post-fix)
  const tableMetrics: Record<string, TableMetrics> = {};
  let totalEstimatedRows = 0;
  let totalHeapMb = 0;
  let totalIndexMb = 0;
  let totalSecondaryIndexes = 0;
  let totalLatencyMs = 0;
  let baselineTotalLatencyMs = 0;

  for (const table of schema.tables) {
    const rows = Math.round(baseRowScale * table.rowMultiplier);
    totalEstimatedRows += rows;
    const estimatedSizeMb = Math.round(((rows * table.avgRowBytes) / (1024 * 1024)) * 10) / 10;
    totalHeapMb += estimatedSizeMb;

    const tableBaselineIssues = issues.filter(
      (i) => i.table === table.name && i.type !== "REDUNDANT_INDEX"
    );
    const activeIndexes = getEffectiveIndexes(table, appliedIssues, extraVirtualIndexes);
    const indexSizeMb =
      Math.round(
        activeIndexes.reduce((sum, idx) => sum + estimateIndexSizeMb(rows, idx), 0) * 10
      ) / 10;
    totalIndexMb += indexSizeMb;
    totalSecondaryIndexes += activeIndexes.filter((i) => !i.isPrimary).length;

    const tableAllIssues = issues.filter((i) => i.table === table.name);

    // Determine which issues are STILL active after applying virtual indexes
    const remainingIssues = tableAllIssues.filter((issue) => {
      if (issue.isApplied) return false;
      if (issue.type === "UNINDEXED_FK" && issue.columns[0]) {
        if (hasLeadingIndex(activeIndexes, issue.columns[0])) {
          return false;
        }
      }
      if (issue.type === "FULL_TABLE_SCAN" && issue.columns[0]) {
        if (hasLeadingIndex(activeIndexes, issue.columns[0])) {
          return false;
        }
      }
      if (issue.type === "MISSING_COMPOSITE_INDEX") {
        if (hasCompositeIndexCovering(activeIndexes, issue.columns)) {
          return false;
        }
      }
      return true;
    });

    const baselineLatencyMs = computeTableLatencyMs(
      table,
      table.indexes,
      tableBaselineIssues,
      baseRowScale,
      workload
    );
    const estimatedLatencyMs = computeTableLatencyMs(
      table,
      activeIndexes,
      remainingIssues,
      baseRowScale,
      workload
    );

    totalLatencyMs += estimatedLatencyMs;
    baselineTotalLatencyMs += baselineLatencyMs;

    const indexedColumnSet = Array.from(
      new Set([
        ...table.columns.filter((c) => c.isPrimaryKey || c.isUnique).map((c) => c.name),
        ...activeIndexes.map((idx) => idx.columns[0]).filter(Boolean),
      ])
    );

    tableMetrics[table.name] = {
      tableName: table.name,
      estimatedRows: rows,
      estimatedSizeMb,
      indexSizeMb,
      avgRowBytes: table.avgRowBytes,
      indexCount: activeIndexes.length,
      estimatedLatencyMs,
      baselineLatencyMs,
      status: getHealthStatus(estimatedLatencyMs),
      bottleneckCount: remainingIssues.length,
      activeIndexes,
      indexedColumnSet,
    };
  }

  // 3. Compute per-FK edge metrics
  const edgeMetrics: Record<string, EdgeMetrics> = {};
  const { readWeight } = WORKLOAD_WEIGHTS[workload];

  for (const fk of schema.foreignKeys) {
    const srcTable = schema.tables.find((t) => t.name === fk.sourceTable);
    const srcMetric = tableMetrics[fk.sourceTable];
    if (!srcTable || !srcMetric) continue;

    const baselineIndexed = hasLeadingIndex(srcTable.indexes, fk.sourceColumn);
    const currentlyIndexed = hasLeadingIndex(srcMetric.activeIndexes, fk.sourceColumn);
    const wasVirtuallyFixed = !baselineIndexed && currentlyIndexed;

    const joinLatencyMs = currentlyIndexed
      ? calcIndexedLookupMs(srcMetric.estimatedRows, srcTable.avgRowBytes)
      : calcUnindexedJoinMs(srcMetric.estimatedRows, srcTable.avgRowBytes, readWeight);

    const status = getHealthStatus(joinLatencyMs);
    const label = currentlyIndexed
      ? wasVirtuallyFixed
        ? `Index Join · ${formatLatency(joinLatencyMs)}`
        : "Index Join"
      : `Seq Scan Join · ${formatLatency(joinLatencyMs)}`;

    edgeMetrics[fk.id] = {
      edgeId: fk.id,
      isIndexed: currentlyIndexed,
      wasVirtuallyFixed,
      joinLatencyMs,
      status,
      label,
    };
  }

  // 4. Compute Health Score (0-100) deterministically from table latency ratios
  const computeScoreFromLatencies = (latencies: number[]): number => {
    if (latencies.length === 0) return 100;
    let penalty = 0;
    for (const ms of latencies) {
      if (ms > 300) {
        penalty += Math.min(28, 12 + Math.log10(ms / 300) * 14);
      } else if (ms >= 50) {
        penalty += 5 + ((ms - 50) / 250) * 6;
      }
    }
    return Math.max(8, Math.min(100, Math.round(100 - penalty)));
  };

  const healthScore = computeScoreFromLatencies(
    Object.values(tableMetrics).map((m) => m.estimatedLatencyMs)
  );
  const baselineHealthScore = computeScoreFromLatencies(
    Object.values(tableMetrics).map((m) => m.baselineLatencyMs)
  );

  const { writeWeight } = WORKLOAD_WEIGHTS[workload];
  const avgSecondaryPerTable =
    schema.tables.length > 0 ? totalSecondaryIndexes / schema.tables.length : 0;
  const writeTaxPct = Math.round(avgSecondaryPerTable * 5.4 * writeWeight);
  const roundedHeapMb = Math.round(totalHeapMb * 10) / 10;
  const roundedIndexMb = Math.round(totalIndexMb * 10) / 10;
  const indexToHeapRatioPct =
    roundedHeapMb > 0 ? Math.round((roundedIndexMb / roundedHeapMb) * 100) : 0;

  return {
    baseRowScale,
    totalEstimatedRows,
    totalHeapMb: roundedHeapMb,
    totalIndexMb: roundedIndexMb,
    indexToHeapRatioPct,
    writeTaxPct,
    workload,
    healthScore,
    baselineHealthScore,
    totalLatencyMs: roundMs(totalLatencyMs),
    baselineTotalLatencyMs: roundMs(baselineTotalLatencyMs),
    tableMetrics,
    edgeMetrics,
    issues,
    appliedCount: appliedIssues.length,
  };
}

export function generateMigrationSql(
  schema: SchemaModel,
  simulation: SimulationResult
): string {
  const applied = simulation.issues.filter((i) => i.isApplied);
  if (applied.length === 0) return "";

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const lines: string[] = [
    `-- ============================================================================`,
    `-- Quarry PostgreSQL Performance Migration`,
    `-- Schema: ${schema.name}`,
    `-- Generated: ${timestamp}Z`,
    `-- Scale Simulated: ${formatRowCount(simulation.baseRowScale)} base rows (${simulation.workload})`,
    `-- Projected Health Score: ${simulation.baselineHealthScore}/100 -> ${simulation.healthScore}/100`,
    `-- Note: Run outside an explicit BEGIN/COMMIT transaction block for CONCURRENTLY.`,
    `-- ============================================================================`,
    "",
  ];

  for (const issue of applied) {
    lines.push(
      `-- [${issue.severity.toUpperCase()}] ${issue.title} (${formatLatency(issue.beforeMs)} -> ${formatLatency(issue.afterMs)}, -${issue.reductionPct}%)`
    );
    lines.push(issue.fixSql);
    lines.push("");
  }

  return lines.join("\n");
}
