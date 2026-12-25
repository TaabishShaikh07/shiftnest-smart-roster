/**
 * Centralised, typed client for the FastAPI backend.
 *
 * - All URLs are relative to `/api`. In development the Vite dev server
 *   proxies `/api` to uvicorn (see vite.config.ts); in production Vercel
 *   rewrites `/api` to the Python function. The browser never talks to the
 *   database and this file holds no credentials or keys.
 * - Signing in sets an HttpOnly session cookie that JavaScript cannot read;
 *   the browser sends it automatically on same-origin requests. Every request
 *   also carries the `X-Requested-With` header the backend requires on
 *   changes (CSRF protection). A 401 is reported through `onUnauthorized`.
 * - Every non-2xx response becomes an `ApiError` carrying the backend's
 *   `{"error": {code, message, field}}` payload, so screens can show the
 *   backend's own message.
 */
import type {
  ApiAssignment,
  ApiAssignmentCreate,
  ApiAssignmentRole,
  ApiBrand,
  ApiBrandCreate,
  ApiBrandDetail,
  ApiBrandUpdate,
  ApiCompOff,
  ApiCompOffCreate,
  ApiCompOffUpdate,
  ApiDashboardSummary,
  ApiEmployee,
  ApiEmployeeCreate,
  ApiEmployeeUpdate,
  ApiErrorBody,
  ApiHoliday,
  ApiHolidayCreate,
  ApiId,
  ApiLeave,
  ApiLeaveCreate,
  ApiLeaveUpdate,
  ApiPod,
  ApiProcess,
  ApiRoster,
  ApiShiftStatus,
  ApiUser,
  ApiWeeklyOffCreate,
  ApiWeeklyOffRule,
  ApiWeeklyOffType,
  Page,
} from './types';

/** Largest page the backend accepts (`limit` is 1-500). */
export const MAX_PAGE_SIZE = 500;
const DEFAULT_TIMEOUT_MS = 20_000;

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly field: string | null;

  constructor(status: number, code: string, message: string, field: string | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.field = field;
  }
}

/** A short, user-facing description of any error thrown by the client. */
export function describeError(err: unknown): string {
  if (err instanceof ApiError) {
    return err.field && err.code === 'validation_error'
      ? `${err.message} (${err.field})`
      : err.message;
  }
  if (err instanceof Error && err.message) return err.message;
  return 'Unexpected error.';
}

type Query = Record<string, string | number | boolean | null | undefined>;

export interface ApiClientOptions {
  /** Prefix put before `/api`; empty in the browser (same origin). */
  baseUrl?: string;
  /** Injected for tests; defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  /** Called when the server answers 401 (no session or it expired), except for sign-in itself. */
  onUnauthorized?: () => void;
}

/** Header the backend requires on every change (see backend app/auth/deps.py). */
export const CSRF_HEADER = { 'X-Requested-With': 'DataStraw' } as const;

/** Window event the default client fires on a 401, so the app can show the sign-in screen. */
export const UNAUTHORIZED_EVENT = 'datastraw:unauthorized';

function buildQuery(query?: Query): string {
  if (!query) return '';
  const params = new URLSearchParams();
  Object.entries(query).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') params.set(key, String(value));
  });
  const text = params.toString();
  return text ? `?${text}` : '';
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  const error = (value as ApiErrorBody | null)?.error;
  return typeof error === 'object' && error !== null && typeof error.message === 'string';
}

export function createApiClient(options: ApiClientOptions = {}) {
  const baseUrl = (options.baseUrl ?? '').replace(/\/$/, '');
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => fetch(...args));
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;

  async function request<T>(method: string, path: string, body?: unknown, query?: Query): Promise<T> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/api${path}${buildQuery(query)}`, {
        method,
        headers: body === undefined ? { Accept: 'application/json', ...CSRF_HEADER } : {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          ...CSRF_HEADER,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: controller.signal,
      });
    } catch (err) {
      const timedOut = (err as Error)?.name === 'AbortError';
      throw new ApiError(
        0,
        timedOut ? 'timeout' : 'network_error',
        timedOut
          ? 'The server took too long to respond.'
          : 'Cannot reach the API server. Is the backend running?',
      );
    } finally {
      clearTimeout(timer);
    }

    if (response.status === 204) return undefined as T;

    const text = await response.text();
    let payload: unknown = undefined;
    if (text) {
      try {
        payload = JSON.parse(text);
      } catch {
        payload = undefined;
      }
    }

    if (!response.ok) {
      if (response.status === 401 && path !== '/auth/login') options.onUnauthorized?.();
      if (isErrorBody(payload)) {
        const { code, message, field } = payload.error;
        throw new ApiError(response.status, code || 'error', message, field ?? null);
      }
      throw new ApiError(
        response.status,
        'http_error',
        response.status === 404 || response.status >= 502
          ? 'The API server is not available. Is the backend running?'
          : `Request failed (HTTP ${response.status}).`,
      );
    }
    if (payload === undefined) {
      throw new ApiError(response.status, 'invalid_response', 'The server sent an unreadable response.');
    }
    return payload as T;
  }

  /** Fetches every page of a list endpoint. */
  async function listAll<T>(path: string, query: Query = {}): Promise<T[]> {
    const items: T[] = [];
    for (let offset = 0; ; offset += MAX_PAGE_SIZE) {
      const page = await request<Page<T>>('GET', path, undefined, {
        ...query,
        limit: MAX_PAGE_SIZE,
        offset,
      });
      items.push(...page.items);
      if (page.items.length === 0 || items.length >= page.total) return items;
    }
  }

  const get = <T>(path: string, query?: Query) => request<T>('GET', path, undefined, query);
  const post = <T>(path: string, body: unknown) => request<T>('POST', path, body);
  const patch = <T>(path: string, body: unknown) => request<T>('PATCH', path, body);
  const del = (path: string) => request<void>('DELETE', path);

  return {
    request,
    listAll,

    health: () => get<{ status: string }>('/health'),

    employees: {
      list: (query?: { pod_id?: ApiId; status?: string; q?: string }) =>
        listAll<ApiEmployee>('/employees', query),
      create: (body: ApiEmployeeCreate) => post<ApiEmployee>('/employees', body),
      update: (id: ApiId, body: ApiEmployeeUpdate) => patch<ApiEmployee>(`/employees/${id}`, body),
      remove: (id: ApiId) => del(`/employees/${id}`),
    },
    pods: {
      list: () => listAll<ApiPod>('/pods'),
    },
    brands: {
      list: (query?: { pod_id?: ApiId; is_active?: boolean; q?: string }) =>
        listAll<ApiBrand>('/brands', query),
      get: (id: ApiId) => get<ApiBrandDetail>(`/brands/${id}`),
      create: (body: ApiBrandCreate) => post<ApiBrand>('/brands', body),
      update: (id: ApiId, body: ApiBrandUpdate) => patch<ApiBrand>(`/brands/${id}`, body),
      remove: (id: ApiId) => del(`/brands/${id}`),
    },
    processes: {
      list: () => listAll<ApiProcess>('/processes'),
    },
    brandProcesses: {
      update: (id: ApiId, body: { calendar_type?: string; min_staff?: number; is_active?: boolean }) =>
        patch<unknown>(`/brand-processes/${id}`, body),
    },
    assignments: {
      list: (query?: { employee_id?: ApiId; brand_id?: ApiId; assignment_role?: ApiAssignmentRole }) =>
        listAll<ApiAssignment>('/assignments', query),
      create: (body: ApiAssignmentCreate) => post<ApiAssignment>('/assignments', body),
      update: (id: ApiId, role: ApiAssignmentRole) =>
        patch<ApiAssignment>(`/assignments/${id}`, { assignment_role: role }),
      remove: (id: ApiId) => del(`/assignments/${id}`),
    },
    weeklyOffRules: {
      list: (query?: { employee_id?: ApiId }) => listAll<ApiWeeklyOffRule>('/weekly-off-rules', query),
      create: (body: ApiWeeklyOffCreate) => post<ApiWeeklyOffRule>('/weekly-off-rules', body),
      update: (id: ApiId, body: { day_of_week?: number; rule_type?: ApiWeeklyOffType }) =>
        patch<ApiWeeklyOffRule>(`/weekly-off-rules/${id}`, body),
      remove: (id: ApiId) => del(`/weekly-off-rules/${id}`),
    },
    leaves: {
      list: (query?: { employee_id?: ApiId; status?: string; from_date?: string; to_date?: string }) =>
        listAll<ApiLeave>('/leaves', query),
      create: (body: ApiLeaveCreate) => post<ApiLeave>('/leaves', body),
      update: (id: ApiId, body: ApiLeaveUpdate) => patch<ApiLeave>(`/leaves/${id}`, body),
      remove: (id: ApiId) => del(`/leaves/${id}`),
    },
    holidays: {
      list: (query?: { year?: number; from_date?: string; to_date?: string }) =>
        listAll<ApiHoliday>('/holidays', query),
      create: (body: ApiHolidayCreate) => post<ApiHoliday>('/holidays', body),
      update: (id: ApiId, body: Partial<ApiHolidayCreate>) => patch<ApiHoliday>(`/holidays/${id}`, body),
      remove: (id: ApiId) => del(`/holidays/${id}`),
    },
    compOffs: {
      list: (query?: { employee_id?: ApiId; status?: string }) => listAll<ApiCompOff>('/comp-offs', query),
      create: (body: ApiCompOffCreate) => post<ApiCompOff>('/comp-offs', body),
      update: (id: ApiId, body: ApiCompOffUpdate) => patch<ApiCompOff>(`/comp-offs/${id}`, body),
      remove: (id: ApiId) => del(`/comp-offs/${id}`),
    },
    auth: {
      login: (username: string, password: string) => post<ApiUser>('/auth/login', { username, password }),
      logout: () => post<void>('/auth/logout', {}),
      me: () => get<ApiUser>('/auth/me'),
    },
    rosters: {
      /** Latest version for the month, or null when none was generated yet. */
      latest: async (month: string): Promise<ApiRoster | null> => {
        try {
          return await get<ApiRoster>('/rosters/latest', { month });
        } catch (err) {
          if (err instanceof ApiError && err.status === 404 && err.code === 'not_found') return null;
          throw err;
        }
      },
      generate: (body: { month: string; preserve_manual?: boolean }) =>
        post<ApiRoster>('/rosters/generate', body),
      editCell: (
        id: ApiId,
        body: { employee_id: ApiId; work_date: string; status: ApiShiftStatus; note?: string },
      ) => patch<ApiRoster>(`/rosters/${id}/entries`, body),
      updateIssue: (
        id: ApiId,
        issueId: ApiId,
        body: { status: 'OPEN' | 'ACKNOWLEDGED' | 'RESOLVED'; resolution_note?: string },
      ) => patch<ApiRoster>(`/rosters/${id}/issues/${issueId}`, body),
      validate: (id: ApiId) => post<ApiRoster>(`/rosters/${id}/validate`, {}),
      publish: (id: ApiId, body: { force?: boolean } = {}) =>
        post<ApiRoster>(`/rosters/${id}/publish`, body),
    },
    dashboard: {
      summary: (asOf?: string) => get<ApiDashboardSummary>('/dashboard/summary', { as_of: asOf }),
    },
  };
}

export type ApiClient = ReturnType<typeof createApiClient>;

/** The client the app uses: same-origin `/api`. */
export const api = createApiClient({
  onUnauthorized: () => {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  },
});
