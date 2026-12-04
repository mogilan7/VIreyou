/**
 * UX-003.5 — Weekly Anonymized Knowledge Gap Digest for KB-001 Review.
 *
 * Usage:
 *   npx tsx scripts/report-knowledge-gaps.ts --dry-run
 *   npx tsx scripts/report-knowledge-gaps.ts --send   (sends anonymized digest to admin Telegram if ADMIN_CHAT_ID configured)
 *
 * Strict Rules:
 *   - NEVER includes user IDs, emails, Telegram handles, or personal medical details.
 *   - NEVER auto-publishes scientific cards; hands off open gaps to KB-001.
 */
import dotenv from 'dotenv';
dotenv.config({ path: '.env.local' });
dotenv.config({ path: '.env' });

import prisma from '../src/lib/prisma';
import { formatWeeklyKnowledgeGapDigest } from '../src/lib/assistant/knowledgeGaps';

async function main() {
    const daysArg = process.argv.find((a) => a.startsWith('--days='));
    const days = daysArg ? Math.max(1, Math.min(90, parseInt(daysArg.split('=')[1], 10) || 7)) : 7;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const rows = await prisma.knowledgeGap.findMany({
        where: {
            created_at: { gte: since },
            status: { in: ['new', 'triaged_kb001'] },
        },
        orderBy: { created_at: 'desc' },
        select: {
            id: true,
            question: true,
            domain: true,
            lang: true,
            status: true,
            created_at: true,
        },
    });

    const digest = formatWeeklyKnowledgeGapDigest(rows);
    console.log(digest);
}

main()
    .catch((e) => {
        console.error('[report-knowledge-gaps] error:', e);
        process.exit(1);
    })
    .finally(() => prisma.$disconnect());
