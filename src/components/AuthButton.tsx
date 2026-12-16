"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Cloud, FolderOpen, LogOut, Save } from "lucide-react";
import { useSupabaseAuth } from "@/hooks/useSupabaseAuth";
import { cn } from "@/lib/utils";

interface AuthButtonProps {
  nextPath?: string;
  pillRounded?: boolean;
  compact?: boolean;
  onOpenWorkspaces?: () => void;
  onSaveSnapshot?: () => void;
  onAuthNotice?: (message: string) => void;
}

export function AuthButton({
  nextPath = "/studio",
  pillRounded = false,
  compact = false,
  onOpenWorkspaces,
  onSaveSnapshot,
  onAuthNotice,
}: AuthButtonProps) {
  const { user, isLoading, isConfigured, signInWithGoogle, signOut } = useSupabaseAuth();
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [guestTip, setGuestTip] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isMenuOpen && !guestTip) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
        setGuestTip(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setIsMenuOpen(false);
        setGuestTip(null);
      }
    };
    window.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleEscape);
    };
  }, [isMenuOpen, guestTip]);

  const handleGoogleSignIn = async () => {
    if (!isConfigured) {
      const msg =
        "Google OAuth requires NEXT_PUBLIC_SUPABASE_URL & NEXT_PUBLIC_SUPABASE_ANON_KEY. Guest Mode remains 100% active.";
      if (onAuthNotice) {
        onAuthNotice(msg);
      } else {
        setGuestTip(msg);
      }
      return;
    }

    const res = await signInWithGoogle(nextPath);
    if (!res.ok && res.message) {
      if (onAuthNotice) {
        onAuthNotice(res.message);
      } else {
        setGuestTip(res.message);
      }
    }
  };

  if (isLoading) {
    return (
      <div
        aria-hidden="true"
        className={cn(
          "h-8 bg-white/[0.04] border border-white/[0.08] animate-pulse",
          compact ? "w-8 md:w-20" : "w-20",
          pillRounded ? "rounded-full" : "rounded-lg"
        )}
      />
    );
  }

  if (!user) {
    return (
      <div ref={containerRef} className="relative shrink-0">
        <motion.button
          type="button"
          whileTap={{ scale: 0.96 }}
          onClick={handleGoogleSignIn}
          title="Sign in with Google"
          aria-label="Sign in with Google"
          className={cn(
            "h-8 bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.09] hover:border-white/25 text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors",
            compact ? "px-2 sm:px-2.5" : "px-2.5 sm:px-3",
            pillRounded ? "rounded-full" : "rounded-lg"
          )}
        >
          {/* Crisp Google 'G' SVG mark */}
          <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" className="shrink-0">
            <path
              fill="#EA4335"
              d="M12 10.2v3.9h5.5c-.24 1.25-.96 2.31-2.04 3.02l3.3 2.56c1.92-1.77 3.04-4.38 3.04-7.48 0-.72-.06-1.41-.19-2.07H12z"
            />
            <path
              fill="#34A853"
              d="M12 22c2.7 0 4.96-.89 6.62-2.42l-3.3-2.56c-.9.61-2.05.97-3.32.97-2.55 0-4.71-1.72-5.48-4.04l-3.4 2.62C4.76 19.79 8.12 22 12 22z"
            />
            <path
              fill="#4A90E2"
              d="M6.52 13.95A5.99 5.99 0 0 1 6.2 12c0-.68.12-1.33.32-1.95L3.12 7.43A9.97 9.97 0 0 0 2 12c0 1.61.39 3.14 1.12 4.57l3.4-2.62z"
            />
            <path
              fill="#FBBC05"
              d="M12 6.01c1.47 0 2.79.51 3.83 1.5l2.87-2.87C16.95 2.99 14.7 2 12 2 8.12 2 4.76 4.21 3.12 7.43l3.4 2.62C7.29 7.73 9.45 6.01 12 6.01z"
            />
          </svg>
          <span className={compact ? "hidden md:inline" : undefined}>Sign in</span>
        </motion.button>

        <AnimatePresence>
          {guestTip && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 4, scale: 0.98 }}
              className="absolute right-0 mt-2 w-72 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] p-3 text-[11px] leading-relaxed text-[#D4D4D8] shadow-[0_20px_50px_rgba(0,0,0,0.85)] z-50"
            >
              {guestTip}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  }

  const avatarUrl =
    (user.user_metadata?.avatar_url as string | undefined) ||
    (user.user_metadata?.picture as string | undefined);
  const displayName =
    (user.user_metadata?.full_name as string | undefined) ||
    (user.user_metadata?.name as string | undefined) ||
    user.email?.split("@")[0] ||
    "Account";

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={isMenuOpen}
        onClick={() => setIsMenuOpen((prev) => !prev)}
        className={cn(
          "h-8 pl-1.5 pr-2.5 bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.1] text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-2 whitespace-nowrap transition-colors",
          compact ? "max-w-[128px]" : "max-w-[165px]",
          pillRounded ? "rounded-full" : "rounded-lg"
        )}
      >
        {avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={avatarUrl}
            alt={displayName}
            width={20}
            height={20}
            referrerPolicy="no-referrer"
            className="w-5 h-5 rounded-full object-cover border border-white/15 shrink-0"
          />
        ) : (
          <span className="w-5 h-5 rounded-full bg-white/15 text-[10px] font-mono flex items-center justify-center shrink-0">
            {displayName.slice(0, 1).toUpperCase()}
          </span>
        )}
        <span className={cn("truncate", compact ? "hidden lg:inline" : "hidden sm:inline")}>
          {displayName}
        </span>
      </button>

      <AnimatePresence>
        {isMenuOpen && (
          <motion.div
            role="menu"
            initial={{ opacity: 0, y: 6, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.98 }}
            transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
            className="absolute right-0 mt-2 w-56 rounded-xl bg-[#0B0B0E]/95 backdrop-blur-xl border border-white/[0.1] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.85)] p-1.5 space-y-0.5 z-50"
          >
            <div className="px-2.5 py-1.5 border-b border-white/[0.07] mb-1">
              <div className="text-xs font-medium text-[#FAFAFA] truncate">{displayName}</div>
              {user.email && (
                <div className="text-[10.5px] font-mono text-[#71717A] truncate">
                  {user.email}
                </div>
              )}
            </div>

            {onOpenWorkspaces ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  onOpenWorkspaces();
                }}
                className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2 transition-colors"
              >
                <FolderOpen className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                <span>My Cloud Workspaces</span>
              </button>
            ) : (
              <a
                href="/studio"
                role="menuitem"
                className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2 transition-colors"
              >
                <Cloud className="w-3.5 h-3.5 text-[#A1A1AA]" aria-hidden="true" />
                <span>Open Studio</span>
              </a>
            )}

            {onSaveSnapshot && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setIsMenuOpen(false);
                  onSaveSnapshot();
                }}
                className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FAFAFA] flex items-center gap-2 transition-colors"
              >
                <Save className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
                <span>Save Current Snapshot</span>
              </button>
            )}

            <button
              type="button"
              role="menuitem"
              onClick={async () => {
                setIsMenuOpen(false);
                await signOut();
              }}
              className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-white/[0.06] text-xs text-[#FB7185] flex items-center gap-2 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sign Out</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
