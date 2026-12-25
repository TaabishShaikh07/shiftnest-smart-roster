import React from 'react';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { useOps } from '../context/OpsContext';

/**
 * Shown in place of a screen until the first API load finishes, or when it
 * fails. Uses the existing design tokens so it matches the rest of the app.
 */
export const DataGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { loadStatus, loadError, reload } = useOps();

  if (loadStatus === 'ready') return <>{children}</>;

  if (loadStatus === 'loading') {
    return (
      <div className="p-4 lg:p-page-margin max-w-[1440px] w-full mx-auto">
        <div
          role="status"
          className="bg-surface border border-outline-variant rounded-md p-gutter-xl flex items-center gap-gutter-md"
        >
          <Loader2 className="w-5 h-5 text-primary animate-spin shrink-0" aria-hidden="true" />
          <p className="font-body text-body-md text-on-surface-variant">Loading roster data from the server…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-page-margin max-w-[1440px] w-full mx-auto">
      <div
        role="alert"
        className="bg-error-container border border-outline-variant rounded-md p-gutter-xl flex flex-col gap-gutter-md"
      >
        <div className="flex items-start gap-gutter-md">
          <AlertCircle className="w-5 h-5 text-error shrink-0 mt-0.5" aria-hidden="true" />
          <div>
            <h1 className="font-title text-title-lg text-on-error-container">Could not load roster data</h1>
            <p className="font-body text-body-md text-on-error-container mt-1">{loadError}</p>
            <p className="font-body text-body-md text-on-error-container mt-1">
              Check that the backend is running (see backend/README.md) and that DATABASE_URL is set.
            </p>
          </div>
        </div>
        <div>
          <button
            type="button"
            onClick={() => void reload()}
            className="inline-flex items-center gap-gutter-sm px-gutter-lg py-gutter-sm rounded bg-primary-container text-on-primary-container font-label text-label-md hover:bg-primary cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    </div>
  );
};
