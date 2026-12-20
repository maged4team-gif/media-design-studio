'use client';

import React, { useState, useMemo, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Project, Asset, AssetSection } from '@/lib/supabase/database.types';
import { StudioHeader } from '@/components/shared/StudioHeader';
import { AssetCard } from '@/components/client/AssetCard';
import { SectionCard } from '@/components/client/SectionCard';
import { MediaLightbox } from '@/components/client/MediaLightbox';
import { ArrowLeft, ArrowRight, Film, Image as ImageIcon, FileText, LayoutGrid, AlertCircle } from 'lucide-react';
import { buildClientFooterText, resolveLinkBranding, type LinkBranding } from '@/lib/branding';
import { groupAssetsBySection } from '@/lib/sections';
import { formatArabicFileCount, formatArabicSectionCount } from '@/lib/utils/formatters';

interface ProjectDetailViewProps {
  /** null when the link hides the recipient's name. */
  viewerName: string | null;
  linkId: string;
  slug: string;
  project: Project;
  initialAssets: Asset[];
  /** Inner cards; empty = all files are listed directly. */
  sections?: AssetSection[];
  isDirect?: boolean;
  branding?: LinkBranding;
  /** false on view-only links: download controls are not shown. */
  allowDownload?: boolean;
}

type FilterTab = 'all' | 'video' | 'image' | 'file';

const NETWORK_ERROR = 'تعذر الاتصال بالخادم. يرجى المحاولة مجدداً.';

export const ProjectDetailView: React.FC<ProjectDetailViewProps> = ({
  viewerName,
  linkId,
  slug,
  project,
  initialAssets,
  sections = [],
  isDirect = false,
  branding = resolveLinkBranding(null),
  allowDownload = true,
}) => {
  const router = useRouter();
  const footerText = buildClientFooterText(branding, 'استوديو التصميم التلفزيوني والإعلامي • جميع الحقوق محفوظة');
  const [assets, setAssets] = useState<Asset[]>(initialAssets);
  const [activeTab, setActiveTab] = useState<FilterTab>('all');
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [approvalLoadingId, setApprovalLoadingId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const progress = Math.min(100, Math.max(0, project.progress || 0));

  // Ensure initial scroll position starts cleanly at top and disable automatic mobile jump
  useEffect(() => {
    if (typeof window !== 'undefined') {
      if ('scrollRestoration' in window.history) {
        window.history.scrollRestoration = 'manual';
      }
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    }
  }, []);

  // Shared asset links (?asset=...): open that asset once on load, then drop it from the URL
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const assetParam = params.get('asset');
    if (!assetParam) return;

    const found = initialAssets.find((a) => a.id === assetParam);
    if (found) {
      setSelectedAsset(found);
      setIsLightboxOpen(true);
      // Closing the preview then shows the rest of the file's section
      if (found.section_id && sections.some((s) => s.id === found.section_id)) {
        params.set('section', found.section_id);
      }
    }

    params.delete('asset');
    const query = params.toString();
    window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sections: the open one lives in the URL, so the back button and shared links work
  const { groups, unsectioned } = useMemo(() => groupAssetsBySection(sections, assets), [sections, assets]);
  const searchParams = useSearchParams();
  const sectionParam = searchParams?.get('section') ?? null;
  const activeIndex = groups.findIndex((g) => g.section.id === sectionParam);
  const activeGroup = activeIndex >= 0 ? groups[activeIndex] : null;
  const hasSections = groups.length > 0;

  const sectionHref = (sectionId: string | null): string => {
    const params = new URLSearchParams(searchParams?.toString() ?? '');
    params.delete('asset');
    if (sectionId) params.set('section', sectionId);
    else params.delete('section');
    const query = params.toString();
    return `/p/${slug}/projects/${project.id}${query ? `?${query}` : ''}`;
  };

  const openSection = (sectionId: string | null) => window.history.pushState(null, '', sectionHref(sectionId));

  // Entering a section starts at its top; leaving it returns to its card
  const previousSectionRef = useRef<string | null>(null);
  const activeSectionId = activeGroup?.section.id ?? null;
  useEffect(() => {
    const previous = previousSectionRef.current;
    previousSectionRef.current = activeSectionId;
    if (previous === activeSectionId) return;
    setActiveTab('all');
    if (activeSectionId) {
      window.scrollTo({ top: 0, behavior: 'instant' });
    } else if (previous) {
      document.getElementById(`section-${previous}`)?.scrollIntoView({ block: 'center', behavior: 'instant' });
    }
  }, [activeSectionId]);

  // Files listed on this screen: the open section, or those outside any section
  const listedAssets = activeGroup ? activeGroup.assets : hasSections ? unsectioned : assets;

  // Filter assets by tab
  const filteredAssets = useMemo(() => {
    if (activeTab === 'all') return listedAssets;
    return listedAssets.filter((a) => a.file_type === activeTab);
  }, [listedAssets, activeTab]);

  const counts = useMemo(() => {
    return {
      all: listedAssets.length,
      video: listedAssets.filter((a) => a.file_type === 'video').length,
      image: listedAssets.filter((a) => a.file_type === 'image').length,
      file: listedAssets.filter((a) => a.file_type === 'file').length,
    };
  }, [listedAssets]);

  // With sections, the type filter only appears where a section really mixes types
  const showTypeTabs = !hasSections || [counts.video, counts.image, counts.file].filter(Boolean).length > 1;

  // Previous / next inside the preview follow the list on screen
  const previewIndex = selectedAsset ? filteredAssets.findIndex((a) => a.id === selectedAsset.id) : -1;
  const previousAsset = previewIndex > 0 ? filteredAssets[previewIndex - 1] : null;
  const nextAsset = previewIndex >= 0 ? filteredAssets[previewIndex + 1] ?? null : null;

  // Open asset in lightbox
  const handleOpenPreview = (asset: Asset) => {
    setSelectedAsset(asset);
    setIsLightboxOpen(true);
  };

  // Strict check: Approval bound to linkId, fallback to viewerName snapshot for legacy records
  const isAssetApproved = (asset: Asset): boolean => {
    const approval = asset.approvals?.find((app) =>
      app.access_link_id ? app.access_link_id === linkId : app.viewer_name === viewerName
    );
    return approval ? approval.approved : false;
  };

  // Toggle approval state with verified error handling
  const handleToggleApproval = async (asset: Asset) => {
    setApprovalLoadingId(asset.id);
    setErrorMessage(null);
    const currentlyApproved = isAssetApproved(asset);
    const nextState = !currentlyApproved;

    try {
      const res = await fetch('/api/client/approvals', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          assetId: asset.id,
          slug,
          approved: nextState,
        }),
      }).catch(() => {
        throw new Error(NETWORK_ERROR);
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.approval) {
        throw new Error(data.error || 'تعذر تحديث حالة الاعتماد');
      }

      const { approval } = data;
      // Update state matching strictly by access_link_id or viewer_name
      setAssets((prev) =>
        prev.map((a) => {
          if (a.id !== asset.id) return a;
          const otherApprovals =
            a.approvals?.filter((app) =>
              app.access_link_id ? app.access_link_id !== linkId : app.viewer_name !== viewerName
            ) || [];
          return {
            ...a,
            approvals: [...otherApprovals, approval],
          };
        })
      );

      if (selectedAsset && selectedAsset.id === asset.id) {
        setSelectedAsset((prev) => {
          if (!prev) return null;
          const otherApprovals =
            prev.approvals?.filter((app) =>
              app.access_link_id ? app.access_link_id !== linkId : app.viewer_name !== viewerName
            ) || [];
          return {
            ...prev,
            approvals: [...otherApprovals, approval],
          };
        });
      }
    } catch (err: any) {
      console.error('Failed to toggle approval:', err);
      setErrorMessage(err.message || 'حدث خطأ أثناء تعديل الاعتماد');
      // Auto clear error message after 4 seconds
      setTimeout(() => setErrorMessage(null), 4000);
    } finally {
      setApprovalLoadingId(null);
    }
  };

  // Add Comment (with optional video timestamp)
  const handleAddComment = async (text: string, timestampSeconds?: number | null) => {
    if (!selectedAsset) return;

    const res = await fetch('/api/client/comments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        assetId: selectedAsset.id,
        slug,
        body: text,
        timestampSeconds,
      }),
    }).catch(() => {
      throw new Error(NETWORK_ERROR);
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.comment) {
      throw new Error(data.error || 'تعذر إرسال الملاحظة');
    }

    const { comment } = data;
    setAssets((prev) =>
      prev.map((a) => {
        if (a.id !== selectedAsset.id) return a;
        return {
          ...a,
          comments: [...(a.comments || []), comment],
        };
      })
    );

    setSelectedAsset((prev) => {
      if (!prev) return null;
      return {
        ...prev,
        comments: [...(prev.comments || []), comment],
      };
    });
  };

  const [clientIsDirect, setClientIsDirect] = useState(isDirect);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (params.get('direct') === 'true' || params.get('direct') === '1') {
        setClientIsDirect(true);
      }
    }
  }, []);

  const isDirectLink = isDirect || clientIsDirect;

  const handleLogout = async () => {
    await fetch('/api/client/auth', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug }),
    });
    router.push(isDirectLink ? `/p/${slug}/projects/${project.id}?direct=true` : `/p/${slug}`);
  };

  return (
    <div className="min-h-screen bg-studio-bg flex flex-col" style={{ overflowAnchor: 'none' }}>
      {/* Studio Header */}
      <StudioHeader viewerName={viewerName} branding={branding} onLogout={handleLogout} />

      <main className="mx-auto flex-1 w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        {/* Error notification banner if any operation fails */}
        {errorMessage && (
          <div role="alert" className="fixed bottom-4 inset-x-4 z-[60] mx-auto flex max-w-2xl items-center gap-2 rounded-xl border border-red-500/40 bg-red-950 p-4 text-xs font-semibold text-red-300 shadow-2xl animate-slide-up">
            <AlertCircle className="h-4 w-4 flex-shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {activeGroup && (
          <div className="border-b border-white/10 pb-6">
            <a
              href={sectionHref(null)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                e.preventDefault();
                openSection(null);
              }}
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-studio-surface px-3.5 py-2 text-xs font-semibold text-studio-text-secondary transition hover:border-white/25 hover:text-white"
            >
              <ArrowRight className="h-4 w-4" />
              <span>كل الأقسام</span>
            </a>
            <p className="mt-6 text-sm text-studio-text-secondary">{project.title}</p>
            <h1 className="mt-1 flex items-baseline gap-3 text-2xl font-extrabold text-white sm:text-4xl">
              <span className="font-mono text-studio-gold" aria-hidden="true">
                {String(activeIndex + 1).padStart(2, '0')}
              </span>
              <span>{activeGroup.section.title}</span>
            </h1>
            <p className="mt-2 text-sm text-studio-text-muted">{formatArabicFileCount(activeGroup.assets.length)}</p>
          </div>
        )}

        {/* Top Hero Section */}
        {!activeGroup && (
          <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-studio-surface shadow-2xl">
            {project.cover_url && (
              <div className="absolute inset-0 z-0 opacity-25">
                <img
                  src={
                    project.display_cover_url ||
                    (project.cover_url.startsWith('http') || project.cover_url.startsWith('/uploads/')
                      ? project.cover_url
                      : `/api/media/cover/${project.id}?slug=${slug}`)
                  }
                  alt={project.title}
                  className="h-full w-full object-cover blur-sm"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-studio-surface via-studio-surface/80 to-transparent" />
              </div>
            )}

            <div className="relative z-10 p-6 sm:p-8 md:p-10">
              {/* Back Button - Only shown when accessing via general link */}
              {!isDirectLink && (
                <div className="mb-6">
                  <Link
                    href={`/p/${slug}`}
                    className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-black/40 px-3.5 py-2 text-xs font-semibold text-studio-text-secondary hover:text-white hover:bg-black/60 transition backdrop-blur-md"
                  >
                    <ArrowRight className="h-4 w-4" />
                    <span>العودة للمشاريع</span>
                  </Link>
                </div>
              )}

              <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
                {/* Project Meta Details */}
                <div className="max-w-2xl space-y-3">
                  {project.category && (
                    <span className="inline-block rounded-md bg-studio-blue/20 px-3 py-1 text-xs font-semibold text-studio-blue-glow border border-studio-blue/30">
                      {project.category}
                    </span>
                  )}
                  <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight text-white">
                    {project.title}
                  </h1>
                  {project.description && (
                    <p className="text-sm sm:text-base leading-relaxed text-studio-text-secondary">
                      {project.description}
                    </p>
                  )}
                  {hasSections && (
                    <p className="text-sm font-semibold text-studio-gold">
                      {formatArabicSectionCount(groups.length)} • {formatArabicFileCount(assets.length)}
                    </p>
                  )}
                </div>

                {/* Optional Progress Box */}
                {project.show_progress !== false && (
                  <div className="w-full sm:w-72 rounded-2xl border border-white/10 bg-black/50 p-5 backdrop-blur-md">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-studio-text-secondary">نسبة الإنجاز</span>
                      <span className="text-lg font-bold text-white font-mono">{progress}%</span>
                    </div>
                    <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-studio-blue to-studio-gold transition-all duration-700 ease-out"
                        style={{ width: `${progress}%` }}
                      />
                    </div>
                    <div className="mt-2 text-end text-[11px] text-studio-text-muted">
                      {progress === 100 ? 'مكتمل ومعتمد' : 'قيد المراجعة والإنتاج'}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

        )}

        {/* Section Cards */}
        {hasSections && !activeGroup && (
          <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {groups.map((group, index) => (
              <SectionCard
                key={group.section.id}
                group={group}
                position={index + 1}
                slug={slug}
                href={sectionHref(group.section.id)}
                onOpen={() => openSection(group.section.id)}
              />
            ))}
          </div>
        )}

        {hasSections && !activeGroup && unsectioned.length > 0 && (
          <h2 className="mt-12 text-lg font-bold text-white">ملفات أخرى</h2>
        )}

        {(!hasSections || listedAssets.length > 0) && (
          <>
            {/* Filters Toolbar */}
            {showTypeTabs && (
              <div className="mt-8 flex items-center gap-2 overflow-x-auto pb-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('all')}
                  aria-pressed={activeTab === 'all'}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                    activeTab === 'all'
                      ? 'bg-studio-blue text-white shadow-lg shadow-studio-blue/25'
                      : 'bg-studio-surface text-studio-text-secondary hover:bg-studio-card hover:text-white border border-white/5'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" />
                  <span>الكل ({counts.all})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('video')}
                  aria-pressed={activeTab === 'video'}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                    activeTab === 'video'
                      ? 'bg-studio-blue text-white shadow-lg shadow-studio-blue/25'
                      : 'bg-studio-surface text-studio-text-secondary hover:bg-studio-card hover:text-white border border-white/5'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>الفيديوهات ({counts.video})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('image')}
                  aria-pressed={activeTab === 'image'}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                    activeTab === 'image'
                      ? 'bg-studio-blue text-white shadow-lg shadow-studio-blue/25'
                      : 'bg-studio-surface text-studio-text-secondary hover:bg-studio-card hover:text-white border border-white/5'
                  }`}
                >
                  <ImageIcon className="h-3.5 w-3.5" />
                  <span>الصور ({counts.image})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('file')}
                  aria-pressed={activeTab === 'file'}
                  className={`flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold transition ${
                    activeTab === 'file'
                      ? 'bg-studio-blue text-white shadow-lg shadow-studio-blue/25'
                      : 'bg-studio-surface text-studio-text-secondary hover:bg-studio-card hover:text-white border border-white/5'
                  }`}
                >
                  <FileText className="h-3.5 w-3.5" />
                  <span>الملفات ({counts.file})</span>
                </button>
              </div>
            )}

            {/* Project Assets Grid */}
            <div className="mt-6">
              {filteredAssets.length > 0 ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
                  {filteredAssets.map((asset) => (
                    <AssetCard
                      key={asset.id}
                      asset={asset}
                      slug={slug}
                      projectId={project.id}
                      isApproved={isAssetApproved(asset)}
                      onPreview={() => handleOpenPreview(asset)}
                      onCommentClick={() => handleOpenPreview(asset)}
                      onToggleApproval={() => handleToggleApproval(asset)}
                      approvalLoading={approvalLoadingId === asset.id}
                      allowFeedback={project.allow_feedback !== false}
                      allowDownload={allowDownload}
                      isDirect={isDirectLink}
                    />
                  ))}
                </div>
              ) : (
                <div className="flex min-h-[300px] flex-col items-center justify-center rounded-2xl border border-white/5 bg-studio-surface/40 p-8 text-center">
                  <Film className="h-12 w-12 text-studio-text-muted opacity-40 mb-3" />
                  <h3 className="text-base font-bold text-white">لا توجد ملفات في هذا القسم</h3>
                  <p className="mt-1 text-xs text-studio-text-secondary">
                    لم يتم إدراج أي عناصر تندرج تحت تصنيف الفلتر المختار حالياً.
                  </p>
                </div>
              )}
            </div>
          </>
        )}

        {/* Move between sections without returning to the cards */}
        {activeGroup && groups.length > 1 && (
          <nav aria-label="التنقل بين الأقسام" className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:justify-between">
            {[groups[activeIndex - 1], groups[activeIndex + 1]].map((group, i) =>
              group ? (
                <a
                  key={group.section.id}
                  href={sectionHref(group.section.id)}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    openSection(group.section.id);
                  }}
                  className={`flex items-center gap-3 rounded-xl border border-white/10 bg-studio-surface px-4 py-3 transition hover:border-studio-blue-glow/50 ${
                    i === 1 ? 'justify-end sm:ms-auto' : ''
                  }`}
                >
                  {i === 0 && <ArrowRight className="h-4 w-4 shrink-0 text-studio-text-muted" />}
                  <span className={i === 1 ? 'text-end' : ''}>
                    <span className="block text-xs text-studio-text-muted">{i === 0 ? 'القسم السابق' : 'القسم التالي'}</span>
                    <span className="block text-sm font-bold text-white">{group.section.title}</span>
                  </span>
                  {i === 1 && <ArrowLeft className="h-4 w-4 shrink-0 text-studio-text-muted" />}
                </a>
              ) : null
            )}
          </nav>
        )}
      </main>

      {/* Media Review / Lightbox Modal */}
      <MediaLightbox
        asset={selectedAsset}
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        viewerName={viewerName}
        linkId={linkId}
        slug={slug}
        projectId={project.id}
        isApproved={selectedAsset ? isAssetApproved(selectedAsset) : false}
        onToggleApproval={() => selectedAsset && handleToggleApproval(selectedAsset)}
        approvalLoading={selectedAsset ? approvalLoadingId === selectedAsset.id : false}
        onAddComment={handleAddComment}
        allowFeedback={project.allow_feedback !== false}
        allowDownload={allowDownload}
        isDirect={isDirectLink}
        position={previewIndex >= 0 ? `${previewIndex + 1} / ${filteredAssets.length}` : undefined}
        onPrevious={previousAsset ? () => setSelectedAsset(previousAsset) : undefined}
        onNext={nextAsset ? () => setSelectedAsset(nextAsset) : undefined}
      />

      {footerText && (
        <footer className="mt-12 border-t border-white/5 bg-studio-bg py-6 text-center text-xs text-studio-text-muted">
          {footerText}
        </footer>
      )}
    </div>
  );
};
