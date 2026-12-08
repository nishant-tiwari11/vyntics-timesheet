-- STEP 56 – run once in Supabase → SQL Editor, after step 52. Safe to run again.
-- An employee can add a new project from the Work log page.
--   * The project goes in the "other" category and appears in everyone's list for logging time.
--   * The person who added it is put on it. An admin adds anyone else, renames or archives it from Admin -> Projects.
--   * Viewers and people who are not active cannot add one. Every addition is written to the audit log.

create or replace function public.project_add_own(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare n text := btrim(coalesce(p_name, '')); new_id uuid;
begin
  if not exists (select 1 from public.profiles where id = auth.uid() and status = 'active' and role <> 'viewer') then
    raise exception 'You cannot add a project.';
  end if;
  if n = '' then raise exception 'Enter the project''s name.'; end if;
  if char_length(n) > 60 then raise exception 'Keep the name to 60 characters or fewer.'; end if;
  if exists (select 1 from public.projects where lower(btrim(name)) = lower(n)) then
    raise exception 'A project called "%" already exists. If you cannot see it in the list, ask an admin to restore it.', n;
  end if;
  insert into public.projects (name, category, created_by) values (n, 'other', auth.uid()) returning id into new_id;
  insert into public.project_members (project_id, user_id) values (new_id, auth.uid()) on conflict do nothing;
  perform public.access_audit_write('project_added', n, 'other, from the work log');
  return new_id;
end $$;

revoke all on function public.project_add_own(text) from public, anon;
grant execute on function public.project_add_own(text) to authenticated;
notify pgrst, 'reload schema';
