'use client';

import React from 'react';
import { AlertCircle, X } from 'lucide-react';

/** Dismissible error pinned to the bottom of the viewport, so it is seen wherever the page is scrolled. */
export const ErrorBanner: React.FC<{ message: string; onDismiss: () => void }> = ({ message, onDismiss }) => (
  <div
    role="alert"
    className="fixed inset-x-4 bottom-4 z-[60] mx-auto flex max-w-2xl items-center justify-between gap-3 rounded-2xl border border-red-500/40 bg-red-950 p-4 text-xs font-semibold text-red-300 shadow-2xl animate-fade-in"
  >
    <div className="flex min-w-0 items-center gap-2.5">
      <AlertCircle className="h-5 w-5 flex-shrink-0 text-red-400" />
      <span>{message}</span>
    </div>
    <button
      type="button"
      onClick={onDismiss}
      aria-label="إغلاق"
      className="shrink-0 rounded-lg p-1 text-white/60 transition hover:text-white"
    >
      <X className="h-4 w-4" />
    </button>
  </div>
);
