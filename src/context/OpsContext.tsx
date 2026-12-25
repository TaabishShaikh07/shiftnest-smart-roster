import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  MONTHS,
  SEED_ACTIVITIES,
  SEED_BRANDS,
  SEED_EMPLOYEES,
  SEED_HOLIDAYS,
  SEED_LEAVES,
  SEED_PODS,
  SEED_PROCESSES,
  SEED_RULES,
  SEED_SETTINGS,
} from '../data/seedData';
import {
  ActivityLog,
  AppState,
  Brand,
  ConflictItem,
  Employee,
  Holiday,
  LeaveRequest,
  MonthKey,
  NavRoute,
  ShiftCode,
  WorkspaceSettings,
} from '../types/roster';
import {
  computeBrandCoverage,
  computeRosterSummary,
  computeWeeklyTrend,
  detectConflicts,
  exportRosterToCsv,
  generateMonthMatrix,
  STATUS_CYCLE,
} from '../utils/rosterEngine';

const STORAGE_KEY = 'datastraw_ops_roster_v1';

export interface ToastMessage {
  id: number;
  text: string;
  tone: 'success' | 'info' | 'warning' | 'error';
}

function buildInitialState(): AppState {
  const rosters: AppState['rosters'] = {
    '2026-11': {
      status: 'PUBLISHED',
      version: 2,
      matrix: generateMonthMatrix('2026-11', SEED_EMPLOYEES, SEED_LEAVES, SEED_HOLIDAYS, SEED_RULES),
      lastGeneratedAt: '2026-10-29 18:40',
      generatedBy: 'Rohan Malhotra',
    },
    '2026-12': {
      status: 'DRAFT',
      version: 3,
      matrix: generateMonthMatrix('2026-12', SEED_EMPLOYEES, SEED_LEAVES, SEED_HOLIDAYS, SEED_RULES),
      lastGeneratedAt: '2026-12-23 09:15',
      generatedBy: 'Rohan Malhotra',
    },
    '2027-01': {
      status: 'DRAFT',
      version: 1,
      matrix: generateMonthMatrix('2027-01', SEED_EMPLOYEES, SEED_LEAVES, SEED_HOLIDAYS, SEED_RULES),
      lastGeneratedAt: '2026-12-20 14:10',
      generatedBy: 'Rohan Malhotra',
    },
  };

  return {
    activeMonth: '2026-12',
    employees: SEED_EMPLOYEES,
    brands: SEED_BRANDS,
    pods: SEED_PODS,
    processes: SEED_PROCESSES,
    leaves: SEED_LEAVES,
    holidays: SEED_HOLIDAYS,
    rules: SEED_RULES,
    rosters,
    backupAssignments: {},
    resolvedConflictIds: [],
    activities: SEED_ACTIVITIES,
    settings: SEED_SETTINGS,
  };
}

function loadState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return buildInitialState();
    const parsed = JSON.parse(raw) as AppState;
    if (!parsed || !parsed.employees || !parsed.rosters || !parsed.activeMonth) {
      return buildInitialState();
    }
    return parsed;
  } catch {
    return buildInitialState();
  }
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

  // Derived data for active month
  activeMonthMeta: (typeof MONTHS)[MonthKey];
  activeRoster: AppState['rosters'][MonthKey];
  conflicts: ConflictItem[];
  unresolvedConflicts: ConflictItem[];
  summary: ReturnType<typeof computeRosterSummary>;
  brandCoverage: ReturnType<typeof computeBrandCoverage>;
  weeklyTrend: ReturnType<typeof computeWeeklyTrend>;

  // Actions
  setActiveMonth: (month: MonthKey) => void;
  regenerateRoster: (month?: MonthKey) => void;
  publishRoster: (month?: MonthKey) => void;
  cycleCellStatus: (employeeId: string, dayIndex: number) => void;
  setCellStatus: (employeeId: string, dayIndex: number, code: ShiftCode) => void;
  assignSuggestedBackup: (conflict: ConflictItem) => void;
  resolveConflict: (conflictId: string) => void;
  exportActiveCsv: () => void;

  // Entity mutations
  addEmployee: (emp: Omit<Employee, 'id'>) => void;
  updateEmployee: (emp: Employee) => void;
  addBrand: (brand: Omit<Brand, 'id'>) => void;
  updateBrand: (brand: Brand) => void;
  addLeave: (leave: Omit<LeaveRequest, 'id' | 'requestedOn'>) => void;
  updateLeaveStatus: (leaveId: string, status: LeaveRequest['status']) => void;
  addHoliday: (holiday: Omit<Holiday, 'id'>) => void;
  deleteHoliday: (holidayId: string) => void;
  toggleHolidayModel: (holidayId: string, model: Holiday['appliesTo'][number]) => void;
  toggleRule: (ruleId: string) => void;
  updateRuleThreshold: (ruleId: string, value: number) => void;
  updateSettings: (partial: Partial<WorkspaceSettings>) => void;
  resetDemoData: () => void;
}

const OpsContext = createContext<OpsContextValue | null>(null);

export const OpsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppState>(() => loadState());
  const [activeRoute, setActiveRoute] = useState<NavRoute>('dashboard');
  const [globalSearch, setGlobalSearch] = useState('');
  const [toast, setToast] = useState<ToastMessage | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota errors
    }
  }, [state]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3600);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const showToast = (text: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), text, tone });
  };

  const pushActivity = (
    prev: AppState,
    entry: Omit<ActivityLog, 'id' | 'timestamp'>
  ): ActivityLog[] => {
    const newItem: ActivityLog = {
      ...entry,
      id: `act-${Date.now()}`,
      timestamp: 'Just now',
    };
    return [newItem, ...prev.activities].slice(0, 12);
  };

  const activeMonthMeta = MONTHS[state.activeMonth];
  const activeRoster = state.rosters[state.activeMonth];

  const conflicts = useMemo(
    () =>
      detectConflicts(
        state.activeMonth,
        activeRoster.matrix,
        state.employees,
        state.brands,
        state.leaves,
        state.rules,
        state.resolvedConflictIds,
        state.backupAssignments
      ),
    [
      state.activeMonth,
      activeRoster.matrix,
      state.employees,
      state.brands,
      state.leaves,
      state.rules,
      state.resolvedConflictIds,
      state.backupAssignments,
    ]
  );

  const unresolvedConflicts = useMemo(
    () => conflicts.filter((c) => !c.resolved),
    [conflicts]
  );

  const summary = useMemo(
    () => computeRosterSummary(activeRoster.matrix, state.employees, state.brands, conflicts),
    [activeRoster.matrix, state.employees, state.brands, conflicts]
  );

  const brandCoverage = useMemo(
    () =>
      computeBrandCoverage(
        state.activeMonth,
        state.brands,
        state.employees,
        activeRoster.matrix,
        state.holidays,
        state.backupAssignments
      ),
    [
      state.activeMonth,
      state.brands,
      state.employees,
      activeRoster.matrix,
      state.holidays,
      state.backupAssignments,
    ]
  );

  const weeklyTrend = useMemo(
    () => computeWeeklyTrend(state.activeMonth, state.employees, activeRoster.matrix),
    [state.activeMonth, state.employees, activeRoster.matrix]
  );

  const setActiveMonth = (month: MonthKey) => {
    setState((prev) => ({ ...prev, activeMonth: month }));
  };

  const regenerateRoster = (monthArg?: MonthKey) => {
    const target = monthArg ?? state.activeMonth;
    setState((prev) => {
      const nextMatrix = generateMonthMatrix(
        target,
        prev.employees,
        prev.leaves,
        prev.holidays,
        prev.rules
      );
      const current = prev.rosters[target];
      const nextVersion = current.version + 1;
      let shiftCount = 0;
      Object.values(nextMatrix).forEach((row) =>
        row.forEach((c) => {
          if (c === 'W') shiftCount++;
        })
      );
      return {
        ...prev,
        activeMonth: target,
        rosters: {
          ...prev.rosters,
          [target]: {
            status: 'DRAFT',
            version: nextVersion,
            matrix: nextMatrix,
            lastGeneratedAt: new Date().toLocaleTimeString([], {
              hour: '2-digit',
              minute: '2-digit',
            }),
            generatedBy: prev.settings.managerName,
          },
        },
        activities: pushActivity(prev, {
          icon: 'sparkles',
          highlight: `${MONTHS[target].shortLabel} ${MONTHS[target].year} Draft v${nextVersion}`,
          detail: `generated by ${prev.settings.managerName} (${shiftCount} shifts)`,
        }),
      };
    });
    showToast(`Smart roster regenerated for ${MONTHS[target].label}.`, 'success');
  };

  const publishRoster = (monthArg?: MonthKey) => {
    const target = monthArg ?? state.activeMonth;
    setState((prev) => {
      const current = prev.rosters[target];
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [target]: {
            ...current,
            status: 'PUBLISHED',
          },
        },
        activities: pushActivity(prev, {
          icon: 'verified',
          highlight: `${MONTHS[target].shortLabel} ${MONTHS[target].year} v${current.version}`,
          detail: `published for all ${prev.pods.length} operational pods`,
        }),
      };
    });
    showToast(`${MONTHS[target].label} roster published.`, 'success');
  };

  const cycleCellStatus = (employeeId: string, dayIndex: number) => {
    setState((prev) => {
      const month = prev.activeMonth;
      const currentRow = [...(prev.rosters[month].matrix[employeeId] || [])];
      const cur = currentRow[dayIndex] || 'W';
      const next = STATUS_CYCLE[(STATUS_CYCLE.indexOf(cur) + 1) % STATUS_CYCLE.length];
      currentRow[dayIndex] = next;
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [month]: {
            ...prev.rosters[month],
            status: 'DRAFT',
            matrix: {
              ...prev.rosters[month].matrix,
              [employeeId]: currentRow,
            },
          },
        },
      };
    });
  };

  const setCellStatus = (employeeId: string, dayIndex: number, code: ShiftCode) => {
    setState((prev) => {
      const month = prev.activeMonth;
      const currentRow = [...(prev.rosters[month].matrix[employeeId] || [])];
      currentRow[dayIndex] = code;
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [month]: {
            ...prev.rosters[month],
            status: 'DRAFT',
            matrix: {
              ...prev.rosters[month].matrix,
              [employeeId]: currentRow,
            },
          },
        },
      };
    });
  };

  const assignSuggestedBackup = (conflict: ConflictItem) => {
    setState((prev) => {
      const month = conflict.month;
      const roster = prev.rosters[month];
      const backupRow = [...(roster.matrix[conflict.suggestedBackupId] || [])];
      conflict.days.forEach((d) => {
        if (d >= 1 && d <= backupRow.length) {
          backupRow[d - 1] = 'W';
        }
      });

      const existingBrandBackups = prev.backupAssignments[conflict.brandName] || [];
      return {
        ...prev,
        rosters: {
          ...prev.rosters,
          [month]: {
            ...roster,
            matrix: {
              ...roster.matrix,
              [conflict.suggestedBackupId]: backupRow,
            },
          },
        },
        backupAssignments: {
          ...prev.backupAssignments,
          [conflict.brandName]: [
            ...existingBrandBackups,
            {
              employeeId: conflict.suggestedBackupId,
              month,
              days: conflict.days,
              brandName: conflict.brandName,
            },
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
    showToast(
      `Assigned ${conflict.suggestedBackupName} to cover ${conflict.brandName}.`,
      'success'
    );
  };

  const resolveConflict = (conflictId: string) => {
    setState((prev) => ({
      ...prev,
      resolvedConflictIds: prev.resolvedConflictIds.includes(conflictId)
        ? prev.resolvedConflictIds
        : [...prev.resolvedConflictIds, conflictId],
    }));
    showToast('Conflict marked resolved.', 'info');
  };

  const exportActiveCsv = () => {
    exportRosterToCsv(
      state.activeMonth,
      state.employees,
      activeRoster.matrix,
      state.settings.includeProcessesInCsv
    );
    showToast(`Exported ${MONTHS[state.activeMonth].label} CSV.`, 'info');
  };

  const addEmployee = (empData: Omit<Employee, 'id'>) => {
    setState((prev) => {
      const maxNum = prev.employees.reduce((max, e) => {
        const n = parseInt(e.id.replace('DS-', ''), 10);
        return Number.isNaN(n) ? max : Math.max(max, n);
      }, 1032);
      const newEmp: Employee = { ...empData, id: `DS-${maxNum + 1}` };
      const nextEmployees = [...prev.employees, newEmp];
      const nextRosters = { ...prev.rosters };
      (['2026-11', '2026-12', '2027-01'] as MonthKey[]).forEach((m) => {
        const generated = generateMonthMatrix(m, [newEmp], prev.leaves, prev.holidays, prev.rules);
        nextRosters[m] = {
          ...nextRosters[m],
          matrix: {
            ...nextRosters[m].matrix,
            [newEmp.id]: generated[newEmp.id],
          },
        };
      });
      return {
        ...prev,
        employees: nextEmployees,
        rosters: nextRosters,
        activities: pushActivity(prev, {
          icon: 'user',
          highlight: newEmp.name,
          detail: `added to ${newEmp.pod} (${newEmp.brand})`,
        }),
      };
    });
    showToast(`Added ${empData.name} to the roster.`, 'success');
  };

  const updateEmployee = (updated: Employee) => {
    setState((prev) => ({
      ...prev,
      employees: prev.employees.map((e) => (e.id === updated.id ? updated : e)),
    }));
    showToast(`Updated ${updated.name}.`, 'success');
  };

  const addBrand = (brandData: Omit<Brand, 'id'>) => {
    setState((prev) => {
      const newBrand: Brand = { ...brandData, id: `br-${Date.now()}` };
      return {
        ...prev,
        brands: [...prev.brands, newBrand],
        activities: pushActivity(prev, {
          icon: 'sparkles',
          highlight: newBrand.name,
          detail: `onboarded to ${newBrand.pod} (${newBrand.staffingModel})`,
        }),
      };
    });
    showToast(`Added brand ${brandData.name}.`, 'success');
  };

  const updateBrand = (updated: Brand) => {
    setState((prev) => ({
      ...prev,
      brands: prev.brands.map((b) => (b.id === updated.id ? updated : b)),
    }));
    showToast(`Updated ${updated.name}.`, 'success');
  };

  const addLeave = (leaveData: Omit<LeaveRequest, 'id' | 'requestedOn'>) => {
    setState((prev) => {
      const newLeave: LeaveRequest = {
        ...leaveData,
        id: `lv-${Date.now()}`,
        requestedOn: new Date().toISOString().slice(0, 10),
      };
      const nextLeaves = [newLeave, ...prev.leaves];
      const nextRosters = { ...prev.rosters };
      if (newLeave.status === 'Approved') {
        const m = newLeave.month;
        const row = [...(nextRosters[m].matrix[newLeave.employeeId] || [])];
        newLeave.days.forEach((d) => {
          if (d >= 1 && d <= row.length) row[d - 1] = 'L';
        });
        nextRosters[m] = {
          ...nextRosters[m],
          matrix: { ...nextRosters[m].matrix, [newLeave.employeeId]: row },
        };
      }
      const emp = prev.employees.find((e) => e.id === newLeave.employeeId);
      return {
        ...prev,
        leaves: nextLeaves,
        rosters: nextRosters,
        activities: pushActivity(prev, {
          icon: 'event_busy',
          highlight: emp ? emp.name : newLeave.employeeId,
          detail: `${newLeave.status.toLowerCase()} leave for ${MONTHS[newLeave.month].shortLabel} ${newLeave.days.join(', ')}`,
        }),
      };
    });
    showToast('Leave request logged.', 'success');
  };

  const updateLeaveStatus = (leaveId: string, status: LeaveRequest['status']) => {
    setState((prev) => {
      const nextLeaves = prev.leaves.map((lv) => (lv.id === leaveId ? { ...lv, status } : lv));
      const target = prev.leaves.find((lv) => lv.id === leaveId);
      if (!target) return { ...prev, leaves: nextLeaves };
      const m = target.month;
      const nextMatrix = generateMonthMatrix(m, prev.employees, nextLeaves, prev.holidays, prev.rules);
      const emp = prev.employees.find((e) => e.id === target.employeeId);
      return {
        ...prev,
        leaves: nextLeaves,
        rosters: {
          ...prev.rosters,
          [m]: {
            ...prev.rosters[m],
            matrix: nextMatrix,
          },
        },
        activities: pushActivity(prev, {
          icon: 'event_busy',
          highlight: emp ? emp.name : target.employeeId,
          detail: `leave marked ${status}`,
        }),
      };
    });
    showToast(`Leave marked as ${status}. Roster synced.`, 'info');
  };

  const addHoliday = (holData: Omit<Holiday, 'id'>) => {
    setState((prev) => {
      const newHol: Holiday = { ...holData, id: `hol-${Date.now()}` };
      const nextHolidays = [...prev.holidays, newHol];
      const nextMatrix = generateMonthMatrix(
        newHol.month,
        prev.employees,
        prev.leaves,
        nextHolidays,
        prev.rules
      );
      return {
        ...prev,
        holidays: nextHolidays,
        rosters: {
          ...prev.rosters,
          [newHol.month]: { ...prev.rosters[newHol.month], matrix: nextMatrix },
        },
        activities: pushActivity(prev, {
          icon: 'event_busy',
          highlight: `${newHol.name} (${newHol.day} ${MONTHS[newHol.month].shortLabel})`,
          detail: `applied to ${newHol.appliesTo.length} calendar model(s)`,
        }),
      };
    });
    showToast(`Holiday "${holData.name}" added and synced to roster.`, 'success');
  };

  const deleteHoliday = (holidayId: string) => {
    setState((prev) => {
      const target = prev.holidays.find((h) => h.id === holidayId);
      const nextHolidays = prev.holidays.filter((h) => h.id !== holidayId);
      if (!target) return { ...prev, holidays: nextHolidays };
      const nextMatrix = generateMonthMatrix(
        target.month,
        prev.employees,
        prev.leaves,
        nextHolidays,
        prev.rules
      );
      return {
        ...prev,
        holidays: nextHolidays,
        rosters: {
          ...prev.rosters,
          [target.month]: { ...prev.rosters[target.month], matrix: nextMatrix },
        },
      };
    });
    showToast('Holiday removed and roster updated.', 'info');
  };

  const toggleHolidayModel = (holidayId: string, model: Holiday['appliesTo'][number]) => {
    setState((prev) => {
      const target = prev.holidays.find((h) => h.id === holidayId);
      if (!target) return prev;
      const has = target.appliesTo.includes(model);
      const nextModels = has
        ? target.appliesTo.filter((m) => m !== model)
        : [...target.appliesTo, model];
      const nextHolidays = prev.holidays.map((h) =>
        h.id === holidayId ? { ...h, appliesTo: nextModels } : h
      );
      const nextMatrix = generateMonthMatrix(
        target.month,
        prev.employees,
        prev.leaves,
        nextHolidays,
        prev.rules
      );
      return {
        ...prev,
        holidays: nextHolidays,
        rosters: {
          ...prev.rosters,
          [target.month]: { ...prev.rosters[target.month], matrix: nextMatrix },
        },
      };
    });
  };

  const toggleRule = (ruleId: string) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, enabled: !r.enabled } : r)),
    }));
  };

  const updateRuleThreshold = (ruleId: string, value: number) => {
    setState((prev) => ({
      ...prev,
      rules: prev.rules.map((r) => (r.id === ruleId ? { ...r, thresholdValue: value } : r)),
    }));
  };

  const updateSettings = (partial: Partial<WorkspaceSettings>) => {
    setState((prev) => ({
      ...prev,
      settings: { ...prev.settings, ...partial },
    }));
    showToast('Workspace settings saved.', 'success');
  };

  const resetDemoData = () => {
    localStorage.removeItem(STORAGE_KEY);
    setState(buildInitialState());
    showToast('Demo dataset restored to defaults.', 'info');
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
