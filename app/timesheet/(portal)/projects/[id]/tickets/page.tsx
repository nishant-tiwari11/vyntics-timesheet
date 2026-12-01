import CollapseMenu from "@/app/timesheet/_components/CollapseMenu";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import { projectHref } from "@/lib/projects/href";
import { getMyProject } from "@/lib/projects/mine";
import { todayInOffice } from "@/lib/timesheet/dates";
import { TimesheetError } from "@/lib/timesheet/errors";
import { logError } from "@/lib/timesheet/log";
import type { BoardCard } from "@/lib/tickets/board";
import { listBoard, listCategories, type Category } from "@/lib/tickets/server";
import ProjectBoard from "../../../tickets/ProjectBoard";

export const metadata = { title: "Ticket dashboard" };
export const dynamic = "force-dynamic";

// The ticket dashboard of one project, from the employee's side: the same board as the admin's, filling the space beside the side
// menu. Everyone sees every ticket about the project except the restricted ones (HR, payroll), which only the people involved see, and
// can move and assign the ones that aren't restricted (supabase/step49_ticket_project_access.sql). The database checks every move.
export default async function MyProjectTicketsPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) redirect("/timesheet/login");
  const { id: encoded } = await params;
  const id = decodeURIComponent(encoded);
  if (me.role === "admin") redirect(/^[0-9a-f-]{36}$/i.test(id) ? `/timesheet/admin/projects/${id}/tickets` : "/timesheet/admin/projects");
  const project = await getMyProject(id);
  if (!project) notFound();

  let board: BoardCard[] | null = null;
  let categories: Category[] = [];
  let error: string | null = null;
  try {
    [board, categories] = await Promise.all([listBoard(project.name), listCategories()]);
  } catch (e) {
    if (!(e instanceof TimesheetError)) logError("my project tickets", e);
    error = e instanceof TimesheetError ? e.message : "Something went wrong. Please try again.";
  }

  return (
    <div className="ts-fullbleed">
      <CollapseMenu />
      <header className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b px-4 py-2.5">
        <Link href={projectHref(project)} className="inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-sm hover:bg-accent">
          <ArrowLeft className="size-4" aria-hidden="true" /> Back to project
        </Link>
        <h1 className="min-w-0 truncate text-lg font-semibold tracking-tight">{project.name}</h1>
        <span className="text-sm text-muted-foreground">Ticket dashboard</span>
      </header>
      <main className="min-h-0 flex-1 p-3">
        {board ? (
          <ProjectBoard project={project.name} initial={board} categories={categories} people={[]} who={{ id: me.id, name: me.name, email: me.email }} today={todayInOffice()} canMove={false} assigneeCanMove={me.id} moveUnlessRestricted canRaise={me.role !== "viewer"} fill />
        ) : (
          <p role="alert" className="rounded-xl border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">
            {error}
          </p>
        )}
      </main>
    </div>
  );
}
