import 'server-only';
import { NextResponse } from 'next/server';
import { extractCookieFromRequest, getAdminSession } from '@/lib/auth/session';
import { verifyRequestOrigin } from '@/lib/auth/csrf';

/** Origin and session checks for admin write requests. Returns the refusal, or null to go on. */
export async function rejectUnlessAdmin(req: Request): Promise<NextResponse | null> {
  if (!verifyRequestOrigin(req)) {
    return NextResponse.json({ error: 'طلب غير مصرح به (CSRF Mismatch)' }, { status: 403 });
  }
  if (!(await getAdminSession(extractCookieFromRequest(req, 'admin_session')))) {
    return NextResponse.json({ error: 'غير مصرح للوصول لهذه العملية' }, { status: 401 });
  }
  return null;
}
