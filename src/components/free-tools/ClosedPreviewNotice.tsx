import type { ToolLocale } from '@/lib/free-tools/types';

export default function ClosedPreviewNotice({ locale, signedIn }: { locale: ToolLocale; signedIn: boolean }) {
  const ru = locale === 'ru';
  return (
    <section
      data-testid="closed-preview"
      className="rounded-3xl border border-slate-200 bg-white p-6 text-center space-y-3"
    >
      <h1 className="text-lg font-bold text-slate-900">
        {ru ? 'Закрытый тестовый Preview инструментов' : 'Closed Tools Test Preview'}
      </h1>
      <p className="text-sm text-slate-600">
        {signedIn
          ? ru
            ? 'Доступ ограничен авторизованными внутренними аккаунтами (SYNTHETIC TEST ONLY).'
            : 'Access is restricted to authorized internal accounts (SYNTHETIC TEST ONLY).'
          : ru
            ? 'Войдите под авторизованным внутренним аккаунтом, чтобы открыть тестовый раздел.'
            : 'Sign in with an authorized internal account to open the test section.'}
      </p>
      {!signedIn && (
        <a
          href={`/${locale}/login`}
          className="inline-flex min-h-[44px] items-center px-5 rounded-2xl bg-[#1B3B2B] text-white font-semibold text-sm"
        >
          {ru ? 'Войти' : 'Sign in'}
        </a>
      )}
    </section>
  );
}
