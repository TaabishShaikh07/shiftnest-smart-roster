import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Upload } from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { ProcessCode, ShiftCode } from '../types/roster';
import { getDayOfWeek, getDayShortName, primaryBrandsOf } from '../utils/rosterEngine';

function statusBadgeClass(code: ShiftCode): string {
  if (code === 'W') return 'bg-success-container text-on-success-container';
  if (code === 'WO') return 'bg-surface-container text-on-surface-variant';
  if (code === 'L') return 'bg-error-container text-on-error-container';
  if (code === 'H') return 'bg-purple-container text-on-purple-container';
  return 'bg-info-container text-on-info-container';
}

const STATUS_TITLE: Record<ShiftCode, string> = {
  W: 'Working',
  WO: 'Weekly Off',
  L: 'Leave',
  H: 'Holiday',
  CO: 'Comp Off',
};

export const MonthlyRosterView: React.FC = () => {
  const {
    state,
    globalSearch,
    activeMonthMeta,
    activeRoster,
    unresolvedConflicts,
    summary,
    cycleCellStatus,
    assignSuggestedBackup,
    exportActiveCsv,
    publishRoster,
    setActiveRoute,
  } = useOps();

  const [podFilter, setPodFilter] = useState('ALL');
  const [brandFilter, setBrandFilter] = useState('ALL');
  const [processFilter, setProcessFilter] = useState<'ALL' | ProcessCode>('ALL');

  const days = useMemo(
    () => Array.from({ length: activeMonthMeta.daysInMonth }, (_, i) => i + 1),
    [activeMonthMeta.daysInMonth]
  );

  const holidayDaySet = useMemo(() => {
    const s = new Set<number>();
    state.holidays.forEach((h) => {
      if (h.month === state.activeMonth) s.add(h.day);
    });
    return s;
  }, [state.holidays, state.activeMonth]);

  const conflictCellKeys = useMemo(() => {
    const s = new Set<string>();
    unresolvedConflicts.forEach((cf) => {
      cf.days.forEach((d) => s.add(`${cf.employeeId}-${d}`));
    });
    return s;
  }, [unresolvedConflicts]);

  const filteredEmployees = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.employees.filter((emp) => {
      if (podFilter !== 'ALL' && emp.pod !== podFilter) return false;
      // Shown under every brand they own, and under the brand they are listed with.
      if (brandFilter !== 'ALL' && emp.brand !== brandFilter && !primaryBrandsOf(emp).includes(brandFilter)) return false;
      if (processFilter !== 'ALL' && !emp.processes.includes(processFilter)) return false;
      if (
        q &&
        !emp.name.toLowerCase().includes(q) &&
        !emp.id.toLowerCase().includes(q) &&
        !emp.brand.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.employees, podFilter, brandFilter, processFilter, globalSearch]);

  const primaryConflict = unresolvedConflicts[0] || null;

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-lg min-w-0">
      {/* Title + Status + Legend */}
      <div className="flex flex-wrap items-center justify-between gap-gutter-md">
        <div>
          <div className="flex items-center gap-gutter-sm">
            <h1 className="font-headline text-headline-lg text-on-surface">
              Monthly Roster
            </h1>
            <span
              className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                activeRoster.status === 'PUBLISHED'
                  ? 'bg-success-container text-on-success-container'
                  : 'bg-warning-container text-on-warning-container'
              }`}
            >
              {activeRoster.generated === false ? 'NOT GENERATED' : `${activeRoster.status} v${activeRoster.version}`}
            </span>
          </div>
          <p className="font-body text-body-md text-on-surface-variant mt-0.5">
            Click any schedule cell to manually override status. Engine validates leaves, holidays, and minimum staffing.
          </p>
        </div>

        {/* Status Legend */}
        <div className="flex flex-wrap items-center gap-gutter-sm">
          <span className="px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
            W = WORKING
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label text-label-sm">
            WO = WEEKLY OFF
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm">
            L = LEAVE
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-purple-container text-on-purple-container font-label text-label-sm">
            H = HOLIDAY
          </span>
          <span className="px-2.5 py-0.5 rounded-full bg-info-container text-on-info-container font-label text-label-sm">
            CO = COMP OFF
          </span>
        </div>
      </div>

      {/* Mobile Export / Publish quick controls */}
      <div className="flex sm:hidden items-center gap-gutter-sm">
        <button
          type="button"
          onClick={exportActiveCsv}
          className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-surface border border-outline-variant text-on-surface font-label text-label-md"
        >
          <Download className="w-[15px] h-[15px]" />
          <span>Export CSV</span>
        </button>
        <button
          type="button"
          onClick={() => publishRoster()}
          className="inline-flex items-center gap-1.5 px-gutter-md py-gutter-sm rounded bg-surface border border-outline-variant text-on-surface font-label text-label-md"
        >
          <Upload className="w-[15px] h-[15px] text-success" />
          <span>Publish</span>
        </button>
      </div>

      {/* Post-Generation Engine Summary Bar */}
      <section
        aria-label="Roster Generation Summary"
        className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-gutter-md bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg"
      >
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Scheduled Shifts
          </span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {summary.totalShifts}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Weekly Offs
          </span>
          <span className="font-headline text-headline-md text-on-surface tabular-nums">
            {summary.totalWO}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Approved Leaves
          </span>
          <span className="font-headline text-headline-md text-error tabular-nums">
            {summary.totalLeaves}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Fully Covered
          </span>
          <span className="font-headline text-headline-md text-success tabular-nums">
            {summary.coveredBrands} / {summary.totalBrands}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Understaffed
          </span>
          <span className="font-headline text-headline-md text-warning tabular-nums">
            {summary.understaffedBrands}
          </span>
        </div>
        <div className="flex flex-col">
          <span className="font-label text-label-sm text-on-surface-variant">
            Conflicts Flagged
          </span>
          <span className="font-headline text-headline-md text-error tabular-nums">
            {unresolvedConflicts.length}
          </span>
        </div>
      </section>

      {/* Filter Toolbar */}
      <section aria-label="Roster Filters" className="flex flex-wrap items-center gap-gutter-md">
        <select
          value={podFilter}
          onChange={(e) => setPodFilter(e.target.value)}
          aria-label="Filter by Pod"
          className="px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Pods ({state.pods.length})</option>
          {state.pods.map((pod) => (
            <option key={pod.id} value={pod.name}>
              {pod.name}
            </option>
          ))}
        </select>

        <select
          value={brandFilter}
          onChange={(e) => setBrandFilter(e.target.value)}
          aria-label="Filter by Brand"
          className="px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Brands ({state.brands.length})</option>
          {state.brands.map((brand) => (
            <option key={brand.id} value={brand.name}>
              {brand.name} ({brand.staffingModel === 'Single Owner' ? 'Single' : 'Multi'})
            </option>
          ))}
        </select>

        <select
          value={processFilter}
          onChange={(e) => setProcessFilter(e.target.value as 'ALL' | ProcessCode)}
          aria-label="Filter by Process"
          className="px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface focus:border-primary focus:ring-1 focus:ring-primary focus:outline-none cursor-pointer"
        >
          <option value="ALL">All Processes ({state.processes.length})</option>
          {state.processes.map((proc) => (
            <option key={proc.code} value={proc.code}>
              {proc.name} ({proc.code})
            </option>
          ))}
        </select>

        {(podFilter !== 'ALL' || brandFilter !== 'ALL' || processFilter !== 'ALL') && (
          <button
            type="button"
            onClick={() => {
              setPodFilter('ALL');
              setBrandFilter('ALL');
              setProcessFilter('ALL');
            }}
            className="font-label text-label-md text-primary hover:underline cursor-pointer"
          >
            Reset Filters
          </button>
        )}

        <span className="ml-auto font-label text-label-md text-on-surface-variant tabular-nums">
          Showing {filteredEmployees.length} of {state.employees.length} employees
        </span>
      </section>

      {/* Horizontal Scrolling Calendar Matrix */}
      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="overflow-x-auto roster-scroll">
          <table className="w-full border-collapse text-left">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-surface-container-low px-gutter-md py-gutter-sm font-label text-label-md text-on-surface-variant border-r border-outline-variant min-w-[230px]"
                >
                  Employee / Brand
                </th>
                {days.map((d) => {
                  const dow = getDayOfWeek(state.activeMonth, d);
                  const isSun = dow === 0;
                  const isHol = holidayDaySet.has(d);
                  return (
                    <th
                      key={d}
                      scope="col"
                      className={`px-1.5 py-gutter-sm text-center font-label text-label-sm min-w-[38px] ${
                        isHol
                          ? 'bg-purple-container text-on-purple-container'
                          : isSun
                          ? 'bg-surface-container text-on-surface-variant'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      <div className="tabular-nums">{d}</div>
                      <div className="font-normal">
                        {getDayShortName(state.activeMonth, d)}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {activeRoster.generated === false && (
                <tr>
                  <td colSpan={days.length + 1} className="px-gutter-md py-gutter-lg font-body text-body-md text-on-surface-variant">
                    No roster has been generated for {activeMonthMeta.label} yet. Use Generate to run the scheduling
                    engine; the result is saved and validated on the server.
                  </td>
                </tr>
              )}
              {activeRoster.generated !== false && filteredEmployees.map((emp) => {
                const row = activeRoster.matrix[emp.id] || [];
                return (
                  <tr
                    key={emp.id}
                    className="hover:bg-surface-container-low transition-colors"
                  >
                    <td className="sticky left-0 z-10 bg-surface px-gutter-md py-gutter-xs border-r border-outline-variant">
                      <div className="font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                        {emp.name}{' '}
                        <span className="font-mono text-mono-sm text-outline font-normal">
                          {emp.id}
                        </span>
                      </div>
                      <div className="font-label text-label-sm text-on-surface-variant whitespace-nowrap">
                        {emp.pod} • {emp.brand}
                      </div>
                    </td>
                    {days.map((d, idx) => {
                      const code = row[idx] || 'W';
                      const isConflict = conflictCellKeys.has(`${emp.id}-${d}`);
                      return (
                        <td key={d} className="p-1 text-center">
                          <button
                            type="button"
                            onClick={() => cycleCellStatus(emp.id, idx)}
                            title={`${emp.name} · ${activeMonthMeta.shortLabel} ${d}: ${STATUS_TITLE[code]} (click to cycle)`}
                            className={`w-7 h-7 rounded-sm font-label text-label-sm tabular-nums cursor-pointer transition-transform active:scale-95 ${statusBadgeClass(
                              code
                            )} ${isConflict ? 'ring-2 ring-error' : ''}`}
                          >
                            {code}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
              {filteredEmployees.length === 0 && (
                <tr>
                  <td
                    colSpan={days.length + 1}
                    className="px-gutter-lg py-10 text-center font-body text-body-md text-on-surface-variant"
                  >
                    No employees match the current filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Conflict Alert Strip */}
      {primaryConflict ? (
        <section className="bg-error-container border border-outline-variant rounded-md p-gutter-lg flex flex-wrap items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md min-w-0">
            <AlertTriangle className="w-5 h-5 text-error shrink-0" />
            <div className="min-w-0">
              <p className="font-title text-title-md text-on-error-container">
                {unresolvedConflicts.length} Coverage Conflict
                {unresolvedConflicts.length === 1 ? '' : 's'} Detected in Current Roster
              </p>
              <p className="font-body text-body-md text-on-error-container">
                {primaryConflict.reason} Suggested backup:{' '}
                <strong className="font-semibold">
                  {primaryConflict.suggestedBackupName} ({primaryConflict.suggestedBackupPod})
                </strong>
                .
              </p>
            </div>
          </div>
          <div className="flex items-center gap-gutter-sm shrink-0">
            {unresolvedConflicts.length > 1 && (
              <button
                type="button"
                onClick={() => setActiveRoute('conflict-center')}
                className="px-gutter-md py-gutter-sm rounded bg-surface border border-error/30 text-on-error-container font-label text-label-md hover:bg-surface-container-low transition-colors cursor-pointer whitespace-nowrap"
              >
                View All ({unresolvedConflicts.length})
              </button>
            )}
            <button
              type="button"
              onClick={() => assignSuggestedBackup(primaryConflict)}
              className="px-gutter-md py-gutter-sm rounded bg-error text-on-error font-label text-label-md hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
            >
              Assign Suggested Backup
            </button>
          </div>
        </section>
      ) : (
        <section className="bg-success-container border border-outline-variant rounded-md p-gutter-lg flex items-center justify-between gap-gutter-md">
          <div className="flex items-center gap-gutter-md">
            <CheckCircle2 className="w-5 h-5 text-success shrink-0" />
            <div>
              <p className="font-title text-title-md text-on-success-container">
                Zero Coverage Conflicts in {activeMonthMeta.label}
              </p>
              <p className="font-body text-body-md text-on-success-container">
                All {state.brands.length} D2C brands meet minimum daily staffing requirements across the active roster.
              </p>
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
