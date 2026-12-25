import React, { useState } from 'react';
import { AlertCircle, Loader2, LogIn } from 'lucide-react';
import { describeError } from '../api/client';
import { useAuth } from '../context/AuthContext';

/** Sign-in screen, built from the app's existing design tokens. */
export const LoginView: React.FC<{ message?: string }> = ({ message }) => {
  const auth = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth || busy) return;
    setBusy(true);
    setError(null);
    try {
      await auth.login(username.trim(), password);
    } catch (err) {
      setError(describeError(err));
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  const notice = error ?? message;
  return (
    <div className="min-h-screen bg-surface-container-low flex items-center justify-center p-4">
      <form
        onSubmit={submit}
        className="w-full max-w-sm bg-surface border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md"
      >
        <div>
          <h1 className="font-headline text-headline-lg text-on-surface">ShiftNest</h1>
          <p className="font-label text-label-md text-on-surface-variant">Smart Workforce Management</p>
          <p className="font-body text-body-md text-on-surface-variant mt-gutter-sm">Sign in to manage rosters.</p>
        </div>
        {notice && (
          <div
            role="alert"
            className={`flex items-start gap-gutter-sm rounded border px-3 py-2 font-body text-body-md ${
              error ? 'border-error text-error' : 'border-outline-variant text-on-surface-variant'
            }`}
          >
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{notice}</span>
          </div>
        )}
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-md text-on-surface-variant">Username</span>
          <input
            name="username"
            autoComplete="username"
            required
            maxLength={50}
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-label text-label-md text-on-surface-variant">Password</span>
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={256}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="px-3 py-2 rounded border border-outline-variant bg-surface font-body text-body-md text-on-surface"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="inline-flex items-center justify-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md hover:bg-primary cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <LogIn className="w-4 h-4" aria-hidden="true" />}
          Sign in
        </button>
      </form>
    </div>
  );
};

/** Shows the app only to a signed-in user. */
export const AuthGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const auth = useAuth();
  if (!auth || auth.auth.status === 'signed-in') return <>{children}</>;
  if (auth.auth.status === 'checking') {
    return (
      <div role="status" className="min-h-screen bg-surface-container-low flex items-center justify-center gap-gutter-sm">
        <Loader2 className="w-5 h-5 text-primary animate-spin" aria-hidden="true" />
        <span className="font-body text-body-md text-on-surface-variant">Checking your session…</span>
      </div>
    );
  }
  return <LoginView message={auth.auth.message} />;
};
