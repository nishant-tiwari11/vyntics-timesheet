-- STEP 52 – run once in Supabase → SQL Editor, after step 49. Safe to run again.
-- Who is on each project.
--   * An admin chooses the people for a project (when creating it, and later from its settings).
--   * Everyone except an admin sees a project, its pages and its ticket dashboard only when they are on it.
--   * A ticket that belongs to a project can only be assigned to someone on that project, and only people on it can raise a ticket for it.
--   * The "see and handle every non-restricted project ticket" rule of step 49 now applies only to the people on the project.
--     (A person who raised a ticket, is assigned to it or follows it still sees that one ticket, whatever happens to the membership.)
-- Existing projects start with every active person except admins and viewers, so nothing disappears when this is run;
-- an admin then takes people off from Admin -> Projects -> the project's settings.
-- Time logging is not changed: the projects people can log time against are still the whole active list.

create table if not exists public.project_members (
  project_id uuid not null references public.projects (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (project_id, user_id)
);
create index if not exists project_members_user_idx on public.project_members (user_id);

alter table public.project_members enable row level security;
revoke all on public.project_members from anon, authenticated;
grant select on public.project_members to authenticated;
drop policy if exists "project members: own or admin" on public.project_members;
create policy "project members: own or admin" on public.project_members for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
-- No insert, update or delete policy: only project_set_members() below changes it.

-- Everyone who works here today starts on every existing project (only when nothing has been set yet).
insert into public.project_members (project_id, user_id)
select p.id, u.id
from public.projects p
cross join public.profiles u
where u.status = 'active' and u.role not in ('admin', 'viewer')
  and not exists (select 1 from public.project_members)
on conflict do nothing;

-- Is this person on the project (by its name, any capitals)?
create or replace function public.project_is_member(p_user uuid, p_project text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.project_members m
    join public.projects p on p.id = m.project_id
    where m.user_id = p_user and lower(btrim(p.name)) = lower(btrim(coalesce(p_project, '')))
  )
$$;

-- The people on a project, for an admin or someone on it (used for the assign list on its tickets).
create or replace function public.project_people(p_project text) returns table (id uuid, name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null or not (public.is_admin() or public.project_is_member(auth.uid(), p_project)) then return; end if;
  return query
    select u.id, coalesce(nullif(btrim(u.full_name), ''), split_part(u.email, '@', 1))
    from public.project_members m
    join public.projects p on p.id = m.project_id
    join public.profiles u on u.id = m.user_id
    where lower(btrim(p.name)) = lower(btrim(coalesce(p_project, ''))) and u.status = 'active' and u.role <> 'viewer'
    order by 2
    limit 500;
end $$;

-- Admin: set the whole list of people on a project at once (anyone not in the list is taken off).
create or replace function public.project_set_members(p_id uuid, p_users uuid[]) returns integer
language plpgsql security definer set search_path = public as $$
declare
  pname text;
  n integer;
begin
  if not public.access_caller_ok() then raise exception 'Only an admin can do that.'; end if;
  select name into pname from public.projects where id = p_id;
  if pname is null then raise exception 'That project no longer exists.'; end if;
  delete from public.project_members where project_id = p_id and not (user_id = any (coalesce(p_users, '{}')));
  insert into public.project_members (project_id, user_id)
  select p_id, u.id from public.profiles u
  where u.id = any (coalesce(p_users, '{}')) and u.status = 'active' and u.role <> 'viewer'
  on conflict do nothing;
  select count(*) into n from public.project_members where project_id = p_id;
  perform public.access_audit_write('project_members_set', pname, n || case when n = 1 then ' person' else ' people' end || ' on the project');
  return n;
end $$;

-- Tickets: seeing and handling a project's (non-restricted) tickets needs a place on the project.
create or replace function public.ticket_can_see_as(p_user uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.tickets t
    join public.ticket_categories c on c.id = t.category_id
    join public.profiles u on u.id = p_user and u.status = 'active'
    where t.id = p_id and (
      t.raised_by = p_user
      or t.assignee_id = p_user
      or u.role = 'admin'
      or exists (select 1 from public.ticket_support s where s.user_id = p_user and s.department = t.department)
      or exists (select 1 from public.ticket_followers f where f.ticket_id = t.id and f.user_id = p_user)
      or (not c.sensitive and u.role = 'manager' and exists (select 1 from public.profiles r where r.id = t.raised_by and r.manager_id = p_user))
      or (t.project is not null and not c.sensitive and u.role <> 'viewer' and public.project_is_member(p_user, t.project))
    )
  )
$$;

create or replace function public.ticket_is_staff_as(p_user uuid, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.tickets t
    join public.ticket_categories c on c.id = t.category_id
    join public.profiles u on u.id = p_user and u.status = 'active'
    where t.id = p_id and (
      u.role = 'admin'
      or t.assignee_id = p_user
      or exists (select 1 from public.ticket_support s where s.user_id = p_user and s.department = t.department)
      or (not c.sensitive and u.role = 'manager' and exists (select 1 from public.profiles r where r.id = t.raised_by and r.manager_id = p_user))
      or (t.project is not null and not c.sensitive and u.role <> 'viewer' and public.project_is_member(p_user, t.project))
    )
  )
$$;

-- Tickets: only people on a project can raise a ticket for it, and only people on it can be assigned one.
create or replace function public.ticket_project_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.project is null then return new; end if;
  if auth.uid() is not null and not public.is_admin()
     and (tg_op = 'INSERT' or new.project is distinct from old.project)
     and not public.project_is_member(auth.uid(), new.project) then
    raise exception 'You are not on that project.';
  end if;
  if new.assignee_id is not null
     and (tg_op = 'INSERT' or new.assignee_id is distinct from old.assignee_id or new.project is distinct from old.project)
     and not public.project_is_member(new.assignee_id, new.project) then
    raise exception 'That person is not on this project. Add them to it from Admin -> Projects first.';
  end if;
  return new;
end $$;

drop trigger if exists tickets_project_guard on public.tickets;
create trigger tickets_project_guard before insert or update of project, assignee_id on public.tickets
  for each row execute function public.ticket_project_guard();

revoke all on function public.project_is_member(uuid, text), public.project_people(text), public.project_set_members(uuid, uuid[]),
  public.ticket_project_guard() from public, anon;
grant execute on function public.project_is_member(uuid, text), public.project_people(text), public.project_set_members(uuid, uuid[]) to authenticated;
notify pgrst, 'reload schema';
