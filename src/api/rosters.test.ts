import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from './client';
import { buildFixture } from './fixtures';
import { buildDirectory, rosterConflicts, rosterMatrix } from './mappers';
import type { ApiRoster, ApiRosterIssue } from './types';

const dir = buildDirectory(buildFixture());

function issue(over: Partial<ApiRosterIssue>): ApiRosterIssue {
  return {
    id: 1, issue_date: '2027-01-14', severity: 'HARD', issue_code: 'UNCOVERED_DAY', brand_process_id: 100,
    employee_id: null, employee_code: null, brand_name: 'GlowCraft D2C', process_code: 'ACC',
    message: 'GlowCraft D2C / ACC has 0 of 1 required staff on 2027-01-14.',
    details: { suggested_backups: ['DS-1002'] }, status: 'OPEN', resolution_note: null, ...over,
  };
}

const roster: ApiRoster = {
  id: 5, month: '2027-01-01', version: 2, status: 'DRAFT', based_on_roster_id: 4, generated_by: 'Ops',
  generated_at: '2027-01-01T00:00:00Z', published_at: null, days_in_month: 3,
  rows: [{ employee_id: 1, employee_code: 'DS-1001', employee_name: 'Aarav Mehta', statuses: ['W', 'WO', 'L'], manual_days: [2] }],
  issues: [
    issue({}),
    issue({ id: 2, issue_code: 'LEAVE_CONFLICT', brand_process_id: null, brand_name: null, process_code: null,
            employee_id: 1, employee_code: 'DS-1001', message: 'DS-1001 works on leave.', details: {} }),
    issue({ id: 3, severity: 'SOFT', issue_code: 'BACKUP_COVER' }),
    issue({ id: 4, status: 'ACKNOWLEDGED', resolution_note: 'ok' }),
  ],
  summary: { open_hard: 2, open_soft: 1, manual_cells: 1, working_shifts: 1 },
};

describe('roster mappers', () => {
  it('turns backend rows into the screen matrix', () => {
    expect(rosterMatrix(roster)).toEqual({ 'DS-1001': ['W', 'WO', 'L'] });
  });

  it('shows only open HARD validator issues, with the suggested backup', () => {
    const items = rosterConflicts(roster, '2027-01', dir.brands, dir.employees);
    expect(items.map((i) => i.id)).toEqual(['issue-1', 'issue-2']);
    expect(items[0]).toMatchObject({ days: [14], type: 'Understaffed Day', suggestedBackupId: 'DS-1002', employeeName: 'Unstaffed' });
    expect(items[0].brandName).toContain('GlowCraft D2C');
    expect(items[1]).toMatchObject({ employeeId: 'DS-1001', type: 'Single-Resource Leave', severity: 'Critical' });
  });

  it('carries the plain brand name and whether the issue is a staffing gap', () => {
    const items = rosterConflicts(roster, '2027-01', dir.brands, dir.employees);
    expect(items[0]).toMatchObject({ brand: 'GlowCraft D2C', brandName: 'GlowCraft D2C / ACC', isGap: true });
    // A leave conflict has no brand process: it uses the person's brand and is not a gap.
    expect(items[1]).toMatchObject({ brand: 'GlowCraft D2C', isGap: false });
  });

  it('says so when no backup is eligible', () => {
    const items = rosterConflicts({ ...roster, issues: [issue({ details: { suggested_backups: [] } })] }, '2027-01', dir.brands, dir.employees);
    expect(items[0].suggestedBackupId).toBe('');
    expect(items[0].reason).toContain('No eligible backup');
  });
});

describe('roster client', () => {
  const calls: string[] = [];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? 'GET'} ${url} ${init?.body ?? ''}`.trim());
    if (url.includes('/latest')) {
      return new Response(JSON.stringify({ error: { code: 'not_found', message: 'Roster not found.' } }), {
        status: 404, headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response(JSON.stringify(roster), { status: 200, headers: { 'Content-Type': 'application/json' } });
  }) as unknown as typeof fetch;
  const client = createApiClient({ fetchImpl });

  it('maps to the roster endpoints and treats a missing roster as null', async () => {
    expect(await client.rosters.latest('2027-01-01')).toBeNull();
    await client.rosters.generate({ month: '2027-01-01', preserve_manual: true });
    await client.rosters.editCell(5, { employee_id: 1, work_date: '2027-01-02', status: 'W' });
    await client.rosters.validate(5);
    await client.rosters.publish(5, { force: false });
    await client.rosters.updateIssue(5, 9, { status: 'RESOLVED', resolution_note: 'Covered by backup' });
    expect(calls).toEqual([
      'GET /api/rosters/latest?month=2027-01-01',
      'POST /api/rosters/generate {"month":"2027-01-01","preserve_manual":true}',
      'PATCH /api/rosters/5/entries {"employee_id":1,"work_date":"2027-01-02","status":"W"}',
      'POST /api/rosters/5/validate {}',
      'POST /api/rosters/5/publish {"force":false}',
      'PATCH /api/rosters/5/issues/9 {"status":"RESOLVED","resolution_note":"Covered by backup"}',
    ]);
  });
});
