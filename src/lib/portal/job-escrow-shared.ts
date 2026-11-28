/** Client-safe peer-help escrow types and labels. */

export const ESCROW_REVIEW_HOURS = 48;
/** Helper must deliver preview + final within this window after funds lock, or poster is auto-refunded. */
export const ESCROW_DELIVERY_HOURS = 72;
export const ESCROW_REVISION_EXTRA_HOURS = 48;
export const ESCROW_MAX_REVISIONS = 2;
export const ESCROW_PREVIEW_MAX_BYTES = 8 * 1024 * 1024;
export const ESCROW_FINAL_MAX_BYTES = 25 * 1024 * 1024;
export const ESCROW_PREVIEW_MIME = ["image/jpeg", "image/png", "image/webp"] as const;
export const ESCROW_FINAL_MIME = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
  "application/zip",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

export type EscrowStatus =
  | "awaiting_funds"
  /** Money held by Honic, no helper picked yet. */
  | "funded"
  | "locked"
  | "delivered"
  | "disputed"
  | "released"
  | "refunded"
  | "cancelled";

export type DeliverableKind = "preview" | "final";

export type JobPayoutStatus = "queued" | "processing" | "paid" | "failed" | "cancelled";

export type EscrowActorRole = "poster" | "helper" | "staff" | "system";

export type PortalJobEscrow = {
  id: string;
  publicId: string;
  jobId: string;
  applicationId: string;
  amountTsh: number;
  status: EscrowStatus;
  paymentReference: string | null;
  lockedAt: string | null;
  deliveredAt: string | null;
  deliveryDeadlineAt: string | null;
  reviewDeadlineAt: string | null;
  releasedAt: string | null;
  refundedAt: string | null;
  disputeReason: string | null;
  disputeOpenedAt: string | null;
  revisionNote: string | null;
  revisionRequestedAt: string | null;
  revisionCount: number;
  isPoster: boolean;
  isHelper: boolean;
  /** Helper payout state once released (null before release). */
  payoutStatus?: JobPayoutStatus | null;
};

export type PortalJobDeliverableMeta = {
  id: string;
  publicId: string;
  kind: DeliverableKind;
  mimeType: string;
  byteSize: number;
  originalName: string;
  createdAt: string;
};

export type PortalJobEscrowEvent = {
  publicId: string;
  eventType: string;
  actorRole: EscrowActorRole;
  message: string;
  createdAt: string;
};

export type StaffEscrowQueueItem = {
  escrowPublicId: string;
  jobPublicId: string;
  jobTitle: string;
  amountTsh: number;
  status: EscrowStatus;
  disputeReason: string | null;
  updatedAt: string;
  href: string;
};

export type StaffPayoutQueueItem = {
  payoutPublicId: string;
  escrowPublicId: string;
  jobPublicId: string;
  amountTsh: number;
  status: JobPayoutStatus;
  network: string | null;
  phone: string | null;
  accountName: string | null;
  updatedAt: string;
  href: string;
};

export type PeerHelpStepKey = "fund" | "work" | "upload" | "check" | "done";

export type PeerHelpStep = {
  key: PeerHelpStepKey;
  label: string;
  detail: string;
  state: "done" | "current" | "upcoming" | "blocked";
};

export function escrowStatusLabel(status: EscrowStatus): string {
  switch (status) {
    case "awaiting_funds":
      return "Awaiting escrow payment";
    case "funded":
      return "Money locked · pick a helper";
    case "locked":
      return "Funds locked · work in progress";
    case "delivered":
      return "Delivered · poster check open";
    case "disputed":
      return "Disputed · Honic reviewing";
    case "released":
      return "Released · helper payout queued";
    case "refunded":
      return "Refunded to poster";
    case "cancelled":
      return "Escrow cancelled";
    default:
      return status;
  }
}

/** Shared activity steps for poster + helper (upload → poster check → release). */
export function peerHelpActivitySteps(
  escrow: PortalJobEscrow,
  deliverables: PortalJobDeliverableMeta[],
): PeerHelpStep[] {
  const hasPreview = deliverables.some((d) => d.kind === "preview");
  const hasFinal = deliverables.some((d) => d.kind === "final");
  const uploaded = hasPreview && hasFinal;
  const status = escrow.status;
  const terminal = status === "released" || status === "refunded" || status === "cancelled";
  const disputed = status === "disputed";

  const fundState: PeerHelpStep["state"] =
    status === "awaiting_funds" ? "current" : "done";
  const workState: PeerHelpStep["state"] =
    status === "awaiting_funds" || status === "funded"
      ? "upcoming"
      : status === "locked" && !uploaded
        ? "current"
        : status === "locked" || status === "delivered" || disputed || terminal
          ? "done"
          : "upcoming";
  const uploadState: PeerHelpStep["state"] =
    status === "awaiting_funds" || status === "funded"
      ? "upcoming"
      : status === "locked" && !uploaded
        ? "current"
        : uploaded || status === "delivered" || disputed || terminal
          ? "done"
          : "upcoming";
  const checkState: PeerHelpStep["state"] =
    terminal
      ? "done"
      : disputed
        ? "blocked"
        : status === "delivered"
          ? "current"
          : "upcoming";
  const doneState: PeerHelpStep["state"] = terminal ? "done" : "upcoming";

  return [
    {
      key: "fund",
      label: "Lock escrow",
      detail: fundState === "current" ? "Poster pays mobile money to lock funds" : "Funds secured",
      state: fundState,
    },
    {
      key: "work",
      label: "Helper works",
      detail:
        status === "funded"
          ? "Pick a helper in Chats to start"
          : escrow.revisionNote && status === "locked"
          ? `Revision requested: ${escrow.revisionNote}`
          : workState === "current"
            ? "Helper prepares the deliverable"
            : "In progress or done",
      state: workState,
    },
    {
      key: "upload",
      label: "Upload files",
      detail: uploaded
        ? "Preview + final on file"
        : hasPreview
          ? "Preview in — final still needed"
          : hasFinal
            ? "Final in — preview still needed"
            : "Preview image + final file",
      state: uploadState,
    },
    {
      key: "check",
      label: "Poster check",
      detail: disputed
        ? "Dispute open — Honic decides"
        : status === "delivered"
          ? "Review watermarked preview"
          : "Opens after both files upload",
      state: checkState,
    },
    {
      key: "done",
      label: status === "refunded" ? "Refunded" : "Release / payout",
      detail:
        status === "released"
          ? "Final unlocked · helper payout queued"
          : status === "refunded"
            ? "Poster refunded"
            : "Confirm, auto-release, or staff decision",
      state: doneState,
    },
  ];
}

/* ---------- Stage + next step (My requests rows, phone action bar) ---------- */

/** Per-request facts the list pages need to say "what happens next". */
export type PeerStageInfo = {
  escrowStatus: EscrowStatus | null;
  pendingOffers: number;
  deliveryDeadlineAt: string | null;
  reviewDeadlineAt: string | null;
  revisionNote: string | null;
  started: boolean;
  payoutStatus: JobPayoutStatus | null;
};

export type PeerStage = {
  /** Short state, e.g. "Helper working". */
  label: string;
  /** One plain sentence: what the viewer should do or expect. */
  next: string;
  /** action = the viewer must do something; wait = someone else; done = finished. */
  tone: "action" | "wait" | "done";
};

function hoursFrom(iso: string | null, now: number): string | null {
  if (!iso || !now) return null;
  const h = Math.max(0, Math.ceil((Date.parse(iso) - now) / 3_600_000));
  if (h <= 1) return "under 1h";
  return h < 48 ? `${h}h` : `${Math.round(h / 24)} days`;
}

/** Poster's view of their own request. */
export function posterStage(jobStatus: string, info: PeerStageInfo | null | undefined, now = 0): PeerStage {
  const st = info?.escrowStatus ?? null;
  const offers = info?.pendingOffers ?? 0;
  const left = hoursFrom(info?.deliveryDeadlineAt ?? null, now);
  const review = hoursFrom(info?.reviewDeadlineAt ?? null, now);
  if (st === "delivered") {
    return { label: "Files ready", next: `Check the preview, then pay or ask for a fix${review ? ` (auto-pays in ${review})` : ""}.`, tone: "action" };
  }
  if (st === "locked") {
    if (info?.revisionNote) return { label: "Fix requested", next: "Waiting for the helper to send updated files.", tone: "wait" };
    return info?.started
      ? { label: "Helper working", next: `Files due${left ? ` in ${left}` : " soon"}. You'll be notified.`, tone: "wait" }
      : { label: "Helper picked", next: "Waiting for the helper to start.", tone: "wait" };
  }
  if (st === "disputed") return { label: "Honic reviewing", next: "A dispute is open. Honic will release or refund.", tone: "wait" };
  if (st === "released") return { label: "Done", next: "Paid. Your final file is ready to download.", tone: "done" };
  if (st === "refunded") return { label: "Refunded", next: "Your money was returned.", tone: "done" };
  if (jobStatus === "closed" || jobStatus === "cancelled") return { label: "Closed", next: "This request is finished.", tone: "done" };
  if (jobStatus === "assigned") return { label: "Taken", next: "You closed this request.", tone: "done" };
  if (st === "awaiting_funds") return { label: "Confirm payment", next: "Approve the mobile-money prompt on your phone.", tone: "action" };
  if (st === "funded") {
    return offers > 0
      ? { label: "Pick a helper", next: `Money locked. ${offers} offer${offers > 1 ? "s" : ""} waiting: pick one.`, tone: "action" }
      : { label: "Money locked", next: "Waiting for offers. You'll be notified.", tone: "wait" };
  }
  return offers > 0
    ? { label: `${offers} offer${offers > 1 ? "s" : ""}`, next: "Chat with helpers, lock your money, then pick one.", tone: "action" }
    : { label: "Waiting for offers", next: "Helpers will offer soon. You'll be notified.", tone: "wait" };
}

/** Helper's view of an offer they sent. */
export function helperStage(appStatus: string, info: PeerStageInfo | null | undefined, now = 0): PeerStage {
  const st = info?.escrowStatus ?? null;
  const left = hoursFrom(info?.deliveryDeadlineAt ?? null, now);
  if (appStatus === "rejected") return { label: "Not picked", next: "The poster chose someone else.", tone: "done" };
  if (appStatus === "withdrawn") return { label: "Withdrawn", next: "You withdrew this offer.", tone: "done" };
  if (appStatus === "pending") return { label: "Offer sent", next: "Chat with the poster while they decide.", tone: "wait" };
  if (st === "locked") {
    if (info?.revisionNote) return { label: "Fix requested", next: `Update your files${left ? ` within ${left}` : ""}.`, tone: "action" };
    return info?.started
      ? { label: "Working", next: `Upload the preview and final file${left ? ` within ${left}` : ""}.`, tone: "action" }
      : { label: "You're selected", next: "Tap Start job, then ask the poster anything in chat.", tone: "action" };
  }
  if (st === "delivered") return { label: "Waiting for check", next: "The poster is checking your files.", tone: "wait" };
  if (st === "disputed") return { label: "Honic reviewing", next: "A dispute is open. Honic will decide.", tone: "wait" };
  if (st === "released") {
    return info?.payoutStatus === "paid"
      ? { label: "Money sent", next: "Your payment was sent to your payout number.", tone: "done" }
      : { label: "Payment released", next: "Honic is sending the money to your payout number.", tone: "wait" };
  }
  if (st === "refunded") return { label: "Ended", next: "The poster was refunded.", tone: "done" };
  return { label: "Selected", next: "Open the request for details.", tone: "wait" };
}
