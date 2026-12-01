import "server-only";
import { db, requireUser } from "@/lib/timesheet/auth";
import { logError } from "@/lib/timesheet/log";
import { listProjects, type ProjectRow } from "@/lib/timesheet/projectList";

// Who is on each project (supabase/step52_project_members.sql). An admin sees every project; everyone else sees only the projects they
// are on. Until that step has been run there is no list, and then everyone sees every project as before.

const MISSING = new Set(["42P01", "PGRST205", "42883", "PGRST202"]);
const missing = (e: { code?: string } | null) => !!e && MISSING.has(e.code ?? "");

/** The ids of the projects the signed-in person is on, or "all" for an admin (or before the members list exists). */
export async function myProjectIds(): Promise<Set<string> | "all"> {
  const me = await requireUser();
  if (me.role === "admin") return "all";
  const supabase = await db();
  const { data, error } = await supabase.from("project_members" as never).select("project_id").eq("user_id", me.id).limit(2000);
  if (error) {
    if (!missing(error)) logError("project members", error);
    return missing(error) ? "all" : new Set();
  }
  return new Set(((data ?? []) as unknown as { project_id: string }[]).map((r) => r.project_id));
}

/** The projects the signed-in person can see (all of them for an admin). */
export async function visibleProjects(): Promise<ProjectRow[]> {
  const [projects, mine] = await Promise.all([listProjects(), myProjectIds()]);
  return mine === "all" ? projects : projects.filter((p) => mine.has(p.id));
}

/** Everyone on each project, by project id. Admin only (the database lets nobody else read other people's places). */
export async function projectMemberIds(): Promise<{ ready: boolean; byProject: Map<string, string[]> }> {
  const supabase = await db();
  const { data, error } = await supabase.from("project_members" as never).select("project_id, user_id").limit(20000);
  if (error) {
    if (!missing(error)) logError("project members (admin)", error);
    return { ready: false, byProject: new Map() };
  }
  const byProject = new Map<string, string[]>();
  for (const r of (data ?? []) as unknown as { project_id: string; user_id: string }[]) {
    const list = byProject.get(r.project_id) ?? [];
    list.push(r.user_id);
    byProject.set(r.project_id, list);
  }
  return { ready: true, byProject };
}

/** The people on a project by name: who a ticket on it can be assigned to. Empty before the members list exists. */
export async function projectPeople(project: string): Promise<{ id: string; name: string }[]> {
  await requireUser();
  const supabase = await db();
  const { data, error } = await supabase.rpc("project_people" as never, { p_project: project } as never);
  if (error) {
    if (!missing(error)) logError("project people", error);
    return [];
  }
  return ((data ?? []) as unknown as { id: string; name: string }[]).map((r) => ({ id: r.id, name: r.name }));
}

/** True when the members list exists (so a project with nobody on it really has nobody). */
export async function membersReady(): Promise<boolean> {
  const supabase = await db();
  const { error } = await supabase.from("project_members" as never).select("project_id").limit(1);
  return !error;
}
