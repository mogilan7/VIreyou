/**
 * UX-003.1 — Production session store adapter (NO schema migration).
 *
 * Stores the persisted ASSISTANT_DIALOG record in the existing `public."RateLimit"` table, which is
 * already a TTL key/value structure (`key`, `count`, `window_start`, `expires_at`):
 *   key          = "tgs1:" + <User.id uuid>            (41 chars <= VarChar(64); strictly per-user, isolated)
 *   count        = number of assistant turns in the dialog
 *   window_start = dialog start
 *   expires_at   = rolling TTL deadline
 *
 * Isolation from DEV-002B rate limiting: DEV-002B keys are 64-char sha256 hex strings (see
 * hashRateLimitKey); "tgs1:" keys can never collide with them. Existing cleanup removes only rows expired > 1 day.
 *
 * This is an interim adapter. If the owner approves an additive migration, replace this single file with an
 * `AssistantState`-column implementation (same `SessionStore` interface) — no other code changes needed.
 * See UX-003_Architecture_Decision.md.
 */
import prisma from '../prisma';
import type { DialogRecord, SessionStore } from './session';

export const SESSION_KEY_PREFIX = 'tgs1:';
export const CLINICAL_FLAG_KEY_PREFIX = 'tgc1:';

export function sessionKey(userId: string): string {
    return `${SESSION_KEY_PREFIX}${userId}`;
}

export function clinicalFlagKey(userId: string): string {
    return `${CLINICAL_FLAG_KEY_PREFIX}${userId}`;
}

export class PrismaRateLimitSessionStore implements SessionStore {
    async get(userId: string): Promise<DialogRecord | null> {
        const row = await prisma.rateLimit.findUnique({ where: { key: sessionKey(userId) } });
        if (!row) return null;
        let clinicalRenalFlag = false;
        try {
            const flagRow = await prisma.rateLimit.findUnique({ where: { key: clinicalFlagKey(userId) } });
            if (flagRow && flagRow.expires_at.getTime() > Date.now() && flagRow.count > 0) {
                clinicalRenalFlag = true;
            }
        } catch {
            // non-fatal
        }
        return {
            startedAt: row.window_start.getTime(),
            expiresAt: row.expires_at.getTime(),
            turns: row.count,
            clinicalRenalFlag,
        };
    }

    async put(userId: string, record: DialogRecord): Promise<void> {
        const key = sessionKey(userId);
        const data = {
            count: record.turns,
            window_start: new Date(record.startedAt),
            expires_at: new Date(record.expiresAt),
        };
        await prisma.rateLimit.upsert({ where: { key }, create: { key, ...data }, update: data });
        if (record.clinicalRenalFlag) {
            const cKey = clinicalFlagKey(userId);
            const cData = {
                count: 1,
                window_start: new Date(record.startedAt),
                expires_at: new Date(record.expiresAt),
            };
            await prisma.rateLimit.upsert({ where: { key: cKey }, create: { key: cKey, ...cData }, update: cData });
        }
    }

    async delete(userId: string): Promise<void> {
        await prisma.rateLimit.deleteMany({
            where: { key: { in: [sessionKey(userId), clinicalFlagKey(userId)] } },
        });
    }
}

