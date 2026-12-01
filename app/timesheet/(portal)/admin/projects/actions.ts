"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/avatar";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import { createClient } from "@/lib/supabase/server";
import { logError } from "@/lib/timesheet/log";
import { forgetProjects } from "@/lib/timesheet/projectList";

export type ProjectResult = { ok: true; message: string } | { ok: false; error: string };

// Admin only: the role is checked here and again inside each database function, which also writes the change to the audit log.
async function call(fn: string, args: Record<string, unknown>, done: string): Promise<ProjectResult> {
  const me = await getCurrentUser();
  if (!me) return { ok: false, error: "Please sign in again." };
  if (me.role !== "admin") return { ok: false, error: "Only admins can do that." };
  const supabase = await createClient();
  const { error } = await supabase.rpc(fn as never, args as never);
  if (error) {
    logError(`projects: ${fn}`, error);
    const missing = ["42883", "PGRST202"].includes(error.code ?? "");
    return { ok: false, error: error.code === "P0001" ? error.message : missing ? "Projects aren't set up yet. Run supabase/step31_projects.sql in Supabase." : "Something went wrong. Please try again." };
  }
  forgetProjects(); // this server reads the list again at once
  for (const path of ["/timesheet/admin/projects", "/timesheet/admin/audit", "/timesheet/worklog", "/timesheet/dashboard"]) revalidatePath(path);
  return { ok: true, message: done };
}

const idList = (ids: unknown): string[] => (Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string" && isUuid(x)) : []);

export async function addProjectAction(name: string, category: string, members: string[] = []): Promise<ProjectResult> {
  const n = typeof name === "string" ? name.trim() : "";
  if (!n) return { ok: false, error: "Enter the project's name." };
  const cat = category === "client" || category === "internal" ? category : "other";
  const me = await getCurrentUser();
  if (!me) return { ok: false, error: "Please sign in again." };
  if (me.role !== "admin") return { ok: false, error: "Only admins can do that." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("project_add" as never, { p_name: n, p_category: cat } as never);
  if (error) {
    logError("projects: project_add", error);
    return { ok: false, error: error.code === "P0001" ? error.message : "Something went wrong. Please try again." };
  }
  const ids = idList(members);
  let note = `Added ${n}.`;
  if (ids.length > 0 && typeof data === "string") {
    const set = await supabase.rpc("project_set_members" as never, { p_id: data, p_users: ids } as never);
    if (set.error) {
      logError("projects: project_set_members", set.error);
      note = `Added ${n}, but the people couldn't be added. Open its settings to add them.`;
    } else note = `Added ${n} with ${ids.length} ${ids.length === 1 ? "person" : "people"}.`;
  }
  forgetProjects();
  for (const path of ["/timesheet/admin/projects", "/timesheet/admin/audit", "/timesheet/worklog", "/timesheet/dashboard", "/timesheet/projects"]) revalidatePath(path);
  return { ok: true, message: note };
}

/** Admin: the people on a project (this is the whole list; anyone left out is taken off). */
export async function setProjectMembersAction(id: string, members: string[]): Promise<ProjectResult> {
  if (!isUuid(id)) return { ok: false, error: "That project could not be found." };
  const res = await call("project_set_members", { p_id: id, p_users: idList(members) }, "People saved.");
  if (!res.ok && res.error.startsWith("Projects aren't set up")) return { ok: false, error: "Project people aren't set up yet. Run supabase/step52_project_members.sql in Supabase." };
  revalidatePath("/timesheet/projects");
  return res;
}

export async function setProjectCategoryAction(id: string, category: string): Promise<ProjectResult> {
  if (!isUuid(id)) return { ok: false, error: "That project could not be found." };
  if (category !== "client" && category !== "internal" && category !== "other") return { ok: false, error: "Choose client work, internal or other." };
  return call("project_set_category", { p_id: id, p_category: category }, "Moved.");
}

export async function renameProjectAction(id: string, name: string): Promise<ProjectResult> {
  if (!isUuid(id)) return { ok: false, error: "That project could not be found." };
  const n = typeof name === "string" ? name.trim() : "";
  if (!n) return { ok: false, error: "Enter the project's name." };
  return call("project_rename", { p_id: id, p_name: n }, `Renamed to ${n}.`);
}

export async function setProjectActiveAction(id: string, active: boolean): Promise<ProjectResult> {
  if (!isUuid(id)) return { ok: false, error: "That project could not be found." };
  return call("project_set_active", { p_id: id, p_active: active === true }, active ? "Project restored." : "Project archived.");
}
