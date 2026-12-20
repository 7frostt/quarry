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

const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 MB
const ALLOWED_GITHUB_HOSTS = new Set(["api.github.com", "raw.githubusercontent.com"]);
const SAFE_GITHUB_SEGMENT_RE = /^[a-zA-Z0-9._-]+$/;
const SAFE_BRANCH_RE = /^[a-zA-Z0-9._/-]+$/;
const FETCH_TIMEOUT_MS = 10_000;

function isValidSegment(segment: string): boolean {
  return (
    Boolean(segment) &&
    segment !== "." &&
    segment !== ".." &&
    SAFE_GITHUB_SEGMENT_RE.test(segment)
  );
}

function isSafeBranch(branch: string): boolean {
  if (
    !branch ||
    branch.startsWith("/") ||
    branch.endsWith("/") ||
    branch.includes("\\") ||
    branch.includes("..") ||
    !SAFE_BRANCH_RE.test(branch)
  ) {
    return false;
  }
  return branch.split("/").every((seg) => Boolean(seg) && seg !== "." && seg !== "..");
}

function isSafeRepoPath(filePath: string): boolean {
  if (
    !filePath ||
    filePath.startsWith("/") ||
    filePath.includes("\\") ||
    filePath.includes("?") ||
    filePath.includes("#") ||
    /[\u0000-\u001F\u007F]/.test(filePath) ||
    /%2e/i.test(filePath) ||
    /%2f/i.test(filePath) ||
    /%5c/i.test(filePath)
  ) {
    return false;
  }
  const parts = filePath.split("/");
  return parts.every((seg) => Boolean(seg) && seg !== "." && seg !== "..");
}

function assertAllowedGitHubUrl(rawUrl: string): URL {
  const parsed = new URL(rawUrl);
  if (
    parsed.protocol !== "https:" ||
    !ALLOWED_GITHUB_HOSTS.has(parsed.hostname) ||
    parsed.username !== "" ||
    parsed.password !== "" ||
    parsed.port !== ""
  ) {
    throw new Error("Disallowed upstream host.");
  }
  return parsed;
}

async function safeGitHubFetch(
  rawUrl: string,
  headers: Record<string, string>
): Promise<Response> {
  let currentUrl = assertAllowedGitHubUrl(rawUrl).toString();
  const maxRedirects = 2;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    let res: Response;
    try {
      res = await fetch(currentUrl, {
        headers,
        cache: "no-store",
        redirect: "manual",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (
      res.status === 301 ||
      res.status === 302 ||
      res.status === 303 ||
      res.status === 307 ||
      res.status === 308
    ) {
      const location = res.headers.get("location");
      if (!location || hop === maxRedirects) {
        throw new Error("Too many or invalid redirects.");
      }
      const nextUrl = new URL(location, currentUrl);
      currentUrl = assertAllowedGitHubUrl(nextUrl.toString()).toString();
      continue;
    }

    return res;
  }

  throw new Error("Redirect limit exceeded.");
}

async function fetchRawFile(rawUrl: string): Promise<
  | { ok: true; content: string }
  | { ok: false; status: number; tooLarge?: boolean }
> {
  const res = await safeGitHubFetch(rawUrl, {
    "User-Agent": "Quarry-Schema-Importer",
  });
  if (!res.ok) {
    return { ok: false, status: res.status };
  }

  const contentLengthHeader = res.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > MAX_FILE_BYTES) {
      return { ok: false, status: 413, tooLarge: true };
    }
  }

  if (!res.body) {
    const content = await res.text();
    if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
      return { ok: false, status: 413, tooLarge: true };
    }
    return { ok: true, content };
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      totalBytes += value.byteLength;
      if (totalBytes > MAX_FILE_BYTES) {
        await reader.cancel();
        return { ok: false, status: 413, tooLarge: true };
      }
      chunks.push(value);
    }
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const content = new TextDecoder("utf-8").decode(merged);
  return { ok: true, content };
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
      let parsedRaw: URL;
      try {
        parsedRaw = new URL(rawInput);
      } catch {
        return NextResponse.json(
          { error: "Invalid raw GitHub URL." },
          { status: 400 }
        );
      }

      if (
        parsedRaw.protocol !== "https:" ||
        parsedRaw.hostname !== "raw.githubusercontent.com" ||
        parsedRaw.username !== "" ||
        parsedRaw.password !== "" ||
        parsedRaw.port !== ""
      ) {
        return NextResponse.json(
          { error: "Only HTTPS raw.githubusercontent.com URLs are allowed." },
          { status: 400 }
        );
      }

      const rawSegments = parsedRaw.pathname.split("/").filter(Boolean);
      if (rawSegments.length < 4) {
        return NextResponse.json(
          { error: "Raw URL must include /owner/repo/branch/file." },
          { status: 400 }
        );
      }
      const [owner, repo, branch, ...pathParts] = rawSegments;
      const decodedPath = pathParts.map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return "";
        }
      }).join("/");

      if (!isValidSegment(owner) || !isValidSegment(repo) || !isSafeBranch(branch) || !isSafeRepoPath(decodedPath)) {
        return NextResponse.json(
          { error: "Invalid repository owner, branch, or file path." },
          { status: 400 }
        );
      }

      const canonicalRawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${branch.split("/").map(encodeURIComponent).join("/")}/${decodedPath.split("/").map(encodeURIComponent).join("/")}`;
      const fetched = await fetchRawFile(canonicalRawUrl);
      if (!fetched.ok) {
        if (fetched.tooLarge) {
          return NextResponse.json(
            { error: "Schema file exceeds the 2 MB limit." },
            { status: 413 }
          );
        }
        return NextResponse.json(
          { error: `Could not fetch raw file (HTTP ${fetched.status}).` },
          { status: fetched.status === 404 ? 404 : 502 }
        );
      }
      const filename = decodedPath.split("/").pop() ?? "schema.sql";
      return NextResponse.json({
        mode: "file",
        content: fetched.content,
        filename,
        dialect: detectDialectFromFilename(filename, fetched.content),
        repoLabel: `${owner}/${repo}`,
      });
    }

    // 2. Direct GitHub blob URL -> convert to raw.githubusercontent.com
    const blobMatch = rawInput.match(
      /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/blob\/([^/]+)\/(.+?)(?:\?.*)?$/i
    );
    if (blobMatch) {
      const [, owner, repo, branch, filePath] = blobMatch;
      if (!isValidSegment(owner) || !isValidSegment(repo) || !isSafeBranch(branch) || !isSafeRepoPath(filePath)) {
        return NextResponse.json(
          { error: "Invalid GitHub owner, repository, branch, or file path." },
          { status: 400 }
        );
      }
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${branch.split("/").map(encodeURIComponent).join("/")}/${filePath.split("/").map(encodeURIComponent).join("/")}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        if (fetched.tooLarge) {
          return NextResponse.json(
            { error: "Schema file exceeds the 2 MB limit." },
            { status: 413 }
          );
        }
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
    if (!isValidSegment(owner) || !isValidSegment(repo)) {
      return NextResponse.json(
        { error: "Invalid GitHub owner or repository name." },
        { status: 400 }
      );
    }
    const headers = githubHeaders();

    const repoRes = await safeGitHubFetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      headers
    );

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
    if (!isSafeBranch(defaultBranch)) {
      return NextResponse.json(
        { error: "Repository default branch contains unsupported characters." },
        { status: 400 }
      );
    }

    // If caller picked a specific file from a previous multi-file response
    if (body.filePath) {
      if (!isSafeRepoPath(body.filePath)) {
        return NextResponse.json(
          { error: "Invalid schema file path." },
          { status: 400 }
        );
      }
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${defaultBranch.split("/").map(encodeURIComponent).join("/")}/${body.filePath.split("/").map(encodeURIComponent).join("/")}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        if (fetched.tooLarge) {
          return NextResponse.json(
            { error: "Schema file exceeds the 2 MB limit." },
            { status: 413 }
          );
        }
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

    const treeRes = await safeGitHubFetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(defaultBranch)}?recursive=1`,
      headers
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
      .filter(
        (entry) =>
          entry.type === "blob" &&
          isSafeRepoPath(entry.path) &&
          isLikelySchemaFile(entry.path) &&
          (entry.size === undefined || entry.size <= MAX_FILE_BYTES)
      )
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
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${defaultBranch.split("/").map(encodeURIComponent).join("/")}/${onlyPath.split("/").map(encodeURIComponent).join("/")}`;
      const fetched = await fetchRawFile(rawUrl);
      if (!fetched.ok) {
        if (fetched.tooLarge) {
          return NextResponse.json(
            { error: "Schema file exceeds the 2 MB limit." },
            { status: 413 }
          );
        }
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
