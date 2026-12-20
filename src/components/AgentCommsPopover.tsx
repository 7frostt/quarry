"use client";

import { memo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bot } from "lucide-react";
import { AGENT_IDS, AGENT_META, type AgentId } from "@/lib/agentSwarm";
import { useSwarmSlice, type SwarmStore } from "@/lib/swarmStore";
import { cn } from "@/lib/utils";

interface AgentCommsPopoverProps {
  isOpen: boolean;
  swarmStore: SwarmStore;
  onToggleAgentsEnabled: () => void;
  onFocusTable: (tableName: string) => void;
  onClose: () => void;
}

function formatClockTime(ts: number): string {
  const d = new Date(ts);
  return d.toLocaleTimeString("en-US", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function AgentCommsPopoverComponent({
  isOpen,
  swarmStore,
  onToggleAgentsEnabled,
  onFocusTable,
  onClose,
}: AgentCommsPopoverProps) {
  const { commsLog, agentsEnabled } = useSwarmSlice(swarmStore, "comms");
  const [agentFilter, setAgentFilter] = useState<"all" | AgentId>("all");

  const filteredLog =
    agentFilter === "all"
      ? commsLog
      : commsLog.filter((entry) => entry.agent === agentFilter);

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-label="Agent communications log"
          initial={{ opacity: 0, y: 8, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 6, scale: 0.98 }}
          transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
          className="absolute bottom-[calc(100%+10px)] right-0 w-[304px] max-h-[280px] rounded-xl bg-[#0B0B0F] border border-white/[0.11] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden z-50"
        >
          <div className="px-3 py-2.5 border-b border-white/[0.08] flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <Bot className="w-3.5 h-3.5 text-[#A1A1AA] shrink-0" aria-hidden="true" />
              <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                Agent Comms
              </span>
              <span className="font-mono text-[9.5px] px-1.5 py-px rounded bg-white/[0.06] border border-white/[0.08] text-[#A1A1AA]">
                / chat
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleAgentsEnabled}
              aria-pressed={agentsEnabled}
              className={cn(
                "px-2 py-0.5 rounded-full font-mono text-[10px] font-medium border transition-colors inline-flex items-center gap-1.5",
                agentsEnabled
                  ? "bg-[#10B981]/15 border-[#10B981]/35 text-[#34D399]"
                  : "bg-white/[0.05] border-white/[0.09] text-[#71717A] hover:text-[#D4D4D8]"
              )}
            >
              <span
                className={cn(
                  "w-1.5 h-1.5 rounded-full",
                  agentsEnabled ? "bg-[#34D399]" : "bg-[#52525B]"
                )}
              />
              <span>{agentsEnabled ? "ON" : "OFF"}</span>
            </button>
          </div>

          <div
            role="tablist"
            aria-label="Filter comms by agent"
            className="px-2.5 py-1.5 border-b border-white/[0.06] flex items-center gap-1 shrink-0 bg-[#07070A]"
          >
            {(["all", ...AGENT_IDS] as const).map((filter) => {
              const active = agentFilter === filter;
              const meta = filter === "all" ? null : AGENT_META[filter];
              return (
                <button
                  key={filter}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setAgentFilter(filter)}
                  className={cn(
                    "px-2 py-0.5 rounded-full font-mono text-[10px] font-medium border transition-colors inline-flex items-center gap-1",
                    active
                      ? "bg-white/[0.12] border-white/[0.18] text-[#FAFAFA]"
                      : "bg-transparent border-transparent text-[#71717A] hover:text-[#D4D4D8] hover:bg-white/[0.04]"
                  )}
                >
                  {meta && (
                    <span
                      style={{ backgroundColor: meta.color }}
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{meta ? meta.name : "All"}</span>
                </button>
              );
            })}
          </div>

          <div className="flex-1 overflow-y-auto overscroll-contain p-2 space-y-1">
            {filteredLog.length === 0 ? (
              <div className="px-2 py-5 text-center text-[11px] text-[#71717A] leading-relaxed">
                {commsLog.length === 0 ? (
                  <>
                    Scout, Architect, and Chaos patrol automatically.
                    <br />
                    Press <kbd className="font-mono text-[#D4D4D8] px-1 py-px rounded bg-white/[0.08]">/</kbd> on the canvas to chat directly.
                  </>
                ) : (
                  <>No messages from {AGENT_META[agentFilter as AgentId]?.name ?? "agent"} yet.</>
                )}
              </div>
            ) : (
              filteredLog.map((entry) => {
                const isUser = entry.agent === "user";
                const meta = isUser
                  ? null
                  : AGENT_META[entry.agent as keyof typeof AGENT_META];
                const clickable = Boolean(entry.table);

                return (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={!clickable}
                    onClick={() => {
                      if (entry.table) {
                        onFocusTable(entry.table);
                        onClose();
                      }
                    }}
                    className={cn(
                      "w-full text-left rounded-lg px-2 py-1.5 border border-transparent transition-colors duration-150",
                      clickable
                        ? "hover:bg-white/[0.05] hover:border-white/[0.08]"
                        : "cursor-default"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          style={{
                            backgroundColor: isUser ? "#FAFAFA" : meta?.color ?? "#A1A1AA",
                          }}
                          className="w-1.5 h-1.5 rounded-full shrink-0"
                          aria-hidden="true"
                        />
                        <span
                          className={cn(
                            "font-mono text-[10px] font-semibold shrink-0",
                            isUser ? "text-[#FAFAFA]" : meta?.tagClass
                          )}
                        >
                          {isUser ? "You" : meta?.name}
                        </span>
                        <span className="font-mono text-[9px] tabular-nums text-[#52525B] shrink-0">
                          {formatClockTime(entry.timestamp)}
                        </span>
                      </div>
                      {entry.table && (
                        <span className="font-mono text-[9.5px] text-[#71717A] truncate">
                          {entry.table}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#D4D4D8] leading-snug mt-0.5 break-words">
                      {entry.text}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export const AgentCommsPopover = memo(AgentCommsPopoverComponent);
