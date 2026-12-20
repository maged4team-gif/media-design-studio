import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dataService } from '@/lib/data/service';
import { getClientSession } from '@/lib/auth/session';
import { resolveLinkBranding, visibleViewerName } from '@/lib/branding';
import { isLinkExpired, linkAllowsDownload } from '@/lib/link-controls';
import { LinkExpiredNotice } from '../../LinkExpiredNotice';
import { ProjectDetailView } from './ProjectDetailView';
import { PasswordGate } from '../../PasswordGate';
import { buildClientMetadata, getClientLink, getClientProject, prepareAssetsForLink } from '../../link-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface PageProps {
  params: Promise<{
    slug: string;
    projectId: string;
  }>;
  searchParams?: Promise<{ [key: string]: string | string[] | undefined }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug, projectId } = await params;
  const link = await getClientLink(slug);
  if (!link || !link.enabled || isLinkExpired(link)) return buildClientMetadata(link);
  const project = await getClientProject(link.id, projectId);
  return buildClientMetadata(link, project?.title);
}

export default async function ClientProjectPage({ params, searchParams }: PageProps) {
  const { slug, projectId } = await params;
  const sp = searchParams ? await searchParams : {};
  const isDirect = sp.direct === 'true' || sp.direct === '1';
  const sharedAssetId = typeof sp.asset === 'string' && sp.asset ? sp.asset : null;

  // 1. Verify access link safely
  const link = await getClientLink(slug);
  if (!link || !link.enabled) {
    return notFound();
  }

  const branding = resolveLinkBranding(link);
  if (isLinkExpired(link)) {
    return <LinkExpiredNotice branding={branding} />;
  }

  // 2. Strict Server-Side Authorization: Ensure project is assigned to this client
  const project = await getClientProject(link.id, projectId);
  if (!project) {
    return notFound();
  }

  const viewerName = visibleViewerName(link);

  // 3. Verify client session, session_version, and matching linkId
  const session = await getClientSession(slug);
  if (!session || session.sessionVersion !== link.session_version || session.linkId !== link.id) {
    // A shared ?asset= link must still open that asset after the gate
    const gateQuery = [
      isDirect ? 'direct=true' : null,
      sharedAssetId ? `asset=${encodeURIComponent(sharedAssetId)}` : null,
      typeof sp.section === 'string' ? `section=${encodeURIComponent(sp.section)}` : null,
    ]
      .filter(Boolean)
      .join('&');

    return (
      <PasswordGate
        viewerName={viewerName}
        slug={slug}
        redirectTo={`/p/${slug}/projects/${projectId}${gateQuery ? `?${gateQuery}` : ''}`}
        projectTitle={project.title}
        isPublic={!link.has_password}
        branding={branding}
      />
    );
  }

  // 4. Fetch visible assets for this project with client slug context
  const [projectAssets, projectSections] = await Promise.all([
    dataService.getAssetsForProject(projectId, true, slug),
    dataService.getSectionsForProject(projectId),
  ]);
  const assets = prepareAssetsForLink(projectAssets, link);
  // Sections with nothing visible stay private, title included
  const sections = projectSections.filter((s) => assets.some((a) => a.section_id === s.id));

  return (
    <ProjectDetailView
      viewerName={viewerName}
      linkId={link.id}
      slug={slug}
      project={project}
      initialAssets={assets}
      sections={sections}
      isDirect={isDirect}
      branding={branding}
      allowDownload={linkAllowsDownload(link)}
    />
  );
}
