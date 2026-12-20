"use client";

import { memo } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ViewportPortal } from "@xyflow/react";
import { AGENT_IDS, AGENT_META } from "@/lib/agentSwarm";
import { useSwarmSlice, type SwarmStore } from "@/lib/swarmStore";
import { cn } from "@/lib/utils";

interface AgentCursorLayerProps {
  swarmStore: SwarmStore;
}

function FigmaPointerSvg({ color }: { color: string }) {
  return (
    <svg
      width="20"
      height="22"
      viewBox="0 0 18 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M2.2 1.8L15.8 9.2L9.4 11.1L6.6 17.6L2.2 1.8Z"
        fill={color}
        stroke="#050507"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

const OPAQUE_BUBBLE_CLASS: Record<string, string> = {
  scout: "bg-[#071520] border-[#38BDF8]/55 text-[#E0F2FE]",
  architect: "bg-[#061A14] border-[#10B981]/55 text-[#D1FAE5]",
  chaos: "bg-[#1D0A10] border-[#FB7185]/55 text-[#FFE4E6]",
};

function AgentCursorLayerComponent({ swarmStore }: AgentCursorLayerProps) {
  const { agents, bounds, visible } = useSwarmSlice(swarmStore, "agents");

  if (!visible) return null;

  return (
    <ViewportPortal>
      <div
        className="pointer-events-none absolute top-0 left-0 z-[50]"
        aria-live="polite"
      >
        {AGENT_IDS.map((id) => {
          const agent = agents[id];
          if (!agent.visible) return null;
          const meta = AGENT_META[id];

          // Auto-flip bubble away from all 4 canvas edges using live graph bounds
          const flipLeft = agent.worldX > bounds.maxX - 180 && agent.worldX > bounds.minX + 180;
          const flipUp = agent.worldY > bounds.maxY - 90 && agent.worldY > bounds.minY + 120;

          return (
            <motion.div
              key={id}
              initial={false}
              animate={{ x: agent.worldX, y: agent.worldY }}
              transition={{
                type: "spring",
                stiffness: 125,
                damping: 21,
                mass: 0.8,
              }}
              className="pointer-events-none absolute top-0 left-0 will-change-transform"
            >
              <div className="relative">
                <FigmaPointerSvg color={meta.color} />

                <div
                  style={{ backgroundColor: meta.color }}
                  className={cn(
                    "absolute top-[18px] px-2 py-0.5 rounded-full text-[11px] font-mono font-bold text-[#050507] tracking-tight whitespace-nowrap shadow-[0_2px_8px_rgba(0,0,0,0.65)]",
                    flipLeft ? "right-[10px]" : "left-[14px]"
                  )}
                >
                  {meta.name}
                </div>

                <AnimatePresence mode="wait">
                  {agent.isTyping ? (
                    <motion.div
                      key={`${id}-typing`}
                      initial={{ opacity: 0, scale: 0.9, y: flipUp ? 3 : -3 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.92 }}
                      transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
                      aria-label={`${meta.name} is typing`}
                      className={cn(
                        "absolute border rounded-full px-2.5 py-1.5 inline-flex items-center gap-1 shadow-[0_6px_18px_rgba(0,0,0,0.8)]",
                        OPAQUE_BUBBLE_CLASS[id],
                        flipLeft ? "right-[14px]" : "left-[16px]",
                        flipUp ? "bottom-[28px]" : "top-[42px]"
                      )}
                    >
                      {[0, 120, 240].map((delayMs) => (
                        <span
                          key={delayMs}
                          style={{
                            backgroundColor: meta.color,
                            animationDelay: `${delayMs}ms`,
                          }}
                          className="w-1.5 h-1.5 rounded-full animate-pulse"
                        />
                      ))}
                    </motion.div>
                  ) : agent.message ? (
                    <motion.div
                      key={agent.messageSeq}
                      initial={{ opacity: 0, scale: 0.92, y: flipUp ? 3 : -3 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.95, y: flipUp ? 2 : -2 }}
                      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                      className={cn(
                        "absolute border rounded-xl px-2.5 py-1.5 text-[11.5px] leading-snug font-medium max-w-[244px] w-max shadow-[0_8px_22px_rgba(0,0,0,0.8)]",
                        OPAQUE_BUBBLE_CLASS[id],
                        flipLeft ? "right-[14px]" : "left-[16px]",
                        flipUp ? "bottom-[28px]" : "top-[42px]"
                      )}
                    >
                      {agent.message}
                    </motion.div>
                  ) : null}
                </AnimatePresence>
              </div>
            </motion.div>
          );
        })}
      </div>
    </ViewportPortal>
  );
}

export const AgentCursorLayer = memo(AgentCursorLayerComponent);
