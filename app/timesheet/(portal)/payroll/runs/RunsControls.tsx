"use client";

import { Play } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createRunAction } from "../runsActions";

// Starts the payroll for the month on show: it works out everyone's pay from the approved timesheets, leave and comp-off, and the
// page then shows it. One click, no dialog: the month is the one you are looking at.
export function StartPayrollButton({ month, label }: { month: string; label: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function start() {
    startTransition(async () => {
      const res = await createRunAction(month);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Payroll for ${label} started.`);
      router.refresh();
    });
  }

  return (
    <Button type="button" onClick={start} disabled={pending}>
      <Play aria-hidden="true" /> {pending ? "Starting..." : `Start payroll for ${label}`}
    </Button>
  );
}
