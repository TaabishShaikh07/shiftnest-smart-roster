export type ShiftCode = 'W' | 'WO' | 'L' | 'H' | 'CO';

export type CalendarModel = '365' | 'DAILY_EX_HOL' | 'MON_SAT_EX_HOL';

export type MonthKey = '2026-11' | '2026-12' | '2027-01';

export type NavRoute =
  | 'dashboard'
  | 'monthly-roster'
  | 'employees'
  | 'brands'
  | 'processes'
  | 'pods'
  | 'assignments'
  | 'leave-management'
  | 'holidays'
  | 'coverage-rules'
  | 'conflict-center'
  | 'reports'
  | 'settings';

export type EmployeeStatus = 'Active' | 'Notice' | 'Inactive';

export type ProcessCode = 'CS' | 'ACC' | 'NDR' | 'Retention' | 'Order Mgmt';

// 'Unstaffed' comes from the backend (a brand with no primary specialist yet).
export type StaffingModel = 'Single Owner' | 'Multi-Staff' | 'Unstaffed';

// Entities below are built from the API by src/api/mappers.ts. `id` keeps the
// shape the screens already use (employee code such as DS-1001, brand code,
// pod code); `apiId` is the database id used when calling the API.

export interface Employee {
  id: string;
  apiId?: number;
  name: string;
  role: string;
  pod: string;
  brand: string;
  processes: ProcessCode[];
  prefOff: number; // 0 = Sun ... 6 = Sat; -1 = no weekly-off rule recorded
  model: CalendarModel;
  status: EmployeeStatus;
  isPrimaryOwner: boolean;
  email: string;
  backupForBrand?: string;
  /**
   * Every brand this person is a PRIMARY on, by name (sorted). `brand` above
   * stays the single "main" brand the edit form works with; a person who owns
   * two brands appears here under both. Missing on data not built from the
   * API (use `primaryBrandsOf()` in utils/rosterEngine.ts to read it).
   */
  primaryBrands?: string[];
  /** PRIMARY processes per brand name, e.g. { 'ChargeUp Mobility': ['CS', 'NDR'] }. */
  primaryProcessesByBrand?: Record<string, ProcessCode[]>;
  /** Brand-process ids (database) this person is a PRIMARY on. */
  primaryBrandProcessIds?: number[];
}

export interface Brand {
  id: string;
  apiId?: number;
  name: string;
  pod: string;
  staffingModel: StaffingModel;
  calendarModel: CalendarModel;
  primaryOwnerId: string;
  slaTarget: number | null; // percentage; not stored in the database yet
  minDailyStaff: number;
  category: string;
  /** Database ids of this brand's brand processes (to read saved roster coverage). */
  brandProcessIds?: number[];
}

export interface Pod {
  id: string;
  apiId?: number;
  name: string;
  label: string;
  leadId: string;
  focus: string;
  targetHeadcount: number | null; // not stored in the database yet
}

export interface ProcessInfo {
  apiId?: number;
  code: ProcessCode;
  name: string;
  description: string;
  slaResponseTime: string; // empty when not recorded
  priority: 'Critical' | 'High' | 'Standard';
}

export interface LeaveRequest {
  id: string;
  apiId?: number;
  employeeId: string;
  month: string; // YYYY-MM of startDate
  days: number[]; // day-of-month numbers (1-31) inside `month`
  startDate?: string; // YYYY-MM-DD, inclusive
  endDate?: string; // YYYY-MM-DD, inclusive
  type:
    | 'Planned Leave'
    | 'Sick Leave'
    | 'Casual Leave'
    | 'Emergency'
    | 'Training'
    | 'Unavailable';
  status: 'Approved' | 'Pending' | 'Rejected' | 'Cancelled';
  reason: string;
  requestedOn: string;
  coveredById?: string;
}

export interface Holiday {
  id: string;
  apiId?: number;
  name: string;
  date?: string; // YYYY-MM-DD
  month: string; // YYYY-MM
  day: number;
  region: string;
  appliesTo: CalendarModel[];
}

export interface CoverageRule {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  category: 'Staffing' | 'Fairness' | 'Compliance' | 'Holidays';
  thresholdLabel?: string;
  thresholdValue?: number;
}

export interface ConflictItem {
  id: string;
  month: MonthKey;
  brandName: string;
  pod: string;
  employeeId: string;
  employeeName: string;
  days: number[];
  severity: 'Critical' | 'Warning';
  reason: string;
  suggestedBackupId: string;
  suggestedBackupName: string;
  suggestedBackupPod: string;
  type: 'Single-Resource Leave' | 'Understaffed Day' | 'Missing Primary Owner';
  resolved?: boolean;
  /** Plain brand name (brandName may read "Brand / PROCESS"). */
  brand?: string;
  /** True when the issue is a staffing gap (UNCOVERED_DAY / UNDERSTAFFED). */
  isGap?: boolean;
}

export interface ActivityLog {
  id: string;
  icon: 'sparkles' | 'verified' | 'event_busy' | 'user' | 'alert';
  highlight: string;
  detail: string;
  timestamp: string;
}

export interface MonthRosterState {
  status: 'DRAFT' | 'PUBLISHED';
  version: number;
  matrix: Record<string, ShiftCode[]>; // employeeId -> array of length daysInMonth
  lastGeneratedAt: string;
  generatedBy: string;
  /** False when no roster has been generated and saved on the server for the month. */
  generated?: boolean;
}

export interface WorkspaceSettings {
  organizationName: string;
  managerName: string;
  managerRole: string;
  defaultMonth: MonthKey;
  weekStartsOn: 'Monday' | 'Sunday';
  includeProcessesInCsv: boolean;
  autoValidateOnOverride: boolean;
  notifyOnConflict: boolean;
  notifyOnLeaveApproval: boolean;
}

export interface AppState {
  activeMonth: MonthKey;
  employees: Employee[];
  brands: Brand[];
  pods: Pod[];
  processes: ProcessInfo[];
  leaves: LeaveRequest[];
  holidays: Holiday[];
  rules: CoverageRule[];
  rosters: Record<MonthKey, MonthRosterState>;
  backupAssignments: Record<string, { employeeId: string; month: MonthKey; days: number[]; brandName: string }[]>;
  resolvedConflictIds: string[];
  activities: ActivityLog[];
  settings: WorkspaceSettings;
}
