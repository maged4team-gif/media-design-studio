/**
 * Test Suite 20: Strict Supabase mode and request-handling hardening
 * - A failed database call surfaces; it never reads as "not found" or reports a write as saved
 * - A malformed id or one failed call does not affect later requests
 * - Seed data is unreachable in Supabase mode
 * - Cookie parsing, parallel login attempts and media headers
 *
 * Uses a mock client only. Run via:
 *   npx tsx --conditions=react-server scripts/tests/20-data-integrity.test.ts
 */

process.env.DATA_MODE = 'supabase';
process.env.SESSION_SECRET = 'test-only-secret-for-suite-twenty';
delete process.env.NEXT_PUBLIC_SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

import { dataService, getDataMode, DataStoreError } from '../../lib/data/service';
import { setTestSupabaseClient } from '../../lib/supabase/server';
import { extractCookieFromRequest } from '../../lib/auth/session';
import { consumeRateLimit, resetRateLimit } from '../../lib/auth/rate-limit';
import { attachmentDisposition, isSafeInlineType } from '../../lib/media-delivery';
import { getFileExtension } from '../../lib/upload/file-types';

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

async function rejects(fn: () => Promise<unknown>, prefix: string = 'DB_ERROR'): Promise<boolean> {
  try {
    await fn();
    return false;
  } catch (e: any) {
    return e instanceof DataStoreError || String(e?.message).startsWith(prefix);
  }
}

/** A query builder that answers every chain with one fixed result. */
function mockClient(result: { data: unknown; error: unknown }) {
  const calls = { count: 0 };
  const builder: any = new Proxy(
    {},
    {
      get(_t, prop) {
        if (prop === 'then') return (resolve: (v: unknown) => void) => resolve(result);
        return () => {
          calls.count++;
          return builder;
        };
      },
    }
  );
  return { client: { from: () => builder, rpc: () => builder, storage: { from: () => builder } }, calls };
}

const DB_DOWN = { data: null, error: { code: '57014', message: 'canceling statement due to timeout' } };
const NO_ROW = { data: null, error: null };
const GOOD_UUID = '11111111-1111-4111-8111-111111111111';

async function runTests() {
  console.log('================================================================');
  console.log('SUITE 20: STRICT SUPABASE MODE AND HARDENING');
  console.log('================================================================\n');

  console.log('>>> 1. Data source');
  assert(getDataMode() === 'supabase', 'DATA_MODE decides the mode');
  const saved = process.env.DATA_MODE;
  delete process.env.DATA_MODE;
  let threw = false;
  try {
    getDataMode();
  } catch (e: any) {
    threw = String(e?.message).startsWith('CONFIG_ERROR');
  }
  process.env.DATA_MODE = saved;
  assert(threw, 'Missing DATA_MODE is a config error, not demo data');
  assert(await rejects(() => dataService.getAccessLinkBySlug('x7K29AbC'), 'CONFIG_ERROR'), 'Supabase mode without credentials refuses to serve anything');

  console.log('\n>>> 2. Failed reads surface');
  setTestSupabaseClient(mockClient(DB_DOWN).client);
  assert(await rejects(() => dataService.getAccessLinkBySlug('abc')), 'Link lookup');
  assert(await rejects(() => dataService.getAccessLinkAuthDataBySlug('abc')), 'Login lookup');
  assert(await rejects(() => dataService.getAllProjects()), 'Admin project list');
  assert(await rejects(() => dataService.getAllAccessLinks()), 'Admin link list');
  assert(await rejects(() => dataService.getProjectById(GOOD_UUID)), 'Project lookup');
  assert(await rejects(() => dataService.getAssetById(GOOD_UUID)), 'File lookup');
  assert(await rejects(() => dataService.getAssetsForProject(GOOD_UUID)), 'Project files');

  console.log('\n>>> 3. Failed writes never report success');
  assert(await rejects(() => dataService.addComment(GOOD_UUID, GOOD_UUID, 'س', 'نص')), 'Comment');
  assert(await rejects(() => dataService.toggleApproval(GOOD_UUID, GOOD_UUID, 'س', true)), 'Approval');
  assert(await rejects(() => dataService.createAccessLink('س', '', [])), 'Create link');
  assert(await rejects(() => dataService.updateAccessLink(GOOD_UUID, { enabled: false })), 'Disable link');
  assert(await rejects(() => dataService.deleteAccessLink(GOOD_UUID)), 'Delete link');
  assert(await rejects(() => dataService.deleteAsset(GOOD_UUID)), 'Delete file');
  assert(await rejects(() => dataService.reorderAssets([GOOD_UUID])), 'Reorder files');
  assert(await rejects(() => dataService.createAsset({ project_id: GOOD_UUID, title: 'س', file_url: '/x' } as any)), 'Register file');

  console.log('\n>>> 4. Missing rows are not errors, and seed data is unreachable');
  setTestSupabaseClient(mockClient(NO_ROW).client);
  assert((await dataService.getAccessLinkBySlug('x7K29AbC')) === null, 'The demo link does not exist in Supabase mode');
  assert((await dataService.getAccessLinkAuthDataBySlug('x7K29AbC')) === null, 'The demo login does not exist in Supabase mode');
  assert((await dataService.getProjectById(GOOD_UUID)) === null, 'Missing project is null');

  console.log('\n>>> 5. Malformed ids');
  const { client, calls } = mockClient(DB_DOWN);
  setTestSupabaseClient(client);
  assert((await dataService.getProjectForClient(GOOD_UUID, 'x')) === null, 'Client project id "x" is simply not found');
  assert((await dataService.getAssetById('x')) === null, 'File id "x" is simply not found');
  assert((await dataService.getProjectById('../etc')) === null, 'Project id "../etc" is simply not found');
  assert(calls.count === 0, 'Malformed ids never reach the database', String(calls.count));

  console.log('\n>>> 6. One failure does not affect later calls');
  setTestSupabaseClient(mockClient(DB_DOWN).client);
  await dataService.getProjectById(GOOD_UUID).catch(() => null);
  const row = { id: GOOD_UUID, title: 'حقيقي', cover_url: null };
  setTestSupabaseClient(mockClient({ data: row, error: null }).client);
  const recovered = await dataService.getProjectById(GOOD_UUID);
  assert(recovered?.title === 'حقيقي', 'The next call reads real data at once');
  setTestSupabaseClient(null);

  console.log('\n>>> 7. Cookies');
  const evilSlug = '(a+)+$';
  const start = Date.now();
  const req = (cookie: string) => new Request('http://localhost/', { headers: { cookie } });
  extractCookieFromRequest(req(`client_session_${'a'.repeat(40)}!=1`), `client_session_${evilSlug}`);
  assert(Date.now() - start < 200, 'A regex-shaped slug cannot stall the server');
  assert(extractCookieFromRequest(req('a=1'), '(') === undefined, 'A broken-regex slug does not throw');
  assert(extractCookieFromRequest(req('admin_session=%E0%A4%A'), 'admin_session') === undefined, 'A malformed cookie value does not throw');
  assert(extractCookieFromRequest(req('x=1; admin_session=abc%3D; y=2'), 'admin_session') === 'abc=', 'Normal cookies still parse');
  assert(extractCookieFromRequest(req('xadmin_session=bad'), 'admin_session') === undefined, 'A similar cookie name does not match');

  console.log('\n>>> 8. Parallel login attempts');
  const key = 'suite20:burst';
  resetRateLimit(key);
  const burst = Array.from({ length: 50 }, () => consumeRateLimit(key, 5, 60000));
  assert(burst.filter((r) => r.allowed).length === 5, 'A burst of 50 gets exactly the 5 allowed attempts');
  resetRateLimit(key);

  console.log('\n>>> 9. Media headers');
  for (const t of ['video/mp4', 'audio/mpeg', 'image/png', 'image/jpeg; charset=x', 'application/pdf']) {
    assert(isSafeInlineType(t), `${t} opens inline`);
  }
  for (const t of ['text/html', 'image/svg+xml', 'application/xhtml+xml', 'application/octet-stream', '', null]) {
    assert(!isSafeInlineType(t), `${t || 'missing type'} is forced to download`);
  }
  const header = attachmentDisposition('تقرير "نهائي".pdf');
  assert(header.includes(`filename*=UTF-8''${encodeURIComponent('تقرير "نهائي".pdf')}`), 'The Arabic file name is kept');
  assert(/^attachment; filename="[\x20-\x7E]+"; /.test(header) && !/filename="[^;]*\\"/.test(header), 'The fallback name is safe ASCII');
  assert(getFileExtension('a.b.DOCX') === 'docx' && getFileExtension('noext') === '', 'File extensions are read from the end');

  console.log('\n================================================================');
  console.log(`SUITE 20 RESULTS: ${passed} PASSED, ${failed} FAILED`);
  console.log('================================================================\n');
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error('Test run error:', err);
  process.exit(1);
});
