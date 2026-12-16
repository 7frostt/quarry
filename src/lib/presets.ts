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
