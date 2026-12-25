import { describe, expect, it } from 'vitest';
import { buildMultiBrandFixture } from '../api/fixtures';
import { buildDirectory } from '../api/mappers';
import type { ApiRosterCoverage } from '../api/types';
import type { ConflictItem, Employee, ShiftCode } from '../types/roster';
import {
  brandCoverageFromServer,
  brandPrimaries,
  leaveCoverageStatus,
  notGeneratedCoverage,
  computeBrandCoverage,
  computeRosterSummary,
  primaryBrandsForProcess,
  primaryBrandsOf,
} from './rosterEngine';

const dir = buildDirectory(buildMultiBrandFixture());
const SECOND_BRANDS = [
  'VelvetSkin Organics',
  'Stride Lab Footwear',
  'Zen Leaf Teas',
  'Clay & Kiln Ceramics',
  'ChargeUp Mobility',
];

/** Everyone works every day of December 2026. */
function allWorking(employees: Employee[]): Record<string, ShiftCode[]> {
  return Object.fromEntries(employees.map((e) => [e.id, Array<ShiftCode>(31).fill('W')]));
}

const coverage = (employees: Employee[], matrix = allWorking(employees)) =>
  computeBrandCoverage('2026-12', dir.brands, employees, matrix, dir.holidays, {});
const row = (rows: ReturnType<typeof coverage>, name: string) => rows.find((r) => r.brand.name === name)!;

describe('brand coverage for employees who own two brands', () => {
  it('counts each owner on both brands: Team Size 1 and full coverage', () => {
    const rows = coverage(dir.employees);
    for (const name of SECOND_BRANDS) {
      expect(row(rows, name), name).toMatchObject({ staffCount: 1, coveragePct: 100, gapDays: 0 });
    }
    // Operating days in Dec 2026: daily-except-holidays 30, Mon-Sat-except-holidays 26.
    expect(row(rows, 'ChargeUp Mobility').operatingDays).toBe(30);
    expect(row(rows, 'VelvetSkin Organics').operatingDays).toBe(30);
    expect(row(rows, 'Stride Lab Footwear').operatingDays).toBe(26);
    expect(row(rows, 'Clay & Kiln Ceramics').operatingDays).toBe(26);
    expect(row(rows, 'Zen Leaf Teas').operatingDays).toBe(26);
    // The main brands keep working as before.
    expect(row(rows, 'PixelPort Accessories')).toMatchObject({ staffCount: 1, coveragePct: 100 });
  });

  it('reproduces the old bug when only the single main brand is known', () => {
    const singleBrandOnly = dir.employees.map(({ primaryBrands: _b, primaryProcessesByBrand: _p, ...e }) => e);
    const rows = coverage(singleBrandOnly);
    // (ChargeUp is left out: in this fixture its backup-only DS-1034 has no brand of their own.)
    expect(row(rows, 'VelvetSkin Organics')).toMatchObject({ staffCount: 0, coveragePct: 0, gapDays: 30 });
    for (const name of ['Stride Lab Footwear', 'Zen Leaf Teas', 'Clay & Kiln Ceramics']) {
      expect(row(rows, name), name).toMatchObject({ staffCount: 0, coveragePct: 0, gapDays: 26 });
    }
  });

  it('Team Size counts only active primaries, not backups or inactive people', () => {
    // The API's primary_employee_count for ChargeUp is 2 (it includes DS-1099, INACTIVE).
    expect(brandPrimaries('ChargeUp Mobility', dir.employees).map((e) => e.id)).toEqual(['DS-1032']);
    expect(row(coverage(dir.employees), 'ChargeUp Mobility').staffCount).toBe(1);
  });

  it('a day the only owner is on leave is a gap (backup cover is not counted until Phase 2)', () => {
    const matrix = allWorking(dir.employees);
    matrix['DS-1032'][9] = 'L'; // 10 Dec; DS-1034 (backup) still works
    expect(row(coverage(dir.employees, matrix), 'ChargeUp Mobility')).toMatchObject({ gapDays: 1, coveredDays: 29 });
  });
});

describe('primary brand helpers', () => {
  const e = (code: string) => dir.employees.find((x) => x.id === code)!;

  it('lists every owned brand, and falls back to the single brand for older data', () => {
    expect(primaryBrandsOf(e('DS-1032'))).toEqual(['ChargeUp Mobility', 'PixelPort Accessories']);
    expect(primaryBrandsOf(e('DS-1034'))).toEqual([]); // backup only
    expect(primaryBrandsOf({ ...e('DS-1032'), primaryBrands: undefined })).toEqual(['PixelPort Accessories']);
  });

  it('knows which brands a person owns per process', () => {
    expect(primaryBrandsForProcess(e('DS-1032'), 'NDR')).toEqual(['PixelPort Accessories', 'ChargeUp Mobility']);
    expect(primaryBrandsForProcess(e('DS-1032'), 'ACC')).toEqual(['PixelPort Accessories']);
  });
});

describe('understaffed brand count', () => {
  const conflict = (over: Partial<ConflictItem>): ConflictItem => ({
    id: 'c', month: '2026-12', brandName: 'ChargeUp Mobility / CS', brand: 'ChargeUp Mobility', isGap: true,
    pod: '', employeeId: '', employeeName: '', days: [3], severity: 'Critical', reason: '',
    suggestedBackupId: '', suggestedBackupName: '', suggestedBackupPod: '', type: 'Understaffed Day', ...over,
  });
  const summarize = (conflicts: ConflictItem[]) => computeRosterSummary({}, dir.employees, dir.brands, conflicts);

  it('counts a brand once even with gaps on two processes', () => {
    const s = summarize([conflict({ id: 'a' }), conflict({ id: 'b', brandName: 'ChargeUp Mobility / NDR' })]);
    expect(s).toMatchObject({ understaffedBrands: 1, coveredBrands: 9, totalBrands: 10 });
  });

  it('does not count leave or weekly-off conflicts, or resolved gaps, as understaffing', () => {
    const s = summarize([
      conflict({ id: 'leave', isGap: false, brandName: 'PixelPort Accessories', brand: 'PixelPort Accessories', type: 'Single-Resource Leave' }),
      conflict({ id: 'done', resolved: true }),
    ]);
    expect(s).toMatchObject({ understaffedBrands: 0, coveredBrands: 10 });
  });

  it('still counts older conflicts that have no gap flag', () => {
    const s = summarize([conflict({ isGap: undefined, brand: undefined, brandName: 'Zen Leaf Teas' })]);
    expect(s.understaffedBrands).toBe(1);
  });
});

describe('brand coverage from saved backend coverage', () => {
  const brandOf = (name: string) => dir.brands.find((b) => b.name === name)!;
  const ids = (name: string) => brandOf(name).brandProcessIds!;
  /** Coverage for a 4-day month: every process needs 1 and has its primary, unless overridden. */
  const full = (bp: number, over: Partial<ApiRosterCoverage> = {}): ApiRosterCoverage => ({
    brand_process_id: bp, required: [1, 1, 1, 1], primary: [1, 1, 1, 1], backup: [0, 0, 0, 0], ...over,
  });
  const allFull = () => dir.brands.flatMap((b) => b.brandProcessIds!.map((bp) => full(bp)));
  const rowFor = (cov: ApiRosterCoverage[], name: string) =>
    brandCoverageFromServer(cov, dir.brands, dir.employees).find((r) => r.brand.name === name)!;

  it('counts a day covered by a backup as covered, and counts backup days', () => {
    const [cs, ndr] = ids('ChargeUp Mobility');
    const cov = allFull().map((c) =>
      c.brand_process_id === cs ? full(cs, { primary: [1, 0, 1, 1], backup: [0, 1, 0, 0] }) :
      c.brand_process_id === ndr ? full(ndr, { primary: [1, 0, 1, 1], backup: [0, 1, 0, 0] }) : c);
    expect(rowFor(cov, 'ChargeUp Mobility')).toMatchObject({
      coveragePct: 100, gapDays: 0, operatingDays: 4, coveredDays: 4, backupDays: 1, staffCount: 1, source: 'saved',
    });
  });

  it('one short process makes the whole brand day a gap', () => {
    const [cs] = ids('Zen Leaf Teas');
    const cov = allFull().map((c) => (c.brand_process_id === cs ? full(cs, { primary: [1, 1, 0, 1] }) : c));
    expect(rowFor(cov, 'Zen Leaf Teas')).toMatchObject({ gapDays: 1, coveredDays: 3, coveragePct: 75, status: 'Warning' });
  });

  it('a day is operating when any of the brand\'s processes needs staff (mixed calendars)', () => {
    const [cs, ret] = ids('VelvetSkin Organics'); // CS daily, RET Mon-Sat: day 3 is a "Sunday" for RET
    const cov = allFull().map((c) =>
      c.brand_process_id === ret ? full(ret, { required: [1, 1, 0, 1], primary: [1, 1, 0, 1] }) :
      c.brand_process_id === cs ? full(cs) : c);
    expect(rowFor(cov, 'VelvetSkin Organics')).toMatchObject({ operatingDays: 4, coveredDays: 4 });
  });

  it('a brand with no saved coverage has no operating days (shown as a dash, not 100%)', () => {
    const cov = allFull().filter((c) => !ids('Petal & Pine').includes(c.brand_process_id));
    expect(rowFor(cov, 'Petal & Pine')).toMatchObject({ operatingDays: 0, gapDays: 0 });
  });

  it('a month without a saved roster is "not generated", never 0% or 100% covered', () => {
    const rows = notGeneratedCoverage(dir.brands, dir.employees);
    expect(rows.every((r) => r.source === 'not-generated' && r.operatingDays === 0)).toBe(true);
    expect(rows.find((r) => r.brand.name === 'ChargeUp Mobility')!.staffCount).toBe(1);
  });

  it('an acknowledged gap still counts as understaffed when saved coverage is used', () => {
    const [cs] = ids('ChargeUp Mobility');
    const cov = allFull().map((c) => (c.brand_process_id === cs ? full(cs, { primary: [1, 0, 1, 1] }) : c));
    const rows = brandCoverageFromServer(cov, dir.brands, dir.employees);
    // No open conflicts (the issue was acknowledged), but the day is still short.
    expect(computeRosterSummary({}, dir.employees, dir.brands, [], rows)).toMatchObject({ understaffedBrands: 1, coveredBrands: 9 });
    expect(computeRosterSummary({}, dir.employees, dir.brands, []).understaffedBrands).toBe(0); // old rule
  });
});

describe('leave impact from saved coverage', () => {
  const owner = dir.employees.find((e) => e.id === 'DS-1032')!; // PixelPort (3) + ChargeUp (2)
  const cov = (bp: number, primary: number[], backup: number[], required = [1, 1, 1]): ApiRosterCoverage =>
    ({ brand_process_id: bp, required, primary, backup });
  const mine = owner.primaryBrandProcessIds!;

  it('reports a gap, backup cover, team cover, or unknown without saved data', () => {
    const covered = mine.map((bp) => cov(bp, [1, 1, 1], [0, 0, 0]));
    expect(leaveCoverageStatus(covered, owner, [2])).toBe('covered');
    const backup = mine.map((bp) => cov(bp, [1, 0, 1], [0, 1, 0]));
    expect(leaveCoverageStatus(backup, owner, [2])).toBe('backup');
    const gap = mine.map((bp, i) => (i === 0 ? cov(bp, [1, 0, 1], [0, 0, 0]) : cov(bp, [1, 0, 1], [0, 1, 0])));
    expect(leaveCoverageStatus(gap, owner, [2])).toBe('gap');
    expect(leaveCoverageStatus(gap, owner, [1, 3])).toBe('covered'); // other days are fine
    expect(leaveCoverageStatus(null, owner, [2])).toBe('unknown');
  });

  it('ignores closed days', () => {
    const closed = mine.map((bp) => cov(bp, [0, 0, 0], [0, 0, 0], [0, 0, 0]));
    expect(leaveCoverageStatus(closed, owner, [1, 2, 3])).toBe('covered');
  });
});
