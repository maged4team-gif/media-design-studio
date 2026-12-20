import React from 'react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { dataService } from '@/lib/data/service';
import { getClientSession } from '@/lib/auth/session';
import { resolveLinkBranding, visibleViewerName } from '@/lib/branding';
import { isLinkExpired, linkAllowsDownload } from '@/lib/link-controls';
import { LinkExpiredNotice } from './LinkExpiredNotice';
import { PasswordGate } from './PasswordGate';
import { ClientHomeView } from './ClientHomeView';
import { buildClientMetadata, getClientLink } from './link-context';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

interface PageProps {
  params: Promise<{
    slug: string;
  }>;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params;
  const link = await getClientLink(slug);
  return buildClientMetadata(link);
}

export default async function ClientSlugPage({ params }: PageProps) {
  const { slug } = await params;

  // 1. Fetch access link details safely
  const link = await getClientLink(slug);

  if (!link || !link.enabled) {
    return notFound();
  }

  const branding = resolveLinkBranding(link);
  if (isLinkExpired(link)) {
    return <LinkExpiredNotice branding={branding} />;
  }

  const viewerName = visibleViewerName(link);

  // 2. Check if this client has an authenticated session cookie, valid session_version, and matching linkId
  const session = await getClientSession(slug);
  if (!session || session.sessionVersion !== link.session_version || session.linkId !== link.id) {
    return <PasswordGate viewerName={viewerName} slug={slug} isPublic={!link.has_password} branding={branding} />;
  }

  // 3. Fetch only the projects assigned to this access link. A failure reaches error.tsx:
  // showing an empty list would tell the recipient that nothing is shared with them.
  const projects = await dataService.getProjectsForClient(link.id);

  return (
    <ClientHomeView
      viewerName={viewerName}
      slug={slug}
      projects={projects}
      branding={branding}
      allowDownload={linkAllowsDownload(link)}
    />
  );
}
