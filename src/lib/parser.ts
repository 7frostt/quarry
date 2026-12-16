import type {
  ColumnDef,
  ForeignKeyDef,
  IndexDef,
  SchemaDialect,
  SchemaModel,
  TableDef,
} from "@/types/schema";

export interface ParseError {
  line?: number;
  message: string;
}

export interface ParseResult {
  schema: SchemaModel | null;
  errors: ParseError[];
  warnings: string[];
  dialect: SchemaDialect;
}

function cleanIdent(raw: string): string {
  return raw
    .trim()
    .replace(/^["`\[]+|["`\]]+$/g, "")
    .split(".")
    .pop()!
    .replace(/^["`\[]+|["`\]]+$/g, "")
    .trim();
}

function inferRowMultiplier(tableName: string): number {
  const lower = tableName.toLowerCase();
  if (/(audit_?logs?|events?|telemetry|clicks|impressions|metrics|likes|reactions)/.test(lower)) {
    return 10;
  }
  if (/(order_?items|line_?items|comments|messages|notifications|activities|sessions)/.test(lower)) {
    return 6;
  }
  if (/(tasks|tickets|orders|invoices|posts|follows|payments|subscriptions)/.test(lower)) {
    return 3;
  }
  if (/(projects|products|users|members|accounts)/.test(lower)) {
    return 1.5;
  }
  return 1;
}

function estimateColumnBytes(typeStr: string): number {
  const upper = typeStr.toUpperCase();
  if (/JSONB|JSON/.test(upper)) return 280;
  if (/TEXT|BYTEA/.test(upper)) return 160;
  if (/VARCHAR|CHARACTER VARYING|STRING/.test(upper)) {
    const match = upper.match(/\((\d+)\)/);
    if (match) {
      return Math.min(180, Math.max(24, Math.round(Number(match[1]) * 0.45)));
    }
    return 64;
  }
  if (/UUID/.test(upper)) return 16;
  if (/BIGINT|BIGSERIAL|INT8|TIMESTAMPTZ|TIMESTAMP|DATETIME|DOUBLE|FLOAT8|NUMERIC|DECIMAL/.test(upper)) {
    return 8;
  }
  if (/INT|SERIAL|BOOLEAN|BOOL|FLOAT|DATE/.test(upper)) return 4;
  if (/CHAR\((\d+)\)/.test(upper)) {
    const m = upper.match(/CHAR\((\d+)\)/);
    return m ? Number(m[1]) : 8;
  }
  return 24;
}

function finalizeTableStats(table: TableDef): TableDef {
  let bytes = 24; // PostgreSQL HeapTupleHeaderData overhead
  let hasWidePayload = false;

  for (const col of table.columns) {
    bytes += estimateColumnBytes(col.type);
    if (/JSONB|JSON|TEXT|BYTEA/i.test(col.type)) {
      hasWidePayload = true;
    }
  }

  // Sync column.isIndexed with table.indexes leading columns or single-column indexes
  const indexedCols = new Set<string>();
  for (const idx of table.indexes) {
    if (idx.columns.length > 0) {
      indexedCols.add(idx.columns[0].toLowerCase());
    }
  }

  const columns = table.columns.map((col) => ({
    ...col,
    isIndexed: col.isPrimaryKey || col.isUnique || indexedCols.has(col.name.toLowerCase()),
  }));

  return {
    ...table,
    columns,
    rowMultiplier: inferRowMultiplier(table.name),
    avgRowBytes: bytes,
    hasWidePayload,
  };
}

function stripSqlCommentsPreserveLines(sql: string): string {
  let out = "";
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === "\n") {
        inLineComment = false;
        out += "\n";
      }
      continue;
    }

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      } else if (ch === "\n") {
        out += "\n";
      }
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === "-" && next === "-") {
        inLineComment = true;
        i++;
        continue;
      }
      if (ch === "/" && next === "*") {
        inBlockComment = true;
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    }

    out += ch;
  }

  return out;
}

function splitTopLevelCommas(body: string): string[] {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < body.length; i++) {
    const ch = body[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === "(") depth++;
      else if (ch === ")") depth = Math.max(0, depth - 1);
      else if (ch === "," && depth === 0) {
        if (current.trim()) parts.push(current.trim());
        current = "";
        continue;
      }
    }
    current += ch;
  }

  if (current.trim()) parts.push(current.trim());
  return parts;
}

function extractBalancedParens(text: string, openIndex: number): { content: string; endIndex: number } | null {
  if (text[openIndex] !== "(") return null;
  let depth = 0;
  let inSingle = false;
  let inDouble = false;

  for (let i = openIndex; i < text.length; i++) {
    const ch = text[i];
    if (ch === "'" && !inDouble) {
      inSingle = !inSingle;
    } else if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
    } else if (!inSingle && !inDouble) {
      if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth === 0) {
          return {
            content: text.slice(openIndex + 1, i),
            endIndex: i,
          };
        }
      }
    }
  }

  return null;
}

function lineNumberAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index && i < text.length; i++) {
    if (text[i] === "\n") line++;
  }
  return line;
}

function parsePostgresSchema(source: string, schemaName = "Custom SQL Schema"): ParseResult {
  const cleaned = stripSqlCommentsPreserveLines(source);
  const tablesMap = new Map<string, TableDef>();
  const foreignKeys: ForeignKeyDef[] = [];
  const errors: ParseError[] = [];
  const warnings: string[] = [];

  // 1. Parse CREATE TABLE statements
  const createTableRegex = /CREATE\s+(?:TEMP(?:ORARY)?\s+|UNLOGGED\s+)?TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."`\[\]]+)\s*\(/gi;
  let match: RegExpExecArray | null;

  while ((match = createTableRegex.exec(cleaned)) !== null) {
    const tableName = cleanIdent(match[1]);
    const parenOpenIdx = cleaned.indexOf("(", match.index + match[0].length - 1);
    const extracted = extractBalancedParens(cleaned, parenOpenIdx);
    const startLine = lineNumberAt(cleaned, match.index);

    if (!extracted) {
      errors.push({
        line: startLine,
        message: `Unclosed parenthesis in CREATE TABLE ${tableName}.`,
      });
      continue;
    }

    const columns: ColumnDef[] = [];
    const indexes: IndexDef[] = [];
    const tablePkCols: string[] = [];
    const tableUniqueColSets: string[][] = [];

    const items = splitTopLevelCommas(extracted.content);
    for (const item of items) {
      const trimmed = item.trim();
      if (!trimmed) continue;

      // Table-level CONSTRAINT / PRIMARY KEY / UNIQUE / FOREIGN KEY / CHECK
      if (/^(?:CONSTRAINT\s+[^\s]+\s+)?(PRIMARY\s+KEY|UNIQUE|FOREIGN\s+KEY|CHECK|EXCLUDE)\b/i.test(trimmed)) {
        const pkMatch = trimmed.match(/PRIMARY\s+KEY\s*\(([^)]+)\)/i);
        if (pkMatch) {
          const cols = pkMatch[1].split(",").map((c) => cleanIdent(c));
          tablePkCols.push(...cols);
          indexes.push({
            name: `${tableName}_pkey`,
            table: tableName,
            columns: cols,
            unique: true,
            isPrimary: true,
          });
          continue;
        }

        const uniqMatch = trimmed.match(/UNIQUE\s*(?:NULLS\s+(?:NOT\s+)?DISTINCT\s*)?\(([^)]+)\)/i);
        if (uniqMatch) {
          const cols = uniqMatch[1].split(",").map((c) => cleanIdent(c));
          tableUniqueColSets.push(cols);
          indexes.push({
            name: `${tableName}_${cols.join("_")}_key`,
            table: tableName,
            columns: cols,
            unique: true,
          });
          continue;
        }

        const fkMatch = trimmed.match(
          /FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([a-zA-Z0-9_."`\[\]]+)\s*(?:\(([^)]+)\))?/i
        );
        if (fkMatch) {
          const srcCol = cleanIdent(fkMatch[1].split(",")[0]);
          const tgtTable = cleanIdent(fkMatch[2]);
          const tgtCol = fkMatch[3] ? cleanIdent(fkMatch[3].split(",")[0]) : "id";
          const constraintMatch = trimmed.match(/^CONSTRAINT\s+([^\s]+)/i);

          foreignKeys.push({
            id: `fk:${tableName}.${srcCol}->${tgtTable}.${tgtCol}`,
            sourceTable: tableName,
            sourceColumn: srcCol,
            targetTable: tgtTable,
            targetColumn: tgtCol,
            constraintName: constraintMatch ? cleanIdent(constraintMatch[1]) : undefined,
          });
        }
        continue;
      }

      // Column definition: <name> <type ...> [constraints...]
      const colNameMatch = trimmed.match(/^("[^"]+"|`[^`]+`|\[[^\]]+\]|[a-zA-Z_][a-zA-Z0-9_$]*)\s+([\s\S]+)$/);
      if (!colNameMatch) {
        errors.push({
          line: startLine,
          message: `Could not parse column definition "${trimmed.slice(0, 48)}" in table "${tableName}".`,
        });
        continue;
      }

      const colName = cleanIdent(colNameMatch[1]);
      const rest = colNameMatch[2].trim();

      // Split column type from constraint keywords
      const constraintKeywords =
        /\b(PRIMARY\s+KEY|NOT\s+NULL|NULL|UNIQUE|DEFAULT|REFERENCES|CHECK|GENERATED|COLLATE|CONSTRAINT)\b/i;
      const kwMatch = constraintKeywords.exec(rest);
      const rawType = (kwMatch ? rest.slice(0, kwMatch.index) : rest).trim().replace(/\s+/g, " ");
      const colConstraints = kwMatch ? rest.slice(kwMatch.index) : "";

      const isPrimaryKey = /\bPRIMARY\s+KEY\b/i.test(colConstraints);
      const isUnique = /\bUNIQUE\b/i.test(colConstraints);
      const nullable = !/\bNOT\s+NULL\b/i.test(colConstraints) && !isPrimaryKey;

      const defaultMatch = colConstraints.match(/\bDEFAULT\s+([^\s,]+(?:\([^)]*\))?(?:::[a-zA-Z0-9_]+)?)/i);
      const refMatch = colConstraints.match(
        /\bREFERENCES\s+([a-zA-Z0-9_."`\[\]]+)\s*(?:\(([^)]+)\))?/i
      );

      let isForeignKey = false;
      if (refMatch) {
        isForeignKey = true;
        const tgtTable = cleanIdent(refMatch[1]);
        const tgtCol = refMatch[2] ? cleanIdent(refMatch[2]) : "id";
        foreignKeys.push({
          id: `fk:${tableName}.${colName}->${tgtTable}.${tgtCol}`,
          sourceTable: tableName,
          sourceColumn: colName,
          targetTable: tgtTable,
          targetColumn: tgtCol,
        });
      }

      if (isPrimaryKey) {
        indexes.push({
          name: `${tableName}_pkey`,
          table: tableName,
          columns: [colName],
          unique: true,
          isPrimary: true,
        });
      } else if (isUnique) {
        indexes.push({
          name: `${tableName}_${colName}_key`,
          table: tableName,
          columns: [colName],
          unique: true,
        });
      }

      columns.push({
        name: colName,
        type: rawType || "TEXT",
        nullable,
        isPrimaryKey,
        isUnique,
        isForeignKey,
        isIndexed: isPrimaryKey || isUnique,
        defaultValue: defaultMatch ? defaultMatch[1] : undefined,
      });
    }

    // Apply table-level PK / UNIQUE / FK markers to columns
    for (const col of columns) {
      if (tablePkCols.includes(col.name)) {
        col.isPrimaryKey = true;
        col.nullable = false;
        col.isIndexed = true;
      }
      if (tableUniqueColSets.some((set) => set.length === 1 && set[0] === col.name)) {
        col.isUnique = true;
        col.isIndexed = true;
      }
    }

    tablesMap.set(tableName, {
      name: tableName,
      columns,
      indexes,
      rowMultiplier: 1,
      avgRowBytes: 24,
      hasWidePayload: false,
    });

    createTableRegex.lastIndex = extracted.endIndex + 1;
  }

  // 2. Parse standalone ALTER TABLE ... ADD FOREIGN KEY
  const alterFkRegex =
    /ALTER\s+TABLE\s+(?:ONLY\s+)?([a-zA-Z0-9_."`\[\]]+)\s+ADD\s+(?:CONSTRAINT\s+([^\s]+)\s+)?FOREIGN\s+KEY\s*\(([^)]+)\)\s*REFERENCES\s+([a-zA-Z0-9_."`\[\]]+)\s*(?:\(([^)]+)\))?/gi;
  let alterMatch: RegExpExecArray | null;
  while ((alterMatch = alterFkRegex.exec(cleaned)) !== null) {
    const srcTable = cleanIdent(alterMatch[1]);
    const constraintName = alterMatch[2] ? cleanIdent(alterMatch[2]) : undefined;
    const srcCol = cleanIdent(alterMatch[3].split(",")[0]);
    const tgtTable = cleanIdent(alterMatch[4]);
    const tgtCol = alterMatch[5] ? cleanIdent(alterMatch[5].split(",")[0]) : "id";

    foreignKeys.push({
      id: `fk:${srcTable}.${srcCol}->${tgtTable}.${tgtCol}`,
      sourceTable: srcTable,
      sourceColumn: srcCol,
      targetTable: tgtTable,
      targetColumn: tgtCol,
      constraintName,
    });
  }

  // 3. Parse CREATE [UNIQUE] INDEX statements
  const createIndexRegex =
    /CREATE\s+(UNIQUE\s+)?INDEX\s+(?:CONCURRENTLY\s+)?(?:IF\s+NOT\s+EXISTS\s+)?([a-zA-Z0-9_."`\[\]]+)\s+ON\s+(?:ONLY\s+)?([a-zA-Z0-9_."`\[\]]+)\s*(?:USING\s+[a-zA-Z0-9_]+\s*)?\(([^)]+)\)/gi;
  let idxMatch: RegExpExecArray | null;
  while ((idxMatch = createIndexRegex.exec(cleaned)) !== null) {
    const unique = Boolean(idxMatch[1]);
    const indexName = cleanIdent(idxMatch[2]);
    const tableName = cleanIdent(idxMatch[3]);
    const colsRaw = idxMatch[4].split(",").map((part) => {
      const token = part.trim().split(/\s+/)[0];
      return cleanIdent(token);
    });

    const table = tablesMap.get(tableName);
    if (!table) {
      warnings.push(`Index "${indexName}" references unknown table "${tableName}".`);
      continue;
    }

    table.indexes.push({
      name: indexName,
      table: tableName,
      columns: colsRaw.filter(Boolean),
      unique,
    });
  }

  // Sync FK flags onto columns and filter FKs whose target tables exist
  const validFks: ForeignKeyDef[] = [];
  const seenFkIds = new Set<string>();
  for (const fk of foreignKeys) {
    const src = tablesMap.get(fk.sourceTable);
    const tgt = tablesMap.get(fk.targetTable);
    if (src) {
      const col = src.columns.find((c) => c.name === fk.sourceColumn);
      if (col) col.isForeignKey = true;
    }
    if (src && tgt && !seenFkIds.has(fk.id)) {
      seenFkIds.add(fk.id);
      validFks.push(fk);
    } else if (src && !tgt) {
      warnings.push(
        `Foreign key ${fk.sourceTable}.${fk.sourceColumn} references missing table "${fk.targetTable}".`
      );
    }
  }

  if (tablesMap.size === 0 && errors.length === 0) {
    errors.push({
      line: 1,
      message: "No CREATE TABLE statements found. Paste PostgreSQL DDL or Prisma models.",
    });
  }

  const tables = Array.from(tablesMap.values()).map(finalizeTableStats);

  return {
    schema:
      tables.length > 0
        ? {
            name: schemaName,
            dialect: "postgres",
            tables,
            foreignKeys: validFks,
            rawSource: source,
          }
        : null,
    errors,
    warnings,
    dialect: "postgres",
  };
}

function mapPrismaTypeToPg(prismaType: string): string {
  const base = prismaType.replace(/[?\[\]]/g, "");
  switch (base) {
    case "String":
      return "VARCHAR(255)";
    case "Int":
      return "INTEGER";
    case "BigInt":
      return "BIGINT";
    case "Float":
      return "DOUBLE PRECISION";
    case "Decimal":
      return "NUMERIC(12,2)";
    case "Boolean":
      return "BOOLEAN";
    case "DateTime":
      return "TIMESTAMPTZ";
    case "Json":
      return "JSONB";
    case "Bytes":
      return "BYTEA";
    default:
      return base.toUpperCase();
  }
}

function parsePrismaSchema(source: string, schemaName = "Prisma Schema"): ParseResult {
  const errors: ParseError[] = [];
  const warnings: string[] = [];
  const modelMap = new Map<string, { tableName: string; rawBody: string; startLine: number }>();

  // Collect enums so we know enum types are scalar columns, not relations
  const enumNames = new Set<string>();
  const enumRegex = /\benum\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g;
  let enumMatch: RegExpExecArray | null;
  while ((enumMatch = enumRegex.exec(source)) !== null) {
    enumNames.add(enumMatch[1]);
  }

  const modelRegex = /\bmodel\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{/g;
  let match: RegExpExecArray | null;

  while ((match = modelRegex.exec(source)) !== null) {
    const modelName = match[1];
    const startLine = lineNumberAt(source, match.index);
    const openBrace = source.indexOf("{", match.index);
    let depth = 0;
    let closeBrace = -1;

    for (let i = openBrace; i < source.length; i++) {
      if (source[i] === "{") depth++;
      else if (source[i] === "}") {
        depth--;
        if (depth === 0) {
          closeBrace = i;
          break;
        }
      }
    }

    if (closeBrace === -1) {
      errors.push({ line: startLine, message: `Unclosed model block "${modelName}".` });
      continue;
    }

    const body = source.slice(openBrace + 1, closeBrace);
    const mapMatch = body.match(/@@map\s*\(\s*["']([^"']+)["']\s*\)/);
    const tableName = mapMatch ? mapMatch[1] : modelName;
    modelMap.set(modelName, { tableName, rawBody: body, startLine });
    modelRegex.lastIndex = closeBrace + 1;
  }

  if (modelMap.size === 0 && errors.length === 0) {
    errors.push({ line: 1, message: "No Prisma model blocks found." });
    return { schema: null, errors, warnings, dialect: "prisma" };
  }

  const tablesMap = new Map<string, TableDef>();
  const foreignKeys: ForeignKeyDef[] = [];

  for (const [modelName, info] of modelMap.entries()) {
    const lines = info.rawBody.split("\n");
    const columns: ColumnDef[] = [];
    const indexes: IndexDef[] = [];
    const fieldNameToColName = new Map<string, string>();
    const pendingRelations: { targetModel: string; fields: string[]; references: string[] }[] = [];

    for (const rawLine of lines) {
      const line = rawLine.replace(/\/\/.*$/, "").trim();
      if (!line) continue;

      if (line.startsWith("@@")) {
        const idxMatch = line.match(/^@@index\s*\(\s*\[([^\]]+)\]/);
        if (idxMatch) {
          const fields = idxMatch[1]
            .split(",")
            .map((f) => f.trim().replace(/\([^)]*\)/g, ""))
            .filter(Boolean);
          const cols = fields.map((f) => fieldNameToColName.get(f) ?? f);
          indexes.push({
            name: `idx_${info.tableName}_${cols.join("_")}`,
            table: info.tableName,
            columns: cols,
            unique: false,
          });
          continue;
        }

        const uniqMatch = line.match(/^@@unique\s*\(\s*\[([^\]]+)\]/);
        if (uniqMatch) {
          const fields = uniqMatch[1]
            .split(",")
            .map((f) => f.trim().replace(/\([^)]*\)/g, ""))
            .filter(Boolean);
          const cols = fields.map((f) => fieldNameToColName.get(f) ?? f);
          indexes.push({
            name: `${info.tableName}_${cols.join("_")}_key`,
            table: info.tableName,
            columns: cols,
            unique: true,
          });
          continue;
        }

        const idMatch = line.match(/^@@id\s*\(\s*\[([^\]]+)\]/);
        if (idMatch) {
          const fields = idMatch[1]
            .split(",")
            .map((f) => f.trim())
            .filter(Boolean);
          const cols = fields.map((f) => fieldNameToColName.get(f) ?? f);
          indexes.push({
            name: `${info.tableName}_pkey`,
            table: info.tableName,
            columns: cols,
            unique: true,
            isPrimary: true,
          });
          for (const c of columns) {
            if (cols.includes(c.name)) {
              c.isPrimaryKey = true;
              c.nullable = false;
              c.isIndexed = true;
            }
          }
        }
        continue;
      }

      const fieldMatch = line.match(/^([A-Za-z_][A-Za-z0-9_]*)\s+([A-Za-z_][A-Za-z0-9_\[\]?]*)(.*)$/);
      if (!fieldMatch) continue;

      const fieldName = fieldMatch[1];
      const fieldTypeRaw = fieldMatch[2];
      const attrs = fieldMatch[3] || "";
      const baseType = fieldTypeRaw.replace(/[?\[\]]/g, "");

      // Check if this is a relation navigation field
      const relMatch = attrs.match(
        /@relation\s*\(([^)]*fields\s*:\s*\[([^\]]+)\][^)]*references\s*:\s*\[([^\]]+)\][^)]*)\)/
      );
      if (relMatch) {
        const fields = relMatch[2].split(",").map((s) => s.trim()).filter(Boolean);
        const references = relMatch[3].split(",").map((s) => s.trim()).filter(Boolean);
        pendingRelations.push({ targetModel: baseType, fields, references });
        continue;
      }

      if (modelMap.has(baseType) && !enumNames.has(baseType)) {
        // Inverse relation array/optional property, skip as physical column
        continue;
      }

      const colMapMatch = attrs.match(/@map\s*\(\s*["']([^"']+)["']\s*\)/);
      const colName = colMapMatch ? colMapMatch[1] : fieldName;
      fieldNameToColName.set(fieldName, colName);

      const isPrimaryKey = /@id\b/.test(attrs);
      const isUnique = /@unique\b/.test(attrs);
      const nullable = fieldTypeRaw.endsWith("?") && !isPrimaryKey;

      if (isPrimaryKey) {
        indexes.push({
          name: `${info.tableName}_pkey`,
          table: info.tableName,
          columns: [colName],
          unique: true,
          isPrimary: true,
        });
      } else if (isUnique) {
        indexes.push({
          name: `${info.tableName}_${colName}_key`,
          table: info.tableName,
          columns: [colName],
          unique: true,
        });
      }

      columns.push({
        name: colName,
        type: enumNames.has(baseType) ? baseType : mapPrismaTypeToPg(fieldTypeRaw),
        nullable,
        isPrimaryKey,
        isUnique,
        isForeignKey: false,
        isIndexed: isPrimaryKey || isUnique,
      });
    }

    // Resolve relation fields to physical FK columns & target tables
    for (const rel of pendingRelations) {
      const targetInfo = modelMap.get(rel.targetModel);
      if (!targetInfo) {
        warnings.push(`Model "${modelName}" references unknown model "${rel.targetModel}".`);
        continue;
      }
      const srcField = rel.fields[0];
      const tgtField = rel.references[0] ?? "id";
      const srcColName = fieldNameToColName.get(srcField) ?? srcField;
      const colObj = columns.find((c) => c.name === srcColName);
      if (colObj) colObj.isForeignKey = true;

      foreignKeys.push({
        id: `fk:${info.tableName}.${srcColName}->${targetInfo.tableName}.${tgtField}`,
        sourceTable: info.tableName,
        sourceColumn: srcColName,
        targetTable: targetInfo.tableName,
        targetColumn: tgtField,
      });
    }

    tablesMap.set(info.tableName, {
      name: info.tableName,
      columns,
      indexes,
      rowMultiplier: 1,
      avgRowBytes: 24,
      hasWidePayload: false,
    });
  }

  // Also resolve targetColumn @map names if target column had @map
  const resolvedFks = foreignKeys.map((fk) => {
    const tgtTable = tablesMap.get(fk.targetTable);
    if (!tgtTable) return fk;
    const direct = tgtTable.columns.find((c) => c.name === fk.targetColumn);
    if (direct) return fk;
    const pkCol = tgtTable.columns.find((c) => c.isPrimaryKey);
    return pkCol ? { ...fk, targetColumn: pkCol.name } : fk;
  });

  const tables = Array.from(tablesMap.values()).map(finalizeTableStats);

  return {
    schema:
      tables.length > 0
        ? {
            name: schemaName,
            dialect: "prisma",
            tables,
            foreignKeys: resolvedFks,
            rawSource: source,
          }
        : null,
    errors,
    warnings,
    dialect: "prisma",
  };
}

export function parseSchema(
  source: string,
  explicitDialect: SchemaDialect | "auto" = "auto",
  schemaName?: string
): ParseResult {
  try {
    const trimmed = source.trim();
    if (!trimmed) {
      return {
        schema: null,
        errors: [{ line: 1, message: "Schema input is empty. Paste PostgreSQL DDL or Prisma models." }],
        warnings: [],
        dialect: explicitDialect === "auto" ? "postgres" : explicitDialect,
      };
    }

    const detectedDialect: SchemaDialect =
      explicitDialect !== "auto"
        ? explicitDialect
        : /\bmodel\s+[A-Za-z_][A-Za-z0-9_]*\s*\{/.test(trimmed)
          ? "prisma"
          : "postgres";

    if (detectedDialect === "prisma") {
      return parsePrismaSchema(source, schemaName ?? "Custom Prisma Schema");
    }
    return parsePostgresSchema(source, schemaName ?? "Custom SQL Schema");
  } catch (err) {
    return {
      schema: null,
      errors: [
        {
          line: 1,
          message: err instanceof Error ? `Parse error: ${err.message}` : "Unexpected syntax error.",
        },
      ],
      warnings: [],
      dialect: explicitDialect === "auto" ? "postgres" : explicitDialect,
    };
  }
}
