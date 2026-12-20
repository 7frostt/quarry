"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Keyboard, X } from "lucide-react";

interface KeyboardShortcutsModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SHORTCUTS: Array<{ keys: string[]; label: string; hint?: string }> = [
  { keys: ["⌘", "K"], label: "Open Command Palette", hint: "or Ctrl+K" },
  { keys: ["/"], label: "Figma Cursor Chat with Agents", hint: "on canvas" },
  { keys: ["⌘", "Z"], label: "Undo last index fix", hint: "or Ctrl+Z" },
  { keys: ["⌘", "⇧", "Z"], label: "Redo index fix", hint: "or Ctrl+Shift+Z" },
  { keys: ["⌘", "S"], label: "Save Cloud Snapshot", hint: "or Ctrl+S" },
  { keys: ["F"], label: "Fit graph to view" },
  { keys: ["?"], label: "Toggle this shortcuts sheet" },
  { keys: ["Esc"], label: "Close modal, drawer, or chat" },
];

export function KeyboardShortcutsModal({
  isOpen,
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="shortcuts-modal-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.14 }}
          onClick={onClose}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-xl bg-[#0B0B0F] border border-white/[0.12] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_24px_64px_rgba(0,0,0,0.9)] overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-white/[0.08] flex items-center justify-between gap-2 bg-white/[0.02]">
              <div className="flex items-center gap-2">
                <Keyboard className="w-4 h-4 text-[#A1A1AA]" aria-hidden="true" />
                <h2
                  id="shortcuts-modal-title"
                  className="text-sm font-semibold text-[#FAFAFA]"
                >
                  Keyboard Shortcuts
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close shortcuts"
                className="h-7 w-7 rounded-md bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center justify-center transition-colors"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-3 divide-y divide-white/[0.05]">
              {SHORTCUTS.map((item) => (
                <div
                  key={item.label}
                  className="py-2 px-1.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-[#E4E4E7]">
                      {item.label}
                    </div>
                    {item.hint && (
                      <div className="font-mono text-[10px] text-[#71717A]">
                        {item.hint}
                      </div>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {item.keys.map((key) => (
                      <kbd
                        key={key}
                        className="min-w-[22px] h-5 px-1.5 rounded bg-white/[0.06] border border-white/[0.12] font-mono text-[10.5px] font-medium text-[#FAFAFA] inline-flex items-center justify-center"
                      >
                        {key}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>

            <div className="px-4 py-2.5 border-t border-white/[0.08] bg-[#07070A] flex items-center justify-between text-[10.5px] font-mono text-[#71717A]">
              <span>Tip: Double-click any table node to inspect details</span>
              <span>Press Esc</span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
