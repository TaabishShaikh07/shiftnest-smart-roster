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

export type StaffingModel = 'Single Owner' | 'Multi-Staff';

export interface Employee {
  id: string;
  name: string;
  role: string;
  pod: string;
  brand: string;
  processes: ProcessCode[];
  prefOff: number; // 0 = Sun ... 6 = Sat
  model: CalendarModel;
  status: EmployeeStatus;
  isPrimaryOwner: boolean;
  email: string;
  backupForBrand?: string;
}

export interface Brand {
  id: string;
  name: string;
  pod: string;
  staffingModel: StaffingModel;
  calendarModel: CalendarModel;
  primaryOwnerId: string;
  slaTarget: number; // percentage
  minDailyStaff: number;
  category: string;
}

export interface Pod {
  id: string;
  name: string;
  label: string;
  leadId: string;
  focus: string;
  targetHeadcount: number;
}

export interface ProcessInfo {
  code: ProcessCode;
  name: string;
  description: string;
  slaResponseTime: string;
  priority: 'Critical' | 'High' | 'Standard';
}

export interface LeaveRequest {
  id: string;
  employeeId: string;
  month: MonthKey;
  days: number[]; // day-of-month numbers (1-31)
  type: 'Planned Leave' | 'Sick Leave' | 'Casual Leave' | 'Emergency';
  status: 'Approved' | 'Pending' | 'Rejected';
  reason: string;
  requestedOn: string;
  coveredById?: string;
}

export interface Holiday {
  id: string;
  name: string;
  month: MonthKey;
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
