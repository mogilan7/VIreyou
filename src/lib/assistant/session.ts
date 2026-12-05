/**
 * UX-003.1 — Telegram assistant session model.
 *
 * Pure, dependency-injected logic (no Telegraf / Prisma imports) so it is fully unit-testable.
 * The persistent store is an interface; the production adapter lives in `sessionStore.ts`.
 *
 * Modes:
 *   IDLE_LOGGING      default: food / water / sleep / activity / metric logging
 *   ASSISTANT_DIALOG  sticky multi-turn dialog with a rolling TTL (persisted => survives pm2 restart)
 *   ONBOARDING        short-lived wizard (in-memory, owned by the legacy `userStates` map)
 *   LOG_EDIT          short-lived wizard (in-memory, owned by the legacy `userStates` map)
 *
 * Only ASSISTANT_DIALOG is persisted: wizards depend on in-memory `tempLog` payloads and are
 * intentionally short-lived. No long-term medical memory is stored here (explicitly out of scope).
 */

export type BotMode = 'IDLE_LOGGING' | 'ASSISTANT_DIALOG' | 'ONBOARDING' | 'LOG_EDIT';

/** Rolling TTL of an assistant dialog (renewed on every turn). Preliminary value agreed with owner: 15 min. */
export const ASSISTANT_DIALOG_TTL_MS = 15 * 60 * 1000;

export interface DialogRecord {
    startedAt: number; // epoch ms
    expiresAt: number; // epoch ms
    turns: number; // number of assistant turns in this dialog
    clinicalRenalFlag?: boolean; // non-PII ephemeral 15m flag surviving PM2 restart (NO medical text stored)
}

export interface SessionStore {
    get(userId: string): Promise<DialogRecord | null>;
    put(userId: string, record: DialogRecord): Promise<void>;
    delete(userId: string): Promise<void>;
}

export class AssistantSessionService {
    constructor(
        private readonly store: SessionStore,
        private readonly now: () => number = () => Date.now(),
        private readonly ttlMs: number = ASSISTANT_DIALOG_TTL_MS
    ) {}

    /** Start (or restart) a dialog. */
    async enter(userId: string): Promise<DialogRecord> {
        const t = this.now();
        const rec: DialogRecord = { startedAt: t, expiresAt: t + this.ttlMs, turns: 0 };
        await this.store.put(userId, rec);
        return rec;
    }

    /** Returns the active dialog or null. Expired records are removed lazily. */
    async getActive(userId: string): Promise<DialogRecord | null> {
        const rec = await this.store.get(userId);
        if (!rec) return null;
        if (rec.expiresAt <= this.now()) {
            await this.store.delete(userId).catch(() => {});
            return null;
        }
        return rec;
    }

    /** Renew the rolling TTL and count a turn. Returns null if there is no active dialog. */
    async touch(userId: string): Promise<DialogRecord | null> {
        const rec = await this.getActive(userId);
        if (!rec) return null;
        const t = this.now();
        const next: DialogRecord = {
            startedAt: rec.startedAt,
            expiresAt: t + this.ttlMs,
            turns: rec.turns + 1,
            clinicalRenalFlag: Boolean(rec.clinicalRenalFlag),
        };
        await this.store.put(userId, next);
        return next;
    }

    /** Mark non-PII ephemeral renal clinical flag on active dialog so safety persists across PM2 restarts (NO medical text stored). */
    async markRenalClinicalFlag(userId: string): Promise<void> {
        const rec = await this.getActive(userId);
        if (!rec || rec.clinicalRenalFlag) return;
        await this.store.put(userId, { ...rec, clinicalRenalFlag: true });
    }

    /** Leave the dialog. Idempotent. Returns the record that was active (or null). */
    async exit(userId: string): Promise<DialogRecord | null> {
        const rec = await this.getActive(userId).catch(() => null);
        await this.store.delete(userId).catch(() => {});
        return rec;
    }
}

/** In-memory store for tests / local preview without DB. */
export class MemorySessionStore implements SessionStore {
    private readonly map = new Map<string, DialogRecord>();
    async get(userId: string) { const r = this.map.get(userId); return r ? { ...r } : null; }
    async put(userId: string, record: DialogRecord) { this.map.set(userId, { ...record }); }
    async delete(userId: string) { this.map.delete(userId); }
}

// ---------------------------------------------------------------------------------------------
// Mode resolution
// ---------------------------------------------------------------------------------------------

/** Classify a legacy in-memory `userStates` value. null => no wizard. */
export function classifyWizardState(state: string | undefined | null): 'ONBOARDING' | 'LOG_EDIT' | 'OTHER' | null {
    const s = String(state || '');
    if (!s) return null;
    if (s.startsWith('ONBOARDING_')) return 'ONBOARDING';
    if (s === 'LOG_EDIT' || s === 'WAITING_FOR_CORRECTION' || s === 'WAITING_FOR_FOOD_CLARIFICATION' || s === 'WAITING_FOR_SCREENSHOT_DATE') {
        return 'LOG_EDIT';
    }
    return 'OTHER'; // timezone, support message, channel forward, product photo ... — wizard-like, must not be hijacked
}

/**
 * Wizards always win over the assistant dialog (they expect a very specific next message).
 * `OTHER` wizards are reported as LOG_EDIT-class (i.e. "not idle") for routing purposes.
 */
export function resolveBotMode(legacyState: string | undefined | null, dialogActive: boolean): BotMode {
    const w = classifyWizardState(legacyState);
    if (w === 'ONBOARDING') return 'ONBOARDING';
    if (w === 'LOG_EDIT' || w === 'OTHER') return 'LOG_EDIT';
    return dialogActive ? 'ASSISTANT_DIALOG' : 'IDLE_LOGGING';
}

// ---------------------------------------------------------------------------------------------
// Question-intent heuristic (used only in IDLE_LOGGING to avoid logging a question as a metric)
// ---------------------------------------------------------------------------------------------

const QUESTION_STARTERS_RU = [
    'как', 'почему', 'зачем', 'когда', 'сколько', 'можно ли', 'нужно ли', 'стоит ли', 'надо ли', 'можно',
    'что делать', 'что лучше', 'что будет', 'что такое', 'чем', 'какой', 'какая', 'какие', 'какое', 'каким',
    'помоги', 'помогите', 'подскажи', 'подскажите', 'посоветуй', 'посоветуйте', 'расскажи', 'расскажите',
    'объясни', 'объясните', 'подобрать', 'а если', 'а что если', 'правда ли', 'есть ли', 'вредно ли', 'полезно ли',
];
const QUESTION_STARTERS_EN = [
    'how', 'why', 'when', 'what', 'which', 'can i', 'could i', 'should i', 'is it', 'are there', 'is there',
    'do i', 'does', 'help me', 'tell me', 'explain', 'recommend', 'suggest', 'what if',
];
const FILLER_PREFIX = /^(?:эм+|э-э+|ну|вот|слушай(?:те)?|скажи(?:те)?|привет|здравствуй(?:те)?|hey|hi|so|well|um+|uh+)[\s,.!-]+/i;

export function normalizeForIntent(text: string): string {
    let s = String(text || '').toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 3; i++) {
        const next = s.replace(FILLER_PREFIX, '');
        if (next === s) break;
        s = next;
    }
    return s;
}

/**
 * True if the message is most likely a question / request to the assistant rather than a log entry.
 * Deliberately conservative on very short messages. A false positive only costs one extra tap
 * ("Записать в дневник"), a false negative would log a question as a metric — so we lean to asking.
 */
export function looksLikeQuestion(text: string): boolean {
    const raw = String(text || '').trim();
    if (raw.length < 8) return false;
    if (raw.includes('?')) return true;
    const s = normalizeForIntent(raw);
    const starters = [...QUESTION_STARTERS_RU, ...QUESTION_STARTERS_EN];
    return starters.some((st) => s === st || s.startsWith(st + ' '));
}

// ---------------------------------------------------------------------------------------------
// Telegram update de-duplication & per-user serialization
// ---------------------------------------------------------------------------------------------

/** Remembers recently seen keys (update_id, chat:message_id, callback id). Bounded + TTL. */
export class UpdateDeduper {
    private readonly seenAt = new Map<string, number>();
    constructor(private readonly max = 2000, private readonly ttlMs = 10 * 60 * 1000, private readonly now: () => number = () => Date.now()) {}

    /** Returns true if the key was already seen (=> caller must drop the update). */
    isDuplicate(key: string): boolean {
        const t = this.now();
        const prev = this.seenAt.get(key);
        if (prev !== undefined && t - prev < this.ttlMs) return true;
        this.seenAt.set(key, t);
        if (this.seenAt.size > this.max) {
            // evict oldest entries
            const excess = this.seenAt.size - this.max;
            let i = 0;
            for (const k of this.seenAt.keys()) {
                this.seenAt.delete(k);
                if (++i >= excess) break;
            }
        }
        return false;
    }
}

/**
 * Per-user FIFO serialization. Messages from the same user are processed one after another
 * (so two quick voice questions are both answered, in order, and never split between subsystems).
 * Safety: a task that never settles cannot block the queue — each task is abandoned (not killed)
 * after `maxWaitMs` and the next one proceeds. No lock can hang a user.
 */
export class UserSerialQueue {
    private readonly tails = new Map<string, Promise<unknown>>();
    constructor(private readonly maxWaitMs = 90_000) {}

    run<T>(userId: string, task: () => Promise<T>): Promise<T> {
        const prev = this.tails.get(userId) ?? Promise.resolve();
        const guardedPrev = Promise.race([
            prev.catch(() => undefined),
            new Promise((resolve) => setTimeout(resolve, this.maxWaitMs).unref?.()),
        ]);
        const current = guardedPrev.then(task);
        const tail = current.catch(() => undefined);
        this.tails.set(userId, tail);
        tail.then(() => {
            if (this.tails.get(userId) === tail) this.tails.delete(userId);
        });
        return current;
    }

    /** For tests / diagnostics. */
    get size(): number { return this.tails.size; }
}

// ---------------------------------------------------------------------------------------------
// Pending clarification ("Is this a question or a diary entry?")
// ---------------------------------------------------------------------------------------------

export interface PendingClarification {
    nonce: string;
    text: string;
    source: 'text' | 'voice';
    expiresAt: number;
}

export class PendingClarifications {
    private readonly map = new Map<string, PendingClarification>();
    constructor(private readonly ttlMs = 5 * 60 * 1000, private readonly now: () => number = () => Date.now()) {}

    create(userId: string, text: string, source: 'text' | 'voice', nonce: string): PendingClarification {
        const rec = { nonce, text, source, expiresAt: this.now() + this.ttlMs };
        this.map.set(userId, rec);
        return rec;
    }

    /** One-shot: returns the record only if nonce matches and not expired; always clears on match. */
    consume(userId: string, nonce: string): PendingClarification | null {
        const rec = this.map.get(userId);
        if (!rec || rec.nonce !== nonce) return null; // stale / foreign callback
        this.map.delete(userId);
        if (rec.expiresAt <= this.now()) return null;
        return rec;
    }

    clear(userId: string) { this.map.delete(userId); }
}

// ---------------------------------------------------------------------------------------------
// Routing decision (pure) — used by the bot's text/voice handlers
// ---------------------------------------------------------------------------------------------

export type FreeFormRoute = 'ASSISTANT' | 'CLARIFY' | 'LOGGER' | 'WIZARD';

export interface RouteInput {
    legacyState: string | undefined | null;
    dialogActive: boolean;
    assistantAvailable: boolean; // kill-switch ON and user is beta-enabled (server-side)
    text: string;
}

/**
 * Decide where a free-form text / voice transcript goes.
 *  - A wizard (onboarding / edit / timezone ...) always keeps priority (WIZARD => caller runs legacy handlers).
 *  - Active dialog => ASSISTANT (no "Ask again" tap needed).
 *  - Idle + question-like + assistant available => CLARIFY (never silently logged as a metric).
 *  - Otherwise => LOGGER (unchanged legacy behaviour, incl. for users without beta access).
 */
export function routeFreeFormMessage(i: RouteInput): FreeFormRoute {
    const mode = resolveBotMode(i.legacyState, i.dialogActive);
    if (mode === 'ONBOARDING' || mode === 'LOG_EDIT') return 'WIZARD';
    if (mode === 'ASSISTANT_DIALOG') return i.assistantAvailable ? 'ASSISTANT' : 'LOGGER';
    if (i.assistantAvailable && looksLikeQuestion(i.text)) return 'CLARIFY';
    return 'LOGGER';
}

