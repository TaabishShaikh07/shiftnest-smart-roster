/**
 * End-to-end check of the frontend API layer against a running backend.
 *
 * Skipped unless API_INTEGRATION_URL points at a FastAPI server whose
 * database holds the Supabase seed (supabase/seed.sql), for example:
 *
 *   API_INTEGRATION_URL=http://127.0.0.1:8000 API_INTEGRATION_USER=... \
 *   API_INTEGRATION_PASSWORD=... npm test
 *
 * The user must be a MANAGER (the test creates, edits and deletes records).
 *
 * Use a disposable or local database: the test creates records and deletes
 * them again at the end, even when an assertion fails.
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiError, createApiClient } from './client';
import { cookieFetch, signIn } from './liveSession';
import { buildDirectory, type RawData } from './mappers';
import * as ops from './operations';

// Node's process global (tsconfig only includes browser types).
declare const process: { env: Record<string, string | undefined> };

const baseUrl = process.env.API_INTEGRATION_URL;
const client = createApiClient({ baseUrl: baseUrl ?? 'http://unused', fetchImpl: cookieFetch() });

const cleanup: (() => Promise<unknown>)[] = [];
afterAll(async () => {
  for (const undo of cleanup.reverse()) {
    try {
      await undo();
    } catch {
      // Already gone (for example deleted by the test itself).
    }
  }
});

async function load(): Promise<{ raw: RawData; dir: ReturnType<typeof buildDirectory> }> {
  const raw = await ops.loadRawData(client);
  return { raw, dir: buildDirectory(raw) };
}

describe.skipIf(!baseUrl)('frontend API layer against the real backend', () => {
  beforeAll(async () => {
    const user = await signIn(client);
    expect(user.role).toBe('MANAGER');
  });

  it('refuses requests without a session', async () => {
    const anonymous = createApiClient({ baseUrl });
    const err = await anonymous.employees.list().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect((err as ApiError).status).toBe(401);
    const wrong = await anonymous.auth.login('nobody.here', 'not a password').catch((e: unknown) => e);
    expect((wrong as ApiError).code).toBe('invalid_credentials');
  });

  it('loads the seed data and matches the dashboard computed in SQL', async () => {
    const { raw, dir } = await load();
    expect(raw.pods.map((p) => p.code)).toEqual(['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO']);
    expect(raw.processes).toHaveLength(5);
    expect(raw.employees).toHaveLength(34);
    expect(raw.brands).toHaveLength(25);
    expect(raw.assignments).toHaveLength(153);
    expect(raw.leaves).toHaveLength(12);
    expect(raw.holidays).toHaveLength(8);
    expect(raw.compOffs).toHaveLength(4);
    expect(dir.employees.find((e) => e.id === 'DS-1001')).toMatchObject({
      name: 'Aarav Mehta',
      pod: 'Pod Alpha',
      email: 'aarav.mehta@example.com',
    });

    const summary = await client.dashboard.summary();
    expect(summary.employees.total).toBe(dir.employees.length);
    expect(summary.employees.notice).toBe(dir.employees.filter((e) => e.status === 'Notice').length);
    expect(summary.brands.single_resource).toBe(dir.brands.filter((b) => b.staffingModel === 'Single Owner').length);
    expect(summary.brands.multi_resource).toBe(dir.brands.filter((b) => b.staffingModel === 'Multi-Staff').length);
    expect(summary.pods.map((p) => p.employee_count)).toEqual(
      dir.pods.map((p) => dir.employees.filter((e) => e.pod === p.name).length),
    );
  });

  it('creates, edits and reloads an employee with assignments and a weekly off', async () => {
    let { raw, dir } = await load();
    const brand = dir.brands.find((b) => b.id === 'GLOWCRAFT')!;
    const backup = dir.brands.find((b) => b.id === 'VELVETSKIN')!;
    const { code } = await ops.createEmployee(client, raw, {
      name: 'Integration Test Person',
      role: 'Ops Associate',
      pod: brand.pod,
      brand: brand.name,
      processes: ['CS'],
      prefOff: 2,
      model: '365',
      status: 'Active',
      isPrimaryOwner: false,
      email: 'integration.test.person@example.com',
    });
    ({ raw, dir } = await load());
    const created = dir.employees.find((e) => e.id === code)!;
    cleanup.push(() => client.employees.remove(created.apiId!));
    expect(created).toMatchObject({ brand: brand.name, processes: ['CS'], prefOff: 2, isPrimaryOwner: true });

    await ops.updateEmployee(client, raw, created, {
      ...created,
      role: 'Senior Specialist',
      status: 'Notice',
      prefOff: 5,
      backupForBrand: backup.name,
    });
    ({ raw, dir } = await load());
    expect(dir.employees.find((e) => e.id === code)).toMatchObject({
      role: 'Senior Specialist',
      status: 'Notice',
      prefOff: 5,
      backupForBrand: backup.name,
    });
    const summary = await client.dashboard.summary();
    expect(summary.employees.total).toBe(35);
  });

  it('saves leaves and holidays and reports conflicts from the database', async () => {
    let { raw, dir } = await load();
    const leave = await ops.createLeave(client, raw, {
      employeeId: 'DS-1003',
      month: '2027-01',
      days: [20, 21],
      type: 'Casual Leave',
      status: 'Pending',
      reason: 'Integration test leave',
    });
    cleanup.push(() => client.leaves.remove(leave.id));
    ({ raw, dir } = await load());
    const saved = dir.leaves.find((l) => l.apiId === leave.id)!;
    expect(saved).toMatchObject({ month: '2027-01', days: [20, 21], status: 'Pending', type: 'Casual Leave' });

    await ops.setLeaveStatus(client, saved, 'Approved');
    ({ dir } = await load());
    expect(dir.leaves.find((l) => l.apiId === leave.id)?.status).toBe('Approved');

    // An overlapping leave is rejected by the database exclusion constraint.
    const overlap = await ops
      .createLeave(client, raw, {
        employeeId: 'DS-1003',
        month: '2027-01',
        days: [21],
        type: 'Sick Leave',
        status: 'Pending',
        reason: '',
      })
      .catch((e) => e);
    expect(overlap).toBeInstanceOf(ApiError);
    expect(overlap).toMatchObject({ status: 409, code: 'overlap' });

    const holiday = await ops.createHoliday(client, { name: 'Integration Day', date: '2027-03-03' });
    cleanup.push(() => client.holidays.remove(holiday.id));
    ({ dir } = await load());
    const savedHoliday = dir.holidays.find((h) => h.apiId === holiday.id)!;
    expect(savedHoliday).toMatchObject({ month: '2027-03', day: 3 });
    await ops.deleteHoliday(client, savedHoliday);
    ({ dir } = await load());
    expect(dir.holidays.some((h) => h.apiId === holiday.id)).toBe(false);

    const duplicate = await ops.createHoliday(client, { name: 'Again', date: '2026-12-25' }).catch((e) => e);
    expect(duplicate).toMatchObject({ status: 409, code: 'duplicate' });
  });

  it('creates and edits a brand', async () => {
    let { raw, dir } = await load();
    const created = await ops.createBrand(client, raw, {
      name: 'Integration Test Brand',
      pod: 'Pod Echo',
      staffingModel: 'Single Owner',
      calendarModel: '365',
      primaryOwnerId: '',
      slaTarget: null,
      minDailyStaff: 1,
      category: 'Testing',
    });
    cleanup.push(() => client.brands.remove(created.id));
    ({ raw, dir } = await load());
    const brand = dir.brands.find((b) => b.apiId === created.id)!;
    expect(brand).toMatchObject({ id: 'INTEGRATIONTESTBRAND', pod: 'Pod Echo', staffingModel: 'Unstaffed' });

    await ops.updateBrand(client, raw, brand, { ...brand, category: 'Lifestyle', pod: 'Pod Delta' });
    ({ dir } = await load());
    expect(dir.brands.find((b) => b.apiId === created.id)).toMatchObject({ category: 'Lifestyle', pod: 'Pod Delta' });
  });
});
