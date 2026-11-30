-- STEP 49 – run once in Supabase → SQL Editor, after step 45. Safe to run again.
-- Tickets about a project are open to everyone who works in the portal, except the restricted ones:
--   * Every active person except a viewer can SEE and HANDLE (move, assign, set priority and deadline, add subtasks and followers)
--     a ticket that has a project and whose category is not restricted.
--   * Restricted categories (HR requests, payroll and finance by default) are unchanged: only the person who raised the ticket, the
--     assignee, followers, the department's support staff and admins see them (and a manager sees them only if not restricted).
--   * Tickets without a project are unchanged too.
-- This is what lets any employee drag any card on a project's ticket dashboard. The workflow rules still apply to every move
-- (allowed steps, resolution notes, history, notifications), and only the person who raised a ticket can reopen a closed one.
-- Note: an internal note on such a ticket is readable by everyone who can handle it, which is now everyone.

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
      or (t.project is not null and not c.sensitive and u.role <> 'viewer')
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
      or (t.project is not null and not c.sensitive and u.role <> 'viewer')
    )
  )
$$;

revoke all on function public.ticket_can_see_as(uuid, uuid), public.ticket_is_staff_as(uuid, uuid) from public, anon;
grant execute on function public.ticket_can_see_as(uuid, uuid), public.ticket_is_staff_as(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
