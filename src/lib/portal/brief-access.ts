/**
 * Who may read a title's full write-up, and the trimmed version everyone else gets.
 *
 * Full brief (all specific objectives, recommendations, references): staff, or any active
 * plan including the starter pass (stored as trial). Guests and free accounts get the problem statement,
 * the main objective and the first specific objective, and the rest is never sent to the browser.
 *
 * Source links are separate: only document access (paid plan or the one-off unlock) gets the
 * real URL; everyone else gets LOCKED_SOURCE so the page can say a file exists.
 */
import { hasActiveDeskPlan } from "@/lib/portal/title-limits";

export const LOCKED_SOURCE = "locked:source";

export function canReadFullBrief(input: { isStaff?: boolean; deskExpiresAt?: string | null }): boolean {
  return Boolean(input.isStaff) || hasActiveDeskPlan(input.deskExpiresAt);
}

type BriefFields = {
  specificObjectives?: string | null;
  limitations?: string | null;
  references?: string | null;
  briefLocked?: BriefLock | null;
};

export type BriefLock = { moreObjectives: number; recommendations: boolean; references: boolean };

function splitLines(text: string | null | undefined): string[] {
  return String(text ?? "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** Same object with the paid part of the brief removed. */
export function lockBrief<T extends BriefFields>(brief: T): T {
  const lines = splitLines(brief.specificObjectives);
  const lock: BriefLock = {
    moreObjectives: Math.max(0, lines.length - 1),
    recommendations: Boolean(brief.limitations?.trim()),
    references: Boolean(brief.references?.trim()),
  };
  return {
    ...brief,
    specificObjectives: lines[0] ?? null,
    limitations: null,
    references: null,
    briefLocked: lock,
  };
}

/** Real source URL only with document access; otherwise a marker that a file exists. */
export function gateSourceUrl(url: string | null | undefined, canViewDocuments: boolean): string | null {
  if (!url) return null;
  return canViewDocuments ? url : LOCKED_SOURCE;
}

/** Prepare a catalogue item for the browser. */
export function gateTitleItem<T extends BriefFields & { sourceUrl?: string | null }>(
  item: T,
  access: { fullBrief: boolean; documents: boolean },
): T {
  const out = access.fullBrief ? item : lockBrief(item);
  return { ...out, sourceUrl: gateSourceUrl(item.sourceUrl, access.documents) };
}
