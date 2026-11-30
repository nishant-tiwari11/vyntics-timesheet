-- Delete a draft payroll run for good, including the earlier payslips a reopened run keeps as history.
-- Only an admin, and only while the run is a draft (a finalized or paid run can't be deleted, it has to be reopened first).
-- The payslips' queries go with them; expense claims in the run are simply released (their link is set to null).
create or replace function public.payroll_delete_run(p_run uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  r public.payroll_runs;
begin
  if not public.is_admin() then raise exception 'Only an admin can do that.'; end if;
  select * into r from public.payroll_runs where id = p_run for update;
  if r.id is null then raise exception 'That payroll run no longer exists.'; end if;
  if r.status <> 'draft' then raise exception 'Only a draft run can be deleted.'; end if;
  delete from public.payslips where run_id = p_run;
  delete from public.payroll_runs where id = p_run;
  perform public.payroll_audit_write('run_deleted', 'payroll_run', p_run::text, 'Deleted a draft run for good');
end $$;

revoke all on function public.payroll_delete_run(uuid) from public, anon;
grant execute on function public.payroll_delete_run(uuid) to authenticated;
