-- STEP 57 – run once in Supabase → SQL Editor, after step 32. Safe to run again.
-- Each week now locks at the end of the following Monday (office time), not on Sunday night.
-- portal_today() - 1 is yesterday, so on a Monday last week is still open. The admin lock stays as it is.

drop policy if exists "logs: insert own this week" on public.work_logs;
create policy "logs: insert own this week" on public.work_logs
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and log_date between date_trunc('week', public.portal_today() - 1)::date and public.portal_today()
    and log_date > coalesce((select locked_through from public.app_settings where id), date '0001-01-01')
  );

drop policy if exists "logs: delete own pending this week" on public.work_logs;
create policy "logs: delete own pending this week" on public.work_logs
  for delete to authenticated
  using (
    user_id = auth.uid() and status = 'pending'
    and log_date >= date_trunc('week', public.portal_today() - 1)::date
    and log_date > coalesce((select locked_through from public.app_settings where id), date '0001-01-01')
  );

drop policy if exists "logs: update own pending this week" on public.work_logs;
create policy "logs: update own pending this week" on public.work_logs
  for update to authenticated
  using (
    user_id = auth.uid() and status = 'pending'
    and log_date >= date_trunc('week', public.portal_today() - 1)::date
    and log_date > coalesce((select locked_through from public.app_settings where id), date '0001-01-01')
  )
  with check (
    user_id = auth.uid() and status = 'pending'
    and log_date between date_trunc('week', public.portal_today() - 1)::date and public.portal_today()
    and log_date > coalesce((select locked_through from public.app_settings where id), date '0001-01-01')
  );

notify pgrst, 'reload schema';
