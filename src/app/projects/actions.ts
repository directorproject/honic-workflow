"use server";

import { requireStaffActor } from "@/lib/auth-staff";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";

import { createSubfolderUnderLinkedTree, validateDriveFolderForProject } from "@/lib/google-drive-server";
import { getSupabaseAdminClient } from "@/lib/supabase-server";
import type { ProjectMilestoneRow } from "@/lib/projects-data";
import { PROJECT_STATUSES, PROJECT_TYPES, type ProjectTypeValue } from "@/lib/project-types";

const NEW_CLIENT_VALUE = "__new__";
const MAX_TIMELINE_MILESTONES = 50;
const MAX_MILESTONE_TITLE = 200;
const MAX_MILESTONE_ASSIGNEE = 120;
const MAX_TASK_ASSIGNEE = 200;

function parseOptionalDateField(formData: FormData, key: string): string | null {
  const v = String(formData.get(key) ?? "").trim();
  if (!v) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  return v;
}

function revalidateMilestonePaths(trackedProjectId: string) {
  revalidatePath(`/projects/${trackedProjectId}/work`);
  revalidatePath(`/projects/${trackedProjectId}`);
  revalidatePath("/projects");
  revalidatePath("/plans");
  revalidatePath("/");
}

function parseTimelineMilestonesPayload(raw: string): {
  title: string;
  target_date: string | null;
  assignee: string | null;
}[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: { title: string; target_date: string | null; assignee: string | null }[] = [];
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const rec = item as Record<string, unknown>;
    const title = String(rec.title ?? "").trim().slice(0, MAX_MILESTONE_TITLE);
    if (!title) continue;
    const td = rec.target_date;
    let target_date: string | null = null;
    if (td !== null && td !== undefined && td !== "") {
      const s = String(td).slice(0, 10);
      target_date = /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
    }
    const assigneeRaw = String(rec.assignee ?? "").trim().slice(0, MAX_MILESTONE_ASSIGNEE);
    const assignee = assigneeRaw.length > 0 ? assigneeRaw : null;
    out.push({ title, target_date, assignee });
    if (out.length >= MAX_TIMELINE_MILESTONES) break;
  }
  return out;
}

function textField(formData: FormData, key: string, max: number): string | null {
  const v = String(formData.get(key) ?? "").replace(/\r\n/g, "\n").trim().slice(0, max);
  return v ? v : null;
}

/** Next free Honic number for a year: HON-2026-001, HON-2026-002, … */
async function nextReferenceCode(
  supabase: NonNullable<ReturnType<typeof getSupabaseAdminClient>>,
  year: number,
): Promise<string> {
  const prefix = `HON-${year}-`;
  const { data } = await supabase
    .from("tracked_projects")
    .select("reference_code")
    .like("reference_code", `${prefix}%`)
    .order("reference_code", { ascending: false })
    .limit(1)
    .maybeSingle();
  const last = Number(String(data?.reference_code ?? "").slice(prefix.length)) || 0;
  return `${prefix}${String(last + 1).padStart(3, "0")}`;
}

export type CreateProjectState = { error: string } | null;

/** Form wrapper: shows the problem on the form instead of an error page. */
export async function createTrackedProjectAction(
  _prev: CreateProjectState,
  formData: FormData,
): Promise<CreateProjectState> {
  try {
    await createTrackedProject(formData);
    return null;
  } catch (err) {
    unstable_rethrow(err);
    return { error: err instanceof Error ? err.message : "Could not create the project." };
  }
}

export async function createTrackedProject(formData: FormData) {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  let registered_client_id = String(formData.get("registered_client_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const project_type = String(formData.get("project_type") ?? "product_prototype").trim();
  const allowedTypes = new Set<string>(PROJECT_TYPES.map((p) => p.value));
  if (!allowedTypes.has(project_type as ProjectTypeValue)) {
    throw new Error("Invalid project type.");
  }
  const priority = String(formData.get("priority") ?? "medium").trim();
  if (!["low", "medium", "high", "critical"].includes(priority)) throw new Error("Invalid priority.");
  const statusRaw = String(formData.get("status") ?? "planning").trim();
  const status = PROJECT_STATUSES.some((s) => s.value === statusRaw) ? statusRaw : "planning";
  const details = {
    institution: textField(formData, "institution", 160),
    course: textField(formData, "course", 160),
    academic_year: textField(formData, "academic_year", 20),
    honic_lead: textField(formData, "honic_lead", 120),
    team_members: textField(formData, "team_members", 500),
    deliverables: textField(formData, "deliverables", 2000),
  };
  const descriptionRaw = formData.get("description");
  const description = descriptionRaw ? String(descriptionRaw).trim() : "";
  const start_date = parseOptionalDateField(formData, "start_date");
  const target_end_date = parseOptionalDateField(formData, "target_end_date");
  const milestones = parseTimelineMilestonesPayload(String(formData.get("timeline_milestones") ?? ""));

  if (!registered_client_id || !title) {
    throw new Error("Client and project title are required.");
  }
  if (!details.honic_lead) throw new Error("Enter who at Honic leads this project.");
  if (start_date && target_end_date && target_end_date < start_date) {
    throw new Error("The end date is before the start date.");
  }

  // "New client" on the form: reuse a client with the same name, otherwise add one.
  if (registered_client_id === NEW_CLIENT_VALUE) {
    const name = String(formData.get("new_client_name") ?? "").replace(/\s+/g, " ").trim().slice(0, 200);
    const phone = String(formData.get("new_client_phone") ?? "").trim().slice(0, 40);
    if (!name) throw new Error("Enter the new client's name.");
    const { data: existing } = await supabase
      .from("registered_clients")
      .select("id, is_hidden, is_blocked")
      .ilike("name", name)
      .limit(1)
      .maybeSingle();
    if (existing?.is_blocked) throw new Error(`"${name}" is blocked. Unblock them on Clients first.`);
    if (existing) {
      registered_client_id = String(existing.id);
      if (existing.is_hidden) {
        await supabase.from("registered_clients").update({ is_hidden: false, hidden_at: null }).eq("id", existing.id);
      }
    } else {
      await supabase.from("registered_client_removals").delete().eq("name", name);
      const { data: created, error: clientErr } = await supabase
        .from("registered_clients")
        .insert({ name, phone: phone || null })
        .select("id")
        .single();
      if (clientErr || !created) throw new Error(clientErr?.message ?? "Could not add the client.");
      registered_client_id = String(created.id);
    }
    revalidatePath("/clients");
  }

  const skipDrive = String(formData.get("drive_skip") ?? "").trim() === "1";
  let google_drive_folder_id: string | null = null;

  if (!skipDrive) {
    const driveMode = String(formData.get("drive_folder_mode") ?? "create").trim();
    const useExisting = driveMode === "use";

    if (useExisting) {
      const raw = String(formData.get("drive_existing_folder_id") ?? "").trim();
      if (!raw) {
        throw new Error(
          'Browse Drive and choose which folder to use, or switch to "Create a new folder", or skip Drive.',
        );
      }
      const v = await validateDriveFolderForProject(raw);
      if (!v.ok) {
        throw new Error(v.error);
      }
      google_drive_folder_id = v.folderId;
    } else {
      const parentId = String(formData.get("drive_parent_folder_id") ?? "").trim();
      if (!parentId) {
        throw new Error(
          'Open Drive above and choose a parent folder for the new project folder, or check "Skip Google Drive for now".',
        );
      }
      const folderLabel = String(formData.get("drive_new_folder_name") ?? "").trim() || title;
      const created = await createSubfolderUnderLinkedTree(parentId, folderLabel);
      if (!created.ok) {
        throw new Error(created.error);
      }
      google_drive_folder_id = created.folderId;
    }
  }

  // A project logged with a start date belongs to that date's working year (lists filter on created_at).
  const createdAt = start_date && start_date < new Date().toISOString().slice(0, 10) ? `${start_date}T09:00:00+03:00` : null;
  const refYear = Number((start_date ?? new Date().toISOString()).slice(0, 4));

  let data: { id: string } | null = null;
  let error: { message: string; code?: string } | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const reference_code = await nextReferenceCode(supabase, refYear);
    const res = await supabase
      .from("tracked_projects")
      .insert({
        registered_client_id,
        title,
        description: description || null,
        project_type,
        priority,
        status,
        start_date,
        target_end_date,
        google_drive_folder_id,
        reference_code,
        ...details,
        ...(createdAt ? { created_at: createdAt } : {}),
      })
      .select("id")
      .single();
    data = res.data;
    error = res.error;
    // Two people saved at the same moment: take the next number.
    if (!(error?.code === "23505" && error.message.includes("reference_code"))) break;
  }
  if (!data && !error) throw new Error("Could not create the project.");

  if (error) {
    let msg = error.message;
    if (msg.includes("tracked_projects_project_type_check")) {
      msg +=
        " Your Supabase `tracked_projects.project_type` check is out of date. Open Supabase → SQL Editor and run `supabase/v2/001_dashboard_baseline.sql` from this repo, then try again.";
    }
    throw new Error(msg);
  }

  const projectId = data!.id;
  if (milestones.length > 0) {
    const { error: mErr } = await supabase.from("project_milestones").insert(
      milestones.map((m, sort_order) => ({
        tracked_project_id: projectId,
        title: m.title,
        target_date: m.target_date,
        assignee: m.assignee,
        sort_order,
      }))
    );
    if (mErr) {
      throw new Error(mErr.message);
    }
  }

  revalidatePath("/projects");
  revalidatePath("/");
  redirect(`/projects/${data!.id}/work`);
}

export async function configureProjectDriveFolder(formData: FormData) {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const projectId = String(formData.get("tracked_project_id") ?? "").trim();
  const driveCfg = String(formData.get("drive_configure") ?? "create_under").trim();
  const clearDrive = driveCfg === "clear";
  const useExisting = driveCfg === "use_existing";

  if (!projectId) {
    throw new Error("Missing project.");
  }

  let google_drive_folder_id: string | null = null;

  if (clearDrive) {
    google_drive_folder_id = null;
  } else if (useExisting) {
    const raw = String(formData.get("drive_existing_folder_id") ?? "").trim();
    if (!raw) {
      throw new Error("Browse Drive and select the folder to use for this project.");
    }
    const v = await validateDriveFolderForProject(raw);
    if (!v.ok) {
      throw new Error(v.error);
    }
    google_drive_folder_id = v.folderId;
  } else {
    const parentId = String(formData.get("drive_parent_folder_id") ?? "").trim();
    if (!parentId) {
      throw new Error(
        'Choose a parent folder in Drive, pick another option above, or select "Remove Drive folder from this project".',
      );
    }
    const label = String(formData.get("drive_new_folder_name") ?? "").trim();
    const { data: row, error: fetchErr } = await supabase
      .from("tracked_projects")
      .select("title")
      .eq("id", projectId)
      .maybeSingle();
    if (fetchErr || !row?.title) {
      throw new Error(fetchErr?.message ?? "Project not found.");
    }
    const folderName = label || row.title;
    const created = await createSubfolderUnderLinkedTree(parentId, folderName);
    if (!created.ok) {
      throw new Error(created.error);
    }
    google_drive_folder_id = created.folderId;
  }

  const { error } = await supabase
    .from("tracked_projects")
    .update({ google_drive_folder_id })
    .eq("id", projectId);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath(`/projects/${projectId}`);
  revalidatePath(`/projects/${projectId}/files`);

  redirect(`/projects/${projectId}/files`);
}

export async function createProjectTask(
  formData: FormData
): Promise<{
  id: string;
  title: string;
  status: string;
  assignee: string | null;
  due_date: string | null;
  milestone_id: string | null;
  sort_order: number;
}> {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const tracked_project_id = String(formData.get("tracked_project_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim();
  const assigneeRaw = String(formData.get("assignee") ?? "").trim().slice(0, MAX_TASK_ASSIGNEE);
  const assignee = assigneeRaw.length > 0 ? assigneeRaw : null;
  const due_date = parseOptionalDateField(formData, "due_date");

  if (!tracked_project_id || !title) {
    throw new Error("Task title is required.");
  }

  const { data, error } = await supabase
    .from("project_tasks")
    .insert({
      tracked_project_id,
      title,
      status: "todo",
      assignee,
      due_date,
    })
    .select("id, title, status, assignee, due_date, milestone_id, sort_order")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Insert failed.");
  }

  revalidatePath(`/projects/${tracked_project_id}/work`);
  revalidatePath(`/projects/${tracked_project_id}`);
  revalidatePath("/projects");
  revalidatePath("/");

  return data;
}

export async function addProjectMilestone(formData: FormData): Promise<ProjectMilestoneRow> {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const tracked_project_id = String(formData.get("tracked_project_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim().slice(0, MAX_MILESTONE_TITLE);
  const assigneeRaw = String(formData.get("assignee") ?? "").trim().slice(0, MAX_MILESTONE_ASSIGNEE);
  const assignee = assigneeRaw.length > 0 ? assigneeRaw : null;
  const target_date = parseOptionalDateField(formData, "target_date");

  if (!tracked_project_id || !title) {
    throw new Error("Milestone title is required.");
  }

  const { count, error: cErr } = await supabase
    .from("project_milestones")
    .select("*", { count: "exact", head: true })
    .eq("tracked_project_id", tracked_project_id);

  if (cErr) {
    throw new Error(cErr.message);
  }
  if (typeof count === "number" && count >= MAX_TIMELINE_MILESTONES) {
    throw new Error(`At most ${MAX_TIMELINE_MILESTONES} milestones per project.`);
  }

  const { data: lastRow, error: qErr } = await supabase
    .from("project_milestones")
    .select("sort_order")
    .eq("tracked_project_id", tracked_project_id)
    .order("sort_order", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (qErr) {
    throw new Error(qErr.message);
  }

  const sort_order = lastRow?.sort_order != null ? Number(lastRow.sort_order) + 1 : 0;

  const { data, error } = await supabase
    .from("project_milestones")
    .insert({
      tracked_project_id,
      title,
      target_date,
      assignee,
      sort_order,
    })
    .select("id, title, target_date, sort_order, completed_at, assignee, work_status")
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? "Insert failed.");
  }

  revalidateMilestonePaths(tracked_project_id);

  return data as ProjectMilestoneRow;
}

export async function updateProjectMilestone(formData: FormData): Promise<void> {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const milestoneId = String(formData.get("milestone_id") ?? "").trim();
  const tracked_project_id = String(formData.get("tracked_project_id") ?? "").trim();
  const title = String(formData.get("title") ?? "").trim().slice(0, MAX_MILESTONE_TITLE);
  const target_date = parseOptionalDateField(formData, "target_date");
  const assigneeRaw = String(formData.get("assignee") ?? "").trim().slice(0, MAX_MILESTONE_ASSIGNEE);
  const assignee = assigneeRaw.length > 0 ? assigneeRaw : null;

  if (!milestoneId || !tracked_project_id || !title) {
    throw new Error("Milestone id, project id, and title are required.");
  }

  const { error } = await supabase
    .from("project_milestones")
    .update({ title, target_date, assignee })
    .eq("id", milestoneId)
    .eq("tracked_project_id", tracked_project_id);

  if (error) {
    throw new Error(error.message);
  }

  revalidateMilestonePaths(tracked_project_id);
}

export async function deleteProjectMilestone(formData: FormData): Promise<void> {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const milestoneId = String(formData.get("milestone_id") ?? "").trim();
  const tracked_project_id = String(formData.get("tracked_project_id") ?? "").trim();

  if (!milestoneId || !tracked_project_id) {
    throw new Error("Missing milestone or project.");
  }

  const { error } = await supabase
    .from("project_milestones")
    .delete()
    .eq("id", milestoneId)
    .eq("tracked_project_id", tracked_project_id);

  if (error) {
    throw new Error(error.message);
  }

  revalidateMilestonePaths(tracked_project_id);
}

export async function deleteTrackedProject(formData: FormData) {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const projectId = String(formData.get("tracked_project_id") ?? "").trim();
  if (!projectId) {
    throw new Error("Missing project.");
  }

  const { error } = await supabase.from("tracked_projects").delete().eq("id", projectId);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath("/projects");
  revalidatePath("/");

  redirect("/projects");
}

export async function updateTaskStatus(taskId: string, trackedProjectId: string, status: string) {
  await requireStaffActor();
  const supabase = getSupabaseAdminClient();
  if (!supabase) {
    throw new Error("Database not configured.");
  }

  const allowed = ["todo", "in_progress", "blocked", "done"];
  if (!allowed.includes(status)) {
    throw new Error("Invalid task status.");
  }

  const { error } = await supabase.from("project_tasks").update({ status }).eq("id", taskId);

  if (error) {
    throw new Error(error.message);
  }

  revalidatePath(`/projects/${trackedProjectId}/work`);
  revalidatePath(`/projects/${trackedProjectId}`);
}
