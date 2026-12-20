"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useReactFlow, useViewport } from "@xyflow/react";
import {
  AGENT_IDS,
  AGENT_META,
  type AgentCursorState,
  type AgentId,
} from "@/lib/agentSwarm";
import { cn } from "@/lib/utils";

interface AgentCursorLayerProps {
  agents: Record<AgentId, AgentCursorState>;
  visible: boolean;
  hoveredTable: string | null;
  isModalOpen: boolean;
  onSubmitUserChat: (
    prompt: string,
    hoveredTable: string | null,
    worldPos: { x: number; y: number }
  ) => void;
}

function FigmaPointerSvg({ color }: { color: string }) {
  return (
    <svg
      width="17"
      height="19"
      viewBox="0 0 18 20"
      fill="none"
      aria-hidden="true"
      className="drop-shadow-[0_2px_6px_rgba(0,0,0,0.8)] shrink-0"
    >
      <path
        d="M2.2 1.8L15.8 9.2L9.4 11.1L6.6 17.6L2.2 1.8Z"
        fill={color}
        stroke="#050507"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function AgentCursorLayer({
  agents,
  visible,
  hoveredTable,
  isModalOpen,
  onSubmitUserChat,
}: AgentCursorLayerProps) {
  const { x: vx, y: vy, zoom } = useViewport();
  const { screenToFlowPosition } = useReactFlow();
  const overlayRef = useRef<HTMLDivElement>(null);
  const lastMouseClientRef = useRef<{ x: number; y: number } | null>(null);
  const lastLocalPosRef = useRef<{ x: number; y: number }>({ x: 360, y: 240 });
  const inputRef = useRef<HTMLInputElement>(null);
  const sentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [size, setSize] = useState<{ w: number; h: number }>({ w: 960, h: 640 });
  const [chatOpen, setChatOpen] = useState(false);
  const [chatPos, setChatPos] = useState<{ x: number; y: number }>({ x: 360, y: 240 });
  const [chatInput, setChatInput] = useState("");
  const [sentBubble, setSentBubble] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  // Track overlay dimensions for automatic speech bubble edge-flipping
  useEffect(() => {
    const el = overlayRef.current;
    if (!el) return;
    const update = () => {
      const rect = el.getBoundingClientRect();
      setSize({ w: rect.width, h: rect.height });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Track mouse coords passively via refs (zero re-renders on mousemove!)
  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      lastMouseClientRef.current = { x: e.clientX, y: e.clientY };
      const rect = overlayRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        lastLocalPosRef.current = {
          x: e.clientX - rect.left,
          y: e.clientY - rect.top,
        };
      }
    };
    window.addEventListener("mousemove", handleMouseMove, { passive: true });
    return () => window.removeEventListener("mousemove", handleMouseMove);
  }, []);

  // Figma-style '/' cursor chat shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && chatOpen) {
        e.preventDefault();
        setChatOpen(false);
        setChatInput("");
        return;
      }

      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || isModalOpen) {
        return;
      }

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }

      e.preventDefault();
      const clampedX = Math.max(24, Math.min(size.w - 280, lastLocalPosRef.current.x));
      const clampedY = Math.max(68, Math.min(size.h - 108, lastLocalPosRef.current.y));
      setChatPos({ x: clampedX, y: clampedY });
      setChatInput("");
      setChatOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [chatOpen, isModalOpen, size.w, size.h]);

  useEffect(() => {
    return () => {
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current);
    };
  }, []);

  const handleSubmitChat = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = chatInput.trim();
    const fallbackPrompt = hoveredTable ? `why is ${hoveredTable} slow?` : "status";
    const finalPrompt = trimmed || fallbackPrompt;

    const rect = overlayRef.current?.getBoundingClientRect();
    const clientPos = lastMouseClientRef.current ?? {
      x: (rect?.left ?? 0) + chatPos.x,
      y: (rect?.top ?? 0) + chatPos.y,
    };
    const worldPos = screenToFlowPosition(clientPos);

    onSubmitUserChat(finalPrompt, hoveredTable, worldPos);
    setSentBubble({ text: finalPrompt, x: chatPos.x, y: chatPos.y });
    setChatOpen(false);
    setChatInput("");

    if (sentTimerRef.current) clearTimeout(sentTimerRef.current);
    sentTimerRef.current = setTimeout(() => setSentBubble(null), 1100);
  };

  return (
    <div
      ref={overlayRef}
      className="pointer-events-none absolute inset-0 overflow-hidden z-[25]"
      aria-live="polite"
    >
      {/* Collaborative AI Cursors (world-coordinate projected) */}
      {visible &&
        AGENT_IDS.map((id) => {
          const agent = agents[id];
          if (!agent.visible) return null;
          const meta = AGENT_META[id];
          const sx = agent.worldX * zoom + vx;
          const sy = agent.worldY * zoom + vy;

          const flipLeft = sx > size.w - 255;
          const flipUp = sy > size.h - 90;

          return (
            <motion.div
              key={id}
              initial={false}
              animate={{ x: sx, y: sy }}
              transition={{
                type: "spring",
                stiffness: 125,
                damping: 21,
                mass: 0.8,
              }}
              className="absolute top-0 left-0 will-change-transform"
            >
              <div className="relative">
                <FigmaPointerSvg color={meta.color} />

                {/* Name tag pill */}
                <div
                  style={{ backgroundColor: meta.color }}
                  className={cn(
                    "absolute top-[15px] px-1.5 py-px rounded-full text-[9.5px] font-mono font-bold text-[#050507] tracking-tight shadow-[0_4px_10px_rgba(0,0,0,0.65)] whitespace-nowrap",
                    flipLeft ? "right-[8px]" : "left-[12px]"
                  )}
                >
                  {meta.name}
                </div>

                {/* Hug-content Figma Cursor Chat Speech Bubble */}
                <AnimatePresence mode="wait">
                  {agent.message && (
                    <motion.div
                      key={agent.messageSeq}
                      initial={{ opacity: 0, scale: 0.9, y: flipUp ? 4 : -4 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.94, y: flipUp ? 2 : -2 }}
                      transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                      className={cn(
                        "absolute border backdrop-blur-xl rounded-xl px-2.5 py-1.5 text-[11px] leading-snug font-medium max-w-[235px] w-max shadow-[0_12px_30px_rgba(0,0,0,0.85)]",
                        meta.bubbleClass,
                        flipLeft ? "right-[12px]" : "left-[14px]",
                        flipUp ? "bottom-[22px]" : "top-[34px]"
                      )}
                    >
                      {agent.message}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </motion.div>
          );
        })}

      {/* Sent user bubble echo (renders above cursor & behind agent reply bubbles) */}
      <AnimatePresence>
        {sentBubble && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 4 }}
            animate={{ opacity: 0.92, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            style={{
              left: sentBubble.x,
              top: Math.max(12, sentBubble.y - 34),
            }}
            className="absolute -z-10 flex items-center gap-1.5"
          >
            <div className="rounded-xl bg-[#FAFAFA] text-[#050505] text-[10.5px] font-medium px-2.5 py-1 max-w-[220px] shadow-[0_8px_20px_rgba(0,0,0,0.75)]">
              {sentBubble.text}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Active Figma-style '/' User Cursor Chat Input */}
      <AnimatePresence>
        {chatOpen && (
          <motion.form
            onSubmit={handleSubmitChat}
            initial={{ opacity: 0, scale: 0.95, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.14 }}
            style={{ left: chatPos.x, top: chatPos.y }}
            className="pointer-events-auto absolute flex items-start gap-1.5 z-40"
          >
            <FigmaPointerSvg color="#FAFAFA" />
            <div className="mt-3 rounded-full bg-[#FAFAFA] text-[#050505] px-3 py-1.5 shadow-[0_16px_40px_rgba(0,0,0,0.9)] flex items-center gap-2 min-w-[250px] max-w-[320px]">
              <input
                ref={inputRef}
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  hoveredTable
                    ? `Ask about ${hoveredTable}... ("fix", "why slow?")`
                    : 'Ask Scout / Architect... ("fix orders")'
                }
                aria-label="Send canvas cursor message to agents"
                className="flex-1 min-w-0 bg-transparent text-[11.5px] font-medium text-[#050505] placeholder:text-[#71717A] focus:outline-none"
              />
              <span className="font-mono text-[9.5px] px-1.5 py-0.5 rounded bg-black/10 text-[#3F3F46] shrink-0">
                ↵
              </span>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
    </div>
  );
}
