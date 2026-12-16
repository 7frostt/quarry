import LZString from "lz-string";
import type { IndexDef, SchemaDialect, WorkloadProfile } from "@/types/schema";

export interface ShareableStudioState {
  v: 2;
  source: string;
  schemaName: string;
  dialect: SchemaDialect;
  baseRowScale: number;
  workload: WorkloadProfile;
  appliedFixIds: string[];
  customIndexes: IndexDef[];
  presetId?: string;
}

export function encodeShareHash(state: ShareableStudioState): string {
  const json = JSON.stringify(state);
  const compressed = LZString.compressToEncodedURIComponent(json);
  return `#q=${compressed}`;
}

export function decodeShareHash(hash: string): ShareableStudioState | null {
  try {
    const clean = hash.startsWith("#") ? hash.slice(1) : hash;
    if (!clean.startsWith("q=")) return null;
    const payload = clean.slice(2);
    if (!payload) return null;
    const rawJson = LZString.decompressFromEncodedURIComponent(payload);
    if (!rawJson) return null;
    const parsed = JSON.parse(rawJson) as Partial<ShareableStudioState>;
    if (
      parsed &&
      typeof parsed.source === "string" &&
      typeof parsed.baseRowScale === "number" &&
      typeof parsed.workload === "string"
    ) {
      return {
        v: 2,
        source: parsed.source,
        schemaName: parsed.schemaName ?? "Shared Schema",
        dialect: parsed.dialect ?? "postgres",
        baseRowScale: parsed.baseRowScale,
        workload: parsed.workload,
        appliedFixIds: Array.isArray(parsed.appliedFixIds) ? parsed.appliedFixIds : [],
        customIndexes: Array.isArray(parsed.customIndexes) ? parsed.customIndexes : [],
        presetId: parsed.presetId,
      };
    }
    return null;
  } catch {
    return null;
  }
}
