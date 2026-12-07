import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import prisma from '@/lib/prisma';
import { createClient } from '@/utils/supabase/server';
import { evaluateToolFssAccess, evaluateToolFssEnvGate } from '@/lib/tools/fss/access';
import { getActiveToolFssDefinition } from '@/lib/tools/fss/registry';
import FatigueAssessmentTool from '@/components/tools/FatigueAssessmentTool';
import type { ToolFssLocale } from '@/lib/tools/fss/types';

export const metadata: Metadata = {
  title: 'Fatigue Assessment Tool (Synthetic Preview) | VIReYou',
  robots: {
    index: false,
    follow: false,
  },
};

export default async function ToolFssFatiguePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  // FSS-R01: Strict fail-closed environment + explicit flag gate (production ALWAYS denied)
  const envGate = evaluateToolFssEnvGate();
  if (!envGate.allowed) {
    notFound();
  }

  // FSS-R01 + FSS-R02: Server-verified closed-preview access (never relies solely on Vercel SSO)
  let userId: string | null = null;
  let role: string | null = null;
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (user?.id) {
      userId = user.id;
      const dbUser = await prisma.user.findUnique({
        where: { id: user.id },
        select: { role: true },
      });
      role = dbUser?.role || null;
    }
  } catch {
    userId = null;
  }

  const access = evaluateToolFssAccess({ userId, role });
  const { locale: rawLocale } = await params;
  const locale: ToolFssLocale = rawLocale === 'en' ? 'en' : 'ru';
  const isRu = locale === 'ru';

  if (!access.allowed) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-3 text-center">
          <h1 className="text-lg font-bold text-slate-900">
            {isRu ? 'Закрытый тестовый Preview (TOOL-FSS)' : 'Closed Test Preview (TOOL-FSS)'}
          </h1>
          <p className="text-sm text-slate-600">
            {access.reason === 'DENIED_UNAUTHENTICATED'
              ? isRu
                ? 'Для доступа к синтетическому тестовому прототипу войдите под авторизованным внутренним аккаунтом.'
                : 'Sign in with an authorized internal account to access the synthetic test prototype.'
              : isRu
                ? 'Доступ ограничен авторизованными внутренними аккаунтами (SYNTHETIC TEST ONLY).'
                : 'Access is restricted to authorized internal accounts (SYNTHETIC TEST ONLY).'}
          </p>
          {access.reason === 'DENIED_UNAUTHENTICATED' && (
            <a
              href={`/${locale}/login`}
              className="inline-block mt-2 px-5 py-2.5 rounded-2xl bg-[#1B3B2B] text-white font-semibold text-sm"
            >
              {isRu ? 'Войти' : 'Sign in'}
            </a>
          )}
        </div>
      </div>
    );
  }

  const definition = getActiveToolFssDefinition();

  return <FatigueAssessmentTool locale={locale} definition={definition} />;
}

