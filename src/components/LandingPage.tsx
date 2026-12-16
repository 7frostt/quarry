"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import {
  MotionConfig,
  motion,
  useMotionValueEvent,
  useScroll,
  useSpring,
  useTransform,
} from "framer-motion";
import { ArrowRight, ExternalLink } from "lucide-react";
import { AuthButton } from "@/components/AuthButton";
import { HeroSimulatorCard } from "@/components/HeroSimulatorCard";
import { WorkflowBento } from "@/components/WorkflowBento";
import { CostModelSection } from "@/components/CostModelSection";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { Reveal } from "@/components/ui/Reveal";
import { cn } from "@/lib/utils";

export function LandingPage() {
  const [isScrolled, setIsScrolled] = useState(false);
  const heroStageRef = useRef<HTMLDivElement>(null);

  const { scrollY, scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, {
    stiffness: 240,
    damping: 32,
    restDelta: 0.001,
  });

  useMotionValueEvent(scrollY, "change", (latest) => {
    const next = latest > 24;
    setIsScrolled((prev) => (prev === next ? prev : next));
  });

  const { scrollYProgress: heroProgress } = useScroll({
    target: heroStageRef,
    offset: ["start end", "end start"],
  });
  const stageY = useTransform(heroProgress, [0, 1], [18, -24]);
  const stageScale = useTransform(heroProgress, [0, 0.5, 1], [0.985, 1, 0.99]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col overflow-x-clip">
        {/* Top Luminous Scroll Progress Beam */}
        <motion.div
          aria-hidden="true"
          style={{ scaleX: smoothProgress }}
          className="fixed top-0 left-0 right-0 h-[2px] origin-left bg-gradient-to-r from-white/40 via-[#FAFAFA] to-[#10B981] z-50 pointer-events-none"
        />

        {/* Architectural Micro-Grid & Noise Grain Backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-quarry-grid [mask-image:radial-gradient(ellipse_75%_65%_at_50%_15%,#000_35%,transparent_100%)]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 bg-quarry-noise opacity-[0.035]"
        />

        {/* Floating Glassmorphic Pill Navbar */}
        <header className="sticky top-4 z-40 px-4 pointer-events-none">
          <div
            className={cn(
              "pointer-events-auto mx-auto rounded-full backdrop-blur-xl border border-white/[0.09] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08),0_12px_36px_rgba(0,0,0,0.75)] flex items-center justify-between gap-2 sm:gap-3 transition-all duration-300",
              isScrolled
                ? "max-w-4xl h-11 px-3.5 bg-[#0A0A0D]/85"
                : "max-w-5xl h-12 px-4 bg-[#0B0B0E]/75"
            )}
          >
            <Link
              href="/"
              className="flex items-center gap-2.5 shrink-0 group rounded-full focus-visible:outline-none"
            >
              <div className="w-7 h-7 rounded-full bg-white/[0.05] border border-white/[0.1] group-hover:border-white/25 flex items-center justify-center transition-colors">
                <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <rect x="2" y="2" width="5" height="5" rx="1" stroke="#FAFAFA" strokeWidth="1.5" />
                  <rect x="9" y="9" width="5" height="5" rx="1" stroke="#34D399" strokeWidth="1.5" />
                  <path d="M7 4.5H11.5V9" stroke="#A1A1AA" strokeWidth="1.3" strokeLinecap="round" />
                </svg>
              </div>
              <span className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
                Quarry
              </span>
            </Link>

            <nav
              aria-label="Primary navigation"
              className="hidden md:flex items-center gap-1 text-xs font-medium text-[#A1A1AA]"
            >
              <a
                href="#how-it-works"
                className="px-2.5 py-1.5 rounded-full hover:text-[#FAFAFA] hover:bg-white/[0.06] whitespace-nowrap transition-colors"
              >
                How It Works
              </a>
              <a
                href="#engine"
                className="px-2.5 py-1.5 rounded-full hover:text-[#FAFAFA] hover:bg-white/[0.06] whitespace-nowrap transition-colors"
              >
                Engine
              </a>
              <a
                href="https://github.com/7frostt/quarry"
                target="_blank"
                rel="noreferrer"
                className="px-2.5 py-1.5 rounded-full hover:text-[#FAFAFA] hover:bg-white/[0.06] whitespace-nowrap transition-colors inline-flex items-center gap-1"
              >
                <span>GitHub</span>
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
              </a>
            </nav>

            <div className="flex items-center gap-2 shrink-0">
              <AuthButton pillRounded compact nextPath="/studio" />
              <motion.div whileTap={{ scale: 0.96 }}>
                <Link
                  href="/studio"
                  className="group btn-sheen h-8 px-3.5 rounded-full bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors shrink-0"
                >
                  <span>Open Studio</span>
                  <ArrowRight
                    className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                    aria-hidden="true"
                  />
                </Link>
              </motion.div>
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1">
          {/* Centered Editorial Hero + Interactive Centerpiece Stage */}
          <section className="pt-12 sm:pt-16 pb-20 sm:pb-24 px-4 sm:px-6">
            <div className="max-w-5xl mx-auto text-center space-y-6">
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                className="inline-flex items-center gap-2 font-mono text-[11px] text-[#A1A1AA] border border-white/[0.09] bg-white/[0.03] backdrop-blur-md rounded-full px-3 py-1 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.08)]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
                <span>PostgreSQL &amp; Prisma Cost Simulator</span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 20, clipPath: "inset(0 0 18% 0)" }}
                animate={{ opacity: 1, y: 0, clipPath: "inset(0 0 0% 0)" }}
                transition={{ duration: 0.6, delay: 0.06, ease: [0.16, 1, 0.3, 1] }}
                className="font-[family-name:var(--font-display)] text-4xl sm:text-5xl lg:text-[60px] font-bold tracking-[-0.04em] leading-[1.05] max-w-4xl mx-auto bg-gradient-to-b from-[#FFFFFF] via-[#FAFAFA] to-[#A1A1AA] bg-clip-text text-transparent"
              >
                See where your schema breaks at 10M rows, before production does.
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.55, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-2xl mx-auto"
              >
                Deterministic PostgreSQL and Prisma ERD visualization, sequential-scan cost simulation, and one-click{" "}
                <code className="font-mono text-xs text-[#E4E4E7] bg-white/[0.05] border border-white/[0.09] px-1.5 py-0.5 rounded">
                  CREATE INDEX CONCURRENTLY
                </code>{" "}
                fixes.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, delay: 0.18, ease: [0.16, 1, 0.3, 1] }}
                className="flex flex-wrap items-center justify-center gap-3 pt-1"
              >
                <motion.div whileTap={{ scale: 0.97 }}>
                  <Link
                    href="/studio"
                    className="group btn-sheen h-11 px-5 rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-sm font-semibold inline-flex items-center gap-2 shadow-[0_0_24px_rgba(255,255,255,0.14)] transition-colors"
                  >
                    <span>Launch Studio</span>
                    <ArrowRight
                      className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </Link>
                </motion.div>

                <motion.div whileTap={{ scale: 0.97 }}>
                  <Link
                    href="/studio?preset=saas"
                    className="h-11 px-5 rounded-lg bg-white/[0.03] hover:bg-white/[0.07] border border-white/[0.1] hover:border-white/20 text-[#FAFAFA] text-sm font-medium inline-flex items-center gap-2 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)] transition-colors"
                  >
                    <span>Try 10M-Row SaaS Demo</span>
                  </Link>
                </motion.div>
              </motion.div>

              <div className="pt-1 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-[11px] font-mono text-[#71717A]">
                <span>100% Browser-Native</span>
                <span>Zero Auth Friction</span>
                <span>Zero DB Credentials</span>
              </div>
            </div>

            {/* Interactive Hero Stage with Subtle Scroll Parallax */}
            <div ref={heroStageRef} className="mt-12 sm:mt-14">
              <motion.div style={{ y: stageY, scale: stageScale }}>
                <HeroSimulatorCard />
              </motion.div>
            </div>
          </section>

          <WorkflowBento />

          <CostModelSection />

          {/* Luminous Obsidian Final CTA */}
          <section className="border-t border-white/[0.07] py-20 px-4 sm:px-6">
            <Reveal className="max-w-5xl mx-auto">
              <SpotlightCard showTicks className="relative overflow-hidden p-8 sm:p-12 text-center">
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[220px] rounded-full blur-3xl bg-white/[0.08]"
                />
                <div className="relative z-10 max-w-2xl mx-auto space-y-5">
                  <div className="font-mono text-[11px] text-[#71717A] uppercase tracking-[0.14em]">
                    Ready in Seconds
                  </div>
                  <h2 className="font-[family-name:var(--font-display)] text-2xl sm:text-4xl font-semibold tracking-[-0.03em] text-[#FAFAFA]">
                    Stress-test your database schema right now
                  </h2>
                  <p className="text-sm text-[#A1A1AA]">
                    No account setup, no database connection string, and zero API keys required.
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                    <motion.div whileTap={{ scale: 0.97 }}>
                      <Link
                        href="/studio"
                        className="group btn-sheen h-11 px-5 rounded-lg bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                      >
                        <span>Open Quarry Studio</span>
                        <ArrowRight
                          className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1"
                          aria-hidden="true"
                        />
                      </Link>
                    </motion.div>
                    <motion.div whileTap={{ scale: 0.97 }}>
                      <a
                        href="https://github.com/7frostt/quarry"
                        target="_blank"
                        rel="noreferrer"
                        className="h-11 px-5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.1] text-sm font-medium text-[#FAFAFA] inline-flex items-center gap-2 transition-colors"
                      >
                        <span>View on GitHub</span>
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                      </a>
                    </motion.div>
                  </div>
                </div>
              </SpotlightCard>
            </Reveal>
          </section>
        </main>

        {/* Clean Footer */}
        <footer className="relative z-10 border-t border-white/[0.07] py-7">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#71717A]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#D4D4D8]">Quarry</span>
              <span>·</span>
              <span>Built for Arbiter Hacks V1</span>
            </div>
            <div className="flex items-center gap-5">
              <Link href="/studio" className="hover:text-[#FAFAFA] transition-colors">
                Studio
              </Link>
              <Link href="/studio?preset=saas" className="hover:text-[#FAFAFA] transition-colors">
                10M-Row SaaS Demo
              </Link>
              <a
                href="https://github.com/7frostt/quarry"
                target="_blank"
                rel="noreferrer"
                className="hover:text-[#FAFAFA] transition-colors"
              >
                github.com/7frostt/quarry
              </a>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
