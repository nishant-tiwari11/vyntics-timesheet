import "server-only";
import { db, requireUser } from "@/lib/timesheet/auth";
import { todayInOffice } from "@/lib/timesheet/dates";
import { logError } from "@/lib/timesheet/log";
import { type ProjectRow } from "@/lib/timesheet/projectList";
import { visibleProjects } from "./members";

// "My projects": every project, like the admin's list, with what you did on each. Everything is read as you (your own time logs, and
// the tickets the database lets you see), so nobody sees anyone else's hours here.

export type MyProject = ProjectRow & {
  /** Your hours on it, all time and this month (rejected entries don't count). */
  hours: number;
  monthHours: number;
  entries: number;
  lastUsed: string | null;
  tickets: { open: number; total: number };
};

const round = (n: number) => Math.round(n * 100) / 100;
const FINISHED = new Set(["resolved", "closed"]);

export async function listMyProjects(): Promise<MyProject[]> {
  const me = await requireUser();
  const supabase = await db();
  const month = todayInOffice().slice(0, 7);

  const [projects, logs, tickets] = await Promise.all([
    visibleProjects(),
    supabase.from("work_logs").select("project, hours, log_date").eq("user_id", me.id).neq("status", "rejected").limit(10000),
    // The tickets you can see (the database decides). Before the ticket tables exist there are none.
    supabase.from("tickets" as never).select("project, status").not("project", "is", null).limit(5000),
  ]);
  if (logs.error) {
    logError("my projects: logs", logs.error);
    throw new Error("Couldn't load your projects.");
  }
  const found = (tickets.error ? [] : (tickets.data ?? [])) as unknown as { project: string; status: string }[];

  const byName = new Map<string, MyProject>();
  const entry = (p: ProjectRow): MyProject => {
    let m = byName.get(p.name);
    if (!m) {
      m = { ...p, hours: 0, monthHours: 0, entries: 0, lastUsed: null, tickets: { open: 0, total: 0 } };
      byName.set(p.name, m);
    }
    return m;
  };
  const known = new Map(projects.map((p) => [p.name, p]));

  for (const l of logs.data) {
    const p = l.project ? known.get(l.project) : undefined;
    if (!p) continue;
    const m = entry(p);
    m.entries += 1;
    m.hours += l.hours ?? 0;
    if (l.log_date.startsWith(month)) m.monthHours += l.hours ?? 0;
    if (!m.lastUsed || l.log_date > m.lastUsed) m.lastUsed = l.log_date;
  }
  for (const t of found) {
    const p = known.get(t.project);
    if (!p) continue;
    const m = entry(p);
    m.tickets.total += 1;
    if (!FINISHED.has(t.status)) m.tickets.open += 1;
  }
  // Every project, in the same order as everywhere (client work, internal, other; A to Z inside each), with zeros where you have done nothing.
  return projects.map((p) => {
    const m = entry(p);
    return { ...m, hours: round(m.hours), monthHours: round(m.monthHours) };
  });
}

export type MyEntry = { id: string; date: string; start: string | null; end: string | null; hours: number; text: string; status: string };

/** Your own entries on one project, newest first (at most 200), and how many there are in all. */
export async function listMyEntries(projectName: string): Promise<{ entries: MyEntry[]; total: number }> {
  const me = await requireUser();
  const supabase = await db();
  const { data, error, count } = await supabase
    .from("work_logs")
    .select("id, log_date, start_time, end_time, hours, content, status", { count: "exact" })
    .eq("user_id", me.id)
    .eq("project", projectName)
    .order("log_date", { ascending: false })
    .order("start_time", { ascending: false })
    .limit(200);
  if (error) {
    logError("my project entries", error);
    throw new Error("Couldn't load your entries.");
  }
  return {
    entries: data.map((r) => ({ id: r.id, date: r.log_date, start: r.start_time?.slice(0, 5) ?? null, end: r.end_time?.slice(0, 5) ?? null, hours: Number(r.hours ?? 0), text: r.content, status: r.status })),
    total: count ?? data.length,
  };
}

/** One of the projects (by its id), with what you did on it, even if you haven't logged on it yet. Null when there is no such project. */
export async function getMyProject(id: string): Promise<MyProject | null> {
  const project = (await visibleProjects()).find((p) => p.id === id);
  if (!project) return null;
  const mine = (await listMyProjects()).find((p) => p.id === id);
  return mine ?? { ...project, hours: 0, monthHours: 0, entries: 0, lastUsed: null, tickets: { open: 0, total: 0 } };
}
