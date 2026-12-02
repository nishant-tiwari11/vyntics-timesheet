import { describe, expect, it } from "vitest";
import { hasOwnBack, homeFor, isStartPage, parentOf, showsBack, tabParent } from "@/app/timesheet/_components/backRoutes";

const q = (s = "") => new URLSearchParams(s);

describe("back button routes", () => {
  it("knows each person's home", () => {
    expect(homeFor(true)).toBe("/timesheet/admin");
    expect(homeFor(false)).toBe("/timesheet/dashboard");
  });

  it("does not show on start pages or outside the portal", () => {
    for (const p of ["/timesheet", "/timesheet/", "/timesheet/dashboard", "/timesheet/admin", "/login", "/"]) expect(showsBack(p, q())).toBe(false);
    expect(isStartPage("/timesheet/admin/")).toBe(true);
  });

  it("shows on pages and subpages", () => {
    for (const p of ["/timesheet/leave", "/timesheet/worklog", "/timesheet/admin/settings", "/timesheet/tickets/new", "/timesheet/payroll/history", "/timesheet/team/approvals", "/timesheet/payroll/runs"]) {
      expect(showsBack(p, q())).toBe(true);
    }
  });

  it("does not add a second button where the page already has one", () => {
    const id = "3411474f-a193-4442-adb0-42f0cd4da3ea";
    for (const p of [`/timesheet/admin/access/${id}`, `/timesheet/admin/projects/${id}`, `/timesheet/admin/projects/${id}/tickets`, `/timesheet/projects/${id}`, `/timesheet/projects/${id}/tickets`, `/timesheet/payroll/runs/${id}`, `/timesheet/team/${id}`]) {
      expect(hasOwnBack(p, q())).toBe(true);
      expect(showsBack(p, q())).toBe(false);
    }
    expect(hasOwnBack("/timesheet/team/approvals", q())).toBe(false);
    expect(showsBack("/timesheet/profile", q())).toBe(true);
    expect(showsBack("/timesheet/profile", q("user=abc"))).toBe(false);
    expect(showsBack("/timesheet/payroll/expenses", q())).toBe(true);
    expect(showsBack("/timesheet/payroll/expenses", q("run=abc"))).toBe(false);
    expect(showsBack("/timesheet/admin/popup/employee/abc", q())).toBe(false);
  });

  it("goes up one level, or home, when there is no history", () => {
    const home = "/timesheet/dashboard";
    expect(parentOf("/timesheet/leave", home)).toBe(home);
    expect(parentOf("/timesheet/tickets/new", home)).toBe("/timesheet/tickets");
    expect(parentOf("/timesheet/payroll/history", "/timesheet/admin")).toBe("/timesheet/payroll");
    expect(parentOf("/timesheet/admin/settings", "/timesheet/admin")).toBe("/timesheet/admin");
    expect(parentOf("/timesheet/team/approvals/", home)).toBe("/timesheet/team");
  });

  it("goes to the first section of a tabbed page", () => {
    expect(tabParent("/timesheet/profile", q("tab=documents"))).toBe("/timesheet/profile");
    expect(tabParent("/timesheet/salary", q("tab=structure&month=2026-11"))).toBe("/timesheet/salary?month=2026-11");
    expect(tabParent("/timesheet/admin/approvals", q("view=compoff&filter=all&employee=abc"))).toBe("/timesheet/admin/approvals?employee=abc");
    expect(tabParent("/timesheet/team/approvals/", q("view=leave"))).toBe("/timesheet/team/approvals");
    expect(tabParent("/timesheet/profile", q())).toBeNull();
    expect(tabParent("/timesheet/leave", q("tab=x"))).toBeNull();
  });
});
