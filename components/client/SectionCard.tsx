import React from 'react';
import { ArrowLeft, Film, FolderOpen } from 'lucide-react';
import type { SectionGroup } from '@/lib/sections';
import { formatArabicFileCount, formatClientMediaUrl } from '@/lib/utils/formatters';

interface SectionCardProps {
  group: SectionGroup;
  /** Position shown on the card, starting at 1. */
  position: number;
  slug: string;
  href: string;
  onOpen: () => void;
}

/** An inner card of a project: cover from one of its files, title and file count. */
export const SectionCard: React.FC<SectionCardProps> = ({ group, position, slug, href, onOpen }) => {
  const { section, assets, cover } = group;

  return (
    <a
      id={`section-${section.id}`}
      href={href}
      onClick={(e) => {
        // Modified clicks keep the browser's own behaviour (new tab, new window)
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        onOpen();
      }}
      className="group relative block scroll-mt-28 overflow-hidden rounded-2xl border border-white/10 bg-studio-surface shadow-lg transition duration-300 hover:border-studio-blue-glow/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-studio-blue-glow"
    >
      <div className="relative aspect-video w-full overflow-hidden bg-studio-card">
        {/* Stays visible only when there is no picture */}
        <FolderOpen className="absolute inset-0 m-auto h-12 w-12 text-studio-text-muted opacity-40" />
        {cover && (
          <img
            src={formatClientMediaUrl(cover.display_thumbnail_url, cover.id, slug, { type: 'thumbnail' })}
            alt=""
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
            className="relative h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          />
        )}
      </div>

      <div className="flex items-center gap-3 p-4">
        <span className="font-mono text-lg font-bold text-studio-gold" aria-hidden="true">
          {String(position).padStart(2, '0')}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="text-base font-bold leading-snug text-white">{section.title}</h3>
          <p className="mt-1 flex items-center gap-1.5 text-xs text-studio-text-secondary">
            <Film className="h-3.5 w-3.5" />
            <span>{formatArabicFileCount(assets.length)}</span>
          </p>
        </div>
        <ArrowLeft className="h-5 w-5 shrink-0 text-studio-text-muted transition group-hover:-translate-x-1 group-hover:text-white" />
      </div>
    </a>
  );
};
