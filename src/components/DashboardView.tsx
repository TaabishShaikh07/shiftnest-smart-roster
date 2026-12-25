import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  BadgeCheck,
  Boxes,
  CalendarOff,
  CheckCircle2,
  Sparkles,
  Store,
  UserPlus,
  Users,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { CALENDAR_MODEL_LABEL } from '../data/seedData';
import { formatLeaveDates } from '../utils/dates';
import { leaveCoverageStatus, primaryBrandsOf } from '../utils/rosterEngine';

export const DashboardView: React.FC = () => {
  const {
    state,
    globalSearch,
    activeMonthMeta,
    activeRoster,
    unresolvedConflicts,
    summary,
    brandCoverage,
    activeCoverage,
    weeklyTrend,
    setActiveRoute,
    dashboard,
  } = useOps();

  const [hoveredBar, setHoveredBar] = useState<number | null>(null);
  const [showAllBrands, setShowAllBrands] = useState(false);

  const q = globalSearch.trim().toLowerCase();

  // Headline counts come from GET /api/dashboard/summary (computed in
  // PostgreSQL). Until it loads they fall back to the same counts derived
  // from the API data already in memory, never to fixed numbers.
  const totalEmployees = dashboard?.employees.total ?? state.employees.length;
  const activeCount =
    dashboard?.employees.active ?? state.employees.filter((e) => e.status === 'Active').length;
  const noticeCount =
    dashboard?.employees.notice ?? state.employees.filter((e) => e.status === 'Notice').length;
  const totalBrands = dashboard?.brands.total ?? state.brands.length;
  const activeBrands = dashboard?.brands.active ?? state.brands.length;
  const singleOwnerBrands =
    dashboard?.brands.single_resource ?? state.brands.filter((b) => b.staffingModel === 'Single Owner').length;
  const multiStaffBrands =
    dashboard?.brands.multi_resource ?? state.brands.filter((b) => b.staffingModel === 'Multi-Staff').length;
  const podCount = dashboard?.pods.length ?? state.pods.length;
  const processCount = dashboard?.processes.processes ?? state.processes.length;

  const refIdx = activeMonthMeta.referenceDay - 1;
  const workingToday = useMemo(
    () =>
      state.employees.filter((e) => activeRoster.matrix[e.id]?.[refIdx] === 'W').length,
    [state.employees, activeRoster.matrix, refIdx]
  );
  const leaveToday = useMemo(
    () =>
      state.employees.filter((e) => activeRoster.matrix[e.id]?.[refIdx] === 'L').length,
    [state.employees, activeRoster.matrix, refIdx]
  );
  const woToday = useMemo(
    () =>
      state.employees.filter((e) => {
        const c = activeRoster.matrix[e.id]?.[refIdx];
        return c === 'WO' || c === 'H' || c === 'CO';
      }).length,
    [state.employees, activeRoster.matrix, refIdx]
  );

  // Distinct brands with an open staffing gap (same count as the Monthly Roster card).
  const understaffedBrandCount = summary.understaffedBrands;

  // Share of brand operating days in the month that the roster covers.
  const rosterCompletionPct = useMemo(() => {
    const operating = brandCoverage.reduce((acc, r) => acc + r.operatingDays, 0);
    const covered = brandCoverage.reduce((acc, r) => acc + r.coveredDays, 0);
    return operating === 0 ? 0 : Math.round((covered / operating) * 1000) / 10;
  }, [brandCoverage]);

  const podStats = useMemo(() => {
    const podCountOf = (name: string) =>
      dashboard?.pods.find((p) => p.name === name)?.employee_count ??
      state.employees.filter((e) => e.pod === name).length;
    const maxCount = Math.max(1, ...state.pods.map((p) => podCountOf(p.name)));
    return state.pods
      .map((pod) => {
        const count = podCountOf(pod.name);
        return {
          pod,
          count,
          widthPct: Math.round((count / Math.max(maxCount, 10)) * 100),
        };
      })
      .filter(
        (item) =>
          !q ||
          item.pod.name.toLowerCase().includes(q) ||
          item.pod.label.toLowerCase().includes(q)
      );
  }, [state.pods, state.employees, dashboard, q]);

  const visibleBrandCoverage = useMemo(() => {
    const filtered = brandCoverage.filter(
      (row) =>
        !q ||
        row.brand.name.toLowerCase().includes(q) ||
        row.brand.pod.toLowerCase().includes(q)
    );
    if (showAllBrands || q) return filtered;
    // Order matching the executive overview spotlight (GlowCraft, AuraFit, VelvetSkin, PureBite, NestCraft)
    return filtered.slice(0, 5);
  }, [brandCoverage, q, showAllBrands]);

  const upcomingLeaves = useMemo(() => {
    return state.leaves
      .filter((lv) => lv.month === state.activeMonth && lv.status === 'Approved')
      .map((lv) => {
        const emp = state.employees.find((e) => e.id === lv.employeeId);
        const conflict = unresolvedConflicts.find(
          (cf) => cf.employeeId === lv.employeeId && cf.month === lv.month
        );
        // Every brand the person owns: leave on a sole-owned second brand needs review too.
        const owned = emp ? primaryBrandsOf(emp) : [];
        const brandNames = owned.length ? owned : emp?.brand ? [emp.brand] : [];
        const isSingle = brandNames.some(
          (name) => state.brands.find((b) => b.name === name)?.staffingModel === 'Single Owner'
        );
        // With a saved roster: what actually happens on the leave days to the
        // processes this person is PRIMARY on. Without one: the earlier estimate.
        const impact = leaveCoverageStatus(activeCoverage, emp, lv.days);
        const status: 'Conflict' | 'Covered' | 'Review' =
          impact === 'gap'
            ? 'Conflict'
            : impact === 'backup' || impact === 'covered'
            ? 'Covered'
            : conflict
            ? conflict.severity === 'Critical'
              ? 'Conflict'
              : 'Review'
            : lv.coveredById || !isSingle
            ? 'Covered'
            : 'Review';
        return { lv, emp, status, conflict, brandLabel: brandNames.join(', '), byBackup: impact === 'backup' };
      })
      .filter(
        ({ emp, brandLabel }) => !q || emp?.name.toLowerCase().includes(q) || brandLabel.toLowerCase().includes(q)
      )
      .sort((a, b) => {
        const minA = Math.min(...a.lv.days);
        const minB = Math.min(...b.lv.days);
        return Math.abs(minA - activeMonthMeta.referenceDay) - Math.abs(minB - activeMonthMeta.referenceDay);
      })
      .slice(0, 3);
  }, [state.leaves, state.activeMonth, state.employees, state.brands, unresolvedConflicts, activeCoverage, q, activeMonthMeta.referenceDay]);

  // SVG chart scale
  const chartMax = Math.max(32, state.employees.length);
  const chartBottom = 155;
  const chartTop = 20;
  const chartHeight = chartBottom - chartTop;

  const scaleY = (val: number) => Math.round((val / chartMax) * chartHeight);

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      {/* Page Header */}
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            Operations Overview
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Live staffing health across {podCount} pods, {totalBrands} D2C brands, and{' '}
            {totalEmployees} operational specialists for {activeMonthMeta.label}.
          </p>
        </div>
        <div className="flex items-center gap-gutter-sm">
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
            <span className="w-2 h-2 rounded-full bg-success" aria-hidden="true" />
            <span>Roster {rosterCompletionPct.toFixed(1)}% Complete</span>
          </span>
        </div>
      </div>

      {/* Primary KPI Grid (5 columns) */}
      <section
        aria-label="Key Performance Indicators"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-gutter-lg items-stretch"
      >
        <button
          type="button"
          onClick={() => setActiveRoute('employees')}
          className="text-left bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-gutter-sm w-full">
            <span className="font-label text-label-md text-on-surface-variant">
              Total Employees
            </span>
            <Users className="w-[18px] h-[18px] text-primary shrink-0" />
          </div>
          <div>
            <p className="font-headline text-display-lg text-on-surface tabular-nums">
              {totalEmployees}
            </p>
            <p className="font-label text-label-md text-success mt-1 tabular-nums">
              {activeCount} Active • {noticeCount} Notice
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('brands')}
          className="text-left bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-gutter-sm w-full">
            <span className="font-label text-label-md text-on-surface-variant">
              Active Brands
            </span>
            <Store className="w-[18px] h-[18px] text-primary shrink-0" />
          </div>
          <div>
            <p className="font-headline text-display-lg text-on-surface tabular-nums">
              {activeBrands}
            </p>
            <p className="font-label text-label-md text-on-surface-variant mt-1 tabular-nums">
              {singleOwnerBrands} Single • {multiStaffBrands} Multi-staff
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('pods')}
          className="text-left bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-gutter-sm w-full">
            <span className="font-label text-label-md text-on-surface-variant">
              Operational Pods
            </span>
            <Boxes className="w-[18px] h-[18px] text-primary shrink-0" />
          </div>
          <div>
            <p className="font-headline text-display-lg text-on-surface tabular-nums">
              {podCount}
            </p>
            <p className="font-label text-label-md text-on-surface-variant mt-1 tabular-nums">
              {processCount} Core Processes
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('monthly-roster')}
          className="text-left bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full hover:border-primary/40 transition-colors cursor-pointer"
        >
          <div className="flex items-center justify-between gap-gutter-sm w-full">
            <span className="font-label text-label-md text-on-surface-variant">
              Working Today
            </span>
            <CheckCircle2 className="w-[18px] h-[18px] text-success shrink-0" />
          </div>
          <div>
            <p className="font-headline text-display-lg text-on-surface tabular-nums">
              {workingToday}
            </p>
            <p className="font-label text-label-md text-on-surface-variant mt-1 tabular-nums">
              {leaveToday} Leave • {woToday} Weekly Off
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveRoute('conflict-center')}
          className={`text-left border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-sm h-full transition-colors cursor-pointer ${
            unresolvedConflicts.length > 0
              ? 'bg-error-container hover:border-error/40'
              : 'bg-success-container hover:border-success/40'
          }`}
        >
          <div className="flex items-center justify-between gap-gutter-sm w-full">
            <span
              className={`font-label text-label-md ${
                unresolvedConflicts.length > 0
                  ? 'text-on-error-container'
                  : 'text-on-success-container'
              }`}
            >
              Unresolved Conflicts
            </span>
            <AlertCircle
              className={`w-[18px] h-[18px] shrink-0 ${
                unresolvedConflicts.length > 0 ? 'text-error' : 'text-success'
              }`}
            />
          </div>
          <div>
            <p
              className={`font-headline text-display-lg tabular-nums ${
                unresolvedConflicts.length > 0
                  ? 'text-on-error-container'
                  : 'text-on-success-container'
              }`}
            >
              {unresolvedConflicts.length}
            </p>
            <p
              className={`font-label text-label-md mt-1 tabular-nums ${
                unresolvedConflicts.length > 0
                  ? 'text-on-error-container'
                  : 'text-on-success-container'
              }`}
            >
              {understaffedBrandCount > 0
                ? `${understaffedBrandCount} Brand${understaffedBrandCount === 1 ? '' : 's'} Understaffed`
                : unresolvedConflicts.length > 0
                ? 'No Brands Understaffed'
                : 'All Brands Covered'}
            </p>
          </div>
        </button>
      </section>

      {/* Charts Row: Weekly Staffing Trend + Pod Distribution */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-stretch">
        {/* Weekly Staffing Trends (8 cols) */}
        <div className="lg:col-span-8 bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg">
          <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
            <div>
              <h2 className="font-title text-title-lg text-on-surface">
                Weekly Staffing &amp; Coverage Trend
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                Scheduled working shifts vs. weekly offs &amp; leaves across {activeMonthMeta.label}
              </p>
            </div>
            <div className="flex items-center gap-gutter-lg">
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-primary" />
                Working
              </span>
              <span className="inline-flex items-center gap-1.5 font-label text-label-sm text-on-surface-variant">
                <span className="w-2.5 h-2.5 rounded-full bg-outline" />
                Off / Leave
              </span>
            </div>
          </div>

          <div className="w-full h-56 relative">
            <svg
              viewBox="0 0 640 200"
              className="w-full h-full overflow-visible"
              role="img"
              aria-label="Weekly staffing trend chart"
            >
              {/* Gridlines */}
              <line x1="36" y1="20" x2="620" y2="20" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="36" y1="65" x2="620" y2="65" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="36" y1="110" x2="620" y2="110" stroke="#E2E8F0" strokeDasharray="3 3" />
              <line x1="36" y1="155" x2="620" y2="155" stroke="#E2E8F0" />

              {/* Y-axis labels */}
              <text x="28" y="24" textAnchor="end" fill="#64748B" fontSize="11" fontFamily="Instrument Sans">
                {chartMax}
              </text>
              <text x="28" y="69" textAnchor="end" fill="#64748B" fontSize="11" fontFamily="Instrument Sans">
                {Math.round(chartMax * 0.75)}
              </text>
              <text x="28" y="114" textAnchor="end" fill="#64748B" fontSize="11" fontFamily="Instrument Sans">
                {Math.round(chartMax * 0.5)}
              </text>
              <text x="28" y="159" textAnchor="end" fill="#64748B" fontSize="11" fontFamily="Instrument Sans">
                0
              </text>

              {weeklyTrend.map((pt, idx) => {
                const xBase = 64 + idx * 80;
                const hWork = Math.max(4, scaleY(pt.working));
                const hOff = Math.max(4, scaleY(pt.offOrLeave));
                const isHovered = hoveredBar === idx;

                return (
                  <g
                    key={pt.day}
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredBar(idx)}
                    onMouseLeave={() => setHoveredBar(null)}
                  >
                    <rect
                      x={xBase - 10}
                      y={chartTop - 6}
                      width="72"
                      height={chartHeight + 30}
                      rx="6"
                      fill={isHovered ? '#F8FAFC' : 'transparent'}
                    />
                    <rect
                      x={xBase}
                      y={chartBottom - hWork}
                      width="28"
                      height={hWork}
                      rx="4"
                      fill={isHovered ? '#004AC6' : '#2563EB'}
                    />
                    <rect
                      x={xBase + 32}
                      y={chartBottom - hOff}
                      width="20"
                      height={hOff}
                      rx="4"
                      fill={isHovered ? '#94A3B8' : '#CBD5E1'}
                    />
                    <text
                      x={xBase + 24}
                      y="178"
                      textAnchor="middle"
                      fill={pt.isCurrentDay || isHovered ? '#0F172A' : '#475569'}
                      fontWeight={pt.isCurrentDay || isHovered ? '600' : '400'}
                      fontSize="12"
                      fontFamily="Instrument Sans"
                    >
                      {pt.label}
                    </text>
                  </g>
                );
              })}
            </svg>

            {hoveredBar !== null && weeklyTrend[hoveredBar] && (
              <div className="pointer-events-none absolute top-0 right-0 bg-sidebar text-on-sidebar px-3 py-2 rounded-md shadow-md font-label text-label-sm tabular-nums">
                <div className="font-semibold">
                  {weeklyTrend[hoveredBar].label}, {activeMonthMeta.shortLabel}{' '}
                  {weeklyTrend[hoveredBar].day}
                </div>
                <div className="text-sidebar-muted mt-0.5">
                  Working: <span className="text-on-sidebar">{weeklyTrend[hoveredBar].working}</span>{' '}
                  · Off/Leave:{' '}
                  <span className="text-on-sidebar">{weeklyTrend[hoveredBar].offOrLeave}</span>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Pod Distribution (4 cols) */}
        <div className="lg:col-span-4 bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-md">
          <div>
            <h2 className="font-title text-title-lg text-on-surface">Pod Distribution</h2>
            <p className="font-body text-body-md text-on-surface-variant">
              {totalEmployees} employees across {podCount} operational pods
            </p>
          </div>

          <div className="flex flex-col gap-gutter-md">
            {podStats.map(({ pod, count, widthPct }) => (
              <button
                key={pod.id}
                type="button"
                onClick={() => setActiveRoute('pods')}
                className="flex flex-col gap-1 text-left group cursor-pointer"
              >
                <div className="flex justify-between font-label text-label-md">
                  <span className="text-on-surface group-hover:text-primary transition-colors">
                    {pod.label ? `${pod.name} (${pod.label})` : pod.name}
                  </span>
                  <span className="text-on-surface-variant tabular-nums">{count}</span>
                </div>
                <div className="w-full h-2 rounded-full bg-surface-container overflow-hidden">
                  <div
                    className="h-2 rounded-full bg-primary-container transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.max(8, widthPct))}%` }}
                  />
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Bottom Grid: Brand Coverage Status + Upcoming Leaves & Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-gutter-xl items-start">
        {/* Brand Coverage Overview Table (7 cols) */}
        <div className="lg:col-span-7 bg-surface border border-outline-variant rounded-md overflow-hidden">
          <div className="px-gutter-xl py-gutter-lg border-b border-outline-variant flex items-center justify-between gap-gutter-md">
            <div>
              <h2 className="font-title text-title-lg text-on-surface">
                Brand Staffing &amp; Coverage Status
              </h2>
              <p className="font-body text-body-md text-on-surface-variant">
                {Math.round((singleOwnerBrands / Math.max(1, totalBrands)) * 100)}% single-resource dedicated owners,{' '}
                {Math.round((multiStaffBrands / Math.max(1, totalBrands)) * 100)}% multi-employee teams
              </p>
            </div>
            <div className="flex items-center gap-gutter-md shrink-0">
              {!q && brandCoverage.length > 5 && (
                <button
                  type="button"
                  onClick={() => setShowAllBrands((s) => !s)}
                  className="font-label text-label-md text-on-surface-variant hover:text-on-surface cursor-pointer whitespace-nowrap"
                >
                  {showAllBrands ? 'Show Top 5' : `Show All (${brandCoverage.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveRoute('monthly-roster')}
                className="font-label text-label-md text-primary hover:underline cursor-pointer whitespace-nowrap"
              >
                Open Roster
              </button>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-low border-b border-outline-variant">
                <tr>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">
                    Brand
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">
                    Model
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">
                    Calendar
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">
                    Staff
                  </th>
                  <th scope="col" className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">
                    Coverage
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant">
                {visibleBrandCoverage.map((row) => (
                  <tr
                    key={row.brand.id}
                    onClick={() => setActiveRoute('brands')}
                    className="hover:bg-surface-container-low transition-colors cursor-pointer"
                  >
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                      {row.brand.name}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {row.brand.staffingModel}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {CALENDAR_MODEL_LABEL[row.brand.calendarModel]}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">
                      {row.staffCount}
                    </td>
                    <td className="px-gutter-lg py-gutter-md whitespace-nowrap">
                      {row.operatingDays === 0 ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-surface-container text-on-surface-variant font-label text-label-sm">
                          {row.source === 'not-generated' ? 'Not generated' : '—'}
                        </span>
                      ) : row.status === 'Gap' ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-error-container text-on-error-container font-label text-label-sm tabular-nums">
                          {row.coveragePct}% (Gap)
                        </span>
                      ) : row.status === 'Warning' ? (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm tabular-nums">
                          {row.coveragePct}% ({row.gapDays} Gap)
                        </span>
                      ) : (
                        <span className="inline-flex px-2.5 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
                          {row.coveragePct}%
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
                {visibleBrandCoverage.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-gutter-lg py-8 text-center font-body text-body-md text-on-surface-variant">
                      No brands match "{globalSearch}".
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Upcoming Leaves & Recent Roster Activity (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-gutter-xl">
          {/* Upcoming Leaves */}
          <div className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-lg text-on-surface">
                Upcoming Approved Leaves
              </h2>
              <button
                type="button"
                onClick={() => setActiveRoute('leave-management')}
                className="font-label text-label-sm text-on-surface-variant hover:text-primary cursor-pointer tabular-nums"
              >
                {activeMonthMeta.shortLabel} {activeMonthMeta.year}
              </button>
            </div>
            <div className="divide-y divide-outline-variant">
              {upcomingLeaves.map(({ lv, emp, status, brandLabel, byBackup }) => (
                <div
                  key={lv.id}
                  onClick={() =>
                    setActiveRoute(status === 'Conflict' ? 'conflict-center' : 'leave-management')
                  }
                  className="py-gutter-sm flex items-center justify-between gap-gutter-sm cursor-pointer hover:bg-surface-container-low -mx-2 px-2 rounded transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-body text-body-md text-on-surface font-medium truncate">
                      {emp?.name || lv.employeeId}{' '}
                      <span className="text-on-surface-variant font-normal">
                        • {brandLabel}
                      </span>
                    </p>
                    <p
                      className={`font-label text-label-sm ${
                        status === 'Conflict'
                          ? 'text-error'
                          : status === 'Review'
                          ? 'text-warning'
                          : 'text-on-surface-variant'
                      }`}
                    >
                      {formatLeaveDates(lv)} •{' '}
                      {status === 'Conflict'
                        ? 'Single-resource impact'
                        : status === 'Covered'
                        ? byBackup
                          ? 'Covered by backup'
                          : 'Covered by team'
                        : 'Pending backup'}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm shrink-0 ${
                      status === 'Conflict'
                        ? 'bg-error-container text-on-error-container'
                        : status === 'Covered'
                        ? 'bg-success-container text-on-success-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {status}
                  </span>
                </div>
              ))}
              {upcomingLeaves.length === 0 && (
                <p className="py-4 font-body text-body-md text-on-surface-variant">
                  No approved leaves recorded for {activeMonthMeta.label}.
                </p>
              )}
            </div>
          </div>

          {/* Recent Roster Activities */}
          <div className="bg-surface-container-low border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md">
            <h2 className="font-title text-title-lg text-on-surface">
              Recent Roster Activity
            </h2>
            <ul className="flex flex-col gap-gutter-sm font-body text-body-md text-on-surface-variant">
              {state.activities.slice(0, 4).map((act) => (
                <li key={act.id} className="flex items-start gap-gutter-sm">
                  {act.icon === 'sparkles' ? (
                    <Sparkles className="w-[16px] h-[16px] text-primary mt-0.5 shrink-0" />
                  ) : act.icon === 'verified' ? (
                    <BadgeCheck className="w-[16px] h-[16px] text-success mt-0.5 shrink-0" />
                  ) : act.icon === 'user' ? (
                    <UserPlus className="w-[16px] h-[16px] text-info mt-0.5 shrink-0" />
                  ) : (
                    <CalendarOff className="w-[16px] h-[16px] text-warning mt-0.5 shrink-0" />
                  )}
                  <span>
                    <strong className="text-on-surface font-medium">{act.highlight}</strong>{' '}
                    {act.detail}
                  </span>
                </li>
              ))}
              {state.activities.length === 0 && (
                <li className="py-2">No roster activity recorded in this browser yet.</li>
              )}
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
};
