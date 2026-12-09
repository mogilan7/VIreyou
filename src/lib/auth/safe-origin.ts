/**
 * DEV-TOOLS-004.6 — Strict origin & redirect allowlist for auth callbacks and signup.
 * Prevents Host Header Injection (X-Forwarded-Host / Host spoofing) and Open Redirects.
 */

const PRODUCTION_HOSTS = new Set(['vireyou.com', 'www.vireyou.com']);
const PREVIEW_HOST_PATTERN = /^(longevity-portal|v-ireyou)-[a-z0-9-]+-mogilevandrey-4982s-projects\.vercel\.app$/i;
const LOCAL_HOST_PATTERN = /^(localhost|127\.0\.0\.1)(:\d{2,5})?$/i;

export function sanitizeAuthNextPath(raw: unknown, fallback: string = '/cabinet'): string {
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith('/')) return fallback;
  if (trimmed.startsWith('//') || trimmed.startsWith('/\\')) return fallback;
  if (trimmed.includes('://') || /[\r\n\t\0]/.test(trimmed)) return fallback;
  return trimmed;
}

export function isAllowedAuthHost(
  hostHeader: string | null | undefined,
  options?: { nodeEnv?: string; vercelUrl?: string | null; siteUrl?: string | null }
): boolean {
  if (!hostHeader) return false;
  const normalized = hostHeader.trim().toLowerCase();
  // Reject any path, userinfo, whitespace, or multiple hosts
  if (!normalized || /[/@\\\s,]/.test(normalized)) return false;

  const hostWithoutPort = normalized.split(':')[0];
  if (PRODUCTION_HOSTS.has(hostWithoutPort)) return true;

  if (options?.siteUrl) {
    try {
      const siteHost = new URL(options.siteUrl).hostname.toLowerCase();
      if (hostWithoutPort === siteHost) return true;
    } catch {
      // ignore invalid siteUrl
    }
  }

  if (options?.vercelUrl) {
    const vercelHost = options.vercelUrl.trim().toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
    if (vercelHost && normalized === vercelHost) return true;
  }

  if (PREVIEW_HOST_PATTERN.test(hostWithoutPort)) return true;

  const env = options?.nodeEnv ?? process.env.NODE_ENV;
  if (env === 'development' && LOCAL_HOST_PATTERN.test(normalized)) return true;

  return false;
}

export function resolveSafeAuthOrigin(params: {
  forwardedHost?: string | null;
  host?: string | null;
  forwardedProto?: string | null;
  requestOrigin?: string | null;
  siteUrl?: string | null;
  vercelUrl?: string | null;
  nodeEnv?: string;
}): string {
  const siteUrl = params.siteUrl ?? process.env.NEXT_PUBLIC_SITE_URL ?? 'https://vireyou.com';
  const vercelUrl = params.vercelUrl ?? process.env.VERCEL_URL ?? null;
  const nodeEnv = params.nodeEnv ?? process.env.NODE_ENV;
  const opts = { nodeEnv, vercelUrl, siteUrl };

  const candidates = [params.forwardedHost, params.host];
  for (const candidate of candidates) {
    if (candidate && isAllowedAuthHost(candidate, opts)) {
      const cleanHost = candidate.trim();
      const isLocal = LOCAL_HOST_PATTERN.test(cleanHost);
      const proto = isLocal ? 'http' : 'https';
      return `${proto}://${cleanHost}`;
    }
  }

  if (params.requestOrigin) {
    try {
      const u = new URL(params.requestOrigin);
      if (isAllowedAuthHost(u.host, opts)) {
        const isLocal = LOCAL_HOST_PATTERN.test(u.host);
        return `${isLocal ? 'http' : 'https'}://${u.host}`;
      }
    } catch {
      // fall through
    }
  }

  try {
    const fallback = new URL(siteUrl);
    if (isAllowedAuthHost(fallback.host, opts)) {
      return `${fallback.protocol}//${fallback.host}`;
    }
  } catch {
    // fall through
  }

  return 'https://vireyou.com';
}

