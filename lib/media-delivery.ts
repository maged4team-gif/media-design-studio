/** Response header rules for files served from the app's own origin. */

const SAFE_INLINE_TYPES = /^(video\/|audio\/|image\/(jpeg|png|webp|gif|avif)$|application\/pdf$)/;

/** Only types browsers cannot execute open inline. Anything else (HTML, SVG, ...) is a download. */
export function isSafeInlineType(contentType: string | null | undefined): boolean {
  const mime = (contentType || '').split(';')[0].trim().toLowerCase();
  return SAFE_INLINE_TYPES.test(mime);
}

/** RFC 6266 attachment header: an ASCII fallback name plus the real (e.g. Arabic) name. */
export function attachmentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7E]|["\\]/g, '_');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}
