/**
 * Small hand-written API dataset for unit tests. Names and codes follow the
 * Supabase seed (supabase/seed.sql) so the expectations read naturally.
 */
import type { RawData } from './mappers';
import type {
  ApiAssignment,
  ApiBrandDetail,
  ApiBrandProcess,
  ApiEmployee,
  ApiWeeklyOffRule,
} from './types';

const T = '2026-12-01T10:00:00Z';

export function employee(over: Partial<ApiEmployee> & Pick<ApiEmployee, 'id' | 'code' | 'full_name'>): ApiEmployee {
  return {
    email: `${over.code.toLowerCase()}@example.com`,
    job_title: 'Ops Associate',
    pod_id: 1,
    pod_code: 'ALPHA',
    pod_name: 'Pod Alpha',
    is_pod_lead: false,
    status: 'ACTIVE',
    weekly_offs_per_week: 1,
    created_at: T,
    ...over,
  };
}

function bp(id: number, processId: number, code: string, over: Partial<ApiBrandProcess> = {}): ApiBrandProcess {
  return {
    id,
    process_id: processId,
    process_code: code,
    process_name: code,
    calendar_type: 'ALL_DAYS',
    min_staff: 1,
    shift_start: null,
    shift_end: null,
    is_active: true,
    primary_count: 0,
    backup_count: 0,
    ...over,
  };
}

function brand(over: Partial<ApiBrandDetail> & Pick<ApiBrandDetail, 'id' | 'code' | 'name'>): ApiBrandDetail {
  return {
    pod_id: 1,
    pod_code: 'ALPHA',
    pod_name: 'Pod Alpha',
    category: 'Skincare',
    is_active: true,
    process_count: 0,
    primary_employee_count: 0,
    staffing_model: 'SINGLE_RESOURCE',
    created_at: T,
    processes: [],
    ...over,
  };
}

export function assignment(
  id: number,
  emp: ApiEmployee,
  b: ApiBrandDetail,
  processCode: string,
  role: 'PRIMARY' | 'BACKUP',
): ApiAssignment {
  const p = b.processes.find((x) => x.process_code === processCode);
  if (!p) throw new Error(`${b.code} has no ${processCode}`);
  return {
    id,
    employee_id: emp.id,
    employee_code: emp.code,
    employee_name: emp.full_name,
    brand_process_id: p.id,
    brand_id: b.id,
    brand_code: b.code,
    brand_name: b.name,
    process_id: p.process_id,
    process_code: processCode,
    process_name: processCode,
    assignment_role: role,
    created_at: T,
  };
}

function rule(id: number, emp: ApiEmployee, day: number, type: 'FIXED' | 'PREFERRED'): ApiWeeklyOffRule {
  return {
    id,
    employee_id: emp.id,
    employee_code: emp.code,
    employee_name: emp.full_name,
    day_of_week: day,
    rule_type: type,
    created_at: T,
  };
}

export function buildFixture(): RawData {
  const aarav = employee({ id: 1, code: 'DS-1001', full_name: 'Aarav Mehta', job_title: 'Pod Lead', is_pod_lead: true });
  const diya = employee({ id: 2, code: 'DS-1002', full_name: 'Diya Kapoor' });
  const karan = employee({ id: 6, code: 'DS-1006', full_name: 'Karan Bedi', status: 'NOTICE' });
  const sneha = employee({
    id: 9,
    code: 'DS-1009',
    full_name: 'Sneha Nair',
    pod_id: 2,
    pod_code: 'BRAVO',
    pod_name: 'Pod Bravo',
    is_pod_lead: true,
  });

  const glowcraft = brand({
    id: 10,
    code: 'GLOWCRAFT',
    name: 'GlowCraft D2C',
    processes: [bp(100, 1, 'CS'), bp(101, 2, 'ACC'), bp(102, 4, 'RET', { calendar_type: 'DAILY_EXCEPT_HOLIDAYS' })],
  });
  const velvet = brand({
    id: 11,
    code: 'VELVETSKIN',
    name: 'VelvetSkin Organics',
    processes: [
      bp(110, 1, 'CS', { calendar_type: 'DAILY_EXCEPT_HOLIDAYS' }),
      bp(111, 5, 'OM', { calendar_type: 'MON_SAT_EXCEPT_HOLIDAYS', min_staff: 2 }),
    ],
  });
  const aurafit = brand({
    id: 12,
    code: 'AURAFIT',
    name: 'AuraFit Athleisure',
    pod_id: 2,
    pod_code: 'BRAVO',
    pod_name: 'Pod Bravo',
    category: null,
    staffing_model: 'MULTI_RESOURCE',
    processes: [bp(120, 1, 'CS', { calendar_type: 'MON_SAT_EXCEPT_HOLIDAYS' })],
  });
  const empty = brand({ id: 13, code: 'NEWBRAND', name: 'New Brand', staffing_model: 'UNSTAFFED' });

  return {
    employees: [diya, aarav, karan, sneha],
    pods: [
      {
        id: 1, code: 'ALPHA', name: 'Pod Alpha', focus_area: 'Beauty & personal care', lead_employee_id: 1,
        lead_code: 'DS-1001', lead_name: 'Aarav Mehta', employee_count: 3, active_employee_count: 2,
        brand_count: 3, created_at: T,
      },
      {
        id: 2, code: 'BRAVO', name: 'Pod Bravo', focus_area: null, lead_employee_id: 9, lead_code: 'DS-1009',
        lead_name: 'Sneha Nair', employee_count: 1, active_employee_count: 1, brand_count: 1, created_at: T,
      },
    ],
    brands: [velvet, glowcraft, aurafit, empty],
    processes: [
      { id: 5, code: 'OM', name: 'Order Management', description: null, priority: 'HIGH', brand_count: 1, created_at: T },
      { id: 1, code: 'CS', name: 'Customer Support', description: 'Tickets', priority: 'CRITICAL', brand_count: 3, created_at: T },
      { id: 4, code: 'RET', name: 'Retention', description: null, priority: 'STANDARD', brand_count: 1, created_at: T },
    ],
    assignments: [
      assignment(1000, aarav, glowcraft, 'CS', 'PRIMARY'),
      assignment(1001, aarav, glowcraft, 'ACC', 'PRIMARY'),
      assignment(1002, diya, velvet, 'CS', 'PRIMARY'),
      assignment(1003, diya, velvet, 'OM', 'PRIMARY'),
      assignment(1004, diya, glowcraft, 'CS', 'BACKUP'),
      assignment(1005, karan, glowcraft, 'ACC', 'BACKUP'),
      assignment(1006, sneha, aurafit, 'CS', 'PRIMARY'),
    ],
    weeklyOffRules: [rule(1, aarav, 0, 'FIXED'), rule(2, diya, 0, 'FIXED'), rule(3, diya, 3, 'PREFERRED')],
    leaves: [
      {
        id: 7, employee_id: 1, employee_code: 'DS-1001', employee_name: 'Aarav Mehta', leave_type: 'PLANNED',
        start_date: '2026-12-30', end_date: '2027-01-02', days: 4, status: 'APPROVED', reason: 'Year-end travel',
        requested_at: '2026-11-28T09:00:00Z', decided_at: '2026-11-29T09:00:00Z',
      },
      {
        id: 3, employee_id: 2, employee_code: 'DS-1002', employee_name: 'Diya Kapoor', leave_type: 'TRAINING',
        start_date: '2026-12-11', end_date: '2026-12-11', days: 1, status: 'CANCELLED', reason: null,
        requested_at: '2026-12-01T09:00:00Z', decided_at: null,
      },
    ],
    holidays: [
      { id: 2, holiday_date: '2027-05-01', name: 'Labour Day', day_of_week: 6, created_at: T },
      { id: 1, holiday_date: '2026-12-25', name: 'Christmas Day', day_of_week: 5, created_at: T },
    ],
    compOffs: [],
  };
}

/**
 * The five seed employees who each own two brands (supabase/seed.sql), with
 * the same brand-process calendars. Before the multi-brand fix the second
 * brand of each owner (VelvetSkin, Stride Lab, Zen Leaf, Clay & Kiln,
 * ChargeUp) showed Team Size 0 and 0% coverage. Also includes a backup-only
 * person and an INACTIVE primary on ChargeUp: the API's
 * primary_employee_count counts that inactive person (2), Team Size must not.
 */
export function buildMultiBrandFixture(): RawData {
  const owner = (id: number, code: string, full_name: string) => employee({ id, code, full_name });
  const e1003 = owner(3, 'DS-1003', 'Owner 1003');
  const e1012 = owner(12, 'DS-1012', 'Owner 1012');
  const e1019 = owner(19, 'DS-1019', 'Owner 1019');
  const e1026 = owner(26, 'DS-1026', 'Owner 1026');
  const e1032 = owner(32, 'DS-1032', 'Owner 1032');
  const e1034 = owner(34, 'DS-1034', 'Backup 1034');
  const gone = employee({ id: 99, code: 'DS-1099', full_name: 'Former Owner', status: 'INACTIVE' });

  const D = 'DAILY_EXCEPT_HOLIDAYS' as const;
  const MS = 'MON_SAT_EXCEPT_HOLIDAYS' as const;
  const A = 'ALL_DAYS' as const;
  const PID: Record<string, number> = { CS: 1, ACC: 2, NDR: 3, RET: 4, OM: 5 };
  const mk = (id: number, code: string, name: string, procs: [string, ApiBrandProcess['calendar_type']][], over: Partial<ApiBrandDetail> = {}) =>
    brand({
      id, code, name, process_count: procs.length, primary_employee_count: 1,
      processes: procs.map(([p, cal], i) => bp(id * 10 + i, PID[p], p, { calendar_type: cal })),
      ...over,
    });

  const velvet = mk(20, 'VELVETSKIN', 'VelvetSkin Organics', [['CS', D], ['RET', MS]]);
  const petal = mk(21, 'PETALPINE', 'Petal & Pine', [['CS', MS], ['OM', MS]]);
  const kinetix = mk(22, 'KINETIX', 'Kinetix Gear', [['CS', MS], ['NDR', MS], ['ACC', MS]]);
  const stride = mk(23, 'STRIDELAB', 'Stride Lab Footwear', [['CS', MS], ['OM', MS]]);
  const urban = mk(24, 'URBANBREW', 'UrbanBrew Coffee', [['CS', D], ['ACC', D], ['NDR', MS]]);
  const zen = mk(25, 'ZENLEAF', 'Zen Leaf Teas', [['CS', MS], ['RET', MS]]);
  const clay = mk(26, 'CLAYKILN', 'Clay & Kiln Ceramics', [['CS', MS], ['OM', MS]]);
  const bright = mk(27, 'BRIGHTNEST', 'BrightNest Lighting', [['CS', MS], ['NDR', MS]]);
  const pixel = mk(28, 'PIXELPORT', 'PixelPort Accessories', [['CS', A], ['ACC', A], ['NDR', D]]);
  const charge = mk(29, 'CHARGEUP', 'ChargeUp Mobility', [['CS', D], ['NDR', D]], { primary_employee_count: 2 });

  let n = 2000;
  const prim = (e: ApiEmployee, b: ApiBrandDetail, ...procs: string[]) =>
    procs.map((p) => assignment(n++, e, b, p, 'PRIMARY'));

  return {
    employees: [e1003, e1012, e1019, e1026, e1032, e1034, gone],
    pods: [
      {
        id: 1, code: 'ALPHA', name: 'Pod Alpha', focus_area: null, lead_employee_id: null, lead_code: null,
        lead_name: null, employee_count: 7, active_employee_count: 6, brand_count: 10, created_at: T,
      },
    ],
    brands: [velvet, petal, kinetix, stride, urban, zen, clay, bright, pixel, charge],
    processes: Object.entries(PID).map(([code, id]) => ({
      id, code, name: code, description: null, priority: 'HIGH' as const, brand_count: 0, created_at: T,
    })),
    assignments: [
      // Same order and counts as the seed: the first brand listed wins `brand`.
      ...prim(e1003, velvet, 'CS', 'RET'), ...prim(e1003, petal, 'CS', 'OM'),
      ...prim(e1012, kinetix, 'CS', 'NDR', 'ACC'), ...prim(e1012, stride, 'CS', 'OM'),
      ...prim(e1019, urban, 'CS', 'ACC', 'NDR'), ...prim(e1019, zen, 'CS', 'RET'),
      ...prim(e1026, clay, 'CS', 'OM'), ...prim(e1026, bright, 'CS', 'NDR'),
      ...prim(e1032, pixel, 'CS', 'ACC', 'NDR'), ...prim(e1032, charge, 'CS', 'NDR'),
      assignment(n++, e1034, charge, 'CS', 'BACKUP'),
      assignment(n++, e1034, charge, 'NDR', 'BACKUP'),
      ...prim(gone, charge, 'CS'),
    ],
    weeklyOffRules: [],
    leaves: [],
    holidays: [{ id: 1, holiday_date: '2026-12-25', name: 'Christmas Day', day_of_week: 5, created_at: T }],
    compOffs: [],
  };
}
