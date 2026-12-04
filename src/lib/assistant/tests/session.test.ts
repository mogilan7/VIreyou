import { describe, it, expect } from 'vitest';
import {
    AssistantSessionService,
    MemorySessionStore,
    ASSISTANT_DIALOG_TTL_MS,
    classifyWizardState,
    resolveBotMode,
    looksLikeQuestion,
    UpdateDeduper,
    UserSerialQueue,
    PendingClarifications,
    routeFreeFormMessage,
} from '../session';

function svc(start = 1_000_000) {
    let t = start;
    const store = new MemorySessionStore();
    const s = new AssistantSessionService(store, () => t);
    return { s, store, advance: (ms: number) => { t += ms; }, now: () => t };
}

describe('UX-003.1 session service (rolling TTL, persistence semantics)', () => {
    it('enters a dialog and stays active across turns without any "ask again" step', async () => {
        const { s } = svc();
        await s.enter('u1');
        expect(await s.getActive('u1')).not.toBeNull();
        const t1 = await s.touch('u1');
        const t2 = await s.touch('u1');
        expect(t1?.turns).toBe(1);
        expect(t2?.turns).toBe(2);
    });

    it('TTL is rolling: each turn renews 15 minutes; expires only after 15 idle minutes', async () => {
        const { s, advance } = svc();
        await s.enter('u1');
        advance(ASSISTANT_DIALOG_TTL_MS - 1000);
        expect(await s.touch('u1')).not.toBeNull(); // renewed
        advance(ASSISTANT_DIALOG_TTL_MS - 1000);
        expect(await s.getActive('u1')).not.toBeNull(); // still alive thanks to renewal
        advance(2000);
        expect(await s.getActive('u1')).toBeNull(); // 15 min idle => expired
        expect(await s.touch('u1')).toBeNull(); // touch cannot resurrect an expired dialog
    });

    it('survives a "process restart": a fresh service instance on the same store sees the dialog', async () => {
        const store = new MemorySessionStore();
        let t = 5_000;
        const before = new AssistantSessionService(store, () => t);
        await before.enter('u1');
        await before.touch('u1');
        const afterRestart = new AssistantSessionService(store, () => t + 60_000); // new object, same persisted store
        const rec = await afterRestart.getActive('u1');
        expect(rec).not.toBeNull();
        expect(rec?.turns).toBe(1);
    });

    it('exit is idempotent and isolated per user', async () => {
        const { s } = svc();
        await s.enter('u1');
        await s.enter('u2');
        expect(await s.exit('u1')).not.toBeNull();
        expect(await s.exit('u1')).toBeNull();
        expect(await s.getActive('u1')).toBeNull();
        expect(await s.getActive('u2')).not.toBeNull();
    });
});

describe('UX-003.1 mode resolution (wizards beat the dialog)', () => {
    it('classifies legacy wizard states', () => {
        expect(classifyWizardState('')).toBeNull();
        expect(classifyWizardState('ONBOARDING_AGE')).toBe('ONBOARDING');
        expect(classifyWizardState('LOG_EDIT')).toBe('LOG_EDIT');
        expect(classifyWizardState('WAITING_FOR_CORRECTION')).toBe('LOG_EDIT');
        expect(classifyWizardState('WAITING_FOR_TIMEZONE')).toBe('OTHER');
    });

    it('resolves the four modes', () => {
        expect(resolveBotMode('', false)).toBe('IDLE_LOGGING');
        expect(resolveBotMode('', true)).toBe('ASSISTANT_DIALOG');
        expect(resolveBotMode('ONBOARDING_NAME', true)).toBe('ONBOARDING');
        expect(resolveBotMode('LOG_EDIT', true)).toBe('LOG_EDIT');
        expect(resolveBotMode('WAITING_FOR_TIMEZONE', true)).toBe('LOG_EDIT'); // not idle => never hijacked
    });
});

describe('UX-003.1 question-intent heuristic', () => {
    it('detects questions (RU/EN, with or without a question mark, voice-style fillers)', () => {
        for (const q of [
            'Как распределить потребление белка в течение дня?',
            'как распределить потребление белка в течение дня',
            'Э-э, помоги мне подобрать препарат для лечения грибка на ногах',
            'А если я выпью 2 литра воды?',
            'Можно ли мне больше белка при болезни почек',
            'Сколько белка нужно в день',
            'How should I split protein during the day',
            'Can I eat more protein with kidney disease',
        ]) expect(looksLikeQuestion(q), q).toBe(true);
    });

    it('does not flag typical diary entries', () => {
        for (const l of [
            'Съел 200 г творога и банан',
            'выпил литр воды',
            '500 мл',
            'Пробежал 5 км за 30 минут',
            'овсянка на молоке с орехами',
            'Спал 7 часов',
            'ok',
        ]) expect(looksLikeQuestion(l), l).toBe(false);
    });
});

describe('UX-003.1 routing decision', () => {
    const base = { legacyState: '', dialogActive: false, assistantAvailable: true, text: 'Съел яблоко и йогурт' };

    it('active dialog => ASSISTANT even without "?" and without tapping "Ask more"', () => {
        expect(routeFreeFormMessage({ ...base, dialogActive: true, text: 'а если я вегетарианец' })).toBe('ASSISTANT');
    });

    it('expired/no dialog + ambiguous question => CLARIFY (never logged as a metric)', () => {
        expect(routeFreeFormMessage({ ...base, text: 'А если я выпью 2 литра воды?' })).toBe('CLARIFY');
    });

    it('expired/no dialog + diary entry => LOGGER', () => {
        expect(routeFreeFormMessage(base)).toBe('LOGGER');
    });

    it('wizards keep priority over the dialog', () => {
        expect(routeFreeFormMessage({ ...base, legacyState: 'ONBOARDING_AGE', dialogActive: true, text: '35' })).toBe('WIZARD');
        expect(routeFreeFormMessage({ ...base, legacyState: 'LOG_EDIT', dialogActive: true, text: 'вес 150 г' })).toBe('WIZARD');
    });

    it('kill switch / no beta access => legacy behaviour only (no assistant, no clarification)', () => {
        expect(routeFreeFormMessage({ ...base, assistantAvailable: false, dialogActive: true, text: 'как дела?' })).toBe('LOGGER');
        expect(routeFreeFormMessage({ ...base, assistantAvailable: false, text: 'Сколько белка нужно в день?' })).toBe('LOGGER');
    });
});

describe('UX-003.1 duplicate updates, serialization and stale callbacks', () => {
    it('drops a repeated Telegram update but accepts new ones; entries expire', () => {
        let t = 0;
        const d = new UpdateDeduper(100, 1000, () => t);
        expect(d.isDuplicate('u:1')).toBe(false);
        expect(d.isDuplicate('u:1')).toBe(true);
        expect(d.isDuplicate('u:2')).toBe(false);
        t = 2000;
        expect(d.isDuplicate('u:1')).toBe(false); // TTL passed
    });

    it('bounds memory', () => {
        const d = new UpdateDeduper(5, 10_000);
        for (let i = 0; i < 50; i++) d.isDuplicate('k' + i);
        expect(d.isDuplicate('k49')).toBe(true);
        expect(d.isDuplicate('k0')).toBe(false); // evicted
    });

    it('serializes same-user tasks in order (two simultaneous voice questions are both processed)', async () => {
        const q = new UserSerialQueue(5000);
        const order: string[] = [];
        const slow = q.run('u1', async () => { await new Promise((r) => setTimeout(r, 40)); order.push('first'); return 1; });
        const fast = q.run('u1', async () => { order.push('second'); return 2; });
        expect(await Promise.all([slow, fast])).toEqual([1, 2]);
        expect(order).toEqual(['first', 'second']);
    });

    it('does not serialize different users and survives a failing task', async () => {
        const q = new UserSerialQueue(5000);
        const failing = q.run('u1', async () => { throw new Error('boom'); });
        await expect(failing).rejects.toThrow('boom');
        expect(await q.run('u1', async () => 'ok')).toBe('ok');
        const order: string[] = [];
        await Promise.all([
            q.run('a', async () => { await new Promise((r) => setTimeout(r, 30)); order.push('a'); }),
            q.run('b', async () => { order.push('b'); }),
        ]);
        expect(order).toEqual(['b', 'a']);
    });

    it('a hung task cannot freeze the user: the next task proceeds after maxWait', async () => {
        const q = new UserSerialQueue(50);
        void q.run('u1', () => new Promise(() => {})); // never settles
        const res = await q.run('u1', async () => 'proceeded');
        expect(res).toBe('proceeded');
    });

    it('pending clarification is one-shot, nonce-bound, user-bound and expiring', () => {
        let t = 0;
        const p = new PendingClarifications(1000, () => t);
        p.create('u1', 'как быть?', 'text', 'n1');
        expect(p.consume('u1', 'wrong')).toBeNull(); // stale / forged callback
        expect(p.consume('u2', 'n1')).toBeNull(); // another user's callback
        expect(p.consume('u1', 'n1')?.text).toBe('как быть?');
        expect(p.consume('u1', 'n1')).toBeNull(); // replay (double tap) rejected
        p.create('u1', 'q', 'voice', 'n2');
        t = 2000;
        expect(p.consume('u1', 'n2')).toBeNull(); // expired
    });
});

