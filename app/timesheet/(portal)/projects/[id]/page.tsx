import "../../dashboard/dashboard.css";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Kanban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import { projectHref } from "@/lib/projects/href";
import { getMyProject, listMyEntries, type MyEntry } from "@/lib/projects/mine";
import { formatYmd } from "@/lib/timesheet/dates";
import { TimesheetError } from "@/lib/timesheet/errors";
import { logError } from "@/lib/timesheet/log";
import { CATEGORY_LABEL } from "@/lib/timesheet/projectCategories";

export const metadata = { title: "Project" };
export const dynamic = "force-dynamic";

// One project, laid out like the admin's project page: totals, the tickets (open the ticket dashboard for the board), and the entries
// table. Everything here is yours only: your hours and your entries.
export default async function MyProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await getCurrentUser();
  if (!me) redirect("/timesheet/login");
  const { id: encoded } = await params;
  const id = decodeURIComponent(encoded);
  if (me.role === "admin") redirect(/^[0-9a-f-]{36}$/i.test(id) ? `/timesheet/admin/projects/${id}` : "/timesheet/admin/projects");
  const project = await getMyProject(id);
  if (!project) notFound();

  let data: { entries: MyEntry[]; total: number } | null = null;
  let error: string | null = null;
  try {
    data = await listMyEntries(project.name);
  } catch (e) {
    if (!(e instanceof TimesheetError)) logError("my project entries", e);
    error = e instanceof TimesheetError ? e.message : "Something went wrong. Please try again.";
  }
  const base = projectHref(project);

  return (
    <div className="ts-page grid gap-5">
      <div className="grid gap-1">
        <Link href="/timesheet/projects" className="w-fit text-sm text-muted-foreground underline-offset-4 hover:underline">
          ← Projects
        </Link>
        <h1 className="ts-h1">{project.name}</h1>
        <p className="text-sm text-muted-foreground">
          {CATEGORY_LABEL[project.category]}
          {project.active ? "" : " · Archived"} · its tickets and your entries for this project
        </p>
      </div>

      <ul className="grid grid-cols-3 gap-3" aria-label="Summary">
        {[
          ["My entries", String(project.entries)],
          ["My hours", String(project.hours)],
          ["My hours this month", String(project.monthHours)],
        ].map(([label, value]) => (
          <li key={label} className="rounded-xl border bg-card p-4">
            <span className="block text-sm text-muted-foreground">{label}</span>
            <span className="mt-1 block text-3xl font-semibold tabular-nums">{value}</span>
          </li>
        ))}
      </ul>

      <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card p-4" aria-label="Tickets for this project">
        <div className="grid gap-0.5">
          <h2 className="text-base font-semibold">Tickets</h2>
          <p className="text-sm text-muted-foreground">
            {project.tickets.total === 0 ? "No tickets about this project yet. Raise one from the ticket dashboard." : `${project.tickets.total} ${project.tickets.total === 1 ? "ticket" : "tickets"} · ${project.tickets.open} open`}
          </p>
        </div>
        <Button asChild>
          <Link href={`${base}/tickets`}>
            <Kanban aria-hidden="true" /> Open ticket dashboard
          </Link>
        </Button>
      </section>

      {error || !data ? (
        <p role="alert" className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {error ?? "Couldn't load your entries."}
        </p>
      ) : data.entries.length === 0 ? (
        <div className="ts-card ts-empty">
          <strong>No entries yet</strong>
          <p>You haven&apos;t logged time on this project.</p>
          <Button asChild>
            <Link href="/timesheet/worklog">Go to my work log</Link>
          </Button>
        </div>
      ) : (
        <div className="grid gap-2">
          {data.total > data.entries.length && <p className="text-sm text-muted-foreground">Showing your latest {data.entries.length} of {data.total} entries.</p>}
          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <caption className="sr-only">Your work log entries for {project.name}</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Time</TableHead>
                  <TableHead className="text-right">Hours</TableHead>
                  <TableHead>What you did</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.entries.map((e) => (
                  <TableRow key={e.id} className={e.status === "rejected" ? "text-muted-foreground line-through" : ""}>
                    <TableCell className="whitespace-nowrap">{formatYmd(e.date, { weekday: "short", day: "numeric", month: "short", year: "numeric" })}</TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">{e.start && e.end ? `${e.start} to ${e.end}` : "-"}</TableCell>
                    <TableCell className="text-right tabular-nums">{e.hours}</TableCell>
                    <TableCell className="max-w-96 break-words whitespace-normal">{e.text}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}
    </div>
  );
}
