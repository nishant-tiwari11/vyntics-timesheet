-- STEP 53 – run once in Supabase → SQL Editor, after step 52. Safe to run again.
-- A ticket can be assigned to more than one person.
--   * public.ticket_assignees holds every person a ticket is assigned to. tickets.assignee_id stays as the first of them (the "lead"),
--     so everything that already reads it keeps working.
--   * Every assignee can see and handle the ticket (move it, comment, resolve), exactly like a single assignee could.
--   * ticket_set_assignees() sets the whole list at once. On a project ticket every person must be on the project (step 52).
--   * ticket_assign(ticket, person) still works: it sets the list to just that one person (or empty).
-- Existing assignments are copied into the new table.

create table if not exists public.ticket_assignees (
  ticket_id uuid not null references public.tickets (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  added_by uuid default auth.uid() references public.profiles (id) on delete set null,
  added_at timestamptz not null default now(),
  primary key (ticket_id, user_id)
);
create index if not exists ticket_assignees_user_idx on public.ticket_assignees (user_id);

insert into public.ticket_assignees (ticket_id, user_id)
select id, assignee_id from public.tickets where assignee_id is not null
on conflict do nothing;

alter table public.ticket_assignees enable row level security;
revoke all on public.ticket_assignees from anon, authenticated;
grant select on public.ticket_assignees to authenticated;
drop policy if exists "ticket assignees: see with the ticket" on public.ticket_assignees;
create policy "ticket assignees: see with the ticket" on public.ticket_assignees for select to authenticated
  using (public.ticket_can_see(ticket_id));
-- No insert, update or delete policy: only ticket_set_assignees() changes it.

-- Seeing and handling: an assignee is anyone in the list (or the lead).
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
      or exists (select 1 from public.ticket_assignees a where a.ticket_id = t.id and a.user_id = p_user)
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
      or exists (select 1 from public.ticket_assignees a where a.ticket_id = t.id and a.user_id = p_user)
      or exists (select 1 from public.ticket_support s where s.user_id = p_user and s.department = t.department)
      or (not c.sensitive and u.role = 'manager' and exists (select 1 from public.profiles r where r.id = t.raised_by and r.manager_id = p_user))
      or (t.project is not null and not c.sensitive and u.role <> 'viewer' and public.project_is_member(p_user, t.project))
    )
  )
$$;

-- "Tell the raiser, the assignees and the followers": the assignees are now all of them.
create or replace function public.ticket_tell_all(p_ticket uuid, p_title text, p_body text, p_event text) returns void
language plpgsql security definer set search_path = public as $$
declare t public.tickets; f uuid;
begin
  select * into t from public.tickets where id = p_ticket;
  if t.id is null then return; end if;
  perform public.ticket_tell(p_ticket, t.raised_by, p_title, p_body, p_event);
  for f in
    select u from (
      select assignee_id as u from public.tickets where id = p_ticket
      union select user_id from public.ticket_assignees where ticket_id = p_ticket
      union select user_id from public.ticket_followers where ticket_id = p_ticket
    ) x
    where u is not null and u is distinct from t.raised_by
  loop
    perform public.ticket_tell(p_ticket, f, p_title, p_body, p_event);
  end loop;
end $$;

-- Set the whole list of people a ticket is assigned to (the first one is the lead). An empty list takes the assignment off.
create or replace function public.ticket_set_assignees(p_id uuid, p_users uuid[]) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  t public.tickets;
  want uuid[] := '{}';
  u uuid;
  who public.profiles;
  had uuid[];
  lead uuid;
  names text;
  added uuid;
begin
  select * into me from public.profiles where id = auth.uid() and status = 'active' and role <> 'viewer';
  if me.id is null then raise exception 'You can''t change tickets.'; end if;
  select * into t from public.tickets where id = p_id for update;
  if t.id is null or not public.ticket_can_see(p_id) then raise exception 'That ticket could not be found.'; end if;
  if not public.ticket_is_staff(p_id) then raise exception 'Only the people handling this ticket can assign it.'; end if;
  if t.status = 'closed' then raise exception 'Reopen the ticket before assigning it.'; end if;

  -- The list without repeats, in the order given.
  foreach u in array coalesce(p_users, '{}') loop
    if u is not null and not (u = any (want)) then want := want || u; end if;
  end loop;
  if cardinality(want) > 20 then raise exception 'Assign a ticket to 20 people or fewer.'; end if;
  foreach u in array want loop
    select * into who from public.profiles where id = u and status = 'active' and role <> 'viewer';
    if who.id is null then raise exception 'Choose active people.'; end if;
    if t.project is not null and not public.project_is_member(u, t.project) then
      raise exception '% is not on this project. Add them to it from Admin -> Projects first.', coalesce(nullif(btrim(who.full_name), ''), who.email);
    end if;
  end loop;

  select coalesce(array_agg(user_id), '{}') into had from public.ticket_assignees where ticket_id = p_id;
  if t.assignee_id is not null and not (t.assignee_id = any (had)) then had := had || t.assignee_id; end if;
  lead := case when cardinality(want) > 0 then want[1] else null end;
  if had @> want and want @> had and lead is not distinct from t.assignee_id then return; end if;

  delete from public.ticket_assignees where ticket_id = p_id and not (user_id = any (want));
  foreach u in array want loop
    insert into public.ticket_assignees (ticket_id, user_id) values (p_id, u) on conflict do nothing;
    insert into public.ticket_followers (ticket_id, user_id) values (p_id, u) on conflict do nothing;
  end loop;
  update public.tickets set assignee_id = lead, updated_at = now(),
    status = case when lead is not null and status in ('open', 'reopened') then 'assigned' when lead is null and status = 'assigned' then 'open' else status end
  where id = p_id;

  if t.status in ('open', 'reopened') and lead is not null then
    insert into public.ticket_status_history (ticket_id, from_status, to_status, actor_id) values (p_id, t.status, 'assigned', me.id);
  elsif t.status = 'assigned' and lead is null then
    insert into public.ticket_status_history (ticket_id, from_status, to_status, actor_id) values (p_id, 'assigned', 'open', me.id);
  end if;

  select string_agg(coalesce(nullif(btrim(p.full_name), ''), p.email), ', ' order by array_position(want, p.id)) into names from public.profiles p where p.id = any (want);
  perform public.ticket_log(p_id, 'assigned', coalesce('to ' || names, 'unassigned'));
  -- Only the people who are new on it are told.
  foreach added in array want loop
    if not (added = any (had)) then
      perform public.ticket_tell(p_id, added, 'Ticket assigned to you', 'TCK-' || lpad(t.number::text, 5, '0') || ': ' || t.subject, 'assign');
    end if;
  end loop;
  if cardinality(want) > 0 then
    perform public.ticket_tell(p_id, t.raised_by, 'Your ticket was assigned', 'TCK-' || lpad(t.number::text, 5, '0') || ': ' || t.subject, 'assigned-raiser');
  end if;
end $$;

-- The one-person version still works, and now replaces the whole list with that person.
create or replace function public.ticket_assign(p_id uuid, p_assignee uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform public.ticket_set_assignees(p_id, case when p_assignee is null then '{}'::uuid[] else array[p_assignee] end);
end $$;

revoke all on function public.ticket_set_assignees(uuid, uuid[]) from public, anon;
grant execute on function public.ticket_set_assignees(uuid, uuid[]) to authenticated;

notify pgrst, 'reload schema';
