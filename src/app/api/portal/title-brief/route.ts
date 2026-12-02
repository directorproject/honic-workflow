import { NextResponse, type NextRequest } from "next/server";

import { canReadFullBrief, lockBrief } from "@/lib/portal/brief-access";
import { getPortalUser } from "@/lib/portal/data";
import { loadTitleBriefFields } from "@/lib/portal/title-choices";
import { isStaffUser } from "@/lib/auth-staff";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lazy brief for literature list expand — keeps the catalogue cache under 2MB. */
export async function GET(request: NextRequest) {
  const id = request.nextUrl.searchParams.get("id")?.trim() ?? "";
  if (!id || id.length > 200) {
    return NextResponse.json({ ok: false, message: "Missing title id." }, { status: 400 });
  }

  const db = getSupabaseAdminClient();
  if (!db) return NextResponse.json({ ok: false, message: "Unavailable." }, { status: 503 });

  try {
    const [brief, user] = await Promise.all([loadTitleBriefFields(db, id), getPortalUser()]);
    if (!brief) return NextResponse.json({ ok: false, message: "Title not found." }, { status: 404 });
    // Full brief only for staff or an active plan / trial; everyone else gets the trimmed version.
    let full = false;
    if (user) {
      if (isStaffUser(user)) full = true;
      else {
        const { data: profile } = await db.from("student_profiles").select("desk_expires_at").eq("user_id", user.id).maybeSingle();
        full = canReadFullBrief({ deskExpiresAt: profile?.desk_expires_at ? String(profile.desk_expires_at) : null });
      }
    }
    return NextResponse.json(
      { ok: true, brief: full ? brief : lockBrief(brief) },
      { headers: { "Cache-Control": "private, max-age=120" } },
    );
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Could not load brief." },
      { status: 500 },
    );
  }
}
