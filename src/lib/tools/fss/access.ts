/**
 * TOOL-FSS Server-Side Closed Preview Gate (Section 10).
 * Blocks public production access until TOOL-FSS.6 (scientific & licensing approval)
 * and TOOL-FSS.7 (manual acceptance + explicit release authorization) are complete.
 */
export function isToolFssPreviewAllowed(): boolean {
  if (process.env.ENABLE_TOOL_FSS_PREVIEW === 'true') {
    return true;
  }
  return process.env.VERCEL_ENV !== 'production';
}

