import { describe, expect, it, vi } from 'vitest';
import { ApiError, createApiClient } from './client';

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const USER = { id: 1, username: 'priya', display_name: 'Priya Shah', role: 'PLANNER', permissions: ['read'] };

describe('auth in the API client', () => {
  it('sends the CSRF header on every request and never an Authorization header', async () => {
    const seen: Headers[] = [];
    const fetchImpl = vi.fn(async (_: RequestInfo | URL, init?: RequestInit) => {
      seen.push(new Headers(init?.headers));
      return json(USER);
    }) as unknown as typeof fetch;
    const client = createApiClient({ fetchImpl });
    await client.auth.login('priya', 'secret passphrase');
    await client.auth.me();
    for (const headers of seen) {
      expect(headers.get('X-Requested-With')).toBe('DataStraw');
      expect(headers.get('Authorization')).toBeNull();
    }
    expect((fetchImpl as unknown as { mock: { calls: [string, RequestInit][] } }).mock.calls[0][0]).toBe('/api/auth/login');
  });

  it('reports a 401 through onUnauthorized, except for a failed sign-in', async () => {
    const onUnauthorized = vi.fn();
    const fetchImpl = (async () =>
      json({ error: { code: 'not_authenticated', message: 'Sign in to continue.' } }, 401)) as unknown as typeof fetch;
    const client = createApiClient({ fetchImpl, onUnauthorized });
    await expect(client.auth.login('x', 'y')).rejects.toBeInstanceOf(ApiError);
    expect(onUnauthorized).not.toHaveBeenCalled();
    const err = await client.employees.list().catch((e: unknown) => e);
    expect((err as ApiError).status).toBe(401);
    expect((err as ApiError).message).toBe('Sign in to continue.');
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('logs out with a POST and handles the empty 204 reply', async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method} ${String(url)}`);
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    await expect(createApiClient({ fetchImpl }).auth.logout()).resolves.toBeUndefined();
    expect(calls).toEqual(['POST /api/auth/logout']);
  });
});
