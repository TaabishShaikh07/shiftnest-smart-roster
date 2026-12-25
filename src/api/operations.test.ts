import { describe, expect, it } from 'vitest';
import { ApiError, createApiClient } from './client';
import { buildFixture } from './fixtures';
import { buildDirectory } from './mappers';
import * as ops from './operations';

/** A fetch stub that records requests and answers from a route table. */
function recordingClient(fail?: (method: string, path: string) => boolean) {
  const log: string[] = [];
  let nextId = 500;
  const fetchImpl = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const path = String(input).replace(/^\/api/, '').split('?')[0];
    log.push(`${method} ${path}${init?.body ? ` ${init.body}` : ''}`);
    if (fail?.(method, path)) {
      return new Response(JSON.stringify({ error: { code: 'duplicate', message: 'Already exists.', field: null } }), {
        status: 409,
      });
    }
    if (method === 'DELETE') return new Response(null, { status: 204 });
    const body = init?.body ? JSON.parse(String(init.body)) : {};
    return new Response(JSON.stringify({ id: nextId++, ...body }), { status: method === 'POST' ? 201 : 200 });
  }) as typeof fetch;
  return { client: createApiClient({ fetchImpl }), log };
}

describe('operations', () => {
  const raw = buildFixture();
  const dir = buildDirectory(raw);
  const diya = dir.employees.find((e) => e.id === 'DS-1002')!;

  it('creates an employee, then their assignments and preferred day off', async () => {
    const { client, log } = recordingClient();
    const result = await ops.createEmployee(client, raw, {
      name: 'Test Person',
      role: 'Ops Associate',
      pod: 'Pod Alpha',
      brand: 'VelvetSkin Organics',
      processes: ['CS', 'Order Mgmt'],
      prefOff: 2,
      model: '365',
      status: 'Active',
      isPrimaryOwner: false,
      email: 'test.person@example.com',
    });
    expect(result).toEqual({ code: 'DS-1010', warnings: [] });
    expect(log).toEqual([
      'POST /employees {"code":"DS-1010","full_name":"Test Person","email":"test.person@example.com","job_title":"Ops Associate","pod_id":1,"status":"ACTIVE"}',
      'POST /assignments {"employee_id":500,"brand_process_id":110,"assignment_role":"PRIMARY"}',
      'POST /assignments {"employee_id":500,"brand_process_id":111,"assignment_role":"PRIMARY"}',
      'POST /weekly-off-rules {"employee_id":500,"day_of_week":2,"rule_type":"PREFERRED"}',
    ]);
  });

  it('validates the assignment edit before creating the employee', async () => {
    const { client, log } = recordingClient();
    await expect(
      ops.createEmployee(client, raw, {
        ...diya,
        name: 'Nope',
        brand: 'AuraFit Athleisure',
        processes: ['ACC'],
      }),
    ).rejects.toThrow(/does not run/);
    expect(log).toEqual([]);
  });

  it('sends nothing when an edit changes nothing', async () => {
    const { client, log } = recordingClient();
    await ops.updateEmployee(client, raw, diya, { ...diya });
    expect(log).toEqual([]);
  });

  it('saves profile, assignment and weekly-off changes in order', async () => {
    const { client, log } = recordingClient();
    await ops.updateEmployee(client, raw, diya, {
      ...diya,
      role: 'Senior Specialist',
      pod: 'Pod Bravo',
      processes: ['CS'],
      prefOff: 4,
    });
    expect(log).toEqual([
      'PATCH /employees/2 {"job_title":"Senior Specialist","pod_id":2}',
      'DELETE /assignments/1003',
      'PATCH /weekly-off-rules/3 {"day_of_week":4}',
    ]);
  });

  it('stops at the first failed call and surfaces the API error', async () => {
    const { client, log } = recordingClient((method, path) => method === 'PATCH' && path.startsWith('/employees'));
    const err = await ops
      .updateEmployee(client, raw, diya, { ...diya, name: 'Diya K', processes: ['CS'] })
      .catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(log).toHaveLength(1);
  });

  it('maps leave, holiday and brand saves to the right endpoints', async () => {
    const { client, log } = recordingClient();
    await ops.createLeave(client, raw, {
      employeeId: 'DS-1009',
      month: '2027-01',
      days: [8, 9],
      type: 'Planned Leave',
      status: 'Approved',
      reason: 'Family celebration',
    });
    await ops.setLeaveStatus(client, dir.leaves[1], 'Rejected');
    await ops.createHoliday(client, { name: ' Founders Day ', date: '2027-03-01' });
    await ops.deleteHoliday(client, dir.holidays[0]);
    await ops.createBrand(client, raw, { ...dir.brands[0], name: 'GlowCraft D2C' });
    await ops.updateBrand(client, raw, dir.brands[0], { ...dir.brands[0], category: 'Lifestyle', calendarModel: 'MON_SAT_EX_HOL' });
    expect(log).toEqual([
      'POST /leaves {"employee_id":9,"leave_type":"PLANNED","start_date":"2027-01-08","end_date":"2027-01-09","status":"APPROVED","reason":"Family celebration"}',
      'PATCH /leaves/7 {"status":"REJECTED"}',
      'POST /holidays {"holiday_date":"2027-03-01","name":"Founders Day"}',
      'DELETE /holidays/1',
      'POST /brands {"code":"GLOWCRAFTD2C","name":"GlowCraft D2C","pod_id":2,"category":null}',
      // AuraFit already runs Mon-Sat, so only the brand field changes.
      'PATCH /brands/12 {"category":"Lifestyle"}',
    ]);
  });

  it('saves calendar and minimum staff on every process of the brand', async () => {
    const { client, log } = recordingClient();
    const glow = dir.brands.find((b) => b.name === 'GlowCraft D2C')!;
    await ops.updateBrand(client, raw, glow, { ...glow, calendarModel: 'MON_SAT_EX_HOL', minDailyStaff: 3 });
    expect(log).toEqual([
      'PATCH /brand-processes/100 {"calendar_type":"MON_SAT_EXCEPT_HOLIDAYS","min_staff":3}',
      'PATCH /brand-processes/101 {"calendar_type":"MON_SAT_EXCEPT_HOLIDAYS","min_staff":3}',
      'PATCH /brand-processes/102 {"calendar_type":"MON_SAT_EXCEPT_HOLIDAYS","min_staff":3}',
    ]);
  });
});
