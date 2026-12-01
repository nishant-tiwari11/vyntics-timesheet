import { redirect } from "next/navigation";
import { isUuid } from "@/lib/avatar";
import { createClient } from "@/lib/supabase/server";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import { projectMemberIds } from "@/lib/projects/members";
import { listProjects } from "@/lib/timesheet/projectList";
import { logError } from "@/lib/timesheet/log";
import type { Person } from "./PeoplePicker";
import { ProjectsManager, type ProjectView } from "./ProjectsManager";

export const metadata = { title: "Projects (admin)" };

type Usage = { name: string; entries: number; hours: number; last_used: string | null };

// The projects people can log time against: add, rename (while unused) and archive. Admin only.
export default async function ProjectsPage() {
  const me = await getCurrentUser();
  if (me?.role !== "admin") redirect("/timesheet/dashboard");

  // The list and how much each project is used do not depend on each other (usage is simply ignored before step31 has been run).
  const supabase = await createClient();
  const [rows, usageRes, membership, peopleRes] = await Promise.all([
    listProjects(),
    Promise.resolve(supabase.rpc("project_usage" as never)).catch((e) => ({ data: null, error: e })),
    projectMemberIds(),
    // Everyone who can be put on a project: active people except admins (who see every project) and viewers.
    supabase.from("profiles").select("id, full_name, email, role").eq("status", "active").not("role", "in", "(admin,viewer)").order("full_name").limit(1000),
  ]);
  const people: Person[] = (peopleRes.data ?? []).map((p) => ({ id: p.id, name: p.full_name?.trim() || p.email, role: p.role }));
  // Until step31_projects.sql has been run the list is the built-in names with no real ids, and nothing can be changed.
  const ready = rows.length > 0 && rows.every((p) => isUuid(p.id));

  const usage = new Map<string, Usage>();
  if (ready) {
    if (usageRes.error) logError("projects usage", usageRes.error);
    else for (const u of (usageRes.data ?? []) as unknown as Usage[]) usage.set(u.name, { name: u.name, entries: Number(u.entries) || 0, hours: Math.round((Number(u.hours) || 0) * 100) / 100, last_used: u.last_used });
  }

  const projects: ProjectView[] = rows.map((p) => {
    const u = usage.get(p.name);
    return { id: p.id, name: p.name, active: p.active, category: p.category, entries: u?.entries ?? 0, hours: u?.hours ?? 0, lastUsed: u?.last_used ?? "", members: membership.byProject.get(p.id) ?? [] };
  });

  return (
    <>
      <div className="grid gap-1">
        <h1 className="ts-h1">Projects</h1>
        <p className="ts-muted">What people can log time against, grouped as client work, internal work and other. Choose who is on each project: only they see it and its ticket dashboard. Hours already logged stay when a project is archived.</p>
      </div>
      {ready ? (
        <ProjectsManager projects={projects} people={people} peopleReady={membership.ready} />
      ) : (
        <p role="note" className="rounded-xl border border-dashed px-4 py-8 text-center text-sm text-muted-foreground">
          Projects aren&apos;t set up yet, so time logs use the five built-in projects ({rows.map((p) => p.name).join(", ")}). Run <code>supabase/step31_projects.sql</code> in Supabase to manage them here.
        </p>
      )}
    </>
  );
}
