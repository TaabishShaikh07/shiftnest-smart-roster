/**
 * Network operations built from the client and the pure mappers: loading
 * everything the screens need, and the multi-step saves (an employee edit can
 * touch the employee, their assignments and their weekly-off rule).
 *
 * The backend has no multi-resource transaction endpoint yet, so a multi-step
 * save runs its calls in order and stops at the first failure. The caller
 * always reloads afterwards, so the screens show what was actually saved.
 */
import type { Brand, Employee, Holiday, LeaveRequest } from '../types/roster';
import type { ApiClient } from './client';
import {
  brandCodeFromName,
  employeeCreatePayload,
  employeeUpdatePayload,
  isEmptyPlan,
  leaveCreatePayload,
  LEAVE_STATUS_TO_API,
  nextEmployeeCode,
  planAssignments,
  planWeeklyOff,
  type RawData,
} from './mappers';
import type { ApiBrandDetail, ApiDashboardSummary, ApiId } from './types';

/** Runs `fn` over `items` with at most `limit` requests in flight. */
async function mapLimited<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index]);
    }
  });
  await Promise.all(workers);
  return results;
}

/**
 * Loads every resource the screens use. Brand calendars and minimum staffing
 * live on brand processes, which only the brand detail endpoint returns, so
 * that is one request per brand (at most 6 at a time). Fine for tens of
 * brands; a list endpoint for brand processes would remove it at scale.
 */
export async function loadRawData(client: ApiClient): Promise<RawData> {
  const [employees, pods, brandList, processes, assignments, weeklyOffRules, leaves, holidays, compOffs] =
    await Promise.all([
      client.employees.list(),
      client.pods.list(),
      client.brands.list(),
      client.processes.list(),
      client.assignments.list(),
      client.weeklyOffRules.list(),
      client.leaves.list(),
      client.holidays.list(),
      client.compOffs.list(),
    ]);
  const brands: ApiBrandDetail[] = await mapLimited(brandList, 6, (b) => client.brands.get(b.id));
  return { employees, pods, brands, processes, assignments, weeklyOffRules, leaves, holidays, compOffs };
}

export async function loadDashboard(client: ApiClient): Promise<ApiDashboardSummary> {
  return client.dashboard.summary();
}

function requireId(id: ApiId | undefined, what: string): ApiId {
  if (id === undefined) throw new Error(`${what} has no database id. Refresh and try again.`);
  return id;
}

function podIdByName(raw: RawData, name: string): ApiId {
  const pod = raw.pods.find((p) => p.name === name);
  if (!pod) throw new Error(`Pod "${name}" was not found. Refresh and try again.`);
  return pod.id;
}

async function applyAssignments(
  client: ApiClient,
  raw: RawData,
  employeeId: ApiId,
  prev: Employee | null,
  next: Employee,
): Promise<string[]> {
  const plan = planAssignments({
    employeeId,
    current: raw.assignments.filter((a) => a.employee_id === employeeId),
    brands: raw.brands,
    prev,
    next,
  });
  if (isEmptyPlan(plan)) return plan.warnings;
  // Deletes first so a re-created (employee, brand process) pair never collides.
  for (const id of plan.deletes) await client.assignments.remove(id);
  for (const change of plan.roleChanges) await client.assignments.update(change.id, change.role);
  for (const body of plan.creates) await client.assignments.create(body);
  return plan.warnings;
}

async function applyWeeklyOff(client: ApiClient, raw: RawData, employeeId: ApiId, day: number) {
  const plan = planWeeklyOff(raw.weeklyOffRules.filter((r) => r.employee_id === employeeId), day);
  switch (plan.kind) {
    case 'create':
      await client.weeklyOffRules.create({ employee_id: employeeId, day_of_week: plan.day, rule_type: 'PREFERRED' });
      break;
    case 'update':
      await client.weeklyOffRules.update(plan.id, { day_of_week: plan.day });
      break;
    case 'delete':
      for (const id of plan.ids) await client.weeklyOffRules.remove(id);
      break;
    default:
      break;
  }
}

/** Creates the employee, then their assignments and preferred off day. Returns warnings. */
export async function createEmployee(
  client: ApiClient,
  raw: RawData,
  form: Omit<Employee, 'id'>,
): Promise<{ code: string; warnings: string[] }> {
  // Validate the assignment edit before creating anything.
  planAssignments({ employeeId: 1, current: [], brands: raw.brands, prev: null, next: form });
  const code = nextEmployeeCode(raw.employees.map((e) => e.code));
  const created = await client.employees.create(employeeCreatePayload(form, code, podIdByName(raw, form.pod)));
  const warnings = await applyAssignments(client, raw, created.id, null, { ...form, id: code });
  await applyWeeklyOff(client, { ...raw, weeklyOffRules: [] }, created.id, form.prefOff);
  return { code, warnings };
}

/** Saves the fields that changed between `prev` and `next`. Returns warnings. */
export async function updateEmployee(
  client: ApiClient,
  raw: RawData,
  prev: Employee,
  next: Employee,
): Promise<string[]> {
  const employeeId = requireId(prev.apiId, prev.name);
  // Validate the assignment edit before sending anything.
  planAssignments({
    employeeId,
    current: raw.assignments.filter((a) => a.employee_id === employeeId),
    brands: raw.brands,
    prev,
    next,
  });
  const podId = next.pod !== prev.pod ? podIdByName(raw, next.pod) : undefined;
  const body = employeeUpdatePayload(prev, next, podId);
  if (Object.keys(body).length) await client.employees.update(employeeId, body);
  const warnings = await applyAssignments(client, raw, employeeId, prev, next);
  if (next.prefOff !== prev.prefOff) await applyWeeklyOff(client, raw, employeeId, next.prefOff);
  return warnings;
}

export async function createBrand(client: ApiClient, raw: RawData, form: Omit<Brand, 'id'>) {
  return client.brands.create({
    code: brandCodeFromName(form.name, raw.brands.map((b) => b.code)),
    name: form.name.trim(),
    pod_id: podIdByName(raw, form.pod),
    category: form.category.trim() || null,
  });
}

const CALENDAR_TO_API: Record<Brand['calendarModel'], string> = {
  '365': 'ALL_DAYS',
  DAILY_EX_HOL: 'DAILY_EXCEPT_HOLIDAYS',
  MON_SAT_EX_HOL: 'MON_SAT_EXCEPT_HOLIDAYS',
};

/**
 * Saves name, pod and category on the brand, and the operating calendar and
 * minimum daily staff on every one of the brand's processes. Staffing model
 * and primary owner stay derived from assignments.
 */
export async function updateBrand(client: ApiClient, raw: RawData, prev: Brand, next: Brand) {
  const brandId = requireId(prev.apiId, prev.name);
  const body: { name?: string; pod_id?: ApiId; category?: string | null } = {};
  if (next.name.trim() !== prev.name) body.name = next.name.trim();
  if (next.pod !== prev.pod) body.pod_id = podIdByName(raw, next.pod);
  if (next.category.trim() !== prev.category) body.category = next.category.trim() || null;
  const bpChanges: { calendar_type?: string; min_staff?: number } = {};
  if (next.calendarModel !== prev.calendarModel) bpChanges.calendar_type = CALENDAR_TO_API[next.calendarModel];
  if (next.minDailyStaff !== prev.minDailyStaff) bpChanges.min_staff = next.minDailyStaff;
  const processes = raw.brands.find((b) => b.id === brandId)?.processes ?? [];
  if (Object.keys(bpChanges).length && !processes.length) {
    throw new Error(`${prev.name} has no processes yet, so its calendar and minimum staff cannot be set.`);
  }
  if (Object.keys(body).length) await client.brands.update(brandId, body);
  for (const bp of processes) {
    if (Object.keys(bpChanges).length) await client.brandProcesses.update(bp.id, bpChanges);
  }
  return null;
}

export async function createLeave(
  client: ApiClient,
  raw: RawData,
  leave: Omit<LeaveRequest, 'id' | 'requestedOn'>,
) {
  const employee = raw.employees.find((e) => e.code === leave.employeeId);
  if (!employee) throw new Error(`Employee ${leave.employeeId} was not found. Refresh and try again.`);
  return client.leaves.create(leaveCreatePayload(leave, employee.id));
}

export async function setLeaveStatus(client: ApiClient, leave: LeaveRequest, status: LeaveRequest['status']) {
  return client.leaves.update(requireId(leave.apiId, 'This leave'), { status: LEAVE_STATUS_TO_API[status] });
}

export async function createHoliday(client: ApiClient, holiday: { name: string; date: string }) {
  return client.holidays.create({ holiday_date: holiday.date, name: holiday.name.trim() });
}

export async function deleteHoliday(client: ApiClient, holiday: Holiday) {
  return client.holidays.remove(requireId(holiday.apiId, holiday.name));
}
