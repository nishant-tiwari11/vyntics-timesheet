# Vyntics Employee Management System: Timesheet Portal

**Project documentation.** Written from the code in this repository as of 12 November 2026 (last commit `28a3e9c`).
Everything here comes from files you can open. Where something could not be confirmed from the code, it is marked **Needs confirmation**.

> No secrets, passwords, API keys or real employee or salary data appear in this document. Salary figures used in examples are made up.

---

## Table of contents

1. [Project overview](#1-project-overview)
2. [Features](#2-features)
   - 2.1 [Login, authentication, roles and permissions](#21-login-authentication-roles-and-permissions)
   - 2.2 [Dashboard](#22-dashboard)
   - 2.3 [Time logs: add, edit, delete and the 7-day lock](#23-time-logs-add-edit-delete-and-the-7-day-lock)
   - 2.4 [Work log page](#24-work-log-page)
   - 2.5 [Calendar](#25-calendar)
   - 2.6 [Events](#26-events)
   - 2.7 [Leave and WFH requests and the approval flow](#27-leave-and-wfh-requests-and-the-approval-flow)
   - 2.8 [Holidays and festivals](#28-holidays-and-festivals)
   - 2.9 [Comp-off](#29-comp-off)
   - 2.10 [Payroll (admin)](#210-payroll-admin)
   - 2.11 [My Salary (employee)](#211-my-salary-employee)
   - 2.12 [Google Calendar integration](#212-google-calendar-integration)
   - 2.13 [Admin panel](#213-admin-panel)
   - 2.14 [Feature status summary](#214-feature-status-summary)
3. [UI and design](#3-ui-and-design)
4. [Technical architecture](#4-technical-architecture)
5. [Business rules and calculations](#5-business-rules-and-calculations)
6. [Setup and deployment](#6-setup-and-deployment)
7. [Security and privacy](#7-security-and-privacy)
8. [Testing](#8-testing)
9. [Known issues and improvements](#9-known-issues-and-improvements)
10. [Change log](#10-change-log)
11. [Appendix](#11-appendix)
    - 11.1 [Glossary](#111-glossary)
    - 11.2 [Employee guide](#112-employee-guide)
    - 11.3 [Admin guide](#113-admin-guide)
    - 11.4 [FAQ: "How do I...?"](#114-faq-how-do-i)
12. [Planned / Not implemented](#12-planned--not-implemented)
13. [What could not be documented](#13-what-could-not-be-documented)

---

## 1. Project overview

| Item | Detail |
|---|---|
| Name | Vyntics Employee Management System, timesheet portal (package name `vyntics-timesheet`, version `0.1.0`) |
| Purpose | Employees record what they worked on and when, ask for leave or work-from-home, earn comp-off, and see their salary slips. Admins approve requests and time logs, manage holidays and run payroll. |
| Users | **Employee** and **Admin**. There is no Manager role in the code (`user_role` has only `employee` and `admin`). |
| Live URL | https://vyntics-timesheet.vercel.app (the front page `/` redirects to `/timesheet`) |
| Code | GitHub repository `nishant-tiwari11/vyntics-timesheet`, branch `main` |
| Where it fits | This is a standalone project. The real company website (`vyntics-website.vercel.app`) is a separate project and is not changed by this one. |

**What the portal does today, in short:**

- People sign in with their `@vyntics.com` Google account. No password exists.
- Employees log their work with start and end times, ask for leave or WFH, earn and use comp-off, and view their pay slips.
- Admins approve or reject requests, time logs and comp-off, manage employees, holidays and access, and run monthly payroll.
- Approved leave and WFH can be copied to a person's Google Calendar.

---

## 2. Features

Status words used below: **Complete** (built and working in the code), **Partial** (built with a stated gap), **Planned** (not built).

### 2.1 Login, authentication, roles and permissions

| | |
|---|---|
| Files | `app/timesheet/login/` (`page.tsx`, `AuthForm.tsx`, `InAppBrowserNotice.tsx`), `app/timesheet/auth/callback/route.ts`, `middleware.ts`, `lib/supabase/middleware.ts`, `lib/companyEmail.ts`, `supabase/step13_google_only.sql`, `supabase/step22_open_company_signup.sql` |
| Who | Everyone |
| Status | Complete |

**What it does.** The only way in is "Continue with Google". The browser is sent to Google, Google returns to `/timesheet/auth/callback`, and the portal turns the one-time code into a session cookie, then opens the Dashboard.

**Rules (all enforced in the database, so they cannot be skipped by calling Supabase directly):**

1. Sign-up is allowed only through Google (`provider = google`).
2. The email must end in `@vyntics.com`. The domain is defined once, in `lib/companyEmail.ts` (`COMPANY_DOMAIN`). The browser is never trusted to supply it.
3. Since step 22, **any** `@vyntics.com` Google account can create an account; no invitation is needed. (Before step 22, an admin had to add the email to the `allowed_emails` table.)
4. The very first account ever created becomes **admin**. Every later account is an **employee**.
5. If a signed-in user's email is not a company email, the middleware signs them out.

**Roles.**

| Role | Can do |
|---|---|
| Employee | Own time logs, own leave/WFH, own comp-off, own pay slips, Calendar, Events, Google Calendar connection |
| Admin | Everything an employee can, plus the Admin panel and Payroll pages, and reading/changing other people's data where the rules allow |

An admin cannot approve or reject their **own** request or time log (database triggers refuse it). Admins can change another person's role through the `set_user_role` function, never their own, and at least one admin must always remain (`supabase/step8_admin_rules.sql`).

**Sign-in help for phones.** If the page is opened inside another app's built-in browser (WhatsApp, Gmail, Instagram, Facebook and similar), Google refuses to sign people in. The login page detects this and shows "Open this page in your browser" with an **Open in Chrome** button (Android) and a **Copy link** button (`InAppBrowserNotice.tsx`).

### 2.2 Dashboard

| | |
|---|---|
| Files | `app/timesheet/(portal)/dashboard/` (`page.tsx`, `data.ts`, `sections.tsx`, `CalendarSection.tsx`, `LogCalendar.tsx`, `TimeLogs.tsx`, `CompOffCard.tsx`, `UpcomingHolidays.tsx`) |
| Who | Employee, Admin |
| Status | Complete |

What it shows, top to bottom:

1. **Greeting and the Add time log button.**
2. **Stat cards** for the current week, taken from your own time logs (`loadWeekStats` in `data.ts`): hours, target (8 hours per working day, `DAY_TARGET`), days that met the target, and so on.
3. **Snapshot** of the week.
4. **Upcoming holidays** and a **Comp-off** card.
5. **Calendar** of time logs and approved leave/WFH, with **Month, Week, Day and List** views (`calendarQuery.ts`). Clicking a day opens it.
6. **Time logs table** with filters (time range, status), search and paging.

Each section loads on its own, so one failing section shows an error and a retry in that section only. Admins see everyone's time logs in the table; employees see their own.

### 2.3 Time logs: add, edit, delete and the 7-day lock

| | |
|---|---|
| Files | `dashboard/WorkLogForm.tsx` (form), `dashboard/LogDialog.tsx` (pop-up), `dashboard/actions.ts` (server actions), `lib/timesheet/logs.ts` (rules and database calls), `lib/timesheet/rules.ts` (the 7-day constant), `supabase/step19_timesheet_window.sql` (the database rules) |
| Who | Employee (own logs), Admin (anyone's) |
| Status | Complete |

**Fields.**

| Field | Rule |
|---|---|
| Date | Required. Not in the future. For employees, not older than 7 days. |
| Project | One of five fixed projects (`lib/timesheet/projects.ts`): Client work, Internal, Meetings, Training, Leave. |
| Start time, End time | Required, 24-hour `HH:MM`. End must be after start. |
| What did you work on? | Required, at most 500 characters in the form and server action (the database layer allows up to 2,000). |
| Hours | Not typed. Worked out from start and end, rounded to 2 decimals. |
| "Don't request comp-off" | Only shown on a week off or holiday (see Comp-off). |

**Checks happen in three places:** the form (instant messages under each field), the server action, and the database. Only the database check is final.

**Status.** A new log starts as **pending**. An admin can approve or reject it (an admin cannot decide their own).

**The 7-day lock (`EDIT_WINDOW_DAYS = 7`).**

- An employee can add a log for any day from 7 days ago up to today, never the future.
- An employee can edit or delete their own log only while it is **pending** and its day is within the last 7 days. "7 days" means a log for day D can be changed until D + 7.
- After that, or once an admin has approved or rejected it, the log is locked.
- Admins can add, edit and delete any employee's log on any past date. A log an admin adds for someone else is approved automatically.

**Smart helpers in the form.** New logs start with your last-used project and your usual start and end times (`getLogHints` in `lib/timesheet/logs.ts`). The form shows the live duration, shows an inline message if the end is before the start, and warns (without blocking) if the times overlap another entry that day. Unsaved input triggers a "Discard your changes?" confirmation when the pop-up is closed.

### 2.4 Work log page

| | |
|---|---|
| Files | `app/timesheet/(portal)/worklog/` (see section 4.3), CSV/Excel export in `worklog/export/route.ts`, `worklog/xlsx.ts` |
| Who | Employee (own logs), Admin (everyone's logs; the summary cards use the admin's own hours) |
| Status | Complete, with two gaps listed under "Partial" below |

What it has:

- **Period bar:** Day / Week / Month toggle, previous, next, a **Today** button. Next is disabled when the next period starts in the future.
- **Summary cards:** hours logged, target hours and hours remaining (with a bar), working days with no entry, entries pending approval (for an admin: entries from others waiting for a decision). Working days exclude weekends, holidays and approved leave.
- **List grouped by day** with a daily total (rejected hours are not counted). Working days up to today with no entry are highlighted as "No entry for this day" with an **Add entry** button (employees only, only when no filters are active).
- **Sortable columns:** Project, Time, Duration, Status. The "newest/oldest day first" link orders the days; the column sorts order the entries inside each day.
- **Paging** by rows (10, 25 or 50 per page, default 25). A day that runs over a page boundary repeats its heading and keeps its full-day total.
- **Row actions:** a "..." menu with Edit, Duplicate, Delete; Delete asks for confirmation in a dialog. Locked entries show a lock icon with the reason in a tooltip. Admins also see Approve and Reject on others' pending entries.
- **"X days left to edit"** appears on your own pending entries when 3 days or fewer remain (`LOCK_WARNING_DAYS`).
- **Status badges** that read without colour: Pending (outline with a clock), Approved (solid with a tick), Rejected (dark grey with a cross and struck-through text).
- **Weekend/holiday entries** show the comp-off request status.
- **Filters** (project, status, date range, text search) all live in the web address, so a view can be bookmarked. "Clear filters" resets them. A custom date range is limited to 366 days.
- **Copy yesterday's entries** (employees): finds your most recent earlier day inside the 7-day window and, after confirmation, adds the same entries to today as new pending entries.
- **Duplicate:** opens the add form pre-filled from an entry, dated today.
- **Export Excel / CSV:** all entries matching the current filters (not just the visible page). The Excel file (`.xlsx`) has a bold, light-yellow, frozen header row, filters on every column, set column widths, wrapped descriptions, and a bold total-hours row that skips rejected entries. CSV is available as a second link. Text is stored as text, so a description starting with `=` can never run as a formula.
- **States:** skeletons shaped like the page, an empty state with an Add button, an error card with a Retry button, and a page-level error screen (`error.tsx`).
- **Mobile:** cards instead of a table below 768 px, a round "+" button fixed to the corner, 44 px tap targets.

**Partial / gaps:**

- **Rejection reason is not stored.** The database has no column for it, so a rejected entry says "Rejected on <date>. No reason was recorded."
- **"Fix and resubmit" creates a new entry.** Employees can only edit *pending* entries (database rule), so the button opens a pre-filled new entry; the rejected one stays in the list.
- **No PDF export** (CSV and Excel only).

### 2.5 Calendar

| | |
|---|---|
| Files | `app/timesheet/(portal)/calendar/` (`page.tsx`, `CalendarNav.tsx`, `GoogleCalendarCard.tsx`, `calendar.css`), `lib/timesheet/calendar.ts` |
| Who | Employee, Admin |
| Status | Complete |

A month grid. Each day box can show your approved leave and WFH, holidays, festivals and optional holidays, and the page shows "N h logged this month". Weekends are drawn as off days. A legend explains the markings. Clicking a day opens it. The page also hosts the **Connect Google Calendar** card (section 2.12). Off days (weekends, public holidays, festivals) come from `public.is_day_off` and `lib/timesheet/holidays.ts`.

### 2.6 Events

| | |
|---|---|
| Files | `app/timesheet/(portal)/events/` (`page.tsx`, `EventsApp.tsx`, `EventDialog.tsx`, `MiniMonth.tsx`, `Views.tsx`, `actions.ts`, `eventsQuery.ts`, `eventStyles.ts`), `lib/timesheet/events.ts`, `eventTypes.ts`, `supabase/step15_calendar_events.sql` |
| Who | Employee, Admin |
| Status | Partial |

A Google-Calendar-style page with **Day, Week and Month** views and a mini month. Seven calendars are shown (`lib/timesheet/eventTypes.ts`):

| Calendar | Who can create or edit |
|---|---|
| My calendar | the owner |
| Company calendar | admin |
| Meetings | admin |
| Projects and deadlines | admin |
| Holidays, Attendance, Leaves | nobody (built from existing data, read-only) |

An event has a title, description, location, meeting link, one of five colours, start and end dates and optional times. Only the first part of the planned list is built. See Planned / Not implemented.

### 2.7 Leave and WFH requests and the approval flow

| | |
|---|---|
| Files | `app/timesheet/(portal)/leave/` (`page.tsx`, `CompOffSection.tsx`, `compOffActions.ts`), `dashboard/ApplyForm.tsx`, `dashboard/CancelButton.tsx`, `dashboard/actions.ts`, `lib/timesheet/requests.ts`, `admin/RequestsTable.tsx`, `supabase/step8_admin_rules.sql` |
| Who | Employee (apply, cancel), Admin (decide) |
| Status | Complete |

**Employee steps.** Open **Leave & WFH**, choose Leave or Work from home, pick dates, add an optional reason (up to 120 characters in the form and action, 500 in the data layer), optionally tick "Use comp-off", and send. The request is **pending**.

**Rules.**

- The start date cannot be in the past; the end cannot be before the start.
- Saturday, Sunday and holidays are not counted as leave days (`workingDays` in `lib/timesheet/dates.ts`). A request that covers only days off is labelled "Days off only".
- Comp-off can be used only for leave, and only when you have enough unexpired credit, with days you have already booked taken into account.
- An employee can cancel their own request while it is pending. Status values: `pending`, `approved`, `rejected`, `cancelled`.
- Only a **pending** request can be approved or rejected, and **nobody can decide their own request** (database trigger `guard_request_status`).
- When an admin approves a request, it is copied to the employee's Google Calendar if they connected it (section 2.12). Google problems never block the approval.

**Admin steps.** Admin panel, **Requests** tab: approve or reject with an optional note.

### 2.8 Holidays and festivals

| | |
|---|---|
| Files | `admin/HolidaysTab.tsx`, `admin/HolidayControls.tsx`, `admin/holidayActions.ts`, `lib/timesheet/holidays.ts`, `holidayTypes.ts`, `supabase/step16_holidays.sql`, `dashboard/UpcomingHolidays.tsx` |
| Who | Admin (manage), everyone (view) |
| Status | Complete |

Three types exist:

| Type | Counts as a day off? |
|---|---|
| Public holiday | Yes |
| Festival (for example Diwali) | Yes |
| Optional | No (shown, but a normal working day) |

Admins add, edit and delete holidays one at a time or **import a CSV**. Each row has a **reviewed** flag: an admin is expected to check each date against the official company list and mark it reviewed. Holidays carry a `year` and an optional description (up to 500 characters). Weekends are not stored as holidays; they are always off.

### 2.9 Comp-off

| | |
|---|---|
| Files | `lib/timesheet/compOff.ts`, `compOffCore.ts`, `leave/CompOffSection.tsx`, `leave/CompOffControls.tsx`, `admin/CompOffTab.tsx`, `admin/CompOffControls.tsx`, `supabase/step17_comp_off.sql`, `step18_comp_off_auto.sql` |
| Who | Employee (earn, spend), Admin (approve, settings, report) |
| Status | Complete |

Comp-off is time off earned by working on a weekly off or a holiday.

- **Automatic:** when you log hours on a Saturday, Sunday, public holiday or festival, the database creates (or updates, or cancels) a comp-off request for that day from your time logs (`work_logs_comp_off` trigger). The Add time log form tells you this and lets you opt out for that day.
- **Manual:** employees can also request comp-off by hand.
- **Credit (admin settings, defaults shown):** at least 4 hours = 0.5 day; at least 8 hours = 1 day; less than the half-day threshold = nothing.
- **Expiry:** credit expires 90 days (default) after approval.
- **Monthly cap:** 2 days per person per month by default; 0 means no limit.
- **Re-approval:** if an approved day's time log is changed so the amount differs, the request is flagged "needs re-approval" and an admin must approve the new amount.
- **Balance:** earned, used, expired and available, oldest credit used first; credit expiring within 14 days is highlighted.
- **Spending:** an employee chooses "Use comp-off" when applying for leave.

### 2.10 Payroll (admin)

| | |
|---|---|
| Files | `app/timesheet/(portal)/payroll/` (`structures`, `runs`, `runs/[id]`, `queries`, `settings`), `lib/payroll/` (`engine.ts`, `money.ts`, `period.ts`, `runs.ts`, `server.ts`, `queries.ts`, `types.ts`), `supabase/step20_payroll.sql`, `step21_payroll_runs.sql` |
| Who | Admin only |
| Status | Complete in code. **Needs confirmation** that `step21_payroll_runs.sql` has been run on the live database (see section 9). |

Four tabs: **Salary structures, Payroll runs, Queries, Settings.**

- **Salary structures:** per employee, with history. Each record has an effective-from date, basic, HRA, allowances and fixed deductions (stored in paise). History rows are locked; they cannot be edited or deleted (`salary_structures_locked` trigger).
- **Settings:** currency, pay-cycle start day (1 to 28), pay basis (calendar days or working days), weekly-off days, holiday-work mode (comp-off or pay), overtime on/off and rates, standard hours per day, paid leave per month, rounding, and whether employees may see their salary structure. Components (provident fund, ESI, professional tax, TDS) are available but **disabled by default**, and flagged as statutory.
- **Payroll runs:** one run per pay month, through the stages **Draft → Reviewed → Finalized → Paid**. A draft can be recalculated and deleted. Admins can add adjustments (bonus, arrears, reimbursement, deduction) and manual loss-of-pay days per person. **Finalizing** stores a snapshot of every payslip; later changes to settings or time logs never alter a finalized payslip. A finalized run can be **reopened** only with a written reason; old payslips are kept as "superseded".
- **Queries:** employees' questions about a payslip; admins reply and resolve.
- **Audit log** (`payroll_audit`): who viewed, changed or finalized what. It never stores salary figures, and it cannot be edited or deleted.

The calculation rules are in section 5.

### 2.11 My Salary (employee)

| | |
|---|---|
| Files | `app/timesheet/(portal)/salary/` (`page.tsx`, `MonthPicker.tsx`, `AmountMask.tsx`, `NetPayChart.tsx`, `PrintButton.tsx`, `RaiseQuery.tsx`, `pdf/route.ts`), `lib/payroll/mine.ts`, `pdf.ts` |
| Who | Employee (own data only) |
| Status | Complete in code; depends on payroll runs existing. **Needs confirmation** on the live database (see 2.10). |

- **Payslips tab:** pick a month, see earnings, deductions and net pay, hide or show amounts, print, download a PDF for the month or for the whole year, and see a net-pay chart.
- **Salary structure tab:** shown only if an admin has turned on "show structure to employees".
- **Raise a query** about a payslip.
- Only **finalized or paid** payslips are visible, never drafts.
- The PDF is built from the stored snapshot, in black and white. The currency code is written as text (for example "INR 12,345.67") because the PDF's standard fonts have no rupee sign.

### 2.12 Google Calendar integration

| | |
|---|---|
| Files | `lib/google/` (`oauth.ts`, `connection.ts`, `crypto.ts`, `events.ts`, `sync.ts`, `config.ts`, `http.ts`), `app/timesheet/google/connect/route.ts`, `google/callback/route.ts`, `calendar/GoogleCalendarCard.tsx`, `calendar/googleActions.ts`, `supabase/step14_google_calendar.sql` |
| Who | Employee (connects their own calendar) |
| Status | Complete (needs the Google variables set; see section 6) |

- On the Calendar page an employee clicks **Connect Google Calendar**. The server sends them to Google, checks a random `state` value kept in a short-lived cookie, and exchanges the returned code for tokens **on the server**.
- The refresh token is **encrypted (AES-256-GCM)** with `GOOGLE_TOKEN_ENCRYPTION_KEY` and stored only through database functions (`google_save_connection` and friends). The browser never sees tokens.
- **One-way sync, portal to Google:** when a request is approved, an all-day event "Leave" (shown as busy) or "WFH" (shown as free) is created; if the request is changed or cancelled, the event is updated or removed. The event description is generic; **the reason the employee gave is never sent to Google**.
- If Google is not configured, the button explains it is not set up. Google errors are logged and never block approvals.

### 2.13 Admin panel

Path `/timesheet/admin` (admins only; the middleware redirects others to the Dashboard). Six tabs:

| Tab | What it does |
|---|---|
| Requests | Approve or reject leave and WFH requests, with a note. |
| Work logs | Approve or reject time logs; add, edit or delete any employee's log on any past date. |
| Employees | List of people and roles; change roles (never your own; at least one admin remains). |
| Holidays | Manage holidays and festivals, CSV import, mark as reviewed. |
| Comp-off | Pending comp-off requests, re-approvals, settings and a per-person report. |
| Access | The invite list (`allowed_emails`). **Since step 22 it no longer controls who can sign in.** Needs confirmation whether to remove the tab. |

The top bar has a bell for admins with the number of items waiting (requests + time logs + comp-off).

### 2.14 Feature status summary

| Feature | Status |
|---|---|
| Google sign-in, roles | Complete |
| Dashboard | Complete |
| Time logs and 7-day lock | Complete |
| Work log page | Complete (no rejection reason, no PDF) |
| Calendar | Complete |
| Events | Partial |
| Leave and WFH | Complete |
| Holidays and festivals | Complete |
| Comp-off | Complete |
| Payroll | Complete in code; live database step needs confirmation |
| My Salary | Complete in code; same note |
| Google Calendar sync | Complete |
| Admin panel | Complete |
| Weekly timesheet submit / approve | Planned (tables exist, no screens) |

---

## 3. UI and design

- **Theme:** strict black and white, built on **shadcn/ui** (style "new-york", `components.json`) and **Tailwind CSS v4**. Colours are CSS variables in `app/timesheet/globals.css` (white background `#fff`, text `#0a0a0a`, muted text `#666666`, borders `#e5e5e5`, control borders `#8a8a8a`, error `#b91c1c`, success `#15803d`). The old plain-CSS classes (`.ts-*`) are mapped onto the same variables. **Light mode only**; dark mode was removed.
- **Components used** (`components/ui/`): alert, avatar, badge, button, calendar, card, checkbox, dialog, dropdown-menu, input, label, popover, select, separator, sheet, sidebar, skeleton, sonner (toasts), switch, table, tabs, textarea, tooltip. Icons come from `lucide-react`.
- **Form fields:** one shared set in `app/timesheet/_components/Fields.tsx` (`FormField`, `Input`, `Select`, `Textarea`). A `FormField` wires the label, "required" flag, hint and error message to its control (`aria-describedby`, `aria-invalid`). Inputs are 16 px on phones so iOS does not zoom in.
- **Add / Edit time log pop-up:** a centred shadcn Dialog (`dashboard/LogDialog.tsx`): dimmed and blurred background, focus kept inside, Esc or a click outside closes it, and focus returns to the button. If the form has unsaved input, closing asks "Discard your changes?". Its maximum height is 90% of the visible screen and it scrolls inside.
- **Lazy loading:** the time log form, delete button and decision buttons load only when needed (`dashboard/LazyForms.tsx`, `next/dynamic`, with a skeleton and a retry if the code cannot be fetched via `ChunkBoundary.tsx`). The net-pay chart is also lazy (`salary/LazyNetPayChart.tsx`).
- **Skeleton loaders:** `app/timesheet/_components/Skeleton.tsx`, `skeletons.tsx`, `skeleton.css`, per-route `loading.tsx` files, and Work log skeletons in `worklog/WorkLogSkeleton.tsx`. Sections use `<Suspense>` so they appear as they finish.
- **Responsive behaviour:** below 900 px the sidebar becomes a header with a sideways-scrolling menu; touch screens get 44 px minimum targets (`polish.css`); the Work log turns into cards below 768 px with a floating "+" button that respects the phone's safe area; the page cannot scroll sideways because of one wide item; forms stack to one column below 640 px.
- **Accessibility:** visible keyboard focus, `aria-live` regions for messages, tables as scrollable focusable regions, labelled icon buttons, reduced-motion respected for skeletons and dialogs.
- **Print:** payslips have print styles (`polish.css`).
- **Notifications:** toasts via `sonner`.

---

## 4. Technical architecture

### 4.1 Tech stack

| Layer | Technology (version in `package.json` / installed) |
|---|---|
| Framework | Next.js 16.4.4 (App Router, server components, server actions, route handlers) |
| UI library | React 19.3.1 |
| Language | TypeScript 6.0.3 |
| Styling | Tailwind CSS 4.3.4 + `tw-animate-css`; shadcn/ui components on Radix (`radix-ui` 1.8.1) |
| Database and auth | Supabase (Postgres, Auth, Row Level Security) via `@supabase/supabase-js` 2.118.0 and `@supabase/ssr` ^0.12.7 |
| ORM | **None.** Queries use the Supabase client. The `Database` type in `lib/supabase/types.ts` is written by hand. |
| Auth library | Supabase Auth with Google as the provider; session in cookies via `@supabase/ssr` |
| Other libraries | `pdf-lib` (payslip PDFs), `exceljs` (Excel export), `sonner` (toasts), `lucide-react` (icons), `date-fns`, `react-day-picker`, `class-variance-authority`, `clsx`, `tailwind-merge` |
| Tests | Vitest 5.1.0 |
| Hosting | Vercel (production deploys from GitHub `main`) |
| Project (Supabase) | reference `ejghnnisqympmttkevty` |

`next-themes` is still listed in `package.json` but is no longer used by any code (**Needs confirmation** before removing).

### 4.2 Folder structure

```
.
├─ app/
│  ├─ page.tsx                    "/" redirects to /timesheet
│  └─ timesheet/
│     ├─ layout.tsx               portal layout: fonts, toaster, security metadata
│     ├─ globals.css, timesheet.css   theme variables and legacy styles
│     ├─ login/                   sign-in page and form
│     ├─ auth/callback/           Google sign-in return (route handler)
│     ├─ google/connect|callback/ Google Calendar connection (route handlers)
│     ├─ _components/             shell (sidebar, top bar), fields, skeletons, shared CSS
│     └─ (portal)/                signed-in pages (see 4.3)
├─ components/ui/                 shadcn/ui components
├─ lib/
│  ├─ supabase/                   clients, session middleware, typed Database, current user
│  ├─ timesheet/                  business logic for logs, requests, holidays, comp-off, events, admin
│  ├─ payroll/                    pay engine, money, periods, runs, payslip PDF + tests
│  ├─ google/                     Google OAuth, token encryption, calendar sync
│  └─ companyEmail.ts             the one place the company domain is defined
├─ supabase/                      SQL: schema.sql and step2..step22 files, tests/
├─ test/                          extra tests (navigation, Work log, Excel)
├─ middleware.ts                  guards /timesheet (calls lib/supabase/middleware.ts)
├─ next.config.ts                 security headers for /timesheet
├─ components.json, postcss.config.mjs, eslint.config.mjs, vitest.config.mts, tsconfig.json
├─ .env.example                   names of environment variables (no values)
└─ AGENTS.md                      notes for coding assistants (Next.js 16 differs from older versions)
```

**Page folders under `app/timesheet/(portal)/`:** `dashboard`, `worklog`, `leave`, `calendar`, `events`, `admin`, `payroll`, `salary`. Each page folder holds its page, client components, server actions (`*actions.ts`), and sometimes its own CSS and `loading.tsx`.

**Important files.**

| File | What it does |
|---|---|
| `lib/supabase/middleware.ts` | Refreshes the session, redirects signed-out visitors to login, keeps non-admins out of `/timesheet/admin`, signs out non-company emails |
| `lib/timesheet/auth.ts` | `requireUser`, `requireAdmin`, `db()` helpers used by every data function |
| `lib/timesheet/logs.ts` | Time log rules and queries, Work log helpers (hints, copy day, range list) |
| `lib/timesheet/requests.ts` | Leave and WFH |
| `lib/timesheet/compOff.ts`, `compOffCore.ts` | Comp-off database calls and pure rules |
| `lib/payroll/engine.ts` | The pay calculation (a pure function, fully tested) |
| `lib/payroll/runs.ts`, `server.ts` | Payroll run workflow and data loading |
| `lib/google/*` | Google Calendar integration |
| `supabase/*.sql` | Database structure, security rules, triggers and functions |

### 4.3 Pages (routes)

| URL | File | Access | Purpose |
|---|---|---|---|
| `/` | `app/page.tsx` | public | Redirects to `/timesheet` |
| `/timesheet` | `app/timesheet/page.tsx` | signed-in (middleware) | Redirects to the Dashboard |
| `/timesheet/login` | `login/page.tsx` | public (signed-in users are sent to the Dashboard) | Sign in with Google |
| `/timesheet/dashboard` | `(portal)/dashboard/page.tsx` | employee, admin | Stats, calendar, time logs |
| `/timesheet/worklog` | `(portal)/worklog/page.tsx` | employee, admin | Work log |
| `/timesheet/leave` | `(portal)/leave/page.tsx` | employee, admin | Apply for leave/WFH, requests, comp-off |
| `/timesheet/calendar` | `(portal)/calendar/page.tsx` | employee, admin | Month calendar, Google Calendar card |
| `/timesheet/events` | `(portal)/events/page.tsx` | employee, admin | Events (day/week/month) |
| `/timesheet/salary` | `(portal)/salary/page.tsx` | employee, admin (own data) | My Salary |
| `/timesheet/admin` | `(portal)/admin/page.tsx` | admin | Admin panel (`?tab=requests|logs|employees|holidays|compoff|access`) |
| `/timesheet/payroll` | `(portal)/payroll/page.tsx` | admin (see note) | Payroll home |
| `/timesheet/payroll/structures` | `payroll/structures/page.tsx` | admin (see note) | Salary structures |
| `/timesheet/payroll/runs` | `payroll/runs/page.tsx` | admin (see note) | Payroll runs |
| `/timesheet/payroll/runs/[id]` | `payroll/runs/[id]/page.tsx` | admin (see note) | One run |
| `/timesheet/payroll/queries` | `payroll/queries/page.tsx` | admin (see note) | Payslip queries |
| `/timesheet/payroll/settings` | `payroll/settings/page.tsx` | admin (see note) | Payroll settings |

*Note on payroll access:* the middleware only blocks non-admins from `/timesheet/admin`. The payroll pages and data are protected by the pages' own admin checks and by the database's row level security. **Needs confirmation:** the exact page-level check in each payroll page; the database rules (section 7) are what finally protect the data.

### 4.4 API routes (route handlers)

The portal has five route handlers. Most data changes go through **server actions** instead (section 4.5).

| Endpoint | Method | Purpose | Auth | Request and response |
|---|---|---|---|---|
| `/timesheet/auth/callback` | GET | Finish Google sign-in | none (it creates the session) | In: `code` or `error_description`. Out: redirect to the Dashboard, or to `/timesheet/login?error=not_allowed` or `failed` |
| `/timesheet/google/connect` | GET | Start connecting Google Calendar | signed-in | Out: redirect to Google; sets a 10-minute `ts-google-state` cookie |
| `/timesheet/google/callback` | GET | Finish connecting Google Calendar | signed-in + matching state cookie | In: `code`, `state`. Stores the encrypted token. Out: redirect to `/timesheet/calendar` |
| `/timesheet/salary/pdf` | GET | Download your own payslip PDF | signed-in; only your own data | In: `?month=YYYY-MM` or `?year=YYYY`. Out: PDF, never cached; 400/401/404 plain-text errors |
| `/timesheet/worklog/export` | GET | Download the filtered Work log | signed-in; same visibility rules as the page | In: the Work log filters in the query string, optional `format=csv`. Out: `.xlsx` (default) or `.csv` file, never cached |

### 4.5 Server actions

Files marked `"use server"`. Each checks the signed-in user on the server before doing anything.

| File | Functions (count) | Used for |
|---|---|---|
| `dashboard/actions.ts` | 6 | create/cancel request, add/update/delete time log, decide time log |
| `worklog/actions.ts` | 3 | form hints, entries on a day (overlap check), copy a previous day |
| `admin/actions.ts` | 4 | decide requests, roles, access list |
| `admin/logActions.ts` | 3 | admin add/update/delete time logs |
| `admin/holidayActions.ts` | 5 | holidays |
| `admin/compOffActions.ts`, `leave/compOffActions.ts` | 2, 4 | comp-off decisions, settings, requests, day info |
| `events/actions.ts` | 3 | events |
| `calendar/googleActions.ts` | 2 | disconnect Google, sync my requests to Google |
| `payroll/actions.ts`, `payroll/runsActions.ts` | 6, 10 | structures, settings, runs |
| `salary/actions.ts` | 1 | raise a payslip query |

### 4.6 Database

Database: Postgres on Supabase. **Money is stored as whole paise (integers); percentages as basis points** (1% = 100). Dates are plain `YYYY-MM-DD`. The office time zone is **Asia/Kolkata** (`OFFICE_TIME_ZONE` in `lib/timesheet/dates.ts`, mirrored by `portal_today()` in the database).

**Enums:** `user_role` (employee, admin), `log_status` (pending, approved, rejected), `request_type` (leave, wfh), `request_status` (pending, approved, rejected, cancelled), `week_status` (draft, submitted, approved, sent_back).

#### Tables

| Table | Key fields | Purpose |
|---|---|---|
| `profiles` | id (= auth user), email, full_name, role, created_at | One row per person |
| `allowed_emails` | email, added_by, created_at | Invite list (no longer needed to sign in since step 22) |
| `work_logs` | id, user_id, log_date, content, hours, start_time, end_time, project, status, reviewed_by, reviewed_at, no_comp_off, created_at | Time logs |
| `requests` | id, user_id, type, from_date, to_date, reason, status, comp_off, reviewed_by, reviewed_at, admin_note | Leave and WFH |
| `holidays` | id, name, holiday_date, type (public / optional / festival), description, year, reviewed | Company holidays |
| `comp_off_settings` | id (single row), half_day_hours, full_day_hours, expiry_days, monthly_cap | Comp-off rules |
| `comp_off_requests` | id, user_id, work_date, hours_worked, reason, status, credit, approved_by, approved_at, expires_on, admin_note, timesheet_entry_id, auto_created, needs_reapproval, proposed_hours, proposed_credit | Comp-off earned |
| `calendar_events` | id, calendar, owner_id, title, description, location, meeting_link, color, starts_on, ends_on, start_time, end_time | Events |
| `google_connections` | per-user encrypted Google token | Google Calendar link (reached only through SQL functions) |
| `request_google_events` | request to Google event id | Remembers which Google event belongs to a request |
| `employee_details` | user_id, joined_on, left_on, department | Employment dates for payroll |
| `salary_structures` | user_id, effective_from, basic, hra, allowances, deductions (paise), note | Salary history (locked rows) |
| `payroll_settings` | single row; currency, cycle start day, pay basis, weekly offs, holiday-work mode, overtime fields, standard hours, paid leave per month, rounding, show-structure flag | Payroll rules |
| `payroll_components` | code, name, kind (earning/deduction), calc (fixed/percent), amount, percent, percent_of, enabled, statutory | PF, ESI, professional tax, TDS (seeded, disabled) and custom lines |
| `payroll_audit` | actor_id, action, entity, entity_id, detail, created_at | Audit trail (cannot be edited or deleted) |
| `payroll_runs` | period_start, period_end, status (draft/reviewed/finalized/paid), reviewed/finalized by and at, paid_on, reopen_count | One run per pay month |
| `payroll_run_inputs` | run_id, user_id, manual_lop_days, note | Manual loss-of-pay per person |
| `payroll_adjustments` | run_id, user_id, kind, label, amount | Bonus, arrears, reimbursement, deduction |
| `payslips` | run_id, user_id, period, status, paid_on, gross, deductions, net, payable_days, lop_days, currency, snapshot (JSON), superseded_at | Stored, final payslips |
| `payroll_queries` | user_id, payslip_id, topic, message, status, admin_reply, resolved_by, resolved_at | Questions about payslips |
| `timesheet_weeks`, `timesheet_rows` | week_start, status; per-project hours Monday to Sunday | **Defined in `schema.sql` but not used by any screen** (see Planned) |

```mermaid
erDiagram
    profiles ||--o{ work_logs : "logs"
    profiles ||--o{ requests : "asks"
    profiles ||--o{ comp_off_requests : "earns"
    profiles ||--o{ calendar_events : "owns"
    profiles ||--o| google_connections : "connects"
    profiles ||--o| employee_details : "employment"
    profiles ||--o{ salary_structures : "salary history"
    profiles ||--o{ payslips : "receives"
    profiles ||--o{ payroll_queries : "raises"
    profiles ||--o{ timesheet_weeks : "legacy weeks"
    requests ||--o| request_google_events : "synced to"
    work_logs ||--o| comp_off_requests : "creates (auto)"
    payroll_runs ||--o{ payslips : "produces"
    payroll_runs ||--o{ payroll_run_inputs : "inputs"
    payroll_runs ||--o{ payroll_adjustments : "adjustments"
    payslips ||--o{ payroll_queries : "about"
    timesheet_weeks ||--o{ timesheet_rows : "rows"
```

#### Database functions and triggers (main ones)

| Name | Purpose |
|---|---|
| `handle_new_user` (trigger on new sign-ups) | Enforces Google-only and `@vyntics.com`; creates the profile; first account becomes admin |
| `guard_log_insert`, `guard_log_update` | Time log status rules; admin-added logs are auto-approved; locks decisions |
| `guard_request_status` | Only pending requests can be decided; nobody decides their own |
| `set_user_role` | Admin changes a role; never your own; keeps one admin |
| `is_admin`, `portal_today` | Helpers used by security policies |
| `is_day_off`, `comp_off_credit_for` | Day-off test and credit amount |
| `work_logs_comp_off`, `comp_off_sync`, `comp_off_before_insert/update`, `comp_off_decide_reapproval` | Automatic comp-off from time logs and re-approval |
| `guard_holiday_update`, `guard_event_update` | Edit rules for holidays and events |
| `google_*` functions | The only access to encrypted Google tokens |
| `payroll_review_run`, `payroll_finalize_run`, `payroll_mark_paid`, `payroll_reopen_run` | Run workflow in the database |
| `payroll_structure_visible`, `payroll_run_open`, `payroll_log_self`, `payroll_audit_write` | Visibility, locking and audit |
| `payroll_history_locked`, `payroll_query_guard`, `payroll_touch` (triggers) | Lock history rows, guard queries, stamp updates |

### 4.7 Middleware and how auth and role checks work

1. **`middleware.ts`** runs on `/timesheet` and everything under it, and calls `updateSession` in `lib/supabase/middleware.ts`. (On Next.js 16 this file convention is deprecated in favour of `proxy.ts`; it still works and Next prints a one-line notice.)
2. `updateSession` refreshes the Supabase session cookie, then: lets `/timesheet/auth/callback` through; signs out anyone whose email is not `@vyntics.com`; sends signed-out visitors to the login page; sends signed-in visitors on the login page to the Dashboard; and sends non-admins away from `/timesheet/admin`.
3. **Server code** calls `requireUser()` / `requireAdmin()` (`lib/timesheet/auth.ts`) before every data operation, taking the user from the session, never from the request.
4. **The database** has the final say. Row Level Security policies and triggers use `auth.uid()` and `is_admin()`. **The Supabase service-role key is never used anywhere**, so the app can only do what the signed-in person's own permissions allow.
5. **Response headers** for `/timesheet/*` (`next.config.ts`): `X-Robots-Tag: noindex, nofollow, noarchive`, `Cache-Control: private, no-store`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.

---

## 5. Business rules and calculations

### 5.1 Working days, weekly offs and holidays

- Saturday and Sunday are company off days (`isWeekend`, `dates.ts`; and `is_day_off` in the database). Logging hours on them is optional.
- Public holidays and festivals are also off days. **Optional** holidays are not off days.
- Leave days are counted as working days only: weekends and off-day holidays are skipped (`workingDays`).
- *Example:* leave from Fri 6 Nov to Tue 10 Nov covers Fri, Sat, Sun, Mon, Tue. Saturday and Sunday are skipped, so it is **3 working days**.
- A working day's target is 8 hours (`DAY_TARGET`); on the Work log, the period's target is `working days x 8`.

### 5.2 Leave and loss of pay (LOP)

- Employees ask for leave; an admin approves it. The portal itself does not keep a leave balance.
- **LOP is decided only in payroll** (`lib/payroll/engine.ts`): approved leave beyond the setting "paid leave per month" is loss of pay. The default for paid leave per month is **0**, "until your policy is entered", so with default settings all approved leave is LOP. **Needs confirmation** of the company's real paid-leave policy.
- A working day with no timesheet hours, no leave and no WFH is an **absent day**, also unpaid.
- Leave paid for with approved comp-off is a paid day.

### 5.3 Comp-off credit and expiry

| Rule | Default | Where |
|---|---|---|
| Hours for a half day | 4 | `comp_off_settings.half_day_hours` |
| Hours for a full day | 8 | `full_day_hours` |
| Expiry | 90 days | `expiry_days` (1 to 730) |
| Monthly cap | 2 days (0 = none) | `monthly_cap` |

- *Example:* work 5 hours on a Saturday: 5 is at least 4 and less than 8, so credit is **0.5 day**. Work 8.5 hours: **1 day**. Work 3 hours: **nothing**.
- *Example:* 1 day approved on 1 Nov expires on 30 Jan (90 days later). Credit is spent oldest first, and credit expiring within 14 days is flagged.
- If the day's logged hours change after approval, the request is flagged for re-approval at the new amount.

### 5.4 Payroll calculation

Computed per employee per pay month by the pure function in `lib/payroll/engine.ts`:

1. Only days between the joining and leaving dates are counted (the rest is pro-rata).
2. Weekly offs and public holidays are paid days. Paid leave and approved comp-off leave are paid days.
3. Approved leave beyond the paid-leave allowance is **LOP**; an absent working day is also unpaid.
4. **Payable days** = days in the month (or working days, depending on the pay basis setting) within employment, minus LOP and absent days.
5. **Basic, HRA and allowances are pro-rated by payable days.** Fixed deductions in the salary structure are **not** pro-rated.
6. Work on a weekly off or holiday is **either paid or earns comp-off, never both** (setting "holiday work mode"). A day that already has approved comp-off is never paid.
7. Overtime (off by default) uses a rate in basis points (15000 = 1.5 times) on a base of basic or gross.
8. Optional components (PF, ESI, professional tax, TDS, custom) are added if enabled. All are **disabled by default**.
9. Every line is rounded half-up to the paise so the lines always add up exactly to the totals; optionally the net is rounded to the rupee.
10. Adjustments (bonus, arrears, reimbursement, deduction) and manual LOP days from the run are applied.

*Illustrative example (made-up numbers, calendar-days basis):* a 30-day month, basic 30,000.00, no HRA or allowances, 2 days LOP. Payable days = 30 - 2 = 28. Basic earned = 30,000.00 x 28 / 30 = **28,000.00**.

**Pay month naming** (`lib/payroll/period.ts`): with start day 1 it is the calendar month. With another start day, such as 26, the month named `2026-11` runs from 26 October to 25 November.

**Payslip life cycle:** Draft → Reviewed → Finalized (payslips stored as a snapshot) → Paid. Reopen needs a written reason; older payslips are kept as superseded.

### 5.5 Other rules

- **Time log hours** = (end - start) in minutes / 60, rounded to 2 decimals. Rejected hours are excluded from totals.
- **Edit window:** 7 days (section 2.3).
- **Approval separation:** nobody approves or rejects their own request, log or timesheet.
- **Search text** in time logs is cleaned to safe characters before it reaches the database filter.

---

## 6. Setup and deployment

### 6.1 Run it locally

1. Install **Node.js** (a version supported by Next.js 16; **Needs confirmation** of the exact version used) and **npm**.
2. Get the code: `git clone https://github.com/nishant-tiwari11/vyntics-timesheet.git`, then `cd vyntics-timesheet`.
3. Install packages: `npm install`.
4. Create `.env.local` by copying `.env.example` and filling in the values (section 6.2).
5. **Create the database** in your Supabase project, in **SQL Editor**, running the files in `supabase/` in order. The numbering in the repository is: `schema.sql`, `step2_name_trigger.sql`, `step2b_company_email.sql`, `step3_reopen_policy.sql`, `step6_unique_project.sql`, `step8_admin_rules.sql`, `step10_time_log.sql`, `step11_edit_logs.sql`, `step12_allowed_emails.sql`, `step13_google_only.sql`, `step14_google_calendar.sql`, `step15_calendar_events.sql`, `step16_holidays.sql`, `step17_comp_off.sql`, `step18_comp_off_auto.sql`, `step19_timesheet_window.sql`, `step20_payroll.sql`, `step21_payroll_runs.sql`, `step22_open_company_signup.sql`.
   - `step19` replaces `step11`'s rules; `step22` replaces `step13`'s invitation rule.
   - Numbers 4, 5, 7 and 9 are not in the repository. **Needs confirmation** whether they were merged into `schema.sql` or never existed.
   - Optionally run `supabase/tests/payroll_isolation_test.sql` to check that employees can only read their own payslips.
6. **Supabase Authentication settings** (done in the Supabase and Google dashboards, so not visible in code; **Needs confirmation** of the live settings): enable the Google provider; set the Site URL to the app address; add `/timesheet/auth/callback` to the allowed redirect URLs.
7. **Seed data:** there is no seed script. The first person to sign in becomes admin. Default rows for settings (comp-off, payroll, payroll components) are created by the SQL steps.
8. Start the app: `npm run dev`, then open http://localhost:3000.

Other scripts: `npm run build`, `npm run start`, `npm run typecheck`, `npm run lint`, `npm test`.

### 6.2 Environment variables

| Variable | Required | Description |
|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Yes | Your Supabase project address |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Yes | The public (anon) key. Safe for browsers because row level security protects the data. |
| `GOOGLE_CLIENT_ID` | Only for Google Calendar sync | OAuth client ID from Google Cloud |
| `GOOGLE_CLIENT_SECRET` | Only for Google Calendar sync | OAuth client secret. **Secret.** |
| `GOOGLE_REDIRECT_URI` | Only for Google Calendar sync | Must exactly match an authorized redirect URI in Google Cloud, ending in `/timesheet/google/callback` |
| `GOOGLE_TOKEN_ENCRYPTION_KEY` | Only for Google Calendar sync | 32 random bytes, base64. Encrypts stored Google tokens. **Secret. Never change it** (changing it disconnects everyone). |

The code also reads `NODE_ENV` (set by Next.js). Do not commit `.env.local` (`.gitignore` excludes `.env*`). `VERCEL_OIDC_TOKEN` may appear in a local `.env.local` after linking to Vercel; the app does not use it.

*Google sign-in itself* uses the Google provider configured **inside Supabase**, not these variables.

### 6.3 Deploy (GitHub and Vercel)

- The GitHub repository is connected to a Vercel project named `vyntics-timesheet`. **Every push to `main` triggers a production deployment** (confirmed from the deployment list: each recent deployment has target `production`, branch `main`).
- Branches: only `main` is used in the history. No feature branches or CI workflows (`.github/`) exist. Pull requests were not used so far.
- Add the environment variables in Vercel under **Project, Settings, Environment Variables** for Production. Mark secrets as sensitive.
- In Google Cloud, the OAuth client needs the production redirect URI (`https://vyntics-timesheet.vercel.app/timesheet/google/callback`) and, for Supabase's Google sign-in, Supabase's own callback address. **Needs confirmation** of exact current Google Cloud values.

**Roll back:** in the Vercel dashboard, open **Deployments**, choose an earlier deployment marked as a rollback candidate and use **Promote / Instant Rollback**. In git, `git revert <commit>` and push. **Database changes are not rolled back by either**; SQL steps must be reversed by hand (for example, re-running `step13_google_only.sql` returns sign-up to invitation-only).

---

## 7. Security and privacy

| Topic | What the code does |
|---|---|
| Passwords | **None exist.** Sign-in is Google only. |
| Sessions | Supabase session cookies, refreshed by the middleware. |
| Account creation | Database trigger: Google only, `@vyntics.com` only; first account is admin. |
| Role-based access | Roles in `profiles.role`; middleware blocks `/timesheet/admin` for non-admins; server code calls `requireAdmin()`; database policies and triggers enforce the same rules. |
| Service-role key | **Never used.** Everything runs with the signed-in person's rights. |
| Google tokens | The refresh token is encrypted with AES-256-GCM before storage, kept in a table reachable only through database functions, and never sent to the browser. OAuth uses a random `state` kept in an `httpOnly` cookie. The reason given for leave is never sent to Google. |
| Salary data | Salary and payroll tables are readable and writable by admins only. Employees read only **their own finalized or paid** payslips (never drafts). Finalized payslips are stored snapshots. Salary structures and the audit log cannot be edited or deleted. The audit log never stores salary figures. The payslip PDF and Excel/CSV downloads take the owner from the session; nothing salary-related is placed in a web address or file name; responses are `no-store`. `supabase/tests/payroll_isolation_test.sql` and `lib/payroll/mine.test.ts` check the isolation. |
| Headers | See section 4.7. The portal is also hidden from search engines. |
| Input safety | All dates, ids, times and projects are re-checked on the server. Search text is cleaned. Excel/CSV cells that start with `=`, `+`, `-` or `@` are neutralised. React escapes displayed text. |
| What is logged | Server errors only: name, code and message, **never the full error object** (database errors can contain row values). `lib/timesheet/log.ts`. Payroll actions are written to `payroll_audit`. |

### Known risks and gaps

1. **Anyone with a `@vyntics.com` Google account can now create an account** (step 22). Former staff or shared mailboxes in your Google Workspace could sign in. There is no block list. Mitigation: suspend leavers in Google Workspace, or reinstate the invite list (`step13_google_only.sql`).
2. **Access tab is now misleading:** it manages an invite list that no longer controls sign-in.
3. **No rate limiting in the app** itself (it relies on Supabase's limits). **Needs confirmation** of Supabase's configured limits.
4. **Payroll page admin checks** are not enforced by the middleware (see 4.3 note); the database remains the real protection.
5. **Access tokens for Supabase were pasted into a chat during setup.** They are not in the repository, but any token that was shared should be deleted from the Supabase account tokens page.
6. **No automated end-to-end or UI tests**, and no continuous-integration checks before deployment.
7. **No backups or disaster-recovery notes** are in the repository. **Needs confirmation** of Supabase's backup plan.
8. The `Database` types are hand-edited and can drift from the real database.

---

## 8. Testing

### 8.1 Automated tests

Run `npm test` (Vitest). **85 tests in 7 files**, all passing at the time of writing; plus `npm run typecheck` and `npm run lint`.

| File | Tests | Covers |
|---|---|---|
| `lib/payroll/engine.test.ts` | 35 | Pay calculation: pro-rata, LOP, absent days, holidays, comp-off, overtime, rounding |
| `lib/payroll/mine.test.ts` | 7 | An employee reads only their own payslips |
| `lib/payroll/pdf.test.ts` | 2 | Payslip PDF building |
| `lib/payroll/period.test.ts` | 4 | Pay month dates |
| `test/worklog.test.ts` | 21 | Work log periods, URL settings, filtering, grouping, paging, summary, edit-window days, CSV |
| `test/worklog-xlsx.test.ts` | 2 | Excel file: bold highlighted header, totals, text safety |
| `test/nav-routes.test.ts` | 3 | Every sidebar link has a page; titles unique |

SQL checks: `supabase/tests/payroll_isolation_test.sql` (run by hand in Supabase). **Not covered by automated tests:** login, leave approval, comp-off triggers, Google Calendar, events, the Dashboard, and the browser UI.

### 8.2 Manual test checklist (give to employees)

Tick each line. Use a normal `@vyntics.com` account.

**Sign in**
- [ ] Open the site; "Continue with Google" works with my work account.
- [ ] A personal Gmail account is refused with a clear message.
- [ ] On my phone, opening the link from WhatsApp shows "Open this page in your browser".
- [ ] Sign out works.

**Time logs**
- [ ] Add a log for today (project, start, end, description). It shows as Pending.
- [ ] End time before start time shows an error under the field.
- [ ] An overlapping entry shows a warning but I can still save.
- [ ] I can edit and delete a Pending log from the last 7 days.
- [ ] A log older than 7 days shows a lock icon and cannot be changed.
- [ ] Duplicate opens a pre-filled form dated today.
- [ ] "Copy yesterday's entries" asks first, then adds the copies.

**Work log page**
- [ ] Day, Week and Month buttons, previous, next and Today all change the period.
- [ ] The four cards show sensible numbers.
- [ ] A working day with nothing logged is highlighted with an Add entry button.
- [ ] Filters and search work; Clear filters resets them; the web address changes.
- [ ] Export Excel downloads a file with a bold yellow header.
- [ ] On a phone the list shows as cards and the round "+" button works.

**Leave and WFH**
- [ ] Apply for leave across a weekend: only working days are counted.
- [ ] I can cancel a request while it is Pending.
- [ ] Approved leave or WFH appears on the Calendar in a different style.

**Calendar, Events, holidays**
- [ ] Weekends are marked as off; holidays and festivals show with their names.
- [ ] I can create an event in My calendar.

**Comp-off**
- [ ] Logging 8 hours on a Saturday creates a comp-off request for 1 day.
- [ ] Logging under 4 hours creates none.
- [ ] I can tick "Don't request comp-off for this day".
- [ ] My balance and expiry date are shown on the Leave & WFH page.

**My Salary**
- [ ] I see only my own payslips; a month without one shows a clear message.
- [ ] Hide amounts, Print and Download PDF work.
- [ ] I can raise a query about a payslip.

**Google Calendar (optional)**
- [ ] Connect Google Calendar; after approval a leave/WFH event appears in my Google Calendar without my reason.

**Admin checklist** (admins only)
- [ ] Approve and reject a request and a time log.
- [ ] I cannot approve my own request.
- [ ] Add a holiday and import a CSV of holidays.
- [ ] Approve a comp-off request.
- [ ] Create a payroll run, review it, finalize it; the employee can then see the payslip.

---

## 9. Known issues and improvements

No `TODO`, `FIXME` or `HACK` comments exist in the code (searched `app`, `lib`, `components`, `supabase`, `test`).

### Known issues

| # | Issue | Where |
|---|---|---|
| 1 | Rejection reason is not stored or shown | `work_logs` has no reason column |
| 2 | "Fix and resubmit" creates a new entry rather than editing the rejected one | database allows editing only pending logs |
| 3 | Admin "Access" tab no longer affects sign-in | `admin/AccessControls.tsx`, `lib/timesheet/access.ts` |
| 4 | `step21_payroll_runs.sql` and the isolation test may not have been run on the live database; payroll runs and My Salary then fail with "table missing" | **Needs confirmation** |
| 5 | `middleware.ts` uses a convention Next.js 16 deprecates (`proxy.ts`) | `middleware.ts` |
| 6 | `next-themes` is an unused dependency | `package.json` |
| 7 | `README.md` is empty (only the title) | `README.md` |
| 8 | Weekly timesheet tables exist but have no screens | `supabase/schema.sql` |
| 9 | Missing step numbers (4, 5, 7, 9) in `supabase/` | **Needs confirmation** |
| 10 | Hand-edited database types may drift | `lib/supabase/types.ts` |

### Suggested next steps, in priority order

1. **Confirm step 21 and the payroll isolation test are applied** on the live database, then test a payroll run with real (non-sensitive) test data.
2. **Decide the sign-up policy** (step 22): keep open for the whole Workspace, or add a block list; update or remove the Access tab to match.
3. **Add a rejection reason** column and field so employees see why an entry was rejected, and allow resubmitting the same entry.
4. **Write the README** (this document can seed it) and add a simple CI check (typecheck, lint, tests) on every push.
5. **Add end-to-end tests** for sign-in, time logs, leave approval and comp-off.
6. **Move to `proxy.ts`** to clear the Next.js deprecation, and remove `next-themes`.
7. Complete the **Events** page (recurrence, reminders, attendees, Year/Schedule views).
8. **Payroll reports and exports** (department totals, bank-transfer sheet).
9. **Weekly Submit view** for timesheets, if the company wants weekly sign-off.
10. Generate the database types from Supabase instead of editing by hand; document the backup plan.

---

## 10. Change log

Built from `git log` (dates are commit dates).

| Date | Commit | Group | What changed |
|---|---|---|---|
| 3 Nov 2026 | `d2e6869`, `6c9c6c2` | Project start | Initial project upload and first commit |
| 10 Nov 2026 | `4ce09e7` | Core portal | Google-only sign-in restricted to the company domain with an admin allow-list; Dashboard calendar; leave and WFH with weekends and holidays excluded; time logs with a 7-day edit window and admin back-dated edits; events calendar; holidays and festivals; comp-off (manual and automatic); Google Calendar sync; payroll (structures, settings, engine, runs, audit); My Salary with PDF; black-and-white shadcn/ui theme; skeletons and lazy loading |
| 10 Nov 2026 | `a791728` | Deployment | The front page opens the portal; Vercel files kept out of git |
| 10 Nov 2026 | `d8c2f99` | UI fix | Time log pop-ups centred again (a Tailwind reset had pushed them to the corner) |
| 12 Nov 2026 | `b98a392` | Work log | Rebuilt Work log page: period bar, summary cards, grouped list, sorting, row actions, URL filters, Duplicate, Copy yesterday, smart defaults, overlap warning, CSV export, skeletons, mobile cards; time log pop-ups moved to the shadcn Dialog |
| 12 Nov 2026 | `2455cab` | Work log | Excel export with a bold, highlighted header (adds `exceljs`) |
| 12 Nov 2026 | `8ec1bc4` | Access | Step 22: any `@vyntics.com` Google account can sign in |
| 12 Nov 2026 | `e3a4e8c`, `d663636` | Mobile and login | Mobile hardening (no sideways scroll, safe areas, dialog height); updated sign-in wording; lint fix |
| 12 Nov 2026 | `159516d` | Cleanup | Removed `next-themes` usage (fixes the script-tag warning) |
| 12 Nov 2026 | `28a3e9c` | Login | In-app browser notice on the sign-in page |

*Note:* the first big commit contains most of the earlier work in one step, so earlier days cannot be separated further from git history alone.

---

## 11. Appendix

### 11.1 Glossary

| Term | Meaning |
|---|---|
| **Admin** | A person who can approve requests and logs, manage holidays and people, and run payroll |
| **Approved / Pending / Rejected** | The decision state of a time log or request. Pending means waiting. |
| **Comp-off** | "Compensatory off": a day off earned by working on a weekly off or a holiday |
| **Credit** | The comp-off amount earned: 0.5 or 1 day |
| **Expiry** | The date unused comp-off credit stops being usable (90 days by default) |
| **Festival** | A holiday such as Diwali. Counts as a day off. |
| **Finalize** | Lock a payroll run and store the payslips permanently |
| **LOP (loss of pay)** | An unpaid day: approved leave beyond the paid allowance, or an absent working day |
| **Optional holiday** | A listed holiday that is still a normal working day |
| **Paise** | One hundredth of a rupee. Money is stored as whole paise. |
| **Payable days** | Days the employee is paid for in a month |
| **Payslip** | The monthly salary statement |
| **Pro-rata** | Paying a share of a monthly amount in proportion to days |
| **RLS (row level security)** | Database rules deciding which rows each person may read or change |
| **Snapshot** | A saved copy of a payslip as it was when finalized |
| **Weekly off** | Saturday and Sunday |
| **WFH** | Work from home |
| **7-day lock** | After 7 days a time log can no longer be changed by the employee |

### 11.2 Employee guide

1. **Sign in:** open https://vyntics-timesheet.vercel.app and choose **Continue with Google** with your `@vyntics.com` account. On a phone, open the link in Chrome or Safari, not inside WhatsApp or Gmail.
2. **Record your work:** open **Work log** (or the Dashboard) and click **Add time log**. Choose the date and project, enter start and end times, describe your work, and click **Add time log**. It waits for approval.
3. **Fix a mistake:** within 7 days, open the "..." menu on your pending entry and choose Edit or Delete.
4. **Ask for leave or WFH:** open **Leave & WFH**, choose the type and dates, add a short reason, and send. You will see its status in the table below; you can cancel it while it is pending.
5. **Check your calendar:** **Calendar** shows your approved leave and WFH, holidays and off days.
6. **Comp-off:** if you work on a weekend or holiday, comp-off is requested for you automatically. See your balance on **Leave & WFH**. To use it, tick "Use comp-off" when you apply for leave.
7. **Your pay slips:** open **My Salary**, choose the month, and download or print. Use **Raise a query** if something looks wrong.
8. **Google Calendar (optional):** on **Calendar**, click **Connect Google Calendar** so approved leave and WFH are added to your own calendar.

### 11.3 Admin guide

1. **First admin:** the first account created in the system is the admin.
2. **Daily:** open **Admin**. The bell shows how many items wait. Use the **Requests** and **Work logs** tabs to approve or reject (you cannot decide your own).
3. **Fix anyone's time log:** in **Work logs** or on the Work log page, use Edit or Delete on any entry, on any past date. Entries you add for others are approved automatically.
4. **Holidays:** **Holidays** tab. Add or import dates, choose Public, Festival or Optional, and mark each as reviewed after checking against the company calendar.
5. **Comp-off:** **Comp-off** tab. Approve requests and re-approvals, adjust the hour thresholds, expiry and monthly cap, and view the report.
6. **People and roles:** **Employees** tab. Change a role (not your own).
7. **Payroll each month:** (a) set **Settings** once; (b) record each person's **Salary structure** and joining date; (c) in **Payroll runs**, create the month's run, check the figures, add adjustments or manual LOP days, mark **Reviewed**, then **Finalize**; (d) after paying, mark **Paid**. Use **Queries** to answer payslip questions. If a mistake is found after finalizing, **Reopen** with a written reason.

### 11.4 FAQ: "How do I...?"

| Question | Answer |
|---|---|
| ...add a time log for yesterday? | Add time log, then change the date. Anything from the last 7 days is allowed. |
| ...change an approved time log? | Employees cannot. Ask an admin to edit it. |
| ...log work I did on a Sunday? | Add it as usual. A comp-off request is created automatically unless you tick "Don't request comp-off". |
| ...copy my entries from yesterday? | Work log, then **Copy yesterday's entries**. |
| ...export my hours? | Work log, set filters, then **Export Excel**. |
| ...cancel a leave request? | Leave & WFH, then Cancel on the pending request. |
| ...see my comp-off balance? | Leave & WFH, comp-off section, or the Dashboard card. |
| ...get my payslip PDF? | My Salary, choose the month, **Download PDF**. |
| ...stop seeing my salary on a shared screen? | My Salary, then **Hide amounts**. |
| ...sign in from my phone? | Open the link in Chrome or Safari. |
| ...let a new employee in? | They sign in with their `@vyntics.com` Google account. No invitation is needed since step 22. |
| ...make someone an admin? | Admin, **Employees** tab, change their role. |
| ...undo a finalized payroll run? | Reopen it with a written reason. Old payslips are kept as superseded. |
| ...go back to invitation-only sign-up? | Run `supabase/step13_google_only.sql` again, and add emails in the Access tab. |

---

## 12. Planned / Not implemented

Listed from the repository's own tables and from features that were described but are not built.

| Item | Detail |
|---|---|
| Weekly timesheet submission and approval | Tables `timesheet_weeks`, `timesheet_rows` and the `week_status` values (draft, submitted, approved, sent_back) exist, and the database has a rule `guard_week_status`, but **no screen uses them**. |
| Rejection reason and editing a rejected entry | Needs a database change |
| Work log PDF export | Not built (CSV and Excel only) |
| Events: recurrence, attendees, reminders, drag and resize, Year and Schedule views | Not built; only Day, Week and Month with basic events exist |
| Payroll reports and exports | Department totals and bank-transfer sheet: not built |
| Dashboard chart | A chart was requested for the Dashboard; not found in the code (**Needs confirmation**) |
| Email notifications | Deliberately not built (stated project rule) |
| Manager role | Not in the code |
| Merge into the real company website | Not done; the portal is a separate project |
| Remaining shadcn page restyles | Shell, Dashboard, Leave, Calendar and Admin still use some legacy `.ts-*` styles |

---

## 13. What could not be documented

| Area | Reason |
|---|---|
| Live Supabase and Google Cloud settings (Site URL, redirect URLs, Google provider, OAuth client, test users) | They are set in the dashboards, not in the code. Marked **Needs confirmation**. |
| Which SQL steps have been run on the live database | The repository holds the files, not the database state. Step 21 especially needs confirming. |
| Missing SQL step numbers 4, 5, 7 and 9 | Not in the repository. |
| Exact Row Level Security policy list for every table | Only the policies seen in the SQL files read for this document are described; the full set is in `supabase/*.sql`. Each table has policies; read the files for exact wording. |
| Page-level admin checks inside each payroll page | The pages were not each read line by line. |
| Vercel project settings (branch protection, preview deployments, domains) | Not visible in the code. Only the deployment list was observed. |
| Node.js version used | Not pinned in the repository (no `engines` field or `.nvmrc`). |
| Backups and monitoring | Nothing in the repository describes them. |
| Detail of every payroll component and adjustment screen | Covered in outline from the engine, settings SQL and run workflow; the screens were not each walked through. |
| Real performance, load and browser testing | No evidence in the repository. |
