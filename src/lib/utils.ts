import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { HealthStatus, Severity } from "@/types/schema";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatRowCount(rows: number): string {
  if (rows >= 1_000_000_000) {
    const val = rows / 1_000_000_000;
    return `${Number.isInteger(val) ? val : val.toFixed(1)}B`;
  }
  if (rows >= 1_000_000) {
    const val = rows / 1_000_000;
    return `${Number.isInteger(val) ? val : val.toFixed(1)}M`;
  }
  if (rows >= 1_000) {
    const val = rows / 1_000;
    return `${Number.isInteger(val) ? val : val.toFixed(1)}K`;
  }
  return rows.toLocaleString("en-US");
}

export function formatLatency(ms: number): string {
  if (ms < 10) {
    return `${ms.toFixed(1)} ms`;
  }
  if (ms < 100) {
    return `${ms.toFixed(1)} ms`;
  }
  return `${Math.round(ms).toLocaleString("en-US")} ms`;
}

export function formatSizeMb(mb: number): string {
  if (mb >= 1024) {
    return `${(mb / 1024).toFixed(1)} GB`;
  }
  if (mb >= 10) {
    return `${Math.round(mb).toLocaleString("en-US")} MB`;
  }
  return `${mb.toFixed(1)} MB`;
}

export function getHealthStatus(latencyMs: number): HealthStatus {
  if (latencyMs > 300) return "critical";
  if (latencyMs >= 50) return "warning";
  return "healthy";
}

export function getHealthColors(status: HealthStatus) {
  switch (status) {
    case "critical":
      return {
        hex: "#F43F5E",
        text: "text-[#F43F5E]",
        bg: "bg-[#F43F5E]/10",
        border: "border-[#F43F5E]/60",
        pill: "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/40",
        dot: "bg-[#F43F5E]",
      };
    case "warning":
      return {
        hex: "#F59E0B",
        text: "text-[#F59E0B]",
        bg: "bg-[#F59E0B]/10",
        border: "border-[#F59E0B]/60",
        pill: "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/40",
        dot: "bg-[#F59E0B]",
      };
    case "healthy":
    default:
      return {
        hex: "#10B981",
        text: "text-[#10B981]",
        bg: "bg-[#10B981]/10",
        border: "border-[#10B981]/45",
        pill: "bg-[#10B981]/15 text-[#34D399] border-[#10B981]/35",
        dot: "bg-[#10B981]",
      };
  }
}

export function getSeverityColors(severity: Severity) {
  switch (severity) {
    case "critical":
      return "bg-[#F43F5E]/15 text-[#FB7185] border-[#F43F5E]/35";
    case "high":
      return "bg-[#F59E0B]/15 text-[#FBBF24] border-[#F59E0B]/35";
    case "medium":
    default:
      return "bg-white/[0.07] text-[#D4D4D8] border-white/[0.14]";
  }
}
