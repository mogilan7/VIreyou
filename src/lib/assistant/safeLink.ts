/**
 * Strict URL protocol & character validator for rendering markdown links safely (DEV-002A).
 * Blocks javascript:, data:, vbscript:, protocol-relative (//), backslash-relative (/\),
 * ASCII control characters (\x00-\x1F, \x7F), and malformed URLs.
 */
export function isSafeHref(rawHref: unknown): boolean {
  if (typeof rawHref !== 'string') return false;

  // Reject any ASCII control characters (including \t, \n, \r, \0) anywhere in the raw href
  if (/[\u0000-\u001F\u007F]/.test(rawHref)) {
    return false;
  }

  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  // Reject HTML entity or percent-encoded dangerous schemes (e.g. java%73cript:, &#106;avascript:, data:)
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    return false;
  }
  const normalizedSchemeCheck = decoded.replace(/[\s\u0000-\u001F\u007F]+/g, '').toLowerCase();
  if (/^(?:javascript|data|vbscript|file):/i.test(normalizedSchemeCheck) || /^&#/.test(trimmed)) {
    return false;
  }

  // Allow safe internal relative paths: single leading '/', NOT '//' and NOT '/\'
  if (trimmed.startsWith('/')) {
    if (trimmed.startsWith('//') || trimmed.startsWith('/\\') || trimmed.includes('\\') || decoded.startsWith('//') || decoded.includes('\\')) {
      return false;
    }
    return true;
  }

  // Absolute URLs: must parse cleanly via URL API with strictly http: or https:
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
