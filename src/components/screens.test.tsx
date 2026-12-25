/**
 * Renders every existing screen to HTML (react-dom/server, no browser) with
 * API-shaped data, to prove the screens work on data from the backend: no
 * crashes on values the old demo data never had (holidays outside the three
 * roster months, cancelled leaves, missing SLA targets, unstaffed brands) and
 * the expected values on screen.
 *
 * With API_INTEGRATION_URL set, the same screens are also rendered with the
 * live backend's data.
 */
import React from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createApiClient } from '../api/client';
import { liveClient, signIn } from '../api/liveSession';
import { buildFixture, buildMultiBrandFixture } from '../api/fixtures';
import { buildDirectory, rosterMatrix, type RawData } from '../api/mappers';
import { loadDashboard, loadRawData } from '../api/operations';
import type { ApiDashboardSummary, ApiRoster } from '../api/types';
import { OpsProvider } from '../context/OpsContext';
import { brandPrimaries, computeBrandCoverage, getDayOfWeek, isHolidayForEmployee } from '../utils/rosterEngine';
import { DashboardView } from './DashboardView';
import { DataGate } from './DataState';
import { AssignmentsView, BrandsView, EmployeesView, PodsView, ProcessesView } from './EntityViews';
import { Layout } from './Layout';
import { MonthlyRosterView } from './MonthlyRosterView';
import {
  ConflictCenterView,
  CoverageRulesView,
  HolidaysView,
  LeaveManagementView,
  ReportsView,
  SettingsView,
} from './OperationsViews';

declare const process: { env: Record<string, string | undefined> };

const SCREENS: [string, React.FC][] = [
  ['dashboard', DashboardView],
  ['monthly-roster', MonthlyRosterView],
  ['employees', EmployeesView],
  ['brands', BrandsView],
  ['processes', ProcessesView],
  ['pods', PodsView],
  ['assignments', AssignmentsView],
  ['leave-management', LeaveManagementView],
  ['holidays', HolidaysView],
  ['coverage-rules', CoverageRulesView],
  ['conflict-center', ConflictCenterView],
  ['reports', ReportsView],
  ['settings', SettingsView],
];

function render(
  Screen: React.FC,
  raw: RawData,
  dashboard: ApiDashboardSummary | null = null,
  rosters: Record<string, ApiRoster | null> = {},
): string {
  return renderToString(
    <OpsProvider initialData={{ raw, dashboard, rosters }}>
      <Layout>
        <DataGate>
          <Screen />
        </DataGate>
      </Layout>
    </OpsProvider>,
  );
}

/** Visible text only, so assertions do not depend on markup. */
const text = (html: string) =>
  html
    .replace(/<!-- -->/g, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ');

function summary(over: Partial<ApiDashboardSummary> = {}): ApiDashboardSummary {
  return {
    as_of: '2026-12-25',
    generated_at: '2026-12-25T10:00:00Z',
    employees: { total: 34, active: 32, notice: 2, inactive: 0 },
    pods: ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO'].map((code, i) => ({
      id: i + 1,
      code,
      name: `Pod ${code[0]}${code.slice(1).toLowerCase()}`,
      lead_employee_id: null,
      lead_name: null,
      employee_count: 7,
      active_employee_count: 6,
      brand_count: 5,
    })),
    brands: { total: 25, active: 25, single_resource: 20, multi_resource: 5, unstaffed: 0, single_resource_pct: 80 },
    processes: {
      processes: 5,
      brand_processes: 65,
      active_brand_processes: 65,
      by_calendar: { all_days: 18, daily_except_holidays: 21, mon_sat_except_holidays: 26 },
    },
    assignments: { primary: 68, backup: 36, multi_brand_employees: 10 },
    staffing_setup: { brand_processes_without_primary: 0, single_primary_without_backup: 0 },
    leaves: { pending: 2, approved: 8, rejected: 1, cancelled: 1, on_leave_today: 0, approved_starting_next_30_days: 7 },
    holidays: { in_year: 2, upcoming: [] },
    comp_offs: { earned: 2, approved: 1, taken: 1, expired: 0, cancelled: 0, earned_expiring_next_30_days: 1 },
    rosters: { draft: 0, published: 0, archived: 0 },
    ...over,
  };
}

describe('screens with API data', () => {
  const raw = buildFixture();

  it.each(SCREENS)('%s renders', (_name, Screen) => {
    expect(() => render(Screen, raw)).not.toThrow();
  });

  it('dashboard headline counts come from the summary endpoint when loaded', () => {
    const page = text(render(DashboardView, raw, summary()));
    expect(page).toContain('across 5 pods, 25 D2C brands, and 34 operational specialists');
    expect(page).toContain('32 Active • 2 Notice');
    expect(page).toContain('20 Single • 5 Multi-staff');
    expect(page).toContain('5 Core Processes');
    // Fixed demo activity is gone; an empty state is shown instead.
    expect(page).toContain('No roster activity recorded in this browser yet.');
    expect(page).not.toContain('Rohan Malhotra (812 shifts)');
  });

  it('dashboard falls back to counts from loaded data, not fixed numbers', () => {
    const page = text(render(DashboardView, raw));
    expect(page).toContain('across 2 pods, 4 D2C brands, and 4 operational specialists');
    expect(page).toContain('3 Active • 1 Notice');
  });

  it('employees show derived brand, processes and weekly off', () => {
    const page = text(render(EmployeesView, raw));
    expect(page).toContain('Diya Kapoor');
    expect(page).toContain('VelvetSkin Organics');
    expect(page).toContain('Wed');
    expect(page).toContain('Not set'); // DS-1009 has no weekly-off rule
  });

  it('leaves and holidays outside the three roster months display by date', () => {
    const leaves = text(render(LeaveManagementView, raw));
    expect(leaves).toContain('30 Dec 2026 – 2 Jan 2027');
    expect(leaves).toContain('Cancelled');
    const holidays = text(render(HolidaysView, raw));
    expect(holidays).toContain('1 May 2027');
    expect(holidays).toContain('25 December 2026');
  });

  it('values the database does not store show as a dash, not invented numbers', () => {
    expect(text(render(PodsView, raw))).toContain('Pod Alpha — Beauty & personal care');
    expect(text(render(PodsView, raw))).toContain('/ —');
    expect(text(render(BrandsView, raw))).toContain('SLA Target —');
    expect(text(render(ReportsView, raw))).toContain('No SLA set');
  });

  it('shows the loading panel until data arrives', () => {
    const html = renderToString(
      <OpsProvider client={createApiClient({ fetchImpl: (() => new Promise(() => {})) as unknown as typeof fetch })}>
        <DataGate>
          <DashboardView />
        </DataGate>
      </OpsProvider>,
    );
    expect(text(html)).toContain('Loading roster data from the server');
    expect(text(html)).not.toContain('Operations Overview');
  });
});

const baseUrl = process.env.API_INTEGRATION_URL;

describe.skipIf(!baseUrl)('screens with live backend data', () => {
  it('renders every screen with the seed data', async () => {
    const client = liveClient(baseUrl!);
    await signIn(client);
    const [raw, dashboard] = await Promise.all([loadRawData(client), loadDashboard(client)]);
    for (const [, Screen] of SCREENS) {
      expect(() => render(Screen, raw, dashboard)).not.toThrow();
    }
    const page = text(render(DashboardView, raw, dashboard));
    expect(page).toContain('across 5 pods, 25 D2C brands, and 34 operational specialists');
    expect(page).toContain('20 Single • 5 Multi-staff');
    const people = text(render(EmployeesView, raw, dashboard));
    expect(people).toContain('Aarav Mehta');
    expect(people).toContain('Riya Sen');
    const holidays = text(render(HolidaysView, raw, dashboard));
    expect(holidays).toContain('15 August 2027');
  });

  // Read-only: uses the saved December roster if one exists, never generates.
  it('seed brands owned as a second brand get Team Size 1 and count their owner\'s working days', async () => {
    const client = liveClient(baseUrl!);
    await signIn(client);
    const raw = await loadRawData(client);
    const dir = buildDirectory(raw);
    const second = ['ChargeUp Mobility', 'Clay & Kiln Ceramics', 'Stride Lab Footwear', 'VelvetSkin Organics', 'Zen Leaf Teas'];
    for (const name of second) expect(brandPrimaries(name, dir.employees), name).toHaveLength(1);
    expect(text(render(BrandsView, raw))).not.toContain('Team Size 0');

    const saved = await client.rosters.latest('2026-12-01');
    if (!saved) return;
    const matrix = rosterMatrix(saved);
    const rows = computeBrandCoverage('2026-12', dir.brands, dir.employees, matrix, dir.holidays, {});
    for (const name of second) {
      const r = rows.find((x) => x.brand.name === name)!;
      const owner = r.brand.primaryOwnerId;
      let ownerWorking = 0;
      for (let d = 1; d <= 31; d++) {
        if (isHolidayForEmployee(dir.holidays, '2026-12', d, r.brand.calendarModel)) continue;
        if (getDayOfWeek('2026-12', d) === 0 && r.brand.calendarModel === 'MON_SAT_EX_HOL') continue;
        if (matrix[owner]?.[d - 1] === 'W') ownerWorking++;
      }
      // Phase 1 counts primaries only: covered days are exactly the owner's working days.
      expect(r, name).toMatchObject({ staffCount: 1, coveredDays: ownerWorking });
      expect(r.coveragePct, name).toBeGreaterThan(0);
    }
  });
});

describe('roster screens use only saved backend rosters', () => {
  const raw = buildFixture();
  const saved: ApiRoster = {
    id: 7, month: '2026-12-01', version: 3, status: 'DRAFT', based_on_roster_id: 6, generated_by: 'Ops',
    generated_at: '2026-12-01T09:00:00Z', published_at: null, days_in_month: 31,
    rows: [{ employee_id: 1, employee_code: 'DS-1001', employee_name: 'Aarav Mehta',
             statuses: Array.from({ length: 31 }, (_, i) => (i % 7 === 6 ? 'WO' : 'W')), manual_days: [] }],
    issues: [{
      id: 41, issue_date: '2026-12-14', severity: 'HARD', issue_code: 'UNCOVERED_DAY', brand_process_id: 100,
      employee_id: null, employee_code: null, brand_name: 'GlowCraft D2C', process_code: 'ACC',
      message: 'GlowCraft D2C / ACC has 0 of 1 required staff on 2026-12-14.',
      details: { suggested_backups: ['DS-1002'] }, status: 'OPEN', resolution_note: null,
    }],
    summary: { open_hard: 1, open_soft: 0, manual_cells: 0, working_shifts: 27 },
  };

  it('shows no browser-made roster or conflicts for a month that was never generated', () => {
    const page = text(render(MonthlyRosterView, raw));
    expect(page).toContain('NOT GENERATED');
    expect(page).toContain('No roster has been generated for');
    expect(page).not.toContain('Aarav Mehta DS-1001');
    expect(text(render(ConflictCenterView, raw))).not.toContain('required staff');
  });

  it('shows the saved roster and the backend validator conflicts', () => {
    const rosters = { '2026-12': saved };
    const page = text(render(MonthlyRosterView, raw, null, rosters));
    expect(page).toContain('DRAFT v3');
    expect(page).not.toContain('NOT GENERATED');
    expect(page).toContain('Aarav Mehta DS-1001'); // same text the empty-month test asserts is absent
    const conflicts = text(render(ConflictCenterView, raw, null, rosters));
    expect(conflicts).toContain('GlowCraft D2C / ACC has 0 of 1 required staff on 2026-12-14.');
    expect(conflicts).toContain('Diya Kapoor'); // suggested backup DS-1002
  });
});

describe('employees who own two brands (seed DS-1003/1012/1019/1026/1032)', () => {
  const raw = buildMultiBrandFixture();
  const people = raw.employees.filter((e) => e.status !== 'INACTIVE');
  const roster = (issues: ApiRoster['issues'] = []): ApiRoster => ({
    id: 9, month: '2026-12-01', version: 2, status: 'DRAFT', based_on_roster_id: 8, generated_by: 'Ops',
    generated_at: '2026-12-01T09:00:00Z', published_at: null, days_in_month: 31,
    rows: people.map((e) => ({
      employee_id: e.id, employee_code: e.code, employee_name: e.full_name,
      statuses: Array.from({ length: 31 }, (_, i) => (i === 24 ? 'H' : 'W')), manual_days: [],
    })),
    issues,
    summary: { open_hard: issues.length, open_soft: 0, manual_cells: 0, working_shifts: 30 * people.length },
  });
  const gap = (id: number, process: string, code = 'UNCOVERED_DAY'): ApiRoster['issues'][number] => ({
    id, issue_date: '2026-12-10', severity: 'HARD', issue_code: code, brand_process_id: 290,
    employee_id: null, employee_code: null, brand_name: 'ChargeUp Mobility', process_code: process,
    message: `ChargeUp Mobility / ${process} has 0 of 1 required staff on 2026-12-10.`,
    details: { suggested_backups: ['DS-1034'] }, status: 'OPEN', resolution_note: null,
  });
  const rosters = { '2026-12': roster() };

  it('Reports show the five second brands fully covered, not 0%', () => {
    const page = text(render(ReportsView, raw, null, rosters));
    for (const [name, gapDays] of [
      ['ChargeUp Mobility', 0], ['Clay & Kiln Ceramics', 0], ['Stride Lab Footwear', 0],
      ['VelvetSkin Organics', 0], ['Zen Leaf Teas', 0],
    ] as const) {
      expect(page, name).toContain(`${name} — 100% ${gapDays} No SLA set`);
    }
    expect(page).not.toMatch(/ 0% \d+ No SLA set/);
  });

  it('Brands show Team Size 1 for every brand (inactive and backup-only people excluded)', () => {
    const page = text(render(BrandsView, raw, null, rosters));
    expect(page.match(/Team Size 1 · min 1\/day/g)).toHaveLength(10);
    expect(page).not.toContain('Team Size 0');
    expect(page).not.toContain('Team Size 2'); // ChargeUp: the API count of 2 includes an INACTIVE person
  });

  it('Processes count every brand that has a primary on the process', () => {
    const page = text(render(ProcessesView, raw, null, rosters));
    // CS 10 (all), NDR 5 (Kinetix, UrbanBrew, BrightNest, PixelPort, ChargeUp), ACC 3, OM 3, RET 2.
    // Before the fix ChargeUp NDR, Stride Lab OM etc. were missed (CS showed 5/10).
    const counts = [...page.matchAll(/Brands (\d+)\/10/g)].map((m) => Number(m[1]));
    expect(counts.sort((x, y) => y - x)).toEqual([10, 5, 3, 3, 2]);
  });

  it('counts one understaffed brand for gaps on two of its processes', () => {
    const rostersWithGaps = { '2026-12': roster([gap(1, 'CS'), gap(2, 'NDR')]) };
    const page = text(render(MonthlyRosterView, raw, null, rostersWithGaps));
    expect(page).toContain('Fully Covered 9 / 10');
    expect(page).toMatch(/Understaffed 1 Conflicts Flagged 2/);
    expect(text(render(DashboardView, raw, null, rostersWithGaps))).toContain('1 Brand Understaffed');
  });

  it('a conflict that is not a gap does not make a brand understaffed', () => {
    const leave = { ...gap(3, 'CS'), issue_code: 'LEAVE_CONFLICT', brand_process_id: null, brand_name: null,
                    process_code: null, employee_id: 32, employee_code: 'DS-1032', message: 'DS-1032 works on leave.' };
    const page = text(render(MonthlyRosterView, raw, null, { '2026-12': roster([leave]) }));
    expect(page).toContain('Fully Covered 10 / 10');
    expect(page).toMatch(/Understaffed 0 Conflicts Flagged 1/);
    expect(text(render(DashboardView, raw, null, { '2026-12': roster([leave]) }))).toContain('No Brands Understaffed');
  });
});

describe('dashboard leave list for an employee who owns two brands', () => {
  // DS-1032 owns PixelPort (main brand) and ChargeUp, and is on approved leave.
  function withLeave(pixelModel: 'MULTI_RESOURCE' | 'SINGLE_RESOURCE', chargeModel: 'MULTI_RESOURCE' | 'SINGLE_RESOURCE'): RawData {
    const raw = buildMultiBrandFixture();
    raw.brands = raw.brands.map((b) =>
      b.code === 'PIXELPORT' ? { ...b, staffing_model: pixelModel } : b.code === 'CHARGEUP' ? { ...b, staffing_model: chargeModel } : b,
    );
    raw.leaves = [{
      id: 50, employee_id: 32, employee_code: 'DS-1032', employee_name: 'Owner 1032', leave_type: 'PLANNED',
      start_date: '2026-12-15', end_date: '2026-12-16', days: 2, status: 'APPROVED', reason: null,
      requested_at: '2026-12-01T09:00:00Z', decided_at: '2026-12-02T09:00:00Z',
    }];
    return raw;
  }

  it('lists both brands and asks for review when the second brand is single-owner', () => {
    const page = text(render(DashboardView, withLeave('MULTI_RESOURCE', 'SINGLE_RESOURCE')));
    expect(page).toContain('Owner 1032 • ChargeUp Mobility, PixelPort Accessories');
    expect(page).toMatch(/Pending backup Review/);
    expect(page).not.toContain('Covered by team');
  });

  it('still shows covered when every owned brand has a team', () => {
    const page = text(render(DashboardView, withLeave('MULTI_RESOURCE', 'MULTI_RESOURCE')));
    expect(page).toMatch(/Covered by team Covered/);
  });
});
