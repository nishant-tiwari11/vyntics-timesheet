"use server";

import { revalidatePath } from "next/cache";
import { assertDate, TimesheetError } from "@/lib/timesheet/errors";
import { logError } from "@/lib/timesheet/log";
import { requireUser } from "@/lib/timesheet/auth";
import { copyLogsToToday, getLogHints, listMyLogsOnDate, type LogHints } from "@/lib/timesheet/logs";
import { activeProjectNames, forgetProjects } from "@/lib/timesheet/projectList";
import { createClient } from "@/lib/supabase/server";

// Small helpers for the Work log page and its add form. Every one of them works only on the signed-in user's own entries.

type Result<T> = ({ ok: true } & T) | { ok: false; error: string };

function fail(e: unknown): { ok: false; error: string } {
  if (e instanceof TimesheetError) return { ok: false, error: e.message };
  logError("work log action", e);
  return { ok: false, error: "Something went wrong. Please try again." };
}

/** The projects that can be chosen for a new entry now (the list admins manage on Admin -> Projects). */
export async function projectNamesAction(): Promise<Result<{ projects: string[] }>> {
  try {
    await requireUser();
    return { ok: true, projects: await activeProjectNames() };
  } catch (e) {
    return fail(e);
  }
}

/** Add a new project from the Work log page. The database checks who may, and writes it to the audit log. */
export async function addOwnProjectAction(name: string): Promise<Result<{ name: string }>> {
  try {
    await requireUser();
    const n = typeof name === "string" ? name.trim() : "";
    if (!n) return { ok: false, error: "Enter the project's name." };
    const supabase = await createClient();
    const { error } = await supabase.rpc("project_add_own" as never, { p_name: n } as never);
    if (error) {
      logError("work log: project_add_own", error);
      const missing = ["42883", "PGRST202"].includes(error.code ?? "");
      return { ok: false, error: error.code === "P0001" ? error.message : missing ? "Adding projects isn't set up yet. Ask an admin." : "Something went wrong. Please try again." };
    }
    forgetProjects();
    for (const path of ["/timesheet/worklog", "/timesheet/dashboard", "/timesheet/projects", "/timesheet/admin/projects"]) revalidatePath(path);
    return { ok: true, name: n };
  } catch (e) {
    return fail(e);
  }
}

/** What to pre-fill in the add form, and which earlier day "Copy yesterday's entries" would copy. */
export async function logHintsAction(): Promise<Result<{ hints: LogHints }>> {
  try {
    return { ok: true, hints: await getLogHints() };
  } catch (e) {
    return fail(e);
  }
}

/** Your entries on one day, so the form can warn about overlapping times. */
export async function dayLogsAction(date: string): Promise<Result<{ entries: { id: string; start: string; end: string; project: string }[] }>> {
  try {
    return { ok: true, entries: await listMyLogsOnDate(assertDate(date, "date")) };
  } catch (e) {
    return fail(e);
  }
}

/** Copy an earlier day's entries to today. */
export async function copyDayAction(fromDate: string): Promise<Result<{ count: number }>> {
  try {
    const count = await copyLogsToToday(fromDate);
    revalidatePath("/timesheet/worklog");
    revalidatePath("/timesheet/dashboard");
    revalidatePath("/timesheet/leave");
    return { ok: true, count };
  } catch (e) {
    return fail(e);
  }
}
