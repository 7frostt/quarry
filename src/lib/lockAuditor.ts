import { formatLatency, formatRowCount } from "@/lib/utils";

export type PostgresLockLevel =
  | "ACCESS EXCLUSIVE"
  | "SHARE"
  | "SHARE ROW EXCLUSIVE"
  | "SHARE UPDATE EXCLUSIVE"
  | "GUARD";

export interface LockFinding {
  id: string;
  statementIndex: number;
  statement: string;
  lockLevel: PostgresLockLevel;
  severity: "critical" | "high" | "medium";
  title: string;
  impact: string;
  estimatedLockMs: number;
}

export interface LockAuditResult {
  riskScore: number;
  maxLockLevel: PostgresLockLevel | "NONE";
  estimatedTotalLockMs: number;
  findings: LockFinding[];
  rewrittenSql: string;
  hasTimeoutGuards: boolean;
}

function splitSqlStatements(sql: string): string[] {
  const statements: string[] = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === ";" && !inSingle && !inDouble) {
      if (current.trim()) statements.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  if (current.trim()) statements.push(current.trim());
  return statements;
}

export function auditMigrationLocks(sql: string, baseRowScale: number): LockAuditResult {
  const trimmed = sql.trim();
  if (!trimmed) {
    return {
      riskScore: 0,
      maxLockLevel: "NONE",
      estimatedTotalLockMs: 0,
      findings: [],
      rewrittenSql: "",
      hasTimeoutGuards: false,
    };
  }

  const statements = splitSqlStatements(trimmed);
  const findings: LockFinding[] = [];
  const rewrittenLines: string[] = [];

  const hasLockTimeout = /SET\s+(?:LOCAL\s+)?lock_timeout\b/i.test(trimmed);
  const hasStatementTimeout = /SET\s+(?:LOCAL\s+)?statement_timeout\b/i.test(trimmed);
  const hasTimeoutGuards = hasLockTimeout && hasStatementTimeout;

  // Deterministic scale estimates (3x representative hot child table size)
  const effectiveRows = baseRowScale * 3;
  const rewriteMs = Math.max(45, Math.round((effectiveRows / 1_000_000) * 1_650));
  const indexBuildMs = Math.max(30, Math.round((effectiveRows / 1_000_000) * 980));
  const fkScanMs = Math.max(25, Math.round((effectiveRows / 1_000_000) * 740));

  if (!hasTimeoutGuards) {
    findings.push({
      id: "guard:missing-timeouts",
      statementIndex: 0,
      statement: "-- Missing lock_timeout / statement_timeout",
      lockLevel: "GUARD",
      severity: "medium",
      title: "Missing lock_timeout and statement_timeout guards",
      impact:
        "Without SET lock_timeout = '3s', a blocked DDL statement queues behind long-running analytics queries and piles up every subsequent read/write.",
      estimatedLockMs: 0,
    });
  }

  // Only prepend timeouts inside rewritten DDL block if non-concurrent ALTER statements exist
  const needsTransactionGuards = statements.some(
    (st) => /\bALTER\s+TABLE\b/i.test(st) && !/CREATE\s+(?:UNIQUE\s+)?INDEX/i.test(st)
  );
  if (!hasTimeoutGuards && needsTransactionGuards) {
    rewrittenLines.push("SET lock_timeout = '3s';");
    rewrittenLines.push("SET statement_timeout = '30s';");
    rewrittenLines.push("");
  }

  statements.forEach((stmt, idx) => {
    const normalized = stmt.replace(/\s+/g, " ").trim();

    // 1. CREATE INDEX without CONCURRENTLY
    const createIdxMatch = normalized.match(
      /^CREATE\s+(UNIQUE\s+)?INDEX\s+(?!CONCURRENTLY\b)(.+)$/i
    );
    if (createIdxMatch) {
      const uniquePart = createIdxMatch[1] ? "UNIQUE " : "";
      const rest = createIdxMatch[2];
      findings.push({
        id: `lock:idx-${idx}`,
        statementIndex: idx + 1,
        statement: `${normalized};`,
        lockLevel: "SHARE",
        severity: "critical",
        title: "CREATE INDEX without CONCURRENTLY blocks all writes",
        impact: `Acquires a SHARE lock across ~${formatRowCount(effectiveRows)} rows for ~${formatLatency(indexBuildMs)}, stalling every INSERT, UPDATE, and DELETE.`,
        estimatedLockMs: indexBuildMs,
      });
      rewrittenLines.push(`-- Safe online index build (run outside BEGIN/COMMIT)`);
      rewrittenLines.push(`CREATE ${uniquePart}INDEX CONCURRENTLY ${rest};`);
      rewrittenLines.push("");
      return;
    }

    // 2. ALTER TABLE ... ADD COLUMN ... NOT NULL without DEFAULT
    const addNotNullMatch = normalized.match(
      /^ALTER\s+TABLE\s+([a-zA-Z0-9_."]+)\s+ADD\s+(?:COLUMN\s+)?([a-zA-Z0-9_."]+)\s+(.+?)\s+NOT\s+NULL\b(?!.*\bDEFAULT\b)/i
    );
    if (addNotNullMatch) {
      const [, table, col, typeRest] = addNotNullMatch;
      findings.push({
        id: `lock:notnull-${idx}`,
        statementIndex: idx + 1,
        statement: `${normalized};`,
        lockLevel: "ACCESS EXCLUSIVE",
        severity: "critical",
        title: `Adding NOT NULL column ${table}.${col} without DEFAULT`,
        impact: `Acquires an ACCESS EXCLUSIVE lock across ~${formatRowCount(effectiveRows)} rows, blocking all reads and writes unless rolled out as nullable + NOT VALID CHECK.`,
        estimatedLockMs: rewriteMs,
      });
      rewrittenLines.push(`-- Safe 3-step NOT NULL rollout without table lock`);
      rewrittenLines.push(`ALTER TABLE ${table} ADD COLUMN ${col} ${typeRest};`);
      rewrittenLines.push(
        `ALTER TABLE ${table} ADD CONSTRAINT chk_${col}_not_null CHECK (${col} IS NOT NULL) NOT VALID;`
      );
      rewrittenLines.push(
        `-- After backfilling existing rows:\nALTER TABLE ${table} VALIDATE CONSTRAINT chk_${col}_not_null;`
      );
      rewrittenLines.push("");
      return;
    }

    // 3. ALTER TABLE ... ALTER COLUMN ... TYPE ...
    const alterTypeMatch = normalized.match(
      /^ALTER\s+TABLE\s+([a-zA-Z0-9_."]+)\s+ALTER\s+(?:COLUMN\s+)?([a-zA-Z0-9_."]+)\s+(?:SET\s+DATA\s+)?TYPE\s+(.+)$/i
    );
    if (alterTypeMatch) {
      const [, table, col, nextType] = alterTypeMatch;
      findings.push({
        id: `lock:type-${idx}`,
        statementIndex: idx + 1,
        statement: `${normalized};`,
        lockLevel: "ACCESS EXCLUSIVE",
        severity: "critical",
        title: `Column type change on ${table}.${col} rewrites full table`,
        impact: `Rewrites ~${formatRowCount(effectiveRows)} heap tuples under ACCESS EXCLUSIVE (~${formatLatency(rewriteMs)} downtime). Use expand/contract or TEXT + CHECK.`,
        estimatedLockMs: rewriteMs,
      });
      rewrittenLines.push(`-- Safe expand/contract replacement for ${table}.${col} -> ${nextType}`);
      rewrittenLines.push(`ALTER TABLE ${table} ADD COLUMN ${col}_v2 ${nextType};`);
      rewrittenLines.push(
        `-- Dual-write / backfill ${col}_v2, then swap columns under short lock_timeout`
      );
      rewrittenLines.push("");
      return;
    }

    // 4. ADD CONSTRAINT ... FOREIGN KEY without NOT VALID
    const fkMatch = normalized.match(
      /^ALTER\s+TABLE\s+([a-zA-Z0-9_."]+)\s+ADD\s+(?:CONSTRAINT\s+([a-zA-Z0-9_."]+)\s+)?FOREIGN\s+KEY\s*(.+)$/i
    );
    if (fkMatch && !/\bNOT\s+VALID\b/i.test(normalized)) {
      const [, table, rawConstraint, rest] = fkMatch;
      const constraintName = rawConstraint || `fk_${table.replace(/[^a-zA-Z0-9_]/g, "")}_${idx + 1}`;
      findings.push({
        id: `lock:fk-${idx}`,
        statementIndex: idx + 1,
        statement: `${normalized};`,
        lockLevel: "SHARE ROW EXCLUSIVE",
        severity: "high",
        title: `Unbounded FOREIGN KEY validation on ${table}`,
        impact: `Holds SHARE ROW EXCLUSIVE on both tables while validating ~${formatRowCount(effectiveRows)} rows (~${formatLatency(fkScanMs)}). Add NOT VALID then VALIDATE CONSTRAINT.`,
        estimatedLockMs: fkScanMs,
      });
      rewrittenLines.push(`-- Two-phase zero-downtime FK validation`);
      rewrittenLines.push(
        `ALTER TABLE ${table} ADD CONSTRAINT ${constraintName} FOREIGN KEY ${rest} NOT VALID;`
      );
      rewrittenLines.push(`ALTER TABLE ${table} VALIDATE CONSTRAINT ${constraintName};`);
      rewrittenLines.push("");
      return;
    }

    rewrittenLines.push(`${normalized};`);
    rewrittenLines.push("");
  });

  const estimatedTotalLockMs = findings.reduce((sum, f) => sum + f.estimatedLockMs, 0);
  const hasAccessExclusive = findings.some((f) => f.lockLevel === "ACCESS EXCLUSIVE");
  const hasShare = findings.some((f) => f.lockLevel === "SHARE");
  const hasShareRow = findings.some((f) => f.lockLevel === "SHARE ROW EXCLUSIVE");

  const maxLockLevel: LockAuditResult["maxLockLevel"] = hasAccessExclusive
    ? "ACCESS EXCLUSIVE"
    : hasShare
      ? "SHARE"
      : hasShareRow
        ? "SHARE ROW EXCLUSIVE"
        : findings.length > 0
          ? "GUARD"
          : "NONE";

  const penalty = findings.reduce((acc, f) => {
    if (f.severity === "critical") return acc + 36;
    if (f.severity === "high") return acc + 24;
    return acc + 12;
  }, 0);

  return {
    riskScore: Math.min(100, penalty),
    maxLockLevel,
    estimatedTotalLockMs,
    findings,
    rewrittenSql: rewrittenLines.join("\n").trim(),
    hasTimeoutGuards,
  };
}
