import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, AlertCircle } from "lucide-react";
import { QuarryWorkspace } from "@/components/QuarryWorkspace";
import { StudioSkeletonShell } from "@/components/ui/Skeleton";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { PublicWorkspaceSnapshot } from "@/lib/supabase/types";

const SAFE_SHORT_ID_RE = /^[a-zA-Z0-9_-]{4,32}$/;
const PUBLIC_SNAPSHOT_COLUMNS =
  "short_id, name, schema_format, schema_code, base_scale, workload, applied_fixes, health_score, updated_at";

interface SharedWorkspacePageProps {
  params: Promise<{ shortId: string }>;
}

async function SharedWorkspaceLoader({
  params,
}: {
  params: Promise<{ shortId: string }>;
}) {
  const { shortId } = await params;

  if (!SAFE_SHORT_ID_RE.test(shortId)) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#0B0B0E] border border-white/[0.09] p-6 text-center space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
          <AlertCircle className="w-7 h-7 text-[#FB7185] mx-auto" aria-hidden="true" />
          <h1 className="text-base font-semibold">Shared Workspace Not Found</h1>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            This share link identifier is invalid or malformed.
          </p>
          <Link
            href="/studio"
            className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Launch Fresh Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const supabase = await createSupabaseServerClient();

  if (!supabase) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#0B0B0E] border border-white/[0.09] p-6 text-center space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
          <AlertCircle className="w-7 h-7 text-[#F59E0B] mx-auto" aria-hidden="true" />
          <h1 className="text-base font-semibold">Cloud Share Unavailable</h1>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            Supabase environment variables are not configured on this deployment. You can still launch Quarry Studio directly in Guest Mode.
          </p>
          <Link
            href="/studio"
            className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Open Quarry Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const { data, error } = await supabase
    .from("workspaces")
    .select(PUBLIC_SNAPSHOT_COLUMNS)
    .eq("short_id", shortId)
    .eq("is_public", true)
    .maybeSingle();

  if (error || !data) {
    return (
      <div className="min-h-screen bg-[#050505] text-[#FAFAFA] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-xl bg-[#0B0B0E] border border-white/[0.09] p-6 text-center space-y-4 shadow-[0_20px_50px_rgba(0,0,0,0.8)]">
          <AlertCircle className="w-7 h-7 text-[#FB7185] mx-auto" aria-hidden="true" />
          <h1 className="text-base font-semibold">Shared Workspace Not Found</h1>
          <p className="text-xs text-[#A1A1AA] leading-relaxed">
            Snapshot <code className="font-mono text-[#FAFAFA]">{shortId}</code> does not exist or is set to private.
          </p>
          <Link
            href="/studio"
            className="h-9 px-4 rounded-lg bg-white hover:bg-zinc-200 text-[#050505] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <span>Launch Fresh Studio</span>
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    );
  }

  const record = data as PublicWorkspaceSnapshot;
  return <QuarryWorkspace key={record.short_id} initialCloudWorkspace={record} />;
}

export default function SharedWorkspacePage({ params }: SharedWorkspacePageProps) {
  return (
    <Suspense fallback={<StudioSkeletonShell />}>
      <SharedWorkspaceLoader params={params} />
    </Suspense>
  );
}
