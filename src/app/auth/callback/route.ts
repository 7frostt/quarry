import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

function sanitizeNextPath(raw: string | null, origin: string): string {
  if (!raw) return "/studio";
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    /[\u0000-\u001F\u007F\s]/.test(raw)
  ) {
    return "/studio";
  }

  try {
    const resolved = new URL(raw, origin);
    if (
      resolved.origin !== origin ||
      !resolved.pathname.startsWith("/") ||
      resolved.pathname.startsWith("//")
    ) {
      return "/studio";
    }
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return "/studio";
  }
}

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const nextPath = sanitizeNextPath(searchParams.get("next"), origin);

  if (!code) {
    return NextResponse.redirect(`${origin}/studio?auth_error=oauth`);
  }

  const supabase = await createSupabaseServerClient();
  if (!supabase) {
    return NextResponse.redirect(`${origin}/studio?auth_error=oauth`);
  }

  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(`${origin}/studio?auth_error=oauth`);
  }

  return NextResponse.redirect(`${origin}${nextPath}`);
}
