import { describe, expect, it } from 'vitest';
import { buildMultiBrandFixture } from '../api/fixtures';
import { buildDirectory } from '../api/mappers';
import type { ConflictItem, Employee, ShiftCode } from '../types/roster';
import {
  brandPrimaries,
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
