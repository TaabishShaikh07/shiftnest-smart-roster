import { describe, expect, it } from 'vitest';
import { generateMonthMatrix } from '../utils/rosterEngine';
import { SEED_RULES } from '../data/seedData';
import { buildFixture, buildMultiBrandFixture } from './fixtures';
import {
  brandCodeFromName,
  buildDirectory,
  employeeUpdatePayload,
  leaveCreatePayload,
  nextEmployeeCode,
  planAssignments,
  PlanError,
  planWeeklyOff,
  splitLeavesForEngine,
} from './mappers';

describe('buildDirectory with employees who own two brands', () => {
  const dir = buildDirectory(buildMultiBrandFixture());
  const emp = (code: string) => dir.employees.find((e) => e.id === code)!;

  it('keeps every owned brand, and leaves `brand` as the main one', () => {
    expect(emp('DS-1032')).toMatchObject({
      brand: 'PixelPort Accessories', // 3 primaries beat 2: unchanged
      primaryBrands: ['ChargeUp Mobility', 'PixelPort Accessories'],
      primaryProcessesByBrand: {
        'PixelPort Accessories': ['CS', 'ACC', 'NDR'],
        'ChargeUp Mobility': ['CS', 'NDR'],
      },
      isPrimaryOwner: true,
    });
    // Tie on primaries: the existing code-order tie-break still picks `brand`.
    expect(emp('DS-1026')).toMatchObject({
      brand: 'BrightNest Lighting',
      primaryBrands: ['BrightNest Lighting', 'Clay & Kiln Ceramics'],
    });
    expect(emp('DS-1003')).toMatchObject({
      brand: 'Petal & Pine',
      primaryBrands: ['Petal & Pine', 'VelvetSkin Organics'],
    });
  });

  it('keeps brand-process ids for reading saved roster coverage', () => {
    // ChargeUp is brand 29 in the fixture: brand processes 290 (CS) and 291 (NDR).
    expect(dir.brands.find((b) => b.name === 'ChargeUp Mobility')!.brandProcessIds).toEqual([290, 291]);
    expect(emp('DS-1032').primaryBrandProcessIds).toEqual([280, 281, 282, 290, 291]);
    expect(emp('DS-1034').primaryBrandProcessIds).toEqual([]); // backup only
  });

  it('does not treat backup assignments as ownership', () => {
    expect(emp('DS-1034')).toMatchObject({ brand: 'ChargeUp Mobility', isPrimaryOwner: false, primaryBrands: [] });
  });

  it('still names the real owner of each second brand', () => {
    const owner = (name: string) => dir.brands.find((b) => b.name === name)!.primaryOwnerId;
    expect(owner('ChargeUp Mobility')).toBe('DS-1032');
    expect(owner('Clay & Kiln Ceramics')).toBe('DS-1026');
  });
});

describe('buildDirectory', () => {
  const raw = buildFixture();
  const dir = buildDirectory(raw);
  const emp = (code: string) => dir.employees.find((e) => e.id === code)!;
  const brand = (code: string) => dir.brands.find((b) => b.id === code)!;

  it('keeps the screen ids (codes) and the database ids', () => {
    expect(dir.employees.map((e) => e.id)).toEqual(['DS-1001', 'DS-1002', 'DS-1006', 'DS-1009']);
    expect(emp('DS-1002')).toMatchObject({ apiId: 2, name: 'Diya Kapoor', email: 'ds-1002@example.com' });
  });

  it('derives brand, processes and backup brand from assignments', () => {
    expect(emp('DS-1001')).toMatchObject({
      brand: 'GlowCraft D2C',
      processes: ['CS', 'ACC'],
      isPrimaryOwner: true,
      backupForBrand: undefined,
    });
    // Diya: primary on VelvetSkin (CS, OM), backup on GlowCraft (CS).
    expect(emp('DS-1002')).toMatchObject({
      brand: 'VelvetSkin Organics',
      processes: ['CS', 'Order Mgmt'],
      isPrimaryOwner: true,
      backupForBrand: 'GlowCraft D2C',
    });
    // Karan only backs up GlowCraft: shown on that brand, as support.
    expect(emp('DS-1006')).toMatchObject({ brand: 'GlowCraft D2C', isPrimaryOwner: false, status: 'Notice' });
  });

  it('lists only PRIMARY brands in primaryBrands', () => {
    expect(emp('DS-1002')).toMatchObject({
      primaryBrands: ['VelvetSkin Organics'], // the GlowCraft BACKUP is not ownership
      primaryProcessesByBrand: { 'VelvetSkin Organics': ['CS', 'Order Mgmt'] },
    });
    expect(emp('DS-1006').primaryBrands).toEqual([]); // backup only
  });

  it('uses the PREFERRED weekly off before FIXED, and -1 when there is none', () => {
    expect(emp('DS-1002').prefOff).toBe(3);
    expect(emp('DS-1001').prefOff).toBe(0);
    expect(emp('DS-1009').prefOff).toBe(-1);
  });

  it('derives brand calendar, staffing, owner and minimum staff', () => {
    expect(brand('GLOWCRAFT')).toMatchObject({
      calendarModel: '365',
      staffingModel: 'Single Owner',
      primaryOwnerId: 'DS-1001',
      slaTarget: null,
      category: 'Skincare',
    });
    expect(brand('VELVETSKIN')).toMatchObject({ calendarModel: 'DAILY_EX_HOL', minDailyStaff: 2, primaryOwnerId: 'DS-1002' });
    expect(brand('AURAFIT')).toMatchObject({ calendarModel: 'MON_SAT_EX_HOL', staffingModel: 'Multi-Staff', category: '' });
    expect(brand('NEWBRAND')).toMatchObject({ staffingModel: 'Unstaffed', primaryOwnerId: '', minDailyStaff: 1 });
    expect(emp('DS-1009').model).toBe('MON_SAT_EX_HOL');
  });

  it('maps pods and processes without inventing missing values', () => {
    expect(dir.pods[0]).toMatchObject({ id: 'ALPHA', label: 'Beauty & personal care', leadId: 'DS-1001', targetHeadcount: null });
    expect(dir.pods[1].label).toBe('');
    expect(dir.processes.map((p) => p.code)).toEqual(['CS', 'Retention', 'Order Mgmt']);
    expect(dir.processes[0]).toMatchObject({ priority: 'Critical', slaResponseTime: '' });
  });

  it('maps leaves and holidays, including values the old UI did not have', () => {
    expect(dir.leaves.map((l) => l.id)).toEqual(['3', '7']);
    expect(dir.leaves[0]).toMatchObject({ type: 'Training', status: 'Cancelled', reason: '' });
    expect(dir.leaves[1]).toMatchObject({
      employeeId: 'DS-1001',
      month: '2026-12',
      days: [30, 31],
      startDate: '2026-12-30',
      endDate: '2027-01-02',
      status: 'Approved',
      requestedOn: '2026-11-28',
    });
    expect(dir.holidays.map((h) => [h.month, h.day])).toEqual([['2026-12', 25], ['2027-05', 1]]);
    expect(dir.holidays[0].appliesTo).toEqual(['DAILY_EX_HOL', 'MON_SAT_EX_HOL']);
  });

  it('feeds the existing roster engine: cross-month leave and holidays land on the right days', () => {
    const engineLeaves = splitLeavesForEngine(dir.leaves);
    expect(engineLeaves.filter((l) => l.id === '7').map((l) => [l.month, l.days])).toEqual([
      ['2026-12', [30, 31]],
      ['2027-01', [1, 2]],
    ]);
    const dec = generateMonthMatrix('2026-12', dir.employees, engineLeaves, dir.holidays, SEED_RULES);
    const jan = generateMonthMatrix('2027-01', dir.employees, engineLeaves, dir.holidays, SEED_RULES);
    expect(dec['DS-1001'].slice(29)).toEqual(['L', 'L']);
    expect(jan['DS-1001'].slice(0, 2)).toEqual(['L', 'L']);
    // Christmas closes DAILY_EX_HOL calendars (Diya) but not 365-day ones (Aarav).
    expect(dec['DS-1002'][24]).toBe('H');
    expect(dec['DS-1001'][24]).not.toBe('H');
    // A cancelled leave is not applied.
    expect(dec['DS-1002'][10]).not.toBe('L');
  });
});

describe('planAssignments', () => {
  const raw = buildFixture();
  const dir = buildDirectory(raw);
  const aarav = dir.employees.find((e) => e.id === 'DS-1001')!;
  const diya = dir.employees.find((e) => e.id === 'DS-1002')!;
  const forEmployee = (id: number) => raw.assignments.filter((a) => a.employee_id === id);

  it('creates PRIMARY assignments for a new employee, warning about processes the brand lacks', () => {
    const plan = planAssignments({
      employeeId: 50,
      current: [],
      brands: raw.brands,
      prev: null,
      next: { brand: 'GlowCraft D2C', processes: ['CS', 'NDR'], backupForBrand: undefined, isPrimaryOwner: false },
    });
    expect(plan.creates).toEqual([{ employee_id: 50, brand_process_id: 100, assignment_role: 'PRIMARY' }]);
    expect(plan.deletes).toEqual([]);
    expect(plan.warnings[0]).toContain('NDR');
  });

  it('moves PRIMARY assignments when the brand changes and leaves other brands alone', () => {
    const plan = planAssignments({
      employeeId: 2,
      current: forEmployee(2),
      brands: raw.brands,
      prev: diya,
      next: { ...diya, brand: 'AuraFit Athleisure', backupForBrand: 'GlowCraft D2C' },
    });
    expect(plan.creates).toEqual([{ employee_id: 2, brand_process_id: 120, assignment_role: 'PRIMARY' }]);
    expect(plan.deletes.sort()).toEqual([1002, 1003]); // VelvetSkin primaries
    expect(plan.deletes).not.toContain(1004); // GlowCraft backup is kept
  });

  it('removes a deselected process on the same brand', () => {
    const plan = planAssignments({
      employeeId: 1,
      current: forEmployee(1),
      brands: raw.brands,
      prev: aarav,
      next: { ...aarav, processes: ['CS'] },
    });
    expect(plan).toMatchObject({ creates: [], roleChanges: [], deletes: [1001] });
  });

  it('refuses an edit the brand cannot support, before any call is made', () => {
    expect(() =>
      planAssignments({
        employeeId: 1,
        current: forEmployee(1),
        brands: raw.brands,
        prev: aarav,
        next: { ...aarav, brand: 'AuraFit Athleisure', processes: ['ACC'] },
      }),
    ).toThrow(PlanError);
  });

  it('sets and clears the backup brand', () => {
    const set = planAssignments({
      employeeId: 1,
      current: forEmployee(1),
      brands: raw.brands,
      prev: aarav,
      next: { ...aarav, backupForBrand: 'VelvetSkin Organics' },
    });
    expect(set.creates).toEqual([{ employee_id: 1, brand_process_id: 110, assignment_role: 'BACKUP' }]);

    const clear = planAssignments({
      employeeId: 2,
      current: forEmployee(2),
      brands: raw.brands,
      prev: diya,
      next: { ...diya, backupForBrand: undefined },
    });
    expect(clear).toMatchObject({ creates: [], deletes: [1004] });

    expect(() =>
      planAssignments({
        employeeId: 1,
        current: forEmployee(1),
        brands: raw.brands,
        prev: aarav,
        next: { ...aarav, backupForBrand: 'GlowCraft D2C' },
      }),
    ).toThrow(/different/);
  });

  it('flips roles on the shown brand for the primary-owner toggle', () => {
    const plan = planAssignments({
      employeeId: 1,
      current: forEmployee(1),
      brands: raw.brands,
      prev: aarav,
      next: { ...aarav, isPrimaryOwner: false },
    });
    expect(plan.roleChanges).toEqual([
      { id: 1000, role: 'BACKUP' },
      { id: 1001, role: 'BACKUP' },
    ]);
  });

  it('plans nothing when nothing relevant changed', () => {
    const plan = planAssignments({ employeeId: 1, current: forEmployee(1), brands: raw.brands, prev: aarav, next: aarav });
    expect(plan).toEqual({ deletes: [], roleChanges: [], creates: [], warnings: [] });
  });
});

describe('planWeeklyOff', () => {
  const raw = buildFixture();
  const rulesOf = (id: number) => raw.weeklyOffRules.filter((r) => r.employee_id === id);

  it('updates the PREFERRED rule, creates one, or leaves FIXED rules alone', () => {
    expect(planWeeklyOff(rulesOf(2), 5)).toEqual({ kind: 'update', id: 3, day: 5 });
    expect(planWeeklyOff(rulesOf(1), 4)).toEqual({ kind: 'create', day: 4 });
    expect(planWeeklyOff(rulesOf(2), 3)).toEqual({ kind: 'none' });
    expect(planWeeklyOff(rulesOf(2), 0)).toEqual({ kind: 'delete', ids: [3] }); // Sunday is already FIXED
    expect(planWeeklyOff(rulesOf(9), -1)).toEqual({ kind: 'none' });
  });
});

describe('payload helpers', () => {
  it('builds the next employee code', () => {
    expect(nextEmployeeCode(['DS-1001', 'DS-1034', 'X-9999'])).toBe('DS-1035');
    expect(nextEmployeeCode([])).toBe('DS-1001');
  });

  it('builds valid, unique brand codes', () => {
    expect(brandCodeFromName('Glow Craft & Co.', [])).toBe('GLOWCRAFTCO');
    expect(brandCodeFromName('Glow Craft', ['GLOWCRAFT'])).toBe('GLOWCRAFT-2');
    expect(brandCodeFromName('é', [])).toMatch(/^[A-Z0-9][A-Z0-9_-]{1,31}$/);
    expect(brandCodeFromName('x'.repeat(80), [])).toHaveLength(28);
  });

  it('turns the leave form into a date range', () => {
    expect(
      leaveCreatePayload({ month: '2027-01', days: [9, 8], type: 'Sick Leave', status: 'Pending', reason: '  ' }, 4),
    ).toEqual({
      employee_id: 4,
      leave_type: 'SICK',
      start_date: '2027-01-08',
      end_date: '2027-01-09',
      status: 'PENDING',
      reason: null,
    });
  });

  it('sends only changed employee fields', () => {
    const prev = { name: 'A', role: 'R', email: 'a@example.com', status: 'Active' as const, pod: 'Pod Alpha' };
    expect(employeeUpdatePayload(prev, { ...prev }, undefined)).toEqual({});
    expect(employeeUpdatePayload(prev, { ...prev, name: ' B ', status: 'Notice', pod: 'Pod Bravo' }, 2)).toEqual({
      full_name: 'B',
      status: 'NOTICE',
      pod_id: 2,
    });
  });
});
