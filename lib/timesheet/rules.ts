import { addDays, mondayOf } from "./dates";
import { lockedThroughDate } from "./settings";

// Shared by the server and the browser (no server-only code here).

// The timesheet is weekly, Monday to Sunday in office time (Asia/Kolkata). It locks every Monday at midnight (the end of Monday): from Tuesday 00:00 the
// week before can no longer be added to, changed or deleted by employees. Open are the current week (Monday up to
// today; never the future) and, on a Monday, the week just ended. An admin can also lock everything up to a date (Admin -> Settings), which closes an
// earlier part of the current week too. Admins can still correct any day.
// The same rules are in supabase/step57_monday_lock.sql, which is what really enforces them in the database.

/** The oldest date that can still be added or changed today: this week's Monday (on a Monday, last week's), or the day after an admin lock if that is later. */
export function earliestEditable(today: string): string {
  const monday = mondayOf(addDays(today, -1));
  const locked = lockedThroughDate();
  if (!locked) return monday;
  const after = addDays(locked, 1);
  return after > monday ? after : monday;
}

/** Is a log for this date locked (its week has ended, or an admin has locked up to or past it)? */
export const isLocked = (logDate: string, today: string) => logDate < earliestEditable(today);

/** The Monday after this date's week: it locks at the end of that day. */
export const lockDate = (logDate: string) => addDays(mondayOf(logDate), 7);

export const LOCKED_MESSAGE =
  "Timesheets lock every Monday at midnight, and an admin can lock earlier days too. Only the current week (and last week until Monday midnight), after any admin lock, can be added to or changed, so that day is locked. Ask an admin if it needs a correction.";

/** "Copy yesterday's entries" looks back this many days for entries to copy. That is only reading: the copies go to today. */
export const COPY_LOOKBACK_DAYS = 7;
