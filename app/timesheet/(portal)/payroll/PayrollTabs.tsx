"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// The pages inside Payroll. Payroll and Expenses are the two main pages in the menu; the rest of payroll is reached from here.
// (Expenses is a page of its own, so it has no tabs.)
const TABS = [
  { href: "/timesheet/payroll/runs", label: "Payroll" },
  { href: "/timesheet/payroll/structures", label: "Salary structures" },
  { href: "/timesheet/payroll/history", label: "History" },
  { href: "/timesheet/payroll/queries", label: "Payslip queries" },
  { href: "/timesheet/payroll/settings", label: "Settings" },
] as const;

export default function PayrollTabs() {
  const pathname = usePathname().replace(/\/$/, "");
  if (pathname.startsWith("/timesheet/payroll/expenses")) return null;
  return (
    <nav aria-label="Payroll pages" className="-mb-2 flex gap-1 overflow-x-auto border-b">
      {TABS.map((t) => {
        const open = pathname === t.href || pathname.startsWith(`${t.href}/`);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={open ? "page" : undefined}
            className={cn(
              "-mb-px inline-flex min-h-11 shrink-0 items-center border-b-2 px-3 text-sm font-medium transition-colors md:min-h-10",
              open ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </Link>
        );
      })}
    </nav>
  );
}
