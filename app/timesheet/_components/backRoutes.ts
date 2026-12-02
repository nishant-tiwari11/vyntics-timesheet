// Where the Back button shows and where it goes when the person has nowhere to go back to (they opened the page directly).
// Plain code with no imports, so the browser and the tests can use it.

const BASE = "/timesheet";

const clean = (path: string) => (path.length > 1 ? path.replace(/\/+$/, "") : path);

/** The first page of the portal for this person: admins start on the admin overview, everyone else on the dashboard. */
export const homeFor = (isAdmin: boolean) => (isAdmin ? `${BASE}/admin` : `${BASE}/dashboard`);

/** Pages that are somebody's starting point: there is nothing to go back to from them. */
export function isStartPage(path: string): boolean {
  const p = clean(path);
  return p === BASE || p === `${BASE}/dashboard` || p === `${BASE}/admin`;
}

// Pages that already carry their own "back" link in their content, so the global button would be a second one. (The ticket
// dashboards have "Back to project", a project has "← Projects", and so on.) The pop-up windows are not pages at all.
const HAS_OWN_BACK: RegExp[] = [
  /^\/timesheet\/admin\/access\/[^/]+$/, // ← Employees
  /^\/timesheet\/admin\/projects\/[^/]+(\/tickets)?$/, // ← Projects, Back to project
  /^\/timesheet\/projects\/[^/]+(\/tickets)?$/, // ← Projects, Back to project
  /^\/timesheet\/payroll\/runs\/[^/]+$/, // ← Payroll
  /^\/timesheet\/team\/(?!approvals$)[^/]+$/, // ← Team
  /\/popup\//,
];

/** Does this page already have a back link of its own? (Two pages show one only for certain addresses: see the search part.) */
export function hasOwnBack(path: string, search: URLSearchParams): boolean {
  const p = clean(path);
  if (HAS_OWN_BACK.some((re) => re.test(p))) return true;
  if (p === `${BASE}/profile` && search.has("user")) return true; // ← Back to employees
  if (p === `${BASE}/payroll/expenses` && search.has("run")) return true; // Back to the run
  return false;
}

/** The page one level up, or the person's home when there is no level above. Used when there is no history to go back through. */
export function parentOf(path: string, home: string): string {
  const parts = clean(path).split("/").filter(Boolean);
  if (parts.length <= 2) return home; // /timesheet/leave -> home
  const parent = `/${parts.slice(0, -1).join("/")}`;
  return parent === BASE ? home : parent;
}

// Pages whose sections (tabs) are chosen by the address. From a section other than the first, Back goes to the first one.
const TABBED: { path: RegExp; drop: string[] }[] = [
  { path: /^\/timesheet\/(profile|salary)$/, drop: ["tab"] }, // Overview / Documents, Payslips / Salary structure
  { path: /^\/timesheet\/(admin|team)\/approvals$/, drop: ["view", "filter"] }, // Requests / Comp-off / ...
];

/** The first section of a tabbed page when a later one is open (the rest of the address is kept), otherwise null. */
export function tabParent(path: string, search: URLSearchParams): string | null {
  const p = clean(path);
  for (const t of TABBED) {
    if (t.path.test(p) && t.drop.some((k) => search.has(k))) {
      const next = new URLSearchParams(search);
      t.drop.forEach((k) => next.delete(k));
      const q = next.toString();
      return q ? `${p}?${q}` : p;
    }
  }
  return null;
}

/** Show the button on this page? Not on start pages, pages with their own back link, or anything outside the portal. */
export function showsBack(path: string, search: URLSearchParams): boolean {
  const p = clean(path);
  if (!p.startsWith(`${BASE}/`)) return false;
  return !isStartPage(p) && !hasOwnBack(p, search);
}
