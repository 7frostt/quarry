"use client";

import { memo } from "react";
import {
  BaseEdge,
  EdgeLabelRenderer,
  Position,
  getSmoothStepPath,
  type EdgeProps,
} from "@xyflow/react";
import { cn } from "@/lib/utils";
import type { EdgeMetrics } from "@/types/schema";

export interface RelationshipEdgeData extends Record<string, unknown> {
  metrics?: EdgeMetrics;
  isHighlighted?: boolean;
  isStressTesting?: boolean;
}

function RelationshipEdgeComponent({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  data,
}: EdgeProps) {
  const edgeData = (data ?? {}) as RelationshipEdgeData;
  const metrics = edgeData.metrics;
  const isHighlighted = Boolean(edgeData.isHighlighted);
  const isStressTesting = Boolean(edgeData.isStressTesting);

  const [edgePath, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 14,
  });

  const isBottleneck = metrics && !metrics.isIndexed && metrics.status !== "healthy";
  const isCritical = metrics?.status === "critical" && !metrics?.isIndexed;
  const wasFixed = Boolean(metrics?.wasVirtuallyFixed);

  const strokeColor = isCritical
    ? "#F43F5E"
    : isBottleneck
      ? "#F59E0B"
      : wasFixed
        ? "#10B981"
        : isHighlighted
          ? "#A1A1AA"
          : "#3F3F46";

  const isLongHorizontalSkip =
    sourcePosition === Position.Right &&
    targetPosition === Position.Left &&
    targetX - sourceX > 360;
  const isLongVerticalSkip =
    sourcePosition === Position.Bottom &&
    targetPosition === Position.Top &&
    targetY - sourceY > 360;

  const badgeX = isLongHorizontalSkip ? targetX - 86 : labelX;
  const badgeY = isLongHorizontalSkip
    ? targetY + 14
    : isLongVerticalSkip
      ? targetY - 44
      : labelY - 12;

  return (
    <>
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: strokeColor,
          strokeWidth: isHighlighted ? 3 : isBottleneck ? 2.2 : wasFixed ? 2 : 1.4,
          strokeDasharray: isBottleneck ? "6 4" : undefined,
          animation: isBottleneck ? "quarry-dash 0.7s linear infinite" : undefined,
        }}
      />
      {isStressTesting && (
        <g aria-hidden="true" pointerEvents="none">
          {(isBottleneck ? [0, 0.7, 1.4, 2.1] : [0, 0.28, 0.56]).map((delay, idx) => (
            <circle
              key={idx}
              r={isBottleneck ? 3.2 : 2.6}
              fill={isCritical ? "#FB7185" : isBottleneck ? "#FBBF24" : "#34D399"}
              opacity={isBottleneck ? 0.92 : 0.95}
            >
              <animateMotion
                dur={isBottleneck ? "2.8s" : "0.85s"}
                begin={`${delay}s`}
                repeatCount="indefinite"
                path={edgePath}
              />
            </circle>
          ))}
        </g>
      )}
      {(isBottleneck || wasFixed) && metrics && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: "absolute",
              transform: `translate(-50%, -50%) translate(${badgeX}px,${badgeY}px)`,
              pointerEvents: "none",
              zIndex: 20,
            }}
            className={cn(
              "px-2 py-0.5 rounded-md text-[10px] font-mono font-medium tabular-nums border shadow-[0_4px_12px_rgba(0,0,0,0.7)] whitespace-nowrap",
              isCritical
                ? "bg-[#190B10] text-[#FB7185] border-[#EF4444]/50"
                : isBottleneck
                  ? "bg-[#1A1307] text-[#FBBF24] border-[#F59E0B]/50"
                  : "bg-[#091812] text-[#34D399] border-[#10B981]/50"
            )}
          >
            {metrics.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

export const RelationshipEdge = memo(RelationshipEdgeComponent);
