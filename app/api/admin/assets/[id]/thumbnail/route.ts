import fs from 'fs';
import path from 'path';
import { NextResponse } from 'next/server';
import { rejectUnlessAdmin } from '@/lib/auth/admin-request';
import { dataService } from '@/lib/data/service';
import { getServerSupabase } from '@/lib/supabase/server';

const MAX_THUMBNAIL_BYTES = 1024 * 1024;

interface RouteProps {
  params: Promise<{ id: string }>;
}

/** Stores the JPEG frame the admin's browser took from a video while uploading it. */
export async function POST(req: Request, { params }: RouteProps) {
  const rejected = await rejectUnlessAdmin(req);
  if (rejected) return rejected;

  const { id } = await params;
  try {
    const picture = Buffer.from(await req.arrayBuffer());
    const isJpeg = picture.length > 3 && picture[0] === 0xff && picture[1] === 0xd8 && picture[2] === 0xff;
    if (!isJpeg || picture.length > MAX_THUMBNAIL_BYTES) {
      return NextResponse.json({ error: 'صورة المعاينة غير صالحة' }, { status: 400 });
    }

    const asset = await dataService.getAssetById(id);
    if (!asset) return NextResponse.json({ error: 'الملف غير موجود' }, { status: 404 });

    const supabase = getServerSupabase();
    if (supabase) {
      const storagePath = `thumbnails/${asset.id}.jpg`;
      const { error } = await supabase.storage
        .from('media-studio-assets')
        .upload(storagePath, picture, { contentType: 'image/jpeg', upsert: true });
      if (error) throw error;
      await dataService.updateAsset(asset.id, { thumbnail_storage_path: storagePath });
    } else if (process.env.NODE_ENV !== 'production') {
      // Local demo only
      const dir = path.join(process.cwd(), 'public', 'uploads');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `thumb_${asset.id}.jpg`), picture);
      await dataService.updateAsset(asset.id, { thumbnail_url: `/uploads/thumb_${asset.id}.jpg` });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Store thumbnail error:', error);
    return NextResponse.json({ error: 'تعذر حفظ صورة المعاينة' }, { status: 500 });
  }
}
