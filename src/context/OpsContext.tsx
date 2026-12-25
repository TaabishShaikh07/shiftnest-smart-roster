import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, describeError, type ApiClient } from '../api/client';
import {
  buildDirectory,
  EMPTY_DIRECTORY,
  rosterConflicts,
  rosterMatrix,
  splitLeavesForEngine,
  type RawData,
} from '../api/mappers';
import * as ops from '../api/operations';
import type { ApiCompOff, ApiDashboardSummary, ApiRoster } from '../api/types';
import { MONTH_LIST, MONTHS, SEED_RULES, SEED_SETTINGS } from '../data/seedData';
import {
  ActivityLog,
  AppState,
  Brand,
  ConflictItem,
  Employee,
  Holiday,
  LeaveRequest,
  MonthKey,
  MonthRosterState,
  NavRoute,
  ShiftCode,
  WorkspaceSettings,
} from '../types/roster';
import { dateInMonth, todayIso } from '../utils/dates';
import {
  computeBrandCoverage,
  computeRosterSummary,
  computeWeeklyTrend,
  detectConflicts,
  exportRosterToCsv,
  generateMonthMatrix,
  STATUS_CYCLE,
} from '../utils/rosterEngine';

/*
 * Where data lives (Phase 4):
 * - Employees, pods, brands, processes, assignments, weekly-off rules, leaves,
 *   holidays, comp-offs and dashboard counts come from the FastAPI backend
 *   (PostgreSQL). They are never written to localStorage.
 * - Roster matrices are generated in the browser from that data by the
 *   existing roster engine. The backend has no roster API yet (later phase),
 *   so manual cell overrides, roster status/version, coverage rules,
 *   conflict resolutions, workspace settings and the activity log are kept in
 *   localStorage under LOCAL_KEY.
 */
const LOCAL_KEY = 'datastraw_ops_local_v2';
/** Pre-Phase-4 key that held a full copy of the demo data; removed on load. */
const LEGACY_KEY = 'datastraw_ops_roster_v1';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

export type LoadStatus = 'loading' | 'ready' | 'error';

type RosterMeta = Omit<MonthRosterState, 'matrix'>;
type Overrides = Record<string, Record<string, Record<number, ShiftCode>>>;

interface LocalState {
  activeMonth: MonthKey;
  rules: AppState['rules'];
  rosterMeta: Record<MonthKey, RosterMeta>;
  overrides: Overrides; // month -> employee code -> day index -> code
  backupAssignments: AppState['backupAssignments'];
  resolvedConflictIds: string[];
  activities: ActivityLog[];
  settings: WorkspaceSettings;
}

function initialLocalState(): LocalState {
  const rosterMeta = {} as Record<MonthKey, RosterMeta>;
  MONTH_LIST.forEach((m) => {
    rosterMeta[m] = { status: 'DRAFT', version: 1, lastGeneratedAt: '', generatedBy: '' };
  });
  return {
    activeMonth: SEED_SETTINGS.defaultMonth,
    rules: SEED_RULES,
    rosterMeta,
    overrides: {},
    backupAssignments: {},
    resolvedConflictIds: [],
    activities: [],
    settings: SEED_SETTINGS,
  };
}

function loadLocalState(): LocalState {
  const fallback = initialLocalState();
  try {
    localStorage.removeItem(LEGACY_KEY);
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    if (!parsed || typeof parsed !== 'object') return fallback;
    return {
      ...fallback,
      ...parsed,
      activeMonth: MONTH_LIST.includes(parsed.activeMonth as MonthKey)
        ? (parsed.activeMonth as MonthKey)
        : fallback.activeMonth,
      rosterMeta: { ...fallback.rosterMeta, ...(parsed.rosterMeta ?? {}) },
      settings: { ...fallback.settings, ...(parsed.settings ?? {}) },
    };
  } catch {
    return fallback;
  }
}

function applyOverrides(
  matrix: Record<string, ShiftCode[]>,
  overrides: Record<string, Record<number, ShiftCode>> | undefined,
): Record<string, ShiftCode[]> {
  if (!overrides) return matrix;
  const next = { ...matrix };
  Object.entries(overrides).forEach(([employeeId, days]) => {
    const row = next[employeeId];
    if (!row) return; // employee no longer exists
    const copy = [...row];
    Object.entries(days).forEach(([idx, code]) => {
      const i = Number(idx);
      if (i >= 0 && i < copy.length) copy[i] = code;
    });
    next[employeeId] = copy;
  });
  return next;
}

/** Months (of the three roster months) a date range touches. */
function monthsTouched(dates: string[]): MonthKey[] {
  const keys = new Set(dates.map((d) => d.slice(0, 7)));
  return MONTH_LIST.filter((m) => keys.has(m));
}

interface OpsContextValue {
  state: AppState;
  activeRoute: NavRoute;
  setActiveRoute: (route: NavRoute) => void;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;

  // Backend connection
  loadStatus: LoadStatus;
  loadError: string | null;
  isSaving: boolean;
  reload: () => Promise<void>;
  dashboard: ApiDashboardSummary | null;
  dashboardError: string | null;
  compOffs: ApiCompOff[];

  // Derived data for active month
  activeMonthMeta: (typeof MONTHS)[MonthKey];
  activeRoster: AppState['rosters'][MonthKey];
  conflicts: ConflictItem[];
  unresolvedConflicts: ConflictItem[];
  summary: ReturnType<typeof computeRosterSummary>;
  brandCoverage: ReturnType<typeof computeBrandCoverage>;
  weeklyTrend: ReturnType<typeof computeWeeklyTrend>;

  // Actions (local roster workspace)
  setActiveMonth: (month: MonthKey) => void;
  regenerateRoster: (month?: MonthKey) => void;
  publishRoster: (month?: MonthKey) => void;
  cycleCellStatus: (employeeId: string, dayIndex: number) => void;
  setCellStatus: (employeeId: string, dayIndex: number, code: ShiftCode) => void;
  assignSuggestedBackup: (conflict: ConflictItem) => void;
  resolveConflict: (conflictId: string) => void;
  exportActiveCsv: () => void;

  // Entity mutations (saved through the API; resolve to true on success)
  addEmployee: (emp: Omit<Employee, 'id'>) => Promise<boolean>;
  updateEmployee: (emp: Employee) => Promise<boolean>;
  addBrand: (brand: Omit<Brand, 'id'>) => Promise<boolean>;
  updateBrand: (brand: Brand) => Promise<boolean>;
  addLeave: (leave: Omit<LeaveRequest, 'id' | 'requestedOn'>) => Promise<boolean>;
  updateLeaveStatus: (leaveId: string, status: LeaveRequest['status']) => Promise<boolean>;
  addHoliday: (holiday: Omit<Holiday, 'id'>) => Promise<boolean>;
  deleteHoliday: (holidayId: string) => Promise<boolean>;
  toggleHolidayModel: (holidayId: string, model: Holiday['appliesTo'][number]) => void;
  toggleRule: (ruleId: string) => void;
  updateRuleThreshold: (ruleId: string, value: number) => void;
  updateSettings: (partial: Partial<WorkspaceSettings>) => void;
  resetDemoData: () => void;
}

const OpsContext = createContext<OpsContextValue | null>(null);

interface OpsProviderProps {
  children: React.ReactNode;
  /** API client; tests pass one with a stubbed fetch. */
  client?: ApiClient;
  /** Already-loaded data (tests and server rendering); skips the initial fetch. */
  initialData?: { raw: RawData; dashboard?: ApiDashboardSummary | null };
}

export const OpsProvider: React.FC<OpsProviderProps> = ({ children, client = api, initialData }) => {
  const [local, setLocal] = useState<LocalState>(() => loadLocalState());
  const [raw, setRaw] = useState<RawData | null>(initialData?.raw ?? null);
  const [dashboard, setDashboard] = useState<ApiDashboardSummary | null>(initialData?.dashboard ?? null);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [loadStatus, setLoadStatus] = useState<LoadStatus>(initialData ? 'ready' : 'loading');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Backend roster per month: undefined = not fetched, null = none generated yet.
  const [serverRosters, setServerRosters] = useState<Partial<Record<MonthKey, ApiRoster | null>>>({});
  const savingRef = useRef(false);
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_KEY, JSON.stringify(local));
    } catch {
      // Ignore quota errors
    }
  }, [local]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), toast.tone === 'error' ? 6000 : 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), text, tone });
  }, []);

  // ------------------------------------------------------------------ loading

  const fetchDashboard = useCallback(async () => {
    try {
      setDashboard(await ops.loadDashboard(client));
      setDashboardError(null);
    } catch (err) {
      setDashboardError(describeError(err));
    }
  }, [client]);

  /** Reloads all data. Throws on failure so callers can decide how to report it. */
  const refresh = useCallback(async () => {
    const [data] = await Promise.all([ops.loadRawData(client), fetchDashboard()]);
    setRaw(data);
  }, [client, fetchDashboard]);

  const reload = useCallback(async () => {
    setLoadStatus((s) => (s === 'ready' ? s : 'loading'));
    try {
      await refresh();
      setLoadStatus('ready');
      setLoadError(null);
    } catch (err) {
      setLoadError(describeError(err));
      setLoadStatus((s) => (s === 'ready' ? s : 'error'));
      if (raw) showToast(`Could not refresh data: ${describeError(err)}`, 'error');
    }
  }, [refresh, raw, showToast]);

  useEffect(() => {
    if (initialData) return;
    void reload();
    // Load once on mount; later loads happen after each save or on Retry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const fetchServerRoster = useCallback(
    async (month: MonthKey) => {
      try {
        let roster = await client.rosters.latest(`${month}-01`);
        // Re-check drafts against current leaves, holidays and assignments.
        if (roster?.status === 'DRAFT') roster = await client.rosters.validate(roster.id);
        setServerRosters((prev) => ({ ...prev, [month]: roster }));
      } catch (err) {
        setServerRosters((prev) => ({ ...prev, [month]: null }));
        showToast(`Could not load the saved roster: ${describeError(err)}`, 'warning');
      }
    },
    [client, showToast],
  );

  useEffect(() => {
    if (loadStatus === 'ready' && !initialData && serverRosters[local.activeMonth] === undefined) {
      void fetchServerRoster(local.activeMonth);
    }
  }, [loadStatus, local.activeMonth, serverRosters, fetchServerRoster, initialData]);

  // ------------------------------------------------------------- derivations

  const directory = useMemo(() => (raw ? buildDirectory(raw) : EMPTY_DIRECTORY), [raw]);
  const engineLeaves = useMemo(() => splitLeavesForEngine(directory.leaves), [directory.leaves]);

  const baseMatrices = useMemo(() => {
    const result = {} as Record<MonthKey, Record<string, ShiftCode[]>>;
    MONTH_LIST.forEach((m) => {
      result[m] = generateMonthMatrix(m, directory.employees, engineLeaves, directory.holidays, local.rules);
    });
    return result;
  }, [directory.employees, directory.holidays, engineLeaves, local.rules]);

  const rosters = useMemo(() => {
    const result = {} as AppState['rosters'];
    MONTH_LIST.forEach((m) => {
      const server = serverRosters[m];
      result[m] = server
        ? {
            status: server.status === 'DRAFT' ? 'DRAFT' : 'PUBLISHED',
            version: server.version,
            matrix: rosterMatrix(server),
            lastGeneratedAt: new Date(server.generated_at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
            generatedBy: server.generated_by,
          }
        : { ...local.rosterMeta[m], matrix: applyOverrides(baseMatrices[m], local.overrides[m]) };
    });
    return result;
  }, [baseMatrices, local.rosterMeta, local.overrides, serverRosters]);

  const state: AppState = useMemo(
    () => ({
      activeMonth: local.activeMonth,
      employees: directory.employees,
      brands: directory.brands,
      pods: directory.pods,
      processes: directory.processes,
      leaves: directory.leaves,
      holidays: directory.holidays,
      rules: local.rules,
      rosters,
      backupAssignments: local.backupAssignments,
      resolvedConflictIds: local.resolvedConflictIds,
      activities: local.activities,
      settings: local.settings,
    }),
    [directory, local, rosters],
  );

  // "Today" is the backend's business date when known, else the browser's.
  // The month's hardcoded reference day is only used for months that are not
  // the current one.
  const today = dashboard?.as_of ?? todayIso();
  const activeMonthMeta = useMemo(() => {
    const meta = MONTHS[state.activeMonth];
    return today.slice(0, 7) === state.activeMonth
      ? { ...meta, referenceDay: Number(today.slice(8, 10)) }
      : meta;
  }, [state.activeMonth, today]);
  const activeRoster = state.rosters[state.activeMonth];

  const activeServerRoster = serverRosters[state.activeMonth] ?? null;
  const conflicts = useMemo(
    () =>
      activeServerRoster
        ? rosterConflicts(activeServerRoster, state.activeMonth, state.brands, state.employees).map((c) => ({
            ...c,
            resolved: state.resolvedConflictIds.includes(c.id),
          }))
        : detectConflicts(
        state.activeMonth,
        activeRoster.matrix,
        state.employees,
        state.brands,
        engineLeaves,
        state.rules,
        state.resolvedConflictIds,
        state.backupAssignments,
      ),
    [
      activeServerRoster,
      state.activeMonth,
      activeRoster.matrix,
      state.employees,
      state.brands,
      engineLeaves,
      state.rules,
      state.resolvedConflictIds,
      state.backupAssignments,
    ],
  );

  const unresolvedConflicts = useMemo(() => conflicts.filter((c) => !c.resolved), [conflicts]);

  const summary = useMemo(
    () => computeRosterSummary(activeRoster.matrix, state.employees, state.brands, conflicts),
    [activeRoster.matrix, state.employees, state.brands, conflicts],
  );

  const brandCoverage = useMemo(
    () =>
      computeBrandCoverage(
        state.activeMonth,
        state.brands,
        state.employees,
        activeRoster.matrix,
        state.holidays,
        state.backupAssignments,
      ),
    [state.activeMonth, state.brands, state.employees, activeRoster.matrix, state.holidays, state.backupAssignments],
  );

  const weeklyTrend = useMemo(
    () => computeWeeklyTrend(state.activeMonth, state.employees, activeRoster.matrix, activeMonthMeta.referenceDay),
    [state.activeMonth, state.employees, activeRoster.matrix, activeMonthMeta.referenceDay],
  );

  // ------------------------------------------------------ local roster actions

  const pushActivity = (prev: LocalState, entry: Omit<ActivityLog, 'id' | 'timestamp'>): ActivityLog[] => {
    const newItem: ActivityLog = {
      ...entry,
      id: `act-${Date.now()}`,
      timestamp: new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }),
    };
    return [newItem, ...prev.activities].slice(0, 12);
  };

  const addActivity = (entry: Omit<ActivityLog, 'id' | 'timestamp'>) =>
    setLocal((prev) => ({ ...prev, activities: pushActivity(prev, entry) }));

  const clearOverrides = (months: MonthKey[]) => {
    if (!months.length) return;
    setLocal((prev) => {
      const overrides = { ...prev.overrides };
      months.forEach((m) => delete overrides[m]);
      return { ...prev, overrides };
    });
  };

  const setOverride = (prev: LocalState, month: MonthKey, employeeId: string, dayIndex: number, code: ShiftCode) => ({
    ...prev.overrides,
    [month]: {
      ...(prev.overrides[month] ?? {}),
      [employeeId]: { ...(prev.overrides[month]?.[employeeId] ?? {}), [dayIndex]: code },
    },
  });

  const setActiveMonth = (month: MonthKey) => {
    setLocal((prev) => ({ ...prev, activeMonth: month }));
  };

  /** Runs one roster API call with the double-submit guard; returns the new roster or null. */
  const rosterCall = async (month: MonthKey, run: () => Promise<ApiRoster>): Promise<ApiRoster | null> => {
    if (savingRef.current) {
      showToast('Still saving the previous change. Please wait.', 'info');
      return null;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      const roster = await run();
      setServerRosters((prev) => ({ ...prev, [month]: roster }));
      return roster;
    } catch (err) {
      showToast(describeError(err), 'error');
      return null;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const regenerateRoster = (monthArg?: MonthKey) => {
    const target = monthArg ?? state.activeMonth;
    setLocal((prev) => ({ ...prev, activeMonth: target }));
    void rosterCall(target, () =>
      client.rosters.generate({ month: `${target}-01`, generated_by: local.settings.managerName, preserve_manual: true }),
    ).then((roster) => {
      if (!roster) return;
      addActivity({
        icon: 'sparkles',
        highlight: `${MONTHS[target].shortLabel} ${MONTHS[target].year} Draft v${roster.version}`,
        detail: `generated by ${roster.generated_by} (${roster.summary.working_shifts} shifts, ${roster.summary.manual_cells} manual cells kept)`,
      });
      showToast(
        `Roster v${roster.version} generated for ${MONTHS[target].label}: ${roster.summary.open_hard} hard conflict(s), ${roster.summary.open_soft} warning(s).`,
        roster.summary.open_hard ? 'warning' : 'success',
      );
    });
  };

  const publishRoster = (monthArg?: MonthKey) => {
    const target = monthArg ?? state.activeMonth;
    const server = serverRosters[target];
    if (!server) {
      showToast('Generate the roster first: only saved rosters can be published.', 'info');
      return;
    }
    void rosterCall(target, () => client.rosters.publish(server.id, { published_by: local.settings.managerName })).then(
      (roster) => {
        if (!roster) return;
        addActivity({
          icon: 'verified',
          highlight: `${MONTHS[target].shortLabel} ${MONTHS[target].year} v${roster.version}`,
          detail: `published for all ${state.pods.length} operational pods`,
        });
        showToast(`${MONTHS[target].label} roster published.`, 'success');
      },
    );
  };

  /** Saves one cell: to the backend roster when one exists, else as a local override. */
  const saveCell = (month: MonthKey, employeeId: string, dayIndex: number, code: ShiftCode) => {
    const server = serverRosters[month];
    if (!server) {
      setLocal((prev) => ({
        ...prev,
        overrides: setOverride(prev, month, employeeId, dayIndex, code),
        rosterMeta: { ...prev.rosterMeta, [month]: { ...prev.rosterMeta[month], status: 'DRAFT' } },
      }));
      return Promise.resolve(true);
    }
    if (server.status !== 'DRAFT') {
      showToast('This roster is published. Generate a new draft to make changes.', 'info');
      return Promise.resolve(false);
    }
    const row = server.rows.find((r) => r.employee_code === employeeId);
    if (!row) return Promise.resolve(false);
    return rosterCall(month, () =>
      client.rosters.editCell(server.id, {
        employee_id: row.employee_id,
        work_date: dateInMonth(month, dayIndex + 1),
        status: code,
        changed_by: local.settings.managerName,
      }),
    ).then((roster) => roster !== null);
  };

  const cycleCellStatus = (employeeId: string, dayIndex: number) => {
    const month = state.activeMonth;
    const cur = rosters[month].matrix[employeeId]?.[dayIndex] || 'W';
    const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur) + 1) % STATUS_CYCLE.length];
    void saveCell(month, employeeId, dayIndex, next);
  };

  const setCellStatus = (employeeId: string, dayIndex: number, code: ShiftCode) => {
    void saveCell(state.activeMonth, employeeId, dayIndex, code);
  };

  const assignSuggestedBackup = (conflict: ConflictItem) => {
    if (!conflict.suggestedBackupId) {
      showToast('No eligible backup is available for this gap.', 'warning');
      return;
    }
    const month = conflict.month;
    if (serverRosters[month]) {
      void (async () => {
        for (const d of conflict.days) {
          if (!(await saveCell(month, conflict.suggestedBackupId, d - 1, 'W'))) return;
        }
        addActivity({
          icon: 'verified',
          highlight: conflict.suggestedBackupName,
          detail: `rostered to cover ${conflict.brandName}`,
        });
        showToast(`${conflict.suggestedBackupName} rostered to cover ${conflict.brandName}. Roster re-validated.`, 'success');
      })();
      return;
    }
    setLocal((prev) => {
      let overrides = prev.overrides;
      conflict.days.forEach((d) => {
        overrides = setOverride({ ...prev, overrides }, month, conflict.suggestedBackupId, d - 1, 'W');
      });
      const existingBrandBackups = prev.backupAssignments[conflict.brandName] || [];
      return {
        ...prev,
        overrides,
        backupAssignments: {
          ...prev.backupAssignments,
          [conflict.brandName]: [
            ...existingBrandBackups,
            { employeeId: conflict.suggestedBackupId, month, days: conflict.days, brandName: conflict.brandName },
          ],
        },
        resolvedConflictIds: prev.resolvedConflictIds.includes(conflict.id)
          ? prev.resolvedConflictIds
          : [...prev.resolvedConflictIds, conflict.id],
        activities: pushActivity(prev, {
          icon: 'verified',
          highlight: conflict.suggestedBackupName,
          detail: `assigned as backup for ${conflict.brandName}`,
        }),
      };
    });
    showToast(`Assigned ${conflict.suggestedBackupName} to cover ${conflict.brandName}.`, 'success');
  };

  const resolveConflict = (conflictId: string) => {
    setLocal((prev) => ({
      ...prev,
      resolvedConflictIds: prev.resolvedConflictIds.includes(conflictId)
        ? prev.resolvedConflictIds
        : [...prev.resolvedConflictIds, conflictId],
    }));
    showToast('Conflict marked resolved.', 'info');
  };

  const exportActiveCsv = () => {
    exportRosterToCsv(state.activeMonth, state.employees, activeRoster.matrix, state.settings.includeProcessesInCsv);
    showToast(`Exported ${MONTHS[state.activeMonth].label} CSV.`, 'info');
  };

  // ------------------------------------------------------------ API mutations

  /**
   * Runs one save: blocks double submits, reloads afterwards (also after a
   * failure, since a multi-step save may have partly succeeded) and reports
   * the outcome in a toast.
   */
  const mutate = async (
    run: (data: RawData) => Promise<string[] | void>,
    success: string,
    after?: () => void,
  ): Promise<boolean> => {
    if (savingRef.current) {
      showToast('Still saving the previous change. Please wait.', 'info');
      return false;
    }
    if (!raw) {
      showToast('Data is not loaded yet.', 'warning');
      return false;
    }
    savingRef.current = true;
    setIsSaving(true);
    try {
      const warnings = (await run(raw)) || [];
      after?.();
      setServerRosters({}); // re-fetch saved rosters (their validation may have changed)
      try {
        await refresh();
      } catch (err) {
        showToast(`Saved, but reloading failed: ${describeError(err)}`, 'warning');
        return true;
      }
      showToast(warnings.length ? `${success} ${warnings.join(' ')}` : success, warnings.length ? 'warning' : 'success');
      return true;
    } catch (err) {
      showToast(describeError(err), 'error');
      try {
        await refresh();
      } catch {
        // Keep showing the last loaded data; the error toast is already up.
      }
      return false;
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  };

  const addEmployee = (empData: Omit<Employee, 'id'>) =>
    mutate(
      async (data) => {
        const { code, warnings } = await ops.createEmployee(client, data, empData);
        addActivity({ icon: 'user', highlight: empData.name, detail: `added to ${empData.pod} (${code})` });
        return warnings;
      },
      `Added ${empData.name} to the roster.`,
    );

  const updateEmployee = (updated: Employee) => {
    const prev = state.employees.find((e) => e.id === updated.id);
    if (!prev) {
      showToast('That employee no longer exists. Data was refreshed.', 'warning');
      void reload();
      return Promise.resolve(false);
    }
    return mutate((data) => ops.updateEmployee(client, data, prev, updated), `Updated ${updated.name}.`);
  };

  const addBrand = (brandData: Omit<Brand, 'id'>) =>
    mutate(
      async (data) => {
        await ops.createBrand(client, data, brandData);
        addActivity({ icon: 'sparkles', highlight: brandData.name, detail: `onboarded to ${brandData.pod}` });
        return ['Its processes and calendar cannot be added from the app yet, so it starts unstaffed.'];
      },
      `Added brand ${brandData.name}.`,
    );

  const updateBrand = (updated: Brand) => {
    const prev = state.brands.find((b) => b.id === updated.id);
    if (!prev) {
      showToast('That brand no longer exists. Data was refreshed.', 'warning');
      void reload();
      return Promise.resolve(false);
    }
    return mutate(async (data) => {
      await ops.updateBrand(client, data, prev, updated);
    }, `Updated ${updated.name}.`);
  };

  const addLeave = (leaveData: Omit<LeaveRequest, 'id' | 'requestedOn'>) =>
    mutate(
      async (data) => {
        const created = await ops.createLeave(client, data, leaveData);
        const emp = state.employees.find((e) => e.id === leaveData.employeeId);
        addActivity({
          icon: 'event_busy',
          highlight: emp ? emp.name : leaveData.employeeId,
          detail: `${leaveData.status.toLowerCase()} leave logged (${created.start_date} to ${created.end_date})`,
        });
      },
      'Leave request saved.',
      // Matches the previous behaviour: the affected month is regenerated.
      () => {
        if (leaveData.status === 'Approved') {
          clearOverrides(monthsTouched([dateInMonth(leaveData.month, Math.min(...leaveData.days))]));
        }
      },
    );

  const updateLeaveStatus = (leaveId: string, status: LeaveRequest['status']) => {
    const target = state.leaves.find((lv) => lv.id === leaveId);
    if (!target) return Promise.resolve(false);
    return mutate(
      async () => {
        await ops.setLeaveStatus(client, target, status);
        const emp = state.employees.find((e) => e.id === target.employeeId);
        addActivity({
          icon: 'event_busy',
          highlight: emp ? emp.name : target.employeeId,
          detail: `leave marked ${status}`,
        });
      },
      `Leave marked as ${status}. Roster synced.`,
      () => clearOverrides(monthsTouched([target.startDate ?? '', target.endDate ?? ''])),
    );
  };

  const addHoliday = (holData: Omit<Holiday, 'id'>) => {
    const date = holData.date ?? dateInMonth(holData.month, holData.day);
    return mutate(
      async () => {
        await ops.createHoliday(client, { name: holData.name, date });
        addActivity({ icon: 'event_busy', highlight: `${holData.name} (${date})`, detail: 'added to the holiday calendar' });
      },
      `Holiday "${holData.name}" added and synced to roster.`,
      () => clearOverrides(monthsTouched([date])),
    );
  };

  const deleteHoliday = (holidayId: string) => {
    const target = state.holidays.find((h) => h.id === holidayId);
    if (!target) return Promise.resolve(false);
    return mutate(
      async () => {
        await ops.deleteHoliday(client, target);
      },
      'Holiday removed and roster updated.',
      () => clearOverrides(monthsTouched([target.date ?? ''])),
    );
  };

  const toggleHolidayModel = () => {
    // Which calendars close on a holiday is a database rule (every calendar
    // except 365-day), not a per-holiday setting, so it cannot be toggled here.
    showToast('Holiday closures follow each brand calendar type in the database and cannot be changed per holiday yet.', 'info');
  };

  // ------------------------------------------------------- local settings

  const toggleRule = (ruleId: string) => {
    setLocal((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
    }));
  };

  const updateRuleThreshold = (ruleId: string, value: number) => {
    setLocal((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, thresholdValue: value } : r)),
    }));
  };

  const updateSettings = (partial: Partial<WorkspaceSettings>) => {
    setLocal((prev) => ({ ...prev, settings: { ...prev.settings, ...partial } }));
    showToast('Workspace settings saved.', 'success');
  };

  const resetDemoData = () => {
    // Resets only what this browser stores; database records are untouched.
    localStorage.removeItem(LOCAL_KEY);
    setLocal(initialLocalState());
    void reload();
    showToast('Local roster edits and settings reset. Data reloaded from the database.', 'info');
  };

  return (
    <OpsContext.Provider
      value={{
        state,
        activeRoute,
        setActiveRoute,
        globalSearch,
        setGlobalSearch,
        toast,
        dismissToast: () => setToast(null),
        showToast,
        loadStatus,
        loadError,
        isSaving,
        reload,
        dashboard,
        dashboardError,
        compOffs: raw?.compOffs ?? [],
        activeMonthMeta,
        activeRoster,
        conflicts,
        unresolvedConflicts,
        summary,
        brandCoverage,
        weeklyTrend,
        setActiveMonth,
        regenerateRoster,
        publishRoster,
        cycleCellStatus,
        setCellStatus,
        assignSuggestedBackup,
        resolveConflict,
        exportActiveCsv,
        addEmployee,
        updateEmployee,
        addBrand,
        updateBrand,
        addLeave,
        updateLeaveStatus,
        addHoliday,
        deleteHoliday,
        toggleHolidayModel,
        toggleRule,
        updateRuleThreshold,
        updateSettings,
        resetDemoData,
      }}
    >
      {children}
    </OpsContext.Provider>
  );
};

export function useOps(): OpsContextValue {
  const ctx = useContext(OpsContext);
  if (!ctx) throw new Error('useOps must be used inside OpsProvider');
  return ctx;
}
