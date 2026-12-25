import React, { useMemo, useState } from 'react';
import { Pencil, Plus, ShieldCheck, Store, Users } from 'lucide-react';
import { useOps } from '../context/OpsContext';
import { CALENDAR_MODEL_LABEL, DAY_NAMES } from '../data/seedData';
import {
  Brand,
  CalendarModel,
  Employee,
  EmployeeStatus,
  ProcessCode,
  StaffingModel,
} from '../types/roster';
import { Modal } from './Modal';
import { primaryBrandsForProcess } from '../utils/rosterEngine';

const ALL_PROCESSES: ProcessCode[] = ['CS', 'ACC', 'NDR', 'Retention', 'Order Mgmt'];

// ------------------------------------------------------------
// EMPLOYEES DIRECTORY
// ------------------------------------------------------------
export const EmployeesView: React.FC = () => {
  const { state, globalSearch, activeRoster, addEmployee, updateEmployee, isSaving } = useOps();
  const [podFilter, setPodFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | EmployeeStatus>('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Employee | null>(null);

  const [form, setForm] = useState({
    name: '',
    role: 'Ops Associate',
    pod: state.pods[0]?.name || 'Pod Alpha',
    brand: state.brands[0]?.name || 'GlowCraft D2C',
    processes: ['CS'] as ProcessCode[],
    prefOff: 0,
    model: '365' as CalendarModel,
    status: 'Active' as EmployeeStatus,
    isPrimaryOwner: false,
    email: '',
    backupForBrand: '',
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      role: 'Ops Associate',
      pod: state.pods[0]?.name || 'Pod Alpha',
      brand: state.brands[0]?.name || 'GlowCraft D2C',
      processes: ['CS'],
      prefOff: 0,
      model: '365',
      status: 'Active',
      isPrimaryOwner: false,
      email: '',
      backupForBrand: '',
    });
    setModalOpen(true);
  };

  const openEdit = (emp: Employee) => {
    setEditing(emp);
    setForm({
      name: emp.name,
      role: emp.role,
      pod: emp.pod,
      brand: emp.brand,
      processes: emp.processes,
      prefOff: emp.prefOff,
      model: emp.model,
      status: emp.status,
      isPrimaryOwner: emp.isPrimaryOwner,
      email: emp.email,
      backupForBrand: emp.backupForBrand || '',
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const payload = {
      ...form,
      name: form.name.trim(),
      email:
        form.email.trim() ||
        `${form.name.trim().toLowerCase().replace(/\s+/g, '.')}@datastraw.ops`,
      backupForBrand: form.backupForBrand || undefined,
    };
    // Keep the form open (with what was typed) if the save fails.
    const saved = editing
      ? await updateEmployee({ ...editing, ...payload })
      : await addEmployee(payload);
    if (saved) setModalOpen(false);
  };

  const toggleProcess = (code: ProcessCode) => {
    setForm((prev) => {
      const has = prev.processes.includes(code);
      if (has && prev.processes.length === 1) return prev;
      return {
        ...prev,
        processes: has
          ? prev.processes.filter((p) => p !== code)
          : [...prev.processes, code],
      };
    });
  };

  const filtered = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    return state.employees.filter((emp) => {
      if (podFilter !== 'ALL' && emp.pod !== podFilter) return false;
      if (statusFilter !== 'ALL' && emp.status !== statusFilter) return false;
      if (
        q &&
        !emp.name.toLowerCase().includes(q) &&
        !emp.id.toLowerCase().includes(q) &&
        !emp.brand.toLowerCase().includes(q) &&
        !emp.pod.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [state.employees, podFilter, statusFilter, globalSearch]);

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Employees</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Directory of {state.employees.length} operational specialists, weekly off preferences, and brand allocations.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Employee</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-gutter-md">
        <select
          value={podFilter}
          onChange={(e) => setPodFilter(e.target.value)}
          className="px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface cursor-pointer"
        >
          <option value="ALL">All Pods ({state.pods.length})</option>
          {state.pods.map((p) => (
            <option key={p.id} value={p.name}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'ALL' | EmployeeStatus)}
          className="px-gutter-md py-gutter-xs rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface cursor-pointer"
        >
          <option value="ALL">All Statuses</option>
          <option value="Active">Active</option>
          <option value="Notice">Notice</option>
          <option value="Inactive">Inactive</option>
        </select>

        <span className="ml-auto font-label text-label-md text-on-surface-variant tabular-nums">
          {filtered.length} specialist{filtered.length === 1 ? '' : 's'}
        </span>
      </div>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Employee</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Pod</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Primary Brand</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Processes</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Pref. Off</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Shifts</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Status</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {filtered.map((emp) => {
                const shiftCount = (activeRoster.matrix[emp.id] || []).filter((c) => c === 'W').length;
                return (
                  <tr key={emp.id} className="hover:bg-surface-container-low transition-colors">
                    <td className="px-gutter-lg py-gutter-md">
                      <div className="font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                        {emp.name}{' '}
                        <span className="font-mono text-mono-sm text-outline font-normal">{emp.id}</span>
                      </div>
                      <div className="font-label text-label-sm text-on-surface-variant">
                        {emp.role}
                        {emp.isPrimaryOwner ? ' · Primary Owner' : ''}
                      </div>
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {emp.pod}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface whitespace-nowrap">
                      {emp.brand}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-label text-label-sm text-on-surface-variant whitespace-nowrap">
                      {emp.processes.join(' · ')}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-body text-body-md text-on-surface-variant whitespace-nowrap">
                      {DAY_NAMES[emp.prefOff] ?? 'Not set'}
                    </td>
                    <td className="px-gutter-lg py-gutter-md font-mono text-mono-sm text-on-surface tabular-nums">
                      {shiftCount}
                    </td>
                    <td className="px-gutter-lg py-gutter-md whitespace-nowrap">
                      <span
                        className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                          emp.status === 'Active'
                            ? 'bg-success-container text-on-success-container'
                            : emp.status === 'Notice'
                            ? 'bg-warning-container text-on-warning-container'
                            : 'bg-surface-container text-on-surface-variant'
                        }`}
                      >
                        {emp.status}
                      </span>
                    </td>
                    <td className="px-gutter-lg py-gutter-md text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(emp)}
                        aria-label={`Edit ${emp.name}`}
                        className="inline-flex items-center justify-center w-8 h-8 rounded border border-outline-variant text-on-surface-variant hover:bg-surface-container hover:text-on-surface cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-gutter-lg py-gutter-xl text-center font-body text-body-md text-on-surface-variant">
                    {state.employees.length === 0 ? 'No employees recorded yet.' : 'No employees match the current filters.'}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.name}` : 'Add New Employee'}
        subtitle="Changes automatically sync with the roster generator and brand directory."
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-lg">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Full Name</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Role</span>
              <input
                type="text"
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Pod</span>
              <select
                value={form.pod}
                onChange={(e) => setForm({ ...form, pod: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {state.pods.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Primary Brand</span>
              <select
                value={form.brand}
                onChange={(e) => setForm({ ...form, brand: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {state.brands.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Preferred Weekly Off</span>
              <select
                value={form.prefOff}
                onChange={(e) => setForm({ ...form, prefOff: Number(e.target.value) })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {form.prefOff < 0 && <option value={-1}>Not set</option>}
                {DAY_NAMES.map((day, idx) => (
                  <option key={day} value={idx}>
                    {day}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Calendar Model</span>
              <select
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value as CalendarModel })}
                disabled
                title="Follows the calendar of the employee's brand processes"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface disabled:opacity-60"
              >
                <option value="365">365-Day</option>
                <option value="DAILY_EX_HOL">Daily ex. Hol</option>
                <option value="MON_SAT_EX_HOL">Sun &amp; Hol Off</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Status</span>
              <select
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value as EmployeeStatus })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                <option value="Active">Active</option>
                <option value="Notice">Notice</option>
                <option value="Inactive">Inactive</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Backup For Brand</span>
              <select
                value={form.backupForBrand}
                onChange={(e) => setForm({ ...form, backupForBrand: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                <option value="">None</option>
                {state.brands.map((b) => (
                  <option key={b.id} value={b.name}>
                    {b.name}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-col gap-2">
            <span className="font-label text-label-md text-on-surface-variant">Assigned Processes</span>
            <div className="flex flex-wrap gap-2">
              {ALL_PROCESSES.map((code) => {
                const active = form.processes.includes(code);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleProcess(code)}
                    className={`px-3 py-1.5 rounded border font-label text-label-sm cursor-pointer transition-colors ${
                      active
                        ? 'bg-primary-tint border-primary text-on-primary-tint'
                        : 'bg-surface border-outline-variant text-on-surface-variant hover:bg-surface-container-low'
                    }`}
                  >
                    {code}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-gutter-sm pt-2">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-gutter-lg py-gutter-sm rounded border border-outline-variant text-on-surface font-label text-label-md hover:bg-surface-container-low cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md hover:bg-primary cursor-pointer disabled:opacity-60 disabled:cursor-wait"
            >
              {isSaving ? 'Saving…' : editing ? 'Save Changes' : 'Add Employee'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ------------------------------------------------------------
// BRANDS VIEW
// ------------------------------------------------------------
export const BrandsView: React.FC = () => {
  const { state, brandCoverage, globalSearch, addBrand, updateBrand, isSaving } = useOps();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Brand | null>(null);
  const [form, setForm] = useState({
    name: '',
    pod: state.pods[0]?.name || 'Pod Alpha',
    staffingModel: 'Single Owner' as StaffingModel,
    calendarModel: '365' as CalendarModel,
    primaryOwnerId: '',
    slaTarget: null as number | null,
    minDailyStaff: 1,
    category: '',
  });

  const openAdd = () => {
    setEditing(null);
    setForm({
      name: '',
      pod: state.pods[0]?.name || 'Pod Alpha',
      staffingModel: 'Single Owner',
      calendarModel: '365',
      primaryOwnerId: '',
      slaTarget: null,
      minDailyStaff: 1,
      category: '',
    });
    setModalOpen(true);
  };

  const openEdit = (brand: Brand) => {
    setEditing(brand);
    setForm({
      name: brand.name,
      pod: brand.pod,
      staffingModel: brand.staffingModel,
      calendarModel: brand.calendarModel,
      primaryOwnerId: brand.primaryOwnerId,
      slaTarget: brand.slaTarget,
      minDailyStaff: brand.minDailyStaff,
      category: brand.category,
    });
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) return;
    const saved = editing
      ? await updateBrand({ ...editing, ...form, name: form.name.trim() })
      : await addBrand({ ...form, name: form.name.trim() });
    if (saved) setModalOpen(false);
  };

  const q = globalSearch.trim().toLowerCase();
  const rows = brandCoverage.filter(
    (r) =>
      !q ||
      r.brand.name.toLowerCase().includes(q) ||
      r.brand.pod.toLowerCase().includes(q) ||
      r.brand.category.toLowerCase().includes(q)
  );

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div className="flex flex-wrap items-end justify-between gap-gutter-md">
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">Brands</h1>
          <p className="font-body text-body-md text-on-surface-variant mt-1">
            Staffing models, operating calendars, SLA targets, and dedicated owners across {state.brands.length} D2C brands.
          </p>
        </div>
        <button
          type="button"
          onClick={openAdd}
          className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-lg hover:bg-primary transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Add Brand</span>
        </button>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-lg items-stretch">
        {rows.map(({ brand, staffCount, coveragePct, gapDays, status, operatingDays, source }) => {
          const owner = state.employees.find((e) => e.id === brand.primaryOwnerId);
          return (
            <article
              key={brand.id}
              className="bg-surface border border-outline-variant rounded-md p-gutter-lg flex flex-col justify-between gap-gutter-md"
            >
              <div className="flex items-start justify-between gap-gutter-sm">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">{brand.name}</h2>
                  <p className="font-label text-label-sm text-on-surface-variant mt-0.5">
                    {brand.category} · {brand.pod}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => openEdit(brand)}
                  aria-label={`Edit ${brand.name}`}
                  className="w-8 h-8 rounded border border-outline-variant flex items-center justify-center text-on-surface-variant hover:bg-surface-container-low cursor-pointer shrink-0"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-2 gap-gutter-sm pt-2 border-t border-outline-variant">
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Staffing Model</p>
                  <p className="font-body text-body-md text-on-surface font-medium">{brand.staffingModel}</p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Calendar</p>
                  <p className="font-body text-body-md text-on-surface font-medium">
                    {CALENDAR_MODEL_LABEL[brand.calendarModel]}
                  </p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Primary Owner</p>
                  <p className="font-body text-body-md text-on-surface">{owner?.name || 'Unassigned'}</p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Team Size</p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {staffCount} · min {brand.minDailyStaff}/day
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-outline-variant">
                <span className="font-label text-label-sm text-on-surface-variant tabular-nums">
                  SLA Target {brand.slaTarget === null ? '—' : `${brand.slaTarget}%`}
                </span>
                <span
                  className={`inline-flex px-2.5 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                    operatingDays === 0
                      ? 'bg-surface-container text-on-surface-variant'
                      : status === 'Gap'
                      ? 'bg-error-container text-on-error-container'
                      : status === 'Warning'
                      ? 'bg-warning-container text-on-warning-container'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {source === 'not-generated'
                    ? 'Not generated'
                    : operatingDays === 0
                    ? '—'
                    : `${coveragePct}% ${gapDays > 0 ? `(${gapDays} Gap)` : 'Covered'}`}
                </span>
              </div>
            </article>
          );
        })}
      </section>

      <Modal
        open={modalOpen}
        title={editing ? `Edit ${editing.name}` : 'Add D2C Brand'}
        onClose={() => setModalOpen(false)}
      >
        <form onSubmit={handleSubmit} className="flex flex-col gap-gutter-md">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-md">
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-md text-on-surface-variant">Brand Name</span>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Category</span>
              <input
                type="text"
                value={form.category}
                onChange={(e) => setForm({ ...form, category: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Pod</span>
              <select
                value={form.pod}
                onChange={(e) => setForm({ ...form, pod: e.target.value })}
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
              >
                {state.pods.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Staffing Model</span>
              <select
                value={form.staffingModel}
                onChange={(e) =>
                  setForm({ ...form, staffingModel: e.target.value as StaffingModel })
                }
                disabled
                title="Derived from the brand processes and assignments stored in the database"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface disabled:opacity-60"
              >
                <option value="Single Owner">Single Owner</option>
                <option value="Multi-Staff">Multi-Staff</option>
                <option value="Unstaffed">Unstaffed</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Operating Calendar</span>
              <select
                value={form.calendarModel}
                onChange={(e) =>
                  setForm({ ...form, calendarModel: e.target.value as CalendarModel })
                }
                title="Applied to every process of this brand"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface disabled:opacity-60"
              >
                <option value="365">365-Day</option>
                <option value="DAILY_EX_HOL">Daily ex. Hol</option>
                <option value="MON_SAT_EX_HOL">Sun &amp; Hol Off</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Min Daily Staff</span>
              <input
                type="number"
                min={1}
                max={20}
                value={form.minDailyStaff}
                onChange={(e) => setForm({ ...form, minDailyStaff: Math.max(1, Math.min(20, Number(e.target.value) || 1)) })}
                title="Applied to every process of this brand"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-mono-sm text-on-surface"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">Primary Owner</span>
              <select
                value={form.primaryOwnerId}
                onChange={(e) => setForm({ ...form, primaryOwnerId: e.target.value })}
                disabled
                title="Derived from the brand processes and assignments stored in the database"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface disabled:opacity-60"
              >
                <option value="">Unassigned</option>
                {state.employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    {emp.name} ({emp.pod})
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-md text-on-surface-variant">SLA Target (%)</span>
              <input
                type="number"
                min={80}
                max={100}
                value={form.slaTarget ?? ''}
                placeholder="Not stored yet"
                onChange={(e) => setForm({ ...form, slaTarget: Number(e.target.value) })}
                disabled
                title="SLA targets are not stored in the database yet"
                className="px-3 py-2 rounded border border-outline-variant bg-surface font-mono text-mono-sm text-on-surface disabled:opacity-60"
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
              {isSaving ? 'Saving…' : editing ? 'Save Brand' : 'Add Brand'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

// ------------------------------------------------------------
// PROCESSES VIEW
// ------------------------------------------------------------
export const ProcessesView: React.FC = () => {
  const { state, setActiveRoute } = useOps();
  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Processes</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-1">
          Core D2C operational queues, SLA response targets, and certified specialist coverage.
        </p>
      </div>

      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-gutter-lg items-stretch">
        {state.processes.map((proc) => {
          const specialists = state.employees.filter((e) => e.processes.includes(proc.code));
          // Brands with an active PRIMARY on this process (two-brand owners count for both).
          const coveredBrands = new Set(
            specialists.filter((e) => e.status !== 'Inactive').flatMap((e) => primaryBrandsForProcess(e, proc.code)),
          ).size;
          return (
            <article
              key={proc.code}
              className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col justify-between gap-gutter-md"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-mono-sm text-primary font-semibold">
                    {proc.code}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                      proc.priority === 'Critical'
                        ? 'bg-error-container text-on-error-container'
                        : proc.priority === 'High'
                        ? 'bg-warning-container text-on-warning-container'
                        : 'bg-info-container text-on-info-container'
                    }`}
                  >
                    {proc.priority}
                  </span>
                </div>
                <h2 className="font-title text-title-lg text-on-surface mt-2">{proc.name}</h2>
                <p className="font-body text-body-md text-on-surface-variant mt-1">
                  {proc.description}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-outline-variant">
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">SLA</p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {proc.slaResponseTime || '—'}
                  </p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Staff</p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {specialists.length}
                  </p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Brands</p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {coveredBrands}/{state.brands.length}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveRoute('monthly-roster')}
                className="text-left font-label text-label-md text-primary hover:underline cursor-pointer"
              >
                View {proc.code} schedule in roster
              </button>
            </article>
          );
        })}
      </section>
    </div>
  );
};

// ------------------------------------------------------------
// OPERATIONAL PODS VIEW
// ------------------------------------------------------------
export const PodsView: React.FC = () => {
  const { state, unresolvedConflicts } = useOps();
  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Operational Pods</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-1">
          Cross-functional teams grouping D2C brands by vertical for resilient backup coverage.
        </p>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-2 gap-gutter-xl">
        {state.pods.map((pod) => {
          const members = state.employees.filter((e) => e.pod === pod.name);
          const podBrands = state.brands.filter((b) => b.pod === pod.name);
          const lead = state.employees.find((e) => e.id === pod.leadId);
          const podConflicts = unresolvedConflicts.filter((c) => c.pod === pod.name).length;

          return (
            <article
              key={pod.id}
              className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-lg"
            >
              <div className="flex items-start justify-between gap-gutter-md">
                <div>
                  <h2 className="font-title text-title-lg text-on-surface">
                    {pod.label ? `${pod.name} — ${pod.label}` : pod.name}
                  </h2>
                  <p className="font-body text-body-md text-on-surface-variant mt-0.5">
                    {pod.focus}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full font-label text-label-sm shrink-0 tabular-nums ${
                    podConflicts > 0
                      ? 'bg-error-container text-on-error-container'
                      : 'bg-success-container text-on-success-container'
                  }`}
                >
                  {podConflicts > 0 ? `${podConflicts} Conflict${podConflicts > 1 ? 's' : ''}` : 'Healthy'}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-gutter-md bg-surface-container-low rounded p-gutter-md">
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant">Pod Lead</p>
                  <p className="font-body text-body-md text-on-surface font-medium truncate">
                    {lead?.name || 'Unassigned'}
                  </p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" /> Headcount
                  </p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {members.length} / {pod.targetHeadcount ?? '—'}
                  </p>
                </div>
                <div>
                  <p className="font-label text-label-sm text-on-surface-variant flex items-center gap-1">
                    <Store className="w-3.5 h-3.5" /> Brands
                  </p>
                  <p className="font-mono text-mono-sm text-on-surface tabular-nums">
                    {podBrands.length}
                  </p>
                </div>
              </div>

              <div className="divide-y divide-outline-variant">
                {members.map((m) => (
                  <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-body text-body-md text-on-surface font-medium">
                        {m.name}
                      </span>{' '}
                      <span className="font-label text-label-sm text-on-surface-variant">
                        · {m.brand}
                      </span>
                    </div>
                    <span className="font-label text-label-sm text-on-surface-variant whitespace-nowrap">
                      {m.processes.join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
};

// ------------------------------------------------------------
// ASSIGNMENTS MATRIX VIEW
// ------------------------------------------------------------
export const AssignmentsView: React.FC = () => {
  const { state, globalSearch, updateEmployee } = useOps();
  const q = globalSearch.trim().toLowerCase();

  const employees = state.employees.filter(
    (e) =>
      !q ||
      e.name.toLowerCase().includes(q) ||
      e.brand.toLowerCase().includes(q) ||
      e.pod.toLowerCase().includes(q)
  );

  return (
    <div className="p-4 lg:p-page-margin flex flex-col gap-gutter-xl max-w-[1440px] w-full mx-auto">
      <div>
        <h1 className="font-headline text-headline-lg text-on-surface">Assignments</h1>
        <p className="font-body text-body-md text-on-surface-variant mt-1">
          Reassign specialists across brands and configure cross-pod backup owners in real time.
        </p>
      </div>

      <section className="border border-outline-variant rounded-md bg-surface overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-surface-container-low border-b border-outline-variant">
              <tr>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Specialist</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Pod</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Assigned Brand</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Backup Brand</th>
                <th className="px-gutter-lg py-gutter-md font-label text-label-md text-on-surface-variant">Primary Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant">
              {employees.map((emp) => (
                <tr key={emp.id} className="hover:bg-surface-container-low transition-colors">
                  <td className="px-gutter-lg py-gutter-sm">
                    <div className="font-body text-body-md text-on-surface font-medium whitespace-nowrap">
                      {emp.name}{' '}
                      <span className="font-mono text-mono-sm text-outline font-normal">{emp.id}</span>
                    </div>
                  </td>
                  <td className="px-gutter-lg py-gutter-sm">
                    <select
                      value={emp.pod}
                      onChange={(e) => updateEmployee({ ...emp, pod: e.target.value })}
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface cursor-pointer"
                    >
                      {state.pods.map((p) => (
                        <option key={p.id} value={p.name}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-gutter-lg py-gutter-sm">
                    <select
                      value={emp.brand}
                      onChange={(e) => updateEmployee({ ...emp, brand: e.target.value })}
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface cursor-pointer"
                    >
                      {state.brands.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-gutter-lg py-gutter-sm">
                    <select
                      value={emp.backupForBrand || ''}
                      onChange={(e) =>
                        updateEmployee({
                          ...emp,
                          backupForBrand: e.target.value || undefined,
                        })
                      }
                      className="px-2.5 py-1 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface cursor-pointer"
                    >
                      <option value="">None</option>
                      {state.brands.map((b) => (
                        <option key={b.id} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-gutter-lg py-gutter-sm">
                    <button
                      type="button"
                      onClick={() =>
                        updateEmployee({ ...emp, isPrimaryOwner: !emp.isPrimaryOwner })
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full font-label text-label-sm cursor-pointer transition-colors ${
                        emp.isPrimaryOwner
                          ? 'bg-primary-tint text-on-primary-tint'
                          : 'bg-surface-container text-on-surface-variant hover:bg-surface-container-high'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5" />
                      {emp.isPrimaryOwner ? 'Primary' : 'Support'}
                    </button>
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
