/**
 * Pure functions that translate between API records (src/api/types.ts) and
 * the shapes the existing screens use (src/types/roster.ts).
 *
 * The screens were built around a flat, denormalised model (an employee has
 * one brand, a list of processes and one preferred off day). The database is
 * normalised (employees -> assignments -> brand processes). These adapters
 * derive the flat view from the normalised data and turn edits made in the
 * flat view into the API calls that express them. Nothing here talks to the
 * network, so it is all unit-tested.
 */
import type {
  Brand,
  CalendarModel,
  ConflictItem,
  Employee,
  EmployeeStatus,
  Holiday,
  LeaveRequest,
  MonthKey,
  Pod,
  ProcessCode,
  ProcessInfo,
  ShiftCode,
  StaffingModel,
} from '../types/roster';
import { dateInMonth, monthOf, splitRangeByMonth } from '../utils/dates';
import type {
  ApiAssignment,
  ApiAssignmentCreate,
  ApiAssignmentRole,
  ApiBrandDetail,
  ApiCalendarType,
  ApiCompOff,
  ApiEmployee,
  ApiEmployeeCreate,
  ApiEmployeeStatus,
  ApiEmployeeUpdate,
  ApiHoliday,
  ApiId,
  ApiLeave,
  ApiLeaveCreate,
  ApiLeaveStatus,
  ApiLeaveType,
  ApiPod,
  ApiPriority,
  ApiProcess,
  ApiRoster,
  ApiStaffingModel,
  ApiWeeklyOffRule,
} from './types';

// ---------------------------------------------------------------------------
// Enum maps
// ---------------------------------------------------------------------------

const PROCESS_FROM_API: Record<string, ProcessCode> = {
  CS: 'CS',
  ACC: 'ACC',
  NDR: 'NDR',
  RET: 'Retention',
  OM: 'Order Mgmt',
};
const PROCESS_TO_API: Record<ProcessCode, string> = {
  CS: 'CS',
  ACC: 'ACC',
  NDR: 'NDR',
  Retention: 'RET',
  'Order Mgmt': 'OM',
};
const PROCESS_ORDER: string[] = ['CS', 'ACC', 'NDR', 'Retention', 'Order Mgmt'];

/** Unknown codes (a process added later in the database) pass through unchanged. */
export const processCodeFromApi = (code: string): ProcessCode =>
  PROCESS_FROM_API[code] ?? (code as ProcessCode);
export const processCodeToApi = (code: ProcessCode): string => PROCESS_TO_API[code] ?? code;

export const EMPLOYEE_STATUS_FROM_API: Record<ApiEmployeeStatus, EmployeeStatus> = {
  ACTIVE: 'Active',
  NOTICE: 'Notice',
  INACTIVE: 'Inactive',
};
export const EMPLOYEE_STATUS_TO_API: Record<EmployeeStatus, ApiEmployeeStatus> = {
  Active: 'ACTIVE',
  Notice: 'NOTICE',
  Inactive: 'INACTIVE',
};

export const LEAVE_TYPE_FROM_API: Record<ApiLeaveType, LeaveRequest['type']> = {
  PLANNED: 'Planned Leave',
  SICK: 'Sick Leave',
  CASUAL: 'Casual Leave',
  EMERGENCY: 'Emergency',
  TRAINING: 'Training',
  UNAVAILABLE: 'Unavailable',
};
export const LEAVE_TYPE_TO_API: Record<LeaveRequest['type'], ApiLeaveType> = {
  'Planned Leave': 'PLANNED',
  'Sick Leave': 'SICK',
  'Casual Leave': 'CASUAL',
  Emergency: 'EMERGENCY',
  Training: 'TRAINING',
  Unavailable: 'UNAVAILABLE',
};

export const LEAVE_STATUS_FROM_API: Record<ApiLeaveStatus, LeaveRequest['status']> = {
  PENDING: 'Pending',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  CANCELLED: 'Cancelled',
};
export const LEAVE_STATUS_TO_API: Record<LeaveRequest['status'], ApiLeaveStatus> = {
  Pending: 'PENDING',
  Approved: 'APPROVED',
  Rejected: 'REJECTED',
  Cancelled: 'CANCELLED',
};

const PRIORITY_FROM_API: Record<ApiPriority, ProcessInfo['priority']> = {
  CRITICAL: 'Critical',
  HIGH: 'High',
  STANDARD: 'Standard',
};

const STAFFING_FROM_API: Record<ApiStaffingModel, StaffingModel> = {
  SINGLE_RESOURCE: 'Single Owner',
  MULTI_RESOURCE: 'Multi-Staff',
  UNSTAFFED: 'Unstaffed',
};

export const CALENDAR_FROM_API: Record<ApiCalendarType, CalendarModel> = {
  ALL_DAYS: '365',
  DAILY_EXCEPT_HOLIDAYS: 'DAILY_EX_HOL',
  MON_SAT_EXCEPT_HOLIDAYS: 'MON_SAT_EX_HOL',
};

/** Holidays close every calendar except ALL_DAYS (the rule the database uses). */
const HOLIDAY_CLOSED_CALENDARS: CalendarModel[] = ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'];

// Most demanding first: a brand with any 365-day process needs 365-day cover.
const CALENDAR_RANK: ApiCalendarType[] = ['ALL_DAYS', 'DAILY_EXCEPT_HOLIDAYS', 'MON_SAT_EXCEPT_HOLIDAYS'];

// ---------------------------------------------------------------------------
// Raw data -> screen data
// ---------------------------------------------------------------------------

/** Everything the app loads from the API in one refresh. */
export interface RawData {
  employees: ApiEmployee[];
  pods: ApiPod[];
  brands: ApiBrandDetail[];
  processes: ApiProcess[];
  assignments: ApiAssignment[];
  weeklyOffRules: ApiWeeklyOffRule[];
  leaves: ApiLeave[];
  holidays: ApiHoliday[];
  compOffs: ApiCompOff[];
}

export interface Directory {
  employees: Employee[];
  brands: Brand[];
  pods: Pod[];
  processes: ProcessInfo[];
  leaves: LeaveRequest[];
  holidays: Holiday[];
}

export const EMPTY_DIRECTORY: Directory = {
  employees: [],
  brands: [],
  pods: [],
  processes: [],
  leaves: [],
  holidays: [],
};

const byCode = (a: { code: string }, b: { code: string }) => a.code.localeCompare(b.code);

/** The calendar a brand must be covered on, from its brand processes. */
export function brandCalendar(brand: Pick<ApiBrandDetail, 'processes'>): CalendarModel {
  const active = brand.processes.filter((p) => p.is_active);
  const pool = active.length ? active : brand.processes;
  for (const type of CALENDAR_RANK) {
    if (pool.some((p) => p.calendar_type === type)) return CALENDAR_FROM_API[type];
  }
  // No processes yet: assume full cover, the safest assumption for coverage checks.
  return '365';
}

function brandMinDailyStaff(brand: ApiBrandDetail): number {
  const active = brand.processes.filter((p) => p.is_active);
  return active.length ? Math.max(...active.map((p) => p.min_staff)) : 1;
}

interface BrandStat {
  brandId: ApiId;
  code: string;
  name: string;
  primary: number;
  total: number;
}

/** Per-brand assignment counts for one employee, best match first. */
function brandStats(assignments: ApiAssignment[]): BrandStat[] {
  const stats = new Map<ApiId, BrandStat>();
  assignments.forEach((a) => {
    const stat = stats.get(a.brand_id) ?? {
      brandId: a.brand_id,
      code: a.brand_code,
      name: a.brand_name,
      primary: 0,
      total: 0,
    };
    stat.total += 1;
    if (a.assignment_role === 'PRIMARY') stat.primary += 1;
    stats.set(a.brand_id, stat);
  });
  return [...stats.values()].sort(
    (a, b) => b.primary - a.primary || b.total - a.total || a.code.localeCompare(b.code),
  );
}

/** PREFERRED day first (it is what the form edits), then FIXED; -1 if none. */
export function preferredOffDay(rules: ApiWeeklyOffRule[]): number {
  const sorted = [...rules].sort(
    (a, b) =>
      (a.rule_type === 'PREFERRED' ? 0 : 1) - (b.rule_type === 'PREFERRED' ? 0 : 1) ||
      a.day_of_week - b.day_of_week,
  );
  return sorted.length ? sorted[0].day_of_week : -1;
}

/**
 * The employee who owns a brand: most PRIMARY assignments on it; ties go to
 * the lead of the brand's pod, then the lowest employee code.
 */
function brandOwners(raw: RawData): Map<ApiId, ApiEmployee> {
  const employeesById = new Map(raw.employees.map((e) => [e.id, e]));
  const counts = new Map<ApiId, Map<ApiId, number>>();
  raw.assignments.forEach((a) => {
    if (a.assignment_role !== 'PRIMARY') return;
    const perBrand = counts.get(a.brand_id) ?? new Map<ApiId, number>();
    perBrand.set(a.employee_id, (perBrand.get(a.employee_id) ?? 0) + 1);
    counts.set(a.brand_id, perBrand);
  });
  const owners = new Map<ApiId, ApiEmployee>();
  raw.brands.forEach((brand) => {
    const perBrand = counts.get(brand.id);
    if (!perBrand) return;
    const ranked = [...perBrand.entries()]
      .map(([employeeId, count]) => ({ employee: employeesById.get(employeeId), count }))
      .filter((r): r is { employee: ApiEmployee; count: number } => !!r.employee)
      .sort((a, b) => {
        const leadA = a.employee.is_pod_lead && a.employee.pod_id === brand.pod_id ? 1 : 0;
        const leadB = b.employee.is_pod_lead && b.employee.pod_id === brand.pod_id ? 1 : 0;
        return b.count - a.count || leadB - leadA || a.employee.code.localeCompare(b.employee.code);
      });
    if (ranked.length) owners.set(brand.id, ranked[0].employee);
  });
  return owners;
}

export function toEmployee(
  emp: ApiEmployee,
  assignments: ApiAssignment[],
  rules: ApiWeeklyOffRule[],
  calendars: Map<ApiId, CalendarModel>,
): Employee {
  const stats = brandStats(assignments);
  const main = stats[0];
  const backup = stats
    .filter((s) => s !== main && s.primary === 0)
    .sort((a, b) => a.code.localeCompare(b.code))[0];
  const byProcessOrder = (a: ProcessCode, b: ProcessCode) => {
    const ia = PROCESS_ORDER.indexOf(a);
    const ib = PROCESS_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  };
  const processes = [...new Set(assignments.map((a) => processCodeFromApi(a.process_code)))].sort(byProcessOrder);
  // Every brand this person is a PRIMARY on (a person may own two brands).
  const primaryProcessesByBrand: Record<string, ProcessCode[]> = {};
  assignments
    .filter((a) => a.assignment_role === 'PRIMARY')
    .forEach((a) => {
      const list = (primaryProcessesByBrand[a.brand_name] ??= []);
      const code = processCodeFromApi(a.process_code);
      if (!list.includes(code)) list.push(code);
    });
  Object.values(primaryProcessesByBrand).forEach((list) => list.sort(byProcessOrder));
  const primaryBrands = Object.keys(primaryProcessesByBrand).sort((a, b) => a.localeCompare(b));
  return {
    id: emp.code,
    apiId: emp.id,
    name: emp.full_name,
    role: emp.job_title,
    pod: emp.pod_name,
    brand: main?.name ?? '',
    processes,
    prefOff: preferredOffDay(rules),
    model: (main && calendars.get(main.brandId)) || '365',
    status: EMPLOYEE_STATUS_FROM_API[emp.status],
    isPrimaryOwner: !!main && main.primary > 0,
    email: emp.email,
    backupForBrand: backup?.name,
    primaryBrands,
    primaryProcessesByBrand,
    primaryBrandProcessIds: assignments
      .filter((a) => a.assignment_role === 'PRIMARY')
      .map((a) => a.brand_process_id)
      .sort((a, b) => a - b),
  };
}

export function toLeave(leave: ApiLeave): LeaveRequest {
  const [first] = splitRangeByMonth(leave.start_date, leave.end_date);
  return {
    id: String(leave.id),
    apiId: leave.id,
    employeeId: leave.employee_code,
    month: monthOf(leave.start_date),
    days: first ? first.days : [],
    startDate: leave.start_date,
    endDate: leave.end_date,
    type: LEAVE_TYPE_FROM_API[leave.leave_type],
    status: LEAVE_STATUS_FROM_API[leave.status],
    reason: leave.reason ?? '',
    requestedOn: leave.requested_at.slice(0, 10),
  };
}

export function toHoliday(holiday: ApiHoliday): Holiday {
  return {
    id: String(holiday.id),
    apiId: holiday.id,
    name: holiday.name,
    date: holiday.holiday_date,
    month: monthOf(holiday.holiday_date),
    day: Number(holiday.holiday_date.slice(8, 10)),
    region: '',
    appliesTo: [...HOLIDAY_CLOSED_CALENDARS],
  };
}

export function buildDirectory(raw: RawData): Directory {
  const calendars = new Map(raw.brands.map((b) => [b.id, brandCalendar(b)]));
  const owners = brandOwners(raw);

  const assignmentsByEmployee = new Map<ApiId, ApiAssignment[]>();
  raw.assignments.forEach((a) => {
    const list = assignmentsByEmployee.get(a.employee_id) ?? [];
    list.push(a);
    assignmentsByEmployee.set(a.employee_id, list);
  });
  const rulesByEmployee = new Map<ApiId, ApiWeeklyOffRule[]>();
  raw.weeklyOffRules.forEach((r) => {
    const list = rulesByEmployee.get(r.employee_id) ?? [];
    list.push(r);
    rulesByEmployee.set(r.employee_id, list);
  });

  const employees = [...raw.employees]
    .sort(byCode)
    .map((e) =>
      toEmployee(e, assignmentsByEmployee.get(e.id) ?? [], rulesByEmployee.get(e.id) ?? [], calendars),
    );

  const brands: Brand[] = [...raw.brands].sort(byCode).map((b) => ({
    id: b.code,
    apiId: b.id,
    name: b.name,
    pod: b.pod_name,
    staffingModel: STAFFING_FROM_API[b.staffing_model],
    calendarModel: calendars.get(b.id) ?? '365',
    primaryOwnerId: owners.get(b.id)?.code ?? '',
    slaTarget: null,
    minDailyStaff: brandMinDailyStaff(b),
    category: b.category ?? '',
    brandProcessIds: b.processes.map((p) => p.id),
  }));

  const pods: Pod[] = [...raw.pods].sort(byCode).map((p) => ({
    id: p.code,
    apiId: p.id,
    name: p.name,
    label: p.focus_area ?? '',
    leadId: p.lead_code ?? '',
    focus: '',
    targetHeadcount: null,
  }));

  const processes: ProcessInfo[] = [...raw.processes]
    .sort((a, b) => {
      const ia = PROCESS_ORDER.indexOf(processCodeFromApi(a.code));
      const ib = PROCESS_ORDER.indexOf(processCodeFromApi(b.code));
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.code.localeCompare(b.code);
    })
    .map((p) => ({
      apiId: p.id,
      code: processCodeFromApi(p.code),
      name: p.name,
      description: p.description ?? '',
      slaResponseTime: '',
      priority: PRIORITY_FROM_API[p.priority],
    }));

  const leaves = [...raw.leaves]
    .sort((a, b) => a.start_date.localeCompare(b.start_date) || a.id - b.id)
    .map(toLeave);

  const holidays = [...raw.holidays]
    .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
    .map(toHoliday);

  return { employees, brands, pods, processes, leaves, holidays };
}

/**
 * The roster engine reads one month per leave. A leave that crosses a month
 * boundary is split into one entry per month so every day is honoured.
 */
export function splitLeavesForEngine(leaves: LeaveRequest[]): LeaveRequest[] {
  return leaves.flatMap((lv) =>
    lv.startDate && lv.endDate
      ? splitRangeByMonth(lv.startDate, lv.endDate).map((seg) => ({ ...lv, month: seg.month, days: seg.days }))
      : [lv],
  );
}

// ---------------------------------------------------------------------------
// Screen data -> API payloads
// ---------------------------------------------------------------------------

/** Next free `DS-####` code (the database still enforces uniqueness). */
export function nextEmployeeCode(existingCodes: string[]): string {
  const max = existingCodes.reduce((acc, code) => {
    const match = /^DS-(\d+)$/.exec(code);
    return match ? Math.max(acc, Number(match[1])) : acc;
  }, 1000);
  return `DS-${max + 1}`;
}

/** A brand code (`[A-Z0-9][A-Z0-9_-]{1,31}`) derived from its name, unique among `existing`. */
export function brandCodeFromName(name: string, existingCodes: string[]): string {
  let base = name
    .toUpperCase()
    .normalize('NFKD')
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 28);
  if (base.length < 2) base = `BRAND${base}`;
  const taken = new Set(existingCodes);
  if (!taken.has(base)) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
  return `${base}-${Date.now() % 100000}`;
}

export type EmployeeForm = Pick<Employee, 'name' | 'role' | 'email' | 'status' | 'pod'>;

export function employeeCreatePayload(form: EmployeeForm, code: string, podId: ApiId): ApiEmployeeCreate {
  return {
    code,
    full_name: form.name.trim(),
    email: form.email.trim(),
    job_title: form.role.trim(),
    pod_id: podId,
    status: EMPLOYEE_STATUS_TO_API[form.status],
  };
}

/** Only the profile fields that changed; empty when nothing changed. */
export function employeeUpdatePayload(
  prev: EmployeeForm,
  next: EmployeeForm,
  podId: ApiId | undefined,
): ApiEmployeeUpdate {
  const body: ApiEmployeeUpdate = {};
  if (next.name.trim() !== prev.name) body.full_name = next.name.trim();
  if (next.role.trim() !== prev.role) body.job_title = next.role.trim();
  if (next.email.trim() !== prev.email) body.email = next.email.trim();
  if (next.status !== prev.status) body.status = EMPLOYEE_STATUS_TO_API[next.status];
  if (next.pod !== prev.pod && podId !== undefined) body.pod_id = podId;
  return body;
}

export function leaveCreatePayload(
  leave: Pick<LeaveRequest, 'month' | 'days' | 'type' | 'status' | 'reason'>,
  employeeId: ApiId,
): ApiLeaveCreate {
  if (!leave.days.length) throw new Error('A leave needs at least one day.');
  const sorted = [...leave.days].sort((a, b) => a - b);
  return {
    employee_id: employeeId,
    leave_type: LEAVE_TYPE_TO_API[leave.type],
    start_date: dateInMonth(leave.month, sorted[0]),
    end_date: dateInMonth(leave.month, sorted[sorted.length - 1]),
    status: LEAVE_STATUS_TO_API[leave.status],
    reason: leave.reason.trim() || null,
  };
}

// ---------------------------------------------------------------------------
// Assignment and weekly-off planning
// ---------------------------------------------------------------------------

export interface AssignmentPlan {
  deletes: ApiId[];
  roleChanges: { id: ApiId; role: ApiAssignmentRole }[];
  creates: ApiAssignmentCreate[];
  warnings: string[];
}

export class PlanError extends Error {}

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

/**
 * Turns an edit of the flat employee fields (brand, processes, backup brand,
 * primary-owner flag) into assignment API calls. Throws `PlanError` with a
 * readable message when the edit cannot be expressed, before anything is sent.
 *
 * Rules (also documented in backend/README.md's frontend mapping):
 * - Brand / processes: the employee gets a PRIMARY assignment for each
 *   selected process the brand runs. Changing the brand moves the PRIMARY
 *   assignments off the previously shown brand. Other brands are untouched.
 * - Backup brand: BACKUP assignments for the selected processes the backup
 *   brand runs; clearing it removes the BACKUP assignments on the old one.
 * - Primary-owner toggle: flips the role of the employee's assignments on the
 *   shown brand (PRIMARY <-> BACKUP).
 */
export function planAssignments(args: {
  employeeId: ApiId;
  current: ApiAssignment[];
  brands: ApiBrandDetail[];
  prev: Employee | null;
  next: Pick<Employee, 'brand' | 'processes' | 'backupForBrand' | 'isPrimaryOwner'>;
}): AssignmentPlan {
  const { employeeId, current, brands, prev, next } = args;
  const plan: AssignmentPlan = { deletes: [], roleChanges: [], creates: [], warnings: [] };
  const touched = new Set<ApiId>();
  const brandByName = new Map(brands.map((b) => [b.name, b]));
  const findBrand = (name: string) => {
    const brand = brandByName.get(name);
    if (!brand) throw new PlanError(`Brand "${name}" was not found. Refresh and try again.`);
    return brand;
  };
  const matching = (brand: ApiBrandDetail, processes: ProcessCode[]) => {
    const offered = brand.processes.filter((p) => processes.includes(processCodeFromApi(p.process_code)));
    const missing = processes.filter(
      (code) => !brand.processes.some((p) => processCodeFromApi(p.process_code) === code),
    );
    return { offered, missing };
  };

  const brandChanged = !prev || prev.brand !== next.brand;
  const processesChanged = !prev || !sameSet(prev.processes, next.processes);
  let target: ApiBrandDetail | undefined;

  if (next.brand && (brandChanged || processesChanged)) {
    target = findBrand(next.brand);
    const { offered, missing } = matching(target, next.processes);
    if (!offered.length) {
      throw new PlanError(
        `${target.name} does not run ${next.processes.join(', ')}. Pick processes the brand runs.`,
      );
    }
    if (missing.length) plan.warnings.push(`${target.name} does not run ${missing.join(', ')}; not assigned.`);

    const wanted = new Set(offered.map((p) => p.id));
    offered.forEach((bp) => {
      const existing = current.find((a) => a.brand_process_id === bp.id);
      if (!existing) {
        plan.creates.push({ employee_id: employeeId, brand_process_id: bp.id, assignment_role: 'PRIMARY' });
      } else if (existing.assignment_role !== 'PRIMARY') {
        plan.roleChanges.push({ id: existing.id, role: 'PRIMARY' });
        touched.add(existing.id);
      } else {
        touched.add(existing.id);
      }
    });

    if (prev) {
      current
        .filter((a) => a.assignment_role === 'PRIMARY' && !touched.has(a.id))
        .filter(
          (a) =>
            (a.brand_id === target!.id && !wanted.has(a.brand_process_id)) ||
            (brandChanged && prev.brand !== '' && a.brand_name === prev.brand),
        )
        .forEach((a) => {
          plan.deletes.push(a.id);
          touched.add(a.id);
        });
    }
  }

  const prevBackup = prev?.backupForBrand || '';
  const nextBackup = next.backupForBrand || '';
  if (prevBackup !== nextBackup) {
    if (nextBackup && nextBackup === next.brand) {
      throw new PlanError('The backup brand must be different from the assigned brand.');
    }
    if (prevBackup) {
      current
        .filter((a) => a.assignment_role === 'BACKUP' && a.brand_name === prevBackup && !touched.has(a.id))
        .forEach((a) => {
          plan.deletes.push(a.id);
          touched.add(a.id);
        });
    }
    if (nextBackup) {
      const backupBrand = findBrand(nextBackup);
      const { offered } = matching(backupBrand, next.processes);
      if (!offered.length) {
        throw new PlanError(
          `${backupBrand.name} does not run any of ${next.processes.join(', ')}, so no backup can be assigned.`,
        );
      }
      offered.forEach((bp) => {
        if (!current.some((a) => a.brand_process_id === bp.id)) {
          plan.creates.push({ employee_id: employeeId, brand_process_id: bp.id, assignment_role: 'BACKUP' });
        }
      });
    }
  }

  if (prev && !brandChanged && prev.isPrimaryOwner !== next.isPrimaryOwner && next.brand) {
    const from: ApiAssignmentRole = next.isPrimaryOwner ? 'BACKUP' : 'PRIMARY';
    const to: ApiAssignmentRole = next.isPrimaryOwner ? 'PRIMARY' : 'BACKUP';
    const flips = current.filter(
      (a) => a.brand_name === next.brand && a.assignment_role === from && !touched.has(a.id),
    );
    if (!flips.length) {
      throw new PlanError(`No ${from.toLowerCase()} assignments on ${next.brand} to change.`);
    }
    flips.forEach((a) => plan.roleChanges.push({ id: a.id, role: to }));
  }

  return plan;
}

export const isEmptyPlan = (plan: AssignmentPlan) =>
  !plan.deletes.length && !plan.roleChanges.length && !plan.creates.length;

export type WeeklyOffPlan =
  | { kind: 'none' }
  | { kind: 'create'; day: number }
  | { kind: 'update'; id: ApiId; day: number }
  | { kind: 'delete'; ids: ApiId[] };

/**
 * The form's "Preferred Weekly Off" edits the employee's PREFERRED rule.
 * FIXED rules (contractual) are never changed from this form.
 */
export function planWeeklyOff(rules: ApiWeeklyOffRule[], nextDay: number): WeeklyOffPlan {
  if (nextDay < 0 || nextDay > 6 || preferredOffDay(rules) === nextDay) return { kind: 'none' };
  const preferred = rules
    .filter((r) => r.rule_type === 'PREFERRED')
    .sort((a, b) => a.day_of_week - b.day_of_week);
  if (rules.some((r) => r.day_of_week === nextDay)) {
    // A rule already exists on that day (one rule per day is allowed):
    // drop the other preferences so that day is the one shown.
    const others = preferred.filter((r) => r.day_of_week !== nextDay);
    return others.length ? { kind: 'delete', ids: others.map((r) => r.id) } : { kind: 'none' };
  }
  if (preferred.length) return { kind: 'update', id: preferred[0].id, day: nextDay };
  return { kind: 'create', day: nextDay };
}

// ---------------------------------------------------------------------------
// Backend rosters -> roster grid and Conflict Center items
// ---------------------------------------------------------------------------

/** Employee code -> one status per day, the matrix shape the screens use. */
export function rosterMatrix(roster: ApiRoster): Record<string, ShiftCode[]> {
  return Object.fromEntries(roster.rows.map((r) => [r.employee_code, [...r.statuses]]));
}

const GAP_CODES = new Set(['UNCOVERED_DAY', 'UNDERSTAFFED']);

/**
 * OPEN HARD issues from the backend validator as Conflict Center items. Gaps
 * suggest the validator's first backup candidate; employee-level conflicts
 * (leave clash, fixed off worked, invalid assignment) point at that employee.
 */
export function rosterConflicts(
  roster: ApiRoster,
  month: MonthKey,
  brands: Brand[],
  employees: Employee[],
): ConflictItem[] {
  const byCode = new Map(employees.map((e) => [e.id, e]));
  const byApiId = new Map(employees.map((e) => [e.apiId, e]));
  return roster.issues
    .filter((i) => i.status === 'OPEN' && i.severity === 'HARD')
    .map((i) => {
      const brand = brands.find((b) => b.name === i.brand_name);
      const subject = i.employee_id != null ? byApiId.get(i.employee_id) : undefined;
      const backup = byCode.get(i.details.suggested_backups?.[0] ?? '');
      const gap = GAP_CODES.has(i.issue_code);
      return {
        id: `issue-${i.id}`,
        month,
        brand: i.brand_name ?? subject?.brand ?? '',
        isGap: gap,
        brandName: i.brand_name ? `${i.brand_name}${i.process_code ? ` / ${processCodeFromApi(i.process_code)}` : ''}` : subject?.brand ?? '—',
        pod: brand?.pod ?? subject?.pod ?? '',
        employeeId: subject?.id ?? backup?.id ?? '',
        employeeName: subject?.name ?? (gap ? 'Unstaffed' : ''),
        days: [Number(i.issue_date.slice(8, 10))],
        severity: i.issue_code === 'UNDERSTAFFED' ? 'Warning' : 'Critical',
        reason: gap && !backup ? `${i.message} No eligible backup is available.` : i.message,
        suggestedBackupId: backup?.id ?? '',
        suggestedBackupName: backup?.name ?? 'No eligible backup',
        suggestedBackupPod: backup?.pod ?? '',
        type: gap ? 'Understaffed Day' : 'Single-Resource Leave',
      } satisfies ConflictItem;
    });
}
