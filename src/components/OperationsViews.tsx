import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Download,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { CALENDAR_MODEL_LABEL, MONTH_LIST, MONTHS } from '../data/seedData';
import { CalendarModel, LeaveRequest, MonthKey } from '../types/roster';
import { formatHolidayDate, formatLeaveDates } from '../utils/dates';
import { formatDayRanges } from '../utils/rosterEngine';
import { Modal } from './Modal';

// ------------------------------------------------------------
// LEAVE MANAGEMENT VIEW
// ------------------------------------------------------------
export const LeaveManagementView: React.FC = () => {
  const {
    state,
    globalSearch,
    unresolvedConflicts,
    addLeave,
    updateLeaveStatus,
    setActiveRoute,
    isSaving,
  } = useOps();
  const [statusFilter, setStatusFilter] = useState<'ALL' | LeaveRequest['status']>('ALL');
  const [modalOpen, setModalOpen] = useState(false);

  const [form, setForm] = useState({
    employeeId: state.employees[0]?.id || 'DS-1001',
    month: state.activeMonth as MonthKey,
    startDay: 20,
    endDay: 21,
    type: 'Planned Leave' as LeaveRequest['type'],
    status: 'Approved' as LeaveRequest['status'],
    reason: '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const maxDay = MONTHS[form.month].daysInMonth;
    const s = Math.max(1, Math.min(maxDay, form.startDay));
    const end = Math.max(s, Math.min(maxDay, form.endDay));
    const days: number[] = [];
    for (let d = s; d <= end; d++) days.push(d);

    const saved = await addLeave({
      employeeId: form.employeeId,
      month: form.month,
      days,
      type: form.type,
      status: form.status,
      reason: form.reason.trim() || 'Requested time off',
    });
    if (!saved) return; // keep the form open so the input is not lost
    setModalOpen(false);
    setForm((p) => ({ ...p, reason: '' }));
  };

  const q = globalSearch.trim().toLowerCase();
  const leaves = useMemo(() => {
    return state.leaves.filter((lv) => {
      if (statusFilter !== 'ALL' && lv.status !== statusFilter) return false;
      const emp = state.employees.find((e) => e.id === lv.employeeId);
      if (
        q &&
        !emp?.name.toLowerCase().includes(q) &&
        !emp?.brand.toLowerCase().includes(q) &&
        !lv.reason.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.leaves, state.employees, statusFilter, q]);

  const pendingCount = state.leaves.filter((l) => l.status === 'Pending').length;

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">
            Leave Management
          </h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Approve or reject requests with instant syncing into the monthly roster and conflict detector.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Leave Request</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {(['ALL', 'Pending', 'Approved', 'Rejected'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-gutter-md py-1.5 rounded font-label text-label-md border cursor-pointer transition-colors ${
              statusFilter === tab
                ? 'bg-primary-tint border-primary text-on-primary-tint'
                : 'bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
            }`}
          >
            {tab === 'ALL' ? `All (${state.leaves.length})` : tab === 'Pending' ? `Pending (${pendingCount})` : tab}
          </button>
        ))}
      </div>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Employee</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Dates</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Type</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Reason</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Impact</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Status</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {leaves.map((lv) => {
                const emp = state.employees.find((e) => e.id === lv.employeeId);
                const conflict = unresolvedConflicts.find(
                  (c) => c.employeeId === lv.employeeId && c.month === lv.month
                );
                return (
                  <tr key={lv.id} className="hover:bg-surface-container-low transition-colors">
                    <td className="px-gutter-lg py-gutter-md">
                      <div className="font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                        {emp?.name || lv.employeeId}
                      </div>
                      <div className="font-label text-label-sm text-on-surface-variant">
                        {emp?.pod} · {emp?.brand}
                      </div>
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface tabular-nums whitespace-nowrap">
                      {formatLeaveDates(lv)}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {lv.type}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant max-w-xs truncate">
                      {lv.reason}
                    </td>
                    <td className="px-gutter-lg py-gutter-md whitespace-nowrap">
                      {conflict ? (
                        <button
                          type="button"
                          onClick={() => setActiveRoute('conflict-center')}
                          className="font-label text-label-sm text-error hover:underline cursor-pointer"
                        >
                          Coverage Gap
                        </button>
                      ) : (
                        <span className="font-label text-label-sm text-on-surface-variant">
                          {lv.coveredById ? 'Backup Assigned' : 'Standard'}
                        </span>
                      )}
                    </td>
                    <td className="px-gutter-lg py-gutter-md whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                          lv.status === 'Approved'
                            ? 'bg-success-container text-on-success-container'
                            : lv.status === 'Pending'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {lv.status}
                      </span>
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        {lv.status !== 'Approved' && (
                          <button
                            type="button"
                            onClick={() => updateLeaveStatus(lv.id, 'Approved')}
                            title="Approve leave"
                            className="inline-flex items-center justify-center w-8 h-8 rounded border border-outline-variant text-success hover:bg-success-container cursor-pointer"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                        )}
                        {lv.status !== 'Rejected' && (
                          <button
                            type="button"
                            onClick={() => updateLeaveStatus(lv.id, 'Rejected')}
                            title="Reject leave"
                            className="inline-flex items-center justify-center w-8 h-8 rounded border border-outline-variant text-error hover:bg-error-container cursor-pointer"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {leaves.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-on-surface-variant">
                    {state.leaves.length === 0 ? 'No leave requests recorded yet.' : 'No leave requests match this filter.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={modalOpen}
        title="Add Leave Request"
        subtitle="Approved leaves immediately update the monthly roster and trigger conflict checks."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-md text-on-surface-variant">Employee</span>
              <select
                value={form.employeeId}
                onChange={(e) => setForm({ ...form, employeeId: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} — {emp.brand} ({emp.pod})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Month</span>
              <select
                value={form.month}
                onChange={(e) => setForm({ ...form, month: e.target.value as MonthKey })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {MONTH_LIST.map((m) => (
                  <option key={m} value={m}>
                    {MONTHS[m].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Leave Type</span>
              <select
                value={form.type}
                onChange={(e) =>
                  setForm({ ...form, type: e.target.value as LeaveRequest['type'] })
                }
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                <option value="Planned Leave">Planned Leave</option>
                <option value="Casual Leave">Casual Leave</option>
                <option value="Sick Leave">Sick Leave</option>
                <option value="Emergency">Emergency</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Start Day</span>
              <input
                type="number"
                min={1}
                max={MONTHS[form.month].daysInMonth}
                value={form.startDay}
                onChange={(e) => setForm({ ...form, startDay: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-mono-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">End Day</span>
              <input
                type="number"
                min={1}
                max={MONTHS[form.month].daysInMonth}
                value={form.endDay}
                onChange={(e) => setForm({ ...form, endDay: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-mono-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-md text-on-surface-variant">Status</span>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm({ ...form, status: e.target.value as LeaveRequest['status'] })
                }
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                <option value="Approved">Approved</option>
                <option value="Pending">Pending</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-md text-on-surface-variant">Reason</span>
              <input
                type="text"
                placeholder="e.g. Family travel, personal appointment..."
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              />
            </label>
          </div>
          <div className="flex justify-end gap-gutter-sm pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-gutter-lg py-gutter-sm rounded border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {isSaving ? 'Saving…' : 'Save Leave'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ------------------------------------------------------------
// HOLIDAYS VIEW
// ------------------------------------------------------------
export const HolidaysView: React.FC = () => {
  const { state, addHoliday, deleteHoliday, toggleHolidayModel, isSaving } = useOps();
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState({
    name: '',
    month: state.activeMonth as MonthKey,
    day: 25,
    region: '',
    appliesTo: ['DAILY_EX_HOL', 'MON_SAT_EX_HOL'] as CalendarModel[],
  });

  const models: CalendarModel[] = ['365', 'DAILY_EX_HOL', 'MON_SAT_EX_HOL'];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const saved = await addHoliday({ ...form, name: form.name.trim() });
    if (!saved) return;
    setModalOpen(false);
    setForm((f) => ({ ...f, name: '' }));
  };

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Holidays</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Configure observed holidays and toggle which brand calendar models close automatically.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Holiday</span>
        </button>
      </div>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Holiday</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Date</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Scope</th>
                {models.map((m) => (
                  <th
                    key={m}
                    className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant text-center"
                  >
                    {CALENDAR_MODEL_LABEL[m]}
                  </th>
                ))}
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant text-right">
                  Remove
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {state.holidays.map((hol) => (
                <tr key={hol.id} className="hover:bg-surface-container-low transition-colors">
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                    {hol.name}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface-variant tabular-nums whitespace-nowrap">
                    {formatHolidayDate(hol)}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                    {hol.region || '—'}
                  </td>
                  {models.map((m) => {
                    const active = hol.appliesTo.includes(m);
                    return (
                      <td key={m} className="px-gutter-lg py-gutter-md text-center">
                        <button
                          type="button"
                          onClick={() => toggleHolidayModel(hol.id, m)}
                          className={`px-2.5 py-0.5 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                            active
                              ? 'bg-purple-container text-on-purple-container'
                              : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                          }`}
                        >
                          {active ? 'Holiday' : 'Open'}
                        </button>
                      </td>
                    );
                  })}
                  <td className="px-gutter-lg py-gutter-md text-right">
                    <button
                      type="button"
                      onClick={() => deleteHoliday(hol.id)}
                      aria-label={`Delete ${hol.name}`}
                      className="inline-flex items-center justify-center w-8 h-8 rounded border border-outline-variant text-on-surface-variant hover:text-error hover:border-error/40 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              ))}
              {state.holidays.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-on-surface-variant">
                    No holidays recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal open={modalOpen} title="Add Public Holiday" onClose={() => setModalOpen(false)}>
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Holiday Name</span>
            <input
              type="text"
              required
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
            />
          </label>
          <div className="grid grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Month</span>
              <select
                value={form.month}
                onChange={(e) => setForm({ ...form, month: e.target.value as MonthKey })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {MONTH_LIST.map((m) => (
                  <option key={m} value={m}>
                    {MONTHS[m].label}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Day</span>
              <input
                type="number"
                min={1}
                max={MONTHS[form.month].daysInMonth}
                value={form.day}
                onChange={(e) => setForm({ ...form, day: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-mono-sm text-on-surface"
              />
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Region</span>
            <input
              type="text"
              value={form.region}
              placeholder="Not stored in the database yet"
              onChange={(e) => setForm({ ...form, region: e.target.value })}
              disabled
              title="Holiday regions are not stored in the database yet"
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface disabled:opacity-60"
            />
          </label>
          <div className="flex justify-end gap-gutter-sm pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-gutter-lg py-gutter-sm rounded border border-outline-variant text-on-surface font-label text-label-md cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {isSaving ? 'Saving…' : 'Save Holiday'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ------------------------------------------------------------
// COVERAGE RULES VIEW
// ------------------------------------------------------------
export const CoverageRulesView: React.FC = () => {
  const { state, toggleRule, updateRuleThreshold, regenerateRoster, setActiveRoute } = useOps();

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Coverage Rules</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Engine policies evaluated whenever generating or validating monthly rosters.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            regenerateRoster();
            setActiveRoute('monthly-roster');
          }}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary cursor-pointer"
        >
          <Sparkles className="w-4 h-4" />
          <span>Re-run Smart Engine</span>
        </button>
      </div>

      <section className="flex flex-col gap-gutter-md">
        {state.rules.map((rule) => (
          <div
            key={rule.id}
            className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-lg"
          >
            <div className="max-w-2xl">
              <div className="flex items-center gap-gutter-sm">
                <h2 className="font-title text-title-lg text-on-surface">{rule.name}</h2>
                <span className="font-label text-label-sm text-on-surface-variant">
                  · {rule.category}
                </span>
              </div>
              <p className="font-body text-body-md text-on-surface-variant mt-1">
                {rule.description}
              </p>
            </div>

            <div className="flex items-center gap-gutter-lg shrink-0">
              {rule.thresholdLabel && typeof rule.thresholdValue === 'number' && (
                <label className="flex items-center gap-2 font-label text-label-sm text-on-surface-variant">
                  <span>{rule.thresholdLabel}</span>
                  <input
                    type="number"
                    value={rule.thresholdValue}
                    onChange={(e) => updateRuleThreshold(rule.id, Number(e.target.value))}
                    className="w-16 px-2 py-1 rounded border border-outline-variant bg-surface-container-low font-mono text-mono-sm text-on-surface text-right"
                  />
                </label>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={rule.enabled}
                onClick={() => toggleRule(rule.id)}
                className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer ${
                  rule.enabled ? 'bg-primary-container' : 'bg-outline-variant'
                }`}
              >
                <span
                  className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                    rule.enabled ? 'translate-x-6' : 'translate-x-1'
                  }`}
                />
              </button>
            </div>
          </div>
        ))}
      </section>
    </div>
  );
};

// ------------------------------------------------------------
// CONFLICT CENTER VIEW
// ------------------------------------------------------------
export const ConflictCenterView: React.FC = () => {
  const {
    activeMonthMeta,
    conflicts,
    unresolvedConflicts,
    assignSuggestedBackup,
    resolveConflict,
    setActiveRoute,
  } = useOps();
  const [filter, setFilter] = useState<'open' | 'all'>('open');

  const visible = filter === 'open' ? unresolvedConflicts : conflicts;

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Conflict Center</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            {unresolvedConflicts.length} unresolved coverage conflict
            {unresolvedConflicts.length === 1 ? '' : 's'} flagged for {activeMonthMeta.label}.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setFilter('open')}
            className={`px-gutter-md py-1.5 rounded border font-label text-label-md cursor-pointer ${
              filter === 'open'
                ? 'bg-primary-tint border-primary text-on-primary-tint'
                : 'bg-surface border-outline-variant text-on-surface-variant'
            }`}
          >
            Open ({unresolvedConflicts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilter('all')}
            className={`px-gutter-md py-1.5 rounded border font-label text-label-md cursor-pointer ${
              filter === 'all'
                ? 'bg-primary-tint border-primary text-on-primary-tint'
                : 'bg-surface border-outline-variant text-on-surface-variant'
            }`}
          >
            All ({conflicts.length})
          </button>
        </div>
      </div>

      {visible.length === 0 ? (
        <div className="bg-success-container border border-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
          <CheckCircle2 className="w-8 h-8 text-success" />
          <h2 className="font-title text-title-lg text-on-success-container">
            No Open Conflicts in {activeMonthMeta.label}
          </h2>
          <p className="font-body text-body-md text-on-success-container max-w-md">
            Every brand has verified staffing coverage across scheduled shifts, leaves, and holidays.
          </p>
          <button
            type="button"
            onClick={() => setActiveRoute('monthly-roster')}
            className="mt-2 px-gutter-lg py-gutter-sm rounded bg-success text-on-success font-label text-label-md cursor-pointer"
          >
            Open Monthly Roster
          </button>
        </div>
      ) : (
        <section className="flex flex-col gap-gutter-md">
          {visible.map((cf) => (
            <article
              key={cf.id}
              className={`border border-outline-variant rounded-md p-gutter-xl flex flex-wrap items-center justify-between gap-gutter-lg ${
                cf.resolved ? 'bg-surface-container-low opacity-75' : 'bg-surface'
              }`}
            >
              <div className="flex items-start gap-gutter-md max-w-2xl">
                {cf.resolved ? (
                  <CheckCircle2 className="w-5 h-5 text-success mt-0.5 shrink-0" />
                ) : (
                  <AlertTriangle
                    className={`w-5 h-5 mt-0.5 shrink-0 ${
                      cf.severity === 'Critical' ? 'text-error' : 'text-warning'
                    }`}
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-title text-title-lg text-on-surface">{cf.brandName}</h2>
                    <span
                      className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                        cf.resolved
                          ? 'bg-success-container text-on-success-container'
                          : cf.severity === 'Critical'
                          ? 'bg-error-container text-on-error-container'
                          : 'bg-warning-container text-on-warning-container'
                      }`}
                    >
                      {cf.resolved ? 'Resolved' : cf.severity}
                    </span>
                    <span className="font-label text-label-sm text-on-surface-variant">
                      {cf.pod} · {cf.type}
                    </span>
                  </div>
                  <p className="font-body text-body-md text-on-surface-variant mt-1">
                    {cf.reason}
                  </p>
                  <p className="font-label text-label-sm text-on-surface mt-2">
                    Suggested backup:{' '}
                    <strong className="font-semibold">
                      {cf.suggestedBackupName} ({cf.suggestedBackupPod})
                    </strong>{' '}
                    · Impacted dates: {formatDayRanges(cf.month, cf.days)}
                  </p>
                </div>
              </div>

              {!cf.resolved && (
                <div className="flex items-center gap-gutter-sm shrink-0">
                  <button
                    type="button"
                    onClick={() => resolveConflict(cf.id)}
                    className="px-gutter-md py-gutter-sm rounded border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low cursor-pointer"
                  >
                    Dismiss
                  </button>
                  <button
                    type="button"
                    onClick={() => assignSuggestedBackup(cf)}
                    className="px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md hover:bg-primary cursor-pointer"
                  >
                    Assign Suggested Backup
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>
      )}
    </div>
  );
};

// ------------------------------------------------------------
// REPORTS VIEW
// ------------------------------------------------------------
export const ReportsView: React.FC = () => {
  const { state, activeMonthMeta, activeRoster, brandCoverage, summary, exportActiveCsv } = useOps();

  const podUtilization = state.pods.map((pod) => {
    const members = state.employees.filter((e) => e.pod === pod.name);
    let working = 0;
    let wo = 0;
    let leave = 0;
    members.forEach((emp) => {
      (activeRoster.matrix[emp.id] || []).forEach((c) => {
        if (c === 'W') working++;
        else if (c === 'WO') wo++;
        else if (c === 'L') leave++;
      });
    });
    const total = Math.max(1, working + wo + leave);
    return {
      pod,
      headcount: members.length,
      working,
      wo,
      leave,
      utilPct: Math.round((working / total) * 1000) / 10,
    };
  });

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Reports</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Utilization, workload balance, and SLA compliance summary for {activeMonthMeta.label}.
          </p>
        </div>
        <button
          type="button"
          onClick={exportActiveCsv}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Export Roster CSV</span>
        </button>
      </div>

      <section className="grid grid-cols-2 lg:grid-cols-4 gap-gutter-lg">
        <div className="bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg">
          <span className="font-label text-label-md text-on-surface-variant">Total Scheduled Shifts</span>
          <p className="font-headline text-display-lg text-on-surface tabular-nums mt-1">{summary.totalShifts}</p>
        </div>
        <div className="bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg">
          <span className="font-label text-label-md text-on-surface-variant">Weekly Offs Assigned</span>
          <p className="font-headline text-display-lg text-on-surface tabular-nums mt-1">{summary.totalWO}</p>
        </div>
        <div className="bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg">
          <span className="font-label text-label-md text-on-surface-variant">Leave Days</span>
          <p className="font-headline text-display-lg text-error tabular-nums mt-1">{summary.totalLeaves}</p>
        </div>
        <div className="bg-surface-container-low border border-outline-variant rounded-md p-gutter-lg">
          <span className="font-label text-label-md text-on-surface-variant">Holiday &amp; Comp Off</span>
          <p className="font-headline text-display-lg text-purple tabular-nums mt-1">
            {summary.totalHolidays + summary.totalCompOff}
          </p>
        </div>
      </section>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="px-gutter-xl py-gutter-lg border-b border-outline-variant">
          <h2 className="font-title text-title-lg text-on-surface">Pod Utilization Breakdown</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Pod</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Headcount</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Working Shifts</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Weekly Offs</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Leaves</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Utilization</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {podUtilization.map((row) => (
                <tr key={row.pod.id} className="hover:bg-surface-container-low">
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface font-medium">
                    {row.pod.name} ({row.pod.label})
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">{row.headcount}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">{row.working}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface-variant tabular-nums">{row.wo}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-error tabular-nums">{row.leave}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-primary tabular-nums">{row.utilPct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="px-gutter-xl py-gutter-lg border-b border-outline-variant">
          <h2 className="font-title text-title-lg text-on-surface">Brand SLA Coverage Report</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Brand</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">SLA Target</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Actual Coverage</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Gap Days</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {brandCoverage.map((r) => (
                <tr key={r.brand.id} className="hover:bg-surface-container-low">
                  <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface font-medium">{r.brand.name}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface-variant tabular-nums">{r.brand.slaTarget === null ? '—' : `${r.brand.slaTarget}%`}</td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">
                    {r.source === 'not-generated' ? 'Not generated' : r.operatingDays === 0 ? '—' : `${r.coveragePct}%`}
                  </td>
                  <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">
                    {r.operatingDays === 0 ? '—' : r.gapDays}
                  </td>
                  <td className="px-gutter-lg py-gutter-md">
                    <span
                      className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                        r.brand.slaTarget === null || r.operatingDays === 0
                          ? 'bg-surface-container text-on-surface-variant'
                          : r.coveragePct >= r.brand.slaTarget
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-error-container text-on-error-container'
                      }`}
                    >
                      {r.brand.slaTarget === null
                        ? 'No SLA set'
                        : r.operatingDays === 0
                        ? '—'
                        : r.coveragePct >= r.brand.slaTarget
                        ? 'SLA Met'
                        : 'Below SLA'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

// ------------------------------------------------------------
// SETTINGS VIEW
// ------------------------------------------------------------
export const SettingsView: React.FC = () => {
  const { state, updateSettings, resetDemoData } = useOps();
  const [form, setForm] = useState(state.settings);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    updateSettings(form);
  };

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-3xl w-full">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Settings</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-1">
          Workspace profile, export preferences, and demo dataset controls.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Organization Name</span>
            <input
              type="text"
              value={form.organizationName}
              onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Default Roster Month</span>
            <select
              value={form.defaultMonth}
              onChange={(e) => setForm({ ...form, defaultMonth: e.target.value as MonthKey })}
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
            >
              {MONTH_LIST.map((m) => (
                <option key={m} value={m}>
                  {MONTHS[m].label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Operations Manager</span>
            <input
              type="text"
              value={form.managerName}
              onChange={(e) => setForm({ ...form, managerName: e.target.value })}
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-md text-on-surface-variant">Title / Role</span>
            <input
              type="text"
              value={form.managerRole}
              onChange={(e) => setForm({ ...form, managerRole: e.target.value })}
              className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
            />
          </label>
        </div>

        <div className="border-t border-outline-variant pt-gutter-md flex flex-col gap-gutter-sm">
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="font-body text-body-md text-on-surface">
              Include assigned processes column in CSV exports
            </span>
            <input
              type="checkbox"
              checked={form.includeProcessesInCsv}
              onChange={(e) => setForm({ ...form, includeProcessesInCsv: e.target.checked })}
              className="w-4 h-4 accent-primary cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="font-body text-body-md text-on-surface">
              Automatically validate conflicts on manual cell overrides
            </span>
            <input
              type="checkbox"
              checked={form.autoValidateOnOverride}
              onChange={(e) => setForm({ ...form, autoValidateOnOverride: e.target.checked })}
              className="w-4 h-4 accent-primary cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <span className="font-body text-body-md text-on-surface">
              Alert on single-owner leave conflicts
            </span>
            <input
              type="checkbox"
              checked={form.notifyOnConflict}
              onChange={(e) => setForm({ ...form, notifyOnConflict: e.target.checked })}
              className="w-4 h-4 accent-primary cursor-pointer"
            />
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-gutter-md pt-gutter-sm border-t border-outline-variant">
          <button
            type="button"
            onClick={resetDemoData}
            className="inline-flex items-center gap-gutter-sm px-gutter-md py-gutter-sm rounded border border-outline-variant text-on-surface-variant hover:text-error hover:border-error/40 font-label text-label-md cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Local Roster Data</span>
          </button>

          <button
            type="submit"
            className="px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md hover:bg-primary cursor-pointer"
          >
            Save Preferences
          </button>
        </div>
      </form>
    </div>
  );
};
