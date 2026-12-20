import 'server-only';
import { cookies } from 'next/headers';
import crypto from 'crypto';
import { getAppSecret } from '@/lib/auth/secret';
import { getAdminSessionsValidAfter } from '@/lib/auth/admin-revocation';

function getSessionSecret(): string {
  // Throws CONFIG_ERROR in production when SESSION_SECRET is missing/short:
  // never sign sessions with a key derivable from public source code.
  return getAppSecret();
}

export function isAdminPasswordConfigured(): boolean {
  const pass = process.env.ADMIN_PASSWORD;
  return typeof pass === 'string' && pass.trim().length > 0;
}

export function verifyAdminPassword(password: string): boolean {
  const configuredPassword = process.env.ADMIN_PASSWORD;
  if (!configuredPassword || configuredPassword.trim() === '') {
    return false;
  }

  const cleanInput = password.trim();
  const cleanConfigured = configuredPassword.trim();

  // Primary constant-time comparison
  if (timingSafeEqualString(cleanInput, cleanConfigured)) {
    return true;
  }

  // Secondary constant-time check stripping accidental surrounding quotes from Vercel UI
  const unquoted = cleanConfigured.replace(/^["']|["']$/g, '');
  if (unquoted !== cleanConfigured && timingSafeEqualString(cleanInput, unquoted)) {
    return true;
  }

  return false;
}


export interface ClientSessionData {
  linkId: string;
  slug: string;
  viewerName: string;
  sessionVersion: number;
  expiresAt: number;
}

export interface AdminSessionData {
  isAdmin: boolean;
  expiresAt: number;
  /** Issued-at (ms). Tokens issued before the revocation cut-off are rejected. */
  iat: number;
  /** Fingerprint of ADMIN_PASSWORD: changing the password invalidates all sessions. */
  pwd: string;
}

export const ADMIN_SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

/**
 * Constant-time comparison to prevent timing attacks
 */
export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) {
    // Perform dummy timing-safe equal to mitigate timing discrepancy
    crypto.timingSafeEqual(bufA, bufA);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Sign data with HMAC SHA-256
 */
function sign(data: string): string {
  return crypto.createHmac('sha256', getSessionSecret()).update(data).digest('base64url');
}

/**
 * Encodes payload into a signed cookie string
 */
export function createSignedToken(payload: object): string {
  const json = JSON.stringify(payload);
  const base64 = Buffer.from(json).toString('base64url');
  const signature = sign(base64);
  return `${base64}.${signature}`;
}

/**
 * Verifies and decodes a signed token with timing-safe signature comparison
 */
export function verifySignedToken<T>(token: string | undefined): T | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [base64, signature] = parts;

  const expectedSignature = sign(base64);
  if (!timingSafeEqualString(signature, expectedSignature)) {
    return null;
  }

  try {
    const json = Buffer.from(base64, 'base64url').toString('utf-8');
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}

// -------------------------------------------------------------
// Client Viewer Session
// -------------------------------------------------------------

export async function setClientSession(
  linkId: string,
  slug: string,
  viewerName: string,
  sessionVersion: number = 1
) {
  const cookieStore = await cookies();
  const session: ClientSessionData = {
    linkId,
    slug,
    viewerName,
    sessionVersion,
    expiresAt: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const token = createSignedToken(session);

  cookieStore.set(`client_session_${slug}`, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function getClientSession(
  slug: string,
  cookieOrTokenOverride?: string
): Promise<ClientSessionData | null> {
  let token: string | undefined = cookieOrTokenOverride;

  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get(`client_session_${slug}`)?.value;
    } catch {
      // Outside Next.js request context (e.g. CLI test or script without mock request store)
      return null;
    }
  } else if (token.includes('=')) {
    // Parse cookie header format: client_session_slug=...
    token = readCookie(token, `client_session_${slug}`);
  }

  if (!token) return null;

  const session = verifySignedToken<ClientSessionData>(token);
  if (!session) return null;

  // Explicit type and range validation
  if (
    typeof session.linkId !== 'string' ||
    typeof session.slug !== 'string' ||
    typeof session.viewerName !== 'string' ||
    typeof session.sessionVersion !== 'number' ||
    typeof session.expiresAt !== 'number'
  ) {
    return null;
  }

  // Verify slug match and expiry
  if (session.slug !== slug || session.expiresAt < Date.now()) {
    return null;
  }

  return session;
}

export async function clearClientSession(slug: string) {
  const cookieStore = await cookies();
  cookieStore.delete(`client_session_${slug}`);
}

// -------------------------------------------------------------
// Admin Session
// -------------------------------------------------------------

/**
 * Keyed fingerprint of the configured admin password (never the password itself).
 * Embedded in every admin token so rotating ADMIN_PASSWORD logs out every device.
 */
function adminPasswordFingerprint(): string {
  const configured = (process.env.ADMIN_PASSWORD || '').trim().replace(/^["']|["']$/g, '');
  return crypto.createHmac('sha256', getSessionSecret()).update(`admin-password-fingerprint:v1:${configured}`).digest('base64url').slice(0, 22);
}

/**
 * Mints a signed admin session token (also used by test suites).
 */
export function createAdminSessionToken(ttlMs: number = ADMIN_SESSION_TTL_MS, issuedAt: number = Date.now()): string {
  const payload: AdminSessionData = {
    isAdmin: true,
    iat: issuedAt,
    expiresAt: issuedAt + ttlMs,
    pwd: adminPasswordFingerprint(),
  };
  return createSignedToken(payload);
}

export async function setAdminSession() {
  const cookieStore = await cookies();
  cookieStore.set('admin_session', createAdminSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: Math.floor(ADMIN_SESSION_TTL_MS / 1000),
  });
}

/** Plain parsing: cookie names can contain a request-supplied slug, so no RegExp is built from them. */
function readCookie(cookieHeader: string, cookieName: string): string | undefined {
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== cookieName) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export function extractCookieFromRequest(req: Request, cookieName: string): string | undefined {
  const cookieHeader = req.headers.get('cookie');
  if (!cookieHeader) return undefined;
  return readCookie(cookieHeader, cookieName);
}

export async function getAdminSession(cookieOrTokenOverride?: string): Promise<boolean> {
  let token: string | undefined = cookieOrTokenOverride;

  if (!token) {
    try {
      const cookieStore = await cookies();
      token = cookieStore.get('admin_session')?.value;
    } catch {
      return false;
    }
  }

  if (!token) return false;

  const session = verifySignedToken<AdminSessionData>(token);
  if (!session) return false;

  if (
    typeof session.isAdmin !== 'boolean' ||
    !session.isAdmin ||
    typeof session.expiresAt !== 'number' ||
    session.expiresAt < Date.now() ||
    typeof session.iat !== 'number' ||
    typeof session.pwd !== 'string'
  ) {
    return false;
  }

  // ADMIN_PASSWORD rotated since this token was issued
  if (!timingSafeEqualString(session.pwd, adminPasswordFingerprint())) {
    return false;
  }

  // Revoked via "log out of all devices"
  if (session.iat < (await getAdminSessionsValidAfter())) {
    return false;
  }

  return true;
}

export async function clearAdminSession() {
  const cookieStore = await cookies();
  cookieStore.delete('admin_session');
}

