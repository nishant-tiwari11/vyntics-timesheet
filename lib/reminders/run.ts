import "server-only";
import { ChatError, chatConfigured, sendChat, sendChatText, type ChatCard } from "@/lib/google-chat";
import { addDays, formatTime, formatYmd, mondayOf, todayInOffice } from "@/lib/timesheet/dates";
import { logError } from "@/lib/timesheet/log";
import {
  approvalsText,
  forgotDutyText,
  hoursText,
  nowInOffice,
  pickReminderRecipients,
  renderTemplate,
  sentToday,
  timeReached,
  weekSummaryText,
  type Person,
} from "./core";
import {
  createCronDb,
  dutyForgotten,
  hoursBetween,
  leaveToday,
  loadContext,
  pendingApprovals,
  sentLike,
  stampPerson,
  toSettings,
  writeAudit,
  type CronDb,
  type PersonRow,
} from "./data";

export type Job = "reminder" | "summary" | "approvals" | "duty" | "threads";
export type RunResult = { job: Job; skipped?: string; considered: number; sent: number; failed: number };

type Db = CronDb;

/** Monday = 1 ... Sunday = 7, for a YYYY-MM-DD date. */
const isoDay = (ymd: string) => ((new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** The link to the portal, or null when the server doesn't know its own address (the message is then sent without a button). */
function portalUrl(path: string): string | undefined {
  const base = process.env.PORTAL_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return base ? `${base.replace(/\/+$/, "")}${path}` : undefined;
}

async function audit(db: Db, action: "chat_reminder_sent" | "chat_reminder_failed", email: string, detail: string) {
  try {
    await writeAudit(db, action, email, detail.slice(0, 300));
  } catch (e) {
    logError("reminders: audit", e);
  }
}

type Row = Person & { fullName: string; managerId: string | null; reminded: string | null; summarised: string | null; digested: string | null };

/** The name of a person's own thread in the Chat space: all their reminders go into it. */
const threadOf = (userId: string) => `timesheet2-${userId}`;

/**
 * One person's Google account ID, which is also their Google Chat user ID (read from their sign-in record; people who signed in
 * another way simply have none). Each person is looked up on their own: listing everyone at once fails for the whole list if a
 * single disabled account can't be read, and then nobody is tagged. Without an ID the card still goes out, naming the person.
 */
function googleId(sub: Map<string, string | null>, userId: string): string | undefined {
  const s = String(sub.get(userId) ?? "");
  return /^\d{5,30}$/.test(s) ? s : undefined;
}

function toPeople(data: PersonRow[]): Row[] {
  return data.map((p) => ({
    id: p.id as string,
    name: ((p.full_name as string | null)?.trim() || (p.email as string).split("@")[0]).split(" ")[0],
    email: ((p.work_email as string | null) || (p.email as string) || "").trim().toLowerCase(),
    fullName: (p.full_name as string | null)?.trim() || (p.email as string).split("@")[0],
    role: p.role as string,
    optedIn: p.chat_reminders !== false,
    lastSentAt: null,
    managerId: (p.manager_id as string | null) ?? null,
    reminded: (p.last_reminded_at as string | null) ?? null,
    summarised: (p.last_summary_at as string | null) ?? null,
    digested: (p.last_digest_at as string | null) ?? null,
  }));
}

/** The working-day rules for a day. isOff means "not a working day". */
function dayContext(c: { app: { daily_target_hours: number | null; weekly_off_days: number[] | null } | null; holiday: boolean }, today: string) {
  const off: number[] = c.app?.weekly_off_days ?? [6, 7];
  const target = Number(c.app?.daily_target_hours ?? 8);
  const isOff = off.includes(isoDay(today)) || c.holiday;
  return { off, target, isOff };
}

async function stamp(db: Db, id: string, column: "last_reminded_at" | "last_summary_at" | "last_digest_at") {
  try {
    await stampPerson(db, id, column);
  } catch (e) {
    logError("reminders: stamp", e);
  }
}

/** Who already has a personal thread in the space (a "Thread started" note in the audit log), so the heading is posted only once. */
const THREAD_NOTE = "Thread started (v2)";
const WELCOME_NOTE = "Thread welcome (v2)";
const marksOf = (marks: Record<string, string[]>, note: string): Set<string> => new Set((marks[note] ?? []).map(String));

/**
 * Send one message into the person's own thread; a failure is recorded and never stops the others. The first time someone gets a
 * message, their thread is started with a heading ("ASHA - TIMESHEET UPDATES") and their message goes in as a reply to it.
 * `column` is the profile stamp that says "sent today"; null for a message that must not use up another message's slot.
 */
async function deliver(
  db: Db,
  threads: Set<string>,
  who: { id: string; email: string; name: string },
  kind: string,
  card: ChatCard,
  column: "last_reminded_at" | "last_summary_at" | "last_digest_at" | null,
) {
  try {
    if (card.threadKey && !threads.has(who.email)) {
      await sendChatText(`${who.name.toUpperCase()} - TIMESHEET UPDATES`, card.threadKey);
      await new Promise((r) => setTimeout(r, 1100));
      await audit(db, "chat_reminder_sent", who.email, THREAD_NOTE);
      threads.add(who.email);
    }
    await sendChat(card);
    // Google Chat allows about one message a second into a space.
    await new Promise((r) => setTimeout(r, 1100));
    if (column) await stamp(db, who.id, column);
    await audit(db, "chat_reminder_sent", who.email, kind);
    return true;
  } catch (e) {
    const why = e instanceof ChatError ? e.message : "Unexpected error.";
    if (!(e instanceof ChatError)) logError("reminders: send", e);
    await audit(db, "chat_reminder_failed", who.email, `${kind}: ${why}`);
    return false;
  }
}

/** `onlyEmail` (the threads job only): start the thread for that one person. */
export async function runJob(job: Job, now: Date = new Date(), onlyEmail?: string): Promise<RunResult> {
  const result: RunResult = { job, considered: 0, sent: 0, failed: 0 };
  const skip = (why: string): RunResult => ({ ...result, skipped: why });
  if (!chatConfigured()) return skip("Google Chat isn't set up (GOOGLE_CHAT_WEBHOOK_URL).");

  const db = createCronDb();
  const today = todayInOffice();
  const ctx = await loadContext(db, today, [THREAD_NOTE, WELCOME_NOTE]);
  const settings = toSettings(ctx);
  if (!settings.enabled) return skip("Reminders are turned off.");
  const people = toPeople(ctx.people);
  const subs = new Map(ctx.people.map((p) => [p.id, p.google_sub]));

  // Start a personal thread for every employee and manager who doesn't have one yet. Safe to run again: it only adds the missing ones.
  if (job === "threads") {
    const everyone = people;
    const threads = marksOf(ctx.marks, THREAD_NOTE);
    const welcomed = marksOf(ctx.marks, WELCOME_NOTE);
    const link = portalUrl("/timesheet/dashboard");
    const missing = everyone.filter((p) => p.role !== "viewer" && p.optedIn && p.email && (!onlyEmail || p.email === onlyEmail.trim().toLowerCase()) && (!threads.has(p.email) || !welcomed.has(p.email)));
    result.considered = missing.length;
    for (const p of missing) {
      try {
        if (!threads.has(p.email)) {
          await sendChatText(`${p.name.toUpperCase()} - TIMESHEET UPDATES`, threadOf(p.id));
          await new Promise((r) => setTimeout(r, 1100));
          await audit(db, "chat_reminder_sent", p.email, THREAD_NOTE);
          threads.add(p.email);
        }
        // A first reply, tagged, so the thread shows "1 reply", is easy to open, and the person knows it is theirs.
        if (!welcomed.has(p.email)) {
          await sendChat({
            title: "Your timesheet thread",
            subtitle: p.fullName,
            mention: googleId(subs, p.id),
            threadKey: threadOf(p.id),
            text: `Hi ${p.name}, this is your personal timesheet thread. Your reminders will appear here, and you can reply here too.`,
            link: link ? { url: link, label: "Open my timesheet" } : undefined,
          });
          await new Promise((r) => setTimeout(r, 1100));
          await audit(db, "chat_reminder_sent", p.email, WELCOME_NOTE);
        }
        result.sent++;
      } catch (e) {
        if (!(e instanceof ChatError)) logError("reminders: thread", e);
        await audit(db, "chat_reminder_failed", p.email, `${THREAD_NOTE}: ${e instanceof ChatError ? e.message : "Unexpected error."}`);
        result.failed++;
      }
    }
    return result;
  }

  const day = dayContext(ctx, today);
  if (day.isOff) return skip("Today is a weekly off or a holiday.");
  const threads = marksOf(ctx.marks, THREAD_NOTE);

  if (job === "reminder") {
    if (!timeReached(nowInOffice(now), settings.reminderTime)) return skip(`Before the reminder time (${settings.reminderTime}).`);
    const [leave, logs] = await Promise.all([leaveToday(db, today), hoursBetween(db, today, today)]);
    const hoursById = new Map<string, number>();
    for (const l of logs) hoursById.set(l.user_id, (hoursById.get(l.user_id) ?? 0) + Number(l.hours ?? 0));
    const recipients = pickReminderRecipients({
      people: people.map((p) => ({ ...p, lastSentAt: p.reminded })),
      hoursById,
      onLeave: new Set(leave),
      target: day.target,
      today,
    });
    result.considered = recipients.length;
    const link = portalUrl("/timesheet/dashboard");
    for (const { person, hours } of recipients) {
      const text = renderTemplate(settings.template, { name: person.name, hours, target: day.target });
      const card: ChatCard = {
        title: "Timesheet reminder",
        subtitle: (person as Row).fullName,
        mention: googleId(subs, person.id),
        threadKey: threadOf(person.id),
        fact: { label: "Logged today", value: `<b>${hoursText(hours)}</b> of ${hoursText(day.target)}`, icon: "CLOCK" },
        text,
        link: link ? { url: link, label: "Add time log" } : undefined,
      };
      if (await deliver(db, threads, person, `Daily reminder (${Math.round(hours * 100) / 100}h logged)`, card, "last_reminded_at")) result.sent++;
      else result.failed++;
    }
    return result;
  }

  if (job === "summary") {
    if (isoDay(today) !== 5) return skip("The weekly summary is sent on Fridays.");
    if (!settings.weeklySummary) return skip("The Friday summary is turned off.");
    const monday = mondayOf(today);
    const weekTarget = day.target * Array.from({ length: 7 }, (_, i) => i + 1).filter((d) => !day.off.includes(d)).length;
    const logs = await hoursBetween(db, monday, addDays(monday, 6));
    const hoursById = new Map<string, number>();
    for (const l of logs) hoursById.set(l.user_id, (hoursById.get(l.user_id) ?? 0) + Number(l.hours ?? 0));
    const recipients = people.filter((p) => p.role !== "viewer" && p.optedIn && p.email && !sentToday(p.summarised, today));
    result.considered = recipients.length;
    const link = portalUrl("/timesheet/worklog");
    for (const p of recipients) {
      const hours = Math.round((hoursById.get(p.id) ?? 0) * 100) / 100;
      const card: ChatCard = {
        title: "Your week in review",
        subtitle: p.fullName,
        mention: googleId(subs, p.id),
        threadKey: threadOf(p.id),
        fact: { label: "Logged this week", value: `<b>${hoursText(hours)}</b> of ${hoursText(weekTarget)}`, icon: "STAR" },
        text: weekSummaryText(p.name, hours, weekTarget),
        link: link ? { url: link, label: "Open my time logs" } : undefined,
      };
      if (await deliver(db, threads, p, `Weekly summary (${hours}h of ${weekTarget}h)`, card, "last_summary_at")) result.sent++;
      else result.failed++;
    }
    return result;
  }

  if (job === "duty") {
    // People who went on duty and never went off, in the last three days, who haven't logged that day. One message per forgotten
    // day, however many times the job runs: the message is recorded in the audit log and looked up before sending.
    const duty = await dutyForgotten(db, addDays(today, -3), today);
    type Forgot = { id: string; user_id: string; duty_date: string; started_at: string };
    const latest = new Map<string, Forgot>();
    for (const d of duty as Forgot[]) if (!latest.has(d.user_id)) latest.set(d.user_id, d);
    if (latest.size === 0) return result;

    const dutyDates = [...latest.values()].map((d) => d.duty_date).sort();
    const [logs, sent] = await Promise.all([hoursBetween(db, dutyDates[0], dutyDates[dutyDates.length - 1], [...latest.keys()]), sentLike(db, "Forgot to go off duty%")]);
    const logged = new Set(logs.map((l) => `${l.user_id}|${l.log_date}`));
    const told = new Set(sent.map((a) => `${a.target}|${a.detail}`));
    const byId = new Map(people.map((p) => [p.id, p]));
    const link = portalUrl("/timesheet/dashboard");
    for (const d of latest.values()) {
      const p = byId.get(d.user_id);
      if (!p || p.role === "viewer" || !p.optedIn || !p.email || logged.has(`${d.user_id}|${d.duty_date}`)) continue;
      const kind = `Forgot to go off duty (${d.id})`;
      if (told.has(`${p.email}|${kind}`)) continue;
      result.considered++;
      const dateLabel = formatYmd(d.duty_date, { weekday: "short", day: "numeric", month: "short" });
      const start = formatTime(d.started_at);
      const card: ChatCard = {
        title: "You didn't go off duty",
        subtitle: p.fullName,
        mention: googleId(subs, p.id),
        threadKey: threadOf(p.id),
        fact: { label: "Duty started", value: `<b>${dateLabel}</b> at ${start}`, icon: "CLOCK" },
        text: forgotDutyText(p.name, dateLabel, start),
        link: link ? { url: link, label: "Add time log" } : undefined,
      };
      if (await deliver(db, threads, p, kind, card, null)) result.sent++;
      else result.failed++;
    }
    return result;
  }

  // approvals
  if (!settings.approvalDigest) return skip("Approval messages are turned off.");
  const pending = await pendingApprovals(db);
  const reqs = { data: pending.requests.map((user_id) => ({ user_id })) };
  const comp = { data: pending.comp.map((user_id) => ({ user_id })) };
  const owner = new Map(people.map((p) => [p.id, p]));
  const recipients = people.filter((p) => (p.role === "admin" || p.role === "manager") && p.optedIn && p.email && !sentToday(p.digested, today));
  result.considered = recipients.length;
  for (const p of recipients) {
    // An admin decides everything except their own; a manager decides for the people who report to them.
    const mine = (rows: { user_id: unknown }[]) => rows.filter((r) => owner.has(r.user_id as string) && r.user_id !== p.id && (p.role === "admin" || owner.get(r.user_id as string)?.managerId === p.id)).length;
    // Time logs are not approved one by one (the admin looks at them at the end of the month), so they are not counted here.
    const counts = { requests: mine(reqs.data), logs: 0, compOff: mine(comp.data) };
    if (counts.requests + counts.logs + counts.compOff === 0) continue;
    const link = portalUrl(p.role === "admin" ? "/timesheet/admin" : "/timesheet/team");
    const total = counts.requests + counts.logs + counts.compOff;
    const card: ChatCard = {
      title: "Approvals waiting",
      subtitle: p.fullName,
      threadKey: threadOf(p.id),
      fact: { label: "Waiting for your decision", value: `<b>${total}</b> item${total === 1 ? "" : "s"}`, icon: "DESCRIPTION" },
      text: approvalsText(p.name, counts),
      link: link ? { url: link, label: "Review" } : undefined,
    };
    if (await deliver(db, threads, p, `Pending approvals (${total})`, card, "last_digest_at")) result.sent++;
    else result.failed++;
  }
  return result;
}
