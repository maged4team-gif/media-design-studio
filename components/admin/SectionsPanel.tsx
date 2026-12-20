'use client';

import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Edit2, FolderOpen, FolderPlus, LayoutGrid, Trash2, X } from 'lucide-react';
import type { Asset, AssetSection } from '@/lib/supabase/database.types';
import { resolveSectionCover, SECTION_TITLE_MAX_LENGTH } from '@/lib/sections';
import { formatArabicFileCount } from '@/lib/utils/formatters';

/** 'all' = every file, 'none' = files outside any section, otherwise a section id. */
export type SectionFilter = string;

interface SectionsPanelProps {
  projectId: string;
  sections: AssetSection[];
  assets: Asset[];
  active: SectionFilter;
  onSelect: (filter: SectionFilter) => void;
  onSectionsChange: (sections: AssetSection[]) => void;
  /** The section is gone; its files stay in the project. */
  onSectionDeleted: (sectionId: string) => void;
  onError: (message: string) => void;
  getThumbnailUrl: (asset: Asset) => string | null;
}

const NETWORK_ERROR = 'تعذر الاتصال بالخادم. يرجى المحاولة مجدداً.';

/** Sends a section change and returns the response body, or null after reporting the failure. */
async function send(
  url: string,
  method: string,
  body: unknown,
  failureMessage: string,
  onError: (message: string) => void
): Promise<any | null> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return data;
    onError(data.error || failureMessage);
  } catch {
    onError(NETWORK_ERROR);
  }
  return null;
}

/** Admin view of a project's inner cards: create, rename, order, delete, and filter the file list. */
export const SectionsPanel: React.FC<SectionsPanelProps> = ({
  projectId,
  sections,
  assets,
  active,
  onSelect,
  onSectionsChange,
  onSectionDeleted,
  onError,
  getThumbnailUrl,
}) => {
  const [newTitle, setNewTitle] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newTitle.trim();
    if (!title) return;
    run(async () => {
      const data = await send(`/api/admin/projects/${projectId}/sections`, 'POST', { titles: [title] }, 'تعذر إنشاء القسم', onError);
      if (!data) return;
      onSectionsChange(data.sections);
      setNewTitle('');
    });
  };

  const handleRename = (id: string) => {
    const title = editingTitle.trim();
    if (!title) return;
    run(async () => {
      const data = await send(`/api/admin/sections/${id}`, 'PATCH', { title }, 'تعذر تغيير اسم القسم', onError);
      if (!data) return;
      onSectionsChange(sections.map((s) => (s.id === id ? { ...s, title: data.section?.title || title } : s)));
      setEditingId(null);
    });
  };

  const handleMove = (index: number, offset: -1 | 1) => {
    const target = index + offset;
    if (target < 0 || target >= sections.length) return;
    run(async () => {
      const next = [...sections];
      [next[index], next[target]] = [next[target], next[index]];
      const orderedIds = next.map((s) => s.id);
      const data = await send(`/api/admin/projects/${projectId}/sections`, 'PUT', { orderedIds }, 'تعذر حفظ ترتيب الأقسام', onError);
      if (data) onSectionsChange(next.map((s, i) => ({ ...s, sort_order: i + 1 })));
    });
  };

  const handleDelete = (section: AssetSection) => {
    if (!confirm(`حذف قسم «${section.title}»؟ تبقى ملفاته في المشروع بدون قسم.`)) return;
    run(async () => {
      if (await send(`/api/admin/sections/${section.id}`, 'DELETE', undefined, 'تعذر حذف القسم', onError)) {
        onSectionDeleted(section.id);
      }
    });
  };

  const unsectionedCount = assets.filter((a) => !a.section_id).length;
  const chipClass = (selected: boolean) =>
    `flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
      selected
        ? 'border-studio-blue bg-studio-blue text-white'
        : 'border-white/10 bg-studio-surface text-studio-text-secondary hover:border-white/25 hover:text-white'
    }`;

  return (
    <section aria-label="أقسام المشروع" className="mb-8 rounded-2xl border border-white/10 bg-studio-card/60 p-4 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-sm font-bold text-white">أقسام المشروع ({sections.length})</h3>
          <p className="mt-1 text-xs text-studio-text-muted">يرى العميل كل قسم كبطاقة مستقلة، وتظهر داخلها ملفات القسم فقط. الأقسام الفارغة لا تظهر له.</p>
        </div>
        <form onSubmit={handleCreate} className="flex gap-2">
          <input
            type="text"
            value={newTitle}
            maxLength={SECTION_TITLE_MAX_LENGTH}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="اسم قسم جديد"
            aria-label="اسم قسم جديد"
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-studio-surface px-3 py-2 text-xs text-white outline-none focus:border-studio-blue sm:w-48"
          />
          <button
            type="submit"
            disabled={busy || !newTitle.trim()}
            className="flex shrink-0 items-center gap-1.5 rounded-xl bg-studio-blue px-3.5 py-2 text-xs font-semibold text-white transition hover:bg-studio-blue-subtle disabled:opacity-50"
          >
            <FolderPlus className="h-4 w-4" />
            <span>إضافة</span>
          </button>
        </form>
      </div>

      {sections.length > 0 && (
        <>
          <div className="mt-4 flex flex-wrap gap-2">
            <button type="button" aria-pressed={active === 'all'} onClick={() => onSelect('all')} className={chipClass(active === 'all')}>
              <LayoutGrid className="h-3.5 w-3.5" />
              <span>كل الملفات ({assets.length})</span>
            </button>
            {unsectionedCount > 0 && (
              <button type="button" aria-pressed={active === 'none'} onClick={() => onSelect('none')} className={chipClass(active === 'none')}>
                <span>بدون قسم ({unsectionedCount})</span>
              </button>
            )}
          </div>

          <ul className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
            {sections.map((section, index) => {
              const own = assets.filter((a) => a.section_id === section.id);
              const cover = resolveSectionCover(section, own);
              const coverUrl = cover && getThumbnailUrl(cover);
              const selected = active === section.id;

              return (
                <li
                  key={section.id}
                  className={`overflow-hidden rounded-xl border bg-studio-surface transition ${
                    selected ? 'border-studio-blue ring-1 ring-studio-blue' : 'border-white/10 hover:border-white/25'
                  }`}
                >
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={`عرض ملفات قسم ${section.title}`}
                    onClick={() => onSelect(selected ? 'all' : section.id)}
                    className="relative flex aspect-video w-full items-center justify-center bg-black/40"
                  >
                    {coverUrl ? (
                      <img src={coverUrl} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                    ) : (
                      <FolderOpen className="h-8 w-8 text-studio-text-muted" />
                    )}
                  </button>

                  <div className="p-3">
                    {editingId === section.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          autoFocus
                          value={editingTitle}
                          maxLength={SECTION_TITLE_MAX_LENGTH}
                          aria-label="اسم القسم"
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleRename(section.id);
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          className="min-w-0 flex-1 rounded-lg border border-studio-blue bg-studio-bg px-2 py-1 text-xs text-white outline-none"
                        />
                        <button type="button" aria-label="حفظ اسم القسم" onClick={() => handleRename(section.id)} className="rounded-lg bg-studio-blue p-1.5 text-white">
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button type="button" aria-label="إلغاء" onClick={() => setEditingId(null)} className="rounded-lg bg-white/10 p-1.5 text-studio-text-secondary">
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ) : (
                      <p className="truncate text-sm font-bold text-white" title={section.title}>
                        {section.title}
                      </p>
                    )}

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-xs text-studio-text-muted">{formatArabicFileCount(own.length)}</span>
                      <div className="flex items-center text-studio-text-muted">
                        <button
                          type="button"
                          aria-label={`تقديم قسم ${section.title}`}
                          title="تقديم"
                          disabled={busy || index === 0}
                          onClick={() => handleMove(index, -1)}
                          className="rounded-lg p-1.5 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`تأخير قسم ${section.title}`}
                          title="تأخير"
                          disabled={busy || index === sections.length - 1}
                          onClick={() => handleMove(index, 1)}
                          className="rounded-lg p-1.5 transition hover:bg-white/10 hover:text-white disabled:opacity-25"
                        >
                          <ArrowLeft className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`إعادة تسمية قسم ${section.title}`}
                          title="إعادة تسمية"
                          onClick={() => {
                            setEditingId(section.id);
                            setEditingTitle(section.title);
                          }}
                          className="rounded-lg p-1.5 transition hover:bg-white/10 hover:text-white"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label={`حذف قسم ${section.title}`}
                          title="حذف القسم"
                          disabled={busy}
                          onClick={() => handleDelete(section)}
                          className="rounded-lg p-1.5 transition hover:bg-red-500/20 hover:text-red-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
};
