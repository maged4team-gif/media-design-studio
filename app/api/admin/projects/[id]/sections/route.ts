import { NextResponse } from 'next/server';
import { rejectUnlessAdmin } from '@/lib/auth/admin-request';
import { dataService } from '@/lib/data/service';
import { normalizeSectionTitle } from '@/lib/sections';
import { mapLinkError } from '../../../links/errors';

const MAX_SECTIONS_PER_REQUEST = 200;

interface RouteProps {
  params: Promise<{ id: string }>;
}

/** Creates the missing sections among `titles` and returns all sections of the project. */
export async function POST(req: Request, { params }: RouteProps) {
  const rejected = await rejectUnlessAdmin(req);
  if (rejected) return rejected;

  const { id } = await params;
  try {
    const { titles } = await req.json();
    if (!Array.isArray(titles) || titles.length === 0 || titles.length > MAX_SECTIONS_PER_REQUEST) {
      return NextResponse.json({ error: 'قائمة الأقسام غير صالحة' }, { status: 400 });
    }
    const cleanTitles = titles.map(normalizeSectionTitle);

    if (!(await dataService.getProjectById(id))) {
      return NextResponse.json({ error: 'المشروع غير موجود' }, { status: 404 });
    }
    return NextResponse.json({ success: true, sections: await dataService.ensureSections(id, cleanTitles) });
  } catch (error) {
    const mapped = mapLinkError(error);
    if (mapped) return mapped;
    console.error('Create sections error:', error);
    return NextResponse.json({ error: 'تعذر إنشاء الأقسام' }, { status: 500 });
  }
}

/** Saves the order of the project's sections. */
export async function PUT(req: Request, { params }: RouteProps) {
  const rejected = await rejectUnlessAdmin(req);
  if (rejected) return rejected;

  const { id } = await params;
  try {
    const { orderedIds } = await req.json();
    if (!Array.isArray(orderedIds) || !orderedIds.every((v) => typeof v === 'string')) {
      return NextResponse.json({ error: 'قائمة المعرفات غير صالحة' }, { status: 400 });
    }
    await dataService.reorderSections(id, orderedIds);
    return NextResponse.json({ success: true });
  } catch (error) {
    const mapped = mapLinkError(error);
    if (mapped) return mapped;
    console.error('Reorder sections error:', error);
    return NextResponse.json({ error: 'تعذر حفظ ترتيب الأقسام' }, { status: 500 });
  }
}
