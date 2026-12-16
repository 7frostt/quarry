"use client";

import type { MouseEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface SpotlightCardProps {
  children: ReactNode;
  className?: string;
  showTicks?: boolean;
  hoverLift?: boolean;
}

export function SpotlightCard({
  children,
  className,
  showTicks = false,
  hoverLift = false,
}: SpotlightCardProps) {
  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    e.currentTarget.style.setProperty("--mouse-x", `${x}px`);
    e.currentTarget.style.setProperty("--mouse-y", `${y}px`);
  };

  return (
    <div
      onMouseMove={handleMouseMove}
      className={cn(
        "spotlight-card rounded-xl bg-white/[0.025] backdrop-blur-xl border border-white/[0.08] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_20px_50px_rgba(0,0,0,0.6)] transition-transform duration-300 ease-out",
        hoverLift && "hover:-translate-y-0.5",
        className
      )}
    >
      {showTicks && (
        <>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-[5px] -left-[4px] font-mono text-[10px] leading-none text-white/25 select-none"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -top-[5px] -right-[4px] font-mono text-[10px] leading-none text-white/25 select-none"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[5px] -left-[4px] font-mono text-[10px] leading-none text-white/25 select-none"
          >
            +
          </span>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-[5px] -right-[4px] font-mono text-[10px] leading-none text-white/25 select-none"
          >
            +
          </span>
        </>
      )}
      {children}
    </div>
  );
}
