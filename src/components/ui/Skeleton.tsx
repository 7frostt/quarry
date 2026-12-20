import { cn } from "@/lib/utils";

interface SkeletonProps {
  className?: string;
}

export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "relative overflow-hidden rounded-md bg-[#111114] border border-white/[0.05]",
        className
      )}
    >
      <div
        className="quarry-skeleton-sweep absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/[0.07] to-transparent"
      />
    </div>
  );
}

export function StudioSkeletonShell() {
  return (
    <div
      aria-label="Loading Quarry Studio"
      className="fixed inset-0 w-screen h-dvh max-w-full max-h-dvh overflow-hidden flex flex-col bg-[#050505] text-[#FAFAFA]"
    >
      {/* TopBar Skeleton */}
      <div className="h-[52px] shrink-0 bg-[#0B0B0E] border-b border-white/[0.08] px-4 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Skeleton className="w-7 h-7 rounded-md" />
          <Skeleton className="w-16 h-4" />
          <div className="h-4 w-px bg-white/[0.06]" />
          <Skeleton className="w-40 h-7 rounded-md" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="w-24 h-8 rounded-md hidden sm:block" />
          <Skeleton className="w-36 h-8 rounded-md hidden md:block" />
          <Skeleton className="w-20 h-8 rounded-md" />
          <Skeleton className="w-8 h-8 rounded-md" />
        </div>
      </div>

      {/* Main Canvas + Inspector Skeleton */}
      <div className="flex-1 min-h-0 flex relative overflow-hidden">
        <div className="flex-1 relative bg-[#09090B] bg-quarry-grid flex items-center justify-center p-6">
          {/* Top QueryBar Skeleton */}
          <div className="absolute top-4 left-1/2 -translate-x-1/2 w-[90%] max-w-[640px]">
            <Skeleton className="h-10 w-full rounded-lg" />
          </div>

          {/* ERD Node Placeholders */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 sm:gap-10 max-w-4xl w-full items-center">
            <div className="rounded-lg bg-[#111114]/90 border border-white/[0.08] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <Skeleton className="w-24 h-4" />
                <Skeleton className="w-14 h-4" />
              </div>
              <Skeleton className="w-full h-5" />
              <Skeleton className="w-full h-5" />
              <Skeleton className="w-3/4 h-5" />
            </div>

            <div className="hidden sm:flex flex-col items-center gap-2">
              <div className="w-full border-t border-dashed border-white/[0.15]" />
              <Skeleton className="w-24 h-5 rounded" />
            </div>

            <div className="rounded-lg bg-[#111114]/90 border border-white/[0.08] p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <Skeleton className="w-28 h-4" />
                <Skeleton className="w-16 h-4" />
              </div>
              <Skeleton className="w-full h-5" />
              <Skeleton className="w-full h-5" />
              <Skeleton className="w-full h-5" />
              <Skeleton className="w-2/3 h-5" />
            </div>
          </div>

          {/* Bottom ScaleDock Skeleton */}
          <div className="absolute bottom-4 left-1/2 -translate-x-1/2 w-[92%] max-w-[680px]">
            <Skeleton className="h-16 w-full rounded-lg" />
          </div>
        </div>

        {/* Right Inspector Skeleton */}
        <div className="hidden lg:flex w-[380px] shrink-0 bg-[#0B0B0E] border-l border-white/[0.08] flex-col p-4 space-y-4">
          <div className="flex items-center justify-between">
            <div className="space-y-1.5">
              <Skeleton className="w-28 h-3" />
              <Skeleton className="w-24 h-6" />
            </div>
            <Skeleton className="w-28 h-8 rounded-md" />
          </div>
          <Skeleton className="w-full h-8 rounded-md" />
          <Skeleton className="w-full h-36 rounded-lg" />
          <Skeleton className="w-full h-36 rounded-lg" />
          <Skeleton className="w-full h-32 rounded-lg" />
        </div>
      </div>
    </div>
  );
}
