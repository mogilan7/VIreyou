import { FREE_TOOLS, TOOL_CATEGORIES } from './registry';
import { currentGateEnv, evaluatePublicationGate, type GateDecision, type GateEnv } from './publication-gate';
import { evaluateToolFssEnvGate } from '@/lib/tools/fss/access';
import type { FreeToolDefinition, ToolCategoryDefinition, ToolLocale } from './types';

/** Viewer identity resolved on the server (never from client input). */
export interface ToolViewer {
  userId: string | null;
  role: string | null;
}

export interface CatalogTool {
  def: FreeToolDefinition;
  decision: GateDecision;
}

export interface CatalogCategory {
  category: ToolCategoryDefinition;
  tools: CatalogTool[];
}

/**
 * DEV-TOOLS-001.1 — Catalog contains only tools allowed by the Publication Gate for this viewer.
 * Empty categories are never returned.
 */
export function getVisibleCatalog(locale: ToolLocale, viewer: ToolViewer, env?: GateEnv): CatalogCategory[] {
  const result: CatalogCategory[] = [];
  for (const category of TOOL_CATEGORIES) {
    const tools: CatalogTool[] = [];
    for (const def of FREE_TOOLS) {
      if (def.category !== category.id) continue;
      const decision = evaluatePublicationGate({ def, locale, userId: viewer.userId, role: viewer.role, env });
      if (decision.allowed) tools.push({ def, decision });
    }
    if (tools.length > 0) result.push({ category, tools });
  }
  return result;
}

/** Section (nav link, /tools page) is open only when at least one tool is visible. */
export function isToolsSectionVisible(locale: ToolLocale, viewer: ToolViewer, env?: GateEnv): boolean {
  return getVisibleCatalog(locale, viewer, env).length > 0;
}

/** Paths allowed in sitemap / indexing: PUBLIC mode only, evaluated for an anonymous viewer. */
export function getIndexableToolPaths(env?: GateEnv): string[] {
  const paths: string[] = [];
  const anon: ToolViewer = { userId: null, role: null };
  for (const locale of ['ru', 'en'] as ToolLocale[]) {
    for (const def of FREE_TOOLS) {
      const d = evaluatePublicationGate({ def, locale, userId: anon.userId, role: anon.role, env });
      if (d.allowed && d.mode === 'PUBLIC') paths.push(`/${locale}/tools/${def.slug}`);
    }
  }
  return paths;
}

/**
 * Environment-only (no per-request auth lookup) decision for showing the global navigation link and
 * for choosing between a closed-preview screen and a hard 404:
 *   - any PUBLIC tool exists, OR
 *   - the protected Preview gate is open for synthetic tools (never in production).
 */
export function isToolsNavVisible(env?: GateEnv): boolean {
  const anon: ToolViewer = { userId: null, role: null };
  for (const locale of ['ru', 'en'] as ToolLocale[]) {
    for (const def of FREE_TOOLS) {
      if (!def.isSynthetic) {
        const d = evaluatePublicationGate({ def, locale, userId: anon.userId, role: anon.role, env });
        if (d.allowed && d.mode === 'PUBLIC') return true;
      }
    }
  }
  return isSyntheticPreviewEnvOpen(env);
}

export function isSyntheticPreviewEnvOpen(env?: GateEnv): boolean {
  const e = env ?? currentGateEnv();
  return FREE_TOOLS.some((t) => t.isSynthetic) && evaluateToolFssEnvGate(e).allowed;
}

export function isOwnerBetaEnvOpen(env?: GateEnv): boolean {
  const e = env ?? currentGateEnv();
  return (e.ownerBetaFlag || '').trim().toLowerCase() === 'true';
}
