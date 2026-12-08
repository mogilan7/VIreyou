import { describe, expect, it } from 'vitest';
import { isAllowedAuthHost, resolveSafeAuthOrigin, sanitizeAuthNextPath } from '../safe-origin';

describe('DEV-TOOLS-004.6 — Auth Origin & Open Redirect Hardening', () => {
  it('blocks Host Header Injection and arbitrary vercel.app domains', () => {
    expect(isAllowedAuthHost('vireyou.com')).toBe(true);
    expect(isAllowedAuthHost('www.vireyou.com')).toBe(true);
    expect(isAllowedAuthHost('longevity-portal-abc123-mogilevandrey-4982s-projects.vercel.app')).toBe(true);
    expect(isAllowedAuthHost('v-ireyou-2s6b2agp9-mogilevandrey-4982s-projects.vercel.app')).toBe(true);

    expect(isAllowedAuthHost('evil.com')).toBe(false);
    expect(isAllowedAuthHost('evil.vercel.app')).toBe(false);
    expect(isAllowedAuthHost('vireyou.com.evil.com')).toBe(false);
    expect(isAllowedAuthHost('vireyou.com@evil.com')).toBe(false);
    expect(isAllowedAuthHost('localhost:3000', { nodeEnv: 'production' })).toBe(false);
    expect(isAllowedAuthHost('localhost:3000', { nodeEnv: 'development' })).toBe(true);
  });

  it('resolves safe origin and falls back to vireyou.com on spoofed X-Forwarded-Host', () => {
    expect(
      resolveSafeAuthOrigin({
        forwardedHost: 'evil.com',
        host: 'evil.com',
        requestOrigin: 'https://evil.com',
        siteUrl: 'https://vireyou.com',
        nodeEnv: 'production',
      })
    ).toBe('https://vireyou.com');

    expect(
      resolveSafeAuthOrigin({
        forwardedHost: 'longevity-portal-kvnwfbfpc-mogilevandrey-4982s-projects.vercel.app',
        siteUrl: 'https://vireyou.com',
        nodeEnv: 'production',
      })
    ).toBe('https://longevity-portal-kvnwfbfpc-mogilevandrey-4982s-projects.vercel.app');
  });

  it('sanitizes next path against open redirects', () => {
    expect(sanitizeAuthNextPath('/ru/tools/fatigue?handoff=1')).toBe('/ru/tools/fatigue?handoff=1');
    expect(sanitizeAuthNextPath('//evil.com')).toBe('/cabinet');
    expect(sanitizeAuthNextPath('/\\evil.com')).toBe('/cabinet');
    expect(sanitizeAuthNextPath('https://evil.com')).toBe('/cabinet');
    expect(sanitizeAuthNextPath('/ru\r\nLocation: https://evil.com')).toBe('/cabinet');
  });
});

