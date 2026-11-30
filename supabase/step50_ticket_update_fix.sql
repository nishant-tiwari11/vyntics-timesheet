-- STEP 50 – run once in Supabase → SQL Editor, after step 45. Safe to run again.
-- Fixes ticket_update (editing a ticket's title, description, priority or deadline), which stopped with "malformed array literal"
-- because it added to a list of changed fields in a way Postgres can't read. The same fix is made in step 45 for new set-ups.

create or replace function public.ticket_update(p_id uuid, p_changes jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  me public.profiles;
  t public.tickets;
  staff boolean;
  raiser_edit boolean;
  subj text;
  descr text;
  pr text;
  due date;
  changed text[] := '{}';
begin
  select * into me from public.profiles where id = auth.uid() and status = 'active' and role <> 'viewer';
  if me.id is null then raise exception 'You can''t change tickets.'; end if;
  select * into t from public.tickets where id = p_id for update;
  if t.id is null or not public.ticket_can_see(p_id) then raise exception 'That ticket could not be found.'; end if;
  staff := public.ticket_is_staff(p_id);
  raiser_edit := t.raised_by = me.id and t.status in ('open', 'reopened');
  if not (staff or raiser_edit) then raise exception 'You can''t edit this ticket now.'; end if;
  if t.status = 'closed' then raise exception 'Reopen the ticket before editing it.'; end if;

  subj := t.subject; descr := t.description; pr := t.priority; due := t.due_on;
  if p_changes ? 'subject' then
    subj := btrim(coalesce(p_changes ->> 'subject', ''));
    if char_length(subj) < 3 or char_length(subj) > 150 then raise exception 'The subject must be 3 to 150 characters.'; end if;
    if subj is distinct from t.subject then changed := array_append(changed, 'subject'); end if;
  end if;
  if p_changes ? 'description' then
    descr := coalesce(p_changes ->> 'description', '');
    if char_length(descr) > 5000 then raise exception 'Keep the description to 5000 characters or fewer.'; end if;
    if descr is distinct from t.description then changed := array_append(changed, 'description'); end if;
  end if;
  if p_changes ? 'priority' then
    if not staff then raise exception 'Only the people handling this ticket can change its priority.'; end if;
    pr := p_changes ->> 'priority';
    if pr not in ('low', 'medium', 'high', 'urgent') then raise exception 'Choose a priority.'; end if;
    if pr is distinct from t.priority then changed := array_append(changed, 'priority'); end if;
  end if;
  if p_changes ? 'due_on' then
    if not staff then raise exception 'Only the people handling this ticket can set the deadline.'; end if;
    due := nullif(p_changes ->> 'due_on', '')::date;
    if due is distinct from t.due_on then changed := array_append(changed, 'due date'); end if;
  end if;
  if array_length(changed, 1) is null then return; end if;
  if ('subject' = any (changed) or 'description' = any (changed)) and not (staff or raiser_edit) then raise exception 'You can''t edit this ticket now.'; end if;

  update public.tickets set subject = subj, description = descr, priority = pr, due_on = due, updated_at = now() where id = p_id;
  perform public.ticket_log(p_id, 'edited', array_to_string(changed, ', '));
  if 'priority' = any (changed) or 'due date' = any (changed) then
    perform public.ticket_tell_all(p_id, 'Ticket updated', 'TCK-' || lpad(t.number::text, 5, '0') || ': ' || array_to_string(changed, ', ') || ' changed', 'edit');
  end if;
end $$;

revoke all on function public.ticket_update(uuid, jsonb) from public, anon;
grant execute on function public.ticket_update(uuid, jsonb) to authenticated;

notify pgrst, 'reload schema';
