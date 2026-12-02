import "server-only";
import { createClient } from "@supabase/supabase-js";
import { DEFAULT_CHAT_SETTINGS, type ChatSettings } from "./core";

// What the reminder jobs read and write. They run on a schedule with nobody signed in, so they cannot use a person's access.
// Instead of a key that skips every rule, they call a few narrow database functions (supabase/step54_no_service_key.sql) and prove
// who they are with the job's secret (CRON_SECRET). The database keeps only a hash of that secret and refuses anything else.

export const WRITE_FAILED = "Couldn't read the data needed for reminders. Has supabase/step54_no_service_key.sql been run, and is CRON_SECRET set?";

export type CronDb = {
  call: <T>(fn: string, args: Record<string, unknown>) => Promise<T>;
};

/** A connection that sends the job's secret with every call. Throws when the secret or the database address is missing. */
export function createCronDb(): CronDb {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.CRON_SECRET;
  if (!url || !key || !secret) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY or CRON_SECRET.");
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  return {
    async call<T>(fn: string, args: Record<string, unknown>): Promise<T> {
      const { data, error } = await client.rpc(fn as never, { p_secret: secret, ...args } as never);
      if (error) throw new Error(WRITE_FAILED);
      return data as T;
    },
  };
}

export type PersonRow = {
  id: string;
  full_name: string | null;
  email: string;
  work_email: string | null;
  role: string;
  chat_reminders: boolean | null;
  last_reminded_at: string | null;
  last_summary_at: string | null;
  last_digest_at: string | null;
  manager_id: string | null;
  google_sub: string | null;
};

export type Context = {
  settings: { enabled: boolean; reminder_time: string; template: string; weekly_summary: boolean; approval_digest: boolean } | null;
  app: { daily_target_hours: number | null; weekly_off_days: number[] | null } | null;
  holiday: boolean;
  people: PersonRow[];
  marks: Record<string, string[]>;
};

export const loadContext = (db: CronDb, today: string, notes: string[]) => db.call<Context>("cron_context", { p_today: today, p_notes: notes });

export const toSettings = (c: Context): ChatSettings =>
  c.settings
    ? { enabled: c.settings.enabled, reminderTime: c.settings.reminder_time, template: c.settings.template, weeklySummary: c.settings.weekly_summary, approvalDigest: c.settings.approval_digest }
    : DEFAULT_CHAT_SETTINGS;

export const leaveToday = (db: CronDb, today: string) => db.call<string[]>("cron_leave_today", { p_today: today });
export const hoursBetween = (db: CronDb, from: string, to: string, users: string[] | null = null) =>
  db.call<{ user_id: string; log_date: string; hours: number | null }[]>("cron_hours", { p_from: from, p_to: to, p_users: users });
export const dutyForgotten = (db: CronDb, from: string, before: string) =>
  db.call<{ id: string; user_id: string; duty_date: string; started_at: string }[]>("cron_duty", { p_from: from, p_before: before });
export const sentLike = (db: CronDb, like: string) => db.call<{ target: string; detail: string }[]>("cron_sent_like", { p_like: like });
export const pendingApprovals = (db: CronDb) => db.call<{ requests: string[]; comp: string[] }>("cron_pending", {});
export const writeAudit = (db: CronDb, action: "chat_reminder_sent" | "chat_reminder_failed", target: string, detail: string) =>
  db.call<null>("cron_audit", { p_action: action, p_target: target, p_detail: detail });
export const stampPerson = (db: CronDb, id: string, column: "last_reminded_at" | "last_summary_at" | "last_digest_at") => db.call<null>("cron_stamp", { p_id: id, p_column: column });
