"use client";

import { memo, useEffect, useRef, useState, type RefObject } from "react";
import { AnimatePresence, motion, useMotionValue } from "framer-motion";
import { useReactFlow } from "@xyflow/react";

interface UserCursorChatProps {
  containerRef: RefObject<HTMLDivElement | null>;
  hoveredTableRef: RefObject<string | null>;
  isModalOpen: boolean;
  onSubmitUserChat: (
    prompt: string,
    hoveredTable: string | null,
    worldPos: { x: number; y: number }
  ) => void;
}

function WhitePointerSvg() {
  return (
    <svg
      width="17"
      height="19"
      viewBox="0 0 18 20"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        d="M2.2 1.8L15.8 9.2L9.4 11.1L6.6 17.6L2.2 1.8Z"
        fill="#FAFAFA"
        stroke="#050507"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function UserCursorChatComponent({
  containerRef,
  hoveredTableRef,
  isModalOpen,
  onSubmitUserChat,
}: UserCursorChatProps) {
  const { screenToFlowPosition } = useReactFlow();

  // Framer Motion MotionValues: GPU transform updates with ZERO React re-renders
  const mvX = useMotionValue(260);
  const mvY = useMotionValue(220);

  const cachedRectRef = useRef<DOMRect | null>(null);
  const lastClientRef = useRef<{ x: number; y: number } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const sentTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [chatOpen, setChatOpen] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [chatHintTable, setChatHintTable] = useState<string | null>(null);
  const [sentBubble, setSentBubble] = useState<{
    text: string;
    x: number;
    y: number;
  } | null>(null);

  // Passive pointerdown listener only captures last clicked coordinate for initial '/' placement (no mousemove!)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handlePointerDown = (e: PointerEvent) => {
      lastClientRef.current = { x: e.clientX, y: e.clientY };
    };
    el.addEventListener("pointerdown", handlePointerDown, { passive: true });
    return () => el.removeEventListener("pointerdown", handlePointerDown);
  }, [containerRef]);

  // Attach mousemove listener ONLY while '/' cursor chat is actively open
  useEffect(() => {
    if (!chatOpen) return;

    const handleMove = (e: MouseEvent) => {
      lastClientRef.current = { x: e.clientX, y: e.clientY };
      const rect = cachedRectRef.current;
      if (!rect) return;
      const clampedX = Math.max(16, Math.min(rect.width - 290, e.clientX - rect.left));
      const clampedY = Math.max(60, Math.min(rect.height - 92, e.clientY - rect.top));
      mvX.set(clampedX);
      mvY.set(clampedY);
    };

    window.addEventListener("mousemove", handleMove, { passive: true });
    return () => {
      window.removeEventListener("mousemove", handleMove);
    };
  }, [chatOpen, mvX, mvY]);

  // Global '/' shortcut to spawn Figma-style cursor chat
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
      const rect = containerRef.current?.getBoundingClientRect() ?? null;
      cachedRectRef.current = rect;

      if (rect) {
        const startClient = lastClientRef.current;
        const rawX = startClient ? startClient.x - rect.left : rect.width * 0.42;
        const rawY = startClient ? startClient.y - rect.top : rect.height * 0.42;
        mvX.set(Math.max(16, Math.min(rect.width - 290, rawX)));
        mvY.set(Math.max(60, Math.min(rect.height - 92, rawY)));
      }

      setChatHintTable(hoveredTableRef.current);
      setChatInput("");
      setChatOpen(true);
      requestAnimationFrame(() => inputRef.current?.focus());
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [chatOpen, isModalOpen, containerRef, hoveredTableRef, mvX, mvY]);

  useEffect(() => {
    return () => {
      if (sentTimerRef.current) clearTimeout(sentTimerRef.current);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const activeTable = hoveredTableRef.current ?? chatHintTable;
    const trimmed = chatInput.trim();
    const finalPrompt =
      trimmed || (activeTable ? `why is ${activeTable} slow?` : "status");

    const rect = cachedRectRef.current;
    const curX = mvX.get();
    const curY = mvY.get();
    const clientPos = lastClientRef.current ?? {
      x: (rect?.left ?? 0) + curX,
      y: (rect?.top ?? 0) + curY,
    };
    const worldPos = screenToFlowPosition(clientPos);

    onSubmitUserChat(finalPrompt, activeTable, worldPos);
    setSentBubble({ text: finalPrompt, x: curX, y: Math.max(12, curY - 34) });
    setChatOpen(false);
    setChatInput("");

    if (sentTimerRef.current) clearTimeout(sentTimerRef.current);
    sentTimerRef.current = setTimeout(() => setSentBubble(null), 1100);
  };

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden z-[25]">
      <AnimatePresence>
        {sentBubble && (
          <motion.div
            key={sentBubble.text}
            initial={{ opacity: 0, scale: 0.94, y: 4 }}
            animate={{ opacity: 0.92, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            style={{ left: sentBubble.x, top: sentBubble.y }}
            className="absolute rounded-xl bg-[#FAFAFA] text-[#050505] text-[10.5px] font-medium px-2.5 py-1 max-w-[220px] shadow-[0_8px_20px_rgba(0,0,0,0.75)]"
          >
            {sentBubble.text}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {chatOpen && (
          <motion.form
            onSubmit={handleSubmit}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.95 }}
            transition={{ duration: 0.12 }}
            style={{ x: mvX, y: mvY }}
            className="pointer-events-auto absolute top-0 left-0 flex items-start gap-1.5 will-change-transform"
          >
            <WhitePointerSvg />
            <div className="mt-3 rounded-full bg-[#FAFAFA] text-[#050505] px-3 py-1.5 shadow-[0_14px_34px_rgba(0,0,0,0.9)] flex items-center gap-2 min-w-[245px] max-w-[300px]">
              <input
                ref={inputRef}
                id="quarry-cursor-chat-input"
                name="quarry-cursor-chat"
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  chatHintTable
                    ? `Ask about ${chatHintTable}... ("fix", "why slow?")`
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

export const UserCursorChat = memo(UserCursorChatComponent);
