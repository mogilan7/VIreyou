import type { ToolLocale } from '@/lib/free-tools/types';

export default function ClosedPreviewNotice({ locale, signedIn }: { locale: ToolLocale; signedIn: boolean }) {
  const ru = locale === 'ru';
  return (
    <section
      data-testid="closed-preview"
      className="rounded-3xl border border-slate-200 bg-white p-6 text-center space-y-3"
    >
      <h1 className="text-lg font-bold text-slate-900">
        {ru ? 'Закрытый доступ к инструменту' : 'Restricted tool access'}
      </h1>
      <p className="text-sm text-slate-600">
        {signedIn
          ? ru
            ? 'Доступ открыт только для авторизованных участников тестирования.'
            : 'Access is limited to authorized beta participants.'
          : ru
            ? 'Войдите под авторизованным аккаунтом, чтобы открыть этот раздел.'
            : 'Sign in with an authorized account to open this section.'}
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
