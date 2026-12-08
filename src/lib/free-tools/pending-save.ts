import type { ToolLocale } from './types';

/**
 * DEV-TOOLS-004 (004.3) — Ephemeral, TTL-bounded result handoff through auth.
 * - Uses ONLY sessionStorage (cleared when tab closes; never permanent localStorage).
 * - NEVER places answers, scores, or health info in URL, UTM, OAuth state, or analytics.
 * - 15-minute TTL + single-use nonce to prevent replay.
 */

export const PENDING_TOOL_DRAFT_KEY = 'vireyou_pending_tool_draft_v1';
export const PENDING_DRAFT_TTL_MS = 15 * 60 * 1000;

export interface PendingToolDraft {
  toolId: string;
  slug: string;
  locale: ToolLocale;
  answers: number[];
  nonce: string;
  createdAtMs: number;
  /** Bound to 'anon' when created by guest, or specific userId if created while signed in. */
  ownerKey: string;
}

export function createDraftNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `n-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function savePendingToolDraft(
  draft: Omit<PendingToolDraft, 'nonce' | 'createdAtMs' | 'ownerKey'> & { ownerKey?: string }
): PendingToolDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const full: PendingToolDraft = {
      ...draft,
      ownerKey: draft.ownerKey || 'anon',
      nonce: createDraftNonce(),
      createdAtMs: Date.now(),
    };
    window.sessionStorage.setItem(PENDING_TOOL_DRAFT_KEY, JSON.stringify(full));
    return full;
  } catch {
    return null;
  }
}

export function readPendingToolDraft(
  expectedToolId: string,
  nowMs: number = Date.now(),
  currentOwnerKey?: string
): PendingToolDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(PENDING_TOOL_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PendingToolDraft;
    if (
      !parsed ||
      parsed.toolId !== expectedToolId ||
      !Array.isArray(parsed.answers) ||
      typeof parsed.nonce !== 'string' ||
      typeof parsed.createdAtMs !== 'number'
    ) {
      clearPendingToolDraft();
      return null;
    }
    // Account switch protection: if draft belonged to a different authenticated user, clear it.
    if (
      currentOwnerKey &&
      parsed.ownerKey &&
      parsed.ownerKey !== 'anon' &&
      parsed.ownerKey !== currentOwnerKey
    ) {
      clearPendingToolDraft();
      return null;
    }
    if (nowMs - parsed.createdAtMs > PENDING_DRAFT_TTL_MS || nowMs < parsed.createdAtMs - 60_000) {
      clearPendingToolDraft();
      return null;
    }
    return parsed;
  } catch {
    clearPendingToolDraft();
    return null;
  }
}

export function clearPendingToolDraft(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(PENDING_TOOL_DRAFT_KEY);
  } catch {
    // ignore storage errors
  }
}

