import { generateMigrationSql } from "@/lib/costEngine";
import { formatLatency, formatRowCount, formatSizeMb } from "@/lib/utils";
import type { SchemaModel, SimulationResult } from "@/types/schema";

export function generatePrAuditMarkdown(
  schema: SchemaModel,
  simulation: SimulationResult
): string {
  const applied = simulation.issues.filter((i) => i.isApplied);
  const remaining = simulation.issues.filter((i) => !i.isApplied);
  const migrationSql = generateMigrationSql(schema, simulation);

  const latencySavedPct =
    simulation.baselineTotalLatencyMs > 0
      ? Math.max(
          0,
          Math.round(
            ((simulation.baselineTotalLatencyMs - simulation.totalLatencyMs) /
              simulation.baselineTotalLatencyMs) *
              1000
          ) / 10
        )
      : 0;

  const lines: string[] = [
    `## Quarry Schema & Performance Audit: \`${schema.name}\``,
    ``,
    `| Metric | Baseline | Current |`,
    `| :--- | :--- | :--- |`,
    `| **Schema Health Score** | \`${simulation.baselineHealthScore}/100\` | **\`${simulation.healthScore}/100\`** |`,
    `| **Total Simulated Latency** | \`${formatLatency(simulation.baselineTotalLatencyMs)}\` | **\`${formatLatency(simulation.totalLatencyMs)}\`** (-${latencySavedPct}%) |`,
    `| **Simulated Scale** | ${formatRowCount(simulation.baseRowScale)} base (${formatRowCount(simulation.totalEstimatedRows)} total rows) | Workload: \`${simulation.workload}\` |`,
    `| **Storage & Write Tax** | Heap: \`${formatSizeMb(simulation.totalHeapMb)}\` | Indexes: \`+${formatSizeMb(simulation.totalIndexMb)}\` · Write Tax: \`+${simulation.writeTaxPct}%\` |`,
    ``,
  ];

  if (applied.length > 0) {
    lines.push(`### Resolved Bottlenecks (${applied.length})`);
    for (const issue of applied) {
      lines.push(
        `- **[\`${issue.severity.toUpperCase()}\`] ${issue.title}**: \`${formatLatency(issue.beforeMs)} -> ${formatLatency(issue.afterMs)}\` (-${issue.reductionPct}%)`
      );
    }
    lines.push(``);
  }

  if (remaining.length > 0) {
    lines.push(`### Remaining Warnings (${remaining.length})`);
    for (const issue of remaining.slice(0, 6)) {
      lines.push(
        `- **[\`${issue.severity.toUpperCase()}\`] ${issue.title}** (\`${formatLatency(issue.beforeMs)}\`)`
      );
    }
    lines.push(``);
  }

  if (migrationSql) {
    lines.push(`### Zero-Downtime Migration SQL`);
    lines.push("```sql");
    lines.push(migrationSql.trim());
    lines.push("```");
  }

  return lines.join("\n");
}
