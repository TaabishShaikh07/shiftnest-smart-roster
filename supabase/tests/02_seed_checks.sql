-- =============================================================================
-- Sample-dataset checks
--
-- Asserts that the seeded data has the staffing patterns the assessment PDF
-- asks for, instead of just claiming it. Read-only: changes nothing.
-- Run after supabase/seed.sql. Stops with an error listing every failed check;
-- otherwise the final SELECT prints a summary of the dataset.
-- =============================================================================

do $$
declare
  failures text[] := '{}';
  n        integer;
  pct      numeric;
begin
  -- PDF 3A: at least 30 employees
  select count(*) into n from public.employees;
  if n < 30 then failures := failures || format('expected >= 30 employees, found %s', n); end if;

  -- Every pod has a lead (the FK already guarantees the lead is a pod member)
  select count(*) into n from public.pods where lead_employee_id is null;
  if n > 0 then failures := failures || format('%s pod(s) have no lead', n); end if;

  -- PDF 3A/4: ~80% of brands are single-resource (exactly one PRIMARY person)
  with per_brand as (
    select b.id, count(distinct ea.employee_id) filter (where ea.assignment_role = 'PRIMARY') as primaries
    from public.brands b
    left join public.brand_processes bp on bp.brand_id = b.id
    left join public.employee_assignments ea on ea.brand_process_id = bp.id
    group by b.id
  )
  select round(100.0 * count(*) filter (where primaries = 1) / nullif(count(*), 0), 1) into pct from per_brand;
  if pct is null or pct < 75 or pct > 85 then
    failures := failures || format('single-resource brands should be ~80%%, found %s%%', pct);
  end if;

  -- Multi-resource brands should have two or three people
  with per_brand as (
    select b.code, count(distinct ea.employee_id) filter (where ea.assignment_role = 'PRIMARY') as primaries
    from public.brands b
    join public.brand_processes bp on bp.brand_id = b.id
    join public.employee_assignments ea on ea.brand_process_id = bp.id
    group by b.code
  )
  select count(*) into n from per_brand where primaries > 3 or primaries = 0;
  if n > 0 then failures := failures || format('%s brand(s) have 0 or more than 3 primary people', n); end if;

  -- PDF 3A: multi-resource brands include split processes AND a shared process
  with bp_primaries as (
    select bp.brand_id, bp.id, count(*) filter (where ea.assignment_role = 'PRIMARY') as primaries
    from public.brand_processes bp
    left join public.employee_assignments ea on ea.brand_process_id = bp.id
    group by bp.brand_id, bp.id
  ), brand_people as (
    select bp.brand_id, count(distinct ea.employee_id) as people
    from public.brand_processes bp
    join public.employee_assignments ea on ea.brand_process_id = bp.id and ea.assignment_role = 'PRIMARY'
    group by bp.brand_id
  ), multi as (
    select bpl.brand_id, max(p.primaries) as max_per_process
    from brand_people bpl join bp_primaries p on p.brand_id = bpl.brand_id
    where bpl.people >= 2
    group by bpl.brand_id
  )
  select count(*) filter (where max_per_process = 1) * 1000 + count(*) filter (where max_per_process >= 2)
    into n from multi;
  if n / 1000 = 0 then failures := failures || 'no multi-resource brand with fully split processes'::text; end if;
  if n % 1000 = 0 then failures := failures || 'no brand where several people share one process'::text; end if;

  -- PDF 3A: employees assigned to multiple brands
  select count(*) into n from (
    select ea.employee_id
    from public.employee_assignments ea join public.brand_processes bp on bp.id = ea.brand_process_id
    where ea.assignment_role = 'PRIMARY'
    group by ea.employee_id having count(distinct bp.brand_id) >= 2
  ) s;
  if n = 0 then failures := failures || 'no employee is primary on more than one brand'::text; end if;

  -- Every active brand process has at least one primary person
  select count(*) into n
  from public.brand_processes bp
  where bp.is_active and not exists (
    select 1 from public.employee_assignments ea
    where ea.brand_process_id = bp.id and ea.assignment_role = 'PRIMARY');
  if n > 0 then failures := failures || format('%s brand process(es) have no primary person', n); end if;

  -- Every employee has some responsibility (primary or backup)
  select count(*) into n from public.employees e
  where not exists (select 1 from public.employee_assignments ea where ea.employee_id = e.id);
  if n > 0 then failures := failures || format('%s employee(s) have no assignment at all', n); end if;

  -- PDF 3B: all three operating calendars are used, and some brands mix them
  select count(distinct calendar_type) into n from public.brand_processes;
  if n < 3 then failures := failures || format('only %s calendar type(s) used', n); end if;
  select count(*) into n from (
    select brand_id from public.brand_processes group by brand_id having count(distinct calendar_type) > 1
  ) s;
  if n = 0 then failures := failures || 'no brand mixes calendars across its processes'::text; end if;

  -- PDF 3B: minimum staffing on specific days (a raised minimum and a closure)
  select count(*) into n from public.coverage_requirements where min_staff >= 2;
  if n = 0 then failures := failures || 'no coverage override raises minimum staffing'::text; end if;

  -- PDF 3B: different weekly-off patterns among people on the same brand
  select count(*) into n from (
    select bp.brand_id
    from public.brand_processes bp
    join public.employee_assignments ea on ea.brand_process_id = bp.id and ea.assignment_role = 'PRIMARY'
    left join public.weekly_off_rules w on w.employee_id = ea.employee_id
    group by bp.brand_id
    having count(distinct ea.employee_id) >= 2
       and count(distinct coalesce(w.day_of_week::text || w.rule_type, 'none')) >= 2
  ) s;
  if n = 0 then failures := failures || 'no multi-resource brand has differing weekly-off patterns'::text; end if;

  -- An employee cannot have more FIXED off days than their contracted weekly offs
  select count(*) into n from public.employees e
  where (select count(*) from public.weekly_off_rules w
         where w.employee_id = e.id and w.rule_type = 'FIXED') > e.weekly_offs_per_week;
  if n > 0 then failures := failures || format('%s employee(s) have more FIXED offs than contracted', n); end if;

  -- No approved comp-off falls inside the same employee's live leave
  select count(*) into n
  from public.comp_offs c
  join public.leaves l on l.employee_id = c.employee_id
  where c.status = 'APPROVED' and l.status in ('PENDING', 'APPROVED')
    and c.scheduled_for between l.start_date and l.end_date;
  if n > 0 then failures := failures || format('%s comp-off(s) overlap a leave', n); end if;

  -- Comp-offs are only earned on days a 365-day process actually operated
  select count(*) into n
  from public.comp_offs c
  join public.public_holidays h on h.holiday_date = c.earned_on
  where not exists (
    select 1 from public.employee_assignments ea
    join public.brand_processes bp on bp.id = ea.brand_process_id
    where ea.employee_id = c.employee_id and bp.calendar_type = 'ALL_DAYS');
  if n > 0 then failures := failures || format('%s holiday comp-off(s) for someone with no 365-day process', n); end if;

  -- Single-resource brands whose CS runs on Sundays (365 or daily) need a
  -- trained backup, otherwise every weekly off becomes an unfixable gap.
  with single_brands as (
    select bp.brand_id
    from public.brand_processes bp
    join public.employee_assignments ea on ea.brand_process_id = bp.id and ea.assignment_role = 'PRIMARY'
    group by bp.brand_id having count(distinct ea.employee_id) = 1
  )
  select count(*) into n
  from public.brand_processes bp
  join single_brands s on s.brand_id = bp.brand_id
  join public.processes p on p.id = bp.process_id
  where p.code = 'CS' and bp.calendar_type <> 'MON_SAT_EXCEPT_HOLIDAYS'
    and not exists (select 1 from public.employee_assignments ea
                    where ea.brand_process_id = bp.id and ea.assignment_role = 'BACKUP');
  if n > 0 then failures := failures || format('%s single-resource Sunday-operating CS process(es) lack a backup', n); end if;

  -- Every active process staffed by one person has an ACTIVE trained backup,
  -- so that person's weekly offs and leave can be covered.
  select count(*) into n
  from public.brand_processes bp
  where bp.is_active
    and (select count(*) from public.employee_assignments ea where ea.brand_process_id = bp.id) = 1
    and not exists (select 1 from public.employee_assignments ea join public.employees e on e.id = ea.employee_id
                    where ea.brand_process_id = bp.id and ea.assignment_role = 'BACKUP' and e.status = 'ACTIVE');
  if n > 0 then failures := failures || format('%s single-person process(es) lack an active backup', n); end if;

  -- Leave data covers the full request lifecycle
  select count(distinct status) into n from public.leaves;
  if n < 4 then failures := failures || format('leaves use only %s of 4 statuses', n); end if;

  if cardinality(failures) > 0 then
    raise exception E'Seed checks FAILED:\n- %', array_to_string(failures, E'\n- ');
  end if;
  raise notice 'All seed checks passed.';
end
$$;

-- Summary of the dataset
with per_brand as (
  select b.id, count(distinct ea.employee_id) filter (where ea.assignment_role = 'PRIMARY') as primaries
  from public.brands b
  left join public.brand_processes bp on bp.brand_id = b.id
  left join public.employee_assignments ea on ea.brand_process_id = bp.id
  group by b.id
)
select metric, value from (values
  (1,  'employees',                       (select count(*) from public.employees)::text),
  (2,  'employees on notice',             (select count(*) from public.employees where status = 'NOTICE')::text),
  (3,  'pods (all with a lead)',          (select count(*) from public.pods where lead_employee_id is not null)::text),
  (4,  'processes',                       (select count(*) from public.processes)::text),
  (5,  'brands',                          (select count(*) from per_brand)::text),
  (6,  'single-resource brands',          (select count(*) from per_brand where primaries = 1)::text),
  (7,  'multi-resource brands',           (select count(*) from per_brand where primaries > 1)::text),
  (8,  'single-resource share (%)',       (select round(100.0 * count(*) filter (where primaries = 1) / count(*), 1) from per_brand)::text),
  (9,  'employees primary on 2+ brands',  (select count(*) from (select ea.employee_id from public.employee_assignments ea
                                             join public.brand_processes bp on bp.id = ea.brand_process_id
                                             where ea.assignment_role = 'PRIMARY'
                                             group by ea.employee_id having count(distinct bp.brand_id) >= 2) s)::text),
  (10, 'brand processes',                 (select count(*) from public.brand_processes)::text),
  (11, '  ALL_DAYS (365)',                (select count(*) from public.brand_processes where calendar_type = 'ALL_DAYS')::text),
  (12, '  DAILY_EXCEPT_HOLIDAYS',         (select count(*) from public.brand_processes where calendar_type = 'DAILY_EXCEPT_HOLIDAYS')::text),
  (13, '  MON_SAT_EXCEPT_HOLIDAYS',       (select count(*) from public.brand_processes where calendar_type = 'MON_SAT_EXCEPT_HOLIDAYS')::text),
  (14, 'brands mixing calendars',         (select count(*) from (select brand_id from public.brand_processes
                                             group by brand_id having count(distinct calendar_type) > 1) s)::text),
  (15, 'primary assignments',             (select count(*) from public.employee_assignments where assignment_role = 'PRIMARY')::text),
  (16, 'backup assignments',              (select count(*) from public.employee_assignments where assignment_role = 'BACKUP')::text),
  (17, 'weekly-off rules (FIXED/PREFERRED)', (select count(*) filter (where rule_type = 'FIXED') || ' / ' || count(*) filter (where rule_type = 'PREFERRED') from public.weekly_off_rules)),
  (18, 'coverage overrides',              (select count(*) from public.coverage_requirements)::text),
  (19, 'public holidays',                 (select count(*) from public.public_holidays)::text),
  (20, 'leaves (approved/pending/other)', (select count(*) filter (where status = 'APPROVED') || ' / ' || count(*) filter (where status = 'PENDING')
                                             || ' / ' || count(*) filter (where status in ('REJECTED', 'CANCELLED')) from public.leaves)),
  (21, 'comp-offs',                       (select count(*) from public.comp_offs)::text),
  (22, 'rosters (filled from Phase 6)',   (select count(*) from public.rosters)::text)
) as s (ord, metric, value)
order by ord;
