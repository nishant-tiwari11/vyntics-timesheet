import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/supabase/getCurrentUser";
import PayrollHeading from "./PayrollHeading";
import PayrollTabs from "./PayrollTabs";

// Payroll is for admins only. This is the server-side check for every page under /timesheet/payroll; the data functions
// check again, and the database refuses anyone else. Payroll and Expenses are the two pages in the sidebar; the rest of payroll
// (runs, salary structures, history, payslip queries, settings) is reached from the tabs at the top of the Payroll pages.
export default async function PayrollLayout({ children }: { children: React.ReactNode }) {
  const me = await getCurrentUser();
  if (me?.role !== "admin") redirect("/timesheet/dashboard");

  return (
    <div className="grid gap-6">
      <PayrollTabs />
      <PayrollHeading />
      {children}
    </div>
  );
}
