/**
 * TypeScript mirrors of the FastAPI response and request models
 * (backend/app/schemas/*.py). Field names match the JSON exactly.
 *
 * Dates arrive as ISO strings: `YYYY-MM-DD` for dates, full ISO 8601 for
 * timestamps. Keep these in sync with the backend schemas.
 */

export type ApiId = number;

export interface Page<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

/** Body of every error response: `{"error": {...}}`. */
export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    field?: string | null;
    details?: unknown;
  };
}

// --------------------------------------------------------------------------
// People and organisation
// --------------------------------------------------------------------------

export type ApiEmployeeStatus = 'ACTIVE' | 'NOTICE' | 'INACTIVE';
export type ApiAssignmentRole = 'PRIMARY' | 'BACKUP';
export type ApiStaffingModel = 'SINGLE_RESOURCE' | 'MULTI_RESOURCE' | 'UNSTAFFED';
export type ApiCalendarType = 'ALL_DAYS' | 'DAILY_EXCEPT_HOLIDAYS' | 'MON_SAT_EXCEPT_HOLIDAYS';
export type ApiPriority = 'CRITICAL' | 'HIGH' | 'STANDARD';
export type ApiWeeklyOffType = 'FIXED' | 'PREFERRED';

export interface ApiEmployee {
  id: ApiId;
  code: string;
  full_name: string;
  email: string;
  job_title: string;
  pod_id: ApiId;
  pod_code: string;
  pod_name: string;
  is_pod_lead: boolean;
  status: ApiEmployeeStatus;
  weekly_offs_per_week: number;
  created_at: string;
}

export interface ApiEmployeeCreate {
  code: string;
  full_name: string;
  email: string;
  job_title: string;
  pod_id: ApiId;
  status?: ApiEmployeeStatus;
  weekly_offs_per_week?: number;
}

export type ApiEmployeeUpdate = Partial<ApiEmployeeCreate>;

export interface ApiPod {
  id: ApiId;
  code: string;
  name: string;
  focus_area: string | null;
  lead_employee_id: ApiId | null;
  lead_code: string | null;
  lead_name: string | null;
  employee_count: number;
  active_employee_count: number;
  brand_count: number;
  created_at: string;
}

export interface ApiBrand {
  id: ApiId;
  code: string;
  name: string;
  pod_id: ApiId;
  pod_code: string;
  pod_name: string;
  category: string | null;
  is_active: boolean;
  process_count: number;
  primary_employee_count: number;
  staffing_model: ApiStaffingModel;
  created_at: string;
}

export interface ApiBrandProcess {
  /** The brand_process id (what assignments point at). */
  id: ApiId;
  process_id: ApiId;
  process_code: string;
  process_name: string;
  calendar_type: ApiCalendarType;
  min_staff: number;
  shift_start: string | null;
  shift_end: string | null;
  is_active: boolean;
  primary_count: number;
  backup_count: number;
}

export interface ApiBrandDetail extends ApiBrand {
  processes: ApiBrandProcess[];
}

export interface ApiBrandCreate {
  code: string;
  name: string;
  pod_id: ApiId;
  category?: string | null;
  is_active?: boolean;
}

export type ApiBrandUpdate = Partial<ApiBrandCreate>;

export interface ApiProcess {
  id: ApiId;
  code: string;
  name: string;
  description: string | null;
  priority: ApiPriority;
  brand_count: number;
  created_at: string;
}

export interface ApiAssignment {
  id: ApiId;
  employee_id: ApiId;
  employee_code: string;
  employee_name: string;
  brand_process_id: ApiId;
  brand_id: ApiId;
  brand_code: string;
  brand_name: string;
  process_id: ApiId;
  process_code: string;
  process_name: string;
  assignment_role: ApiAssignmentRole;
  created_at: string;
}

export interface ApiAssignmentCreate {
  employee_id: ApiId;
  brand_process_id: ApiId;
  assignment_role: ApiAssignmentRole;
}

export interface ApiWeeklyOffRule {
  id: ApiId;
  employee_id: ApiId;
  employee_code: string;
  employee_name: string;
  /** 0 = Sunday ... 6 = Saturday. */
  day_of_week: number;
  rule_type: ApiWeeklyOffType;
  created_at: string;
}

export interface ApiWeeklyOffCreate {
  employee_id: ApiId;
  day_of_week: number;
  rule_type: ApiWeeklyOffType;
}

// --------------------------------------------------------------------------
// Availability
// --------------------------------------------------------------------------

export type ApiLeaveType =
  | 'PLANNED'
  | 'SICK'
  | 'CASUAL'
  | 'EMERGENCY'
  | 'TRAINING'
  | 'UNAVAILABLE';
export type ApiLeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface ApiLeave {
  id: ApiId;
  employee_id: ApiId;
  employee_code: string;
  employee_name: string;
  leave_type: ApiLeaveType;
  start_date: string;
  end_date: string;
  days: number;
  status: ApiLeaveStatus;
  reason: string | null;
  requested_at: string;
  decided_at: string | null;
}

export interface ApiLeaveCreate {
  employee_id: ApiId;
  leave_type: ApiLeaveType;
  start_date: string;
  end_date: string;
  status?: ApiLeaveStatus;
  reason?: string | null;
}

export interface ApiLeaveUpdate {
  leave_type?: ApiLeaveType;
  start_date?: string;
  end_date?: string;
  status?: ApiLeaveStatus;
  reason?: string | null;
}

export interface ApiHoliday {
  id: ApiId;
  holiday_date: string;
  name: string;
  day_of_week: number;
  created_at: string;
}

export interface ApiHolidayCreate {
  holiday_date: string;
  name: string;
}

export type ApiCompOffStatus = 'EARNED' | 'APPROVED' | 'TAKEN' | 'EXPIRED' | 'CANCELLED';

export interface ApiCompOff {
  id: ApiId;
  employee_id: ApiId;
  employee_code: string;
  employee_name: string;
  earned_on: string;
  earned_reason: string;
  status: ApiCompOffStatus;
  scheduled_for: string | null;
  expires_on: string;
  created_at: string;
}

export interface ApiCompOffCreate {
  employee_id: ApiId;
  earned_on: string;
  earned_reason: string;
  status?: ApiCompOffStatus;
  scheduled_for?: string | null;
  expires_on: string;
}

export type ApiCompOffUpdate = Partial<Omit<ApiCompOffCreate, 'employee_id'>>;

// --------------------------------------------------------------------------
// Dashboard
// --------------------------------------------------------------------------

export interface ApiDashboardSummary {
  as_of: string;
  generated_at: string;
  employees: { total: number; active: number; notice: number; inactive: number };
  pods: {
    id: ApiId;
    code: string;
    name: string;
    lead_employee_id: ApiId | null;
    lead_name: string | null;
    employee_count: number;
    active_employee_count: number;
    brand_count: number;
  }[];
  brands: {
    total: number;
    active: number;
    single_resource: number;
    multi_resource: number;
    unstaffed: number;
    single_resource_pct: number | null;
  };
  processes: {
    processes: number;
    brand_processes: number;
    active_brand_processes: number;
    by_calendar: {
      all_days: number;
      daily_except_holidays: number;
      mon_sat_except_holidays: number;
    };
  };
  assignments: { primary: number; backup: number; multi_brand_employees: number };
  staffing_setup: {
    brand_processes_without_primary: number;
    single_primary_without_backup: number;
  };
  leaves: {
    pending: number;
    approved: number;
    rejected: number;
    cancelled: number;
    on_leave_today: number;
    approved_starting_next_30_days: number;
  };
  holidays: { in_year: number; upcoming: { holiday_date: string; name: string }[] };
  comp_offs: {
    earned: number;
    approved: number;
    taken: number;
    expired: number;
    cancelled: number;
    earned_expiring_next_30_days: number;
  };
  rosters: { draft: number; published: number; archived: number };
}

// --------------------------------------------------------------------------
// Rosters (scheduling engine)
// --------------------------------------------------------------------------

export type ApiShiftStatus = 'W' | 'WO' | 'L' | 'H' | 'CO';

export interface ApiRosterIssue {
  id: ApiId;
  issue_date: string;
  severity: 'HARD' | 'SOFT';
  issue_code: string;
  brand_process_id: ApiId | null;
  employee_id: ApiId | null;
  employee_code: string | null;
  brand_name: string | null;
  process_code: string | null;
  message: string;
  details: { suggested_backups?: string[]; required?: number; staffed?: number } & Record<string, unknown>;
  status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED';
  resolution_note: string | null;
}

export interface ApiRoster {
  id: ApiId;
  month: string;
  version: number;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  based_on_roster_id: ApiId | null;
  generated_by: string;
  generated_at: string;
  published_at: string | null;
  days_in_month: number;
  rows: {
    employee_id: ApiId;
    employee_code: string;
    employee_name: string;
    statuses: ApiShiftStatus[];
    manual_days: number[];
  }[];
  issues: ApiRosterIssue[];
  summary: { open_hard: number; open_soft: number; manual_cells: number; working_shifts: number };
  /**
   * Saved coverage per active brand process; arrays are indexed by day - 1.
   * `required` uses the current coverage rules (also for published rosters).
   * Optional: older API versions do not send it.
   */
  coverage?: ApiRosterCoverage[];
}

export interface ApiRosterCoverage {
  brand_process_id: ApiId;
  required: number[];
  primary: number[];
  backup: number[];
}

// --------------------------------------------------------------------------
// Authentication
// --------------------------------------------------------------------------

export type ApiRole = 'VIEWER' | 'PLANNER' | 'MANAGER';
export type ApiPermission = 'read' | 'edit' | 'generate' | 'acknowledge' | 'resolve' | 'publish';

export interface ApiUser {
  id: ApiId;
  username: string;
  display_name: string;
  role: ApiRole;
  permissions: ApiPermission[];
}
