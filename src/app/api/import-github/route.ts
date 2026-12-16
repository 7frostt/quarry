import { NextResponse } from "next/server";
import type { SchemaDialect } from "@/types/schema";

interface ImportGitHubRequest {
  url: string;
  filePath?: string;
}

interface GitHubTreeEntry {
  path: string;
  type: string;
  size?: number;
}

function detectDialectFromFilename(filename: string, content: string): SchemaDialect {
  if (/\.prisma$/i.test(filename) || /\bmodel\s+[A-Za-z_]\w*\s*\{/.test(content)) {
    return "prisma";
  }
  if (/\.(ts|tsx|js|mjs)$/i.test(filename) || /\bpgTable\s*\(/.test(content)) {
    return "drizzle";
  }
  return "postgres";
}

function isLikelySchemaFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (lower.includes("node_modules/") || lower.includes(".next/")) return false;
  if (lower.endsWith("schema.prisma") || lower.endsWith(".prisma")) return true;
  if (/(^|\/)(src\/db|db|drizzle|database)\/.*schema.*\.(ts|js|sql)$/.test(lower)) return true;
  if (/drizzle.*schema.*\.(ts|js)$/.test(lower)) return true;
  if (/(^|\/)schema\.sql$/.test(lower)) return true;
  if (/migrations\/.*\.sql$/.test(lower)) return true;
  return false;
}

function scoreCandidateFile(path: string): number {
  const lower = path.toLowerCase();
  if (lower === "prisma/schema.prisma") return 100;
  if (lower === "src/db/schema.ts" || lower === "db/schema.ts") return 95;
  if (lower === "schema.sql") return 90;
  if (lower.endsWith("schema.prisma")) return 85;
  if (lower.endsWith("schema.ts")) return 80;
  if (lower.endsWith(".sql")) return 60;
  return 40;
}

function githubHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "Quarry-Schema-Importer",
  };
  if (process.env.GITHUB_TOKEN) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  }
  return headers;
}

async function fetchRawFile(rawUrl: string) {
  const res = await fetch(rawUrl, {
    headers: { "User-Agent": "Quarry-Schema-Importer" },
    cache: "no-store",
  });
  if (!res.ok) {
    return { ok: false as const, status: res.status };
  }
  const content = await res.text();
  return { ok: true as const, content };
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as ImportGitHubRequest;
    const rawInput = body?.url?.trim();

    if (!rawInput) {
      return NextResponse.json(
        { error: "Enter a public GitHub repository or schema file URL." },
        { status: 400 }
      );
    }

    // 1. Direct raw.githubusercontent.com URL
    if (/^https:\/\/raw\.githubusercontent\.com\//i.test(rawInput)) {
      const fetched = await fetchRawFile(rawInput);
      if (!fetched.ok) {
        return NextResponse.json(
          { error: `Could not fetch raw file (HTTP ${fetched.status}).` },
          { status: fetched.status === 404 ? 404 : 502 }
        );
      }
      const filename = rawInput.split("/").pop() ?? "schema.sql";
      return NextResponse.json({
        mode: "file",
        content: fetched.content,
        filename,
        dialect: detectDialectFromFilename(filename, fetched.content),
        repoLabel: filename,
      });
    }

    // 2. Direct GitHub blob URL -> convert to raw.githubusercontent.com
    const blobMatch = rawInput.match(
      /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([^/]+)\/(.+?)(?:\?.*)?$/i
    );
    if (blobMatch) {
      const [, owner, repo, branch, filePath] = blobMatch;
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${branch}/${filePath}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        return NextResponse.json(
          {
            error:
              fetched.status === 404
                ? "File not found or repository is private."
                : `GitHub returned HTTP ${fetched.status}.`,
          },
          { status: fetched.status === 404 ? 404 : 502 }
        );
      }
      const filename = filePath.split("/").pop() ?? filePath;
      return NextResponse.json({
        mode: "file",
        content: fetched.content,
        filename,
        dialect: detectDialectFromFilename(filename, fetched.content),
        repoLabel: `${owner}/${repo}`,
      });
    }

    // 3. Repository root URL -> GitHub REST + Trees API
    const repoMatch = rawInput.match(
      /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+?)(?:\.git|\/tree\/[^/]+|\/)?(?:\?.*)?$/i
    );
    if (!repoMatch) {
      return NextResponse.json(
        {
          error:
            "Unsupported URL. Paste a public github.com/owner/repo or github.com/owner/repo/blob/... URL.",
        },
        { status: 400 }
      );
    }

    const [, owner, repo] = repoMatch;
    const headers = githubHeaders();

    const repoRes = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
      headers,
      cache: "no-store",
    });

    if (repoRes.status === 403 || repoRes.status === 429) {
      return NextResponse.json(
        { error: "GitHub API rate limit reached. Try a direct /blob/ file URL instead." },
        { status: 429 }
      );
    }
    if (!repoRes.ok) {
      return NextResponse.json(
        {
          error:
            repoRes.status === 404
              ? `Repository "${owner}/${repo}" was not found or is private.`
              : `GitHub API returned HTTP ${repoRes.status}.`,
        },
        { status: repoRes.status === 404 ? 404 : 502 }
      );
    }

    const repoData = (await repoRes.json()) as { default_branch?: string };
    const defaultBranch = repoData.default_branch || "main";

    // If caller picked a specific file from a previous multi-file response
    if (body.filePath) {
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${body.filePath}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        return NextResponse.json(
          { error: `Could not fetch "${body.filePath}" (HTTP ${fetched.status}).` },
          { status: 404 }
        );
      }
      const filename = body.filePath.split("/").pop() ?? body.filePath;
      return NextResponse.json({
        mode: "file",
        content: fetched.content,
        filename,
        dialect: detectDialectFromFilename(filename, fetched.content),
        repoLabel: `${owner}/${repo}`,
      });
    }

    const treeRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      { headers, cache: "no-store" }
    );

    if (treeRes.status === 403 || treeRes.status === 429) {
      return NextResponse.json(
        { error: "GitHub API rate limit reached. Paste a direct /blob/ file URL instead." },
        { status: 429 }
      );
    }
    if (!treeRes.ok) {
      return NextResponse.json(
        { error: `Could not scan repository tree (HTTP ${treeRes.status}).` },
        { status: 502 }
      );
    }

    const treeData = (await treeRes.json()) as { tree?: GitHubTreeEntry[] };
    const candidates = (treeData.tree ?? [])
      .filter((entry) => entry.type === "blob" && isLikelySchemaFile(entry.path))
      .sort((a, b) => scoreCandidateFile(b.path) - scoreCandidateFile(a.path))
      .slice(0, 12);

    if (candidates.length === 0) {
      return NextResponse.json(
        {
          error: `No Prisma, Drizzle, or SQL schema files found in ${owner}/${repo}. Try pasting a direct /blob/ file URL.`,
        },
        { status: 404 }
      );
    }

    if (candidates.length === 1) {
      const onlyPath = candidates[0].path;
      const rawUrl = `https://raw.githubusercontent.com/${owner}/${repo}/${defaultBranch}/${onlyPath}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        return NextResponse.json(
          { error: `Found "${onlyPath}" but failed to download raw content.` },
          { status: 502 }
        );
      }
      const filename = onlyPath.split("/").pop() ?? onlyPath;
      return NextResponse.json({
        mode: "file",
        content: fetched.content,
        filename,
        dialect: detectDialectFromFilename(filename, fetched.content),
        repoLabel: `${owner}/${repo}`,
      });
    }

    return NextResponse.json({
      mode: "select",
      owner,
      repo,
      branch: defaultBranch,
      files: candidates.map((c) => c.path),
    });
  } catch {
    return NextResponse.json(
      { error: "Failed to import schema from GitHub." },
      { status: 500 }
    );
  }
}
