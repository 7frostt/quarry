export type WorkloadProfile = "read-heavy" | "balanced" | "write-heavy";

export type HealthStatus = "healthy" | "warning" | "critical";

export type BottleneckType =
  | "UNINDEXED_FK"
  | "MISSING_COMPOSITE_INDEX"
  | "FULL_TABLE_SCAN"
  | "WRITE_AMPLIFICATION"
  | "MISSING_PRIMARY_KEY"
  | "REDUNDANT_INDEX";

export type Severity = "critical" | "high" | "medium";

export type SchemaDialect = "postgres" | "prisma" | "drizzle";

export interface ColumnDef {
  name: string;
  type: string;
  nullable: boolean;
  isPrimaryKey: boolean;
  isUnique: boolean;
  isForeignKey: boolean;
  isIndexed: boolean;
  defaultValue?: string;
}

export interface ForeignKeyDef {
  id: string;
  sourceTable: string;
  sourceColumn: string;
  targetTable: string;
  targetColumn: string;
  constraintName?: string;
}

export interface IndexDef {
  name: string;
  table: string;
  columns: string[];
  unique: boolean;
  isPrimary?: boolean;
  isVirtual?: boolean;
}

export interface TableDef {
  name: string;
  columns: ColumnDef[];
  indexes: IndexDef[];
  rowMultiplier: number;
  avgRowBytes: number;
  hasWidePayload: boolean;
}

export interface SchemaModel {
  name: string;
  dialect: SchemaDialect;
  tables: TableDef[];
  foreignKeys: ForeignKeyDef[];
  rawSource: string;
}

export type FixActionKind = "add_index" | "add_pk" | "drop_index";

export interface BottleneckIssue {
  id: string;
  type: BottleneckType;
  severity: Severity;
  table: string;
  columns: string[];
  title: string;
  explanation: string;
  beforeMs: number;
  afterMs: number;
  reductionPct: number;
  fixSql: string;
  actionKind: FixActionKind;
  fixIndex?: IndexDef;
  dropIndexName?: string;
  affectedEdgeId?: string;
  reclaimedMb?: number;
  writeTaxDeltaPct?: number;
  isApplied: boolean;
}

export interface TableMetrics {
  tableName: string;
  estimatedRows: number;
  estimatedSizeMb: number;
  indexSizeMb: number;
  avgRowBytes: number;
  indexCount: number;
  estimatedLatencyMs: number;
  baselineLatencyMs: number;
  status: HealthStatus;
  bottleneckCount: number;
  activeIndexes: IndexDef[];
  indexedColumnSet: string[];
}

export interface EdgeMetrics {
  edgeId: string;
  isIndexed: boolean;
  wasVirtuallyFixed: boolean;
  joinLatencyMs: number;
  status: HealthStatus;
  label: string;
}

export interface SimulationResult {
  baseRowScale: number;
  totalEstimatedRows: number;
  totalHeapMb: number;
  totalIndexMb: number;
  indexToHeapRatioPct: number;
  writeTaxPct: number;
  workload: WorkloadProfile;
  healthScore: number;
  baselineHealthScore: number;
  totalLatencyMs: number;
  baselineTotalLatencyMs: number;
  tableMetrics: Record<string, TableMetrics>;
  edgeMetrics: Record<string, EdgeMetrics>;
  issues: BottleneckIssue[];
  appliedCount: number;
}

export interface QueryPlanStep {
  nodeType: string;
  relation?: string;
  costRange: string;
  costPct: number;
  rows: number;
  rowsReturned: number;
  actualMs: number;
  sharedBuffers: number;
  detail: string;
  depth: number;
  isWarning: boolean;
}

export type QueryScanType =
  | "Seq Scan"
  | "Index Scan"
  | "Index Only Scan"
  | "Bitmap Heap Scan"
  | "Hash Join";

export interface QueryPlanSnapshot {
  scanType: QueryScanType;
  estimatedRowsScanned: number;
  rowsReturned: number;
  estimatedTimeMs: number;
  totalSharedBuffers: number;
  status: HealthStatus;
  steps: QueryPlanStep[];
  rawExplainText: string;
  notes: string;
}

export interface QuerySimulationResult {
  prompt: string;
  sql: string;
  planSummary: string;
  scanType: QueryScanType;
  estimatedRowsScanned: number;
  rowsReturned: number;
  estimatedTimeMs: number;
  totalSharedBuffers: number;
  status: HealthStatus;
  involvedTables: string[];
  steps: QueryPlanStep[];
  rawExplainText: string;
  beforePlan: QueryPlanSnapshot;
  afterPlan: QueryPlanSnapshot;
  speedupMultiplier: number;
  bufferReductionPct: number;
  relatedIssueIds: string[];
  source: "deterministic" | "llm";
  notes: string;
}

export interface PresetSchema {
  id: string;
  label: string;
  subtitle: string;
  dialect: SchemaDialect;
  sql: string;
  exampleQueries: string[];
}
