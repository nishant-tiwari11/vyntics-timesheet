import "../dashboard/dashboard.css";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Briefcase, Building2, Eye, MoreHorizontal, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import { projectHref } from "@/lib/projects/href";
import { listMyProjects, type MyProject } from "@/lib/projects/mine";
import { formatYmd } from "@/lib/timesheet/dates";
import { TimesheetError } from "@/lib/timesheet/errors";
import { logError } from "@/lib/timesheet/log";
import { CATEGORY_HINT, CATEGORY_LABEL, CATEGORY_ORDER, type ProjectCategory } from "@/lib/timesheet/projectCategories";

export const metadata = { title: "Projects" };
export const dynamic = "force-dynamic";

const ICON: Record<ProjectCategory, typeof Briefcase> = { client: Briefcase, internal: Building2, other: MoreHorizontal };

function Row({ p }: { p: MyProject }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
      <div className="min-w-0 flex-1">
        <Link href={projectHref(p)} className="font-medium hover:underline">
          {p.name}
        </Link>
        <p className="text-xs text-muted-foreground">
          {p.entries === 0 ? "You haven't logged time on it" : `${p.entries} ${p.entries === 1 ? "entry" : "entries"} · ${p.hours} h by you · last ${formatYmd(p.lastUsed ?? "", { day: "numeric", month: "short", year: "numeric" })}`}
        </p>
      </div>
      {p.tickets.total > 0 && (
        <span className="inline-flex items-center gap-1 text-sm text-muted-foreground" title="Tickets about this project that you can see">
          <Ticket className="size-3.5" aria-hidden="true" />
          {p.tickets.open} open
        </span>
      )}
      <Button asChild type="button" variant="outline" size="icon-sm" className="max-md:size-11">
        <Link href={projectHref(p)} aria-label={`View ${p.name}`}>
          <Eye aria-hidden="true" />
        </Link>
      </Button>
    </li>
  );
}

// The company's projects, laid out like the admin's Projects page: a few totals, then the projects by category, and the eye on each
// opens it. Only your own hours are shown, and you can't add or change projects (the admin does that).
export default async function ProjectsPage() {
  const me = await getCurrentUser();
  if (!me) redirect("/timesheet/login");
  // An admin manages the projects on their own page.
  if (me.role === "admin") redirect("/timesheet/admin/projects");

  let projects: MyProject[] = [];
  let error: string | null = null;
  try {
    projects = await listMyProjects();
  } catch (e) {
    if (!(e instanceof TimesheetError)) logError("my-projects", e);
    error = e instanceof TimesheetError ? e.message : "Something went wrong. Please try again.";
  }

  const active = projects.filter((p) => p.active);
  const hours = Math.round(projects.reduce((n, p) => n + p.hours, 0) * 100) / 100;

  return (
    <div className="ts-page grid gap-5">
      <div className="grid gap-1">
        <h1 className="ts-h1">Projects</h1>
        <p className="ts-muted">What people log time against, grouped as client work, internal work and other. Open one to see your own time on it and its tickets.</p>
      </div>

      {error ? (
        <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive">
          {error}
        </p>
      ) : (
        <>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Summary">
            {[
              ["Active projects", String(active.length)],
              ["Client projects", String(active.filter((p) => p.category === "client").length)],
              ["Internal", String(active.filter((p) => p.category === "internal").length)],
              ["My hours, all time", String(hours)],
            ].map(([label, value]) => (
              <li key={label} className="rounded-xl border bg-card p-4">
                <span className="block text-sm text-muted-foreground">{label}</span>
                <span className="mt-1 block text-3xl font-semibold tabular-nums">{value}</span>
              </li>
            ))}
          </ul>

          {CATEGORY_ORDER.map((cat) => {
            const rows = projects.filter((p) => p.category === cat);
            const live = rows.filter((p) => p.active);
            // An archived project only shows when you have time or tickets on it.
            const old = rows.filter((p) => !p.active && (p.entries > 0 || p.tickets.total > 0));
            const Icon = ICON[cat];
            return (
              <section key={cat} className="grid gap-3 rounded-xl border bg-card p-4" aria-label={CATEGORY_LABEL[cat]}>
                <div className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">
                    <Icon className="size-4" aria-hidden="true" />
                  </span>
                  <div>
                    <h2 className="text-base font-semibold tracking-tight">{CATEGORY_LABEL[cat]}</h2>
                    <p className="text-sm text-muted-foreground">{CATEGORY_HINT[cat]}</p>
                  </div>
                </div>

                {live.length === 0 ? <p className="rounded-lg border border-dashed px-4 py-5 text-center text-sm text-muted-foreground">Nothing here yet.</p> : <ul className="divide-y rounded-lg border">{live.map((p) => <Row key={p.id} p={p} />)}</ul>}

                {old.length > 0 && (
                  <details className="text-sm">
                    <summary className="cursor-pointer text-muted-foreground hover:text-foreground">Archived ({old.length})</summary>
                    <ul className="mt-2 divide-y rounded-lg border">{old.map((p) => <Row key={p.id} p={p} />)}</ul>
                  </details>
                )}
              </section>
            );
          })}
        </>
      )}
    </div>
  );
}
