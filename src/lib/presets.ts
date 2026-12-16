import type { PresetSchema } from "@/types/schema";

export const PRESET_SCHEMAS: PresetSchema[] = [
  {
    id: "multi-tenant-saas",
    label: "Multi-Tenant SaaS",
    subtitle: "Organizations, projects, tasks & high-volume audit logs",
    dialect: "postgres",
    exampleQueries: [
      "Fetch 50 most recent audit logs for an organization",
      "List open tasks in a project sorted by created_at",
      "Find user by email across organizations",
    ],
    sql: `-- Multi-Tenant SaaS Schema (PostgreSQL)
-- Intentional traps: unindexed FKs on tasks & audit_logs, missing composite indexes, wide JSONB payloads

CREATE TABLE organizations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(120) NOT NULL UNIQUE,
  plan_tier VARCHAR(32) NOT NULL DEFAULT 'pro',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  email VARCHAR(255) NOT NULL,
  full_name VARCHAR(120) NOT NULL,
  role VARCHAR(32) NOT NULL DEFAULT 'member',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_users_org_id ON users (organization_id);

CREATE TABLE projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id),
  owner_id UUID NOT NULL REFERENCES users(id),
  name VARCHAR(140) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_projects_org_id ON projects (organization_id);
CREATE INDEX idx_projects_owner_id ON projects (owner_id);

CREATE TABLE tasks (
  id BIGSERIAL PRIMARY KEY,
  project_id UUID NOT NULL REFERENCES projects(id),
  assignee_id UUID REFERENCES users(id),
  title VARCHAR(240) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'open',
  priority INTEGER NOT NULL DEFAULT 2,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  organization_id UUID NOT NULL REFERENCES organizations(id),
  actor_id UUID REFERENCES users(id),
  action VARCHAR(80) NOT NULL,
  resource_type VARCHAR(64) NOT NULL,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
  {
    id: "ecommerce-orders",
    label: "E-Commerce Orders",
    subtitle: "Customers, catalog, orders, line items & payments",
    dialect: "postgres",
    exampleQueries: [
      "Fetch 50 most recent unpaid orders for a customer",
      "Load all order items for an order with product details",
      "Find customer orders by status",
    ],
    sql: `-- E-Commerce Orders Schema (PostgreSQL)
-- Intentional traps: unindexed orders.customer_id, unindexed order_items.order_id, missing composite order lookup

CREATE TABLE customers (
  id BIGSERIAL PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  full_name VARCHAR(140) NOT NULL,
  country_code CHAR(2) NOT NULL DEFAULT 'US',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE products (
  id BIGSERIAL PRIMARY KEY,
  sku VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(200) NOT NULL,
  category VARCHAR(80) NOT NULL,
  price_cents INTEGER NOT NULL,
  attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE orders (
  id BIGSERIAL PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES customers(id),
  status VARCHAR(32) NOT NULL DEFAULT 'unpaid',
  total_cents INTEGER NOT NULL,
  currency CHAR(3) NOT NULL DEFAULT 'USD',
  shipping_address JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE order_items (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  product_id BIGINT NOT NULL REFERENCES products(id),
  quantity INTEGER NOT NULL DEFAULT 1,
  unit_price_cents INTEGER NOT NULL
);

CREATE TABLE payments (
  id BIGSERIAL PRIMARY KEY,
  order_id BIGINT NOT NULL REFERENCES orders(id),
  provider VARCHAR(40) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'pending',
  amount_cents INTEGER NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_payments_order_id ON payments (order_id);
`,
  },
  {
    id: "high-write-social-feed",
    label: "High-Write Social Feed",
    subtitle: "Users, posts, comments, likes & follower fan-out",
    dialect: "postgres",
    exampleQueries: [
      "Fetch 25 most recent posts for an author",
      "Load comments for a post ordered by created_at",
      "Check follower relationships for feed fan-out",
    ],
    sql: `-- High-Write Social Feed Schema (PostgreSQL)
-- Intentional traps: unindexed comments.post_id, missing posts(author_id, created_at DESC), unindexed follows pair

CREATE TABLE users (
  id BIGSERIAL PRIMARY KEY,
  handle VARCHAR(64) NOT NULL UNIQUE,
  display_name VARCHAR(120) NOT NULL,
  bio TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE posts (
  id BIGSERIAL PRIMARY KEY,
  author_id BIGINT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  media_meta JSONB NOT NULL DEFAULT '{}'::jsonb,
  visibility VARCHAR(24) NOT NULL DEFAULT 'public',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE comments (
  id BIGSERIAL PRIMARY KEY,
  post_id BIGINT NOT NULL REFERENCES posts(id),
  author_id BIGINT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE likes (
  id BIGSERIAL PRIMARY KEY,
  post_id BIGINT NOT NULL REFERENCES posts(id),
  user_id BIGINT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE follows (
  id BIGSERIAL PRIMARY KEY,
  follower_id BIGINT NOT NULL REFERENCES users(id),
  following_id BIGINT NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
`,
  },
];

export const PRISMA_EXAMPLE_SCHEMA = `// Prisma Schema Example (SaaS Billing & Events)
datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}

model Workspace {
  id        String    @id @default(uuid())
  name      String
  slug      String    @unique
  createdAt DateTime  @default(now()) @map("created_at")
  members   Member[]
  invoices  Invoice[]
  events    UsageEvent[]

  @@map("workspaces")
}

model Member {
  id          String    @id @default(uuid())
  workspaceId String    @map("workspace_id")
  email       String
  role        String    @default("member")
  createdAt   DateTime  @default(now()) @map("created_at")
  workspace   Workspace @relation(fields: [workspaceId], references: [id])

  @@index([workspaceId])
  @@map("members")
}

model Invoice {
  id          String    @id @default(uuid())
  workspaceId String    @map("workspace_id")
  status      String    @default("unpaid")
  amountCents Int       @map("amount_cents")
  createdAt   DateTime  @default(now()) @map("created_at")
  workspace   Workspace @relation(fields: [workspaceId], references: [id])

  @@map("invoices")
}

model UsageEvent {
  id          BigInt    @id @default(autoincrement())
  workspaceId String    @map("workspace_id")
  eventName   String    @map("event_name")
  payload     Json
  createdAt   DateTime  @default(now()) @map("created_at")
  workspace   Workspace @relation(fields: [workspaceId], references: [id])

  @@map("usage_events")
}
`;

export const DRIZZLE_EXAMPLE_SCHEMA = `// Drizzle ORM (PostgreSQL) Example - SaaS Telemetry & Billing
import { pgTable, uuid, varchar, integer, text, timestamp, jsonb, index } from "drizzle-orm/pg-core";

export const accounts = pgTable("accounts", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: varchar("slug", { length: 120 }).notNull().unique(),
  planTier: varchar("plan_tier", { length: 32 }).notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const apiKeys = pgTable("api_keys", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  label: varchar("label", { length: 120 }).notNull(),
  keyHash: varchar("key_hash", { length: 128 }).notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
}, (t) => [
  index("idx_api_keys_account_id").on(t.accountId),
]);

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  status: varchar("status", { length: 32 }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  metadata: jsonb("metadata").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const webhookEvents = pgTable("webhook_events", {
  id: uuid("id").primaryKey().defaultRandom(),
  accountId: uuid("account_id").notNull().references(() => accounts.id),
  eventType: varchar("event_type", { length: 80 }).notNull(),
  payload: jsonb("payload").notNull(),
  errorDetail: text("error_detail"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
`;

export interface DangerousMigrationPreset {
  id: string;
  label: string;
  description: string;
  sql: string;
}

export const DANGEROUS_MIGRATION_PRESETS: DangerousMigrationPreset[] = [
  {
    id: "blocking-index",
    label: "Blocking Index + FK",
    description: "SHARE lock blocking writes & full FK validation scan",
    sql: `CREATE INDEX idx_orders_customer_id ON orders (customer_id);

ALTER TABLE order_items
  ADD CONSTRAINT fk_order_items_order
  FOREIGN KEY (order_id) REFERENCES orders (id);`,
  },
  {
    id: "not-null-backfill",
    label: "NOT NULL Backfill Lock",
    description: "ACCESS EXCLUSIVE lock rewriting rows without lock_timeout",
    sql: `ALTER TABLE audit_logs ADD COLUMN tenant_region VARCHAR(32) NOT NULL;
ALTER TABLE tasks ADD COLUMN external_ref VARCHAR(120) NOT NULL;`,
  },
  {
    id: "column-type-rewrite",
    label: "Varchar-to-Text Rewrite",
    description: "Full table rewrite blocking all reads and writes",
    sql: `ALTER TABLE orders ALTER COLUMN status TYPE VARCHAR(128);
ALTER TABLE payments ALTER COLUMN provider TYPE TEXT;`,
  },
];

export interface GitHubSampleRepo {
  id: string;
  label: string;
  url: string;
  dialectLabel: string;
}

export const GITHUB_SAMPLE_REPOS: GitHubSampleRepo[] = [
  {
    id: "vercel-subscriptions",
    label: "vercel/nextjs-subscription-payments",
    url: "https://github.com/vercel/nextjs-subscription-payments/blob/main/schema.sql",
    dialectLabel: "SQL",
  },
  {
    id: "prisma-saas",
    label: "Cal.com / Prisma SaaS Sample",
    url: "https://github.com/calcom/cal.com/blob/main/packages/prisma/schema.prisma",
    dialectLabel: "Prisma",
  },
  {
    id: "drizzle-starter",
    label: "Load Local Drizzle TS Example",
    url: "local://drizzle-example",
    dialectLabel: "Drizzle TS",
  },
];

