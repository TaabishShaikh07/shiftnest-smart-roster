-- =============================================================================
-- Database constraint tests
--
-- Proves that the schema itself rejects invalid data (duplicates, overlapping
-- leaves, out-of-month roster cells, a pod lead from another pod, ...) and
-- accepts valid data.
--
-- Safe to run against a real database: every test row is created inside a
-- sub-transaction that is always rolled back, so nothing is left behind.
-- Test rows use the far-future year 2099 and TEST_ codes.
--
-- How it works: each test is a single SQL statement plus the SQLSTATE it must
-- produce ('00000' = must succeed). The DO block runs them in order, then
-- rolls back all of their effects. If any test fails, the script stops with an
-- error naming the failures; otherwise the final SELECT shows every result.
--
-- Common SQLSTATEs: 23505 unique_violation, 23503 foreign_key_violation,
-- 23514 check_violation, 23P01 exclusion_violation.
--
-- expected_sqlstate may list alternatives separated by '|'. Violating an
-- ON DELETE/UPDATE RESTRICT foreign key raises 23503 on PostgreSQL 17 and
-- earlier (Supabase today) but 23001 restrict_violation on PostgreSQL 18+;
-- the row is rejected either way, so those tests accept both codes.
-- =============================================================================

create or replace function pg_temp.run_statement(p_sql text)
returns text
language plpgsql
as $$
begin
  execute p_sql;
  return '00000';
exception when others then
  return sqlstate || '|' || sqlerrm;
end
$$;

-- pg_temp-qualified so this can only ever drop the session's temporary table.
drop table if exists pg_temp.constraint_tests;
create temporary table constraint_tests (
  seq               integer primary key,
  name              text not null,
  sql               text not null,
  expected_sqlstate text not null,
  -- Optional: the error must name this constraint (guards against a test
  -- passing because a different rule happened to reject the statement).
  expected_constraint text,
  actual_sqlstate   text,
  error_message     text,
  passed            boolean
);

insert into constraint_tests (seq, name, sql, expected_sqlstate) values
  -- ---------------- fixtures (must succeed) ----------------
  (10, 'fixture: two pods',
   $q$insert into public.pods (code, name) values ('TEST_POD_A', 'Test Pod A'), ('TEST_POD_B', 'Test Pod B')$q$, '00000'),
  (11, 'fixture: employees E1, E3 in pod A and E2 in pod B',
   $q$insert into public.employees (code, full_name, email, job_title, pod_id)
      select v.code, v.code, lower(v.code) || '@example.com', 'Tester', p.id
      from (values ('TEST-E1', 'TEST_POD_A'), ('TEST-E2', 'TEST_POD_B'), ('TEST-E3', 'TEST_POD_A')) v (code, pod)
      join public.pods p on p.code = v.pod$q$, '00000'),
  (12, 'fixture: brand in pod A',
   $q$insert into public.brands (code, name, pod_id) select 'TEST_BRAND', 'Test Brand', id from public.pods where code = 'TEST_POD_A'$q$, '00000'),
  (13, 'fixture: process',
   $q$insert into public.processes (code, name) values ('TEST_PROC', 'Test Process')$q$, '00000'),
  (14, 'fixture: brand process (365-day)',
   $q$insert into public.brand_processes (brand_id, process_id, calendar_type)
      select b.id, p.id, 'ALL_DAYS' from public.brands b, public.processes p
      where b.code = 'TEST_BRAND' and p.code = 'TEST_PROC'$q$, '00000'),

  -- ---------------- pods and employees ----------------
  (20, 'pod lead who is a member of the pod is accepted',
   $q$update public.pods set lead_employee_id = (select id from public.employees where code = 'TEST-E1') where code = 'TEST_POD_A'$q$, '00000'),
  (21, 'pod lead from a different pod is rejected',
   $q$update public.pods set lead_employee_id = (select id from public.employees where code = 'TEST-E2') where code = 'TEST_POD_A'$q$, '23503'),
  (22, 'moving a pod lead to another pod is rejected until the lead is reassigned',
   $q$update public.employees set pod_id = (select id from public.pods where code = 'TEST_POD_B') where code = 'TEST-E1'$q$, '23503|23001'),
  (23, 'duplicate employee code is rejected',
   $q$insert into public.employees (code, full_name, email, job_title, pod_id)
      select 'TEST-E1', 'Dup', 'dup@example.com', 'Tester', id from public.pods where code = 'TEST_POD_A'$q$, '23505'),
  (24, 'duplicate email differing only in case is rejected',
   $q$insert into public.employees (code, full_name, email, job_title, pod_id)
      select 'TEST-E9', 'Dup', 'TEST-E1@EXAMPLE.COM', 'Tester', id from public.pods where code = 'TEST_POD_A'$q$, '23505'),
  (25, 'invalid employee status is rejected',
   $q$update public.employees set status = 'ON_HOLIDAY' where code = 'TEST-E1'$q$, '23514'),
  (26, 'malformed email is rejected',
   $q$update public.employees set email = 'not-an-email' where code = 'TEST-E3'$q$, '23514'),
  (27, 'deleting a pod that still has members or brands is rejected',
   $q$delete from public.pods where code = 'TEST_POD_A'$q$, '23503|23001'),

  -- ---------------- brand processes (operating calendars) ----------------
  (30, 'duplicate brand + process pair is rejected',
   $q$insert into public.brand_processes (brand_id, process_id, calendar_type)
      select b.id, p.id, 'DAILY_EXCEPT_HOLIDAYS' from public.brands b, public.processes p
      where b.code = 'TEST_BRAND' and p.code = 'TEST_PROC'$q$, '23505'),
  (31, 'unknown calendar type is rejected',
   $q$update public.brand_processes set calendar_type = 'WEEKENDS_ONLY'
      where brand_id = (select id from public.brands where code = 'TEST_BRAND')$q$, '23514'),
  (32, 'shift ending before it starts is rejected',
   $q$update public.brand_processes set shift_start = '18:00', shift_end = '09:00'
      where brand_id = (select id from public.brands where code = 'TEST_BRAND')$q$, '23514'),
  (33, 'default minimum staff of 0 is rejected (use a dated override instead)',
   $q$update public.brand_processes set min_staff = 0
      where brand_id = (select id from public.brands where code = 'TEST_BRAND')$q$, '23514'),

  -- ---------------- assignments ----------------
  (40, 'primary assignment is accepted',
   $q$insert into public.employee_assignments (employee_id, brand_process_id, assignment_role)
      select e.id, bp.id, 'PRIMARY' from public.employees e, public.brand_processes bp
      join public.brands b on b.id = bp.brand_id
      where e.code = 'TEST-E1' and b.code = 'TEST_BRAND'$q$, '00000'),
  (41, 'same employee assigned twice to the same brand process is rejected',
   $q$insert into public.employee_assignments (employee_id, brand_process_id, assignment_role)
      select e.id, bp.id, 'BACKUP' from public.employees e, public.brand_processes bp
      join public.brands b on b.id = bp.brand_id
      where e.code = 'TEST-E1' and b.code = 'TEST_BRAND'$q$, '23505'),
  (42, 'unknown assignment role is rejected',
   $q$insert into public.employee_assignments (employee_id, brand_process_id, assignment_role)
      select e.id, bp.id, 'MANAGER' from public.employees e, public.brand_processes bp
      join public.brands b on b.id = bp.brand_id
      where e.code = 'TEST-E3' and b.code = 'TEST_BRAND'$q$, '23514'),

  -- ---------------- coverage requirements ----------------
  (50, 'weekday minimum-staffing override is accepted',
   $q$insert into public.coverage_requirements (brand_process_id, day_of_week, min_staff, reason)
      select bp.id, 6, 2, 'Saturday peak' from public.brand_processes bp
      join public.brands b on b.id = bp.brand_id where b.code = 'TEST_BRAND'$q$, '00000'),
  (51, 'second override for the same weekday is rejected',
   $q$insert into public.coverage_requirements (brand_process_id, day_of_week, min_staff, reason)
      select bp.id, 6, 3, 'Duplicate' from public.brand_processes bp
      join public.brands b on b.id = bp.brand_id where b.code = 'TEST_BRAND'$q$, '23505'),
  (52, 'override targeting both a weekday and a date is rejected',
   $q$insert into public.coverage_requirements (brand_process_id, day_of_week, specific_date, min_staff, reason)
      select bp.id, 1, '2099-01-05', 2, 'Both' from public.brand_processes bp
      join public.brands b on b.id = bp.brand_id where b.code = 'TEST_BRAND'$q$, '23514'),
  (53, 'override with neither a weekday nor a date is rejected',
   $q$insert into public.coverage_requirements (brand_process_id, min_staff, reason)
      select bp.id, 2, 'Neither' from public.brand_processes bp
      join public.brands b on b.id = bp.brand_id where b.code = 'TEST_BRAND'$q$, '23514'),
  (54, 'dated override of 0 (process closed that day) is accepted',
   $q$insert into public.coverage_requirements (brand_process_id, specific_date, min_staff, reason)
      select bp.id, '2099-01-01', 0, 'Client closed' from public.brand_processes bp
      join public.brands b on b.id = bp.brand_id where b.code = 'TEST_BRAND'$q$, '00000'),

  -- ---------------- weekly offs and holidays ----------------
  (60, 'weekly-off rule is accepted',
   $q$insert into public.weekly_off_rules (employee_id, day_of_week, rule_type)
      select id, 0, 'FIXED' from public.employees where code = 'TEST-E1'$q$, '00000'),
  (61, 'second rule for the same employee and weekday is rejected',
   $q$insert into public.weekly_off_rules (employee_id, day_of_week, rule_type)
      select id, 0, 'PREFERRED' from public.employees where code = 'TEST-E1'$q$, '23505'),
  (62, 'day of week outside 0-6 is rejected',
   $q$insert into public.weekly_off_rules (employee_id, day_of_week, rule_type)
      select id, 7, 'PREFERRED' from public.employees where code = 'TEST-E1'$q$, '23514'),
  (63, 'public holiday is accepted',
   $q$insert into public.public_holidays (holiday_date, name) values ('2099-01-01', 'Test Holiday')$q$, '00000'),
  (64, 'two holidays on the same date are rejected',
   $q$insert into public.public_holidays (holiday_date, name) values ('2099-01-01', 'Duplicate')$q$, '23505'),

  -- ---------------- leaves ----------------
  (70, 'approved leave is accepted',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status, decided_at)
      select id, 'PLANNED', '2099-03-10', '2099-03-12', 'APPROVED', now() from public.employees where code = 'TEST-E1'$q$, '00000'),
  (71, 'pending leave overlapping an approved one for the same employee is rejected',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status)
      select id, 'CASUAL', '2099-03-12', '2099-03-13', 'PENDING' from public.employees where code = 'TEST-E1'$q$, '23P01'),
  (72, 'rejected request overlapping an approved leave is allowed',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status, decided_at)
      select id, 'CASUAL', '2099-03-11', '2099-03-11', 'REJECTED', now() from public.employees where code = 'TEST-E1'$q$, '00000'),
  (73, 'same dates for a different employee are allowed',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status, decided_at)
      select id, 'PLANNED', '2099-03-10', '2099-03-12', 'APPROVED', now() from public.employees where code = 'TEST-E3'$q$, '00000'),
  (74, 'leave ending before it starts is rejected',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status)
      select id, 'PLANNED', '2099-04-10', '2099-04-09', 'PENDING' from public.employees where code = 'TEST-E1'$q$, '23514'),
  (75, 'approved leave without a decision time is rejected',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status)
      select id, 'PLANNED', '2099-05-01', '2099-05-01', 'APPROVED' from public.employees where code = 'TEST-E1'$q$, '23514'),
  (76, 'pending leave with a decision time is rejected',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status, decided_at)
      select id, 'PLANNED', '2099-05-02', '2099-05-02', 'PENDING', now() from public.employees where code = 'TEST-E1'$q$, '23514'),
  (77, 'unknown leave type is rejected',
   $q$insert into public.leaves (employee_id, leave_type, start_date, end_date, status)
      select id, 'VACATION', '2099-05-03', '2099-05-03', 'PENDING' from public.employees where code = 'TEST-E1'$q$, '23514'),

  -- ---------------- comp-offs ----------------
  (80, 'earned comp-off is accepted',
   $q$insert into public.comp_offs (employee_id, earned_on, earned_reason, expires_on)
      select id, '2099-01-01', 'Worked holiday', '2099-01-31' from public.employees where code = 'TEST-E1'$q$, '00000'),
  (81, 'second comp-off for the same worked day is rejected',
   $q$insert into public.comp_offs (employee_id, earned_on, earned_reason, expires_on)
      select id, '2099-01-01', 'Duplicate', '2099-01-31' from public.employees where code = 'TEST-E1'$q$, '23505'),
  (82, 'comp-off scheduled before it was earned is rejected',
   $q$insert into public.comp_offs (employee_id, earned_on, earned_reason, status, scheduled_for, expires_on)
      select id, '2099-02-10', 'Worked', 'APPROVED', '2099-02-05', '2099-03-10' from public.employees where code = 'TEST-E1'$q$, '23514'),
  (83, 'comp-off scheduled after its expiry is rejected',
   $q$insert into public.comp_offs (employee_id, earned_on, earned_reason, status, scheduled_for, expires_on)
      select id, '2099-02-11', 'Worked', 'APPROVED', '2099-04-01', '2099-03-11' from public.employees where code = 'TEST-E1'$q$, '23514'),
  (84, 'approved comp-off without a scheduled date is rejected',
   $q$insert into public.comp_offs (employee_id, earned_on, earned_reason, status, expires_on)
      select id, '2099-02-12', 'Worked', 'APPROVED', '2099-03-12' from public.employees where code = 'TEST-E1'$q$, '23514'),

  -- ---------------- rosters ----------------
  (90, 'draft roster is accepted',
   $q$insert into public.rosters (month, version, generated_by) values ('2099-01-01', 1, 'test')$q$, '00000'),
  (91, 'roster month that is not the first of a month is rejected',
   $q$insert into public.rosters (month, version, generated_by) values ('2099-01-15', 1, 'test')$q$, '23514'),
  (92, 'duplicate month + version is rejected',
   $q$insert into public.rosters (month, version, generated_by) values ('2099-01-01', 1, 'test')$q$, '23505'),
  (93, 'published roster is accepted',
   $q$insert into public.rosters (month, version, status, generated_by, published_at) values ('2099-01-01', 2, 'PUBLISHED', 'test', now())$q$, '00000'),
  (94, 'second published roster for the same month is rejected',
   $q$insert into public.rosters (month, version, status, generated_by, published_at) values ('2099-01-01', 3, 'PUBLISHED', 'test', now())$q$, '23505'),
  (95, 'published roster without a publish time is rejected',
   $q$insert into public.rosters (month, version, status, generated_by) values ('2099-02-01', 1, 'PUBLISHED', 'test')$q$, '23514'),
  (96, 'roster cell is accepted',
   $q$insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status)
      select r.id, r.month, e.id, '2099-01-15', 'W' from public.rosters r, public.employees e
      where r.month = '2099-01-01' and r.version = 1 and e.code = 'TEST-E1'$q$, '00000'),
  (97, 'roster cell dated outside the roster month is rejected',
   $q$insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status)
      select r.id, r.month, e.id, '2099-02-03', 'W' from public.rosters r, public.employees e
      where r.month = '2099-01-01' and r.version = 1 and e.code = 'TEST-E1'$q$, '23514'),
  (98, 'roster cell claiming a different month than its roster is rejected',
   $q$insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status)
      select r.id, '2099-02-01', e.id, '2099-02-03', 'W' from public.rosters r, public.employees e
      where r.month = '2099-01-01' and r.version = 1 and e.code = 'TEST-E1'$q$, '23503'),
  (99, 'second cell for the same employee and date in one roster is rejected',
   $q$insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status)
      select r.id, r.month, e.id, '2099-01-15', 'WO' from public.rosters r, public.employees e
      where r.month = '2099-01-01' and r.version = 1 and e.code = 'TEST-E1'$q$, '23505'),
  (100, 'unknown roster status code is rejected',
   $q$insert into public.roster_entries (roster_id, roster_month, employee_id, work_date, status)
      select r.id, r.month, e.id, '2099-01-16', 'XX' from public.rosters r, public.employees e
      where r.month = '2099-01-01' and r.version = 1 and e.code = 'TEST-E1'$q$, '23514'),
  (101, 'daily coverage assignment is accepted',
   $q$insert into public.roster_assignments (roster_entry_id, brand_process_id)
      select re.id, bp.id from public.roster_entries re
      join public.employees e on e.id = re.employee_id
      cross join public.brand_processes bp join public.brands b on b.id = bp.brand_id
      where e.code = 'TEST-E1' and re.work_date = '2099-01-15' and b.code = 'TEST_BRAND'$q$, '00000'),
  (102, 'covering the same brand process twice in one cell is rejected',
   $q$insert into public.roster_assignments (roster_entry_id, brand_process_id)
      select re.id, bp.id from public.roster_entries re
      join public.employees e on e.id = re.employee_id
      cross join public.brand_processes bp join public.brands b on b.id = bp.brand_id
      where e.code = 'TEST-E1' and re.work_date = '2099-01-15' and b.code = 'TEST_BRAND'$q$, '23505'),
  (103, 'open roster issue is accepted',
   $q$insert into public.roster_issues (roster_id, issue_date, severity, issue_code, message)
      select id, '2099-01-15', 'HARD', 'UNDER_COVERAGE', 'Test' from public.rosters where month = '2099-01-01' and version = 1$q$, '00000'),
  (104, 'acknowledging an issue without a note is rejected',
   $q$insert into public.roster_issues (roster_id, issue_date, severity, issue_code, message, status)
      select id, '2099-01-15', 'HARD', 'UNDER_COVERAGE', 'Test', 'ACKNOWLEDGED' from public.rosters where month = '2099-01-01' and version = 1$q$, '23514'),

  -- ---------------- history protection and cascades ----------------
  (105, 'fixture: clear pod A lead so the next test exercises roster history only',
   $q$update public.pods set lead_employee_id = null where code = 'TEST_POD_A'$q$, '00000'),
  (110, 'deleting an employee who appears in a roster is rejected (deactivate instead)',
   $q$delete from public.employees where code = 'TEST-E1'$q$, '23503|23001'),
  (111, 'deleting a brand whose process appears in roster history is rejected',
   $q$delete from public.brands where code = 'TEST_BRAND'$q$, '23503|23001'),
  (112, 'fixture: second brand with a process, assignment and override but no roster history',
   $q$with b as (
        insert into public.brands (code, name, pod_id)
        select 'TEST_BRAND2', 'Test Brand 2', id from public.pods where code = 'TEST_POD_A' returning id
      ), bp as (
        insert into public.brand_processes (brand_id, process_id, calendar_type)
        select b.id, p.id, 'MON_SAT_EXCEPT_HOLIDAYS' from b, public.processes p where p.code = 'TEST_PROC' returning id
      ), a as (
        insert into public.employee_assignments (employee_id, brand_process_id)
        select e.id, bp.id from bp, public.employees e where e.code = 'TEST-E3' returning id
      )
      insert into public.coverage_requirements (brand_process_id, day_of_week, min_staff, reason)
      select id, 1, 2, 'Monday backlog' from bp$q$, '00000'),
  (113, 'deleting a brand without roster history is allowed',
   $q$delete from public.brands where code = 'TEST_BRAND2'$q$, '00000'),
  -- Raises division_by_zero (22012) if any child row survived the cascade.
  (114, 'that delete cascaded to its processes, assignments and overrides',
   $q$select 1 / (case when
        (select count(*) from public.brand_processes bp join public.processes p on p.id = bp.process_id
          where p.code = 'TEST_PROC' and bp.calendar_type = 'MON_SAT_EXCEPT_HOLIDAYS') = 0
        and (select count(*) from public.employee_assignments ea join public.employees e on e.id = ea.employee_id
          where e.code = 'TEST-E3') = 0
        and (select count(*) from public.coverage_requirements where reason = 'Monday backlog') = 0
      then 1 else 0 end)$q$, '00000'),

  -- ---------------- security ----------------
  -- Raises division_by_zero (22012) unless all 16 tables have RLS enabled.
  (120, 'row level security is enabled on all 16 application tables',
   $q$select 1 / (case when count(*) = 16 then 1 else 0 end)
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and c.relrowsecurity
        and c.relname in ('pods', 'employees', 'brands', 'processes', 'brand_processes',
                          'coverage_requirements', 'employee_assignments', 'weekly_off_rules',
                          'public_holidays', 'leaves', 'comp_offs', 'rosters', 'roster_entries',
                          'roster_assignments', 'roster_issues', 'roster_changes')$q$, '00000'),
  -- Raises division_by_zero (22012) if any CHECK constraint converts to
  -- timestamptz: such checks depend on the session time zone and are not immutable.
  (121, 'no CHECK constraint depends on the session time zone',
   $q$select 1 / (case when count(*) = 0 then 1 else 0 end)
      from pg_constraint c join pg_namespace n on n.oid = c.connamespace
      where n.nspname = 'public' and c.contype = 'c'
        and pg_get_constraintdef(c.oid) ilike '%with time zone%'$q$, '00000');

update constraint_tests
set expected_constraint = case seq
  when 22  then 'pods_lead_member_fkey'
  when 110 then 'roster_entries_employee_id_fkey'
  when 111 then 'roster_assignments_brand_process_id_fkey'
end
where seq in (22, 110, 111);

do $$
declare
  r         record;
  v_results jsonb := '[]'::jsonb;
  v_failed  text;
  v_total   integer;
begin
  -- Run every test inside a sub-transaction, then undo all of their effects.
  begin
    for r in select seq, sql from constraint_tests order by seq loop
      v_results := v_results || jsonb_build_object('seq', r.seq, 'outcome', pg_temp.run_statement(r.sql));
    end loop;
    raise exception 'rollback-constraint-test-fixtures';
  exception when raise_exception then
    if sqlerrm <> 'rollback-constraint-test-fixtures' then
      raise;
    end if;
  end;

  update constraint_tests t
  set actual_sqlstate = split_part(x.outcome, '|', 1),
      error_message   = nullif(substr(x.outcome, 7), ''),
      passed          = split_part(x.outcome, '|', 1) = any (string_to_array(t.expected_sqlstate, '|'))
                        and (t.expected_constraint is null
                             or x.outcome like '%"' || t.expected_constraint || '"%')
  from jsonb_to_recordset(v_results) as x (seq integer, outcome text)
  where t.seq = x.seq;

  select count(*) into v_total from constraint_tests;
  select string_agg(format('#%s %s (expected %s%s, got %s %s)', seq, name, expected_sqlstate,
                           coalesce(' on ' || expected_constraint, ''),
                           coalesce(actual_sqlstate, 'nothing'), coalesce(error_message, '')), E'\n' order by seq)
    into v_failed
  from constraint_tests where passed is not true;

  if v_failed is not null then
    raise exception E'Constraint tests FAILED:\n%', v_failed;
  end if;
  raise notice 'All % constraint tests passed.', v_total;
end
$$;

select seq, passed, name, expected_sqlstate, actual_sqlstate
from constraint_tests
order by seq;
