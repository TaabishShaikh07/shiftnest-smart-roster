/**
 * Test helper for the live-backend tests (never imported by the app).
 *
 * Node's fetch has no cookie jar, so this keeps the session cookie the backend
 * sets at sign-in and sends it back, like a browser would. Credentials come
 * from API_INTEGRATION_USER / API_INTEGRATION_PASSWORD (a user created with
 * `python -m app.cli create-user` in the disposable test database).
 */
import { createApiClient } from './client';

declare const process: { env: Record<string, string | undefined> };

export function cookieFetch(): typeof fetch {
  let cookie = '';
  return (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (cookie) headers.set('Cookie', cookie);
    const response = await fetch(input, { ...init, headers });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    return response;
  }) as typeof fetch;
}

export function liveClient(baseUrl: string) {
  return createApiClient({ baseUrl, fetchImpl: cookieFetch() });
}

export async function signIn(client: ReturnType<typeof createApiClient>) {
  const username = process.env.API_INTEGRATION_USER;
  const password = process.env.API_INTEGRATION_PASSWORD;
  if (!username || !password) {
    throw new Error('Set API_INTEGRATION_USER and API_INTEGRATION_PASSWORD (a MANAGER user) for live tests.');
  }
  return client.auth.login(username, password);
}
