/**
 * Test Suite 21: Sections inside a project
 * - Folder → sections planning (names, numbering, wrapper folder, order)
 * - Migration 015 on a real Postgres engine: cascade and "files survive" rules
 * - Section APIs: auth, validation, ownership, order, cover, deletion
 * - What the client page receives
 *
 * Run via: npx tsx --conditions=react-server scripts/tests/21-project-sections.test.ts
 * (UI rendering is covered by 21-project-sections-render.test.tsx)
 */

process.env.DATA_MODE = 'demo';

import fs from 'fs';
import path from 'path';
import { PGlite } from '@electric-sql/pglite';
import { dataService } from '../../lib/data/service';
import { setTestSupabaseClient } from '../../lib/supabase/server';
import { createAdminSessionToken } from '../../lib/auth/session';
import { planFolderUpload, sectionTitleFromFolder } from '../../lib/upload/folder-plan';
import { groupAssetsBySection } from '../../lib/sections';
import { prepareAssetsForLink } from '../../app/p/[slug]/link-context';
import { POST as createSections, PUT as orderSections } from '../../app/api/admin/projects/[id]/sections/route';
import { PATCH as patchSection, DELETE as deleteSection } from '../../app/api/admin/sections/[id]/route';
import type { AccessLink, AssetSection } from '../../lib/supabase/database.types';

let passed = 0;
let failed = 0;

function assert(condition: boolean, testName: string, detail?: string) {
  if (condition) {
    console.log(`  [PASS] ${testName}`);
    passed++;
  } else {
    console.error(`  [FAIL] ${testName} ${detail ? `(${detail})` : ''}`);
    failed++;
  }
}

function request(method: string, body: unknown, admin = true): Request {
  return new Request('http://localhost:3000/api/admin/x', {
    method,
    headers: {
      origin: 'http://localhost:3000',
      host: 'localhost:3000',
      'content-type': 'application/json',
      ...(admin ? { cookie: `admin_session=${encodeURIComponent(createAdminSessionToken())}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

async function testMigration() {
  console.log('\n>>> 2. Migration 015 on Postgres');
  const db = new PGlite();
  await db.exec(`
    CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
    CREATE TABLE projects (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), title TEXT);
    CREATE TABLE assets (id UUID PRIMARY KEY DEFAULT gen_random_uuid(), project_id UUID NOT NULL REFERENCES projects(id) ON DELETE CASCADE, title TEXT);
  `);
  const sql = fs.readFileSync(path.resolve('supabase/migrations/20261220000015_asset_sections.sql'), 'utf8');
  await db.exec(sql);
  await db.exec(sql);
  assert(true, 'Migration applies, and applies twice without error');

  const one = async (q: string) => (await db.query<any>(q)).rows[0];
  const p = await one(`INSERT INTO projects(title) VALUES ('p') RETURNING id`);
  const s = await one(`INSERT INTO asset_sections(project_id, title) VALUES ('${p.id}', 'الأخبار') RETURNING id`);
  const a = await one(`INSERT INTO assets(project_id, title, section_id) VALUES ('${p.id}', 'v', '${s.id}') RETURNING id`);
  await db.exec(`UPDATE asset_sections SET cover_asset_id = '${a.id}'`);

  await db.exec(`DELETE FROM assets WHERE id = '${a.id}'`);
  assert((await one(`SELECT cover_asset_id c FROM asset_sections`)).c === null, 'Deleting the cover file keeps the section and clears its cover');

  await db.exec(`INSERT INTO assets(project_id, title, section_id) VALUES ('${p.id}', 'v2', '${s.id}')`);
  await db.exec(`DELETE FROM asset_sections`);
  const kept = await one(`SELECT count(*)::int n, count(section_id)::int s FROM assets`);
  assert(kept.n === 1 && kept.s === 0, 'Deleting a section keeps its files in the project');

  await db.exec(`INSERT INTO asset_sections(project_id, title) VALUES ('${p.id}', 'x')`);
  await db.exec(`DELETE FROM projects`);
  assert((await one(`SELECT count(*)::int n FROM asset_sections`)).n === 0, 'Deleting a project deletes its sections');

  const priv = await one(`SELECT has_table_privilege('anon','asset_sections','SELECT') a, has_table_privilege('authenticated','asset_sections','INSERT') b, relrowsecurity r FROM pg_class WHERE relname='asset_sections'`);
  assert(!priv.a && !priv.b && priv.r, 'The table is closed to public roles');
  await db.close();
}

async function runTests() {
  console.log('================================================================');
  console.log('SUITE 21: PROJECT SECTIONS');
  console.log('================================================================\n');

  console.log('>>> 1. Folder planning');
  const plan = (paths: string[]) => planFolderUpload(paths.map((p) => ({ file: p.split('/').pop()!, path: p })));
  const channel = plan([
    'Videos/فواصل حركة الشعار/77 - الشعار المجسّم.mp4',
    'Videos/10 - شارات البث/54 - مباشر.mp4',
    'Videos/02 - شعار الشاشة/04 - دوران.mp4',
    'Videos/02 - شعار الشاشة/03 - خريطة.mp4',
    'Videos/01 - هوية قناة اليمن/01 - مقدمة الأفق.mp4',
  ]);
  assert(
    channel.sectionTitles.join('|') === 'هوية قناة اليمن|شعار الشاشة|شارات البث|فواصل حركة الشعار',
    'Numbered folders come first in numeric order, unnumbered last',
    channel.sectionTitles.join('|')
  );
  assert(channel.items[1].file === '03 - خريطة.mp4' && channel.items[2].file === '04 - دوران.mp4', 'Files follow their own numbers');
  assert(channel.items.every((i) => i.sectionTitle !== 'Videos'), 'The wrapper folder does not become a section');

  const direct = plan(['02 - ب/1.mp4', '01 - أ/1.mp4']);
  assert(direct.sectionTitles.join('|') === 'أ|ب', 'Folders dropped without a wrapper are sections themselves');
  assert(plan(['شعار/1.mp4', 'شعار/2.mp4']).sectionTitles.join() === 'شعار', 'A single folder of files is one section');
  const mixed = plan(['V/a.mp4', 'V/01 - x/b.mp4']);
  assert(mixed.sectionTitles.join() === 'x' && mixed.items[1].sectionTitle === null, 'Loose files in the wrapper stay without a section');
  assert(plan(['a.mp4', 'x/b.mp4']).items.find((i) => i.file === 'a.mp4')?.sectionTitle === null, 'Files dropped beside folders stay without a section');
  assert(sectionTitleFromFolder('٠٣ - الأخبار') === 'الأخبار' && sectionTitleFromFolder('2026') === '2026', 'Arabic digits are stripped; a purely numeric name is kept');
  assert(sectionTitleFromFolder('24 ساعة') === '24 ساعة', 'A number that is part of the name is kept');

  await testMigration();

  console.log('\n>>> 3. Section API');
  const project = await dataService.createProject({ title: 'هوية', progress: 0, is_visible: true, is_archived: false } as any);
  const otherProject = await dataService.createProject({ title: 'آخر', progress: 0, is_visible: true, is_archived: false } as any);
  const create = (titles: unknown, id = project.id, admin = true) => createSections(request('POST', { titles }, admin), ctx(id));

  assert((await create(['x'], project.id, false)).status === 401, 'Creating needs an admin session');
  assert((await create([])).status === 400 && (await create(['  '])).status === 400, 'Empty lists and blank names are refused');
  assert((await create(['x'], 'missing')).status === 404, 'Unknown project is 404');

  let sections: AssetSection[] = (await (await create(['الأخبار', 'الفواصل', 'الأخبار'])).json()).sections;
  assert(sections.map((s) => s.title).join('|') === 'الأخبار|الفواصل', 'Sections are created in order without duplicates');
  const again: AssetSection[] = (await (await create(['الفواصل', 'شارات'])).json()).sections;
  assert(again.length === 3 && again[1].id === sections[1].id && again[2].title === 'شارات', 'Dropping the folder again reuses its sections');
  sections = again;

  const addAsset = (title: string, sort: number, extra: object = {}) =>
    dataService.createAsset({
      project_id: project.id, title, file_url: `/uploads/${title}`, file_type: 'video', mime_type: 'video/mp4',
      sort_order: sort, is_visible: true, original_filename: title, ...extra,
    } as any);
  const v1 = await addAsset('v1.mp4', 1, { section_id: sections[0].id });
  const v2 = await addAsset('v2.mp4', 2, { section_id: sections[0].id });
  const hidden = await addAsset('hidden.mp4', 3, { section_id: sections[1].id, is_visible: false });
  const loose = await addAsset('loose.mp4', 4);

  const cover = (sectionId: string, assetId: string | null) => patchSection(request('PATCH', { cover_asset_id: assetId }), ctx(sectionId));
  assert((await cover(sections[0].id, v2.id)).status === 200, 'A file of the section can be its cover');
  assert((await cover(sections[0].id, loose.id)).status === 400, 'A file outside the section cannot');
  assert((await patchSection(request('PATCH', { title: 'نشرة' }), ctx(sections[0].id))).status === 200, 'Rename works');
  assert((await patchSection(request('PATCH', { title: 'x' }), ctx('missing'))).status === 404, 'Unknown section is 404');

  const reversed = [...sections].reverse().map((s) => s.id);
  await orderSections(request('PUT', { orderedIds: reversed }), ctx(project.id));
  assert((await dataService.getSectionsForProject(project.id)).map((s) => s.id).join() === reversed.join(), 'Order is saved');
  await orderSections(request('PUT', { orderedIds: sections.map((s) => s.id) }), ctx(otherProject.id));
  assert((await dataService.getSectionsForProject(project.id))[0].id === reversed[0], "Another project's request cannot reorder them");

  console.log('\n>>> 4. Client view');
  const link = { id: 'l', viewer_name: 'x', allow_download: true } as AccessLink;
  const visible = prepareAssetsForLink(await dataService.getAssetsForProject(project.id, true, 's'), link);
  const { groups, unsectioned } = groupAssetsBySection(await dataService.getSectionsForProject(project.id), visible);
  assert(groups.length === 1 && groups[0].section.title === 'نشرة', 'Sections with no visible file are left out');
  assert(groups[0].cover?.id === v2.id, 'The chosen cover is used');
  assert(groups[0].assets.map((a) => a.id).join() === [v1.id, v2.id].join(), 'Files keep their order');
  assert(unsectioned.length === 1 && unsectioned[0].id === loose.id, 'Files without a section are kept apart');
  assert(!visible.some((a) => a.id === hidden.id), 'Hidden files are not sent');
  await dataService.updateAsset(v2.id, { is_visible: false });
  const after = groupAssetsBySection(await dataService.getSectionsForProject(project.id), await dataService.getAssetsForProject(project.id, true));
  assert(after.groups[0].cover?.id === v1.id, 'A hidden cover falls back to the next file');

  console.log('\n>>> 5. Deletion');
  assert((await deleteSection(request('DELETE', undefined), ctx(sections[0].id))).status === 200, 'Section is deleted');
  const left = await dataService.getAssetById(v1.id);
  assert(left !== null && left.section_id === null, 'Its files stay in the project');
  await dataService.deleteProject(project.id);
  await dataService.deleteProject(otherProject.id);
  assert((await dataService.getSectionsForProject(project.id)).length === 0, 'Deleting the project deletes its sections');

  console.log('\n>>> 6. Before migration 015');
  process.env.DATA_MODE = 'supabase';
  const missing = { data: null, error: { code: 'PGRST205', message: "Could not find the table 'public.asset_sections'" } };
  const builder: any = new Proxy({}, { get: (_t, prop) => (prop === 'then' ? (ok: (v: unknown) => void) => ok(missing) : () => builder) });
  setTestSupabaseClient({ from: () => builder });
  const uuid = '11111111-1111-4111-8111-111111111111';
  assert((await dataService.getSectionsForProject(uuid)).length === 0, 'Projects open normally without sections');
  const message = await dataService.ensureSections(uuid, ['x']).then(() => '', (e) => String(e.message));
  assert(message.startsWith('MIGRATION_REQUIRED'), 'Creating a section asks for the migration');
  setTestSupabaseClient(null);

  console.log('\n================================================================');
  console.log(`SUITE 21 RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Test run error:', err);
  process.exit(1);
});
