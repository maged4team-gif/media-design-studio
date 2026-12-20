/**
 * Test Suite 21b: Sections inside a project — rendered HTML
 *
 * Run via (no react-server condition, client components render to HTML):
 *   npx tsx scripts/tests/21-project-sections-render.test.tsx
 */

import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { SearchParamsContext } from 'next/dist/shared/lib/hooks-client-context.shared-runtime';
import { ProjectDetailView } from '../../app/p/[slug]/projects/[projectId]/ProjectDetailView';
import { MediaLightbox } from '../../components/client/MediaLightbox';
import { SectionsPanel } from '../../components/admin/SectionsPanel';
import { formatArabicSectionCount } from '../../lib/utils/formatters';
import type { Asset, AssetSection, Project } from '../../lib/supabase/database.types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName}`);
    failed++;
  }
}

const noop = () => {};
const router = { push: noop, replace: noop, refresh: noop, back: noop, forward: noop, prefetch: noop } as any;
const project = { id: 'p1', title: 'هوية القناة', description: '', progress: 100 } as Project;
const section = (id: string, title: string, sort_order: number): AssetSection => ({ id, title, sort_order, project_id: 'p1', cover_asset_id: null, created_at: '' });
const asset = (id: string, section_id: string | null): Asset =>
  ({ id, title: `ملف-${id}`, project_id: 'p1', section_id, file_url: `/api/media/${id}`, file_type: 'video', sort_order: 1, is_visible: true }) as Asset;

const sections = [section('s1', 'شعار الشاشة', 1), section('s2', 'الأخبار', 2), section('s3', 'فارغ', 3)];
const assets = [asset('a1', 's1'), asset('a2', 's1'), asset('b1', 's2')];
const page = (query: string, list = assets, secs = sections) =>
  renderToStaticMarkup(
    <AppRouterContext.Provider value={router}>
      <SearchParamsContext.Provider value={new URLSearchParams(query)}>
        <ProjectDetailView viewerName={null} linkId="l1" slug="s" project={project} initialAssets={list} sections={secs} />
      </SearchParamsContext.Provider>
    </AppRouterContext.Provider>
  );

console.log('SUITE 21b: PROJECT SECTIONS — RENDERED HTML\n');

console.log('>>> 1. Cards');
let html = page('');
assert(html.includes('شعار الشاشة') && html.includes('الأخبار') && !html.includes('فارغ'), 'Non-empty sections show as cards');
assert(!html.includes('ملف-a1'), 'Files are not listed beside the cards');
assert(html.includes('قسمان • 3 ملفات'), 'The header counts sections and files');
assert(html.includes('href="/p/s/projects/p1?section=s1"'), 'A card is a real link to its section');
assert(html.includes('/api/media/a1?slug=s&amp;type=thumbnail'), 'The cover comes from the section\'s first video');
html = page('direct=true');
assert(html.includes('direct=true&amp;section=s1'), 'Direct links stay direct inside sections');
html = page('', [...assets, asset('c1', null)]);
assert(html.includes('ملفات أخرى') && html.includes('ملف-c1'), 'Files without a section are listed under the cards');

console.log('\n>>> 2. Inside a section');
html = page('section=s1');
assert(html.includes('ملف-a1') && html.includes('ملف-a2') && !html.includes('ملف-b1'), 'Only the section\'s files are listed');
assert(html.includes('كل الأقسام') && html.includes('القسم التالي') && !html.includes('القسم السابق'), 'First section: back and next, no previous');
assert(page('section=unknown').includes('section=s1'), 'An unknown section falls back to the cards');

console.log('\n>>> 3. Projects without sections');
html = page('', [asset('a1', null)], []);
assert(html.includes('ملف-a1') && html.includes('الكل (1)') && !html.includes('ملفات أخرى'), 'The page is unchanged');

console.log('\n>>> 4. Preview window');
const preview = (props: object) =>
  renderToStaticMarkup(
    <MediaLightbox asset={assets[0]} isOpen onClose={noop} viewerName={null} slug="s" projectId="p1" isApproved={false} onToggleApproval={noop} onAddComment={async () => {}} {...props} />
  );
html = preview({ position: '1 / 2', onNext: noop });
assert(/<button[^>]*disabled=""[^>]*aria-label="الملف السابق"/.test(html) && !/disabled=""[^>]*aria-label="الملف التالي"/.test(html) && html.includes('1 / 2'), 'At the start of the list only next is available');
assert(!preview({}).includes('الملف التالي'), 'A single file has no list controls');

console.log('\n>>> 5. Admin panel');
html = renderToStaticMarkup(
  <SectionsPanel projectId="p1" sections={sections} assets={[...assets, asset('c1', null)]} active="s1" onSelect={noop} onSectionsChange={noop} onSectionDeleted={noop} onError={noop} getThumbnailUrl={() => null} />
);
assert(html.includes('أقسام المشروع (3)') && html.includes('فارغ') && html.includes('بدون قسم (1)'), 'The admin also sees empty sections and unsorted files');

console.log('\n>>> 6. Arabic counts');
assert(
  [0, 1, 2, 3, 13, 100].map(formatArabicSectionCount).join('|') === 'لا توجد أقسام|قسم واحد|قسمان|3 أقسام|13 قسماً|100 قسم',
  'Section counts are grammatical'
);

console.log(`\nSUITE 21b RESULTS: ${passed} PASSED, ${failed} FAILED\n`);
if (failed > 0) process.exit(1);
