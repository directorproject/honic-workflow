"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";

import type { PortalResult } from "@/app/portal/auth-actions";
import {
  portalEscrowConfirmAction,
  portalEscrowDisputeAction,
  portalEscrowPreviewTokenAction,
  portalEscrowRegisterUploadAction,
  portalEscrowRevisionAction,
  portalEscrowStartAction,
  portalEscrowUploadUrlAction,
  portalSavePeerPayoutAction,
  portalUseSavedPayoutAction,
} from "@/app/portal/job-actions";
import { IconCheck, IconClock, IconShield } from "@/components/zimamoto/icons";
import { PAYMENT_NETWORKS } from "@/lib/portal/config";
import {
  ESCROW_DELIVERY_HOURS,
  ESCROW_MAX_REVISIONS,
  ESCROW_REVIEW_HOURS,
  escrowStatusLabel,
  peerHelpActivitySteps,
  type PortalJobDeliverableMeta,
  type PortalJobEscrow,
  type PortalJobEscrowEvent,
} from "@/lib/portal/job-escrow-shared";
import { toUserError } from "@/lib/portal/user-errors";

const CARD = "rounded-2xl border border-dash-border bg-dash-surface shadow-sm";
const INPUT =
  "w-full rounded-xl border border-dash-border bg-dash-canvas px-3 py-2.5 text-sm text-dash-foreground outline-none focus:border-dash-accent";
const PRIMARY =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-dash-accent px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-60";
const SOFT =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-dash-border bg-dash-muted/40 px-4 py-2.5 text-sm font-semibold text-dash-foreground disabled:opacity-60";

function formatTsh(n: number) {
  return `TSh ${Math.round(n).toLocaleString()}`;
}

async function sha256Hex(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function subscribeMinute(onTick: () => void) {
  const t = window.setInterval(onTick, 60_000);
  return () => window.clearInterval(t);
}
/** Current time rounded to the minute (0 during server render). */
function useNow(): number {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / 60_000) * 60_000,
    () => 0,
  );
}

function hoursLeft(iso: string | null, now: number): number | null {
  if (!iso || !now) return null;
  return Math.max(0, Math.ceil((Date.parse(iso) - now) / 3_600_000));
}

function leftLabel(h: number): string {
  if (h <= 1) return "under 1h";
  if (h < 48) return `${h}h`;
  return `${Math.round(h / 24)} days`;
}

const STEP_SHORT: Record<string, string> = {
  fund: "Money locked",
  upload: "Work & files",
  check: "Check",
  done: "Paid",
};

/** One plain sentence for the person looking at the panel. */
function nextStepText(
  escrow: PortalJobEscrow,
  opts: {
    peerPayoutSaved: boolean;
    deliverH: number | null;
    reviewH: number | null;
    hasPreview: boolean;
    hasFinal: boolean;
    started: boolean;
  },
): { title: string; body: string } {
  const { status } = escrow;
  const deliver = opts.deliverH != null ? leftLabel(opts.deliverH) : `${ESCROW_DELIVERY_HOURS}h`;
  const review = opts.reviewH != null ? leftLabel(opts.reviewH) : `${ESCROW_REVIEW_HOURS}h`;
  if (status === "disputed") {
    return { title: "Honic is reviewing", body: "A dispute is open. Honic checks the chat and files, then releases or refunds the money." };
  }
  if (escrow.isHelper) {
    if (status === "locked" && !opts.started) {
      return {
        title: "You're selected! Start the job",
        body: opts.peerPayoutSaved
          ? "Tap Start job so the poster knows you're on it. Not sure about something? Ask in the chat first."
          : "Set where we pay you, then tap Start job. Not sure about something? Ask in the chat first.",
      };
    }
    if (status === "locked" && !opts.peerPayoutSaved) {
      return { title: "Set where we pay you", body: "Choose your payout number so we can pay you when the poster releases." };
    }
    if (status === "locked") {
      const missing = !opts.hasPreview && !opts.hasFinal ? "a preview image and the final file" : !opts.hasPreview ? "the preview image" : "the final file";
      return {
        title: escrow.revisionNote ? "Fix requested: update your files" : `Upload ${missing}`,
        body: `You have ${deliver} left. If nothing is uploaded in time, the poster is refunded.`,
      };
    }
    if (status === "delivered") {
      return { title: "Waiting for the poster to check", body: `If they don't respond in ${review}, the money is released to you automatically.` };
    }
    if (status === "released") {
      return escrow.payoutStatus === "paid"
        ? { title: "Money sent", body: "Your payment was sent to your payout number. Thanks for helping!" }
        : { title: "Payment released", body: "The poster confirmed. Honic is sending the money to your payout number." };
    }
    if (status === "refunded") return { title: "The poster was refunded", body: "This job has ended without payment." };
    return { title: escrowStatusLabel(status), body: "" };
  }
  if (escrow.isPoster) {
    if (status === "awaiting_funds") return { title: "Approve the payment on your phone", body: "Enter your mobile-money PIN. This updates by itself." };
    if (status === "funded") return { title: "Pick a helper", body: "Your money is locked. Open a helper's chat below and tap Pick." };
    if (status === "locked" && escrow.revisionNote) {
      return { title: "Fix requested", body: `Waiting for the helper to send updated files (${deliver} left).` };
    }
    if (status === "locked") {
      return opts.started
        ? { title: "The helper is working", body: `They have ${deliver} to upload a preview and the final file, or you get a full refund.` }
        : { title: "Waiting for the helper to start", body: `They've been told they're picked. Files are due within ${deliver}.` };
    }
    if (status === "delivered") {
      return { title: "Check the work", body: `Look at the preview, then release payment or ask for a fix. Auto-release in ${review}.` };
    }
    if (status === "released") return { title: "Done", body: "Payment released. Your final file is ready to download." };
    if (status === "refunded") return { title: "You were refunded", body: "Your money is on its way back to you." };
    return { title: escrowStatusLabel(status), body: "" };
  }
  return { title: escrowStatusLabel(status), body: "" };
}

export function JobEscrowPanel({
  escrow,
  deliverables,
  events = [],
  peerPayoutSaved,
  savedPayout = null,
  isStaff = false,
}: {
  escrow: PortalJobEscrow;
  deliverables: PortalJobDeliverableMeta[];
  events?: PortalJobEscrowEvent[];
  peerPayoutSaved: boolean;
  /** Helper's general payout account (masked), offered as a one-tap payout number. */
  savedPayout?: { network: string; phoneTail: string } | null;
  isStaff?: boolean;
}) {
  const now = useNow();
  const preview = deliverables.find((d) => d.kind === "preview") ?? null;
  const finalFile = deliverables.find((d) => d.kind === "final") ?? null;
  const steps = peerHelpActivitySteps(escrow, deliverables);
  const reviewH = escrow.status === "delivered" ? hoursLeft(escrow.reviewDeadlineAt, now) : null;
  const deliverH = escrow.status === "locked" ? hoursLeft(escrow.deliveryDeadlineAt, now) : null;
  const started = events.some((e) => e.eventType === "helper_started");
  const next = nextStepText(escrow, {
    peerPayoutSaved,
    deliverH,
    reviewH,
    hasPreview: Boolean(preview),
    hasFinal: Boolean(finalFile),
    started,
  });
  const working = escrow.status === "locked" || escrow.status === "delivered";
  const clock =
    deliverH != null ? `${leftLabel(deliverH)} to deliver` : reviewH != null ? `${leftLabel(reviewH)} to check` : null;

  return (
    <section className={`${CARD} overflow-hidden`} aria-label="Protected payment">
      {/* Amount + plain status */}
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="min-w-0">
          <p className="text-dash-muted-foreground flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.16em] uppercase">
            <IconShield size={13} /> Protected payment
          </p>
          <p className="text-dash-foreground mt-1.5 text-3xl leading-none font-bold tabular-nums">{formatTsh(escrow.amountTsh)}</p>
          <p className="text-dash-muted-foreground mt-1.5 text-sm">{escrowStatusLabel(escrow.status)}</p>
        </div>
        <div className="flex w-full items-center gap-3 sm:w-auto sm:flex-col sm:items-end sm:gap-1.5">
          {clock ? (
            <span className="border-dash-border text-dash-foreground inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold tabular-nums">
              <IconClock size={13} /> {clock}
            </span>
          ) : null}
          <span className="text-dash-muted-foreground text-[11px] tabular-nums">Ref {escrow.publicId.slice(0, 8)}</span>
        </div>
      </div>

      <div className="px-5 pb-5">
        <StepLine steps={steps} refunded={escrow.status === "refunded"} />
      </div>

      {/* What the viewer should do now */}
      <div className="border-dash-border bg-dash-muted/30 space-y-4 border-t p-5">
        <div>
          <p className="text-dash-muted-foreground text-[11px] font-semibold tracking-[0.16em] uppercase">
            {escrow.isPoster || escrow.isHelper ? "Your next step" : "Status"}
          </p>
          <p className="text-dash-foreground mt-1 text-base font-bold">{next.title}</p>
          {next.body ? <p className="text-dash-muted-foreground mt-0.5 text-sm leading-relaxed">{next.body}</p> : null}
        </div>

        {escrow.revisionNote && escrow.status === "locked" ? (
          <p className="border-dash-foreground bg-dash-card text-dash-foreground rounded-r-xl border-l-4 px-3 py-2 text-sm">
            <span className="font-semibold">
              Fix requested{escrow.revisionCount ? ` (${escrow.revisionCount}/${ESCROW_MAX_REVISIONS})` : ""}:
            </span>{" "}
            {escrow.revisionNote}
          </p>
        ) : null}

        {escrow.status === "disputed" && escrow.disputeReason ? (
          <p className="border-dash-foreground bg-dash-card text-dash-foreground rounded-r-xl border-l-4 px-3 py-2 text-sm">
            <span className="font-semibold">Dispute reason:</span> {escrow.disputeReason}
          </p>
        ) : null}

        {escrow.isHelper && !peerPayoutSaved && working ? (
          <PickedPayoutCard amountTsh={escrow.amountTsh} savedPayout={savedPayout} />
        ) : null}

        {escrow.isHelper && escrow.status === "locked" ? (
          <div className="flex flex-wrap gap-2">
            {!started ? <StartJobButton escrowPublicId={escrow.publicId} /> : null}
            <a href="#peer-chat" className={`${SOFT} flex-1 sm:flex-none`}>
              Ask the poster
            </a>
          </div>
        ) : null}

        {escrow.isHelper && working && (started || preview || finalFile || escrow.revisionNote) ? (
          <HelperUploadZone
            escrowPublicId={escrow.publicId}
            hasPreview={Boolean(preview)}
            hasFinal={Boolean(finalFile)}
            revisionNote={escrow.status === "locked" ? escrow.revisionNote : null}
          />
        ) : null}

        {escrow.isHelper && !peerPayoutSaved && !working ? <PeerPayoutForm /> : null}

        {preview && (escrow.isPoster || escrow.isHelper) && ["delivered", "disputed", "released"].includes(escrow.status) ? (
          <SecurePreviewVault deliverablePublicId={preview.publicId} watermarkHint={`NEXIS·${escrow.publicId.slice(0, 8)}`} />
        ) : null}

        {escrow.isPoster && escrow.status === "delivered" ? (
          <PosterReviewActions escrowPublicId={escrow.publicId} revisionCount={escrow.revisionCount} />
        ) : null}

        {escrow.status === "released" && finalFile ? (
          <a href={`/api/portal/jobs/deliverable?id=${encodeURIComponent(finalFile.publicId)}`} className={`${PRIMARY} w-full sm:w-auto`}>
            Download final file
          </a>
        ) : null}

        {isStaff && escrow.status === "disputed" ? <StaffResolve escrowPublicId={escrow.publicId} /> : null}
      </div>

      <details className="border-dash-border group border-t">
        <summary className="hover:bg-dash-muted/40 flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span className="text-dash-foreground">
            Activity{events.length ? <span className="text-dash-muted-foreground font-normal"> · {events.length}</span> : null}
          </span>
          <span className="text-dash-muted-foreground text-xs">
            <span className="group-open:hidden">Show</span>
            <span className="hidden group-open:inline">Hide</span>
          </span>
        </summary>
        <div className="px-5 pb-4">
          <SharedActivityFeed events={events} />
        </div>
      </details>

      <details className="border-dash-border group border-t">
        <summary className="hover:bg-dash-muted/40 flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-3 text-sm font-semibold [&::-webkit-details-marker]:hidden">
          <span className="text-dash-foreground">How your money is protected</span>
          <span className="text-dash-muted-foreground text-xs">
            <span className="group-open:hidden">Show</span>
            <span className="hidden group-open:inline">Hide</span>
          </span>
        </summary>
        <ul className="text-dash-muted-foreground grid gap-2 px-5 pb-4 text-sm leading-relaxed">
          <li>Honic holds the money. The helper is not paid until the poster releases it (or it auto-releases).</li>
          <li>The helper has {ESCROW_DELIVERY_HOURS}h after being picked to upload. No upload means a full refund.</li>
          <li>The poster sees a watermarked preview first and has {ESCROW_REVIEW_HOURS}h to release, ask for a fix, or open a dispute.</li>
          <li>Chats are deleted about 96h after the job ends.</li>
        </ul>
      </details>
    </section>
  );
}

function StartJobButton({ escrowPublicId }: { escrowPublicId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  return (
    <>
      <button
        type="button"
        disabled={pending}
        className={`${PRIMARY} flex-1 sm:flex-none`}
        onClick={() => {
          setStatus(null);
          startTransition(async () => {
            const res = await portalEscrowStartAction(escrowPublicId);
            setStatus(res);
            if (res.ok) router.refresh();
          });
        }}
      >
        {pending ? "Starting…" : "Start job"}
      </button>
      {status && !status.ok ? <p className="w-full text-xs text-red-600">{toUserError(status.message ?? "")}</p> : null}
    </>
  );
}

/** Simple dot-and-line progress: done = filled, current = accent, upcoming = outline. */
function StepLine({ steps, refunded }: { steps: ReturnType<typeof peerHelpActivitySteps>; refunded: boolean }) {
  return (
    <ol className="grid grid-cols-4" aria-label="Progress">
      {steps
        .filter((step) => step.key !== "work")
        .map((step, i) => {
        const done = step.state === "done";
        const current = step.state === "current";
        const blocked = step.state === "blocked";
        return (
          <li key={step.key} className="relative flex flex-col items-center text-center" aria-current={current ? "step" : undefined}>
            {i > 0 ? (
              <span
                aria-hidden
                className={`absolute top-3.5 right-1/2 h-0.5 w-full ${step.state === "upcoming" ? "bg-dash-border" : "bg-dash-foreground"}`}
              />
            ) : null}
            <span
              className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-bold tabular-nums ${
                done
                  ? "bg-dash-foreground text-dash-card"
                  : current
                    ? "bg-dash-accent ring-dash-accent/20 text-white ring-4"
                    : blocked
                      ? "border-dash-foreground bg-dash-card text-dash-foreground border-2"
                      : "border-dash-border bg-dash-card text-dash-muted-foreground border"
              }`}
            >
              {done ? <IconCheck size={13} /> : blocked ? "!" : i + 1}
            </span>
            <span
              className={`mt-1.5 px-0.5 text-[11px] leading-tight font-semibold ${
                current || blocked ? "text-dash-foreground" : "text-dash-muted-foreground"
              }`}
            >
              {step.key === "done" && refunded ? "Refunded" : (STEP_SHORT[step.key] ?? step.label)}
            </span>
          </li>
          );
        })}
    </ol>
  );
}

function SharedActivityFeed({ events }: { events: PortalJobEscrowEvent[] }) {
  if (!events.length) {
    return <p className="text-dash-muted-foreground text-sm">Uploads, checks and payments will show here for both sides.</p>;
  }
  const latest = events.slice(-10).reverse();
  return (
    <ul className="border-dash-border space-y-3 border-l pl-4">
      {latest.map((ev) => (
        <li key={ev.publicId} className="relative text-sm leading-snug">
          <span aria-hidden className="bg-dash-border absolute top-1.5 -left-[1.3rem] h-2 w-2 rounded-full" />
          <p className="text-dash-foreground">{ev.message}</p>
          <p className="text-dash-muted-foreground mt-0.5 text-xs">
            <span className="capitalize">{ev.actorRole}</span> ·{" "}
            {new Date(ev.createdAt).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
          </p>
        </li>
      ))}
    </ul>
  );
}

function HelperUploadZone({
  escrowPublicId,
  hasPreview,
  hasFinal,
  revisionNote = null,
}: {
  escrowPublicId: string;
  hasPreview: boolean;
  hasFinal: boolean;
  revisionNote?: string | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);

  function upload(kind: "preview" | "final", file: File | null) {
    if (!file) return;
    setStatus(null);
    startTransition(async () => {
      const urlRes = await portalEscrowUploadUrlAction({
        escrowPublicId,
        kind,
        fileName: file.name,
        mimeType: file.type || "application/octet-stream",
        byteSize: file.size,
      });
      if (!urlRes.ok || !urlRes.uploadUrl || !urlRes.storagePath) {
        setStatus({ ok: false, message: urlRes.message || "Could not start upload." });
        return;
      }
      const put = await fetch(urlRes.uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type || "application/octet-stream" },
        body: file,
      });
      if (!put.ok) {
        setStatus({ ok: false, message: "Upload failed. Try again." });
        return;
      }
      const digest = await sha256Hex(file);
      const reg = await portalEscrowRegisterUploadAction({
        escrowPublicId,
        kind,
        storagePath: urlRes.storagePath,
        mimeType: file.type || "application/octet-stream",
        byteSize: file.size,
        originalName: file.name,
        contentSha256: digest,
      });
      setStatus(reg);
      if (reg.ok) router.refresh();
    });
  }

  return (
    <div className="border-dash-border bg-dash-card divide-dash-border divide-y rounded-xl border">
      <UploadRow
        label="Preview image"
        hint="JPG, PNG or WebP. The poster sees it watermarked."
        done={hasPreview}
        redo={Boolean(revisionNote)}
        accept="image/jpeg,image/png,image/webp"
        disabled={pending}
        onFile={(f) => upload("preview", f)}
      />
      <UploadRow
        label="Final file"
        hint="PDF, Word, PowerPoint, image or ZIP. Unlocked after release."
        done={hasFinal}
        redo={Boolean(revisionNote)}
        accept=".pdf,.png,.jpg,.jpeg,.webp,.zip,.pptx,.docx,application/pdf"
        disabled={pending}
        onFile={(f) => upload("final", f)}
      />
      {pending || status ? (
        <p role="status" className={`px-4 py-2.5 text-xs ${status && !status.ok ? "text-red-600" : "text-dash-foreground"}`}>
          {pending ? "Uploading…" : status?.ok ? status.message : toUserError(status?.message ?? "")}
        </p>
      ) : null}
    </div>
  );
}

function UploadRow({
  label,
  hint,
  done,
  redo,
  accept,
  disabled,
  onFile,
}: {
  label: string;
  hint: string;
  done: boolean;
  redo: boolean;
  accept: string;
  disabled: boolean;
  onFile: (file: File | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <div className="flex min-w-0 flex-1 basis-48 items-start gap-2.5">
        <span
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
            done ? "bg-dash-foreground text-dash-card" : "border-dash-border border"
          }`}
        >
          {done ? <IconCheck size={11} /> : null}
        </span>
        <div className="min-w-0">
          <p className="text-dash-foreground text-sm font-semibold">
            {label} <span className="text-dash-muted-foreground font-normal">{done ? "· uploaded" : "· needed"}</span>
          </p>
          <p className="text-dash-muted-foreground text-xs">{hint}</p>
        </div>
      </div>
      <label className={`${done && !redo ? SOFT : PRIMARY} !py-2 cursor-pointer ${disabled ? "pointer-events-none opacity-60" : ""}`}>
        {done ? "Replace" : "Choose file"}
        <input
          type="file"
          accept={accept}
          className="sr-only"
          disabled={disabled}
          onChange={(e) => {
            onFile(e.target.files?.[0] ?? null);
            e.target.value = "";
          }}
        />
      </label>
    </div>
  );
}

/** Shown to a helper right after they are picked: tell us where to pay you, then start. */
function PickedPayoutCard({
  amountTsh,
  savedPayout,
}: {
  amountTsh: number;
  savedPayout: { network: string; phoneTail: string } | null;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  const [other, setOther] = useState(!savedPayout);

  return (
    <div className="border-dash-border bg-dash-card space-y-3 rounded-xl border p-4">
      <p className="text-dash-foreground text-sm font-semibold">Payout number for {formatTsh(amountTsh)}</p>
      {savedPayout ? (
        <button
          type="button"
          className={`${PRIMARY} w-full`}
          disabled={pending}
          onClick={() => {
            setStatus(null);
            startTransition(async () => {
              const res = await portalUseSavedPayoutAction();
              setStatus(res);
              if (res.ok) router.refresh();
            });
          }}
        >
          {pending ? "Saving…" : `Use my saved number (${savedPayout.network} ···${savedPayout.phoneTail})`}
        </button>
      ) : null}
      {status ? (
        <p className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
      {savedPayout && !other ? (
        <button type="button" onClick={() => setOther(true)} className="text-dash-muted-foreground text-xs font-semibold underline">
          Use a different number
        </button>
      ) : null}
      {other ? <PeerPayoutForm /> : null}
    </div>
  );
}

function PeerPayoutForm() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);

  return (
    <form
      className="space-y-2 rounded-xl border border-dash-border bg-dash-canvas/60 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setStatus(null);
        startTransition(async () => {
          const res = await portalSavePeerPayoutAction({
            network: String(fd.get("network") ?? ""),
            phone: String(fd.get("phone") ?? ""),
            accountName: String(fd.get("accountName") ?? ""),
          });
          setStatus(res);
          if (res.ok) router.refresh();
        });
      }}
    >
      <p className="text-dash-foreground text-sm font-semibold">Peer-help payout number</p>
      <p className="text-dash-muted-foreground text-xs">Required so released escrow can pay you. Name must match your profile.</p>
      <select name="network" required className={INPUT} defaultValue={PAYMENT_NETWORKS[0]}>
        {PAYMENT_NETWORKS.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <input name="phone" required className={INPUT} placeholder="07XXXXXXXX" />
      <input name="accountName" required className={INPUT} placeholder="Account holder name (as registered)" />
      <button type="submit" className={PRIMARY} disabled={pending}>
        {pending ? "Saving…" : "Save payout number"}
      </button>
      {status ? (
        <p className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
    </form>
  );
}

function PosterReviewActions({
  escrowPublicId,
  revisionCount,
}: {
  escrowPublicId: string;
  revisionCount: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);
  const [mode, setMode] = useState<"none" | "fix" | "dispute">("none");
  const canFix = revisionCount < ESCROW_MAX_REVISIONS;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={PRIMARY}
          disabled={pending}
          onClick={() => {
            if (!window.confirm("Confirm delivery and release escrow to the helper?")) return;
            setStatus(null);
            startTransition(async () => {
              const res = await portalEscrowConfirmAction(escrowPublicId);
              setStatus(res);
              if (res.ok) router.refresh();
            });
          }}
        >
          {pending ? "Saving…" : "Looks good — release"}
        </button>
        <button
          type="button"
          className={SOFT}
          disabled={pending || !canFix}
          onClick={() => setMode((m) => (m === "fix" ? "none" : "fix"))}
        >
          Needs fix ({revisionCount}/{ESCROW_MAX_REVISIONS})
        </button>
        <button type="button" className={SOFT} disabled={pending} onClick={() => setMode((m) => (m === "dispute" ? "none" : "dispute"))}>
          Open dispute
        </button>
      </div>
      {mode === "fix" ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const note = String(new FormData(e.currentTarget).get("note") ?? "");
            setStatus(null);
            startTransition(async () => {
              const res = await portalEscrowRevisionAction(escrowPublicId, note);
              setStatus(res);
              if (res.ok) router.refresh();
            });
          }}
        >
          <textarea
            name="note"
            required
            minLength={12}
            rows={3}
            className={INPUT}
            placeholder="What should the helper change? They will re-upload preview + final."
          />
          <button type="submit" className={SOFT} disabled={pending}>
            Send fix request
          </button>
        </form>
      ) : null}
      {mode === "dispute" ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const reason = String(new FormData(e.currentTarget).get("reason") ?? "");
            setStatus(null);
            startTransition(async () => {
              const res = await portalEscrowDisputeAction(escrowPublicId, reason);
              setStatus(res);
              if (res.ok) router.refresh();
            });
          }}
        >
          <textarea
            name="reason"
            required
            minLength={20}
            rows={3}
            className={INPUT}
            placeholder="What is wrong with the delivery? Be specific (Honic reviews this)."
          />
          <button type="submit" className={SOFT} disabled={pending}>
            Submit dispute
          </button>
        </form>
      ) : null}
      {status ? (
        <p className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
    </div>
  );
}

function StaffResolve({ escrowPublicId }: { escrowPublicId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [status, setStatus] = useState<PortalResult | null>(null);

  return (
    <form
      className="space-y-2 rounded-xl border border-dash-border bg-dash-card p-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const resolution = String(fd.get("resolution")) === "refund" ? "refund" : "release";
        setStatus(null);
        startTransition(async () => {
          const { portalEscrowResolveAction } = await import("@/app/portal/job-actions");
          const res = await portalEscrowResolveAction(escrowPublicId, resolution, String(fd.get("note") ?? ""));
          setStatus(res);
          if (res.ok) router.refresh();
        });
      }}
    >
      <p className="text-sm font-semibold text-dash-foreground">Staff resolve dispute</p>
      <select name="resolution" className={INPUT} defaultValue="release">
        <option value="release">Release to helper</option>
        <option value="refund">Refund poster</option>
      </select>
      <textarea name="note" required minLength={5} rows={2} className={INPUT} placeholder="Resolution note" />
      <button type="submit" className={PRIMARY} disabled={pending}>
        {pending ? "Saving…" : "Apply resolution"}
      </button>
      {status ? (
        <p className={`text-xs ${status.ok ? "text-dash-foreground" : "text-red-600"}`}>
          {status.ok ? status.message : toUserError(status.message ?? "")}
        </p>
      ) : null}
    </form>
  );
}

/** Watermarked preview vault: no native download UI, blur on hide, block context menu. */
function SecurePreviewVault({
  deliverablePublicId,
  watermarkHint,
}: {
  deliverablePublicId: string;
  watermarkHint: string;
}) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hidden, setHidden] = useState(false);
  const objectUrlRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    const tok = await portalEscrowPreviewTokenAction(deliverablePublicId);
    if (!tok.ok || !tok.token) {
      setError(tok.message || "Could not open preview.");
      return;
    }
    const res = await fetch(`/api/portal/jobs/preview?token=${encodeURIComponent(tok.token)}`, {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!res.ok) {
      const j = (await res.json().catch(() => null)) as { message?: string } | null;
      setError(j?.message || "Preview failed.");
      return;
    }
    const blob = await res.blob();
    if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    const url = URL.createObjectURL(blob);
    objectUrlRef.current = url;
    setBlobUrl(url);
  }, [deliverablePublicId]);

  useEffect(() => {
    void load();
    return () => {
      if (objectUrlRef.current) URL.revokeObjectURL(objectUrlRef.current);
    };
  }, [load]);

  useEffect(() => {
    function onVis() {
      setHidden(document.hidden);
    }
    function onKey(e: KeyboardEvent) {
      // Soft deterrence for print-screen / save shortcuts
      if ((e.ctrlKey || e.metaKey) && ["s", "p", "S", "P"].includes(e.key)) {
        e.preventDefault();
      }
    }
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-dash-foreground text-sm font-semibold">Secure preview</p>
        <button type="button" className={`${SOFT} !py-1.5 !text-xs`} onClick={() => {
            setError(null);
            void load();
          }}>
          Refresh session
        </button>
      </div>
      {error ? <p className="text-xs text-red-600">{toUserError(error)}</p> : null}
      <div
        className="relative overflow-hidden rounded-xl border border-dash-border bg-black/80 select-none"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
        style={{ WebkitUserSelect: "none", userSelect: "none" }}
      >
        {blobUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={blobUrl}
            alt="Watermarked escrow preview"
            className={`max-h-[420px] w-full object-contain transition ${hidden ? "blur-xl opacity-40" : ""}`}
            draggable={false}
          />
        ) : (
          <div className="text-dash-muted-foreground flex h-48 items-center justify-center text-sm">Loading secure preview…</div>
        )}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 flex flex-wrap content-center justify-center gap-8 overflow-hidden opacity-40"
          style={{
            backgroundImage: `repeating-linear-gradient(
              -28deg,
              transparent,
              transparent 40px,
              rgba(255,255,255,0.06) 40px,
              rgba(255,255,255,0.06) 80px
            )`,
          }}
        >
          {Array.from({ length: 18 }).map((_, i) => (
            <span key={i} className="rotate-[-28deg] text-[11px] font-bold tracking-widest text-white/80">
              {watermarkHint} · PREVIEW ONLY · NO DOWNLOAD
            </span>
          ))}
        </div>
        {hidden ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-center text-xs font-semibold text-white">
            Preview hidden while the tab is not focused
          </div>
        ) : null}
      </div>
      <p className="text-dash-muted-foreground text-[11px]">
        Right-click, save, and print shortcuts are blocked in-app. Screenshots may still be possible on the device — the
        watermark identifies this escrow if a leak is reported.
      </p>
    </div>
  );
}

export function EscrowFundFields({
  network,
  phone,
  onNetwork,
  onPhone,
}: {
  network: string;
  phone: string;
  onNetwork: (v: string) => void;
  onPhone: (v: string) => void;
}) {
  return (
    <div className="mt-3 space-y-2">
      <p className="text-dash-muted-foreground text-[11px]">
        Mobile money pays <strong>Honic escrow</strong> (held safely). Nobody is paid until you approve the work.
      </p>
      <select className={INPUT} value={network} onChange={(e) => onNetwork(e.target.value)}>
        {PAYMENT_NETWORKS.map((n) => (
          <option key={n} value={n}>
            {n}
          </option>
        ))}
      </select>
      <input
        className={INPUT}
        value={phone}
        onChange={(e) => onPhone(e.target.value)}
        placeholder="07XXXXXXXX"
        inputMode="tel"
      />
    </div>
  );
}
