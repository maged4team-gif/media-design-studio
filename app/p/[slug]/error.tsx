'use client';

import React, { useEffect, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle, RefreshCw } from 'lucide-react';

export default function ClientPageError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const router = useRouter();
  const [retrying, startRetry] = useTransition();

  useEffect(() => {
    console.error('[Client Page Error]:', error);
    // Metadata may have failed too: the tab must not fall back to the studio title
    document.title = 'تعذر تحميل الصفحة';
  }, [error]);

  // The failure comes from the server render, so reset() alone would replay the same error
  const handleRetry = () => {
    startRetry(() => {
      router.refresh();
      reset();
    });
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-studio-bg p-4 text-center">
      <div className="w-full max-w-md rounded-2xl border border-white/10 bg-studio-surface p-8 shadow-2xl">
        <div className="mx-auto mb-6 flex h-14 w-14 items-center justify-center rounded-2xl border border-amber-500/25 bg-amber-500/15 text-amber-400">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h1 className="mb-2 text-xl font-bold text-white">تعذر تحميل الصفحة</h1>
        <p className="mb-6 text-xs leading-relaxed text-studio-text-secondary">
          حدث خلل مؤقت أثناء تحميل الصفحة. يرجى المحاولة مجدداً بعد قليل.
        </p>
        <button
          type="button"
          onClick={handleRetry}
          disabled={retrying}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-studio-blue px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-studio-blue-subtle disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-blue"
        >
          <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} />
          <span>إعادة المحاولة</span>
        </button>
      </div>
    </div>
  );
}
