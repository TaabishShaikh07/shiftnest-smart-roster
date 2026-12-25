-- =============================================================================
-- DataStraw Smart Roster Management: sample dataset
--
-- Fictional but realistic. All names, brands and emails are invented; emails
-- use the reserved example.com domain.
--
-- Safe to re-run: every insert is an upsert keyed on natural codes (or skips
-- rows that already exist), so running it again updates the sample rows in
-- place and never duplicates or deletes anything. Requires the schema
-- migration to have been applied first.
--
-- Shape of the data (the assessment PDF's staffing patterns):
--   * 34 employees in 5 pods; each pod has a lead who is a pod member.
--   * 25 brands: 20 single-resource (80%) + 5 multi-resource.
--     "Single-resource" = exactly one PRIMARY employee across all of the
--     brand's processes. BACKUP assignments do not count.
--   * Multi-resource brands:
--       LUMAGLOW (3 people) and PUREBITE, VOLTEDGE (2 each): split processes
--       AURAFIT (3 people): two people share CS, which needs 2 at weekends
--       NESTCRAFT (2 people): both share CS and ACC on a 365-day calendar
--   * 5 employees are the single owner of two brands each.
--   * Every calendar type is used, and 6 brands mix calendars across their
--     processes (e.g. CS runs 365 days while RET is Mon-Sat).
--
-- Deliberate scenarios the scheduler and validator must handle (Phases 6-10):
--   S1  DS-1002 (sole owner of 365-day GLOWCRAFT) on planned leave 12-14 Jan.
--   S2  DS-1004 (one of three on LUMAGLOW) is sick on 20 Jan.
--   S3  DS-1019 (owner of URBANBREW + ZENLEAF) on leave 6-7 Jan: one absence,
--       gaps on two brands.
--   S4  AURAFIT CS needs 2 people on weekends; DS-1010 has approved leave on
--       Sat 23 Jan and DS-1011 has a pending request for the same day.
--   S5  NESTCRAFT's two sharers both prefer Sunday off, but CS runs 365 days.
--   S6  DS-1007 has a FIXED Friday off on a daily process: needs a backup.
--   S7  DS-1031 works a five-day week on a Mon-Sat brand: Saturdays need cover.
--   S8  DS-1032 covers PIXELPORT ACC (13:00-22:00) and CHARGEUP CS
--       (08:00-17:00): a 14-hour span, an incompatible-shift case.
--   S9  Not every single-resource process has a trained backup, so some gaps
--       cannot be resolved automatically and must be flagged for a manager.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Pods (leads are set after employees exist)
-- -----------------------------------------------------------------------------
insert into public.pods (code, name, focus_area)
values
  ('ALPHA',   'Pod Alpha',   'Beauty & personal care'),
  ('BRAVO',   'Pod Bravo',   'Apparel & footwear'),
  ('CHARLIE', 'Pod Charlie', 'Food, beverage & wellness'),
  ('DELTA',   'Pod Delta',   'Home & living'),
  ('ECHO',    'Pod Echo',    'Electronics & accessories')
on conflict (code) do update
  set name = excluded.name, focus_area = excluded.focus_area;

-- -----------------------------------------------------------------------------
-- Processes
-- -----------------------------------------------------------------------------
insert into public.processes (code, name, description, priority)
values
  ('CS',  'Customer Support',                 'Email, chat and WhatsApp ticket handling for pre- and post-order queries.', 'CRITICAL'),
  ('ACC', 'Abandoned Cart Conversion',        'Outbound follow-up on high-intent checkout drop-offs.',                      'HIGH'),
  ('NDR', 'Non-Delivery Report Management',   'Courier exception handling and address re-confirmation to prevent RTO.',    'CRITICAL'),
  ('RET', 'Retention & Win-back',             'Subscription renewals, reorder nudges and VIP follow-ups.',                 'STANDARD'),
  ('OM',  'Order Management',                 'COD confirmation, order edits, cancellations and warehouse escalations.',   'HIGH')
on conflict (code) do update
  set name = excluded.name, description = excluded.description, priority = excluded.priority;

-- -----------------------------------------------------------------------------
-- Employees
-- -----------------------------------------------------------------------------
insert into public.employees (code, full_name, email, job_title, pod_id, status, weekly_offs_per_week)
select v.code, v.full_name, v.email, v.job_title, p.id, v.status, v.offs
from (values
  -- Pod Alpha
  ('DS-1001', 'Aarav Mehta',      'aarav.mehta@example.com',      'Pod Lead',             'ALPHA',   'ACTIVE', 2),
  ('DS-1002', 'Diya Kapoor',      'diya.kapoor@example.com',      'Brand Specialist',     'ALPHA',   'ACTIVE', 1),
  ('DS-1003', 'Riya Sen',         'riya.sen@example.com',         'Brand Specialist',     'ALPHA',   'ACTIVE', 1),
  ('DS-1004', 'Vikram Joshi',     'vikram.joshi@example.com',     'CX Associate',         'ALPHA',   'ACTIVE', 1),
  ('DS-1005', 'Ananya Iyer',      'ananya.iyer@example.com',      'Floating Specialist',  'ALPHA',   'ACTIVE', 1),
  ('DS-1006', 'Karan Bedi',       'karan.bedi@example.com',       'CX Associate',         'ALPHA',   'NOTICE', 1),
  ('DS-1007', 'Meera Nair',       'meera.nair@example.com',       'CX Associate',         'ALPHA',   'ACTIVE', 1),
  ('DS-1008', 'Siddharth Rao',    'siddharth.rao@example.com',    'Brand Specialist',     'ALPHA',   'ACTIVE', 1),
  -- Pod Bravo
  ('DS-1009', 'Sneha Nair',       'sneha.nair@example.com',       'Pod Lead',             'BRAVO',   'ACTIVE', 2),
  ('DS-1010', 'Arjun Kulkarni',   'arjun.kulkarni@example.com',   'CX Associate',         'BRAVO',   'ACTIVE', 1),
  ('DS-1011', 'Pooja Deshmukh',   'pooja.deshmukh@example.com',   'CX Associate',         'BRAVO',   'ACTIVE', 1),
  ('DS-1012', 'Nikhil Bansal',    'nikhil.bansal@example.com',    'Brand Specialist',     'BRAVO',   'ACTIVE', 1),
  ('DS-1013', 'Tanvi Saxena',     'tanvi.saxena@example.com',     'Brand Specialist',     'BRAVO',   'ACTIVE', 1),
  ('DS-1014', 'Devansh Shah',     'devansh.shah@example.com',     'CX Associate',         'BRAVO',   'ACTIVE', 1),
  ('DS-1015', 'Ishita Roy',       'ishita.roy@example.com',       'Brand Specialist',     'BRAVO',   'NOTICE', 1),
  -- Pod Charlie
  ('DS-1016', 'Pranav Menon',     'pranav.menon@example.com',     'Pod Lead',             'CHARLIE', 'ACTIVE', 2),
  ('DS-1017', 'Kavya Hegde',      'kavya.hegde@example.com',      'CX Associate',         'CHARLIE', 'ACTIVE', 1),
  ('DS-1018', 'Aditya Tiwari',    'aditya.tiwari@example.com',    'CX Associate',         'CHARLIE', 'ACTIVE', 1),
  ('DS-1019', 'Neha Chawla',      'neha.chawla@example.com',      'Brand Specialist',     'CHARLIE', 'ACTIVE', 1),
  ('DS-1020', 'Harsh Vardhan',    'harsh.vardhan@example.com',    'Brand Specialist',     'CHARLIE', 'ACTIVE', 1),
  ('DS-1021', 'Simran Kaur',      'simran.kaur@example.com',      'Brand Specialist',     'CHARLIE', 'ACTIVE', 1),
  -- Pod Delta
  ('DS-1022', 'Kabir Verma',      'kabir.verma@example.com',      'Pod Lead',             'DELTA',   'ACTIVE', 2),
  ('DS-1023', 'Shreya Ghosh',     'shreya.ghosh@example.com',     'CX Associate',         'DELTA',   'ACTIVE', 1),
  ('DS-1024', 'Manish Pandey',    'manish.pandey@example.com',    'CX Associate',         'DELTA',   'ACTIVE', 1),
  ('DS-1025', 'Ritika Jain',      'ritika.jain@example.com',      'Brand Specialist',     'DELTA',   'ACTIVE', 1),
  ('DS-1026', 'Varun Chopra',     'varun.chopra@example.com',     'Brand Specialist',     'DELTA',   'ACTIVE', 1),
  ('DS-1027', 'Sanya Mirza',      'sanya.mirza@example.com',      'Brand Specialist',     'DELTA',   'ACTIVE', 1),
  -- Pod Echo
  ('DS-1028', 'Omkar Kulkarni',   'omkar.kulkarni@example.com',   'Pod Lead',             'ECHO',    'ACTIVE', 2),
  ('DS-1029', 'Tara Krishnan',    'tara.krishnan@example.com',    'CX Associate',         'ECHO',    'ACTIVE', 1),
  ('DS-1030', 'Yashwant Singh',   'yashwant.singh@example.com',   'CX Associate',         'ECHO',    'ACTIVE', 1),
  ('DS-1031', 'Nandini Bose',     'nandini.bose@example.com',     'Brand Specialist',     'ECHO',    'ACTIVE', 2),
  ('DS-1032', 'Kunal Deshpande',  'kunal.deshpande@example.com',  'Brand Specialist',     'ECHO',    'ACTIVE', 1),
  ('DS-1033', 'Rahul Bhatt',      'rahul.bhatt@example.com',      'Brand Specialist',     'ECHO',    'ACTIVE', 1),
  ('DS-1034', 'Zoya Khan',        'zoya.khan@example.com',        'Floating Specialist',  'ECHO',    'ACTIVE', 1)
) as v (code, full_name, email, job_title, pod_code, status, offs)
join public.pods p on p.code = v.pod_code
on conflict (code) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      job_title = excluded.job_title,
      pod_id = excluded.pod_id,
      status = excluded.status,
      weekly_offs_per_week = excluded.weekly_offs_per_week;

-- Pod leads (each is a member of the pod they lead; enforced by a foreign key)
update public.pods p
set lead_employee_id = e.id
from (values
  ('ALPHA', 'DS-1001'), ('BRAVO', 'DS-1009'), ('CHARLIE', 'DS-1016'),
  ('DELTA', 'DS-1022'), ('ECHO', 'DS-1028')
) as v (pod_code, employee_code)
join public.employees e on e.code = v.employee_code
where p.code = v.pod_code;

-- -----------------------------------------------------------------------------
-- Brands
-- -----------------------------------------------------------------------------
insert into public.brands (code, name, pod_id, category)
select v.code, v.name, p.id, v.category
from (values
  ('GLOWCRAFT',    'GlowCraft D2C',          'ALPHA',   'Skincare'),
  ('VELVETSKIN',   'VelvetSkin Organics',    'ALPHA',   'Organic beauty'),
  ('PETALPINE',    'Petal & Pine',           'ALPHA',   'Fragrance'),
  ('SAFFRONSILK',  'Saffron Silk Haircare',  'ALPHA',   'Haircare'),
  ('LUMAGLOW',     'LumaGlow Cosmetics',     'ALPHA',   'Cosmetics'),
  ('AURAFIT',      'AuraFit Athleisure',     'BRAVO',   'Athleisure'),
  ('KINETIX',      'Kinetix Gear',           'BRAVO',   'Fitness equipment'),
  ('STRIDELAB',    'Stride Lab Footwear',    'BRAVO',   'Footwear'),
  ('THREADLOOM',   'Thread & Loom',          'BRAVO',   'Ethnic wear'),
  ('MONSOONDENIM', 'Monsoon Denim',          'BRAVO',   'Denim'),
  ('PUREBITE',     'PureBite Nutrition',     'CHARLIE', 'Nutrition'),
  ('URBANBREW',    'UrbanBrew Coffee',       'CHARLIE', 'Beverages'),
  ('ZENLEAF',      'Zen Leaf Teas',          'CHARLIE', 'Beverages'),
  ('VITALROOTS',   'VitalRoots Ayurveda',    'CHARLIE', 'Wellness'),
  ('FITFUEL',      'FitFuel Protein',        'CHARLIE', 'Sports nutrition'),
  ('NESTCRAFT',    'NestCraft Home',         'DELTA',   'Home decor'),
  ('LUMAPET',      'LumaPet Care',           'DELTA',   'Pet care'),
  ('CLAYKILN',     'Clay & Kiln Ceramics',   'DELTA',   'Tableware'),
  ('BRIGHTNEST',   'BrightNest Lighting',    'DELTA',   'Lighting'),
  ('HOMEHARBOR',   'HomeHarbor Linen',       'DELTA',   'Home textiles'),
  ('VOLTEDGE',     'VoltEdge Audio',         'ECHO',    'Consumer audio'),
  ('VERVE',        'Verve Eyewear',          'ECHO',    'Eyewear'),
  ('PIXELPORT',    'PixelPort Accessories',  'ECHO',    'Mobile accessories'),
  ('CHARGEUP',     'ChargeUp Mobility',      'ECHO',    'EV accessories'),
  ('SOUNDNEST',    'SoundNest Smart Home',   'ECHO',    'Smart home')
) as v (code, name, pod_code, category)
join public.pods p on p.code = v.pod_code
on conflict (code) do update
  set name = excluded.name, pod_id = excluded.pod_id, category = excluded.category;

-- -----------------------------------------------------------------------------
-- Brand processes: each with its own operating calendar, minimum staff and
-- shift window
-- -----------------------------------------------------------------------------
insert into public.brand_processes (brand_id, process_id, calendar_type, min_staff, shift_start, shift_end)
select b.id, pr.id, v.calendar_type, v.min_staff, v.shift_start::time, v.shift_end::time
from (values
  -- Pod Alpha
  ('GLOWCRAFT',    'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('GLOWCRAFT',    'NDR', 'ALL_DAYS',                1, '09:00', '18:00'),
  ('GLOWCRAFT',    'ACC', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('VELVETSKIN',   'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('VELVETSKIN',   'RET', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('PETALPINE',    'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('PETALPINE',    'OM',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('SAFFRONSILK',  'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('SAFFRONSILK',  'ACC', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('SAFFRONSILK',  'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('LUMAGLOW',     'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('LUMAGLOW',     'ACC', 'ALL_DAYS',                1, '12:00', '21:00'),
  ('LUMAGLOW',     'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  -- Pod Bravo
  ('AURAFIT',      'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('AURAFIT',      'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('AURAFIT',      'RET', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('KINETIX',      'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('KINETIX',      'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('KINETIX',      'ACC', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('STRIDELAB',    'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('STRIDELAB',    'OM',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('THREADLOOM',   'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('THREADLOOM',   'RET', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('THREADLOOM',   'ACC', 'ALL_DAYS',                1, '09:00', '18:00'),
  ('MONSOONDENIM', 'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('MONSOONDENIM', 'ACC', 'ALL_DAYS',                1, '09:00', '18:00'),
  -- Pod Charlie
  ('PUREBITE',     'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('PUREBITE',     'RET', 'ALL_DAYS',                1, '09:00', '18:00'),
  ('PUREBITE',     'ACC', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('PUREBITE',     'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('URBANBREW',    'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('URBANBREW',    'ACC', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('URBANBREW',    'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('ZENLEAF',      'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('ZENLEAF',      'RET', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('VITALROOTS',   'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('VITALROOTS',   'RET', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('FITFUEL',      'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('FITFUEL',      'ACC', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('FITFUEL',      'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  -- Pod Delta
  ('NESTCRAFT',    'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('NESTCRAFT',    'ACC', 'ALL_DAYS',                1, '09:00', '18:00'),
  ('LUMAPET',      'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('LUMAPET',      'ACC', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('LUMAPET',      'RET', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('CLAYKILN',     'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('CLAYKILN',     'OM',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('BRIGHTNEST',   'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('BRIGHTNEST',   'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('HOMEHARBOR',   'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('HOMEHARBOR',   'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  -- Pod Echo
  ('VOLTEDGE',     'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('VOLTEDGE',     'ACC', 'ALL_DAYS',                1, '09:00', '18:00'),
  ('VOLTEDGE',     'NDR', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('VOLTEDGE',     'OM',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('VERVE',        'CS',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('VERVE',        'RET', 'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('VERVE',        'OM',  'MON_SAT_EXCEPT_HOLIDAYS', 1, '09:00', '18:00'),
  ('PIXELPORT',    'CS',  'ALL_DAYS',                1, '09:00', '18:00'),
  ('PIXELPORT',    'ACC', 'ALL_DAYS',                1, '13:00', '22:00'),
  ('PIXELPORT',    'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('CHARGEUP',     'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '08:00', '17:00'),
  ('CHARGEUP',     'NDR', 'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('SOUNDNEST',    'CS',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00'),
  ('SOUNDNEST',    'OM',  'DAILY_EXCEPT_HOLIDAYS',   1, '09:00', '18:00')
) as v (brand_code, process_code, calendar_type, min_staff, shift_start, shift_end)
join public.brands b on b.code = v.brand_code
join public.processes pr on pr.code = v.process_code
on conflict (brand_id, process_id) do update
  set calendar_type = excluded.calendar_type,
      min_staff = excluded.min_staff,
      shift_start = excluded.shift_start,
      shift_end = excluded.shift_end;

-- -----------------------------------------------------------------------------
-- Employee assignments (PRIMARY = regular work, BACKUP = trained cover)
-- -----------------------------------------------------------------------------
insert into public.employee_assignments (employee_id, brand_process_id, assignment_role)
select e.id, bp.id, v.role
from (values
  -- ===== PRIMARY: single-resource brands (one person handles every process) =====
  ('DS-1002', 'GLOWCRAFT',    'CS',  'PRIMARY'),
  ('DS-1002', 'GLOWCRAFT',    'NDR', 'PRIMARY'),
  ('DS-1002', 'GLOWCRAFT',    'ACC', 'PRIMARY'),
  ('DS-1003', 'VELVETSKIN',   'CS',  'PRIMARY'),   -- DS-1003 owns two brands
  ('DS-1003', 'VELVETSKIN',   'RET', 'PRIMARY'),
  ('DS-1003', 'PETALPINE',    'CS',  'PRIMARY'),
  ('DS-1003', 'PETALPINE',    'OM',  'PRIMARY'),
  ('DS-1008', 'SAFFRONSILK',  'CS',  'PRIMARY'),
  ('DS-1008', 'SAFFRONSILK',  'ACC', 'PRIMARY'),
  ('DS-1008', 'SAFFRONSILK',  'NDR', 'PRIMARY'),
  ('DS-1012', 'KINETIX',      'CS',  'PRIMARY'),   -- DS-1012 owns two brands
  ('DS-1012', 'KINETIX',      'NDR', 'PRIMARY'),
  ('DS-1012', 'KINETIX',      'ACC', 'PRIMARY'),
  ('DS-1012', 'STRIDELAB',    'CS',  'PRIMARY'),
  ('DS-1012', 'STRIDELAB',    'OM',  'PRIMARY'),
  ('DS-1013', 'THREADLOOM',   'CS',  'PRIMARY'),
  ('DS-1013', 'THREADLOOM',   'RET', 'PRIMARY'),
  ('DS-1013', 'THREADLOOM',   'ACC', 'PRIMARY'),
  ('DS-1015', 'MONSOONDENIM', 'CS',  'PRIMARY'),   -- owner is serving notice
  ('DS-1015', 'MONSOONDENIM', 'ACC', 'PRIMARY'),
  ('DS-1019', 'URBANBREW',    'CS',  'PRIMARY'),   -- DS-1019 owns two brands
  ('DS-1019', 'URBANBREW',    'ACC', 'PRIMARY'),
  ('DS-1019', 'URBANBREW',    'NDR', 'PRIMARY'),
  ('DS-1019', 'ZENLEAF',      'CS',  'PRIMARY'),
  ('DS-1019', 'ZENLEAF',      'RET', 'PRIMARY'),
  ('DS-1020', 'VITALROOTS',   'CS',  'PRIMARY'),
  ('DS-1020', 'VITALROOTS',   'RET', 'PRIMARY'),
  ('DS-1021', 'FITFUEL',      'CS',  'PRIMARY'),
  ('DS-1021', 'FITFUEL',      'ACC', 'PRIMARY'),
  ('DS-1021', 'FITFUEL',      'NDR', 'PRIMARY'),
  ('DS-1025', 'LUMAPET',      'CS',  'PRIMARY'),
  ('DS-1025', 'LUMAPET',      'ACC', 'PRIMARY'),
  ('DS-1025', 'LUMAPET',      'RET', 'PRIMARY'),
  ('DS-1026', 'CLAYKILN',     'CS',  'PRIMARY'),   -- DS-1026 owns two brands
  ('DS-1026', 'CLAYKILN',     'OM',  'PRIMARY'),
  ('DS-1026', 'BRIGHTNEST',   'CS',  'PRIMARY'),
  ('DS-1026', 'BRIGHTNEST',   'NDR', 'PRIMARY'),
  ('DS-1027', 'HOMEHARBOR',   'CS',  'PRIMARY'),
  ('DS-1027', 'HOMEHARBOR',   'NDR', 'PRIMARY'),
  ('DS-1031', 'VERVE',        'CS',  'PRIMARY'),
  ('DS-1031', 'VERVE',        'RET', 'PRIMARY'),
  ('DS-1031', 'VERVE',        'OM',  'PRIMARY'),
  ('DS-1032', 'PIXELPORT',    'CS',  'PRIMARY'),   -- DS-1032 owns two brands
  ('DS-1032', 'PIXELPORT',    'ACC', 'PRIMARY'),
  ('DS-1032', 'PIXELPORT',    'NDR', 'PRIMARY'),
  ('DS-1032', 'CHARGEUP',     'CS',  'PRIMARY'),
  ('DS-1032', 'CHARGEUP',     'NDR', 'PRIMARY'),
  ('DS-1033', 'SOUNDNEST',    'CS',  'PRIMARY'),
  ('DS-1033', 'SOUNDNEST',    'OM',  'PRIMARY'),
  -- ===== PRIMARY: multi-resource brands =====
  -- LUMAGLOW: three people, separate processes
  ('DS-1004', 'LUMAGLOW',     'CS',  'PRIMARY'),
  ('DS-1006', 'LUMAGLOW',     'ACC', 'PRIMARY'),
  ('DS-1007', 'LUMAGLOW',     'NDR', 'PRIMARY'),
  -- AURAFIT: two people share CS; a third handles NDR and RET
  ('DS-1010', 'AURAFIT',      'CS',  'PRIMARY'),
  ('DS-1011', 'AURAFIT',      'CS',  'PRIMARY'),
  ('DS-1014', 'AURAFIT',      'NDR', 'PRIMARY'),
  ('DS-1014', 'AURAFIT',      'RET', 'PRIMARY'),
  -- PUREBITE: two people, separate processes
  ('DS-1017', 'PUREBITE',     'CS',  'PRIMARY'),
  ('DS-1017', 'PUREBITE',     'RET', 'PRIMARY'),
  ('DS-1018', 'PUREBITE',     'ACC', 'PRIMARY'),
  ('DS-1018', 'PUREBITE',     'NDR', 'PRIMARY'),
  -- NESTCRAFT: two people share both processes
  ('DS-1023', 'NESTCRAFT',    'CS',  'PRIMARY'),
  ('DS-1023', 'NESTCRAFT',    'ACC', 'PRIMARY'),
  ('DS-1024', 'NESTCRAFT',    'CS',  'PRIMARY'),
  ('DS-1024', 'NESTCRAFT',    'ACC', 'PRIMARY'),
  -- VOLTEDGE: two people, separate processes
  ('DS-1029', 'VOLTEDGE',     'CS',  'PRIMARY'),
  ('DS-1029', 'VOLTEDGE',     'ACC', 'PRIMARY'),
  ('DS-1030', 'VOLTEDGE',     'NDR', 'PRIMARY'),
  ('DS-1030', 'VOLTEDGE',     'OM',  'PRIMARY'),
  -- ===== BACKUP: trained cover (pod leads, floaters and cross-trained peers) =====
  ('DS-1001', 'GLOWCRAFT',    'CS',  'BACKUP'),
  ('DS-1001', 'GLOWCRAFT',    'NDR', 'BACKUP'),
  ('DS-1001', 'SAFFRONSILK',  'CS',  'BACKUP'),
  ('DS-1001', 'PETALPINE',    'CS',  'BACKUP'),
  ('DS-1005', 'GLOWCRAFT',    'CS',  'BACKUP'),
  ('DS-1005', 'VELVETSKIN',   'CS',  'BACKUP'),
  ('DS-1005', 'PETALPINE',    'CS',  'BACKUP'),
  ('DS-1005', 'LUMAGLOW',     'CS',  'BACKUP'),
  ('DS-1005', 'LUMAGLOW',     'NDR', 'BACKUP'),
  ('DS-1005', 'LUMAPET',      'CS',  'BACKUP'),   -- cross-pod cover
  ('DS-1004', 'LUMAGLOW',     'ACC', 'BACKUP'),
  ('DS-1009', 'AURAFIT',      'CS',  'BACKUP'),
  ('DS-1009', 'AURAFIT',      'NDR', 'BACKUP'),
  ('DS-1009', 'KINETIX',      'CS',  'BACKUP'),
  ('DS-1009', 'STRIDELAB',    'CS',  'BACKUP'),
  ('DS-1009', 'THREADLOOM',   'CS',  'BACKUP'),
  ('DS-1013', 'MONSOONDENIM', 'CS',  'BACKUP'),
  ('DS-1013', 'MONSOONDENIM', 'ACC', 'BACKUP'),
  ('DS-1016', 'PUREBITE',     'CS',  'BACKUP'),
  ('DS-1016', 'URBANBREW',    'CS',  'BACKUP'),
  ('DS-1016', 'ZENLEAF',      'CS',  'BACKUP'),
  ('DS-1021', 'VITALROOTS',   'CS',  'BACKUP'),
  ('DS-1020', 'FITFUEL',      'CS',  'BACKUP'),
  ('DS-1022', 'LUMAPET',      'CS',  'BACKUP'),
  ('DS-1022', 'CLAYKILN',     'CS',  'BACKUP'),
  ('DS-1022', 'BRIGHTNEST',   'CS',  'BACKUP'),
  ('DS-1022', 'HOMEHARBOR',   'CS',  'BACKUP'),
  ('DS-1025', 'HOMEHARBOR',   'NDR', 'BACKUP'),
  ('DS-1028', 'VOLTEDGE',     'CS',  'BACKUP'),
  ('DS-1028', 'PIXELPORT',    'ACC', 'BACKUP'),
  ('DS-1028', 'SOUNDNEST',    'CS',  'BACKUP'),
  ('DS-1034', 'VOLTEDGE',     'CS',  'BACKUP'),
  ('DS-1034', 'VERVE',        'CS',  'BACKUP'),
  ('DS-1034', 'PIXELPORT',    'CS',  'BACKUP'),
  ('DS-1034', 'CHARGEUP',     'CS',  'BACKUP'),
  ('DS-1034', 'URBANBREW',    'CS',  'BACKUP'),   -- cross-pod cover
  -- ===== BACKUP: brand-level cross-training =====
  -- A backup trained on a brand covers all of that brand's processes, not only
  -- CS (same people as above, no new brands per person). Without this, every
  -- weekly off of a single owner leaves the brand's ACC/RET/NDR/OM unstaffed.
  ('DS-1009', 'AURAFIT', 'RET', 'BACKUP'),
  ('DS-1022', 'BRIGHTNEST', 'NDR', 'BACKUP'),
  ('DS-1034', 'CHARGEUP', 'NDR', 'BACKUP'),
  ('DS-1022', 'CLAYKILN', 'OM', 'BACKUP'),
  ('DS-1020', 'FITFUEL', 'ACC', 'BACKUP'),
  ('DS-1020', 'FITFUEL', 'NDR', 'BACKUP'),
  ('DS-1001', 'GLOWCRAFT', 'ACC', 'BACKUP'),
  ('DS-1005', 'GLOWCRAFT', 'ACC', 'BACKUP'),
  ('DS-1005', 'GLOWCRAFT', 'NDR', 'BACKUP'),
  ('DS-1025', 'HOMEHARBOR', 'CS', 'BACKUP'),
  ('DS-1022', 'HOMEHARBOR', 'NDR', 'BACKUP'),
  ('DS-1009', 'KINETIX', 'ACC', 'BACKUP'),
  ('DS-1009', 'KINETIX', 'NDR', 'BACKUP'),
  ('DS-1005', 'LUMAGLOW', 'ACC', 'BACKUP'),
  ('DS-1004', 'LUMAGLOW', 'NDR', 'BACKUP'),
  ('DS-1005', 'LUMAPET', 'ACC', 'BACKUP'),
  ('DS-1022', 'LUMAPET', 'ACC', 'BACKUP'),
  ('DS-1005', 'LUMAPET', 'RET', 'BACKUP'),
  ('DS-1022', 'LUMAPET', 'RET', 'BACKUP'),
  ('DS-1001', 'PETALPINE', 'OM', 'BACKUP'),
  ('DS-1005', 'PETALPINE', 'OM', 'BACKUP'),
  ('DS-1034', 'PIXELPORT', 'ACC', 'BACKUP'),
  ('DS-1028', 'PIXELPORT', 'CS', 'BACKUP'),
  ('DS-1028', 'PIXELPORT', 'NDR', 'BACKUP'),
  ('DS-1034', 'PIXELPORT', 'NDR', 'BACKUP'),
  ('DS-1016', 'PUREBITE', 'ACC', 'BACKUP'),
  ('DS-1016', 'PUREBITE', 'NDR', 'BACKUP'),
  ('DS-1016', 'PUREBITE', 'RET', 'BACKUP'),
  ('DS-1001', 'SAFFRONSILK', 'ACC', 'BACKUP'),
  ('DS-1001', 'SAFFRONSILK', 'NDR', 'BACKUP'),
  ('DS-1028', 'SOUNDNEST', 'OM', 'BACKUP'),
  ('DS-1009', 'STRIDELAB', 'OM', 'BACKUP'),
  ('DS-1009', 'THREADLOOM', 'ACC', 'BACKUP'),
  ('DS-1009', 'THREADLOOM', 'RET', 'BACKUP'),
  ('DS-1016', 'URBANBREW', 'ACC', 'BACKUP'),
  ('DS-1034', 'URBANBREW', 'ACC', 'BACKUP'),
  ('DS-1016', 'URBANBREW', 'NDR', 'BACKUP'),
  ('DS-1034', 'URBANBREW', 'NDR', 'BACKUP'),
  ('DS-1005', 'VELVETSKIN', 'RET', 'BACKUP'),
  ('DS-1034', 'VERVE', 'OM', 'BACKUP'),
  ('DS-1034', 'VERVE', 'RET', 'BACKUP'),
  ('DS-1021', 'VITALROOTS', 'RET', 'BACKUP'),
  ('DS-1028', 'VOLTEDGE', 'ACC', 'BACKUP'),
  ('DS-1034', 'VOLTEDGE', 'ACC', 'BACKUP'),
  ('DS-1028', 'VOLTEDGE', 'NDR', 'BACKUP'),
  ('DS-1034', 'VOLTEDGE', 'NDR', 'BACKUP'),
  ('DS-1028', 'VOLTEDGE', 'OM', 'BACKUP'),
  ('DS-1034', 'VOLTEDGE', 'OM', 'BACKUP'),
  ('DS-1016', 'ZENLEAF', 'RET', 'BACKUP')
) as v (employee_code, brand_code, process_code, role)
join public.employees e on e.code = v.employee_code
join public.brands b on b.code = v.brand_code
join public.processes pr on pr.code = v.process_code
join public.brand_processes bp on bp.brand_id = b.id and bp.process_id = pr.id
on conflict (employee_id, brand_process_id) do update
  set assignment_role = excluded.assignment_role;

-- -----------------------------------------------------------------------------
-- Weekly-off rules (0 = Sunday ... 6 = Saturday)
-- Employees not listed (DS-1021, DS-1033) have no preference.
-- -----------------------------------------------------------------------------
insert into public.weekly_off_rules (employee_id, day_of_week, rule_type)
select e.id, v.dow, v.rule_type
from (values
  ('DS-1001', 6, 'PREFERRED'), ('DS-1001', 0, 'PREFERRED'),
  ('DS-1002', 0, 'PREFERRED'),
  ('DS-1003', 0, 'PREFERRED'),
  ('DS-1004', 2, 'PREFERRED'),
  ('DS-1005', 4, 'PREFERRED'),
  ('DS-1006', 0, 'PREFERRED'),
  ('DS-1007', 5, 'FIXED'),
  ('DS-1008', 0, 'FIXED'),
  ('DS-1009', 6, 'PREFERRED'), ('DS-1009', 0, 'PREFERRED'),
  ('DS-1010', 1, 'PREFERRED'),
  ('DS-1011', 4, 'PREFERRED'),
  ('DS-1012', 0, 'FIXED'),
  ('DS-1013', 3, 'PREFERRED'),
  ('DS-1014', 0, 'PREFERRED'),
  ('DS-1015', 6, 'PREFERRED'),
  ('DS-1016', 6, 'PREFERRED'), ('DS-1016', 0, 'PREFERRED'),
  ('DS-1017', 5, 'PREFERRED'),
  ('DS-1018', 0, 'PREFERRED'),
  ('DS-1019', 0, 'PREFERRED'),
  ('DS-1020', 3, 'PREFERRED'),
  ('DS-1022', 6, 'PREFERRED'), ('DS-1022', 0, 'PREFERRED'),
  ('DS-1023', 0, 'PREFERRED'),
  ('DS-1024', 0, 'PREFERRED'),
  ('DS-1025', 2, 'PREFERRED'),
  ('DS-1026', 0, 'FIXED'),
  ('DS-1027', 1, 'PREFERRED'),
  ('DS-1028', 6, 'PREFERRED'), ('DS-1028', 0, 'PREFERRED'),
  ('DS-1029', 3, 'PREFERRED'),
  ('DS-1030', 0, 'FIXED'),
  ('DS-1031', 0, 'FIXED'),     ('DS-1031', 6, 'PREFERRED'),
  ('DS-1032', 4, 'PREFERRED'),
  ('DS-1034', 3, 'PREFERRED')
) as v (employee_code, dow, rule_type)
join public.employees e on e.code = v.employee_code
on conflict (employee_id, day_of_week) do update
  set rule_type = excluded.rule_type;

-- -----------------------------------------------------------------------------
-- Public holidays (fixed-date national holidays; configurable in the app)
-- -----------------------------------------------------------------------------
insert into public.public_holidays (holiday_date, name)
values
  ('2026-10-02', 'Gandhi Jayanti'),
  ('2026-12-25', 'Christmas Day'),
  ('2027-01-01', 'New Year''s Day'),
  ('2027-01-26', 'Republic Day'),
  ('2027-05-01', 'Labour Day'),
  ('2027-08-15', 'Independence Day'),
  ('2027-10-02', 'Gandhi Jayanti'),
  ('2027-12-25', 'Christmas Day')
on conflict (holiday_date) do update
  set name = excluded.name;

-- -----------------------------------------------------------------------------
-- Coverage requirements: minimum staffing on specific days
-- -----------------------------------------------------------------------------
insert into public.coverage_requirements (brand_process_id, day_of_week, min_staff, reason)
select bp.id, v.dow, v.min_staff, v.reason
from (values
  ('AURAFIT', 'CS', 0, 2, 'Weekend sale traffic: two agents on Sundays'),
  ('AURAFIT', 'CS', 6, 2, 'Weekend sale traffic: two agents on Saturdays')
) as v (brand_code, process_code, dow, min_staff, reason)
join public.brands b on b.code = v.brand_code
join public.processes pr on pr.code = v.process_code
join public.brand_processes bp on bp.brand_id = b.id and bp.process_id = pr.id
on conflict (brand_process_id, day_of_week) where day_of_week is not null do update
  set min_staff = excluded.min_staff, reason = excluded.reason;

insert into public.coverage_requirements (brand_process_id, specific_date, min_staff, reason)
select bp.id, v.specific_date::date, v.min_staff, v.reason
from (values
  ('GLOWCRAFT',  'CS',  '2027-01-26', 2, 'Republic Day sale: expected 2x ticket volume'),
  ('PUREBITE',   'CS',  '2027-01-17', 2, 'New protein range launch day'),
  ('THREADLOOM', 'ACC', '2027-01-01', 0, 'Client paused cart campaigns on New Year''s Day')
) as v (brand_code, process_code, specific_date, min_staff, reason)
join public.brands b on b.code = v.brand_code
join public.processes pr on pr.code = v.process_code
join public.brand_processes bp on bp.brand_id = b.id and bp.process_id = pr.id
on conflict (brand_process_id, specific_date) where specific_date is not null do update
  set min_staff = excluded.min_staff, reason = excluded.reason;

-- -----------------------------------------------------------------------------
-- Leaves and ad-hoc unavailability (no natural unique key: skip rows that
-- already exist so re-running does not duplicate them)
-- -----------------------------------------------------------------------------
insert into public.leaves (employee_id, leave_type, start_date, end_date, status, reason, requested_at, decided_at)
select e.id, v.leave_type, v.start_date::date, v.end_date::date, v.status, v.reason,
       (v.start_date::date - 10) + time '10:00',
       case when v.status = 'PENDING' then null else (v.start_date::date - 9) + time '15:30' end
from (values
  ('DS-1002', 'PLANNED',     '2027-01-12', '2027-01-14', 'APPROVED',  'Family wedding'),                                      -- S1
  ('DS-1004', 'SICK',        '2027-01-20', '2027-01-20', 'APPROVED',  'Fever'),                                               -- S2
  ('DS-1019', 'PLANNED',     '2027-01-06', '2027-01-07', 'APPROVED',  'Sister''s graduation'),                                -- S3
  ('DS-1010', 'CASUAL',      '2027-01-23', '2027-01-23', 'APPROVED',  'Personal errand'),                                     -- S4
  ('DS-1011', 'CASUAL',      '2027-01-23', '2027-01-23', 'PENDING',   'Family function'),                                     -- S4
  ('DS-1032', 'PLANNED',     '2027-01-28', '2027-01-29', 'PENDING',   'Short trip'),
  ('DS-1015', 'PLANNED',     '2027-01-02', '2027-01-02', 'REJECTED',  'Requested during notice-period handover'),
  ('DS-1029', 'TRAINING',    '2027-01-15', '2027-01-15', 'APPROVED',  'Product training for the VoltEdge launch'),
  ('DS-1026', 'UNAVAILABLE', '2027-01-18', '2027-01-18', 'APPROVED',  'Home internet migration; cannot work remotely'),
  ('DS-1025', 'PLANNED',     '2026-12-28', '2026-12-31', 'APPROVED',  'Year-end travel'),
  ('DS-1013', 'SICK',        '2026-12-22', '2026-12-22', 'APPROVED',  'Migraine'),
  ('DS-1020', 'CASUAL',      '2027-01-09', '2027-01-09', 'CANCELLED', 'Plans changed')
) as v (employee_code, leave_type, start_date, end_date, status, reason)
join public.employees e on e.code = v.employee_code
where not exists (
  select 1 from public.leaves l
  where l.employee_id = e.id
    and l.leave_type = v.leave_type
    and l.start_date = v.start_date::date
    and l.end_date = v.end_date::date
);

-- -----------------------------------------------------------------------------
-- Comp-offs earned by working holidays on 365-day processes
-- -----------------------------------------------------------------------------
insert into public.comp_offs (employee_id, earned_on, earned_reason, status, scheduled_for, expires_on)
select e.id, v.earned_on::date, v.earned_reason, v.status, v.scheduled_for::date, v.expires_on::date
from (values
  ('DS-1002', '2026-12-25', 'Worked Christmas Day on GlowCraft CS (365-day)',   'APPROVED', '2027-01-04', '2027-01-24'),
  ('DS-1017', '2026-12-25', 'Worked Christmas Day on PureBite CS (365-day)',    'APPROVED', '2027-01-08', '2027-01-24'),
  ('DS-1029', '2026-12-25', 'Worked Christmas Day on VoltEdge CS (365-day)',    'EARNED',   null,         '2027-01-24'),
  ('DS-1027', '2026-10-02', 'Worked Gandhi Jayanti on HomeHarbor CS (365-day)', 'TAKEN',    '2026-10-09', '2026-11-01')
) as v (employee_code, earned_on, earned_reason, status, scheduled_for, expires_on)
join public.employees e on e.code = v.employee_code
on conflict (employee_id, earned_on) do update
  set earned_reason = excluded.earned_reason,
      status = excluded.status,
      scheduled_for = excluded.scheduled_for,
      expires_on = excluded.expires_on;

commit;
