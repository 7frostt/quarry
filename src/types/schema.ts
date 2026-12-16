export type WorkloadProfile = "read-heavy" | "balanced" | "write-heavy";

export type HealthStatus = "healthy" | "warning" | "critical";

export type BottleneckType =
  | "UNINDEXED_FK"
  | "MISSING_COMPOSITE_INDEX"
  | "FULL_TABLE_SCAN"
  | "WRITE_AMPLIFICATION"
  | "MISSING_PRIMARY_KEY";

export type Severity = "critical" | "high" | "medium";

export type SchemaDialect = "postgres" | "prisma";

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
  isApplied: boolean;
}

export interface TableMetrics {
  tableName: string;
  estimatedRows: number;
  estimatedSizeMb: number;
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
  rows: number;
  actualMs: number;
  detail: string;
  depth: number;
  isWarning: boolean;
}

export interface QuerySimulationResult {
  prompt: string;
  sql: string;
  planSummary: string;
  scanType: "Seq Scan" | "Index Scan" | "Index Only Scan" | "Bitmap Heap Scan" | "Hash Join";
  estimatedRowsScanned: number;
  estimatedTimeMs: number;
  status: HealthStatus;
  involvedTables: string[];
  steps: QueryPlanStep[];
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
