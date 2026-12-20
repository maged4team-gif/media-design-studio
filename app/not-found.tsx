import React from 'react';
import type { Metadata } from 'next';
import { FileQuestion } from 'lucide-react';

export const metadata: Metadata = {
  title: 'الصفحة غير موجودة',
  robots: { index: false, follow: false },
};

/** Also shown for closed client links, so it names neither the platform nor the admin area. */
export default function NotFound() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-studio-bg p-6 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-white/10 bg-white/5 text-studio-text-secondary">
        <FileQuestion className="h-7 w-7" />
      </div>
      <h1 className="mt-4 text-lg font-bold text-white">الصفحة غير موجودة</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-studio-text-secondary">
        قد يكون الرابط غير صحيح أو تم إيقافه. تأكد من الرابط، أو تواصل مع من أرسله إليك.
      </p>
    </main>
  );
}
