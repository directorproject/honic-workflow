import Link from "next/link";

import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { RegisteredClientsTable } from "@/components/dashboard/registered-clients-table";
import { StaffTabs } from "@/components/dashboard/staff-tabs";
import { DeleteTrackedProjectButton } from "@/components/projects/delete-tracked-project-button";
import { academicYearLabel } from "@/lib/academic-year";
import { getSelectedAcademicYear } from "@/lib/academic-year-server";
import { loadDashboardData } from "@/lib/dashboard-data";
import { isDashboardRegistryOk } from "@/lib/dashboard-types";
import { formatProjectType } from "@/lib/project-types";
import { loadProjectsList } from "@/lib/projects-data";
import { fetchRegisteredClientsForYear } from "@/lib/registered-clients";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import { workflowStepCounts } from "@/lib/workflow-checklist";

function statusTone(banner: Awaited<ReturnType<typeof loadDashboardData>>["banner"]) {
  return isDashboardRegistryOk(banner);
}

function formatDate(iso: string) {
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return iso;
  return new Date(iso).toLocaleDateString("en-GB", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default async function ProjectsPage(props: {
  searchParams?: Promise<{ client?: string; view?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : {};
  const clientFilter = typeof sp.client === "string" ? sp.client.trim() : "";
  const clientSide = sp.view === "client-side";
  const viewHref = (view: "active" | "client-side") => {
    const q = new URLSearchParams();
    if (view === "client-side") q.set("view", "client-side");
    if (clientFilter) q.set("client", clientFilter);
    const qs = q.toString();
    return qs ? `/projects?${qs}` : "/projects";
  };

  const dash = await loadDashboardData();
  const year = await getSelectedAcademicYear();
  const supabase = getSupabaseAdminClient();
  const registeredClients = supabase ? await fetchRegisteredClientsForYear(supabase, year) : [];
  const [{ projects, error }, { projects: clientSideProjects }] = await Promise.all([
    loadProjectsList(clientFilter || undefined, { excludeStatuses: ["client_side", "completed"] }),
    loadProjectsList(clientFilter || undefined, { status: "client_side" }),
  ]);
  const rows = clientSide ? clientSideProjects : projects;

  const connected = statusTone(dash.banner);
  const statusDotClass = connected
    ? "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.55)]"
    : "bg-amber-500";

  const filteredClientName =
    clientFilter && dash.clients.find((c) => c.id === clientFilter)?.name;

  return (
    <DashboardShell
      title="Projects"
      subtitle={
        clientSide
          ? "Pipeline done through Full project test. Client check and handoff remain."
          : "Track student, research, and prototyping work per registered client."
      }
      statusDotClass={statusDotClass}
    >
      <StaffTabs
        active={clientSide ? "client-side" : "active"}
        tabs={[
          { key: "active", label: "Active", href: viewHref("active"), count: projects.length },
          { key: "client-side", label: "Client side", href: viewHref("client-side"), count: clientSideProjects.length },
        ]}
      />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          {clientFilter ? (
            <p className="text-dash-muted-foreground text-sm">
              Filtered by{" "}
              <span className="text-dash-foreground font-semibold">
                {filteredClientName ?? "client"}
              </span>
              {" · "}
              <Link href={clientSide ? "/projects?view=client-side" : "/projects"} className="text-dash-accent font-medium underline-offset-2 hover:underline">
                Clear filter
              </Link>
            </p>
          ) : (
            <p className="text-dash-muted-foreground text-sm">
              {clientSide
                ? `${rows.length} project${rows.length === 1 ? "" : "s"} waiting on client check or delivery. They move here when every step through Full project test is done.`
                : `${rows.length} active project${rows.length === 1 ? "" : "s"}.`}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href="/plans"
            className="border-dash-border bg-dash-muted hover:bg-dash-border inline-flex rounded-xl border px-4 py-2 text-sm font-semibold transition-colors"
          >
            This week milestones
          </Link>
          <Link
            href={clientFilter ? `/projects/new?client=${encodeURIComponent(clientFilter)}` : "/projects/new"}
            className="bg-dash-accent text-slate-950 hover:bg-dash-accent-dim inline-flex rounded-xl px-4 py-2 text-sm font-semibold transition-colors"
          >
            New project
          </Link>
        </div>
      </div>

      {error ? (
        <div
          role="alert"
          className="border-dash-border bg-dash-card mb-6 rounded-2xl border border-red-500/30 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          <p className="font-medium">Could not load projects.</p>
          <p className="mt-1 opacity-90">{error}</p>
          <p className="text-dash-muted-foreground mt-2 text-xs">
            Run <code className="text-dash-foreground">supabase/v2/001_dashboard_baseline.sql</code> if this table does not
            exist yet.
          </p>
        </div>
      ) : null}

      <div className="border-dash-border bg-dash-card overflow-hidden rounded-2xl border shadow-sm">
        <table className="divide-dash-border min-w-full divide-y text-sm">
          <thead className="bg-dash-muted/80">
            <tr className="text-dash-muted-foreground text-left text-xs font-semibold tracking-wide uppercase">
              <th className="px-5 py-3.5">Project</th>
              <th className="px-5 py-3.5">Client</th>
              <th className="px-5 py-3.5">Type</th>
              <th className="px-5 py-3.5">{clientSide ? "Pipeline" : "Status"}</th>
              <th className="px-5 py-3.5">Updated</th>
              <th className="px-5 py-3.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-dash-border divide-y">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-dash-muted-foreground px-5 py-14 text-center">
                  {clientSide
                    ? "No projects on the client side yet."
                    : "No projects yet. Create one linked to a registered client."}
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr key={p.id} className="hover:bg-dash-muted/40 transition-colors">
                  <td className="px-5 py-3.5">
                    <Link
                      href={`/projects/${p.id}`}
                      className="text-dash-foreground font-medium underline-offset-2 hover:underline"
                    >
                      {p.title}
                    </Link>
                    {p.reference_code || p.honic_lead ? (
                      <p className="text-dash-muted-foreground mt-0.5 text-xs">
                        {p.reference_code ? <span className="font-mono">{p.reference_code}</span> : null}
                        {p.reference_code && p.honic_lead ? " · " : null}
                        {p.honic_lead ? `Lead: ${p.honic_lead}` : null}
                      </p>
                    ) : null}
                  </td>
                  <td className="text-dash-muted-foreground px-5 py-3.5">
                    {p.registered_clients?.name ?? "—"}
                  </td>
                  <td className="text-dash-muted-foreground px-5 py-3.5 text-sm">{formatProjectType(p.project_type)}</td>
                  <td className="text-dash-muted-foreground px-5 py-3.5 capitalize tabular-nums">
                    {clientSide
                      ? `${workflowStepCounts(p.workflow_checklist ?? null).weightedPercent}%`
                      : p.status.replace(/_/g, " ")}
                  </td>
                  <td className="text-dash-muted-foreground px-5 py-3.5 tabular-nums">{formatDate(p.updated_at)}</td>
                  <td className="px-5 py-3.5 text-right whitespace-nowrap">
                    <div className="inline-flex shrink-0 items-center justify-end gap-2">
                      <Link
                        href={`/projects/${p.id}`}
                        className="border-dash-border bg-dash-muted hover:bg-dash-border inline-flex rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition-colors"
                      >
                        View
                      </Link>
                      <Link
                        href={`/projects/${p.id}/work`}
                        className="bg-dash-accent text-slate-950 hover:bg-dash-accent-dim inline-flex rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors"
                      >
                        Manage
                      </Link>
                      <DeleteTrackedProjectButton projectId={p.id} title={p.title} />
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {clientSide ? (
        <p className="text-dash-muted-foreground mt-4 text-center text-xs">
          At 100% weighted pipeline, projects move to Completed and leave this list.
        </p>
      ) : null}

      <section className="mt-12 space-y-4">
        <div>
          <h2 className="text-dash-foreground text-lg font-semibold tracking-tight">Registered clients</h2>
          <p className="text-dash-muted-foreground mt-1 text-sm">
            Clients in{" "}
            <span className="text-dash-foreground font-medium">
              {year === "all" ? "all years" : academicYearLabel(year)}
            </span>
            . Add a client on Clients or straight from New project. A client you remove stays removed.
          </p>
        </div>
        <RegisteredClientsTable rows={registeredClients} />
      </section>

      <p className="text-dash-muted-foreground mt-8 text-center text-xs">
        <Link href="/" className="text-dash-accent font-medium underline-offset-2 hover:underline">
          ← Back to home
        </Link>
      </p>
    </DashboardShell>
  );
}
