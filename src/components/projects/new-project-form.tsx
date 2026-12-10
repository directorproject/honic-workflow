"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";

import { createTrackedProjectAction, type CreateProjectState } from "@/app/projects/actions";
import { ProjectDriveFolderFields } from "@/components/projects/project-drive-folder-fields";
import { ProjectTimelineFields } from "@/components/projects/project-timeline-fields";
import type { RegisteredClientRow } from "@/lib/dashboard-types";
import { PROJECT_STATUSES, PROJECT_TYPES } from "@/lib/project-types";

const NEW_CLIENT = "__new__";
const FIELD =
  "border-dash-border bg-dash-muted/30 text-dash-foreground focus:ring-dash-accent/25 w-full rounded-xl border px-3 py-2.5 text-sm outline-none focus:ring-2";
const LABEL = "text-dash-muted-foreground mb-1 block text-sm font-medium";
const OPTIONAL = <span className="font-normal opacity-70">(optional)</span>;

function Section({
  step,
  title,
  hint,
  children,
}: {
  step: number;
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <section
      className="border-dash-border bg-dash-card rounded-2xl border p-5 shadow-sm sm:p-6"
      aria-labelledby={`np-step-${step}`}
    >
      <div className="mb-4 flex items-start gap-3">
        <span className="border-dash-border text-dash-foreground inline-flex size-7 shrink-0 items-center justify-center rounded-full border font-mono text-xs font-bold tabular-nums">
          {step}
        </span>
        <div className="min-w-0">
          <h2 id={`np-step-${step}`} className="text-dash-foreground text-base font-semibold tracking-tight">
            {title}
          </h2>
          {hint ? <p className="text-dash-muted-foreground mt-0.5 text-xs leading-relaxed">{hint}</p> : null}
        </div>
      </div>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

export function NewProjectForm({
  clients,
  initialClientId = "",
  institutions,
  defaultAcademicYear,
}: {
  clients: RegisteredClientRow[];
  initialClientId?: string;
  /** Suggestions for the institution box; any text is allowed. */
  institutions: readonly string[];
  defaultAcademicYear: string;
}) {
  const [state, formAction, pending] = useActionState<CreateProjectState, FormData>(createTrackedProjectAction, null);
  const [clientChoice, setClientChoice] = useState(
    initialClientId && clients.some((c) => c.id === initialClientId) ? initialClientId : clients.length ? "" : NEW_CLIENT,
  );
  const [projectType, setProjectType] = useState("student_fyp");
  const [status, setStatus] = useState("planning");
  const isNew = clientChoice === NEW_CLIENT;
  const student = projectType === "student_fyp" || projectType === "research";
  const finished = status === "completed" || status === "client_side";

  return (
    <form action={formAction} className="mx-auto w-full max-w-3xl space-y-5">
      <Section step={1} title="Project" hint="What the work is and what Honic hands over.">
        <div>
          <label htmlFor="title" className={LABEL}>
            Project title *
          </label>
          <input
            id="title"
            name="title"
            required
            maxLength={200}
            placeholder="e.g. Smart water tank level monitoring with ESP32 and GSM"
            className={FIELD}
          />
        </div>
        <div>
          <label htmlFor="project_type" className={LABEL}>
            Type *
          </label>
          <select
            id="project_type"
            name="project_type"
            value={projectType}
            onChange={(e) => setProjectType(e.target.value)}
            className={FIELD}
          >
            {PROJECT_TYPES.map((pt) => (
              <option key={pt.value} value={pt.value}>
                {pt.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="description" className={LABEL}>
            Scope {OPTIONAL}
          </label>
          <textarea
            id="description"
            name="description"
            rows={3}
            maxLength={4000}
            placeholder="Goals, what is in and out of scope, hardware notes."
            className={`${FIELD} resize-y`}
          />
        </div>
        <div>
          <label htmlFor="deliverables" className={LABEL}>
            Deliverables {OPTIONAL}
          </label>
          <textarea
            id="deliverables"
            name="deliverables"
            rows={3}
            maxLength={2000}
            placeholder={"One per line, e.g.\nWorking prototype\nReport (Chapters 1-5)\nPresentation slides"}
            className={`${FIELD} resize-y`}
          />
        </div>
      </Section>

      <Section step={2} title="Client" hint="Who the project is for. A client can have more than one project.">
        <div>
          <label htmlFor="registered_client_id" className={LABEL}>
            Client *
          </label>
          <select
            id="registered_client_id"
            name="registered_client_id"
            required
            value={clientChoice}
            onChange={(e) => setClientChoice(e.target.value)}
            className={FIELD}
          >
            <option value="" disabled>
              Select a client…
            </option>
            <option value={NEW_CLIENT}>+ New client (type the name)</option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        {isNew ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new_client_name" className={LABEL}>
                Client name *
              </label>
              <input
                id="new_client_name"
                name="new_client_name"
                required
                maxLength={200}
                placeholder="Student, company or institution"
                className={FIELD}
              />
            </div>
            <div>
              <label htmlFor="new_client_phone" className={LABEL}>
                Phone {OPTIONAL}
              </label>
              <input
                id="new_client_phone"
                name="new_client_phone"
                maxLength={40}
                inputMode="tel"
                placeholder="07XX XXX XXX"
                className={FIELD}
              />
            </div>
          </div>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="institution" className={LABEL}>
              Institution {student ? null : OPTIONAL}
            </label>
            <input
              id="institution"
              name="institution"
              list="np-institutions"
              maxLength={160}
              placeholder="e.g. University of Dar es Salaam"
              className={FIELD}
            />
            <datalist id="np-institutions">
              {institutions.map((name) => (
                <option key={name} value={name} />
              ))}
            </datalist>
          </div>
          <div>
            <label htmlFor="course" className={LABEL}>
              Course / department {OPTIONAL}
            </label>
            <input id="course" name="course" maxLength={160} placeholder="e.g. Electrical Engineering" className={FIELD} />
          </div>
          <div>
            <label htmlFor="academic_year" className={LABEL}>
              Academic year {OPTIONAL}
            </label>
            <input
              id="academic_year"
              name="academic_year"
              maxLength={20}
              defaultValue={defaultAcademicYear}
              placeholder="2026/2027"
              className={FIELD}
            />
          </div>
        </div>
      </Section>

      <Section step={3} title="Honic team" hint="Who is responsible, so every project has an owner.">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="honic_lead" className={LABEL}>
              Project lead *
            </label>
            <input
              id="honic_lead"
              name="honic_lead"
              required
              maxLength={120}
              autoComplete="name"
              placeholder="Name of the Honic staff in charge"
              className={FIELD}
            />
          </div>
          <div>
            <label htmlFor="team_members" className={LABEL}>
              Team {OPTIONAL}
            </label>
            <input
              id="team_members"
              name="team_members"
              maxLength={500}
              placeholder="Other people, separated by commas"
              className={FIELD}
            />
          </div>
        </div>
      </Section>

      <Section
        step={4}
        title="Status and dates"
        hint="Recording a project Honic already finished? Choose Completed and enter its real dates."
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="status" className={LABEL}>
              Status
            </label>
            <select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value)} className={FIELD}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="priority" className={LABEL}>
              Priority
            </label>
            <select id="priority" name="priority" defaultValue="medium" className={FIELD}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div>
            <label htmlFor="start_date" className={LABEL}>
              Start date {finished ? "*" : OPTIONAL}
            </label>
            <input id="start_date" name="start_date" type="date" required={finished} className={FIELD} />
          </div>
          <div>
            <label htmlFor="target_end_date" className={LABEL}>
              {finished ? "Finished on *" : "Target end"} {finished ? null : OPTIONAL}
            </label>
            <input id="target_end_date" name="target_end_date" type="date" required={finished} className={FIELD} />
          </div>
        </div>
      </Section>

      <Section step={5} title="Plan and files" hint="Both optional. You can add them later on the project's Manage and Files pages.">
        <details className="border-dash-border group rounded-xl border">
          <summary className="text-dash-foreground cursor-pointer list-none px-4 py-3 text-sm font-semibold select-none">
            <span className="text-dash-muted-foreground mr-2 inline-block transition-transform group-open:rotate-90">›</span>
            Milestones
          </summary>
          <div className="border-dash-border border-t p-4">
            <ProjectTimelineFields showDates={false} />
          </div>
        </details>
        <details className="border-dash-border group rounded-xl border">
          <summary className="text-dash-foreground cursor-pointer list-none px-4 py-3 text-sm font-semibold select-none">
            <span className="text-dash-muted-foreground mr-2 inline-block transition-transform group-open:rotate-90">›</span>
            Google Drive folder
          </summary>
          <div className="border-dash-border border-t p-4">
            <ProjectDriveFolderFields variant="create-project" defaultSkip hideHeading />
          </div>
        </details>
      </Section>

      {state?.error ? (
        <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-sm text-red-700 dark:text-red-300">
          {state.error}
        </p>
      ) : null}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/projects"
          className="border-dash-border text-dash-foreground hover:bg-dash-muted inline-flex justify-center rounded-xl border px-5 py-2.5 text-sm font-semibold"
        >
          Cancel
        </Link>
        <div className="flex flex-col gap-1 sm:items-end">
          <button
            type="submit"
            disabled={pending}
            className="bg-dash-accent hover:bg-dash-accent-dim rounded-xl px-6 py-2.5 text-sm font-semibold text-slate-950 transition-colors disabled:opacity-60"
          >
            {pending ? "Creating…" : "Create project"}
          </button>
          <p className="text-dash-muted-foreground text-center text-xs sm:text-right">
            It gets a Honic number like HON-2026-001.
          </p>
        </div>
      </div>
    </form>
  );
}
