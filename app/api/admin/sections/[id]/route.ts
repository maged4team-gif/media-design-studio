import { NextResponse } from 'next/server';
import { rejectUnlessAdmin } from '@/lib/auth/admin-request';
import { dataService } from '@/lib/data/service';
import { normalizeSectionTitle } from '@/lib/sections';
import { mapLinkError } from '../../links/errors';

interface RouteProps {
  params: Promise<{ id: string }>;
}

/** Renames a section and/or picks the file used as its cover. */
export async function PATCH(req: Request, { params }: RouteProps) {
  const rejected = await rejectUnlessAdmin(req);
  if (rejected) return rejected;

  const { id } = await params;
  try {
    const body = await req.json();
    const current = await dataService.getSectionById(id);
    if (!current) return NextResponse.json({ error: 'القسم غير موجود' }, { status: 404 });

    const update: { title?: string; cover_asset_id?: string | null } = {};
    if (body.title !== undefined) update.title = normalizeSectionTitle(body.title);
    if (body.cover_asset_id !== undefined) {
      if (body.cover_asset_id) {
        const asset = await dataService.getAssetById(String(body.cover_asset_id));
        if (!asset || asset.section_id !== id) {
          return NextResponse.json({ error: 'اختر غلافاً من ملفات هذا القسم' }, { status: 400 });
        }
      }
      update.cover_asset_id = body.cover_asset_id || null;
    }
    if (Object.keys(update).length === 0) {
      return NextResponse.json({ error: 'لا يوجد ما يُحفظ' }, { status: 400 });
    }

    return NextResponse.json({ success: true, section: await dataService.updateSection(id, update) });
  } catch (error) {
    const mapped = mapLinkError(error);
    if (mapped) return mapped;
    console.error('Update section error:', error);
    return NextResponse.json({ error: 'تعذر تعديل القسم' }, { status: 500 });
  }
}

/** Deletes the section. Its files stay in the project. */
export async function DELETE(req: Request, { params }: RouteProps) {
  const rejected = await rejectUnlessAdmin(req);
  if (rejected) return rejected;

  const { id } = await params;
  try {
    if (!(await dataService.deleteSection(id))) {
      return NextResponse.json({ error: 'القسم غير موجود' }, { status: 404 });
    }
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Delete section error:', error);
    return NextResponse.json({ error: 'تعذر حذف القسم' }, { status: 500 });
  }
}
