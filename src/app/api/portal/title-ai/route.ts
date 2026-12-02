import { randomUUID } from "node:crypto";

import { NextResponse, type NextRequest } from "next/server";

import { loadPortalState } from "@/lib/portal/data";
import { geminiReady } from "@/lib/portal/gemini-client";
import { loadGuestLiteratureCatalogue, loadStudentLiteratureCatalogue } from "@/lib/portal/literature-guest-cache";
import {
  AI_DAILY_LIMIT_FREE,
  AI_DAILY_LIMIT_PAID,
  AI_DAILY_LIMIT_STAFF,
  hashIp,
  helpWithTitle,
  matchTitles,
  panelPrep,
  partsPlan,
  refundAiAllowance,
  takeAiAllowance,
  takeGuestAllowance,
  TITLE_AI_MODES,
  type TitleAiMode,
} from "@/lib/portal/title-ai";
import { canReadFullBrief, lockBrief } from "@/lib/portal/brief-access";
import { loadTitleBriefFields } from "@/lib/portal/title-choices";
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";
import { getSupabaseAdminClient } from "@/lib/supabase-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const GUEST_COOKIE = "nx_ai_g";

function guestCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 365,
    path: "/",
  };
}

function fail(message: string, status: number, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ ok: false, message, ...extra }, { status });
}

/** Titles "Ask AI": { mode: "match", text } or { mode: explain|mine|parts|panel|ask, titleId, text? }. */
export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as { mode?: unknown; titleId?: unknown; text?: unknown } | null;
  const mode = String(body?.mode ?? "") as TitleAiMode;
  const text = String(body?.text ?? "").replace(/\s+/g, " ").trim().slice(0, 400);
  const titleId = String(body?.titleId ?? "").trim().slice(0, 200);
  if (!TITLE_AI_MODES.includes(mode)) return fail("Unknown request.", 400);
  if ((mode === "match" || mode === "ask") && text.length < 3) return fail("Type a few words first.", 400);
  if (mode !== "match" && !titleId) return fail("Missing title.", 400);

  const db = getSupabaseAdminClient();
  if (!db || !geminiReady()) return fail("AI help is not available right now.", 503);

  const state = await loadPortalState();
  const { user, profile } = state;
  const guest = !user;
  if (user && !state.isStaff && !profile) return fail("Finish your profile first to use AI help.", 403);

  // Allowance first, refunded if the AI call fails.
  let identity: string;
  let ipIdentity: string | null = null;
  let left: number;
  let limit: number;
  let newGuestId: string | null = null;
  if (guest) {
    const browserId = request.cookies.get(GUEST_COOKIE)?.value?.replace(/[^\w-]/g, "").slice(0, 64) || (newGuestId = randomUUID());
    const ip = (request.headers.get("x-forwarded-for")?.split(",")[0] || request.headers.get("x-real-ip") || "").trim();
    const take = await takeGuestAllowance(db, browserId, ip ? hashIp(ip) : null);
    if (!take.ok) {
      return fail("You used your free AI try. Create a free account to keep asking.", 429, { needAccount: true, left: 0 });
    }
    identity = take.identity;
    ipIdentity = take.ipIdentity;
    left = take.left;
    limit = 1;
  } else {
    limit = state.isStaff
      ? AI_DAILY_LIMIT_STAFF
      : hasActiveDeskPlan(profile?.deskExpiresAt)
        ? AI_DAILY_LIMIT_PAID
        : AI_DAILY_LIMIT_FREE;
    identity = `u:${user.id}`;
    const take = await takeAiAllowance(db, identity, limit);
    if (!take.ok) {
      const upgrade = limit === AI_DAILY_LIMIT_FREE ? " A paid plan gives 30 a day." : "";
      return fail(`You used all ${limit} AI answers for today. More tomorrow.${upgrade}`, 429, { left: 0, limit, upgrade: Boolean(upgrade) });
    }
    left = take.left;
  }
  const refund = async () => {
    await refundAiAllowance(db, identity);
    if (ipIdentity) await refundAiAllowance(db, ipIdentity);
  };

  try {
    const catalogue =
      user && profile && !state.isStaff
        ? await loadStudentLiteratureCatalogue(user.id, profile)
        : await loadGuestLiteratureCatalogue({ forGuest: guest });
    const items = [...catalogue.mine, ...catalogue.items.filter((i) => !catalogue.mine.some((m) => m.id === i.id))];
    const courseNames = new Map(state.courses.map((c) => [c.code, c.name]));
    const courseName = (code: string | null) => (code ? (courseNames.get(code) ?? code) : null);

    let payload: Record<string, unknown>;
    if (mode === "match") {
      const res = await matchTitles(items, text);
      if (!res.ok) {
        await refund();
        return fail(res.error, 502);
      }
      payload = { intro: res.intro, picks: res.picks };
    } else {
      const item = items.find((i) => i.id === titleId);
      if (!item) {
        await refund();
        return fail("This title is not available.", 404);
      }
      const brief = await loadTitleBriefFields(db, item.id).catch(() => null);
      if (mode === "panel") {
        const prep = await panelPrep(item, brief, courseName(item.courseCode));
        if (!prep.ok) {
          await refund();
          return fail(prep.error, 502);
        }
        const response = NextResponse.json({ ok: true, panel: prep.prep, left, limit, guest });
        if (newGuestId) response.cookies.set(GUEST_COOKIE, newGuestId, guestCookieOptions());
        return response;
      }
      if (mode === "parts") {
        const plan = await partsPlan(item, brief, courseName(item.courseCode));
        if (!plan.ok) {
          await refund();
          return fail(plan.error, 502);
        }
        const response = NextResponse.json({ ok: true, parts: plan.plan, left, limit, guest });
        if (newGuestId) response.cookies.set(GUEST_COOKIE, newGuestId, guestCookieOptions());
        return response;
      }
      // Free text answers could recite the write-up, so without a plan the AI sees only the free part.
      const fullBrief = canReadFullBrief({ isStaff: state.isStaff, deskExpiresAt: profile?.deskExpiresAt ?? null });
      const res = fullBrief
        ? await helpWithTitle(item, brief, mode, text, courseName(item.courseCode))
        : await helpWithTitle(lockBrief(item), brief ? lockBrief(brief) : null, mode, text, courseName(item.courseCode));
      if (!res.ok) {
        await refund();
        return fail(res.error, 502);
      }
      payload = { answer: res.answer };
    }
    const response = NextResponse.json({ ok: true, ...payload, left, limit, guest });
    if (newGuestId) {
      response.cookies.set(GUEST_COOKIE, newGuestId, guestCookieOptions());
    }
    return response;
  } catch {
    await refund();
    return fail("AI help failed. Try again.", 500);
  }
}
