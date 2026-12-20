# Quarry

**Interactive database schema visualizer and deterministic slow-query stress-test simulator.**

Quarry turns static PostgreSQL DDL and Prisma schemas into a live, pitch-black ERD IDE where engineers can scale simulated row counts from **1K to 10M+ rows**, expose catastrophic sequential scans and unindexed foreign-key joins before deploying to production, and export production-safe `CREATE INDEX CONCURRENTLY` migrations in one click.

---

## Why Quarry?

- **Missing indexes cause 100x+ latency cliffs:** Queries that look instant on 1,000 local seed rows degrade into multi-second sequential scans and external merge sorts once production tables cross 1M+ rows.
- **53% of mobile users abandon pages that take over 3 seconds** — and unindexed database joins or missing composite `(tenant_id, created_at)` indexes are among the most common culprits behind API p99 spikes.
- **55% of cloud outages stem from configuration and schema changes:** Catching unindexed foreign keys, write amplification, and missing primary keys visually during schema design prevents emergency production lockups.

---

## Key Features

- **Deterministic Cost Engine (`1K` to `10M` Row Scale Slider):**
  - Models $O(\log_2 N)$ B-Tree index lookups vs. $O(N)$ sequential scans, heap-tuple byte width (`JSONB` / `TEXT`), join amplification above 50K child rows, and write amplification under **Read-Heavy (80/20)**, **Balanced (50/50)**, and **Write-Heavy (20/80)** workloads.
  - Zero random numbers or mocked latencies — every millisecond and Health Score (`0–100`) updates deterministically as you drag the logarithmic scale slider.
- **Interactive Dark-Mode ERD Canvas (`@xyflow/react` + `dagre`):**
  - Automatic non-overlapping `LR` / `TB` graph layout with column-level `PK`, `FK`, `UNIQ`, and `IDX` badges.
  - Unindexed foreign-key joins animate in Rose (`#F43F5E`) with `Seq Scan Join` latency tags and flip live to Emerald (`#10B981`) `Index Join` edges when fixed.
- **1-Click Virtual Fixes & Migration Export:**
  - Every detected bottleneck (`UNINDEXED_FK`, `MISSING_COMPOSITE_INDEX`, `FULL_TABLE_SCAN`, `WRITE_AMPLIFICATION`, `MISSING_PRIMARY_KEY`) shows a before/after latency diff and copyable `CREATE INDEX CONCURRENTLY` SQL.
  - Apply individual fixes or **Apply All**, inspect the live Health Score jump, and copy or download a timestamped `.sql` migration script.
- **Dual PostgreSQL & Prisma Parser:**
  - Ships with three realistic presets (**Multi-Tenant SaaS**, **E-Commerce Orders**, **High-Write Social Feed**) plus an interactive Schema Editor supporting raw PostgreSQL `CREATE TABLE` / `CREATE INDEX` DDL and `schema.prisma` models with inline syntax validation.
- **Natural-Language Query Stress-Tester (`EXPLAIN ANALYZE`):**
  - Test plain-English queries against your current schema and row scale (100% browser/local deterministic engine out of the box, with optional Gemini/OpenAI intent extraction in `/api/analyze-query` if an API key is configured in `.env.local`).
  - Inspect generated SQL, simulated PostgreSQL `EXPLAIN (ANALYZE, COSTS)` tree, involved tables highlighted on the canvas, and 1-click **Fix Query** remediation.

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript
- **Styling:** Tailwind CSS v4, `Inter` + `JetBrains Mono` (`tabular-nums`)
- **Visualization:** `@xyflow/react` v13, `dagre`
- **Icons & Utilities:** `lucide-react`, `clsx`, `tailwind-merge`

---

## Local Setup

Works 100% out of the box with zero required API keys or database connections:

```bash
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) for the landing page, or jump straight into [http://localhost:3000/studio](http://localhost:3000/studio) (or `/studio?preset=saas` for the 10M-row SaaS demo).

### Optional LLM Query Parsing

To optionally enhance natural-language-to-SQL extraction in `/api/analyze-query`, add either key to `.env.local`:

```env
GEMINI_API_KEY=your_key_here
# or
OPENAI_API_KEY=your_key_here
```

If neither key is present, Quarry automatically uses its built-in deterministic query plan simulator with zero latency or errors.

---

## Author

Built by **Raja Alkautsar** ([@7frostt](https://github.com/7frostt) / [@inadescent](https://github.com/inadescent)).

> Note: This repository is hosted under `@7frostt`, which is owned by the same person as `@inadescent` (Raja Alkautsar). Both GitHub accounts belong to me.
