import Link from "next/link";
import { ArrowRight, ExternalLink, Terminal } from "lucide-react";
import { HeroSimulatorCard } from "@/components/HeroSimulatorCard";

const WORKFLOW_STEPS = [
  {
    index: "01",
    title: "Paste Schema",
    detail:
      "Drop in raw PostgreSQL CREATE TABLE / CREATE INDEX DDL or Prisma schema.prisma models. Quarry builds the relational graph in the browser with inline syntax diagnostics.",
    meta: "PostgreSQL DDL · Prisma",
  },
  {
    index: "02",
    title: "Stress at Scale",
    detail:
      "Slide base table scale logarithmically from 1K to 10M rows and switch between Read-Heavy, Balanced, and Write-Heavy workloads to expose unindexed FKs and full-table scans.",
    meta: "1K to 10M Rows · 3 Workloads",
  },
  {
    index: "03",
    title: "Ship the Migration",
    detail:
      "Apply virtual indexes in one click, inspect exact EXPLAIN ANALYZE plan shifts, and export timestamped CREATE INDEX CONCURRENTLY statements ready for production.",
    meta: "Zero-Downtime Index SQL",
  },
];

const COST_MODEL_ROWS = [
  {
    operation: "B-Tree Index Lookup",
    complexity: "O(log2 N)",
    at1k: "2.2 ms",
    at10m: "6.7 ms",
    note: "Tree traversal + heap page fetch",
  },
  {
    operation: "Unindexed FK Join",
    complexity: "O(N)",
    at1k: "1.2 ms",
    at10m: "12,414 ms",
    note: "Sequential scan + >50K child join amplification",
  },
  {
    operation: "Missing Composite Sort",
    complexity: "O(K log K)",
    at1k: "1.4 ms",
    at10m: "772.8 ms",
    note: "Leading FK slice heap fetch + top-N filesort",
  },
  {
    operation: "Write Amplification",
    complexity: "O(I * log N)",
    at1k: "2.6 ms",
    at10m: "114.5 ms",
    note: "6 indexes under Write-Heavy (20/80) load",
  },
];

export function LandingPage() {
  return (
    <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex flex-col">
      {/* Minimal Sticky Top Nav */}
      <header className="sticky top-0 z-40 h-14 bg-[#050505]/90 backdrop-blur-sm border-b border-[#1F1F23]">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 group focus-visible:outline-none"
          >
            <div className="w-7 h-7 rounded-md bg-[#111113] border border-[#27272A] group-hover:border-[#3F3F46] flex items-center justify-center transition-colors">
              <svg
                width="16"
                height="16"
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
              >
                <rect x="2" y="2" width="5" height="5" rx="1" stroke="#6366F1" strokeWidth="1.5" />
                <rect x="9" y="9" width="5" height="5" rx="1" stroke="#10B981" strokeWidth="1.5" />
                <path d="M7 4.5H11.5V9" stroke="#A1A1AA" strokeWidth="1.3" strokeLinecap="round" />
              </svg>
            </div>
            <span className="text-sm font-semibold tracking-tight text-[#FAFAFA]">
              Quarry
            </span>
          </Link>

          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-6 text-xs font-medium text-[#A1A1AA]">
            <a href="#how-it-works" className="hover:text-[#FAFAFA] transition-colors">
              How It Works
            </a>
            <a href="#engine" className="hover:text-[#FAFAFA] transition-colors">
              Engine
            </a>
            <a
              href="https://github.com/7frostt/quarry"
              target="_blank"
              rel="noreferrer"
              className="hover:text-[#FAFAFA] transition-colors inline-flex items-center gap-1"
            >
              <span>GitHub</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </a>
          </nav>

          <Link
            href="/studio"
            className="h-8 px-3.5 rounded-md bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
          >
            <span>Open Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="border-b border-[#1F1F23]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 font-mono text-[11px] text-[#A1A1AA] border border-[#1F1F23] bg-[#0B0B0D] rounded-md px-2.5 py-1">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
                <span>PostgreSQL &amp; Prisma Cost Simulator</span>
              </div>

              <h1 className="text-3xl sm:text-4xl lg:text-[44px] font-semibold tracking-tight leading-[1.1] text-[#FAFAFA]">
                See where your schema breaks at 10M rows, before production does.
              </h1>

              <p className="text-sm sm:text-base text-[#A1A1AA] leading-relaxed max-w-xl">
                Deterministic PostgreSQL and Prisma ERD visualization, sequential-scan cost simulation, and one-click <code className="font-mono text-xs text-[#E4E4E7] bg-[#111113] border border-[#27272A] px-1.5 py-0.5 rounded">CREATE INDEX CONCURRENTLY</code> fixes.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link
                  href="/studio"
                  className="h-11 px-5 rounded-md bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <span>Launch Studio</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>

                <Link
                  href="/studio?preset=saas"
                  className="h-11 px-5 rounded-md bg-[#0E0E11] hover:bg-[#16161A] border border-[#27272A] hover:border-[#3F3F46] text-[#FAFAFA] text-sm font-medium inline-flex items-center gap-2 transition-colors"
                >
                  <span>Try 10M-Row SaaS Demo</span>
                </Link>
              </div>

              <div className="pt-2 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs font-mono text-[#71717A]">
                <span>100% Browser-Native</span>
                <span>Zero Auth Friction</span>
                <span>Zero DB Credentials</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <HeroSimulatorCard />
            </div>
          </div>
        </section>

        {/* 3-Step Workflow Strip */}
        <section id="how-it-works" className="border-b border-[#1F1F23] bg-[#070709]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-8">
              <div>
                <div className="font-mono text-[11px] text-[#71717A] uppercase tracking-wider">
                  Workflow
                </div>
                <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA] mt-1">
                  From raw DDL to indexed migration in three steps
                </h2>
              </div>
              <Link
                href="/studio"
                className="text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA] inline-flex items-center gap-1 transition-colors"
              >
                <span>Open interactive workspace</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 border border-[#1F1F23] rounded-xl bg-[#0B0B0D] divide-y md:divide-y-0 md:divide-x divide-[#1F1F23] overflow-hidden">
              {WORKFLOW_STEPS.map((step) => (
                <div key={step.index} className="p-6 flex flex-col justify-between gap-5">
                  <div className="space-y-2.5">
                    <div className="font-mono text-xs text-[#71717A]">
                      {step.index} /
                    </div>
                    <h3 className="text-base font-semibold text-[#FAFAFA]">
                      {step.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] leading-relaxed text-[#A1A1AA]">
                      {step.detail}
                    </p>
                  </div>
                  <div className="font-mono text-[11px] text-[#71717A] pt-3 border-t border-[#18181B]">
                    {step.meta}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Why Deterministic Math Matters */}
        <section id="engine" className="border-b border-[#1F1F23]">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 py-16 grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5 space-y-4">
              <div className="font-mono text-[11px] text-[#71717A] uppercase tracking-wider">
                Deterministic Cost Model
              </div>
              <h2 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#FAFAFA]">
                Real query math, not random numbers
              </h2>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Local seed databases hide bad schemas. With 500 rows, an unindexed foreign key finishes in 1 ms. At 10M rows, that exact same query forces PostgreSQL to scan gigabytes of heap pages.
              </p>
              <p className="text-sm text-[#A1A1AA] leading-relaxed">
                Quarry pairs a zero-crash PostgreSQL DDL and Prisma AST parser with deterministic B-Tree (<code className="font-mono text-xs text-[#E4E4E7]">O(log2 N)</code>) versus Sequential Scan (<code className="font-mono text-xs text-[#E4E4E7]">O(N)</code>) latency curves, tuple-width weighting for wide <code className="font-mono text-xs text-[#E4E4E7]">JSONB</code> columns, and PostgreSQL leftmost-prefix composite index rules.
              </p>

              <div className="pt-2 space-y-2 text-xs text-[#D4D4D8] font-mono">
                <div className="flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                  <span>5 deterministic bottleneck detectors</span>
                </div>
                <div className="flex items-center gap-2">
                  <Terminal className="w-3.5 h-3.5 text-[#10B981] shrink-0" aria-hidden="true" />
                  <span>Natural-language EXPLAIN ANALYZE plan simulator</span>
                </div>
              </div>
            </div>

            <div className="lg:col-span-7 rounded-xl border border-[#1F1F23] bg-[#0B0B0D] overflow-hidden">
              <div className="px-4 py-3 bg-[#101013] border-b border-[#1F1F23] flex items-center justify-between text-xs font-mono text-[#A1A1AA]">
                <span>Cost Engine Scaling Profile</span>
                <span className="text-[#71717A]">368B tuple width · Balanced (50/50)</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#1F1F23] text-[11px] font-mono text-[#71717A]">
                      <th className="py-2.5 px-4 font-medium">Operation</th>
                      <th className="py-2.5 px-4 font-medium">Order</th>
                      <th className="py-2.5 px-4 font-medium">1K Rows</th>
                      <th className="py-2.5 px-4 font-medium">10M Rows</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#18181B] text-xs font-mono tabular-nums">
                    {COST_MODEL_ROWS.map((row) => (
                      <tr key={row.operation} className="hover:bg-[#111114] transition-colors">
                        <td className="py-3 px-4">
                          <div className="text-[#FAFAFA] font-medium">{row.operation}</div>
                          <div className="font-sans text-[11px] text-[#71717A] mt-0.5">
                            {row.note}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-[#A1A1AA] whitespace-nowrap">
                          {row.complexity}
                        </td>
                        <td className="py-3 px-4 text-[#34D399] whitespace-nowrap">
                          {row.at1k}
                        </td>
                        <td
                          className={
                            row.operation === "B-Tree Index Lookup"
                              ? "py-3 px-4 text-[#34D399] whitespace-nowrap"
                              : row.operation === "Write Amplification"
                                ? "py-3 px-4 text-[#FBBF24] whitespace-nowrap"
                                : "py-3 px-4 text-[#FB7185] whitespace-nowrap"
                          }
                        >
                          {row.at10m}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </section>

        {/* Final CTA */}
        <section className="py-16 px-4 sm:px-6">
          <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-start sm:items-center justify-between gap-6 rounded-xl border border-[#1F1F23] bg-[#0B0B0D] p-6 sm:p-8">
            <div className="space-y-1.5">
              <h2 className="text-lg sm:text-xl font-semibold text-[#FAFAFA]">
                Stress-test your database schema right now
              </h2>
              <p className="text-xs sm:text-sm text-[#A1A1AA]">
                No account setup, no database connection string, and zero API keys required.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                href="/studio"
                className="h-10 px-4 rounded-md bg-[#FAFAFA] hover:bg-[#E4E4E7] text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>Open Quarry Studio</span>
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </Link>
              <a
                href="https://github.com/7frostt/quarry"
                target="_blank"
                rel="noreferrer"
                className="h-10 px-4 rounded-md bg-[#111113] hover:bg-[#18181C] border border-[#27272A] text-xs font-medium text-[#FAFAFA] inline-flex items-center gap-1.5 transition-colors"
              >
                <span>View on GitHub</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        </section>
      </main>

      {/* Clean Footer */}
      <footer className="border-t border-[#1F1F23] py-6">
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
  );
}
