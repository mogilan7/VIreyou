/**
 * DEV-TOOLS-001.7 — Server-side privacy classification for the free tools section.
 * Events from the section (and any page view under /{locale}/tools) must not be linked to a user id,
 * marketing attribution or a persistent session, and the path must not reveal which scale was opened.
 */
const TOOL_EVENT_NAMES = new Set([
  'free_tools_view',
  'tool_view',
  'tool_start',
  'tool_complete',
  'tool_save',
  'tool_repeat',
  'save_prompt_view',
  'save_cta_click',
  'tool_reminder_set',
]);

const TOOLS_PATH_RE = /^\/(?:(?:ru|en)\/)?tools(?:\/|$|\?)/i;

export function isFreeToolsPrivacyScope(event: string, path: unknown): boolean {
  if (TOOL_EVENT_NAMES.has(event)) return true;
  return typeof path === 'string' && TOOLS_PATH_RE.test(path);
}

/** Collapses /ru/tools/<slug>?x=y to /ru/tools so the scale and query data are never stored. */
export function normalizeToolsPrivacyPath(path: unknown): string | null {
  if (typeof path !== 'string') return null;
  const m = path.match(/^\/((?:ru|en))\/tools/i);
  return m ? `/${m[1].toLowerCase()}/tools` : '/tools';
}

