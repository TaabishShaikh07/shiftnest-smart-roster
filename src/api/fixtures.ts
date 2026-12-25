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
