'use client';

import { useEffect, useRef, useState } from 'react';

/** Copies a link and flags it as copied for 2 seconds. Falls back to a prompt when the clipboard is unavailable. */
export function useCopyLink() {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const copyLink = async (url: string) => {
    try {
      if (!navigator.clipboard) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(url);
      setCopied(true);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('انسخ رابط الصفحة المحمية للملف:', url);
    }
  };

  return { copied, copyLink };
}
