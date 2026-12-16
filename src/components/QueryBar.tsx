"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Loader2, Play, Search, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface QueryBarProps {
  exampleQueries: string[];
  hasActivePlan: boolean;
  isLoading: boolean;
  errorMessage: string | null;
  onRunQuery: (prompt: string) => void;
  onClearQuery: () => void;
  onOpenCommandPalette: () => void;
}

export function QueryBar({
  exampleQueries,
  hasActivePlan,
  isLoading,
  errorMessage,
  onRunQuery,
  onClearQuery,
  onOpenCommandPalette,
}: QueryBarProps) {
  const [input, setInput] = useState("");
  const [isExamplesOpen, setIsExamplesOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsExamplesOpen(false);
      }
    };
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsExamplesOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("mousedown", handleOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("mousedown", handleOutside);
    };
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || isLoading) return;
    setIsExamplesOpen(false);
    onRunQuery(input.trim());
  };

  const handleSelectExample = (example: string) => {
    setInput(example);
    setIsExamplesOpen(false);
    onRunQuery(example);
  };

  return (
    <div className="pointer-events-none absolute top-4 left-4 right-4 z-20 flex flex-col items-center">
      <div ref={containerRef} className="pointer-events-auto relative w-full max-w-[560px]">
        <form
          onSubmit={handleSubmit}
          className="h-10 flex items-center gap-1.5 bg-[#0B0B0E]/85 backdrop-blur-xl border border-white/[0.09] focus-within:border-white/25 rounded-xl px-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_12px_32px_rgba(0,0,0,0.75)] transition-colors"
        >
          <Search className="w-3.5 h-3.5 text-[#71717A] ml-1 shrink-0" aria-hidden="true" />
          <label htmlFor="query-stress-input" className="sr-only">
            Natural language query stress test
          </label>
          <input
            id="query-stress-input"
            type="text"
            value={input}
            onFocus={() => {
              if (!hasActivePlan && exampleQueries.length > 0) {
                setIsExamplesOpen(true);
              }
            }}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Simulate a query... (e.g. unpaid orders for a customer)"
            className="flex-1 min-w-0 bg-transparent text-xs text-[#FAFAFA] placeholder:text-[#71717A] px-1.5 py-1 focus:outline-none"
          />

          <button
            type="button"
            onClick={onOpenCommandPalette}
            title="Open Command Palette (Cmd+K / Ctrl+K)"
            className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded bg-white/[0.05] hover:bg-white/[0.1] border border-white/[0.08] font-mono text-[10px] text-[#A1A1AA] hover:text-[#FAFAFA] shrink-0 transition-colors"
          >
            ⌘K
          </button>

          {exampleQueries.length > 0 && (
            <button
              type="button"
              onClick={() => setIsExamplesOpen((prev) => !prev)}
              aria-expanded={isExamplesOpen}
              className={cn(
                "h-7 px-2 rounded-md text-[11px] font-medium inline-flex items-center gap-1 transition-colors shrink-0 border",
                isExamplesOpen
                  ? "bg-white/[0.1] text-[#FAFAFA] border-white/[0.14]"
                  : "bg-white/[0.03] hover:bg-white/[0.07] text-[#A1A1AA] hover:text-[#FAFAFA] border-white/[0.07]"
              )}
            >
              <Sparkles className="w-3 h-3" aria-hidden="true" />
              <span className="hidden sm:inline">Examples</span>
            </button>
          )}

          {hasActivePlan && (
            <button
              type="button"
              onClick={() => {
                setInput("");
                onClearQuery();
              }}
              aria-label="Clear query plan"
              className="h-7 w-7 rounded-md text-[#71717A] hover:text-[#FAFAFA] hover:bg-white/[0.07] inline-flex items-center justify-center shrink-0 transition-colors"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}

          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={!input.trim() || isLoading}
            className="h-7 px-3 rounded-lg bg-white hover:bg-zinc-200 disabled:opacity-40 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 transition-colors"
          >
            {isLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
            ) : (
              <Play className="w-3 h-3 fill-current" aria-hidden="true" />
            )}
            <span>Simulate</span>
          </motion.button>
        </form>

        {/* Focused Examples Popover */}
        <AnimatePresence>
          {isExamplesOpen && exampleQueries.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.985 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.985 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className="mt-2 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5"
            >
              <div className="px-2.5 py-1 font-mono text-[10px] uppercase tracking-wider text-[#71717A]">
                Example Stress Queries
              </div>
              {exampleQueries.slice(0, 3).map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => handleSelectExample(q)}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-[#D4D4D8] hover:text-[#FAFAFA] hover:bg-white/[0.06] flex items-center justify-between gap-2 transition-colors"
                >
                  <span className="truncate">{q}</span>
                  <span className="font-mono text-[10px] text-[#71717A] shrink-0">Run</span>
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        {errorMessage && (
          <div
            role="alert"
            className="mt-2 rounded-xl bg-[#190B10]/95 border border-[#F43F5E]/40 px-3 py-2 text-xs text-[#FB7185]"
          >
            {errorMessage}
          </div>
        )}
      </div>
    </div>
  );
}
