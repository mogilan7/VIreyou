import fs from 'node:fs';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { buildFreeToolsPayload, FREE_TOOLS_EVENTS } from '../analytics';
import { isFreeToolsPrivacyScope, normalizeToolsPrivacyPath } from '../privacy';

const root = process.cwd();
const read = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');
const walk = (dir: string): string[] =>
  fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]
  );

describe('DEV-TOOLS-001.7 — analytics & privacy', () => {
  it('has the universal free-tools & retention events', () => {
    expect(FREE_TOOLS_EVENTS).toEqual([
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
  });
  it('payload is allow-listed: no scores, answers, categories, ids, UTM or free text', () => {
    const p = buildFreeToolsPayload({ toolId: 'fss-9', instrumentVersion: 'synthetic-test-v1', isSynthetic: true, locale: 'ru' });
    expect(p).toEqual({ tool_id: 'fss-9', instrument_version: 'synthetic-test-v1', is_synthetic: true, locale: 'ru' });
    const evil = buildFreeToolsPayload({
      toolId: 'fss-9?score=31&email=a@b.c',
      instrumentVersion: '550e8400-e29b-41d4-a716-446655440000 score 31',
      locale: 'ru',
      ...({ score: 31, answers: [1, 2], utmTerm: 'x' } as any),
    });
    expect(JSON.stringify(evil)).not.toMatch(/score|answers|email|utm|@/i);
  });
  it('server treats the whole /tools section and tool events as privacy scope', () => {
    expect(isFreeToolsPrivacyScope('tool_complete', '/ru/diagnostics')).toBe(true);
    expect(isFreeToolsPrivacyScope('portal_visit', '/ru/tools/fatigue')).toBe(true);
    expect(isFreeToolsPrivacyScope('portal_visit', '/en/tools')).toBe(true);
    expect(isFreeToolsPrivacyScope('portal_visit', '/ru/diagnostics/energy')).toBe(false);
    expect(isFreeToolsPrivacyScope('portal_visit', '/ru/toolsmith')).toBe(false);
  });
  it('privacy path drops the scale slug and any query', () => {
    expect(normalizeToolsPrivacyPath('/ru/tools/fatigue?utm_term=31&x=1')).toBe('/ru/tools');
    expect(normalizeToolsPrivacyPath('/en/tools')).toBe('/en/tools');
  });
  it('analytics route nulls user, UTM, persistent session and cookie for the tools scope', () => {
    const route = read('src/app/api/analytics/log/route.ts');
    expect(route).toContain('isFreeToolsPrivacyScope(eventName, path)');
    expect(route).toMatch(/user_id: toolsPrivacy \? null : userId/);
    expect(route).toMatch(/session_id: toolsPrivacy \? crypto\.randomUUID\(\)/);
    expect(route).toMatch(/!sidCookie && !toolsPrivacy/);
  });
  it('no third-party marketing SDKs are referenced by the tools section', () => {
    const files = [...walk('src/components/free-tools'), ...walk('src/lib/free-tools'), ...walk('src/app/[locale]/tools')]
      .filter((f) => !f.includes('__tests__'));
    for (const f of files) {
      expect(read(f), f).not.toMatch(/gtag|fbq\(|ym\(|posthog|mixpanel|amplitude/i);
    }
  });
});

describe('DEV-TOOLS-001 — FREE FOREVER (no ads, paywall, paid CTA, subscription offers)', () => {
  const files = () =>
    [...walk('src/components/free-tools'), ...walk('src/app/[locale]/tools')].filter((f) => /\.tsx?$/.test(f));

  it('tools section files contain no commercial links or terms', () => {
    const forbidden = /\/pricing|paywall|subscri|premium|\bPRO\b|тариф|подписк|оплат|купить|\/#contact|checkout|advert|реклам/i;
    for (const f of files()) {
      const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      expect(src, f).not.toMatch(forbidden);
      // Allow medical disclaimer ("consultation with a doctor" / "консультацию врача"), forbid commercial consultation CTAs
      const withoutMedicalDisclaimer = src
        .replace(/консультацию врача/gi, '')
        .replace(/consultation with a doctor/gi, '');
      expect(withoutMedicalDisclaimer, f).not.toMatch(/consultation|консультаци/i);
    }
  });
  it('tools section uses its own shell, not the commercial public navbar/footer', () => {
    for (const f of files()) {
      const src = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      expect(src, f).not.toMatch(/PublicNavbar|PublicFooter/);
    }
  });
  it('tools UI does not require contacts, and result display does not depend on login', () => {
    const runner = read('src/components/free-tools/ToolRunner.tsx');
    expect(runner).not.toMatch(/type="email"|type="tel"|phone/i);
    // result screen is reached by finish() → scoreTool locally; no auth check there
    expect(runner).toMatch(/const finish = \(\) => \{\s*const out = scoreTool\(def, answers\);/);
  });
  it('server actions never accept a client-supplied score', () => {
    const actions = read('src/actions/free-tools.ts');
    expect(actions).not.toMatch(/input\.(score|metrics|sum|mean)/);
    expect(actions).toContain('scoreTool(def, input.answers)');
  });
  it('R16: ToolRunner does not import or bundle PDF/print/observations UI while keeping pdf-builder in repo', () => {
    const runner = read('src/components/free-tools/ToolRunner.tsx');
    expect(runner).not.toMatch(/DoctorReportActions|UserObservationsInput|pdf-builder|buildDoctorReportModel/);
    expect(fs.existsSync(path.join(root, 'src/lib/free-tools/pdf-builder.ts'))).toBe(true);
  });
});

describe('DEV-TOOLS-001 — isolation of synthetic rows from general test_results reads', () => {
  it('all six read surfaces exclude tool-fss-synthetic', () => {
    const sites = [
      'src/app/[locale]/cabinet/page.tsx',
      'src/app/[locale]/cabinet/results/page.tsx',
      'src/app/[locale]/specialist/page.tsx',
      'src/app/actions/analysis-action.ts',
      'src/app/api/v1/diagnostics/suggest-labs/route.ts',
      'src/lib/assistant/orchestrator.ts',
    ];
    for (const s of sites) expect(read(s), s).toContain('tool-fss-synthetic');
  });
  it('synthetic results are never passed to an LLM from the tools section', () => {
    const files = [...walk('src/components/free-tools'), ...walk('src/lib/free-tools'), 'src/actions/free-tools.ts']
      .filter((f) => !f.includes('__tests__'));
    for (const f of files) expect(read(f), f).not.toMatch(/gemini|openai|generateContent|talkToAssistant|assistant-action/i);
  });
});
