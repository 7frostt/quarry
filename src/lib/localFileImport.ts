import { parseSchema } from "@/lib/parser";
import type { SchemaDialect, SchemaModel } from "@/types/schema";

export const ALLOWED_SCHEMA_EXTENSIONS = [".sql", ".prisma", ".ts", ".txt"] as const;
export const MAX_SCHEMA_FILE_BYTES = 2 * 1024 * 1024; // 2 MB

export function formatFileSizeKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

export function hasAllowedSchemaExtension(filename: string): boolean {
  const lower = filename.toLowerCase();
  return ALLOWED_SCHEMA_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function detectDialectFromFilename(filename: string): SchemaDialect | "auto" {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".prisma")) return "prisma";
  if (lower.endsWith(".ts")) return "drizzle";
  if (lower.endsWith(".sql")) return "postgres";
  return "auto";
}

function buildCleanTitle(filename: string): string {
  const base = filename.replace(/\.[^/.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Uploaded Schema";
  return base.replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function readSchemaFileWithFileReader(
  file: File
): Promise<
  | {
      ok: true;
      text: string;
      filename: string;
      fileSizeBytes: number;
      dialectHint: SchemaDialect | "auto";
    }
  | { ok: false; error: string }
> {
  return new Promise((resolve) => {
    if (!hasAllowedSchemaExtension(file.name)) {
      resolve({
        ok: false,
        error: `Unsupported file "${file.name}". Use .sql, .prisma, .ts, or .txt.`,
      });
      return;
    }

    if (file.size === 0) {
      resolve({
        ok: false,
        error: `"${file.name}" is empty.`,
      });
      return;
    }

    if (file.size > MAX_SCHEMA_FILE_BYTES) {
      const mb = (file.size / (1024 * 1024)).toFixed(1);
      resolve({
        ok: false,
        error: `"${file.name}" is ${mb} MB (max 2.0 MB).`,
      });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (!content.trim()) {
        resolve({ ok: false, error: `"${file.name}" contains no readable text.` });
        return;
      }
      resolve({
        ok: true,
        text: content,
        filename: file.name,
        fileSizeBytes: file.size,
        dialectHint: detectDialectFromFilename(file.name),
      });
    };
    reader.onerror = () => {
      resolve({ ok: false, error: `Could not read "${file.name}".` });
    };
    reader.readAsText(file, "UTF-8");
  });
}

export async function importLocalSchemaFile(file: File): Promise<
  | {
      ok: true;
      schema: SchemaModel;
      filename: string;
      fileSizeBytes: number;
      rawText: string;
      dialect: SchemaDialect;
    }
  | {
      ok: false;
      error: string;
      filename: string;
      fileSizeBytes?: number;
      rawText?: string;
      dialect?: SchemaDialect;
    }
> {
  const read = await readSchemaFileWithFileReader(file);
  if (!read.ok) {
    return {
      ok: false,
      error: read.error,
      filename: file.name,
    };
  }

  const title = buildCleanTitle(read.filename);
  const parsed = parseSchema(read.text, read.dialectHint, title);
  if (!parsed.schema || parsed.errors.length > 0) {
    const firstErr = parsed.errors[0]?.message ?? "No valid tables or models detected.";
    return {
      ok: false,
      error: `Failed to parse "${read.filename}": ${firstErr}`,
      filename: read.filename,
      fileSizeBytes: read.fileSizeBytes,
      rawText: read.text,
      dialect: parsed.dialect,
    };
  }

  return {
    ok: true,
    schema: parsed.schema,
    filename: read.filename,
    fileSizeBytes: read.fileSizeBytes,
    rawText: read.text,
    dialect: parsed.dialect,
  };
}
