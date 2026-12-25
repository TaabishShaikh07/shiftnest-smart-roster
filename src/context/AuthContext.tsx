/**
 * Who is signed in. The session itself is an HttpOnly cookie that JavaScript
 * never sees; this context only keeps the user returned by /api/auth/me so the
 * UI can show the name and role. Authorization is enforced by the backend:
 * hiding a button here is a convenience, never a security control.
 */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, ApiError, describeError, UNAUTHORIZED_EVENT } from '../api/client';
import type { ApiPermission, ApiUser } from '../api/types';

type AuthClient = Pick<typeof api, 'auth'>;

export type AuthState =
  | { status: 'checking' }
  | { status: 'signed-out'; message?: string }
  | { status: 'signed-in'; user: ApiUser };

interface AuthContextValue {
  auth: AuthState;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: ApiPermission) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode; client?: AuthClient; initialUser?: ApiUser }> = ({
  children,
  client = api,
  initialUser,
}) => {
  const [auth, setAuth] = useState<AuthState>(
    initialUser ? { status: 'signed-in', user: initialUser } : { status: 'checking' },
  );

  useEffect(() => {
    if (initialUser) return;
    let cancelled = false;
    client.auth
      .me()
      .then((user) => !cancelled && setAuth({ status: 'signed-in', user }))
      .catch((err) => {
        if (cancelled) return;
        const unauthenticated = err instanceof ApiError && err.status === 401;
        setAuth({ status: 'signed-out', message: unauthenticated ? undefined : describeError(err) });
      });
    return () => {
      cancelled = true;
    };
  }, [client, initialUser]);

  useEffect(() => {
    const onUnauthorized = () =>
      setAuth((prev) =>
        prev.status === 'signed-in' ? { status: 'signed-out', message: 'Your session ended. Please sign in again.' } : prev,
      );
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, []);

  const login = useCallback(
    async (username: string, password: string) => {
      const user = await client.auth.login(username, password);
      setAuth({ status: 'signed-in', user });
    },
    [client],
  );

  const logout = useCallback(async () => {
    try {
      await client.auth.logout();
    } finally {
      setAuth({ status: 'signed-out', message: 'You have been signed out.' });
    }
  }, [client]);

  const value = useMemo<AuthContextValue>(
    () => ({
      auth,
      login,
      logout,
      can: (permission) => auth.status === 'signed-in' && auth.user.permissions.includes(permission),
    }),
    [auth, login, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/** The auth context, or null when rendered without an AuthProvider (e.g. in screen tests). */
export function useAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
