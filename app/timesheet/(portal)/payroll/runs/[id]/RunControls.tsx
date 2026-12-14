"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { payBreakdown } from "@/lib/payroll/breakdown";
import { formatMoney, parseMoney, toRupeeText } from "@/lib/payroll/money";
import { formatRange } from "@/lib/timesheet/dates";
import { KIND_LABEL, PART_LABEL, isDayPart, isLeaveKind } from "@/lib/timesheet/leaveCore";
import type { RunRow, RunStatus } from "@/lib/payroll/runs";
import {
  addAdjustmentAction,
  deleteAdjustmentAction,
  deleteRunAction,
  finalizeRunAction,
  markPaidAction,
  reopenRunAction,
  setBonusAction,
  setManualLopAction,
  setReviewedAction,
} from "../../runsActions";
import { removeFromRunAction } from "../../expensesActions";

// ---------------------------- Workflow buttons ----------------------------

export function RunActions({
  runId,
  status,
  currency,
  totals,
  warnings,
  today,
}: {
  runId: string;
  status: RunStatus;
  currency: string;
  totals: { employees: number; gross: number; net: number; reimbursement: number; claims: number };
  warnings: string[];
  today: string;
}) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"finalize" | "paid" | "reopen" | "delete" | null>(null);
  const [paidOn, setPaidOn] = useState(today);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const close = () => {
    setDialog(null);
    setError(null);
  };

  function run(task: () => Promise<{ ok: boolean; error?: string }>, success: string, after?: () => void) {
    setError(null);
    startTransition(async () => {
      const res = await task();
      if (!res.ok) {
        setError(res.error ?? "Something went wrong.");
        toast.error(res.error ?? "Something went wrong.");
        return;
      }
      toast.success(success);
      close();
      after?.();
    });
  }

  return (
    <div className="flex flex-wrap gap-2">
      {status === "draft" && (
        <>
          <Button type="button" onClick={() => setDialog("finalize")} disabled={pending}>
            Finalize payroll
          </Button>
          <Button type="button" variant="outline" onClick={() => setDialog("delete")} disabled={pending}>
            Delete run
          </Button>
        </>
      )}
      {/* Only an older run can be in this state (it was reviewed before that step was dropped, or finalizing was interrupted). */}
      {status === "reviewed" && (
        <>
          <Button type="button" onClick={() => setDialog("finalize")} disabled={pending}>
            Finalize payroll
          </Button>
          <Button type="button" variant="outline" onClick={() => run(() => setReviewedAction(runId, false), "Moved back to draft.")} disabled={pending}>
            Back to draft
          </Button>
        </>
      )}
      {status === "finalized" && (
        <>
          <Button type="button" onClick={() => setDialog("paid")} disabled={pending}>
            Mark as paid
          </Button>
          <Button type="button" variant="outline" onClick={() => setDialog("reopen")} disabled={pending}>
            Reopen
          </Button>
        </>
      )}
      {status === "paid" && (
        <Button type="button" variant="outline" onClick={() => setDialog("reopen")} disabled={pending}>
          Reopen
        </Button>
      )}

      <Dialog open={dialog !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          {dialog === "finalize" && (
            <>
              <DialogHeader>
                <DialogTitle>Finalize this payroll?</DialogTitle>
                <DialogDescription>
                  The pay is worked out again from the approved data right now, a payslip is stored for each of the {totals.employees} employees, and the run is locked.
                  Employees can then see their payslips.
                </DialogDescription>
              </DialogHeader>
              <p className="text-sm">
                Gross <strong className="tabular-nums">{formatMoney(totals.gross, currency)}</strong> · Net <strong className="tabular-nums">{formatMoney(totals.net, currency)}</strong>
              </p>
              {totals.claims > 0 && (
                <p className="text-sm" role="note">
                  Includes <strong className="tabular-nums">{formatMoney(totals.reimbursement, currency)}</strong> of expense reimbursement for {totals.claims} {totals.claims === 1 ? "claim" : "claims"}. They are marked
                  Reimbursed with this month when you finalize, and locked.
                </p>
              )}
              {warnings.length > 0 && (
                <ul className="list-disc space-y-1 rounded-md border border-dashed p-3 pl-7 text-sm" role="note">
                  {warnings.map((w) => (
                    <li key={w}>{w}</li>
                  ))}
                </ul>
              )}
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close} disabled={pending}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => run(() => finalizeRunAction(runId), "Payroll finalized.", () => router.refresh())} disabled={pending}>
                  {pending ? "Finalizing..." : "Finalize"}
                </Button>
              </DialogFooter>
            </>
          )}
          {dialog === "paid" && (
            <>
              <DialogHeader>
                <DialogTitle>Mark as paid</DialogTitle>
                <DialogDescription>Choose the date the salaries were paid. Employees see it on their payslip.</DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="paid-on">Paid on</Label>
                <Input id="paid-on" type="date" value={paidOn} max={today} onChange={(e) => setPaidOn(e.target.value)} disabled={pending} />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close} disabled={pending}>
                  Cancel
                </Button>
                <Button type="button" onClick={() => run(() => markPaidAction(runId, paidOn), "Marked as paid.", () => router.refresh())} disabled={pending}>
                  {pending ? "Saving..." : "Mark as paid"}
                </Button>
              </DialogFooter>
            </>
          )}
          {dialog === "reopen" && (
            <>
              <DialogHeader>
                <DialogTitle>Reopen this run?</DialogTitle>
                <DialogDescription>
                  Employees stop seeing these payslips until you finalize again. The old payslips are kept as history, and your reason is written to the activity log.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-1.5">
                <Label htmlFor="reopen-reason">Reason</Label>
                <Textarea id="reopen-reason" value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={5000} placeholder="For example: a bonus was missed" disabled={pending} />
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close} disabled={pending}>
                  Cancel
                </Button>
                <Button type="button" variant="destructive" onClick={() => run(() => reopenRunAction(runId, reason), "Run reopened.", () => router.refresh())} disabled={pending}>
                  {pending ? "Reopening..." : "Reopen run"}
                </Button>
              </DialogFooter>
            </>
          )}
          {dialog === "delete" && (
            <>
              <DialogHeader>
                <DialogTitle>Delete this draft run?</DialogTitle>
                <DialogDescription>This deletes the run for good, with its adjustments and any earlier payslips from when it was finalized and reopened. Nothing has been paid.</DialogDescription>
              </DialogHeader>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
              <DialogFooter>
                <Button type="button" variant="outline" onClick={close} disabled={pending}>
                  Keep
                </Button>
                <Button type="button" variant="destructive" onClick={() => run(() => deleteRunAction(runId), "Run deleted.", () => router.refresh())} disabled={pending}>
                  {pending ? "Deleting..." : "Delete run"}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

// ---------------------------- Bonus, and the total with its breakdown ----------------------------

/** Base + bonus + other earnings - deductions + expenses reimbursed = final total. Shared with the history page. */
export function PayTotal({ p, currency }: { p: RunRow["payslip"]; currency: string }) {
  const b = payBreakdown(p);
  const rows: [string, number, boolean][] = [
    ["Base salary", b.base, true],
    ["Bonus", b.bonus, b.bonus > 0],
    ["Other earnings", b.otherEarnings, b.otherEarnings !== 0],
    ["Deductions", -b.deductions, b.deductions > 0],
    ["Expenses reimbursed", b.expenses, b.expenses > 0],
    ["Rounding", b.rounding, b.rounding !== 0],
  ];
  return (
    <dl className="grid gap-1 rounded-md border bg-muted/30 p-3 text-sm" aria-label="Final pay breakdown">
      {rows
        .filter((r) => r[2])
        .map(([label, amount]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt>{label}</dt>
            <dd className="tabular-nums">{amount < 0 ? `− ${formatMoney(-amount, currency)}` : formatMoney(amount, currency)}</dd>
          </div>
        ))}
      <div className="flex justify-between gap-3 border-t pt-1.5 font-semibold">
        <dt>Final total</dt>
        <dd className="tabular-nums">{formatMoney(b.total, currency)}</dd>
      </div>
    </dl>
  );
}

function BonusField({ runId, row, currency }: { runId: string; row: RunRow; currency: string }) {
  const current = row.adjustments.filter((a) => a.kind === "bonus" && a.label === "Bonus").reduce((n, a) => n + a.amount, 0);
  const [value, setValue] = useState(current ? toRupeeText(current) : "");
  const [pending, startTransition] = useTransition();
  function save() {
    const paise = value.trim() === "" ? 0 : parseMoney(value);
    if (paise === null) return void toast.error("Enter an amount like 5000 or 5000.50.");
    startTransition(async () => {
      const res = await setBonusAction(runId, row.userId, paise);
      if (!res.ok) toast.error(res.error);
      else toast.success(paise > 0 ? "Bonus saved." : "Bonus removed.");
    });
  }
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={`bonus-${row.userId}`}>Bonus ({currency})</Label>
      <div className="flex items-center gap-2">
        <Input id={`bonus-${row.userId}`} inputMode="decimal" className="w-36" value={value} onChange={(e) => setValue(e.target.value)} disabled={pending} placeholder="0" />
        <Button type="button" variant="outline" onClick={save} disabled={pending}>
          {pending ? "Saving..." : "Save bonus"}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Added on top of salary for this month only. Leave empty or 0 for no bonus.</p>
    </div>
  );
}

// ---------------------------- One employee: lines, adjustments, loss of pay ----------------------------

const KINDS = [
  { id: "bonus", label: "Bonus" },
  { id: "arrears", label: "Arrears" },
  { id: "reimbursement", label: "Reimbursement" },
  { id: "deduction", label: "One-off deduction" },
] as const;

export function EmployeeDetails({ runId, row, currency, locked }: { runId: string; row: RunRow; currency: string; locked: boolean }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]["id"]>("bonus");
  const [label, setLabel] = useState("");
  const [amount, setAmount] = useState("");
  const [lop, setLop] = useState(String(row.manualLopDays));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const p = row.payslip;

  function addAdjustment(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const paise = parseMoney(amount);
    if (!label.trim()) return setError("Enter a label.");
    if (paise === null || paise === 0) return setError("Enter an amount like 5000 or 5000.50.");
    startTransition(async () => {
      const res = await addAdjustmentAction(runId, row.userId, { kind, label, amount: paise });
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Adjustment added.");
      setLabel("");
      setAmount("");
    });
  }

  function saveLop() {
    setError(null);
    const days = Number(lop);
    if (!Number.isInteger(days) || days < 0 || days > 31) return setError("Enter whole days from 0 to 31.");
    startTransition(async () => {
      const res = await setManualLopAction(runId, row.userId, days);
      if (!res.ok) {
        setError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success("Loss of pay days saved.");
    });
  }

  const lines = (title: string, items: { code: string; label: string; amount: number }[]) => (
    <div>
      <h3 className="mb-1 text-sm font-semibold">{title}</h3>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">None</p>
      ) : (
        <ul className="grid gap-0.5 text-sm">
          {items.map((l, i) => (
            <li key={`${l.code}-${i}`} className="flex justify-between gap-3">
              <span>{l.label}</span>
              <span className="tabular-nums">{formatMoney(l.amount, currency)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <>
      <Button type="button" size="sm" variant={locked ? "outline" : "default"} onClick={() => setOpen(true)} aria-label={`${locked ? "Details" : "Process"} for ${row.name}`}>
        {locked ? "Details" : "Process"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{row.name}</DialogTitle>
            <DialogDescription>
              {row.department || "No department"} · {locked ? "the stored payslip" : "check the pay, add a bonus or deduction, then finalize the payroll"}
            </DialogDescription>
          </DialogHeader>

          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {[
              ["Payable days", `${p.payableDays} / ${p.baseDays}`],
              ["Paid leave", String(p.paidLeaveDays)],
              ["Comp-off leave", String(p.compOffLeaveDays)],
              ["Loss of pay", String(p.lopDays)],
              ["Absent", String(p.absentDays)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-md border p-2.5">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-base font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>

          <div className="grid gap-2 rounded-md border p-3">
            <h3 className="text-sm font-semibold">Leave in this pay period</h3>
            {row.leave.length === 0 ? (
              <p className="text-sm text-muted-foreground">No approved leave or work from home.</p>
            ) : (
              <ul className="grid gap-1.5 text-sm">
                {row.leave.map((l, i) => (
                  <li key={`${l.from}-${i}`} className="flex flex-wrap items-center justify-between gap-2">
                    <span>
                      <span className="font-medium">{l.type === "wfh" ? "Work from home" : l.kind && isLeaveKind(l.kind) ? KIND_LABEL[l.kind] : "Leave"}</span> · {formatRange(l.from, l.to)}
                      {isDayPart(l.part) && l.part !== "full" ? ` · ${PART_LABEL[l.part]}` : ""}
                    </span>
                    <span className="tabular-nums text-muted-foreground">
                      {l.days} {l.days === 1 ? "day" : "days"} in this period
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {p.warnings.length > 0 && (
            <ul className="list-disc space-y-1 rounded-md border border-dashed p-3 pl-7 text-sm" role="note">
              {p.warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          )}
          {row.pending.length > 0 && !locked && <p className="text-sm text-muted-foreground">Still waiting for approval, not counted: {row.pending.join(", ")}.</p>}

          <div className="grid gap-4 sm:grid-cols-2">
            {lines("Earnings", p.earnings)}
            {lines("Deductions", p.deductions)}
          </div>
          {p.expenses.length > 0 && (
            <div className="grid gap-1.5 rounded-md border p-3">
              <h3 className="text-sm font-semibold">
                Expense Reimbursement{" "}
                <span className="font-normal text-muted-foreground">
                  ({locked ? "locked, already paid out in this run" : "added after deductions, not part of gross unless the category is taxable"})
                </span>
              </h3>
              <ul className="grid gap-1.5 text-sm">
                {p.expenses.map((e) => (
                  <li key={e.claimId} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="min-w-0 break-words">
                      <span className="font-medium">{e.claimCode}</span> · {e.date} · {e.category}
                      {e.taxable ? " (taxable)" : ""}: {e.description}
                    </span>
                    <span className="flex items-center gap-2">
                      <span className="tabular-nums">{formatMoney(e.amount, currency)}</span>
                      {!locked && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          aria-label={`Remove ${e.claimCode} from this payroll`}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await removeFromRunAction(e.claimId);
                              if (!res.ok) toast.error(res.error);
                              else toast.success("Moved to the next payroll.");
                            })
                          }
                        >
                          Remove
                        </Button>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="flex justify-between gap-3 border-t pt-1.5 text-sm font-medium">
                <span>Total</span>
                <span className="tabular-nums">{formatMoney(p.expenses.reduce((n, e) => n + e.amount, 0), currency)}</span>
              </p>
            </div>
          )}
          {locked && (
            <div className="grid gap-1.5 rounded-md border p-3">
              <h3 className="text-sm font-semibold">Bonus and one-off deductions</h3>
              {row.adjustments.length === 0 ? (
                <p className="text-sm text-muted-foreground">None.</p>
              ) : (
                <ul className="grid gap-0.5 text-sm">
                  {row.adjustments.map((a) => (
                    <li key={a.id} className="flex justify-between gap-3">
                      <span>
                        {KINDS.find((k) => k.id === a.kind)?.label}: {a.label}
                      </span>
                      <span className="tabular-nums">{formatMoney(a.amount, currency)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          <PayTotal p={p} currency={currency} />
          {!locked && <BonusField runId={runId} row={row} currency={currency} />}

          {!locked && (
            <div className="grid gap-5 border-t pt-4">
              <div className="grid gap-2">
                <h3 className="text-sm font-semibold">One-off adjustments</h3>
                {row.adjustments.length === 0 ? (
                  <p className="text-sm text-muted-foreground">None yet.</p>
                ) : (
                  <ul className="grid gap-1 text-sm">
                    {row.adjustments.map((a) => (
                      <li key={a.id} className="flex items-center justify-between gap-3">
                        <span>
                          {KINDS.find((k) => k.id === a.kind)?.label}: {a.label} · <span className="tabular-nums">{formatMoney(a.amount, currency)}</span>
                        </span>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          disabled={pending}
                          onClick={() =>
                            startTransition(async () => {
                              const res = await deleteAdjustmentAction(runId, a.id);
                              if (!res.ok) toast.error(res.error);
                              else toast.success("Adjustment removed.");
                            })
                          }
                          aria-label={`Remove ${a.label}`}
                        >
                          Remove
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
                <form onSubmit={addAdjustment} noValidate className="grid gap-3 sm:grid-cols-[10rem_1fr_8rem_auto] sm:items-end">
                  <div className="grid gap-1.5">
                    <Label htmlFor={`adj-kind-${row.userId}`}>Type</Label>
                    <Select value={kind} onValueChange={(v) => setKind(v as typeof kind)} disabled={pending}>
                      <SelectTrigger id={`adj-kind-${row.userId}`} className="w-full">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {KINDS.map((k) => (
                          <SelectItem key={k.id} value={k.id}>
                            {k.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`adj-label-${row.userId}`}>Label</Label>
                    <Input id={`adj-label-${row.userId}`} value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} disabled={pending} />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor={`adj-amount-${row.userId}`}>Amount</Label>
                    <Input id={`adj-amount-${row.userId}`} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={pending} />
                  </div>
                  <Button type="submit" disabled={pending}>
                    Add
                  </Button>
                </form>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor={`lop-${row.userId}`}>Extra loss of pay days</Label>
                <div className="flex items-center gap-2">
                  <Input id={`lop-${row.userId}`} inputMode="numeric" className="w-24" value={lop} onChange={(e) => setLop(e.target.value)} disabled={pending} aria-describedby={`lop-hint-${row.userId}`} />
                  <Button type="button" variant="outline" onClick={saveLop} disabled={pending}>
                    Save
                  </Button>
                </div>
                <p id={`lop-hint-${row.userId}`} className="text-xs text-muted-foreground">
                  Added to the loss of pay worked out from leave and absence, for example an absence nobody reported.
                </p>
              </div>
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
