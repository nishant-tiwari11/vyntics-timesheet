-- STEP 54 – run once in Supabase → SQL Editor, after step 53. Safe to run again.
-- The app no longer needs the "service role" key (the one that skips every rule). The three jobs that used it now work like this:
--   * Chat reminders (a scheduled job, nobody signed in): they call the small functions below with the job's secret (CRON_SECRET).
--     Each function does one narrow thing (read what the reminder needs, record that a message was sent, stamp "sent today").
--     The database stores only a hash of the secret, and a function refuses to do anything for a wrong or missing secret.
--   * Offer letters: any signed-in person may read the three pictures drawn on a letter (logo, signature, seal).
--   * Bulk import of time logs: the admin's own sign-in writes the audit entry through work_logs_import_audit().
--
-- AFTER running this, set the secret once (replace the text with the same value as CRON_SECRET in Vercel):
--   update public.cron_secret set hash = encode(sha256(convert_to('PUT-THE-CRON-SECRET-HERE', 'UTF8')), 'hex');

create table if not exists public.cron_secret (
  id boolean primary key default true check (id),
  hash text
);
insert into public.cron_secret (id) values (true) on conflict do nothing;
alter table public.cron_secret enable row level security;
revoke all on public.cron_secret from anon, authenticated;
-- No policy: nobody reads or writes it through the API. It is changed only from the SQL editor.

create or replace function public.cron_ok(p_secret text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.cron_secret
    where hash is not null and hash = encode(sha256(convert_to(coalesce(p_secret, ''), 'UTF8')), 'hex')
  )
$$;
revoke all on function public.cron_ok(text) from public, anon, authenticated;

-- Everything a reminder run needs that is the same for each person: the settings, the working-day rules, whether today is a
-- holiday, every active person (with the Google account id used to tag them), and who already has a thread / welcome message.
create or replace function public.cron_context(p_secret text, p_today date, p_notes text[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'settings', (select to_jsonb(c) from (select enabled, reminder_time, template, weekly_summary, approval_digest from public.chat_settings where id) c),
    'app', (select to_jsonb(a) from (select daily_target_hours, weekly_off_days from public.app_settings where id) a),
    'holiday', exists (select 1 from public.holidays where holiday_date = p_today and type in ('public', 'festival')),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'full_name', p.full_name, 'email', p.email, 'work_email', p.work_email, 'role', p.role,
        'chat_reminders', p.chat_reminders, 'last_reminded_at', p.last_reminded_at, 'last_summary_at', p.last_summary_at,
        'last_digest_at', p.last_digest_at, 'manager_id', p.manager_id,
        'google_sub', (select coalesce(i.identity_data ->> 'sub', i.provider_id) from auth.identities i where i.user_id = p.id and i.provider = 'google' limit 1)
      ))
      from public.profiles p where p.status = 'active'
    ), '[]'::jsonb),
    'marks', coalesce((
      select jsonb_object_agg(x.note, x.emails)
      from (
        select n as note, coalesce(jsonb_agg(distinct a.target) filter (where a.target is not null), '[]'::jsonb) as emails
        from unnest(coalesce(p_notes, '{}')) n
        left join public.access_audit a on a.action = 'chat_reminder_sent' and a.detail = n
        group by n
      ) x
    ), '{}'::jsonb)
  );
end $$;

-- The people on approved leave on a day.
create or replace function public.cron_leave_today(p_secret text, p_today date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return coalesce((select jsonb_agg(user_id) from public.requests where status = 'approved' and type = 'leave' and from_date <= p_today and to_date >= p_today), '[]'::jsonb);
end $$;

-- Hours logged (not rejected) between two days, for everyone or for the people given.
create or replace function public.cron_hours(p_secret text, p_from date, p_to date, p_users uuid[]) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('user_id', w.user_id, 'log_date', w.log_date, 'hours', w.hours))
    from public.work_logs w
    where w.log_date >= p_from and w.log_date <= p_to and w.status <> 'rejected' and (p_users is null or w.user_id = any (p_users))
  ), '[]'::jsonb);
end $$;

-- Duty that was started and never ended (or was closed automatically) in a range of days.
create or replace function public.cron_duty(p_secret text, p_from date, p_before date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', d.id, 'user_id', d.user_id, 'duty_date', d.duty_date, 'started_at', d.started_at) order by d.started_at desc)
    from (select * from public.duty_logs where duty_date >= p_from and duty_date < p_before and (ended_at is null or auto_closed) order by started_at desc limit 500) d
  ), '[]'::jsonb);
end $$;

-- Reminder messages already sent whose note starts with the given text (so a "forgot duty" message goes out once).
create or replace function public.cron_sent_like(p_secret text, p_like text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('target', a.target, 'detail', a.detail)) from (select target, detail from public.access_audit where action = 'chat_reminder_sent' and detail like p_like limit 5000) a), '[]'::jsonb);
end $$;

-- Who has something waiting for approval: leave and similar requests, and comp-off requests.
create or replace function public.cron_pending(p_secret text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  return jsonb_build_object(
    'requests', coalesce((select jsonb_agg(user_id) from public.requests where status = 'pending'), '[]'::jsonb),
    'comp', coalesce((select jsonb_agg(user_id) from public.comp_off_requests where status = 'pending' or needs_reapproval), '[]'::jsonb)
  );
end $$;

-- Record that a reminder was sent (or failed). Only these two kinds can be written.
create or replace function public.cron_audit(p_secret text, p_action text, p_target text, p_detail text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  if p_action not in ('chat_reminder_sent', 'chat_reminder_failed') then raise exception 'Not allowed.'; end if;
  insert into public.access_audit (actor_id, actor_email, action, target, detail) values (null, 'system', p_action, left(coalesce(p_target, ''), 200), left(coalesce(p_detail, ''), 300));
end $$;

-- Stamp "reminded / summarised / digested" for one person.
create or replace function public.cron_stamp(p_secret text, p_id uuid, p_column text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.cron_ok(p_secret) then raise exception 'Not allowed.'; end if;
  if p_column not in ('last_reminded_at', 'last_summary_at', 'last_digest_at') then raise exception 'Not allowed.'; end if;
  execute format('update public.profiles set %I = now() where id = $1', p_column) using p_id;
end $$;

revoke all on function public.cron_context(text, date, text[]), public.cron_leave_today(text, date), public.cron_hours(text, date, date, uuid[]),
  public.cron_duty(text, date, date), public.cron_sent_like(text, text), public.cron_pending(text), public.cron_audit(text, text, text, text),
  public.cron_stamp(text, uuid, text) from public;
grant execute on function public.cron_context(text, date, text[]), public.cron_leave_today(text, date), public.cron_hours(text, date, date, uuid[]),
  public.cron_duty(text, date, date), public.cron_sent_like(text, text), public.cron_pending(text), public.cron_audit(text, text, text, text),
  public.cron_stamp(text, uuid, text) to anon, authenticated;

-- Offer letters: the three pictures drawn on a letter can be read by any signed-in person (an employee's own letter shows them).
drop policy if exists "documents bucket: letter pictures for signed-in people" on storage.objects;
create policy "documents bucket: letter pictures for signed-in people" on storage.objects
  for select to authenticated
  using (bucket_id = 'documents' and name in ('templates/logo.png', 'templates/signature.png', 'templates/seal.png'));

-- Bulk import of time logs: the admin's own sign-in records it in the audit log.
create or replace function public.work_logs_import_audit(p_target text, p_detail text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.'; end if;
  perform public.access_audit_write('work_logs_imported', left(coalesce(p_target, ''), 200), left(coalesce(p_detail, ''), 300));
end $$;
revoke all on function public.work_logs_import_audit(text, text) from public, anon;
grant execute on function public.work_logs_import_audit(text, text) to authenticated;

notify pgrst, 'reload schema';
