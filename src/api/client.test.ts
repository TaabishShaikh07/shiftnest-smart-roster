import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient, describeError, MAX_PAGE_SIZE } from './client';

type Call = { url: string; init: RequestInit };

function fakeFetch(responder: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    calls.push(call);
    return responder(call);
  });
  return { fetchImpl: fn as unknown as typeof fetch, calls };
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('createApiClient', () => {
  it('uses same-origin /api URLs and sends no credentials', async () => {
    const { fetchImpl, calls } = fakeFetch(() => json({ id: 1 }, 201));
    const client = createApiClient({ fetchImpl });
    await client.holidays.create({ holiday_date: '2027-08-15', name: 'Independence Day' });

    expect(calls[0].url).toBe('/api/holidays');
    expect(calls[0].init.method).toBe('POST');
    expect(JSON.parse(String(calls[0].init.body))).toEqual({ holiday_date: '2027-08-15', name: 'Independence Day' });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers['Content-Type']).toBe('application/json');
    expect(Object.keys(headers).map((h) => h.toLowerCase())).not.toContain('authorization');
    expect(calls[0].init.credentials).toBeUndefined();
  });

  it('fetches every page of a list and passes filters', async () => {
    const total = MAX_PAGE_SIZE + 2;
    const { fetchImpl, calls } = fakeFetch(({ url }) => {
      const offset = Number(new URL(url, 'http://x').searchParams.get('offset'));
      const count = Math.min(MAX_PAGE_SIZE, total - offset);
      return json({
        items: Array.from({ length: count }, (_, i) => ({ id: offset + i })),
        total,
        limit: MAX_PAGE_SIZE,
        offset,
      });
    });
    const client = createApiClient({ fetchImpl });
    const items = await client.leaves.list({ status: 'APPROVED', from_date: undefined });

    expect(items).toHaveLength(total);
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toBe(`/api/leaves?status=APPROVED&limit=${MAX_PAGE_SIZE}&offset=0`);
    expect(calls[1].url).toContain(`offset=${MAX_PAGE_SIZE}`);
  });

  it('turns the backend error body into an ApiError with code and field', async () => {
    const { fetchImpl } = fakeFetch(() =>
      json(
        {
          error: {
            code: 'overlap',
            message: 'This leave overlaps another pending or approved leave for the same employee.',
            field: null,
            details: null,
          },
        },
        409,
      ),
    );
    const client = createApiClient({ fetchImpl });
    const err = await client.leaves.update(3, { status: 'APPROVED' }).catch((e) => e);

    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ status: 409, code: 'overlap' });
    expect(describeError(err)).toMatch(/overlaps/);
  });

  it('adds the field name to validation messages', () => {
    const err = new ApiError(422, 'validation_error', 'end_date must be on or after start_date.', 'end_date');
    expect(describeError(err)).toBe('end_date must be on or after start_date. (end_date)');
  });

  it('returns undefined for 204 responses', async () => {
    const { fetchImpl, calls } = fakeFetch(() => new Response(null, { status: 204 }));
    const client = createApiClient({ fetchImpl });
    await expect(client.holidays.remove(4)).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({ url: '/api/holidays/4', init: { method: 'DELETE' } });
  });

  it('explains when the backend is not reachable', async () => {
    const down = createApiClient({
      fetchImpl: (async () => {
        throw new TypeError('Failed to fetch');
      }) as unknown as typeof fetch,
    });
    await expect(down.pods.list()).rejects.toMatchObject({ code: 'network_error', status: 0 });

    // The Vite proxy answers 502/504 with a non-JSON body when uvicorn is down.
    const proxy = createApiClient({ fetchImpl: fakeFetch(() => new Response('Bad gateway', { status: 502 })).fetchImpl });
    const err = await proxy.pods.list().catch((e) => e);
    expect(err).toMatchObject({ code: 'http_error', status: 502 });
    expect(err.message).toMatch(/backend running/);
  });

  it('times out slow requests', async () => {
    const hanging = createApiClient({
      timeoutMs: 10,
      fetchImpl: ((_: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        })) as unknown as typeof fetch,
    });
    await expect(hanging.dashboard.summary()).rejects.toMatchObject({ code: 'timeout' });
  });
});
