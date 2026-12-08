-- STEP 55 – run once in Supabase → SQL Editor, after step 54. Safe to run again.
-- Written text (reasons, notes, descriptions, comments, messages) can be up to 5000 characters.
-- Work-log entries and leave / work-from-home reasons had no limit in the database; the app now allows 5000 for them too.
-- This changes only the number in the existing rules and functions: nothing else about them, and no stored data.

-- 1) The column rules.
do $$
declare
  x record;
  c record;
begin
  for x in
    select * from (values
      ('public.calendar_events', 'description', 2000),
      ('public.holidays', 'description', 500),
      ('public.comp_off_requests', 'reason', 500),
      ('public.comp_off_requests', 'admin_note', 500),
      ('public.salary_structures', 'note', 300),
      ('public.payroll_queries', 'message', 1000),
      ('public.payroll_queries', 'admin_reply', 1000),
      ('public.expense_claims', 'description', 300),
      ('public.expense_claims', 'decision_note', 300),
      ('public.employee_documents', 'status_reason', 300),
      ('public.employee_documents', 'notes', 500),
      ('public.tickets', 'resolution_notes', 2000),
      ('public.ticket_comments', 'body', 3000),
      ('public.ticket_status_history', 'note', 2000)
    ) as v(tbl, col, old)
  loop
    for c in
      select conname, pg_get_constraintdef(oid) as def
      from pg_constraint
      where conrelid = x.tbl::regclass and contype = 'c'
        and pg_get_constraintdef(oid) ~ ('\m' || x.col || '\M')
        and pg_get_constraintdef(oid) ~ ('<= ' || x.old || '\M')
    loop
      execute format('alter table %s drop constraint %I', x.tbl, c.conname);
      execute format('alter table %s add constraint %I %s', x.tbl, c.conname, regexp_replace(c.def, '<= ' || x.old || '\M', '<= 5000', 'g'));
    end loop;
  end loop;
end $$;

-- 2) The functions that check or cut the text themselves.
do $$
declare
  x record;
  f record;
  def text;
begin
  for x in
    select * from (values
      ('comp_off_decide_reapproval', '), 500)', '), 5000)'),
      ('payroll_reopen_run', 'char_length(why) > 300', 'char_length(why) > 5000'),
      ('payroll_reopen_run', '3 to 300 characters', '3 to 5000 characters'),
      ('expense_approve', '), 300), ', '), 5000), '),
      ('expense_reject', '), 300), ', '), 5000), '),
      ('doc_review', 'char_length(reason) > 300', 'char_length(reason) > 5000'),
      ('doc_review', 'to 300 characters', 'to 5000 characters'),
      ('ticket_set_status', 'char_length(note) > 2000', 'char_length(note) > 5000'),
      ('ticket_set_status', 'to 2000 characters', 'to 5000 characters'),
      ('ticket_comment_add', 'char_length(body) > 3000', 'char_length(body) > 5000'),
      ('ticket_comment_add', 'to 3000 characters', 'to 5000 characters')
    ) as v(fn, old, new)
  loop
    for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = x.fn
    loop
      def := pg_get_functiondef(f.oid);
      if position(x.old in def) > 0 then
        execute replace(def, x.old, x.new);
      end if;
    end loop;
  end loop;
end $$;

notify pgrst, 'reload schema';
