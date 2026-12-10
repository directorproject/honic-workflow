import { NewProjectForm } from "@/components/projects/new-project-form";
import { DashboardShell } from "@/components/dashboard/dashboard-shell";
import { academicYearLabel, academicYearOf } from "@/lib/academic-year";
import { loadDashboardData } from "@/lib/dashboard-data";
import { isDashboardRegistryOk } from "@/lib/dashboard-types";
import { INSTITUTIONS } from "@/lib/portal/config";
import { loadClientsForProjectForms } from "@/lib/projects-data";

export const dynamic = "force-dynamic";

export default async function NewProjectPage(props: {
  searchParams?: Promise<{ client?: string }>;
}) {
  const sp = props.searchParams ? await props.searchParams : {};
  const preferredClient = typeof sp.client === "string" && sp.client.trim() ? sp.client.trim() : "";

  const dash = await loadDashboardData();
  const { clients, error } = await loadClientsForProjectForms();

  const statusDotClass = isDashboardRegistryOk(dash.banner)
    ? "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.55)]"
    : "bg-amber-500";

  return (
    <DashboardShell
      title="New project"
      subtitle="Record a project Honic is doing or has done. Fields marked * are required."
      statusDotClass={statusDotClass}
    >
      {error ? (
        <div
          role="alert"
          className="border-dash-border bg-dash-card mx-auto mb-6 max-w-3xl rounded-2xl border border-amber-500/35 px-4 py-3 text-sm text-amber-950 dark:text-amber-100"
        >
          {error}
        </div>
      ) : null}

      <NewProjectForm
        clients={clients}
        initialClientId={preferredClient}
        institutions={INSTITUTIONS}
        defaultAcademicYear={academicYearLabel(academicYearOf())}
      />
    </DashboardShell>
  );
}
