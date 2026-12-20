import { NextResponse } from 'next/server';
import { getAdminSession, extractCookieFromRequest } from '@/lib/auth/session';
import { verifyRequestOrigin } from '@/lib/auth/csrf';
import { dataService } from '@/lib/data/service';
import { ALLOWED_UPLOAD_EXTENSIONS, getFileExtension } from '@/lib/upload/file-types';
import {
  getFileMetadata,
  moveDriveFile,
  isDriveFolderEmpty,
  deleteDriveFileOrFolder,
} from '@/lib/drive/client';
import { getDriveCredentials } from '@/lib/drive/credentials-store';
import crypto from 'crypto';

export async function POST(req: Request) {
  if (!verifyRequestOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به (CSRF Mismatch)' }, { status: 403 });
  }

  const adminToken = extractCookieFromRequest(req, 'admin_session');
  const isAdmin = await getAdminSession(adminToken);
  if (!isAdmin) {
    return NextResponse.json({ error: 'غير مصرح للوصول لهذه العملية' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const {
      fileId,
      projectId,
      title,
      mimeType,
      fileSize,
      durationSeconds,
      version,
      sortOrder,
      sectionId,
    } = body;

    if (!fileId || !projectId || !title) {
      return NextResponse.json(
        { error: 'معطيات التسجيل غير مكتملة (fileId, projectId, title مطلوبة)' },
        { status: 400 }
      );
    }

    const project = await dataService.getProjectById(projectId);
    if (!project) {
      return NextResponse.json({ error: 'المشروع المحدد غير موجود' }, { status: 404 });
    }

    if (sectionId) {
      const section = await dataService.getSectionById(String(sectionId));
      if (!section || section.project_id !== project.id) {
        return NextResponse.json({ error: 'القسم المحدد غير موجود في هذا المشروع' }, { status: 400 });
      }
    }

    // 1. Server-side Pre-registration Verification against Google Drive
    let metadata = await getFileMetadata(fileId);
    if (!metadata) {
      return NextResponse.json(
        { error: 'الملف غير موجود في Google Drive أو تعذر التحقق منه' },
        { status: 404 }
      );
    }

    if (metadata.trashed) {
      return NextResponse.json(
        { error: 'الملف محذوف في سلة محذوفات Google Drive ولا يمكن تسجيله' },
        { status: 400 }
      );
    }

    // Checked first: a file that is already registered must never be moved between folders
    // Global Idempotent check (including hidden and all-project assets)
    const existingByDriveId = await dataService.getAssetByDriveFileId(fileId);
    if (existingByDriveId) {
      return NextResponse.json({
        success: true,
        asset: existingByDriveId,
        idempotent: true,
      });
    }

    if (!ALLOWED_UPLOAD_EXTENSIONS.has(getFileExtension(String(metadata.name || title)))) {
      return NextResponse.json({ error: 'نوع الملف غير مسموح به' }, { status: 400 });
    }

    // Strictly enforce parent folder match: Reject if project folder ID is missing or parent does not match
    if (!project.drive_folder_id) {
      return NextResponse.json(
        { error: 'المشروع المحدد ليس له مجلد مخصص في Google Drive. تعذر إثبات صحة موضع الملف.' },
        { status: 400 }
      );
    }

    const officialFolderId = project.drive_folder_id.trim();
    let hasOfficialParent = Boolean(metadata.parents && metadata.parents.includes(officialFolderId));

    if (!hasOfficialParent) {
      // Safe Server-Side Recovery for files caught in concurrent folder creation races:
      const currentParentId = metadata.parents?.[0];
      if (currentParentId) {
        try {
          const parentMeta = await getFileMetadata(currentParentId);
          if (parentMeta) {
            // Verify that the current parent folder was created for THIS project
            const isProjectOrphanFolder =
              Boolean(parentMeta.name?.includes(`[${project.id}]`)) ||
              Boolean(parentMeta.name?.includes(project.id));

            const storedCreds = await getDriveCredentials().catch(() => null);
            const rootFolderId = (storedCreds?.rootFolderId || process.env.GOOGLE_DRIVE_ROOT_FOLDER_ID || '').trim();
            const isUnderArchiveRoot = Boolean(rootFolderId && parentMeta.parents?.includes(rootFolderId));

            if (isProjectOrphanFolder || isUnderArchiveRoot) {
              console.log(
                `[Drive Recovery] Moving file ${fileId} from orphan project folder ${currentParentId} to official project folder ${officialFolderId}`
              );
              const moveRes = await moveDriveFile(fileId, officialFolderId, currentParentId);
              if (moveRes.success) {
                // Re-fetch metadata from Google Drive to strictly confirm new parent
                const refreshedMeta = await getFileMetadata(fileId);
                if (refreshedMeta?.parents?.includes(officialFolderId)) {
                  metadata = refreshedMeta;
                  hasOfficialParent = true;
                  console.log(
                    `[Drive Recovery] Successfully moved and verified file ${fileId} in official folder ${officialFolderId}`
                  );

                  // If the orphan folder is now empty, clean it up safely
                  const isEmpty = await isDriveFolderEmpty(currentParentId);
                  if (isEmpty) {
                    deleteDriveFileOrFolder(currentParentId, { isFolder: true, safeRootFolderId: rootFolderId }).catch(
                      () => {}
                    );
                  }
                }
              } else {
                console.warn(`[Drive Recovery] Failed to move file ${fileId}:`, moveRes.error);
              }
            }
          }
        } catch (recoverErr: any) {
          console.warn('[Drive Recovery] Exception during orphan folder recovery:', recoverErr?.message);
        }
      }

      // Re-verify after recovery attempt: STRICT PARENT ENFORCEMENT PRESERVED
      if (!metadata.parents || !metadata.parents.includes(officialFolderId)) {
        return NextResponse.json(
          { error: 'مجلد الملف في Google Drive لا يتطابق مع مجلد المشروع المسجل' },
          { status: 400 }
        );
      }
    }

    // 3. Extract reliable file size, mime, and file type from trusted Drive metadata
    const verifiedMime = metadata.mimeType || mimeType || 'application/octet-stream';
    const verifiedType = verifiedMime.startsWith('video/')
      ? 'video'
      : verifiedMime.startsWith('image/')
      ? 'image'
      : 'file';
    const verifiedSize = typeof metadata.size === 'number' ? metadata.size : (fileSize ? parseInt(fileSize, 10) : null);
    const verifiedFilename = metadata.name || title.trim();

    // 4. Generate asset UUID and register with real protected route /api/media/${assetId}
    const newAssetId = crypto.randomUUID();

    try {
      const asset = await dataService.createAsset({
        id: newAssetId,
        project_id: projectId,
        title: title.trim(),
        file_url: `/api/media/${newAssetId}`, // Valid protected route, never non-existent /api/media/drive/...
        file_type: verifiedType,
        mime_type: verifiedMime,
        file_size: verifiedSize,
        thumbnail_url: metadata.thumbnailLink || null,
        duration_seconds: metadata.durationSeconds ?? (durationSeconds ? parseInt(durationSeconds, 10) : null),
        version: version?.trim() || 'V1',
        sort_order: typeof sortOrder === 'number' ? sortOrder : 0,
        is_visible: true,
        original_filename: verifiedFilename,
        drive_file_id: fileId,
        drive_folder_id: project.drive_folder_id,
        source: 'drive',
        section_id: sectionId || null,
      } as any);

      return NextResponse.json({
        success: true,
        asset,
        idempotent: false,
      });
    } catch (dbErr: any) {
      // In case of concurrent insert hitting unique constraint, recover idempotently
      if (dbErr?.message?.includes('23505') || dbErr?.message?.includes('unique_assets_drive_file_id')) {
        const concurrentAsset = await dataService.getAssetByDriveFileId(fileId);
        if (concurrentAsset) {
          return NextResponse.json({
            success: true,
            asset: concurrentAsset,
            idempotent: true,
          });
        }
      }

      // In case of genuine database failure:
      // PRESERVE the file in Google Drive (NEVER delete automatically). Return actionable error.
      console.error('DB registration failed after successful Drive upload:', dbErr);
      return NextResponse.json(
        {
          error: 'فشل تسجيل الأصل في قاعدة البيانات بعد اكتمال رفعه على Google Drive',
          fileId,
          recoverable: true,
          message: 'الملف محفوظ بأمان في Google Drive ويمكن إعادة محاولة تسجيله بمعرّف الملف.',
          details: dbErr?.message,
        },
        { status: 500 }
      );
    }
  } catch (err: any) {
    console.error('Asset Drive registration fatal error:', err);
    return NextResponse.json(
      { error: err?.message || 'حدث خطأ أثناء فحص وتسجيل ملف Google Drive' },
      { status: 500 }
    );
  }
}
