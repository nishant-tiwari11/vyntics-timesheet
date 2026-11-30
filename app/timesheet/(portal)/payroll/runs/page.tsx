import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatMoney } from "@/lib/payroll/money";
import { monthContaining } from "@/lib/payroll/period";
import { listRuns, type RunSummary } from "@/lib/payroll/runs";
import { audit, getPayrollSettings } from "@/lib/payroll/server";
import { formatYmd, todayInOffice } from "@/lib/timesheet/dates";
import { TimesheetError } from "@/lib/timesheet/errors";
import { logError } from "@/lib/timesheet/log";
import RunStatusBadge from "../RunStatusBadge";
import { StartPayrollButton } from "./RunsControls";
import { RunView } from "./[id]/RunView";

export const metadata = { title: "Payroll" };
export const dynamic = "force-dynamic";

const monthName = (key: string) => formatYmd(`${key}-01`, { month: "long", year: "numeric" });
const shift = (key: string, by: number) => {
  const n = Number(key.slice(0, 4)) * 12 + (Number(key.slice(5, 7)) - 1) + by;
  return `${Math.floor(n / 12)}-${String((n % 12) + 1).padStart(2, "0")}`;
};
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
const arrow = "inline-flex size-9 items-center justify-center rounded-md border border-input transition-colors hover:border-foreground hover:bg-accent";

// Payroll on one page: the pay month you are looking at (this month to begin with), with everyone's pay and the one button that moves
// it on. Use the arrows or "All months" to go to another month. Nothing is hidden behind a list of runs you have to open first.
export default async function PayrollPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const raw = await searchParams;
  let runs: RunSummary[] = [];
  let currency = "INR";
  let suggested = todayInOffice().slice(0, 7);
  let error: string | null = null;
  try {
    // The activity-log entry is written at the same time as the data is read, not after it.
    const [list, settings] = await Promise.all([listRuns(), getPayrollSettings(), audit("viewed", "payroll_runs", undefined, "Opened the payroll page")]);
    runs = list;
    currency = settings.currency;
    suggested = monthContaining(todayInOffice(), settings.cycleStartDay);
  } catch (e) {
    if (!(e instanceof TimesheetError)) logError("payroll-page", e);
    error = e instanceof TimesheetError ? e.message : "Something went wrong. Please try again.";
  }

  if (error) {
    return (
      <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-4 text-sm text-destructive" role="alert">
        {error}
      </div>
    );
  }

  const asked = one(raw.month);
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : suggested;
  const current = runs.find((r) => r.month === month);
  const href = (m: string) => (m === suggested ? "/timesheet/payroll/runs" : `/timesheet/payroll/runs?month=${m}`);

  return (
    <section className="grid gap-5" aria-label="Payroll">
      <div className="flex flex-wrap items-center gap-3">
        <nav aria-label="Pay month" className="flex items-center gap-2">
          <Link href={href(shift(month, -1))} className={arrow} aria-label={`Previous month, ${monthName(shift(month, -1))}`}>
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Link>
          <h2 className="min-w-40 text-center text-xl font-semibold tracking-tight">{monthName(month)}</h2>
          <Link href={href(shift(month, 1))} className={arrow} aria-label={`Next month, ${monthName(shift(month, 1))}`}>
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </nav>
        {month !== suggested && (
          <Link href="/timesheet/payroll/runs" className="text-sm font-medium underline underline-offset-4">
            Back to {monthName(suggested)}
          </Link>
        )}
      </div>

      {current ? (
        <RunView id={current.id} backLink={false} />
      ) : (
        <div className="ts-card ts-empty">
          <strong>Payroll for {monthName(month)} hasn&apos;t been started</strong>
          <p>Start it to see everyone&apos;s pay for the month, worked out from the approved timesheets, leave and comp-off. You can adjust it before you finalize.</p>
          <StartPayrollButton month={month} label={monthName(month)} />
        </div>
      )}

      {runs.length > 0 && (
        <details className="rounded-lg border">
          <summary className="cursor-pointer px-4 py-3 text-sm font-medium">All months ({runs.length})</summary>
          <div className="overflow-x-auto border-t">
            <Table>
              <caption className="sr-only">Every payroll month, newest first</caption>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Payslips</TableHead>
                  <TableHead className="text-right">Net total</TableHead>
                  <TableHead>
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {runs.map((r) => (
                  <TableRow key={r.id} data-state={r.month === month ? "selected" : undefined}>
                    <TableCell className="font-medium">{monthName(r.month)}</TableCell>
                    <TableCell>
                      <RunStatusBadge status={r.status} />
                      {r.paidOn && <div className="mt-1 text-xs text-muted-foreground">Paid {formatYmd(r.paidOn, { day: "numeric", month: "short" })}</div>}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{r.employees ?? "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{r.netTotal != null ? formatMoney(r.netTotal, currency) : "—"}</TableCell>
                    <TableCell className="text-right">
                      <Link href={href(r.month)} className="inline-flex min-h-9 items-center rounded-md border border-input px-3 text-sm font-medium transition-colors hover:border-foreground hover:bg-accent">
                        Open
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </details>
      )}
    </section>
  );
}
